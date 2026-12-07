// 고객 정기 구독청구 (사이클 N+83) — 사업자가 고객에게 거는 구독 CRUD + 즉시 발행.
//   GET    /api/client-subscriptions/:businessId            list
//   POST   /api/client-subscriptions/:businessId            create
//   PUT    /api/client-subscriptions/:businessId/:id        edit / pause / resume
//   DELETE /api/client-subscriptions/:businessId/:id        cancel (soft)
//   POST   /api/client-subscriptions/:businessId/:id/bill-now  즉시 1회 발행
// 권한: read=qbill read. **mutation(생성/편집/해지/즉시발행)=owner-only** — 구독은 결국
//   invoice 를 발행(bill-now 는 status='sent'+고객메일 즉시)하므로, invoice send 의
//   owner-only(assertInvoiceMutationOwner)를 우회하지 못하게 재무 mutation 과 같은 경계를 건다.
//   (예전엔 member 도 가능해 send owner-only 를 bill-now 로 우회할 수 있었다.) 멀티테넌트 business_id 강제.
const express = require('express');
const router = express.Router();
const { ClientSubscription, Client, Business } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { assertClientInBusiness } = require('../services/tenantRef');
const { createAuditLog } = require('../middleware/audit');
const { dateOnlyOf } = require('../utils/dateOnly');
const { billRecipientOf } = require('../services/clientSubscriptionBilling');
const { workspaceTaxDefaults, fractionToPercent, percentToFraction, splitTax, taxInputError } = require('../services/taxCalc');

// 재무 mutation 은 워크스페이스 owner 또는 platform_admin 만 (invoices.js assertInvoiceMutationOwner 와 동일 경계).
function requireBillingOwner(req, res, next) {
  const ok = req.businessRole === 'owner' || req.user?.platform_role === 'platform_admin';
  if (!ok) return errorResponse(res, 'owner_only — client subscription mutation requires workspace owner or platform admin', 403);
  next();
}

const INTERVALS = ['weekly', 'biweekly', 'monthly', 'quarterly', 'semiannual', 'yearly'];
const END_MODES = ['never', 'after_count', 'until_date'];

function serialize(s) {
  const o = s.toJSON ? s.toJSON() : s;
  return {
    id: o.id, client_id: o.client_id, plan_name: o.plan_name,
    amount: Number(o.amount), currency: o.currency, interval: o.interval,
    vat_rate: Number(o.vat_rate), tax_mode: o.tax_mode || 'exclusive', auto_mode: o.auto_mode, due_days: o.due_days,
    // 한 회차 청구 금액 — 엔진과 같은 함수(services/taxCalc). 카드가 «공급가 + 세금 = 청구» 를 서버 값 그대로 그린다
    charge: splitTax({ amount: Number(o.amount), rate: percentToFraction(o.vat_rate), mode: o.tax_mode, currency: o.currency }),
    status: o.status,
    // DATEONLY 는 드라이버 설정에 따라 Date 로 온다 — 그대로 실으면 화면에 «2026-12-12T00:00:00.000Z» 가 뜬다(2026-10-23 신고)
    start_date: dateOnlyOf(o.start_date), next_billing_at: dateOnlyOf(o.next_billing_at),
    last_invoiced_at: o.last_invoiced_at, notes: o.notes,
    // 운영 — 회차 자동 종료
    end_mode: o.end_mode || 'never', max_occurrences: o.max_occurrences != null ? Number(o.max_occurrences) : null,
    occurrences_count: Number(o.occurrences_count || 0), end_date: dateOnlyOf(o.end_date),
    client: o.Client ? { id: o.Client.id, display_name: o.Client.display_name, company_name: o.Client.company_name } : null,
    // [지금 청구] 확인창에 적을 받는 주소 — 실제 발송(billOneSubscription)과 **같은 함수**. 목록에 고객이 실려 올 때만.
    bill_recipient: o.Client ? billRecipientOf(o.Client) : undefined,
  };
}

// 운영 — 종료조건 입력 정규화 (create/update 공용). after_count→max_occurrences 필수, until_date→end_date 필수.
function parseEndCondition(b) {
  if (b.end_mode == null) return {};
  if (!END_MODES.includes(b.end_mode)) return { _error: 'invalid_end_mode' };
  if (b.end_mode === 'after_count') {
    const n = Number(b.max_occurrences);
    if (!Number.isInteger(n) || n < 1) return { _error: 'max_occurrences_required' };
    return { end_mode: 'after_count', max_occurrences: n, end_date: null };
  }
  if (b.end_mode === 'until_date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.end_date || '')) return { _error: 'end_date_required' };
    return { end_mode: 'until_date', end_date: b.end_date, max_occurrences: null };
  }
  return { end_mode: 'never', max_occurrences: null, end_date: null };
}

function broadcast(req, businessId, payload) {
  const io = req.app.get('io');
  if (io) io.to(`business:${businessId}`).emit('client_subscription:changed', payload);
}

