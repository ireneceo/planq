// 구글 검색광고 대장 심기 — 캠페인 대장(그룹×소재) + 키워드 대장(코드 ↔ 키워드) · 멱등 (2026-12-29 · docs/ads/GOOGLE_SEARCH_2W_DESIGN.md).
//   정본 config/ads/google-*.json. 이미 있는 줄은 건드리지 않는다(INSERT IGNORE). 배포 슬롯(migrate-ad-measurement 뒤).
//   그룹마다 기본 코드(a00)도 심는다 — 광고 화면에서 키워드별 코드를 빠뜨리면 a00 으로 찍혀 바로 보인다.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { sequelize } = require('../config/database');

(async () => {
  try {
    const dir = path.join(__dirname, '../config/ads'); let want = 0; let have = 0;
    for (const f of fs.readdirSync(dir).filter((x) => /^google-.*\.json$/.test(x))) {
      const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (p.ended) continue;
      for (const g of p.groups) {
        await sequelize.query(`INSERT IGNORE INTO ad_campaigns (source, campaign, adgroup, creative, copy_summary, landing_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
          { replacements: [p.source, p.campaign, g.key, g.creative, `검색광고 · ${g.name}`, g.landing] });
        for (const k of [{ code: g.default_code, text: '', match: 'default' }, ...g.keywords]) {
          want += 1;
          await sequelize.query(`INSERT IGNORE INTO ad_keywords (source, campaign, adgroup, code, keyword, match_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            { replacements: [p.source, p.campaign, g.key, k.code, k.text, k.match] });
          // 코드가 다른 키워드에 이미 쓰였으면 숫자가 섞인다 — 글자까지 같아야 심어진 것으로 센다
          const [[r]] = await sequelize.query('SELECT COUNT(*) n FROM ad_keywords WHERE source=? AND campaign=? AND adgroup=? AND code=? AND keyword=? AND match_type=?', { replacements: [p.source, p.campaign, g.key, k.code, k.text, k.match] });
          have += Number(r.n);
        }
      }
    }
    if (have !== want) { console.error(`[seed-google-campaign] 키워드 ${have}/${want} — 코드가 다른 키워드에 쓰였다(정본의 코드를 새로 붙인다)`); process.exit(1); }
    console.log(`[seed-google-campaign] OK 키워드 ${have}줄`);
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error('[seed-google-campaign] 실패:', e.message); process.exit(1); }
})();
