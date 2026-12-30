// routes/invoice_receipt_settings.js — 청구서 증빙 설정 꼬리 경로 (2026-12-07 invoices.js god-file 에서 나눔 — 동작 불변)
//   PATCH /:businessId/:id/receipt-issue-mode — 분할 세금계산서 발행 방식 확정(2026-12-01)
//   PATCH /:businessId/:id/receipt-timing     — 세금계산서 결제 전 발행(선발행) 확정(2026-12-07, docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md)
//   PATCH /:businessId/:id/payer-label        — 입금자명 이름 꼬리(2026-10-23)
//   GET   /:businessId/receipt-scope          — 이 워크스페이스·이 고객에게 한국 증빙 화면을 보일지(2026-12-30, docs/TAX_COUNTRY_DESIGN.md)
//   ★ 꼬리 경로만 — invoices.js 보다 앞에 마운트(server.js). 판정은 services/receiptsDue · receiptIssue 한 곳.
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { attachWorkspaceScope, invoiceListWhere, isMemberOrAbove } = require('../middleware/access_scope');
const { Business, Invoice, InvoiceInstallment, Client } = require('../models');
const { fetchReceiptRows, payerCodeOf, receiptIssueModeOf, receiptIssueLockOf, RECEIPT_ISSUE_MODES, RECEIPT_TIMINGS } = require('../services/receiptsDue');
const { receiptTimingLockOf, issuerTimingView } = require('../services/receiptIssue');
const { attachSellerCountry, outsideKr } = require('../services/receiptCountry');
const { assertInvoiceMutationOwner, broadcastInvoice } = require('./invoices');

// ─── 증빙 탭·홈택스 묶음을 보일까 ───
//   applicable = 나라로 안 막힘 · visible = 탭을 보임(막혔어도 이미 발행한 증빙이 있으면 이력은 본다) · ask_country = 나라를 골라 달라고 할까
router.get('/:businessId/receipt-scope', authenticateToken, attachWorkspaceScope(), requireMenu('qbill', 'read', { allowNonMember: true }), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const where = await invoiceListWhere(req.user.id, businessId, req.scope);
    if (!where) return errorResponse(res, 'forbidden', 403);
    const biz = await Business.findByPk(businessId, { attributes: ['id', 'tax_country', 'billing_country', 'default_currency'] });
    if (!biz) return errorResponse(res, 'not_found', 404);
    const staff = isMemberOrAbove(req.scope);
    let applicable = !outsideKr(biz.tax_country);
    if (applicable && !staff) {
      const mine = { business_id: businessId, id: req.scope.clientIds };
      const [all, domestic] = await Promise.all([Client.count({ where: mine }), Client.count({ where: { ...mine, country: { [Op.or]: [null, '', 'KR'] } } })]);
      applicable = !all || domestic > 0;
    }
    const visible = applicable || (await fetchReceiptRows({ Invoice, Client, InvoiceInstallment }, where)).length > 0;
    const looksForeign = outsideKr(biz.billing_country) || (biz.default_currency || 'KRW') !== 'KRW';
    successResponse(res, { applicable, visible, ask_country: staff && !biz.tax_country && looksForeign });
  } catch (error) { next(error); }
});

// ─── 분할 청구서 세금계산서 발행 방식 확정 (2026-12-01, Fable 설계) ───
// PATCH /:businessId/:id/receipt-issue-mode  body: { mode: 'per_installment' | 'once' }
//   고객은 공개 화면에서 «희망» 만 낸다(receipt-request issue_mode). 최종은 발행자 — 여기서 정하면 by:'issuer' 로 고객 변경이 잠긴다.
//   잠금: 회차 발행 있음 / 청구서 단위 발행 있음 → 409 receipt_issue_locked. 판정은 receiptsDue 한 곳.
router.patch('/:businessId/:id/receipt-issue-mode', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [
        { model: Client, attributes: ['id', 'is_business', 'country'] },
        { model: InvoiceInstallment, as: 'installments', separate: true, attributes: ['id', 'tax_invoice_no', 'cash_receipt_no'] },
      ],
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    await attachSellerCountry(invoice);
    const mode = req.body && RECEIPT_ISSUE_MODES.includes(req.body.mode) ? req.body.mode : null;
    if (!mode) return errorResponse(res, 'invalid_mode', 400);
    if (invoice.status === 'canceled') return errorResponse(res, 'invoice_closed', 400);
    const cur = receiptIssueModeOf(invoice, invoice.installments || []);
    if (!cur) return errorResponse(res, 'not_applicable — 분할 + 세금계산서 청구서만 고를 수 있습니다', 400);
    const lock = receiptIssueLockOf(invoice, invoice.installments || [], 'issuer')
      || (mode !== cur && await require('../services/hometaxBulk').hasOpenLine(invoice.id) ? 'in_hometax_file' : null);   // 파일에 담겨 번호를 기다리는 중
    if (lock && mode !== cur) return res.status(409).json({ success: false, code: 'receipt_issue_locked', locked_reason: lock, message: lock === 'in_hometax_file' ? 'receipt_issue_in_hometax_file' : 'receipt_issue_locked' });
    const prev = (invoice.meta && invoice.meta.receipt_issue) || null;
    const meta = { ...(invoice.meta || {}), receipt_issue: { mode, by: 'issuer', at: new Date().toISOString() } };
    await invoice.update({ meta });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.receipt_issue_mode',
      targetType: 'invoice',
      targetId: invoice.id,
      businessId: invoice.business_id,
      oldValue: { receipt_issue: prev },
      newValue: { receipt_issue: meta.receipt_issue },
    });
    broadcastInvoice(req, invoice);
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'receipt_issue_mode', invoice_id: invoice.id });
    return successResponse(res, { mode, by: 'issuer', at: meta.receipt_issue.at, locked_reason: lock });
  } catch (error) { next(error); }
});

