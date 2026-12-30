// 사용 통계 — 날별 흐름(그래프용 · 2026-12-16 Irene «훨씬 더 전문적으로 이해하게 그래프도»).
//   원천 = usage_daily 한 곳(접속 정의는 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «최종 지표 정의» 그대로 — 새 정의 없음).
//   날짜 = 그 줄의 usage_date(워크스페이스 시간대 날짜). 줄 세로축 끝 = 서울 날짜 «오늘».
//
//   DAU(그 날 접속한 사람) = 그 날 줄이 있는 서로 다른 사람 수 — 워크스페이스 둘에 접속해도 1명.
//   WAU·MAU = 그 날 포함 7·30일 동안 접속한 서로 다른 사람 수(굴리는 창).
//   WAU·MAU 는 기록이 7·30일 차기 전 날이면 null(«—» — 창이 덜 차 작게 나온다 · 2차 Fable 확인).
//   붙는 정도(stickiness) = 최근 30일 평균 DAU ÷ 오늘 MAU — 기록 30일 전이거나 MAU 10 미만이면 null(«—»).
//   기기별 = 값 사전·묶음은 devices.js 한 곳. 모르는 값은 other(구분 안 됨) — web 으로 접지 않는다(2026-12-30).
//     그 날 그 기기의 방문 수(사람 수로 쌓으면 합이 DAU 를 넘는다 · Fable). 오늘(end)은 «진행 중».
//   활동 시간(2차) = usage_hourly 합(시행일 ACTIVE_TIME_FROM 뒤만) · 하루 평균 = 합 ÷ 사람·접속일 · 요일×시각 = 그 요일 하루 평균 활동 분.
//   요일별 = 창 안 같은 요일 DAU 의 평균(접속 기록이 시작된 뒤 날만).
// ★ 제외(면제 워크스페이스 · 플랫폼 관리자 사람의 접속)는 report.visitScope 한 곳 — 기본으로 뺀다.
// ★ 사람 이름·워크스페이스 이름을 싣지 않는다 — 숫자만.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { localDate, addDays } = require('./tz');
const { visitScope } = require('./report');
const { PLATFORMS, GROUPS, groupOf, deviceUsage, splitFromDate } = require('./devices');
const { ACTIVE_TIME_FROM } = require('../../config/usageMenus');

const PF_KEYS = [...PLATFORMS, 'other'];
const MIN_DENOM = 10;

// 요일×시각 — 그 요일 하루 평균 활동 분(그 요일 날 수 = 창 안 시행일 뒤 그 요일 날 수 · 아무도 안 쓴 날도 분모에 든다 — Fable 완료 검증 비차단 3)
function heat(hourly, from, end) {
  const sum = Array.from({ length: 7 }, () => Array(24).fill(0));
  const daysOf = Array.from({ length: 7 }, () => new Set());
  for (let d = from; d <= end; d = addDays(d, 1)) daysOf[new Date(`${d}T00:00:00Z`).getUTCDay()].add(d);
  for (const r of hourly) {
    const w = new Date(`${r.d}T00:00:00Z`).getUTCDay();
    sum[w][Number(r.hour)] += Number(r.s) || 0;
  }
  return sum.map((row, w) => ({ weekday: w, days: daysOf[w].size, minutes: row.map((s) => (daysOf[w].size ? Math.round(s / 60 / daysOf[w].size * 10) / 10 : 0)) }));
}

