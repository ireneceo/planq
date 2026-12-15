// routes/oauth/core.js — OAuth 라우트들이 **함께 쓰는** 상태와 헬퍼.
//
// ★ 왜 별도 모듈인가 (2026-09-06 분리): 아래 두 Map 은 **경계를 가로지른다**.
//     confirmStash    : /google/callback(쓰기) ↔ /google/connect-confirm(읽기·삭제)
//     usedNativeCodes : /google/web-return    ↔ /google/native-exchange
//   각 라우트 파일이 자기 Map 을 만들면 **두 벌이 되어 흐름이 조용히 깨진다**
//   (연결 확인 토큰이 "만료됨" 으로 뜨고, 일회용 code 가 두 번 먹힌다 = replay 차단 붕괴).
//   그래서 소유자를 하나로 못 박는다. 여기 말고 어디에서도 이 Map 을 만들지 않는다.
//   sweep 타이머도 여기 하나뿐이다 — 모듈이 캐시되므로 몇 번 require 해도 한 번만 돈다.

const jwt = require('jsonwebtoken');
const { setRefreshCookies } = require('../../services/authTokens');
// 옛 /login 의 refresh_token cookie 패턴 재사용 (다중 디바이스 + sliding renewal 정합)
const { helpers } = require('../auth');
const { createRefreshTokenRow, generateRefreshToken, resolveClientKind, TTL_MS_BY_KIND } = helpers;

// connect-confirm token — "이 계정에 구글을 연결할까요?" 확인 사이를 잇는 5분짜리 토큰.
//   ★ 2026-09-10 — 메모리 `Map`(confirmStash) 에서 `ephemeral_tokens`(kind='oauth_confirm') 로.
//     배포 재시작마다 사라져 확인 화면이 "만료됨" 으로 떨어졌다. 소비는 `consume`(삭제 건수) 로
//     1회용을 원자화한다 — 옛 `get → delete` 두 문장은 동시 요청이 둘 다 통과한다.
const ephemeral = require('../../services/ephemeralStore');
const USED_CODE_KIND = 'oauth_used_code';
const CONFIRM_KIND = 'oauth_confirm';
const CONFIRM_TTL_MS = 5 * 60 * 1000;

/** 확인 토큰을 만든다(값은 user_id·구글 프로필 조각 — 비밀 아님). 토큰 문자열을 돌려준다. */
async function stashConfirm(data) {
  const token = require('crypto').randomBytes(24).toString('base64url');
  await ephemeral.set(CONFIRM_KIND, token, data || null, CONFIRM_TTL_MS);
  return token;
}
/** 확인 화면이 보여줄 정보 — 읽기만 한다(소비하지 않는다). 없거나 만료면 null. */
async function peekConfirm(token) {
  if (!token || typeof token !== 'string' || token.length > 191) return null;
  const row = await ephemeral.get(CONFIRM_KIND, token);
  return row ? (row.payload || null) : null;
}
/** 확인/취소가 눌리면 **한 번만** 소비한다. 동시에 둘이 오면 한쪽만 payload 를 받는다. */
async function consumeConfirm(token) {
  const payload = await peekConfirm(token);
  if (!payload) return null;
  const removed = await ephemeral.consume(CONFIRM_KIND, token);
  return removed === 1 ? payload : null;
}

// ── 새 계정 만들기 전 확인(끼움 화면) — 2026-12-15 운영 사고(초대받은 회사 메일 계정이 있는데 개인 gmail 로
//   구글 로그인 → 빈 새 계정) 뒤 Fable 설계 판정(D1·D5). 로그인 화면에서 시작한 구글·애플 로그인이
//   **아무 계정과도 안 맞으면 바로 만들지 않고** 묻는다. 15분 · 1회 소비(POST) · info 는 peek.
//   ★ payload 에 user_id 는 없다 — 이 토큰으로는 어떤 기존 계정에도 붙일 수 없다(계정 탈취 길을 만들지 않는다).
//   ★ 웹은 이 브라우저에 묶는다 — 콜백 응답이 HttpOnly 쿠키 `oauth_pend`(비밀) 를 심고 payload 에는 해시만.
//     네이티브는 쿠키가 시스템 브라우저 → 앱 WebView 로 넘어오지 않아 면제(connect-confirm 토큰과 같은 수준).
const PENDING_KIND = 'oauth_pending_signup';
const PENDING_TTL_MS = 15 * 60 * 1000;
const PENDING_COOKIE = 'oauth_pend';
const PENDING_MAX_ATTEMPTS = 10;

