// 근태 «기준 초과» 한 곳 + 한 사람의 한 달 날짜별 행 (2026-12-15 운영 피드백 #477 · #479)
//
// 고객 요청: 직원 한 명의 한 달을 날짜별로 — 퇴근 시각 · 그날 기준 초과(연장) 시간 · 월 합계.
// ★ 월 통계(/api/attendance/stats)와 날짜별이 **같은 함수**(basisFor → overtimeOf)를 쓴다 — 날짜별 합 = 월 표의 «기준 초과».
// ★ 기준(2026-12-15 #479 «근무 일정에 10시간을 정했는데 8시간 기준으로 나온다» · Fable calc 설계 DESIGN-READY):
//   ① 고정 근무 + (일정상 쉬는 요일 · 공휴일 · 종일 휴가) → off: 기준 0, 그날 근무 전부가 기준 초과
//   ② 고정 근무일 → schedule: 기준 = 예정 구간 길이 S − 휴게 D − 시간 휴가
//        예정 구간 = 그 요일 [시작, 끝] (오전 반차 [반차 경계, 끝] · 오후 반차 [시작, 반차 경계] — 지각 판정과 같은 halfBoundary)
//        D = 설정 휴게(break_min, 없으면 자동: 일정 9h↑ 60 · 4h30↑ 30 · 그 밖 0) — 반차면 min(설정, 자동(S)), 아니면 min(설정, S)
//   ③ 유연 + 종일 휴가 → off
//   ④ 유연(일정 없음 포함) → member: 기준 = 멤버 «하루 근무시간»(기본 8) × (반차면 0.5) − 시간 휴가
//   수식: 안 찍은 휴게 = max(0, D − 찍은 휴게) · 기준 초과 = max(0, 근무 − 안 찍은 휴게 − 기준)
//     (휴게를 안 찍는 사람도 일정의 휴게만큼 쉰 것으로 본다 — 09–20 일정·휴게 미기록이면 0, 21시까지면 1시간)
//   이력: 일정은 effective_from 기준(services/attendanceSchedule.resolveFrom) — 시작 전 날짜는 그때 기준.
//   참고치다(법정 연장근로 아님 — 화면 안내문 그대로). 수식을 바꾸면 Fable calc 대상.
// 자정 분할(auto_midnight): 00:00 출근·24:00 퇴근은 사람이 찍은 시각이 아니라 날짜 경계 — 그 칸은 «이어짐» 으로 표시한다
//   (월 통계 평균 출퇴근 표본에서 빼는 것과 같은 판정). 근무·휴게 초는 그대로(분할은 합을 보존한다).
const { Op } = require('sequelize');
const { AttendanceDay, AttendanceEvent, BusinessMember } = require('../models');
const PU = require('./attendancePunctuality');
const S = require('./attendanceSchedule');
const { ymd } = require('../utils/datetime');

/**
 * 그날 기준 — 순수 함수(검산 사례를 DB 없이 돌릴 수 있게).
 *   ctx: { date, resolved(resolveFrom 결과), dailyHours, holiday, leave{full,half,hoursMin} }
 *   반환 { kind:'schedule'|'member'|'off', basis_sec, deemed_break_sec, sched_start, sched_end }
 */
function basisFor(ctx) {
  const lv = ctx.leave || { full: false, half: null, hoursMin: 0 };
  const leaveSec = Math.max(0, Number(lv.hoursMin || 0)) * 60;
  const off = { kind: 'off', basis_sec: 0, deemed_break_sec: 0, sched_start: null, sched_end: null };
  const r = ctx.resolved;
  if (r && r.mode === 'fixed' && r.row && r.row.hours) {
    const h = r.row.hours[PU.dowOf(ctx.date)];
    if (!h || ctx.holiday || lv.full) return off;
    let start = h[0]; let end = h[1];
    if (lv.half === 'am') start = PU.halfBoundary(r.row, h);
    if (lv.half === 'pm') end = PU.halfBoundary(r.row, h);
    const sMin = Math.max(0, end - start);
    const setBreak = r.row.break_min === null || r.row.break_min === undefined ? S.autoBreakMin(h[1] - h[0]) : Number(r.row.break_min);
    const dMin = lv.half ? Math.min(setBreak, S.autoBreakMin(sMin)) : Math.min(setBreak, sMin);
    return {
      kind: 'schedule',
      basis_sec: Math.max(0, (sMin - dMin) * 60 - leaveSec),
      deemed_break_sec: dMin * 60,
      sched_start: PU.hhmm(start), sched_end: PU.hhmm(end),
    };
  }
  if (lv.full) return off;
  const hours = Number(ctx.dailyHours) || 8;
  return {
    kind: 'member',
    basis_sec: Math.max(0, Math.round(hours * 3600 * (lv.half ? 0.5 : 1)) - leaveSec),
    deemed_break_sec: 0, sched_start: null, sched_end: null,
  };
}

/** 그날 기준 초과 — 월 통계와 날짜별이 같이 쓴다. 반환 { overtime_sec, unpunched_break_sec }. */
function overtimeOf(workSec, breakSec, basis) {
  const unpunched = Math.max(0, Number(basis.deemed_break_sec || 0) - Number(breakSec || 0));
  return {
    unpunched_break_sec: unpunched,
    overtime_sec: Math.max(0, Number(workSec || 0) - unpunched - Number(basis.basis_sec || 0)),
  };
}

/**
 * 여러 사람 × 기간의 기준 문맥을 한 번에 읽는다(요청당 일정 1회 · 휴가·공휴일 1회).
 *   반환 (userId, date) => basisFor 결과
 */
