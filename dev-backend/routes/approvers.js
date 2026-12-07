// 결재자 지정 설정 (2026-12-07 · docs/APPROVERS_DESIGN.md · Fable 설계 판정)
//   GET /api/businesses/:businessId/approvers          — 종류별 지정·후보 (대표·관리자 · 관리자는 읽기만)
//   PUT /api/businesses/:businessId/approvers/:kind    — {user_ids:[]} 통째로 바꾸기 (대표·플랫폼 관리자만 — 관리자를 막는 설정이라)
// 판정·검증·감사는 services/approvers 한 곳. 마운트는 businesses.js 보다 앞 — 꼬리 경로만 둔다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { isWorkspaceAdminReq } = require('../middleware/access_scope');
const { Business } = require('../models');
const AP = require('../services/approvers');

router.get('/:businessId/approvers', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'workspace_admin_required', 403);
    const businessId = Number(req.params.businessId);
    const data = await AP.getSettings(businessId);
    const can_edit = req.user.platform_role === 'platform_admin' || data.owner_id === req.user.id;
    return successResponse(res, { ...data, can_edit });
  } catch (e) { next(e); }
});

// audit-exempt: 감사(approval.approvers_update, 옛 값·새 값)는 services/approvers.setApprovers 가 쓴다
router.put('/:businessId/approvers/:kind', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    // 대표(owner_id) 또는 플랫폼 관리자 — join_admin.loadOwnerBiz 와 같은 술어
    const biz = await Business.findOne({ where: { id: businessId, deleted_at: null }, attributes: ['id', 'owner_id'] });
    if (!biz) return errorResponse(res, 'not_found', 404);
    if (!(biz.owner_id === req.user.id || req.user.platform_role === 'platform_admin')) return errorResponse(res, 'owner_required', 403);
    await AP.setApprovers({ businessId, kind: req.params.kind, userIds: req.body?.user_ids, actorUserId: req.user.id });
    const data = await AP.getSettings(businessId);
    const io = req.app.get('io');
    try { io?.to(`business:${businessId}`).emit('approvers:updated', { business_id: businessId }); } catch { /* 신호만 */ }
    return successResponse(res, { ...data, can_edit: true });
  } catch (e) {
    if (e instanceof AP.ApproverError) return errorResponse(res, e.code, e.status);
    next(e);
  }
});

module.exports = router;
