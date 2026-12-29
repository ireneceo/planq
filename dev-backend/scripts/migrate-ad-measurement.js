// 광고 성과측정 표 9개(2026-12-29 키워드 대장·키워드 실적·랜딩 사건 + ad_spend.impressions) + platform_settings.ad_measurement_settings — 멱등 (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md §5-1).
//   ★ sync-database **앞** — sync 가 모델로 먼저 만들어도 같은 키지만, 스크립트가 빠진 고유키를 채우고 재조회로 판정한다(이중 방어).
//   ★ 모델이 platform_settings.ad_measurement_settings 를 선언하므로 PM2 reload 전(없으면 플랫폼 설정 조회 500).
//   롤백: 코드만 — 표·칸은 남겨도 무해(additive). 기존 행 백필 없음.
require('dotenv').config();
const { sequelize } = require('../config/database');

const T = (name, cols) => `CREATE TABLE IF NOT EXISTS ${name} (${cols}) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;
const ATTR_COLS = `channel VARCHAR(80) NULL, source VARCHAR(60) NULL, medium VARCHAR(60) NULL, campaign VARCHAR(60) NULL,
  adgroup VARCHAR(60) NULL, creative VARCHAR(60) NULL, term VARCHAR(60) NULL, landing_path VARCHAR(200) NULL,
  click_id_kind VARCHAR(10) NULL, touched_at DATETIME NULL, created_at DATETIME NOT NULL`;
const TABLES = [
  ['signup_attributions', T('signup_attributions', `user_id INT NOT NULL, touch ENUM('first','last_paid') NOT NULL, ${ATTR_COLS},
     event_id VARCHAR(40) NULL, PRIMARY KEY (user_id, touch), KEY idx_sa_campaign (source, campaign, adgroup)`)],
  ['lead_attributions', T('lead_attributions', `id BIGINT AUTO_INCREMENT PRIMARY KEY, lead_kind ENUM('inquiry','diagnosis') NOT NULL,
     lead_id INT NOT NULL, touch ENUM('first','last_paid') NOT NULL, ${ATTR_COLS},
     UNIQUE KEY uk_lead_attr (lead_kind, lead_id, touch), KEY idx_la_campaign (source, campaign, adgroup)`)],
  ['landing_ad_visits', T('landing_ad_visits', `id BIGINT AUTO_INCREMENT PRIMARY KEY, visit_date DATE NOT NULL, source VARCHAR(60) NOT NULL,
     campaign VARCHAR(60) NOT NULL DEFAULT '', adgroup VARCHAR(60) NOT NULL DEFAULT '', creative VARCHAR(60) NOT NULL DEFAULT '',
     path VARCHAR(200) NOT NULL, views INT NOT NULL DEFAULT 0, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
     UNIQUE KEY uk_landing_ad_visit (visit_date, source, campaign, adgroup, creative, path), KEY idx_lav_date (visit_date)`)],
  ['landing_ad_visitors', T('landing_ad_visitors', `id BIGINT AUTO_INCREMENT PRIMARY KEY, visit_date DATE NOT NULL, visitor_hash CHAR(32) NOT NULL,
     source VARCHAR(60) NOT NULL, campaign VARCHAR(60) NOT NULL DEFAULT '', adgroup VARCHAR(60) NOT NULL DEFAULT '',
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
     UNIQUE KEY uk_landing_ad_visitor (visit_date, visitor_hash, source, campaign, adgroup)`)],
  ['ad_campaigns', T('ad_campaigns', `id INT AUTO_INCREMENT PRIMARY KEY, source VARCHAR(60) NOT NULL, campaign VARCHAR(60) NOT NULL,
     adgroup VARCHAR(60) NOT NULL DEFAULT '', creative VARCHAR(60) NOT NULL DEFAULT '', copy_summary VARCHAR(300) NULL,
     landing_path VARCHAR(200) NULL, starts_on DATE NULL, ends_on DATE NULL, created_by INT NULL,
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, UNIQUE KEY uk_ad_campaign (source, campaign, adgroup, creative)`)],
  ['ad_spend', T('ad_spend', `id INT AUTO_INCREMENT PRIMARY KEY, spend_date DATE NOT NULL, source VARCHAR(60) NOT NULL,
     campaign VARCHAR(60) NOT NULL, adgroup VARCHAR(60) NOT NULL DEFAULT '', amount_krw INT NOT NULL DEFAULT 0,
     clicks INT NULL, platform_conversions INT NULL, note VARCHAR(300) NULL, updated_by INT NULL,
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
     UNIQUE KEY uk_ad_spend (spend_date, source, campaign, adgroup), KEY idx_as_campaign (source, campaign)`)],
  // 2026-12-29 구글 검색광고 시험(docs/ads/GOOGLE_SEARCH_2W_DESIGN.md) — 키워드 대장 · 키워드별 매체 숫자 · 랜딩에서 한 일(머묾·버튼)
  ['ad_keywords', T('ad_keywords', `id INT AUTO_INCREMENT PRIMARY KEY, source VARCHAR(60) NOT NULL, campaign VARCHAR(60) NOT NULL,
     adgroup VARCHAR(60) NOT NULL, code VARCHAR(60) NOT NULL, keyword VARCHAR(120) NOT NULL, match_type VARCHAR(10) NOT NULL,
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, UNIQUE KEY uk_ad_keyword (source, campaign, adgroup, code)`)],
  ['ad_keyword_stats', T('ad_keyword_stats', `id BIGINT AUTO_INCREMENT PRIMARY KEY, stat_date DATE NOT NULL, source VARCHAR(60) NOT NULL,
     campaign VARCHAR(60) NOT NULL, adgroup VARCHAR(60) NOT NULL, keyword_code VARCHAR(60) NOT NULL, impressions INT NOT NULL DEFAULT 0,
     clicks INT NOT NULL DEFAULT 0, cost_krw DECIMAL(12,2) NOT NULL DEFAULT 0, updated_by INT NULL,
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL, UNIQUE KEY uk_ad_keyword_stat (stat_date, source, campaign, adgroup, keyword_code)`)],
  ['landing_ad_events', T('landing_ad_events', `id BIGINT AUTO_INCREMENT PRIMARY KEY, visit_date DATE NOT NULL, visitor_hash CHAR(32) NOT NULL,
     source VARCHAR(60) NOT NULL, campaign VARCHAR(60) NOT NULL DEFAULT '', adgroup VARCHAR(60) NOT NULL DEFAULT '', term VARCHAR(60) NOT NULL DEFAULT '',
     event ENUM('visit','engaged','cta_diag','cta_signup') NOT NULL, creative VARCHAR(60) NOT NULL DEFAULT '',
     created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL,
     UNIQUE KEY uk_landing_ad_event (visit_date, visitor_hash, source, campaign, adgroup, term, event)`)],
];
// 고유키 — 표가 sync 로 먼저 생겼어도 이 키가 있어야 «한 번만»·«한 줄» 이 지켜진다
const UNIQUES = [
  ['lead_attributions', 'uk_lead_attr', '(lead_kind, lead_id, touch)'],
  ['landing_ad_visits', 'uk_landing_ad_visit', '(visit_date, source, campaign, adgroup, creative, path)'],
  ['landing_ad_visitors', 'uk_landing_ad_visitor', '(visit_date, visitor_hash, source, campaign, adgroup)'],
  ['ad_campaigns', 'uk_ad_campaign', '(source, campaign, adgroup, creative)'],
  ['ad_spend', 'uk_ad_spend', '(spend_date, source, campaign, adgroup)'],
  ['ad_keywords', 'uk_ad_keyword', '(source, campaign, adgroup, code)'],
  ['ad_keyword_stats', 'uk_ad_keyword_stat', '(stat_date, source, campaign, adgroup, keyword_code)'],
  ['landing_ad_events', 'uk_landing_ad_event', '(visit_date, visitor_hash, source, campaign, adgroup, term, event)'],
];

async function hasIndex(table, name) {
  const [r] = await sequelize.query(`SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`, { replacements: [table, name] });
  return r.length > 0;
}
async function hasColumn(table, col) {
  const [r] = await sequelize.query(`SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, { replacements: [table, col] });
  return r.length > 0;
}

