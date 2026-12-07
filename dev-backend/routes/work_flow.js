// 고객 업무 흐름 «지금 여기 · 다음 할 일» 조회 — 읽기 전용 두 문 (2026-12-07)
// 설계 docs/CUSTOMER_FLOW_CONNECT_DESIGN.md · 판정은 services/workFlowStatus.js 한 곳.
//   GET /api/work-flow/project/:projectId          — 프로젝트를 볼 수 있는 내부 멤버(canSeeProject) · 고객 404
//   GET /api/work-flow/client/:businessId/:clientId — Q sale 읽기 권한(readChain 과 같은 사슬)
// 자기 접두어(/api/work-flow)를 쓴다 — /api/projects·/api/sale 라우터의 :id 경로와 마운트 순서로 엉키지 않게.
const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { readChain } = require('../services/saleCommon');
const workFlow = require('../services/workFlowStatus');

router.get('/project/:projectId', authenticateToken, async (req, res, next) => {
  try {
    const pid = Number(req.params.projectId);
    if (!Number.isInteger(pid) || pid <= 0) return errorResponse(res, 'invalid_project', 400);
    const data = await workFlow.forProject(pid, req.user);
    if (!data) return errorResponse(res, 'not_found', 404);
    return successResponse(res, data);
  } catch (err) { next(err); }
});

router.get('/client/:businessId/:clientId', ...readChain, async (req, res, next) => {
  try {
    const bid = Number(req.params.businessId);
    const cid = Number(req.params.clientId);
    if (!Number.isInteger(cid) || cid <= 0) return errorResponse(res, 'invalid_client', 400);
    const data = await workFlow.forClient(bid, cid, req.user);
    if (!data) return errorResponse(res, 'not_found', 404);
    return successResponse(res, data);
  } catch (err) { next(err); }
});

module.exports = router;
