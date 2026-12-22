// 사용 통계 — 사람 × 날짜 접속(3차 · 2026-12-19, Irene «오늘 접속한 사람 · 접속한 일수 · 현재 접속여부» ·
//   «사용자 접속을 누가 했는지 날짜별로 … 매일매일 접속하는지»).
//   새 정의 없음 — 접속 = usage_daily 줄(그 사람·워크스페이스·날짜) · 날짜 = 줄의 usage_date(워크스페이스 시간대) ·
//   오늘 = 서울 날짜(trend 와 같은 끝) · 지금 상태 = online 메모리(3분) · 활동 시간 = usage_hourly(시행일 뒤만).
//   날마다 사람 수(people_by_day) = trend 의 DAU 와 같은 값(워크스페이스 둘에 들어와도 1명).
//   연속 접속일 = 오늘부터 거꾸로 이어진 접속일 수(오늘 아직 안 들어왔으면 어제부터 센다).
// ★ 시각·숫자·이름(워크스페이스 표시명)만 — 경로·업무 제목·방 이름 없음. 제외(면제·관리자 소유)는 표와 같이 기본으로 뺀다.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { getMemberNameMap } = require('../displayName');
const { ACTIVE_TIME_FROM } = require('../../config/usageMenus');
const online = require('./online');
const { localDate, localHourParts, addDays, safeTz } = require('./tz');
const { excludedMap } = require('./report');

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const num = (v) => Number(v) || 0;
const MAX_ROWS = 500;

function hmIn(tz) {
  return (v) => {
    if (!v) return null;
    const p = localHourParts(new Date(v), tz);
    return `${String(p.hour).padStart(2, '0')}:${String(Math.floor(p.intoHourMs / 60000)).padStart(2, '0')}`;
  };
}

