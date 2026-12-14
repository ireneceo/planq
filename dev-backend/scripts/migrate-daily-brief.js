// 2026-12-14 매일 아침 요약 알림 (docs/DAILY_BRIEF_DESIGN.md · Fable 설계) — 멱등 · --dry.
//
//   ① notifications.event_kind · notification_prefs.event_kind 끝에 'daily_brief' append
//      ★ 표마다 **지금 DB 의 Type 문자열** 끝에 붙인다 — 두 알림 표는 값 순서가 다르다.
//   ② daily_brief_sends 표(UNIQUE user·business·brief_date — 하루 한 번 자리 잡기)
//   ③ 옮겨 심기 — 지금 «업무» 알림을 종(inbox)·푸시에서 꺼 둔 사람은 같은 채널의 «매일 아침 요약» 도 꺼 둔다
//      (정기업무 아침 알림이 'task' 로 나가던 것을 요약으로 합치므로 — 꺼 둔 사람이 갑자기 받지 않게). INSERT IGNORE.
//   ④ 표가 비어 있을 때만(첫 배포) — 모든 활성 멤버 × 살아 있는 워크스페이스에 «옛 정기업무 알림이 이미 간 요약 날짜»
//      (rolloutDate — 가장 최근 서버 자정 기준) skipped_rollout 행. 다시 돌리면 0행(표가 비어 있지 않다).
//      요약 크론의 20시간 가드는 이 행을 보지 않는다 — 저녁 배포가 다음 날 아침 요약을 막지 않게(Fable FAIL ②).
//   ★ 배포 슬롯은 sync-database **앞**. 그래도 표가 이미 있으면 빠진 UNIQUE·인덱스를 채운다(Fable FAIL ① — 이중 방어).
//      «새로 만들었을 때» 대신 «비어 있을 때» 로 본다 — 배포의 sync-database 가 모델로 표를 먼저 만들 수 있다.
//   ★ 코드보다 먼저 돈다(배포 슬롯 PM2 reload 앞) — 크론이 새 값·표를 쓴다.
//   롤백: 코드 revert 만. ENUM 값·표·옮겨 심은 행 잔존은 무해.
//
//   사용: node scripts/migrate-daily-brief.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-daily-brief]';
const VALUE = 'daily_brief';
const ENUM_TARGETS = [
  { table: 'notifications', column: 'event_kind', value: VALUE },
  { table: 'notification_prefs', column: 'event_kind', value: VALUE },
];

function parseEnum(type) {
  const m = String(type).match(/^enum\((.*)\)$/i);
  if (!m) return null;
  return [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1].replace(/''/g, "'"));
}

async function appendEnum({ table, column, value }) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [column] });
  if (!rows.length) throw new Error(`${table}.${column} 없음`);
  const col = rows[0];
  const values = parseEnum(col.Type);
  if (!values) throw new Error(`${table}.${column} 가 ENUM 이 아니다: ${col.Type}`);
  if (values.includes(value)) { console.log(`${TAG} ${table}.${column} 에 '${value}' 이미 있음 — skip`); return false; }
  const next = [...values, value].map((v) => `'${v.replace(/'/g, "''")}'`).join(',');
  const nullClause = col.Null === 'NO' ? 'NOT NULL' : 'NULL';
  const defClause = col.Default != null ? ` DEFAULT '${String(col.Default).replace(/'/g, "''")}'` : '';
  const sql = `ALTER TABLE \`${table}\` MODIFY COLUMN \`${column}\` ENUM(${next}) ${nullClause}${defClause}, ALGORITHM=INPLACE, LOCK=NONE`;
  if (DRY) { console.log(`${TAG} (dry) ${sql}`); return true; }
  await sequelize.query(sql);
  console.log(`${TAG} ${table}.${column} +'${value}'`);
  return true;
}

async function tableExists() {
  const [rows] = await sequelize.query("SHOW TABLES LIKE 'daily_brief_sends'");
  return rows.length > 0;
}

