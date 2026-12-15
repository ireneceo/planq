// 근무 일정 휴게 — attendance_schedules.break_min SMALLINT NULL(null = 자동). 멱등 · 백필 없음. 2026-12-15 운영 피드백 #479.
//   «기준 초과» 기준 = 그날 일정 길이 − 휴게(services/attendanceDaily.basisFor). Fable calc 설계(같은 날).
// sync-database(alter) 가 먼저 만들어도 여기서 skip 된다. 스키마를 재조회해 판정하고 미충족이면 exit 1.
// 롤백: additive NULL 칸이라 옛 코드에 무해하다 — 코드만 되돌리고 칸은 남긴다(모델 선언까지 되돌리면 sync 가 DROP 해 정한 휴게가 사라진다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has() {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'attendance_schedules' AND COLUMN_NAME = 'break_min'`);
  return rows.length > 0;
}

(async () => {
  try {
    if (!(await has())) {
      await sequelize.query('ALTER TABLE attendance_schedules ADD COLUMN break_min SMALLINT NULL');
      console.log('[migrate-attendance-break-min] attendance_schedules.break_min 추가');
    } else {
      console.log('[migrate-attendance-break-min] attendance_schedules.break_min 이미 있음 — skip');
    }
    if (!(await has())) { console.error('[migrate-attendance-break-min] 검증 실패 — 칸 없음'); process.exit(1); }
    const [[c]] = await sequelize.query("SELECT SUM(mode = 'fixed') AS fixed_cnt, COUNT(*) AS total FROM attendance_schedules");
    console.log(`[migrate-attendance-break-min] OK — 고정 일정 ${c.fixed_cnt || 0} / ${c.total} (모두 자동 휴게)`);
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-attendance-break-min] 실패:', e.message);
    process.exit(1);
  }
})();
