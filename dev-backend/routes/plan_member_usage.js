// 멤버별 AI 사용량(월 합계) — /api/plan 아래 꼬리 경로 /usage/members (plan.js 와 겹치지 않는다). 설계 docs/AI_USAGE_CONTROL_DESIGN.md B
//   대표·관리자 = 전체 · 멤버 = 자기 줄만 · 고객 = 403
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const { isWorkspaceAdminReq } = require('../middleware/access_scope');

router.get('/:businessId/usage/members', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const all = isWorkspaceAdminReq(req);
    if (!all && req.businessRole !== 'member') return errorResponse(res, 'members_only', 403);
    return successResponse(res, await require('../services/memberUsage').summary(Number(req.params.businessId), {
      onlyUserId: all ? null : req.user.id, viewerId: req.user.id, last: req.query.month === 'last',
    }));
  } catch (err) { next(err); }
});

// 멤버별 월 한도 — body { kind: 'cue'|'qnote', monthly_cap: null(제한 없음) | 0(끔) | n(cue 횟수 / qnote 분) }
// audit-exempt: memberLimit.setCap 이 ai_limit.set 으로 같은 트랜잭션에 남긴다
router.put('/:businessId/member-limits/:userId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const b = req.body || {};
    if (b.monthly_cap === undefined) return errorResponse(res, 'invalid_cap', 400);
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId)) return errorResponse(res, 'member_not_found', 404);
    return successResponse(res, await require('../services/memberLimit').setCap({
      businessId: Number(req.params.businessId), userId, kind: b.kind, cap: b.monthly_cap, actorId: req.user.id, ip: req.ip,
    }));
  } catch (err) { return err.statusCode ? errorResponse(res, err.code, err.statusCode) : next(err); }
});

// 내 한도를 늘려 달라고 요청 — 대표·관리자에게 종·푸시(사람·종류당 하루 1번). 한도는 안 바뀐다.
// audit-exempt: 알림 한 건 — 데이터·한도를 바꾸지 않는다
router.post('/:businessId/member-limits/request', authenticateToken, checkBusinessAccess, ...perUserDaily('member-limit-request', { perMin: 5, perDay: 20 }), async (req, res, next) => {
  try {
    const L = require('../services/memberLimit');
    const kind = req.body && req.body.kind;
    if (!L.KINDS.includes(kind)) return errorResponse(res, 'invalid_kind', 400);
    const businessId = Number(req.params.businessId);
    const st = await L.nearCap(businessId, req.user.id, kind);
    if (!st) return errorResponse(res, 'no_limit', 409);
    if (!st.near) return errorResponse(res, 'not_near_limit', 409);
    const r = await require('../services/usageLimitNotice').memberRequest(businessId, req.user.id, kind, st);
    return successResponse(res, { requested: true, already_today: !r.sent });
  } catch (err) { next(err); }
});

module.exports = router;
