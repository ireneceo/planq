// 완성 영상의 유튜브 제목·설명·태그 + 영문 제목·요약 + SNS 채널 본문 — LLM 한 번(§21.8 비차단 4·11).
//   만드는 때: 작업자 /complete 로 awaiting_link 가 된 직후(커밋 뒤 setImmediate) · 관리자 [메타 다시 만들기].
//   저장: video_projects.youtube_meta JSON — 발행(링크=발행)이 여기서 SNS 본문을 꺼낸다(발행 순간에 LLM 을 부르지 않는다).
//   설명 끝 주소·SNS 링크는 환경 무관 https://planq.kr 고정(차단 2).
//   글 판 2(2026-12-13 · SNS_LANG_CAROUSEL §4.7) — SNS 글에 규칙 1·2·3·4·7 + 자기검토 1번(social_draft_check) + socialLint.videoTextIssues · copy_v 2.
//     유튜브 제목·설명·태그는 «설명 첫 줄은 시청자의 문제»만 더했다(검색 표면 — 훅·질문 끝맺음은 안 맞는다). 새 계정 모드는 ko 자리 계정 스위치(없으면 켜짐).
//     copy_v 2 인 메타만 발행 때 링크 위치(link_mode)를 적는다(marketingVideo.snsBody) — 옛 메타는 다시 만들 때까지 종전대로.
const { callLLM } = require('../llm');
const { VideoProject, VideoVersion, SocialAccount } = require('../../models');
const lint = require('../social/socialLint');
const { stripTrailingHashtags } = require('../social/hashtags');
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

const COPY_V = 2;
const SYSTEM = [
  'You write YouTube and social copy for PlanQ, a Korean B2B SaaS that unifies client chat, tasks, documents, meetings and billing.',
  'Input: the feature, the video type (explainer = 60-90s landscape tutorial, short = 20-30s vertical), the on-screen text of the video, and which social channels are in new-account mode.',
  'Only state facts present in the input. No prices, no promises, no competitor names, no emojis overload (max 2 per text). No Markdown (**bold**, __underline__, # headings).',
  'Return JSON: {"title": Korean YouTube title ≤ 70 chars (shorts end with " #Shorts"), "description": Korean description 3-6 short lines, last line exactly "' + SITE + '",',
  ' "tags": 5-10 Korean/English keywords, "title_en": English title ≤ 70 chars, "summary_ko": Korean 1-2 sentences ≤ 180 chars, "summary_en": English 1-2 sentences ≤ 180 chars,',
  ' "sns": {"threads": Korean ≤ 400 chars, "instagram": Korean ≤ 600 chars, "facebook": Korean ≤ 600 chars, "linkedin": Korean professional tone ≤ 900 chars}}.',
  'YouTube description: the first line states the viewer\'s problem — never start with the product name.',
  'Rules for every "sns" text (they are auto-approved without a human, so follow all of them):',
  '1. The first line is a hook of at most 40 characters about the reader\'s problem — a relatable scene, a flipped belief, what it costs, a number from the input, or a question. No product names in the first line (PlanQ, 플랜큐, Q note, Q talk, Q task or any feature name).',
  '2. Each channel opens with a different hook where possible.',
  '3. One target reaction per channel, asked for in the last line only: threads = replies (end with a question answerable in one line) · instagram = saves · linkedin = comments · facebook = comments.',
  '4. At least 70% of the text is the reader\'s problem and how the shown method solves it. Mention the product at most once, only in the second half. Never list 3 or more features.',
  '7. Channels in new-account mode: no link talk (링크·프로필 링크·첫 댓글·바이오) and no sales phrases (무료 체험·지금 시작·도입 문의·가입) — informative and complete on its own.',
  // 해시태그·링크는 서버가 채널 규칙으로 붙인다(docs/SNS_AUTOPILOT_DESIGN.md §4 · services/social/hashtags)
  'SNS texts must NOT contain hashtags or URLs — the server appends them.',
].join('\n');

// 자기검토 — SNS 글만 본다(제목·설명·태그는 건드리지 않는다)
const SYSTEM_CHECK = [
  'You are the editor of auto-approved social posts for a Korean B2B SaaS video. Input: the video facts, the draft "sns" texts (Korean), machine-check violations, and new-account mode per channel.',
  'Check each text against: first line ≤ 40 chars hook about the reader\'s problem with no product name · one target reaction in the last line (threads ends with a one-line question) · ≥70% reader problem/method, product name at most once and only in the second half, no 3+ feature list · new-account channels have no link talk and no sales phrases · no facts beyond the input · no hashtags, URLs or Markdown.',
  'Fix every violation and return JSON {"sns": {"threads": "...", "instagram": "...", "facebook": "...", "linkedin": "..."}} with ALL channels (unchanged ones verbatim). Keep Korean, keep each length limit (threads 400 · instagram 600 · facebook 600 · linkedin 900).',
].join('\n');

