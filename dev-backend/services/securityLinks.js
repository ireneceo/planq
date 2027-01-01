// services/securityLinks.js — 보안 메일 속 한 번 쓰는 링크 (docs/ACCOUNT_SECURITY_DESIGN.md 2-3 · FIX-9 · 2026-12-30)
//
//   not_me      «내가 아닙니다» — 모든 기기 끊기 + 비밀번호 못 쓰게 + 그 로그인 뒤에 생긴 연결 끊기 + 로그인 이메일로 재설정 메일
//   email_undo  «로그인 이메일 되돌리기» — 옛 주소로 되돌림 + 모든 기기 끊기 + 비밀번호 못 쓰게 + 옛 주소로 재설정 메일
//   recovery_cancel «계정 되찾기 멈추기» — 72시간 기다리는 요청을 닫는다. 그것뿐이다
//
//   ★ 원문은 메일에만 있고 여기는 sha256 뿐. 7일 · 한 번. 여는 것(GET)은 아무 일도 하지 않는다 — 메일 검사기가 미리 눌러 본다.
//   ★ 이 링크로 계정에 **들어갈 수는 없다**. 새 비밀번호는 로그인 이메일로 간 재설정 메일로만 정한다(예비 이메일이 열쇠가 되지 않게).
'use strict';
const crypto = require('crypto');
const { Op } = require('sequelize');

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PATH = { not_me: 'security-not-me', email_undo: 'security-undo-email', recovery_cancel: 'security-stop-recovery' };
const OAUTH_ONLY = '$2a$12$oauth_no_password_set';
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const RAW_RE = /^[0-9a-f]{64}$/;

const urlOf = (kind, raw) => `${String(require('./platformNotify').APP_URL || '').replace(/\/$/, '')}/${PATH[kind]}/${raw}`;

/** 새 링크 주소. heldEmail 을 주면 그 주소는 7일 동안 다른 계정이 가져갈 수 없다. */
async function issue(kind, userId, payload = {}, { heldEmail = null } = {}) {
  const { AccountSecurityToken } = require('../models');
  const raw = crypto.randomBytes(32).toString('hex');
  await AccountSecurityToken.create({
    kind, user_id: userId, token_hash: sha256(raw), payload,
    held_email: heldEmail ? String(heldEmail).trim().toLowerCase() : null, expires_at: new Date(Date.now() + TTL_MS),
  });
  return urlOf(kind, raw);
}

/** 살아 있는 링크면 그 행, 아니면 null. 쓰지 않는다. */
async function peek(kind, raw) {
  if (!PATH[kind] || !RAW_RE.test(String(raw || ''))) return null;
  const { AccountSecurityToken } = require('../models');
  return AccountSecurityToken.findOne({ where: { kind, token_hash: sha256(raw), used_at: null, expires_at: { [Op.gt]: new Date() } } });
}

/** 되돌리기 기간인 주소인가 — 가입·이메일 변경·구글/애플 가입이 본다. 그 주소의 원래 주인(exceptUserId)은 뺀다. */
async function isHeldEmail(email, exceptUserId = null) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return false;
  const { AccountSecurityToken } = require('../models');
  return !!(await AccountSecurityToken.findOne({
    where: { kind: 'email_undo', held_email: e, used_at: null, expires_at: { [Op.gt]: new Date() }, ...(exceptUserId ? { user_id: { [Op.ne]: exceptUserId } } : {}) },
    attributes: ['id'],
  }));
}

/** 비밀번호를 못 쓰게 할 값 — 구글·애플 전용 계정의 표식은 그대로 둔다(다른 흐름이 읽는다). */
async function unusablePassword(user) {
  if (String(user.password_hash || '').startsWith(OAUTH_ONLY)) return {};
  return { password_hash: await require('bcryptjs').hash(crypto.randomBytes(32).toString('hex'), 12) };
}

/** 로그인 이메일로 비밀번호 재설정 메일(1시간). */
async function sendReset(user) {
  const raw = crypto.randomBytes(32).toString('hex');
  await user.update({ password_reset_token: sha256(raw), password_reset_expires: new Date(Date.now() + 60 * 60 * 1000) });
  return require('./emailService').sendPasswordResetEmail({ to: user.email, name: user.name, resetToken: raw, ttlMinutes: 60, lang: user.language }).catch(() => false);
}

// 링크를 한 번만 쓰고 계정을 잠그는 공통 몸통. patchOf(user, row, t) 가 더 바꿀 칸을 준다.
async function useOnce(kind, raw, patchOf, after = null) {
  const { sequelize } = require('../config/database');
  const { AccountSecurityToken, User } = require('../models');
  const found = await peek(kind, raw);
  if (!found) return { ok: false, code: 'invalid_or_expired_token' };
  return sequelize.transaction(async (t) => {
    const user = await User.findByPk(found.user_id, { lock: t.LOCK.UPDATE, transaction: t });
    if (!user || user.status !== 'active' || user.is_ai || user.is_guest) return { ok: false, code: 'invalid_or_expired_token' };
    const [n] = await AccountSecurityToken.update({ used_at: new Date() },
      { where: { id: found.id, used_at: null, expires_at: { [Op.gt]: new Date() } }, transaction: t });
    if (!n) return { ok: false, code: 'invalid_or_expired_token' };
    const before = { email: user.email };
    await user.update({
      ...(await unusablePassword(user)),
      // 진행 중이던 재설정·주소 변경도 닫는다 — 남이 걸어 둔 것일 수 있다
      password_reset_token: null, password_reset_expires: null,
      pending_email: null, email_change_otp_hash: null, email_change_otp_expires_at: null, email_change_otp_attempts: 0,
      ...(patchOf ? await patchOf(user, found, t) : {}),
    }, { transaction: t });
    if (after) await after(user, found, t);
    return { ok: true, user, row: found, before };
  });
}

