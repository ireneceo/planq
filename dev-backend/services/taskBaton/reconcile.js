// 이어지는 업무(바통) — 하루 한 번 대조 (docs/TASK_BATON_DESIGN.md §4-5)
//   훅을 거치지 않는 저장(직접 SQL·일괄 수정)이 생겨도 사람이 영영 모르는 일이 없게 — «열렸는데 장부가 없는 다음 업무» 를 찾아
//   늦은 열림 알림 1통. 찾은 건수를 로그에 남긴다 — 0 이 아니면 훅을 우회하는 길이 생겼다는 신호다.
//   부르는 곳: dailyBriefCron 틱(서버 하루 한 번 — 아래 lastRunOn).
// cronalive-exempt: 연결 행은 지운 워크스페이스에서도 알림을 보내지 않는다 — aliveBusinessWhere 로 거른다(아래).
const { Op } = require('sequelize');

let lastRunOn = null;

async function reconcile(now = new Date(), { force = false } = {}) {
  const day = now.toISOString().slice(0, 10);
  if (!force && lastRunOn === day) return null;
  lastRunOn = day;
  const { sequelize } = require('../../config/database');
  const { aliveBusinessWhere } = require('../workspaceAlive');
  const { Business } = require('../../models');
  const alive = await Business.findAll({ where: aliveBusinessWhere(), attributes: ['id'], raw: true });
  const aliveIds = new Set(alive.map((b) => b.id));
  const [rows] = await sequelize.query(`
    SELECT DISTINCT l.next_task_id AS id, l.business_id
      FROM task_baton_links l
      JOIN tasks n ON n.id = l.next_task_id
      LEFT JOIN task_baton_state s ON s.task_id = l.next_task_id
     WHERE (s.task_id IS NULL OR s.relocked_at IS NOT NULL)
       AND n.status NOT IN ('completed','canceled','done_feedback')
     LIMIT 1000`);
  const { reevaluate } = require('./events');
  let late = 0;
  for (const r of rows) {
    if (!aliveIds.has(r.business_id)) continue;
    try {
      const o = await reevaluate(r.id, 'reconcile', {});
      if (String(o).startsWith('opened')) late += 1;
    } catch (e) { console.warn('[taskBaton reconcile]', r.id, e.message); }
  }
  if (late) console.warn(`[taskBaton reconcile] 훅이 놓친 열림 ${late}건 — 늦은 알림을 보냈다(훅 우회 저장이 있는지 볼 것)`);
  return { checked: rows.length, late };
}

module.exports = { reconcile };
