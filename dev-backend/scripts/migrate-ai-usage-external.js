// 다른 서버(개발)가 쓴 AI 비용 — ai_usage_external_daily · ai_usage_external_sync + ai_usage_daily.purpose 40→80 — 멱등. 2026-12-25
//   설계 docs/AI_COST_UNIFIED_DESIGN.md §3. ★ 운영 하루 한도(services/aiBudget)는 이 표를 읽지 않는다 — 섞으면 개발 비용 때문에 고객 AI 가 멈춘다.
//   ★ PM2 reload 앞 — 없으면 관리자 «AI 사용량» 맨 위 칸만 실패하고 AI 는 그대로 돈다.
// 롤백: 코드만 revert. 표는 남긴다(옛 코드는 안 읽는다). 넓힌 칸도 그대로 둔다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const one = async (sql) => (await sequelize.query(sql))[0][0];

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_usage_external_daily (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    server VARCHAR(16) NOT NULL COMMENT '보낸 서버 — development',
    usage_date DATE NOT NULL COMMENT 'UTC 날짜',
    source VARCHAR(16) NOT NULL,
    provider VARCHAR(24) NOT NULL DEFAULT 'openai',
    purpose VARCHAR(80) NOT NULL COMMENT '용도 또는 용도@시험이름',
    model VARCHAR(60) NOT NULL,
    calls INT UNSIGNED NOT NULL DEFAULT 0,
    blocked_calls INT UNSIGNED NOT NULL DEFAULT 0,
    tokens_in BIGINT UNSIGNED NOT NULL DEFAULT 0,
    tokens_cached BIGINT UNSIGNED NOT NULL DEFAULT 0,
    tokens_out BIGINT UNSIGNED NOT NULL DEFAULT 0,
    cost_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_ai_usage_external (server, usage_date, source, provider, purpose, model)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_usage_external_sync (
    server VARCHAR(16) NOT NULL PRIMARY KEY,
    last_received_at DATETIME NULL COMMENT 'UTC',
    last_sent_ms BIGINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '보낸 쪽 시계(ms) — 늦게 온 옛 묶음을 버린다',
    pending_dates INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '아직 안 맞는 날짜 수'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const len = async () => Number((await one("SELECT CHARACTER_MAXIMUM_LENGTH n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ai_usage_daily' AND COLUMN_NAME = 'purpose'")).n);
  if (await len() < 80) await sequelize.query('ALTER TABLE ai_usage_daily MODIFY purpose VARCHAR(80) NOT NULL');
  const n = Number((await one("SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('ai_usage_external_daily','ai_usage_external_sync')")).n);
  if (n !== 2 || await len() < 80) throw new Error('돌았는데 결과가 없다 — 판정 실패');
  console.log('[migration] ai_usage_external_daily · ai_usage_external_sync · purpose(80) — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] ai_usage_external 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
