// 이어지는 업무(바통) — 넘김을 잡는 단 한 곳: Task 모델 훅 (docs/TASK_BATON_DESIGN.md §4-3)
//   상태가 바뀌는 길이 여럿이다(완료·취소·승인·되돌리기·보류 버튼, 상세 저장 PUT, 진행률 100 PATCH /time, AI 도구, 메일 답변 업무 …).
//   길마다 부르면 하나가 빠진다 → services/workEvents.js 선례대로 업무 행 저장 자체를 본다(이력 표는 PUT 에서 실패를 삼키므로 믿지 않는다).
//   ★ 커밋 뒤에 돈다(맨 바깥 트랜잭션) — 앞 2개가 거의 동시에 끝날 때 서로의 완료를 못 보는 일을 막는다.
//   ★ 모든 것은 try/catch — 바통이 실패해도 완료·취소 자체는 절대 실패하지 않는다.
//   ★ 일괄 Task.update(where) 는 훅을 타지 않는다 — 하루 한 번 대조(reconcile.js)가 늦게라도 잡는다.

function rootTx(t) {
  let cur = t;
  while (cur && cur.parent) cur = cur.parent;
  return cur || null;
}

function later(options, fn) {
  const run = () => { Promise.resolve().then(fn).catch((e) => console.warn('[taskBaton hook]', e.message)); };
  const t = rootTx(options && options.transaction);
  if (t && typeof t.afterCommit === 'function') t.afterCommit(run);
  else setImmediate(run);
}

function actorId() {
  try {
    const a = require('../workEvents').currentActor();
    return (a && (a.actor_user_id || a.on_behalf_of_user_id)) || null;
  } catch { return null; }
}

function register({ Task }) {
  Task.addHook('beforeSave', 'taskBaton', (task, options) => {
    try {
      if (!task.isNewRecord && task.changed('status')) {
        const from = task.previous('status');
        if (from !== task.status) options.__batonFrom = from || null;
      } else if (!task.isNewRecord && task.changed('progress_percent')) {
        const full = (v) => Number(v) >= 100;
        if (full(task.previous('progress_percent')) !== full(task.progress_percent)) options.__batonProgress = true;
      }
    } catch (e) { console.warn('[taskBaton beforeSave]', e.message); }
  });
  Task.addHook('afterSave', 'taskBaton', (task, options) => {
    try {
      if (options && options.__batonProgress && options.__batonFrom === undefined) {
        const id = task.id; const by = actorId();
        later(options, () => require('./events').onProgressCrossed({ taskId: id, actorUserId: by }));
        return;
      }
      if (!options || options.__batonFrom === undefined) return;
      const from = options.__batonFrom;
      const to = task.status;
      if (from === to) return;
      const taskId = task.id;
      const uid = actorId();
      later(options, () => require('./events').onStatusChanged({ taskId, from, to, actorUserId: uid }));
    } catch (e) { console.warn('[taskBaton afterSave]', e.message); }
  });
  // 지우기 — «다음» 업무 id 를 미리 모아 두고(CASCADE 로 줄이 사라진다), 커밋 뒤 취소처럼 알린다.
  Task.addHook('beforeDestroy', 'taskBaton', async (task, options) => {
    try {
      const { TaskBatonLink } = require('../../models');
      const rows = await TaskBatonLink.findAll({ where: { prev_task_id: task.id }, attributes: ['next_task_id'], raw: true, transaction: options && options.transaction });
      if (rows.length) {
        options.__batonNexts = rows.map((r) => r.next_task_id);
        options.__batonSnapshot = {
          id: null, title: task.title, assignee_id: task.assignee_id, created_by: task.created_by,
          business_id: task.business_id, project_id: task.project_id, request_by_user_id: task.request_by_user_id,
          vlevel: task.vlevel, target_member_ids: task.target_member_ids, security_level: task.security_level,
          conversation_id: task.conversation_id,
        };
      }
    } catch (e) { console.warn('[taskBaton beforeDestroy]', e.message); }
  });
  Task.addHook('afterDestroy', 'taskBaton', (task, options) => {
    try {
      if (!options || !options.__batonNexts) return;
      const nextIds = options.__batonNexts;
      const snapshot = options.__batonSnapshot;
      const uid = actorId();
      later(options, () => require('./events').onPrevGone({ snapshot, nextIds, actorUserId: uid }));
    } catch (e) { console.warn('[taskBaton afterDestroy]', e.message); }
  });
}

module.exports = { register };
