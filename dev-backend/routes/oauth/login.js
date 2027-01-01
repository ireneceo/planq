// routes/oauth/login.js — 구글 로그인 본류: 시작 · 콜백 · 웹 복귀.
// 라우터를 **새로 만들지 않는다** — auth_oauth.js 가 준 하나에 그대로 등록해
// 등록 순서와 마운트 지점(server.js `/api/auth`)을 분리 전과 동일하게 유지한다.
const jwt = require('jsonwebtoken');
const { User, OauthConnection } = require('../../models');
const googleOauthLogin = require('../../services/google_oauth_login');
const { logOauthFailure } = require('../../utils/oauthLog');
const {
  claimNativeCodeOnce, isNativeOAuth, buildRedirectTarget, issueSessionCookie, safeRedirectPath, LINK_COOKIE,
} = require('./core');
const { finishOauthLogin, failLogin } = require('./finish');

/**
 * 로그인한 사람(initiate 를 부른 세션)의 계정에 이 구글 계정을 붙인다 — Fable D2(2026-12-15).
 *   묶음 쿠키(oauth_link)가 state 의 해시와 맞을 때만. 안 맞으면 null(호출부가 보통 로그인으로 넘어간다).
 *   이미 다른 사람에게 붙은 구글이면 붙이지 않는다(옮기지 않는다 — 그 사람의 로그인 수단을 빼앗는다).
 */
async function linkGoogleToSignedInUser(req, res, link, profile) {
  const ephemeral = require('../../services/ephemeralStore');
  const secret = req.cookies && req.cookies[LINK_COOKIE];
  if (!secret || !ephemeral.safeEqual(ephemeral.hashSecret(`link:${link.user_id}`, secret), link.bind_hash)) return null;
  res.clearCookie(LINK_COOKIE, { path: '/api/auth' });
  // ★ true 를 돌려준다 — res.redirect 는 undefined 를 돌려주므로 그 값을 그대로 돌려주면 호출부가 «안 보냄» 으로 읽고
  //   로그인 3분기로 계속 흘러가 이미 보낸 응답에 쿠키를 또 쓴다(ERR_HTTP_HEADERS_SENT · 남는 세션 행 · 거절된 시도가 남의 계정 갱신
  //   — Fable 완료 검증 1차 FAIL 2026-12-15). 호출부도 res.headersSent 로 한 번 더 끊는다.
  // 돌아갈 화면 — «보안» 이 켜진 사람은 보안, 아니면 종전 연결 화면
  const page = (await require('../../services/twoFactor').manages(link.user_id)) ? '/profile/security' : '/profile/integrations';
  const back = (q) => { res.redirect(303, `${page}?${q}`); return true; };
  const user = await User.findByPk(link.user_id);
  if (!user || user.status !== 'active' || user.is_ai || user.is_guest) return back('oauth_link_error=account_unavailable');
  const taken = await OauthConnection.findOne({ where: { provider: 'google', subject: profile.google_sub } });
  if (taken && taken.user_id !== user.id) return back('oauth_link_error=already_linked_other');
  const existing = await OauthConnection.findOne({ where: { user_id: user.id, provider: 'google' } });
  // 이미 다른 구글이 붙어 있으면 말없이 바꾸지 않는다 — 해제는 설정 화면에서 사람이 한다(Fable 완료 검증 비차단 1).
  if (existing && existing.subject !== profile.google_sub) return back('oauth_link_error=already_has_google');
  const prevEmail = existing ? existing.email : null;
  const fields = { subject: profile.google_sub, email: profile.email, display_name: profile.name || null, picture: profile.picture || null, last_used_at: new Date() };
  if (existing) await existing.update(fields);
  else await OauthConnection.create({ user_id: user.id, provider: 'google', connected_at: new Date(), ...fields });
  require('../../services/auditService').logAudit(req, {
    action: 'oauth_connection.connect', targetType: 'User', targetId: user.id, userId: user.id, businessId: null,
    oldValue: existing ? { provider: 'google', email: prevEmail } : null,
    newValue: { provider: 'google', email: profile.email, updated_existing: !!existing, via: 'signed_in_link' },
  });
  require('../../services/securityNotice').changedLater(req, user, { change: 'oauth_connected', provider: 'google' });
  return back('linked=google');
}

