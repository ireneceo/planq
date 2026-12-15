// 가입 설문 — 표 1개(signup_surveys). 멱등(매 배포 실행 안전). 설계 docs/marketing/SIGNUP_SURVEY_OFFER_DESIGN.md §9
//   ★ 순서: PM2 reload 보다 먼저 — 청구 내역 함수가 이 표를 읽는다(없으면 첫 체크아웃이 500).
//   롤백: 코드 revert(새 표 잔존은 무해).
//   사용: node scripts/migrate-signup-survey.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-signup-survey]';

const DDL = `CREATE TABLE \`signup_surveys\` (
  \`business_id\` INT NOT NULL,
  \`user_id\` INT NOT NULL,
  \`source\` VARCHAR(30) NOT NULL,
  \`source_other\` VARCHAR(80) NULL,
  \`search_text\` VARCHAR(120) NULL,
  \`pains\` JSON NOT NULL,
  \`pain_other\` VARCHAR(80) NULL,
  \`tools\` JSON NULL,
  \`help\` VARCHAR(10) NULL,
  \`answered_via\` VARCHAR(12) NOT NULL DEFAULT 'welcome',
  \`offer_expires_at\` DATETIME NULL,
  \`offer_skip_reason\` VARCHAR(30) NULL,
  \`offer_reminded_at\` DATETIME NULL,
  \`created_at\` DATETIME NOT NULL,
  \`updated_at\` DATETIME NOT NULL,
  PRIMARY KEY (\`business_id\`),
  KEY \`signup_surveys_created_at\` (\`created_at\`),
  KEY \`signup_surveys_offer_expires_at\` (\`offer_expires_at\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;

async function main() {
  const [r] = await sequelize.query("SHOW TABLES LIKE 'signup_surveys'");
  if (r.length) console.log(`${TAG} signup_surveys 이미 있음 — skip`);
  else if (DRY) console.log(`${TAG} (dry) CREATE TABLE signup_surveys`);
  else { await sequelize.query(DDL); console.log(`${TAG} signup_surveys 만듦`); }
}

main().then(() => sequelize.close()).catch(async (e) => { console.error(TAG, e.message); await sequelize.close().catch(() => {}); process.exit(1); });
