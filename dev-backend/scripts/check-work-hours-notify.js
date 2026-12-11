// 근무 시간 맞춤 알림 — 판정 함수 회귀(DB 없음). 설계 docs/WORK_HOURS_NOTIFY_DESIGN.md §8-A
// 실행: cd dev-backend && node scripts/check-work-hours-notify.js   (--control = 양성 대조: 판정을 «항상 근무 중» 으로 바꿔 빨강이 되는지)
const wh = require('../services/notifyWorkHours');
const CONTROL = process.argv.includes('--control');
if (CONTROL) wh.hoursState = () => ({ work: true, day: '2026-12-14' });

let pass = 0; let fail = 0;
function ok(name, cond, extra) { if (cond) { pass += 1; console.log('  ✅', name); } else { fail += 1; console.log('  ❌', name, extra !== undefined ? JSON.stringify(extra) : ''); } }
const S = (o) => ({ sun: null, mon: null, tue: null, wed: null, thu: null, fri: null, sat: null, ...o });
const set = (o) => ({ user_id: 1, enabled: true, timezone: 'Asia/Seoul', skip_holidays: true, skip_leave: true, ...o });
const no = { isHoliday: async () => false, isOnLeave: async () => false };
// 서울 시각 → Date (UTC+9, 서머타임 없음)
const seoul = (s) => new Date(`${s}:00+09:00`);
const st = (setting, at, deps = no, biz = 6) => wh.offState(setting, biz, at, deps);

(async () => {
  // 2026-12-14 = 월 · 12-18 = 금 · 12-19 = 토
  console.log('1. 월 [9,18] 경계 — 시작 포함·끝 제외');
  const s1 = set({ schedule: S({ mon: [9, 18] }) });
  ok('월 08:59 off', (await st(s1, seoul('2026-12-14T08:59'))).off === true);
  ok('월 09:00 on', (await st(s1, seoul('2026-12-14T09:00'))).off === false);
  ok('월 17:59 on', (await st(s1, seoul('2026-12-14T17:59'))).off === false);
  ok('월 18:00 off', (await st(s1, seoul('2026-12-14T18:00'))).off === true);

  console.log('2. 금 [22,6] 넘김 · 토 쉬는 날');
  const s2 = set({ schedule: S({ fri: [22, 6] }) });
  ok('금 21:59 off', (await st(s2, seoul('2026-12-18T21:59'))).off === true);
  ok('금 22:00 on', (await st(s2, seoul('2026-12-18T22:00'))).off === false);
  ok('토 05:59 on', (await st(s2, seoul('2026-12-19T05:59'))).off === false);
  ok('토 06:00 off', (await st(s2, seoul('2026-12-19T06:00'))).off === true);

  console.log('3. 시간대 — UTC 일 23:59 / 월 00:00 = 서울 월 08:59 / 09:00');
  ok('UTC 일 23:59 off', (await st(s1, new Date('2026-12-13T23:59:00Z'))).off === true);
  ok('UTC 월 00:00 on', (await st(s1, new Date('2026-12-14T00:00:00Z'))).off === false);

  console.log('4. 뉴욕 서머타임 바뀌는 날(2026-03-08 일) 09:00 현지');
  const s4 = set({ timezone: 'America/New_York', schedule: S({ sun: [9, 18] }) });
  ok('09:00 EDT on', (await st(s4, new Date('2026-03-08T13:00:00Z'))).off === false);
  ok('08:30 EDT off', (await st(s4, new Date('2026-03-08T12:30:00Z'))).off === true);

  console.log('5. 휴일 + skip_holidays');
  const hol = (d) => ({ isHoliday: async (_b, day) => day === d, isOnLeave: async () => false });
  const r5 = await st(s1, seoul('2026-12-14T10:00'), hol('2026-12-14'));
  ok('휴일 off(holiday)', r5.off === true && r5.reason === 'holiday', r5);
  ok('skip_holidays 0 → on', (await st({ ...s1, skip_holidays: false }, seoul('2026-12-14T10:00'), hol('2026-12-14'))).off === false);

  console.log('6. 넘김 근무의 휴일 — 토가 휴일, 토 03:00 은 금 근무(D=금)');
  ok('토 03:00 on', (await st(s2, seoul('2026-12-19T03:00'), hol('2026-12-19'))).off === false);

  console.log('7. 종일 휴가 + skip_leave');
  const lv = { isHoliday: async () => false, isOnLeave: async (_b, _u, day) => day === '2026-12-14' };
  const r7 = await st(s1, seoul('2026-12-14T10:00'), lv);
  ok('휴가 off(leave)', r7.off === true && r7.reason === 'leave', r7);
  ok('skip_leave 0 → on', (await st({ ...s1, skip_leave: false }, seoul('2026-12-14T10:00'), lv)).off === false);

  console.log('8. 근태 꺼진 워크스페이스·반차 = isOnLeave 가 거짓(서버 술어 — 실호출에서 확인)');
  ok('휴가 판정 거짓 → on', (await st(s1, seoul('2026-12-14T10:00'), no)).off === false);

  console.log('9. 설정 없음 · 꺼짐 · 워크스페이스 없음');
  ok('설정 없음', (await wh.offState(null, 6, seoul('2026-12-14T03:00'))).off === false);
  ok('enabled 0', (await st({ ...s1, enabled: false }, seoul('2026-12-14T03:00'))).off === false);
  ok('biz 없음 + 휴일 → 시간표만(on)', (await wh.offState(s1, null, seoul('2026-12-14T10:00'), hol('2026-12-14'))).off === false);

  console.log('10. normalize 거절');
  const bad = (body, code) => { try { wh.normalize(body); return false; } catch (e) { return e.code === code; } };
  ok('전부 null → no_working_day', bad({ timezone: 'Asia/Seoul', schedule: S({}) }, 'no_working_day'));
  ok('[9,9] → invalid_schedule', bad({ timezone: 'Asia/Seoul', schedule: S({ mon: [9, 9] }) }, 'invalid_schedule'));
  ok('[9,24.5] → invalid_schedule', bad({ timezone: 'Asia/Seoul', schedule: S({ mon: [9, 24.5] }) }, 'invalid_schedule'));
  ok('[9.25,18] → invalid_schedule', bad({ timezone: 'Asia/Seoul', schedule: S({ mon: [9.25, 18] }) }, 'invalid_schedule'));
  ok('틀린 시간대 → invalid_timezone', bad({ timezone: 'Mars/Base', schedule: S({ mon: [9, 18] }) }, 'invalid_timezone'));
  ok('정상 값 통과', (() => { try { return wh.normalize({ enabled: true, timezone: 'Asia/Seoul', schedule: S({ mon: [9, 18], fri: [22, 6] }) }).schedule.fri[1] === 6; } catch { return false; } })());

  console.log('11. passReason');
  ok('urgent', wh.passReason({ eventKind: 'task', urgent: true }) === 'urgent');
  ok('reminder', wh.passReason({ eventKind: 'event', bypassQuiet: 'reminder' }) === 'reminder');
  ok('payment always', wh.passReason({ eventKind: 'payment' }) === 'always');
  ok('mention 잡힘', wh.passReason({ eventKind: 'mention' }) === null);
  ok('system 잡힘(bypass 없으면)', wh.passReason({ eventKind: 'system' }) === null);

  console.log(`\n${CONTROL ? '[양성 대조] ' : ''}통과 ${pass} · 실패 ${fail}`);
  process.exit(fail ? 1 : 0);
})();
