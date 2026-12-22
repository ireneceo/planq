// 이어지는 업무(바통) — 아침 «순서 어긋남» 묶음 (docs/TASK_BATON_DESIGN.md §5-3)
//   도는 때: services/dailyBriefCron 이 사람마다 아침 창을 판정하는 그 자리(새 크론 없음). 사람 × 워크스페이스 하루 한 번은
//   daily_brief_sends 자리 잡기(claim)가 보장한다.
//   받는 사람: 앞 업무 담당자 + 그 프로젝트 책임자(projects.owner_user_id). 그 사람이 볼 수 있는 앞 업무만 센다.
//   같은 연결은 최대 3일(warn_count) — 하루에 한 번만 오른다(last_warned_on). 앞이 끝나면 events 가 0 으로 되돌린다.
const { Op } = require('sequelize');
const { attachBatonStates } = require('./state');
const { composeSlip } = require('./messages');

const MAX_DAYS = 3;

/** 이 워크스페이스의 «순서 어긋남» 연결 — 틱마다 워크스페이스당 한 번 계산(cache). */
async function slipLinksOf(businessId, today, cache) {
  const key = `${businessId}:${today}`;
  if (cache && cache.has(key)) return cache.get(key);
  const { TaskBatonLink, Task, Project } = require('../../models');
  const links = await TaskBatonLink.findAll({
    where: {
      business_id: businessId,
      [Op.or]: [{ warn_count: { [Op.lt]: MAX_DAYS } }, { last_warned_on: today }],
    },
    attributes: ['id', 'prev_task_id', 'next_task_id', 'warn_count', 'last_warned_on'], raw: true,
  });
  let out = [];
  if (links.length) {
    const { TASK_VIS_ATTRS } = require('../../middleware/access_scope');
    const ids = [...new Set(links.flatMap((l) => [l.prev_task_id, l.next_task_id]))];
    const rows = await Task.findAll({
      where: { id: { [Op.in]: ids }, business_id: businessId },
      attributes: [...new Set([...TASK_VIS_ATTRS, 'title', 'status', 'start_date', 'due_date'])],
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const nextPlain = [...new Set(links.map((l) => l.next_task_id))].map((id) => byId.get(id)).filter(Boolean).map((r) => r.get({ plain: true }));
    await attachBatonStates(nextPlain, { businessId, today });
    const slipNext = new Map(nextPlain.filter((t) => t.baton_state === 'slip').map((t) => [t.id, t.baton_reason]));
    const projIds = [...new Set(rows.map((r) => r.project_id).filter(Boolean))];
    const projOwner = new Map();
    if (projIds.length) {
      const ps = await Project.findAll({ where: { id: { [Op.in]: projIds } }, attributes: ['id', 'owner_user_id'], raw: true });
      for (const p of ps) projOwner.set(p.id, p.owner_user_id || null);
    }
    out = links.filter((l) => {
      if (!slipNext.has(l.next_task_id)) return false;
      const prev = byId.get(l.prev_task_id);
      return prev && !['done_feedback', 'completed', 'canceled'].includes(prev.status);
    }).map((l) => {
      const prev = byId.get(l.prev_task_id);
      return { link: l, prev, next: byId.get(l.next_task_id), reason: slipNext.get(l.next_task_id), ownerId: prev.project_id ? projOwner.get(prev.project_id) : null };
    });
  }
  if (cache) cache.set(key, out);
  return out;
}

/**
 * 한 사람 몫 — 그 사람에게 갈 어긋남 항목을 모으고 경고 횟수를 올린다.
 * @returns {Promise<{ count, compose:(lang)=>{title,body,cta}, link }|null>}
 */
async function collectFor(userId, businessId, today, cache) {
  const all = await slipLinksOf(businessId, today, cache);
  if (!all.length) return null;
  const { canAccessTask, getUserScope } = require('../../middleware/access_scope');
  const scope = await getUserScope(userId, businessId);
  const mine = [];
  for (const it of all) {
    const isMine = Number(it.prev.assignee_id) === Number(userId) || (it.ownerId && Number(it.ownerId) === Number(userId));
    if (!isMine) continue;
    if (!(await canAccessTask(userId, it.prev, scope))) continue;
    mine.push(it);
  }
  if (!mine.length) return null;
  const { TaskBatonLink } = require('../../models');
  // 하루 한 번만 오른다 — 같은 날 두 번째 받는 사람(프로젝트 책임자)은 올리지 않는다.
  await TaskBatonLink.update(
    { warn_count: require('sequelize').literal('warn_count + 1'), last_warned_on: today },
    { where: { id: { [Op.in]: mine.map((m) => m.link.id) }, [Op.or]: [{ last_warned_on: null }, { last_warned_on: { [Op.lt]: today } }] } },
  );
  const { getMemberDisplayNameByUser } = require('../displayName');
  const nameCache = new Map();
  const nameOf = async (uid) => {
    if (!nameCache.has(uid)) nameCache.set(uid, ((await getMemberDisplayNameByUser(businessId, uid)) || {}).name || null);
    return nameCache.get(uid);
  };
  const items = [];
  for (const m of mine) {
    const nextVisible = await canAccessTask(userId, m.next, scope);
    items.push({
      prev: m.prev.title,
      next: nextVisible ? m.next.title : '…',
      nextWho: nextVisible && m.next.assignee_id ? await nameOf(m.next.assignee_id) : null,
      // 어긋남의 까닭 — 다음 업무가 이미 시작됐나(아니면 시작일이 지난 것) · 문구를 가른다(Fable 12-19 지적 3)
      nextStarted: !['not_started', 'waiting'].includes(m.next.status),
      reason: m.reason,
    });
  }
  const { appUrl } = require('../../utils/appUrl');
  return { count: items.length, compose: composeSlip(items), link: `${appUrl()}/tasks?task=${mine[0].next.id}` };
}

/** 아침 요약이 안 나갈 때 — 어긋남만 한 통(종류 'task'). */
async function sendAlone(userId, businessId, found, io = null) {
  const { notify } = require('../../routes/notifications');
  await notify({
    userId, businessId, eventKind: 'task',
    title: (lang) => found.compose(lang).title,
    body: (lang) => found.compose(lang).body,
    ctaLabel: (lang) => found.compose(lang).cta,
    link: found.link, tag: `baton-slip-${businessId}`,
    ioApp: io || null,
  });
}

module.exports = { collectFor, sendAlone, slipLinksOf, MAX_DAYS };
