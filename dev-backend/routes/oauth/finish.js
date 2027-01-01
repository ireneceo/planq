// routes/oauth/finish.js — 외부 로그인(구글·애플) 콜백의 **공통 끝부분**.
//
// ★ 2026-09-21 Sign in with Apple 추가 때 구글 콜백에서 뽑아냈다. 공급자마다 이 3분기를
//   베끼면 한쪽만 고쳐진다 — 시스템 계정 제외(#259)·네이티브 연결확인 분기(2026-09-04)·
//   실패 착지(2026-09-10) 모두 **구글 한 곳을 고친 뒤 다시 발견된** 수리들이다.
//
// 공급자별로 다른 것은 **둘뿐**이다: ①프로필을 얻는 법 ②"네이티브 흐름인가" 를 아는 법.
//   구글은 GET 콜백이라 쿠키(oauth_native)로 알고, 애플은 appleid.apple.com 에서 오는
//   **교차 사이트 POST**(form_post)라 SameSite=Lax 쿠키가 실려 오지 않는다 → state 에 실어 온다.
//   그래서 native 는 호출부가 **명시적으로** 넘긴다(쿠키를 여기서 다시 읽지 않는다).
const { Op } = require('sequelize');
const { User, OauthConnection } = require('../../models');
// ★ sequelize 는 models 에서 오지 않는다(models/index.js 가 내보내지 않는다) — 옛 구글 콜백이
//   `require('../../models').sequelize` 로 받아 **undefined.transaction()** 이 되어 구글 신규 가입이
//   운영에서 한 번도 성공하지 못했다(2026-08-27 로그 4건 · 운영 OAuth 전용 가입자 0명). 2026-09-21 발견.
const { sequelize } = require('../../config/database');
const { sendNativeReturn } = require('../../utils/nativeReturn');
const { logOauthFailure } = require('../../utils/oauthLog');
const oauthPairing = require('../../services/oauthPairing');
const {
  stashConfirm, stashPending, issueNativeOAuthCode, buildRedirectTarget, issueSessionCookie, inviteTokenOf, safeRedirectPath,
} = require('./core');

const PROVIDER_LABEL = { google: 'Google', apple: 'Apple' };

/**
 * 로그인 실패 착지 — **네이티브 흐름이면 복귀 페이지**, 웹이면 /login?oauth_error=.
 *   여태 네이티브 실패도 웹 로그인 화면으로 302 해서 사용자가 팝오버 안에 갇혔다(2026-09-10).
 */
function failLogin(req, res, reason, { native, provider = 'google' } = {}) {
  const code = String(reason || 'oauth_failed').slice(0, 64);
  if (!native) {
    // 공급자를 붙여 로그인 화면이 «Apple 로그인이…» 로 말하게 한다(구글은 종전 주소 그대로).
    const target = buildRedirectTarget({ ok: false, error: code });
    return res.redirect(303, provider === 'google' ? target : `${target}&oauth_provider=${encodeURIComponent(provider)}`);
  }
  res.clearCookie('oauth_native', { path: '/api/auth' });
  const label = PROVIDER_LABEL[provider] || provider;
  // 복귀 화면은 기기 언어로 뜬다(utils/nativeReturn pickLang) — 문구는 ko/en 한 쌍.
  const MSG = {
    access_denied: { ko: `${label} 로그인이 취소됐습니다.`, en: `${label} sign-in was canceled.` },
    user_cancelled_authorize: { ko: `${label} 로그인이 취소됐습니다.`, en: `${label} sign-in was canceled.` },
    invalid_state: { ko: '로그인 시간이 초과됐습니다. 앱에서 다시 시도해 주세요.', en: 'Sign-in timed out. Please try again in the app.' },
    email_not_verified: { ko: `이메일이 확인되지 않은 ${label} 계정입니다.`, en: `This ${label} account's email isn't verified.` },
    email_missing: { ko: `${label} 계정의 이메일을 받지 못했습니다. 앱에서 다시 시도해 주세요.`, en: `We didn't receive an email address from your ${label} account. Please try again in the app.` },
    not_linked: { ko: '이 계정은 연결되어 있지 않습니다. 원래 쓰던 방법으로 로그인한 뒤 «보안» 에서 연결해 주세요.', en: 'This account is not linked. Sign in the way you usually do, then link it under Security.' },
    account_suspended: { ko: '사용할 수 없는 계정입니다. 관리자에게 문의해 주세요.', en: 'This account can\'t be used. Please contact an administrator.' },
  };
  return sendNativeReturn(res, { error: code }, {
    title: { ko: '로그인을 마치지 못했습니다', en: "Couldn't finish signing in" },
    message: MSG[code] || { ko: `${label} 로그인을 마치지 못했습니다. 앱에서 다시 시도해 주세요.`, en: `Couldn't finish ${label} sign-in. Please try again in the app.` },
    userAgent: req.get('user-agent'),
  });
}