/** ko 자리 계정의 새 계정 모드 — 계정이 없으면 켜짐(§4.6) */
async function newAccountModes() {
  const accs = await SocialAccount.findAll({ where: { status: 'active', lang: 'ko', provider: SNS }, attributes: ['provider', 'new_account_mode'] });
  const out = Object.fromEntries(SNS.map((p) => [p, true]));
  for (const a of accs) out[a.provider] = a.new_account_mode !== false;
  return out;
}

const snsIssues = (sns, na) => SNS.flatMap((p) => (sns[p] ? lint.videoTextIssues(p, sns[p], { lang: 'ko', newAccount: !!na[p] }) : []));

function clip(s, n) { return String(s || '').replace(/\u0000/g, '').trim().slice(0, n); }
function noUrl(s) { return String(s || '').replace(/https?:\/\/\S+/gi, '').replace(/[ \t]+\n/g, '\n').trim(); }
// 마크다운 강조·제목 걷기(socialDraft.stripMarkdown 과 같은 규칙) · 끝 해시태그 걷기
function plain(s) {
  return stripTrailingHashtags(String(s || '')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(^|[^\w])__([^_\n]+)__(?!\w)/g, '$1$2')
    .replace(/^([ \t]*)#{1,6}[ \t]+/gm, '$1')).trim();
}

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
  for (const p of SNS) { const b = plain(noUrl(clip(j.sns && j.sns[p], MAX[p]))); if (b) sns[p] = b; }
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
  const na = await newAccountModes();
  const user = [
    `기능: ${f ? `${f.ko} / ${f.en}` : p.title}`,
    `종류: ${p.variant || 'explainer'}`,
    f ? `기능 설명: ${f.brief}` : (p.brief ? `요청 설명: ${p.brief}` : ''),
    `새 계정 모드 채널: ${SNS.filter((x) => na[x]).join(', ') || '(없음)'}`,
    '영상 화면 글:', text || '(없음)',
  ].filter(Boolean).join('\n');
  const r = await callLLM({ ctx: { platform: true }, purpose: 'video_youtube_meta', json: true, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] });
  if (r.fallback || !r.content) return { ok: false, reason: 'llm_unavailable' };
  let j; try { j = JSON.parse(r.content); } catch { return { ok: false, reason: 'llm_bad_json' }; }
  const meta = normalize(j, p);
  if (!meta) return { ok: false, reason: 'llm_incomplete' };
  // 자기검토 1번 — 기계 위반과 함께 SNS 글만 다시 받는다. 고친 글은 위반이 늘지 않고 채널이 빠지지 않을 때만 받는다
  let issues = snsIssues(meta.sns, na);
  const before = lint.codes(issues);
  const rv = await callLLM({ ctx: { platform: true }, purpose: 'social_draft_check', json: true, messages: [{ role: 'system', content: SYSTEM_CHECK }, { role: 'user', content: JSON.stringify({
    facts: user, sns: meta.sns, new_account: na, lint_violations: issues.map((x) => ({ code: x.code, channel: x.provider, detail: x.detail })),
  }) }] }).catch(() => null);
  if (rv && !rv.fallback && rv.content) {
    try {
      const jr = JSON.parse(rv.content);
      const revised = {};
      for (const x of SNS) { const b = plain(noUrl(clip(jr.sns && jr.sns[x], MAX[x]))); if (b) revised[x] = b; }
      const revIssues = snsIssues(revised, na);
      if (Object.keys(revised).length >= Object.keys(meta.sns).length && revIssues.length <= issues.length) { meta.sns = revised; issues = revIssues; }
    } catch { /* 고친 글이 깨졌으면 첫 글 그대로 */ }
  }
  meta.copy_v = COPY_V;
  meta.sns_lint = { before, after: lint.codes(issues), new_account: na };
  meta.generated_at = new Date().toISOString();
  await p.update({ youtube_meta: meta });
  return { ok: true, meta };
}

module.exports = { generateYoutubeMeta, scriptText, normalize, snsIssues, SITE, SNS, COPY_V };
