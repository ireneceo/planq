// 앱 설치 권유 — app_nudge_states 표(멱등 · 매 배포 실행 안전). 2026-12-15
//   설계 docs/APP_INSTALL_NUDGE_DESIGN.md §F (Fable 설계 DESIGN-READY). 사람 × 카드 한 줄 — 쉼·중단 상태 + 측정.
//   사람 단위 기기 상태라 business_id 가 없다(워크스페이스 자료가 아니다). 본인 행만 읽고 쓴다(routes/app_nudge.js).
//   ★ PM2 reload 앞 — 없으면 /api/app-nudge 가 실패하고 카드는 안 뜬다(다른 화면은 무관).
// 롤백: 코드만 revert. 표는 남긴다(옛 코드는 안 읽는다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(table) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [table] });
  return Number(rows[0].n) > 0;
}

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS app_nudge_states (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    card ENUM('desktop','phone','mobile_web','mac_remove','mac_cleanup') NOT NULL,
    variant VARCHAR(12) NULL,
    surface VARCHAR(12) NULL,
    role_group VARCHAR(8) NULL,
    first_shown_at DATETIME NULL,
    last_shown_at DATETIME NULL,
    shown_days INT NOT NULL DEFAULT 0,
    ignore_streak INT NOT NULL DEFAULT 0,
    clicked_at DATETIME NULL,
    click_count INT NOT NULL DEFAULT 0,
    later_count INT NOT NULL DEFAULT 0,
    snooze_until DATETIME NULL,
    stopped_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_app_nudge_user_card (user_id, card),
    KEY idx_app_nudge_card (card, first_shown_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  if (!(await has('app_nudge_states'))) throw new Error('CREATE 는 돌았는데 표가 없다 — 판정 실패');
  // 2026-12-21 맥 앱 갈아타기(docs/MAC_APP_SWITCH_DESIGN.md B·D) — 카드 두 종 추가(이미 있으면 건너뜀)
  const [col] = await sequelize.query(
    `SELECT COLUMN_TYPE t FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'app_nudge_states' AND COLUMN_NAME = 'card'`);
  const type = String(col[0] && col[0].t || '');
  if (!type.includes("'mac_remove'") || !type.includes("'mac_cleanup'")) {
    await sequelize.query(
      "ALTER TABLE app_nudge_states MODIFY card ENUM('desktop','phone','mobile_web','mac_remove','mac_cleanup') NOT NULL");
    console.log('[migration] app_nudge_states.card 에 mac_remove·mac_cleanup 추가');
  }
  console.log('[migration] app_nudge_states 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] app_nudge 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
