// 사용 통계 — 워크스페이스 «처음 한 시각» 표지(adoption_milestones · user_id 0) 채우기
//   (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «최종 지표 정의 — 흐름» · Fable 차단 8·9)
//
// ★ 한 번 들어간 표지는 바꾸지 않는다(INSERT IGNORE) — 원천이 지워지거나(업무 hard delete) 뒤집혀도(멤버 제거) 처음 한 시각은 남는다.
// ★ 유료·체험 종료·가입·워크스페이스 생성은 표지로 저장하지 않는다 — 정본 칸(payments·businesses)이 있다(환불 뒤 숫자가 갈라지지 않게).
// ★ 시각 출처:
//   - MIN(created_at) 으로 시각을 구할 수 있는 표지 → 그 시각 · source 'observed'(걸린 날에 쓴다)
//   - 단계 완료(stage_n_done, 주인 기준 core 줄) → 시각을 되메울 수 없다. 처음 채우기(초기화 날) 전에 만들어진 워크스페이스는
//     reached_at = 처음 관측일 · source 'backfill'(도달 수에만, 걸린 날에서 뺀다). 그 뒤 만들어진 곳은 매일 관측 → 'observed'(하루 단위 정확도).
// cronalive-exempt: 흐름 통계는 지운 워크스페이스도 «삭제됨» 으로 센다(코호트 분모 — Fable 판정). 표지 행만 쓰고 그 워크스페이스에 아무것도 보내지 않는다. 단계 판정(getAdoptionStages)은 살아 있는 곳만.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { getAdoptionStages, STAGE_COUNT } = require('../adoptionStages');

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

// 표지 키 → 워크스페이스별 MIN 시각 SQL (GROUP BY business_id · 결과 칸 biz, at)
const MIN_SQL = {
  first_task: 'SELECT business_id biz, MIN(created_at) at FROM tasks GROUP BY business_id',
  first_member_invited: `SELECT bm.business_id biz, MIN(bm.invited_at) at FROM business_members bm
      JOIN businesses b ON b.id = bm.business_id
     WHERE bm.invited_at IS NOT NULL AND bm.role IN ('admin','member') AND (bm.user_id IS NULL OR bm.user_id <> b.owner_id)
     GROUP BY bm.business_id`,
  // 여정 화면 first_member_joined 와 같은 술어 + AI 계정 제외
  first_member_joined: `SELECT bm.business_id biz, MIN(COALESCE(bm.joined_at, bm.created_at)) at FROM business_members bm
      JOIN businesses b ON b.id = bm.business_id
      JOIN users u ON u.id = bm.user_id AND u.is_ai = 0
     WHERE bm.role IN ('admin','member') AND bm.user_id <> b.owner_id
     GROUP BY bm.business_id`,
  // 사람이 쓴 첫 글 — 안내방(platform) 제외
  first_message: `SELECT c.business_id biz, MIN(m.created_at) at FROM messages m JOIN conversations c ON c.id = m.conversation_id
     WHERE m.is_ai = 0 AND m.kind = 'text' AND c.channel_type <> 'platform' GROUP BY c.business_id`,
  // clientQuota.registeredClientWhere 와 같은 술어(문의 고객 prospect 제외)
  first_client: `SELECT business_id biz, MIN(created_at) at FROM clients
     WHERE (status IS NULL OR status <> 'prospect') GROUP BY business_id`,
  first_invoice: 'SELECT business_id biz, MIN(created_at) at FROM invoices GROUP BY business_id',
};

const STAGE_KEYS = Array.from({ length: STAGE_COUNT }, (_, i) => `stage_${i + 1}_done`);
const MILESTONE_KEYS = [...Object.keys(MIN_SQL), ...STAGE_KEYS];

async function insertIgnore(rows) {
  if (!rows.length) return 0;
  let n = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const [res] = await sequelize.query(
      `INSERT IGNORE INTO adoption_milestones (business_id, user_id, milestone_key, reached_at, source) VALUES ${chunk.map(() => '(?, 0, ?, ?, ?)').join(',')}`,
      { replacements: chunk.flatMap((r) => [r.biz, r.key, r.at, r.source]) });
    n += Number((res && res.affectedRows) || 0);
  }
  return n;
}

/** 처음 채운 날(초기화) — usage_rollup_days('milestones_init', 날, 0). 없으면 지금으로 만든다. */
async function initDate(now) {
  const rows = await q("SELECT usage_date d, done_at FROM usage_rollup_days WHERE rollup = 'milestones_init' AND business_id = 0 LIMIT 1");
  if (rows.length) return new Date(rows[0].done_at);
  await sequelize.query("INSERT IGNORE INTO usage_rollup_days (rollup, usage_date, business_id, done_at) VALUES ('milestones_init', :d, 0, :now)",
    { replacements: { d: now.toISOString().slice(0, 10), now } });
  return now;
}

/**
 * 하루 1번(새벽). 멱등 — 같은 날 두 번 돌려도 새로 들어가는 줄 0.
 * @param {{ now?: Date, businessIds?: number[] }} opts businessIds = 시험용 범위 좁히기
 */
async function fillMilestones(opts = {}) {
  const now = opts.now instanceof Date ? opts.now : new Date();
  const only = Array.isArray(opts.businessIds) && opts.businessIds.length ? new Set(opts.businessIds.map(Number)) : null;
  const init = await initDate(now);
  const out = { inserted: 0, stage_checked: 0 };

  const minRows = [];
  for (const [key, sql] of Object.entries(MIN_SQL)) {
    for (const r of await q(sql)) {
      if (!r.at || !r.biz) continue;
      if (only && !only.has(Number(r.biz))) continue;
      minRows.push({ biz: Number(r.biz), key, at: new Date(r.at), source: 'observed' });
    }
  }
  out.inserted += await insertIgnore(minRows);

  // 단계 완료 — 살아 있는 워크스페이스 중 아직 모든 단계 표지가 없는 곳만(주인 기준).
  const have = await q(`SELECT business_id biz, COUNT(*) n FROM adoption_milestones
     WHERE user_id = 0 AND milestone_key IN (:keys) GROUP BY business_id`, { keys: STAGE_KEYS });
  const full = new Set(have.filter((r) => Number(r.n) >= STAGE_COUNT).map((r) => Number(r.biz)));
  const bizRows = await q(`SELECT b.id, b.owner_id, b.created_at FROM businesses b
      JOIN users u ON u.id = b.owner_id
     WHERE b.deleted_at IS NULL AND b.owner_id IS NOT NULL`);
  const stageRows = [];
  for (const b of bizRows) {
    const biz = Number(b.id);
    if (full.has(biz) || (only && !only.has(biz))) continue;
    let st;
    try { st = await getAdoptionStages({ businessId: biz, userId: Number(b.owner_id), role: 'owner' }); }
    catch (e) { console.warn('[milestones] stages', biz, e.message); continue; }
    out.stage_checked += 1;
    const observedSource = new Date(b.created_at) >= init ? 'observed' : 'backfill';
    for (let s = 1; s <= STAGE_COUNT; s += 1) {
      const core = st.steps.filter((x) => x.stage === s && x.core);
      if (!core.length) continue;
      if (core.some((x) => x.done === false)) continue;
      if (!core.some((x) => x.done === true)) continue; // 전부 «확인 못 함» 이면 도달로 보지 않는다
      stageRows.push({ biz, key: `stage_${s}_done`, at: now, source: observedSource });
    }
  }
  out.inserted += await insertIgnore(stageRows);
  return out;
}

module.exports = { fillMilestones, MILESTONE_KEYS, STAGE_KEYS, MIN_SQL };
