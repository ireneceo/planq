// 프로젝트에서 업무 가져오기 — routes/task_templates.js 맨 앞에 붙는다(주소 /api/task-templates/from-project…).
// GET    /from-project                    — 가져올 수 있는 프로젝트 목록(업무 0개 제외)
// GET    /from-project/:projectId         — 그 프로젝트 일정(템플릿 상세와 같은 모양 · 저장하지 않는다)
// POST   /from-project/:projectId/apply   — 저장 없이 바로 업무로 만든다(dry_run 미리보기)
// POST   /from-project/:projectId         — 템플릿으로 저장
//   Irene 2026-12-24: «템플릿 추가할 때 다른 프로젝트 일정 가져오기도 있으면 좋겠어. 저장 안한거라도 그냥 가져다 사용하게»
//   임시 템플릿 행을 만들지 않는다 — 목록·Cue 추천에 섞이고 지우는 일이 생긴다. 변환 결과를 메모리에서 바로 넣는다.
const express = require('express');
const router = express.Router();
const { Op, fn, col } = require('sequelize');
const { Project, Task, TaskTemplate, TaskTemplateItem, BusinessMember, User } = require('../models');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');
const { visibleProjectWhere, loadProjectOrForbidden } = require('../services/projectAccess');
const { buildTemplateFromProject, collectProjectItems, movableTaskWhere } = require('../services/templateFromProject');
const { applyItems, scheduleMissing } = require('../services/templateApply');

const YMD = /^\d{4}-\d{2}-\d{2}$/;

// 이 워크스페이스에서 내가 볼 수 있는 프로젝트(멤버 이상)만. 못 보는 것·다른 워크스페이스 것은 «없음» 으로 답한다.
//   isMember 는 해제된 멤버십을 뺀다(projectAccess 한 곳). 고객은 forbidden.
async function visibleProjects(req, businessId) {
  const { where, isMember } = await visibleProjectWhere(req.user.id, businessId, req.user.platform_role);
  return isMember ? where : null;
}
const findVisible = (where, id) => (Number.isInteger(id) && id > 0
  ? Project.findOne({ where: { [Op.and]: [where, { id }] } }) : null);

// 담당자 칸 — 원래 담당자를 안다. role_hint 자리에 이름(동명이인은 «이름 (#번호)»)을 넣고, 지금 맡을 수 있는 사람만 기본값으로 준다.
//   퇴사·해제된 사람, 대상 프로젝트에 없는 고객은 null(= 가져온 사람).
async function nameAssignees(items, businessId, targetProjectId) {
  const ids = [...new Set(items.map((it) => it.assignee_id).filter(Boolean).map(Number))];
  if (!ids.length) return { items, defaults: {} };
  const [members, users] = await Promise.all([
    BusinessMember.findAll({ where: { business_id: businessId, user_id: { [Op.in]: ids } }, attributes: ['user_id', 'name'] }),
    User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'name'] }),
  ]);
  const base = new Map(users.map((u) => [Number(u.id), u.name || `#${u.id}`]));
  for (const m of members) if (m.name) base.set(Number(m.user_id), m.name);
  const seen = {};
  for (const id of ids) { const n = base.get(id) || `#${id}`; seen[n] = (seen[n] || 0) + 1; }
  const labelOf = new Map(ids.map((id) => { const n = base.get(id) || `#${id}`; return [id, seen[n] > 1 ? `${n} (#${id})` : n]; }));
  const { assertAssignable } = require('../middleware/access_scope');
  const defaults = {};
  for (const id of ids) defaults[labelOf.get(id)] = (await assertAssignable(id, businessId, targetProjectId)).ok ? id : null;
  return { items: items.map((it) => ({ ...it, role_hint: it.assignee_id ? labelOf.get(Number(it.assignee_id)) : null })), defaults };
}

// 화면으로 나가는 항목 — 사람 번호·지정 멤버 명단은 싣지 않는다.
const publicItem = ({ assignee_id: _a, target_member_ids: _m, ...it }) => ({ id: it.order_index, ...it });

