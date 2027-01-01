// routes/account_security.js — 내 계정 > 보안 (docs/ACCOUNT_SECURITY_DESIGN.md 2절 · /api/auth 아래 — 기기 표식 쿠키가 이 경로에만 실린다)
//
//   POST /step-up · /step-up/code                    본인 확인 한 번 더(판정 services/stepUp)
//   POST /password/change                            비밀번호 바꾸기(지금 기기만 남기고 로그아웃)
//   GET  /security                                   한눈에 — 로그인 방법·예비 이메일·기기 수
//   GET  /security/devices                           로그인된 기기
//   POST /security/devices/revoke                    { id } 또는 { legacy: client_kind }
//   POST /security/devices/revoke-others             지금 기기만 남기기
//   GET  /security/log                               최근 보안 기록 90일
//   GET·POST /security-link/:kind/:token             보안 메일 링크(로그인 없이 — 여는 것은 아무 일도 안 한다)
//
//   ★ 스위치가 꺼진 사람에게는 404 — 기능이 있다는 것을 알리지 않는다(이미 2단계·패스키를 쓰거나 확인할 되찾기 요청이 있으면 열린다 · twoFactor.manages). 메일 링크만 예외(이미 받은 메일은 끝까지 듣는다).
'use strict';
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { User, LoginDevice, RefreshToken, OauthConnection, AuditLog } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { logAudit } = require('../services/auditService');
const twoFactor = require('../services/twoFactor');
const stepUp = require('../services/stepUp');
const deviceRevoke = require('../services/deviceRevoke');
const loginDevice = require('../services/loginDevice');
const links = require('../services/securityLinks');
const { signAccess } = require('../services/accessToken');

const limit = (name, max, min = 1) => perUserLimiter(name, { windowMs: min * 60 * 1000, max, message: 'too_many_requests' });

/** 켜진 사람만. */
async function onlyOn(req, res, next) {
  try {
    if (req.user.impersonator || !(await twoFactor.manages(req.user.id))) return errorResponse(res, 'not_found', 404);
    res.set('Cache-Control', 'no-store');
    return next();
  } catch (e) { return next(e); }
}
const mine = [authenticateToken, onlyOn];

// ─── 본인 확인 ───
// audit-exempt: services/stepUp.attempt 가 auth.step_up / auth.step_up_failed 를 남긴다
router.post('/step-up', ...mine, limit('step-up', 20), async (req, res, next) => {
  try {
    const { method, password, challenge, code, response } = req.body || {};
    const r = await stepUp.attempt(req, { method, password, challenge, code, response });
    if (!r.ok) return res.status(r.status).json({ success: false, message: r.code, code: r.code });
    return successResponse(res, { valid_for_sec: r.valid_for_sec });
  } catch (e) { return next(e); }
});
// audit-exempt: 코드 메일 요청만 — 확인이 감사를 남긴다
router.post('/step-up/code', ...mine, limit('step-up-code', 3), async (req, res, next) => {
  try {
    const r = await stepUp.requestCode(req);
    if (!r.ok) return res.status(r.status).json({ success: false, message: r.code, code: r.code });
    return successResponse(res, { challenge: r.challenge, ttl_minutes: r.ttl_minutes, email: r.email });
  } catch (e) { return next(e); }
});

// audit-exempt: 패스키 요청 번호만 — 확인이 감사를 남긴다
router.post('/step-up/passkey', ...mine, limit('step-up-passkey', 20), async (req, res, next) => {
  try {
    const r = await stepUp.passkeyOptions(req);
    if (!r.ok) return res.status(r.status).json({ success: false, message: r.code, code: r.code });
    return successResponse(res, { options: r.options });
  } catch (e) { return next(e); }
});

// ─── 비밀번호 바꾸기 ───
router.post('/password/change', ...mine, limit('password-change', 10), stepUp.requireStepUp('password'), async (req, res, next) => {
  try {
    const password = String((req.body && req.body.password) || '');
    if (password.length < 8) return errorResponse(res, 'password_too_short', 400);
    const user = await User.findByPk(req.user.id);
    const bcrypt = require('bcryptjs');
    const had = stepUp.hasPassword(user);
    if (had && await bcrypt.compare(password, user.password_hash)) return errorResponse(res, 'password_same_as_current', 400);
    await user.update({ password_hash: await bcrypt.hash(password, 12), password_reset_token: null, password_reset_expires: null });
    await deviceRevoke.revokeOthers(user.id, req.user.did, 'password_change');
    await require('../services/loginCode').revokeForUser(user.id);
    logAudit(req, { action: 'auth.password_change', targetType: 'User', targetId: user.id, userId: user.id, businessId: null, newValue: { first_password: !had } });
    require('../services/securityNotice').changedLater(req, user, { change: 'password' });
    // 지금 기기의 접속 토큰도 iat 로 닫혔다 — 새것을 준다
    return successResponse(res, { changed: true, token: signAccess(user, req.user.did) });
  } catch (e) { return next(e); }
});

