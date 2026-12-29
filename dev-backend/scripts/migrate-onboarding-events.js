#!/usr/bin/env node
// 첫날 기록 표 1개 — 멱등(매 배포 실행 안전). 설계 docs/FIRST_DAY_DESIGN.md §8 «모름인 단계를 위해 남길 기록»
//   onboarding_events — 어느 화면을 열고 무엇을 골랐나. IP·기기 문자열·자유 글 없음.
//   ★ 코드 배포 **전에**(PM2 reload 전).   롤백: 코드 revert(표 잔존은 무해).   사용: node scripts/migrate-onboarding-events.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-onboarding-events]';
const DDL = `CREATE TABLE IF NOT EXISTS onboarding_events (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  business_id INT NULL,
  kind VARCHAR(40) NOT NULL,
  surface ENUM('web','ios','android') NOT NULL DEFAULT 'web',
  meta JSON NULL,
  created_at DATETIME NOT NULL,
  KEY idx_oe_kind_at (kind, created_at),
  KEY idx_oe_user (user_id, created_at),
  KEY idx_oe_biz (business_id, created_at),
  CONSTRAINT fk_oe_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_oe_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function exists() {
  const [r] = await sequelize.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'onboarding_events'");
  return r.length > 0;
}

(async () => {
  try {
    if (await exists()) console.log(`${TAG} 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) 만들 예정`);
    else {
      await sequelize.query(DDL);
      if (!(await exists())) throw new Error('생성 확인 실패');
      console.log(`${TAG} 생성`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
