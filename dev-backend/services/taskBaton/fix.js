// 이어지는 업무 — «순서 어긋남» 을 까닭과 함께 보여 주고 푸는 한 곳 (2026-12-22 · docs/TASK_BATON_DESIGN.md §12-3)
//   까닭·칩은 state.judge 가 정한다. 여기는 그 까닭에 맞는 단추(되돌리기 · 시작일 미루기 · 완료 부탁)만 맡는다.
//   실제 저장은 행동 계층(task_status_actions.changeStatus · task_actions.updateSchedule) — 권한·이력·알림이 화면 편집과 같다.
const { Op } = require('sequelize');
const { attachBatonStates, isDone, todayOf, ymd, GONE } = require('./state');

const DAY = 86400000;
const NUDGE_EVERY_MS = 24 * 3600 * 1000;
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

const fail = (error, status = 400, extra = {}) => ({ ok: false, error, status, ...extra });

/** 새 시작일 제안 — 안 끝난 앞 업무 마감의 다음 날(마감이 없거나 이미 지났으면 내일). */
function suggestStart(openPrevs, today) {
  const dues = openPrevs.map((p) => ymd(p.due_date)).filter(Boolean).sort();
  const last = dues[dues.length - 1];
  const tomorrow = addDays(today, 1);
  const after = last ? addDays(last, 1) : tomorrow;
  return after > tomorrow ? after : tomorrow;
}

/**
 * 어긋난 업무들의 까닭·앞 업무·누를 수 있는 단추 — 보는 사람 기준(못 보는 업무는 이름 없이).
 * @param {object[]} rows Task 인스턴스(다음 업무 후보)
 */
