// 나라별 방문·가입·유료 전환 — 플랫폼 관리자 랜딩 방문 화면의 «나라별» 카드(2026-12-08, 세 번째 언어를 데이터로 고르기).
//   정의는 Fable 설계 판정(2026-12-08 PASS) 그대로 — 바꾸려면 Fable calc 를 다시 받는다:
//   · 방문(views)   = landing_visits 기간 합, 사이트 안 이동(internal) 제외 → 나라 합 = totals.entries
//   · 순방문자       = landing_visitors 기간 행 수(하루 단위 합)        → 나라 합 = totals.visitor_days
//   · 가입           = 기간 안 가입 계정(«가입 출처» 카드와 같은 술어), 나라 = COALESCE(signup_country,'ZZ') → 나라 합 = 가입 출처 합
//   · 유료           = 그 가입자 중 **자기가 owner_id 인** 워크스페이스에 payments(status paid · kind plan · is_revenue 1)가
//                      **지금** 1건 이상인 사람 수(DISTINCT). 결제 시점은 기간으로 자르지 않는다(가입 코호트). addon 제외 ·
//                      환불은 status refunded 로 빠진다 · 면제는 is_revenue 0 으로 빠진다(billing_exempt 조인 안 함).
//   · 가입률 = 가입/순방문자 · 전환율 = 유료/가입 — 분모가 10 미만이면 null(화면 «—»).
//   'ZZ' = 모름(사설 IP·판정 실패) + 나라 기록 시작 전 방문·가입. 맨 아래 고정.
const { sequelize } = require('../config/database');

const TOP = 30;
const MIN_BASE = 10;
const rate = (num, den) => (den >= MIN_BASE ? Math.round((num / den) * 1000) / 10 : null);

async function countryStats(since) {
  const sinceTs = `${since} 00:00:00`;
  const [[views], [visitors], [signups]] = await Promise.all([
    sequelize.query(
      `SELECT country k, SUM(views) n FROM landing_visits
        WHERE visit_date >= ? AND source <> 'internal' GROUP BY country`,
      { replacements: [since] },
    ),
    sequelize.query(
      'SELECT country k, COUNT(*) n FROM landing_visitors WHERE visit_date >= ? GROUP BY country',
      { replacements: [since] },
    ),
    sequelize.query(
      `SELECT COALESCE(u.signup_country, 'ZZ') k, COUNT(*) n,
              SUM(CASE WHEN EXISTS (
                SELECT 1 FROM businesses b JOIN payments p ON p.business_id = b.id
                 WHERE b.owner_id = u.id AND p.status = 'paid' AND p.kind = 'plan' AND p.is_revenue = 1
              ) THEN 1 ELSE 0 END) paid
         FROM users u
        WHERE u.created_at >= ? AND u.platform_role <> 'platform_admin'
          AND u.is_guest = 0 AND u.is_ai = 0
        GROUP BY k`,
      { replacements: [sinceTs] },
    ),
  ]);

  const map = new Map();
  const row = (k) => {
    const key = /^[A-Z]{2}$/.test(String(k || '')) ? k : 'ZZ';
    if (!map.has(key)) map.set(key, { country: key, views: 0, visitors: 0, signups: 0, paid: 0 });
    return map.get(key);
  };
  for (const r of views) row(r.k).views += Number(r.n);
  for (const r of visitors) row(r.k).visitors += Number(r.n);
  for (const r of signups) { const x = row(r.k); x.signups += Number(r.n); x.paid += Number(r.paid); }

  // 'ZZ' 는 기록 전 방문·가입이 섞여 비율이 뜻이 없다(가입이 방문보다 많다) → 비율 null
  const all = [...map.values()].map((x) => ({
    ...x,
    signup_rate: x.country === 'ZZ' ? null : rate(x.signups, x.visitors),
    paid_rate: x.country === 'ZZ' ? null : rate(x.paid, x.signups),
  }));
  const known = all.filter((x) => x.country !== 'ZZ')
    .sort((a, b) => b.visitors - a.visitors || b.signups - a.signups || b.views - a.views || a.country.localeCompare(b.country));
  // 상위 30 + 순위 밖이어도 가입이 있는 나라. 잘린 나라의 수는 other 로 따로(합계 검산이 깨지지 않게).
  const shown = known.filter((x, i) => i < TOP || x.signups > 0);
  const cut = known.filter((x) => !shown.includes(x));
  const other = cut.length
    ? cut.reduce((a, x) => ({ countries: a.countries + 1, views: a.views + x.views, visitors: a.visitors + x.visitors, signups: 0, paid: 0 }),
      { countries: 0, views: 0, visitors: 0, signups: 0, paid: 0 })
    : null;
  const unknown = map.get('ZZ') ? all.find((x) => x.country === 'ZZ') : null;
  return { rows: shown, other, unknown };
}

module.exports = { countryStats, MIN_BASE };