(async () => {
  try {
    for (const [, q] of TABLES) await sequelize.query(q);
    let added = 0;
    for (const [t, name, cols] of UNIQUES) {
      if (!(await hasIndex(t, name))) { await sequelize.query(`ALTER TABLE ${t} ADD UNIQUE KEY ${name} ${cols}`); added += 1; }
    }
    // signup_attributions 는 (user_id, touch) 가 PRIMARY — sync 가 모델로 먼저 만들었어도 복합 PK 로 만든다(모델 primaryKey 두 칸)
    if (!(await hasColumn('platform_settings', 'ad_measurement_settings'))) {
      await sequelize.query('ALTER TABLE platform_settings ADD COLUMN ad_measurement_settings JSON NULL');
      console.log('[migrate-ad-measurement] platform_settings.ad_measurement_settings 추가');
    }
    if (!(await hasColumn('ad_spend', 'impressions'))) {
      await sequelize.query('ALTER TABLE ad_spend ADD COLUMN impressions INT NULL AFTER amount_krw');
      console.log('[migrate-ad-measurement] ad_spend.impressions 추가');
    }
    // 재조회 판정
    const names = TABLES.map(([n]) => n);
    const [r] = await sequelize.query(`SELECT TABLE_NAME t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${names.map(() => '?').join(',')})`, { replacements: names });
    const missingIdx = [];
    for (const [t, name] of UNIQUES) if (!(await hasIndex(t, name))) missingIdx.push(name);
    const [pk] = await sequelize.query(`SELECT COLUMN_NAME c FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'signup_attributions' AND CONSTRAINT_NAME = 'PRIMARY' ORDER BY ORDINAL_POSITION`);
    const pkOk = pk.map((x) => x.c).join(',') === 'user_id,touch';
    if (r.length !== names.length || missingIdx.length || !pkOk || !(await hasColumn('ad_spend', 'impressions')) || !(await hasColumn('platform_settings', 'ad_measurement_settings'))) {
      console.error('[migrate-ad-measurement] 검증 실패', { tables: r.length, missingIdx, pk: pk.map((x) => x.c) });
      process.exit(1);
    }
    console.log(`[migrate-ad-measurement] OK 표 ${r.length}개 · 고유키 채움 ${added}개 · 설정 칸 있음`);
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error('[migrate-ad-measurement] 실패:', e.message); process.exit(1); }
})();
