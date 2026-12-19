// 2026-12-19 공용 메일함 «볼 수 있는 사람» (docs/MAIL_VIEWER_LIST_DESIGN.md §3) — 멱등.
//
//   email_accounts.viewer_mode ENUM('all','list') NOT NULL DEFAULT 'all'  — 옛 행은 전부 'all' = 지금과 같음(데이터 안 옮김)
//   email_account_viewers 표 (UNIQUE account×user · 인덱스 biz×user · FK 3 CASCADE)
//   email_attachments.file_id 인덱스가 없으면 더한다(첨부 파일 판정이 파일 목록마다 돈다).
//   ★ **코드보다 먼저** 돈다(배포 슬롯) — services/mailViewers 가 칸·표를 읽는다.
//   롤백: 코드 revert 만. 칸·표 잔존은 무해(옛 코드는 읽지 않는다). 롤백 전 'list' 메일함 수를 적는다(롤백 동안 전원에게 열림).
//
//   사용: node scripts/migrate-mail-viewers.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-mail-viewers]';
const TABLE = 'email_account_viewers';

async function run(sql, what) {
  if (DRY) { console.log(`${TAG} (dry) ${what}`); return; }
  await sequelize.query(sql);
  console.log(`${TAG} ${what}`);
}

async function ensureColumn() {
  const [c] = await sequelize.query("SHOW COLUMNS FROM email_accounts LIKE 'viewer_mode'");
  if (c.length) { console.log(`${TAG} email_accounts.viewer_mode 이미 있음 — skip`); return; }
  await run("ALTER TABLE email_accounts ADD COLUMN viewer_mode ENUM('all','list') NOT NULL DEFAULT 'all'", 'email_accounts.viewer_mode 추가');
}

async function ensureTable() {
  const [t] = await sequelize.query(`SHOW TABLES LIKE '${TABLE}'`);
  if (t.length) { console.log(`${TAG} ${TABLE} 이미 있음 — skip`); return; }
  await run(`CREATE TABLE IF NOT EXISTS ${TABLE} (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    email_account_id INT NOT NULL,
    user_id INT NOT NULL,
    added_by INT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_mail_viewer_account_user (email_account_id, user_id),
    INDEX mail_viewer_biz_user (business_id, user_id),
    CONSTRAINT mail_viewer_biz_fk FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
    CONSTRAINT mail_viewer_acct_fk FOREIGN KEY (email_account_id) REFERENCES email_accounts(id) ON DELETE CASCADE,
    CONSTRAINT mail_viewer_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`, `${TABLE} 생성`);
}

async function ensureAttachmentIndex() {
  const [idx] = await sequelize.query("SHOW INDEX FROM email_attachments WHERE Column_name = 'file_id' AND Seq_in_index = 1");
  if (idx.length) { console.log(`${TAG} email_attachments.file_id 인덱스 있음 — skip`); return; }
  await run('ALTER TABLE email_attachments ADD INDEX email_attachments_file_id (file_id)', 'email_attachments.file_id 인덱스 추가');
}

async function verify() {
  const [c] = await sequelize.query("SHOW COLUMNS FROM email_accounts LIKE 'viewer_mode'");
  if (!c.length) throw new Error('viewer_mode 없음');
  const [fk] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='FOREIGN KEY'`, { replacements: [TABLE] });
  if (Number(fk[0].n) < 3) throw new Error(`FK ${fk[0].n}/3`);
  const [m] = await sequelize.query("SELECT viewer_mode, COUNT(*) n FROM email_accounts GROUP BY viewer_mode");
  console.log(`${TAG} 검증 OK — 메일함 ${m.map((r) => `${r.viewer_mode}=${r.n}`).join(' ')}`);
}

(async () => {
  try {
    await sequelize.authenticate();
    await ensureColumn();
    await ensureTable();
    await ensureAttachmentIndex();
    if (!DRY) await verify();
    await sequelize.close();
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    try { await sequelize.close(); } catch { /* ignore */ }
    process.exit(1);
  }
})();
