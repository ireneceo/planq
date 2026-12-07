// 2026-12-07 메신저 업무 알림(docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md) — 멱등.
//   notification_prefs.channel ENUM 끝에 kakao·whatsapp · notifications.messenger_escalated_at ·
//   messenger_contacts · messenger_settings · messenger_logs · messenger_verify_logs 4표.
//   ★ 코드보다 먼저(배포 슬롯) — 모델이 새 칸을 SELECT 한다(없으면 알림 목록 500). 롤백: 코드 revert 만(칸·표 잔존 무해).
//   사용: node scripts/migrate-messenger.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-messenger]';

async function q(sql, rep) { const [r] = await sequelize.query(sql, rep ? { replacements: rep } : undefined); return r; }
async function run(desc, sql) { if (DRY) { console.log(`${TAG} (dry) ${desc}`); return; } await q(sql); console.log(`${TAG} ${desc}`); }
async function tableExists(t) { return (await q('SHOW TABLES LIKE ?', [t])).length > 0; }

(async () => {
  try {
    const col = (await q("SHOW COLUMNS FROM `notification_prefs` LIKE 'channel'"))[0];
    if (!/'kakao'/.test(col.Type)) {
      await run('notification_prefs.channel ENUM + kakao,whatsapp',
        "ALTER TABLE `notification_prefs` MODIFY `channel` ENUM('inbox','chat','email','push','kakao','whatsapp') NOT NULL");
    } else console.log(`${TAG} notification_prefs.channel 이미 확장됨 — skip`);

    if (!(await q("SHOW COLUMNS FROM `notifications` LIKE 'messenger_escalated_at'")).length) {
      await run('notifications.messenger_escalated_at 추가', 'ALTER TABLE `notifications` ADD COLUMN `messenger_escalated_at` DATETIME NULL');
    } else console.log(`${TAG} notifications.messenger_escalated_at 이미 있음 — skip`);

    if (!(await tableExists('messenger_contacts'))) await run('messenger_contacts 만듦', `CREATE TABLE \`messenger_contacts\` (
      \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`user_id\` INT NOT NULL,
      \`channel\` ENUM('kakao','whatsapp') NOT NULL,
      \`phone_e164\` VARCHAR(20) NOT NULL,
      \`phone_hash\` VARCHAR(64) NOT NULL,
      \`consent_at\` DATETIME NULL, \`verified_at\` DATETIME NULL,
      \`verify_code_hash\` VARCHAR(64) NULL, \`verify_expires_at\` DATETIME NULL,
      \`verify_attempts\` INT NOT NULL DEFAULT 0, \`fail_streak\` INT NOT NULL DEFAULT 0,
      \`needs_check\` TINYINT(1) NOT NULL DEFAULT 0,
      \`revoked_at\` DATETIME NULL, \`revoked_reason\` VARCHAR(40) NULL,
      \`created_at\` DATETIME NOT NULL, \`updated_at\` DATETIME NOT NULL,
      KEY \`messenger_contacts_user_id_channel\` (\`user_id\`,\`channel\`),
      KEY \`messenger_contacts_phone_hash_channel\` (\`phone_hash\`,\`channel\`),
      CONSTRAINT \`messenger_contacts_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    else console.log(`${TAG} messenger_contacts 이미 있음 — skip`);

    if (!(await tableExists('messenger_settings'))) await run('messenger_settings 만듦', `CREATE TABLE \`messenger_settings\` (
      \`user_id\` INT NOT NULL PRIMARY KEY,
      \`delay_min\` INT NOT NULL DEFAULT 5, \`quiet_on\` TINYINT(1) NOT NULL DEFAULT 0,
      \`created_at\` DATETIME NOT NULL, \`updated_at\` DATETIME NOT NULL,
      CONSTRAINT \`messenger_settings_user_fk\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    else console.log(`${TAG} messenger_settings 이미 있음 — skip`);

    if (!(await tableExists('messenger_logs'))) await run('messenger_logs 만듦', `CREATE TABLE \`messenger_logs\` (
      \`id\` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`user_id\` INT NULL, \`business_id\` INT NULL,
      \`channel\` ENUM('kakao','whatsapp') NOT NULL,
      \`kind\` ENUM('alert','verify') NOT NULL DEFAULT 'alert',
      \`notification_ids\` JSON NULL, \`template\` VARCHAR(60) NULL,
      \`status\` ENUM('sent','failed','skipped') NOT NULL, \`skip_reason\` VARCHAR(40) NULL,
      \`provider_message_id\` VARCHAR(120) NULL, \`status_code\` INT NULL, \`error_message\` VARCHAR(500) NULL,
      \`cost_krw\` INT NOT NULL DEFAULT 0,
      \`created_at\` DATETIME NOT NULL, \`updated_at\` DATETIME NOT NULL,
      KEY \`messenger_logs_user_id_created_at\` (\`user_id\`,\`created_at\`),
      KEY \`messenger_logs_business_id_created_at\` (\`business_id\`,\`created_at\`),
      KEY \`messenger_logs_status_created_at\` (\`status\`,\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    else console.log(`${TAG} messenger_logs 이미 있음 — skip`);

    if (!(await tableExists('messenger_verify_logs'))) await run('messenger_verify_logs 만듦', `CREATE TABLE \`messenger_verify_logs\` (
      \`id\` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`user_id\` INT NOT NULL, \`channel\` ENUM('kakao','whatsapp') NOT NULL,
      \`phone_hash\` VARCHAR(64) NOT NULL, \`status\` ENUM('sent','failed','skipped') NOT NULL,
      \`created_at\` DATETIME NOT NULL,
      KEY \`messenger_verify_logs_phone_hash_created_at\` (\`phone_hash\`,\`created_at\`),
      KEY \`messenger_verify_logs_user_id_created_at\` (\`user_id\`,\`created_at\`),
      KEY \`messenger_verify_logs_created_at\` (\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    else console.log(`${TAG} messenger_verify_logs 이미 있음 — skip`);

    console.log(`${TAG} 끝`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
