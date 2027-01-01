// routes/account_second_factor.js — 내 계정 > 보안: 패스키 · 인증 앱 · 복구 코드 · 2단계 켜기/끄기 · 예비 이메일 둘째 칸 · 계정 되찾기 확인
//   (docs/ACCOUNT_SECURITY_DESIGN.md 3절 · /api/auth 아래)
//
//   ★ 바꾸는 문은 전부 본인 확인(stepUp) 뒤. 새로 설정하는 문은 스위치 2단계 이상인 사람만(onlySetUp) — 지우기·끄기·확인은 스위치를 내려도 된다.
'use strict';
const express = require('express');
const router = express.Router();
const { User } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { logAudit } = require('../services/auditService');
const { requireStepUp } = require('../services/stepUp');
const twoFactor = require('../services/twoFactor');
const passkey = require('../services/passkey');
const backups = require('../services/backupEmails');
const recovery = require('../services/accountRecovery');
const notice = require('../services/securityNotice');

const limit = (name, max) => perUserLimiter(name, { windowMs: 60 * 1000, max, message: 'too_many_requests' });
const no = (res, r, status = 400) => res.status(r.status || status).json({ success: false, message: r.code, code: r.code });
const run = (fn) => async (req, res, next) => { try { await fn(req, res); } catch (e) { next(e); } };

async function open(req, res, next) {
  try {
    if (req.user.impersonator || !(await twoFactor.manages(req.user.id))) return errorResponse(res, 'not_found', 404);
    res.set('Cache-Control', 'no-store');
    req.me = await User.findByPk(req.user.id);
    return next();
  } catch (e) { return next(e); }
}
async function onlySetUp(req, res, next) {
  try {
    if (!(await twoFactor.canSetUp(req.user.id)) && !req.me.two_factor_on_at) return errorResponse(res, 'not_found', 404);
    if (!req.me.email_verified_at) return no(res, { code: 'email_not_verified', status: 409 });
    return next();
  } catch (e) { return next(e); }
}
const mine = [authenticateToken, open, limit('second-factor-manage', 40)];
const entry = (req, action, newValue) => ({ action, targetType: 'User', targetId: req.user.id, userId: req.user.id, businessId: null, newValue });
const tell = (req, change) => notice.changedLater(req, req.me, { change });

// ─── 패스키 ───
// 이름 = 지금 쓰는 기기(«Chrome · Windows») — 목록에서 어느 기기 것인지 알아보게
const labelOf = (req) => { const d = require('../services/loginDevice').describe(req.get('user-agent'), null); return [d.browser, d.os].filter(Boolean).join(' · '); };
// audit-exempt: 요청 번호만
router.post('/security/passkeys/options', ...mine, onlySetUp, requireStepUp('second_factor'), run(async (req, res) => {
  if (!req.user.did) return no(res, { code: 'step_up_no_device', status: 403 });
  const r = await passkey.registerOptions(req.me, req.user.did);
  return r.ok ? successResponse(res, { options: r.options }) : no(res, r);
}));
router.post('/security/passkeys', ...mine, onlySetUp, requireStepUp('second_factor'), run(async (req, res) => {
  const r = await passkey.register(req.me, req.user.did, (req.body || {}).response, labelOf(req));
  if (!r.ok) return no(res, r);
  logAudit(req, entry(req, 'security.passkey_add', { passkey_id: r.id })); tell(req, 'passkey_added');
  return successResponse(res, { id: r.id });
}));
router.delete('/security/passkeys/:id', ...mine, requireStepUp('second_factor'), run(async (req, res) => {
  const r = await twoFactor.dropMethod(req.user.id, 'passkey', req.params.id);
  if (!r.ok) return no(res, r, r.code === 'not_found' ? 404 : 409);
  logAudit(req, entry(req, 'security.passkey_remove', { passkey_id: Number(req.params.id) })); tell(req, 'passkey_removed');
  return successResponse(res, { removed: true });
}));

// ─── 인증 앱 ───
// audit-exempt: 아직 연결 전 — 확인이 감사를 남긴다
router.post('/security/totp/start', ...mine, onlySetUp, requireStepUp('second_factor'), run(async (req, res) => successResponse(res, await twoFactor.startTotp(req.me))));
router.post('/security/totp/confirm', ...mine, onlySetUp, requireStepUp('second_factor'), run(async (req, res) => {
  const r = await twoFactor.confirmTotp(req.user.id, (req.body || {}).code);
  if (!r.ok) return no(res, r);
  logAudit(req, entry(req, 'security.totp_set', { replaced: r.replaced })); tell(req, 'totp_changed');
  return successResponse(res, { replaced: r.replaced });
}));
router.delete('/security/totp', ...mine, requireStepUp('second_factor'), run(async (req, res) => {
  const r = await twoFactor.dropMethod(req.user.id, 'totp');
  if (!r.ok) return no(res, r, r.code === 'not_found' ? 404 : 409);
  logAudit(req, entry(req, 'security.totp_remove')); tell(req, 'totp_removed');
  return successResponse(res, { removed: true });
}));