// 가입 뒤 갈 «시작 목적지» — 화면 dev-frontend/src/utils/welcomeGate.ts SIGNUP_START_PATHS 와 같은 목록
const SIGNUP_START_PATHS = new Set(['/work-check', '/import/notion']);

/**
 * 이 공급자 이메일로 이미 있는 계정 — 분기 2 와 끼움 화면(pending.js)이 같이 쓰는 술어 하나.
 * @returns {{user:User|null, blocked:boolean}} blocked = 로그인할 수 없는 주소(남의 예비 이메일 · 되돌리기 기간의 옛 주소)
 */
async function findOauthProspect(email) {
  // #259 — 시스템 계정(Cue·게스트 그림자)에는 절대 붙이지 않는다.
  const people = { is_ai: false, is_guest: false };
  const user = await User.findOne({ where: { ...people, email } });
  if (user) return { user, blocked: false };
  const second = await User.findOne({ where: { ...people, secondary_email: email, secondary_email_verified_at: { [Op.ne]: null } }, attributes: ['id'] });
  return { user: null, blocked: !!second || await require('../../services/backupEmails').isBackupOf(email) || await require('../../services/securityLinks').isHeldEmail(email) };
}

/**
 * 외부 로그인(구글·애플)으로 **새 계정**을 만든다 — 세 길(가입 화면 · 초대 링크 · 끼움 화면 «새 계정 만들기»)이 같이 쓴다.
 *   계정만 만든다(워크스페이스는 «시작하기» 에서 — docs/SIGNUP_START_JOIN_DESIGN.md D1). 돌려주는 것은 User.
 */
