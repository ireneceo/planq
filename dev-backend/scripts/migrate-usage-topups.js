// 필요한 만큼 한 번 충전 — usage_topups · usage_topup_months 표 + payments.kind 에 'topup' — 멱등(매 배포 실행 안전). 2026-12-24 · D90
//   설계: docs/AI_USAGE_CONTROL_DESIGN.md A. ★ PM2 reload 앞 — 없으면 충전 신청이 500(기존 한도는 그대로 돈다).
// 롤백: 코드만 revert. 표와 ENUM 값은 남긴다(충전 결제가 이미 있으면 지우면 안 된다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const { appendEnum } = require('./lib/enumAppend');

async function run() {
  await appendEnum(sequelize, { table: 'payments', column: 'kind', value: 'topup' }, { tag: 'migrate-usage-topups' });
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_topups (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    kind VARCHAR(16) NOT NULL COMMENT 'qnote(분) | cue(횟수)',
    code VARCHAR(32) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    units INT UNSIGNED NOT NULL COMMENT '산 양(묶음 × 수량)',
    used_units INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '지난달들 정산에서 뺀 양 — 이번 달 쓴 몫은 아직 안 들어 있다',
    bought_month CHAR(7) NOT NULL,
    expires_at DATETIME NOT NULL COMMENT '이 시각 전까지 — 산 달의 다음다음 달 1일',
    payment_id INT NOT NULL COMMENT '이 결제가 pending·paid 일 때만 한도에 든다',
    keep_after_refund TINYINT(1) NOT NULL DEFAULT 0,
    created_by INT NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_usage_topup_payment (payment_id),
    KEY idx_usage_topup_biz (business_id, expires_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_topup_months (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    year_month_key CHAR(7) NOT NULL,
    base_limit INT UNSIGNED NOT NULL COMMENT '그 달에 본 가장 큰 기본 한도',
    taken_units INT UNSIGNED NOT NULL DEFAULT 0,
    settled_at DATETIME NULL,
    created_at DATETIME NOT NULL,
    UNIQUE KEY uq_usage_topup_month (business_id, kind, year_month_key)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [rows] = await sequelize.query("SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('usage_topups', 'usage_topup_months')");
  if (Number(rows[0].n) !== 2) throw new Error('CREATE 는 돌았는데 표가 없다 — 판정 실패');
  console.log('[migration] usage_topups · usage_topup_months 있음 — OK');
}
run().then(() => process.exit(0)).catch((e) => { console.error('[migrate-usage-topups] 실패', e.message); process.exit(1); });