// ─── 복구 코드 · 켜기 · 끄기 ───
// audit-exempt: 아직 켜지지 않은 벌 — «저장했습니다» 가 감사를 남긴다
router.post('/security/recovery-codes', ...mine, onlySetUp, requireStepUp('second_factor'), run(async (req, res) => successResponse(res, await twoFactor.newCodes(req.user.id))));
router.post('/security/recovery-codes/saved', ...mine, requireStepUp('second_factor'), run(async (req, res) => {
  if (!req.me.two_factor_on_at) return no(res, { code: 'already_off', status: 409 });
  const r = await twoFactor.replaceCodes(req.user.id, (req.body || {}).batch);
  if (!r.ok) return no(res, r, 409);
  logAudit(req, entry(req, 'security.recovery_codes_new')); tell(req, 'recovery_codes_new');
  return successResponse(res, { saved: true });
}));
router.post('/security/two-factor/on', ...mine, onlySetUp, requireStepUp('second_factor'), run(async (req, res) => {
  const r = await twoFactor.turnOn(req.user.id, (req.body || {}).batch, req.user.did);
  if (!r.ok) return no(res, r, 409);
  logAudit(req, entry(req, 'security.two_factor_on')); tell(req, 'two_factor_on');
  return successResponse(res, { on: true });
}));
router.post('/security/two-factor/off', ...mine, requireStepUp('second_factor'), run(async (req, res) => {
  const r = await twoFactor.turnOff(req.user.id);
  if (!r.ok) return no(res, r, 409);
  logAudit(req, entry(req, 'security.two_factor_off')); tell(req, 'two_factor_off');
  return successResponse(res, { on: false });
}));

// ─── 예비 이메일(둘까지) ───
// audit-exempt: 확인 코드 메일만 — 확인이 감사를 남긴다
router.post('/security/backup-emails', ...mine, limit('backup-email-code', 3), requireStepUp('secondary_email'), run(async (req, res) => {
  const r = await backups.request(req.me, req.user.did, (req.body || {}).email);
  return r.ok ? successResponse(res, { email: r.email, ttl_minutes: r.ttl_minutes }) : no(res, r);
}));
router.post('/security/backup-emails/confirm', ...mine, requireStepUp('secondary_email'), run(async (req, res) => {
  const r = await backups.confirm(req.me, req.user.did, (req.body || {}).code);
  if (!r.ok) return no(res, r);
  logAudit(req, entry(req, 'security.backup_email_add')); notice.changedLater(req, req.me, { change: 'secondary_set' });
  return successResponse(res, { email: r.email });
}));
router.delete('/security/backup-emails/:id', ...mine, requireStepUp('secondary_email'), run(async (req, res) => {
  const r = await backups.remove(req.user.id, { id: Number(req.params.id) || -1 });
  if (!r.ok) return no(res, { code: 'not_found', status: 404 });
  // 지운 주소에도 알린다 — 남이 지웠을 때 원래 주인이 알 수 있는 길
  logAudit(req, entry(req, 'security.backup_email_remove')); notice.changedLater(req, req.me, { change: 'secondary_removed', oldSecondary: r.email });
  return successResponse(res, { removed: true });
}));

// ─── 계정 되찾기 — 대표·운영팀의 확인, 본인의 멈추기 ───
const always = { always: true };
// audit-exempt: services/accountRecovery 가 security.recovery_approve 를 남긴다
router.post('/security/recovery-asks/:id/approve', ...mine, requireStepUp('recovery', always), run(async (req, res) => {
  const r = await recovery.approve(req, req.user.id, req.params.id);
  return r.ok ? successResponse(res, { status: r.status }) : no(res, r);
}));
// audit-exempt: services/accountRecovery 가 security.recovery_cancel 을 남긴다 · 멈추기는 안전한 쪽이라 본인 확인을 묻지 않는다
router.post('/security/recovery-asks/:id/stop', ...mine, run(async (req, res) => {
  const r = await recovery.stopByApprover(req, req.user.id, req.params.id);
  return r.ok ? successResponse(res, { stopped: true }) : no(res, r);
}));
// audit-exempt: services/accountRecovery 가 security.recovery_cancel 을 남긴다
router.post('/security/recovery/stop', ...mine, run(async (req, res) => {
  const r = await recovery.active(req.user.id);
  if (!r || !(await recovery.cancel(req, r, { by: req.user.id, how: 'device' }))) return no(res, { code: 'not_found', status: 404 });
  return successResponse(res, { stopped: true });
}));

module.exports = router;
