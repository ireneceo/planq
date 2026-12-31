// 보낸 청구서 날짜 고치기 — 발행일 · 결제 기한 · 회차 기한 (2026-12-01)
//
//   Irene: «정기발행 청구서는 날짜 어떻게 바꿔? 잘못햇을 때?» → 가) «권고대로»
//   (보낸 청구서도 상세에서 바로 고친다 · 고객에게 메일 다시 안 감 · 결제·증빙 발행된 회차는 잠금).
//   설계 docs/INVOICE_DATE_EDIT_DESIGN.md (Fable 설계 판정 FIX 9건 반영).
//
// routes/invoices.js 가 2400줄이라 따로 둔다. **/api/invoices 에 invoices.js 보다 먼저** 마운트한다 —
//   경로 꼬리가 `/dates` 라 invoices.js 경로와 겹치지 않는다.
// ★ 외부 발송 0 — 메일·채팅 새 메시지·푸시 없음. 기존 채팅 카드의 «상태» 만 맞춘다.
// ★ AI 에이전트 쓰기 표면(services/agent/registry.js)에 넣지 않는다(발행일 = 통계 축·세금계산서 작성일자 근거).
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { Invoice, InvoiceInstallment, InvoicePayment, Business } = require('../models');
const { sequelize } = require('../config/database');
const { dayInTz, issuedAtOfDay } = require('../services/invoiceIssuedAt');
const { openStatusOf } = require('../services/invoiceOverdue');
const { recordInvoiceStatusChange, updateInvoiceChatCards } = require('../services/invoicePayments');
// 재무 변경 판정은 routes/invoices.js 한 벌을 쓴다(같은 선 · 판정을 다시 쓰지 않는다)
const { assertInvoiceMutationOwner } = require('./invoices');

const EDITABLE_STATES = ['sent', 'partially_paid', 'overdue', 'paid'];

