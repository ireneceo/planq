// 업무 «함께 하는 사람» — task_watchers 에 role · actual_hours 칸. 멱등 (매 배포 실행 안전). 2026-12-05
//   설계 docs/TASK_COLLABORATORS_DESIGN.md 2.1 (Fable DESIGN-READY). 백필 없음 — 옛 행은 전부 watcher.
//   ★ PM2 reload 앞 — 새 코드가 role 칸을 읽는다(없으면 업무 상세·내 업무 목록이 500).
// 롤백: 코드만 revert. 칸은 남긴다(기본값이 watcher 라 옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function cols() {
  const [rows] = await sequelize.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_watchers' AND COLUMN_NAME IN ('role','actual_hours')");
  return new Set(rows.map((r) => r.COLUMN_NAME));
}

async function run() {
  let have = await cols();
  if (!have.has('role')) {
    await sequelize.query("ALTER TABLE `task_watchers` ADD COLUMN `role` ENUM('watcher','collaborator') NOT NULL DEFAULT 'watcher' AFTER `user_id`");
    console.log('[migration] task_watchers.role 추가');
  }
  if (!have.has('actual_hours')) {
    await sequelize.query("ALTER TABLE `task_watchers` ADD COLUMN `actual_hours` DECIMAL(6,2) NOT NULL DEFAULT 0 AFTER `role`");
    console.log('[migration] task_watchers.actual_hours 추가');
  }
  have = await cols();
  if (!have.has('role') || !have.has('actual_hours')) throw new Error('ALTER 는 돌았는데 칸이 없다 — 판정 실패');
  console.log('[migration] task_watchers role·actual_hours 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] task_collaborators 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
