// 개인 구글 묘비 — calendar_events.gcal_personal_removed_at DATETIME NULL. 멱등. 2026-12-15 · docs/CALENDAR_DEFAULT_DEST_DESIGN.md 2단계(개인 백필·재시도).
//
// sync-database(alter) 가 먼저 만들어도 여기서 skip 된다. 스키마를 재조회해 판정하고
//   미충족이면 exit 1 — alter 가 조용히 실패한 전례(64키 한도)가 있어서다.
// 롤백: additive nullable 컬럼이라 옛 코드에 무해하다. **코드만 되돌리고 컬럼은 남긴다**
//   (models/CalendarEvent.js 선언까지 되돌리면 sync 가 컬럼을 DROP 해 «구글에서 지움» 표시가 사라져 지운 일정이 되살아난다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(col) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'calendar_events' AND COLUMN_NAME = ?`, { replacements: [col] });
  return rows.length > 0;
}

(async () => {
  try {
    if (!(await has('gcal_personal_removed_at'))) {
      await sequelize.query('ALTER TABLE calendar_events ADD COLUMN gcal_personal_removed_at DATETIME NULL');
      console.log('[migrate-calendar-personal-tombstone] calendar_events.gcal_personal_removed_at 추가');
    } else {
      console.log('[migrate-calendar-personal-tombstone] calendar_events.gcal_personal_removed_at 이미 있음 — skip');
    }
    if (!(await has('gcal_personal_removed_at'))) { console.error('[migrate-calendar-personal-tombstone] 검증 실패 — 컬럼 없음'); process.exit(1); }
    console.log('[migrate-calendar-personal-tombstone] OK');
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error('[migrate-calendar-personal-tombstone] 실패:', e.message);
    process.exit(1);
  }
})();
