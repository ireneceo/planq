// 리퍼럴(추천) — 표 2개 + businesses.referral_discount_until. 멱등(매 배포 실행 안전). 제안서 docs/REFERRAL_PROPOSAL_2026-12-08.md §6
//   ★ 순서: PM2 reload 보다 먼저 — Business 모델이 referral_discount_until 을 SELECT 하므로 없으면 워크스페이스 조회가 전부 500.
//   롤백: 코드 revert(새 표·칸 잔존은 무해).
//   사용: node scripts/migrate-referral.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-referral]';

const TABLES = {
  referral_codes: `CREATE TABLE \`referral_codes\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`business_id\` INT NOT NULL,
    \`code\` VARCHAR(16) NOT NULL,
    \`created_by\` INT NULL,
    \`created_at\` DATETIME NOT NULL,
    \`updated_at\` DATETIME NOT NULL,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uq_referral_codes_business\` (\`business_id\`),
    UNIQUE KEY \`uq_referral_codes_code\` (\`code\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  referrals: `CREATE TABLE \`referrals\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`referrer_business_id\` INT NOT NULL,
    \`invitee_business_id\` INT NOT NULL,
    \`invitee_user_id\` INT NOT NULL,
    \`source\` ENUM('link','code','client_invite') NOT NULL,
    \`status\` ENUM('signed_up','qualifying','rewarded','held','void') NOT NULL DEFAULT 'signed_up',
    \`qualify_at\` DATETIME NULL,
    \`rewarded_at\` DATETIME NULL,
    \`reward_until\` DATETIME NULL,
    \`hold_reason\` VARCHAR(40) NULL,
    \`void_reason\` VARCHAR(40) NULL,
    \`decided_by\` INT NULL,
    \`created_at\` DATETIME NOT NULL,
    \`updated_at\` DATETIME NOT NULL,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uq_referrals_invitee\` (\`invitee_business_id\`),
    KEY \`referrals_referrer_business_id_status\` (\`referrer_business_id\`, \`status\`),
    KEY \`referrals_status_qualify_at\` (\`status\`, \`qualify_at\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
};

async function main() {
  for (const [name, ddl] of Object.entries(TABLES)) {
    const [r] = await sequelize.query('SHOW TABLES LIKE ?', { replacements: [name] });
    if (r.length) { console.log(`${TAG} ${name} 이미 있음 — skip`); continue; }
    if (DRY) { console.log(`${TAG} (dry) CREATE TABLE ${name}`); continue; }
    await sequelize.query(ddl);
    console.log(`${TAG} ${name} 만듦`);
  }
  const [c] = await sequelize.query("SHOW COLUMNS FROM `businesses` LIKE 'referral_discount_until'");
  if (c[0]) console.log(`${TAG} businesses.referral_discount_until 이미 있음 — skip`);
  else {
    const sql = 'ALTER TABLE `businesses` ADD COLUMN `referral_discount_until` DATETIME NULL';
    if (DRY) console.log(`${TAG} (dry) ${sql}`);
    else { await sequelize.query(sql); console.log(`${TAG} businesses.referral_discount_until 추가`); }
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(TAG, e.message); process.exit(1); });
