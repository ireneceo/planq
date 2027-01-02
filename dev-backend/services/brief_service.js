// 자료정리 (Brief) — 텍스트·파일 여러 개 → AI 통합 정리 + 시점 추출 + 후속 문서 추천.
//
// 흐름:
//   1) 입력: text_blocks (사용자 paste 한 텍스트들) + attached_file_ids (이미 업로드된 File row id 들)
//   2) 파일 본문 추출 — File.file_path 에서 텍스트 읽기 (txt/pdf/docx 일부 — 1차는 text/* 와 단순 PDF 만)
//   3) LLM 1회 호출 (gpt-4o-mini, JSON 응답): timeline + summary + recommended_next_kind
//   4) 결과를 Post 로 저장 (category='brief', brief_meta JSON 에 source list 저장, content_json 에 정리된 본문)
//   5) cue_orchestrator.checkUsageLimit + recordUsage('brief') — Cue 통합 사용량
//
// 응답: { post_id, brief_meta, recommended_next_kind, usage }

const { Op } = require('sequelize');
const { File, Post, sequelize } = require('../models');
const cueOrch = require('./cue_orchestrator');

// LLM 호출은 게이트웨이 단일 지점을 지난다 (services/llm.js).
const { callLLM, isEnabled } = require('./llm');

// 파일 본문 텍스트 추출 — **단일 원천은 services/fileText.js** 다.
//   여기 있던 구현을 승격했다(#227). 복사본을 되살리지 말 것 — Cue 컨텍스트와
//   자료정리가 서로 다른 형식·상한을 갖게 되는 순간 "왜 저기선 읽히는데 여기선 안 되지" 가 된다.
//   ※ 옛 구현은 pdf-parse 를 optional require 했는데 **설치돼 있지 않아 PDF 가 늘 빈 문자열**이었다.
//     이제 정식 의존성 + v2(PDFParse 클래스) API 로 실제로 읽는다.
const { extractFileText } = require('./fileText');

// LLM 시스템 프롬프트 — 시점 추출 + 통합 정리 + 후속 문서 추천 한 번에 (호출 1회 절약)
const SYSTEM_PROMPT = `당신은 자료 정리 전문가입니다. 사용자가 제공한 여러 자료(텍스트·파일 본문)를 통합 정리합니다.

## 출력 형식 (JSON)
{
  "summary": "전체 요약 — 2~5 문장. 핵심만",
  "view_kind": "time" | "file",
  "timeline": [
    { "when": "YYYY-MM-DD HH:mm 또는 자유 텍스트(2026-04-15, 1분기, 회의 직후 등)", "title": "제목", "content": "내용 한 단락", "source": "source 이름" }
  ],
  "by_file": [
    { "source": "source 이름", "summary": "그 자료의 요약", "key_points": ["핵심 1", "핵심 2", "..."] }
  ],
  "recommended_next_kind": "meeting_note" | "proposal" | "quote" | "contract" | "nda" | "sop" | "custom",
  "recommended_next_reason": "왜 이 종류가 적절한지 한 문장"
}

## 규칙
1. timeline 은 자료에 명확한 시점(날짜·시각·순서)이 있을 때만 채움. 없으면 빈 배열 + view_kind="file"
2. by_file 은 항상 채움 (source 별 요약). 단일 source 면 1개 항목
3. timeline 항목 5~30개 권장. 너무 짧지도 너무 길지도 않게
4. 같은 내용이 여러 source 에 중복되면 timeline 에는 한 번만 (source 합쳐서 표기)
5. recommended_next_kind 는 자료 성격으로 판단:
   - 회의·미팅 자료 → meeting_note
   - 클라이언트 요청·견적 요청 → quote 또는 proposal
   - 계약 협상 → contract 또는 nda
   - 절차·운영 가이드 → sop
   - 기타 → custom
6. 모든 출력은 {{OUT_LANG}} (입력이 다국어여도 정리는 {{OUT_LANG}}). 단 고유명사는 원어 유지`;
// 정리 언어 = 요청한 사람 화면 언어(2026-12-08 외국인 사용성 — 늘 한국어였다). JSON 키·enum 값은 그대로.
const systemPromptFor = (lang) => SYSTEM_PROMPT.split('{{OUT_LANG}}').join(String(lang || '').startsWith('en') ? '영어(English)' : '한국어');

