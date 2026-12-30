// 회사가 사업자등록을 한 나라 — businesses.tax_country (2글자, NULL). 멱등 (매 배포 실행 안전). 2026-12-30
//   설계 docs/TAX_COUNTRY_DESIGN.md (Fable). NULL = 모름 = 한국 기준(옛 동작 그대로).
//   백필: 유효한 한국 사업자등록번호(체크섬)가 있고 칸이 비어 있는 곳만 KR — NULL 과 KR 은 판정이 같아 화면 표시만 달라진다.
//   ★ PM2 reload 앞 — 모델이 칸을 선언한다(없으면 businesses 조회가 500).
// 롤백: 코드만 revert. 칸은 남긴다(옛 코드에 무해).
require('dotenv').config();
const { sequelize } = require('../config/database');
const { isValidKrBizNo } = require('../utils/bizNo');

async function has() {
  const [rows] = await sequelize.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'businesses' AND COLUMN_NAME = 'tax_country'");
  return rows.length === 1;
}

async function run() {
  if (!(await has())) {
    await sequelize.query('ALTER TABLE `businesses` ADD COLUMN `tax_country` CHAR(2) NULL AFTER `billing_country`');
    console.log('[migration] businesses.tax_country 추가');
  }
  if (!(await has())) throw new Error('ALTER 는 돌았는데 칸이 없다 — 판정 실패');
  const [rows] = await sequelize.query("SELECT id, tax_id FROM businesses WHERE tax_country IS NULL AND tax_id IS NOT NULL AND tax_id <> ''");
  const ids = rows.filter((r) => isValidKrBizNo(r.tax_id)).map((r) => r.id);
  if (ids.length) await sequelize.query('UPDATE businesses SET tax_country = \'KR\' WHERE id IN (:ids) AND tax_country IS NULL', { replacements: { ids } });
  console.log(`[migration] tax_country 칸 있음 — 한국 번호로 채움 ${ids.length} — OK`);
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] tax_country 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
