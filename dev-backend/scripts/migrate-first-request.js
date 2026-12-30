#!/usr/bin/env node
// 첫날 3단계 — 멱등(매 배포 실행 안전). 설계 docs/FIRST_DAY_DESIGN.md §3·§5
//   businesses.first_request ENUM NULL(옛 행 그대로 NULL = /first 가 절대 안 뜬다) · task_sources 새 표(붙여 넣은 부탁의 원문).
//   ★ 코드 배포 **전에**(PM2 reload 전) — Business 모델이 first_request 를 SELECT 하므로 없으면 워크스페이스 조회 전부 500.
//   롤백: 코드 revert(칸·표 잔존은 무해).   사용: node scripts/migrate-first-request.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-first-request]';

const DDL = `CREATE TABLE IF NOT EXISTS task_sources (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  task_id INT NOT NULL,
  business_id INT NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'paste',
  text TEXT NOT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uniq_ts_task (task_id),
  KEY idx_ts_biz (business_id),
  CONSTRAINT fk_ts_task FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_ts_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  CONSTRAINT fk_ts_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function colType() {
  const [r] = await sequelize.query("SELECT COLUMN_TYPE t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'businesses' AND COLUMN_NAME = 'first_request'");
  return r[0] ? r[0].t : null;
}
async function hasTable() {
  const [r] = await sequelize.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_sources'");
  return r.length > 0;
}

(async () => {
  try {
    const t = await colType();
    if (t) {
      if (!/enum\('pending','done','skipped'\)/i.test(t)) throw new Error(`businesses.first_request 형이 다름: ${t}`);
      console.log(`${TAG} businesses.first_request 이미 있음 — skip`);
    } else if (DRY) console.log(`${TAG} (dry) ADD businesses.first_request`);
    else {
      await sequelize.query("ALTER TABLE businesses ADD COLUMN first_request ENUM('pending','done','skipped') NULL");
      if (!(await colType())) throw new Error('first_request 추가 확인 실패');
      console.log(`${TAG} businesses.first_request 추가`);
    }
    if (await hasTable()) console.log(`${TAG} task_sources 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) task_sources 만들 예정`);
    else {
      await sequelize.query(DDL);
      if (!(await hasTable())) throw new Error('task_sources 생성 확인 실패');
      console.log(`${TAG} task_sources 생성`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
