// AI 에이전트 — change_task_status (MEDIUM · 2026-12-22 · docs/TASK_BATON_DESIGN.md §12-4)
//   시작 전·진행 중·대기만. 판정·저장·알림은 화면 단추와 같은 행동 계층(actions/task_status_actions) 한 벌.
const { err, fromActionFailure } = require('../errors');
const { assertMenu } = require('../menu');
const { sequenceNow } = require('./task_baton');

const HINT = {
  task_closed: 'This task is finished or canceled. Reopen it in PlanQ (open the task → revert) if it should continue.',
  task_in_review: 'This task is in review or already approved, so its status is changed by the review steps, not here.',
};

async function load(p, id) {
  const { Task } = require('../../../models');
  const { canAccessTask, getUserScope } = require('../../../middleware/access_scope');
  const t = await Task.findOne({ where: { id, business_id: p.businessId } });
  const scope = await getUserScope(p.userId, p.businessId, p.platformRole);
  if (!t || !(await canAccessTask(p.userId, t, scope))) throw err('NOT_FOUND', 'task_not_found');
  return t;
}

async function previewChangeStatus(p, a) {
  await assertMenu(p, 'qtask', 'write');
  const t = await load(p, a.task_id);
  const { canChangeStatus } = require('../../actions/task_actions');
  const { blockedReason, audienceOf } = require('../../actions/task_status_actions');
  // 실행과 같은 판정을 먼저 — 거절될 요청에 확인 토큰을 내주지 않는다
  if (!(await canChangeStatus(t, { kind: 'user', userId: p.userId, platformRole: p.platformRole, req: null }))) throw err('PERMISSION_DENIED', 'forbidden_fields:status');
  const bad = blockedReason(t.status, a.status);
  if (bad) throw err('CONFLICT', bad, { status: t.status, hint: HINT[bad] });
  const same = t.status === a.status;
  const { memberName } = require('./tasks');
  const seq = await sequenceNow(p, t.id);
  return {
    task: { task_id: t.id, title: t.title },
    before: { status: t.status }, after: { status: a.status },
    ...(same ? { note: 'The task already has this status — nothing would change and nobody would be notified.' } : {}),
    will_notify: same ? [] : await Promise.all(audienceOf(t, p.userId).map(async (x) => ({ user_id: x.userId, name: await memberName(p, x.userId), role: x.role }))),
    sequence_state_now: seq.state, sequence_reason_now: seq.reason,
  };
}

async function changeTaskStatus(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const t = await load(p, a.task_id);
  const r = await require('../../actions/task_status_actions').changeStatus(t, actor, { status: a.status });
  if (!r.ok) {
    if (HINT[r.code]) throw err('CONFLICT', r.code, { hint: HINT[r.code] });
    throw fromActionFailure(r);
  }
  const { getTask } = require('./tasks');
  const { task } = await getTask(p, { task_id: t.id });
  return {
    task: { task_id: task.task_id, title: task.title, status: task.status, status_label: task.status_label, start_date: task.start_date, due_date: task.due_date, assignee: task.assignee, url: task.url },
    changed: r.data.changed, before: { status: r.data.from }, after: { status: r.data.to },
    sequence_state: task.sequence.state, sequence_reason: task.sequence.sequence_reason,
  };
}

module.exports = { previewChangeStatus, changeTaskStatus };
