// 플랫폼 관리자 › 워크스페이스 요금 — 할인 · 추가 옵션 · 다음 정기 청구 미리보기 (2026-12-28 · docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md)
//   마운트는 routes/admin.js — `/api/admin` + `authenticateToken + requireRole('platform_admin')` 게이트를 물려받는다.
//   GET  /businesses/:id/billing-preview          지금 상태
//   POST /businesses/:id/billing-preview          { discount?, addons? } 를 덮어 쓴 계산(저장 안 함)
//   PUT  /businesses/:id/discount                 { type:'percent'|'amount'|null, value, until, note }
//   PUT  /businesses/:id/addons                   { code, units }  units = 묶음 수(절대값)
const express = require('express');
const router = express.Router();
const { successResponse } = require('../middleware/errorHandler');
const svc = require('../services/adminBilling');

const run = (fn) => async (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(404).json({ success: false, message: 'business_not_found' });
  try { return successResponse(res, await fn(id, req)); } catch (e) {
    if (e.code && e.statusCode) return res.status(e.statusCode).json({ success: false, message: e.code, data: e.data || null });
    return next(e);
  }
};
const actor = (req) => ({ userId: req.user.id, ip: req.ip });

router.get('/businesses/:id/billing-preview', run((id) => svc.preview(id)));
// audit-exempt: 읽기 전용 계산 — 아무것도 저장하지 않는다
router.post('/businesses/:id/billing-preview', run((id, req) => svc.preview(id, req.body || {})));
// audit-exempt: 감사는 서비스 안 트랜잭션(business.admin_discount) 한 곳
router.put('/businesses/:id/discount', run((id, req) => svc.setDiscount(id, req.body || {}, actor(req))));
// audit-exempt: 감사는 서비스 안 트랜잭션(addon.apply) 한 곳
router.put('/businesses/:id/addons', run((id, req) => svc.setAddonUnits(id, req.body || {}, actor(req))));

module.exports = router;
