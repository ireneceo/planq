// 멤버별 Cue 횟수 cue_usage_member — 멱등(매 배포 실행 안전). 2026-12-24 · D90 ⑤ · 설계 docs/AI_USAGE_CONTROL_DESIGN.md B
//   한도 원장은 cue_usage 그대로다 — 이 표는 «누가» 만 나눠 센다. 백필 없음(옛 기록에는 사람이 없다 — 화면이 «나눌 수 없음» 으로 말한다).
//   ★ user_id 는 NOT NULL DEFAULT 0(자동 처리) — MySQL UNIQUE 는 NULL 끼리 다르다고 본다.
//   ★ PM2 reload 앞 — 없어도 AI 와 한도는 그대로 돌고, 멤버별 기록만 빈다.
// 롤백: 코드만 revert. 표는 남긴다(옛 코드는 안 읽는다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS cue_usage_member (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    year_month_key CHAR(7) NOT NULL,
    user_id INT NOT NULL DEFAULT 0 COMMENT '0 = 자동 처리(사람 없이)',
    action_type VARCHAR(50) NOT NULL,
    action_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_cue_usage_member (business_id, year_month_key, user_id, action_type)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log('[migrate-cue-usage-member] ok');
}
module.exports = { run };
if (require.main === module) run().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
