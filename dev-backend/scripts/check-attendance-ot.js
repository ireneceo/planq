// «기준 초과» 검산 — Fable calc 설계 §13 의 34사례 + 소급 6사례 + 시작 전 근무 접기. DB 없이 순수 함수만.
//   node scripts/check-attendance-ot.js            → 통과/실패, exit 1 이면 실패
//   node scripts/check-attendance-ot.js --control  → 양성 대조 셋(소급 끔 · 유연 휴게 0 · 분 내림 뺌)이 실제로 판정을 뒤집는지
const S = require('../services/attendanceSchedule');
const AD = require('../services/attendanceDaily');

const CONTROL = process.argv.includes('--control');
const H = (a, b) => [a * 60, b * 60];
const week = (span, extra = {}) => ({ hours: [null, span, span, span, span, span, null], break_min: null, half_day_at: null, ...extra });
const fixedRow = (from, span, extra = {}, user_id = null) => ({ id: from, user_id, effective_from: from, mode: 'fixed', ...week(span, extra) });
const R = (row, backcast = false) => ({ mode: row ? row.mode : 'flex', source: row ? 'workspace' : 'default', row, backcast });
const W920 = fixedRow('2026-12-01', H(9, 20));
const MON = '2026-12-14'; const WED = '2026-12-16'; const FRI = '2026-12-18'; const SAT = '2026-12-19';
const lv = (o = {}) => ({ full: false, half: null, hoursMin: 0, ...o });
const ws0 = { otHours: null, flexBreakMin: null, early: 'count' };

function ot(c) {
  const basis = AD.basisFor({ date: c.date || WED, resolved: c.r === undefined ? R(W920) : c.r, dailyHours: c.daily ?? 8, holiday: !!c.holiday, leave: lv(c.leave), ws: { ...ws0, ...(c.ws || {}) } });
  const o = AD.overtimeOf(c.work, c.brk || 0, basis, { earlySec: c.early || 0, skipEarly: !!c.skip });
  return { basis, o };
}
const cases = [
  [1, '26 12-14 #95 소급', { date: MON, r: R(W920, true), work: 36191, brk: 2 }, 0, 'schedule'],
  [2, '26 12-14 #106', { date: MON, r: R(W920, true), work: 44346 }, 4740, 'schedule'],
  [3, '26 12-14 #108', { date: MON, r: R(W920, true), work: 47599 }, 7980, 'schedule'],
  [4, '26 12-11(금) 소급', { date: '2026-12-11', r: R(W920, true), work: 15134 }, 0, 'schedule'],
  [5, '토 0초', { date: '2026-12-12', work: 0 }, 0, 'off'],
  [6, '12-15 #95', { date: '2026-12-15', work: 36517 }, 0, 'schedule'],
  [7, '08–20 count', { work: 43200 }, 3600, 'schedule'],
  [8, '08–20 skip', { work: 43200, early: 3600, skip: true, ws: { early: 'skip' } }, 0, 'schedule'],
  [9, '휴게 30 찍음', { work: 41400, brk: 1800 }, 3600, 'schedule'],
  [10, '휴게 90 찍음', { work: 34200, brk: 5400 }, 0, 'schedule'],
  [11, '오전 반차 14–20', { work: 21600, leave: { half: 'am' } }, 3600, 'schedule', 16200, 1800],
  [12, '오후 반차 09–15:30', { work: 23400, leave: { half: 'pm' } }, 1800, 'schedule', 19800, 1800],
  [13, '시간 휴가 2h', { work: 32400, leave: { hoursMin: 120 } }, 0, 'schedule', 28800],
  [14, '종일 휴가 3h', { work: 10800, leave: { full: true } }, 10800, 'off'],
  [15, '공휴일 3h', { work: 10800, holiday: true }, 10800, 'off'],
  [16, '금 18–24', { date: FRI, work: 21600 }, 0, 'schedule'],
  [17, '토 00–02', { date: SAT, work: 7200 }, 7200, 'off'],
  [18, '열린 날', { work: 0 }, 0, 'schedule'],
  [19, '유연 8h 09–19', { r: R(null), work: 36000 }, 3600, 'member', 28800, 3600],
  [20, '유연 8h 09–18', { r: R(null), work: 32400 }, 0, 'member'],
  [21, '유연 휴게 0', { r: R(null), work: 36000, ws: { flexBreakMin: 0 } }, 7200, 'member', 28800, 0],
  [22, '유연 4h', { r: R(null), daily: 4, work: 15600 }, 0, 'member', 14400, 1800],
  [23, '유연 오전 반차 5h', { r: R(null), work: 18000, leave: { half: 'am' } }, 1800, 'member', 14400, 1800],
  [24, '유연 종일 휴가 2h', { r: R(null), work: 7200, leave: { full: true } }, 7200, 'off'],
  [25, '직접 8h + 09–20', { work: 39600, ws: { otHours: 8 } }, 7200, 'workspace', 28800, 3600],
  [26, '직접 8h 토 3h', { date: SAT, work: 10800, ws: { otHours: 8 } }, 10800, 'off'],
  [27, '직접 6h 유연 8h', { r: R(null), work: 28800, ws: { otHours: 6 } }, 5400, 'workspace', 21600, 1800],
  [28, '직접 8h 오전 반차 6h', { work: 21600, ws: { otHours: 8 }, leave: { half: 'am' } }, 5400, 'workspace', 14400, 1800],
  [29, '사람별 10–15 6h', { r: { mode: 'fixed', source: 'member', row: fixedRow('2026-12-01', H(10, 15), {}, 7), backcast: false }, work: 21600 }, 3600, 'schedule', 16200, 1800],
  [30, '09–18 휴게 0', { r: R(fixedRow('2026-12-01', H(9, 18), { break_min: 0 })), work: 32400 }, 0, 'schedule', 32400, 0],
  [31, '59초 초과', { work: 39659 }, 0, 'schedule'],
  [32, '08:50 count', { work: 40200 }, 600, 'schedule'],
  [33, '08:50 skip', { work: 40200, early: 600, skip: true }, 0, 'schedule'],
  [34, '지각 10:29–22:48 skip', { work: 44340, early: 0, skip: true }, 4740, 'schedule'],
];

