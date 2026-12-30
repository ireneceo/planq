// 첫날 3단계 상태 읽기·«나중에» (docs/FIRST_DAY_DESIGN.md §3) — 대표만. 고객·할 일 만들기는 기존 문을 그대로 쓴다.
const express = require('express');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { todayInTz } = require('../utils/datetime');
const { Business } = require('../models');
const F = require('../services/firstRequest');

const router = express.Router();

async function ownerOnly(req, res) {
  const businessId = Number(req.params.businessId);
  if (!(await require('../services/payrollAccess').isOwnerOf(req.user.id, businessId))) { errorResponse(res, 'owner_only', 403); return null; }
  return businessId;
}

router.get('/:businessId/first-request', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = await ownerOnly(req, res); if (!businessId) return;
    const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
    // today = 워크스페이스의 오늘 — 화면이 기기 날짜로 마감을 세면 시간대가 다른 곳에서 하루 어긋난다
    return successResponse(res, { status: await F.state(businessId), today: todayInTz(biz?.timezone || 'Asia/Seoul') });
  } catch (e) { next(e); }
});

router.put('/:businessId/first-request', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = await ownerOnly(req, res); if (!businessId) return;
    if (req.body?.status !== 'skipped') return errorResponse(res, 'invalid_status', 400);
    const changed = await F.skip(businessId);
    if (changed) logAudit(req, { action: 'first_request.skip', targetType: 'business', targetId: businessId, businessId, newValue: { first_request: 'skipped' } });
    return successResponse(res, { changed });
  } catch (e) { next(e); }
});

module.exports = router;
