// routes/invoice_exports.js — 청구 내보내기 (2026-12-28 · docs/HOMETAX_ACCOUNTING_EXPORT_DESIGN.md)
//   GET  /:businessId/exports/accounting.xlsx            — 회계용 엑셀(기간)
//   GET  /:businessId/exports/hometax/candidates         — 홈택스 파일에 담을 수 있는 세금계산서
//   POST /:businessId/exports/hometax                    — 묶음 만들기(중복 방지 open_key)
//   GET  /:businessId/exports/hometax                    — 내려받은 묶음과 줄마다 지금 상태
//   GET  /:businessId/exports/hometax/:batchKey/file     — 파일(만든 순간의 값 그대로)
//   POST /:businessId/exports/hometax/:batchKey/release  — «올리지 않았어요»
//   ★ 전부 대표 전용(발행 표시와 같은 급 · 잘린 장부를 내보내지 않게). 발행 표시는 기존 mark-tax-invoice 그대로 — 여기 새 문을 두지 않는다.
//   ★ invoices.js 보다 앞에 마운트(server.js) — 거기 /:businessId/:id 가 «exports» 를 청구서 번호로 읽지 않게.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { XLSX_MIME } = require('../services/xlsxWriter');
const hometax = require('../services/hometaxBulk');
const { buildAccountingFile } = require('../services/accountingExport');
const { assertInvoiceMutationOwner } = require('./invoices');

const ownerOnly = (req, res, next) => { if (assertInvoiceMutationOwner(req, res)) next(); };
const guard = (level) => [authenticateToken, checkBusinessAccess, requireMenu('qbill', level), ownerOnly];
const run = (fn) => async (req, res, next) => {
  try { await fn(req, res, Number(req.params.businessId)); } catch (e) {
    if (e instanceof hometax.ExportError) return res.status(e.status).json({ success: false, code: e.code, message: e.code, ...(e.data ? { data: e.data } : {}) });
    next(e);
  }
};
const sendFile = (res, { buffer, filename }) => {
  res.set('Content-Type', XLSX_MIME);
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.set('Cache-Control', 'no-store');
  res.send(buffer);
};
// 홈택스 쪽 5문 — 실제 올리기 확인 전까지 운영은 우리 회사만(services/hometaxBulk isOpenFor)
const hometaxOpen = async (req, res, next) => {
  try {
    if (await hometax.isOpenFor(Number(req.params.businessId))) return next();
    return res.status(403).json({ success: false, code: 'hometax_not_open', message: 'hometax_not_open' });
  } catch (e) { return next(e); }
};
const refresh = (req, businessId, reason) => {
  const io = req.app.get('io');
  if (io) io.to(`business:${businessId}`).emit('inbox:refresh', { reason });
};

router.get('/:businessId/exports/accounting.xlsx', ...guard('read'), run(async (req, res, businessId) => {
  const { from, to, lang } = req.query;
  const file = await buildAccountingFile(businessId, { from: String(from || ''), to: String(to || ''), lang });
  logAudit(req, { action: 'invoice.accounting_export', targetType: 'business', targetId: businessId, businessId, newValue: { from, to, ...file.counts } });
  sendFile(res, file);
}));

router.get('/:businessId/exports/hometax/candidates', ...guard('read'), hometaxOpen, run(async (req, res, businessId) => {
  successResponse(res, await hometax.listCandidates(businessId));
}));

router.get('/:businessId/exports/hometax', ...guard('read'), hometaxOpen, run(async (req, res, businessId) => {
  successResponse(res, await hometax.listBatches(businessId));
}));

router.post('/:businessId/exports/hometax', ...guard('write'), hometaxOpen, run(async (req, res, businessId) => {
  const batch = await hometax.createBatch(businessId, req.user.id, req.body || {});
  logAudit(req, { action: 'invoice.hometax_export', targetType: 'tax_invoice_export', businessId, newValue: batch });
  refresh(req, businessId, 'hometax_export');
  successResponse(res, batch);
}));

router.get('/:businessId/exports/hometax/:batchKey/file', ...guard('read'), hometaxOpen, run(async (req, res, businessId) => {
  const file = await hometax.batchFile(businessId, req.params.batchKey);
  logAudit(req, { action: 'invoice.hometax_export_download', targetType: 'tax_invoice_export', businessId, newValue: { batch_key: req.params.batchKey, count: file.count } });
  sendFile(res, file);
}));

router.post('/:businessId/exports/hometax/:batchKey/release', ...guard('write'), hometaxOpen, run(async (req, res, businessId) => {
  const out = await hometax.releaseLines(businessId, req.params.batchKey, req.user.id, req.body && req.body.ids);
  logAudit(req, { action: 'invoice.hometax_export_release', targetType: 'tax_invoice_export', businessId, newValue: { batch_key: req.params.batchKey, ...out } });
  refresh(req, businessId, 'hometax_export_release');
  successResponse(res, { released: out.released });
}));

module.exports = router;
