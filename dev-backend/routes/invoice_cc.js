// routes/invoice_cc.js — 청구서 메일 참조(CC) (2026-12-03 Irene «참조인들 있어야 하면» · Fable 설계 docs/INVOICE_CC_DESIGN.md)
//
//   GET /api/invoices/:businessId/:id/cc                 — 받는 주소·참조·후보(후보는 Q sale 읽기 권한이 있을 때만)
//   PUT /api/invoices/:businessId/:id/cc  {cc_emails[]}  — 등록 고객이면 고객 칸(그 고객의 모든 청구서 메일), 외부 수신이면 그 청구서
//       권한: qbill 쓰기 + (등록 고객이면) Q sale 쓰기 — qbill 만 가진 멤버가 고객 칸을 쓰는 새 문을 열지 않는다(Fable ③)
//   GET/PUT /api/invoices/:businessId/clients/:clientId/cc — Q sale 고객 상세에서 같은 칸(Q sale 읽기/쓰기)
//
//   ★ 꼬리 경로만 — invoices.js 보다 앞에 마운트(server.js). 고객 역할은 막는다(직원 화면 전용).
//   ★ 실시간: invoice:updated · client:updated 신호(id 만) — 받는 화면이 다시 읽는다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { menuAllows } = require('../middleware/menu_permission');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { readChain, writeChain, findClient } = require('../services/saleCommon');
const cc = require('../services/invoiceCc');

const intId = (v) => (/^[1-9]\d{0,9}$/.test(String(v || '')) ? Number(v) : 0);

function isStaffReq(req) {
  return ['owner', 'admin', 'member'].includes(req.businessRole) || req.user.platform_role === 'platform_admin';
}
async function loadInvoice(req) {
  const { Invoice } = require('../models');
  const id = intId(req.params.id);
  if (!id) return null;
  return Invoice.findOne({ where: { id, business_id: Number(req.params.businessId) } });
}
function emit(req, businessId, event, id) {
  const io = req.app.get('io');
  if (io) io.to(`business:${businessId}`).emit(event, { id, business_id: businessId });
}
const { logAudit } = require('../services/auditService');
function auditEntry({ targetType, targetId, before, after, invoiceId }) {
  return {
    action: 'invoice.cc_updated', targetType, targetId,
    oldValue: { cc_emails: before }, newValue: { cc_emails: after, ...(invoiceId ? { via_invoice: invoiceId } : {}) },
  };
}
function fail(res, next, err) {
  const st = cc.ccErrorStatus(err);
  if (st) return res.status(st).json({ success: false, message: err.code, detail: err.detail });
  return next(err);
}

// ─── 청구서 기준 ─────────────────────────────────────────────
router.get('/:businessId/:id/cc', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!isStaffReq(req) || !(await menuAllows(businessId, req.user, 'qbill', 'read'))) return errorResponse(res, 'forbidden', 403);
    const invoice = await loadInvoice(req);
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    const view = await cc.ccView(invoice);
    const canSale = invoice.client_id ? await menuAllows(businessId, req.user, 'qsale', 'read') : false;
    view.suggestions = canSale ? await cc.suggestionsFor(businessId, invoice.client_id, view.to) : [];
    view.can_edit = (await menuAllows(businessId, req.user, 'qbill', 'write'))
      && (!invoice.client_id || (await menuAllows(businessId, req.user, 'qsale', 'write')));
    return successResponse(res, view);
  } catch (err) { return next(err); }
});

router.put('/:businessId/:id/cc', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!isStaffReq(req) || !(await menuAllows(businessId, req.user, 'qbill', 'write'))) return errorResponse(res, 'forbidden', 403);
    const invoice = await loadInvoice(req);
    if (!invoice) return errorResponse(res, 'Invoice not found', 404);
    if (invoice.client_id && !(await menuAllows(businessId, req.user, 'qsale', 'write'))) return errorResponse(res, 'forbidden_qsale', 403);
    const list = req.body ? req.body.cc_emails : undefined;
    if (!Array.isArray(list)) return errorResponse(res, 'cc_emails_required', 400);
    const r = await cc.saveForInvoice(invoice, list);
    logAudit(req, auditEntry({ targetType: r.clientId ? 'client' : 'invoice', targetId: r.clientId || invoice.id, before: r.before, after: r.after, invoiceId: invoice.id }));
    emit(req, businessId, 'invoice:updated', invoice.id);
    if (r.clientId) emit(req, businessId, 'client:updated', r.clientId);
    await invoice.reload();   // 외부 수신은 청구서 칸을 바꿨다 — 읽어 둔 인스턴스는 옛 값이다
    return successResponse(res, await cc.ccView(invoice));
  } catch (err) { return fail(res, next, err); }
});

// ─── 고객 기준(Q sale 고객 상세) ─────────────────────────────────
router.get('/:businessId/clients/:clientId/cc', ...readChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const client = await findClient(businessId, intId(req.params.clientId));
    if (!client) return errorResponse(res, 'Client not found', 404);
    const view = await cc.clientCcView(client);
    view.suggestions = await cc.suggestionsFor(businessId, client.id, view.to);
    view.can_edit = await menuAllows(businessId, req.user, 'qsale', 'write');
    return successResponse(res, view);
  } catch (err) { return next(err); }
});

router.put('/:businessId/clients/:clientId/cc', ...writeChain, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const client = await findClient(businessId, intId(req.params.clientId));
    if (!client) return errorResponse(res, 'Client not found', 404);
    const list = req.body ? req.body.cc_emails : undefined;
    if (!Array.isArray(list)) return errorResponse(res, 'cc_emails_required', 400);
    const r = await cc.saveForClient(client, list);
    logAudit(req, auditEntry({ targetType: 'client', targetId: client.id, before: r.before, after: r.after }));
    emit(req, businessId, 'client:updated', client.id);
    return successResponse(res, await cc.clientCcView(client));
  } catch (err) { return fail(res, next, err); }
});

module.exports = router;
