// 권유 카드 닫기 — user_dismissals 표(멱등 · 매 배포 실행 안전). 2026-12-17
//   설계 docs/NOTICE_FATIGUE_DESIGN.md §2.4 (Fable 설계 DESIGN_READY · Irene «권고대로»):
//   «닫기는 계정 단위로 서버에 저장» — 탭·기기를 바꾸면 닫은 카드가 다시 뜨던 것(가입 설문 카드는 세션마다).
//   사람 × 워크스페이스 × 카드 한 줄. 카드 이름은 services/userDismissals.KEYS 한 곳.
//   ★ PM2 reload 앞 — 없으면 /api/me/dismissals 가 실패하고 카드는 종전처럼 보인다(닫기만 안 남음).
// 롤백: 코드만 revert. 표는 남긴다(옛 코드는 안 읽는다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(table) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [table] });
  return Number(rows[0].n) > 0;
}

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS user_dismissals (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT NOT NULL,
    business_id INT NOT NULL DEFAULT 0,
    dkey VARCHAR(40) NOT NULL,
    dismiss_count INT NOT NULL DEFAULT 0,
    last_dismissed_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_user_dismissal (user_id, business_id, dkey)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  if (!(await has('user_dismissals'))) throw new Error('CREATE 는 돌았는데 표가 없다 — 판정 실패');
  console.log('[migration] user_dismissals 있음 — OK');
}

run()
  .then(() => sequelize.close())
  .catch(async (e) => { console.error('[migration] user_dismissals 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
