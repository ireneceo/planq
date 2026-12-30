// 사용 통계 4차 — 메뉴별 사용량 읽기(GET /api/admin/usage-stats/menus) (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «4차»)
//   닫힌 날 = menu_work_daily · 아직 안 닫힌 최근 날(오늘 포함 최대 3일) = menuWork.computeDay 로 그때 세고 저장하지 않는다(«진행 중»).
// ★ 응답에 사람 이름·user_id·제목·본문·파일명·target_id·감사 원문·근태 시각이 없다 — 메뉴 키·날짜·건수·워크스페이스 id·이름만.
// ★ 메뉴끼리 단위가 다르다(글 1개 ≠ 문서 1개) — 메뉴를 더한 합계를 내지 않는다.
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { MENU_KEYS, MENU_TRACKING_FROM } = require('../../config/usageMenus');
const { localDate, addDays } = require('./tz');
const aiWork = require('./aiWork');
const menuWork = require('./menuWork');
const { excludedMap, visitScope } = require('./report');
const { isExcludedAction, menuOfAction, prefixOf } = require('../../config/menuActions');
const { taskFlow } = require('./taskFlow');
const { splitFromDate } = require('./devices');

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const LIVE_DAYS = 3; // 밤 크론이 최근 3일을 닫는다 — 그보다 안쪽만 그때 센다
// 만든 것을 세는 메뉴 · 손댄 것을 세는 메뉴(나머지는 «—»)
const MADE_MENUS = new Set(['task', 'talk', 'calendar', 'mail', 'docs', 'info', 'files', 'bill', 'sale', 'project', 'note', 'attendance']);
const TOUCH_MENUS = new Set(['task', 'mail', 'calendar', 'docs', 'info', 'files', 'bill', 'sale', 'project', 'settings', 'other']);
const ROW_KEYS = [...MENU_KEYS, 'other'];

// 많이 연 메뉴(5차 · 2026-12-30) — 열기는 메뉴끼리 단위가 같아 몫을 낸다(만든 것·손댄 것과는 합치지 않는다).
//   고르기 all·mobile·pc = opens·opens_mobile·opens_pc. 구분 안 됨 = opens − 둘. 몫은 열기 30 미만이면, 연 사람 비율은 사람 10 미만이면 null.
const OPEN_COLS = { all: 'opens', mobile: 'opens_mobile', pc: 'opens_pc' };
const MIN_OPENS = 30;
const MIN_PEOPLE = 10;
const OPEN_SQL = Object.entries(OPEN_COLS).map(([k, c]) => `SUM(${c}) ${k}_n, COUNT(DISTINCT CASE WHEN ${c} > 0 THEN user_id END) ${k}_p`).join(', ');
const share = (n, d, min) => (d >= min ? Math.round((n / d) * 1000) / 10 : null);
function topMenus(rows, tot, splitFrom) {
  const out = { split_from: splitFrom, unknown_opens: 0, views: {} };
  const sum = Object.fromEntries(Object.keys(OPEN_COLS).map((k) => [k, rows.reduce((a, r) => a + (Number(r[`${k}_n`]) || 0), 0)]));
  out.unknown_opens = sum.all - sum.mobile - sum.pc;
  for (const k of Object.keys(OPEN_COLS)) {
    const people = Number(tot && tot[`${k}_p`]) || 0;
    out.views[k] = {
      opens: sum[k], people,
      rows: rows.map((r) => ({ menu: r.menu, opens: Number(r[`${k}_n`]) || 0, people: Number(r[`${k}_p`]) || 0 })).filter((r) => r.opens > 0)
        .sort((a, b) => b.opens - a.opens || b.people - a.people || (a.menu < b.menu ? -1 : 1))
        .map((r) => ({ ...r, share: share(r.opens, sum[k], MIN_OPENS), people_rate: share(r.people, people, MIN_PEOPLE) })),
    };
  }
  return out;
}

const blank = () => ({ made: { human: 0, ai: 0, system: 0, unsplit: 0 }, touched: { human: 0, ai: 0 }, people: 0 });
// 쓴 날 판정 = 사람 몫(만든 것 human+unsplit · 손댄 것 human) — AI·시스템만 있는 날은 «쓴 날» 이 아니다
const usedOf = (c) => c.made.human + c.made.unsplit + c.touched.human;
function grade(days) {
  if (days === null) return null;
  if (days === 0) return 'none';
  return days <= 2 ? 'tried' : 'used';
}

