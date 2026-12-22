// 이어지는 업무(바통) 1차 — task_baton_links · task_baton_state 두 표. 멱등 (매 배포 실행 안전). 2026-12-19
//   설계 docs/TASK_BATON_DESIGN.md §3 (Fable 설계 · Irene «권고대로»). 기존 표·행은 한 줄도 안 고친다. 백필 없음.
//   ★ PM2 reload 앞 — 새 코드가 업무 목록마다 연결 표를 읽는다(없으면 목록이 500).
// 2026-12-22 칸 3개 추가(전부 NULL 허용 — 옛 코드는 안 읽는다).
// 롤백: 코드 revert 뒤 DROP TABLE task_baton_state, task_baton_links (다른 자료 영향 없음).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(table) {
  const [rows] = await sequelize.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}'`);
  return rows.length > 0;
}

async function addColumn(table, col, ddl) {
  const [rows] = await sequelize.query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${table}' AND COLUMN_NAME = '${col}'`);
  if (rows.length) return;
  await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${ddl}`);
  console.log(`[migration] ${table}.${col} 추가`);
}

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS \`task_baton_links\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`business_id\` INT NOT NULL,
    \`prev_task_id\` INT NOT NULL,
    \`next_task_id\` INT NOT NULL,
    \`created_by\` INT NULL,
    \`warn_count\` TINYINT NOT NULL DEFAULT 0,
    \`last_warned_on\` DATE NULL,
    \`created_at\` DATETIME NOT NULL,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`task_baton_links_prev_next\` (\`prev_task_id\`, \`next_task_id\`),
    KEY \`task_baton_links_next\` (\`next_task_id\`),
    KEY \`task_baton_links_biz_prev\` (\`business_id\`, \`prev_task_id\`),
    CONSTRAINT \`task_baton_links_biz_fk\` FOREIGN KEY (\`business_id\`) REFERENCES \`businesses\` (\`id\`) ON DELETE CASCADE,
    CONSTRAINT \`task_baton_links_prev_fk\` FOREIGN KEY (\`prev_task_id\`) REFERENCES \`tasks\` (\`id\`) ON DELETE CASCADE,
    CONSTRAINT \`task_baton_links_next_fk\` FOREIGN KEY (\`next_task_id\`) REFERENCES \`tasks\` (\`id\`) ON DELETE CASCADE,
    CONSTRAINT \`task_baton_links_user_fk\` FOREIGN KEY (\`created_by\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS \`task_baton_state\` (
    \`task_id\` INT NOT NULL,
    \`business_id\` INT NOT NULL,
    \`opened_at\` DATETIME NOT NULL,
    \`opened_by_task_id\` INT NULL,
    PRIMARY KEY (\`task_id\`),
    CONSTRAINT \`task_baton_state_task_fk\` FOREIGN KEY (\`task_id\`) REFERENCES \`tasks\` (\`id\`) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  if (!(await has('task_baton_links')) || !(await has('task_baton_state'))) throw new Error('CREATE 는 돌았는데 표가 없다 — 판정 실패');
  // 2026-12-22 — 완료 취소 뒤 다시 완료해도 같은 사람에게 두 번 알리지 않게(relocked_at·notified_user_id) · 완료 부탁 하루 한 번(nudged_at)
  await addColumn('task_baton_state', 'relocked_at', 'DATETIME NULL');
  await addColumn('task_baton_state', 'notified_user_id', 'INT NULL');
  await addColumn('task_baton_links', 'nudged_at', 'DATETIME NULL');
  console.log('[migration] task_baton_links · task_baton_state 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] task_baton 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
