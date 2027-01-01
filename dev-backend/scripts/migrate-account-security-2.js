// 계정 보안 2단계 — 패스키·인증 앱·복구 코드·예비 이메일·계정 되찾기 표. 멱등 · 더하기만. docs/ACCOUNT_SECURITY_DESIGN.md 3절
// ★ 순서: PM2 reload 보다 먼저(모델이 이 칸들을 SELECT 한다). 되돌리기: 코드만 되돌린다 — 칸이 남아도 옛 코드는 그대로 돌고 아무도 로그아웃되지 않는다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-account-security-2]';

const has = async (kind, table, name) => {
  const src = kind === 'table' ? ['TABLES', '1=1'] : kind === 'column' ? ['COLUMNS', 'COLUMN_NAME = :name'] : ['STATISTICS', 'INDEX_NAME = :name'];
  const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.${src[0]}
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND ${src[1]}`, { replacements: { table, name } });
  return Number(r[0].n) > 0;
};
const run = async (label, exists, sql) => {
  if (exists) { console.log(TAG, `${label} 이미 있음`); return; }
  await sequelize.query(sql);
  console.log(TAG, `${label} 만듦`);
};

(async () => {
  try {
    const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
    await run('user_passkeys', await has('table', 'user_passkeys'), `CREATE TABLE user_passkeys (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      credential_id VARCHAR(1400) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      public_key TEXT NOT NULL,
      counter BIGINT NOT NULL DEFAULT 0,
      rp_id VARCHAR(190) NOT NULL,
      transports JSON NULL,
      name VARCHAR(60) NOT NULL,
      last_used_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY user_passkeys_credential (credential_id),
      KEY user_passkeys_user (user_id),
      CONSTRAINT user_passkeys_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('user_totp', await has('table', 'user_totp'), `CREATE TABLE user_totp (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      secret_enc TEXT NULL,
      confirmed_at DATETIME NULL,
      last_step BIGINT NULL,
      pending_secret_enc TEXT NULL,
      pending_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY user_totp_user (user_id),
      CONSTRAINT user_totp_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('user_recovery_codes', await has('table', 'user_recovery_codes'), `CREATE TABLE user_recovery_codes (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      batch_id CHAR(36) NOT NULL,
      code_hmac VARCHAR(80) NOT NULL,
      active_at DATETIME NULL,
      used_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      KEY user_recovery_codes_user (user_id, code_hmac),
      CONSTRAINT user_recovery_codes_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('user_backup_emails', await has('table', 'user_backup_emails'), `CREATE TABLE user_backup_emails (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      slot TINYINT NOT NULL,
      email VARCHAR(100) NOT NULL,
      verified_at DATETIME NOT NULL,
      usable_at DATETIME NOT NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY user_backup_emails_slot (user_id, slot),
      KEY user_backup_emails_email (email),
      CONSTRAINT user_backup_emails_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('account_recovery_requests', await has('table', 'account_recovery_requests'), `CREATE TABLE account_recovery_requests (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      path VARCHAR(16) NOT NULL,
      status VARCHAR(16) NOT NULL,
      ready_at DATETIME NULL,
      ready_noticed_at DATETIME NULL,
      expires_at DATETIME NOT NULL,
      approvals JSON NULL,
      closed_at DATETIME NULL,
      closed_by INT NULL,
      closed_how VARCHAR(32) NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      KEY account_recovery_user (user_id, status),
      KEY account_recovery_ready (status, ready_at),
      CONSTRAINT account_recovery_requests_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('second_factor_attempts', await has('table', 'second_factor_attempts'), `CREATE TABLE second_factor_attempts (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      kind VARCHAR(16) NOT NULL,
      ok TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      KEY second_factor_attempts_user (user_id, kind, created_at),
      CONSTRAINT second_factor_attempts_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('users.two_factor_on_at', await has('column', 'users', 'two_factor_on_at'), 'ALTER TABLE users ADD COLUMN two_factor_on_at DATETIME NULL');
    // 잠깐 쓰는 표식의 종류 — ENUM 끝에만 더한다(옛 값 순서 유지 = 표를 다시 쓰지 않는다)
    const [[kind]] = await sequelize.query("SHOW COLUMNS FROM ephemeral_tokens LIKE 'kind'");
    const more = ['webauthn_challenge', 'second_factor', 'recovery_code', 'recovery_sends', 'backup_email_code'].filter((k) => !kind.Type.includes(`'${k}'`));
    await run('ephemeral_tokens.kind', !more.length, `ALTER TABLE ephemeral_tokens MODIFY COLUMN kind ${kind.Type.slice(0, -1)},${more.map((k) => `'${k}'`).join(',')}) NOT NULL`);
    // 이미 확인된 예비 이메일 — 첫째 칸으로 옮겨 적는다(users 칸은 거울로 그대로 둔다). 확인한 날 + 7일부터 쓸 수 있다.
    const [, meta] = await sequelize.query(`INSERT INTO user_backup_emails (user_id, slot, email, verified_at, usable_at, created_at, updated_at)
      SELECT u.id, 1, LOWER(TRIM(u.secondary_email)), u.secondary_email_verified_at, DATE_ADD(u.secondary_email_verified_at, INTERVAL 7 DAY), NOW(), NOW()
        FROM users u WHERE u.secondary_email IS NOT NULL AND u.secondary_email <> '' AND u.secondary_email_verified_at IS NOT NULL AND u.anonymized_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM user_backup_emails b WHERE b.user_id = u.id AND b.slot = 1)`);
    console.log(TAG, `예비 이메일 옮겨 적음 ${typeof meta === 'number' ? meta : (meta && meta.affectedRows) || 0}건`);
    console.log(TAG, 'OK');
    process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
