// 확인요청 뒤 «열어봄» 표시 — task_reviewers.seen_at·seen_tracked + tasks.revision_seen_at. 멱등 (매 배포 실행 안전). 2026-12-07
//   설계 docs/TASK_REVIEW_SEEN_DESIGN.md (Fable 판정 · Irene «권고대로»). 백필 없음.
//   seen_tracked: 옛 행(기능 전에 시작된 회차)은 0 — 그 회차는 «아직 안 열어봄» 을 그리지 않는다. 그 뒤 기본값 1.
//   ★ PM2 reload 앞 — 새 코드가 칸을 읽는다(없으면 업무 목록·상세가 500).
// 롤백: 코드만 revert. 칸은 남긴다(옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function cols(table, names) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' AND COLUMN_NAME IN (${names.map((n) => `'${n}'`).join(',')})`);
  return new Set(rows.map((r) => r.COLUMN_NAME));
}

async function run() {
  let rv = await cols('task_reviewers', ['seen_at', 'seen_tracked']);
  if (!rv.has('seen_at')) {
    await sequelize.query('ALTER TABLE `task_reviewers` ADD COLUMN `seen_at` DATETIME NULL AFTER `action_at`');
    console.log('[migration] task_reviewers.seen_at 추가');
  }
  if (!rv.has('seen_tracked')) {
    // 옛 행은 0 으로 채우고, 그다음 기본값을 1 로 — 새 행만 «믿을 수 있는» 행이 된다.
    await sequelize.query('ALTER TABLE `task_reviewers` ADD COLUMN `seen_tracked` TINYINT(1) NOT NULL DEFAULT 0 AFTER `seen_at`');
    await sequelize.query('ALTER TABLE `task_reviewers` ALTER COLUMN `seen_tracked` SET DEFAULT 1');
    console.log('[migration] task_reviewers.seen_tracked 추가 (옛 행 0 · 기본 1)');
  }
  const tk = await cols('tasks', ['revision_seen_at']);
  if (!tk.has('revision_seen_at')) {
    await sequelize.query('ALTER TABLE `tasks` ADD COLUMN `revision_seen_at` DATETIME NULL AFTER `request_ack_at`');
    console.log('[migration] tasks.revision_seen_at 추가');
  }
  rv = await cols('task_reviewers', ['seen_at', 'seen_tracked']);
  const tk2 = await cols('tasks', ['revision_seen_at']);
  if (rv.size !== 2 || tk2.size !== 1) throw new Error('ALTER 는 돌았는데 칸이 없다 — 판정 실패');
  console.log('[migration] review seen 칸 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] task_review_seen 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
