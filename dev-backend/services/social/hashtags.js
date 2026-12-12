// 채널별 해시태그 — 서버가 규칙으로 붙인다 (docs/SNS_AUTOPILOT_DESIGN.md §4). LLM 을 부르지 않는 순수 함수.
//   재료 = youtube_meta.tags. 맨 앞 #PlanQ 고정 → 태그마다 공백·문장부호 제거(글자·숫자·_ 만, 한글 유지) · 30자 넘으면 버림 · 대소문자 무시 중복 제거.
//   이미 만들어 둔 메타의 SNS 글 끝 해시태그 줄은 stripTrailingHashtags 로 걷어내고 다시 붙인다(메타를 다시 만들지 않는다).
//   길이가 넘치면 버리는 순서: 해시태그(뒤에서부터) → 본문 끝(마지막 공백·줄바꿈에서 끊고 «…»). 링크는 끝까지 남긴다.

const MAX_TAG = 30;

/** 태그 목록 → ['#PlanQ', '#Qtask', …] */
function toHashtags(tags) {
  const out = ['#PlanQ'];
  const seen = new Set(['planq']);
  for (const t of Array.isArray(tags) ? tags : []) {
    const w = String(t || '').normalize('NFC').replace(/[^\p{L}\p{N}_]/gu, '');
    if (!w || w.length > MAX_TAG) continue;
    const k = w.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(`#${w}`);
  }
  return out;
}

/** 본문 끝의 해시태그(줄·꼬리 낱말)를 걷어낸다 */
function stripTrailingHashtags(text) {
  return String(text || '').replace(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u, '').trim();
}

/** 본문 끝을 room 안으로 — 마지막 공백·줄바꿈에서 끊고 «…» */
function cutBody(body, room, measure) {
  if (measure(body) <= room) return body;
  let lo = 0;
  let hi = body.length;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (measure(`${body.slice(0, mid)}…`) <= room) lo = mid; else hi = mid - 1; }
  let cut = body.slice(0, lo);
  const sp = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'));
  if (sp > lo * 0.5) cut = cut.slice(0, sp);
  cut = cut.replace(/\s+$/, '');
  return cut ? `${cut}…` : '';
}

/**
 * 본문 + 링크 + 해시태그를 상한 안으로 짓는다.
 * @param {{body:string, link?:string|null, tags?:string[], max:number, bytes?:boolean}} o — bytes=true 면 UTF-8 바이트로 잰다(유튜브 설명)
 * @returns {string}
 */
function fitWithTags({ body, link = null, tags = [], max, bytes = false }) {
  const measure = bytes ? (s) => Buffer.byteLength(s, 'utf8') : (s) => s.length;
  const join = (b, tg) => [b, link, tg.length ? tg.join(' ') : null].filter((x) => x).join('\n\n');
  let tg = [...tags];
  let b = String(body || '').trim();
  while (tg.length && measure(join(b, tg)) > max) tg = tg.slice(0, -1);
  if (measure(join(b, tg)) > max) {
    const rest = measure(join('', tg)) + (link || tg.length ? measure('\n\n') : 0);
    b = cutBody(b, Math.max(0, max - rest), measure);
  }
  return join(b, tg);
}

module.exports = { toHashtags, stripTrailingHashtags, fitWithTags };
