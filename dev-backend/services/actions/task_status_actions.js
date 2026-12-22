// 업무 상태를 시작 전·진행 중·대기로 바꾸기 — 한 문 (2026-12-22 · docs/TASK_BATON_DESIGN.md §12-4)
//   부르는 곳: AI 도구 change_task_status · 순서 어긋남 단추 [시작 전으로 되돌리기](services/taskBaton/fix.js).
//   완료·취소·확인 단계는 이 문으로 드나들지 않는다 — 각자의 문(complete·cancel·submitReview·approve …)이 있다.
//   권한 = cancel 과 같은 canChangeStatus(담당자·요청자·대표/관리자) + 메뉴 쓰기는 부르는 쪽(라우트·AI 도구 assertMenu).
const { sequelize } = require('../../config/database');
const { Task } = require('../../models');
const { resolveSubject, fail, done } = require('./_subject');
const { canChangeStatus, _side } = require('./task_actions');
const { broadcastTask } = require('../taskTransition');
const { syncFocusOnTaskStatus } = require('../focusSync');

const TARGETS = ['not_started', 'in_progress', 'waiting'];
const FROM = ['not_started', 'waiting', 'in_progress', 'on_hold'];

/** 지금 상태에서 갈 수 있나 — 미리보기와 실행이 같은 함수를 쓴다. null = 됨 */
function blockedReason(fromStatus, toStatus) {
  if (!TARGETS.includes(toStatus)) return 'invalid_status';
  if (['completed', 'canceled'].includes(fromStatus)) return 'task_closed';
  if (fromStatus === toStatus) return null;                                              // 이미 그 상태 — 바꿀 것이 없다(changed:false)
  if (fromStatus === 'revision_requested' && toStatus === 'in_progress') return null;    // 수정 요청을 받고 고치기 시작
  return FROM.includes(fromStatus) ? null : 'task_in_review';                            // 확인 중·승인완료·외부컨펌 — 받은 확인이 사라진다
}

/** 알림 받을 사람 — 담당자·요청자(바꾼 본인 제외 · 한 사람 한 통). 보류·취소 알림과 같은 명단. */
function audienceOf(task, actorUserId) {
  const out = [];
  const push = (userId, role) => {
    if (!userId || Number(userId) === Number(actorUserId) || out.some((x) => Number(x.userId) === Number(userId))) return;
    out.push({ userId, role });
  };
  push(task.assignee_id, 'assignee');
  push(task.request_by_user_id || task.created_by, 'requester');
  return out;
}

async function changeStatus(task, actor, { status } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const me = subj.subjectId;
  if (!(await canChangeStatus(task, { ...actor, userId: me, platformRole: subj.platformRole }))) return fail('forbidden_fields:status', 403);

  const t = await sequelize.transaction();
  let fromStatus;
  try {
    // 잠그고 다시 읽는다 — 미리보기와 실행 사이에 누가 완료했으면 완료를 되돌리지 않는다
    const row = await Task.findByPk(task.id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!row) { await t.rollback(); return fail('task_not_found', 404); }
    fromStatus = row.status;
    const bad = blockedReason(fromStatus, status);
    if (bad) { await t.rollback(); return fail(bad, bad === 'invalid_status' ? 400 : 409); }
    if (fromStatus === status) { await t.rollback(); return done({ changed: false, from: fromStatus, to: status }); }
    await row.update({ status, ...(fromStatus === 'on_hold' ? { hold_prev_status: null, hold_reason: null } : {}) }, { transaction: t });
    await _side.logHistory({ taskId: row.id, eventType: 'status_change', fromStatus, toStatus: status, actorUserId: me, transaction: t });
    await t.commit();
  } catch (e) { if (!t.finished) await t.rollback(); throw e; }

  await task.reload();
  // 집중 타이머 — 진행에서 나오면 늘 끊고, 들어갈 때는 담당자가 화면에서 직접 한 때만 켠다(AI 가 대신 바꾼 시각을 근무로 찍지 않는다)
  const byAssigneeOnScreen = Number(task.assignee_id) === Number(me) && actor.kind !== 'cue' && !actor.channel;
  if (fromStatus === 'in_progress' || (status === 'in_progress' && byAssigneeOnScreen)) {
    try { await syncFocusOnTaskStatus(task, fromStatus, status, { actorUserId: me }); }
    catch (e) { console.warn('[task_status_actions focusSync]', e.message); }
  }
  broadcastTask(task, 'task:updated', me);

  const { STATUS_LABEL } = require('../agent/serialize');
  const label = (s, lang) => (STATUS_LABEL[s] ? STATUS_LABEL[s][lang === 'en' ? 'en' : 'ko'] : s);
  const wsName = await _side.workspaceName(task.business_id);
  for (const a of audienceOf(task, me)) {
    _side.notifyTask({
      userId: a.userId, task, wsName, excludeUserId: me, action: 'task_status_changed',
      body: (lang) => `"${task.title}" — ${label(fromStatus, lang)} → ${label(status, lang)}`,
    });
  }
  _side.audit(actor, {
    action: 'task.status_change', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { status: fromStatus }, newValue: { status },
  });
  return done({ changed: true, from: fromStatus, to: status });
}

module.exports = { changeStatus, blockedReason, audienceOf, TARGETS };
