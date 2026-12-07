// 세금계산서 «결제 전 발행» 고객 기본값 — clients.tax_invoice_before_payment (멱등). 2026-12-07 · 설계 docs/TAX_INVOICE_PRE_ISSUE_DESIGN.md
//   백필 없음 — 기본 0 = 지금 그대로(입금 후 발행). 모델이 SELECT 하므로 PM2 reload 보다 먼저.
// 롤백: 코드만 되돌린다. 칸은 남아도 무해.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-client-tax-before-payment]';
async function has() {
  const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clients' AND COLUMN_NAME = 'tax_invoice_before_payment'`);
  return Number(r[0].n) > 0;
}
(async () => {
  try {
    let changed = 0;
    if (!(await has())) {
      await sequelize.query(`ALTER TABLE clients ADD COLUMN tax_invoice_before_payment TINYINT(1) NOT NULL DEFAULT 0 COMMENT '세금계산서 결제 전 발행 기본값'`);
      console.log(TAG, 'clients.tax_invoice_before_payment 추가'); changed += 1;
    } else console.log(TAG, 'clients.tax_invoice_before_payment 이미 있음 — skip');
    if (!(await has())) { console.error(TAG, '검증 실패'); process.exit(1); }
    console.log(TAG, 'OK', { changed });
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