async function createOauthUser(req, { provider, profile, via }) {
  let user;
  const browserLang = String(req.headers['accept-language'] || '').toLowerCase();
  // 브라우저가 적은 순서대로 보고 처음 나오는 ko/en 을 쓴다(«ja,ko,en» → ko) — 이 값이 알림·메일 언어가 된다
  const firstLang = browserLang.split(',').map((s) => s.trim().slice(0, 2)).find((l) => l === 'ko' || l === 'en');
  const wantsKo = firstLang === 'ko' || (profile.locale && profile.locale.startsWith('ko'));
  const t = await sequelize.transaction();
  try {
    user = await User.create({
      email: profile.email,
      password_hash: '$2a$12$oauth_no_password_set',
      name: profile.name || profile.email.split('@')[0],
      avatar_url: profile.picture || null,
      language: wantsKo ? 'ko' : 'en',
      email_verified_at: new Date(),
      platform_role: 'user',
      status: 'active',
      terms_accepted_at: new Date(),
      terms_version: '1.0',
      privacy_accepted_at: new Date(),
      privacy_version: '1.0',
      // 콜백 요청(구글 GET · 애플 form_post)도 손님 브라우저가 보낸다 → req.ip = 손님. IP 미보관(2026-12-08)
      signup_country: require('../../services/geoCountry').countryOf(req.ip),
    }, { transaction: t });
    // 워크스페이스는 만들지 않는다 — 가입 = 계정만, 만들기는 «시작하기»(/welcome) 에서(docs/SIGNUP_START_JOIN_DESIGN.md D1)
    await OauthConnection.create({
      user_id: user.id,
      provider,
      subject: profile.subject,
      email: profile.email,
      display_name: profile.name || null,
      picture: profile.picture || null,
      connected_at: new Date(),
      last_used_at: new Date(),
    }, { transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }
  // 감사 — 새 계정이 어느 길로 생겼는가(가입 화면 · 초대 · 끼움 화면에서 «새 계정 만들기»). 이메일은 싣지 않는다.
  require('../../services/auditService').logAudit(req, {
    action: 'oauth_signup.create', targetType: 'User', targetId: user.id, userId: user.id, businessId: null,
    newValue: { provider, via: via || null },
  });
  return user;
}

/**
 * 프로필을 받은 뒤의 3분기 — ①연결된 subject 면 로그인 ②같은 이메일의 기존 계정이면 연결 확인
 * ③둘 다 없으면 신규 가입(사용자 + 워크스페이스 + Cue + OauthConnection).
 *
 * @param {object} p
 * @param {'google'|'apple'} p.provider
 * @param {{subject:string,email:string|null,name?:string|null,picture?:string|null,locale?:string|null}} p.profile
 *   email 은 **공급자가 확인한** 주소여야 한다(호출부가 email_verified 를 먼저 거른다).
 * @param {boolean} p.native   네이티브 앱에서 시작한 흐름인가
 * @param {string|null} p.pairId 앱 페어링 흐름 식별자(비밀 아님)
 * @param {string} p.logTag
 * @param {string|null} [p.redirect] 시작할 때 state 에 실어 온 돌아갈 앱 경로(0-F F-2). 초대 링크면 초대 모드 가입.
 */
async function finishOauthLogin(req, res, { provider, profile, native, pairId, logTag, redirect = null, intent = null, browserId = null }) {
  redirect = safeRedirectPath(redirect);
  const logCtx = { ua: String(req.get('user-agent') || '').slice(0, 120), native: native || undefined };
  const fail = (reason) => {
    logOauthFailure(logTag, reason, logCtx);
    return failLogin(req, res, reason, { native, provider });
  };

  let user = null;
  let isNewUser = false;
  let seen = null;   // 이미 연결된 계정 — «마지막 사용» 갱신은 로그인이 열릴 때(두 번째 확인 뒤) 저장한다

  // [분기 1] oauth_connections subject 매칭 → 그 사용자 즉시 로그인
  const existingConn = await OauthConnection.findOne({
    where: { provider, subject: profile.subject },
    include: [{ model: User, attributes: ['id', 'email', 'status'] }],
  });
  if (existingConn && existingConn.User) {
    user = await User.findByPk(existingConn.User.id);
    seen = { kind: 'oauth_seen', conn_id: existingConn.id, picture: profile.picture || null };
  } else {
    // 연결이 없는데 이메일도 없으면 어디에도 붙일 수 없다(애플은 첫 동의 뒤로 이메일을 안 줄 수 있다).
    if (!profile.email) return fail('email_missing');
    // [분기 2] 로그인 이메일이 같은 계정 — 연결 확인 페이지로
    const match = await findOauthProspect(profile.email);
    // 확인된 예비 이메일과만 같거나, 방금 주소를 바꾼 사람의 옛 주소면 — 연결도 새 계정도 만들지 않는다.
    //   예비 이메일은 알림·복구용이지 로그인 열쇠가 아니다(docs/ACCOUNT_SECURITY_DESIGN.md FIX-12).
    if (match.blocked) return fail('not_linked');
    const prospectUser = match.user;
    if (prospectUser) {
      // confirm token 5분 — ephemeral_tokens(kind=oauth_confirm). 재시작에도 남는다.
      const confirmToken = await stashConfirm({
        user_id: prospectUser.id,
        provider,
        subject: profile.subject,
        email: profile.email,
        display_name: profile.name || null,
        picture: profile.picture || null,
        redirect,   // 연결을 확인하면 돌아갈 곳(초대 링크 등) — connect-confirm 이 next 로 돌려준다
      });
      // ★ 네이티브는 앱으로 먼저 돌아간 뒤 **앱 WebView 안에서** 확인 화면을 연다 —
      //   시스템 브라우저 안에서 확인하면 세션 쿠키가 그 브라우저에 심겨 앱은 못 받는다(2026-09-04).
      if (native) {
        res.clearCookie('oauth_native', { path: '/api/auth' });
        return sendNativeReturn(res, { confirm: confirmToken }, {
          title: { ko: '계정 연결 확인이 필요합니다', en: 'Please confirm the account link' },
          altUrl: `/oauth/connect-confirm?token=${encodeURIComponent(confirmToken)}`,
          altLabel: { ko: '연결 확인하기', en: 'Confirm link' },
          userAgent: req.get('user-agent'),
        });
      }
      return res.redirect(303, `/oauth/connect-confirm?token=${confirmToken}&email=${encodeURIComponent(profile.email)}&existing_email=${encodeURIComponent(prospectUser.email)}&name=${encodeURIComponent(profile.name || '')}`);
    }
    // [분기 3] 신규 가입
  }

  // 초대 링크로 시작한 신규 가입 — 워크스페이스를 새로 만들지 않는다(회원가입 auth.js 와 같은 분기, 0-F F-2).
  //   수락은 커밋 뒤 acceptInvite 를 best-effort 로, 그리고 어쨌든 /invite/:token 으로 보낸다(실패 이유는 그 화면이 말한다).
  let inviteResolved = null;
  if (!user && inviteTokenOf(redirect)) {
    try {
      const inv = await require('../../services/invites').resolveInviteToken(inviteTokenOf(redirect));
      if (inv && !inv.expired && !inv.alreadyLinked) inviteResolved = inv;
    } catch (e) { console.warn('[oauth invite resolve]', e.message); }
  }

  // ★ 새 계정은 «가입하려고 온» 흐름에서만 바로 만든다 (2026-12-15 운영 사고 · Fable 설계 D1).
  //   로그인 화면에서 누른 구글·애플이 아무 계정과도 안 맞으면 — 초대받은 회사 메일 계정이 따로 있는데 개인 gmail 로
  //   들어와 빈 계정이 생겼다 — 먼저 묻는다(/oauth/new-account). 다른 계정의 존재·이메일·이름은 그 화면에 없다.
  //   바로 만드는 셋: 가입 화면에서 시작(intent=signup) · 가입 뒤 갈 시작 목적지(/work-check) · 살아 있는 초대 링크.
  //   만료·이미 연결된 초대는 묻는다 — 이번 사고와 같은 모양이다.
  const signupIntent = intent === 'signup' || (!!redirect && SIGNUP_START_PATHS.has(redirect));
  if (!user && !inviteResolved && !signupIntent) {
    const pendingToken = await stashPending(res, {
      provider,
      subject: profile.subject,
      email: profile.email,
      name: profile.name || null,
      picture: profile.picture || null,
      locale: profile.locale || null,
      redirect,
      native: !!native,
    });
    logOauthFailure(logTag, 'pending_signup(정상)', { ...logCtx, note: '새 계정 만들기 전 확인 화면' });
    const page = `/oauth/new-account?token=${encodeURIComponent(pendingToken)}`;
    if (native) {
      res.clearCookie('oauth_native', { path: '/api/auth' });
      // 확인 화면은 앱 WebView 안에서 연다 — 만들기 뒤 세션 쿠키가 앱에 심겨야 하므로(connect-confirm 과 같은 이유).
      return sendNativeReturn(res, { pending: pendingToken }, {
        title: { ko: '새 계정을 만들기 전에 확인해 주세요', en: 'Please confirm before we create a new account' },
        altUrl: page,
        altLabel: { ko: '확인하기', en: 'Continue' },
        userAgent: req.get('user-agent'),
      });
    }
    return res.redirect(303, page);
  }

  if (!user) {
    user = await createOauthUser(req, { provider, profile, via: inviteResolved ? 'invite' : 'signup_intent' });
    isNewUser = true;
    if (inviteResolved) {
      try {
        await require('../../services/invites').acceptInvite(user, inviteResolved, {
          io: req.app.get('io'), actorReq: { user: { id: user.id }, ip: req.ip, headers: req.headers, body: {} },
        });
      } catch (e) { console.warn('[oauth invite accept]', e.code || e.message); }
    }
  }

  if (user.status !== 'active') return fail('account_suspended');

  // 네이티브 앱: 시스템 브라우저에 쿠키를 심지 말고, 일회용 code 를 딥링크로 앱에 전달 (H-2).
  if (native) {
    res.clearCookie('oauth_native', { path: '/api/auth' });
    const code = issueNativeOAuthCode(user, seen ? seen.conn_id : null);
    logOauthFailure(logTag, 'native_return(정상)', { ...logCtx, note: '네이티브 복귀 페이지를 냄' });
    const origin = `${req.protocol}://${req.get('host')}`;
    // ★ 앱에 입력할 6자리 — **이 브라우저 화면에서만** 생겨난다(공격자가 가져갈 수 없다).
    const pairCode = await oauthPairing.attach(pairId, user.id);
    return sendNativeReturn(res, { code, new: isNewUser ? '1' : '0' }, {
      title: { ko: '로그인이 끝났습니다', en: 'You’re signed in' },
      // web-return 은 공급자와 무관하다(일회용 code 만 본다) — 구글 경로를 그대로 쓴다.
      webUrl: `${origin}/api/auth/google/web-return?code=${encodeURIComponent(code)}`,
      userAgent: req.get('user-agent'),
      pairCode,
    });
  }

  try {
    await issueSessionCookie(req, res, user, { method: provider, browserId, created: isNewUser, then: seen });
  } catch (e) {
    const second = require('../../services/secondFactor');
    if (!second.isRequired(e)) throw e;
    return res.redirect(303, second.pageUrl(e, redirect));
  }
  // 303 — 애플 콜백은 POST 라 302 면 일부 브라우저가 POST 를 다시 보낸다. GET 콜백에도 무해하다.
  // 새로 가입한 사람(초대 아님·돌아갈 곳 없음)은 «가입 완료» 착지를 한 번 지난다 — 이메일 가입과 같은 자리에서
  //   가입 전환(pq_sign_up)을 한 번 재고 앱으로 간다(docs/MARKETING_TRACKING_DESIGN.md §3-3, Fable D).
  //   시작 목적지(무료 «내 업무 점검» 입구 — 화면 utils/welcomeGate 와 같은 목록)는 돌아갈 곳이 아니라 «가입 뒤 갈 곳» 이다 —
  //   보통 가입처럼 세고 «시작하기» 를 거쳐 그리로 간다(docs/diagnosis/WORK_CHECK_DESIGN.md §13).
  if (isNewUser && !inviteResolved && (!redirect || SIGNUP_START_PATHS.has(redirect))) {
    const startQ = redirect ? `&redirect=${encodeURIComponent(redirect)}` : '';
    return res.redirect(303, `/register?done=1&method=${encodeURIComponent(provider)}${startQ}`);
  }
  return res.redirect(303, buildRedirectTarget({ ok: true, isNewUser, redirect }));
}

module.exports = { finishOauthLogin, failLogin, createOauthUser, findOauthProspect, PROVIDER_LABEL, SIGNUP_START_PATHS };
