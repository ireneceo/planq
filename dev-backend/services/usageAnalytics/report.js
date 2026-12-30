// 사용 통계 — 플랫폼 관리자 화면이 읽는 숫자 (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «최종 지표 정의»).
// ★ 관리자에게는 «사용 모양» 까지 — 시각·개수·키만. 업무 제목·대화 본문·문서 제목·방 이름을 싣지 않는다.
// ★ 제외 규칙(2026-12-27 Irene · Fable 설계) — 접속은 사람 기준, 일의 양·워크스페이스 속성은 워크스페이스 기준.
//   ① 요금 면제 중(billingExemptView.exemptBusinessIds) 워크스페이스는 통째로 «제외»(기록은 한다)
//   ② 플랫폼 관리자 «사람» 의 접속 기록(usage_daily·usage_hourly·usage_menu_daily)만 뺀다 — 주인이 관리자라고 그 워크스페이스를 빼지 않는다
//      (지메이트: 주인이 Irene 이라 실제 고객 5명의 접속이 통째로 안 보였다). 만든 일(ai_work·menu_work)·흐름·단계는 ① 만.
//   내부용 워크스페이스는 «요금 면제» 로 지정해야 빠진다. 판정은 «지금» 면제·«지금» 역할로 읽을 때 한다.
// ★ 비율 분모 10 미만 → null(«—», 나라별 통계와 같은 규칙).
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { exemptBusinessIds } = require('../billingExemptView');
const { getMemberNameMap } = require('../displayName');
const { getMemberMenuLevels } = require('../../middleware/menu_permission');
const { getAdoptionStages } = require('../adoptionStages');
const { MILESTONE_KEYS, STAGE_KEYS } = require('./milestones');
const { AI_WORK_FROM, DOMAINS, KINDS, AI_KINDS } = require('./aiWork');
const { MENU_KEYS, USAGE_MENUS, MENU_TRACKING_FROM, ACTIVE_TIME_FROM } = require('../../config/usageMenus');
const { activeOf } = require('./activity');
const { localDate, addDays } = require('./tz');

const q = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const DAY = 86400000;
const MIN_DENOM = 10;
const { INVITE_EXPIRY_DAYS } = require('../inviteExpiry');
const num = (v) => Number(v) || 0;
const rate = (n, d) => (d >= MIN_DENOM ? Math.round((n / d) * 1000) / 10 : null);
const ymd = (d) => d.toISOString().slice(0, 10);
// 창의 끝 — 워크스페이스 시간대 날짜는 UTC 보다 최대 하루 앞선다(Asia/Seoul +9h). 미래 날짜 줄(시험 데이터)이 섞이지 않게 막는다.
const untilOf = (now) => ymd(new Date(now.getTime() + DAY));
// 창의 시작 — 서울 날짜 «오늘» 에서 (days−1)일 전(usage_date 는 워크스페이스 시간대 날짜 · trend 와 같은 끝). UTC 로 자르면 한국 00~09시에 하루가 밀린다.
const menuRecordedDays = (since, today) => {
  const from = since > MENU_TRACKING_FROM ? since : MENU_TRACKING_FROM;
  return Math.max(0, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1);
};
const sinceOf = (now, days) => addDays(localDate(now, 'Asia/Seoul'), -(days - 1));

/** 통째로 빼는 워크스페이스 — 요금 면제뿐. 값은 화면 꼬리표 까닭 */
async function excludedMap() {
  return new Map((await exemptBusinessIds()).map((id) => [Number(id), 'exempt']));
}

/** 접속 기록을 빼는 사람 — 플랫폼 관리자(계정 상태로 거르지 않는다) */
async function adminUserIds() {
  return (await q("SELECT id FROM users WHERE platform_role = 'platform_admin'")).map((r) => Number(r.id));
}

