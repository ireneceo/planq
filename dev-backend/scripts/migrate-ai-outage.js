// AI 제공사 장애 사건(잔액 소진·키 오류) ai_outage_incidents · 고객 한도 알림 중복 방지 usage_limit_notices — 멱등 (매 배포 실행 안전). 2026-12-23
//   설계: Fable (docs/AI_STOP_NOTICE_DESIGN.md §3). ★ PM2 reload 앞 — 없어도 서버·AI 는 그대로 돈다(기록 실패는 경고만). 다만 긴급 알림이 안 나간다.
// 롤백: 코드만 revert. 표는 남긴다.
require('dotenv').config();
const { sequelize } = require('../config/database');

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_outage_incidents (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    provider VARCHAR(24) NOT NULL COMMENT 'openai | deepgram',
    kind VARCHAR(16) NOT NULL COMMENT 'credit | auth | estimate_block',
    key_fp VARCHAR(12) NOT NULL COMMENT '키 sha256 앞 8자 — 키 원문은 어디에도 두지 않는다',
    env VARCHAR(16) NOT NULL,
    open_key VARCHAR(60) NULL COMMENT '열린 동안만 provider:kind:key_fp — UNIQUE 라 같은 사건은 한 줄',
    opened_at DATETIME NOT NULL,
    last_fail_at DATETIME NOT NULL,
    fail_count INT UNSIGNED NOT NULL DEFAULT 1,
    sources VARCHAR(60) NOT NULL DEFAULT '',
    last_error VARCHAR(300) NOT NULL DEFAULT '',
    notify_count INT UNSIGNED NOT NULL DEFAULT 0,
    last_notified_at DATETIME NULL,
    resolved_at DATETIME NULL,
    resolved_by VARCHAR(16) NULL COMMENT 'ok_call | probe | admin',
    reopen_count INT UNSIGNED NOT NULL DEFAULT 0,
    recovery_notified_at DATETIME NULL,
    UNIQUE KEY uq_ai_outage_open (open_key),
    KEY idx_ai_outage_resolved (provider, kind, key_fp, resolved_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  // day_key·limit_value 는 NOT NULL — UNIQUE 는 NULL 끼리 다르다고 봐서 NULL 이면 같은 알림이 계속 나간다
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_limit_notices (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    year_month_key CHAR(7) NOT NULL,
    kind VARCHAR(16) NOT NULL COMMENT 'qnote | cue',
    stage VARCHAR(16) NOT NULL COMMENT '80 | 100 | request',
    limit_value BIGINT NOT NULL COMMENT '그때의 한도 — 바뀌면 새 한도에서 다시 알린다',
    day_key VARCHAR(10) NOT NULL DEFAULT '' COMMENT 'request 만 날짜(하루 1번)',
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_usage_limit_notice (business_id, year_month_key, kind, stage, limit_value, day_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [rows] = await sequelize.query("SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('ai_outage_incidents', 'usage_limit_notices')");
  if (Number(rows[0].n) !== 2) throw new Error('CREATE 는 돌았는데 표가 없다 — 판정 실패');
  console.log('[migration] ai_outage_incidents · usage_limit_notices 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] ai_outage 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
