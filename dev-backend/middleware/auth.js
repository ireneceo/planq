const { verifyAccess } = require('../services/accessToken');
const User = require('../models/User');

// ─────────────────────────────────────────────
// HTTP status 정책 (RFC 7235 / 7231)
//   401 Unauthorized  — 신원 미확인/실패: 토큰 없음, 만료, 위조, 사용자 없음
//                       → 프론트는 refresh 시도 후 재시도
//   403 Forbidden     — 신원 확인됐으나 자원 접근 거부: 정지된 계정, 권한 부족
//                       → 프론트는 refresh 시도하지 않음 (해도 통과 안 됨)
//
// 모든 응답에 `code` 필드를 같이 보내서 프론트/관제에서 구분 가능하게 한다.
// ─────────────────────────────────────────────

const authenticateToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Access token required',
      code: 'no_token',
    });
  }

  // Cue PC 연결 프로그램 열쇠(pqcl_)는 사람 로그인 문에 못 들어온다(5단계 §2-2) — JWT 가 아니어서 어차피 실패하지만 이름으로 먼저 닫는다.
  //   ★ 여기서 DB 에 아무것도 쓰지 않는다(감사 행 X) — 무인증 요청이 플래그와 무관하게 행을 쌓을 수 있었다(Fable 12-20 FAIL 차단 1 · «꺼지면 기존 길 DB 0»).
  if (token.startsWith('pqcl_')) {
    return res.status(401).json({ success: false, message: 'Invalid token', code: 'invalid_token' });
  }

  // JWT verify 만 별도 try — 위조/만료 vs DB 에러를 분리해서 다룬다.
  let decoded;
  try {
    // 서명 → 용도(kind) → 방금 끊긴 기기·사람인가. 확인은 services/accessToken 한 곳(소켓·점검 모드·문의도 같은 함수).
    //   용도가 박힌 토큰(이미지 등)은 1차로 서명 열쇠가 달라 막히고, 여기서 이름으로 한 번 더 막는다.
    decoded = verifyAccess(token);
  } catch (error) {
    if (error.code === 'wrong_token_kind') {
      return res.status(401).json({ success: false, message: 'Invalid token', code: 'wrong_token_kind' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Token expired',
        code: 'token_expired',
      });
    }
    // JsonWebTokenError, NotBeforeError, signature mismatch 등
    return res.status(401).json({
      success: false,
      message: 'Invalid token',
      code: 'invalid_token',
    });
  }

  // DB 조회 — 에러는 글로벌 errorHandler 로 위임 (403 으로 위장 금지)
  try {
    const user = await User.findByPk(decoded.userId || decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User not found',
        code: 'user_not_found',
      });
    }

    // 게스트 그림자 User 는 일반 인증 표면에 들어올 수 없다 (#259).
    // 정상 발급 경로(login·register·refresh·oauth)는 이미 막혀 있지만, JWT 가 어떤 경로로든
    // 생기면 여기가 최종 방어선이다. **토큰이 유효한 것과 들어와도 되는 것은 다르다.**
    // 게스트의 유일한 입구는 `/api/guest/:token` 이고 그 검증은 services/guest_link.js 가 한다.
    if (user.is_guest) {
      return res.status(403).json({
        success: false,
        message: 'Guest account cannot use this surface',
        code: 'guest_not_allowed',
      });
    }

    if (user.status !== 'active') {
      // 신원은 확인됨 — refresh 해도 풀리지 않음 → 403 + 명시적 code
      return res.status(403).json({
        success: false,
        message: 'Account suspended',
        code: 'account_suspended',
      });
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      platform_role: user.platform_role,
      // 표시 언어 — 서버가 만드는 사용자 노출 문자열(통계 인사이트 카드 등)의 해석 기준.
      //   ★ 여태 실려 있지 않아 `req.user.language` 를 읽는 곳(routes/posts.js:477 등)이
      //     전부 undefined 를 받아 **언제나 한국어**로 떨어졌다.
      language: user.language || 'ko',
      // 타임존 — 서버가 사람에게 보여줄 시각을 만들 때의 기준.
      //   services/insights.js 가 'Asia/Seoul' 을 박아 두고 있었다.
      timezone: user.timezone || null,
      // 활성 워크스페이스 — 여태 여기에 안 실려 `req.user.active_business_id` 를 읽는 라우트가
      // 전부 undefined 를 받았다(Cue 는 그 탓에 워크스페이스 전환을 못 따라가고 첫 멤버십에 고정).
      //   ⚠️ 이 값은 "사용자가 마지막으로 고른 워크스페이스" 일 뿐 권한 근거가 아니다.
      //      switch-workspace 가 저장 시점에 멤버십을 검증하지만 그 뒤 멤버 해제·워크스페이스
      //      삭제로 stale 이 될 수 있다 → 소비처는 반드시 생존·멤버십을 재확인할 것.
      active_business_id: user.active_business_id || null,
      // 사칭(impersonate) 토큰이면 사칭한 관리자 id — 사칭 중에는 대상 사용자의 정본(워크스페이스)을 바꾸지 않는다
      //   (docs/WORKSPACE_SCOPE_DESIGN.md C4). 여태 토큰에만 있고 req.user 에 안 실려 판정할 수 없었다.
      impersonator: decoded.impersonator || null,
      // 로그인 기기(login_devices.id) — 본인 확인·«지금 기기». 옛 토큰·대리 로그인에는 없다
      did: decoded.did || null,
    };

    // 창이 믿는 워크스페이스(X-Workspace-Id)를 정본과 대조해 req 에 싣는다 — 설계 C2·C3 (middleware/workspaceContext)
    try { require('./workspaceContext').observe(req, user.active_business_id); }
    catch (e) { console.warn('[authenticateToken workspaceContext]', e.message); }
    // 고정 창(브라우저 탭 고정·메일 팝아웃)이 밝힌 워크스페이스 — 들어갈 수 있을 때만 그 범위로(정본 불변 · 실패면 stale 그대로)
    try { await require('./workspaceContext').adoptPinned(req); }
    catch (e) { console.warn('[authenticateToken adoptPinned]', e.message); }

    // ★ 삭제된 워크스페이스 차단 — **인증 요청의 단일 관문** (Fable 치명-4).
    //   워크스페이스 접근 판정이 attachWorkspaceScope / getUserScope / 라우트 인라인
    //   `BusinessMember.findOne` 세 갈래로 갈라져 있어, 인라인 쪽(40여 파일)이 삭제된
    //   워크스페이스를 계속 읽고 썼다(실측: work-hours PATCH 200 쓰기 성공).
    //   라우트를 하나씩 고치면 새 라우트마다 같은 구멍이 다시 나므로 여기서 한 번에 막는다.
    //   platform_admin 은 통과 — 복구·감사 목적(access_scope 설계와 동일).
    try {
      const { workspaceAliveCheck, extractBusinessId } = require('./workspaceAlive');
      const blocked = await workspaceAliveCheck(req);
      if (blocked) {
        // business_id — 소켓을 놓친 창이 «지금 보는 워크스페이스가 지워졌다» 를 알아채게(WORKSPACE_DELETION ④ 안전망)
        return res.status(404).json({
          success: false,
          message: 'Workspace not found',
          code: 'workspace_deleted',
          business_id: extractBusinessId(req),
        });
      }
    } catch (e) {
      console.warn('[authenticateToken workspaceAlive]', e.message);   // 판정 실패로 정상 트래픽을 막지 않는다
    }

    // ★ 플랫폼 관리자는 자기가 들어가 있는 워크스페이스에선 그 역할만 따른다 — 첫 겹 (2026-12-19 · services/platformRole).
    //   삭제 워크스페이스 판정(위)은 실제 역할로 먼저 끝낸다. 판정이 실패하면 닫는 쪽(역할을 내린 채)으로 둔다.
    try { await require('../services/platformRole').settleRequestRole(req, require('./workspaceAlive').extractBusinessId); }
    catch (e) { console.warn('[authenticateToken platformRole]', e.message); if (req.user.platform_role === 'platform_admin') { req.user.platform_staff = true; req.user.platform_role = 'user'; } }

    next();
  } catch (error) {
    return next(error);
  }
};

