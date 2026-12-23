// AI 한도 승인 — /api/plan 아래 꼬리 경로 /limit-approval (plan.js 와 겹치지 않는다). 설계 docs/AI_STOP_NOTICE_DESIGN.md §3
//   GET  /:businessId/limit-approval?kind=qnote|cue   지금 누가 무엇을 할 수 있나(읽기)
//   POST /:businessId/limit-approval/approve          대표·관리자 — 확인창에서 본 금액 그대로일 때만 추가 구매 1묶음
//   POST /:businessId/limit-approval/request          멤버 — 대표·관리자에게 승인 요청(한도는 안 바뀐다)
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { isWorkspaceAdminReq } = require('../middleware/access_scope');
const { perUserDaily } = require('../middleware/costGuard');
const { KINDS, request } = require('../services/usageLimitNotice');
const limitApproval = require('../services/limitApproval');

// 직원만 — 고객은 우리 쪽 한도·결제 사정을 모른다
function staffOnly(req, res, next) {
  if (isWorkspaceAdminReq(req) || req.businessRole === 'member') return next();
  return errorResponse(res, 'members_only', 403);
}
const kindOf = (v) => (Object.prototype.hasOwnProperty.call(KINDS, String(v)) ? String(v) : null);

router.get('/:businessId/limit-approval', authenticateToken, checkBusinessAccess, staffOnly, async (req, res, next) => {
  try {
    const kind = kindOf(req.query.kind);
    if (!kind) return errorResponse(res, 'invalid_kind', 400);
    const businessId = Number(req.params.businessId);
    const st = await limitApproval.state(businessId, kind);
    const isManager = isWorkspaceAdminReq(req);
    const now = new Date();
    return successResponse(res, {
      kind,
      addon_code: st.addon_code,
      approvable: isManager && st.approvable,
      blocked_reason: st.blocked_reason || (isManager ? null : 'not_manager'),
      quote: isManager ? st.quote : null,          // 금액은 결정하는 사람에게만
      can_request: !isManager && !['exempt', 'platform_ai_down'].includes(st.blocked_reason),
      resets_at: new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
    });
  } catch (err) { next(err); }
});

router.post('/:businessId/limit-approval/approve', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: addonBilling.requestAddon 이 addon_request_created 로 같은 트랜잭션에 남긴다
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const kind = kindOf(req.body && req.body.kind);
    if (!kind) return errorResponse(res, 'invalid_kind', 400);
    const businessId = Number(req.params.businessId);
    const st = await limitApproval.state(businessId, kind);
    if (!st.approvable) return errorResponse(res, st.blocked_reason, 409);
    // 확인창에서 본 것과 지금 금액이 다르면(날이 바뀜·청구 상태 변화) 결제를 만들지 않고 다시 보여 준다
    const seen = (req.body && req.body.quote) || {};
    const same = ['mode', 'currency', 'charge_amount', 'next_period_addon_amount', 'pending_total_after']
      .every((k) => String(seen[k] ?? '') === String(st.quote[k] ?? ''));
    if (!same) return errorResponse(res, 'quote_changed', 409);
    const r = await require('../services/addonBilling').requestAddon({ businessId, addonCode: st.addon_code, quantity: 1, userId: req.user.id });
    return successResponse(res, { approved: true, mode: r.mode, currency: r.currency, charge_amount: r.charge_amount, payment_id: r.payment ? r.payment.id : null });
  } catch (err) {
    if (err.code === 'addon_request_in_progress') return errorResponse(res, 'addon_request_in_progress', 409);
    next(err);
  }
});

router.post('/:businessId/limit-approval/request', authenticateToken, checkBusinessAccess, staffOnly, // audit-exempt: 알림 한 건 — 데이터·한도를 바꾸지 않는다
  ...perUserDaily('limit-request', { perMin: 5, perDay: 20 }), async (req, res, next) => {
    try {
      const kind = kindOf(req.body && req.body.kind);
      if (!kind) return errorResponse(res, 'invalid_kind', 400);
      if (isWorkspaceAdminReq(req)) return errorResponse(res, 'approve_directly', 400);
      const businessId = Number(req.params.businessId);
      const st = await limitApproval.state(businessId, kind);
      if (['exempt', 'platform_ai_down'].includes(st.blocked_reason)) return errorResponse(res, st.blocked_reason, 409);
      if (!(await limitApproval.nearLimit(businessId, kind))) return errorResponse(res, 'not_near_limit', 409);
      const { User } = require('../models');
      const me = await User.findByPk(req.user.id, { attributes: ['name'] });
      const r = await request(businessId, kind, (me && me.name) || 'PlanQ');
      return successResponse(res, { requested: true, already_today: !r.sent });
    } catch (err) { next(err); }
  });

module.exports = router;
