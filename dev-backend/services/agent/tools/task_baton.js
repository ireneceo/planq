// AI 에이전트 — 이어지는 업무(바통) 표면 (docs/TASK_BATON_DESIGN.md §7, 2026-12-19)
//   · link_tasks_in_order(LOW · state) · unlink_tasks_in_order(MEDIUM 확인 2단계 · state)
//   · get_task.sequence · search_tasks.sequence_state(+거르기) · create_task.after_task_ids
//   · 실행은 화면과 같은 services/taskBaton/links.js(권한·순환·개수 검사 한 벌). 업무는 토큰 워크스페이스(p.businessId)로 묶어 찾는다.
//   · 새 scope 없음(tasks:read / tasks:write) — 재연결 필요 없음.
const { Op } = require('sequelize');
const { err } = require('../errors');
const { assertMenu } = require('../menu');
const cfg = require('../../agent_oauth/config');

const actorOf = (actor) => ({ ...actor, userId: actor.userId, platformRole: actor.platformRole, via: actor.via || 'agent' });

const ERR_HINT = {
  baton_cycle: 'These tasks already lead into each other in the other direction — linking them would make a loop. Nothing was changed.',
  baton_self: 'A task cannot follow itself.',
  baton_too_many: 'A task can have at most 10 previous and 10 next tasks.',
  baton_too_deep: 'The chain is too long to check. Nothing was changed.',
  baton_forbidden: 'Only someone who can change the status of one of the two tasks (assignee, requester, owner/admin) can link them.',
  baton_busy: 'Another change to task order is in progress. Try again in a moment.',
};

function toErr(r) {
  const code = r.error || 'failed';
  if (r.status === 404 || code === 'not_found') return err('NOT_FOUND', 'task_not_found');
  if (r.status === 403 || code === 'forbidden') return err('PERMISSION_DENIED', code, ERR_HINT[code] ? { hint: ERR_HINT[code] } : undefined);
  if (r.status === 409) return err('CONFLICT', code, { hint: ERR_HINT[code] });
  return err('VALIDATION_ERROR', code, ERR_HINT[code] ? { hint: ERR_HINT[code] } : undefined);
}

/** 어긋난 까닭 한 줄(사람 말, 영어 — 도구 결과의 규약). blocker 를 못 보는 사람에겐 이름 없이. */
function reasonLine(t) {
  if (!t || t.baton_state !== 'slip') return null;
  const b = t.baton_blocker && !t.baton_blocker.hidden ? `Previous task "${t.baton_blocker.title}"` : 'A previous task';
  if (t.baton_reason === 'prev_not_closed') return `${b} is at 100% progress but has not been marked done.`;
  if (t.baton_reason === 'started_early') return `${b} is not finished, but this task has already started.`;
  return `${b} is not finished, but this task's start date (or due date, if it has no start date) has arrived.`;
}

/** { state, reason } — 보는 사람(p) 기준 */
async function sequenceNow(p, taskId) {
  const { Task } = require('../../../models');
  const t = await Task.findOne({ where: { id: taskId, business_id: p.businessId }, attributes: ['id', 'status', 'start_date', 'due_date', 'business_id'], raw: true });
  if (!t) return { state: null, reason: null };
  await require('../../taskBaton/state').attachBatonStates([t], { businessId: p.businessId, viewer: { userId: p.userId, platformRole: p.platformRole } });
  return { state: t.baton_state, reason: reasonLine(t) };
}

async function stateOf(taskId) {
  const t = await require('../../taskBaton/state').stateOfTask(taskId);
  return t ? t.baton_state : null;
}

/** 업무 하나의 앞·다음 — 볼 수 없는 업무는 { hidden:true, finished } 만. */
async function sequenceOf(p, taskId) {
  const { TaskBatonLink, Task, User } = require('../../../models');
  const { canAccessTask, getUserScope, TASK_VIS_ATTRS } = require('../../../middleware/access_scope');
  const links = await TaskBatonLink.findAll({
    where: { business_id: p.businessId, [Op.or]: [{ prev_task_id: taskId }, { next_task_id: taskId }] },
    attributes: ['prev_task_id', 'next_task_id'], raw: true,
  });
  const { state, reason } = await sequenceNow(p, taskId);
  if (!links.length) return { state, sequence_reason: reason, previous: [], next: [] };
  const ids = [...new Set(links.map((l) => (l.prev_task_id === taskId ? l.next_task_id : l.prev_task_id)))];
  const rows = await Task.findAll({
    where: { id: { [Op.in]: ids }, business_id: p.businessId },
    attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status'])],
    include: [{ model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false }],
  });
  const scope = await getUserScope(p.userId, p.businessId);
  const byId = new Map();
  const visible = [];
  for (const r of rows) {
    const ok = await canAccessTask(p.userId, r, scope);
    const j = r.toJSON(); j.__ok = ok; byId.set(r.id, j);
    if (ok) visible.push(j);
  }
  await require('../../displayName').applyMemberDisplayName(visible, p.businessId, ['assignee']);
  const item = (id) => {
    const j = byId.get(id);
    if (!j) return null;
    const finished = ['done_feedback', 'completed'].includes(j.status);
    if (!j.__ok) return { hidden: true, finished, canceled: j.status === 'canceled' };
    return { task_id: j.id, title: j.title, status: j.status, assignee_name: j.assignee ? j.assignee.name : null, finished, canceled: j.status === 'canceled', url: `${cfg.APP_URL}/tasks?task=${j.id}` };
  };
  return {
    state, sequence_reason: reason,
    previous: links.filter((l) => l.next_task_id === taskId).map((l) => item(l.prev_task_id)).filter(Boolean),
    next: links.filter((l) => l.prev_task_id === taskId).map((l) => item(l.next_task_id)).filter(Boolean),
  };
}