let pass = 0; let fail = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; if (!ok || process.env.VERBOSE) console.log(ok ? '✅' : '❌', msg); };
for (const [n, name, c, want, kind, basisSec, dSec] of cases) {
  const { basis, o } = ot(c);
  check(o.overtime_sec === want, `#${n} ${name}: OT ${o.overtime_sec} (기대 ${want})`);
  check(basis.kind === kind, `#${n} ${name}: kind ${basis.kind} (기대 ${kind})`);
  if (basisSec !== undefined) check(basis.basis_sec === basisSec, `#${n} ${name}: 기준 ${basis.basis_sec} (기대 ${basisSec})`);
  if (dSec !== undefined) check(basis.deemed_break_sec === dSec, `#${n} ${name}: 간주 휴게 ${basis.deemed_break_sec} (기대 ${dSec})`);
}

// 소급(resolveForBasis) — rows 는 loadAll 처럼 효력일 내림차순
const desc = (rows) => rows.slice().sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1));
const bc = [
  ['a 워크스페이스 행 앞 날짜', desc([fixedRow('2026-12-01', H(9, 20))]), 0, '2026-11-27', { backcast: true, source: 'workspace', from: '2026-12-01' }],
  ['b 사람 행 12-01 + 워크스페이스 11-16', desc([fixedRow('2026-12-01', H(10, 15), {}, 7), fixedRow('2026-11-16', H(9, 18))]), 7, '2026-11-10', { backcast: true, source: 'workspace', from: '2026-11-16' }],
  ['c 사람 inherit 행만', desc([{ id: 1, user_id: 7, effective_from: '2026-12-01', mode: 'inherit', hours: null }]), 7, '2026-11-10', { backcast: false, source: 'default' }],
  ['d 첫 행이 유연', desc([{ id: 1, user_id: null, effective_from: '2026-12-01', mode: 'flex', hours: null }]), 7, '2026-11-10', { backcast: true, source: 'workspace', mode: 'flex' }],
  ['e 행 없음', [], 7, '2026-11-10', { backcast: false, source: 'default' }],
  ['f 바뀐 뒤 날짜', desc([fixedRow('2026-12-01', H(9, 18)), fixedRow('2026-12-10', H(9, 20))]), 7, '2026-12-05', { backcast: false, source: 'workspace', from: '2026-12-01' }],
];
for (const [name, rows, uid, date, want] of bc) {
  const r = S.resolveForBasis(rows, uid, date);
  const ok = r.backcast === want.backcast && r.source === want.source
    && (!want.from || (r.row && r.row.effective_from === want.from)) && (!want.mode || r.mode === want.mode);
  check(ok, `소급 ${name}: backcast ${r.backcast} · ${r.source} · ${r.row ? r.row.effective_from : '-'}`);
}
// 소급 끝까지 — basisFor 가 backcast 를 싣는가, 첫 행이 유연이면 member
check(AD.basisFor({ date: '2026-11-27', resolved: S.resolveForBasis(bc[0][1], 0, '2026-11-27'), dailyHours: 8, leave: lv(), ws: ws0 }).backcast === true, '소급 basisFor backcast 실림');
check(AD.basisFor({ date: '2026-11-10', resolved: S.resolveForBasis(bc[3][1], 7, '2026-11-10'), dailyHours: 8, leave: lv(), ws: ws0 }).kind === 'member', '소급 첫 행 유연 → member');

