// routes/invoice_bank_match.js — 통장 입금 내역으로 결제 확인 (2026-12-28 · docs/EXPENSE_BANK_MATCH_DESIGN.md §5)
//   POST /:businessId/bank-match/preview — 붙여 넣은 표·엑셀 → 제안(아무것도 안 바꾼다)
//   POST /:businessId/bank-match/apply   — 대표가 고른 것만 결제 확인(기존 확정 함수)
//   ★ 전부 대표 전용(손 결제 확인과 같은 급). 통장 내역은 저장하지 않는다. invoices.js 보다 앞에 마운트.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { requireMenu } = require('../middleware/menu_permission');
const { successResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { moneyOwnerOnly } = require('../utils/moneyOwner');
const { ImportError, receiveTable, tableInput } = require('../services/tableImport');
const bankMatch = require('../services/bankMatch');

const guard = [authenticateToken, checkBusinessAccess, requireMenu('qbill', 'write'), moneyOwnerOnly];
const run = (fn) => async (req, res, next) => {
  try { await fn(req, res, req.businessId); } catch (e) {
    if (e instanceof ImportError) return res.status(e.status).json({ success: false, code: e.code, message: e.code });
    next(e);
  }
};

// audit-exempt: 결제 상태는 안 바꾼다(확정은 /bank-match/apply 가 적는다). 입금 후보로 나온 청구서만 7일 동안 자동 독촉을 멈춘다 — 번호만 적고 통장 내용은 남기지 않는다
router.post('/:businessId/bank-match/preview', ...guard, receiveTable, run(async (req, res, businessId) => {
  const out = await bankMatch.preview(businessId, tableInput(req));
  if (out.units && out.units.length) await require('../services/autoDunningRules').holdForBank(businessId, out.units.map((u) => u.invoice_id));
  successResponse(res, out);
}));

router.post('/:businessId/bank-match/apply', ...guard, run(async (req, res, businessId) => {
  const out = await bankMatch.apply(businessId, req.body && req.body.items, { userId: req.user.id, ip: req.ip, io: req.app.get('io') });
  // 건마다 감사는 확정 함수가 쓴다. 여기는 묶음 한 줄 — 입금 글은 싣지 않는다.
  logAudit(req, { action: 'invoice.bank_match.apply', targetType: 'business', targetId: businessId, businessId, newValue: { applied: out.applied, amount: out.amount, skipped: out.skipped.length } });
  successResponse(res, out);
}));

module.exports = router;
