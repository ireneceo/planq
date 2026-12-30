// services/stepUp.js — «본인 확인 한 번 더» 의 판정 한 곳 (docs/ACCOUNT_SECURITY_DESIGN.md 2-4 · FIX-10 · 2026-12-30)
//
//   중요한 일(자료 전체 내려받기·계좌·로그인 이메일·비밀번호·연결·AI 열쇠·대표 넘기기·삭제) 앞에서 한 번 더 확인한다.
//   확인되면 **지금 기기 행** 에 10분 표식 — 다른 기기에는 통하지 않는다. did 가 없는 토큰(관리자 대리 로그인·옛 토큰)은 통과할 수 없다.
//   수단은 서버가 정한다: 비밀번호가 있으면 비밀번호, 구글·애플 전용이면 로그인 이메일 6자리 코드.
//   ★ 여기서 틀려도 **로그인은 잠그지 않는다**(한도를 따로 센다 — step_up_attempts).
//   ★ 스위치가 꺼진 사람은 통과(종전 동작). 새 «중요한 일» 을 만들면 문에 requireStepUp 을 걸고 가드 stepup 목록에 더한다.
'use strict';
const { Op } = require('sequelize');
const flag = require('./accountSecurityFlag');

const FRESH_MS = 10 * 60 * 1000;
const DEVICE_CAP = 5; const DEVICE_WINDOW_MS = 15 * 60 * 1000;
const USER_CAP = 20; const USER_WINDOW_MS = 24 * 60 * 60 * 1000;
const ALERT_STREAK = 5;
const OAUTH_ONLY = '$2a$12$oauth_no_password_set';

const hasPassword = (user) => !!user.password_hash && !String(user.password_hash).startsWith(OAUTH_ONLY);
const methodFor = (user) => (hasPassword(user) ? 'password' : 'email_code');
function maskEmail(e) {
  const [a, b] = String(e || '').split('@');
  return b ? `${a.slice(0, 2)}${'•'.repeat(Math.max(2, Math.min(6, a.length - 2)))}@${b}` : '';
}

async function currentDevice(req) {
  const did = req.user && req.user.did;
  if (!did) return null;
  return require('../models').LoginDevice.findOne({ where: { id: did, user_id: req.user.id, revoked_at: null } });
}

/** 이 요청이 지금 «중요한 일» 을 해도 되나. */
async function check(req) {
  if (!(await flag.isOnFor(req.user.id))) return { ok: true, off: true };
  const device = await currentDevice(req);
  if (!device) return { ok: false, reason: 'no_device' };
  if (device.step_up_at && Date.now() - new Date(device.step_up_at).getTime() < FRESH_MS) return { ok: true, device };
  return { ok: false, reason: 'needed' };
}

/** 핸들러 안에서 — 통과면 true, 아니면 403 을 내보내고 false. */
async function guard(req, res, why) {
  const c = await check(req);
  if (c.ok) return true;
  // 관리자 대리 로그인 — 그 사람의 비밀번호를 알 수 없으니 묻지 않고 막는다. 다른 code 라 화면이 새로고침(= 관리자 본인 토큰)으로 다시 보내지 않는다
  if (req.user.impersonator) {
    res.status(403).json({ success: false, code: 'step_up_impersonating', message: '대리 로그인 중에는 할 수 없습니다. 본인만 할 수 있는 일입니다.', message_en: 'You can’t do this while signed in on someone’s behalf. Only the account holder can.' });
    return false;
  }
  const { User } = require('../models');
  const me = await User.findByPk(req.user.id, { attributes: ['id', 'email', 'password_hash'] });
  res.status(403).json({
    success: false, message: 'step_up_required', code: 'step_up_required',
    step_up: { reason: c.reason, why, method: me ? methodFor(me) : 'password', email: me ? maskEmail(me.email) : '' },
  });
  return false;
}
/** 라우트 줄에 거는 문. why = 화면이 보일 까닭 열쇠(i18n profile:stepUp.why.<why>). */
function requireStepUp(why) {
  return async (req, res, next) => { try { if (await guard(req, res, why)) next(); } catch (e) { next(e); } };
}

/**
 * 비밀번호·코드로 확인한다.
 * @returns {{ok:true}|{ok:false, code, status}}
 */