/**
 * 접속 기록의 보기 범위 한 벌 — where(별칭) 을 WHERE 뒤에 붙이고 repl 을 넣는다.
 *   real = 면제 아닌 곳 ∧ 관리자 아닌 사람 · all = 전부 · excluded = 면제한 곳의 모든 기록 ∪ 관리자 사람의 기록 (real 과 겹치지 않고 합이 all)
 * excluded·admins 는 검사에서만 넣는다(빈 목록 사례).
 */
async function visitScope({ includeExcluded = false, onlyExcluded = false, excluded = null, admins = null } = {}) {
  const exMap = excluded || await excludedMap();
  const adminIds = admins || await adminUserIds();
  const mode = onlyExcluded ? 'excluded' : includeExcluded ? 'all' : 'real';
  // 0 = 빈 목록 SQL 막이(id 0 인 워크스페이스·사람은 없다)
  const repl = { vsEx: [...exMap.keys(), 0], vsAd: [...adminIds, 0] };
  const adminSet = new Set(adminIds);
  const hiddenSql = (a = '') => `(${a}business_id IN (:vsEx) OR ${a}user_id IN (:vsAd))`;
  const where = (alias = '') => {
    const a = alias ? `${alias}.` : '';
    if (mode === 'all') return '';
    return mode === 'excluded' ? `AND ${hiddenSql(a)}` : `AND NOT ${hiddenSql(a)}`;
  };
  /** 줄(사람 × 워크스페이스)의 제외 까닭 — 면제가 먼저 */
  const reasonOf = (biz, uid) => exMap.get(Number(biz)) || (adminSet.has(Number(uid)) ? 'platform_admin' : null);
  return { mode, exMap, adminSet, repl, where, hiddenSql, reasonOf };
}

/** AI 비율 묶음 — rows: {domain, kind, n} */
function aiSummary(rows) {
  const byDomain = {};
  for (const d of DOMAINS) byDomain[d] = Object.fromEntries(KINDS.map((k) => [k, 0]));
  for (const r of rows) if (byDomain[r.domain] && r.kind in byDomain[r.domain]) byDomain[r.domain][r.kind] += num(r.n);
  const total = Object.fromEntries(KINDS.map((k) => [k, DOMAINS.reduce((a, d) => a + byDomain[d][k], 0)]));
  const ratioOf = (o) => {
    const ai = AI_KINDS.reduce((a, k) => a + o[k], 0);
    const denom = KINDS.reduce((a, k) => a + o[k], 0) - o.system;
    return { ai, denom, ratio: denom > 0 ? Math.round((ai / denom) * 1000) / 10 : null };
  };
  return {
    domains: DOMAINS.map((d) => ({ domain: d, counts: byDomain[d], ...ratioOf(byDomain[d]) })),
    total: { counts: total, ...ratioOf(total) },
  };
}