async function loadBasis({ businessId, userIds, from, to }) {
  const [rows, members, offCtx] = await Promise.all([
    S.loadAll(businessId),
    BusinessMember.unscoped().findAll({
      where: { business_id: businessId, user_id: { [Op.in]: userIds.length ? userIds : [0] } },
      attributes: ['user_id', 'daily_work_hours'],
    }),
    PU.loadOffContext({ businessId, uids: userIds, from, to }),
  ]);
  const hoursOf = new Map(members.map((m) => [m.user_id, m.daily_work_hours]));
  return (userId, date) => basisFor({
    date,
    resolved: S.resolveFrom(rows, userId, date),
    dailyHours: hoursOf.get(userId),
    holiday: offCtx.holidaySet.has(date),
    leave: offCtx.leaveOf(userId, date),
  });
}

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * 한 사람 × 한 달 날짜별 행. 호출부가 권한(관리자 or 본인)과 business_id 를 확인한 뒤 부른다.
 * @returns {{ daily_work_hours:number, days:object[], totals:object }}
 */
async function dailyRows({ businessId, userId, from, to, tz }) {
  const member = await BusinessMember.unscoped().findOne({
    where: { business_id: businessId, user_id: userId },
    attributes: ['daily_work_hours'],
  });
  const dailyHours = Number(member?.daily_work_hours) || 8;
  const basisOf = await loadBasis({ businessId, userIds: [userId], from, to });
  const days = await AttendanceDay.findAll({
    where: { business_id: businessId, user_id: userId, work_date: { [Op.between]: [from, to] } },
    attributes: ['id', 'work_date', 'clock_in_at', 'clock_out_at', 'work_total_sec', 'break_total_sec', 'auto_closed', 'close_confirmed_at'],
    order: [['work_date', 'ASC'], ['id', 'ASC']],
  });
  const ids = days.map((d) => d.id);
  const evs = ids.length ? await AttendanceEvent.findAll({
    // 스코프: attendance_day_id 는 위에서 business_id·user_id 로 고른 하루들이다.
    where: { attendance_day_id: { [Op.in]: ids }, superseded_at: null, kind: { [Op.in]: ['clock_in', 'clock_out'] }, source: 'auto_midnight' },
    attributes: ['attendance_day_id', 'kind', 'at'],
  }) : [];
  const midAt = { clock_in: new Map(), clock_out: new Map() };
  for (const e of evs) {
    const m = midAt[e.kind];
    if (!m.has(e.attendance_day_id)) m.set(e.attendance_day_id, []);
    m.get(e.attendance_day_id).push(new Date(e.at).getTime());
  }
  const isMidAt = (kind, dayId, at) => !!at && (midAt[kind].get(dayId) || []).includes(new Date(at).getTime());

  const rows = days.map((d) => {
    const workDate = ymd(d.work_date);
    const inIsMid = isMidAt('clock_in', d.id, d.clock_in_at);
    const outIsMid = isMidAt('clock_out', d.id, d.clock_out_at);
    const wIn = d.clock_in_at ? PU.wallOf(d.clock_in_at, tz) : null;
    const wOut = d.clock_out_at ? PU.wallOf(d.clock_out_at, tz) : null;
    const work = Number(d.work_total_sec || 0);
    const brk = Number(d.break_total_sec || 0);
    const basis = basisOf(userId, workDate);
    const ot = overtimeOf(work, brk, basis);
    return {
      work_date: workDate,
      clock_in: wIn ? hhmm(wIn.min) : null,
      clock_in_continued: !!inIsMid,             // 전날에서 자정을 넘어 이어진 근무
      clock_out: wOut ? hhmm(wOut.min) : null,
      clock_out_next_day: !!(wOut && wOut.date > workDate),
      clock_out_continued: !!outIsMid,           // 자정에서 끊어 다음 날로 이어짐
      open: !d.clock_out_at,                     // 아직 퇴근 안 함(오늘 근무 중)
      break_sec: brk,
      work_sec: work,
      basis_kind: basis.kind,
      basis_sec: basis.basis_sec,
      deemed_break_sec: basis.deemed_break_sec,
      unpunched_break_sec: ot.unpunched_break_sec,
      sched_start: basis.sched_start,
      sched_end: basis.sched_end,
      overtime_sec: ot.overtime_sec,
      auto_closed: !!(d.auto_closed && !d.close_confirmed_at),
    };
  });
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  // 그 달 근무 기록이 있는 날의 기준이 모두 같으면 그 값(드로어 머리 한 줄) · 아니면 null(행마다 «기준» 칸)
  const sig = (r) => `${r.basis_kind}|${r.basis_sec}|${r.deemed_break_sec}|${r.sched_start}|${r.sched_end}`;
  const uniform = rows.length && rows.every((r) => sig(r) === sig(rows[0])) ? {
    kind: rows[0].basis_kind, basis_sec: rows[0].basis_sec, deemed_break_sec: rows[0].deemed_break_sec,
    sched_start: rows[0].sched_start, sched_end: rows[0].sched_end,
  } : null;
  return {
    daily_work_hours: dailyHours,
    basis_uniform: uniform,
    days: rows,
    totals: { work_sec: sum('work_sec'), break_sec: sum('break_sec'), overtime_sec: sum('overtime_sec'), overtime_days: rows.filter((r) => Math.round(r.overtime_sec / 60) > 0).length },   // 0분으로 보이는 날은 «기준 초과한 날» 로 세지 않는다(화면이 분 단위)
  };
}

/** 월 통계용 — (userId, date, workSec, breakSec) => 기준 초과 초. 날짜별과 같은 basisFor·overtimeOf. */
async function loadOvertime(args) {
  const basisOf = await loadBasis(args);
  return (userId, date, workSec, breakSec) => overtimeOf(workSec, breakSec, basisOf(userId, date)).overtime_sec;
}

module.exports = { basisFor, overtimeOf, loadBasis, loadOvertime, dailyRows };
