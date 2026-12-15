// 근태 통계 «한 벌의 하루 사실» — 요약(사람·날짜·주·월별)·기록부·월 통계(/stats)·날짜별 드로어(/stats/daily)가 모두 여기서 더한다
// (2026-12-15 Irene «필터 제대로 넣고, 월별 일별, 전체 시간 등. 일반적인 출퇴근 기록기에 있는 거 다» · Fable 설계 DESIGN-READY
//  · 정의 정본 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §12).
//
// ★ 수식 두 벌 금지 — 하루 사실(사람×날짜)은 dayFacts 한 곳에서만 만든다. 기준 초과는 attendanceDaily.basisFor·overtimeOf,
//   지각·조퇴·미출근은 attendancePunctuality.judgeDays, 사무실 밖은 attendanceOffice.statsOf 를 그대로 부른다.
// ★ 반올림은 합친 뒤 한 번 — 여기서는 초로만 더한다(화면·CSV 가 표시할 때 한 번).
// ★ 휴가 사용은 날짜별 배분 — 기간에 걸친 휴가의 days_charged 를 [from,to] 안 차감일 비율로만 센다(옛 /stats 는 걸친 달 양쪽에 통째로 넣었다).
//   차감일 = 종일 휴가는 근무 달력(근무 요일 ∧ 휴일 아님, leaveTransition.countLeaveWorkdays 와 같은 달력)의 날 · 반차·시간 휴가는 시작일 하루.
//   한 휴가의 조각 합 = days_charged.
// ★ 주 = 월~일(워크스페이스 날짜). «52시간 이상인 주» 는 기간과 겹친 주를 온전한 주로 본다(주 근무 = 찍힌 근무 합, 안 찍은 휴게 간주 미적용).
//   참고 숫자다 — 법정 연장근로 판단이 아니다(화면 안내문 그대로).
const { Op } = require('sequelize');
const { AttendanceDay, AttendanceEvent, BusinessMember, LeaveRequest, User, Department, Team } = require('../models');
const PU = require('./attendancePunctuality');
const AD = require('./attendanceDaily');
const OFFICE = require('./attendanceOffice');
const { ymd, addDaysStr, startOfDayInTz } = require('../utils/datetime');

const WEEK_REF_HOURS = 52;
const MAX_REPORT_DAYS = 366;
const STATUSES = ['late', 'early', 'no_show', 'leave', 'overtime', 'off_work', 'auto_closed', 'outside', 'working'];

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const dowOf = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
/** 그 날짜가 든 주의 월요일 */
const mondayOf = (d) => addDaysStr(d, -((dowOf(d) + 6) % 7));
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000) + 1;

/** 이 사람·이 날이 상태 필터에 맞나 — 기록부·사람별 요약이 같이 쓴다. */
function factMatches(f, status) {
  const p = f.punct;
  const issue = p && p.applicable && !p.excused;
  switch (status) {
    case 'late': return !!(issue && p.in_status === 'late');
    case 'early': return !!(issue && p.out_status === 'early');
    case 'no_show': return !!(issue && p.in_status === 'no_show');
    case 'leave': return f.leave_paid + f.leave_unpaid > 0 || f.leave_units.length > 0;
    case 'overtime': return Math.round(f.overtime_sec / 60) > 0;
    case 'off_work': return f.basis_kind === 'off' && f.work_sec > 0;
    case 'auto_closed': return f.auto_closed;
    case 'outside': return f.place === 'outside';
    case 'working': return f.open;
    default: return true;
  }
}

/**
 * 사람 목록(이름·부서·팀·출퇴근 여부·나간 멤버) — 내보낸 멤버도 기록이 있으면 «(나간 멤버)» 로 나온다.
 *   고객·AI(role client 등)는 빠진다.
 */