/** 워크스페이스 표 — 접속·멤버·단계·AI 비율 (days 창) */
async function workspaceTable({ days = 30, includeExcluded = false, onlyExcluded = false, now = new Date() } = {}) {
  const since = sinceOf(now, days);
  const since7 = sinceOf(now, 7);
  const inviteCut = new Date(now.getTime() - INVITE_EXPIRY_DAYS * DAY);
  // 표의 줄 = 면제 여부로 고른다 · 줄 안 접속 숫자와 팀원 수는 «실고객만» 에서 관리자 사람 몫을 뺀다(전체·제외한 곳만은 그대로)
  const excluded = await excludedMap();
  const vs = await visitScope({ excluded, includeExcluded: includeExcluded || onlyExcluded });
  const vr = vs.repl;
  const bizRows = await q(`SELECT id, brand_name, name, created_at, deleted_at, plan, subscription_status, owner_id FROM businesses ORDER BY created_at DESC`);
  const usage = await q(`SELECT business_id biz, COUNT(DISTINCT usage_date) active_days, SUM(visits) visits, COUNT(DISTINCT user_id) users, MAX(last_at) last_at
      FROM usage_daily WHERE usage_date >= :since AND usage_date <= :until ${vs.where()} GROUP BY business_id`, { since, until: untilOf(now), ...vr });
  const members = await q(`SELECT bm.business_id biz,
        SUM(CASE WHEN bm.user_id IS NOT NULL AND bm.user_id <> b.owner_id AND bm.role IN ('admin','member') AND (bm.joined_at IS NOT NULL OR bm.invited_at IS NULL) ${vs.mode === 'real' ? 'AND bm.user_id NOT IN (:vsAd)' : ''} THEN 1 ELSE 0 END) joined,
        SUM(CASE WHEN bm.joined_at IS NULL AND bm.invite_token IS NOT NULL AND bm.invited_at > :cut THEN 1 ELSE 0 END) invites_pending
      FROM business_members bm JOIN businesses b ON b.id = bm.business_id
      LEFT JOIN users u ON u.id = bm.user_id
     WHERE bm.removed_at IS NULL AND (u.id IS NULL OR u.is_ai = 0) GROUP BY bm.business_id`, { cut: inviteCut, ...vr });
  const active7 = await q(`SELECT ud.business_id biz, COUNT(DISTINCT ud.user_id) n FROM usage_daily ud
      JOIN business_members bm ON bm.business_id = ud.business_id AND bm.user_id = ud.user_id AND bm.removed_at IS NULL AND bm.role IN ('admin','member')
      JOIN businesses b ON b.id = ud.business_id AND bm.user_id <> b.owner_id
     WHERE ud.usage_date >= :since7 AND ud.usage_date <= :until ${vs.where('ud')} GROUP BY ud.business_id`, { since7, until: untilOf(now), ...vr });
  const stages = await q(`SELECT business_id biz, MAX(CAST(SUBSTRING(milestone_key, 7, 1) AS UNSIGNED)) stage FROM adoption_milestones
      WHERE user_id = 0 AND milestone_key LIKE 'stage\\_%\\_done' GROUP BY business_id`);
  const ai = await q(`SELECT business_id biz, by_kind kind, SUM(n) n FROM ai_work_daily WHERE usage_date >= :since AND usage_date <= :until GROUP BY business_id, by_kind`, { since, until: untilOf(now) });
  // 활동 시간 평균 = 사람 합 ÷ 사람·접속일 합 — 분모는 시행일(ACTIVE_TIME_FROM) 뒤 날만(그 전 날은 적립이 없어 평균이 묽어진다)
  const aSince = since > ACTIVE_TIME_FROM ? since : ACTIVE_TIME_FROM;
  const act = await q(`SELECT business_id biz, SUM(active_seconds) s FROM usage_hourly WHERE usage_date >= :aSince AND usage_date <= :until ${vs.where()} GROUP BY business_id`, { aSince, until: untilOf(now), ...vr });
  const pdays = await q(`SELECT business_id biz, COUNT(DISTINCT user_id, usage_date) n FROM usage_daily WHERE usage_date >= :aSince AND usage_date <= :until ${vs.where()} GROUP BY business_id`, { aSince, until: untilOf(now), ...vr });

  const idx = (rows) => new Map(rows.map((r) => [Number(r.biz), r]));
  const U = idx(usage); const M = idx(members); const A7 = idx(active7); const S = idx(stages); const ACT = idx(act); const PD = idx(pdays);
  const AI = new Map();
  for (const r of ai) {
    const b = Number(r.biz);
    if (!AI.has(b)) AI.set(b, Object.fromEntries(KINDS.map((k) => [k, 0])));
    AI.get(b)[r.kind] = num(r.n);
  }
  const rows = [];
  for (const b of bizRows) {
    const id = Number(b.id);
    const ex = excluded.get(id) || null;
    if (ex && !includeExcluded && !onlyExcluded) continue;
    if (!ex && onlyExcluded) continue;   // «제외한 곳만» 보기(2026-12-19)
    const u = U.get(id) || {}; const m = M.get(id) || {}; const k = AI.get(id);
    if (b.deleted_at && !u.last_at) continue; // 지운 곳은 창 안 접속이 있을 때만
    let aiRatio = null; let aiDenom = 0;
    if (k) {
      aiDenom = KINDS.reduce((a, x) => a + k[x], 0) - k.system;
      aiRatio = aiDenom > 0 ? Math.round((AI_KINDS.reduce((a, x) => a + k[x], 0) / aiDenom) * 1000) / 10 : null;
    }
    rows.push({
      business_id: id, name: b.brand_name || b.name || null, created_at: b.created_at, deleted: !!b.deleted_at,
      plan: b.plan, subscription_status: b.subscription_status, excluded: ex,
      active_days: num(u.active_days), visits: num(u.visits), active_people: num(u.users), last_seen_at: u.last_at || null,
      members_joined: num(m.joined), invites_pending: num(m.invites_pending), members_active_7d: num((A7.get(id) || {}).n),
      stage_done: S.get(id) ? num(S.get(id).stage) : 0,
      ai_ratio: aiRatio, ai_work_total: aiDenom,
      active_seconds: num((ACT.get(id) || {}).s), person_days: num((PD.get(id) || {}).n),
      avg_active_seconds: num((PD.get(id) || {}).n) ? Math.round(num((ACT.get(id) || {}).s) / num(PD.get(id).n)) : null,
    });
  }
  rows.sort((a, b) => (new Date(b.last_seen_at || 0) - new Date(a.last_seen_at || 0)) || (new Date(b.created_at) - new Date(a.created_at)));
  const [first] = await q("SELECT DATE_FORMAT(MIN(usage_date), '%Y-%m-%d') d FROM usage_daily WHERE usage_date >= '2020-01-01'");
  // 제외한 곳 수(지운 곳 빼고) — 화면이 «무엇을 몇 곳 뺐는지» 를 말하게
  const excludedCount = bizRows.filter((b) => !b.deleted_at && excluded.has(Number(b.id))).length;
  return { days, since, tracking_started: first && first.d ? first.d : null, active_time_from: ACTIVE_TIME_FROM, rows: rows.slice(0, 500), total: rows.length, excluded_count: excludedCount };
}

