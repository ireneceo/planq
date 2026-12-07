// /api/leave — 휴가 (#208 · #285). 설계: docs/ATTENDANCE_LEAVE_DESIGN.md §5.2
//
// 상태를 바꾸는 일은 전부 services/leaveTransition.js 로 넘긴다. 이 파일은 권한과 입출력만 맡는다
//   — 라우트가 직접 status 를 고치기 시작하면 알림·감사·잔여 검사가 경로마다 갈라진다.
const express = require('express');
const { writeAudit } = require('../services/auditService');
const router = express.Router();
const { Op } = require('sequelize');

const { authenticateToken } = require('../middleware/auth');
const { getUserScope } = require('../middleware/access_scope');
const { successResponse, errorResponse } = require('../utils/response');
const { parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { LeaveGrant, LeaveRequest, LeaveType, AuditLog } = require('../models');
const L = require('../services/leaveTransition');
const { moduleOnFor } = require('../services/modules');
const LT = require('../services/leaveTypes');
const { ymd } = require('../utils/datetime');

async function requireMember(req, res, businessId) {
  if (!businessId) { errorResponse(res, 'business_id_required', 400); return null; }
  const scope = await getUserScope(req.user.id, Number(businessId), req.user.role);
  if (!(scope.isMember || scope.isOwner || scope.isAdmin || scope.isPlatformAdmin)) {
    errorResponse(res, 'forbidden', 403); return null;
  }
  // 근태·휴가 기능이 꺼져 있으면 없는 API(404 — services/modules · docs/PAYROLL_DESIGN.md §2.2). 멤버십 확인 뒤라 남에게 켜짐 여부를 말하지 않는다.
  if (!(await moduleOnFor(businessId, 'attendance'))) { errorResponse(res, 'module_off', 404); return null; }
  return scope;
}
const isManager = (scope) => !!(scope.isOwner || scope.isAdmin || scope.isPlatformAdmin);
const AP = require('../services/approvers');
/** 결정 가능 여부 — {ok, code}. code: forbidden · self_decision_forbidden · not_designated_approver */
async function decideVerdict(req, scope, request, R = null) {
  if (!isManager(scope)) return { ok: false, code: 'forbidden' };
  const r = R || await AP.resolver(request.business_id, 'leave');
  const v = r.canDecide({ actorId: req.user.id, isPlatformAdmin: !!scope.isPlatformAdmin, applicantId: request.user_id });
  if (v.ok) return v;
  return { ok: false, code: v.code === 'self' ? 'self_decision_forbidden' : v.code };
}

function serializeRequest(r) {
  return {
    // category 는 한 릴리즈 호환(옛 번들) — 새 화면은 type 을 본다(docs/LEAVE_TYPES_DESIGN.md §5.3)
    id: r.id, user_id: r.user_id, leave_type: r.leave_type, leave_type_id: r.leave_type_id,
    type: LT.briefType(r.type), category: r.category || 'annual', unit: r.unit,
    start_date: ymd(r.start_date), end_date: ymd(r.end_date), half_kind: r.half_kind,
    hours: r.hours === null ? null : Number(r.hours),
    days_charged: Number(r.days_charged || 0),
    reason: r.reason, status: r.status,
    decided_by: r.decided_by, decided_at: r.decided_at, decide_note: r.decide_note,
    canceled_at: r.canceled_at,
    created_at: r.created_at,
  };
}

// ─── 부여 ───────────────────────────────────────────────────────
router.get('/grants', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    const targetUser = req.query.user_id ? Number(req.query.user_id) : req.user.id;
    if (targetUser !== req.user.id && !isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const where = { business_id: businessId, user_id: targetUser };
    if (req.query.year) where.year = Number(req.query.year);
    const { rows, count } = await LeaveGrant.findAndCountAll({
      where, order: [['year', 'DESC'], ['id', 'DESC']], limit, offset,
      include: [{ model: LeaveType, as: 'type', required: false }],
    });
    return paginatedResponse(res, rows.map((g) => ({
      id: g.id, user_id: g.user_id, year: g.year, leave_type_id: g.leave_type_id, type: LT.briefType(g.type),
      category: g.category || 'annual', days: Number(g.days),
      note: g.note, granted_by: g.granted_by, created_at: g.created_at,
    })), count, { limit, page, offset });
  } catch (err) { next(err); }
});

