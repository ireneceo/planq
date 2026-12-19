// 플랫폼 관리자 권한이 «살아 있는» 곳 — 한 곳 (2026-12-19 · Irene «아이린을 그냥 멤버로 · 참여된 채팅만 보게» · Fable 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §6)
//
// 규칙 한 문장: 플랫폼 관리자 권한은 ① 플랫폼 운영 문(`requireRole('platform_admin')` · `/api/admin/*`)
//   ② 요청이 «내가 들어가 있지 않은(멤버·활성 고객이 아닌) 워크스페이스» 를 밝혔을 때만 산다.
//   그 밖 — 내가 멤버·고객인 워크스페이스, 워크스페이스를 밝히지 않은 요청 — 에서는 보통 사용자다.
//
// 두 겹:
//   첫 겹  middleware/auth.js — 요청 동안 `req.user.platform_role` 을 'user' 로 내리고, 실제 표시는 `req.user.platform_staff`.
//          (라우트 안 직접 비교 수백 줄이 고치지 않아도 «닫히는 쪽» 으로 실패한다.)
//          `requireRole('platform_admin')` 을 통과하면 그 요청은 플랫폼 운영 문이라 역할을 되돌린다.
//   둘째 겹 middleware/access_scope.getUserScope — 멤버·고객인 워크스페이스면 플랫폼 통과 없이 멤버십 판정.
//
// ★ 역할을 내리는 조건·플랫폼 운영 문 목록을 바꾸는 것은 Fable design (설계 §9).
const { canEnter } = require('./workspaceMembership');

/** 요청 주소가 플랫폼 운영 문인가 — `/api/admin` 아래. (requireRole 로 지키는 다른 문은 requireRole 이 되돌린다.) */
function isPlatformSurface(req) {
  const url = String((req && (req.originalUrl || req.url)) || '');
  return url === '/api/admin' || url.startsWith('/api/admin/') || url.startsWith('/api/admin?');
}

/** 실제 플랫폼 관리자 계정인가 — 요청 동안 역할이 내려가도 바뀌지 않는 표시. «플랫폼 업무» 문(입금 확인·시스템 템플릿 등)은 이것을 본다. */
function isPlatformStaff(req) {
  const u = req && req.user;
  if (!u) return false;
  return u.platform_staff === true || u.platform_role === 'platform_admin';
}

/** 실제 역할 문자열 — getUserScope 에 넘길 때(둘째 겹이 멤버십으로 다시 가른다). */
function realPlatformRole(req) {
  return isPlatformStaff(req) ? 'platform_admin' : ((req && req.user && req.user.platform_role) || null);
}

/**
 * 이 워크스페이스에서 플랫폼 관리자 통과를 쓰는가 — 플랫폼 관리자 ∧ (워크스페이스를 모름 ∨ 들어가 있지 않음).
 * 워크스페이스를 모르면(businessId 없음) 종전 통과를 둔다 — 호출부가 워크스페이스 없이 묻는 곳은 플랫폼 문뿐이다.
 */
async function bypass(platformRole, userId, businessId) {
  if (platformRole !== 'platform_admin') return false;
  const bid = Number(businessId);
  if (!Number.isInteger(bid) || bid <= 0 || !userId) return true;
  return !(await canEnter(userId, bid));
}

/**
 * 첫 겹 — authenticateToken·optionalAuth 가 req.user 를 만든 직후 부른다.
 *   플랫폼 관리자이면 platform_staff 를 박고, 플랫폼 운영 주소도 아니고 «들어가 있지 않은 워크스페이스» 도 아니면 역할을 내린다.
 *   같은 요청에서 여러 번 불려도 결과가 같다(req.user 를 다시 만들 때마다 다시 판정).
 */
/** 요청에 실린 워크스페이스 번호 모두(중복 제거) — params.businessId·business_id · /api/businesses/:id · query · body · extractBusinessId 결과. */
function requestBusinessIds(req, extractBusinessId) {
  const raw = [req.params?.businessId, req.params?.business_id, req.query?.business_id, req.body?.business_id];
  const base = String(req.baseUrl || '');
  if (base === '/api/businesses' || base.endsWith('/api/businesses')) raw.push(req.params?.id);
  if (typeof extractBusinessId === 'function') raw.push(extractBusinessId(req));
  const out = new Set();
  for (const r of raw) {
    const n = Number(Array.isArray(r) ? r[0] : r);
    if (Number.isFinite(n) && n > 0) out.add(n);
  }
  return [...out];
}

async function settleRequestRole(req, extractBusinessId) {
  const u = req && req.user;
  if (!u || u.platform_role !== 'platform_admin') return;
  u.platform_staff = true;
  if (isPlatformSurface(req)) return;
  // ★ 요청에 실린 워크스페이스 번호를 **전부** 본다(2026-12-19 Fable 게이트 FAIL 차단 1):
  //   extractBusinessId 는 query·body 를 /api/businesses/:id 보다 먼저 봐서, 멤버인 ws6 주소에 `?business_id=7`(멤버 아님)을 붙이면
  //   첫 겹이 «멤버 아닌 곳» 으로 읽고 platform_admin 을 유지했다 → 멤버 세션이 쿼리 하나로 자기 역할을 owner 로 올렸다.
  //   하나라도 «내가 들어가 있는 곳» 이면 내린다. 번호가 하나도 없으면(예: /api/users/me) 내린다 — 옛 동작 그대로.
  const ids = requestBusinessIds(req, extractBusinessId);
  if (ids.length) {
    let anyMember = false;
    for (const id of ids) { if (await canEnter(u.id, id)) { anyMember = true; break; } }
    if (!anyMember) return;   // 실린 번호가 전부 멤버 아닌 워크스페이스 — 복구·감사 통과 유지
  }
  u.platform_role = 'user';
}

/** requireRole('platform_admin') 을 통과한 요청 — 플랫폼 운영 문이므로 역할을 되돌린다. */
function restoreForPlatformSurface(req) {
  if (req && req.user && req.user.platform_staff === true) req.user.platform_role = 'platform_admin';
}

module.exports = { requestBusinessIds, isPlatformSurface, isPlatformStaff, realPlatformRole, bypass, settleRequestRole, restoreForPlatformSurface };
