// 2027-01-02 메일 서버 «막힘» 기록표 mail_server_blocks (docs/MAIL_BLOCK_GUIDE_DESIGN.md) — 새 표 하나 · 멱등 · 백필 없음.
//   ★ 코드보다 먼저 돈다(배포 슬롯) — 메일 받기 작업과 설정 화면이 이 표를 읽는다.
//   롤백: 코드 revert 만. 표가 남아도 무해(옛 코드는 읽지 않는다).
//   사용: node scripts/migrate-mail-server-blocks.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-mail-server-blocks]';
const TABLE = 'mail_server_blocks';

(async () => {
  try {
    await sequelize.authenticate();
    const [t] = await sequelize.query(`SHOW TABLES LIKE '${TABLE}'`);
    if (t.length) console.log(`${TAG} ${TABLE} 이미 있음 — skip`);
    else if (DRY) console.log(`${TAG} (dry) ${TABLE} 생성`);
    else {
      await sequelize.query(`CREATE TABLE IF NOT EXISTS ${TABLE} (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        slot VARCHAR(300) NOT NULL,
        business_id INT NOT NULL,
        email_account_id INT NULL,
        user_id INT NULL,
        scope ENUM('team','personal') NOT NULL DEFAULT 'team',
        email VARCHAR(255) NOT NULL,
        imap_host VARCHAR(200) NULL,
        imap_port INT NULL,
        smtp_host VARCHAR(200) NULL,
        smtp_port INT NULL,
        imap_blocked TINYINT(1) NOT NULL DEFAULT 0,
        smtp_blocked TINYINT(1) NOT NULL DEFAULT 0,
        first_detected_at DATETIME NOT NULL,
        last_tried_at DATETIME NOT NULL,
        notified_at DATETIME NULL,
        notice_open TINYINT(1) NOT NULL DEFAULT 0,
        resolved_at DATETIME NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        UNIQUE KEY uq_mail_server_blocks_slot (slot),
        INDEX mail_server_blocks_biz_open (business_id, resolved_at),
        INDEX mail_server_blocks_open_tried (resolved_at, last_tried_at),
        CONSTRAINT mail_server_blocks_biz_fk FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
        CONSTRAINT mail_server_blocks_acct_fk FOREIGN KEY (email_account_id) REFERENCES email_accounts(id) ON DELETE CASCADE,
        CONSTRAINT mail_server_blocks_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      console.log(`${TAG} ${TABLE} 생성`);
    }
    if (!DRY) {
      const [fk] = await sequelize.query("SELECT COUNT(*) n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='FOREIGN KEY'", { replacements: [TABLE] });
      if (Number(fk[0].n) < 3) throw new Error(`FK ${fk[0].n}/3`);
      console.log(`${TAG} 검증 OK`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    try { await sequelize.close(); } catch { /* ignore */ }
    process.exit(1);
  }
})();
