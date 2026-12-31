// widget_tokens.can_act — 위젯 «완료 체크» 를 누를 수 있는 열쇠인가. 멱등. 2026-12-31 (docs/IOS_WIDGET_DESIGN.md «2차»)
//   ★ PM2 reload 앞 — 모델이 이 칸을 SELECT 한다(없으면 /api/widget/* 가 500). 기본 0 = 이미 나간 열쇠는 읽기만. 백필 없음.
//   롤백: 코드만 되돌린다 — 칸이 남아도 옛 코드는 보지 않는다.
require('dotenv').config({ quiet: true });
const { sequelize } = require('../config/database');

const TAG = '[migrate-widget-token-act]';
const hasCol = async () => (await sequelize.query("SHOW COLUMNS FROM widget_tokens LIKE 'can_act'"))[0].length > 0;

(async () => {
  try {
    const before = await hasCol();
    if (!before) await sequelize.query('ALTER TABLE widget_tokens ADD COLUMN can_act TINYINT(1) NOT NULL DEFAULT 0 AFTER purpose');
    if (!(await hasCol())) throw new Error('검증 실패 — 칸 없음');
    console.log(`${TAG} OK — ${before ? '변경 0 (이미 됨)' : '변경 1건'}`);
    await sequelize.close();
    process.exit(0);
  } catch (e) { console.error(`${TAG} 실패:`, e.message); process.exit(1); }
})();
