// 방문·가입 나라 집계 — 멱등 (2026-12-08, 세 번째 언어를 데이터로 고르기).
//   ① landing_visits.country CHAR(2) NOT NULL DEFAULT 'ZZ' + 고유키 uk_landing_visit 를 (날짜·주소·경로·기기·나라) 5열로
//   ② landing_visitors.country CHAR(2) NOT NULL DEFAULT 'ZZ'
//   ③ users.signup_country CHAR(2) NULL
//   옛 행은 'ZZ'/NULL(기록 전) — IP 를 저장하지 않았으므로 되살릴 수 없다. 백필 없음.
// ★ 순서: PM2 reload 보다 먼저 — 모델이 이 칸들을 선언하므로 없으면 users 조회 전체가 500.
// ★ 고유키 교체는 한 문장(ALTER … DROP INDEX, ADD UNIQUE)으로 — 둘로 나누면 사이에 들어온 방문이 중복 행을 만든다.
// 롤백: additive 라 옛 코드에 무해(옛 INSERT 는 country 기본값 'ZZ' 로 들어가고 5열 키에도 맞는다).
//   **코드만 되돌리고 칸은 남긴다**(모델 선언까지 되돌리면 sync 가 칸을 DROP 해 기록이 사라진다).
require('dotenv').config();
const { sequelize } = require('../config/database');
const TAG = '[migrate-country-stats]';

async function col(table, name) {
  const [r] = await sequelize.query(`SELECT COLUMN_TYPE t, IS_NULLABLE n, COLUMN_DEFAULT d FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, { replacements: [table, name] });
  return r[0] || null;
}
async function keyCols(table, key) {
  const [r] = await sequelize.query(`SELECT COLUMN_NAME c FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? ORDER BY SEQ_IN_INDEX`, { replacements: [table, key] });
  return r.map((x) => x.c).join(',');
}
const WANT_KEY = 'visit_date,path,source,device,country';

(async () => {
  try {
    if (!(await col('landing_visits', 'country'))) {
      await sequelize.query("ALTER TABLE landing_visits ADD COLUMN country CHAR(2) NOT NULL DEFAULT 'ZZ' AFTER device");
      console.log(TAG, 'landing_visits.country 추가');
    }
    if ((await keyCols('landing_visits', 'uk_landing_visit')) !== WANT_KEY) {
      await sequelize.query('ALTER TABLE landing_visits DROP INDEX uk_landing_visit, ADD UNIQUE KEY uk_landing_visit (visit_date, path, source, device, country)');
      console.log(TAG, 'uk_landing_visit → 5열');
    }
    if (!(await col('landing_visitors', 'country'))) {
      await sequelize.query("ALTER TABLE landing_visitors ADD COLUMN country CHAR(2) NOT NULL DEFAULT 'ZZ' AFTER visitor_hash");
      console.log(TAG, 'landing_visitors.country 추가');
    }
    if (!(await col('users', 'signup_country'))) {
      await sequelize.query('ALTER TABLE users ADD COLUMN signup_country CHAR(2) NULL AFTER signup_source');
      console.log(TAG, 'users.signup_country 추가');
    }
    // 재조회 판정
    const a = await col('landing_visits', 'country');
    const b = await col('landing_visitors', 'country');
    const c = await col('users', 'signup_country');
    const k = await keyCols('landing_visits', 'uk_landing_visit');
    const ok = a && /char\(2\)/i.test(a.t) && a.n === 'NO'
      && b && /char\(2\)/i.test(b.t) && b.n === 'NO'
      && c && /char\(2\)/i.test(c.t) && c.n === 'YES'
      && k === WANT_KEY;
    if (!ok) { console.error(TAG, '검증 실패', { a, b, c, k }); process.exit(1); }
    console.log(TAG, 'OK', `uk=${k}`);
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error(TAG, '실패:', e.message); process.exit(1); }
})();
