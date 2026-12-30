#!/usr/bin/env node
// 맡기기 = 초대 — task_pending_assigns 새 표. 멱등(매 배포 실행 안전). 설계 docs/FIRST_DAY_DESIGN.md §4
//   ★ 코드 배포 **전에**(PM2 reload 전) — 초대 화면·업무 상세가 이 표를 읽으므로 없으면 500.
//   롤백: 코드 revert(표 잔존은 무해).   사용: node scripts/migrate-task-pending-assigns.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-task-pending-assigns]';
const DDL = `CREATE TABLE IF NOT EXISTS task_pending_assigns (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  business_id INT NOT NULL,
  task_id INT NOT NULL,
  member_id INT NOT NULL,
  created_by INT NOT NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uniq_tpa_task (task_id),
  KEY idx_tpa_member (member_id),
  KEY idx_tpa_biz (business_id),
  CONSTRAINT fk_tpa_task FOREIGN KEY (task_id) REFERENCES tasks (id) ON DELETE CASCADE,
  CONSTRAINT fk_tpa_member FOREIGN KEY (member_id) REFERENCES business_members (id) ON DELETE CASCADE,
  CONSTRAINT fk_tpa_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  CONSTRAINT fk_tpa_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function hasTable() {
  const [r] = await sequelize.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'task_pending_assigns'");
  return r.length > 0;
}

(async () => {
  try {
    if (await hasTable()) console.log(`${TAG} 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) 만들 예정`);
    else {
      await sequelize.query(DDL);
      if (!(await hasTable())) throw new Error('생성 확인 실패');
      console.log(`${TAG} 생성`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