/** 오늘부터(오늘 없으면 어제부터) 거꾸로 이어진 접속일 수 */
function streakOf(daySet, end) {
  let d = daySet.has(end) ? end : addDays(end, -1);
  let n = 0;
  while (daySet.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

/**
 * 사람 × 날짜 접속표.
 * @param days 창(오늘 포함) · todayOnly = 오늘 접속한 사람만, 날짜 칸 없이 · businessId = 그 워크스페이스만
 */
async function peopleDays({ days = 14, includeExcluded = false, onlyExcluded = false, businessId = null, todayOnly = false, now = new Date() } = {}) {
  const end = localDate(now, 'Asia/Seoul');
  const since = addDays(end, -(days - 1));
  const since7 = addDays(end, -6);
  const from = since < since7 ? since : since7;
  const excluded = await excludedMap();
  const ex = (includeExcluded || onlyExcluded) ? [] : [...excluded.keys()];
  const only = onlyExcluded ? [...excluded.keys(), 0] : null;   // «제외한 곳만» — 0 은 빈 목록 SQL 막이
  const rows = await q(`SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, business_id biz, user_id uid, platform, visits, first_at, last_at
      FROM usage_daily ud WHERE usage_date >= :from AND usage_date <= :end ${ex.length ? 'AND business_id NOT IN (:ex)' : ''} ${only ? 'AND business_id IN (:only)' : ''}
       AND EXISTS (SELECT 1 FROM businesses b WHERE b.id = ud.business_id)`, { from, end, ex, only });
  const [first] = await q("SELECT DATE_FORMAT(MIN(usage_date), '%Y-%m-%d') d FROM usage_daily WHERE usage_date >= '2020-01-01'");
  const trackingStarted = first && first.d ? first.d : null;

  // 날마다 사람 수(창 안 · 워크스페이스 골라도 전체 기준이 아니라 고른 곳 기준)
  const want = (biz) => !businessId || biz === Number(businessId);
  const dayUsers = new Map();
  const P = new Map(); // `${biz}:${uid}` → 사람
  const wsSeen = new Set();
  for (const r of rows) {
    const biz = Number(r.biz); const uid = Number(r.uid);
    if (r.d >= since) wsSeen.add(biz);
    if (!want(biz)) continue;
    const k = `${biz}:${uid}`;
    let p = P.get(k);
    if (!p) { p = { biz, uid, days: new Map(), last_at: null }; P.set(k, p); }
    let c = p.days.get(r.d);
    if (!c) { c = { v: 0, pf: [], first_at: null, last_at: null }; p.days.set(r.d, c); }
    c.v += num(r.visits);
    if (r.platform && !c.pf.includes(r.platform)) c.pf.push(r.platform);
    if (r.first_at && (!c.first_at || new Date(r.first_at) < new Date(c.first_at))) c.first_at = r.first_at;
    if (r.last_at && (!c.last_at || new Date(r.last_at) > new Date(c.last_at))) c.last_at = r.last_at;
    if (r.last_at && (!p.last_at || new Date(r.last_at) > new Date(p.last_at))) p.last_at = r.last_at;
    if (r.d >= since) {
      if (!dayUsers.has(r.d)) dayUsers.set(r.d, new Set());
      dayUsers.get(r.d).add(uid);
    }
  }
  // 창 안에 한 번도 없는 사람(7일 칸 때문에 읽힌 줄)은 뺀다 · 오늘만이면 오늘 없는 사람도
  let people = [...P.values()].filter((p) => [...p.days.keys()].some((d) => d >= since) && (!todayOnly || p.days.has(end)));

  // 지금 상태(메모리) — 같은 사람이 기기 여럿이면 접속중이 이긴다
  const state = new Map();
  for (const o of online.snapshot(now.getTime())) {
    const k = `${o.business_id}:${o.user_id}`;
    if (o.state === 'active' || !state.has(k)) state.set(k, o.state);
  }
  // «오늘» 카드가 실고객만 볼 때 — 제외한 곳(면제·관리자 소유)에서 오늘 연 사람 수. 말없이 빼면 «접속한 적 없음» 으로 읽힌다(2026-12-22 최정우 변호사 건).
  //   사람 단위 · 실고객 쪽에 이미 센 사람은 뺀다(두 수를 더하면 «전체» 의 사람 수와 같다).
  let excludedToday = 0;
  if (todayOnly && ex.length && !businessId) {
    const seen = dayUsers.get(end) || new Set();
    const hidden = await q(`SELECT DISTINCT user_id uid FROM usage_daily ud WHERE usage_date = :end AND business_id IN (:ex)
       AND EXISTS (SELECT 1 FROM businesses b WHERE b.id = ud.business_id)`, { end, ex });
    excludedToday = hidden.filter((r) => !seen.has(Number(r.uid))).length;
  }
  const ids = [...new Set(people.map((p) => p.biz))];
  const bizRows = ids.length ? await q('SELECT id, brand_name, name, timezone FROM businesses WHERE id IN (:ids)', { ids }) : [];
  const B = new Map(bizRows.map((b) => [Number(b.id), b]));
  const wsRows = wsSeen.size ? await q('SELECT id, brand_name, name FROM businesses WHERE id IN (:ids)', { ids: [...wsSeen] }) : [];
  const roles = ids.length ? await q(`SELECT bm.business_id biz, bm.user_id uid, bm.role, u.name account_name FROM business_members bm
      JOIN users u ON u.id = bm.user_id WHERE bm.business_id IN (:ids) AND bm.removed_at IS NULL`, { ids }) : [];
  const R = new Map(roles.map((r) => [`${Number(r.biz)}:${Number(r.uid)}`, r]));
  const names = new Map();
  for (const biz of ids) names.set(biz, await getMemberNameMap(biz, people.filter((p) => p.biz === biz).map((p) => p.uid)));
  const act = end >= ACTIVE_TIME_FROM && people.length
    ? await q(`SELECT business_id biz, user_id uid, SUM(active_seconds) s FROM usage_hourly WHERE usage_date = :end
        ${businessId ? 'AND business_id = :biz' : ''} GROUP BY business_id, user_id`, { end, biz: Number(businessId) || 0 })
    : [];
  const ACT = new Map(act.map((r) => [`${Number(r.biz)}:${Number(r.uid)}`, num(r.s)]));

  const rank = { active: 0, idle: 1, off: 2 };
  const out = people.map((p) => {
    const k = `${p.biz}:${p.uid}`;
    const b = B.get(p.biz) || {};
    const hm = hmIn(safeTz(b.timezone));
    const r = R.get(k) || {};
    const named = (names.get(p.biz) || new Map()).get(p.uid);
    const daySet = new Set(p.days.keys());
    const t = p.days.get(end);
    return {
      business_id: p.biz, ws_name: b.brand_name || b.name || null, excluded: excluded.get(p.biz) || null,
      user_id: p.uid, name: (named && named.name) || r.account_name || null, role: r.role || null,
      state: state.get(k) || 'off', last_at: p.last_at,
      days_active: [...daySet].filter((d) => d >= since).length,
      days_7: [...daySet].filter((d) => d >= since7).length,
      streak: streakOf(daySet, end),
      today: t ? {
        first_local: hm(t.first_at), last_local: hm(t.last_at), visits: t.v, platforms: t.pf,
        active_seconds: end >= ACTIVE_TIME_FROM ? (ACT.get(k) || 0) : null,
      } : null,
      cells: todayOnly ? [] : [...p.days.entries()].filter(([d]) => d >= since).sort((a, c) => (a[0] < c[0] ? 1 : -1))
        .map(([d, c]) => ({ date: d, visits: c.v, platforms: c.pf })),
    };
  }).sort((a, b) => rank[a.state] - rank[b.state] || String(b.last_at || '').localeCompare(String(a.last_at || '')) || a.user_id - b.user_id);

  const dates = [];
  for (let d = end; d >= since; d = addDays(d, -1)) dates.push({ date: d, people: dayUsers.has(d) ? dayUsers.get(d).size : 0, tracked: !!trackingStarted && d >= trackingStarted });
  return {
    days, since, end, tracking_started: trackingStarted, active_time_from: ACTIVE_TIME_FROM,
    total: out.length,
    counts: { ...personCounts(out), excluded_today: excludedToday },
    dates: todayOnly ? [] : dates,
    workspaces: wsRows.map((w) => ({ business_id: Number(w.id), name: w.brand_name || w.name || null })).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    people: out.slice(0, MAX_ROWS),
  };
}

/**
 * 카드 숫자 — **사람 단위**(2026-12-19 · AI 재검사 d96fbd06 ④ «오늘 접속한 사람 24명» ≠ 날짜별 표 오늘 22명).
 * 줄(people[])은 사람 × 워크스페이스라 한 사람이 두 곳에 들어오면 두 줄이다. 숫자는 «명» 이므로 user_id 로 한 번만 센다 —
 * 날짜별 표(dates[].people)·trend DAU 와 같은 정의. 지금 상태는 그 사람의 줄 중 가장 앞선 것(접속중 > 자리 비움 > 꺼짐).
 * 검산: 김오너 ws6·ws7 + 봇 ws5·ws73 + 20명 한 곳씩 = 줄 24 · today 22 · rows 24.
 */
function personCounts(out) {
  const rank = { active: 0, idle: 1, off: 2 };
  const best = new Map();   // uid → 상태
  const todayIds = new Set();
  for (const x of out) {
    const cur = best.get(x.user_id);
    if (cur === undefined || rank[x.state] < rank[cur]) best.set(x.user_id, x.state);
    if (x.today) todayIds.add(x.user_id);
  }
  const st = [...best.values()];
  return {
    active: st.filter((v) => v === 'active').length,
    idle: st.filter((v) => v === 'idle').length,
    today: todayIds.size,
    people: best.size,
    rows: out.length,
  };
}

module.exports = { peopleDays, streakOf, personCounts };