// GET list — ?client_id 로 특정 고객 필터
router.get('/:businessId', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'read'), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const where = { business_id: businessId };
    if (req.query.client_id) where.client_id = Number(req.query.client_id);
    if (req.query.status) where.status = String(req.query.status);
    const { rows, count } = await ClientSubscription.findAndCountAll({
      where,
      include: [{ model: Client, attributes: ['id', 'display_name', 'company_name', 'tax_invoice_email', 'billing_contact_email', 'invite_email'], required: false }],
      order: [['status', 'ASC'], ['next_billing_at', 'ASC']],
      limit, offset, distinct: true,
    });
    return paginatedResponse(res, rows.map(serialize), count, { limit, page, offset });
  } catch (err) { next(err); }
});

// GET 세금 설정을 끌 때 안내할 수 — «이미 있는 구독·월정액 N개는 지금 세율 그대로 청구»(스냅샷, Fable 결정 4)
router.get('/:businessId/tax-usage', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'read'), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const { Project } = require('../models');
    const { Op } = require('sequelize');
    const subscriptions = await ClientSubscription.count({ where: { business_id: businessId, status: { [Op.in]: ['active', 'paused'] }, vat_rate: { [Op.gt]: 0 } } });
    const monthly = await Project.count({ where: { business_id: businessId, monthly_fee: { [Op.gt]: 0 }, monthly_vat_rate: { [Op.gt]: 0 } } });
    return successResponse(res, { subscriptions, monthly });
  } catch (err) { next(err); }
});

// POST create
router.post('/:businessId', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), requireBillingOwner, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const { client_id, plan_name, amount, currency, interval, vat_rate, tax_mode, auto_mode, due_days, start_date, notes } = req.body || {};
    if (!client_id) return errorResponse(res, 'client_id_required', 400);
    // 구독 세율은 퍼센트(10) — 0~100·소수 2자리 · 기준 두 값 (services/taxCalc 한 검사)
    const taxErr = taxInputError(req.body, 'percent');
    if (taxErr) return errorResponse(res, taxErr, 400);
    if (!plan_name || !String(plan_name).trim()) return errorResponse(res, 'plan_name_required', 400);
    const amt = Number(amount);
    if (!(amt > 0)) return errorResponse(res, 'amount_must_be_positive', 400);
    if (interval && !INTERVALS.includes(interval)) return errorResponse(res, 'invalid_interval', 400);

    // 고객 소유권 검증 (멀티테넌트) — 청구서와 같은 술어 한 벌(services/tenantRef, FIX_0AB B-③). 없으면 400 client_not_in_workspace
    await assertClientInBusiness(client_id, businessId);

    const biz = await Business.findByPk(businessId, { attributes: ['default_currency', 'default_due_days', 'default_vat_rate', 'tax_enabled', 'default_tax_mode'] });
    const start = start_date && /^\d{4}-\d{2}-\d{2}$/.test(start_date) ? start_date : new Date().toISOString().slice(0, 10);

    // 운영 — 회차 자동 종료 조건
    const endCond = parseEndCondition(req.body || {});
    if (endCond._error) return errorResponse(res, endCond._error, 400);

    const sub = await ClientSubscription.create({
      business_id: businessId,
      client_id: Number(client_id),
      plan_name: String(plan_name).trim().slice(0, 200),
      amount: amt,
      currency: currency || biz?.default_currency || 'KRW',
      interval: interval || 'monthly',
      // 세율을 안 보내면 워크스페이스 기본(퍼센트로 · 세금 끔이면 0) — 옛날엔 10 고정(Fable 고칠 점 3)
      vat_rate: vat_rate != null ? Number(vat_rate) : fractionToPercent(workspaceTaxDefaults(biz).rate),
      tax_mode: tax_mode || 'exclusive',   // 안 보내면 세금 별도(옛 화면 기준)
      auto_mode: auto_mode === 'auto' ? 'auto' : 'draft_review',
      due_days: due_days != null ? Number(due_days) : (biz?.default_due_days || 14),
      status: 'active',
      start_date: start,
      next_billing_at: start,
      notes: notes ? String(notes).slice(0, 500) : null,
      created_by: req.user.id,
      end_mode: endCond.end_mode || 'never',
      max_occurrences: endCond.max_occurrences ?? null,
      end_date: endCond.end_date ?? null,
    });
    await createAuditLog({
      userId: req.user.id, businessId, action: 'client_subscription.created',
      targetType: 'client_subscription', targetId: sub.id,
      newValue: { client_id, plan_name, amount: amt, interval: sub.interval, auto_mode: sub.auto_mode, vat_rate: Number(sub.vat_rate), tax_mode: sub.tax_mode },
    });
    broadcast(req, businessId, { id: sub.id, client_id: sub.client_id, status: 'active' });
    return successResponse(res, serialize(sub), 'created', 201);
  } catch (err) { next(err); }
});