// optionalAuth — 토큰이 있고 유효하면 req.user 세팅, 없거나 무효면 게스트(req.user=null)로 통과.
// Q위키처럼 공개+로그인 모두 허용하는 read 라우트용. 인증 실패해도 401 안 냄.
const optionalAuth = async (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  req.user = null;
  if (!token) return next();
  try {
    const decoded = verifyAccess(token);
    const user = await User.findByPk(decoded.userId || decoded.id);
    if (user && user.status === 'active' && !user.is_guest) {
      req.user = {
        id: user.id,
        email: user.email,
        name: user.name,
        platform_role: user.platform_role,
        language: user.language || 'ko',
        timezone: user.timezone || null,
        // authenticateToken 과 같은 모양으로 유지 — 두 생성자가 갈라지면
        // "어느 미들웨어를 탔느냐" 에 따라 라우트 동작이 달라진다.
        active_business_id: user.active_business_id || null,
        // 사칭 여부도 같은 모양으로 — 없으면 이 경로의 adoptPinned 가 사칭 토큰을 거르지 못한다(2026-12-24)
        impersonator: decoded.impersonator || null,
        did: decoded.did || null,
      };
      try { require('./workspaceContext').observe(req, user.active_business_id); } catch { /* 관찰 실패 무시 */ }
      try { await require('./workspaceContext').adoptPinned(req); } catch { /* stale 그대로 */ }
      // 플랫폼 관리자 첫 겹 — authenticateToken 과 같은 판정(두 생성자가 갈라지지 않게)
      try { await require('../services/platformRole').settleRequestRole(req, require('./workspaceAlive').extractBusinessId); }
      catch { if (req.user.platform_role === 'platform_admin') { req.user.platform_staff = true; req.user.platform_role = 'user'; } }
    }
  } catch (_) {
    // 무효 토큰 → 게스트로 계속
  }
  next();
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required',
        code: 'no_auth_context',
      });
    }
    // 실제 역할로 본다 — 첫 겹이 요청 동안 내린 역할(platform_staff)은 플랫폼 운영 문에서 그대로 통과.
    const real = req.user.platform_staff === true ? 'platform_admin' : req.user.platform_role;
    if (!allowedRoles.includes(real)) {
      return res.status(403).json({
        success: false,
        message: 'Insufficient permissions',
        code: 'insufficient_role',
      });
    }
    // 플랫폼 운영 문을 통과한 요청 — 뒤 처리(감사·응답 서비스)가 플랫폼 관리자로 보게 역할을 되돌린다.
    if (real === 'platform_admin') require('../services/platformRole').restoreForPlatformSurface(req);
    next();
  };
};

// N+69 — checkBusinessAccess 를 attachWorkspaceScope 로 위임 (137 호출처 통일).
// memberOnly: true (client 차단 옛 동작) + platformAdminAs: 'owner' (platform_admin 의 businessRole 호환)
// 효과: 모든 옛 라우트가 자동으로 req.scope 풀세트 + scope.isClient/isMember/projectMemberIds 사용 가능.
const { attachWorkspaceScope } = require('./access_scope');
const checkBusinessAccess = attachWorkspaceScope({ memberOnly: true, platformAdminAs: 'owner' });

module.exports = { authenticateToken, optionalAuth, requireRole, checkBusinessAccess };
