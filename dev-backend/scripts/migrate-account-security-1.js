// 계정 보안 1단계 — 기기·보안 링크·본인 확인 코드 칸. 멱등 · 더하기만. docs/ACCOUNT_SECURITY_DESIGN.md FIX-13
// ★ 순서: PM2 reload 보다 먼저(모델이 이 칸들을 SELECT 한다). 되돌리기: 코드만 되돌린다 — 칸이 남아도 옛 코드는 그대로 돌고 아무도 로그아웃되지 않는다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-account-security-1]';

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
    await run('login_devices', await has('table', 'login_devices'), `CREATE TABLE login_devices (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      browser_id CHAR(36) NOT NULL,
      client_kind VARCHAR(16) NOT NULL DEFAULT 'web',
      user_agent VARCHAR(500) NULL,
      country CHAR(2) NULL,
      login_method VARCHAR(24) NULL,
      first_seen_at DATETIME NOT NULL,
      last_seen_at DATETIME NOT NULL,
      alerted_at DATETIME NULL,
      step_up_at DATETIME NULL,
      step_up_method VARCHAR(24) NULL,
      trusted_until DATETIME NULL,
      revoked_at DATETIME NULL,
      revoked_reason VARCHAR(32) NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY login_devices_user_browser (user_id, browser_id),
      KEY login_devices_revoked (revoked_at),
      CONSTRAINT login_devices_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('account_security_tokens', await has('table', 'account_security_tokens'), `CREATE TABLE account_security_tokens (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      kind VARCHAR(24) NOT NULL,
      user_id INT NOT NULL,
      token_hash CHAR(64) NOT NULL,
      payload JSON NULL,
      held_email VARCHAR(100) NULL,
      expires_at DATETIME NOT NULL,
      used_at DATETIME NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY account_security_tokens_hash (token_hash),
      KEY account_security_tokens_user (user_id, kind),
      KEY account_security_tokens_held (held_email),
      CONSTRAINT account_security_tokens_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    await run('step_up_attempts', await has('table', 'step_up_attempts'), `CREATE TABLE step_up_attempts (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      login_device_id INT NOT NULL,
      ok TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      KEY step_up_attempts_user (user_id, created_at),
      CONSTRAINT step_up_attempts_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TAIL}`);
    const col = async (t, c, def) => run(`${t}.${c}`, await has('column', t, c), `ALTER TABLE ${t} ADD COLUMN ${c} ${def}`);
    await col('refresh_tokens', 'login_device_id', 'INT NULL');
    await run('refresh_tokens_login_device', await has('index', 'refresh_tokens', 'refresh_tokens_login_device'),
      'ALTER TABLE refresh_tokens ADD INDEX refresh_tokens_login_device (login_device_id)');
    await col('users', 'sessions_valid_from', 'DATETIME NULL');
    await col('login_codes', 'purpose', "VARCHAR(16) NOT NULL DEFAULT 'login'");
    await col('login_codes', 'login_device_id', 'INT NULL');
    await col('push_subscriptions', 'login_device_id', 'INT NULL');
    await col('widget_tokens', 'login_device_id', 'INT NULL');
    const [en] = await sequelize.query(`SELECT COLUMN_TYPE t FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'refresh_tokens' AND COLUMN_NAME = 'revoked_reason'`);
    const type = String(en[0].t);
    await run("refresh_tokens.revoked_reason 'device_revoked'", type.includes("'device_revoked'"),
      `ALTER TABLE refresh_tokens MODIFY COLUMN revoked_reason ${type.replace(/\)$/, ",'device_revoked')")} NULL`);
    console.log(TAG, 'OK');
    process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