async function loadPeople(businessId, userIds) {
  const where = { business_id: businessId, role: { [Op.in]: ['owner', 'admin', 'member'] }, user_id: { [Op.ne]: null } };
  if (userIds) where.user_id = { [Op.in]: userIds.length ? userIds : [0] };
  const rows = await BusinessMember.unscoped().findAll({
    where,
    attributes: ['user_id', 'name', 'department_id', 'team_id', 'attendance_tracked', 'removed_at'],
    include: [{ model: User, as: 'user', attributes: ['name'], required: false }],
  });
  // 이름 = 워크스페이스 표시명(business_members.name) · 없으면 계정 이름(services/displayName 과 같은 규칙)
  return new Map(rows.map((r) => [r.user_id, {
    user_id: r.user_id,
    name: r.name || r.user?.name || `#${r.user_id}`,
    department_id: r.department_id || null,
    team_id: r.team_id || null,
    tracked: r.attendance_tracked !== false,
    removed: !!r.removed_at,
  }]));
}

/** 부서·팀 고르기 목록 — 이 워크스페이스 것만. */
async function loadOrg(businessId) {
  const [deps, teams] = await Promise.all([
    Department.findAll({ where: { business_id: businessId }, attributes: ['id', 'name', 'name_en'], order: [['name', 'ASC']] }),
    Team.findAll({ where: { business_id: businessId }, attributes: ['id', 'name', 'name_en', 'department_id'], order: [['name', 'ASC']] }),
  ]);
  return deps.map((d) => ({
    id: d.id, name: d.name, name_en: d.name_en || null,
    teams: teams.filter((t) => t.department_id === d.id).map((t) => ({ id: t.id, name: t.name, name_en: t.name_en || null })),
  }));
}

/** 휴가 → 날짜별 조각. 반환 Map<`${uid}|${date}`, {paid, unpaid, units:[{unit, half_kind, hours, leave_type_id}]}> (범위 안 날짜만). */
async function leaveShares({ businessId, uids, from, to }) {
  const out = new Map();
  if (!uids.length) return out;
  const leaves = await LeaveRequest.findAll({
    where: { business_id: businessId, user_id: { [Op.in]: uids }, status: 'approved', start_date: { [Op.lte]: to }, end_date: { [Op.gte]: from } },
    attributes: ['user_id', 'unit', 'half_kind', 'hours', 'start_date', 'end_date', 'leave_type', 'leave_type_id', 'days_charged'],
  });
  if (!leaves.length) return out;
  const spanFrom = leaves.map((l) => ymd(l.start_date)).sort()[0];
  const spanTo = leaves.map((l) => ymd(l.end_date)).sort().pop();
  const { getWorkCalendar, isWorkday } = require('./workspaceHolidays');
  const cal = await getWorkCalendar(businessId, spanFrom, spanTo);
  for (const l of leaves) {
    const s = ymd(l.start_date); const e = ymd(l.end_date);
    let dates;
    if (l.unit === 'full_day') {
      dates = [];
      for (let d = s; d <= e; d = addDaysStr(d, 1)) if (isWorkday(d, cal)) dates.push(d);
      if (!dates.length) dates = [s];   // 근무일이 하나도 없으면(쉬는 날 휴가) 시작일에 몰아 둔다 — 조각 합 = days_charged 보존
    } else dates = [s];
    const charged = Number(l.days_charged || 0);
    const share = charged / dates.length;
    for (let d = s; d <= e; d = addDaysStr(d, 1)) {
      if (d < from || d > to) continue;
      const key = `${l.user_id}|${d}`;
      const cur = out.get(key) || { paid: 0, unpaid: 0, units: [] };
      if (dates.includes(d)) cur[l.leave_type === 'paid' ? 'paid' : 'unpaid'] += share;
      cur.units.push({ unit: l.unit, half_kind: l.half_kind || null, hours: l.hours === null || l.hours === undefined ? null : Number(l.hours), leave_type_id: l.leave_type_id || null, pay: l.leave_type === 'paid' ? 'paid' : 'unpaid' });
      out.set(key, cur);
    }
  }
  return out;
}

/**
 * 하루 사실 — 사람×날짜. 기록이 있는 날 + (기록 없이) 미출근·인정 판정이 있는 날 + 승인 휴가 날만(빈 달력 칸을 만들지 않는다).
 *   호출부가 권한·business_id 를 확인한 뒤 부른다. userIds null = 이 워크스페이스 직원 전원(내보낸 멤버 포함).
 *   반환 { facts[], people Map, judge(pj), tz }
 */