async function trend({ days = 30, includeExcluded = false, onlyExcluded = false, excluded = null, admins = null, now = new Date(), splitFrom = undefined } = {}) {
  const end = localDate(now, 'Asia/Seoul');
  const since = addDays(end, -(days - 1));
  const from = addDays(since, -29); // MAU 창
  const vs = await visitScope({ includeExcluded, onlyExcluded, excluded, admins });
  const rows = await sequelize.query(
    `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, business_id biz, user_id uid, platform, visits
       FROM usage_daily ud WHERE usage_date >= :from AND usage_date <= :end ${vs.where('ud')}
        AND EXISTS (SELECT 1 FROM businesses b WHERE b.id = ud.business_id)`, // 없어진 워크스페이스의 남은 줄은 안 센다(Fable 비차단 4)
    { replacements: { from, end, ...vs.repl }, type: QueryTypes.SELECT });
  const [first] = await sequelize.query("SELECT DATE_FORMAT(MIN(usage_date), '%Y-%m-%d') d FROM usage_daily WHERE usage_date >= '2020-01-01'", { type: QueryTypes.SELECT });
  const trackingStarted = first && first.d ? first.d : null;

  const byDay = new Map(); // d → { users:Set, biz:Set, visits, pf: {web:Set,...} }
  for (const r of rows) {
    let o = byDay.get(r.d);
    if (!o) { o = { users: new Set(), biz: new Set(), visits: 0, pf: Object.fromEntries(PF_KEYS.map((p) => [p, 0])) }; byDay.set(r.d, o); }
    const uid = Number(r.uid);
    o.users.add(uid); o.biz.add(Number(r.biz)); o.visits += Number(r.visits) || 0;
    const k = PLATFORMS.includes(r.platform) ? r.platform : 'other';
    o.pf[k] += Number(r.visits) || 0;
  }
  const personDays = (o) => o.users.size; // 그 날 접속한 사람 수 = 그 날 사람·접속일 수
  const uniq = (d, span) => {
    const s = new Set();
    for (let i = 0; i < span; i += 1) { const o = byDay.get(addDays(d, -i)); if (o) for (const u of o.users) s.add(u); }
    return s.size;
  };

  // 활동 시간 — 날별 합 · 요일×시각
  const hourly = await sequelize.query(
    `SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, hour, SUM(active_seconds) s FROM usage_hourly
      WHERE usage_date >= :since AND usage_date <= :end AND usage_date >= :af ${vs.where()} GROUP BY usage_date, hour`,
    { replacements: { since, end, af: ACTIVE_TIME_FROM, ...vs.repl }, type: QueryTypes.SELECT });
  const actByDay = new Map();
  for (const r of hourly) actByDay.set(r.d, (actByDay.get(r.d) || 0) + (Number(r.s) || 0));
  const dayOk = (d, span) => !!trackingStarted && addDays(d, -(span - 1)) >= trackingStarted;

  const daily = [];
  for (let d = since; d <= end; d = addDays(d, 1)) {
    const o = byDay.get(d);
    const tracked = !!trackingStarted && d >= trackingStarted;
    daily.push({
      date: d, tracked,
      dau: o ? o.users.size : 0, visits: o ? o.visits : 0, workspaces: o ? o.biz.size : 0,
      wau: tracked && dayOk(d, 7) ? uniq(d, 7) : null, mau: tracked && dayOk(d, 30) ? uniq(d, 30) : null,
      platforms: Object.fromEntries(PF_KEYS.map((p) => [p, o ? o.pf[p] : 0])),
      groups: Object.fromEntries(GROUPS.map((g) => [g, o ? PF_KEYS.reduce((a, p) => a + (groupOf(p) === g ? o.pf[p] : 0), 0) : 0])),
      today: d === end,
      active_tracked: d >= ACTIVE_TIME_FROM,
      active_seconds: d >= ACTIVE_TIME_FROM ? (actByDay.get(d) || 0) : null,
      avg_active_seconds: d >= ACTIVE_TIME_FROM && o && o.users.size ? Math.round((actByDay.get(d) || 0) / personDays(o)) : null,
    });
  }
  const last30 = [];
  for (let i = 0; i < 30; i += 1) { const d = addDays(end, -i); if (trackingStarted && d >= trackingStarted) last30.push(byDay.get(d) ? byDay.get(d).users.size : 0); }
  const mau = uniq(end, 30);
  const avgDau30 = last30.length ? last30.reduce((a, v) => a + v, 0) / last30.length : 0;

  const tracked = daily.filter((x) => x.tracked);
  const weekday = Array.from({ length: 7 }, (_, w) => {
    const ds = tracked.filter((x) => new Date(`${x.date}T00:00:00Z`).getUTCDay() === w);
    return { weekday: w, days: ds.length, avg_dau: ds.length ? Math.round((ds.reduce((a, x) => a + x.dau, 0) / ds.length) * 10) / 10 : null };
  });

  return {
    days, since, end, tracking_started: trackingStarted, platforms: PF_KEYS, groups: GROUPS,
    devices: deviceUsage(rows, { since, end, splitFrom: splitFrom === undefined ? await splitFromDate(now) : splitFrom }),
    summary: {
      dau_today: byDay.get(end) ? byDay.get(end).users.size : 0,
      wau: dayOk(end, 7) ? uniq(end, 7) : null, mau: dayOk(end, 30) ? mau : null,
      wau_partial: uniq(end, 7), mau_partial: mau,
      avg_dau_30: Math.round(avgDau30 * 10) / 10,
      stickiness: dayOk(end, 30) && mau >= MIN_DENOM ? Math.round((avgDau30 / mau) * 1000) / 10 : null,
      visits_window: tracked.reduce((a, x) => a + x.visits, 0),
    },
    daily, weekday,
    active_time_from: ACTIVE_TIME_FROM,
    heatmap: heat(hourly, since > ACTIVE_TIME_FROM ? since : ACTIVE_TIME_FROM, end),
  };
}

module.exports = { trend };