async function lockOut(user, reason) {
  await require('./deviceRevoke').revokeAll(user.id, reason);
  await require('./loginCode').revokeForUser(user.id);
}

/** «내가 아닙니다» 실행. */
async function runNotMe(req, raw) {
  const { ApiToken, AgentGrant, OauthConnection, UserPasskey, UserBackupEmail } = require('../models');
  const cut = {}; let lockedByOther = false;
  const r = await useOnce('not_me', raw, null, async (user, row, t) => {
    const since = new Date(Number(row.payload && row.payload.since) || row.createdAt || Date.now());
    const born = { user_id: user.id, created_at: { [Op.gte]: since } };
    // 그 로그인 뒤에 만들어진 열쇠만 — 원래 쓰던 AI 연결·구글 로그인은 그대로 둔다
    const [a] = await ApiToken.update({ revoked_at: new Date() }, { where: { ...born, revoked_at: null }, transaction: t });
    const [g] = await AgentGrant.update({ revoked_at: new Date(), revoked_reason: 'admin' }, { where: { ...born, revoked_at: null }, transaction: t });
    const o = await OauthConnection.destroy({ where: { user_id: user.id, connected_at: { [Op.gte]: since } }, transaction: t });
    // 그 로그인 뒤에 만든 패스키·예비 이메일도 그 사람 것일 수 있다. 2단계가 그 뒤에 켜졌으면 바로 풀지 않고 72시간을 시작한다 —
    //   이 메일 한 통만으로 풀리면 메일함을 가진 사람이 2단계를 끄는 길이 된다(accountRecovery.startNotMe).
    const k = await UserPasskey.destroy({ where: born, transaction: t });
    const fresh = await UserBackupEmail.findAll({ where: { user_id: user.id, verified_at: { [Op.gte]: since } }, attributes: ['id'], transaction: t });
    lockedByOther = !!user.two_factor_on_at && new Date(user.two_factor_on_at).getTime() >= since.getTime();
    Object.assign(cut, { api_tokens: a, ai_connections: g, oauth_connections: o, passkeys: k, backup_emails: fresh.length, recovery_started: lockedByOther });
    cut.ids = fresh.map((b) => b.id);
  });
  if (!r.ok) return r;
  for (const id of cut.ids) await require('./backupEmails').remove(r.user.id, { id });
  delete cut.ids;
  await lockOut(r.user, 'not_me');
  if (lockedByOther) await require('./accountRecovery').startNotMe(req, r.user);
  await sendReset(r.user);
  require('./auditService').logAudit(req, { action: 'security.not_me', targetType: 'User', targetId: r.user.id, userId: r.user.id, businessId: null, newValue: cut });
  return { ok: true };
}

/** 로그인 이메일 되돌리기 실행. */
async function runEmailUndo(req, raw) {
  const { AccountSecurityToken, User } = require('../models');
  let r;
  try {
    r = await useOnce('email_undo', raw, async (user, row, t) => {
      const old = String(row.payload.from || '');
      const other = await User.findOne({ where: { email: old, id: { [Op.ne]: user.id } }, attributes: ['id'], transaction: t });
      if (other) { const e = new Error('taken'); e.code = 'email_already_used'; throw e; }
      return { email: old, email_verified_at: new Date() };
    }, async (user, row, t) => {
      // ★ 이 뒤에 만들어진 되돌리기 링크는 닫는다 — 남이 자기 주소를 거쳐 갔다면 그 주소로 간 링크로 다시 가져갈 수 있다
      await AccountSecurityToken.update({ used_at: new Date() },
        { where: { user_id: user.id, kind: 'email_undo', id: { [Op.gt]: row.id }, used_at: null }, transaction: t });
    });
  } catch (e) {
    if (e.code === 'email_already_used' || e.name === 'SequelizeUniqueConstraintError') return { ok: false, code: 'email_already_used' };
    throw e;
  }
  if (!r.ok) return r;
  await lockOut(r.user, 'email_undo');
  await sendReset(r.user);
  require('./auditService').logAudit(req, {
    action: 'user.email_change_undo', targetType: 'User', targetId: r.user.id, userId: r.user.id, businessId: null,
    oldValue: { email: r.before.email }, newValue: { email: r.user.email },
  });
  await require('./securityNotice').emailRestored(r.user, r.before.email).catch(() => false);
  return { ok: true };
}

/** 계정 되찾기 멈추기 — 메일을 받은 사람 누구나. 계정에는 손대지 않는다. */
async function runRecoveryCancel(req, raw) {
  const { AccountSecurityToken, AccountRecoveryRequest } = require('../models');
  const row = await peek('recovery_cancel', raw);
  if (!row) return { ok: false, code: 'invalid_or_expired_token' };
  const [n] = await AccountSecurityToken.update({ used_at: new Date() }, { where: { id: row.id, used_at: null } });
  const r = n ? await AccountRecoveryRequest.findOne({ where: { id: Number(row.payload.request_id) || 0, user_id: row.user_id } }) : null;
  return r && await require('./accountRecovery').cancel(req, r, { how: 'mail_link' }) ? { ok: true } : { ok: false, code: 'invalid_or_expired_token' };
}

module.exports = { runRecoveryCancel, issue, peek, isHeldEmail, runNotMe, runEmailUndo, sendReset, PATH, TTL_MS };