async function dayFacts({ businessId, userIds = null, from, to, tz }) {
  const people = await loadPeople(businessId, userIds);
  // 멤버 행이 없는데 이 워크스페이스 근태 기록이 있는 사람(지운 멤버 행 등)도 빠뜨리지 않는다 — 옛 /stats 처럼 기록이 있으면 나온다
  const orphanWhere = { business_id: businessId, work_date: { [Op.between]: [from, to] } };
  if (userIds) orphanWhere.user_id = { [Op.in]: userIds.length ? userIds : [0] };
  const recUids = (await AttendanceDay.findAll({ where: orphanWhere, attributes: ['user_id'], group: ['user_id'], raw: true })).map((r) => r.user_id);
  const orphans = recUids.filter((u) => !people.has(u));
  if (orphans.length) {
    const users = await User.findAll({ where: { id: { [Op.in]: orphans } }, attributes: ['id', 'name'] });
    const nm = new Map(users.map((u) => [u.id, u.name]));
    for (const u of orphans) people.set(u, { user_id: u, name: nm.get(u) || `#${u}`, department_id: null, team_id: null, tracked: true, removed: true });
  }
  const uids = userIds ? userIds.filter((u) => people.has(u)) : [...people.keys()];
  const dayWhere = { business_id: businessId, work_date: { [Op.between]: [from, to] }, user_id: { [Op.in]: uids.length ? uids : [0] } };
  const [days, pj, leaves] = await Promise.all([
    AttendanceDay.findAll({
      where: dayWhere,
      attributes: ['id', 'user_id', 'work_date', 'clock_in_at', 'clock_out_at', 'work_total_sec', 'break_total_sec', 'auto_closed', 'close_confirmed_at', 'place', 'place_reason', 'place_reason_due'],
      order: [['work_date', 'ASC'], ['id', 'ASC']],
    }),
    PU.judgeDays({ businessId, userIds: uids.length ? uids : [0], from, to }),
    leaveShares({ businessId, uids, from, to }),
  ]);
  const basisOf = await AD.loadBasis({ businessId, userIds: uids, from, to });
  const skipEarly = basisOf.settings.early === 'skip';
  const ids = days.map((d) => d.id);
  const evs = ids.length ? await AttendanceEvent.findAll({
    // 스코프: attendance_day_id 는 위에서 business_id 로 고른 하루들이다.
    //   시작 전 근무 제외(§13)를 쓸 때만 휴게 이벤트도 읽는다 — 아래 필터는 kind 로 걸러 쓰므로 영향 없음.
    where: { attendance_day_id: { [Op.in]: ids }, superseded_at: null, kind: { [Op.in]: skipEarly ? ['clock_in', 'clock_out', 'break_start', 'break_end'] : ['clock_in', 'clock_out'] } },
    attributes: ['attendance_day_id', 'kind', 'at', 'source'],
    order: [['at', 'ASC'], ['id', 'ASC']],
  }) : [];
  const evByDay = new Map();
  for (const e of evs) { if (!evByDay.has(e.attendance_day_id)) evByDay.set(e.attendance_day_id, []); evByDay.get(e.attendance_day_id).push(e); }
  const isMid = (e) => e.source === 'auto_midnight';
  const t = (at) => new Date(at).getTime();

  const facts = []; const seen = new Set();
  const baseFact = (uid, date) => {
    const basis = basisOf(uid, date);
    const lv = leaves.get(`${uid}|${date}`) || { paid: 0, unpaid: 0, units: [] };
    return {
      user_id: uid, work_date: date, has_record: false, counts_as_workday: false,
      clock_in: null, clock_in_continued: false, clock_out: null, clock_out_next_day: false, clock_out_continued: false, open: false,
      in_min: null, out_min: null, work_sec: 0, break_sec: 0,
      basis_kind: basis.kind, basis_sec: basis.basis_sec, deemed_break_sec: basis.deemed_break_sec, unpunched_break_sec: 0,
      sched_start: basis.sched_start, sched_end: basis.sched_end, overtime_sec: 0, auto_closed: false,
      basis_backcast: !!basis.backcast, early_skipped_sec: 0,
      place: null, place_reason: null, place_reason_due: false,
      punct: pj.results.get(`${uid}|${date}`) || null,
      leave_paid: lv.paid, leave_unpaid: lv.unpaid, leave_units: lv.units,
      _basis: basis,
    };
  };
  for (const d of days) {
    const date = ymd(d.work_date);
    const f = baseFact(d.user_id, date);
    const dayEvs = evByDay.get(d.id) || [];
    const ins = dayEvs.filter((e) => e.kind === 'clock_in');
    const hasMidIn = ins.some(isMid);
    const onlyMidIn = ins.length > 0 && ins.every(isMid);
    const midOut = dayEvs.filter((e) => e.kind === 'clock_out' && isMid(e)).map((e) => t(e.at));
    const midIn = ins.filter(isMid).map((e) => t(e.at));
    const wIn = d.clock_in_at ? PU.wallOf(d.clock_in_at, tz) : null;
    const wOut = d.clock_out_at ? PU.wallOf(d.clock_out_at, tz) : null;
    const outIsMid = !!(d.clock_out_at && midOut.includes(t(d.clock_out_at)));
    // 평균 출근 표본 — 자정 이어받기가 있는 날은 첫 «사람의» 출근, 없으면 출근 시각(옛 /stats 그대로)
    const firstRealIn = hasMidIn ? (ins.find((e) => !isMid(e))?.at || null) : d.clock_in_at;
    const work = Number(d.work_total_sec || 0); const brk = Number(d.break_total_sec || 0);
    let earlySec = 0;
    if (skipEarly && f._basis.sched_start && f._basis.kind !== 'off') {
      const [hh, mm] = f._basis.sched_start.split(':').map(Number);
      earlySec = AD.earlyWorkSec(dayEvs, startOfDayInTz(date, tz).getTime() + (hh * 60 + mm) * 60000);
    }
    const ot = AD.overtimeOf(work, brk, f._basis, { earlySec, skipEarly });
    Object.assign(f, {
      day_id: d.id, has_record: true, counts_as_workday: !onlyMidIn,
      clock_in: wIn ? hhmm(wIn.min) : null,
      clock_in_continued: !!(d.clock_in_at && midIn.includes(t(d.clock_in_at))),
      clock_out: wOut ? hhmm(wOut.min) : null,
      clock_out_next_day: !!(wOut && wOut.date > date),
      clock_out_continued: outIsMid,
      open: !d.clock_out_at,
      in_min: firstRealIn ? PU.wallOf(firstRealIn, tz).min : null,
      out_min: d.clock_out_at && !outIsMid ? wOut.min : null,
      work_sec: work, break_sec: brk,
      unpunched_break_sec: ot.unpunched_break_sec, overtime_sec: ot.overtime_sec, early_skipped_sec: ot.early_skipped_sec,
      auto_closed: !!(d.auto_closed && !d.close_confirmed_at),
      place: d.place || null, place_reason: d.place_reason || null, place_reason_due: !!d.place_reason_due,
    });
    facts.push(f); seen.add(`${d.user_id}|${date}`);
  }
  // 기록 없는 날 — 미출근·인정(판정 결과에 문제가 있는 날)과 휴가 날만
  const extra = new Set();
  for (const [key, p] of pj.results) if (p && PU.hasIssue(p) && !seen.has(key)) extra.add(key);
  for (const key of leaves.keys()) if (!seen.has(key)) extra.add(key);
  for (const key of extra) {
    const [uid, date] = [Number(key.split('|')[0]), key.split('|')[1]];
    if (!people.has(uid)) continue;
    facts.push(baseFact(uid, date));
  }
  for (const f of facts) delete f._basis;
  facts.sort((a, b) => (a.work_date === b.work_date ? a.user_id - b.user_id : a.work_date < b.work_date ? -1 : 1));
  return { facts, people, judge: pj, uids, settings: basisOf.settings };
}

