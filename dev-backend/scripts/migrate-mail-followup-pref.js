// 2026-11-30 메일 «답장 없음» 알림을 따로 끄기 (Irene «권고대로» ② — 새 메일 알림은 그대로) — 멱등.
//
//   ① notifications.event_kind · notification_prefs.event_kind 끝에 'mail_followup' append
//      ★ 표마다 **지금 DB 의 Type 문자열** 끝에 붙인다 — 두 알림 표는 값 순서가 다르다.
//   ② 옮겨 심기 — 지금 «메일» 알림을 어느 채널에서 꺼 둔 사람은 같은 채널의 «답장 없음» 도 꺼 둔다.
//      (지금까지 답장 없음 알림은 'mail' 종류로 나갔다 — 옮겨 심지 않으면 꺼 둔 사람이 갑자기 다시 받는다.)
//      INSERT IGNORE(UNIQUE user·business·kind·channel) — 두 번 돌려도 같다. 이미 'mail_followup' 행이 있으면 그대로 둔다.
//   ★ 코드보다 먼저 돈다(배포 슬롯 PM2 reload 앞) — cron 이 새 값으로 알림 행을 만든다(없으면 ENUM 거절로 알림 0).
//   롤백: 코드 revert 만. ENUM 값·옮겨 심은 행 잔존은 무해.
//
//   사용: node scripts/migrate-mail-followup-pref.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-mail-followup-pref]';
const VALUE = 'mail_followup';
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

// 'mail' 을 끈 행 중, 같은 사람·워크스페이스·채널의 'mail_followup' 행이 아직 없는 것
const CANDIDATES_SQL = `
  SELECT p.user_id, p.business_id, p.channel FROM notification_prefs p
  LEFT JOIN notification_prefs f ON f.user_id = p.user_id AND f.business_id <=> p.business_id
    AND f.channel = p.channel AND f.event_kind = '${VALUE}'
  WHERE p.event_kind = 'mail' AND p.enabled = 0 AND f.id IS NULL`;

async function carryOver() {
  const [cols] = await sequelize.query("SHOW COLUMNS FROM notification_prefs LIKE 'event_kind'");
  if (!parseEnum(cols[0].Type).includes(VALUE)) { console.log(`${TAG} 옮겨 심기: 아직 값 없음(dry) — 후보만 센다`); }
  const [rows] = await sequelize.query(CANDIDATES_SQL);
  if (DRY) { console.log(`${TAG} (dry) 옮겨 심을 «꺼 둔» 행 ${rows.length}`); return 0; }
  if (!rows.length) { console.log(`${TAG} 옮겨 심기 0행 (멱등 확인)`); return 0; }
  await sequelize.query(`INSERT IGNORE INTO notification_prefs (user_id, business_id, event_kind, channel, enabled, created_at, updated_at)
    SELECT x.user_id, x.business_id, '${VALUE}', x.channel, 0, NOW(), NOW() FROM (${CANDIDATES_SQL}) x`);
  console.log(`${TAG} 옮겨 심기 ${rows.length}행 (메일 알림을 꺼 둔 채널 → 답장 없음도 꺼 둠)`);
  return rows.length;
}

async function verify() {
  for (const e of ENUM_TARGETS) {
    const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${e.table}\` LIKE ?`, { replacements: [e.column] });
    if (!rows.length || !parseEnum(rows[0].Type).includes(e.value)) throw new Error(`${e.table}.${e.column} 에 '${e.value}' 없음`);
  }
}

async function main() {
  let changed = 0;
  for (const e of ENUM_TARGETS) if (await appendEnum(e)) changed += 1;
  if (!DRY) await verify();
  changed += await carryOver();
  console.log(changed === 0 ? `${TAG} 변경 0 (멱등 확인)` : `${TAG} ${DRY ? '변경 예정' : '변경'} ${changed}건`);
  await sequelize.close();
}

main().catch(async (e) => { console.error(e); try { await sequelize.close(); } catch { /* */ } process.exit(1); });
