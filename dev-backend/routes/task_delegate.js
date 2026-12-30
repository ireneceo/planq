// POST /api/tasks/:id/delegate { email, task_ids?, dry_run? } — 이메일만 적어 할 일을 맡긴다 (docs/FIRST_DAY_DESIGN.md §4)
//   이미 멤버 → 그냥 배정 · 이미 초대됨 → 그 초대에 걸어 둠(메일 다시 안 보냄) · 새 주소 → 초대 메일 + 걸어 둠(대표만 — 지금 초대 권한 그대로).
//   dry_run — 쓰지 않고 «어느 경우인가» 만 답한다. 화면은 새 주소일 때 받는 주소를 보이고 확인을 받는다.
const express = require('express');
const { Op } = require('sequelize');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserDaily } = require('../middleware/costGuard');
const { getUserScope, canAccessTask } = require('../middleware/access_scope');
const { Task, BusinessMember, User } = require('../models');
const A = require('../services/actions/task_actions');
const MI = require('../services/memberInvite');
const P = require('../services/taskPendingAssign');
const { isExpired } = require('../services/inviteExpiry');

const router = express.Router();
const limit = perUserDaily('task-delegate', { perMin: 20, perDay: 100, message: '초대 발송이 너무 잦습니다. 잠시 후 다시 시도하세요.' });

router.post('/:id/delegate', authenticateToken, ...limit, async (req, res, next) => { // audit-exempt: 감사는 createInvite(business_member.invite)·reassign(task.reassign)이 쓴다
  try {
    const ids = [...new Set([Number(req.params.id), ...(Array.isArray(req.body?.task_ids) ? req.body.task_ids.map(Number) : [])])];
    if (ids.some((n) => !Number.isInteger(n) || n <= 0)) return errorResponse(res, 'task_not_found', 404);
    if (ids.length > P.MAX_PER_INVITE) return errorResponse(res, 'too_many_tasks', 400);
    const first = await Task.findByPk(ids[0]);
    if (!first) return errorResponse(res, 'task_not_found', 404);
    const bizId = first.business_id;
    const scope = await getUserScope(req.user.id, bizId, req.user.platform_role);
    if (scope.isClient) return errorResponse(res, 'task_not_found', 404);
    const tasks = [];
    for (const id of ids) {
      const task = id === first.id ? first : await Task.findOne({ where: { id, business_id: bizId } });
      if (!task || !(await canAccessTask(req.user.id, task, scope))) return errorResponse(res, 'task_not_found', 404);
      if (A.deniedFields(['assignee_id'], await A.fieldContext(task, req.user.id, req.user.platform_role)).length) return errorResponse(res, 'forbidden', 403);
      if (['completed', 'canceled'].includes(task.status)) return errorResponse(res, 'task_closed', 400);
      tasks.push(task);
    }

    const chk = await MI.checkOne(bizId, req.body?.email);
    if (chk.status === 'invalid') return errorResponse(res, 'invalid_email', 400);
    // 다른 주소의 계정이 받은 초대도 invite_email 이 남는다 — 이미 합류한 행이면 «멤버» 다
    const row = chk.status === 'already_invited'
      ? await BusinessMember.findOne({ where: { business_id: bizId, invite_email: chk.email }, order: [['joined_at', 'DESC']] }) : null;
    const memberUserId = chk.status === 'already_member'
      ? (await User.findOne({ where: { email: chk.email }, attributes: ['id'] }))?.id
      : (row?.joined_at ? row.user_id : null);

    if (memberUserId) {
      if (req.body?.dry_run) return successResponse(res, { result: 'member' });
      for (const task of tasks) {
        const out = await A.reassign(task, { kind: 'user', userId: req.user.id, onBehalfOfUserId: null, platformRole: req.user.platform_role || null, req }, { assigneeId: memberUserId });
        if (!out.ok) return errorResponse(res, out.code, out.http || 400);
      }
      return successResponse(res, { result: 'assigned', user_id: memberUserId });
    }
    const addAll = (memberId) => P.add({ businessId: bizId, memberId, taskIds: tasks.map((t) => t.id), userId: req.user.id });
    if (row) {
      if (isExpired(row.invited_at)) return errorResponse(res, 'invite_expired', 409);
      if (req.body?.dry_run) return successResponse(res, { result: 'invited' });
      if (!(await addAll(row.id))) return errorResponse(res, 'too_many_tasks', 400);
      return successResponse(res, { result: 'waiting', email: chk.email });
    }

    // 새 주소 — 멤버가 한 명 늘어난다. 초대 문(POST …/members/invite)과 같은 사람만.
    const me = await BusinessMember.findOne({ where: { business_id: bizId, user_id: req.user.id, removed_at: null }, attributes: ['role'] });
    if (me?.role !== 'owner') return errorResponse(res, 'invite_owner_only', 403);
    const seats = await MI.seatsRemaining(bizId);
    if (seats.remaining < 1) {
      const planEngine = require('../services/plan');
      return res.status(422).json(planEngine.buildQuotaError(seats.quota || await planEngine.can(bizId, 'add_member'), bizId));
    }
    if (req.body?.dry_run) {
      const members = await BusinessMember.count({ where: { business_id: bizId, removed_at: null, joined_at: { [Op.ne]: null }, role: { [Op.ne]: 'ai' } } });
      return successResponse(res, { result: 'new', email: chk.email, members });
    }
    await MI.createInvite(req, bizId, { email: chk.email, existingUserId: chk.existingUserId, beforeMail: (created) => addAll(created.id) });
    return successResponse(res, { result: 'waiting', email: chk.email }, 'Invited', 201);
  } catch (e) { next(e); }
});

module.exports = router;
