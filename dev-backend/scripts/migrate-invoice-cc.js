// 청구서 메일 참조(CC) — clients.invoice_cc_emails · invoices.cc_emails(JSON) · email_logs.cc_emails(TEXT). 멱등. 2026-12-03.
//   설계 docs/INVOICE_CC_DESIGN.md (Fable DESIGN-FIX 반영). 백필 없음 — NULL = 참조 없음(지금과 같다).
// ★ 순서: PM2 reload 보다 먼저 — 모델이 세 칸을 선언하므로 없으면 고객·청구서 조회와 메일 로그가 500.
// 롤백: 코드만 되돌린다. 칸은 남아도 무해. 모델 선언까지 되돌리면 sync 가 칸을 DROP 한다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-invoice-cc]';
const COLS = [
  ['clients', 'invoice_cc_emails', 'JSON NULL'],
  ['invoices', 'cc_emails', 'JSON NULL'],
  ['email_logs', 'cc_emails', 'TEXT NULL'],
];
async function has(table, column) {
  const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table AND COLUMN_NAME = :column`, { replacements: { table, column } });
  return Number(r[0].n) > 0;
}
(async () => {
  try {
    let changed = 0;
    for (const [table, column, type] of COLS) {
      if (await has(table, column)) { console.log(TAG, `${table}.${column} 이미 있음 — skip`); continue; }
      await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${type}`);
      console.log(TAG, `${table}.${column} 추가`); changed += 1;
    }
    for (const [table, column] of COLS) {
      if (!(await has(table, column))) { console.error(TAG, '검증 실패', table, column); process.exit(1); }
    }
    console.log(TAG, 'OK', { changed });
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
