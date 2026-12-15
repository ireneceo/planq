// feedback_items.approved_via ENUM('admin','ai') NULL · approval_note VARCHAR(500) NULL — 멱등. 2026-12-15.
//   AI 승인(상황판 «끝까지 자동») 기록 — 설계 docs/FEEDBACK_APPROVAL_DESIGN.md §12. 백필 없음(옛 행 NULL = 사람 승인).
//   배포는 sync(alter)가 먼저 칸을 만들 수 있다 — 있으면 건너뛰고 형만 검증한다. 코드보다 먼저(배포 슬롯).
// 롤백: additive 컬럼이라 옛 코드에 무해(옛 코드는 approved_at 만 본다 — AI 승인 행도 «승인됨»). **코드만 되돌리고 컬럼은 남긴다**
//   (models/FeedbackItem.js 선언까지 되돌리면 sync 가 컬럼을 DROP 한다).
require('dotenv').config();
const { sequelize } = require('../config/database');
async function typeOf(col) {
  const [r] = await sequelize.query(`SELECT COLUMN_TYPE t FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'feedback_items' AND COLUMN_NAME = :col`, { replacements: { col } });
  return r[0] ? r[0].t : null;
}
const COLS = [
  ['approved_via', "ENUM('admin','ai') NULL DEFAULT NULL", (t) => /^enum\('admin','ai'\)$/i.test(t)],
  ['approval_note', 'VARCHAR(500) NULL DEFAULT NULL', (t) => /^varchar\(500\)$/i.test(t)],
];
(async () => {
  try {
    for (const [col, ddl] of COLS) {
      if (await typeOf(col)) console.log(`[migrate-feedback-ai-approval] ${col} 이미 있음 — skip`);
      else { await sequelize.query(`ALTER TABLE feedback_items ADD COLUMN ${col} ${ddl}`); console.log(`[migrate-feedback-ai-approval] ${col} 추가`); }
    }
    for (const [col, , ok] of COLS) {
      const t = await typeOf(col);
      if (!t || !ok(t)) { console.error('[migrate-feedback-ai-approval] 검증 실패', col, t); process.exit(1); }
    }
    console.log('[migrate-feedback-ai-approval] OK');
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error('[migrate-feedback-ai-approval] 실패:', e.message); process.exit(1); }
})();
