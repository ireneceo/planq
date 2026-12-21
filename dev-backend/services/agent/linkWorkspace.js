// AI 앱(ChatGPT·Claude)에 돌려주는 PlanQ 화면 주소에 워크스페이스(?ws=)를 싣는다 — 한 곳 (2026-12-21)
//
// Irene: *"링크 눌러도 볼 수 없어. 이거 플랜큐에 고치게 해"* — create_mail_reply_draft 가 준
//   https://planq.kr/mail?thread=4814&reply=1 을 눌렀는데, 그 브라우저는 다른 워크스페이스(21)에 있어서
//   메일이 404 → «다른 워크스페이스» 안내로 떨어졌다(운영 nginx 기록 11:59:04 실측). 연결(grant)은 워크스페이스
//   하나에 묶여 있는데, 주소에는 그 번호가 없었다.
//   알림·메일 링크가 이미 쓰는 규칙(services/notification_link.withWorkspace · 화면 utils/workspaceLink ·
//   브라우저 탭 고정 utils/popout.seedTabPinFromBootUrl)을 그대로 탄다 — 새 규칙을 만들지 않는다.
//
// 바꾸는 것: 값 **전체**가 이 PlanQ 앱 주소인 문자열만(url·upload_url·manual_upload_url 등 칸 이름과 무관).
//   글 안에 섞인 주소(안내문·curl 명령)·/agent/ (올리기 문)·/api/·/admin 은 건드리지 않는다.
//   이미 ws 가 있으면 그 값으로 덮지 않는다(도구가 일부러 다른 워크스페이스를 가리킬 일은 없지만 닫힌 쪽).
const cfg = require('../agent_oauth/config');
const { withWorkspace } = require('../notification_link');

function appOrigin() {
  try { return new URL(cfg.APP_URL).origin; } catch { return null; }
}

function linkOne(s, businessId, origin) {
  if (typeof s !== 'string' || !origin || !s.startsWith(`${origin}/`) || /\s/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.pathname.startsWith('/agent/') || u.searchParams.has('ws')) return s;
  } catch { return s; }
  return withWorkspace(s, businessId);
}

/** 결과(객체·배열)를 새로 만들어 돌려준다 — 원본(멱등 원장에 저장되는 값)은 바꾸지 않는다. */
function linkWorkspaceUrls(value, businessId, depth = 0) {
  const bid = Number(businessId);
  if (!Number.isInteger(bid) || bid <= 0) return value;
  const origin = appOrigin();
  const walk = (v, d) => {
    if (typeof v === 'string') return linkOne(v, bid, origin);
    if (d > 8 || v === null || typeof v !== 'object' || v instanceof Date || Buffer.isBuffer(v)) return v;
    if (Array.isArray(v)) return v.map((x) => walk(x, d + 1));
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = walk(x, d + 1);
    return out;
  };
  return walk(value, depth);
}

module.exports = { linkWorkspaceUrls };
