// 2026-12-28 비용·입금 대조 (docs/EXPENSE_BANK_MATCH_DESIGN.md §2.4) — 멱등.
//   ① expenses 표(모델 정의 그대로, 이미 있으면 넘어감)
//   ② invoice_payments.bank_ref VARCHAR(40) NULL + 색인 — ★ 코드보다 먼저. 모델이 이 칸을 SELECT 하므로 없으면 결제·통계가 전부 500.
//   ③ 옛 project_expenses → expenses 복사(source='legacy', source_key='pe:<id>' — UNIQUE 가 두 번 들어가는 것을 막는다). 옛 표는 지우지 않는다.
//   끝에 옛 표·새 표 행 수를 찍는다. 배포 보고에 적는다.
//   사용: node scripts/migrate-expenses.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const { CATEGORIES } = require('../services/expenseLedger');

const DRY = process.argv.includes('--dry');
const TAG = '[migrate-expenses]';
const one = async (sql) => Number(Object.values((await sequelize.query(sql))[0][0])[0]);

(async () => {
  try {
    const { Expense } = require('../models');
    const hasTable = (await sequelize.query("SHOW TABLES LIKE 'expenses'"))[0].length > 0;
    const hasCol = (await sequelize.query("SHOW COLUMNS FROM invoice_payments LIKE 'bank_ref'"))[0].length > 0;
    const hasIdx = (await sequelize.query("SHOW INDEX FROM invoice_payments WHERE Column_name = 'bank_ref'"))[0].length > 0;
    console.log(`${TAG} expenses ${hasTable ? '있음' : '만듦'} · bank_ref ${hasCol ? '있음' : '만듦'} · 색인 ${hasIdx ? '있음' : '만듦'}${DRY ? ' (dry)' : ''}`);
    if (!DRY) {
      if (!hasTable) await Expense.sync();
      if (!hasCol) await sequelize.query('ALTER TABLE invoice_payments ADD COLUMN bank_ref VARCHAR(40) NULL');
      if (!hasIdx) await sequelize.query('ALTER TABLE invoice_payments ADD INDEX idx_invoice_payments_bank_ref (bank_ref)');
      await sequelize.query(
        `INSERT IGNORE INTO expenses
           (business_id, project_id, incurred_on, description, category, supply_amount, vat_amount, total_amount, currency, counted, source, source_key, created_by, created_at, updated_at)
         SELECT p.business_id, e.project_id, e.incurred_at,
                LEFT(CONCAT_WS(' · ', IF(e.category IN (:cats), NULL, NULLIF(TRIM(e.category), '')), NULLIF(TRIM(e.description), '')), 300),
                IF(e.category IN (:cats), e.category, 'other'), e.amount, 0, e.amount, COALESCE(NULLIF(b.default_currency, ''), 'KRW'), 1,
                'legacy', CONCAT('pe:', e.id), e.created_by, e.created_at, e.updated_at
           FROM project_expenses e JOIN projects p ON p.id = e.project_id JOIN businesses b ON b.id = p.business_id`,
        { replacements: { cats: CATEGORIES } },
      );
    }
    const old = await one('SELECT COUNT(*) FROM project_expenses');
    const moved = hasTable || !DRY ? await one("SELECT COUNT(*) FROM expenses WHERE source = 'legacy'") : 0;
    console.log(`${TAG} 옛 project_expenses ${old}행 · 옮긴 것 ${moved}행 · overhead_items ${await one('SELECT COUNT(*) FROM overhead_items')}행`);
    if (!DRY && moved < old) throw new Error('옮긴 행이 옛 행보다 적다');
    process.exit(0);
  } catch (err) {
    console.error(`${TAG} 실패:`, err.message);
    process.exit(1);
  }
})();