/** 끼움 토큰을 만든다. 웹이면 묶음 쿠키를 심는다. 토큰 문자열을 돌려준다. */
async function stashPending(res, data) {
  const crypto = require('crypto');
  const token = crypto.randomBytes(24).toString('base64url');
  const payload = { ...(data || {}) };
  delete payload.bind_hash;
  if (!payload.native) {
    const secret = crypto.randomBytes(24).toString('base64url');
    payload.bind_hash = ephemeral.hashSecret(token, secret);
    res.cookie(PENDING_COOKIE, secret, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', path: '/api/auth', maxAge: PENDING_TTL_MS,
    });
  }
  await ephemeral.set(PENDING_KIND, token, payload, PENDING_TTL_MS);
  return token;
}
/**
 * 끼움 토큰을 읽는다(소비하지 않음). 없음·만료·묶음 불일치·시도 초과면 null.
 *   시도는 매번 센다(info·create 둘 다) — 토큰당 10회.
 */
async function peekPending(req, token) {
  if (!token || typeof token !== 'string' || token.length > 191) return null;
  const row = await ephemeral.get(PENDING_KIND, token);
  if (!row || !row.payload) return null;
  const n = await ephemeral.bumpAttempts(PENDING_KIND, token);
  if (n !== null && n > PENDING_MAX_ATTEMPTS) return null;
  const p = row.payload;
  if (!p.native) {
    const secret = req.cookies && req.cookies[PENDING_COOKIE];
    if (!secret || !p.bind_hash || !ephemeral.safeEqual(ephemeral.hashSecret(token, secret), p.bind_hash)) return null;
  }
  return p;
}
/** 만들기·취소가 눌리면 한 번만 소비한다(동시 둘이면 한쪽만 payload). */
async function consumePending(req, token) {
  const p = await peekPending(req, token);
  if (!p) return null;
  const removed = await ephemeral.consume(PENDING_KIND, token);
  return removed === 1 ? p : null;
}
function clearPendingCookie(res) {
  res.clearCookie(PENDING_COOKIE, { path: '/api/auth' });
}

// ── 로그인한 사람이 구글을 «자기 계정에» 연결하기(설정 › 연결 · 끼움 화면 «다른 메일로 로그인» 뒤 안내) ──
//   Fable D2: 무인증 토큰으로 OauthConnection 을 만드는 길은 두지 않는다. 연결은 **로그인된 세션이 시작한
//   흐름**뿐 — initiate(인증)가 state 에 user_id 를 싣고 이 브라우저에 `oauth_link` 쿠키를 심는다.
//   콜백은 쿠키 해시가 맞을 때만 그 사용자에 붙인다(남이 만든 연결 링크를 눌러도 붙지 않는다).
const LINK_COOKIE = 'oauth_link';

/** **"이 code 를 지금 처음 쓴다" 를 원자적으로 주장한다.** 처음이면 true, 이미 쓰였으면 false.
 *
 * ★ 2026-09-10 Fable FAIL — 예전엔 `has()` 로 검사하고 `set()` 으로 표시하는 **두 문장**이었다.
 *   그 사이에 창이 있어 **같은 jti 로 동시에 두 번 교환하면 둘 다 통과했다**(실측: issued 2회)
 *   = replay 차단이 성립하지 않았다. UNIQUE(kind, token_key) 가 원자성을 주므로 한 문장으로 만든다.
 *   JWT 자체가 만료되면 더 볼 필요가 없으므로 그 시각까지만 보관한다.
 */
async function claimNativeCodeOnce(jti, expMs) {
  const ttl = Math.max(1000, Number(expMs) - Date.now());
  return ephemeral.setIfAbsent(USED_CODE_KIND, String(jti), null, ttl);
}

// 만료 정리는 ephemeralStore 의 sweeper 한 곳이 한다(pair·used_code·confirm·state 전부).
ephemeral.startSweeper();

