// services/taskAttachmentAccess.js — 업무 첨부의 **댓글 축** 판정 (2026-09-27 보안 점검).
//   routes/task_attachments.js 의 업로드·연결·목록·다운로드가 같은 두 함수를 쓴다(목록만 막으면 다운로드로 샌다).
const { TaskComment, Task, User, TaskAttachment } = require('../models');

// 댓글 첨부는 **이 업무의 댓글**에만 — 다른 업무의 댓글 id 를 넣어 첨부를 끼워 넣을 수 있었다(2026-09-27 점검).
async function commentBelongs(task, commentId) {
  if (!commentId) return true;
  return !!(await TaskComment.findOne({ where: { id: commentId, task_id: task.id }, attributes: ['id'] }));
}

// 고객이 볼 수 있는 댓글 첨부인가 — 고객 화면은 «공유(shared)» 댓글만 보여 준다(utils/taskClientView 와 같은 기준).
//   댓글이 숨겨져도 그 첨부는 목록·다운로드로 받아졌다(2026-09-27 점검).
async function clientHiddenCommentIds(taskId) {
  const rows = await TaskComment.findAll({ where: { task_id: taskId }, attributes: ['id', 'visibility'] });
  return new Set(rows.filter((c) => c.visibility !== 'shared').map((c) => c.id));
}

/**
 * 이 첨부를 **내려받을 수 있는가** — 내려받기 라우트와 그림 미리보기가 같이 쓴다(둘이 갈라지면 «받기는 되는데 안 보인다»).
 *   업무를 볼 수 있고, 고객이면 숨겨진 댓글의 첨부가 아닐 것.
 * @returns {Promise<'ok'|'forbidden'|'hidden'>}
 */
async function attachmentAccess(userId, att, task, scope) {
  const { canAccessTask } = require('../middleware/access_scope');
  if (!(await canAccessTask(userId, task, scope))) return 'forbidden';
  if (scope.isClient && att.comment_id && (await clientHiddenCommentIds(task.id)).has(att.comment_id)) return 'hidden';
  return 'ok';
}

/** 같은 저장 파일(stored name)을 가리키는 업무 첨부 행 전부. 주소에는 워크스페이스가 없다 — 범위는 taskAllowsCopy 가 행마다 원본의 워크스페이스와 견준다. */
const copiesByStoredName = (storedName) => TaskAttachment.findAll({ where: { stored_name: String(storedName || '') }, order: [['id', 'ASC']], limit: 200 });

/**
 * 원본이 «나만 보기» 인 그림의 업무 사본 — 그 사본을 내려받을 수 있는 사람에게는 그림도 연다.
 *   게스트 그림자 사용자·다른 워크스페이스 사본은 열지 않는다(채팅 conversationAllowsCopy 와 같은 선).
 */
async function taskAllowsCopy(viewerId, copies, srcBusinessId) {
  const { getUserScope } = require('../middleware/access_scope');
  const viewer = await User.findByPk(viewerId, { attributes: ['id', 'is_guest', 'status', 'platform_role'] });
  if (!viewer || viewer.is_guest || viewer.status !== 'active') return false;
  const scope = await getUserScope(viewerId, srcBusinessId, viewer.platform_role);
  for (const att of copies) {
    if (Number(att.business_id) !== Number(srcBusinessId)) continue;
    const task = await Task.findByPk(att.task_id);
    if (task && Number(task.business_id) === Number(srcBusinessId) && (await attachmentAccess(viewerId, att, task, scope)) === 'ok') return true;
  }
  return false;
}

module.exports = { commentBelongs, clientHiddenCommentIds, attachmentAccess, copiesByStoredName, taskAllowsCopy };
