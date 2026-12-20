// OpenAI(ChatGPT 광고) 측정 픽셀 — «켜졌나» 판정 한 곳 (2026-12-20 · docs/marketing/AD_MEASUREMENT_DESIGN.md §4-2·§7 B1).
//
// ★ 켜지는 조건 = Pixel ID 가 있고(모양 맞음) ∧ 처리방침 공지 시작(openai_pixel_notice_at)부터 7일이 지난 날(한국 날짜 0시)부터.
//   처리방침 제10조 «시행 7일 전 서비스 공지» 를 날짜 계산으로 지킨다 — 사람이 날짜를 기억해 켜지 않는다(Irene 12-20 «날짜 자동»).
// ★ 공지 시작 시각은 배포가 새 화면·서버를 띄운 **뒤에** 한 번 적는다(scripts/migrate-openai-pixel.js --start-notice, 배포 post_restart).
//   먼저 적으면 처리방침 화면에 새 조항이 뜨기 전부터 7일을 세게 된다. 관리자 화면에는 바꾸는 문이 없다(앞당기기 금지).
// ★ 공개 응답(/api/platform/info)에는 켜졌을 때만 ID 를 싣는다 — 화면은 ID 가 있으면 싣고 없으면 안 싣는다(판정은 서버 한 곳).
const NOTICE_DAYS = 7;
const ID_RE = /^[A-Za-z0-9]{10,40}$/;
const KST_MS = 9 * 3600 * 1000;

function validPixelId(v) {
  const s = String(v || '').trim();
  return ID_RE.test(s) ? s : null;
}

/** 공지 시작 시각 → 시행일(한국 날짜 'YYYY-MM-DD'). 없으면 null. */
function effectiveDateOf(noticeAt) {
  if (!noticeAt) return null;
  const t = new Date(noticeAt).getTime();
  if (!Number.isFinite(t)) return null;
  const k = new Date(t + KST_MS);   // 한국 시각의 날짜
  const d = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + NOTICE_DAYS));
  return d.toISOString().slice(0, 10);
}

/** 시행일 0시(한국) 의 UTC 시각 */
function effectiveStartMs(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return Date.UTC(y, m - 1, d) - KST_MS;
}

/** platform_settings 행 → 상태. live = 지금 실어도 되나. */
function pixelState(row, now = new Date()) {
  const id = validPixelId(row && row.openai_pixel_id);
  const noticeAt = (row && row.openai_pixel_notice_at) || null;
  const effective = effectiveDateOf(noticeAt);
  const reached = !!effective && now.getTime() >= effectiveStartMs(effective);
  return {
    pixel_id: id,
    notice_at: effective ? new Date(noticeAt).toISOString() : null,   // 잘못된 날짜 값이면 null(공개 /info 가 500 이 되지 않게 — Fable 비차단 지적)
    effective,
    live: !!id && reached,
    status: !id ? 'off' : !effective ? 'no_notice' : reached ? 'live' : 'waiting',
  };
}

/** 공개 응답에 실을 ID — 켜졌을 때만 */
function publicPixelId(row, now = new Date()) {
  const s = pixelState(row, now);
  return s.live ? s.pixel_id : null;
}

module.exports = { NOTICE_DAYS, validPixelId, effectiveDateOf, effectiveStartMs, pixelState, publicPixelId };
