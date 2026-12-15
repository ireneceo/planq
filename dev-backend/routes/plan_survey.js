// 가입 설문 — 워크스페이스 쪽 읽기·제출 (2026-12-15 · 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9)
//
//   GET  /api/plan/:businessId/signup-survey — 답할 수 있나 · 답했나 · 쓸 수 있는 첫 결제 할인(기한·남은 날)
//   POST /api/plan/:businessId/signup-survey — 대표만 · 한 번 · 자격이면 첫 결제 할인 기한을 연다
//
//   ★ 판정은 services/signupSurvey 한 곳(status·submit) — 화면은 이 응답만 본다.
//   ★ 답 내용은 이 워크스페이스 화면에 다시 내보내지 않는다(분석은 플랫폼 관리자 표만).
//   routes/plan.js 가 큰 파일 상한에 걸려 따로 둔다. /api/plan 에 plan.js 뒤로 마운트 — 꼬리 경로가 겹치지 않는다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');

const submitLimiter = perUserLimiter('signup-survey', { windowMs: 60 * 1000, max: 10 });

router.get('/:businessId/signup-survey', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!['owner', 'admin'].includes(req.businessRole) && req.user.platform_role !== 'platform_admin') return errorResponse(res, 'owner_or_admin_only', 403);
    const data = await require('../services/signupSurvey').status(Number(req.params.businessId), req.user.id);
    return successResponse(res, data);
  } catch (e) { return next(e); }
});

// audit-exempt: 감사는 services/signupSurvey.submit 이 저장과 같은 트랜잭션 안에서 남긴다(signup_survey.submitted)
router.post('/:businessId/signup-survey', authenticateToken, checkBusinessAccess, submitLimiter, async (req, res, next) => {
  const svc = require('../services/signupSurvey');
  try {
    const r = await svc.submit({ businessId: Number(req.params.businessId), userId: req.user.id, body: req.body });
    const data = await svc.status(Number(req.params.businessId), req.user.id);
    return successResponse(res, { ...data, offer_skip_reason: r.offer_skip_reason });
  } catch (e) {
    if (e instanceof svc.SurveyError) return errorResponse(res, e.code, e.status);
    return next(e);
  }
});

module.exports = router;
