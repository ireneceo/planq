// 이어지는 업무(바통) — 상태가 바뀐 뒤 «넘김·되돌림·취소» 판정과 알림 한 곳 (docs/TASK_BATON_DESIGN.md §4-4·§5)
//   부르는 곳: hooks.js(모델 훅 — 커밋 뒤) · links.js(걸기·풀기 → 조용히 장부만) · reconcile.js(하루 대조).
//   ★ 중복 알림을 막는 핵심 = 장부(task_baton_state) INSERT IGNORE / UPDATE / DELETE 의 «바뀐 줄 수». 앞 2개가 동시에 끝나도 1통.
//   ★ 여기서 실패해도 완료·취소 자체는 실패하지 않는다(호출부가 try/catch — 로그만).
const { Op } = require('sequelize');
const { isDone, isOpen, CLOSED, NOT_STARTED, GONE } = require('./state');
const { compose } = require('./messages');

const { appUrl } = require('../../utils/appUrl');

async function workspaceName(businessId) {
  try {
    const { Business } = require('../../models');
    const b = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
    return (b && (b.brand_name || b.name)) || null;
  } catch { return null; }
}

async function affected(sql, replacements) {
  const { sequelize } = require('../../config/database');
  const [res] = await sequelize.query(sql, { replacements });
  return Number((res && res.affectedRows) || 0);
}