router.post('/grants', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.body.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    if (!isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const { user_id, year, days, note, category, leave_type_id } = req.body;
    if (!user_id || !year || days === undefined || days === null) return errorResponse(res, 'invalid_payload', 400);
    // ★ 종류는 이 워크스페이스의 **활성 유급** 종류만 — 모르는 값은 연차로 떨어뜨리지 않고 거절한다
    //   (memory feedback_unknown_state_silent_default). 옛 번들은 category 코드로 온다.
    let type;
    try {
      type = (leave_type_id !== undefined && leave_type_id !== null && leave_type_id !== '')
        ? await LT.resolveType(businessId, leave_type_id)
        : await LT.resolveByCode(businessId, category || 'annual');
    } catch (e) {
      if (e instanceof LT.LeaveTypeError) return errorResponse(res, e.code, e.status);
      throw e;
    }
    if (type.pay !== 'paid') return errorResponse(res, 'type_not_paid', 400);
    // 음수 허용 — 정정은 기존 row 를 고치는 게 아니라 반대 부호 row 를 얹는 것이다(원장식).
    const grant = await LeaveGrant.create({
      business_id: businessId, user_id: Number(user_id), year: Number(year),
      leave_type_id: type.id, category: LT.legacyCategoryOf(type),
      days: Number(days), note: (note || '').slice(0, 300) || null, granted_by: req.user.id,
    });
    // 부여도 «휴가 현황» 표가 따라오게 신호만(leave:updated — 신청 전이와 같은 사건 이름)
    try { req.app.get('io')?.to(`business:${businessId}`).emit('leave:updated', { grant_id: grant.id, user_id: grant.user_id }); } catch (e) { void e; }
    await writeAudit({
      user_id: req.user.id, business_id: businessId, action: 'leave.grant',
      entity_type: 'leave_grant', entity_id: grant.id, new_value: grant.toJSON(),
    }).catch(() => null);
    return successResponse(res, { id: grant.id, days: Number(grant.days), leave_type_id: type.id, type: LT.briefType(type), category: LT.legacyCategoryOf(type) }, null, 201);
  } catch (err) { next(err); }
});

// 부여 고치기·지우기 — 관리자만. 규칙(잔여가 승인 사용량 아래로 못 내려감)·감사는 leaveTransition 안.
// audit-exempt: 감사(leave.grant_update|grant_delete, 옛 값·새 값)는 services/leaveTransition 안에서 쓴다
router.patch('/grants/:id', authenticateToken, async (req, res, next) => {
  try {
    const g = await LeaveGrant.findByPk(Number(req.params.id), { attributes: ['id', 'business_id'] });
    if (!g) return errorResponse(res, 'not_found', 404);
    const scope = await requireMember(req, res, g.business_id);
    if (!scope) return;
    if (!isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const updated = await L.updateGrant({ grantId: g.id, businessId: g.business_id, actorUserId: req.user.id, patch: req.body || {} });
    return successResponse(res, { id: updated.id, days: Number(updated.days), note: updated.note, leave_type_id: updated.leave_type_id, year: updated.year });
  } catch (err) {
    if (err instanceof L.LeaveError) return errorResponse(res, err.code, err.status || 400);
    next(err);
  }
});

// audit-exempt: 감사(leave.grant_update|grant_delete, 옛 값·새 값)는 services/leaveTransition 안에서 쓴다
router.delete('/grants/:id', authenticateToken, async (req, res, next) => {
  try {
    const g = await LeaveGrant.findByPk(Number(req.params.id), { attributes: ['id', 'business_id'] });
    if (!g) return errorResponse(res, 'not_found', 404);
    const scope = await requireMember(req, res, g.business_id);
    if (!scope) return;
    if (!isManager(scope)) return errorResponse(res, 'forbidden', 403);
    await L.deleteGrant({ grantId: g.id, businessId: g.business_id, actorUserId: req.user.id });
    return successResponse(res, { deleted: true });
  } catch (err) {
    if (err instanceof L.LeaveError) return errorResponse(res, err.code, err.status || 400);
    next(err);
  }
});

// 팀 잔여 표 — 관리자만. 지금 멤버(owner·admin·member) 전원 × 종류별 부여·사용·남음.
router.get('/team-balances', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    if (!isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
    const { BusinessMember } = require('../models');
    const members = await BusinessMember.findAll({
      where: { business_id: businessId, removed_at: null, role: ['owner', 'admin', 'member'] },
      attributes: ['user_id'], limit: 500,
    });
    const ids = members.map((m) => m.user_id).filter(Boolean);
    return successResponse(res, { year, members: await L.getTeamBalances(businessId, ids, year) });
  } catch (err) { next(err); }
});

// ─── 잔여 ───────────────────────────────────────────────────────
router.get('/balance', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    const targetUser = req.query.user_id ? Number(req.query.user_id) : req.user.id;
    if (targetUser !== req.user.id && !isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
    // 종류 하나로 좁히기 — leave_type_id(새) · category(옛 번들). 남의 워크스페이스 종류 id 는 400.
    let typeId = null;
    try {
      if (req.query.leave_type_id) typeId = (await LT.resolveType(businessId, req.query.leave_type_id, { requireActive: false })).id;
      else if (req.query.category) typeId = (await LT.resolveByCode(businessId, req.query.category, { requireActive: false })).id;
    } catch (e) {
      if (e instanceof LT.LeaveTypeError) return errorResponse(res, e.code, e.status);
      throw e;
    }
    return successResponse(res, await L.getBalance(businessId, targetUser, year, typeId));
  } catch (err) { next(err); }
});

