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
const { BusinessMember } = require('../models');
const PU = require('./attendancePunctuality');
const S = require('./attendanceSchedule');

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

/**
 * 한 사람 × 기간 날짜별 행 — services/attendanceReport.dayFacts 의 한 사람 래퍼(2026-12-15 Fable 설계: 수식 한 벌).
 *   기록이 있는 날만(드로어 표). 호출부가 권한(관리자 or 본인)과 business_id 를 확인한 뒤 부른다.
 * @returns {{ daily_work_hours:number, basis_uniform:object|null, days:object[], totals:object }}
 */
async function dailyRows({ businessId, userId, from, to, tz }) {
  const member = await BusinessMember.unscoped().findOne({
    where: { business_id: businessId, user_id: userId },
    attributes: ['daily_work_hours'],
  });
  const dailyHours = Number(member?.daily_work_hours) || 8;
  const { facts } = await require('./attendanceReport').dayFacts({ businessId, userIds: [userId], from, to, tz });
  const rows = facts.filter((f) => f.has_record && f.user_id === userId).map((f) => ({
    work_date: f.work_date,
    clock_in: f.clock_in, clock_in_continued: f.clock_in_continued,   // 전날에서 자정을 넘어 이어진 근무
    clock_out: f.clock_out, clock_out_next_day: f.clock_out_next_day,
    clock_out_continued: f.clock_out_continued,                       // 자정에서 끊어 다음 날로 이어짐
    open: f.open,                                                     // 아직 퇴근 안 함(오늘 근무 중)
    break_sec: f.break_sec, work_sec: f.work_sec,
    basis_kind: f.basis_kind, basis_sec: f.basis_sec, deemed_break_sec: f.deemed_break_sec,
    unpunched_break_sec: f.unpunched_break_sec, sched_start: f.sched_start, sched_end: f.sched_end,
    overtime_sec: f.overtime_sec, auto_closed: f.auto_closed,
  }));
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  // 기간 안 근무 기록이 있는 날의 기준이 모두 같으면 그 값(드로어 머리 한 줄) · 아니면 null(행마다 «기준» 칸)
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
