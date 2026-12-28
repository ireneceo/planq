#!/usr/bin/env node
// 고객 안내 메일 표 3개 — 멱등(매 배포 실행 안전). 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §1
//   client_notices · client_notice_recipients · client_notice_optouts. 기존 표는 건드리지 않는다.
//   ★ 코드 배포 **전에**(PM2 reload 전) — 작업자가 켜지자마자 이 표를 읽는다.
//   롤백: 코드 revert(표 잔존은 무해).   사용: node scripts/migrate-client-notices.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-client-notices]';

const TABLES = {
  client_notices: `CREATE TABLE IF NOT EXISTS client_notices (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    created_by INT NOT NULL,
    idempotency_key VARCHAR(64) NOT NULL,
    subject VARCHAR(120) NOT NULL,
    body TEXT NOT NULL,
    buttons JSON NOT NULL,
    lang ENUM('ko','en') NOT NULL DEFAULT 'ko',
    status ENUM('sending','done','stopped') NOT NULL DEFAULT 'sending',
    stop_reason VARCHAR(40) NULL,
    recipient_count INT NOT NULL DEFAULT 0,
    promo_flag TINYINT(1) NOT NULL DEFAULT 0,
    finished_at DATETIME NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uniq_cn_idem (idempotency_key),
    KEY client_notices_business_id_id (business_id, id),
    CONSTRAINT fk_cn_biz FOREIGN KEY (business_id) REFERENCES businesses (id),
    CONSTRAINT fk_cn_user FOREIGN KEY (created_by) REFERENCES users (id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  client_notice_recipients: `CREATE TABLE IF NOT EXISTS client_notice_recipients (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    notice_id INT NOT NULL,
    business_id INT NOT NULL,
    client_id INT NULL,
    email VARCHAR(254) NOT NULL,
    email_norm VARCHAR(254) NOT NULL,
    display_name VARCHAR(100) NULL,
    status ENUM('queued','sending','sent','failed','unknown','skipped') NOT NULL DEFAULT 'queued',
    reason VARCHAR(60) NULL,
    attempt TINYINT NOT NULL DEFAULT 0,
    queued_at DATETIME NOT NULL,
    claimed_at DATETIME NULL,
    sent_at DATETIME NULL,
    email_log_id INT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uniq_cnr_notice_email (notice_id, email_norm),
    KEY idx_cnr_status (status, id),
    KEY idx_cnr_biz_queued (business_id, queued_at),
    KEY idx_cnr_email_queued (email_norm, queued_at),
    CONSTRAINT fk_cnr_notice FOREIGN KEY (notice_id) REFERENCES client_notices (id),
    CONSTRAINT fk_cnr_biz FOREIGN KEY (business_id) REFERENCES businesses (id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  client_notice_optouts: `CREATE TABLE IF NOT EXISTS client_notice_optouts (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    email_norm VARCHAR(254) NOT NULL,
    source ENUM('page','one_click') NOT NULL,
    cleared_at DATETIME NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uniq_cno_biz_email (business_id, email_norm),
    CONSTRAINT fk_cno_biz FOREIGN KEY (business_id) REFERENCES businesses (id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};

(async () => {
  try {
    for (const [name, sql] of Object.entries(TABLES)) {
      const [had] = await sequelize.query('SHOW TABLES LIKE ?', { replacements: [name] });
      if (had.length) { console.log(TAG, name, '이미 있음 — skip'); continue; }
      if (DRY) { console.log(TAG, '(dry) 만들 표:', name); continue; }
      await sequelize.query(sql);
      console.log(TAG, name, '만듦');
    }
    process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
