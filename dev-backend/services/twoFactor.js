// services/twoFactor.js — 2단계 인증 상태와 수단의 정본 (docs/ACCOUNT_SECURITY_DESIGN.md 3절 · 2027-01-01)
//
//   켬 = users.two_factor_on_at. 수단 = 패스키(user_passkeys) · 인증 앱(user_totp) · 복구 코드(user_recovery_codes 한 벌 10개).
//   켜려면: 이메일 인증된 계정 · 수단 하나 이상 · 복구 코드를 «저장했습니다».
//   ★ 이메일(로그인 이메일·예비 이메일)은 수단이 아니다. 여기에 이메일 길을 더하지 않는다.
//   ★ 스위치(accountSecurityFlag)는 «새로 켤 수 있나» 만 정한다 — 이미 켠 사람은 스위치를 내려도 계속 지켜진다.
//   ★ 켜진 동안 마지막 수단은 지울 수 없다(먼저 끄기). 통째로 지우는 wipe 는 계정 되찾기·익명화만 부른다.
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');
const keyring = require('./keyring');
const totp = require('./totp');
const { readCredential } = require('./credentialFields');

const CODE_COUNT = 10;
const LOW_CODES = 3;
const PENDING_TOTP_MS = 15 * 60 * 1000;
const CODE_ALPHA = '23456789ABCDEFGHJKMNPQRSTVWXYZ';   // 헷갈리는 글자(0·1·I·L·O·U) 없음
const AAD = 'user_recovery_codes.code';

const M = () => require('../models');
const affected = (meta) => (typeof meta === 'number' ? meta : Number((meta && meta.affectedRows) || 0));

async function isOn(userId, transaction = null) {
  const u = await M().User.findByPk(userId, { attributes: ['id', 'two_factor_on_at'], transaction });
  return !!(u && u.two_factor_on_at);
}

/** 가진 수단 — 지금 쓸 수 있는 것만. */
async function methods(userId) {
  const { UserPasskey, UserTotp, UserRecoveryCode } = M();
  const [passkeys, app, codes] = await Promise.all([
    UserPasskey.count({ where: { user_id: userId } }),
    UserTotp.count({ where: { user_id: userId, confirmed_at: { [Op.ne]: null } } }),
    UserRecoveryCode.count({ where: { user_id: userId, active_at: { [Op.ne]: null }, used_at: null } }),
  ]);
  return { passkey: passkeys, totp: app > 0, recovery_codes: codes };
}
const names = (m) => [m.passkey ? 'passkey' : null, m.totp ? 'totp' : null, m.recovery_codes ? 'recovery_code' : null].filter(Boolean);

/** 본인 확인·보안 알림이 걸린 사람인가 — 스위치가 켜졌거나, 이미 2단계를 켰거나 패스키를 가졌다(스위치를 내려도 지켜진다). */
async function guarded(userId) {
  if (await require('./accountSecurityFlag').isOnFor(userId)) return true;
  if (await isOn(userId)) return true;
  return (await M().UserPasskey.count({ where: { user_id: userId } })) > 0;
}
/** «보안» 화면이 열리나 — 위에 더해, 내 확인을 기다리는 되찾기 요청이 있는 대표·운영팀. */
const manages = async (userId) => (await guarded(userId)) || require('./accountRecovery').hasInbox(userId);
const canSetUp = (userId) => require('./accountSecurityFlag').isOnFor(userId, 2);

