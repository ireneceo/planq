// «기준 초과» 계산 설정 — businesses 3칸(attendance_ot_hours · attendance_ot_break_min · attendance_ot_early). 멱등 · 백필 없음.
//   2026-12-15 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §13 · Fable calc 설계. Business 모델이 SELECT 하므로 PM2 reload 전에 돈다.
// 롤백: 추가만 하는 칸이라 코드만 되돌리고 칸은 남긴다(모델 선언까지 되돌리면 sync 가 DROP 해 정한 설정이 사라진다).
require('dotenv').config();
const { sequelize } = require('../config/database');

const COLS = [
  ['attendance_ot_hours', 'DECIMAL(3,1) NULL'],
  ['attendance_ot_break_min', 'SMALLINT NULL'],
  ['attendance_ot_early', "VARCHAR(10) NOT NULL DEFAULT 'count'"],
];
async function present() {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME c FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'businesses' AND COLUMN_NAME IN (${COLS.map(() => '?').join(',')})`,
    { replacements: COLS.map((c) => c[0]) });
  return new Set(rows.map((r) => r.c));
}

(async () => {
  try {
    const have = await present();
    for (const [name, ddl] of COLS) {
      if (have.has(name)) { console.log(`[migrate-attendance-ot-settings] ${name} 이미 있음 — skip`); continue; }
      await sequelize.query(`ALTER TABLE businesses ADD COLUMN ${name} ${ddl}`);
      console.log(`[migrate-attendance-ot-settings] ${name} 추가`);
    }
    const after = await present();
    const missing = COLS.filter((c) => !after.has(c[0])).map((c) => c[0]);
    if (missing.length) { console.error('[migrate-attendance-ot-settings] 검증 실패 — 없음:', missing.join(',')); process.exit(1); }
    console.log('[migrate-attendance-ot-settings] OK');
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-attendance-ot-settings] 실패:', e.message);
    process.exit(1);
  }
})();
