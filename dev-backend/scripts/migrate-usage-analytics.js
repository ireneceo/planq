// 플랫폼 관리자 사용 통계 — 표 5개(멱등 · 매 배포 실행 안전). 2026-12-14
//   설계: docs/ADMIN_USAGE_ANALYTICS_DESIGN.md (Fable DESIGN-FIX 차단 9 반영 · Irene «권고대로» 12-14)
//   usage_daily          사람 × 워크스페이스 × 날(워크스페이스 시간대) × 기기 — 방문 수·처음/마지막 신호
//   usage_menu_daily     사람 × 워크스페이스 × 날 × 메뉴 키 — 열기 수 + 그중 모바일·PC 몫(5차 2026-12-30 · 구분 안 됨 = opens − 둘)(처리방침 시행일부터만 쌓인다 · config/usageMenus)
//   adoption_milestones  워크스페이스의 «처음 한 시각»(user_id 0) — source observed|backfill
//   ai_work_daily        날 × 워크스페이스 × 사람 × 영역 × 통(human·ai_assisted·ai_auto·external_ai·system) 건수
//   usage_hourly         사람 × 워크스페이스 × 날 × 시(0~23) — 활동 초(2차 · 처리방침 1.7 시행일부터만 쌓인다 · config/usageMenus ACTIVE_TIME_FROM)
//   menu_work_daily      날 × 워크스페이스 × 메뉴 × 잣대(made·touched·people) × 통 건수 — 사람 칸 없음(4차 · 2026-12-19)
//   usage_rollup_days    ai_work_daily 가 닫은 날 — 닫힌 날은 다시 계산하지 않는다(업무 hard delete 로 숫자가 줄지 않게)
//   ★ UNIQUE 칸은 모두 NOT NULL(0 = 없음) — NULL 끼리는 다르다고 봐서 같은 줄이 계속 생긴다.
//   ★ PM2 reload 앞 — 없어도 서버는 뜬다(신호 쓰기 실패는 조용히 버림). 하지만 그동안 기록이 비므로 앞에 둔다.
// 롤백: 코드만 revert. 표는 남긴다(옛 코드는 안 읽는다).
require('dotenv').config();
const { sequelize } = require('../config/database');

async function has(table) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', { replacements: [table] });
  return Number(rows[0].n) > 0;
}

async function hasCol(table, col) {
  const [rows] = await sequelize.query(
    'SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', { replacements: [table, col] });
  return Number(rows[0].n) > 0;
}

const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

async function run() {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_daily (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usage_date DATE NOT NULL,
    business_id INT NOT NULL,
    user_id INT NOT NULL,
    platform VARCHAR(10) NOT NULL DEFAULT 'web',
    visits INT UNSIGNED NOT NULL DEFAULT 0,
    first_at DATETIME NOT NULL,
    last_at DATETIME NOT NULL,
    UNIQUE KEY uq_usage_daily (usage_date, business_id, user_id, platform),
    KEY idx_usage_daily_biz (business_id, usage_date),
    KEY idx_usage_daily_user (user_id, business_id, platform, last_at)
  ) ${TAIL}`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_menu_daily (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usage_date DATE NOT NULL,
    business_id INT NOT NULL,
    user_id INT NOT NULL,
    menu_key VARCHAR(30) NOT NULL,
    opens INT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_usage_menu_daily (usage_date, business_id, user_id, menu_key),
    KEY idx_usage_menu_biz (business_id, usage_date),
    KEY idx_usage_menu_user (user_id)
  ) ${TAIL}`);
  // 5차 — 기기 몫 두 칸. UNIQUE 는 그대로라 옛 코드의 INSERT(칸 이름을 적음)도 돈다 — reload 전 사이의 줄은 «구분 안 됨».
  for (const col of ['opens_mobile', 'opens_pc']) {
    if (!(await hasCol('usage_menu_daily', col))) await sequelize.query(`ALTER TABLE usage_menu_daily ADD COLUMN ${col} INT UNSIGNED NOT NULL DEFAULT 0`);
    if (!(await hasCol('usage_menu_daily', col))) throw new Error(`usage_menu_daily.${col} 가 없다 — 판정 실패`);
  }
  await sequelize.query(`CREATE TABLE IF NOT EXISTS adoption_milestones (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    business_id INT NOT NULL,
    user_id INT NOT NULL DEFAULT 0,
    milestone_key VARCHAR(40) NOT NULL,
    reached_at DATETIME NOT NULL,
    source ENUM('observed','backfill') NOT NULL DEFAULT 'observed',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_adoption_milestone (business_id, user_id, milestone_key),
    KEY idx_adoption_milestone_key (milestone_key, reached_at)
  ) ${TAIL}`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ai_work_daily (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usage_date DATE NOT NULL,
    business_id INT NOT NULL,
    user_id INT NOT NULL DEFAULT 0,
    domain VARCHAR(16) NOT NULL,
    by_kind VARCHAR(16) NOT NULL,
    n INT UNSIGNED NOT NULL DEFAULT 0,
    UNIQUE KEY uq_ai_work_daily (usage_date, business_id, user_id, domain, by_kind),
    KEY idx_ai_work_biz (business_id, usage_date)
  ) ${TAIL}`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_rollup_days (
    rollup VARCHAR(20) NOT NULL,
    usage_date DATE NOT NULL,
    business_id INT NOT NULL,
    done_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (rollup, usage_date, business_id)
  ) ${TAIL}`);
  await sequelize.query(`CREATE TABLE IF NOT EXISTS usage_hourly (
    usage_date DATE NOT NULL,
    business_id INT NOT NULL,
    user_id INT NOT NULL,
    hour TINYINT UNSIGNED NOT NULL,
    active_seconds INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (usage_date, business_id, user_id, hour),
    KEY idx_usage_hourly_biz (business_id, usage_date),
    KEY idx_usage_hourly_user (user_id)
  ) ${TAIL}`);
  // 4차 — 메뉴별 사용량(정보량·손댄 대상 수·쓴 사람 수). user_id 칸 없음(Fable 차단 6). 닫힌 날 불변(usage_rollup_days 'menu_work').
  await sequelize.query(`CREATE TABLE IF NOT EXISTS menu_work_daily (
    usage_date DATE NOT NULL,
    business_id INT NOT NULL,
    menu_key VARCHAR(30) NOT NULL,
    measure VARCHAR(10) NOT NULL,
    by_kind VARCHAR(10) NOT NULL,
    n INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (usage_date, business_id, menu_key, measure, by_kind),
    KEY idx_menu_work_biz (business_id, usage_date)
  ) ${TAIL}`);
  for (const t of ['usage_daily', 'usage_menu_daily', 'adoption_milestones', 'ai_work_daily', 'usage_rollup_days', 'usage_hourly', 'menu_work_daily']) {
    if (!(await has(t))) throw new Error(`CREATE 는 돌았는데 ${t} 가 없다 — 판정 실패`);
  }
  console.log('[migration] usage_daily · usage_menu_daily · adoption_milestones · ai_work_daily · usage_rollup_days · usage_hourly · menu_work_daily 있음 — OK');
}

if (require.main === module) {
  run()
    .then(() => sequelize.close())
    .catch(async (e) => { console.error('[migration] usage analytics 실패:', e.message); await sequelize.close().catch(() => {}); process.exit(1); });
}

module.exports = { run };