/** search_tasks 결과에 sequence_state · sequence_reason(어긋난 까닭 한 줄)을 붙인다. */
async function attachSequenceStates(p, items) {
  const plain = items.map((x) => ({ id: x.task_id, status: x.status, start_date: x.start_date, due_date: x.due_date, business_id: p.businessId }));
  await require('../../taskBaton/state').attachBatonStates(plain, { businessId: p.businessId, viewer: { userId: p.userId, platformRole: p.platformRole } });
  const m = new Map(plain.map((x) => [x.id, x]));
  for (const it of items) { const x = m.get(it.task_id); it.sequence_state = (x && x.baton_state) || null; it.sequence_reason = reasonLine(x); }
  return items;
}

/** sequence_state 거르기 — 그 칩인 업무 id 들(앞이 있는 업무만 후보). 없으면 [0]. */
async function idsWithState(p, want) {
  const { TaskBatonLink, Task } = require('../../../models');
  const nexts = await TaskBatonLink.findAll({ where: { business_id: p.businessId }, attributes: ['next_task_id'], group: ['next_task_id'], raw: true });
  if (!nexts.length) return [0];
  const rows = await Task.findAll({ where: { id: { [Op.in]: nexts.map((n) => n.next_task_id) }, business_id: p.businessId }, attributes: ['id', 'status', 'start_date', 'due_date', 'business_id'], raw: true });
  await require('../../taskBaton/state').attachBatonStates(rows, { businessId: p.businessId });
  const ids = rows.filter((r) => r.baton_state === want).map((r) => r.id);
  return ids.length ? ids : [0];
}

async function brief(p, id) {
  const { Task } = require('../../../models');
  const t = await Task.findOne({ where: { id, business_id: p.businessId }, attributes: ['id', 'title'] });
  return t ? { task_id: t.id, title: t.title } : { task_id: id };
}

async function linkInOrder(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const r = await require('../../taskBaton/links').link({ businessId: p.businessId, prevId: a.prev_task_id, nextId: a.next_task_id, actor: actorOf(actor) });
  if (!r.ok) throw toErr(r);
  return {
    linked: true, already: !!r.already,
    prev: { task_id: r.prev.id, title: r.prev.title },
    next: { task_id: r.next.id, title: r.next.title, sequence_state: await stateOf(r.next.id) },
    note: 'When the previous task is finished (approved, if it has reviewers), PlanQ notifies the next task\'s assignee. Linking itself sends no notification.',
    url: `${cfg.APP_URL}/tasks?task=${r.next.id}`,
  };
}

async function previewUnlink(p, a) {
  const actor = { userId: p.userId, platformRole: p.platformRole, via: 'agent' };   // 미리보기는 actor 없이 불린다 — 토큰 신원
  await assertMenu(p, 'qtask', 'write');
  const { TaskBatonLink } = require('../../../models');
  const links = require('../../taskBaton/links');
  // 실행과 같은 판정(권한) — 거절될 요청에 확인 토큰을 내주지 않는다
  const chk = await links.canLink({ businessId: p.businessId, prevId: a.prev_task_id, nextId: a.next_task_id, actor: actorOf(actor) });
  if (!chk.ok && chk.error !== 'baton_cycle') throw toErr(chk);
  const row = await TaskBatonLink.findOne({ where: { business_id: p.businessId, prev_task_id: a.prev_task_id, next_task_id: a.next_task_id }, attributes: ['id'] });
  if (!row) throw err('NOT_FOUND', 'link_not_found', { hint: 'These two tasks are not linked in this order.' });
  return {
    unlink: { prev: await brief(p, a.prev_task_id), next: await brief(p, a.next_task_id) },
    next_sequence_state_now: await stateOf(a.next_task_id),
    note: 'After unlinking, the next task no longer waits for the previous one: its "waiting for previous task" / "out of order" marks may disappear, and its assignee will not be told when the previous task is finished.',
  };
}

async function unlinkInOrder(p, a, actor) {
  await assertMenu(p, 'qtask', 'write');
  const r = await require('../../taskBaton/links').unlink({ businessId: p.businessId, prevId: a.prev_task_id, nextId: a.next_task_id, actor: actorOf(actor) });
  if (!r.ok) throw toErr(r);
  return { unlinked: !!r.removed, ...(r.removed ? {} : { note: 'They were not linked.' }), next_sequence_state: await stateOf(r.next.id) };
}

/** create_task 뒤 — 앞 업무들에 잇는다. 하나라도 못 걸면 업무는 그대로 두고 sequence_skipped 로 알린다. */
async function linkAfterCreate(p, newTaskId, afterIds, actor) {
  const links = require('../../taskBaton/links');
  const linked = []; const skipped = [];
  for (const id of [...new Set((afterIds || []).map(Number))]) {
    const r = await links.link({ businessId: p.businessId, prevId: id, nextId: newTaskId, actor: actorOf(actor) });
    if (r.ok) linked.push(id);
    else skipped.push({ task_id: id, reason: r.status === 404 ? 'not_found' : (r.error || 'failed') });
  }
  return { sequence: { after_task_ids: linked, state: await stateOf(newTaskId) }, ...(skipped.length ? { sequence_skipped: skipped } : {}) };
}

module.exports = { sequenceOf, sequenceNow, attachSequenceStates, idsWithState, linkInOrder, previewUnlink, unlinkInOrder, linkAfterCreate };