async function loadTask(id) {
  const { Task } = require('../../models');
  const { TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  return Task.findByPk(id, { attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status', 'start_date', 'due_date'])] });
}

async function prevStatusesOf(nextId) {
  const { TaskBatonLink, Task } = require('../../models');
  const links = await TaskBatonLink.findAll({ where: { next_task_id: nextId }, attributes: ['prev_task_id'], raw: true });
  if (!links.length) return [];
  const rows = await Task.findAll({ where: { id: { [Op.in]: links.map((l) => l.prev_task_id) } }, attributes: ['id', 'status'], raw: true });
  return rows;
}

async function whoName(businessId, prev, actorUserId) {
  const uid = (prev && prev.assignee_id) || actorUserId;
  if (!uid) return null;
  try {
    const { getMemberDisplayNameByUser } = require('../displayName');
    const n = await getMemberDisplayNameByUser(businessId, uid);
    return (n && n.name) || null;
  } catch { return null; }
}

/**
 * 다음 담당자 한 사람에게 보낸다. «열림» 은 끝낸 사람 = 다음 담당자여도 보낸다(2026-12-22 Irene — 결정 J 를 바꿈:
 * 자기 차례가 온 것을 종 목록에서도 볼 수 있게). 취소·삭제는 본인이 한 일이면 보내지 않는다.
 * prev 는 Task 인스턴스 또는 삭제 직전 스냅샷({title, assignee_id, ...vis}).
 */
async function sendToNext(kind, { next, prev, actorUserId, prevCount = 1, rest = false, prevGoneSnapshot = false }) {
  const to = next.assignee_id;
  if (!to || (kind !== 'open' && actorUserId && Number(to) === Number(actorUserId))) return false;
  const { canAccessTask } = require('../../middleware/access_scope');
  let prevHidden = true;
  try { prevHidden = !(prev && (await canAccessTask(to, prev))); } catch { prevHidden = true; }
  if (prevGoneSnapshot && prev && (Number(prev.assignee_id) === Number(to) || Number(prev.created_by) === Number(to))) prevHidden = false;
  const who = prevHidden ? null : await whoName(next.business_id, prev, actorUserId);
  const msg = compose(kind, {
    who, prev: prev ? prev.title : '', next: next.title, prevHidden,
    nextStarted: !NOT_STARTED.has(next.status), prevCount, rest,
  });
  const { notify } = require('../../routes/notifications');
  const wsName = await workspaceName(next.business_id);
  const from = kind === 'open' && prev && prev.id && !prevHidden ? `&baton_from=${prev.id}` : '';
  const sent = await notify({
    userId: to, businessId: next.business_id, eventKind: 'task',
    title: (lang) => msg(lang).title,
    body: (lang) => msg(lang).body,
    ctaLabel: (lang) => msg(lang).cta,
    link: `${appUrl()}/tasks?task=${next.id}${from}`,
    workspaceName: wsName || null,
    tag: `task:${next.id}`,
    actorUserId: actorUserId || null,
    entityType: 'task', entityId: next.id,
  }).catch((e) => { console.warn('[taskBaton notify]', e.message); return null; });
  if (kind === 'open') await tellFinisher({ next, actorUserId, told: !!(sent && (sent.inbox || sent.push || sent.email)) });
  return true;
}

/**
 * 앞 업무를 끝낸 사람 화면에 한 줄 — «다음 차례: ○○○ 님 «업무»에 알렸어요»(그 사람 창에만 가는 소켓 신호 · 저장 없음).
 *   완료하는 길이 여럿(체크·상세·진행률 100·승인·팝아웃)이라 화면마다 묻지 않고 여기 한 곳에서 보낸다. 실제로 간 때만 «알렸어요»(told).
 */
async function tellFinisher({ next, actorUserId, told }) {
  if (!actorUserId) return;
  try {
    const { getIO } = require('../taskTransition');
    const io = getIO();
    if (!io) return;
    const { canAccessTask } = require('../../middleware/access_scope');
    const visible = await canAccessTask(actorUserId, next).catch(() => false);
    io.to(`user:${actorUserId}`).emit('task:baton_handoff', {
      business_id: next.business_id,
      task_id: visible ? next.id : null, title: visible ? next.title : null,
      assignee_name: await whoName(next.business_id, next, null),
      is_self: Number(next.assignee_id) === Number(actorUserId), told,
    });
  } catch (e) { console.warn('[taskBaton tellFinisher]', e.message); }
}

/**
 * 다음 업무 하나를 다시 판정 — 장부를 맞추고, 원인에 따라 알림.
 * @param {number} nextId
 * @param {'prev_done'|'prev_reverted'|'prev_canceled'|'prev_deleted'|'link_changed'|'self_changed'|'reconcile'} cause
 * @param {{ actorUserId?, prev?, prevSnapshot? }} ctx
 * @returns {Promise<string>} 일어난 일(시험·로그용): 'opened'|'reopened_lock'|'notified_cancel'|'none'|...
 */
async function reevaluate(nextId, cause, ctx = {}) {
  const { TaskBatonState } = require('../../models');
  const next = await loadTask(nextId);
  if (!next) return 'gone';
  const prevRows = await prevStatusesOf(next.id);
  const open = isOpen(prevRows.map((r) => r.status));
  const ledger = await TaskBatonState.findByPk(next.id, { attributes: ['task_id', 'relocked_at', 'notified_user_id'] });
  const wasOpen = !!ledger && !ledger.relocked_at;
  const closed = CLOSED.has(next.status);
  const silent = closed || ['link_changed', 'self_changed'].includes(cause);
  let outcome = 'none';

  if (open && !wasOpen) {
    const lastPrev = ctx.prev || null;
    const byId = lastPrev && lastPrev.id ? lastPrev.id : null;
    const n = ledger
      ? await affected('UPDATE task_baton_state SET relocked_at = NULL, opened_at = NOW(), opened_by_task_id = ? WHERE task_id = ? AND relocked_at IS NOT NULL', [byId, next.id])
      : await affected('INSERT IGNORE INTO task_baton_state (task_id, business_id, opened_at, opened_by_task_id) VALUES (?, ?, NOW(), ?)', [next.id, next.business_id, byId]);
    if (n === 1) {
      outcome = 'opened';
      if (!silent) {
        const live = prevRows.filter((r) => r.status !== GONE).length;
        if (cause === 'prev_done' || cause === 'reconcile') {
          // 완료 → 완료 취소 → 다시 완료 — 이미 알린 그 사람에게는 또 알리지 않는다(담당자가 바뀌었으면 새 담당자에게 간다)
          if (ledger && ledger.notified_user_id && Number(ledger.notified_user_id) === Number(next.assignee_id)) return 'reopened_silent';
          await sendToNext('open', { next, prev: lastPrev || (await lastDonePrev(next.id)), actorUserId: ctx.actorUserId, prevCount: live });
          if (next.assignee_id) await affected('UPDATE task_baton_state SET notified_user_id = ? WHERE task_id = ?', [next.assignee_id, next.id]);
          outcome = 'opened_notified';
        } else if (cause === 'prev_canceled' || cause === 'prev_deleted') {
          await sendToNext(cause, { next, prev: ctx.prev || ctx.prevSnapshot, actorUserId: ctx.actorUserId, rest: true, prevGoneSnapshot: cause === 'prev_deleted' });
          outcome = 'opened_notified_cancel';
        }
      }
    }
  } else if (!open && ledger) {
    // 연결을 바꿔 막힌 것·앞이 다 사라진 것은 장부를 지운다(새 순서 = 새로 알림). 완료 취소는 줄을 남긴다(위 «또 알리지 않는다» 의 기억).
    //   완료 취소 때 다음 담당자에게 알리지 않는다(2026-12-22 Irene «다시 '잠김', 알림 안 보냄» — 옛 되돌림 알림을 뺌).
    const forget = ['link_changed', 'prev_canceled', 'prev_deleted'].includes(cause);
    const n = forget ? await affected('DELETE FROM task_baton_state WHERE task_id = ?', [next.id])
      : await affected('UPDATE task_baton_state SET relocked_at = NOW() WHERE task_id = ? AND relocked_at IS NULL', [next.id]);
    if (n === 1 && wasOpen) outcome = 'relocked';
    if (n === 1 && !silent && forget && cause !== 'link_changed') {
      await sendToNext(cause, { next, prev: ctx.prev || ctx.prevSnapshot, actorUserId: ctx.actorUserId, prevGoneSnapshot: cause === 'prev_deleted' });
      outcome = 'relocked_notified_cancel';
    }
  } else if (!silent && (cause === 'prev_canceled' || cause === 'prev_deleted')) {
    await sendToNext(cause, { next, prev: ctx.prev || ctx.prevSnapshot, actorUserId: ctx.actorUserId, prevGoneSnapshot: cause === 'prev_deleted' });
    outcome = 'notified_cancel';
  }
  return outcome;
}

async function lastDonePrev(nextId) {
  const { TaskBatonLink, Task } = require('../../models');
  const links = await TaskBatonLink.findAll({ where: { next_task_id: nextId }, attributes: ['prev_task_id'], raw: true });
  if (!links.length) return null;
  const { TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  return Task.findOne({
    where: { id: { [Op.in]: links.map((l) => l.prev_task_id) }, status: { [Op.in]: ['done_feedback', 'completed'] } },
    attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status'])],
    order: [['updated_at', 'DESC']],
  });
}

function signal(tasks, actorUserId) {
  const { broadcastTask } = require('../taskTransition');
  for (const t of tasks) if (t) broadcastTask(t, 'task:updated', actorUserId || null);
}

/** 상태가 바뀐 업무 하나 — 앞으로서의 연결(다음 업무들)과 다음으로서의 연결(자기 장부)을 본다. */
async function onStatusChanged({ taskId, from, to, actorUserId }) {
  const { TaskBatonLink } = require('../../models');
  const [asPrev, asNext] = await Promise.all([
    TaskBatonLink.findAll({ where: { prev_task_id: taskId }, attributes: ['id', 'next_task_id'], raw: true }),
    TaskBatonLink.count({ where: { next_task_id: taskId } }),
  ]);
  if (!asPrev.length && !asNext) return { skipped: true };
  const out = {};
  if (asPrev.length) {
    let cause = null;
    const fromDone = isDone(from); const toDone = isDone(to);
    if (to === GONE) cause = 'prev_canceled';
    else if (from === GONE) cause = toDone ? 'prev_done' : 'link_changed';
    else if (!fromDone && toDone) cause = 'prev_done';
    else if (fromDone && !toDone) cause = 'prev_reverted';
    if (cause) {
      const prev = await loadTask(taskId);
      if (cause === 'prev_done') {
        // 앞이 끝나면 그 연결의 어긋남 경고 횟수를 되돌린다 — 나중에 다시 어긋나면 다시 3일(§5-3).
        const { TaskBatonLink: L } = require('../../models');
        await L.update({ warn_count: 0, last_warned_on: null }, { where: { prev_task_id: taskId } }).catch(() => {});
      }
      for (const l of asPrev) {
        try { out[l.next_task_id] = await reevaluate(l.next_task_id, cause, { actorUserId, prev }); }
        catch (e) { console.warn('[taskBaton reevaluate]', l.next_task_id, e.message); }
      }
    }
    // 다음 업무들의 칩이 바뀌었을 수 있다 — 신호(열린 목록·상세가 다시 읽는다)
    const { Task } = require('../../models');
    const nexts = await Task.findAll({ where: { id: { [Op.in]: asPrev.map((l) => l.next_task_id) } }, attributes: ['id', 'business_id', 'project_id'] });
    signal(nexts, actorUserId);
  }
  if (asNext) {
    try { out.self = await reevaluate(taskId, 'self_changed', { actorUserId }); } catch (e) { console.warn('[taskBaton self]', e.message); }
  }
  return out;
}

/** 앞 업무의 진행률이 100 이 됐거나 100 에서 내려왔다(상태는 그대로) — 다음 업무 칩의 까닭(«완료를 안 누름»)이 바뀐다. 신호만. */
async function onProgressCrossed({ taskId, actorUserId }) {
  const { TaskBatonLink, Task } = require('../../models');
  const rows = await TaskBatonLink.findAll({ where: { prev_task_id: taskId }, attributes: ['next_task_id'], raw: true });
  if (!rows.length) return;
  signal(await Task.findAll({ where: { id: { [Op.in]: rows.map((r) => r.next_task_id) } }, attributes: ['id', 'business_id', 'project_id'] }), actorUserId);
}

/** 앞 업무가 지워졌다(연결 줄은 CASCADE 로 이미 없다). snapshot = 지우기 직전 업무 값. */
async function onPrevGone({ snapshot, nextIds, actorUserId }) {
  const out = {};
  for (const id of nextIds || []) {
    try { out[id] = await reevaluate(id, 'prev_deleted', { actorUserId, prevSnapshot: snapshot }); }
    catch (e) { console.warn('[taskBaton prevGone]', id, e.message); }
  }
  const { Task } = require('../../models');
  if (nextIds && nextIds.length) signal(await Task.findAll({ where: { id: { [Op.in]: nextIds } }, attributes: ['id', 'business_id', 'project_id'] }), actorUserId);
  return out;
}

/**
 * 이 업무가 «끝남» 이 되면 열림 알림을 받게 될 사람 — 같은 일로 가는 «완료» 알림에서 뺀다(§5-2, 한 통만).
 * 판정: 이 업무를 앞으로 둔 다음 업무 중 닫히지 않았고, 나머지 살아 있는 앞이 모두 끝난 것의 담당자.
 */
async function batonRecipientsOnDone(prevTaskId) {
  const out = new Set();
  try {
    const { TaskBatonLink, Task } = require('../../models');
    const links = await TaskBatonLink.findAll({ where: { prev_task_id: prevTaskId }, attributes: ['next_task_id'], raw: true });
    for (const l of links) {
      const next = await Task.findByPk(l.next_task_id, { attributes: ['id', 'status', 'assignee_id'], raw: true });
      if (!next || !next.assignee_id || CLOSED.has(next.status)) continue;
      const others = (await prevStatusesOf(next.id)).filter((r) => Number(r.id) !== Number(prevTaskId)).map((r) => r.status);
      if (others.filter((s) => s !== GONE).every(isDone)) out.add(Number(next.assignee_id));
    }
  } catch (e) { console.warn('[taskBaton recipients]', e.message); }
  return out;
}

/** 이 업무가 취소되면 «앞 업무 취소» 알림을 받을 사람 — 취소 알림 명단에서 뺀다(§5-2). */
async function batonRecipientsOnCancel(prevTaskId) {
  const out = new Set();
  try {
    const { TaskBatonLink, Task } = require('../../models');
    const links = await TaskBatonLink.findAll({ where: { prev_task_id: prevTaskId }, attributes: ['next_task_id'], raw: true });
    if (!links.length) return out;
    const rows = await Task.findAll({ where: { id: { [Op.in]: links.map((l) => l.next_task_id) } }, attributes: ['status', 'assignee_id'], raw: true });
    for (const r of rows) if (r.assignee_id && !CLOSED.has(r.status)) out.add(Number(r.assignee_id));
  } catch (e) { console.warn('[taskBaton recipients cancel]', e.message); }
  return out;
}

module.exports = { onStatusChanged, onProgressCrossed, lastDonePrev, workspaceName, whoName, onPrevGone, reevaluate, batonRecipientsOnDone, batonRecipientsOnCancel };