module.exports = function registerLoginRoutes(router) {
// 1. Google OAuth 시작
router.get('/google/initiate', async (req, res) => {
  try {
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.redirect(302, buildRedirectTarget({ ok: false, error: 'GOOGLE_CLIENT_ID 미설정' }));
    }
    // 네이티브 앱에서 시작 시 표시 — callback 이 code-exchange 딥링크로 분기 (H-2). 시스템 브라우저
    //   세션에 단기 쿠키(같은 브라우저 내 initiate→callback 유지). httpOnly, path=/api/auth.
    if (req.query.client === 'native') {
      res.cookie('oauth_native', '1', {
        httpOnly: true, secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax', path: '/api/auth', maxAge: 10 * 60 * 1000,
      });
    }
    // 앱이 만든 **흐름 식별자**(비밀 아님)를 state 에 실어 콜백까지 나른다.
    //   ★ 비밀(코드)은 절대 여기로 들어오지 않는다 — 첫 설계가 그렇게 했다가 ATO 가 됐다.
    const pair = typeof req.query.pair === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(req.query.pair)
      ? req.query.pair : null;
    // 돌아갈 곳(초대 링크·공개 페이지 복귀) — 같은 출처 상대경로만(0-F F-2). 네이티브는 딥링크라 싣지 않는다.
    const redirect = req.query.client === 'native' ? null : safeRedirectPath(req.query.redirect);
    // 가입 화면에서 고른 체험 플랜 — 체험 대상 코드만 싣는다(그 밖은 버리고 기본 starter, 2026-10-09)
    // 체험 플랜은 가입이 아니라 «시작하기»(/welcome) 의 만들기에서 고른다(docs/SIGNUP_START_JOIN_DESIGN.md D1)
    // 가입 화면에서 시작했는가 — 안 맞는 계정이면 가입 화면은 바로 만들고, 로그인 화면은 먼저 묻는다(finish.js, 2026-12-15).
    const intent = req.query.intent === 'signup' ? 'signup' : null;
    const { url } = await googleOauthLogin.buildAuthUrl(pair, { redirect, intent, browserId: req.query.client === 'native' ? null : require('../../services/loginDevice').ensureBrowserId(req, res) });
    return res.redirect(302, url);
  } catch (e) {
    return res.redirect(302, buildRedirectTarget({ ok: false, error: e.message }));
  }
});

// 로그인 실패 착지·3분기는 oauth/finish.js 한 곳이다(애플과 공유 — 2026-09-21).
const failGoogle = (req, res, reason) => failLogin(req, res, reason, { native: isNativeOAuth(req), provider: 'google' });

// 2. Google OAuth callback — CSP 정합 (inline script X, fragment redirect)
router.get('/google/callback', async (req, res) => {
  try {
    const { code, state, error: oauthError } = req.query;
    const logCtx = { ua: String(req.get('user-agent') || '').slice(0, 120), native: isNativeOAuth(req) || undefined };
    if (oauthError) {
      logOauthFailure('auth/google callback', String(oauthError), logCtx);
      return failGoogle(req, res, oauthError);
    }
    if (!code || !state) {
      logOauthFailure('auth/google callback', 'invalid_request', logCtx);
      return failGoogle(req, res, 'invalid_request');
    }
    const stateEntry = await googleOauthLogin.consumeStateEntry(String(state));
    if (!stateEntry) {
      // 대개 ①서버 재시작으로 메모리 state 가 날아갔거나 ②콜백이 두 번 로드됐거나 ③5분 초과.
      logOauthFailure('auth/google callback', 'invalid_state', logCtx);
      return failGoogle(req, res, 'invalid_state');
    }
    const profile = await googleOauthLogin.exchangeCodeForProfile(String(code));
    if (!profile.email_verified) {
      logOauthFailure('auth/google callback', 'email_not_verified', logCtx);
      return failGoogle(req, res, 'email_not_verified');
    }
    // 로그인한 사람이 자기 계정에 구글을 붙이는 흐름(설정 › 연결) — 이 브라우저의 묶음 쿠키가 맞을 때만.
    //   쿠키가 없으면(앱: 시스템 브라우저로 나갔다 옴) 종전대로 보통 로그인 3분기로 간다 — 아무것도 붙이지 않는다.
    if (stateEntry.link) {
      const linked = await linkGoogleToSignedInUser(req, res, stateEntry.link, profile);
      if (linked || res.headersSent) return;
    }
    return await finishOauthLogin(req, res, {
      provider: 'google',
      intent: stateEntry.intent,
      profile: {
        subject: profile.google_sub, email: profile.email, name: profile.name,
        picture: profile.picture, locale: profile.locale,
      },
      native: isNativeOAuth(req),
      pairId: stateEntry.challenge,   // state 가 나른 흐름 식별자
      logTag: 'auth/google callback',
      redirect: safeRedirectPath(stateEntry.redirect),
      browserId: stateEntry.browserId,
    });
  } catch (e) {
    console.error('[auth_oauth/google/callback]', e);
    return failGoogle(req, res, 'oauth_failed');
  }
});

