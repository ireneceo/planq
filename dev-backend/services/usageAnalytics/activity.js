// 사용 통계 2차 — 활동 시간·지금 접속중 읽기 (2026-12-16 · docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «2차» · Fable DESIGN-READY).
//   활동 시간 = usage_hourly(창이 보이고 입력이 있던 시간만 — 실제보다 적게 잡힌다). 시행일 ACTIVE_TIME_FROM 전 날짜는 «기록 전».
//   지금 접속중 = online.js 메모리(핑이 버림 판정을 통과한 뒤만 채움). 시각·숫자·메뉴 키만 — 경로·id·제목·방 이름 없음.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { getMemberNameMap } = require('../displayName');
const { ACTIVE_TIME_FROM, MENU_TRACKING_FROM } = require('../../config/usageMenus');
const online = require('./online');
const { localDate, localHourParts, safeTz, addDays } = require('./tz');

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const DAY = 86400000;
const num = (v) => Number(v) || 0;
const ymd = (d) => d.toISOString().slice(0, 10);
const untilOf = (now) => ymd(new Date(now.getTime() + DAY));

/** 사람 한 명의 기간 활동 시간 — rows: {hour, s} · days = 시행일 뒤 접속일 수. 하루 평균 = 합 ÷ 그 사람 접속일 수 */
function activeOf(rows, days) {
  const hours = Array(24).fill(0);
  for (const r of rows) hours[num(r.hour)] += num(r.s);
  const total = hours.reduce((a, v) => a + v, 0);
  return { active_seconds: total, active_days_since: days, avg_active_seconds: days ? Math.round(total / days) : null, hours };
}

