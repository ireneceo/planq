// services/loginSession.js — 로그인을 **여는 한 곳** (docs/ACCOUNT_SECURITY_DESIGN.md 2-1 · 2026-12-30)
//
//   비밀번호·이메일 코드·구글·애플·앱 복귀·가입·dev-login 이 전부 openSession 을 지난다:
//     두 번째 확인(2단계를 켠 사람 · services/secondFactor — 아직이면 SecondFactorRequired 를 던진다) → 기기 찾기/만들기 → 토큰 → refresh 행 → 쿠키 → 계정 묶음 정리 → 감사 → (처음 보는 기기면) 알림
//   ★ createRefreshTokenRow 를 부르는 곳은 이 파일과 /api/auth/refresh 뿐이다(가드 loginfunnel) — 새 로그인 길이 알림·기기 목록에서 빠지지 않게.
'use strict';
const {
  TTL_MS_BY_KIND, resolveClientKind, createRefreshTokenRow, generateAccessToken, generateRefreshToken, setRefreshCookies,
} = require('./authTokens');
const loginDevice = require('./loginDevice');
const secondFactor = require('./secondFactor');

/** 기기를 정한다. 실패해도 로그인은 된다(did 없이 — 본인 확인만 못 한다). */
async function resolveDevice(req, user, { browserId, clientKind, method, transaction }) {
  const id = loginDevice.readBrowserId(req) || (loginDevice.isBrowserId(browserId) ? browserId : null) || loginDevice.newBrowserId();
  try {
    const r = await loginDevice.findOrCreate(req, user.id, { browserId: id, clientKind, method, transaction });
    return { ...r, browserId: id };
  } catch (e) {
    console.warn('%s [auth] login device failed user=%s %s', new Date().toISOString(), user.id, e.message);
    return { device: null, fresh: false, browserId: id };
  }
}

/**
 * 1) 행까지(트랜잭션 안에서 부를 수 있다 — 가입).
 * @param {boolean} [opts.created] 이 요청이 계정을 만들었나 — 첫 기기는 알리지 않는다
 */
async function prepareSession(req, user, { method = 'password', remember = true, transaction = null, browserId = null, created = false, proof = null, second = null, trust = false, then = null, res = null } = {}) {
  // ★ 두 번째 확인 — 기기 행·토큰·refresh 행을 만들기 전에. 통과하지 못하면 여기서 던진다(로그인 길이 어디든 같은 문).
  await secondFactor.gate(req, res, user, { method, remember, browserId, proof, then });
  if (then) await require('./oauthLink').apply(req, user, then);   // 미뤄 둔 연결 저장 — 확인 뒤에만
  const clientKind = resolveClientKind(req);
  const { device, fresh, browserId: bid } = await resolveDevice(req, user, { browserId, clientKind, method, transaction });
  if (device && trust && secondFactor.valid(proof, user.id)) await require('./twoFactor').trustDevice(user.id, device.id);
  const refreshToken = generateRefreshToken(user, clientKind, remember);
  const row = await createRefreshTokenRow(user, refreshToken, req, transaction, { clientKind, loginDeviceId: device ? device.id : null });
  return { user, method, second, remember, clientKind, device, fresh, browserId: bid, created, refreshToken, row,
    accessToken: generateAccessToken(user, device ? device.id : null) };
}

/** 2) 쿠키·정리·감사·알림(커밋 뒤). */
async function finishSession(req, res, s) {
  const { user } = s;
  setRefreshCookies(res, s.refreshToken, s.row, s.remember);
  loginDevice.writeCookie(res, s.browserId);
  // «계정 추가» 의도가 없으면 이 기기의 다른 계정은 정리(공용 PC, MULTI_ACCOUNT_DESIGN 7절 2)
  await require('./deviceAccounts').afterLogin(req, res, user.id, s.remember ? TTL_MS_BY_KIND[s.clientKind] : undefined);
  require('./authAudit').signInOk(req, user, { method: s.method, second: s.second, clientKind: s.clientKind, remember: s.remember, deviceId: s.device ? s.device.id : null, newDevice: s.fresh && !s.created });
  if (s.device && s.fresh && !s.created) {
    // 응답을 붙잡지 않는다 — 메일이 늦어도 로그인은 바로 된다
    setImmediate(() => { require('./securityNotice').newDevice(req, user, s.device).catch((e) => console.warn('[newDevice notice]', e.message)); });
  }
  return s.accessToken;
}

async function openSession(req, res, user, opts = {}) {
  const s = await prepareSession(req, user, { ...opts, res });
  await user.update({ last_login_at: new Date() });
  const token = await finishSession(req, res, s);
  if (secondFactor.valid(opts.proof, user.id)) await require('./accountRecovery').onSignedIn(req, user.id).catch((e) => console.warn('[recovery stop]', e.message));
  return token;
}

module.exports = { openSession, prepareSession, finishSession };
