// widget_tokens 표 (2026-12-08, 멱등) — 아이폰 위젯 열쇠. docs/IOS_WIDGET_DESIGN.md.
//   ★ PM2 reload 전: 새 코드의 /api/widget/* 가 이 표를 읽는다(없으면 위젯 요약·발급 500 — 다른 화면은 무관).
//   표 추가만 — 기존 표 불변. 롤백은 코드만(표는 남겨도 무해).
const { sequelize } = require('../config/database');

async function run() {
  const [rows] = await sequelize.query("SHOW TABLES LIKE 'widget_tokens'");
  if (rows.length) {
    console.log('[widget-tokens] 이미 있음 — skip');
    return;
  }
  await sequelize.query(`
    CREATE TABLE widget_tokens (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      business_id INT NOT NULL,
      device_id VARCHAR(64) NOT NULL,
      token_hash VARCHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      last_used_at DATETIME NULL,
      revoked_at DATETIME NULL,
      revoked_reason VARCHAR(32) NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY widget_tokens_token_hash (token_hash),
      KEY widget_tokens_user_id_device_id (user_id, device_id),
      CONSTRAINT widget_tokens_user_fk FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
      CONSTRAINT widget_tokens_business_fk FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('[widget-tokens] widget_tokens 표 만듦');
}

run()
  .then(() => process.exit(0))
  .catch((e) => { console.error('[widget-tokens] 실패:', e); process.exit(1); });
