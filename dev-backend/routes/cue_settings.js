// Cue 설정 — 고객 답변 방식·일시정지 저장(businesses.js 에서 옮김 · 읽기 GET /cue 는 거기 그대로) + «Cue 가 알아서 하는 일»(2026-12-25 · docs/CUE_UNIFY_DESIGN.md 5-5)
//   읽기는 직원(고객 403 — checkBusinessAccess), 바꾸기는 대표만. 새 권한 없음. 방별 스위치는 각 방의 원래 라우트가 저장한다.
const express = require('express');
const router = express.Router();
const { Business } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { isWorkspaceOwnerReq } = require('../middleware/access_scope');
const { createAuditLog } = require('../middleware/audit');
const auto = require('../services/cueAutomations');

// ─── Cue 모드·일시정지 설정 ───
router.put('/:businessId/cue', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isWorkspaceOwnerReq(req)) return errorResponse(res, 'Admin permission required', 403);
    const business = await Business.findByPk(req.params.businessId);
    if (!business) return errorResponse(res, 'Workspace not found', 404);

    const { mode, paused, auto_estimate } = req.body;
    const updates = {};
    if (mode !== undefined) {
      // 워크스페이스 방식은 둘(바로 답변 / 초안만) — 옛 'smart' 는 받지 않는다(services/cueReplyMode · 2026-12-09 Fable 설계 C)
      if (!require('../services/cueReplyMode').WORKSPACE_MODES.includes(mode)) {
        return errorResponse(res, 'Invalid mode', 400);
      }
      updates.cue_mode = mode;
    }
    if (paused !== undefined) updates.cue_paused = !!paused;
    // 업무 예측 시간 자동 채우기(B5) — 끄면 새 업무의 빈 예측을 Cue 가 채우지 않는다. 이미 채운 값은 그대로.
    if (auto_estimate !== undefined) {
      if (typeof auto_estimate !== 'boolean') return errorResponse(res, 'Invalid auto_estimate', 400);
      updates.permissions = auto.withAutoEstimate(business.permissions, auto_estimate);
    }

    await business.update(updates);

    await createAuditLog({
      userId: req.user.id,
      businessId: business.id,
      action: updates.permissions ? 'cue.auto_estimate' : (updates.cue_paused ? 'cue.pause' : (updates.cue_mode ? 'cue.mode_change' : 'cue.resume')),
      targetType: 'business',
      targetId: business.id,
      newValue: updates.permissions ? { ...updates, permissions: undefined, auto_estimate } : updates
    });

    successResponse(res, {
      mode: require('../services/cueReplyMode').normalizeWorkspaceMode(business.cue_mode),
      paused: business.cue_paused,
      auto_estimate: auto.autoEstimateOn(business.permissions),
    });
  } catch (error) {
    next(error);
  }
});

// ─── «Cue 가 알아서 하는 일» — 표(숫자) · 줄을 펼칠 때 방 목록 ───
router.get('/:businessId/cue/automations', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const business = await Business.findByPk(req.params.businessId, { attributes: ['id', 'cue_mode', 'cue_paused', 'permissions'] });
    if (!business) return errorResponse(res, 'Workspace not found', 404);
    const data = await auto.overview(business, { userId: req.user.id, businessId: business.id, scope: req.scope });
    return successResponse(res, { ...data, can_manage: isWorkspaceOwnerReq(req) });
  } catch (error) { next(error); }
});

router.get('/:businessId/cue/automations/rooms', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!auto.ROOM_KINDS.includes(req.query.kind)) return errorResponse(res, 'invalid_kind', 400);
    return successResponse(res, await auto.roomsFor(req.query.kind, { userId: req.user.id, businessId: Number(req.params.businessId), scope: req.scope }));
  } catch (error) { next(error); }
});

module.exports = router;
