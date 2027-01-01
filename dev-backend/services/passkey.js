// services/passkey.js — 패스키 만들기·확인 한 곳 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 3 · 2027-01-01)
//
//   검증은 공개 라이브러리(@simplewebauthn/server 13 — 14 는 Node 22 이상)가 한다. 여기는 «요청 번호 한 번만 · 누구에게 낸 것인가 · 어느 행인가» 만.
//   요청 번호(challenge)는 서버가 5분 들고 있다가 확인하는 순간 지운다 — 같은 응답을 두 번 쓸 수 없다.
//   쓰임(purpose): register 등록 · login 패스키로 로그인(누구인지 모름) · second 두 번째 확인 · step_up 본인 확인. 서로 바꿔 쓸 수 없다.
//   도메인은 설정값 — WEBAUTHN_RP_ID(기본 = 앱 주소의 도메인) · WEBAUTHN_ORIGINS(쉼표 · 기본 = 앱 주소).
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');
const store = require('./ephemeralStore');

const KIND = 'webauthn_challenge';
const TTL_MS = 5 * 60 * 1000;
const MAX_PER_USER = 10;

const lib = () => require('@simplewebauthn/server');
const appUrl = () => new URL(String(require('./platformNotify').APP_URL || 'https://planq.kr'));
const rpId = () => String(process.env.WEBAUTHN_RP_ID || '').trim() || appUrl().hostname;
const origins = () => { const v = String(process.env.WEBAUTHN_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean); return v.length ? v : [appUrl().origin]; };
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
// 기기에 적히는 계정 번호 — 우리 사람 번호를 그대로 적지 않는다
const handleOf = (userId) => new Uint8Array(crypto.createHmac('sha256', String(process.env.JWT_SECRET || '')).update(`planq-passkey-user:${userId}`).digest());

const keep = (challenge, payload) => store.set(KIND, sha(challenge), payload, TTL_MS);
/** 응답이 들고 온 요청 번호를 꺼내 지운다. 우리가 낸 것이 아니거나 이미 썼거나 쓰임·사람·브라우저가 다르면 null. */
async function take(response, want) {
  let challenge;
  try { challenge = JSON.parse(Buffer.from(String(response.response.clientDataJSON), 'base64url').toString('utf8')).challenge; } catch { return null; }
  if (typeof challenge !== 'string' || !challenge) return null;
  const row = await store.get(KIND, sha(challenge));
  if (!row || (await store.consume(KIND, sha(challenge))) !== 1) return null;
  const p = row.payload || {};
  for (const [k, v] of Object.entries(want)) if ((p[k] ?? null) !== (v ?? null)) return null;
  return challenge;
}

const transportsOf = (t) => (Array.isArray(t) ? t.filter((x) => typeof x === 'string' && x.length < 20).slice(0, 8) : undefined);
const arr = (v) => (typeof v === 'string' ? JSON.parse(v) : v) || undefined;

