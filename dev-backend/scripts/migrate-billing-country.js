// 워크스페이스 청구 국가 — businesses.billing_country (2글자, NULL). 멱등 (매 배포 실행 안전). 2026-12-08
//   설계 docs/OVERSEAS_USD_BILLING_DESIGN.md (Fable DESIGN-READY · Irene «권고대로»). 백필 없음 —
//   비어 있으면 services/billingCurrency 가 살아 있는 구독 통화 → 언어·시간대 제안 순으로 정한다.
//   ★ PM2 reload 앞 — 새 코드가 칸을 읽는다(없으면 플랜 화면·결제가 500).
// 롤백: 코드만 revert. 칸은 남긴다(옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has() {
  const [rows] = await sequelize.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'businesses' AND COLUMN_NAME = 'billing_country'");
  return rows.length === 1;
}

async function run() {
  if (!(await has())) {
    await sequelize.query('ALTER TABLE `businesses` ADD COLUMN `billing_country` CHAR(2) NULL AFTER `timezone`');
    console.log('[migration] businesses.billing_country 추가');
  }
  if (!(await has())) throw new Error('ALTER 는 돌았는데 칸이 없다 — 판정 실패');
  console.log('[migration] billing_country 칸 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] billing_country 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