// 네이티브 앱 OAuth: 시스템 브라우저 세션에 로그인해도 세션 쿠키가 앱 WebView 로 전달되지 않음.
//   → callback 에서 일회용 code(2분, jti 단일사용) 발급 → 딥링크로 앱 복귀 → 앱이 WebView 컨텍스트에서
//     /native-exchange 호출 → 그 응답이 refresh cookie 를 앱 WebView 에 심음. (H-2)
// ★ 이 판단이 **왜** 참이 됐는지 로그에 남긴다 (2026-09-06).
//   운영 안드로이드 태블릿에서 네이티브 복귀 페이지가 떴는데(= 이 함수가 true),
//   운영 refresh_tokens 의 안드로이드 접속은 전부 일반 Chrome(client_kind='web') 이었다.
//   쿠키는 `?client=native` 로만 심기고 10분 살아 있는데, **Custom Tab 은 Chrome 과 쿠키를
//   공유**하므로 앱에서 한 번 시작한 흔적이 같은 브라우저의 다음 로그인에 남을 수 있다.
//   추측을 확정하려면 UA 와 함께 기록이 있어야 한다.
function isNativeOAuth(req) {
  return !!(req.cookies && req.cookies.oauth_native === '1');
}
// ★ 수명 2분 → 10분 (2026-09-06 운영). 2분은 **기계가 즉시 교환할 때만** 맞는 값이다.
//   앱이 안 열려 복귀 페이지에 남으면 사람이 화면을 읽고 버튼을 누르는 데 그보다 오래 걸린다.
//   Irene 실사례: "이걸 누르면 로그인 링크 만료래" → 로그 `web-return 실패 invalid_or_expired_code`.
//   일회용(usedNativeCodes)이라 수명이 길어도 재사용은 못 한다 — 위험은 늘지 않는다.
function issueNativeOAuthCode(user) {
  const jti = `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return jwt.sign({ uid: user.id, purpose: 'native_oauth', jti }, process.env.JWT_SECRET, { expiresIn: '10m' });
}

/** 돌아갈 앱 경로 — 열린 리다이렉트 차단. 같은 출처 상대경로만 (0-F F-2).
 *  제어문자(\x00-\x1f · \x7f, NUL 포함)도 거절한다 — Fable 0-F 비차단 지적(2026-10-08 0-J). */
function safeRedirectPath(v) {
  const s = String(v || '');
  return (s.startsWith('/') && !s.startsWith('//') && !/[\\\s]|:/.test(s) && !/[\x00-\x1f\x7f]/.test(s)
    && s.length <= 512 && s !== '/login' && s !== '/register') ? s : null;
}
/** redirect 가 초대 링크면 그 토큰 */
function inviteTokenOf(redirect) {
  const m = /^\/invite\/([A-Za-z0-9_-]{16,128})/.exec(redirect || '');
  return m ? m[1] : null;
}

// 성공/실패 redirect target (CSP 정합 — inline script X)
function buildRedirectTarget({ ok, error, redirect }) {
  if (!ok) {
    const safeErr = encodeURIComponent(error || 'unknown_error');
    return `/login?oauth_error=${safeErr}`;
  }
  // 신규·기존 모두 /inbox. **온보딩 페이지는 아직 없다** — 옛 코드의 `/onboarding` 은
  //   라우트 대장에 없어 catch-all 이 잡았고, `/` 는 로그인 여부와 무관하게 마케팅 홈이라
  //   (pages/Landing/RootRoute.tsx) **구글로 막 가입한 사용자가 앱이 아니라 랜딩에 떨어졌다.**
  //   온보딩을 만들 때 라우트 등록과 이 분기를 같이 되살릴 것.
  // AuthContext mount 시 tryRefresh() 가 자동 호출되어 refresh_token cookie 로 access token 받음
  //   시작할 때 받은 돌아갈 곳(redirect — 초대 링크·공개 페이지 복귀)이 있으면 그리로 (0-F F-2)
  return safeRedirectPath(redirect) || '/inbox';
}

// refresh_token cookie 발급 — 옛 login 라우트와 동일
// ★ 외부 로그인의 세션은 **전부 이 함수**로 나간다(OAuth 완료 · 앱 페어링 2곳 · 웹 복귀 · 계정 연결 확인).
//   그래서 로그인 감사(docs/AUDIT_GAPS_DECISIONS.md §A)도 여기 한 곳에서 쓴다 — 호출부마다 쓰면 앱 로그인만 빠진다.
async function issueSessionCookie(req, res, user, { method = 'oauth' } = {}) {
  const clientKind = resolveClientKind(req);
  const refreshToken = generateRefreshToken(user, clientKind);
  const row = await createRefreshTokenRow(user, refreshToken, req, null, { clientKind });
  await user.update({ last_login_at: new Date() });
  // 세션 쿠키 한 벌(rt_<id>·rt_last·옛 refresh_token·힌트·이미지)은 services/authTokens.setRefreshCookies 한 곳.
  //   그 뒤 기기 계정 묶음 — «계정 추가» 의도가 안 보이면 다른 계정 정리. 애플 form_post 처럼 쿠키가 안 실려 오면
  //   rt_solo 표식만 남기고 다음 /api/auth 요청(부팅 refresh)이 마저 판정한다(MULTI_ACCOUNT_DESIGN 7절 2).
  setRefreshCookies(res, refreshToken, row, true);
  await require('../../services/deviceAccounts').afterLogin(req, res, user.id, TTL_MS_BY_KIND[clientKind]);
  require('../../services/authAudit').signInOk(req, user, { method, clientKind });
}

module.exports = {
  stashConfirm, peekConfirm, consumeConfirm, claimNativeCodeOnce,
  stashPending, peekPending, consumePending, clearPendingCookie, PENDING_COOKIE, LINK_COOKIE,
  isNativeOAuth, issueNativeOAuthCode,
  buildRedirectTarget, issueSessionCookie, safeRedirectPath, inviteTokenOf,
};
