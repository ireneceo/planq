// 근태 «기준 초과» 한 곳 + 한 사람의 한 달 날짜별 행 (2026-12-15 운영 피드백 #477)
//
// 고객 요청: 직원 한 명의 한 달을 날짜별로 — 퇴근 시각 · 그날 기준 초과(연장) 시간 · 월 합계.
// ★ 수식은 월 통계(/api/attendance/stats)와 **같은 함수**를 쓴다 — 날짜별 합 = 월 표의 «기준 초과» 여야 한다.
//   기준 초과 = max(0, 그날 근무초 − 멤버 하루 근무시간×3600). 참고치다(법정 연장근로 아님 — 화면 안내문 그대로).
//   수식을 바꾸지 않는다(바꾸면 Fable calc 대상).
// 자정 분할(auto_midnight): 00:00 출근·24:00 퇴근은 사람이 찍은 시각이 아니라 날짜 경계 — 그 칸은 «이어짐» 으로 표시한다
//   (월 통계 평균 출퇴근 표본에서 빼는 것과 같은 판정). 근무·휴게 초는 그대로(분할은 합을 보존한다).
const { Op } = require('sequelize');
const { AttendanceDay, AttendanceEvent, BusinessMember } = require('../models');
const PU = require('./attendancePunctuality');
const { ymd } = require('../utils/datetime');

/** 그날 기준 초과 초 — 월 통계와 날짜별이 같이 쓴다. */
function overtimeSecOf(workSec, dailyHours) {
  const dailySec = (Number(dailyHours) || 8) * 3600;
  return Math.max(0, Number(workSec || 0) - dailySec);
}

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/**
 * 한 사람 × 한 달 날짜별 행. 호출부가 권한(관리자 or 본인)과 business_id 를 확인한 뒤 부른다.
 * @returns {{ daily_work_hours:number, days:object[], totals:object }}
 */
async function dailyRows({ businessId, userId, from, to, tz }) {
  const member = await BusinessMember.findOne({
    where: { business_id: businessId, user_id: userId },
    attributes: ['daily_work_hours'],
  });
  const dailyHours = Number(member?.daily_work_hours) || 8;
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
    return {
      work_date: workDate,
      clock_in: wIn ? hhmm(wIn.min) : null,
      clock_in_continued: !!inIsMid,             // 전날에서 자정을 넘어 이어진 근무
      clock_out: wOut ? hhmm(wOut.min) : null,
      clock_out_next_day: !!(wOut && wOut.date > workDate),
      clock_out_continued: !!outIsMid,           // 자정에서 끊어 다음 날로 이어짐
      open: !d.clock_out_at,                     // 아직 퇴근 안 함(오늘 근무 중)
      break_sec: Number(d.break_total_sec || 0),
      work_sec: work,
      overtime_sec: overtimeSecOf(work, dailyHours),
      auto_closed: !!(d.auto_closed && !d.close_confirmed_at),
    };
  });
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  return {
    daily_work_hours: dailyHours,
    days: rows,
    totals: { work_sec: sum('work_sec'), break_sec: sum('break_sec'), overtime_sec: sum('overtime_sec'), overtime_days: rows.filter((r) => r.overtime_sec > 0).length },
  };
}

module.exports = { overtimeSecOf, dailyRows };
