// 멤버별 AI 사용량(월 합계) — /api/plan 아래 꼬리 경로 /usage/members (plan.js 와 겹치지 않는다). 설계 docs/AI_USAGE_CONTROL_DESIGN.md B
//   대표·관리자 = 전체 · 멤버 = 자기 줄만 · 고객 = 403
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { isWorkspaceAdminReq } = require('../middleware/access_scope');

router.get('/:businessId/usage/members', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const all = isWorkspaceAdminReq(req);
    if (!all && req.businessRole !== 'member') return errorResponse(res, 'members_only', 403);
    return successResponse(res, await require('../services/memberUsage').summary(Number(req.params.businessId), {
      onlyUserId: all ? null : req.user.id, last: req.query.month === 'last',
    }));
  } catch (err) { next(err); }
});

module.exports = router;