router.get('/from-project', authenticateToken, async (req, res, next) => {
  try {
    const wsScope = requestScope(req, req.query.business_id);
    if (wsScope.stale) return staleResponse(res, wsScope);
    const businessId = Number(wsScope.businessId);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    const visible = await visibleProjects(req, businessId);
    if (!visible) return errorResponse(res, 'forbidden — members only', 403);

    // 개수는 변환과 같은 조건(볼 수 있는 업무 · 회차 제외 · «나만 보기» 제외) — 목록 숫자와 가져온 수가 갈라지지 않게.
    const counts = await Task.findAll({
      where: { [Op.and]: [await movableTaskWhere(req.user.id, businessId), { project_id: { [Op.ne]: null }, vlevel: { [Op.ne]: 'L1' } }] },
      attributes: ['project_id', [fn('COUNT', col('Task.id')), 'n']],
      group: ['project_id'], raw: true,
    });
    const countOf = new Map(counts.map((r) => [Number(r.project_id), Number(r.n)]));
    const exclude = Number(req.query.exclude_project_id) || 0;
    const ids = [...countOf.keys()].filter((id) => id !== exclude);
    const and = [visible, { id: { [Op.in]: ids.length ? ids : [0] } }];
    const q = String(req.query.q || '').trim().slice(0, 100).replace(/[\\%_]/g, '\\$&');
    if (q) and.push({ [Op.or]: [{ name: { [Op.like]: `%${q}%` } }, { client_company: { [Op.like]: `%${q}%` } }] });
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const { rows, count } = await Project.findAndCountAll({
      where: { [Op.and]: and },
      attributes: ['id', 'name', 'status', 'color', 'client_company', 'created_at'],
      order: [['created_at', 'DESC'], ['id', 'DESC']], limit, offset,
    });
    return paginatedResponse(res, rows.map((p) => ({
      id: p.id, name: p.name, status: p.status, color: p.color || null, client_company: p.client_company || null, task_count: countOf.get(Number(p.id)),
    })), count, { limit, page, offset });
  } catch (err) { next(err); }
});

router.get('/from-project/:projectId', authenticateToken, async (req, res, next) => {
  try {
    const wsScope = requestScope(req, req.query.business_id);
    if (wsScope.stale) return staleResponse(res, wsScope);
    const businessId = Number(wsScope.businessId);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    const visible = await visibleProjects(req, businessId);
    if (!visible) return errorResponse(res, 'forbidden — members only', 403);
    const project = await findVisible(visible, Number(req.params.projectId));
    if (!project) return errorResponse(res, 'project_not_found', 404);

    const got = await collectProjectItems({ project, userId: req.user.id, excludeDone: req.query.exclude_done === 'true' });
    const head = { id: project.id, name: project.name, source: 'project' };
    // 옮길 것이 0개 — 오류가 아니라 빈 목록(«완료 업무 빼기» 를 켜면 흔하다)
    if (got.error) return successResponse(res, { ...head, items: [], workstreams: [], total_duration_days: 0, schedule_missing: false, undated: 0, private_skipped: 0, assignee_defaults: {} });
    // 대상 프로젝트의 고객도 담당일 수 있다 — 볼 수 있는 프로젝트일 때만 그 기준으로 본다.
    const target = await findVisible(visible, Number(req.query.target_project_id));
    const named = await nameAssignees(got.items, businessId, target ? target.id : null);
    return successResponse(res, {
      ...head,
      items: named.items.map(publicItem), workstreams: got.groups, total_duration_days: got.totalDur,
      schedule_missing: scheduleMissing(got.items), undated: got.undated, private_skipped: got.privateSkipped,
      assignee_defaults: named.defaults,
    });
  } catch (err) { next(err); }
});

