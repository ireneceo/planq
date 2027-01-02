// routes/expenses.js — 비용·고정비·매입 가져오기 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md)
//   ★ 읽기도 대표 전용 — 임대료·급여 총액·거래처가 그대로 보인다.
//   ★ /overheads · /import 는 /:id 보다 먼저 선언한다.
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { moneyOwnerOnly } = require('../utils/moneyOwner');
const { addDaysStr, todayInTz } = require('../utils/datetime');
const { dateOnlyOf } = require('../utils/dateOnly');   // DATEONLY 칸이 Date 로 오기도 한다 — 비교·응답 전에 글로
const { Business, Expense, OverheadItem, Project } = require('../models');
const ledger = require('../services/expenseLedger');
const { ImportError, receiveTable, tableInput, parseDate } = require('../services/tableImport');
const purchase = require('../services/purchaseImport');

const guard = [authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), moneyOwnerOnly];
const run = (fn) => async (req, res, next) => {
  try { await fn(req, res, req.businessId); } catch (e) {
    if (e instanceof ImportError) return res.status(e.status).json({ success: false, code: e.code, message: e.code });
    next(e);
  }
};
const signal = (req, businessId) => {
  const io = req.app.get('io');
  if (io) io.to(`business:${businessId}`).emit('expense:updated', { business_id: businessId });   // 내용은 싣지 않는다 — 방에는 멤버도 있다
};
const homeOf = async (businessId) => (await Business.findByPk(businessId, { attributes: ['default_currency'] }))?.default_currency || 'KRW';
const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max) || null;
const day = (v) => { const d = parseDate(v); return d && d.date >= '2000-01-01' ? d.date : null; };

const out = (e) => ({
  id: Number(e.id), incurred_on: dateOnlyOf(e.incurred_on), vendor_name: e.vendor_name, vendor_biz_no: e.vendor_biz_no, description: e.description,
  category: e.category, supply_amount: Number(e.supply_amount), vat_amount: Number(e.vat_amount), total_amount: Number(e.total_amount),
  currency: e.currency, counted: !!e.counted, exclude_reason: e.exclude_reason, source: e.source,
  project_id: e.project_id == null ? null : Number(e.project_id), project_name: e.Project ? e.Project.name : null,
});
const outOverhead = (o) => ({ id: o.id, category: o.category, name: o.name, amount: Number(o.amount), cycle: o.cycle, starts_at: o.starts_at ? dateOnlyOf(o.starts_at) : null, ends_at: o.ends_at ? dateOnlyOf(o.ends_at) : null });
const withProject = [{ model: Project, attributes: ['id', 'name'], required: false, paranoid: false }];

// ─── 고정비 ───
function overheadOf(body) {
  const v = {
    name: text(body.name, 200), category: body.category, cycle: body.cycle, amount: Number(body.amount),
    starts_at: body.starts_at ? day(body.starts_at) : null, ends_at: body.ends_at ? day(body.ends_at) : null,
  };
  if (!v.name) return { error: 'name_required' };
  if (!ledger.OVERHEAD_CATEGORIES.includes(v.category) || !ledger.CYCLES.includes(v.cycle)) return { error: 'invalid_category' };
  if (!(v.amount > 0) || v.amount > ledger.MAX_AMOUNT) return { error: 'invalid_amount' };
  if ((body.starts_at && !v.starts_at) || (body.ends_at && !v.ends_at) || (v.starts_at && v.ends_at && v.ends_at < v.starts_at)) return { error: 'invalid_date' };
  return { value: v };
}

router.get('/:businessId/overheads', ...guard, run(async (req, res, businessId) => {
  const rows = await OverheadItem.findAll({ where: { business_id: businessId }, order: [['ends_at', 'ASC'], ['id', 'DESC']] });
  const today = todayInTz('Asia/Seoul');
  const items = rows.map(outOverhead);
  const active = items.filter((o) => (!o.starts_at || o.starts_at <= today) && (!o.ends_at || o.ends_at >= today));
  successResponse(res, { items, monthly_total: Math.round(active.reduce((s, o) => s + ledger.monthlyOf(o), 0)), currency: await homeOf(businessId) });
}));

router.post('/:businessId/overheads', ...guard, run(async (req, res, businessId) => {
  const { value, error } = overheadOf(req.body || {});
  if (error) return errorResponse(res, error, 400);
  const row = await OverheadItem.create({ ...value, business_id: businessId });
  logAudit(req, { action: 'overhead.create', targetType: 'overhead_item', targetId: row.id, businessId, newValue: outOverhead(row) });
  signal(req, businessId);
  successResponse(res, outOverhead(row), 'Created', 201);
}));

router.put('/:businessId/overheads/:id', ...guard, run(async (req, res, businessId) => {
  const row = await OverheadItem.findOne({ where: { id: req.params.id, business_id: businessId } });
  if (!row) return errorResponse(res, 'not_found', 404);
  const old = outOverhead(row);
  const { value, error } = overheadOf({ ...old, ...(req.body || {}) });
  if (error) return errorResponse(res, error, 400);
  await row.update(value);
  logAudit(req, { action: 'overhead.update', targetType: 'overhead_item', targetId: row.id, businessId, oldValue: old, newValue: outOverhead(row) });
  signal(req, businessId);
  successResponse(res, outOverhead(row));
}));

router.delete('/:businessId/overheads/:id', ...guard, run(async (req, res, businessId) => {
  const row = await OverheadItem.findOne({ where: { id: req.params.id, business_id: businessId } });
  if (!row) return errorResponse(res, 'not_found', 404);
  const old = outOverhead(row);
  await row.destroy();
  logAudit(req, { action: 'overhead.delete', targetType: 'overhead_item', targetId: old.id, businessId, oldValue: old });
  signal(req, businessId);
  successResponse(res, { id: old.id });
}));