// 'YYYY-MM-DD' + 실제 달력 날짜(02-31 거절)
function validDateStr(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const dateOf = (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

// 증빙(세금계산서·현금영수증)이 하나라도 나갔나 — notifyReceiptCorrectionNeeded(routes/invoices.js) 와 같은 술어 + 회차 현금영수증
function receiptIssuedOnInvoice(inv) {
  return inv.tax_invoice_status === 'issued' || !!inv.tax_invoice_external_id
    || inv.cash_receipt_status === 'issued' || !!inv.cash_receipt_no;
}
const receiptIssuedOnInst = (ins) => !!ins.tax_invoice_no || !!ins.cash_receipt_no;

// 회차 기한 잠금 이유(없으면 null)
function instLockOf(ins) {
  if (ins.status === 'paid') return 'paid';
  if (ins.status === 'canceled') return 'canceled';
  if (receiptIssuedOnInst(ins)) return 'receipt_issued';
  return null;
}

// PATCH /:businessId/:id/dates  body: { issued_at?, due_date?, installments?: [{ id, due_date }] } — 보낸 키만 바꾼다.
router.patch('/:businessId/:id/dates', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  // 재무 변경 — 대표·플랫폼 관리자만 (routes/invoices.js 한 벌)
  if (!assertInvoiceMutationOwner(req, res)) return;
  const id = Number(req.params.id);
  const businessId = Number(req.params.businessId);
  if (!Number.isInteger(id) || id <= 0) return errorResponse(res, 'Invoice not found', 404);
  const body = req.body || {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  // ── 입력 모양 검사(트랜잭션 전) ──
  let wantIssued;
  if (has('issued_at')) {
    if (!validDateStr(body.issued_at)) return errorResponse(res, 'invalid_issued_at', 400);
    wantIssued = body.issued_at;
  }
  let wantDue;
  if (has('due_date')) {
    const v = body.due_date === '' ? null : body.due_date;
    if (v !== null && !validDateStr(v)) return errorResponse(res, 'invalid_due_date', 400);
    wantDue = v;
  }
  let wantInsts = [];
  if (has('installments')) {
    if (!Array.isArray(body.installments)) return errorResponse(res, 'invalid_installments', 400);
    const seen = new Set();
    for (const x of body.installments) {
      const iid = Number(x && x.id);
      if (!Number.isInteger(iid) || iid <= 0 || seen.has(iid)) return errorResponse(res, 'invalid_installments', 400);
      seen.add(iid);
      const v = x.due_date === '' || x.due_date === undefined ? null : x.due_date;
      if (v !== null && !validDateStr(v)) return errorResponse(res, 'invalid_due_date', 400);
      wantInsts.push({ id: iid, due_date: v });
    }
  }

  const t = await sequelize.transaction();
  try {
    const invoice = await Invoice.findOne({
      where: { id, business_id: businessId }, transaction: t, lock: t.LOCK.UPDATE,
    });
    if (!invoice) { await t.rollback(); return errorResponse(res, 'Invoice not found', 404); }
    if (invoice.status === 'draft') { await t.rollback(); return errorResponse(res, 'use_edit', 400); }
    if (!EDITABLE_STATES.includes(invoice.status)) { await t.rollback(); return errorResponse(res, 'invoice_closed', 400); }
    const insts = await InvoiceInstallment.findAll({
      where: { invoice_id: invoice.id }, transaction: t, lock: t.LOCK.UPDATE,
    });

    const oldV = {};
    const newV = {};
    const invUpdates = {};

    // ── 발행일 ──
    if (wantIssued !== undefined && wantIssued !== dateOf(invoice.issued_at)) {
      if (receiptIssuedOnInvoice(invoice) || insts.some(receiptIssuedOnInst)) {
        await t.rollback();
        return res.status(409).json({ success: false, code: 'issued_at_locked', locked_reason: 'receipt_issued', message: 'issued_at_locked' });
      }
      const biz = await Business.findByPk(businessId, { attributes: ['timezone'], transaction: t });
      const tz = (biz && biz.timezone) || null;
      const today = dayInTz(new Date(), tz);
      if (wantIssued > today) { await t.rollback(); return errorResponse(res, 'issued_at_future', 400); }
      // 결제가 발행보다 앞서는 기록을 막는다 — 첫 결제일(원장, 발행일과 같은 워크스페이스 날짜)보다 뒤로 못 간다
      const firstPay = await InvoicePayment.min('paid_at', { where: { invoice_id: invoice.id }, transaction: t });
      const firstPaidOn = firstPay ? dayInTz(new Date(firstPay), tz) : null;
      if (firstPaidOn && wantIssued > firstPaidOn) {
        await t.rollback();
        return res.status(400).json({ success: false, code: 'issued_after_payment', first_paid_on: firstPaidOn, message: 'issued_after_payment' });
      }
      oldV.issued_at = invoice.issued_at ? new Date(invoice.issued_at).toISOString() : null;
      // UTC 정오 고정 — 읽는 곳(목록·PDF·통계·tax-data)이 모두 UTC 날짜로 자른다(Fable 판단 ①)
      invUpdates.issued_at = issuedAtOfDay(wantIssued);
      newV.issued_at = invUpdates.issued_at.toISOString();
    }

    // ── 결제 기한 ──
    if (wantDue !== undefined && wantDue !== dateOf(invoice.due_date)) {
      if (invoice.status === 'paid') {
        await t.rollback();
        return res.status(409).json({ success: false, code: 'due_locked', locked_reason: 'paid', message: 'due_locked' });
      }
      oldV.due_date = dateOf(invoice.due_date);
      invUpdates.due_date = wantDue;
      newV.due_date = wantDue;
      // 새 기한이 지나면 첫 «독촉할까요» 가 다시 오게 — 7일 스누즈 기록만 지운다(끄기·실제 독촉 기록은 둔다)
      const meta = (invoice.meta && typeof invoice.meta === 'object') ? { ...invoice.meta } : {};
      if (meta.last_overdue_notify_at || meta.overdue_notify_count) {
        delete meta.last_overdue_notify_at;
        delete meta.overdue_notify_count;
        invUpdates.meta = meta;
      }
    }

    // ── 회차 기한 ──
    const instChanges = [];
    for (const w of wantInsts) {
      const ins = insts.find((i) => i.id === w.id);
      if (!ins) { await t.rollback(); return errorResponse(res, 'invalid_installments', 400); }
      if (w.due_date === dateOf(ins.due_date)) continue;
      const lock = instLockOf(ins);
      if (lock) {
        await t.rollback();
        return res.status(409).json({ success: false, code: 'installment_locked', locked_reason: lock, installment_id: ins.id, message: 'installment_locked' });
      }
      instChanges.push({ ins, from: dateOf(ins.due_date), to: w.due_date });
    }

    if (!Object.keys(invUpdates).length && !instChanges.length) {
      await t.rollback();
      return successResponse(res, { changed: false, status: invoice.status });
    }

    // ── 연체 되돌리기 — 고친 날짜로 다시 봐서 연체가 아니면(cron 과 같은 판정 services/invoiceOverdue — 분할은 회차 기한) ──
    const prevStatus = invoice.status;
    if (prevStatus === 'overdue') {
      const dueAfter = invUpdates.due_date !== undefined ? invUpdates.due_date : dateOf(invoice.due_date);
      const instDue = new Map(instChanges.map((c) => [c.ins.id, c.to]));
      const instsAfter = insts.map((i) => ({ ...i.get({ plain: true }), due_date: instDue.has(i.id) ? instDue.get(i.id) : dateOf(i.due_date) }));
      const next = openStatusOf({ ...invoice.get({ plain: true }), due_date: dueAfter }, instsAfter);
      if (next && next !== 'overdue' && next !== prevStatus) invUpdates.status = next;
    }

    if (Object.keys(invUpdates).length) await invoice.update(invUpdates, { transaction: t });
    for (const c of instChanges) {
      await c.ins.update({ due_date: c.to }, { transaction: t });
    }
    if (instChanges.length) {
      oldV.installments = instChanges.map((c) => ({ id: c.ins.id, due_date: c.from }));
      newV.installments = instChanges.map((c) => ({ id: c.ins.id, due_date: c.to }));
    }
    if (invUpdates.status) { oldV.status = prevStatus; newV.status = invUpdates.status; }
    await t.commit();

    require('../services/auditService').logAudit(req, {
      action: 'invoice.dates.change',
      targetType: 'invoice',
      targetId: invoice.id,
      businessId: invoice.business_id,
      oldValue: oldV,
      newValue: newV,
    });
    if (invUpdates.status) {
      setImmediate(() => recordInvoiceStatusChange(invoice, prevStatus, invUpdates.status, req.user.id, 'PATCH /:id/dates'));
      await updateInvoiceChatCards(invoice.id, { status: invoice.status });
    }
    const io = req.app.get('io');
    if (io) {
      io.to(`business:${invoice.business_id}`).emit('invoice:updated', { id: invoice.id, business_id: invoice.business_id, status: invoice.status });
      io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'invoice_dates', invoice_id: invoice.id });
    }
    return successResponse(res, { changed: true, status: invoice.status, old: oldV, new: newV });
  } catch (error) {
    if (!t.finished) await t.rollback().catch(() => null);
    next(error);
  }
});

module.exports = router;
