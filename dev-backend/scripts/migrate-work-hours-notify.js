// 근무 시간 맞춤 알림 — notification_work_hours 표 + notifications 칸 4개·인덱스 1. 멱등. 2026-12-11 (docs/WORK_HOURS_NOTIFY_DESIGN.md §2)
//
// ★ 배포 순서: 이 스크립트(DB) → PM2 reload. 모델이 새 칸을 SELECT 하므로 칸 없이 새 백엔드가 뜨면 알림 조회·발송 전체가 500.
// ★ 데이터 백필 없음 — 표가 비어 있으면 모든 사람이 «꺼짐» = 지금 동작 그대로.
// ★ 롤백은 코드만. 표·칸은 남긴다 — models/Notification.js 선언을 되돌리면 sync alter 가 칸을 DROP 한다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-work-hours-notify]';

async function colExists(table, col) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :col`,
    { replacements: { table, col } });
  return Number(rows[0].n) > 0;
}
async function idxExists(table, name) {
  const [rows] = await sequelize.query(
    `SELECT COUNT(*) AS n FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND INDEX_NAME = :name`,
    { replacements: { table, name } });
  return Number(rows[0].n) > 0;
}

(async () => {
  try {
    await sequelize.query(`CREATE TABLE IF NOT EXISTS notification_work_hours (
      user_id INT NOT NULL PRIMARY KEY,
      enabled TINYINT(1) NOT NULL DEFAULT 0,
      timezone VARCHAR(64) NOT NULL,
      schedule JSON NOT NULL,
      skip_holidays TINYINT(1) NOT NULL DEFAULT 1,
      skip_leave TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      CONSTRAINT fk_nwh_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log(`${TAG} = notification_work_hours 표 확인`);
    const COLS = [
      ['held_at', 'ADD COLUMN held_at DATETIME NULL'],
      ['released_at', 'ADD COLUMN released_at DATETIME NULL'],
      ['held_mail', 'ADD COLUMN held_mail TINYINT(1) NOT NULL DEFAULT 0'],
      ['offhours_pass', 'ADD COLUMN offhours_pass VARCHAR(16) NULL'],
    ];
    for (const [col, ddl] of COLS) {
      if (await colExists('notifications', col)) { console.log(`${TAG} = notifications.${col} 이미 있음`); continue; }
      await sequelize.query(`ALTER TABLE notifications ${ddl}`);
      console.log(`${TAG} + notifications.${col} 추가`);
    }
    if (await idxExists('notifications', 'idx_held_pending')) console.log(`${TAG} = idx_held_pending 이미 있음`);
    else { await sequelize.query('ALTER TABLE notifications ADD INDEX idx_held_pending (released_at, held_at)'); console.log(`${TAG} + idx_held_pending 추가`); }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} ✗`, e.message);
    process.exit(1);
  }
})();
