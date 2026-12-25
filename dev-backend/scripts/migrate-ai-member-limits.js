// 멤버별 AI 월 한도 ai_member_limits — 멱등(매 배포 실행 안전). 2026-12-25 · D90 ⑥ · 설계 docs/AI_USAGE_CONTROL_DESIGN.md C
//   행 없음·NULL = 제한 없음(기본 — 배포만으로 달라지는 곳 0) · 0 = 끔 · 단위: cue = 횟수, qnote = 분.
//   ★ PM2 reload 앞 — 없어도 AI 는 그대로 돈다(한도 읽기 실패 = 제한 없음). 한도 저장만 500.
// 롤백: 코드만 revert. 표는 남긴다.
require('dotenv').config();
const { sequelize } = require('../config/database');

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_member_limits (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    user_id INT NOT NULL,
    kind VARCHAR(16) NOT NULL COMMENT 'cue | qnote',
    monthly_cap INT UNSIGNED NULL COMMENT 'NULL = 제한 없음 · 0 = 끔 · cue 횟수 / qnote 분',
    set_by INT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_ai_member_limit (business_id, user_id, kind)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log('[migrate-ai-member-limits] ok');
}
module.exports = { run };
if (require.main === module) run().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
