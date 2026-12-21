// 세팅 초안(2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §3) — 멱등(매 배포 실행 안전).
//   표 셋: workspace_setup_runs · workspace_setup_items · workspace_template_picks
//   칸: businesses.setup_prompt ENUM NULL(옛 행 그대로 NULL = 첫 화면 없음) · task_templates.seed_key · document_templates.seed_key
//   ★ 순서: PM2 reload 보다 먼저 — Business 모델이 setup_prompt 를 SELECT 하므로 없으면 워크스페이스 조회 전부 500.
//   롤백: 코드만 되돌린다(표·칸 잔존 무해 — 모델 선언까지 되돌리면 sync 가 칸을 지운다).
//   사용: node scripts/migrate-setup-draft.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-setup-draft]';

const TABLES = {
  workspace_setup_runs: `CREATE TABLE \`workspace_setup_runs\` (
  \`id\` INT NOT NULL AUTO_INCREMENT,
  \`business_id\` INT NOT NULL,
  \`user_id\` INT NULL,
  \`bundle_version\` SMALLINT NOT NULL,
  \`answers\` JSON NOT NULL,
  \`preview_count\` SMALLINT NOT NULL DEFAULT 0,
  \`applied_count\` SMALLINT NOT NULL DEFAULT 0,
  \`status\` ENUM('applied','reverted','partly_reverted') NOT NULL DEFAULT 'applied',
  \`reverted_at\` DATETIME NULL,
  \`created_at\` DATETIME NOT NULL,
  \`updated_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`workspace_setup_runs_business_id_created_at\` (\`business_id\`, \`created_at\`),
  CONSTRAINT \`workspace_setup_runs_biz_fk\` FOREIGN KEY (\`business_id\`) REFERENCES \`businesses\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  workspace_setup_items: `CREATE TABLE \`workspace_setup_items\` (
  \`id\` BIGINT NOT NULL AUTO_INCREMENT,
  \`run_id\` INT NOT NULL,
  \`business_id\` INT NOT NULL,
  \`item_key\` VARCHAR(80) NOT NULL,
  \`kind\` ENUM('department','team','member_role','role_cleanup','leave_type','module','holiday_country','work_hours','template_pick','member_default','public_page','booking') NOT NULL,
  \`outcome\` ENUM('created','updated','removed','skipped_exists','skipped_off','skipped_not_owner') NOT NULL,
  \`target_id\` BIGINT NULL,
  \`renamed\` TINYINT(1) NOT NULL DEFAULT 0,
  \`before_value\` JSON NULL,
  \`after_value\` JSON NULL,
  \`reverted\` ENUM('removed','restored','kept_in_use','kept_edited') NULL,
  \`created_at\` DATETIME NOT NULL,
  \`updated_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id\`),
  KEY \`workspace_setup_items_run_id\` (\`run_id\`),
  KEY \`workspace_setup_items_business_id_item_key\` (\`business_id\`, \`item_key\`),
  CONSTRAINT \`workspace_setup_items_run_fk\` FOREIGN KEY (\`run_id\`) REFERENCES \`workspace_setup_runs\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  workspace_template_picks: `CREATE TABLE \`workspace_template_picks\` (
  \`id\` INT NOT NULL AUTO_INCREMENT,
  \`business_id\` INT NOT NULL,
  \`template_type\` ENUM('task','document') NOT NULL,
  \`template_id\` BIGINT NOT NULL,
  \`source\` ENUM('setup','manual') NOT NULL DEFAULT 'setup',
  \`sort_order\` SMALLINT NOT NULL DEFAULT 0,
  \`created_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`wtp_biz_type_tpl\` (\`business_id\`, \`template_type\`, \`template_id\`),
  CONSTRAINT \`workspace_template_picks_biz_fk\` FOREIGN KEY (\`business_id\`) REFERENCES \`businesses\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};

const COLUMNS = [
  ['businesses', 'setup_prompt', "ENUM('pending','done','skipped') NULL", /enum\('pending','done','skipped'\)/i],
  ['task_templates', 'seed_key', 'VARCHAR(60) NULL', /varchar\(60\)/i],
  ['document_templates', 'seed_key', 'VARCHAR(60) NULL', /varchar\(60\)/i],
];

async function colType(table, col) {
  const [r] = await sequelize.query(`SELECT COLUMN_TYPE t FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :col`, { replacements: { table, col } });
  return r[0] ? r[0].t : null;
}
async function hasIndex(table, name) {
  const [r] = await sequelize.query(`SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND INDEX_NAME = :name LIMIT 1`, { replacements: { table, name } });
  return r.length > 0;
}

async function main() {
  for (const [name, ddl] of Object.entries(TABLES)) {
    const [r] = await sequelize.query('SHOW TABLES LIKE :name', { replacements: { name } });
    if (r.length) console.log(`${TAG} ${name} 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) CREATE TABLE ${name}`);
    else { await sequelize.query(ddl); console.log(`${TAG} ${name} 만듦`); }
  }
  for (const [table, col, def, re] of COLUMNS) {
    const t = await colType(table, col);
    if (t) {
      if (!re.test(t)) throw new Error(`${table}.${col} 형이 다름: ${t}`);
      console.log(`${TAG} ${table}.${col} 이미 있음 — skip`);
    } else if (DRY) console.log(`${TAG} (dry) ADD ${table}.${col}`);
    else { await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`); console.log(`${TAG} ${table}.${col} 추가`); }
  }
  for (const table of ['task_templates', 'document_templates']) {
    const idx = `${table}_seed_key_unique`;
    if (await hasIndex(table, idx) || await hasIndex(table, 'seed_key')) console.log(`${TAG} ${table} seed_key 유일 색인 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) UNIQUE ${table}.seed_key`);
    else { await sequelize.query(`ALTER TABLE \`${table}\` ADD UNIQUE KEY \`${idx}\` (\`seed_key\`)`); console.log(`${TAG} ${table} seed_key 유일 색인 추가`); }
  }
  console.log(`${TAG} OK`);
}

main().then(() => sequelize.close()).catch(async (e) => { console.error(TAG, '실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