// ─── 인증 앱 ───
async function startTotp(user) {
  const { UserTotp } = M();
  const secret = totp.newSecret();
  const [row] = await UserTotp.findOrCreate({ where: { user_id: user.id }, defaults: { user_id: user.id } });
  await row.update({ pending_secret_enc: secret, pending_at: new Date() });
  return { secret, url: totp.otpauthUrl(secret, user.email) };
}
/** 새 인증 앱의 첫 숫자. 맞으면 그 앱으로 바뀐다(쓰던 것은 그 순간 끝). */
async function confirmTotp(userId, code) {
  const { UserTotp } = M();
  const row = await UserTotp.findOne({ where: { user_id: userId } });
  if (!row || !row.pending_at || Date.now() - new Date(row.pending_at).getTime() > PENDING_TOTP_MS) return { ok: false, code: 'totp_setup_expired' };
  const secret = readCredential(row, 'user_totp', 'pending_secret_enc');
  const step = secret ? totp.matchStep(secret, code) : null;
  if (step === null) return { ok: false, code: 'code_invalid' };
  const replaced = !!row.confirmed_at;
  // 그 사이 다른 창이 새 비밀값을 만들었으면(같은 pending_at 이 아니면) 아무것도 안 바꾼다
  const [n] = await UserTotp.update({ secret_enc: secret, confirmed_at: new Date(), last_step: step, pending_secret_enc: null, pending_at: null },
    { where: { id: row.id, pending_at: row.pending_at } });
  return n ? { ok: true, replaced } : { ok: false, code: 'totp_setup_expired' };
}
async function checkTotp(userId, code) {
  if (!/^\d{6}$/.test(String(code || '').replace(/\s/g, ''))) return false;
  const row = await M().UserTotp.findOne({ where: { user_id: userId, confirmed_at: { [Op.ne]: null } } });
  const step = row ? totp.matchStep(readCredential(row, 'user_totp', 'secret_enc'), code) : null;
  if (step === null) return false;
  // 같은 숫자는 한 번만 — 판단은 이 한 문장이 한다
  const [, meta] = await require('../config/database').sequelize.query(
    'UPDATE user_totp SET last_step = ?, updated_at = NOW() WHERE id = ? AND confirmed_at IS NOT NULL AND (last_step IS NULL OR last_step < ?)', { replacements: [step, row.id, step] });
  return affected(meta) === 1;
}

// ─── 복구 코드 ───
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function newCode() { let s = ''; for (let i = 0; i < 12; i += 1) s += CODE_ALPHA[crypto.randomInt(CODE_ALPHA.length)]; return s; }
const show = (c) => c.match(/.{4}/g).join('-');
/** 새 벌(아직 켜지지 않은). 원문은 지금 한 번만 돌려준다. */
async function newCodes(userId) {
  const { UserRecoveryCode } = M();
  await UserRecoveryCode.destroy({ where: { user_id: userId, active_at: null } });
  const batch = crypto.randomUUID();
  const codes = Array.from({ length: CODE_COUNT }, newCode);
  await UserRecoveryCode.bulkCreate(codes.map((c) => ({ user_id: userId, batch_id: batch, code_hmac: keyring.fingerprint(`${userId}|${c}`, AAD) })));
  return { batch, codes: codes.map(show) };
}
/** «저장했습니다» — 이 벌을 켜고 옛 벌을 버린다. */
async function activateCodes(userId, batch, t) {
  const { UserRecoveryCode } = M();
  const [n] = await UserRecoveryCode.update({ active_at: new Date() }, { where: { user_id: userId, batch_id: String(batch || ''), active_at: null }, transaction: t });
  if (n !== CODE_COUNT) return false;
  await UserRecoveryCode.destroy({ where: { user_id: userId, batch_id: { [Op.ne]: String(batch) } }, transaction: t });
  return true;
}
async function checkRecoveryCode(userId, code) {
  const c = normCode(code);
  if (c.length !== 12) return false;
  const [n] = await M().UserRecoveryCode.update({ used_at: new Date() },
    { where: { user_id: userId, code_hmac: { [Op.in]: keyring.fingerprints(`${userId}|${c}`, AAD) }, active_at: { [Op.ne]: null }, used_at: null }, limit: 1 });
  return n === 1;
}
const checkCode = (userId, method, code) => (method === 'totp' ? checkTotp(userId, code) : method === 'recovery_code' ? checkRecoveryCode(userId, code) : Promise.resolve(false));

// ─── 켜기·끄기 ───
const withUser = (userId, fn) => require('../config/database').sequelize.transaction(async (t) => fn(await M().User.findByPk(userId, { lock: t.LOCK.UPDATE, transaction: t }), t));

