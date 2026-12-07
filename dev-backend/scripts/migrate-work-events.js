// 2026-12-07 업무 사건 기록(work_events) 표 + task_candidates.owner_user_id — 멱등. (Phase 2 ① · docs/ai-work-automation/PHASE2_WORK_EVENT_DESIGN.md §2)
//   ★ 코드보다 먼저(PM2 reload 전). 표가 없을 때 코드가 먼저 돌면 기록만 실패하고(저장점이라 원본 저장은 그대로) 로그가 남는다.
//   ★ 백필 안 함 — 시작일 이전은 «기록 없음». owner_user_id 는 새 Q note 후보부터 채운다.
//   사용: node scripts/migrate-work-events.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-work-events]';

const CREATE = `CREATE TABLE IF NOT EXISTS \`work_events\` (
  \`id\` BIGINT NOT NULL AUTO_INCREMENT,
  \`occurred_at\` DATETIME NOT NULL,
  \`business_id\` INT NOT NULL,
  \`kind\` VARCHAR(40) NOT NULL,
  \`actor_kind\` VARCHAR(12) NOT NULL,
  \`actor_user_id\` INT NULL,
  \`on_behalf_of_user_id\` INT NULL,
  \`via\` VARCHAR(40) NULL,
  \`task_id\` INT NULL,
  \`project_id\` INT NULL,
  \`client_id\` INT NULL,
  \`source_type\` VARCHAR(30) NULL,
  \`source_id\` BIGINT NULL,
  \`from_value\` VARCHAR(40) NULL,
  \`to_value\` VARCHAR(40) NULL,
  \`meta\` JSON NULL,
  \`dedupe_key\` VARCHAR(80) NOT NULL,
  \`created_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_work_events_dedupe\` (\`business_id\`, \`dedupe_key\`),
  KEY \`idx_work_events_task\` (\`business_id\`, \`task_id\`, \`occurred_at\`),
  KEY \`idx_work_events_kind\` (\`business_id\`, \`kind\`, \`occurred_at\`),
  KEY \`idx_work_events_source\` (\`source_type\`, \`source_id\`),
  KEY \`idx_work_events_created\` (\`created_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

(async () => {
  try {
    const [t] = await sequelize.query("SHOW TABLES LIKE 'work_events'");
    if (t.length) console.log(`${TAG} work_events 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) CREATE TABLE work_events`);
    else { await sequelize.query(CREATE); console.log(`${TAG} work_events 만듦`); }

    // sync(alter) 가 먼저 표를 만든 경우에도 정리용 색인이 있게(멱등)
    const [ix] = await sequelize.query("SHOW INDEX FROM `work_events` WHERE Key_name = 'idx_work_events_created'").catch(() => [[]]);
    if (ix.length) console.log(`${TAG} idx_work_events_created 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) ADD INDEX idx_work_events_created`);
    else { await sequelize.query('ALTER TABLE `work_events` ADD INDEX `idx_work_events_created` (`created_at`)'); console.log(`${TAG} idx_work_events_created 추가`); }

    const [c] = await sequelize.query("SHOW COLUMNS FROM `task_candidates` LIKE 'owner_user_id'");
    if (c.length) console.log(`${TAG} task_candidates.owner_user_id 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) ADD COLUMN task_candidates.owner_user_id`);
    else { await sequelize.query('ALTER TABLE `task_candidates` ADD COLUMN `owner_user_id` INT NULL AFTER `extracted_by_user_id`'); console.log(`${TAG} task_candidates.owner_user_id 추가`); }
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
