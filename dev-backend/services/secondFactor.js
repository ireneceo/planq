// services/secondFactor.js — 로그인의 두 번째 확인: 문 하나 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 1·2·6 · 2027-01-01)
//
//   gate() 는 services/loginSession 이 로그인을 열기 **전에** 부른다. 2단계를 켠 사람 · 기억된 기기 아님 · 증명 없음이면
//   SecondFactorRequired 를 **던진다** — 처리를 빠뜨린 로그인 길은 로그인이 아니라 오류가 된다.
//   이어 갈 정보는 1회용 표식(10분, 이 브라우저의 pq_dev 에 묶음)에만 있다. 로그인 쿠키(refresh·힌트·이미지)는 하나도 나가지 않는다.
//   증명(proof)은 이 파일이 만든 객체만 통한다 — 부르는 쪽이 { done:true } 같은 값으로 건너뛸 수 없다.
//   ★ 숫자·복구 코드만 24시간 10번 한도로 쉰다. 1차를 통과한 사람만 여기 오고, 기억된 기기와 패스키는 쉬지 않는다 — 밖에서 남을 잠글 수 없다.
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');
const store = require('./ephemeralStore');
const twoFactor = require('./twoFactor');
const loginDevice = require('./loginDevice');

const KIND = 'second_factor';
const TTL_MS = 10 * 60 * 1000;
const FAIL_CAP = 10; const WINDOW_MS = 24 * 60 * 60 * 1000;
const ALERT_AT = 3;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// 비밀번호가 바뀌면 그 전에 1차를 통과한 표식은 못 쓴다
const pwMark = (user) => sha(`pw:${user.id}:${user.password_hash || ''}`).slice(0, 24);

class SecondFactorRequired extends Error {
  constructor(info) { super('second_factor_required'); this.code = 'SECOND_FACTOR_REQUIRED'; this.info = info; }
}
const isRequired = (e) => !!e && e.code === 'SECOND_FACTOR_REQUIRED' && !!e.info;

const proofs = new WeakMap();
function mint(userId, how) { const p = Object.freeze({ how }); proofs.set(p, Number(userId)); return p; }
const valid = (proof, userId) => !!proof && typeof proof === 'object' && proofs.get(proof) === Number(userId);

/** 로그인을 열어도 되나. 안 되면 던진다. */
async function gate(req, res, user, { method, remember, browserId = null, proof = null, then = null }) {
  if (valid(proof, user.id)) return;
  if (!(await twoFactor.isOn(user.id))) return;
  const bid = loginDevice.readBrowserId(req) || (loginDevice.isBrowserId(browserId) ? browserId : null) || loginDevice.newBrowserId();
  const { LoginDevice, User } = require('../models');
  const known = await LoginDevice.findOne({ where: { user_id: user.id, browser_id: bid, revoked_at: null, trusted_until: { [Op.gt]: new Date() } }, attributes: ['id'] });
  if (known) return;
  const fresh = await User.findByPk(user.id, { attributes: ['id', 'password_hash'] });
  const token = crypto.randomBytes(32).toString('base64url');
  await store.set(KIND, sha(token), { user_id: user.id, method, remember: remember !== false, browser: sha(bid), pw: pwMark(fresh), then: then || null }, TTL_MS);
  if (res) loginDevice.writeCookie(res, bid);   // 로그인 열쇠가 아니다 — «표식을 받은 그 브라우저인가» 만 답한다
  require('./auditService').logAudit(req, { action: 'auth.second_factor_required', targetType: 'User', targetId: user.id, userId: user.id, businessId: null, newValue: { method, ua: String(req.headers['user-agent'] || '').slice(0, 80) } });
  throw new SecondFactorRequired({ token, methods: twoFactor.names(await twoFactor.methods(user.id)), expires_in: TTL_MS / 1000 });
}

/** JSON 으로 답하는 길 — 200 이지만 success:false 라 옛 화면은 로그인으로 보지 않는다. 실패가 아니므로 로그인 한도도 쓰지 않는다. */
function sendJson(res, e) {
  res.set('Cache-Control', 'no-store');
  return res.status(200).json({ success: false, code: 'second_factor_required', message: 'second_factor_required', second_factor: e.info });
}
/** 주소를 옮기는 길(구글·애플·웹 복귀) — 표식은 # 뒤에 둔다(서버 기록·다른 사이트로 새지 않게). */
function pageUrl(e, redirect = null) {
  return `/login${redirect ? `?redirect=${encodeURIComponent(redirect)}` : ''}#sf=${e.info.token}`;
}