// PUT edit / pause / resume
router.put('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), requireBillingOwner, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const sub = await ClientSubscription.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
    if (!sub) return errorResponse(res, 'not_found', 404);
    const b = req.body || {};
    const taxErr = taxInputError(b, 'percent');
    if (taxErr) return errorResponse(res, taxErr, 400);
    const patch = {};
    if (b.plan_name && String(b.plan_name).trim()) patch.plan_name = String(b.plan_name).trim().slice(0, 200);
    // ★ 틀린 값은 조용히 무시하지 않는다(2026-12-07 — 화면 «수정» 이 생기며). 무시하면 200 인데 안 바뀐다.
    if (b.amount != null) { const a = Number(b.amount); if (!(a > 0)) return errorResponse(res, 'amount_must_be_positive', 400); patch.amount = a; }
    if (b.interval != null) { if (!INTERVALS.includes(b.interval)) return errorResponse(res, 'invalid_interval', 400); patch.interval = b.interval; }
    if (b.vat_rate != null) patch.vat_rate = Number(b.vat_rate);
    if (b.tax_mode != null) patch.tax_mode = b.tax_mode;
    if (b.auto_mode) patch.auto_mode = b.auto_mode === 'auto' ? 'auto' : 'draft_review';
    if (b.due_days != null) patch.due_days = Number(b.due_days);
    if (b.notes != null) patch.notes = b.notes ? String(b.notes).slice(0, 500) : null;
    if (b.next_billing_at != null) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.next_billing_at))) return errorResponse(res, 'invalid_next_billing_at', 400);
      // 바꿀 때만 과거를 막는다 — 과거 날짜면 다음 청구 cron(next_billing_at <= 오늘)이 곧바로 청구서를 만든다.
      //   «오늘» 은 엔진과 같은 기준(services/clientSubscriptionBilling todayStr — UTC 날짜).
      if (b.next_billing_at !== dateOnlyOf(sub.next_billing_at)) {
        if (b.next_billing_at < new Date().toISOString().slice(0, 10)) return errorResponse(res, 'next_billing_in_past', 400);
        patch.next_billing_at = b.next_billing_at;
      }
    }
    if (b.status && ['active', 'paused'].includes(b.status)) {
      patch.status = b.status; // canceled 는 DELETE 로만
    }
    // 운영 — 회차 자동 종료 조건 변경
    if (b.end_mode != null) {
      const endCond = parseEndCondition(b);
      if (endCond._error) return errorResponse(res, endCond._error, 400);
      Object.assign(patch, endCond);
    }
    if (!Object.keys(patch).length) return errorResponse(res, 'no_fields', 400);
    // 금액·청구일 정정 이력 — 바뀐 키의 이전 값도 남긴다(감사 old/new)
    const oldValue = {};
    for (const k of Object.keys(patch)) oldValue[k] = k === 'next_billing_at' || k === 'end_date' ? dateOnlyOf(sub[k]) : sub[k];
    await sub.update(patch);
    await createAuditLog({
      userId: req.user.id, businessId, action: 'client_subscription.updated',
      targetType: 'client_subscription', targetId: sub.id, oldValue, newValue: patch,
    });
    broadcast(req, businessId, { id: sub.id, client_id: sub.client_id, status: sub.status });
    return successResponse(res, serialize(sub));
  } catch (err) { next(err); }
});

// DELETE — cancel (soft, status='canceled')
router.delete('/:businessId/:id', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), requireBillingOwner, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const sub = await ClientSubscription.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
    if (!sub) return errorResponse(res, 'not_found', 404);
    await sub.update({ status: 'canceled', canceled_at: new Date() });
    await createAuditLog({
      userId: req.user.id, businessId, action: 'client_subscription.canceled',
      targetType: 'client_subscription', targetId: sub.id,
    });
    broadcast(req, businessId, { id: sub.id, client_id: sub.client_id, status: 'canceled' });
    return successResponse(res, { id: sub.id, status: 'canceled' }, 'canceled');
  } catch (err) { next(err); }
});

// POST bill-now — 즉시 1회 발행 (next_billing_at 무관). active 만.
router.post('/:businessId/:id/bill-now', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), requireBillingOwner, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const sub = await ClientSubscription.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
    if (!sub) return errorResponse(res, 'not_found', 404);
    if (sub.status !== 'active') return errorResponse(res, 'not_active', 400);
    const { billOneSubscription } = require('../services/clientSubscriptionBilling');
    const r = await billOneSubscription(sub, new Date());
    if (!r.invoice_id) return errorResponse(res, r.skipped || 'bill_failed', 400);
    await createAuditLog({
      userId: req.user.id, businessId, action: 'client_subscription.bill_now',
      targetType: 'client_subscription', targetId: sub.id, newValue: { invoice_id: r.invoice_id },
    });
    return successResponse(res, { subscription_id: sub.id, invoice_id: r.invoice_id, next_billing_at: dateOnlyOf(r.next_billing_at) }, 'invoiced', 201);
  } catch (err) { next(err); }
});

module.exports = router;
