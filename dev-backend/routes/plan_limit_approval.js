// AI 한도 승인 — /api/plan 아래 꼬리 경로 /limit-approval (plan.js 와 겹치지 않는다). 설계 docs/AI_STOP_NOTICE_DESIGN.md §3
//   GET  /:businessId/limit-approval?kind=qnote|cue[&quantity=n]   지금 누가 무엇을 할 수 있나(읽기)
//   POST /:businessId/limit-approval/approve          대표·관리자 — 확인창에서 본 금액 그대로일 때만 한 번 충전(1~4묶음)
//   POST /:businessId/limit-approval/request          멤버 — 대표·관리자에게 승인 요청(한도는 안 바뀐다)
//   POST /:businessId/topups/:paymentId/cancel        대표·관리자 — 안 낸 충전 취소(안 썼을 때만)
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
const qtyOf = (v) => (/^[1-9]$/.test(String(v ?? '')) ? Number(v) : null);
// 'agent'(Cue 에이전트 사용량)는 켜진 워크스페이스에서만 있는 종류 — 꺼진 곳은 전과 같은 invalid_kind
const kindOf = (v, req) => (Object.prototype.hasOwnProperty.call(KINDS, String(v))
  && (String(v) !== 'agent' || require('../services/cueAgentFlag').isOn(req.params.businessId)) ? String(v) : null);

router.get('/:businessId/limit-approval', authenticateToken, checkBusinessAccess, staffOnly, async (req, res, next) => {
  try {
    const kind = kindOf(req.query.kind, req);
    if (!kind) return errorResponse(res, 'invalid_kind', 400);
    const businessId = Number(req.params.businessId);
    const st = await limitApproval.state(businessId, kind, qtyOf(req.query.quantity));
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

router.post('/:businessId/limit-approval/approve', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: usageTopup.order 가 usage_topup.order 로 같은 트랜잭션에 남긴다
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const kind = kindOf(req.body && req.body.kind, req);
    if (!kind) return errorResponse(res, 'invalid_kind', 400);
    const businessId = Number(req.params.businessId);
    const seen = (req.body && req.body.quote) || {};
    const quantity = qtyOf(seen.quantity);
    if (!quantity) return errorResponse(res, 'invalid_quantity', 400);
    const st = await limitApproval.state(businessId, kind, quantity);
    if (!st.approvable) return errorResponse(res, st.blocked_reason, 409);
    // 확인창에서 본 것과 지금 금액·기한이 다르면(달이 바뀜·값 변경) 결제를 만들지 않고 다시 보여 준다
    const same = ['mode', 'code', 'currency', 'quantity', 'units', 'charge_amount', 'last_day']
      .every((k) => String(seen[k] ?? '') === String(st.quote[k] ?? ''));
    if (!same) return errorResponse(res, 'quote_changed', 409);
    const pay = await require('../services/usageTopup').order({ businessId, kind, quantity, userId: req.user.id });
    return successResponse(res, { approved: true, mode: 'topup', currency: pay.currency, charge_amount: Number(pay.amount), payment_id: pay.id });
  } catch (err) {
    if (err.code && err.statusCode && err.statusCode < 500) return errorResponse(res, err.code, err.statusCode);   // 확인과 신청 사이에 상태가 바뀌었다
    next(err);
  }
});

router.post('/:businessId/limit-approval/request', authenticateToken, checkBusinessAccess, staffOnly, // audit-exempt: 알림 한 건 — 데이터·한도를 바꾸지 않는다
  ...perUserDaily('limit-request', { perMin: 5, perDay: 20 }), async (req, res, next) => {
    try {
      const kind = kindOf(req.body && req.body.kind, req);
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

// 아직 안 낸 충전을 되돌린다 — 하나도 안 썼을 때만(판정은 usageTopup.cancelUnpaid 한 곳)
router.post('/:businessId/topups/:paymentId/cancel', authenticateToken, checkBusinessAccess, async (req, res, next) => { // audit-exempt: usageTopup.cancelUnpaid 가 같은 트랜잭션에 남긴다
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    return successResponse(res, await require('../services/usageTopup').cancelUnpaid({
      businessId: Number(req.params.businessId), paymentId: Number(req.params.paymentId), by: 'customer', userId: req.user.id, ip: req.ip,
    }));
  } catch (err) {
    if (err.code && err.statusCode && err.statusCode < 500) return errorResponse(res, err.code, err.statusCode);
    next(err);
  }
});

module.exports = router;