// ─── 매입 자료 가져오기 ───
// audit-exempt: 읽어 보기만 — 아무것도 안 바꾼다(저장은 /import/apply 가 적는다)
router.post('/:businessId/import/preview', ...guard, receiveTable, run(async (req, res, businessId) => {
  successResponse(res, await purchase.preview(businessId, tableInput(req), await homeOf(businessId)));
}));

router.post('/:businessId/import/apply', ...guard, run(async (req, res, businessId) => {
  const r = await purchase.apply(businessId, req.user.id, req.body && req.body.items, await homeOf(businessId));
  logAudit(req, { action: 'expense.import', targetType: 'business', targetId: businessId, businessId, newValue: r });
  signal(req, businessId);
  successResponse(res, r);
}));

// ─── 비용 ───
router.get('/:businessId', ...guard, run(async (req, res, businessId) => {
  const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });
  const q = req.query;
  const where = { business_id: businessId };
  if (day(q.from) || day(q.to)) where.incurred_on = { ...(day(q.from) ? { [Op.gte]: day(q.from) } : {}), ...(day(q.to) ? { [Op.lte]: day(q.to) } : {}) };
  if (ledger.CATEGORIES.includes(q.category)) where.category = q.category;
  if (q.project_id === 'none') where.project_id = null;
  else if (/^\d+$/.test(String(q.project_id || ''))) where.project_id = Number(q.project_id);
  const word = String(q.q || '').trim().slice(0, 80).replace(/[\\%_]/g, '\\$&');
  if (word) where[Op.or] = [{ vendor_name: { [Op.like]: `%${word}%` } }, { description: { [Op.like]: `%${word}%` } }];
  const home = await homeOf(businessId);
  const [counted, total, excluded, page_] = await Promise.all([
    Expense.count({ where: { ...where, counted: true } }),
    Expense.sum('total_amount', { where: { ...where, counted: true, currency: home } }),
    Expense.count({ where: { ...where, counted: false } }),
    Expense.findAndCountAll({ where: { ...where, counted: q.show_excluded !== '1' }, include: withProject, order: [['incurred_on', 'DESC'], ['id', 'DESC']], limit, offset }),
  ]);
  return paginatedResponse(res, page_.rows.map(out), page_.count, { limit, page, offset, totals: { counted_total: Number(total) || 0, count: counted, excluded_count: excluded, currency: home } });
}));

/** 몸통 → 저장할 값. 가져온 줄(row.source ≠ manual)은 금액·날짜·거래처를 못 고친다 — 증빙과 같아야 한다. */
async function expenseOf(businessId, body, row, home, user) {
  const value = {};
  if (!ledger.CATEGORIES.includes(body.category)) return { error: 'invalid_category' };
  value.category = body.category;
  value.description = text(body.description, 300);
  value.project_id = body.project_id ? Number(body.project_id) : null;
  if (!(await require('../services/projectGate').canUseProject(businessId, value.project_id, user, row && row.project_id))) return { error: 'invalid_project' };
  if (row && row.source !== 'manual') {
    value.counted = body.counted !== false;
    value.exclude_reason = value.counted ? null : (body.exclude_reason === 'overhead' ? 'overhead' : 'not_expense');
    return { value };
  }
  value.incurred_on = day(body.incurred_on);
  if (!value.incurred_on || value.incurred_on > addDaysStr(todayInTz('Asia/Seoul'), 31)) return { error: 'invalid_date' };
  const a = ledger.splitTotal({ total: body.total_amount, vat: body.vat_amount, vatIncluded: body.vat_included === true, currency: row ? row.currency : home });
  if (!a) return { error: 'invalid_amount' };
  Object.assign(value, { supply_amount: a.supply, vat_amount: a.vat, total_amount: a.total, vendor_name: text(body.vendor_name, 200) });
  return { value };
}

router.post('/:businessId', ...guard, run(async (req, res, businessId) => {
  const home = await homeOf(businessId);
  const { value, error } = await expenseOf(businessId, req.body || {}, null, home, req.user);
  if (error) return errorResponse(res, error, 400);
  const row = await Expense.create({ ...value, business_id: businessId, currency: home, source: 'manual', created_by: req.user.id, updated_by: req.user.id });
  await row.reload({ include: withProject });
  logAudit(req, { action: 'expense.create', targetType: 'expense', targetId: Number(row.id), businessId, newValue: out(row) });
  signal(req, businessId);
  successResponse(res, out(row), 'Created', 201);
}));

router.put('/:businessId/:id', ...guard, run(async (req, res, businessId) => {
  const row = await Expense.findOne({ where: { id: req.params.id, business_id: businessId }, include: withProject });
  if (!row) return errorResponse(res, 'not_found', 404);
  const old = out(row);
  const { value, error } = await expenseOf(businessId, { ...old, ...(req.body || {}) }, row, row.currency, req.user);
  if (error) return errorResponse(res, error, 400);
  await row.update({ ...value, updated_by: req.user.id });
  await row.reload({ include: withProject });
  logAudit(req, { action: 'expense.update', targetType: 'expense', targetId: old.id, businessId, oldValue: old, newValue: out(row) });
  signal(req, businessId);
  successResponse(res, out(row));
}));

router.delete('/:businessId/:id', ...guard, run(async (req, res, businessId) => {
  const row = await Expense.findOne({ where: { id: req.params.id, business_id: businessId }, include: withProject });
  if (!row) return errorResponse(res, 'not_found', 404);
  const old = out(row);
  await row.destroy();
  logAudit(req, { action: 'expense.delete', targetType: 'expense', targetId: old.id, businessId, oldValue: old });
  signal(req, businessId);
  successResponse(res, { id: old.id });
}));

module.exports = router;
