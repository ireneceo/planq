// 일정 «Meet 링크 미리 만들기» · «고객 초대 미리보기» (2026-12-14 · docs/CALENDAR_INVITE_DESIGN.md · Fable 설계 판정)
//   POST   /api/calendar/invite/:businessId/meeting-draft        — 저장 전 Meet 링크 초안(services/meetDraft)
//   DELETE /api/calendar/invite/:businessId/meeting-draft/:id    — 초안 버리기(구글 임시 일정도 삭제)
//   POST   /api/calendar/invite/:businessId/preview              — 고객별 받을 주소·대화방(확인창 = 실제 발송, services/eventClientInvite)
//   전부 워크스페이스 멤버(고객·AI 멤버 아님) + 일정 쓰기 메뉴 권한. 일정 행은 만들지 않는다.
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const { BusinessMember, Project } = require('../models');

async function memberGate(req) {
  const businessId = Number(req.params.businessId);
  if (req.businessRole === 'client') return { http: 403, code: 'forbidden' };
  const bm = await BusinessMember.findOne({ where: { user_id: req.user.id, business_id: businessId } });
  if (!bm || bm.role === 'ai') return { http: 403, code: 'forbidden' };
  const { assertMenuWrite } = require('../services/actions/_subject');
  const menu = await assertMenuWrite(req.user.id, businessId, 'qcalendar', req.user.platform_role);
  if (!menu.ok) return { http: menu.http || 403, code: menu.code || 'forbidden' };
  return { businessId };
}

// 구글 호출 — 사람당 분 5·하루 50(같은 draft_key 재호출도 센다).
const draftLimit = perUserDaily('meet-draft', { perMin: 5, perDay: 50 });

router.post('/invite/:businessId/meeting-draft', authenticateToken, checkBusinessAccess, ...draftLimit, async (req, res, next) => {
  try {
    const g = await memberGate(req);
    if (g.http) return errorResponse(res, g.code, g.http);
    const b = req.body || {};
    const r = await require('../services/meetDraft').create({
      businessId: g.businessId, userId: req.user.id, draftKey: b.draft_key, title: b.title, startAt: b.start_at, endAt: b.end_at,
    });
    if (!r.ok) return errorResponse(res, r.code, r.http || 400, r.code);
    require('../services/auditService').logAudit(req, { action: 'event.meet_draft_create', targetType: 'calendar_event', targetId: null, businessId: g.businessId });
    return successResponse(res, r.data);
  } catch (err) { next(err); }
});

router.delete('/invite/:businessId/meeting-draft/:draftId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const g = await memberGate(req);
    if (g.http) return errorResponse(res, g.code, g.http);
    const r = await require('../services/meetDraft').discard({ businessId: g.businessId, userId: req.user.id, draftId: req.params.draftId });
    if (!r.ok) return errorResponse(res, r.code, r.http || 400, r.code);
    require('../services/auditService').logAudit(req, { action: 'event.meet_draft_discard', targetType: 'calendar_event', targetId: null, businessId: g.businessId });
    return successResponse(res, r.data);
  } catch (err) { next(err); }
});

router.post('/invite/:businessId/preview', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  // audit-exempt: 읽기 전용(받을 주소·대화방만 돌려준다 — 아무것도 바꾸지 않는다)
  try {
    const g = await memberGate(req);
    if (g.http) return errorResponse(res, g.code, g.http);
    const b = req.body || {};
    const ids = Array.isArray(b.client_ids) ? b.client_ids : [];
    let projectId = null;
    if (b.project_id) {
      const prj = await Project.findOne({ where: { id: b.project_id, business_id: g.businessId }, attributes: ['id'] });
      if (prj && await require('../middleware/access_scope').userCanSeeProject(req.user.id, g.businessId, prj.id, req.user.platform_role)) projectId = prj.id;
    }
    const data = await require('../services/eventClientInvite').preview({ businessId: g.businessId, userId: req.user.id, clientIds: ids, projectId });
    return successResponse(res, data);
  } catch (err) { next(err); }
});

module.exports = router;
