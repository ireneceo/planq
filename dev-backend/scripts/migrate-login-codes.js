// 이메일 코드 로그인 — login_codes 표. 멱등. 2026-12-16 · docs/EMAIL_CODE_LOGIN_DESIGN.md §3.
// ★ 순서: PM2 reload 보다 먼저(모델이 표를 선언한다). 롤백: 코드만 되돌린다 — 표는 남아도 무해(읽는 코드가 없다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-login-codes]';
(async () => {
  try {
    const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'login_codes'`);
    if (Number(r[0].n) > 0) { console.log(TAG, '이미 있음 — skip'); process.exit(0); }
    await sequelize.query(`CREATE TABLE IF NOT EXISTS login_codes (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      challenge_hash CHAR(64) NOT NULL,
      code_hmac CHAR(64) NOT NULL,
      email_hash CHAR(64) NOT NULL,
      attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
      expires_at DATETIME NOT NULL,
      consumed_at DATETIME NULL,
      consumed_reason ENUM('used','superseded','locked','revoked') NULL,
      ip VARCHAR(64) NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY login_codes_challenge (challenge_hash),
      KEY login_codes_user (user_id, created_at),
      CONSTRAINT login_codes_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log(TAG, 'login_codes 만듦');
    process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
