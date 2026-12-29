#!/usr/bin/env node
// 연결 제안 표 2개 — 멱등(매 배포 실행 안전). 설계 docs/LINK_SUGGEST_DESIGN.md §2.1
//   post_clients(문서↔고객 이름표) · link_suggest_dismissals([아니요] 기억). 기존 표는 건드리지 않는다.
//   ★ 코드 배포 **전에**(PM2 reload 전).   롤백: 코드 revert(표 잔존은 무해).   사용: node scripts/migrate-link-suggest.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-link-suggest]';

const TABLES = {
  post_clients: `CREATE TABLE IF NOT EXISTS post_clients (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    post_id INT NOT NULL,
    client_id INT NOT NULL,
    created_by INT NULL,
    via ENUM('manual','suggest') NOT NULL DEFAULT 'manual',
    created_at DATETIME NOT NULL,
    UNIQUE KEY uniq_pc_post_client (post_id, client_id),
    KEY idx_pc_biz_client (business_id, client_id),
    CONSTRAINT fk_pc_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
    CONSTRAINT fk_pc_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
    CONSTRAINT fk_pc_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
    CONSTRAINT fk_pc_user FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  link_suggest_dismissals: `CREATE TABLE IF NOT EXISTS link_suggest_dismissals (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    source_type ENUM('email_thread','post') NOT NULL,
    source_id INT NOT NULL,
    client_id INT NOT NULL,
    dismissed_by INT NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uniq_lsd_source_client (source_type, source_id, client_id),
    KEY idx_lsd_biz_client (business_id, client_id),
    CONSTRAINT fk_lsd_biz FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
    CONSTRAINT fk_lsd_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE,
    CONSTRAINT fk_lsd_user FOREIGN KEY (dismissed_by) REFERENCES users (id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};

async function exists(name) {
  const [r] = await sequelize.query('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [name] });
  return r.length > 0;
}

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
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