// ─── 차감일 미리보기 (#424) ────────────────────────────────────
// 신청 화면의 "이번 신청은 N일" 은 승인 때 박제될 값과 **같은 함수**(computeDaysCharged)로 센다.
//   화면이 달력 일수를 따로 세면 근무일 기준(주말·휴일 제외)으로 바뀐 순간 거짓 안내가 된다.
router.get('/preview', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    const unit = ['full_day', 'half_day', 'hours'].includes(req.query.unit) ? req.query.unit : 'full_day';
    const ok = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const start = req.query.start_date;
    const end = unit === 'full_day' ? (req.query.end_date || start) : start;
    if (!ok(start) || !ok(end) || end < start) return errorResponse(res, 'invalid_range', 400);
    const days = await L.computeDaysCharged({ unit, start_date: start, end_date: end, hours: Number(req.query.hours) || 0 }, businessId, req.user.id);
    return successResponse(res, { days });
  } catch (err) { next(err); }
});

// ─── 신청 ───────────────────────────────────────────────────────
router.get('/requests', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    const all = req.query.scope === 'all';
    if (all && !isManager(scope)) return errorResponse(res, 'forbidden', 403);
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const where = { business_id: businessId };
    if (!all) where.user_id = req.user.id;
    else if (req.query.user_id) where.user_id = Number(req.query.user_id);
    if (req.query.status) where.status = req.query.status;
    if (req.query.year) {
      const y = Number(req.query.year);
      where.start_date = { [Op.between]: [`${y}-01-01`, `${y}-12-31`] };
    }
    const { rows, count } = await LeaveRequest.findAndCountAll({
      where, order: [['start_date', 'DESC'], ['id', 'DESC']], limit, offset,
      include: [{ model: LeaveType, as: 'type', required: false }],
    });
    // 관리자 목록은 줄마다 can_decide — 결정 못 하는 줄에 버튼을 두지 않는다(눌러서 403 나는 버튼 금지).
    let out = rows.map(serializeRequest);
    if (all) {
      const R = await AP.resolver(businessId, 'leave');
      out = out.map((o) => ({ ...o, can_decide: R.canDecide({ actorId: req.user.id, isPlatformAdmin: !!scope.isPlatformAdmin, applicantId: o.user_id }).ok }));
    }
    return paginatedResponse(res, out, count, { limit, page, offset });
  } catch (err) { next(err); }
});

router.post('/requests', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.body.business_id);
    const scope = await requireMember(req, res, businessId);
    if (!scope) return;
    const request = await L.createRequest({
      businessId, userId: req.user.id, payload: req.body, actorUserId: req.user.id,
    });
    request.type = await LeaveType.findByPk(request.leave_type_id);
    return successResponse(res, serializeRequest(request), null, 201);
  } catch (err) {
    if (err instanceof L.LeaveError) return errorResponse(res, err.code, err.status || 400);
    next(err);
  }
});

// 승인·반려는 본문이 같지만 경로는 명시 등록한다(위 attendance.js 와 같은 이유 — 정적 검사·grep 가시성).
function decisionHandler(fn) {
  return async (req, res, next) => {
    try {
      const request = await LeaveRequest.findByPk(Number(req.params.id));
      if (!request) return errorResponse(res, 'not_found', 404);
      const scope = await requireMember(req, res, request.business_id);
      if (!scope) return;
      // 누가 결정하나 = services/approvers 한 곳(결재자 지정 · 2026-12-07 docs/APPROVERS_DESIGN.md).
      //   지정 없음 = 대표·관리자 누구나(옛 동작) · 본인 신청 자가승인은 대표만(혼자인 워크스페이스 — §4.2) · 지정 밖 관리자 403.
      const verdict = await decideVerdict(req, scope, request);
      if (!verdict.ok) return errorResponse(res, verdict.code, 403);
      const updated = await fn({ requestId: request.id, actorUserId: req.user.id, decideNote: req.body.decide_note });
      updated.type = await LeaveType.findByPk(updated.leave_type_id);
      return successResponse(res, serializeRequest(updated));
    } catch (err) {
      if (err instanceof L.LeaveError) return errorResponse(res, err.code, err.status || 400);
      next(err);
    }
  };
}
router.post('/requests/:id/approve', authenticateToken, decisionHandler(L.approve));
router.post('/requests/:id/reject', authenticateToken, decisionHandler(L.reject));

router.post('/requests/:id/cancel', authenticateToken, async (req, res, next) => {
  try {
    const request = await LeaveRequest.findByPk(Number(req.params.id));
    if (!request) return errorResponse(res, 'not_found', 404);
    const scope = await requireMember(req, res, request.business_id);
    if (!scope) return;
    // 남의 휴가 취소는 결정을 뒤집는 일 — 결재자 판정과 같은 술어(Fable 설계 «빠진 것 1»). 본인 취소는 옛 그대로.
    const mgr = request.user_id === req.user.id ? isManager(scope) : (await decideVerdict(req, scope, request)).ok;
    const updated = await L.cancel({ requestId: request.id, actorUserId: req.user.id, isManager: mgr });
    updated.type = await LeaveType.findByPk(updated.leave_type_id);
    return successResponse(res, serializeRequest(updated));
  } catch (err) {
    if (err instanceof L.LeaveError) return errorResponse(res, err.code, err.status || 400);
    next(err);
  }
});

module.exports = router;
