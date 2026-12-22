// services/todo/batonBucket.js — 확인필요의 «이어지는 업무» 두 갈래 (2026-12-22 · docs/TASK_BATON_DESIGN.md §12-2)
//   ① baton_ready        — 앞 업무가 모두 끝나 내가 시작할 차례. 시작하거나 완료하면 내려간다.
//   ② baton_next_waiting — 내 업무가 안 끝났는데 다음 사람 시작일이 3일 안(지난 것 포함).
//   ★ type 'task' — total·Q task 배지·get_attention_items 가 같은 공식(all.filter)으로 센다. 따로 더하지 않는다.
//   ★ 한 업무 = 한 버킷(숫자 배지 계약 3) — 이미 다른 까닭으로 올라온 업무는 새 줄 대신 그 줄의 설명에 덧붙인다.
//   고객에게는 만들지 않는다(고객 화면엔 이어지는 업무가 없다).
const { Op } = require('sequelize');
const { COLLECT_LIMIT, safeToIso } = require('./common');

const SOON_DAYS = 3;
const T = (lang, ko, en) => (lang === 'en' ? en : ko);
const md = (d) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;

/**
 * @param {object[]} items collectTasks 가 이미 모은 것(같은 업무 판정 · 설명 덧붙이기)
 * @param {{ dueOf:(v)=>Date|null }} h 마감 → 시각(collectTasks 와 같은 함수)
 */