/** 워크스페이스 한 곳의 멤버별 접속·메뉴·단계·AI */
async function workspaceMembers(businessId, { days = 30, now = new Date() } = {}) {
  const biz = Number(businessId);
  const [b] = await q('SELECT id, brand_name, name, owner_id, created_at, deleted_at FROM businesses WHERE id = :biz', { biz });
  if (!b) return null;
  const since = sinceOf(now, days);
  const people = await q(`SELECT bm.user_id uid, bm.role, COALESCE(bm.joined_at, bm.created_at) joined_at, u.name account_name
      FROM business_members bm JOIN users u ON u.id = bm.user_id AND u.is_ai = 0
     WHERE bm.business_id = :biz AND bm.removed_at IS NULL AND bm.role IN ('owner','admin','member')
     ORDER BY bm.created_at ASC LIMIT 100`, { biz });
  const ids = people.map((p) => Number(p.uid));
  const admins = new Set(await adminUserIds()); // 숫자는 그대로 두고 꼬리표만 — 실고객 표와 숫자가 다른 까닭을 말한다
  const pending = await q(`SELECT COUNT(*) n FROM business_members WHERE business_id = :biz AND removed_at IS NULL AND joined_at IS NULL
      AND invite_token IS NOT NULL AND invited_at > :cut`, { biz, cut: new Date(now.getTime() - INVITE_EXPIRY_DAYS * DAY) });
  const aSince = since > ACTIVE_TIME_FROM ? since : ACTIVE_TIME_FROM;
  const [nameMap, usage, platforms, menus, ai, hours, adays] = await Promise.all([
    getMemberNameMap(biz, ids),
    ids.length ? q(`SELECT user_id uid, COUNT(DISTINCT usage_date) active_days, SUM(visits) visits, MAX(last_at) last_at
        FROM usage_daily WHERE business_id = :biz AND usage_date >= :since AND usage_date <= :until GROUP BY user_id`, { biz, since, until: untilOf(now) }) : [],
    ids.length ? q(`SELECT user_id uid, platform, COUNT(DISTINCT usage_date) d FROM usage_daily
        WHERE business_id = :biz AND usage_date >= :since AND usage_date <= :until GROUP BY user_id, platform`, { biz, since, until: untilOf(now) }) : [],
    ids.length ? q(`SELECT user_id uid, menu_key, COUNT(DISTINCT usage_date) d, SUM(opens) opens FROM usage_menu_daily
        WHERE business_id = :biz AND usage_date >= :since AND usage_date <= :until GROUP BY user_id, menu_key`, { biz, since, until: untilOf(now) }) : [],
    q(`SELECT user_id uid, domain, by_kind kind, SUM(n) n FROM ai_work_daily WHERE business_id = :biz AND usage_date >= :since AND usage_date <= :until
        GROUP BY user_id, domain, by_kind`, { biz, since, until: untilOf(now) }),
    ids.length ? q(`SELECT user_id uid, hour, SUM(active_seconds) s FROM usage_hourly WHERE business_id = :biz AND usage_date >= :aSince AND usage_date <= :until
        GROUP BY user_id, hour`, { biz, aSince, until: untilOf(now) }) : [],
    ids.length ? q(`SELECT user_id uid, COUNT(DISTINCT usage_date) d FROM usage_daily WHERE business_id = :biz AND usage_date >= :aSince AND usage_date <= :until
        GROUP BY user_id`, { biz, aSince, until: untilOf(now) }) : [],
  ]);
  const AD = new Map(adays.map((r) => [Number(r.uid), num(r.d)]));
  const U = new Map(usage.map((r) => [Number(r.uid), r]));
  const members = [];
  for (let i = 0; i < people.length; i += 5) {
    members.push(...await Promise.all(people.slice(i, i + 5).map(async (p) => {
      const uid = Number(p.uid);
      const [levels, stages] = await Promise.all([
        getMemberMenuLevels(biz, uid).catch(() => null),
        getAdoptionStages({ businessId: biz, userId: uid, role: p.role }).catch(() => null),
      ]);
      const menuRow = {};
      for (const key of MENU_KEYS) {
        const perm = USAGE_MENUS[key];
        const lv = perm && levels ? levels.menus[perm] : null;
        const m = menus.find((r) => Number(r.uid) === uid && r.menu_key === key);
        menuRow[key] = { allowed: !(perm && lv === 'none'), days: m ? num(m.d) : 0, opens: m ? num(m.opens) : 0 };
      }
      const named = nameMap.get(uid);
      const u = U.get(uid) || {};
      return {
        // 이름 = 워크스페이스 표시명, 없으면 계정 이름(applyMemberDisplayName 과 같은 규칙 — 표시명이 있으면 계정 이름은 안 나간다)
        user_id: uid, name: (named && named.name) || p.account_name || null, role: p.role, joined_at: p.joined_at, platform_admin: admins.has(uid),
        active_days: num(u.active_days), visits: num(u.visits), last_seen_at: u.last_at || null,
        platforms: platforms.filter((r) => Number(r.uid) === uid).map((r) => ({ platform: r.platform, days: num(r.d) })),
        menus: menuRow,
        did: stages ? stages.steps.map((s) => ({ key: s.key, stage: s.stage, done: s.done })) : [],
        stage_current: stages ? stages.current : null,
        ai: aiSummary(ai.filter((r) => Number(r.uid) === uid)).total,
        ...activeOf(hours.filter((r) => Number(r.uid) === uid), AD.get(uid) || 0),
      };
    })));
  }
  return {
    business_id: biz, name: b.brand_name || b.name || null, created_at: b.created_at, deleted: !!b.deleted_at, days, since,
    invites_pending: num(pending[0] && pending[0].n),
    menu_keys: MENU_KEYS, menu_tracking_from: MENU_TRACKING_FROM, menu_tracking_on: ymd(now) >= MENU_TRACKING_FROM,
    // 기간 안에서 메뉴를 기록한 날 수 — 칸 «연 날» 의 분모(시행일 직후 30일 창이 «0 = 안 씀» 으로 보이지 않게 · Fable 비차단 4단계)
    menu_recorded_days: menuRecordedDays(since, localDate(now, 'Asia/Seoul')),
    active_time_from: ACTIVE_TIME_FROM,
    members, ai: aiSummary(ai), ai_work_from: AI_WORK_FROM,
  };
}

