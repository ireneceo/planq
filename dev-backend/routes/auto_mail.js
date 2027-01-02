// routes/auto_mail.js — 자동 결제 메일 (2027-01-02 · docs/PAYMENT_AUTO_MAIL_DESIGN.md)
//   워크스페이스 기본값·문구·시험 발송 = owner/admin. 고객별·청구서별 켬/끔, 이번만 빼기, 계속 보내기 = 수동 독촉과 같은 qbill 쓰기.
//   켜는 순간이 확인이다 — 세 단계 모두 confirmed:true 없이는 켜지지 않는다(409 confirm_required). 끄는 것은 묻지 않는다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const { logAudit } = require('../services/auditService');
const { AutoMailSetting, AutoDunningOverride, DunningSend, Invoice, Client } = require('../models');
const C = require('../services/autoMailCopy');
const T = require('../services/autoMailTemplates');
const R = require('../services/autoDunningRules');
const D = require('../services/autoDunning');
const L = require('../services/autoMailList');

const isAdmin = (req) => ['owner', 'admin'].includes(req.businessRole);
const adminOnly = (req, res, next) => (isAdmin(req) ? next() : errorResponse(res, 'owner_or_admin_only', 403));
const read = [authenticateToken, checkBusinessAccess, requireMenu('qbill', 'read')];
const write = [authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write')];
const admin = [...read, adminOnly];
const run = (fn) => async (req, res, next) => { try { await fn(req, res, Number(req.params.businessId)); } catch (e) { next(e); } };
const signal = (req, businessId, data = {}) => { const io = req.app.get('io'); if (io) io.to(`business:${businessId}`).emit('auto_mail:updated', { business_id: businessId, ...data }); };
const canWrite = (req, biz) => require('../middleware/menu_permission').menuAllows(biz, req.user, 'qbill', 'write');
const okLang = (v) => (v === 'en' ? 'en' : 'ko');

router.get('/:businessId', ...admin, run(async (req, res, biz) => successResponse(res, await L.listFor(biz))));

router.get('/:businessId/upcoming', ...read, run(async (req, res, biz) => {
  successResponse(res, { ...(await L.upcoming(biz)), can_edit: await canWrite(req, biz) });
}));

router.put('/:businessId/settings', ...admin, run(async (req, res, biz) => {
  const b = req.body || {};
  const before = await R.settingsOf(biz);
  const patch = {};
  if (b.holiday_pause !== undefined) patch.holiday_pause = b.holiday_pause === true;
  if (b.dunning_steps !== undefined) {
    const s = R.normalizeSteps(b.dunning_steps);
    if (!s) return errorResponse(res, 'auto_mail_invalid_steps', 400);
    patch.dunning_steps = s;
  }
  if (b.dunning_max !== undefined) {
    const n = Number(b.dunning_max);
    if (!Number.isInteger(n) || n < 1 || n > R.MAX_TIMES) return errorResponse(res, 'auto_mail_invalid_max', 400);
    patch.dunning_max = n;
  }
  if (b.dunning_enabled !== undefined) {
    const on = b.dunning_enabled === true;
    if (on && !before.dunning_enabled) {
      if (b.confirmed !== true) return errorResponse(res, 'confirm_required', 409);
      patch.dunning_enabled_at = new Date();
    }
    patch.dunning_enabled = on;
  }
  if (!Object.keys(patch).length) return errorResponse(res, 'nothing_to_change', 400);
  const [row] = await AutoMailSetting.findOrCreate({ where: { business_id: biz }, defaults: { business_id: biz } });
  await row.update({ ...patch, updated_by: req.user.id });
  await D.planBusiness(biz);
  logAudit(req, { action: 'auto_mail.settings', targetType: 'business', targetId: biz, businessId: biz, oldValue: before, newValue: patch });
  signal(req, biz);
  return successResponse(res, await L.listFor(biz));
}));

// ── 켜기 전 확인 · 고객별·청구서별 ──
async function target(req, res, biz) {
  const scope = String(req.params.scope || req.query.scope || 'workspace');
  const refId = Number(req.params.refId || req.query.ref_id) || null;
  if (scope === 'workspace') return { scope, refId: null };
  const M = { invoice: Invoice, client: Client }[scope];
  const found = M && refId ? await M.findOne({ where: { id: refId, business_id: biz }, attributes: scope === 'invoice' ? ['id', 'client_id'] : ['id'] }) : null;
  if (!found) { errorResponse(res, 'not_found', 404); return null; }
  return { scope, refId, found };
}

router.get('/:businessId/enable-preview', ...write, run(async (req, res, biz) => {
  const t = await target(req, res, biz);
  if (t) successResponse(res, await L.enablePreview(biz, t));
}));

async function stateOf(biz, t) {
  const [settings, overrides] = await Promise.all([R.settingsOf(biz), R.overridesOf(biz)]);
  const own = overrides.find((o) => o.scope === t.scope && Number(o.ref_id) === t.refId);
  const eff = R.judge(settings, overrides, t.scope === 'invoice' ? t.found : { id: null, client_id: t.refId });
  const rows = t.scope === 'invoice' ? await DunningSend.findAll({ where: { business_id: biz, invoice_id: t.refId }, order: [['id', 'DESC']], limit: 20 }) : [];
  return {
    scope: t.scope, mode: own ? own.mode : 'inherit', on: eff.on, from: eff.from, workspace_on: settings.dunning_enabled, max: settings.dunning_max,
    rows: rows.filter((r) => r.status !== 'canceled' || r.reason === 'payment_undone').map((r) => ({ id: r.id, step: r.step, source: r.source, status: r.status, reason: r.reason, due_date: R.ymd(r.due_date), send_at: r.send_at, sent_at: r.sent_at })),
  };
}

router.get('/:businessId/dunning/:scope(client|invoice)/:refId', ...read, run(async (req, res, biz) => {
  const t = await target(req, res, biz);
  if (t) successResponse(res, { ...(await stateOf(biz, t)), can_edit: await canWrite(req, biz) });
}));

router.put('/:businessId/dunning/:scope(client|invoice)/:refId', ...write, run(async (req, res, biz) => {
  const t = await target(req, res, biz);
  if (!t) return undefined;
  const mode = String((req.body && req.body.mode) || '');
  if (!['on', 'off', 'inherit'].includes(mode)) return errorResponse(res, 'invalid_mode', 400);
  const before = await stateOf(biz, t);
  // «따로 정하지 않음» 으로 돌려도 결과가 켜짐이 되면 켜는 것이다 — 같은 확인을 받는다
  const settings = await R.settingsOf(biz);
  const rest = (await R.overridesOf(biz)).filter((o) => !(o.scope === t.scope && Number(o.ref_id) === t.refId));
  const after = mode === 'inherit' ? R.judge(settings, rest, t.scope === 'invoice' ? t.found : { id: null, client_id: t.refId }).on : mode === 'on';
  if (after && !before.on && req.body.confirmed !== true) return errorResponse(res, 'confirm_required', 409);
  const where = { business_id: biz, scope: t.scope, ref_id: t.refId };
  if (mode === 'inherit') await AutoDunningOverride.destroy({ where });
  else {
    const [row] = await AutoDunningOverride.findOrCreate({ where, defaults: { ...where, mode } });
    await row.update({ mode, updated_by: req.user.id, ...(mode === 'on' && !before.on ? { enabled_at: new Date() } : mode === 'on' ? { enabled_at: row.enabled_at || new Date() } : { enabled_at: null }) });
  }
  await D.planBusiness(biz);
  logAudit(req, { action: 'auto_mail.dunning_override', targetType: t.scope, targetId: t.refId, businessId: biz, oldValue: { mode: before.mode }, newValue: { mode } });
  signal(req, biz, t.scope === 'invoice' ? { invoice_id: t.refId } : {});
  return successResponse(res, { ...(await stateOf(biz, t)), can_edit: true });
}));

// 이번만 빼기 · 계속 보내기
const act = (name, fn) => router.post(`/:businessId/dunning-sends/:sendId/${name}`, ...write, run(async (req, res, biz) => {
  const row = await fn(biz, Number(req.params.sendId) || 0, req.user.id);
  if (!row) return errorResponse(res, 'auto_mail_already_gone', 409);
  logAudit(req, { action: `auto_mail.dunning_${name}`, targetType: 'invoice', targetId: row.invoice_id, businessId: biz, newValue: { step: row.step, due_date: R.ymd(row.due_date) } });
  signal(req, biz, { invoice_id: row.invoice_id });
  return successResponse(res, await L.upcoming(biz));
}));
act('exclude', D.exclude);
act('resume', D.resume);

// ── 문구 ──
const kindOk = (req, res, next) => (C.KINDS.includes(req.params.kind) ? next() : errorResponse(res, 'not_found', 404));
const draftOf = (req, res) => {
  if (!req.body || !req.body.copy) return { copy: null };
  const r = C.normalizeCopy(req.body.copy, req.params.kind);
  if (r.error) { res.status(400).json({ success: false, message: r.error, field: r.field, token: r.token || null }); return null; }
  return r;
};

router.get('/:businessId/templates/:kind', ...admin, kindOk, run(async (req, res, biz) => successResponse(res, await T.view(biz, req.params.kind, okLang(req.query.lang)))));

router.put('/:businessId/templates/:kind', ...admin, kindOk, run(async (req, res, biz) => {
  const { kind } = req.params;
  const lang = okLang(req.body && req.body.lang);
  const d = draftOf(req, res);
  if (!d) return undefined;
  if (!d.copy) return errorResponse(res, 'auto_mail_field_required', 400);
  // 자동 독촉이 켜진 채 독촉 글을 고치면 다음 발송부터 그 글이 나간다 — 다시 확인받는다
  if (kind.startsWith('dunning_') && req.body.confirmed !== true) {
    const s = await R.settingsOf(biz);
    if (s.dunning_enabled || (await R.overridesOf(biz)).some((o) => o.mode === 'on')) return errorResponse(res, 'confirm_required', 409);
  }
  await T.save(biz, kind, lang, d.copy, req.user.id);
  logAudit(req, { action: 'auto_mail.template_edit', targetType: 'auto_mail_template', targetId: null, businessId: biz, newValue: { kind, lang, ...d.copy } });
  signal(req, biz);
  return successResponse(res, await T.view(biz, kind, lang));
}));

router.delete('/:businessId/templates/:kind', ...admin, kindOk, run(async (req, res, biz) => {
  const lang = okLang(req.query.lang);
  await T.reset(biz, req.params.kind, lang, req.user.id);
  logAudit(req, { action: 'auto_mail.template_reset', targetType: 'auto_mail_template', targetId: null, businessId: biz, newValue: { kind: req.params.kind, lang } });
  signal(req, biz);
  successResponse(res, await T.view(biz, req.params.kind, lang));
}));

// audit-exempt: 미리보기 — 아무것도 저장하지 않는다
router.post('/:businessId/templates/:kind/preview', ...admin, kindOk, run(async (req, res, biz) => {
  const d = draftOf(req, res);
  if (d) successResponse(res, await T.previewForScreen(biz, req.params.kind, okLang(req.body && req.body.lang), { copy: d.copy }));
}));

const testLimiter = perUserLimiter('auto-mail-test', { windowMs: 3600 * 1000, max: 10, message: 'auto_mail_test_limit' });
// audit-exempt: 누른 사람 본인에게만 가는 시험 메일(발송 기록은 email_logs)
router.post('/:businessId/templates/:kind/test', authenticateToken, testLimiter, ...admin.slice(1), kindOk, run(async (req, res, biz) => {
  const d = draftOf(req, res);
  if (d) successResponse(res, await T.sendTest(biz, req.params.kind, okLang(req.body && req.body.lang), { copy: d.copy, userId: req.user.id }));
}));

module.exports = router;
