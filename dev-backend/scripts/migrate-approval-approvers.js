// 결재자 지정 — approval_approvers 표(멱등). 2026-12-07 · 설계 docs/APPROVERS_DESIGN.md
//   백필 없음 — 행 0개 = 지금 그대로(대표·관리자 누구나). 모델이 SELECT 하므로 PM2 reload 보다 먼저.
// 롤백: 코드만 되돌린다. 표는 남아도 무해(읽는 코드가 없다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-approval-approvers]';
async function has() {
  const [r] = await sequelize.query(`SELECT COUNT(*) n FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'approval_approvers' AND INDEX_NAME = 'approval_approvers_biz_kind_user'`);
  return Number(r[0].n) > 0;
}
(async () => {
  try {
    let changed = 0;
    if (!(await has())) {
      await sequelize.query(`CREATE TABLE IF NOT EXISTS approval_approvers (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        business_id INT NOT NULL,
        kind VARCHAR(32) NOT NULL,
        user_id INT NOT NULL,
        created_by INT NULL,
        created_at DATETIME NOT NULL,
        UNIQUE KEY approval_approvers_biz_kind_user (business_id, kind, user_id),
        CONSTRAINT fk_approval_approvers_biz FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
        CONSTRAINT fk_approval_approvers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_approval_approvers_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
      console.log(TAG, 'approval_approvers 생성'); changed += 1;
    } else console.log(TAG, 'approval_approvers 이미 있음 — skip');
    if (!(await has())) { console.error(TAG, '검증 실패'); process.exit(1); }
    console.log(TAG, 'OK', { changed });
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