/** 흐름(코호트) — 기간 안에 만들어진 워크스페이스 · N일 안 도달률 · 걸린 날 중앙값 */
async function funnel({ from, to, now = new Date() }) {
  const excluded = await excludedMap();
  const cohort = (await q(`SELECT id, created_at, deleted_at FROM businesses WHERE created_at >= :from AND created_at < :to`,
    { from: new Date(`${from}T00:00:00Z`), to: new Date(new Date(`${to}T00:00:00Z`).getTime() + DAY) }))
    .filter((b) => !excluded.has(Number(b.id)));
  const excludedCount = (await q('SELECT id FROM businesses WHERE created_at >= :from AND created_at < :to',
    { from: new Date(`${from}T00:00:00Z`), to: new Date(new Date(`${to}T00:00:00Z`).getTime() + DAY) }))
    .filter((b) => excluded.has(Number(b.id))).length;
  const ids = cohort.map((b) => Number(b.id));
  const ms = ids.length ? await q(`SELECT business_id biz, milestone_key k, reached_at at, source FROM adoption_milestones
      WHERE user_id = 0 AND business_id IN (:ids)`, { ids }) : [];
  const paid = ids.length ? await q(`SELECT business_id biz, MIN(COALESCE(paid_at, created_at)) at FROM payments
      WHERE status = 'paid' AND kind = 'plan' AND is_revenue = 1 AND business_id IN (:ids) GROUP BY business_id`, { ids }) : [];
  const byKey = new Map();
  for (const r of ms) {
    if (!byKey.has(r.k)) byKey.set(r.k, new Map());
    byKey.get(r.k).set(Number(r.biz), { at: new Date(r.at), source: r.source });
  }
  byKey.set('paid', new Map(paid.map((r) => [Number(r.biz), { at: new Date(r.at), source: 'observed' }])));
  const created = new Map(cohort.map((b) => [Number(b.id), new Date(b.created_at)]));
  // 단계 완료(stage_*)는 처음 채운 날(milestones_init) 전에 만든 곳의 도달 시각을 모른다(backfill = «처음 본 날»).
  //   그런 곳을 N일 창에 넣으면 이미 한 곳도 «N일 안 못 함» 으로 잡혀 거짓 0% 가 된다(Fable 완료 검증 차단 3).
  //   → 단계 줄의 창 분모·분자는 init 이후 만든 곳만. 지금까지 도달(reached_total)에는 전부 넣는다.
  const [initRow] = await q("SELECT done_at FROM usage_rollup_days WHERE rollup = 'milestones_init' AND business_id = 0 LIMIT 1");
  const initAt = initRow ? new Date(initRow.done_at) : now;
  const timed = new Set(STAGE_KEYS);
  const windows = [7, 14, 30];
  const steps = [...MILESTONE_KEYS, 'paid'].map((key) => {
    const hit = byKey.get(key) || new Map();
    const pool = timed.has(key) ? ids.filter((id) => created.get(id) >= initAt) : ids;
    const w = {};
    for (const N of windows) {
      const mature = pool.filter((id) => now.getTime() - created.get(id).getTime() >= N * DAY);
      const reached = mature.filter((id) => {
        const h = hit.get(id);
        return h && h.at.getTime() - created.get(id).getTime() <= N * DAY;
      }).length;
      w[`d${N}`] = { denom: mature.length, reached, rate: rate(reached, mature.length) };
    }
    // 걸린 날 — 도달한 곳 중 시각을 관측한(observed) 줄만. 되메운(backfill) 시각은 도달 수에만 넣는다(Fable 차단 9).
    const lags = ids.filter((id) => hit.get(id) && hit.get(id).source === 'observed')
      .map((id) => Math.max(0, (hit.get(id).at.getTime() - created.get(id).getTime()) / DAY)).sort((a, b) => a - b);
    const median = lags.length ? (lags.length % 2 ? lags[(lags.length - 1) / 2] : (lags[lags.length / 2 - 1] + lags[lags.length / 2]) / 2) : null;
    return { key, timed_from: timed.has(key) ? ymd(initAt) : null, reached_total: ids.filter((id) => hit.has(id)).length, ...w,
      median_days: median === null ? null : Math.round(median * 10) / 10, median_n: lags.length };
  });
  return { from, to, cohort: ids.length, deleted: cohort.filter((b) => b.deleted_at).length, excluded: excludedCount, windows, steps };
}

