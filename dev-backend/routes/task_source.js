// 업무의 «받은 원문» 지우기 (docs/FIRST_DAY_DESIGN.md §5) — 읽기는 업무 상세 응답(services/taskSource) 하나.
const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { logAudit } = require('../services/auditService');
const { getUserScope, canAccessTask } = require('../middleware/access_scope');
const { Task, TaskSource } = require('../models');
const { canDelete } = require('../services/taskSource');

const router = express.Router();

router.delete('/:id/source', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(Number(req.params.id) || 0);
    const scope = task ? await getUserScope(req.user.id, task.business_id, req.user.platform_role) : null;
    // 볼 수 없으면 없는 것과 같다 · 고객에게는 원문이 있다는 것도 말하지 않는다
    if (!task || scope.isClient || !(await canAccessTask(req.user.id, task, scope))) return errorResponse(res, 'task_not_found', 404);
    if (!canDelete(req.user.id, task, scope)) return errorResponse(res, 'forbidden', 403);
    const n = await TaskSource.destroy({ where: { task_id: task.id, business_id: task.business_id } });
    // 감사에는 지웠다는 사실만 — 지운 글을 다른 표에 남기지 않는다
    if (n) logAudit(req, { action: 'task.source_delete', targetType: 'task', targetId: task.id, businessId: task.business_id });
    return successResponse(res, { deleted: n > 0 });
  } catch (e) { next(e); }
});

module.exports = router;