// body: { business_id, project_id?, start_date, end_date?, exclude_done?, assignee_map?, dry_run? }
router.post('/from-project/:projectId/apply', authenticateToken, async (req, res, next) => {
  try {
    const { project_id, start_date, end_date, assignee_map, dry_run } = req.body;
    const businessId = Number(req.body.business_id);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    if (!YMD.test(String(start_date || ''))) return errorResponse(res, 'start_date required (YYYY-MM-DD)', 400);
    if (end_date && !YMD.test(String(end_date))) return errorResponse(res, 'invalid_end_date', 400);
    // 원본도 대상도 이 워크스페이스 것 + 내가 볼 수 있는 것
    const visible = await visibleProjects(req, businessId);
    if (!visible) return errorResponse(res, 'forbidden — members only', 403);
    const source = await findVisible(visible, Number(req.params.projectId));
    if (!source) return errorResponse(res, 'project_not_found', 404);
    const target = project_id ? await findVisible(visible, Number(project_id)) : null;
    if (project_id && !target) return errorResponse(res, 'project_not_found', 404);

    const got = await collectProjectItems({ project: source, userId: req.user.id, excludeDone: req.body.exclude_done === true });
    if (got.error) return errorResponse(res, got.error, 400);
    const targetId = target ? target.id : null;
    let items = got.items;
    let map = {};
    if (dry_run !== true) {
      const named = await nameAssignees(got.items, businessId, targetId);
      items = named.items;
      // 화면이 보낸 값이 이기고(비움 = 나), 안 보낸 이름은 원래 담당자. 목록에 없는 이름은 버린다.
      const sent = assignee_map && typeof assignee_map === 'object' ? assignee_map : {};
      for (const k of Object.keys(named.defaults)) map[k] = Object.prototype.hasOwnProperty.call(sent, k) ? sent[k] : named.defaults[k];
    }
    const result = await applyItems({
      workstreams: got.groups, items, businessId, projectId: targetId, startDate: start_date, endDate: end_date || null,
      dryRun: dry_run === true, assigneeMap: map, actorUserId: req.user.id,
    });
    if (result.dryRun) {
      return successResponse(res, { items: result.items, scaled: result.scaled, reason: result.reason, span_days: result.span_days, schedule_missing: result.schedule_missing });
    }

    const io = req.app.get('io');
    if (io) {
      for (const t of result.created) {
        require('../services/taskRoom').emitTask(io, 'task:new', { ...t.toJSON(), actor_user_id: req.user.id }, { businessId, projectId: targetId })
          .catch((e) => console.warn('[emitTask]', e.message));
      }
    }
    require('../services/auditService').logAudit(req, {
      action: 'task_template.apply_from_project', targetType: 'project', targetId: source.id, businessId,
      newValue: {
        source_project_id: source.id, project_id: targetId, start_date, end_date: end_date || null,
        scaled: !!result.scaled, exclude_done: req.body.exclude_done === true, task_count: result.created.length,
      },
    });
    return successResponse(res, {
      created: result.created.map((t) => t.toJSON()), count: result.created.length, source_project_id: source.id,
      workstreams_created: result.workstreamsCreated || 0, scaled: !!result.scaled, reason: result.reason || null,
    });
  } catch (err) {
    if (['end_before_start', 'invalid_end_date', 'invalid_assignee'].includes(err.message)) return errorResponse(res, err.message, 400);
    next(err);
  }
});

// ==========================================
// 기존 프로젝트 → 템플릿 저장 — body: { name, description?, category?, exclude_done? }
// 가장 이른 날짜 기준 offset 으로 변환 · 추진과제(그룹) 이름·순서도 옮긴다. exclude_done=true 면 완료·취소 업무는 뺀다.
// ==========================================
router.post('/from-project/:projectId', authenticateToken, async (req, res, next) => {
  try {
    const { name, description, category } = req.body;
    // 완료 가리기 — 화면 «완료 가리기»(ProjectTaskFilters)와 같은 술어: 완료·취소를 뺀다.
    const excludeDone = req.body.exclude_done === true;
    if (!name || !String(name).trim()) return errorResponse(res, 'name required', 400);

    // 그 프로젝트를 볼 수 있는 멤버만(고객은 읽기만) — 프로젝트 라우트와 같은 판정.
    const projectId = Number(req.params.projectId);
    if (!Number.isInteger(projectId) || projectId <= 0) return errorResponse(res, 'project_not_found', 404);
    const { project, role, error } = await loadProjectOrForbidden(projectId, req.user.id);
    if (error) return errorResponse(res, error.message, error.code);
    if (role === 'client') return errorResponse(res, 'forbidden', 403);

    const built = await buildTemplateFromProject({ project, userId: req.user.id, excludeDone, name, description, category });
    if (built.error) return errorResponse(res, built.error, 400);
    const { tpl, taskCount, groups, undatedSkipped, undated, privateSkipped } = built;

    const full = await TaskTemplate.findByPk(tpl.id, { include: [{ model: TaskTemplateItem, as: 'items' }] });
    require('../services/auditService').logAudit(req, {
      action: 'task_template.create_from_project',
      targetType: 'task_template',
      targetId: tpl.id,
      businessId: tpl.business_id,
      newValue: {
        name: tpl.name, source_project_id: project.id, task_count: taskCount,
        workstream_count: groups.length, undated, private_skipped: privateSkipped, exclude_done: excludeDone,
      },
    });
    const data = full.toJSON();
    data.undated_skipped = undatedSkipped;
    data.undated = undated;               // 날짜 없이 담긴 업무 수(적용 때 날짜 없이 만든다)
    data.private_skipped = privateSkipped; // «나만 보기» 라 빠진 업무 수
    return successResponse(res, data, 'saved_as_template', 201);
  } catch (err) { next(err); }
});

module.exports = router;