/** 켜기 — 수단이 있고 복구 코드 한 벌을 저장했다고 한 사람만. 지금 기기는 기억된 기기로 둔다. */
async function turnOn(userId, batch, did) {
  const m = await methods(userId);
  if (!m.passkey && !m.totp) return { ok: false, code: 'second_factor_missing' };
  const r = await withUser(userId, async (u, t) => {
    if (!u.email_verified_at) return { ok: false, code: 'email_not_verified' };
    if (u.two_factor_on_at) return { ok: false, code: 'already_on' };
    if (!(await activateCodes(userId, batch, t))) return { ok: false, code: 'recovery_codes_expired' };
    await u.update({ two_factor_on_at: new Date() }, { transaction: t });
    return { ok: true };
  });
  if (r.ok && did) await trustDevice(userId, did);
  return r;
}
async function replaceCodes(userId, batch) {
  return withUser(userId, async (u, t) => (await activateCodes(userId, batch, t) ? { ok: true } : { ok: false, code: 'recovery_codes_expired' }));
}
/** 끄기 — 인증 앱·복구 코드는 지우고 패스키는 로그인 방법으로 남긴다. */
async function turnOff(userId) {
  const { UserTotp, UserRecoveryCode, LoginDevice } = M();
  return withUser(userId, async (u, t) => {
    if (!u.two_factor_on_at) return { ok: false, code: 'already_off' };
    await UserTotp.destroy({ where: { user_id: userId }, transaction: t });
    await UserRecoveryCode.destroy({ where: { user_id: userId }, transaction: t });
    await LoginDevice.update({ trusted_until: null }, { where: { user_id: userId }, transaction: t });
    await u.update({ two_factor_on_at: null }, { transaction: t });
    return { ok: true };
  });
}
/** 전부 지우기(계정 되찾기·익명화) — 잃어버린 휴대폰의 패스키도 같이 지운다. */
async function wipe(userId, t) {
  const { UserTotp, UserRecoveryCode, UserPasskey, LoginDevice, User } = M();
  for (const X of [UserTotp, UserRecoveryCode, UserPasskey]) await X.destroy({ where: { user_id: userId }, transaction: t });
  await LoginDevice.update({ trusted_until: null, step_up_at: null }, { where: { user_id: userId }, transaction: t });
  await User.update({ two_factor_on_at: null }, { where: { id: userId }, transaction: t });
}
/** 수단 하나 지우기 — 켜진 동안 마지막 것이면 거절. 사람 행을 잠그고 세므로 두 개를 동시에 지워도 하나는 남는다. */
async function dropMethod(userId, kind, id = null) {
  const { UserPasskey, UserTotp } = M();
  return withUser(userId, async (u, t) => {
    if (kind === 'passkey' && !(await UserPasskey.findOne({ where: { id: Number(id) || 0, user_id: userId }, attributes: ['id'], transaction: t }))) return { ok: false, code: 'not_found' };
    const passkeys = await UserPasskey.count({ where: { user_id: userId }, transaction: t });
    const app = await UserTotp.count({ where: { user_id: userId, confirmed_at: { [Op.ne]: null } }, transaction: t });
    const left = kind === 'passkey' ? passkeys - 1 + app : passkeys;
    if (u.two_factor_on_at && left < 1) return { ok: false, code: 'last_second_factor' };
    const n = kind === 'passkey' ? await UserPasskey.destroy({ where: { id: Number(id) || 0, user_id: userId }, transaction: t }) : await UserTotp.destroy({ where: { user_id: userId }, transaction: t });
    return n ? { ok: true } : { ok: false, code: 'not_found' };
  });
}

const TRUST_MS = 30 * 24 * 60 * 60 * 1000;
const trustDevice = (userId, did) => M().LoginDevice.update({ trusted_until: new Date(Date.now() + TRUST_MS) }, { where: { id: did, user_id: userId, revoked_at: null } });

/** 보안 화면이 보일 것. */
async function summary(userId) {
  const { UserPasskey, User } = M();
  const [u, m, passkeys, setup] = await Promise.all([
    User.findByPk(userId, { attributes: ['id', 'two_factor_on_at'] }), methods(userId),
    UserPasskey.findAll({ where: { user_id: userId }, attributes: ['id', 'name', 'created_at', 'last_used_at'], order: [['id', 'ASC']] }), canSetUp(userId),
  ]);
  return {
    on: !!u.two_factor_on_at, on_at: u.two_factor_on_at, can_set_up: setup, totp: m.totp, recovery_codes_left: m.recovery_codes, recovery_codes_low: !!u.two_factor_on_at && m.recovery_codes <= LOW_CODES,
    passkeys: passkeys.map((p) => ({ id: p.id, name: p.name, created_at: p.get('created_at'), last_used_at: p.last_used_at })),
  };
}

module.exports = { isOn, methods, names, guarded, manages, canSetUp, startTotp, confirmTotp, newCodes, checkCode, turnOn, replaceCodes, turnOff, wipe, dropMethod, trustDevice, summary, CODE_COUNT, LOW_CODES, TRUST_MS };
