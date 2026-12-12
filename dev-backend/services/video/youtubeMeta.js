// 완성 영상의 유튜브 제목·설명·태그 + 영문 제목·요약 + SNS 채널 본문 — LLM 한 번(§21.8 비차단 4·11).
//   만드는 때: 작업자 /complete 로 awaiting_link 가 된 직후(커밋 뒤 setImmediate) · 관리자 [메타 다시 만들기].
//   저장: video_projects.youtube_meta JSON — 발행(링크=발행)이 여기서 SNS 본문을 꺼낸다(발행 순간에 LLM 을 부르지 않는다).
//   설명 끝 주소·SNS 링크는 환경 무관 https://planq.kr 고정(차단 2).
const { callLLM } = require('../llm');
const { VideoProject, VideoVersion } = require('../../models');
const FC = require('./featureCatalog');

const SITE = 'https://planq.kr';
const SNS = ['threads', 'instagram', 'facebook', 'linkedin'];
const MAX = { threads: 450, instagram: 2000, facebook: 3000, linkedin: 2800 };

/** 대본에서 화면에 나오는 말만 모은다(제목·훅·옆 글·자막·키네틱 줄) */
function scriptText(script) {
  const out = [];
  const push = (x) => { const s = String(x || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(); if (s) out.push(s); };
  if (!script) return '';
  push(script.title); push(script.hook); push(script.concept);
  for (const sc of script.scenes || []) {
    if (sc.side) { push(sc.side.kicker); push(sc.side.title); }
    for (const v of Object.values(sc.captions || {})) push(v);
    for (const l of sc.lines || []) push(l && l.text);
    push(sc.say);
  }
  return [...new Set(out)].join('\n').slice(0, 8000);
}

const SYSTEM = [
  'You write YouTube and social copy for PlanQ, a Korean B2B SaaS that unifies client chat, tasks, documents, meetings and billing.',
  'Input: the feature, the video type (explainer = 60-90s landscape tutorial, short = 20-30s vertical), and the on-screen text of the video.',
  'Only state facts present in the input. No prices, no promises, no competitor names, no emojis overload (max 2 per text).',
  'Return JSON: {"title": Korean YouTube title ≤ 70 chars (shorts end with " #Shorts"), "description": Korean description 3-6 short lines, last line exactly "' + SITE + '",',
  ' "tags": 5-10 Korean/English keywords, "title_en": English title ≤ 70 chars, "summary_ko": Korean 1-2 sentences ≤ 180 chars, "summary_en": English 1-2 sentences ≤ 180 chars,',
  ' "sns": {"threads": Korean ≤ 400 chars, "instagram": Korean ≤ 600 chars, "facebook": Korean ≤ 600 chars, "linkedin": Korean professional tone ≤ 900 chars}}.',
  // 해시태그·링크는 서버가 채널 규칙으로 붙인다(docs/SNS_AUTOPILOT_DESIGN.md §4 · services/social/hashtags)
  'SNS texts must NOT contain hashtags or URLs — the server appends them.',
].join('\n');

function clip(s, n) { return String(s || '').replace(/\u0000/g, '').trim().slice(0, n); }
function noUrl(s) { return String(s || '').replace(/https?:\/\/\S+/gi, '').replace(/[ \t]+\n/g, '\n').trim(); }

/** LLM 결과를 정리 — 모자라면 null(사람이 [메타 다시 만들기]) */
function normalize(j, project) {
  if (!j || typeof j !== 'object') return null;
  let title = clip(j.title, 100);
  if (!title) return null;
  if (project.variant === 'short' && !/#shorts/i.test(title)) title = `${title.slice(0, 90)} #Shorts`;
  let description = clip(j.description, 4500);
  if (!description.endsWith(SITE)) description = `${description}\n\n${SITE}`.trim();
  const tags = (Array.isArray(j.tags) ? j.tags : []).map((t) => clip(t, 40)).filter(Boolean).slice(0, 12);
  const sns = {};
  for (const p of SNS) { const b = noUrl(clip(j.sns && j.sns[p], MAX[p])); if (b) sns[p] = b; }
  return {
    title, description, tags,
    title_en: clip(j.title_en, 200) || null,
    summary_ko: clip(j.summary_ko, 600) || null,
    summary_en: clip(j.summary_en, 600) || null,
    sns,
  };
}

/** 그 요청의 승인된 판 대본으로 메타를 만들어 저장한다. 실패하면 { ok:false, reason } (저장 안 함) */
async function generateYoutubeMeta(projectId) {
  const p = await VideoProject.findByPk(projectId);
  if (!p) return { ok: false, reason: 'not_found' };
  const v = p.approved_version_id ? await VideoVersion.findByPk(p.approved_version_id) : null;
  const text = scriptText(v && v.script);
  const f = p.feature_key ? FC.byKey[p.feature_key] : null;
  const user = [
    `기능: ${f ? `${f.ko} / ${f.en}` : p.title}`,
    `종류: ${p.variant || 'explainer'}`,
    f ? `기능 설명: ${f.brief}` : (p.brief ? `요청 설명: ${p.brief}` : ''),
    '영상 화면 글:', text || '(없음)',
  ].filter(Boolean).join('\n');
  const r = await callLLM({ purpose: 'video_youtube_meta', json: true, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] });
  if (r.fallback || !r.content) return { ok: false, reason: 'llm_unavailable' };
  let j; try { j = JSON.parse(r.content); } catch { return { ok: false, reason: 'llm_bad_json' }; }
  const meta = normalize(j, p);
  if (!meta) return { ok: false, reason: 'llm_incomplete' };
  meta.generated_at = new Date().toISOString();
  await p.update({ youtube_meta: meta });
  return { ok: true, meta };
}

module.exports = { generateYoutubeMeta, scriptText, normalize, SITE, SNS };