/** 사람별 주 근무 합(온전한 주) — Map<uid, Map<monday, sec>>. 기간 밖 날짜도 읽지만 다른 숫자에는 넣지 않는다. */
async function weekSums({ businessId, uids, from, to }) {
  const wFrom = mondayOf(from); const wTo = addDaysStr(mondayOf(to), 6);
  const out = new Map();
  if (!uids.length) return out;
  const rows = await AttendanceDay.findAll({
    where: { business_id: businessId, user_id: { [Op.in]: uids }, work_date: { [Op.between]: [wFrom, wTo] } },
    attributes: ['user_id', 'work_date', 'work_total_sec'],
  });
  for (const r of rows) {
    const m = mondayOf(ymd(r.work_date));
    if (!out.has(r.user_id)) out.set(r.user_id, new Map());
    const w = out.get(r.user_id);
    w.set(m, (w.get(m) || 0) + Number(r.work_total_sec || 0));
  }
  return out;
}

const avgHhmm = (arr) => (arr.length ? hhmm(Math.round(arr.reduce((s, v) => s + v, 0) / arr.length)) : null);

function emptyAcc() {
  return {
    work_days: 0, work_sec: 0, break_sec: 0, overtime_sec: 0, overtime_days: 0, off_work_days: 0, off_work_sec: 0,
    auto_closed_count: 0, leave_used_paid: 0, leave_used_unpaid: 0, in_minutes: [], out_minutes: [],
    late_count: 0, early_count: 0, no_show_count: 0, excused_count: 0, people: new Set(), anyPunct: false,
  };
}
function addFact(a, f) {
  if (f.counts_as_workday) { a.work_days += 1; a.people.add(f.user_id); }
  a.work_sec += f.work_sec; a.break_sec += f.break_sec; a.overtime_sec += f.overtime_sec;
  if (Math.round(f.overtime_sec / 60) > 0) a.overtime_days += 1;
  if (f.basis_kind === 'off' && f.work_sec > 0) { a.off_work_days += 1; a.off_work_sec += f.work_sec; }
  if (f.auto_closed) a.auto_closed_count += 1;
  a.leave_used_paid += f.leave_paid; a.leave_used_unpaid += f.leave_unpaid;
  if (f.in_min !== null) a.in_minutes.push(f.in_min);
  if (f.out_min !== null) a.out_minutes.push(f.out_min);
  const p = f.punct;
  if (p) a.anyPunct = true;
  if (p && PU.hasIssue(p)) {
    if (p.excused) a.excused_count += 1;
    else {
      if (p.in_status === 'late') a.late_count += 1;
      if (p.in_status === 'no_show') a.no_show_count += 1;
      if (p.out_status === 'early') a.early_count += 1;
    }
  }
}
const r2 = (n) => Math.round(n * 100) / 100;
function finishAcc(a, hasFixed) {
  return {
    people: a.people.size,
    work_days: a.work_days, work_sec: a.work_sec, break_sec: a.break_sec,
    avg_work_sec: a.work_days ? Math.round(a.work_sec / a.work_days) : null,
    overtime_sec: a.overtime_sec, overtime_days: a.overtime_days,
    off_work_days: a.off_work_days, off_work_sec: a.off_work_sec,
    auto_closed_count: a.auto_closed_count,
    leave_used_paid: r2(a.leave_used_paid), leave_used_unpaid: r2(a.leave_used_unpaid),
    avg_clock_in: avgHhmm(a.in_minutes), avg_clock_out: avgHhmm(a.out_minutes),
    late_count: hasFixed ? a.late_count : null, early_count: hasFixed ? a.early_count : null,
    no_show_count: hasFixed ? a.no_show_count : null, excused_count: hasFixed ? a.excused_count : null,
  };
}

