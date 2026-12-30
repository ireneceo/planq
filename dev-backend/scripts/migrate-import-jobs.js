#!/usr/bin/env node
// 이사 도우미 원장 표 2개 — 멱등(매 배포 실행 안전). 설계 docs/NOTION_IMPORT_DESIGN.md §4
//   import_jobs 한 번의 이사 · import_items 저쪽 것 하나 = 한 줄(제목·개수만, 본문은 저장하지 않는다)
//   active_key: 살아 있는 이사는 (워크스페이스·사람·출처)당 하나 — 탭 두 개로 두 벌을 만들지 않게 DB 가 막는다
//   ★ 코드 배포 **전에**(PM2 reload 전).   롤백: 코드 revert(표 잔존은 무해).   사용: node scripts/migrate-import-jobs.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-import-jobs]';
const TABLES = {
  import_jobs: `CREATE TABLE IF NOT EXISTS import_jobs (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    user_id INT NOT NULL,
    source VARCHAR(20) NOT NULL DEFAULT 'notion',
    status VARCHAR(20) NOT NULL DEFAULT 'scanning',
    access_token_encrypted TEXT NULL,
    refresh_token_encrypted TEXT NULL,
    source_workspace_id VARCHAR(64) NULL,
    source_workspace_name VARCHAR(200) NULL,
    options JSON NULL,
    totals JSON NULL,
    error_code VARCHAR(60) NULL,
    phase VARCHAR(12) NOT NULL DEFAULT 'scan',
    active_key VARCHAR(80) GENERATED ALWAYS AS (IF(status IN ('scanning','ready','moving','undoing','failed'), CONCAT(business_id, ':', user_id, ':', source), NULL)) VIRTUAL,
    served_at DATETIME(3) NULL,
    revoke_at DATETIME NULL,
    lease_until DATETIME NULL,
    lease_key VARCHAR(40) NULL,
    scanned_at DATETIME NULL,
    move_started_at DATETIME NULL,
    finished_at DATETIME NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_ij_active (active_key),
    KEY idx_ij_owner (business_id, user_id, id),
    KEY idx_ij_work (status, lease_until),
    CONSTRAINT fk_ij_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
    CONSTRAINT fk_ij_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  import_items: `CREATE TABLE IF NOT EXISTS import_items (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    job_id INT NOT NULL,
    business_id INT NOT NULL,
    kind VARCHAR(12) NOT NULL,
    source_id VARCHAR(120) NOT NULL,
    parent_source_id VARCHAR(120) NULL,
    alt_id VARCHAR(120) NULL,
    root_title VARCHAR(200) NULL,
    title VARCHAR(300) NOT NULL DEFAULT '',
    depth INT NOT NULL DEFAULT 0,
    in_table TINYINT(1) NOT NULL DEFAULT 0,
    size BIGINT NULL,
    row_count INT NULL,
    last_edited_at DATETIME NULL,
    scanned TINYINT(1) NOT NULL DEFAULT 0,
    verdict VARCHAR(12) NOT NULL DEFAULT 'as_is',
    reasons JSON NULL,
    hold VARCHAR(12) NULL,
    selected TINYINT(1) NOT NULL DEFAULT 1,
    state VARCHAR(12) NOT NULL DEFAULT 'pending',
    error_code VARCHAR(60) NULL,
    target_type VARCHAR(12) NULL,
    target_id INT NULL,
    target_hash CHAR(64) NULL,
    links_state VARCHAR(8) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_ii_source (job_id, kind, source_id),
    KEY idx_ii_state (job_id, state, kind),
    KEY idx_ii_target (business_id, source_id, state),
    CONSTRAINT fk_ii_job FOREIGN KEY (job_id) REFERENCES import_jobs (id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};
const exists = async (name) => (await sequelize.query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [name] }))[0].length > 0;

(async () => {
  try {
    for (const [name, ddl] of Object.entries(TABLES)) {
      if (await exists(name)) { console.log(`${TAG} ${name} 이미 있음 — skip`); continue; }
      if (DRY) { console.log(`${TAG} (dry) ${name} 만들 예정`); continue; }
      await sequelize.query(ddl);
      if (!(await exists(name))) throw new Error(`${name} 생성 확인 실패`);
      console.log(`${TAG} ${name} 생성`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