// ─── 한눈에 ───
router.get('/security', ...mine, async (req, res, next) => {
  try {
    const [user, oauth, two, backups, asks, mineAsk] = await Promise.all([
      User.findByPk(req.user.id, { attributes: ['id', 'email', 'email_verified_at', 'secondary_email', 'secondary_email_verified_at', 'password_hash'] }),
      OauthConnection.findAll({ where: { user_id: req.user.id }, attributes: ['id', 'provider', 'email', 'connected_at', 'last_used_at'], order: [['id', 'ASC']] }),
      twoFactor.summary(req.user.id), require('../services/backupEmails').list(req.user.id), require('../services/accountRecovery').inbox(req.user.id), require('../services/accountRecovery').active(req.user.id),
    ]);
    return successResponse(res, {
      email: user.email, email_verified: !!user.email_verified_at,
      secondary_email: user.secondary_email || null, secondary_email_verified: !!user.secondary_email_verified_at,
      has_password: stepUp.hasPassword(user), step_up_method: stepUp.methodFor(user), step_up_methods: await stepUp.methodsFor(user),
      two_factor: two, backup_emails: backups.map((b) => ({ id: b.id, email: b.email, usable_at: b.usable_at })),
      recovery_asks: asks, recovery: mineAsk ? { id: mineAsk.id, status: mineAsk.status, ready_at: mineAsk.ready_at, asked_at: mineAsk.get('createdAt') } : null,
      oauth: oauth.map((c) => ({ id: c.id, provider: c.provider, email: c.email, connected_at: c.connected_at, last_used_at: c.last_used_at })),
    });
  } catch (e) { return next(e); }
});

// ─── 로그인된 기기 ───
// pagination-exempt: 살아 있는 로그인만(사람 단위 표라 business_id 가 없다 · user_id 로 거른다) — 한 사람의 기기 수(최대 200)
router.get('/security/devices', ...mine, async (req, res, next) => {
  try {
    const live = await RefreshToken.findAll({
      where: { user_id: req.user.id, revoked_at: null, expires_at: { [Op.gt]: new Date() } },
      attributes: ['login_device_id', 'client_kind', 'last_used_at', 'created_at'], raw: true,
    });
    const ids = [...new Set(live.map((r) => r.login_device_id).filter(Boolean))];
    const devices = ids.length ? await LoginDevice.findAll({ where: { id: { [Op.in]: ids }, user_id: req.user.id, revoked_at: null }, order: [['last_seen_at', 'DESC']], limit: 200 }) : [];
    // 기기 표식이 생기기 전 로그인 — 종류별 한 줄
    const old = new Map();
    for (const r of live) {
      if (r.login_device_id) continue;
      const k = r.client_kind || 'web'; const at = new Date(r.last_used_at || r.created_at);
      const cur = old.get(k) || { client_kind: k, count: 0, last_seen_at: at };
      cur.count += 1; if (at > cur.last_seen_at) cur.last_seen_at = at;
      old.set(k, cur);
    }
    return successResponse(res, {
      devices: devices.map((d) => ({
        id: d.id, ...loginDevice.describe(d.user_agent, d.client_kind), country: d.country,
        login_method: d.login_method, first_seen_at: d.first_seen_at, last_seen_at: d.last_seen_at, current: Number(d.id) === Number(req.user.did),
      })).sort((a, b) => Number(b.current) - Number(a.current)),
      legacy: [...old.values()],
    });
  } catch (e) { return next(e); }
});

router.post('/security/devices/revoke', ...mine, limit('device-revoke', 30), async (req, res, next) => {
  try {
    const { id, legacy } = req.body || {};
    if (legacy) {
      if (!['web', 'pwa', 'ios', 'android', 'desktop'].includes(legacy)) return errorResponse(res, 'invalid_client_kind', 400);
      const n = await deviceRevoke.revokeLegacy(req.user.id, legacy);
      logAudit(req, { action: 'security.device_revoke', targetType: 'User', targetId: req.user.id, userId: req.user.id, businessId: null, newValue: { legacy, count: n } });
      return successResponse(res, { revoked: n });
    }
    if (Number(id) === Number(req.user.did)) return errorResponse(res, 'use_logout_for_current_device', 400);
    const d = await deviceRevoke.revokeDevice(req.user.id, id, 'user');
    if (!d) return errorResponse(res, 'not_found', 404);
    const label = loginDevice.describe(d.user_agent, d.client_kind);
    logAudit(req, { action: 'security.device_revoke', targetType: 'login_device', targetId: d.id, userId: req.user.id, businessId: null, newValue: label });
    return successResponse(res, { revoked: 1 });
  } catch (e) { return next(e); }
});