// 시작 전 근무 접기 — 09:00 일정(cut = 0 기준 분)
const T = (m) => new Date(Date.UTC(2026, 11, 16, 0, 0) + m * 60000).toISOString();
const cut = Date.UTC(2026, 11, 16, 0, 0) + 540 * 60000;
const E = (kind, m, source = 'manual') => ({ kind, at: T(m), source });
check(AD.earlyWorkSec([E('clock_in', 480), E('clock_out', 1200)], cut) === 3600, '이른 출근 08:00 → 3600');
check(AD.earlyWorkSec([E('clock_in', 530), E('break_start', 535), E('break_end', 545), E('clock_out', 1200)], cut) === 300, '08:50 출근·08:55~09:05 휴게 → 300');
check(AD.earlyWorkSec([E('clock_in', 0, 'auto_midnight'), E('clock_out', 120)], cut) === 0, '자정 이어받기 00–02 → 0');
check(AD.earlyWorkSec([E('clock_in', 0, 'auto_midnight'), E('break_start', 60), E('break_end', 70), E('clock_out', 120)], cut) === 0, '자정 이어받기 뒤 휴게 끝 → 0(표시 이음)');
check(AD.earlyWorkSec([E('clock_in', 0, 'auto_midnight'), E('clock_out', 120), E('clock_in', 500), E('clock_out', 1200)], cut) === 2400, '자정 이어받기 뒤 08:20 다시 출근 → 2400');
check(AD.earlyWorkSec([E('clock_in', 629), E('clock_out', 1368)], cut) === 0, '지각 출근 → 0');
check(AD.earlyWorkSec([E('clock_in', 480)], cut) === 0, '열린 구간(퇴근 전)은 세지 않음');

// 시작 전 제외는 off 날·유연 날에 안 먹는다
check(ot({ date: SAT, work: 7200, early: 7200, skip: true }).o.overtime_sec === 7200, '쉬는 날은 시작 전 제외 없음');
check(ot({ r: R(null), work: 36000, early: 3600, skip: true }).o.early_skipped_sec === 0, '유연 날은 시작 전 제외 없음');

console.log(`[check-attendance-ot] ${pass} 통과 / ${fail} 실패`);

if (CONTROL) {
  // 양성 대조 — 판정을 망가뜨리면 실제로 실패하는가
  let flipped = 0;
  const noBackcast = AD.basisFor({ date: MON, resolved: { mode: 'flex', source: 'default', row: null }, dailyHours: 8, leave: lv(), ws: ws0 });
  const c1 = AD.overtimeOf(36191, 2, noBackcast).overtime_sec;
  console.log(`대조 ① 소급 끔 → #1 = ${c1}초 (멤버 8h 로 떨어짐 — 0 이 아니면 뒤집힘)`); if (c1 !== 0) flipped++;
  const noFlexBreak = { ...AD.basisFor({ date: WED, resolved: R(null), dailyHours: 8, leave: lv(), ws: ws0 }), deemed_break_sec: 0 };
  const c2 = AD.overtimeOf(36000, 0, noFlexBreak).overtime_sec;
  console.log(`대조 ② 유연 휴게 0 → #19 = ${c2}초 (기대 7200)`); if (c2 === 7200) flipped++;
  const b31 = AD.basisFor({ date: WED, resolved: R(W920), dailyHours: 8, leave: lv(), ws: ws0 });
  const c3 = Math.max(0, 39659 - 3600 - b31.basis_sec);
  console.log(`대조 ③ 분 내림 뺌 → #31 = ${c3}초 (기대 59)`); if (c3 === 59) flipped++;
  console.log(`[check-attendance-ot --control] 뒤집힘 ${flipped}/3`);
  process.exit(fail || flipped !== 3 ? 1 : 0);
}
process.exit(fail ? 1 : 0);