async function buildAndCreatePost(opts) {
  const {
    business_id, project_id = null, conversation_id = null,
    title, text_blocks = [], attached_file_ids = [], attached_post_ids = [], created_by, lang = 'ko',
  } = opts;
  if (!business_id || !created_by) throw new Error('business_id and created_by required');
  if (!title || !String(title).trim()) throw new Error('title required');
  if (text_blocks.length === 0 && attached_file_ids.length === 0 && attached_post_ids.length === 0) {
    throw new Error('at least one text block, file, or post required');
  }

  // 1) 한도 검사
  const usage = await cueOrch.checkUsageLimit(business_id);
  if (usage.over) {
    const e = new Error('cue_limit_exceeded');
    e.usage = usage;
    throw e;
  }

  // 2) 파일 본문 추출
  const sources = [];  // [{ source: 'paste-1' | 'file:foo.pdf', text: '...' }]
  const srcLevels = []; const srcFiles = []; const srcPosts = [];
  const LV_RANK = { general: 0, internal: 1, confidential: 2 };
  const highestLevel = (lvs) => lvs.reduce((a, b) => ((LV_RANK[b] || 0) > (LV_RANK[a] || 0) ? b : a), 'general');  // 재료의 보안등급 — 브리프는 그중 가장 높은 등급을 따른다(재료 본문 요약이 들어간다)
  text_blocks.forEach((tb, idx) => {
    const txt = String(tb || '').trim();
    if (txt) sources.push({ source: `paste-${idx + 1}`, text: txt.slice(0, 50_000) });
  });
  if (attached_file_ids.length > 0) {
    const files = await File.findAll({
      where: { id: { [Op.in]: attached_file_ids }, business_id, deleted_at: null },
    });
    for (const f of files) {
      srcLevels.push(f.security_level || 'general'); srcFiles.push(f);
      const text = await extractFileText(f);
      sources.push({
        source: `file:${f.original_name || f.file_name || `file-${f.id}`}`,
        text: text || `(파일 본문 추출 실패: ${f.mime_type || 'unknown mime'})`,
        file_id: f.id,
      });
    }
  }
  if (attached_post_ids.length > 0) {
    const posts = await Post.findAll({
      where: { id: { [Op.in]: attached_post_ids }, business_id },
      attributes: ['id', 'title', 'content_text', 'content_json', 'kind', 'security_level', 'business_id', 'project_id', 'author_id', 'vlevel', 'visibility', 'target_member_ids', 'status', 'conversation_id'],
    });
    for (const p of posts) {
      srcLevels.push(p.security_level || 'general'); srcPosts.push(p);
      // 검색 글자 상한이 5,000 → 100,000 으로 늘었다(2026-12-10) — 브리프 재료는 종전 크기 그대로(AI 비용 불변)
      let text = String(p.content_text || '').trim().slice(0, 5000);
      if (!text && p.content_json) {
        // content_json 이 TipTap 객체 — text 노드만 평면화
        try {
          const json = typeof p.content_json === 'string' ? JSON.parse(p.content_json) : p.content_json;
          const collect = (n) => {
            if (!n) return '';
            if (typeof n === 'string') return n;
            if (n.text) return n.text;
            if (Array.isArray(n.content)) return n.content.map(collect).join(' ');
            return '';
          };
          text = collect(json).replace(/\s+/g, ' ').trim();
        } catch { /* skip */ }
      }
      if (text) {
        sources.push({
          source: `post:${p.title || `post-${p.id}`}`,
          text: text.slice(0, 50_000),
          post_id: p.id,
        });
      }
    }
  }
  if (sources.length === 0) throw new Error('no content extracted');

  // 3) LLM 호출
  const userMsg = sources.map((s, i) =>
    `[${s.source}]\n${s.text || '(빈 본문)'}\n`
  ).join('\n---\n');
  if (!isEnabled()) throw new Error('OPENAI_API_KEY missing');

  const res = await callLLM({
    ctx: { businessId: business_id },
    purpose: 'brief',
    messages: [
      { role: 'system', content: systemPromptFor(lang) },
      { role: 'user', content: userMsg.slice(0, 100_000) },
    ],
    json: true,
    fallback: '',
  });
  // 실패를 삼키지 않는다 — 자료 정리 결과가 반쯤 빈 채로 저장되면 안 된다 (옛 동작: throw).
  if (res.fallback) throw new Error('LLM 호출 실패 (게이트웨이 재시도 후에도)');
  const content = res.content || '{}';
  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    throw new Error(`brief LLM JSON parse failed: ${e.message}`);
  }

  const summary = String(parsed.summary || '').slice(0, 2000);
  const viewKind = parsed.view_kind === 'time' ? 'time' : 'file';
  const timeline = Array.isArray(parsed.timeline) ? parsed.timeline.slice(0, 50) : [];
  const byFile = Array.isArray(parsed.by_file) ? parsed.by_file.slice(0, 30) : [];
  const recommendedKind = ['meeting_note', 'proposal', 'quote', 'contract', 'nda', 'sop', 'custom']
    .includes(parsed.recommended_next_kind) ? parsed.recommended_next_kind : 'custom';
  const recommendedReason = String(parsed.recommended_next_reason || '').slice(0, 300);

  // 4) content_json (TipTap) 으로 직렬화 — 시점 또는 파일 기준
  const contentDoc = buildTipTapDoc({ summary, viewKind, timeline, byFile });
  const contentText = buildPlainText({ summary, viewKind, timeline, byFile });

  // 5) Post 생성 — 공개 범위는 재료를 다 읽을 수 있는 사람까지만(services/briefAudience)
  const { min_security, ...audience } = await require('./briefAudience').audienceFor({ businessId: business_id, projectId: project_id, userId: created_by, files: srcFiles, posts: srcPosts });
  const post = await Post.create({
    business_id,
    project_id: project_id || null,
    conversation_id: conversation_id || null,
    title: String(title).trim().slice(0, 200),
    content_json: JSON.stringify(contentDoc),
    content_text: contentText.slice(0, 50_000),
    category: 'brief',
    security_level: highestLevel([...srcLevels, ...(min_security ? [min_security] : [])]),
    ...audience,
    brief_meta: {
      view_kind: viewKind,
      sources: sources.map(s => ({ source: s.source, file_id: s.file_id || null })),
      timeline_count: timeline.length,
      by_file_count: byFile.length,
      recommended_next_kind: recommendedKind,
      recommended_next_reason: recommendedReason,
      summary,
      timeline,
      by_file: byFile,
      generated_at: new Date().toISOString(),
      // 재료 때문에 기본보다 좁게 저장했나 — 화면이 까닭 한 줄을 보인다('self' 나만 보기 · 'listed' 재료를 다 보는 멤버만)
      narrowed: audience.vlevel === 'L1' ? 'self' : (audience.target_member_ids ? 'listed' : null),
    },
    author_id: created_by,
  });

  // 6) 사용량 기록
  try {
    await cueOrch.recordUsage(
      business_id, 'brief', res.model,
      res.input_tokens || 0,
      res.output_tokens || 0,
    );
  } catch (e) { console.warn('[brief_service] recordUsage failed:', e.message); }

  return {
    post,
    brief_meta: post.brief_meta,
    recommended_next_kind: recommendedKind,
    recommended_next_reason: recommendedReason,
  };
}

