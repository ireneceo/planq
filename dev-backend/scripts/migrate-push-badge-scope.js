// 앱 아이콘 숫자 맞추기 — push_subscriptions.view_business_id · last_badge. 멱등 · 더하기만(백필 없음). docs/BADGE_SYNC_PUSH_DESIGN.md
// ★ 순서: PM2 reload 보다 먼저(모델이 두 칸을 SELECT 한다). 되돌리기: 코드만 되돌린다 — 칸이 남아도 옛 코드는 그대로 돈다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-push-badge-scope]';
const COLS = { view_business_id: 'INT NULL', last_badge: 'INT NULL' };
const have = async () => {
  const [rows] = await sequelize.query(`SELECT COLUMN_NAME c FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'push_subscriptions'`);
  return new Set(rows.map((r) => r.c));
};
(async () => {
  try {
    const before = await have();
    for (const [name, type] of Object.entries(COLS)) {
      if (before.has(name)) { console.log(TAG, `${name} 이미 있음`); continue; }
      await sequelize.query(`ALTER TABLE push_subscriptions ADD COLUMN ${name} ${type}`);
      console.log(TAG, `${name} 만듦`);
    }
    const after = await have();
    const missing = Object.keys(COLS).filter((c) => !after.has(c));
    if (missing.length) throw new Error(`칸이 없음: ${missing.join(', ')}`);
    console.log(TAG, '확인 끝');
    process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
