// 플랫폼 관리자 — 가입 설문 분석 (2026-12-15 · 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9)
//   마운트는 routes/admin.js — `/api/admin` + `authenticateToken + requireRole('platform_admin')` 게이트를 물려받는다.
//   GET /api/admin/signup-surveys?from=YYYY-MM-DD&to=YYYY-MM-DD
const express = require('express');
const router = express.Router();
const { successResponse, errorResponse } = require('../middleware/errorHandler');

router.get('/signup-surveys', async (req, res, next) => {
  try {
    const data = await require('../services/signupSurveyStats').surveyStats({ from: String(req.query.from || ''), to: String(req.query.to || '') });
    return successResponse(res, data);
  } catch (e) {
    if (e && e.status === 400) return errorResponse(res, e.message, 400);
    return next(e);
  }
});

module.exports = router;