/**
 * 묶기 — 순수 함수(DB 없음). group = user | day | week | month.
 *   ctx: { people Map, judge(pj), from, to, weeks(Map<uid,Map<monday,sec>>) }
 *   반환 { rows, totals } — totals 는 facts 전체(필터 뒤) 합.
 */
function aggregate(facts, group, ctx) {
  // 고정 근무 판정이 하나라도 있으면 지각·조퇴·미출근 칸을 숫자로, 없으면 null(유연 — 화면이 «–»)
  const hasFixed = [...(ctx.judge?.results?.values() || [])].some((p) => p);
  const tot = emptyAcc();
  for (const f of facts) addFact(tot, f);
  const totals = finishAcc(tot, hasFixed);
  totals.overtime_people = new Set(facts.filter((f) => Math.round(f.overtime_sec / 60) > 0).map((f) => f.user_id)).size;
  totals.week_ref_hours = WEEK_REF_HOURS;

  const keyOf = group === 'day' ? (f) => f.work_date
    : group === 'week' ? (f) => mondayOf(f.work_date)
      : group === 'month' ? (f) => f.work_date.slice(0, 7)
        : (f) => f.user_id;
  const acc = new Map();
  for (const f of facts) {
    const k = keyOf(f);
    if (!acc.has(k)) acc.set(k, emptyAcc());
    addFact(acc.get(k), f);
  }
  let rows;
  if (group === 'user') {
    // 판정 결과만 있는 사람(고정 근무·기록 0·미출근 없음)도 표에 나온다 — 옛 /stats 그대로
    for (const [key, p] of ctx.judge?.results || []) {
      const uid = Number(key.split('|')[0]);
      if (p && !acc.has(uid) && ctx.people.has(uid)) acc.set(uid, emptyAcc());
    }
    rows = [...acc.entries()].map(([uid, a]) => {
      const person = ctx.people.get(uid) || { name: `#${uid}`, department_id: null, team_id: null, tracked: true, removed: false };
      const ps = PU.statsOf(ctx.judge?.results || new Map(), uid, ctx.from, ctx.to);
      const mine = facts.filter((f) => f.user_id === uid && f.has_record);
      const weeks = ctx.weeks?.get(uid) || new Map();
      let weekHits = 0;
      for (let m = mondayOf(ctx.from); m <= ctx.to; m = addDaysStr(m, 7)) if ((weeks.get(m) || 0) >= WEEK_REF_HOURS * 3600) weekHits += 1;
      const base = finishAcc(a, true);
      return {
        user_id: uid, name: person.name, department_id: person.department_id, team_id: person.team_id,
        tracked: person.tracked, removed: person.removed,
        ...base,
        ...ps,   // 지각·조퇴·미출근·인정은 statsOf 정본(유연이면 null)
        late_rate: ps.applicable_days ? Math.round((ps.late_count / ps.applicable_days) * 100) : null,
        weeks_over_ref: weekHits,
        ...OFFICE.statsOf(mine, uid),
      };
    });
  } else {
    rows = [...acc.entries()].map(([k, a]) => {
      const periodFrom = group === 'day' ? k : group === 'week' ? k : `${k}-01`;
      const periodTo = group === 'day' ? k : group === 'week' ? addDaysStr(k, 6)
        : ymd(new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0)));
      const row = { key: k, from: periodFrom < ctx.from ? ctx.from : periodFrom, to: periodTo > ctx.to ? ctx.to : periodTo, ...finishAcc(a, hasFixed) };
      if (group === 'week' && ctx.singleUser) {
        const w = ctx.weeks?.get(ctx.singleUser)?.get(k) || 0;
        row.week_work_sec = w; row.week_over_ref = w >= WEEK_REF_HOURS * 3600;
      }
      return row;
    });
  }
  return { rows, totals };
}

/** 달력에 있는 날짜인가 — 2026-02-31 처럼 형식만 맞는 값은 거절(Date 가 다음 달로 넘겨 받아 준다) */
function isRealDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

module.exports = {
  isRealDate,
  WEEK_REF_HOURS, MAX_REPORT_DAYS, STATUSES, mondayOf, daysBetween, factMatches,
  loadPeople, loadOrg, leaveShares, dayFacts, weekSums, aggregate,
};
