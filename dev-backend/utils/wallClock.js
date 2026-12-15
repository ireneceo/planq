// 워크스페이스 시간대 벽시계 → 실제 시각. 일정 알림(services/calendarReminderCron)·업무 마감 알림(services/taskReminder)이 같이 쓴다.
/** 'YYYY-MM-DD' 의 hour 시(워크스페이스 시간대 벽시계) → 실제 시각. 서머타임 경계는 두 번 맞춰 수렴. */
function wallToUtc(ymd, hour, timezone) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  const target = Date.UTC(y, m - 1, d, hour, 0, 0);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-US', { timeZone: timezone || 'Asia/Seoul', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(guess))) if (x.type !== 'literal') p[x.type] = Number(x.value);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
    if (seen === target) break;
    guess += target - seen;
  }
  return new Date(guess);
}

module.exports = { wallToUtc };