const INDEXES = [
  { name: 'uq_daily_brief', sql: 'ADD UNIQUE KEY uq_daily_brief (user_id, business_id, brief_date)' },
  { name: 'idx_daily_brief_recent', sql: 'ADD KEY idx_daily_brief_recent (user_id, business_id, created_at)' },
  { name: 'idx_daily_brief_created', sql: 'ADD KEY idx_daily_brief_created (created_at)' },
];

// 표가 이미 있으면(배포의 sync-database 가 모델로 먼저 만든 경우 등) 빠진 UNIQUE·인덱스를 채운다 — 이중 방어.
//   UNIQUE 를 넣기 전에 같은 (사람·워크스페이스·날짜) 중복 행이 있으면 가장 이른 것만 남긴다(장부라 무해).
async function ensureIndexes() {
  const [rows] = await sequelize.query('SHOW INDEX FROM daily_brief_sends');
  const have = new Set(rows.map((r) => r.Key_name));
  let n = 0;
  for (const ix of INDEXES) {
    if (have.has(ix.name)) continue;
    if (DRY) { console.log(`${TAG} (dry) 인덱스 ${ix.name} 넣을 예정`); n += 1; continue; }
    if (ix.name === 'uq_daily_brief') {
      await sequelize.query(`DELETE a FROM daily_brief_sends a JOIN daily_brief_sends b
        ON a.user_id = b.user_id AND a.business_id = b.business_id AND a.brief_date = b.brief_date AND a.id > b.id`);
    }
    await sequelize.query(`ALTER TABLE daily_brief_sends ${ix.sql}`);
    console.log(`${TAG} 인덱스 ${ix.name} 넣음`);
    n += 1;
  }
  return n;
}

