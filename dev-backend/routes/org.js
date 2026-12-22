// Q조직 (Workspace Org) — D1. 부서/팀 + 멤버 소속 + 3단 대시보드 집계.
//   /api/org/:businessId/*
//   - 부서/팀 CRUD: owner/admin
//   - 멤버 배정: owner/admin
//   - overview(집계): scope 가드 (회사=owner/admin · 부서=owner/admin+부서원 · 개인=본인)
//   부서 = 표시·집계 단위 (권한 부여 축 아님). 멀티테넌트 business_id 강제.
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Department, Team, BusinessMember, User, Task } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { getUserScope, isMemberOrAbove } = require('../middleware/access_scope');
const { todayInTz, mondayOfDateStr, tzOffsetOf } = require('../utils/datetime');
const { logAudit, auditDiff } = require('../services/auditService');

const ACTIVE_STATUS = { [Op.notIn]: ['completed', 'canceled'] };

// 워크스페이스 접근 + scope 부착
async function loadScope(req, res) {
  const businessId = Number(req.params.businessId);
  if (!businessId) { errorResponse(res, 'invalid_business', 400); return null; }
  const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
  if (!isMemberOrAbove(scope) && !scope.isClient) { errorResponse(res, 'forbidden', 403); return null; }
  return { businessId, scope };
}
function canManage(scope) {
  return !!(scope.isOwner || scope.isAdmin || scope.isPlatformAdmin);
}
// raw 조회의 날짜 칸은 Date 로 온다 — String() 하면 «Thu Jan 01…» 이라 문자열 비교가 늘 거짓이었다
//   (사람별 지연이 합계 145건인데 전부 0 이던 원인, 2026-12-22).
const ymdOf = (v) => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const WEEKLY_BINS = 8;
const shiftDays = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

function broadcast(req, businessId) {
  const io = req.app.get('io');
  if (io) io.to(`business:${businessId}`).emit('org:updated', { businessId });
}

// ★ 2026-09-21 — 부서장·팀장을 정하면 그 사람은 **그 부서(·팀) 소속**이 된다. Irene: *"설정>조직에서 부서장이나 팀장
//   넣으면 자동으로 해당 멤버가 그 부서나 팀으로 들어가야 하는데 그렇지가 않아."*
//   여태 lead_user_id 만 적고 멤버의 department_id 는 그대로라, 부서장이 «미배정» 또는 남의 부서원으로 보였다.
//   또 lead_user_id 가 이 워크스페이스 멤버인지 **확인하지 않았다**(남의 사용자 id 를 넣으면 그 이름이 부서
//   목록에 실렸다). 두 라우트(생성·수정)가 이 한 함수를 지난다.
async function resolveLead(businessId, leadUserId) {
  if (leadUserId === null || leadUserId === '' || leadUserId === undefined) return { ok: true, bm: null };
  const bm = await BusinessMember.findOne({ where: { business_id: businessId, user_id: Number(leadUserId), removed_at: null } });
  if (!bm) return { ok: false };
  return { ok: true, bm };
}
async function placeLeadInDepartment(bm, deptId) {
  if (!bm || bm.department_id === deptId) return;
  // 팀은 부서 하위다 — 다른 부서의 팀에 걸려 있으면 떼어 낸다(팀만 남으면 소속이 모순된다)
  await bm.update({ department_id: deptId, team_id: null });
}
// 팀장 — 그 팀과 **팀의 부서**로 함께 옮긴다(팀은 부서 하위라 부서만 다르면 소속이 모순된다).
async function placeLeadInTeam(bm, team) {
  if (!bm || (bm.team_id === team.id && bm.department_id === team.department_id)) return;
  await bm.update({ department_id: team.department_id, team_id: team.id });
}

