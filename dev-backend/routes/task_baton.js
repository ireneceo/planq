// 이어지는 업무(바통) 주소 — docs/TASK_BATON_DESIGN.md §6-8 (2026-12-19)
//   GET    /api/tasks/:id/baton                       흐름 줄(앞·다음 사슬)
//   GET    /api/tasks/:id/baton/candidates?side=&q=   연결 고르기 후보(같은 프로젝트 먼저 · 걸 수 없는 것은 이유)
//   POST   /api/tasks/:id/baton  { prev_task_id } | { next_task_id }   걸기
//   DELETE /api/tasks/:id/baton/:otherId?side=prev|next                풀기
//   GET    /api/tasks/baton/slips?project_id=         프로젝트의 «순서 어긋남» 모아 보기(까닭 + 단추)
//   POST   /api/tasks/:id/baton/fix  { action:'revert'|'postpone'|'nudge', start_date?, prev_task_id? }   어긋남 풀기
//   판정은 services/taskBaton 한 곳(걸기·풀기 = links.js — AI 도구도 같은 함수). 고객·게스트는 쓰지 않는다.
//   ★ 마운트는 /api/tasks 의 routes/tasks.js 보다 앞(server.js) — 꼬리가 고유(/:id/baton…)라 다른 라우트와 겹치지 않는다.
const express = require('express');
const { Op } = require('sequelize');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { Task, Project, User, TaskBatonLink } = require('../models');
const { getUserScope, canAccessTask, taskListWhere } = require('../middleware/access_scope');
const links = require('../services/taskBaton/links');
const { flowOf, attachBatonStates } = require('../services/taskBaton/state');

const router = express.Router();

/** 업무 + 보는 사람 판정. 고객·게스트·못 보는 업무 → null(404). */
async function loadForStaff(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return { err: ['invalid_task_id', 400] };
  const task = await Task.findByPk(id);
  if (!task) return { err: ['not_found', 404] };
  const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
  if (scope.isClient || (!scope.isOwner && !scope.isAdmin && !scope.isMember && !scope.isPlatformAdmin)) return { err: ['not_found', 404] };
  if (!(await canAccessTask(req.user.id, task, scope))) return { err: ['not_found', 404] };
  return { task, scope };
}

const actorOf = (req) => ({ userId: req.user.id, platformRole: req.user.platform_role, via: 'screen' });

const fix = require('../services/taskBaton/fix');

router.get('/baton/slips', authenticateToken, async (req, res, next) => {
  try {
    const project = await Project.findByPk(Number(req.query.project_id) || 0, { attributes: ['id', 'business_id'] });
    if (!project) return errorResponse(res, 'not_found', 404);
    const scope = await getUserScope(req.user.id, project.business_id, req.user.platform_role);
    if (scope.isClient || (!scope.isOwner && !scope.isAdmin && !scope.isMember && !scope.isPlatformAdmin)) return errorResponse(res, 'not_found', 404);
    return successResponse(res, await fix.listProjectSlips({
      businessId: project.business_id, projectId: project.id, scope, viewer: { userId: req.user.id, platformRole: req.user.platform_role },
    }));
  } catch (e) { next(e); }
});

// audit-exempt: 되돌리기·미루기의 감사는 행동 계층(task_status_actions · task_actions.updateSchedule)이, 부탁은 알림 기록이 남긴다
router.post('/:id/baton/fix', authenticateToken, async (req, res, next) => {
  try {
    const { task, err } = await loadForStaff(req);
    if (err) return errorResponse(res, err[0], err[1]);
    const { assertMenuWrite } = require('../services/actions/_subject');
    const menu = await assertMenuWrite(req.user.id, task.business_id, 'qtask', req.user.platform_role);
    if (!menu.ok) return errorResponse(res, menu.code, menu.http);
    const actor = { kind: 'user', ...actorOf(req), req };
    const b = req.body || {};
    const r = b.action === 'revert' ? await fix.revertStart(task, actor)
      : b.action === 'postpone' ? await fix.postpone(task, actor, { startDate: b.start_date })
        : b.action === 'nudge' ? await fix.nudge(task, b.prev_task_id, actor)
          : { ok: false, error: 'invalid_action', status: 400 };
    if (!r.ok) return errorResponse(res, r.error, r.status || 400);
    return successResponse(res, r.data);
  } catch (e) { next(e); }
});

