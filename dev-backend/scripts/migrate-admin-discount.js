// 관리자 할인 칸 7개(businesses.admin_discount_*) — 멱등(매 배포 실행 안전). docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md
//   ★ 순서: PM2 reload 보다 먼저 — Business 모델이 이 칸을 SELECT 하므로 없으면 워크스페이스 조회가 전부 500.
//   롤백: 코드 revert(새 칸 잔존은 무해).  사용: node scripts/migrate-admin-discount.js [--dry]
require('dotenv').config();
const { sequelize } = require('../config/database');
const DRY = process.argv.includes('--dry');
const TAG = '[migrate-admin-discount]';
const COLS = {
  admin_discount_type: "ENUM('percent','amount') NULL",
  admin_discount_value: 'DECIMAL(12,2) NULL',
  admin_discount_currency: 'CHAR(3) NULL',
  admin_discount_until: 'DATETIME NULL',
  admin_discount_note: 'VARCHAR(255) NULL',
  admin_discount_set_by: 'INT NULL',
  admin_discount_set_at: 'DATETIME NULL',
};
async function main() {
  const [have] = await sequelize.query("SHOW COLUMNS FROM `businesses` LIKE 'admin_discount_%'");
  const names = new Set(have.map((c) => c.Field));
  const add = Object.entries(COLS).filter(([n]) => !names.has(n));
  if (!add.length) { console.log(`${TAG} 이미 있음 — skip`); return; }
  const sql = `ALTER TABLE \`businesses\` ${add.map(([n, d]) => `ADD COLUMN \`${n}\` ${d}`).join(', ')}`;
  if (DRY) { console.log(`${TAG} (dry) ${sql}`); return; }
  await sequelize.query(sql);
  console.log(`${TAG} ${add.length}칸 추가`);
}
main().then(() => process.exit(0)).catch((e) => { console.error(TAG, e.message); process.exit(1); });
