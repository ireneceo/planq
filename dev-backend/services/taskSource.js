// 업무의 «받은 원문» — 쓰기·읽기·지우기 한 곳 (docs/FIRST_DAY_DESIGN.md §5)
//   읽기는 업무 상세(직원 ∧ 그 업무를 볼 수 있는 사람)에서만. 고객·게스트·공개 링크·목록·방송·AI 도구에는 싣지 않는다.
const { TaskSource } = require('../models');

const MAX = 4000;

async function saveSource({ taskId, businessId, userId, text }) {
  const v = String(text || '').trim().slice(0, MAX);
  if (!v) return null;
  return TaskSource.create({ task_id: taskId, business_id: businessId, kind: 'paste', text: v, created_by: userId });
}

/** 지울 수 있는 사람 = 업무 작성자 · 대표 · 관리자 */
const canDelete = (userId, task, scope) => Number(task.created_by) === Number(userId) || !!scope.isOwner || !!scope.isAdmin;

/** 상세 응답용 — 호출부가 이미 canAccessTask 를 지났고 고객이 아닐 때만 부른다 */
async function sourceForDetail(task, userId, scope) {
  if (scope.isClient) return null;
  const row = await TaskSource.findOne({ where: { task_id: task.id, business_id: task.business_id }, attributes: ['text', 'created_at'] });
  return row ? { text: row.text, created_at: row.created_at, can_delete: canDelete(userId, task, scope) } : null;
}

module.exports = { saveSource, sourceForDetail, canDelete, MAX };
