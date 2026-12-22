// 이어지는 업무(바통) — 칩 계산 한 곳 (docs/TASK_BATON_DESIGN.md §4-1, 2026-12-19)
//   ★ 서버만 계산한다. 화면은 받은 값(baton_state)을 그리기만 한다 — 같은 식을 화면에 또 쓰지 않는다.
//   ★ 업무 상태(tasks.status)는 바꾸지 않는다 — «막힘/열림/어긋남» 은 연결과 앞 업무 상태로 그때그때 계산한다
//     (지금 `waiting` = «요청 확인 뒤 시작 전» 뜻이라 거기에 «막힘» 을 얹지 않는다 — 결정 A).
const { Op } = require('sequelize');

const DONE = new Set(['done_feedback', 'completed']);          // 끝남 — 확인자 있으면 승인완료 때 넘긴다(결정 B)
const GONE = 'canceled';                                       // 취소된 앞 = «없는 것»(선은 흐리게, 판정에서 뺌 — 결정 C)
const NOT_STARTED = new Set(['not_started', 'waiting']);
const CLOSED = new Set(['completed', 'canceled', 'done_feedback']);
const STATES = ['locked', 'ready', 'slip'];

const isDone = (s) => DONE.has(s);

function ymd(v) {
  if (!v) return null;
  if (typeof v === 'string') return v.slice(0, 10);
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** «끝났다고 했는데 완료를 안 누름» — 진행률은 100인데 아직 일하는 단계로 남아 있다(확인자 있는 업무는 100 이어도 저절로 안 닫힌다). */
const SAID_DONE_FROM = new Set(['not_started', 'waiting', 'in_progress']);
const saidDone = (p) => Number(p.progress_percent) >= 100 && SAID_DONE_FROM.has(p.status);

/**
 * 칩 값과 어긋난 까닭 — 한 함수(2026-12-22 까닭 추가).
 *   state: 'locked'(잠김) · 'ready'(시작 가능) · 'slip'(순서 어긋남) · null(칩 없음)
 *   reason(slip 일 때만): 'prev_not_closed'(끝났다고 했는데 완료를 안 누름) · 'started_early'(이 업무가 먼저 진행 중) · 'start_passed'(시작일이 됨)
 * @param {{status, start_date, due_date}} next
 * @param {(string|{status, progress_percent})[]} prevs 앞 업무들(상태 글자만 줘도 된다)
 * @param {string} today 'YYYY-MM-DD' (워크스페이스 시간대)
 */
function judge(next, prevs, today) {
  const none = { state: null, reason: null };
  if (!next || CLOSED.has(next.status)) return none;
  const live = (prevs || []).map((p) => (typeof p === 'string' ? { status: p } : p)).filter((p) => p && p.status !== GONE);
  if (!live.length) return none;
  const open = live.filter((p) => !isDone(p.status));
  if (!open.length) return NOT_STARTED.has(next.status) ? { state: 'ready', reason: null } : none;
  if (open.every(saidDone)) return { state: 'slip', reason: 'prev_not_closed' };
  if (next.status === 'on_hold') return { state: 'locked', reason: null };   // 멈춰 둔 업무 — 먼저 가고 있는 것이 아니다
  if (!NOT_STARTED.has(next.status)) return { state: 'slip', reason: 'started_early' };
  const startOn = ymd(next.start_date) || ymd(next.due_date);
  if (startOn && today && startOn <= today) return { state: 'slip', reason: 'start_passed' };
  return { state: 'locked', reason: null };
}
const batonState = (next, prevs, today) => judge(next, prevs, today).state;

/** 앞이 모두 끝나 «열렸나» — 알림 장부 판정용(살아 있는 앞 ≥ 1 ∧ 모두 끝남). */
function isOpen(prevStatuses) {
  const live = (prevStatuses || []).filter((s) => s !== GONE);
  return live.length > 0 && live.every(isDone);
}

async function todayOf(businessId) {
  const { Business } = require('../../models');
  const { todayInTz } = require('../../utils/datetime');
  const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
  return todayInTz((biz && biz.timezone) || 'Asia/Seoul');
}

/**
 * 목록 한 쪽 분량에 baton_state·baton_reason·baton_prev_count·baton_next_count 를 붙인다(연결 없으면 쿼리 1번).
 * viewer 를 주면 baton_blocker(아직 안 끝난 앞 업무 하나 — 칩 «잠김 · 앞 업무 이름»)도 — 못 보는 업무는 { hidden:true } 만(결정 L).
 *   viewer 없이 부르는 곳(실시간 방송)은 받는 사람이 여럿이라 이름을 싣지 않는다.
 * 고객에게 내보내는 응답에는 부르지 않는다(taskClientView BLOCKED_FIELDS 도 지운다).
 * @param {object[]} tasks plain JSON(id·status·start_date·due_date)
 */
async function attachBatonStates(tasks, { businessId, today, viewer } = {}) {
  const list = (tasks || []).filter((t) => t && t.id);
  for (const t of list) {
    t.baton_state = null; t.baton_reason = null; t.baton_prev_count = 0; t.baton_next_count = 0;
    if (viewer) t.baton_blocker = null;
  }
  if (!list.length) return tasks;
  const { TaskBatonLink, Task } = require('../../models');
  const ids = list.map((t) => Number(t.id));
  const links = await TaskBatonLink.findAll({
    where: { [Op.or]: [{ next_task_id: { [Op.in]: ids } }, { prev_task_id: { [Op.in]: ids } }] },
    attributes: ['prev_task_id', 'next_task_id'], raw: true,
  });
  if (!links.length) return tasks;
  const idSet = new Set(ids);
  const prevIds = [...new Set(links.filter((l) => idSet.has(l.next_task_id)).map((l) => l.prev_task_id))];
  const access = viewer ? require('../../middleware/access_scope') : null;
  const prevRows = prevIds.length ? await Task.findAll({
    where: { id: { [Op.in]: prevIds } },
    attributes: [...new Set([...(access ? access.TASK_VIS_ATTRS : []), 'id', 'title', 'status', 'progress_percent'])],
  }) : [];
  const prevOf = new Map(prevRows.map((r) => [r.id, r]));
  const bizId = businessId || list[0].business_id;
  const day = today || (bizId ? await todayOf(bizId) : new Date().toISOString().slice(0, 10));
  const scope = access && bizId ? await access.getUserScope(viewer.userId, bizId, viewer.platformRole) : null;
  const canSee = new Map();
  for (const t of list) {
    const mine = links.filter((l) => l.next_task_id === Number(t.id)).map((l) => prevOf.get(l.prev_task_id)).filter(Boolean);
    t.baton_prev_count = mine.length;
    t.baton_next_count = links.filter((l) => l.prev_task_id === Number(t.id)).length;
    if (!mine.length) continue;
    const j = judge(t, mine, day);
    t.baton_state = j.state; t.baton_reason = j.reason;
    if (!viewer || !['locked', 'slip'].includes(j.state)) continue;
    const open = mine.find((p) => p.status !== GONE && !isDone(p.status));
    if (!open) continue;
    if (!canSee.has(open.id)) canSee.set(open.id, await access.canAccessTask(viewer.userId, open, scope));
    t.baton_blocker = canSee.get(open.id) ? { id: open.id, title: open.title } : { hidden: true };
  }
  return tasks;
}

/** 한 업무의 칩 값(서버 내부·AI 도구용). */
async function stateOfTask(taskId, { today } = {}) {
  const { Task } = require('../../models');
  const t = await Task.findByPk(taskId, { attributes: ['id', 'business_id', 'status', 'start_date', 'due_date'], raw: true });
  if (!t) return null;
  await attachBatonStates([t], { businessId: t.business_id, today });
  return t;
}

/**
 * 상세 «흐름 줄» — 지금 업무에서 앞쪽·다음쪽으로 따라간 사슬(각 방향 최대 20단계 · 칸 최대 60개).
 * 볼 수 없는 업무는 { key, hidden:true, done, canceled } 만(제목·담당자·id 없음 — 결정 L).
 * @returns {{ current, nodes: object[], edges: {from,to}[], truncated }}
 */
async function flowOf(taskId, viewer) {
  const { TaskBatonLink, Task, User } = require('../../models');
  const { canAccessTask, getUserScope, TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  const { applyMemberDisplayName } = require('../displayName');
  const root = await Task.findByPk(taskId, { attributes: ['id', 'business_id'] });
  if (!root) return null;
  const businessId = root.business_id;
  const MAX_DEPTH = 20, MAX_NODES = 60;
  const seen = new Set([Number(taskId)]);
  const edges = [];
  const edgeKey = new Set();
  const walk = async (start, dir) => {
    let frontier = start;
    for (let depth = 0; depth < MAX_DEPTH && frontier.length && seen.size < MAX_NODES; depth += 1) {
      const where = dir === 'up' ? { next_task_id: { [Op.in]: frontier } } : { prev_task_id: { [Op.in]: frontier } };
      const rows = await TaskBatonLink.findAll({ where: { business_id: businessId, ...where }, attributes: ['prev_task_id', 'next_task_id'], raw: true });
      const nextFrontier = [];
      for (const r of rows) {
        const other = dir === 'up' ? r.prev_task_id : r.next_task_id;
        if (!seen.has(other)) {
          if (seen.size >= MAX_NODES) continue;
          seen.add(other); nextFrontier.push(other);
        }
        const k = `${r.prev_task_id}>${r.next_task_id}`;
        if (!edgeKey.has(k)) { edgeKey.add(k); edges.push({ from: r.prev_task_id, to: r.next_task_id }); }
      }
      frontier = nextFrontier;
    }
  };
  await walk([Number(taskId)], 'up');
  await walk([Number(taskId)], 'down');
  const ids = [...seen];
  const rows = await Task.findAll({
    where: { id: { [Op.in]: ids }, business_id: businessId },
    attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status', 'start_date', 'due_date'])],
    include: [{ model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false }],
  });
  const scope = await getUserScope(viewer.userId, businessId, viewer.platformRole);
  const visible = [];
  const hidden = [];
  for (const r of rows) {
    if (await canAccessTask(viewer.userId, r, scope)) visible.push(r.toJSON());
    else hidden.push(r);
  }
  await applyMemberDisplayName(visible, businessId, ['assignee']);
  await attachBatonStates(visible, { businessId });
  const keyOf = new Map();
  const nodes = [];
  hidden.forEach((r, i) => {
    const key = `h${i + 1}`;
    keyOf.set(r.id, key);
    nodes.push({ key, id: null, hidden: true, done: isDone(r.status), canceled: r.status === GONE });
  });
  for (const v of visible) {
    const key = `t${v.id}`;
    keyOf.set(v.id, key);
    nodes.push({
      key, id: v.id, hidden: false, title: v.title, status: v.status,
      done: isDone(v.status), canceled: v.status === GONE,
      assignee: v.assignee ? { id: v.assignee.id, name: v.assignee.name } : null,
      start_date: v.start_date || null, due_date: v.due_date || null,
      baton_state: v.baton_state, baton_reason: v.baton_reason,
    });
  }
  return {
    current: `t${Number(taskId)}`,
    nodes,
    edges: edges.filter((e) => keyOf.has(e.from) && keyOf.has(e.to)).map((e) => ({ from: keyOf.get(e.from), to: keyOf.get(e.to) })),
    truncated: seen.size >= MAX_NODES,
  };
}

module.exports = { judge, batonState, ymd, isOpen, isDone, attachBatonStates, stateOfTask, flowOf, todayOf, STATES, DONE, CLOSED, NOT_STARTED, GONE };