/** AI 탭 — 영역별 건수 비율 ‖ 비용(장부, UTC) */
async function aiOverview({ days = 30, now = new Date() } = {}) {
  const since = sinceOf(now, days);
  const excluded = await excludedMap();
  const ex = [...excluded.keys()];
  const rows = await q(`SELECT domain, by_kind kind, SUM(n) n FROM ai_work_daily WHERE usage_date >= :since AND usage_date <= :until
      ${ex.length ? 'AND business_id NOT IN (:ex)' : ''} GROUP BY domain, by_kind`, { since, ex, until: untilOf(now) });
  const daily = await q(`SELECT DATE_FORMAT(usage_date, '%Y-%m-%d') d, by_kind kind, SUM(n) n FROM ai_work_daily WHERE usage_date >= :since AND usage_date <= :until
      ${ex.length ? 'AND business_id NOT IN (:ex)' : ''} GROUP BY usage_date, by_kind ORDER BY usage_date`, { since, ex, until: untilOf(now) });
  const cost = await q(`SELECT purpose, ROUND(SUM(cost_usd), 4) cost_usd, SUM(calls) calls FROM ai_usage_daily WHERE usage_date >= :since AND usage_date <= :until
      ${ex.length ? 'AND business_id NOT IN (:ex)' : ''} GROUP BY purpose`, { since, ex, until: untilOf(now) });
  const { domainOfPurpose } = require('./usageDomains');
  const costByDomain = {};
  for (const r of cost) {
    const d = domainOfPurpose(r.purpose);
    if (!costByDomain[d]) costByDomain[d] = { domain: d, cost_usd: 0, calls: 0 };
    costByDomain[d].cost_usd = Math.round((costByDomain[d].cost_usd + Number(r.cost_usd || 0)) * 10000) / 10000;
    costByDomain[d].calls += num(r.calls);
  }
  const days_ = {};
  for (const r of daily) {
    if (!days_[r.d]) days_[r.d] = Object.fromEntries(KINDS.map((k) => [k, 0]));
    days_[r.d][r.kind] = num(r.n);
  }
  return {
    days, since, ai_work_from: AI_WORK_FROM, ...aiSummary(rows),
    daily: Object.entries(days_).map(([date, counts]) => ({ date, counts })),
    cost: Object.values(costByDomain).sort((a, b) => b.cost_usd - a.cost_usd),
  };
}

module.exports = { menuRecordedDays, workspaceTable, workspaceMembers, funnel, aiOverview, aiSummary, rate, excludedMap, adminUserIds, visitScope };