async function menuVolume({ days = 30, businessId = null, includeExcluded = false, onlyExcluded = false, now = new Date() } = {}) {
  const until = localDate(now, 'Asia/Seoul');
  const since = addDays(until, -(days - 1));
  const excluded = await excludedMap();
  const bizRows = await q('SELECT id, brand_name, name, timezone FROM businesses WHERE purged_at IS NULL');
  const nameOf = new Map(bizRows.map((b) => [Number(b.id), b.brand_name || b.name || null]));
  let ids = bizRows.map((b) => Number(b.id));
  if (businessId) {
    if (!nameOf.has(businessId)) return null;
    ids = [businessId];
  } else if (onlyExcluded) ids = ids.filter((id) => excluded.has(id));
  else if (!includeExcluded) ids = ids.filter((id) => !excluded.has(id));
  const init = await menuWork.initInfo();
  const out = {
    days, since, until, business: businessId ? { id: businessId, name: nameOf.get(businessId), excluded: excluded.get(businessId) || null } : null,
    menu_work_from: init ? init.from : null,
    backfilled_until: init && init.backfilledAt ? new Date(init.backfilledAt).toISOString().slice(0, 10) : null,
    menu_tracking_from: MENU_TRACKING_FROM, live_from: null, recorded_days: 0, menus: [], other_prefixes: [], workspaces: [],
    task_flow: null, top_menus: null,
  };
  if (!ids.length) return out;
  // 업무 흐름(2026-12-22) — tasks 를 그때 센다 · 건수만
  out.task_flow = await taskFlow({ ids, since, until, today: until });
  // 기록된 날 수(«기록된 N일 기준») — 기록 시작 전 날은 0 이 아니라 «기록 전»
  const recFrom = init && init.from > since ? init.from : since;
  out.recorded_days = init ? Math.max(0, Math.round((Date.parse(until) - Date.parse(recFrom)) / 86400000) + 1) : 0;

  // 닫힌 날
  const cells = []; // {date, biz, menu, measure, kind, n}
  for (const r of await q(`SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, business_id biz, menu_key menu, measure, by_kind kind, n FROM menu_work_daily
      WHERE usage_date >= :since AND usage_date <= :until AND business_id IN (:ids)`, { since, until, ids })) {
    cells.push({ date: r.d, biz: Number(r.biz), menu: r.menu, measure: r.measure, kind: r.kind, n: Number(r.n) });
  }
  // 안 닫힌 최근 날 — 시간대 묶음마다, 닫힌 워크스페이스는 빼고 그때 센다
  const onlyIds = new Set(ids);
  for (const [tz, gIds] of await aiWork.tzGroups(onlyIds)) {
    const today = localDate(now, tz);
    for (let d = addDays(today, -(LIVE_DAYS - 1)); d <= today; d = addDays(d, 1)) {
      if (d < since || d > until) continue;
      const done = new Set((await q("SELECT business_id biz FROM usage_rollup_days WHERE rollup = 'menu_work' AND usage_date = :d AND business_id IN (:ids)",
        { d, ids: gIds })).map((r) => Number(r.biz)));
      const open = gIds.filter((b) => !done.has(b));
      if (!open.length) continue;
      if (!out.live_from || d < out.live_from) out.live_from = d;
      for (const r of await menuWork.computeDay(d, tz, open, { live: true })) cells.push({ date: d, ...r });
    }
  }

  // 메뉴 묶음
  const per = new Map(ROW_KEYS.map((k) => [k, { ...blank(), dates: new Map(), bizUse: new Map(), peopleByDay: new Map() }]));
  for (const c of cells) {
    const m = per.get(c.menu) || per.get('other');
    if (c.measure === 'people') {
      m.peopleByDay.set(c.date, (m.peopleByDay.get(c.date) || 0) + c.n);
      continue;
    }
    if (c.measure === 'made' && c.kind in m.made) m.made[c.kind] += c.n;
    if (c.measure === 'touched' && c.kind in m.touched) m.touched[c.kind] += c.n;
    const day = m.dates.get(c.date) || blank();
    if (c.measure === 'made' && c.kind in day.made) day.made[c.kind] += c.n;
    if (c.measure === 'touched' && c.kind in day.touched) day.touched[c.kind] += c.n;
    m.dates.set(c.date, day);
    const human = (c.measure === 'made' && (c.kind === 'human' || c.kind === 'unsplit')) || (c.measure === 'touched' && c.kind === 'human');
    if (human) m.bizUse.set(c.biz, (m.bizUse.get(c.biz) || 0) + c.n);
  }
  // 메뉴 «열기» 날 수(처리방침 1.6 시행일 뒤에만 쌓인다) — 접속 기록이라 «실고객만» 에서 플랫폼 관리자 사람을 뺀다.
  //   위의 만든 것·손댄 것은 사람 칸이 없는 집계라 관리자가 한 일이 섞인다(화면 문구 menus.adminMixed)
  const vs = await visitScope({ excluded, includeExcluded: includeExcluded || onlyExcluded });
  const noAdmin = vs.mode === 'real' ? 'AND user_id NOT IN (:vsAd)' : '';
  const openFrom = `FROM usage_menu_daily WHERE usage_date >= :since AND usage_date <= :until AND business_id IN (:ids) AND menu_key IN (:keys) ${noAdmin}`;
  const openRepl = { since, until, ids, keys: MENU_KEYS, ...vs.repl };
  const openRows = await q(`SELECT menu_key menu, COUNT(DISTINCT usage_date) d, ${OPEN_SQL} ${openFrom} GROUP BY menu_key`, openRepl);
  const [openTot] = await q(`SELECT ${OPEN_SQL} ${openFrom}`, openRepl);
  const opened = new Map(openRows.map((r) => [r.menu, Number(r.d)]));
  out.top_menus = topMenus(openRows, openTot, await splitFromDate(now));

  for (const key of ROW_KEYS) {
    const m = per.get(key);
    const daily = [...m.dates.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, c]) => ({
      date, human: usedOf(c), ai: c.made.ai + c.touched.ai, system: c.made.system,
    }));
    const usedDays = daily.filter((d) => d.human > 0).length;
    const measurable = MADE_MENUS.has(key) || TOUCH_MENUS.has(key);
    out.menus.push({
      menu: key,
      made: MADE_MENUS.has(key) ? m.made : null,
      touched: TOUCH_MENUS.has(key) ? m.touched : null,
      used_days: measurable ? usedDays : null,
      workspaces: measurable ? m.bizUse.size : null,
      max_people: measurable ? Math.max(0, ...m.peopleByDay.values()) : null,
      opened_days: key === 'other' ? null : (opened.get(key) || 0),
      // 등급은 워크스페이스 한 곳 × 30일 창일 때만(«안 씀/써 봄/씀» 기준이 30일)
      grade: businessId && days === 30 && measurable && key !== 'other' ? grade(usedDays) : null,
      daily,
    });
  }

  // 사전 밖 접두어 — 감사 기록에 남아 있는 만큼(무료 플랜은 30일)만 · 대상 수 대략
  //   술어는 «손댄 것» 사람 몫과 같게(팀 사람 · 창 끝까지) — 다만 날을 넘어 같은 대상을 한 번만 세므로 표의 other 합보다 작거나 같다(Fable N2)
  const oth = await q(`SELECT a.action, COUNT(DISTINCT LOWER(a.target_type), a.target_id) n FROM audit_logs a
      JOIN users u ON u.id = a.user_id AND u.is_ai = 0
      JOIN business_members bm ON bm.business_id = a.business_id AND bm.user_id = a.user_id AND bm.role IN ('owner','admin','member')
      WHERE a.business_id IN (:ids) AND a.created_at >= :from AND a.created_at < :to GROUP BY a.action`,
  { ids, from: new Date(Date.parse(`${since}T00:00:00+09:00`)), to: new Date(Date.parse(`${addDays(until, 1)}T00:00:00+09:00`)) });
  const pm = new Map();
  for (const r of oth) {
    if (isExcludedAction(r.action) || menuOfAction(r.action) !== 'other') continue;
    const p = prefixOf(r.action);
    pm.set(p, (pm.get(p) || 0) + Number(r.n));
  }
  out.other_prefixes = [...pm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([prefix, n]) => ({ prefix, n }));

  // 고르기 목록 — 창 안에서 사람 몫이 있었던 워크스페이스(전체 보기일 때만)
  if (!businessId) {
    const tot = new Map();
    for (const m of per.values()) for (const [b, n] of m.bizUse) tot.set(b, (tot.get(b) || 0) + n);
    out.workspaces = [...tot.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200)
      .map(([id]) => ({ id, name: nameOf.get(id) || null, excluded: excluded.get(id) || null }));
  }
  return out;
}

module.exports = { menuVolume, MADE_MENUS, TOUCH_MENUS, grade };
