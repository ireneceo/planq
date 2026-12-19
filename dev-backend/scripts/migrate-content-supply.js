// 2026-12-19 콘텐츠 자동 공급 · 리듬 · 기계 열쇠 · 품질 기록 (docs/SNS_MARKETING_STRATEGY.md §3.3 · Fable 판정 F3·F5) — 멱등.
//
//   platform_settings.content_supply JSON NULL     자동 운영 설정(services/content/contentSettings 한 곳 · 최상위 enabled 없음 — F4-1)
//   social_posts.quality JSON NULL                  상황판 «품질 통과» 기록 {by, run_id, rubric, verdict, content_sha256, key_id, checked_at} — 표시이지 근거가 아니다(F3 신뢰 모델)
//   social_posts.supply_key_id INT NULL             이 게시물을 만든 기계 열쇠(F3-2 — 열쇠는 자기 것만 손댄다)
//   social_posts.supply_ref VARCHAR(120) NULL UNIQUE 다시 돌려도 두 번 안 만든다(주·종류·채널·언어·글 — F5)
//   social_posts.supply_hold VARCHAR(60) NULL       보류 사유(리듬이 이 게시물을 자리에 넣지 않는다 · 사람이 풀면 NULL)
//   help_articles.supply_key_id INT NULL · supply_meta JSON NULL · supply_ref VARCHAR(120) NULL UNIQUE   상황판이 만든 인사이트 초안(F3-6)
//   content_plans · content_runs · machine_keys     주간 계획 · 실행 보고 · 플랫폼 범위 기계 열쇠(sha256 만)
//   ★ 리듬 자리 시각은 새 칸이 아니라 있는 social_posts.scheduled_at(인덱스 status, scheduled_at 있음 — F5).
//   ★ **코드보다 먼저** 돈다(배포 슬롯 — PM2 reload 앞, migrate-social-lang.js 뒤). 모델이 새 칸을 SELECT 하므로 코드가 먼저 나가면 SNS 화면 500.
//   롤백: 코드 revert 만. 칸·표 잔존은 무해.
//
//   사용: node scripts/migrate-content-supply.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-content-supply]';

async function run(sql, label) {
  if (DRY) { console.log(`${TAG} (dry) ${label}`); return; }
  await sequelize.query(sql);
  console.log(`${TAG} ${label}`);
}
async function addColumn(table, column, ddl) {
  const [rows] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, { replacements: [column] });
  if (rows.length) { console.log(`${TAG} ${table}.${column} 이미 있음 — skip`); return; }
  await run(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`, `${table}.${column} 추가`);
}
async function addIndex(table, name, cols, unique = false) {
  const [rows] = await sequelize.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, { replacements: [name] });
  if (rows.length) { console.log(`${TAG} ${table}.${name} 이미 있음 — skip`); return; }
  await run(`ALTER TABLE \`${table}\` ADD ${unique ? 'UNIQUE ' : ''}INDEX \`${name}\` (${cols.map((c) => `\`${c}\``).join(', ')})`, `${table}.${name} 추가`);
}
async function hasTable(name) {
  const [rows] = await sequelize.query('SHOW TABLES LIKE ?', { replacements: [name] });
  return rows.length > 0;
}

(async () => {
  try {
    await addColumn('platform_settings', 'content_supply', 'JSON NULL');

    await addColumn('social_posts', 'quality', 'JSON NULL');
    await addColumn('social_posts', 'supply_key_id', 'INT NULL');
    await addColumn('social_posts', 'supply_ref', 'VARCHAR(120) NULL');
    await addColumn('social_posts', 'supply_hold', 'VARCHAR(60) NULL');
    await addIndex('social_posts', 'social_posts_supply_ref', ['supply_ref'], true);
    await addIndex('social_posts', 'social_posts_supply_key', ['supply_key_id']);

    await addColumn('help_articles', 'supply_key_id', 'INT NULL');
    await addColumn('help_articles', 'supply_meta', 'JSON NULL');
    await addColumn('help_articles', 'supply_ref', 'VARCHAR(120) NULL');
    await addIndex('help_articles', 'help_articles_supply_ref', ['supply_ref'], true);

    if (!(await hasTable('machine_keys'))) {
      await run(`CREATE TABLE machine_keys (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(60) NOT NULL,
        token_hash CHAR(64) NOT NULL,
        scopes JSON NOT NULL,
        allow_ips JSON NOT NULL,
        created_by INT NULL,
        expires_at DATETIME NOT NULL,
        last_used_at DATETIME NULL,
        last_ip VARCHAR(64) NULL,
        revoked_at DATETIME NULL,
        revoked_by INT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        UNIQUE KEY machine_keys_token_hash (token_hash)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`, 'machine_keys 표 만듦');
    } else console.log(`${TAG} machine_keys 이미 있음 — skip`);

    if (!(await hasTable('content_runs'))) {
      await run(`CREATE TABLE content_runs (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        kind ENUM('plan','attest','report') NOT NULL,
        key_id INT NULL,
        started_at DATETIME NOT NULL,
        finished_at DATETIME NULL,
        ok TINYINT(1) NULL,
        counts JSON NULL,
        message TEXT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        KEY content_runs_kind_started (kind, started_at),
        KEY content_runs_key (key_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`, 'content_runs 표 만듦');
    } else console.log(`${TAG} content_runs 이미 있음 — skip`);

    if (!(await hasTable('content_plans'))) {
      await run(`CREATE TABLE content_plans (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        week_start DATE NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'planned',
        items JSON NULL,
        note TEXT NULL,
        created_by_key INT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        UNIQUE KEY content_plans_week (week_start)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`, 'content_plans 표 만듦');
    } else console.log(`${TAG} content_plans 이미 있음 — skip`);

    console.log(`${TAG} 끝${DRY ? ' (dry)' : ''}`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
