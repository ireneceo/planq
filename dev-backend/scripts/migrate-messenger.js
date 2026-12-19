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

    // ── v3(2026-12-14) 결제·체험 안내(A-2a) · 발신 채널·받는 사람 종류(고객 알림 B 대비) · 예약 발송 줄 ──
    const kindCol = (await q("SHOW COLUMNS FROM `messenger_logs` LIKE 'kind'"))[0];
    if (kindCol && !/'account'/.test(kindCol.Type)) {
      await run('messenger_logs.kind ENUM + account,biz', "ALTER TABLE `messenger_logs` MODIFY `kind` ENUM('alert','verify','account','biz') NOT NULL DEFAULT 'alert'");
    } else console.log(`${TAG} messenger_logs.kind 이미 확장됨 — skip`);
    const stCol = (await q("SHOW COLUMNS FROM `messenger_logs` LIKE 'status'"))[0];
    if (stCol && !/'queued'/.test(stCol.Type)) {
      await run('messenger_logs.status ENUM + queued', "ALTER TABLE `messenger_logs` MODIFY `status` ENUM('sent','failed','skipped','queued') NOT NULL");
    } else console.log(`${TAG} messenger_logs.status 이미 확장됨 — skip`);
    const addCol = async (table, name, ddl) => {
      if (!(await q(`SHOW COLUMNS FROM \`${table}\` LIKE '${name}'`)).length) await run(`${table}.${name} 추가`, `ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
      else console.log(`${TAG} ${table}.${name} 이미 있음 — skip`);
    };
    await addCol('messenger_logs', 'recipient_type', "`recipient_type` ENUM('user','client_contact','booker') NOT NULL DEFAULT 'user'");
    await addCol('messenger_logs', 'sender_profile', '`sender_profile` VARCHAR(40) NULL');
    await addCol('messenger_logs', 'event_key', '`event_key` VARCHAR(160) NULL');
    await addCol('messenger_logs', 'send_after', '`send_after` DATETIME NULL');
    await addCol('messenger_logs', 'payload', '`payload` JSON NULL');
    if (!(await q("SHOW INDEX FROM `messenger_logs` WHERE Key_name = 'messenger_logs_event_key_channel'")).length) {
      await run('messenger_logs UNIQUE(event_key, channel)', 'ALTER TABLE `messenger_logs` ADD UNIQUE KEY `messenger_logs_event_key_channel` (`event_key`,`channel`)');
    } else console.log(`${TAG} messenger_logs_event_key_channel 이미 있음 — skip`);
    if (!(await q("SHOW INDEX FROM `messenger_logs` WHERE Key_name = 'messenger_logs_status_send_after'")).length) {
      await run('messenger_logs INDEX(status, send_after)', 'ALTER TABLE `messenger_logs` ADD KEY `messenger_logs_status_send_after` (`status`,`send_after`)');
    } else console.log(`${TAG} messenger_logs_status_send_after 이미 있음 — skip`);
    await addCol('messenger_verify_logs', 'branch', '`branch` VARCHAR(10) NULL');
    await addCol('messenger_settings', 'account_on', '`account_on` TINYINT(1) NOT NULL DEFAULT 1');

    // ── 2026-12-19 선택 기능·월 포함량·알림 크레딧 (docs/messenger-integration/STEP1_CREDITS_DESIGN.md) ──
    await addCol('businesses', 'messenger_alerts_enabled', '`messenger_alerts_enabled` TINYINT(1) NOT NULL DEFAULT 0');
    await addCol('businesses', 'messenger_alerts_enabled_by', '`messenger_alerts_enabled_by` INT NULL');
    await addCol('businesses', 'messenger_alerts_enabled_at', '`messenger_alerts_enabled_at` DATETIME NULL');
    await addCol('messenger_logs', 'country', '`country` VARCHAR(2) NULL');
    await addCol('messenger_logs', 'credits_charged', '`credits_charged` INT NOT NULL DEFAULT 0');
    await addCol('messenger_logs', 'credit_ref', '`credit_ref` VARCHAR(40) NULL');
    if (!(await tableExists('messenger_credit_balances'))) await run('messenger_credit_balances 만듦', `CREATE TABLE \`messenger_credit_balances\` (
      \`business_id\` INT NOT NULL PRIMARY KEY,
      \`included_period\` VARCHAR(7) NULL, \`included_total\` INT NOT NULL DEFAULT 0, \`included_remaining\` INT NOT NULL DEFAULT 0,
      \`paid_remaining\` INT NOT NULL DEFAULT 0, \`paid_expires_at\` DATETIME NULL,
      \`low_notified_key\` VARCHAR(20) NULL, \`empty_notified_key\` VARCHAR(20) NULL,
      \`created_at\` DATETIME NOT NULL, \`updated_at\` DATETIME NOT NULL,
      CONSTRAINT \`messenger_credit_balances_biz_fk\` FOREIGN KEY (\`business_id\`) REFERENCES \`businesses\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    else console.log(`${TAG} messenger_credit_balances 이미 있음 — skip`);
    if (!(await tableExists('messenger_credit_ledger'))) await run('messenger_credit_ledger 만듦', `CREATE TABLE \`messenger_credit_ledger\` (
      \`id\` BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`business_id\` INT NOT NULL, \`bucket\` ENUM('included','paid') NOT NULL, \`delta\` INT NOT NULL,
      \`reason\` ENUM('grant_monthly','purchase','send','send_refund','expire','refund','admin_adjust') NOT NULL,
      \`ref_type\` VARCHAR(20) NOT NULL, \`ref_id\` VARCHAR(40) NOT NULL, \`balance_after\` INT NOT NULL,
      \`created_at\` DATETIME NOT NULL,
      UNIQUE KEY \`messenger_credit_ledger_once\` (\`business_id\`,\`reason\`,\`ref_type\`,\`ref_id\`,\`bucket\`),
      KEY \`messenger_credit_ledger_business_id_created_at\` (\`business_id\`,\`created_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    else console.log(`${TAG} messenger_credit_ledger 이미 있음 — skip`);

    // ── 2026-12-19 S2 충전 결제 — payments.kind 끝에 'credit' · cycle 끝에 'once'(한 번 사는 것 · 기간 없음) ──
    //   ★ ENUM 끝에 붙인다(기존 값 순서 불변). 모델이 새 값을 쓰기 전에(배포 슬롯 — 코드보다 먼저).
    const payKind = (await q("SHOW COLUMNS FROM `payments` LIKE 'kind'"))[0];
    if (!/'credit'/.test(payKind.Type)) {
      await run("payments.kind ENUM + credit", "ALTER TABLE `payments` MODIFY `kind` ENUM('plan','addon','credit') NOT NULL DEFAULT 'plan'");
    } else console.log(`${TAG} payments.kind 이미 credit 있음 — skip`);
    const payCycle = (await q("SHOW COLUMNS FROM `payments` LIKE 'cycle'"))[0];
    if (!/'once'/.test(payCycle.Type)) {
      await run("payments.cycle ENUM + once", "ALTER TABLE `payments` MODIFY `cycle` ENUM('monthly','yearly','once') NOT NULL");
    } else console.log(`${TAG} payments.cycle 이미 once 있음 — skip`);

    console.log(`${TAG} 끝`);
    process.exit(0);
  } catch (e) {
    console.error(`${TAG} 실패:`, e.message);
    process.exit(1);
  }
})();
