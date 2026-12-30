// routes/oauth/connections.js — 계정 연결 확인 흐름 + Settings 연결 관리 API.
const { User, OauthConnection } = require('../../models');
const { requireStepUp } = require('../../services/stepUp');
const securityNotice = require('../../services/securityNotice');
const googleOauthLogin = require('../../services/google_oauth_login');
const { authenticateToken } = require('../../middleware/auth');
// CLAUDE.md — 모든 GET list 는 parsePagination + paginatedResponse (unbounded 응답 차단).
//   `data` 는 여전히 배열이라 기존 화면(ProfileIntegrationsPage 가 r2.data 를 그대로 쓴다)은 무변경.
const { parsePagination, paginatedResponse } = require('../../middleware/errorHandler');
const { peekConfirm, consumeConfirm, issueSessionCookie, LINK_COOKIE } = require('./core');

module.exports = function registerConnectionRoutes(router) {
// ─── N+70 Task 62 — Connect Confirm 흐름 + Settings API ─────────
// 사용자가 옛 계정에 Google OAuth 를 attach 하는 흐름.
// 1. callback 분기 2 에서 redirect 시 token 발급
// 2. frontend /oauth/connect-confirm page 가 token 으로 정보 fetch
// 3. 사용자가 "예 연결" 클릭 → POST /api/auth/google/connect-confirm

// GET /api/auth/google/connect-confirm/info?token=...
router.get('/google/connect-confirm/info', async (req, res) => {
  try {
    const token = String(req.query.token || '');
    // 읽기만 한다 — 확인 화면이 몇 번 새로고침돼도 토큰은 남아 있어야 한다. 소비는 POST 가 한다.
    const stash = await peekConfirm(token);
    if (!stash) {
      return res.status(400).json({ success: false, message: 'invalid_or_expired_token' });
    }
    const u = await User.findByPk(stash.user_id, { attributes: ['id', 'email', 'name', 'avatar_url'] });
    if (!u) return res.status(404).json({ success: false, message: 'user_not_found' });
    return res.json({
      success: true,
      data: {
        existing_user: { id: u.id, email: u.email, name: u.name, avatar_url: u.avatar_url },
        // 공급자 — 화면이 "Google/Apple 계정을 연결할까요?" 를 고른다(2026-09-21 애플 추가).
        //   키 이름 `google` 은 옛 화면 호환으로 남긴다(내용은 공급자 계정 정보).
        provider: stash.provider || 'google',
        google: {
          email: stash.email,
          display_name: stash.display_name,
          picture: stash.picture,
        },
      },
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

// POST /api/auth/google/connect-confirm  body: { token, action: 'connect' | 'cancel' }
router.post('/google/connect-confirm', async (req, res) => {
  try {
    const { token, action } = req.body || {};
    // ★ 한 문장으로 소비한다(삭제 건수 원자화) — 연결 버튼이 두 번 눌려도 한 번만 붙는다.
    const stash = await consumeConfirm(String(token || ''));
    if (!stash) {
      return res.status(400).json({ success: false, message: 'invalid_or_expired_token' });
    }
    if (action !== 'connect') {
      return res.json({ success: true, data: { action: 'cancelled' } });
    }
    const user = await User.findByPk(stash.user_id);
    if (!user || user.status !== 'active') {
      return res.status(403).json({ success: false, message: 'user_inactive' });
    }
    // ★ 공급자는 stash 가 정한다 — 여기서 'google' 로 적으면 애플 연결이 구글 행으로 붙는다.
    const provider = stash.provider === 'apple' ? 'apple' : 'google';
    // OauthConnection 생성 (이미 다른 sub 가 user_id+provider 에 있으면 교체)
    const existing = await OauthConnection.findOne({ where: { user_id: user.id, provider } });
    const prevEmail = existing ? existing.email : null;   // 감사용 — 교체면 옛 연결 주소
    if (existing) {
      await existing.update({
        subject: stash.subject,
        email: stash.email,
        display_name: stash.display_name,
        picture: stash.picture,
        last_used_at: new Date(),
      });
    } else {
      await OauthConnection.create({
        user_id: user.id,
        provider,
        subject: stash.subject,
        email: stash.email,
        display_name: stash.display_name,
        picture: stash.picture,
        connected_at: new Date(),
        last_used_at: new Date(),
      });
    }
    // 감사 — 로그인 수단(신원)이 계정에 붙었다. 무인증 라우트라 userId 를 명시한다. 로그인 행은 issueSessionCookie 가 따로 남긴다.
    require('../../services/auditService').logAudit(req, { action: 'oauth_connection.connect', targetType: 'User', targetId: user.id, userId: user.id, businessId: null,
      oldValue: existing ? { provider, email: prevEmail } : null, newValue: { provider, email: stash.email, replaced: !!existing } });
    securityNotice.changedLater(req, user, { change: 'oauth_connected' });
    // 즉시 로그인 (refresh_token cookie set)
    await issueSessionCookie(req, res, user, { method: provider });
    // 시작할 때 실어 온 돌아갈 곳(초대 링크 등, 0-F F-2) — 같은 출처 상대경로만
    const next = require('./core').safeRedirectPath(stash.redirect) || '/inbox';
    res.json({ success: true, data: { action: 'connected', user_id: user.id, next } });
  } catch (e) {
    console.error('[connect-confirm POST]', e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// ─── Settings 메뉴 API — 내 연결 list / 추가 / 해제 ─────────

// GET /api/auth/oauth-connections — 본인 연결 list
router.get('/oauth-connections', authenticateToken, async (req, res) => {
  try {
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const { rows, count } = await OauthConnection.findAndCountAll({
      where: { user_id: req.user.id },
      attributes: ['id', 'provider', 'email', 'display_name', 'picture', 'connected_at', 'last_used_at'],
      order: [['connected_at', 'DESC']],
      limit, offset,
    });
    return paginatedResponse(res, rows, count, { limit, page, offset });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// POST /api/auth/oauth-connections/google/initiate — 로그인된 사용자가 Settings 에서 Google 연결 시작
// audit-exempt: 동의 화면 주소만 만든다 — 연결은 connect-confirm 이 남긴다
router.post('/oauth-connections/google/initiate', authenticateToken, requireStepUp('oauth'), async (req, res) => {
  // state 에 user_id 를 싣는다 — callback 이 분기 2(이메일 매칭)를 거치지 않고 이 사람에게 직접 붙인다(2026-12-15).
  try {
    // 2026-12-15 — 로그인한 이 사람에게 붙인다(이메일이 달라도). 이 브라우저에 묶음 쿠키를 심고 state 엔 해시만.
    //   콜백(routes/oauth/login.js linkGoogleToSignedInUser)이 쿠키가 맞을 때만 붙인다.
    const crypto = require('crypto');
    const ephemeral = require('../../services/ephemeralStore');
    const secret = crypto.randomBytes(24).toString('base64url');
    res.cookie(LINK_COOKIE, secret, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', path: '/api/auth', maxAge: 10 * 60 * 1000,
    });
    const { url } = await googleOauthLogin.buildAuthUrl(null, {
      link: { user_id: req.user.id, bind_hash: ephemeral.hashSecret(`link:${req.user.id}`, secret) },
    });
    res.json({ success: true, data: { auth_url: url } });
  } catch (e) {
    res.status(500).json({ success: false, message: 'initiate_failed' });
  }
});

// DELETE /api/auth/oauth-connections/:id — 본인 연결 해제
router.delete('/oauth-connections/:id', authenticateToken, requireStepUp('oauth'), async (req, res) => {
  try {
    const conn = await OauthConnection.findOne({ where: { id: req.params.id, user_id: req.user.id } });
    if (!conn) return res.status(404).json({ success: false, message: 'not_found' });
    // 비밀번호 없는 OAuth-only 사용자는 마지막 연결 해제 차단 (lockout 방지)
    const user = await User.findByPk(req.user.id);
    const isOauthOnly = user.password_hash && user.password_hash.startsWith('$2a$12$oauth_no_password_set');
    const remainingCount = await OauthConnection.count({ where: { user_id: req.user.id } });
    if (isOauthOnly && remainingCount <= 1) {
      return res.status(400).json({ success: false, message: 'cannot_remove_last_oauth_method_set_password_first' });
    }
    await conn.destroy();
    require('../../services/auditService').logAudit(req, { action: 'oauth_connection.disconnect', targetType: 'oauth_connection', targetId: conn.id, businessId: null, oldValue: { provider: conn.provider, email: conn.email } });
    securityNotice.changedLater(req, user, { change: 'oauth_disconnected' });
    res.json({ success: true, data: { disconnected: true } });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});
};
