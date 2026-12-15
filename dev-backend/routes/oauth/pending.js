// routes/oauth/pending.js — 새 계정 만들기 전 확인(끼움 화면)의 두 문 (2026-12-15).
//
// 왜: 운영 2026-12-14 — 초대받은 회사 메일 계정(비밀번호)이 있는 고객이 사무실 PC 에서 개인 gmail 로 «Google로 계속»
//   을 눌러 **아무것도 없는 새 계정**이 생겼다. 알림 메일 링크마다 빈 «시작하기» 로 떨어져 «로그인이 안 된다» 가 됐다.
//   그래서 로그인 화면에서 시작한 외부 로그인이 아무 계정과도 안 맞으면 finish.js 가 바로 만들지 않고
//   `/oauth/new-account?token=` 으로 보낸다. 이 파일은 그 화면이 부르는 문 둘이다. (Fable 설계 판정 D1·D5)
//
// ★ 이 문들은 **새 계정을 만들거나 아무것도 안 하는 것** 둘뿐이다. 기존 계정에 붙이는 길은 없다(토큰에 user_id 없음).
// ★ 응답에는 이 토큰을 만든 사람 자신의 공급자 이메일·이름·사진만 — 다른 계정의 존재·이메일·이름은 어디에도 없다.
// ★ 웹은 콜백이 심은 묶음 쿠키(oauth_pend)가 맞아야 한다(core.peekPending) — 남에게 토큰 링크를 보내도 열리지 않는다.
const { Op } = require('sequelize');
const { User, OauthConnection } = require('../../models');
const { logOauthFailure } = require('../../utils/oauthLog');
const { peekPending, consumePending, clearPendingCookie, issueSessionCookie, safeRedirectPath } = require('./core');
const { createOauthUser, SIGNUP_START_PATHS } = require('./finish');

module.exports = function registerPendingRoutes(router) {
// GET /api/auth/oauth/pending-signup/info?token=… — 화면이 보여 줄 것(본인 공급자 계정 정보뿐). 소비하지 않는다.
router.get('/oauth/pending-signup/info', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const p = await peekPending(req, String(req.query.token || ''));
    if (!p) return res.status(400).json({ success: false, message: 'invalid_or_expired_token' });
    return res.json({
      success: true,
      data: {
        provider: p.provider === 'apple' ? 'apple' : 'google',
        email: p.email,
        name: p.name || null,
        picture: p.picture || null,
        // 애플 «이메일 가리기» 주소 — 어떤 초대 메일과도 안 맞는다는 것을 화면이 한 줄로 알린다.
        hidden_email: /@privaterelay\.appleid\.com$/i.test(String(p.email || '')),
        native: !!p.native,
        // 시작할 때 실어 온 돌아갈 곳(같은 출처 상대경로) — «다른 메일로 로그인» 이 로그인 화면에 그대로 넘긴다.
        redirect: safeRedirectPath(p.redirect),
      },
    });
  } catch (e) {
    console.error('[oauth pending info]', e.message);
    return res.status(500).json({ success: false, message: 'pending_info_failed' });
  }
});

// POST /api/auth/oauth/pending-signup  { token, action: 'create' | 'cancel', client_kind? }
// audit-exempt: 만들기는 서비스 finish.createOauthUser 가 감사 oauth_signup.create {via:'interstitial'} 를 쓴다 · 취소는 아무것도 안 바뀐다
router.post('/oauth/pending-signup', async (req, res) => {
  try {
    const { token, action } = req.body || {};
    const p = await consumePending(req, String(token || ''));
    if (!p) return res.status(400).json({ success: false, message: 'invalid_or_expired_token' });
    clearPendingCookie(res);
    if (action !== 'create') {
      logOauthFailure(`auth/${p.provider} pending`, 'pending_signup_cancel', {});
      return res.json({ success: true, data: { action: 'cancelled' } });
    }
    // 만들기 직전에 다시 본다 — 기다리는 15분 사이에 이 공급자 계정이 연결됐거나 같은 이메일 계정이 생겼으면
    //   새로 만들지 않는다(로그인을 다시 시작하면 분기 1·2 로 간다). 술어는 finish.js 분기 2 와 같다(#259).
    const provider = p.provider === 'apple' ? 'apple' : 'google';
    const conn = await OauthConnection.findOne({ where: { provider, subject: p.subject } });
    const sameEmail = await User.findOne({
      where: {
        is_ai: false, is_guest: false,
        [Op.or]: [
          { email: p.email },
          { secondary_email: p.email, secondary_email_verified_at: { [Op.ne]: null } },
        ],
      },
      attributes: ['id'],
    });
    if (conn || sameEmail) return res.status(409).json({ success: false, message: 'account_exists_restart_login' });

    const user = await createOauthUser(req, {
      provider,
      profile: { subject: p.subject, email: p.email, name: p.name, picture: p.picture, locale: p.locale },
      via: 'interstitial',
    });
    // 세션은 이 요청을 보낸 창에 심는다 — 앱이면 앱 WebView 안이라 code 교환이 필요 없다.
    await issueSessionCookie(req, res, user, { method: provider });
    // 실제로 만들었을 때만 «가입 완료» 착지를 한 번 지난다(가입 전환 측정 — finish.js 와 같은 자리).
    const redirect = safeRedirectPath(p.redirect);
    const startQ = redirect && SIGNUP_START_PATHS.has(redirect) ? `&redirect=${encodeURIComponent(redirect)}` : '';
    const next = redirect && !SIGNUP_START_PATHS.has(redirect)
      ? redirect
      : `/register?done=1&method=${encodeURIComponent(provider)}${startQ}`;
    return res.json({ success: true, data: { action: 'created', next } });
  } catch (e) {
    console.error('[oauth pending create]', e.message);
    return res.status(500).json({ success: false, message: 'pending_create_failed' });
  }
});
};
