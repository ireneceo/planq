// AI 실비 장부 ai_usage_daily + 브레이크 알림 중복 방지 ai_budget_alerts — 멱등 (매 배포 실행 안전). 2026-12-05
//   설계: Fable DESIGN-READY (docs/AI_COST_AUDIT_2026-12-05.md §8). 백필 없음 — 옛 기록은 cue_usage 에 그대로.
//   ★ business_id·user_id 는 NOT NULL DEFAULT 0 — MySQL UNIQUE 는 NULL 끼리 다르다고 봐서 NULL 이면 같은 줄이 계속 새로 생긴다(Fable 고칠 점 ①).
//   ★ PM2 reload 앞 — 없어도 서버는 뜬다(장부 쓰기 실패는 경고만, 브레이크는 열어 둠). 하지만 그동안 기록이 비므로 앞에 둔다.
// 롤백: 코드만 revert. 표는 남긴다(옛 코드는 안 읽는다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(table) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [table] });
  return Number(rows[0].n) > 0;
}

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_usage_daily (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usage_date DATE NOT NULL COMMENT 'UTC 날짜 — OpenAI 화면과 같은 경계',
    source VARCHAR(16) NOT NULL COMMENT 'backend | qnote',
    provider VARCHAR(24) NOT NULL DEFAULT 'openai',
    business_id INT NOT NULL DEFAULT 0 COMMENT '0 = 플랫폼 몫/모름',
    user_id INT NOT NULL DEFAULT 0 COMMENT '0 = 모름',
    purpose VARCHAR(40) NOT NULL,
    model VARCHAR(60) NOT NULL,
    calls INT UNSIGNED NOT NULL DEFAULT 0,
    blocked_calls INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '브레이크로 안 부른 횟수',
    tokens_in BIGINT UNSIGNED NOT NULL DEFAULT 0,
    tokens_cached BIGINT UNSIGNED NOT NULL DEFAULT 0,
    tokens_out BIGINT UNSIGNED NOT NULL DEFAULT 0,
    cost_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY uq_ai_usage_daily (usage_date, source, provider, business_id, user_id, purpose, model),
    KEY idx_ai_usage_daily_biz (business_id, usage_date),
    KEY idx_ai_usage_daily_user (user_id, usage_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_budget_alerts (
    alert_date DATE NOT NULL,
    level VARCHAR(16) NOT NULL COMMENT 'warn80 | soft | hard',
    total_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    PRIMARY KEY (alert_date, level)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  if (!(await has('ai_usage_daily')) || !(await has('ai_budget_alerts'))) throw new Error('CREATE 는 돌았는데 표가 없다 — 판정 실패');
  console.log('[migration] ai_usage_daily · ai_budget_alerts 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] ai_usage_daily 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