/** 사람 한 명의 날별 — 처음·마지막 신호 · 방문 · 기기 · 활동 시간 · 24칸 시간 띠 */
async function memberDays(businessId, userId, { days = 30, now = new Date() } = {}) {
  const biz = Number(businessId); const uid = Number(userId);
  const [m] = await q(`SELECT bm.role FROM business_members bm JOIN users u ON u.id = bm.user_id AND u.is_ai = 0
      WHERE bm.business_id = :biz AND bm.user_id = :uid AND bm.role IN ('owner','admin','member') LIMIT 1`, { biz, uid });
  if (!m) return null;
  // 날짜 칸이 워크스페이스 시간대 날짜라 «처음 ~ 마지막» 시각도 같은 시간대로 준다(보는 사람 시간대로 그리면 12-16 15:25 ~ 08:30 처럼 거꾸로 보인다)
  const [bz] = await q('SELECT timezone tz FROM businesses WHERE id = :biz', { biz });
  const tz = safeTz(bz && bz.tz);
  const hm = (v) => { const d = new Date(v); const p = localHourParts(d, tz); const mm = Math.floor(p.intoHourMs / 60000); return `${String(p.hour).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };
  const since = addDays(localDate(now, 'Asia/Seoul'), -(days - 1)); // 서울 날짜 기준(report·trend 와 같은 끝)
  const [daily, hourly] = await Promise.all([
    q(`SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, MIN(first_at) first_at, MAX(last_at) last_at, SUM(visits) visits, GROUP_CONCAT(DISTINCT platform) pf
        FROM usage_daily WHERE business_id = :biz AND user_id = :uid AND usage_date >= :since AND usage_date <= :until GROUP BY usage_date ORDER BY usage_date DESC`,
      { biz, uid, since, until: untilOf(now) }),
    q(`SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, hour, active_seconds s FROM usage_hourly
        WHERE business_id = :biz AND user_id = :uid AND usage_date >= :since AND usage_date <= :until`, { biz, uid, since, until: untilOf(now) }),
  ]);
  const H = new Map();
  for (const r of hourly) {
    if (!H.has(r.d)) H.set(r.d, Array(24).fill(0));
    H.get(r.d)[num(r.hour)] = num(r.s);
  }
  return {
    business_id: biz, user_id: uid, days, since, timezone: tz, active_time_from: ACTIVE_TIME_FROM,
    rows: daily.map((r) => {
      const hours = H.get(r.d) || Array(24).fill(0);
      return {
        date: r.d, first_at: r.first_at, last_at: r.last_at, first_local: hm(r.first_at), last_local: hm(r.last_at), visits: num(r.visits),
        platforms: String(r.pf || '').split(',').filter(Boolean),
        active_tracked: r.d >= ACTIVE_TIME_FROM, active_seconds: hours.reduce((a, v) => a + v, 0), hours,
      };
    }),
  };
}

/** 지금 접속중 — 워크스페이스별 접속중·자리 비움 수 + 사람(이름·역할·기기·상태·마지막 활동·메뉴 키) */
// 합계는 전부 센다 — 제외는 꼬리표로만(워크스페이스 = 면제 · 사람 = 플랫폼 관리자)
async function onlineNow({ now = new Date(), excluded = new Map(), admins = [] } = {}) {
  const adminSet = new Set(admins);
  const nowMs = now.getTime();
  const snap = online.snapshot(nowMs);
  const menuOn = localDate(now, 'Asia/Seoul') >= MENU_TRACKING_FROM;
  const byBiz = new Map();
  for (const o of snap) {
    if (!byBiz.has(o.business_id)) byBiz.set(o.business_id, new Map());
    const people = byBiz.get(o.business_id);
    const p = people.get(o.user_id) || { user_id: o.user_id, state: 'idle', platforms: [], last_active_at: null, menu: null, _menuAt: 0 };
    p.platforms.push({ platform: o.platform, state: o.state });
    if (o.state === 'active') p.state = 'active';
    if (o.activeAt && (!p.last_active_at || o.activeAt > p.last_active_at)) p.last_active_at = o.activeAt;
    if (o.menu && o.seenAt >= p._menuAt) { p.menu = o.menu; p._menuAt = o.seenAt; }
    people.set(o.user_id, p);
  }
  const ids = [...byBiz.keys()];
  const bizRows = ids.length ? await q('SELECT id, brand_name, name FROM businesses WHERE id IN (:ids)', { ids }) : [];
  const roles = ids.length ? await q(`SELECT bm.business_id biz, bm.user_id uid, bm.role, u.name account_name FROM business_members bm
      JOIN users u ON u.id = bm.user_id WHERE bm.business_id IN (:ids) AND bm.removed_at IS NULL`, { ids }) : [];
  const workspaces = [];
  for (const [biz, people] of byBiz) {
    const b = bizRows.find((r) => Number(r.id) === biz) || {};
    const names = await getMemberNameMap(biz, [...people.keys()]);
    const list = [...people.values()].map((p) => {
      const r = roles.find((x) => Number(x.biz) === biz && Number(x.uid) === p.user_id) || {};
      const named = names.get(p.user_id);
      return {
        user_id: p.user_id, name: (named && named.name) || r.account_name || null, role: r.role || null, state: p.state, excluded: adminSet.has(p.user_id) ? 'platform_admin' : null,
        platforms: p.platforms, last_active_at: p.last_active_at ? new Date(p.last_active_at).toISOString() : null,
        menu: menuOn ? p.menu : null,
      };
    }).sort((a, b) => (a.state === b.state ? 0 : a.state === 'active' ? -1 : 1) || String(a.name || '').localeCompare(String(b.name || '')));
    workspaces.push({
      business_id: biz, name: b.brand_name || b.name || null, excluded: excluded.get(biz) || null,
      active: list.filter((p) => p.state === 'active').length, idle: list.filter((p) => p.state === 'idle').length, people: list,
    });
  }
  workspaces.sort((a, b) => b.active - a.active || b.idle - a.idle);
  return {
    at: now.toISOString(), window_seconds: online.WINDOW_MS / 1000,
    active: workspaces.reduce((a, w) => a + w.active, 0), idle: workspaces.reduce((a, w) => a + w.idle, 0), workspaces,
  };
}

module.exports = { activeOf, memberDays, onlineNow };