// ─── 부서 목록 (전 멤버) ───
router.get('/:businessId/departments', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    const depts = await Department.findAll({
      where: { business_id: ctx.businessId },
      include: [
        { model: Team, as: 'teams', attributes: ['id', 'name', 'name_en', 'sort_order', 'lead_user_id'] },
        { model: User, as: 'lead', attributes: ['id', 'name'] },
      ],
      order: [['sort_order', 'ASC'], ['id', 'ASC']],
    });
    // 멤버수 (부서별)
    const counts = await BusinessMember.findAll({
      where: { business_id: ctx.businessId, removed_at: null, department_id: { [Op.ne]: null } },
      attributes: ['department_id', [require('sequelize').fn('COUNT', '*'), 'cnt']],
      group: ['department_id'], raw: true,
    });
    const cntMap = new Map(counts.map((c) => [c.department_id, Number(c.cnt)]));
    const data = depts.map((d) => {
      const j = d.toJSON();
      j.member_count = cntMap.get(d.id) || 0;
      j.teams = (j.teams || []).sort((a, b) => a.sort_order - b.sort_order);
      return j;
    });
    return successResponse(res, data);
  } catch (err) { next(err); }
});

// ─── 부서 CRUD (owner/admin) ───
router.post('/:businessId/departments', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const { name, name_en, color, lead_user_id, sort_order } = req.body || {};
    if (!name || !String(name).trim()) return errorResponse(res, 'name_required', 400);
    const lead = await resolveLead(ctx.businessId, lead_user_id);
    if (!lead.ok) return errorResponse(res, 'invalid_lead', 400);
    const dept = await Department.create({
      business_id: ctx.businessId, name: String(name).trim(),
      name_en: name_en ? String(name_en).trim() : null,
      color: color || null, lead_user_id: lead.bm ? lead.bm.user_id : null,
      sort_order: Number(sort_order) || 0,
    });
    await placeLeadInDepartment(lead.bm, dept.id);
    broadcast(req, ctx.businessId);
    logAudit(req, { action: 'org.department_create', targetType: 'department', targetId: dept.id, businessId: ctx.businessId, newValue: { name: dept.name, lead_user_id: dept.lead_user_id } });
    return successResponse(res, dept, '생성됨', 201);
  } catch (err) { next(err); }
});

router.put('/:businessId/departments/:id', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const dept = await Department.findOne({ where: { id: req.params.id, business_id: ctx.businessId } });
    if (!dept) return errorResponse(res, 'not_found', 404);
    const patch = {};
    for (const f of ['name', 'name_en', 'color', 'sort_order']) {
      if (req.body[f] !== undefined) patch[f] = req.body[f];
    }
    let lead = { ok: true, bm: null };
    if (req.body.lead_user_id !== undefined) {
      lead = await resolveLead(ctx.businessId, req.body.lead_user_id);
      if (!lead.ok) return errorResponse(res, 'invalid_lead', 400);
      patch.lead_user_id = lead.bm ? lead.bm.user_id : null;
    }
    const deptBefore = dept.get({ plain: true, clone: true });
    await dept.update(patch);
    await placeLeadInDepartment(lead.bm, dept.id);
    broadcast(req, ctx.businessId);
    const deptDiff = auditDiff(deptBefore, dept.get({ plain: true }), Object.keys(patch));
    if (deptDiff) logAudit(req, { action: 'org.department_update', targetType: 'department', targetId: dept.id, businessId: ctx.businessId, ...deptDiff });
    return successResponse(res, dept);
  } catch (err) { next(err); }
});

router.delete('/:businessId/departments/:id', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const dept = await Department.findOne({ where: { id: req.params.id, business_id: ctx.businessId } });
    if (!dept) return errorResponse(res, 'not_found', 404);
    // 소속 멤버 detach + 팀 삭제 (멤버 team_id 도 detach)
    await BusinessMember.update({ department_id: null, team_id: null }, { where: { business_id: ctx.businessId, department_id: dept.id } });
    await Team.destroy({ where: { business_id: ctx.businessId, department_id: dept.id } });
    await dept.destroy();
    broadcast(req, ctx.businessId);
    logAudit(req, { action: 'org.department_delete', targetType: 'department', targetId: dept.id, businessId: ctx.businessId, oldValue: { name: dept.name, lead_user_id: dept.lead_user_id } });
    return successResponse(res, { id: dept.id }, '삭제됨');
  } catch (err) { next(err); }
});