async function registerOptions(user, did) {
  const { UserPasskey } = require('../models');
  const mine = await UserPasskey.findAll({ where: { user_id: user.id, rp_id: rpId() } });
  if (mine.length >= MAX_PER_USER) return { ok: false, code: 'passkey_limit' };
  const options = await lib().generateRegistrationOptions({
    rpName: 'PlanQ', rpID: rpId(), userID: handleOf(user.id), userName: user.email, userDisplayName: user.name || user.email, attestationType: 'none',
    excludeCredentials: mine.map((p) => ({ id: p.credential_id, transports: arr(p.transports) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  await keep(options.challenge, { purpose: 'register', user_id: user.id, did });
  return { ok: true, options };
}
async function register(user, did, response, name) {
  const { UserPasskey } = require('../models');
  const challenge = await take(response || {}, { purpose: 'register', user_id: user.id, did });
  if (!challenge) return { ok: false, code: 'passkey_invalid' };
  let v;
  try { v = await lib().verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origins(), expectedRPID: rpId(), requireUserVerification: true }); } catch (e) { console.warn('[passkey register]', e.message); return { ok: false, code: 'passkey_invalid' }; }
  if (!v.verified || !v.registrationInfo) return { ok: false, code: 'passkey_invalid' };
  const c = v.registrationInfo.credential;
  if (c.id.length > 1400) return { ok: false, code: 'passkey_invalid' };
  if (await UserPasskey.count({ where: { user_id: user.id } }) >= MAX_PER_USER) return { ok: false, code: 'passkey_limit' };
  try {
    const row = await UserPasskey.create({ user_id: user.id, credential_id: c.id, public_key: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter, rp_id: rpId(), transports: transportsOf(c.transports) || null, name: String(name || '').slice(0, 60) || 'PlanQ' });
    return { ok: true, id: row.id };
  } catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') return { ok: false, code: 'passkey_exists' };
    throw e;
  }
}

/** 확인 요청 번호. userId 없이 부르면 «패스키로 로그인»(기기가 고른다). */
async function authOptions({ purpose, userId = null, did = null, browser = null }) {
  const { UserPasskey } = require('../models');
  const mine = userId ? await UserPasskey.findAll({ where: { user_id: userId, rp_id: rpId() } }) : [];
  if (userId && !mine.length) return { ok: false, code: 'passkey_none' };
  const options = await lib().generateAuthenticationOptions({ rpID: rpId(), userVerification: 'required', allowCredentials: mine.map((p) => ({ id: p.credential_id, transports: arr(p.transports) })) });
  await keep(options.challenge, { purpose, user_id: userId, did, browser });
  return { ok: true, options };
}
/** @returns {{ok:true, userId, passkeyId}|{ok:false, userId?}} */
async function verify(response, { purpose, userId = null, did = null, browser = null }) {
  const { UserPasskey } = require('../models');
  const challenge = await take(response || {}, { purpose, user_id: userId, did, browser });
  if (!challenge) return { ok: false };
  const row = typeof response.id === 'string' ? await UserPasskey.findOne({ where: { credential_id: response.id, rp_id: rpId(), ...(userId ? { user_id: userId } : {}) } }) : null;
  if (!row) return { ok: false };
  let v;
  try {
    v = await lib().verifyAuthenticationResponse({ response, expectedChallenge: challenge, expectedOrigin: origins(), expectedRPID: rpId(), requireUserVerification: true,
      credential: { id: row.credential_id, publicKey: new Uint8Array(Buffer.from(row.public_key, 'base64url')), counter: Number(row.counter), transports: arr(row.transports) } });
  } catch (e) { console.warn('[passkey verify] user=%s %s', row.user_id, e.message); return { ok: false, userId: row.user_id }; }
  if (!v.verified) return { ok: false, userId: row.user_id };
  const next = Number(v.authenticationInfo.newCounter) || 0;
  // 세는 기기(보안 키)는 앞 번호로 돌아가지 못한다 — 0 만 보내는 기기(대부분의 휴대폰)는 요청 번호가 재사용을 막는다
  const [n] = await UserPasskey.update({ counter: next, last_used_at: new Date() }, { where: { id: row.id, ...(next ? { counter: { [Op.lt]: next } } : {}) } });
  // 같은 초에 두 번 쓰면 바뀐 칸이 없어 0 이 온다 — 세지 않는 기기(0)는 행이 있으면 통과
  const good = next ? n === 1 : !!(await UserPasskey.findByPk(row.id, { attributes: ['id'] }));
  return good ? { ok: true, userId: row.user_id, passkeyId: row.id } : { ok: false, userId: row.user_id };
}

let avail = { at: 0, on: false };
/** 로그인 화면에 «패스키로 로그인» 을 보일까 — 2단계가 켜졌거나, 이미 만든 사람이 있다(스위치를 내려도 그 사람은 들어와야 한다). */
async function offered() {
  if (Date.now() - avail.at < 60 * 1000) return avail.on;
  const flag = require('./accountSecurityFlag'); const sc = flag.scope();
  const on = (flag.stage() >= 2 && (sc.all || sc.ids.length > 0)) || (await require('../models').UserPasskey.count({ limit: 1 })) > 0;
  avail = { at: Date.now(), on };
  return on;
}

module.exports = { registerOptions, register, authOptions, verify, offered, rpId, origins, MAX_PER_USER };
