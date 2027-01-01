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
/**
 * 워크스페이스 번호를 **엄격히** 읽는다 — 한 곳(2026-12-19 Fable 3차 FAIL: 주소 `6e3`·`6.5` 를 Number() 는 6000·6.5 로,
 *   처리부 parseInt 는 6 으로 읽어 «멤버 아닌 곳» 판정으로 ws6 대표 전용 문이 열렸다).
 *   없음(undefined·null·'') → null · 양의 정수(숫자) 또는 `^[1-9]\d*$` 문자열 → 그 수 · 그 밖 → NaN(«값이 왔는데 번호가 아님»).
 */
function strictBusinessId(v) {
  if (v === undefined || v === null || v === '') return null;
  if (Array.isArray(v)) return NaN;
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? v : NaN;
  const s = String(v);
  return /^[1-9]\d{0,14}$/.test(s) ? Number(s) : NaN;
}

async function bypass(platformRole, userId, businessId) {
  if (platformRole !== 'platform_admin') return false;
  const bid = strictBusinessId(businessId);
  if (Number.isNaN(bid)) return false;          // 값이 왔는데 번호 모양이 아님 — 통과시키지 않는다(3차 FAIL)
  if (bid === null || !userId) return true;     // 번호 자체가 없음 — 종전(플랫폼 통과)
  return !(await canEnter(userId, bid));
}

/**
 * 첫 겹 — authenticateToken·optionalAuth 가 req.user 를 만든 직후 부른다.
 *   플랫폼 관리자이면 platform_staff 를 박고, 플랫폼 운영 주소도 아니고 «들어가 있지 않은 워크스페이스» 도 아니면 역할을 내린다.
 *   같은 요청에서 여러 번 불려도 결과가 같다(req.user 를 다시 만들 때마다 다시 판정).
 */
const toIds = (raw) => {
  const out = new Set();
  for (const r of raw) {
    const n = strictBusinessId(r);
    if (n !== null && !Number.isNaN(n)) out.add(n);
  }
  return [...out];
};
/** 주소의 워크스페이스 번호 자리 값(원문) — 있는 것만. */
function pathBusinessRaw(req) {
  const raw = [req.params?.businessId, req.params?.business_id];
  const base = String(req.baseUrl || '');
  if (base === '/api/businesses' || base.endsWith('/api/businesses')) raw.push(req.params?.id);
  return raw.filter((v) => v !== undefined && v !== null && v !== '');
}
/** 주소(경로)가 가리키는 워크스페이스 번호 — :businessId · :business_id · /api/businesses/:id. 쿼리·본문은 여기 없다. */
function pathBusinessIds(req) {
  return toIds(pathBusinessRaw(req));
}
/** 요청에 실린 워크스페이스 번호 모두(중복 제거) — 주소 + query · body · extractBusinessId 결과. */
function requestBusinessIds(req, extractBusinessId) {
  const raw = [...pathBusinessIds(req), req.query?.business_id, req.body?.business_id];
  if (typeof extractBusinessId === 'function') raw.push(extractBusinessId(req));
  return toIds(raw);
}

async function settleRequestRole(req, extractBusinessId) {
  const u = req && req.user;
  if (!u || u.platform_role !== 'platform_admin') return;
  u.platform_staff = true;
  if (isPlatformSurface(req)) return;
  // ★ 플랫폼 관리자 통과를 남기는 것은 **주소가 멤버 아닌 워크스페이스를 가리킬 때뿐**이다(2026-12-19 Fable 게이트 재판정 FAIL — 권고 방향):
  //   ① 요청에 실린 번호(주소·쿼리·본문) 중 하나라도 «내가 들어가 있는 곳» 이면 내린다 — `?business_id=7` 로 멤버인 ws6 문을 풀던 것(1차 FAIL).
  //   ② 쿼리·본문 번호만으로는 풀지 않는다 — 항목 주소(/api/projects/:id/…)는 경로에 워크스페이스가 없어 `?business_id=<멤버 아닌 곳>` 하나로
  //      «멤버 아닌 곳» 으로 읽혀 관리자 전용 쓰기(이력 삭제 실측 200)가 열렸다(재판정 FAIL). 경로 번호가 없으면 내린다(번호 0개 = 옛 동작 그대로).
  //   ③ 주소 번호 자리에 번호 모양이 아닌 값(`6e3`·`6.5`·`06`)이 오면 «멤버 아닌 곳» 으로 읽지 않고 내린다(3차 FAIL — 처리부 parseInt 는 6 으로 읽는다).
  if (pathBusinessRaw(req).some((v) => Number.isNaN(strictBusinessId(v)))) { u.platform_role = 'user'; return; }
  const all = requestBusinessIds(req, extractBusinessId);
  for (const id of all) { if (await canEnter(u.id, id)) { u.platform_role = 'user'; return; } }
  if (pathBusinessIds(req).length) return;   // 주소가 멤버 아닌 워크스페이스 — 복구·감사 통과 유지
  u.platform_role = 'user';
}

/** requireRole('platform_admin') 을 통과한 요청 — 플랫폼 운영 문이므로 역할을 되돌린다. */
function restoreForPlatformSurface(req) {
  if (req && req.user && req.user.platform_staff === true) req.user.platform_role = 'platform_admin';
}

/** 계정 자체가 운영자인가 — DB 에서 읽은 User 행에만 쓴다(요청의 req.user 는 워크스페이스 안에서 역할이 내려가 있다). */
const isStaffAccount = (user) => !!user && user.platform_role === 'platform_admin';

module.exports = { isStaffAccount, strictBusinessId, requestBusinessIds, pathBusinessIds, isPlatformSurface, isPlatformStaff, realPlatformRole, bypass, settleRequestRole, restoreForPlatformSurface };