async function attempt(req, { method, password, challenge, code }) {
  const { User, LoginDevice, StepUpAttempt } = require('../models');
  const { sequelize } = require('../config/database');
  const bad = (c, status) => ({ ok: false, code: c, status });
  const device = await currentDevice(req);
  if (!device) return bad('step_up_no_device', 403);
  const me = await User.findByPk(req.user.id);
  if (!me) return bad('user_not_found', 404);
  const want = methodFor(me);
  if (method !== want) return bad('step_up_wrong_method', 400);
  if (want === 'password' ? !password : !code) return bad('step_up_input_required', 400);

  // 1) 한 줄로 세워 센다 — 먼저 «틀림» 으로 적고 맞으면 고친다(동시에 여러 번 맞혀 보는 길을 닫는다)
  const reserved = await sequelize.transaction(async (t) => {
    await User.findByPk(me.id, { attributes: ['id'], lock: t.LOCK.UPDATE, transaction: t });
    const since = (ms) => ({ [Op.gt]: new Date(Date.now() - ms) });
    const byDevice = await StepUpAttempt.count({ where: { user_id: me.id, login_device_id: device.id, ok: false, created_at: since(DEVICE_WINDOW_MS) }, transaction: t });
    if (byDevice >= DEVICE_CAP) return 'step_up_too_many';
    const byUser = await StepUpAttempt.count({ where: { user_id: me.id, ok: false, created_at: since(USER_WINDOW_MS) }, transaction: t });
    if (byUser >= USER_CAP) return 'step_up_resting';
    await StepUpAttempt.destroy({ where: { user_id: me.id, created_at: { [Op.lt]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }, transaction: t });
    return StepUpAttempt.create({ user_id: me.id, login_device_id: device.id, ok: false }, { transaction: t });
  });
  if (typeof reserved === 'string') return bad(reserved, 429);

  // 2) 맞는가
  let ok = false;
  if (want === 'password') ok = await require('bcryptjs').compare(String(password), me.password_hash || '');
  else ok = (await require('./loginCode').verify({ challenge, code, purpose: 'step_up', userId: me.id, did: device.id })).ok;
  const audit = require('./auditService');
  if (!ok) {
    const last = await StepUpAttempt.findAll({ where: { user_id: me.id }, order: [['id', 'DESC']], limit: ALERT_STREAK, attributes: ['ok'], raw: true });
    const total = last.length === ALERT_STREAK && last.every((r) => !r.ok)
      ? await StepUpAttempt.count({ where: { user_id: me.id, ok: false, id: { [Op.lte]: reserved.id } } }) : 0;
    audit.logAudit(req, { action: 'auth.step_up_failed', targetType: 'User', targetId: me.id, userId: me.id, businessId: null, newValue: { method: want, device_id: device.id } });
    if (total && total % ALERT_STREAK === 0) require('./securityNotice').stepUpFailed(req, me).catch((e) => console.warn('[stepUp notice]', e.message));
    return bad('step_up_invalid', 401);
  }
  await reserved.update({ ok: true });
  // 그사이 이 기기가 끊겼으면 표식을 남기지 않는다
  const [n] = await LoginDevice.update({ step_up_at: new Date(), step_up_method: want }, { where: { id: device.id, revoked_at: null } });
  if (!n) return bad('step_up_no_device', 403);
  audit.logAudit(req, { action: 'auth.step_up', targetType: 'User', targetId: me.id, userId: me.id, businessId: null, newValue: { method: want, device_id: device.id } });
  return { ok: true, valid_for_sec: FRESH_MS / 1000 };
}

/** 구글·애플 전용 계정 — 로그인 이메일로 6자리 코드. */
async function requestCode(req) {
  const { User } = require('../models');
  const device = await currentDevice(req);
  if (!device) return { ok: false, code: 'step_up_no_device', status: 403 };
  const me = await User.findByPk(req.user.id);
  if (!me || methodFor(me) !== 'email_code') return { ok: false, code: 'step_up_wrong_method', status: 400 };
  const r = require('./loginCode').prepareRequest({ email: me.email, ip: req.ip, lang: me.language, purpose: 'step_up', did: device.id });
  const out = await r.job();
  if (!out.sent) return { ok: false, code: 'step_up_too_many', status: 429 };
  return { ok: true, challenge: r.challenge, ttl_minutes: r.ttlMinutes, email: maskEmail(me.email) };
}

const isOn = (req) => flag.isOnFor(req.user.id);

/** 그 로그인을 한 사람이 쥐고 있을 다른 열쇠 — 계정을 잠가도 이것이 그대로면 다시 들어온다(8-1 답 3 ③). */
const outsideKeyOf = (method) => (/google/.test(method || '') ? 'google' : /apple/.test(method || '') ? 'apple' : method === 'email_code' ? 'mailbox' : method === 'oauth' ? 'oauth' : null);

module.exports = {
  outsideKeyOf, requireStepUp, guard, check, attempt, requestCode, isOn, methodFor, hasPassword, maskEmail, FRESH_MS, DEVICE_CAP, USER_CAP };