// ─── 팀 CRUD (owner/admin) ───
router.post('/:businessId/teams', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const { department_id, name, name_en, sort_order, lead_user_id } = req.body || {};
    if (!name || !String(name).trim()) return errorResponse(res, 'name_required', 400);
    const dept = await Department.findOne({ where: { id: department_id, business_id: ctx.businessId } });
    if (!dept) return errorResponse(res, 'invalid_department', 400);
    const lead = await resolveLead(ctx.businessId, lead_user_id);
    if (!lead.ok) return errorResponse(res, 'invalid_lead', 400);
    const team = await Team.create({
      business_id: ctx.businessId, department_id: dept.id,
      name: String(name).trim(), name_en: name_en ? String(name_en).trim() : null,
      lead_user_id: lead.bm ? lead.bm.user_id : null,
      sort_order: Number(sort_order) || 0,
    });
    await placeLeadInTeam(lead.bm, team);
    broadcast(req, ctx.businessId);
    logAudit(req, { action: 'org.team_create', targetType: 'team', targetId: team.id, businessId: ctx.businessId, newValue: { name: team.name, department_id: team.department_id, lead_user_id: team.lead_user_id } });
    return successResponse(res, team, '생성됨', 201);
  } catch (err) { next(err); }
});

router.put('/:businessId/teams/:id', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const team = await Team.findOne({ where: { id: req.params.id, business_id: ctx.businessId } });
    if (!team) return errorResponse(res, 'not_found', 404);
    const patch = {};
    for (const f of ['name', 'name_en', 'sort_order']) if (req.body[f] !== undefined) patch[f] = req.body[f];
    let lead = { ok: true, bm: null };
    if (req.body.lead_user_id !== undefined) {
      lead = await resolveLead(ctx.businessId, req.body.lead_user_id);
      if (!lead.ok) return errorResponse(res, 'invalid_lead', 400);
      patch.lead_user_id = lead.bm ? lead.bm.user_id : null;
    }
    const teamBefore = team.get({ plain: true, clone: true });
    await team.update(patch);
    await placeLeadInTeam(lead.bm, team);
    broadcast(req, ctx.businessId);
    const teamDiff = auditDiff(teamBefore, team.get({ plain: true }), Object.keys(patch));
    if (teamDiff) logAudit(req, { action: 'org.team_update', targetType: 'team', targetId: team.id, businessId: ctx.businessId, ...teamDiff });
    return successResponse(res, team);
  } catch (err) { next(err); }
});

router.delete('/:businessId/teams/:id', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const team = await Team.findOne({ where: { id: req.params.id, business_id: ctx.businessId } });
    if (!team) return errorResponse(res, 'not_found', 404);
    await BusinessMember.update({ team_id: null }, { where: { business_id: ctx.businessId, team_id: team.id } });
    await team.destroy();
    broadcast(req, ctx.businessId);
    logAudit(req, { action: 'org.team_delete', targetType: 'team', targetId: team.id, businessId: ctx.businessId, oldValue: { name: team.name, department_id: team.department_id } });
    return successResponse(res, { id: team.id }, '삭제됨');
  } catch (err) { next(err); }
});

// ─── 멤버 배정 (owner/admin) — 부서/팀/직책 ───
router.put('/:businessId/members/:userId/assignment', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    if (!canManage(ctx.scope)) return errorResponse(res, 'forbidden', 403);
    const bm = await BusinessMember.findOne({ where: { business_id: ctx.businessId, user_id: req.params.userId, removed_at: null } });
    if (!bm) return errorResponse(res, 'member_not_found', 404);
    const { department_id, team_id, job_title } = req.body || {};
    const patch = {};
    if (department_id !== undefined) {
      if (department_id === null) { patch.department_id = null; patch.team_id = null; }
      else {
        const dept = await Department.findOne({ where: { id: department_id, business_id: ctx.businessId } });
        if (!dept) return errorResponse(res, 'invalid_department', 400);
        patch.department_id = dept.id;
      }
    }
    if (team_id !== undefined) {
      if (team_id === null) patch.team_id = null;
      else {
        const targetDept = patch.department_id !== undefined ? patch.department_id : bm.department_id;
        const team = await Team.findOne({ where: { id: team_id, business_id: ctx.businessId } });
        if (!team || team.department_id !== targetDept) return errorResponse(res, 'invalid_team', 400); // 팀은 배정 부서 하위만
        patch.team_id = team.id;
      }
    }
    if (job_title !== undefined) patch.job_title = job_title ? String(job_title).slice(0, 100) : null;
    const bmBefore = bm.get({ plain: true, clone: true });
    await bm.update(patch);
    broadcast(req, ctx.businessId);
    const bmDiff = auditDiff(bmBefore, bm.get({ plain: true }), Object.keys(patch));
    if (bmDiff) logAudit(req, { action: 'org.member_assign', targetType: 'business_member', targetId: bm.id, businessId: ctx.businessId, ...bmDiff, newValue: { user_id: bm.user_id, ...bmDiff.newValue } });
    return successResponse(res, { user_id: bm.user_id, department_id: bm.department_id, team_id: bm.team_id, job_title: bm.job_title });
  } catch (err) { next(err); }
});