router.get('/:id/baton', authenticateToken, async (req, res, next) => {
  try {
    const { task, err } = await loadForStaff(req);
    if (err) return errorResponse(res, err[0], err[1]);
    const flow = await flowOf(task.id, { userId: req.user.id, platformRole: req.user.platform_role });
    const { canChangeStatus } = require('../services/actions/task_actions');
    const canEdit = await canChangeStatus(task, actorOf(req));
    // 알림에서 들어온 배너(?baton_from=) — 그 앞 업무가 정말 이 업무의 앞이고 볼 수 있을 때만 싣는다.
    let from = null;
    const fromId = Number(req.query.from || 0);
    if (fromId) {
      const isPrev = await TaskBatonLink.findOne({ where: { prev_task_id: fromId, next_task_id: task.id }, attributes: ['id'] });
      const prev = isPrev ? await Task.findByPk(fromId, { include: [{ model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false }] }) : null;
      if (prev && (await canAccessTask(req.user.id, prev))) {
        const json = prev.toJSON();
        await require('../services/displayName').applyMemberDisplayName([json], prev.business_id, ['assignee']);
        from = { id: prev.id, title: prev.title, status: prev.status, done: ['done_feedback', 'completed'].includes(prev.status), assignee_name: json.assignee ? json.assignee.name : null };
      }
    }
    return successResponse(res, { ...flow, can_edit: canEdit, from, slip: await fix.slipOf(task, { userId: req.user.id, platformRole: req.user.platform_role }) });
  } catch (e) { next(e); }
});

router.get('/:id/baton/candidates', authenticateToken, async (req, res, next) => {
  try {
    const { task, scope, err } = await loadForStaff(req);
    if (err) return errorResponse(res, err[0], err[1]);
    const side = req.query.side === 'prev' ? 'prev' : 'next';
    const q = String(req.query.q || '').normalize('NFC').trim().slice(0, 100);
    const where = await taskListWhere(req.user.id, task.business_id, scope);
    if (!where) return successResponse(res, []);
    where[Op.and] = [...(where[Op.and] || []), { id: { [Op.ne]: task.id } }, { status: { [Op.ne]: 'canceled' } }];
    if (q) {
      const M = require('../services/searchScope').makeMatcher(q);
      const { sequelize } = require('../config/database');
      where[Op.and].push({ [Op.or]: [
        sequelize.literal(`\`Task\`.\`title\` LIKE ${sequelize.escape(`%${M.qEsc}%`)}`),
        ...(M.qSquashed ? [sequelize.literal(`REPLACE(\`Task\`.\`title\`, ' ', '') LIKE ${sequelize.escape(`%${M.qSquashed}%`)}`)] : []),
      ] });
    } else if (task.project_id) {
      where[Op.and].push({ project_id: task.project_id });
    } else if (side === 'next') {
      // 프로젝트 없는 업무 — 다음으로 걸 것은 아직 안 끝난 것만(앞으로 걸 것은 끝난 것도 된다)
      where[Op.and].push({ status: { [Op.notIn]: ['completed', 'done_feedback'] } });
    }
    const rows = await Task.findAll({
      where,
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
      ],
      attributes: ['id', 'title', 'status', 'project_id', 'start_date', 'due_date', 'assignee_id', 'business_id'],
      order: (!q && task.project_id) ? [['start_date', 'ASC'], ['due_date', 'ASC'], ['id', 'ASC']] : [['updated_at', 'DESC']],
      limit: 40,
    });
    const list = rows.map((r) => r.toJSON());
    await require('../services/displayName').applyMemberDisplayName(list, task.business_id, ['assignee']);
    // 걸 수 없는 이유 — 이미 이어짐 · 순환(가→나→가). 순환은 한 번의 탐색으로 가린다:
    //   다음으로 걸 때 = 이 업무의 «앞쪽 조상» 은 안 됨 / 앞으로 걸 때 = 이 업무의 «뒤쪽 자손» 은 안 됨.
    const existing = await TaskBatonLink.findAll({
      where: side === 'next' ? { prev_task_id: task.id } : { next_task_id: task.id }, attributes: ['prev_task_id', 'next_task_id'], raw: true,
    });
    const already = new Set(existing.map((l) => (side === 'next' ? l.next_task_id : l.prev_task_id)));
    const blockedSet = new Set();
    let frontier = [task.id];
    const seen = new Set(frontier);
    while (frontier.length && seen.size < 500) {
      const rs = await TaskBatonLink.findAll({
        where: side === 'next' ? { next_task_id: { [Op.in]: frontier } } : { prev_task_id: { [Op.in]: frontier } },
        attributes: ['prev_task_id', 'next_task_id'], raw: true,
      });
      frontier = [];
      for (const r of rs) {
        const o = side === 'next' ? r.prev_task_id : r.next_task_id;
        if (!seen.has(o)) { seen.add(o); blockedSet.add(o); frontier.push(o); }
      }
    }
    const out = list.map((t) => ({
      id: t.id, title: t.title, status: t.status, project_id: t.project_id, project_name: t.Project ? t.Project.name : null,
      start_date: t.start_date, due_date: t.due_date,
      assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name } : null,
      same_project: !!(task.project_id && t.project_id === task.project_id),
      blocked: already.has(t.id) ? 'already' : blockedSet.has(t.id) ? 'cycle'
        : (side === 'next' && ['completed', 'done_feedback'].includes(t.status)) ? 'done' : null,
    }));
    out.sort((a, b) => Number(b.same_project) - Number(a.same_project));
    return successResponse(res, out);
  } catch (e) { next(e); }
});