async function createTable() {
  if (await tableExists()) { console.log(`${TAG} daily_brief_sends 이미 있음 — 인덱스 확인`); return (await ensureIndexes()) > 0; }
  const sql = `CREATE TABLE IF NOT EXISTS daily_brief_sends (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    business_id INT NOT NULL,
    brief_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL,
    counts JSON NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_daily_brief (user_id, business_id, brief_date),
    KEY idx_daily_brief_recent (user_id, business_id, created_at),
    KEY idx_daily_brief_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;
  if (DRY) { console.log(`${TAG} (dry) CREATE TABLE daily_brief_sends`); return true; }
  await sequelize.query(sql);
  console.log(`${TAG} daily_brief_sends 만듦`);
  return true;
}

// 'task' 를 inbox/push 에서 끈 행 중, 같은 사람·워크스페이스·채널의 'daily_brief' 행이 아직 없는 것
const CANDIDATES_SQL = `
  SELECT p.user_id, p.business_id, p.channel FROM notification_prefs p
  LEFT JOIN notification_prefs f ON f.user_id = p.user_id AND f.business_id <=> p.business_id
    AND f.channel = p.channel AND f.event_kind = '${VALUE}'
  WHERE p.event_kind = 'task' AND p.enabled = 0 AND p.channel IN ('inbox','push') AND f.id IS NULL`;

async function carryOver() {
  const [rows] = await sequelize.query(CANDIDATES_SQL);
  if (DRY) { console.log(`${TAG} (dry) 옮겨 심을 «꺼 둔» 행 ${rows.length}`); return 0; }
  if (!rows.length) { console.log(`${TAG} 옮겨 심기 0행 (멱등 확인)`); return 0; }
  await sequelize.query(`INSERT IGNORE INTO notification_prefs (user_id, business_id, event_kind, channel, enabled, created_at, updated_at)
    SELECT x.user_id, x.business_id, '${VALUE}', x.channel, 0, NOW(), NOW() FROM (${CANDIDATES_SQL}) x`);
  console.log(`${TAG} 옮겨 심기 ${rows.length}행 («업무» 알림을 꺼 둔 종·푸시 → 매일 아침 요약도 꺼 둠)`);
  return rows.length;
}

function wallOf(at, tz) {
  const fmt = (zone) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(at);
  let parts; try { parts = fmt(tz || 'Asia/Seoul'); } catch { parts = fmt('Asia/Seoul'); }
  const g = (t) => (parts.find((p) => p.type === t) || {}).value;
  return { ymd: `${g('year')}-${g('month')}-${g('day')}`, min: (Number(g('hour')) % 24) * 60 + Number(g('minute')) };
}

/**
 * 배포 때 «옛 정기업무 아침 알림이 이미 간» 요약 날짜 (Fable 완료 검증 FAIL 2026-12-14 ②).
 *   옛 알림은 서버 자정(UTC 00:00) 매일 생성 때 나갔다 — 가장 최근 UTC 00:00 = lastGen.
 *   그 시각이 워크스페이스 벽시계로 요약 창 끝(12:00) 전이면 그날 요약이 옛 알림과 겹친다 → 그 날짜.
 *   12:00 이후면(미국 등 — 전날 저녁에 옛 알림) 다음 날 아침 요약이 겹친다 → 다음 날짜.
 *   ★ «오늘» 을 배포 시각으로 정하지 않는다 — KST 00~09시(서버 날짜 바뀌기 전) 배포면 다음 생성은 새 코드라 옛 알림이 없다.
 */
function rolloutDate(tz, now = new Date()) {
  const lastGen = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const w = wallOf(lastGen, tz);
  if (w.min < 12 * 60) return w.ymd;
  const d = new Date(`${w.ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function rolloutMarks() {
  if (!(await tableExists())) { console.log(`${TAG} (dry) 첫 배포 표시 — 표가 아직 없어 활성 멤버 수만 센다`); }
  else {
    const [[c]] = await sequelize.query('SELECT COUNT(*) AS n FROM daily_brief_sends');
    if (Number(c.n) > 0) { console.log(`${TAG} 첫 배포 표시 skip — 표가 비어 있지 않음(멱등)`); return 0; }
  }
  const [members] = await sequelize.query(`SELECT bm.user_id, bm.business_id, b.timezone FROM business_members bm
    JOIN businesses b ON b.id = bm.business_id AND b.deleted_at IS NULL
    WHERE bm.removed_at IS NULL AND bm.user_id IS NOT NULL`);
  if (DRY) { console.log(`${TAG} (dry) 첫 배포 표시(skipped_rollout) ${members.length}행 · 예: 서울 ${rolloutDate('Asia/Seoul')} · 뉴욕 ${rolloutDate('America/New_York')}`); return 0; }
  let n = 0;
  for (const m of members) {
    const [, meta] = await sequelize.query(`INSERT IGNORE INTO daily_brief_sends (user_id, business_id, brief_date, status, counts, created_at)
      VALUES (?, ?, ?, 'skipped_rollout', NULL, NOW())`, { replacements: [m.user_id, m.business_id, rolloutDate(m.timezone)] });
    n += (meta && meta.affectedRows) || 0;
  }
  console.log(`${TAG} 첫 배포 표시(skipped_rollout) ${n}행 — 옛 정기업무 알림이 이미 간 요약 날짜(서울 ${rolloutDate('Asia/Seoul')})는 보내지 않음`);
  return n;
}

async function verify() {
  for (const e of ENUM_TARGETS) {
    const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${e.table}\` LIKE ?`, { replacements: [e.column] });
    if (!rows.length || !parseEnum(rows[0].Type).includes(e.value)) throw new Error(`${e.table}.${e.column} 에 '${e.value}' 없음`);
  }
  if (!(await tableExists())) throw new Error('daily_brief_sends 없음');
  const [ix] = await sequelize.query("SHOW INDEX FROM daily_brief_sends WHERE Key_name = 'uq_daily_brief'");
  if (!ix.length) throw new Error('daily_brief_sends 에 UNIQUE uq_daily_brief 없음');
}

async function main() {
  let changed = 0;
  for (const e of ENUM_TARGETS) if (await appendEnum(e)) changed += 1;
  if (await createTable()) changed += 1;
  if (!DRY) await verify();
  changed += await carryOver();
  changed += await rolloutMarks();
  console.log(changed === 0 ? `${TAG} 변경 0 (멱등 확인)` : `${TAG} ${DRY ? '변경 예정' : '변경'} ${changed}건`);
  await sequelize.close();
}

main().catch(async (e) => { console.error(e); try { await sequelize.close(); } catch { /* */ } process.exit(1); });