async function describe(rows, viewer, { businessId, today } = {}) {
  if (!rows.length) return [];
  const { TaskBatonLink, Task, User } = require('../../models');
  const { canAccessTask, getUserScope, TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  const { applyMemberDisplayName } = require('../displayName');
  const { canChangeStatus } = require('../actions/task_actions');
  const day = today || await todayOf(businessId);
  const plain = rows.map((r) => r.get({ plain: true }));
  await attachBatonStates(plain, { businessId, today: day });
  const slips = plain.filter((t) => t.baton_state === 'slip');
  if (!slips.length) return [];
  const links = await TaskBatonLink.findAll({ where: { next_task_id: { [Op.in]: slips.map((t) => t.id) } }, attributes: ['prev_task_id', 'next_task_id', 'nudged_at'], raw: true });
  const include = [{ model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false }];
  const attributes = [...new Set([...TASK_VIS_ATTRS, 'title', 'status', 'due_date', 'progress_percent'])];
  const prevRows = await Task.findAll({ where: { id: { [Op.in]: links.map((l) => l.prev_task_id) }, business_id: businessId }, attributes, include });
  const nextRows = new Map((await Task.findAll({ where: { id: { [Op.in]: slips.map((t) => t.id) } }, attributes: [...new Set([...attributes, 'start_date'])], include })).map((r) => [r.id, r]));
  const scope = await getUserScope(viewer.userId, businessId, viewer.platformRole);
  const actor = { userId: viewer.userId, platformRole: viewer.platformRole };
  const prevJson = new Map();
  for (const r of prevRows) prevJson.set(r.id, { ...r.toJSON(), __see: await canAccessTask(viewer.userId, r, scope), __can: await canChangeStatus(r, actor) });
  const nextJson = new Map([...nextRows].map(([id, r]) => [id, r.toJSON()]));
  await applyMemberDisplayName([...prevJson.values(), ...nextJson.values()], businessId, ['assignee']);

  const out = [];
  for (const s of slips) {
    const n = nextJson.get(s.id);
    const canNext = await canChangeStatus(nextRows.get(s.id), actor);
    const open = links.filter((l) => l.next_task_id === s.id)
      .map((l) => ({ l, p: prevJson.get(l.prev_task_id) })).filter((x) => x.p && x.p.status !== GONE && !isDone(x.p.status));
    out.push({
      task: { id: n.id, title: n.title, status: n.status, start_date: ymd(n.start_date), due_date: ymd(n.due_date), assignee: n.assignee ? { id: n.assignee.id, name: n.assignee.name } : null },
      reason: s.baton_reason,
      can_revert: s.baton_reason === 'started_early' && n.status === 'in_progress' && canNext,
      can_postpone: s.baton_reason === 'start_passed' && canNext,
      suggest_start: s.baton_reason === 'start_passed' ? suggestStart(open.map((x) => x.p), day) : null,
      blockers: open.map(({ l, p }) => (p.__see ? {
        id: p.id, title: p.title, status: p.status, progress_percent: Number(p.progress_percent) || 0, due_date: ymd(p.due_date),
        assignee: p.assignee ? { id: p.assignee.id, name: p.assignee.name } : null,
        is_mine: Number(p.assignee_id) === Number(viewer.userId),
        can_nudge: !!p.assignee_id && Number(p.assignee_id) !== Number(viewer.userId) && (canNext || p.__can),
        nudged_at: l.nudged_at && Date.now() - new Date(l.nudged_at).getTime() < NUDGE_EVERY_MS ? new Date(l.nudged_at).toISOString() : null,
      } : { hidden: true })),
    });
  }
  return out;
}

/** 한 업무의 어긋남(상세) — 어긋나지 않았으면 null */
async function slipOf(task, viewer) {
  return (await describe([task], viewer, { businessId: task.business_id }))[0] || null;
}

/** 프로젝트의 어긋난 업무들 — 볼 수 있는 것만 */
async function listProjectSlips({ businessId, projectId, viewer, scope }) {
  const { TaskBatonLink, Task } = require('../../models');
  const { taskListWhere, TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  const base = await taskListWhere(viewer.userId, businessId, scope);
  if (!base) return [];
  const nexts = await TaskBatonLink.findAll({ where: { business_id: businessId }, attributes: ['next_task_id'], group: ['next_task_id'], raw: true });
  if (!nexts.length) return [];
  const rows = await Task.findAll({
    where: { [Op.and]: [base, { business_id: businessId, project_id: projectId, id: { [Op.in]: nexts.map((x) => x.next_task_id) }, status: { [Op.notIn]: ['completed', 'canceled', 'done_feedback'] } }] },
    attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status', 'start_date', 'due_date'])],
    order: [['start_date', 'ASC'], ['id', 'ASC']],
  });
  return describe(rows, viewer, { businessId });
}

const fromAction = (r) => (r.ok ? { ok: true, data: r.data } : fail(r.code, r.http || 400));

/** [시작 전으로 되돌리기] */
async function revertStart(task, actor) {
  if (task.status !== 'in_progress') return fail('not_in_progress', 409);
  return fromAction(await require('../actions/task_status_actions').changeStatus(task, actor, { status: 'not_started' }));
}

/** [시작일 미루기] — 기간이 있으면 길이를 지켜 마감도 같이 민다. 시작일이 없는 업무는 마감이 «시작 기준» 이라 마감만 옮긴다. */
async function postpone(task, actor, { startDate }) {
  const to = String(startDate || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || Number.isNaN(Date.parse(`${to}T00:00:00Z`)) || new Date(`${to}T00:00:00Z`).toISOString().slice(0, 10) !== to) return fail('invalid_date');
  if (to <= await todayOf(task.business_id)) return fail('start_must_be_future');
  const s = ymd(task.start_date); const e = ymd(task.due_date);
  const patch = {};
  if (s) {
    patch.start_date = to;
    if (e) { const len = Math.max(0, Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / DAY)); patch.due_date = addDays(to, len); }
  } else patch.due_date = to;
  return fromAction(await require('../actions/task_actions').updateSchedule(task, actor, patch));
}

/** [완료 부탁 보내기] — 앞 담당자에게 알림 한 통. 같은 연결은 하루 한 번(동시에 눌러도 한 통 — 조건부 UPDATE 의 바뀐 줄 수). */
async function nudge(next, prevId, actor) {
  const { TaskBatonLink, Task } = require('../../models');
  const { canAccessTask, getUserScope, TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  const { canChangeStatus } = require('../actions/task_actions');
  const link = await TaskBatonLink.findOne({ where: { business_id: next.business_id, prev_task_id: Number(prevId) || 0, next_task_id: next.id } });
  if (!link) return fail('not_found', 404);
  const prev = await Task.findOne({ where: { id: link.prev_task_id, business_id: next.business_id }, attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status'])] });
  const scope = await getUserScope(actor.userId, next.business_id, actor.platformRole);
  if (!prev || !(await canAccessTask(actor.userId, prev, scope))) return fail('not_found', 404);
  if (!(await canChangeStatus(next, actor)) && !(await canChangeStatus(prev, actor))) return fail('baton_forbidden', 403);
  if (isDone(prev.status) || prev.status === GONE) return fail('already_done', 409);
  if (!prev.assignee_id) return fail('no_assignee', 409);
  if (Number(prev.assignee_id) === Number(actor.userId)) return fail('own_task', 409);
  const [won] = await TaskBatonLink.update({ nudged_at: new Date() }, {
    where: { id: link.id, [Op.or]: [{ nudged_at: null }, { nudged_at: { [Op.lt]: new Date(Date.now() - NUDGE_EVERY_MS) } }] },
  });
  if (!won) return fail('already_nudged', 409);
  const { whoName, workspaceName } = require('./events');
  const { composeNudge } = require('./messages');
  const { getMemberDisplayNameByUser } = require('../displayName');
  const nextHidden = !(await canAccessTask(prev.assignee_id, next).catch(() => false));
  const msg = composeNudge({
    prev: prev.title, next: next.title, nextHidden,
    who: ((await getMemberDisplayNameByUser(next.business_id, actor.userId)) || {}).name || null,
  });
  const { appUrl } = require('../../utils/appUrl');
  const { notify } = require('../../routes/notifications');
  const sent = await notify({
    userId: prev.assignee_id, businessId: next.business_id, eventKind: 'task',
    title: (lang) => msg(lang).title, body: (lang) => msg(lang).body, ctaLabel: (lang) => msg(lang).cta,
    link: `${appUrl()}/tasks?task=${prev.id}`, workspaceName: await workspaceName(next.business_id), tag: `task:${prev.id}`,
    actorUserId: actor.userId, entityType: 'task', entityId: prev.id,
  }).catch((e) => { console.warn('[taskBaton nudge]', e.message); return null; });
  if (!sent || !(sent.inbox || sent.push || sent.email)) {
    await TaskBatonLink.update({ nudged_at: null }, { where: { id: link.id } });   // 안 갔는데 «보냄» 으로 하루 막지 않는다
    return fail('not_delivered', 409);
  }
  return { ok: true, data: { sent_to: await whoName(next.business_id, prev, null), nudged_at: new Date().toISOString() } };
}

module.exports = { suggestStart, describe, slipOf, listProjectSlips, revertStart, postpone, nudge, addDays };
