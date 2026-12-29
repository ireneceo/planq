// 업무 «함께 하는 사람» — 대표 담당 1명을 돕는 사람 N명 (2026-12-05 · Fable 설계 docs/TASK_COLLABORATORS_DESIGN.md)
//   > Irene: «업무담당자가 2명 이상인 경우도 있는데 담당자가 추가될 방법은 없어?» → «권고대로» (대표 1 + 함께 N)
//
// 저장은 참조자 표 task_watchers 의 role='collaborator' 행 — 볼 권한·실시간·반복·인계·흡수가 참조자 길을 그대로 탄다.
// 참조자와 다른 점: ① 내 업무 목록(weekTaskSet.myCollabWeekWhere) ② 자기 실제 시간(actual_hours) ③ 담당자 칸 «+N» ④ 완료·수정요청 알림.
// ★ 업무 필드 권한(FIELD_RULES)은 바꾸지 않는다 — 상태·완료·진행률·기간·결과물은 대표 담당 그대로.
const { sequelize } = require('../../config/database');
const { TaskWatcher } = require('../../models');
const { broadcastTask } = require('../taskTransition');
const { fail, done } = require('./_subject');
const taskActions = require('./task_actions');
const { CTA } = require('../notifyCopy');

const MAX_COLLABORATORS = 10;

function sideOf() { return taskActions._side; }

/** 함께 하는 사람 추가 — 관리 권한은 컨펌자·참조자와 같은 사람(canManageReviewers). 참조자면 같은 행을 올린다. */
async function addCollaborator(task, actor, { userId } = {}) {
  const { logHistory, notifyTask, audit, workspaceName } = sideOf();
  if (!(await taskActions.canManageReviewers(task, actor.userId))) return fail('forbidden', 403);
  const chk = await taskActions.checkWatcherCandidate(task, userId, { role: 'collaborator' });
  if (!chk.ok) return chk;
  const uid = Number(userId);
  const count = await TaskWatcher.count({ where: { task_id: task.id, role: 'collaborator' } });
  if (count >= MAX_COLLABORATORS) return fail('too_many_collaborators', 400);

  let rowId;
  const t = await sequelize.transaction();
  try {
    if (chk.data.promote_row_id) {
      await TaskWatcher.update({ role: 'collaborator', actual_hours: 0 }, { where: { id: chk.data.promote_row_id }, transaction: t });
      rowId = chk.data.promote_row_id;
    } else {
      const row = await TaskWatcher.create({ task_id: task.id, user_id: uid, role: 'collaborator', added_by_user_id: actor.userId }, { transaction: t });
      rowId = row.id;
    }
    await logHistory({ taskId: task.id, eventType: 'collaborator_add', actorUserId: actor.userId, targetUserId: uid, note: chk.data.promote_row_id ? 'from_watcher' : null, transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    if (e.name === 'SequelizeUniqueConstraintError') return fail('already_collaborator', 409);
    throw e;
  }

  broadcastTask(task, 'task:updated', actor.userId);
  notifyTask({
    userId: uid, task, wsName: await workspaceName(task.business_id), excludeUserId: actor.userId,
    action: 'task_collaborator_added', body: `"${task.title}"`, ctaLabel: CTA.viewTask,
  });
  audit(actor, {
    action: 'task.collaborator_add', targetType: 'task', targetId: task.id, businessId: task.business_id,
    newValue: { task_title: task.title, collaborator_user_id: uid, from_watcher: !!chk.data.promote_row_id },
  });
  return done({ id: rowId, task_id: task.id, user_id: uid, role: 'collaborator' });
}

/** 함께 하는 사람 빼기 — 관리 권한자 또는 본인(«빠지기»). 적어 둔 시간은 이력 note 에 남긴다. */
async function removeCollaborator(task, actor, { userId } = {}) {
  const { logHistory, audit } = sideOf();
  const uid = Number(userId);
  const self = uid === Number(actor.userId);
  if (!self && !(await taskActions.canManageReviewers(task, actor.userId))) return fail('forbidden', 403);
  const row = await TaskWatcher.findOne({ where: { task_id: task.id, user_id: uid } });
  if (!row || row.role !== 'collaborator') return fail('collaborator_not_found', 404);
  const hours = Number(row.actual_hours) || 0;
  const note = [self ? 'self' : null, hours > 0 ? `hours=${hours}` : null].filter(Boolean).join(' ') || null;

  const t = await sequelize.transaction();
  try {
    await row.destroy({ transaction: t });
    await logHistory({ taskId: task.id, eventType: 'collaborator_remove', actorUserId: actor.userId, targetUserId: uid, note, transaction: t });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  broadcastTask(task, 'task:updated', actor.userId);
  audit(actor, {
    action: 'task.collaborator_remove', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { collaborator_user_id: uid, actual_hours: hours }, newValue: { task_title: task.title, self },
  });
  return done({ removed: true, user_id: uid });
}

/** 내가 쓴 시간 — 그 업무의 함께 하는 사람 **본인만**(대표 담당·관리자도 남의 칸은 못 고친다). 완료 뒤 사후 기록도 된다. */
async function setMyHours(task, actor, { hours } = {}) {
  const { audit } = sideOf();
  const row = await TaskWatcher.findOne({ where: { task_id: task.id, user_id: Number(actor.userId) } });
  if (!row || row.role !== 'collaborator') return fail('not_collaborator', 403);
  // 숫자 또는 숫자 글자만 — 배열·공백·지수 표기(«1e2»)는 거절(Fable 검증 비차단 지적 2)
  if (!(typeof hours === 'number' || (typeof hours === 'string' && /^\d{1,3}(\.\d{1,2})?$/.test(hours.trim())))) return fail('invalid_hours', 400);
  const n = Number(hours);
  if (!Number.isFinite(n) || n < 0 || n > 999.99) return fail('invalid_hours', 400);
  const v = Math.round(n * 100) / 100;
  const prev = Number(row.actual_hours) || 0;
  if (prev !== v) {
    await row.update({ actual_hours: v });
    broadcastTask(task, 'task:updated', actor.userId);
    audit(actor, {
      action: 'task.collaborator_hours', targetType: 'task', targetId: task.id, businessId: task.business_id,
      oldValue: { actual_hours: prev }, newValue: { actual_hours: v },
    });
  }
  return done({ user_id: Number(actor.userId), actual_hours: v });
}

module.exports = { addCollaborator, removeCollaborator, setMyHours, MAX_COLLABORATORS };
