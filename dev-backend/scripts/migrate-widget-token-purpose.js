// widget_tokens.purpose — 위젯 열쇠와 «뒤에서 하는 도착 확인» 열쇠를 나눈다. 멱등. 2026-12-23 (docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
//   ★ PM2 reload 앞 — 모델이 이 칸을 SELECT 한다. 기본값 'widget' = 지금 있는 열쇠 그대로. 백필 없음.
//   롤백: 코드만 되돌린다 — 옛 코드는 접두어 planq_wgt_ 를 먼저 보므로 남은 planq_prs_ 열쇠는 401 이다.
require('dotenv').config({ quiet: true });
const { sequelize } = require('../config/database');

const TAG = '[migrate-widget-token-purpose]';
const INDEX = 'widget_tokens_user_device_purpose';
const hasCol = async () => (await sequelize.query("SHOW COLUMNS FROM widget_tokens LIKE 'purpose'"))[0].length > 0;
const hasIdx = async () => (await sequelize.query('SHOW INDEX FROM widget_tokens WHERE Key_name = ?', { replacements: [INDEX] }))[0].length > 0;

(async () => {
  try {
    let changed = 0;
    if (!(await hasCol())) { await sequelize.query("ALTER TABLE widget_tokens ADD COLUMN purpose VARCHAR(16) NOT NULL DEFAULT 'widget' AFTER device_id"); changed += 1; }
    if (!(await hasIdx())) { await sequelize.query(`ALTER TABLE widget_tokens ADD INDEX ${INDEX} (user_id, device_id, purpose)`); changed += 1; }
    if (!(await hasCol()) || !(await hasIdx())) throw new Error('검증 실패 — 칸 또는 색인 없음');
    console.log(`${TAG} OK — ${changed ? `변경 ${changed}건` : '변경 0 (이미 됨)'}`);
    await sequelize.close();
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
