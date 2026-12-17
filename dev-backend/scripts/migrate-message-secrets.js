// 채팅 «비밀값으로 보내기» — message_secrets 표. 멱등. 2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md §2.
// ★ 순서: sync-database.js 보다 먼저 — 모델 sync 가 먼저 만들면 FK 가 빠진다(그래도 이 스크립트가 다시 채운다). 롤백: 코드만 되돌린다 — 표는 남아도 무해(여는 문이 없다).
//   단 롤백하면 비밀 메시지는 «설명만 있는 글» 로 보인다(값은 금고에 그대로).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-message-secrets]';
const FKS = [
  ['business_id', 'businesses', 'message_secrets_biz_fk'],
  ['conversation_id', 'conversations', 'message_secrets_conv_fk'],
  ['message_id', 'messages', 'message_secrets_msg_fk'],
  ['sender_id', 'users', 'message_secrets_sender_fk'],
];
(async () => {
  try {
    const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_secrets'`);
    if (Number(r[0].n) > 0) {
      // 표가 모델 sync 로 먼저 생겼으면 FK(CASCADE)가 없다 — 빠진 것만 채운다(Fable 완료 검증 1차 FAIL).
      const [fks] = await sequelize.query(`SELECT CONSTRAINT_NAME n FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_secrets' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`);
      const [cols] = await sequelize.query(`SELECT COLUMN_NAME c FROM information_schema.KEY_COLUMN_USAGE
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'message_secrets' AND REFERENCED_TABLE_NAME IS NOT NULL`);
      const have = new Set(cols.map((x) => x.c));
      let added = 0;
      for (const [col, ref, name] of FKS) {
        if (have.has(col)) continue;
        // 짝 없는 행이 있으면 FK 를 걸 수 없다 — 가리키는 것이 사라진 비밀은 지운다(값을 남기지 않는다)
        await sequelize.query(`DELETE s FROM message_secrets s LEFT JOIN ${ref} t ON t.id = s.${col} WHERE t.id IS NULL`);
        await sequelize.query(`ALTER TABLE message_secrets ADD CONSTRAINT ${name} FOREIGN KEY (${col}) REFERENCES ${ref}(id) ON DELETE CASCADE`);
        added += 1;
      }
      console.log(TAG, added ? `이미 있음 — FK ${added}개 채움` : `이미 있음 — skip (FK ${fks.length})`);
      process.exit(0);
    }
    await sequelize.query(`CREATE TABLE IF NOT EXISTS message_secrets (
      id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      business_id INT NOT NULL,
      conversation_id INT NOT NULL,
      message_id INT NOT NULL,
      sender_id INT NOT NULL,
      value_enc TEXT NULL,
      erased_at DATETIME NULL,
      erased_by INT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY message_secrets_message (message_id),
      KEY message_secrets_conv (conversation_id),
      CONSTRAINT message_secrets_biz_fk FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
      CONSTRAINT message_secrets_conv_fk FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      CONSTRAINT message_secrets_msg_fk FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
      CONSTRAINT message_secrets_sender_fk FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log(TAG, 'message_secrets 만듦');
    process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