async function collectBaton(businessId, userId, lang, items, { dueOf }) {
  const { TaskBatonLink, TaskBatonState, Task } = require('../../models');
  const { attachBatonStates, todayOf, ymd, DONE, GONE, NOT_STARTED } = require('../taskBaton/state');
  const { canAccessTask, getUserScope, TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  const attributes = [...new Set([...TASK_VIS_ATTRS, 'title', 'status', 'start_date', 'due_date'])];
  const myOpen = await Task.findAll({
    where: { business_id: businessId, assignee_id: userId, status: { [Op.notIn]: [...DONE, GONE] } }, attributes: ['id'], raw: true,
  });
  if (!myOpen.length) return [];
  const myIds = myOpen.map((t) => t.id);
  const links = await TaskBatonLink.findAll({
    where: { business_id: businessId, [Op.or]: [{ next_task_id: { [Op.in]: myIds } }, { prev_task_id: { [Op.in]: myIds } }] },
    attributes: ['prev_task_id', 'next_task_id'], raw: true,
  });
  if (!links.length) return [];
  const today = await todayOf(businessId);
  const scope = await getUserScope(userId, businessId);
  const { whoName, lastDonePrev } = require('../taskBaton/events');
  const itemOf = (id) => items.find((it) => it.drawer && it.drawer.kind === 'task' && Number(it.drawer.id) === Number(id));
  // context_line — 이 안내는 «누가 · 어떤 업무 · 언제» 가 전부라 윗줄에서 잘리면 뜻이 없다 → 화면이 제목 아래 줄로 다 보여 준다(2026-12-22)
  const addNote = (it, text) => { it.context = it.context ? `${it.context} · ${text}` : text; it.context_line = true; };
  const out = [];
  const mySet = new Set(myIds);

  // ① 내 차례
  const nextIds = [...new Set(links.filter((l) => mySet.has(l.next_task_id)).map((l) => l.next_task_id))];
  const nextRows = nextIds.length ? await Task.findAll({ where: { id: { [Op.in]: nextIds }, status: { [Op.in]: [...NOT_STARTED] } }, attributes, order: [['due_date', 'ASC'], ['id', 'ASC']], limit: COLLECT_LIMIT }) : [];
  const nextPlain = nextRows.map((r) => r.get({ plain: true }));
  await attachBatonStates(nextPlain, { businessId, today });
  const ready = nextPlain.filter((t) => t.baton_state === 'ready');
  const openedAt = new Map((ready.length ? await TaskBatonState.findAll({ where: { task_id: { [Op.in]: ready.map((t) => t.id) } }, attributes: ['task_id', 'opened_at'], raw: true }) : []).map((r) => [r.task_id, r.opened_at]));
  for (const t of ready) {
    const exist = itemOf(t.id);
    if (exist) { addNote(exist, T(lang, '앞 업무가 끝나 시작할 수 있어요', 'The previous task is finished — you can start')); continue; }
    const prev = await lastDonePrev(t.id);
    const see = prev && await canAccessTask(userId, prev, scope);
    const who = see ? await whoName(businessId, prev, null) : null;
    const due = dueOf(t.due_date);
    out.push({
      id: `task-${t.id}-baton_ready`, stage: null, type: 'task', verb: 'baton_ready',
      priority: due && due < new Date() ? 'urgent' : 'today',
      subject: t.title,
      context: see ? T(lang, `앞 업무 «${prev.title}»${who ? `(${who})` : ''} 끝남`, `Previous task "${prev.title}"${who ? ` (${who})` : ''} is finished`) : T(lang, '앞 업무 끝남', 'Previous task is finished'), context_line: true,
      dueAt: due ? due.toISOString() : null, createdAt: safeToIso(openedAt.get(t.id)),
      actor: who ? { name: who } : null, drawer: { kind: 'task', id: t.id },
    });
  }

  // ② 다음 사람이 기다림 — 다음 업무가 아직 시작 전 · 담당자가 나 아닌 사람 · 시작일(없으면 마감일)이 3일 안
  const waitLinks = links.filter((l) => mySet.has(l.prev_task_id));
  if (waitLinks.length) {
    const limitDay = new Date(Date.parse(`${today}T00:00:00Z`) + SOON_DAYS * 86400000).toISOString().slice(0, 10);
    const rows = await Task.findAll({ where: { id: { [Op.in]: waitLinks.map((l) => l.next_task_id) }, status: { [Op.in]: [...NOT_STARTED] }, assignee_id: { [Op.ne]: userId, [Op.not]: null } }, attributes });
    const byPrev = new Map();
    for (const l of waitLinks) {
      const n = rows.find((r) => r.id === l.next_task_id);
      const day = n && (ymd(n.start_date) || ymd(n.due_date));
      if (!day || day > limitDay) continue;
      byPrev.set(l.prev_task_id, [...(byPrev.get(l.prev_task_id) || []), { n, day, isStart: !!ymd(n.start_date) }]);
    }
    const prevRows = byPrev.size ? await Task.findAll({ where: { id: { [Op.in]: [...byPrev.keys()] } }, attributes: ['id', 'title', 'due_date'], limit: COLLECT_LIMIT }) : [];
    for (const p of prevRows) {
      const list = byPrev.get(p.id).sort((a, b) => (a.day < b.day ? -1 : 1));
      const { n, day, isStart } = list[0];
      const see = await canAccessTask(userId, n, scope);
      const who = await whoName(businessId, n, null);
      const more = list.length > 1 ? T(lang, ` 외 ${list.length - 1}건`, ` +${list.length - 1} more`) : '';
      const when = isStart ? T(lang, `시작일 ${md(day)}`, `starts ${md(day)}`) : T(lang, `마감 ${md(day)}`, `due ${md(day)}`);
      const text = see
        ? T(lang, `${who || '다음 담당자'} 님 «${n.title}»${more}, ${when}`, `${who || 'Next person'}: "${n.title}"${more}, ${when}`)
        : T(lang, `다음 담당자${more}, ${when}`, `Next person${more}, ${when}`);
      const exist = itemOf(p.id) || out.find((it) => Number(it.drawer.id) === Number(p.id));
      if (exist) { addNote(exist, T(lang, `다음 사람이 기다려요 — ${text}`, `Next person is waiting — ${text}`)); continue; }
      const due = dueOf(p.due_date);
      out.push({
        id: `task-${p.id}-baton_next_waiting`, stage: null, type: 'task', verb: 'baton_next_waiting',
        priority: day <= today || (due && due < new Date()) ? 'urgent' : 'today',
        subject: p.title, context: text, context_line: true,
        dueAt: due ? due.toISOString() : null, createdAt: null,
        actor: see && who ? { name: who } : null, drawer: { kind: 'task', id: p.id },
      });
    }
  }
  return out;
}

module.exports = { collectBaton, SOON_DAYS };