// PATCH /:businessId/:id/receipt-timing  body: { mode: 'after_payment' | 'before_payment' }
//   세금계산서 «결제 전 발행»(선발행) — 발행자 확정(by:'issuer'), 고객 희망을 잠근다. 판정은 receiptsDue.receiptTimingOf 한 곳.
//   잠금(바꾸려 할 때만): 이미 발행됨 / 미결제 발송 상태가 아님 → 409 receipt_timing_locked. 대표 전용(세금계산서 마킹과 같은 축).
//   2026-12-07 Fable 설계 docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md
router.patch('/:businessId/:id/receipt-timing', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  if (!assertInvoiceMutationOwner(req, res)) return;
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [
        { model: Client, attributes: ['id', 'is_business', 'country', 'tax_invoice_before_payment'] },
        { model: InvoiceInstallment, as: 'installments', separate: true, attributes: ['id', 'tax_invoice_no', 'cash_receipt_no'] },
      ],
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    await attachSellerCountry(invoice);
    const mode = req.body && RECEIPT_TIMINGS.includes(req.body.mode) ? req.body.mode : null;
    if (!mode) return errorResponse(res, 'invalid_mode', 400);
    const cur = require('../services/receiptsDue').receiptTimingOf(invoice, invoice.Client || null);
    if (!cur) return errorResponse(res, 'not_applicable — 세금계산서 대상 청구서만 고를 수 있습니다', 400);
    const lock = receiptTimingLockOf(invoice, invoice.installments || [], 'issuer');
    if (lock && mode !== cur.mode) return res.status(409).json({ success: false, code: 'receipt_timing_locked', locked_reason: lock, message: 'receipt_timing_locked' });
    const prev = (invoice.meta && invoice.meta.receipt_timing) || null;
    const meta = { ...(invoice.meta || {}), receipt_timing: { mode, by: 'issuer', at: new Date().toISOString() } };
    await invoice.update({ meta });
    require('../services/auditService').logAudit(req, {
      action: 'invoice.receipt_timing', targetType: 'invoice', targetId: invoice.id, businessId: invoice.business_id,
      oldValue: { receipt_timing: prev }, newValue: { receipt_timing: meta.receipt_timing },
    });
    broadcastInvoice(req, invoice);
    const io = req.app.get('io');
    if (io) io.to(`business:${invoice.business_id}`).emit('inbox:refresh', { reason: 'receipt_timing', invoice_id: invoice.id });
    if (invoice.project_id) require('../services/projectStageEngine').onInvoiceChanged(invoice.id).catch(() => null);
    return successResponse(res, issuerTimingView(invoice, invoice.Client || null, invoice.installments || [], 'tax'));
  } catch (error) { next(error); }
});

// ─── 입금자명 이름 꼬리 직접 고치기 (2026-10-23) ───
// PATCH /:businessId/:id/payer-label  body: { label }
//   입금 코드 `0009퍼플히어` 의 번호 뒤 이름을 이 청구서에서만 바꾼다(invoice.meta.payer_label).
//   번호(식별)는 그대로 — 고객이 실제로 쓸 이름(경리 담당·약칭)에 맞추려는 것. 빈 값 = 자동(회사 이름 → 사람 이름).
//   계산은 receiptsDue.payerCodeOf 한 곳 — 드로어·공개 페이지·메일이 같은 값을 받는다.
router.patch('/:businessId/:id/payer-label', authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), async (req, res, next) => {
  try {
    const invoice = await Invoice.findOne({
      where: { id: req.params.id, business_id: req.params.businessId },
      include: [{ model: Client, attributes: ['id', 'display_name', 'company_name', 'biz_name'] }],
    });
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (invoice.status === 'canceled') return errorResponse(res, 'invoice_closed', 400);
    const { normalizePayerLabel } = require('../services/receiptsDue');
    const label = normalizePayerLabel(req.body ? req.body.label : '');
    const prev = (invoice.meta && invoice.meta.payer_label) || null;
    if ((prev || null) !== (label || null)) {
      const meta = { ...(invoice.meta || {}) };
      if (label) meta.payer_label = label; else delete meta.payer_label;
      await invoice.update({ meta });
      require('../services/auditService').logAudit(req, {
        action: 'invoice.payer_label',
        targetType: 'invoice',
        targetId: invoice.id,
        businessId: invoice.business_id,
        oldValue: { payer_label: prev },
        newValue: { payer_label: label || null },
      });
      broadcastInvoice(req, invoice);
    }
    return successResponse(res, { payer_label: label || null, payer_code: payerCodeOf(invoice, invoice.Client || null) });
  } catch (error) { next(error); }
});

module.exports = router;
