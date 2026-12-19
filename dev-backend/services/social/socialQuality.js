// 게시물 내용 지문 — 한 곳 (docs/SNS_MARKETING_STRATEGY.md F3-1).
//   content_sha256 = 정해진 순서의 {provider, lang, kind, body, first_comment, link_url, link_mode, 카드 글 전부(순서대로 · 그림 파일 포함), 영상이면 version_id·marketing_video_id}.
//   서버가 계산해 초안 응답으로 돌려주고, attest 는 그 값을 그대로 되돌려야 받는다(다르면 409 stale_content).
//   자리 시각에 다시 계산해 다르면 자동 승인 안 함. 저장·승인·화면이 이 함수 하나를 같이 쓴다.
const crypto = require('crypto');

const s = (v) => (v == null ? null : String(v));

function cardsOf(media) {
  if (!Array.isArray(media)) return [];
  return media.map((m) => {
    const c = m && m.card && typeof m.card === 'object' ? m.card : null;
    // 카드 글은 키 순서를 고정해 싣는다(저장 순서가 바뀌어도 같은 지문)
    const card = c ? Object.keys(c).sort().reduce((o, k) => { o[k] = Array.isArray(c[k]) ? c[k].map(s) : s(c[k]); return o; }, {}) : null;
    return { card, file: s(m && m.file), nfile: s(m && m.nfile) };
  });
}

function canonical(post) {
  const media = post.media;
  const video = media && !Array.isArray(media) && typeof media === 'object' ? media : null;
  return [
    s(post.provider), s(post.lang || 'ko'), s(post.kind),
    s(post.body), s(post.first_comment), s(post.link_url), s(post.link_mode),
    cardsOf(media),
    video ? { version_id: s(video.version_id), video_project_id: s(video.video_project_id), aspect: s(video.aspect) } : null,
    s(post.marketing_video_id),
  ];
}

/** @param {object} post — SocialPost 행(또는 같은 칸을 가진 객체) */
function contentHash(post) {
  return crypto.createHash('sha256').update(JSON.stringify(canonical(post))).digest('hex');
}

// 품질 기록의 rubric 은 숫자·정해진 값만 남긴다(상황판 글이 화면·로그로 새어 들지 않게)
const RUBRIC_KEYS = ['hook', 'clarity', 'accuracy', 'persona', 'tone', 'cta', 'sensitive', 'overall'];
function sanitizeRubric(r) {
  const out = {};
  if (!r || typeof r !== 'object') return out;
  for (const k of RUBRIC_KEYS) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(10, Math.round(v * 10) / 10));
    else if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

module.exports = { contentHash, sanitizeRubric, RUBRIC_KEYS };
