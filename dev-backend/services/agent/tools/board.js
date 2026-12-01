// 서버 열쇠(상황판) 전용 create_task · cancel_task — docs/BOARD_SERVICE_KEY_DESIGN.md (Fable 설계 FIX-1·3·12).
//
//   tasks.js 의 같은 이름 도구가 principal 이 서버 열쇠이면 여기로 보낸다. 도구 이름·스키마는 registry 한 벌 그대로,
//   받는 칸은 execute 가 허용목록(service.SERVICE_TOOL_ARGS)으로 먼저 거른다.
//   ★ 응답은 화이트리스트 — 제목·이름·설명을 싣지 않는다. 사람이 PlanQ 에서 고친 글이 상황판으로 돌아가는 길을 만들지 않는다(FIX-1).
//   ★ 서버 AI 는 업무 읽기 권한이 없다(canAccessTask 를 isAi 로 넓히지 않는다 — Cue 까지 열린다). 자기가 만든 상황판 업무만 이 파일에서 직접 찾는다.
const { err, AgentError } = require('../errors');
const { assertMenu } = require('../menu');
const svc = require('../../agent_oauth/service');

function fromFailure(r) {
  const code = String(r.code || 'error');
  if (r.http === 403) return err('PERMISSION_DENIED', code);
  if (r.http === 404) return err('NOT_FOUND', code);
  if (r.http === 409 || code === 'task_closed') return err('CONFLICT', code);
  return err('VALIDATION_ERROR', code);
}

/** 서버 AI 가 만든 상황판 업무 하나 — 그 밖은 «없음»(남의 업무 id 를 넣어도 있는지조차 말하지 않는다). */
async function loadBoardTask(p, taskId) {
  const { Task } = require('../../../models');
  const t = await Task.findOne({ where: { id: taskId, business_id: p.businessId, created_by: p.userId, created_via: svc.BOARD_VIA } });
  if (!t) throw err('NOT_FOUND', 'task_not_found');
  return t;
}

/** 담당자 = 이 워크스페이스의 사람 직원(대표·관리자·멤버)만 — 고객·AI·외부 파트너 제외(checkWatcherCandidate 와 같은 선, FIX-3). */
async function assertStaffAssignee(p, userId) {
  const { getUserScope, isMemberOrAbove } = require('../../../middleware/access_scope');
  const s = await getUserScope(Number(userId), p.businessId);
  if (!isMemberOrAbove(s) || s.isAi) throw err('PERMISSION_DENIED', 'cannot_assign:not_staff_member');
}

async function createTask(p, a, actor) {
  if (!svc.isServicePrincipal(p)) throw err('PERMISSION_DENIED', 'forbidden');
  await assertMenu(p, 'qtask', 'write');
  if (!a.assignee_user_id) throw err('VALIDATION_ERROR', 'assignee_required', { hint: 'The server key only creates requests to a person: pass assignee_user_id.' });
  if (a.as_request !== true) throw err('VALIDATION_ERROR', 'as_request_required', { hint: 'The server key only creates requests: pass as_request: true.' });
  if (Number(a.assignee_user_id) === Number(p.userId)) throw err('PERMISSION_DENIED', 'cannot_assign:not_staff_member');
  await assertStaffAssignee(p, a.assignee_user_id);
  const { assertMarkdownInput, validDate } = require('./tasks')._board;
  assertMarkdownInput(a, ['description']);
  if (!validDate(a.due_date)) throw err('VALIDATION_ERROR', 'invalid_date', { fields: { due_date: a.due_date } });
  const tmd = require('../taskMarkdown');
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.createTask(actor, {
    businessId: p.businessId,
    title: a.title,
    description: a.description ? (tmd.toHtml(a.description) || null) : null,
    dueDate: a.due_date || null,
    assigneeId: Number(a.assignee_user_id),
    projectId: a.project_id || null,
    createdVia: svc.BOARD_VIA,
    asRequest: true,
  }, {
    autoAiEstimate: false,
    // 서버 AI 는 컨펌할 수 없다 — 자동 컨펌자로 넣으면 담당자가 PlanQ 에서 «완료» 를 못 누르는 막다른 길(FIX, mailReplyTask 선례)
    autoReviewer: false,
  });
  if (!r.ok) throw fromFailure(r);
  const task = r.data.task;
  return { task: { task_id: task.id, status: task.status }, created: true, is_request: !!r.data.isRequest };
}

async function previewCancel(p, a) {
  if (!svc.isServicePrincipal(p)) throw err('PERMISSION_DENIED', 'forbidden');
  await assertMenu(p, 'qtask', 'write');
  const t = await loadBoardTask(p, a.task_id);
  if (['completed', 'canceled'].includes(t.status)) throw err('CONFLICT', 'task_closed', { status: t.status });
  return { task: { task_id: t.id }, before: { status: t.status }, after: { status: 'canceled' } };
}

async function cancelTask(p, a, actor) {
  if (!svc.isServicePrincipal(p)) throw err('PERMISSION_DENIED', 'forbidden');
  await assertMenu(p, 'qtask', 'write');
  const t = await loadBoardTask(p, a.task_id);
  const taskActions = require('../../actions/task_actions');
  const r = await taskActions.cancel(t, actor, { reason: a.reason || null, notify: false });
  if (!r.ok) throw fromFailure(r);
  await t.reload();
  return { task: { task_id: t.id, status: t.status }, canceled: true };
}

module.exports = { createTask, previewCancel, cancelTask, loadBoardTask, AgentError };
