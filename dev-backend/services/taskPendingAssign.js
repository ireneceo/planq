// 맡기기 = 초대 — «이 초대를 수락하면 이 할 일이 넘어간다» 한 곳 (docs/FIRST_DAY_DESIGN.md §4)
//   ★ 초대 행의 user_id 는 수락할 때만 채운다(2026-10-15 D1) — 그래서 담당을 미리 넣지 않고 대기만 걸어 둔다.
//   ★ 초대 메일·초대 화면에는 건수와 가장 이른 마감만. 제목·설명·원문·고객사 이름은 수락 전 사람에게 보이지 않는다.
const { Op } = require('sequelize');
const { Task, BusinessMember, TaskPendingAssign } = require('../models');
const { isExpired } = require('./inviteExpiry');

const MAX_PER_INVITE = 20;
const CLOSED = ['completed', 'canceled'];
const dateOf = (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

/** 대기 걸기 — 업무 하나에 하나(다시 맡기면 새 초대로 바뀐다). 한 초대에 20건까지, 다 못 걸면 하나도 걸지 않는다. @returns 건 수 */
async function add({ businessId, memberId, taskIds, userId }) {
  const n = await TaskPendingAssign.count({ where: { member_id: memberId, task_id: { [Op.notIn]: taskIds } } });
  if (n + taskIds.length > MAX_PER_INVITE) return 0;
  for (const taskId of taskIds) {
    await TaskPendingAssign.upsert({ business_id: businessId, task_id: taskId, member_id: memberId, created_by: userId, created_at: new Date() });
  }
  return taskIds.length;
}

async function openTasksOf(memberId) {
  const rows = await TaskPendingAssign.findAll({ where: { member_id: memberId }, attributes: ['task_id'], raw: true });
  if (!rows.length) return [];
  return Task.findAll({ where: { id: { [Op.in]: rows.map((r) => r.task_id) }, status: { [Op.notIn]: CLOSED } }, attributes: ['id', 'due_date'], raw: true });
}

/** 초대 메일·초대 화면용 — 건수와 가장 이른 마감만 */
async function summary(memberId) {
  const tasks = await openTasksOf(memberId);
  const dues = tasks.map((t) => dateOf(t.due_date)).filter(Boolean).sort();
  return { task_count: tasks.length, task_due: dues[0] || null };
}

/** 업무 상세용(직원에게만) — 누구의 수락을 기다리나 */
async function forTask(task) {
  const row = await TaskPendingAssign.findOne({ where: { task_id: task.id, business_id: task.business_id } });
  if (!row) return null;
  const m = await BusinessMember.findOne({ where: { id: row.member_id, user_id: null, removed_at: null }, attributes: ['invite_email', 'invited_at'] });
  if (!m) return null;
  return { email: m.invite_email, ended: isExpired(m.invited_at) };
}

const clearTask = (taskId) => TaskPendingAssign.destroy({ where: { task_id: taskId } });
const clearMember = (memberId, transaction) => TaskPendingAssign.destroy({ where: { member_id: memberId }, transaction });

/** 수락 전에 읽어 둔다 — 재합류·이미 멤버 갈래는 초대 행을 지우고, 그러면 대기 행도 FK 로 같이 지워진다 */
const listOf = (memberId, transaction) => TaskPendingAssign.findAll({ where: { member_id: memberId }, raw: true, transaction });

/**
 * 수락 뒤 — 맡긴 사람 이름으로 «요청» 으로 넘긴다(그래야 합류한 사람의 확인 필요 맨 위에 뜬다).
 *   닫혔거나 지워진 업무 · 그 사이 담당을 바꾼 업무(afterAssigneeChange 가 대기를 지운다) · 맡긴 사람이 나간 경우는 건너뛴다.
 *   합류는 이미 끝났다 — 하나가 실패해도 던지지 않는다.
 * @returns {Promise<number|null>} 열어 줄 업무 id(가장 이른 마감)
 */
async function settle(rows, userId) {
  const A = require('./actions/task_actions');
  const moved = [];
  for (const r of rows || []) {
    try {
      await TaskPendingAssign.destroy({ where: { id: r.id } });
      const task = await Task.findOne({ where: { id: r.task_id, business_id: r.business_id } });
      if (!task || CLOSED.includes(task.status) || Number(r.created_by) === Number(userId)) continue;
      const giver = await BusinessMember.findOne({ where: { business_id: r.business_id, user_id: r.created_by, removed_at: null, joined_at: { [Op.ne]: null } }, attributes: ['id'] });
      if (!giver) continue;
      const out = await A.reassign(task, { kind: 'user', userId: r.created_by, onBehalfOfUserId: null, platformRole: null }, { assigneeId: Number(userId), asRequest: true });
      if (out.ok) moved.push({ id: task.id, due: dateOf(task.due_date) || '9999-12-31' });
      else console.warn('[taskPendingAssign] skip', r.task_id, out.code);
    } catch (e) { console.warn('[taskPendingAssign]', r.task_id, e.message); }
  }
  moved.sort((a, b) => a.due.localeCompare(b.due) || a.id - b.id);
  return moved[0]?.id || null;
}

/** 초대받은 사람이 초대가 아니라 «참여 신청» 승인으로 합류한 때 — 그 주소로 걸린 할 일을 넘긴다(신청은 메일 확인된 계정만 낸다) */
async function settleByEmail(businessId, user) {
  const inv = user?.email ? await BusinessMember.findOne({ where: { business_id: businessId, invite_email: user.email, user_id: null, removed_at: null }, attributes: ['id', 'invited_at'] }) : null;
  return inv && !isExpired(inv.invited_at) ? settle(await listOf(inv.id), user.id) : null;
}

/** 가입이 곧 합류였던 사람이 초대 화면으로 돌아왔을 때 — 방금 받은 할 일(합류 1시간 안)로 착지시킨다 */
async function justHandedTask(businessId, userId) {
  const m = await BusinessMember.findOne({ where: { business_id: businessId, user_id: userId, joined_at: { [Op.gt]: new Date(Date.now() - 3600e3) } }, attributes: ['id'] });
  if (!m) return null;
  const rows = await Task.findAll({
    where: { business_id: businessId, assignee_id: userId, request_by_user_id: { [Op.ne]: null }, request_ack_at: null, status: { [Op.notIn]: CLOSED } },
    attributes: ['id', 'due_date'], raw: true, limit: 50,
  });
  rows.sort((a, b) => (dateOf(a.due_date) || '9999-12-31').localeCompare(dateOf(b.due_date) || '9999-12-31') || a.id - b.id);
  return rows[0]?.id || null;
}

const landing = (taskId) => (taskId ? `/tasks?task=${taskId}&from=invite` : null);

module.exports = { add, summary, forTask, clearTask, clearMember, listOf, settle, settleByEmail, justHandedTask, landing, MAX_PER_INVITE };
