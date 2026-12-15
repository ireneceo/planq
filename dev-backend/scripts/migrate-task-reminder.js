// 업무 마감 알림 — tasks.reminder_minutes·reminder_sent_at·reminder_set_by + idx_tasks_reminder. 멱등 (매 배포 실행 안전). 2026-12-15
//   설계 docs/TASK_REMINDER_DESIGN.md (Fable 설계 판정). 백필 없음 — 기존 업무는 알림 없음(기본 꺼짐).
//   ★ PM2 reload 앞 — 새 코드가 칸을 읽는다(없으면 업무 목록·상세가 500).
// 롤백: 코드만 revert. 칸은 남긴다(옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function cols() {
  const [rows] = await sequelize.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND COLUMN_NAME IN ('reminder_minutes','reminder_sent_at','reminder_set_by')");
  return new Set(rows.map((r) => r.COLUMN_NAME));
}

async function run() {
  let c = await cols();
  if (!c.has('reminder_minutes')) {
    await sequelize.query('ALTER TABLE `tasks` ADD COLUMN `reminder_minutes` INT NULL DEFAULT NULL');
    console.log('[migration] tasks.reminder_minutes 추가');
  }
  if (!c.has('reminder_sent_at')) {
    await sequelize.query('ALTER TABLE `tasks` ADD COLUMN `reminder_sent_at` DATETIME NULL DEFAULT NULL');
    console.log('[migration] tasks.reminder_sent_at 추가');
  }
  if (!c.has('reminder_set_by')) {
    await sequelize.query('ALTER TABLE `tasks` ADD COLUMN `reminder_set_by` INT NULL DEFAULT NULL');
    console.log('[migration] tasks.reminder_set_by 추가');
  }
  const [idx] = await sequelize.query(
    "SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND INDEX_NAME = 'idx_tasks_reminder'");
  if (!idx.length) {
    await sequelize.query('ALTER TABLE `tasks` ADD INDEX `idx_tasks_reminder` (`reminder_minutes`, `reminder_sent_at`, `due_date`)');
    console.log('[migration] idx_tasks_reminder 추가');
  }
  c = await cols();
  if (c.size !== 3) throw new Error('ALTER 는 돌았는데 칸이 없다 — 판정 실패');
  console.log('[migration] task reminder 칸 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] task_reminder 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
