// 노션에서 옮기기 — 버튼 누름 → 연결 화면 → 연결 → 견적 봄 → 옮기기 → 완료, 단계별 **사람 수** (docs/NOTION_IMPORT_DESIGN.md §10)
//   사람 = 계정. 로그인 전 누름은 하루짜리 방문 표식으로 세므로 같은 사람이 다른 날 누르면 두 명이 된다(화면이 그렇게 말한다).
//   우리 직원·시험 계정은 뺀다(광고 성과와 같은 술어).
const { sequelize } = require('../config/database');
const { insiderWhere, TEST_SLUGS, loadSettings } = require('./adPerformanceStats');

const STEPS = ['import_click', 'import_view', 'import_connected', 'import_estimate_view', 'import_move', 'import_done'];

async function importFunnel(days = 30) {
  const since = new Date(Date.now() - days * 86400000);
  const { internal_email_domains: domains } = await loadSettings();
  const count = async (extra, group) => (await sequelize.query(
    `SELECT ${group} k, COUNT(*) times, COUNT(DISTINCT COALESCE(CONCAT('u', e.user_id), JSON_UNQUOTE(JSON_EXTRACT(e.meta, '$.v')))) people
       FROM onboarding_events e LEFT JOIN users u ON u.id = e.user_id
      WHERE e.kind IN (:steps) AND e.created_at >= :since AND (e.user_id IS NULL OR NOT ${insiderWhere(domains)}) ${extra} GROUP BY k`,
    { replacements: { steps: STEPS, since, domains, testSlugs: TEST_SLUGS } }))[0];
  const by = new Map((await count('', 'e.kind')).map((r) => [r.k, r]));
  const places = await count("AND e.kind = 'import_click'", "JSON_UNQUOTE(JSON_EXTRACT(e.meta, '$.place'))");
  return {
    days,
    steps: STEPS.map((k) => ({ key: k.replace('import_', ''), people: Number(by.get(k)?.people || 0), times: Number(by.get(k)?.times || 0) })),
    places: places.filter((p) => p.k && p.k !== 'null').map((p) => ({ key: p.k, people: Number(p.people) })),
  };
}

module.exports = { importFunnel, STEPS };