// ─── 3단 대시보드 집계 ───
//   scope=company (owner/admin) | department&department_id (owner/admin 또는 해당 부서원) | personal (본인)
router.get('/:businessId/overview', authenticateToken, async (req, res, next) => {
  try {
    const ctx = await loadScope(req, res); if (!ctx) return;
    const { businessId, scope } = ctx;
    const reqScope = req.query.scope === 'company' || req.query.scope === 'department' ? req.query.scope : 'personal';
    const deptId = req.query.department_id ? Number(req.query.department_id) : null;

    // 접근 가드
    if (reqScope === 'company' && !canManage(scope)) return errorResponse(res, 'forbidden', 403);
    // 내 멤버십 (부서 판정)
    const myBm = await BusinessMember.findOne({ where: { business_id: businessId, user_id: req.user.id, removed_at: null }, attributes: ['department_id'] });
    if (reqScope === 'department') {
      if (!deptId) return errorResponse(res, 'department_id_required', 400);
      const allowed = canManage(scope) || (myBm && myBm.department_id === deptId);
      if (!allowed) return errorResponse(res, 'forbidden', 403);
    }

    // tz 경계
    const biz = await require('../models').Business.findByPk(businessId, { attributes: ['timezone'] });
    const tz = biz?.timezone || 'Asia/Seoul';
    const todayStr = todayInTz(tz);
    const weekStartStr = mondayOfDateStr(todayStr);

    // 대상 멤버 set
    const memberWhere = { business_id: businessId, removed_at: null };
    if (reqScope === 'department') memberWhere.department_id = deptId;
    if (reqScope === 'personal') memberWhere.user_id = req.user.id;
    const members = await BusinessMember.findAll({
      where: memberWhere,
      attributes: ['user_id', 'name', 'role', 'department_id', 'team_id', 'job_title', 'default_card_id'],
      include: [{ model: User, as: 'user', attributes: ['id', 'name'] }],
    });
    const memberIds = members.map((m) => m.user_id).filter(Boolean);

    // 업무 집계 (assignee 기준)
    const taskWhere = { business_id: businessId };
    if (memberIds.length > 0) taskWhere.assignee_id = { [Op.in]: memberIds };
    else taskWhere.assignee_id = { [Op.in]: [-1] };

    // 주간 완료 8칸(대시보드 그래프) — 경계는 아래 doneThisWeek 와 같은 식(워크스페이스 시간대 월요일 0시),
    //   마지막 칸은 위쪽 경계가 없다 → weekly[7].done === doneThisWeek. docs/DASHBOARD_ROLE_CHARTS_DESIGN.md
    const weekStarts = Array.from({ length: WEEKLY_BINS }, (_, k) => shiftDays(weekStartStr, (k - (WEEKLY_BINS - 1)) * 7));
    // 시차는 그 주의 값으로 — 서머타임이 있는 시간대에서 지난 주 경계가 1시간 어긋나지 않게
    const weekBounds = weekStarts.map((d) => new Date(`${d}T00:00:00${tzOffsetOf(tz, new Date(`${d}T12:00:00Z`))}`));

    const [activeTasks, doneThisWeek, overdue, allForBreakdown, doneRows] = await Promise.all([
      Task.count({ where: { ...taskWhere, status: ACTIVE_STATUS } }),
      // «이번 주 완료» = 완료 시각(completed_at)이 워크스페이스 시간대 월요일 0시 이후. 옛 updated_at·+09:00 고정은
      //   지난주 완료 업무에 댓글만 달아도 세고 다른 시간대를 무시했다(2026-12-15 Fable 설계 확정).
      Task.count({ where: { ...taskWhere, status: 'completed', completed_at: { [Op.gte]: weekBounds[WEEKLY_BINS - 1] } } }),
      Task.count({ where: { ...taskWhere, status: ACTIVE_STATUS, due_date: { [Op.lt]: todayStr } } }),
      Task.findAll({ where: taskWhere, attributes: ['assignee_id', 'status', 'due_date'], raw: true }),
      Task.findAll({ where: { ...taskWhere, status: 'completed', completed_at: { [Op.gte]: weekBounds[0] } }, attributes: ['completed_at'], raw: true }),
    ]);
    const weekly = weekStarts.map((d) => ({ week_start: d, done: 0 }));
    for (const r of doneRows) {
      const at = new Date(r.completed_at).getTime();
      let k = WEEKLY_BINS - 1;
      while (k > 0 && at < weekBounds[k].getTime()) k -= 1;
      weekly[k].done += 1;
    }

    // 멤버별 breakdown
    const byMember = members.map((m) => {
      const mine = allForBreakdown.filter((t) => t.assignee_id === m.user_id);
      const active = mine.filter((t) => !['completed', 'canceled'].includes(t.status)).length;
      const od = mine.filter((t) => !['completed', 'canceled'].includes(t.status) && t.due_date && ymdOf(t.due_date) < todayStr).length;
      // has_card — 이 워크스페이스 기본 명함이 있나(조직도 [명함] 버튼을 그릴지 · 내용은 /members/:id/card 가 준다. docs/NAME_CARD_V2_DESIGN.md 결정 3)
      return { user_id: m.user_id, name: m.name || m.user?.name || '—', department_id: m.department_id, team_id: m.team_id, job_title: m.job_title, has_card: !!m.default_card_id, is_ai: m.role === 'ai', active, overdue: od };
    });

    // 부서별 breakdown (company scope 에서만)
    let byDepartment = [];
    if (reqScope === 'company') {
      const depts = await Department.findAll({ where: { business_id: businessId }, attributes: ['id', 'name', 'color'], order: [['sort_order', 'ASC']] });
      const allMembers = await BusinessMember.findAll({ where: { business_id: businessId, removed_at: null }, attributes: ['user_id', 'department_id'] });
      const deptOfUser = new Map(allMembers.map((m) => [m.user_id, m.department_id]));
      byDepartment = depts.map((d) => {
        const duids = allMembers.filter((m) => m.department_id === d.id).map((m) => m.user_id);
        const dtasks = allForBreakdown.filter((t) => duids.includes(t.assignee_id));
        return {
          id: d.id, name: d.name, color: d.color,
          member_count: duids.length,
          active: dtasks.filter((t) => !['completed', 'canceled'].includes(t.status)).length,
        };
      });
      // 미배정
      const unassigned = allMembers.filter((m) => !m.department_id).map((m) => m.user_id);
      if (unassigned.length > 0) {
        const utasks = allForBreakdown.filter((t) => unassigned.includes(t.assignee_id));
        byDepartment.push({ id: null, name: null, color: null, member_count: unassigned.length, active: utasks.filter((t) => !['completed', 'canceled'].includes(t.status)).length });
      }
      void deptOfUser;
    }

    return successResponse(res, {
      scope: reqScope, department_id: deptId,
      // 사람 수 — Cue(role 'ai')는 세지 않는다. 업무 합계에는 Cue 담당분도 들어간다(회사 업무다).
      members: members.filter((m) => m.role !== 'ai').length, activeTasks, doneThisWeek, overdue, weekly,
      byMember, byDepartment,
    });
  } catch (err) { next(err); }
});

module.exports = router;
