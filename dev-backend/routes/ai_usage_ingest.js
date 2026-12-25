// 다른 서버(개발)의 AI 비용 합계 받기 — POST /api/ai-usage-ingest (2026-12-25 · docs/AI_COST_UNIFIED_DESIGN.md §2)
//   로그인이 아니라 전용 토큰 해시 + 허용 IP(utils/workerAuth). .env AI_USAGE_INGEST_TOKEN_SHA256 이 없으면 server.js 가 마운트하지 않는다.
const express = require('express');
const router = express.Router();
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { makeWorkerAuth } = require('../utils/workerAuth');
const { receive } = require('../services/aiUsageExternal');

router.use(makeWorkerAuth('AI_USAGE_INGEST'));

router.post('/', async (req, res, next) => { // audit-exempt: 다른 서버의 비용 합계 맞추기(사용자 데이터 변경 없음)
  try {
    return successResponse(res, await receive(req.body));
  } catch (err) {
    if (err.code400) return errorResponse(res, err.code400, 400);
    return next(err);
  }
});

module.exports = router;