// audit-exempt: 감사는 services/taskBaton/links.js 가 task.baton_link/unlink 로 쓴다(화면·AI 도구 한 곳)
router.post('/:id/baton', authenticateToken, async (req, res, next) => {
  try {
    const { task, err } = await loadForStaff(req);
    if (err) return errorResponse(res, err[0], err[1]);
    const body = req.body || {};
    const hasPrev = body.prev_task_id !== undefined && body.prev_task_id !== null;
    const hasNext = body.next_task_id !== undefined && body.next_task_id !== null;
    if (hasPrev === hasNext) return errorResponse(res, 'prev_or_next_required', 400);
    const pair = hasPrev ? { prevId: body.prev_task_id, nextId: task.id } : { prevId: task.id, nextId: body.next_task_id };
    const r = await links.link({ businessId: task.business_id, ...pair, actor: actorOf(req) });
    if (!r.ok) return errorResponse(res, r.error, r.status || 400);
    const [n] = await attachBatonStates([{ id: r.next.id, status: r.next.status, start_date: r.next.start_date, due_date: r.next.due_date, business_id: r.next.business_id }], { businessId: task.business_id });
    return successResponse(res, { linked: true, already: r.already, prev_task_id: r.prev.id, next_task_id: r.next.id, next_baton_state: n.baton_state });
  } catch (e) { next(e); }
});

// audit-exempt: 감사는 services/taskBaton/links.js 가 task.baton_link/unlink 로 쓴다(화면·AI 도구 한 곳)
router.delete('/:id/baton/:otherId', authenticateToken, async (req, res, next) => {
  try {
    const { task, err } = await loadForStaff(req);
    if (err) return errorResponse(res, err[0], err[1]);
    const side = req.query.side === 'prev' ? 'prev' : req.query.side === 'next' ? 'next' : null;
    if (!side) return errorResponse(res, 'side_required', 400);
    const other = Number(req.params.otherId);
    const pair = side === 'prev' ? { prevId: other, nextId: task.id } : { prevId: task.id, nextId: other };
    const r = await links.unlink({ businessId: task.business_id, ...pair, actor: actorOf(req) });
    if (!r.ok) return errorResponse(res, r.error, r.status || 400);
    return successResponse(res, { removed: r.removed });
  } catch (e) { next(e); }
});

module.exports = router;
