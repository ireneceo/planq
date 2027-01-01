// 마음 날씨 — 표 4개 + platform_settings.mind_weather_default(0). 멱등 · 더하기만. docs/MIND_WEATHER_DESIGN.md 2절
// ★ 순서: PM2 reload 보다 먼저(PlatformSetting 모델이 새 칸을 SELECT 한다). 되돌리기: 코드만 되돌린다 — 표가 남아도 옛 코드는 그대로 돈다.
//   node scripts/migrate-mind-weather.js                       표만 만든다 — 아무 데도 켜지지 않는다
//   node scripts/migrate-mind-weather.js --enable-business=3   그 워크스페이스에 «사용» 행 하나(이미 정한 행이 있으면 건드리지 않는다 —
//                                                              Irene 가 끈 것을 다음 배포가 되켜지 않게). ★ 3단계 Fable 통과 뒤에만 배포 슬롯에 넣는다.
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-mind-weather]';
const arg = process.argv.slice(2);

const count = async (sql, replacements) => Number((await sequelize.query(sql, { replacements }))[0][0].n);
const hasTable = (t) => count('SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t', { t });
const hasColumn = (t, c) => count('SELECT COUNT(*) n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c', { t, c });
const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const TABLES = {
  mind_weather_entries: `
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    entry_date DATE NOT NULL,
    business_id INT NULL,
    body_enc TEXT NOT NULL,
    catalog_version VARCHAR(20) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY mind_weather_entries_day (user_id, entry_date),
    CONSTRAINT mind_weather_entries_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`,
  mind_weather_prefs: `
    user_id INT NOT NULL PRIMARY KEY,
    started_at DATETIME NULL,
    mode ENUM('today','diary') NOT NULL DEFAULT 'today',
    consent_version VARCHAR(20) NULL,
    consent_at DATETIME NULL,
    ask_on TINYINT(1) NOT NULL DEFAULT 1,
    stop_asked_at DATETIME NULL,
    shown_date DATE NULL,
    shown_at DATETIME NULL,
    closed_date DATE NULL,
    answered_date DATE NULL,
    missed_days INT NOT NULL DEFAULT 0,
    city_key VARCHAR(40) NULL,
    helps_enc TEXT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    CONSTRAINT mind_weather_prefs_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE`,
  mind_weather_workspaces: `
    business_id INT NOT NULL PRIMARY KEY,
    enabled TINYINT(1) NOT NULL,
    updated_by INT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    CONSTRAINT mind_weather_workspaces_business_fk FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE`,
  city_weather_days: `
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    city_key VARCHAR(40) NOT NULL,
    date DATE NOT NULL,
    weather_condition ENUM('clear','cloudy','rain','snow') NOT NULL,
    temp DECIMAL(4,1) NULL,
    source VARCHAR(20) NOT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    UNIQUE KEY city_weather_days_day (city_key, date, source)`,
};

(async () => {
  try {
    for (const [t, cols] of Object.entries(TABLES)) {
      if (await hasTable(t)) { console.log(TAG, `${t} 이미 있음`); continue; }
      await sequelize.query(`CREATE TABLE ${t} (${cols}\n  ) ${TAIL}`);
      console.log(TAG, `${t} 만듦`);
    }
    if (await hasColumn('platform_settings', 'mind_weather_default')) console.log(TAG, 'platform_settings.mind_weather_default 이미 있음');
    else {
      await sequelize.query('ALTER TABLE platform_settings ADD COLUMN mind_weather_default TINYINT(1) NOT NULL DEFAULT 0');
      console.log(TAG, 'platform_settings.mind_weather_default 만듦(0 = 사용 안 함)');
    }
    const en = arg.find((a) => a.startsWith('--enable-business='));
    if (en) {
      const id = Number(en.split('=')[1]);
      const [[b]] = await sequelize.query('SELECT id, name FROM businesses WHERE id = :id AND deleted_at IS NULL', { replacements: { id } });
      if (!b) throw new Error(`워크스페이스 ${id} 없음`);
      const before = await count('SELECT COUNT(*) n FROM mind_weather_workspaces WHERE business_id = :id', { id });
      if (before) console.log(TAG, `워크스페이스 ${id}(${b.name}) — 이미 정한 값이 있어 그대로 둠`);
      else {
        await sequelize.query('INSERT INTO mind_weather_workspaces (business_id, enabled, created_at, updated_at) VALUES (:id, 1, NOW(), NOW())', { replacements: { id } });
        console.log(TAG, `워크스페이스 ${id}(${b.name}) 사용으로 켬`);
      }
    }
    console.log(TAG, 'OK');
    process.exit(0);
  } catch (e) { console.error(TAG, 'FAIL', e.message); process.exit(1); }
})();