// 네이티브 앱 OAuth code 교환 (H-2) — 앱 WebView 가 딥링크로 받은 code 를 세션으로 교환.
//   이 요청은 앱 WebView 에서 오므로 issueSessionCookie 의 refresh cookie 가 WebView 에 심긴다.
//   응답 후 앱은 window.location='/inbox' 로 리로드 → AuthContext bootstrap 이 cookie 로 자동 로그인.
// POST /api/auth/google/native-exchange  { code, client_kind? }
// GET /api/auth/google/web-return?code=... — **앱이 없을 때의 탈출구**.
//
// ★ 2026-09-06 운영 신고 (Irene, 안드로이드 태블릿): "로그인한 후 앱으로 돌아가기 버튼 누르면
//   웹으로 가서 그냥 dns 에러나와. This site can't be reached."
//   네이티브 복귀 페이지의 탈출구가 `planq://` **하나뿐**이었다. 안드로이드는 아직 Play 심사
//   중이라 설치본이 없고, 스킴 핸들러가 없으면 브라우저가 `planq` 를 호스트로 해석해
//   ERR_NAME_NOT_RESOLVED 를 낸다. **로그인은 서버에서 이미 끝났는데 세션만 못 받는 상태.**
//
// 그래서 같은 일회용 code 를 GET 으로 받아 **브라우저 세션을 심고** 앱으로 들여보낸다.
// native-exchange(POST) 와 **같은 code·같은 단일사용 원장**을 쓴다 — 둘 중 하나만 성공한다.
router.get('/google/web-return', async (req, res) => {
  const fail = (reason) => {
    logOauthFailure('auth/google web-return', reason, {
      ua: String(req.get('user-agent') || '').slice(0, 120),
    });
    return res.redirect(302, buildRedirectTarget({ ok: false, error: reason }));
  };
  try {
    const code = String(req.query.code || '');
    if (!code) return fail('code_required');
    let payload;
    try {
      payload = jwt.verify(code, process.env.JWT_SECRET);
    } catch {
      return fail('invalid_or_expired_code');
    }
    if (!payload || payload.purpose !== 'native_oauth' || !payload.uid || !payload.jti) {
      return fail('invalid_code');
    }
    // 검사와 표시를 **한 문장**으로 — 두 문장이면 동시 요청이 둘 다 통과한다(2026-09-10 Fable).
    if (!(await claimNativeCodeOnce(payload.jti, (payload.exp || Math.floor(Date.now() / 1000) + 120) * 1000))) {
      return fail('code_already_used');
    }

    const user = await User.findByPk(payload.uid);
    if (!user || user.status !== 'active') return fail('account_unavailable');

    await issueSessionCookie(req, res, user, { then: payload.conn ? { kind: 'oauth_seen', conn_id: payload.conn } : null });
    return res.redirect(302, buildRedirectTarget({ ok: true }));
  } catch (e) {
    const second = require('../../services/secondFactor');
    if (second.isRequired(e)) return res.redirect(302, second.pageUrl(e));
    console.error('[auth_oauth/web-return]', e);
    return fail('exchange_failed');
  }
});
};