// TipTap JSON 직렬화 — 사용자가 편집 가능한 문서 구조로
function buildTipTapDoc({ summary, viewKind, timeline, byFile }) {
  const content = [];
  if (summary) {
    content.push({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '요약' }] });
    content.push({ type: 'paragraph', content: [{ type: 'text', text: summary }] });
  }
  if (viewKind === 'time' && timeline.length > 0) {
    content.push({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '시점별 정리' }] });
    for (const item of timeline) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: `${item.when || ''} — ${item.title || ''}`.trim() }],
      });
      if (item.content) {
        content.push({ type: 'paragraph', content: [{ type: 'text', text: String(item.content) }] });
      }
      if (item.source) {
        content.push({
          type: 'paragraph',
          content: [{ type: 'text', text: `출처: ${item.source}`, marks: [{ type: 'italic' }] }],
        });
      }
    }
  }
  if (byFile.length > 0) {
    content.push({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: '자료별 정리' }] });
    for (const item of byFile) {
      content.push({
        type: 'heading',
        attrs: { level: 3 },
        content: [{ type: 'text', text: String(item.source || '') }],
      });
      if (item.summary) {
        content.push({ type: 'paragraph', content: [{ type: 'text', text: String(item.summary) }] });
      }
      if (Array.isArray(item.key_points) && item.key_points.length > 0) {
        content.push({
          type: 'bulletList',
          content: item.key_points.map(kp => ({
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: String(kp) }] }],
          })),
        });
      }
    }
  }
  return { type: 'doc', content };
}

function buildPlainText({ summary, viewKind, timeline, byFile }) {
  const parts = [];
  if (summary) parts.push(summary);
  if (viewKind === 'time' && timeline.length > 0) {
    parts.push('## 시점별');
    for (const item of timeline) {
      parts.push(`- ${item.when || ''} ${item.title || ''}: ${item.content || ''}`);
    }
  }
  if (byFile.length > 0) {
    parts.push('## 자료별');
    for (const item of byFile) {
      parts.push(`### ${item.source || ''}`);
      if (item.summary) parts.push(item.summary);
      if (Array.isArray(item.key_points)) parts.push(...item.key_points.map(p => `- ${p}`));
    }
  }
  return parts.join('\n');
}

module.exports = { buildAndCreatePost, extractFileText };
