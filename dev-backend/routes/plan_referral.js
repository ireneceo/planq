// 리퍼럴(추천) — 워크스페이스 쪽 읽기 한 문 (2026-12-08 · 제안서 docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//
//   GET /api/plan/:businessId/referral — 내 추천 링크 코드 · 현황(건수만) · 할인 기간
//
//   ★ 대표·관리자만 — 요금 할인이 걸린 화면이다(멤버는 요금제 화면도 못 본다).
//   ★ 추천받은 곳의 이름·플랜은 내보내지 않는다 — 고객 정보가 추천 현황으로 새지 않게(건수만).
//   routes/plan.js 가 큰 파일 상한에 걸려 따로 둔다. /api/plan 에 plan.js 뒤로 마운트 — 꼬리 경로가 겹치지 않는다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');

router.get('/:businessId/referral', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!['owner', 'admin'].includes(req.businessRole) && req.user.platform_role !== 'platform_admin') return errorResponse(res, 'owner_or_admin_only', 403);
    const data = await require('../services/referral').summary(Number(req.params.businessId), req.user.id);
    return successResponse(res, data);
  } catch (e) { return next(e); }
});

module.exports = router;
