// ChatGPT 첫 캠페인 대장 6줄 — 멱등 (2026-12-20 · Irene «캠페인 대장에 미리 등록» · docs/marketing/AD_MEASUREMENT_DESIGN.md §3-1).
//   Ads Manager 이름 «PlanQ campaign» → utm_campaign 'planq_campaign' (키는 영문 소문자 — services/adChannel 과 같은 모양).
//   광고그룹 A 고객 요청 · B 프로젝트 · C 청구 → 'a'·'b'·'c' · 소재 A-1 … C-2 → 'a-1' … 'c-2'. 광고 주소의 utm_content = '<광고그룹>__<소재>'.
//   ★ 이미 있는 줄은 건드리지 않는다(INSERT IGNORE · 고유키 source+campaign+adgroup+creative). 지우기는 관리자 화면에서.
//   배포 슬롯(migrate-ad-measurement 뒤) — 표가 있어야 한다. 롤백: 관리자 > 랜딩 방문 > 광고 측정 관리 > 캠페인 대장에서 지운다.
require('dotenv').config();
const { sequelize } = require('../config/database');

const GROUPS = [
  ['a', '/for/client-requests', 'A 고객 요청 관리'],
  ['b', '/for/project-management', 'B 프로젝트 진행 관리'],
  ['c', '/for/quotes-invoices', 'C 견적·계약·청구'],
];
const ROWS = GROUPS.flatMap(([g, path, label]) => [1, 2].map((n) => ({
  source: 'chatgpt', campaign: 'planq_campaign', adgroup: g, creative: `${g}-${n}`,
  copy_summary: `PlanQ campaign · ${label} · 소재 ${g.toUpperCase()}-${n}`, landing_path: path,
})));

(async () => {
  try {
    let added = 0;
    for (const r of ROWS) {
      const [, meta] = await sequelize.query(
        `INSERT IGNORE INTO ad_campaigns (source, campaign, adgroup, creative, copy_summary, landing_path, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        { replacements: [r.source, r.campaign, r.adgroup, r.creative, r.copy_summary, r.landing_path] },
      );
      added += Number((meta && meta.affectedRows) || 0);
    }
    const [[c]] = await sequelize.query("SELECT COUNT(*) n FROM ad_campaigns WHERE source='chatgpt' AND campaign='planq_campaign'");
    if (Number(c.n) < ROWS.length) { console.error(`[seed-chatgpt-campaign] 대장 ${c.n}/${ROWS.length}줄 — 모자람`); process.exit(1); }
    console.log(`[seed-chatgpt-campaign] OK 새로 ${added}줄 · 대장 planq_campaign ${c.n}줄`);
    await sequelize.close(); process.exit(0);
  } catch (e) { console.error('[seed-chatgpt-campaign] 실패:', e.message); process.exit(1); }
})();