/** 표식을 읽는다(쓰지 않음). 이 브라우저 것이 아니거나 그사이 비밀번호·상태가 바뀌었으면 null. */
async function peek(req, token) {
  if (!TOKEN_RE.test(String(token || ''))) return null;
  const row = await store.get(KIND, sha(token));
  const p = row && row.payload;
  const bid = loginDevice.readBrowserId(req);
  if (!p || !bid || !store.safeEqual(sha(bid), p.browser)) return null;
  const user = await require('../models').User.findByPk(p.user_id);
  if (!user || user.status !== 'active' || user.is_ai || user.is_guest || !store.safeEqual(pwMark(user), p.pw)) return null;
  return { p, user, key: sha(token), browser: p.browser };
}
const consume = async (key) => (await store.consume(KIND, key)) === 1;
const mark = (key, payload) => store.update(KIND, key, payload);

async function info(req, token) {
  const s = await peek(req, token);
  if (!s) return null;
  const m = await twoFactor.methods(s.user.id);
  return { methods: twoFactor.names(m), email: require('./stepUp').maskEmail(s.user.email), resting: (await failures(s.user.id, 'second')) >= FAIL_CAP };
}

// ─── 횟수 ───
async function failures(userId, kind, t = null) {
  return require('../models').SecondFactorAttempt.count({ where: { user_id: userId, kind, ok: false, created_at: { [Op.gt]: new Date(Date.now() - WINDOW_MS) } }, transaction: t });
}
/** 먼저 «틀림» 으로 적고 자리를 잡는다(동시에 여러 번 맞혀 보지 못하게). 한도면 null. 맞으면 부른 쪽이 row.update({ok:true}). */
async function reserve(userId, kind) {
  const { SecondFactorAttempt, User } = require('../models');
  return require('../config/database').sequelize.transaction(async (t) => {
    await User.findByPk(userId, { attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t });
    if ((await failures(userId, kind, t)) >= FAIL_CAP) return null;
    await SecondFactorAttempt.destroy({ where: { user_id: userId, created_at: { [Op.lt]: new Date(Date.now() - 7 * WINDOW_MS) } }, transaction: t });
    return SecondFactorAttempt.create({ user_id: userId, kind, ok: false }, { transaction: t });
  });
}

async function failed(req, user, how) {
  require('./auditService').logAudit(req, { action: 'auth.second_factor_failed', targetType: 'User', targetId: user.id, userId: user.id, businessId: null, newValue: { method: how, ua: String(req.headers['user-agent'] || '').slice(0, 80) } });
  // 1차는 통과했는데 두 번째에서 막혔다 = 비밀번호나 메일함이 샜을 수 있다. 24시간에 한 번, 3번째부터 알린다(동시에 여러 번 틀려도 한 번).
  if ((await failures(user.id, 'second')) >= ALERT_AT && (await store.setIfAbsent(KIND, `alert:${user.id}`, null, WINDOW_MS))) require('./securityNotice').secondFactorFailed(req, user).catch((e) => console.warn('[second factor notice]', e.message));
}

const passkeyOptions = async (req, token) => {
  const s = await peek(req, token);
  if (!s) return { ok: false, code: 'second_factor_expired', status: 401 };
  const r = await require('./passkey').authOptions({ purpose: 'second', userId: s.user.id, browser: s.browser });
  return r.ok ? r : { ...r, status: 400 };
};

/**
 * 두 번째 확인을 하고 로그인을 연다.
 * @returns {{ok:true, user, token, next}|{ok:false, code, status}}
 */
async function complete(req, res, { token, method, code, response, trust = false }) {
  const bad = (c, status) => ({ ok: false, code: c, status });
  const s = await peek(req, token);
  if (!s) return bad('second_factor_expired', 401);
  const { user, p } = s;
  let ok = false;
  if (method === 'passkey') ok = (await require('./passkey').verify(response, { purpose: 'second', userId: user.id, browser: s.browser })).ok;
  else if (method === 'totp' || method === 'recovery_code') {
    const seat = await reserve(user.id, 'second');
    if (!seat) return bad('second_factor_resting', 429);
    ok = await twoFactor.checkCode(user.id, method, code);
    if (ok) await seat.update({ ok: true });
  } else return bad('second_factor_method', 400);
  if (!ok) { await failed(req, user, method); return bad('second_factor_invalid', 401); }
  if (!(await consume(s.key))) return bad('second_factor_expired', 401);
  if (method === 'recovery_code') require('./securityNotice').changedLater(req, user, { change: 'recovery_code_used' });
  return { ok: true, user, ...(await open(req, res, user, p, method, trust)) };
}

/** 확인이 끝난 뒤 — 미뤄 둔 일(구글·애플 붙이기)을 저장하고 로그인을 연다. */
async function open(req, res, user, p, how, trust) {
  const accessToken = await require('./loginSession').openSession(req, res, user, { method: p.method, remember: p.remember, then: p.then, proof: mint(user.id, how), second: how, trust: trust === true });
  return { token: accessToken, next: (p.then && p.then.next) || null };
}

module.exports = { gate, isRequired, sendJson, pageUrl, peek, consume, mark, info, passkeyOptions, complete, open, mint, valid, reserve, failures, FAIL_CAP, ALERT_AT, TTL_MS };
