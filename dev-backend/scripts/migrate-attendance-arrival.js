// 근태 «사무실 도착 알림 · 자동 출근 · 퇴근 묻기» — 칸 6 + ENUM 3. 멱등. 2026-12-22 (docs/ATTENDANCE_ARRIVAL_DESIGN.md)
//   ★ 순서: PM2 reload 보다 먼저 — 모델이 새 칸을 SELECT 하므로 없으면 로그인·워크스페이스·근태 조회가 500.
//   기본값 0/NULL = 지금 동작 그대로. 백필 없음. 롤백: 코드만 되돌린다(칸·ENUM 값은 옛 코드에 무해).
//   ★ ENUM 은 **지금 DB 의 값 목록 끝**에 붙인다 — 두 알림 표는 값 순서가 다르다.
require('dotenv').config();
const { sequelize } = require('../config/database');

const TAG = '[migrate-attendance-arrival]';
const COLS = [
  ['businesses', 'attendance_office_arrival', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['businesses', 'attendance_office_arrival_at', 'DATETIME NULL'],
  ['users', 'attendance_auto_office', 'TINYINT(1) NOT NULL DEFAULT 0'],
  ['attendance_activity', 'arrival_notified_at', 'DATETIME NULL'],
  ['attendance_activity', 'auto_office_at', 'DATETIME NULL'],
  ['attendance_activity', 'leave_asked_at', 'DATETIME NULL'],
];
const ENUMS = [
  ['attendance_events', 'source', 'auto_office'],
  ['notifications', 'event_kind', 'attendance'],
  ['notification_prefs', 'event_kind', 'attendance'],
];

async function column(table, col) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [col] });
  return rows[0] || null;
}
function parseEnum(type) {
  const m = String(type).match(/^enum\((.*)\)$/i);
  return m ? [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1].replace(/''/g, "'")) : null;
}

(async () => {
  try {
    let changed = 0;
    for (const [t, c, ddl] of COLS) {
      if (await column(t, c)) continue;
      await sequelize.query(`ALTER TABLE \`${t}\` ADD COLUMN \`${c}\` ${ddl}`);
      console.log(`${TAG} ${t}.${c} 추가`); changed += 1;
    }
    for (const [t, c, v] of ENUMS) {
      const cur = await column(t, c);
      const values = cur && parseEnum(cur.Type);
      if (!values) throw new Error(`${t}.${c} 가 ENUM 이 아니다`);
      if (values.includes(v)) continue;
      const list = [...values, v].map((x) => `'${x.replace(/'/g, "''")}'`).join(',');
      const def = cur.Default != null ? ` DEFAULT '${String(cur.Default).replace(/'/g, "''")}'` : '';
      await sequelize.query(`ALTER TABLE \`${t}\` MODIFY COLUMN \`${c}\` ENUM(${list}) ${cur.Null === 'NO' ? 'NOT NULL' : 'NULL'}${def}, ALGORITHM=INPLACE, LOCK=NONE`);
      console.log(`${TAG} ${t}.${c} +'${v}'`); changed += 1;
    }
    for (const [t, c] of COLS) if (!(await column(t, c))) throw new Error(`검증 실패 — ${t}.${c} 없음`);
    for (const [t, c, v] of ENUMS) if (!parseEnum((await column(t, c)).Type).includes(v)) throw new Error(`검증 실패 — ${t}.${c} 에 ${v} 없음`);
    console.log(`${TAG} OK — ${changed ? `변경 ${changed}건` : '변경 0 (이미 됨)'}`);
    await sequelize.close();
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