router.post('/security/devices/revoke-others', ...mine, limit('device-revoke', 30), async (req, res, next) => {
  try {
    // 지금 기기를 모르면 «지금 것만 남기기» 를 할 수 없다 — 화면이 새로고침 뒤 다시 부른다(FIX-8)
    if (!req.user.did) return res.status(403).json({ success: false, message: 'step_up_required', code: 'step_up_required', step_up: { reason: 'no_device', why: 'devices' } });
    const n = await deviceRevoke.revokeOthers(req.user.id, req.user.did, 'user');
    logAudit(req, { action: 'security.device_revoke_others', targetType: 'User', targetId: req.user.id, userId: req.user.id, businessId: null, newValue: { count: n } });
    return successResponse(res, { revoked: n, token: signAccess(req.user, req.user.did) });
  } catch (e) { return next(e); }
});

// ─── 최근 보안 기록 ───
const LOG_ACTIONS = [
  'auth.login', 'auth.login_failed', 'auth.logout', 'auth.password_change', 'auth.password_reset', 'auth.step_up_failed',
  'user.email_change', 'user.email_change_undo', 'user.secondary_email_change', 'user.secondary_email_verified', 'user.secondary_email_remove',
  'oauth_connection.connect', 'oauth_connection.disconnect', 'api_token.create', 'agent_grant.create',
  'security.device_revoke', 'security.device_revoke_others', 'security.not_me',
  'auth.second_factor_failed', 'security.two_factor_on', 'security.two_factor_off', 'security.passkey_add', 'security.passkey_remove', 'security.totp_set', 'security.totp_remove',
  'security.recovery_codes_new', 'security.backup_email_add', 'security.backup_email_remove', 'security.recovery_start', 'security.recovery_cancel', 'security.recovery_done',
];
router.get('/security/log', ...mine, async (req, res, next) => {
  try {
    const { limit: lim, page, offset } = parsePagination(req, { defaultLimit: 30, maxLimit: 100 });
    const { rows, count } = await AuditLog.findAndCountAll({
      where: { user_id: req.user.id, action: { [Op.in]: LOG_ACTIONS }, created_at: { [Op.gte]: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } },
      attributes: ['id', 'action', 'new_value', 'created_at'], order: [['id', 'DESC']], limit: lim, offset, raw: true,
    });
    const val = (v) => (typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v) || {};
    // 남길 것만 — 이메일·IP 는 싣지 않는다
    return paginatedResponse(res, rows.map((r) => {
      const v = val(r.new_value);
      const dev = v.ua ? loginDevice.describe(v.ua, v.client_kind) : (v.kind ? { kind: v.kind, os: v.os || null, browser: v.browser || null } : null);
      return { id: r.id, action: r.action, at: r.created_at, method: v.method || null, provider: v.provider || null, new_device: v.new_device === true, device: dev };
    }), count, { limit: lim, page, offset });
  } catch (e) { return next(e); }
});

// ─── 보안 메일 링크(로그인 없이) ───
const KINDS = { 'not-me': 'not_me', 'undo-email': 'email_undo', 'stop-recovery': 'recovery_cancel' };
const linkLimit = require('express-rate-limit')({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'too_many_requests' } });
router.get('/security-link/:kind/:token', linkLimit, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const kind = KINDS[req.params.kind];
    const row = kind ? await links.peek(kind, req.params.token) : null;
    if (!row) return errorResponse(res, 'invalid_or_expired_token', 404);
    // 링크를 쥔 사람이 이미 메일에서 본 것까지만
    return successResponse(res, { kind, email: kind === 'email_undo' ? stepUp.maskEmail(row.payload.from) : null, expires_at: row.expires_at, change_first: stepUp.outsideKeyOf(row.payload && row.payload.login_method) });
  } catch (e) { return next(e); }
});
// audit-exempt: services/securityLinks 가 security.not_me / user.email_change_undo 를 남긴다
router.post('/security-link/:kind/:token', linkLimit, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const kind = KINDS[req.params.kind];
    const r = kind === 'not_me' ? await links.runNotMe(req, req.params.token)
      : kind === 'email_undo' ? await links.runEmailUndo(req, req.params.token)
        : kind === 'recovery_cancel' ? await links.runRecoveryCancel(req, req.params.token) : { ok: false, code: 'invalid_or_expired_token' };
    if (!r.ok) return errorResponse(res, r.code, r.code === 'email_already_used' ? 409 : 404);
    return successResponse(res, { done: true });
  } catch (e) { return next(e); }
});

module.exports = router;
