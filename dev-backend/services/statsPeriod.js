// 통계 기간 — ?from=YYYY-MM-DD&to=YYYY-MM-DD 또는 ?range=7d|30d|90d|month|prev-month|quarter (routes/stats.js 에서 옮김 2026-12-31)
//
//   «오늘» 은 워크스페이스 날짜다. 청구서 발행일이 워크스페이스 날짜로 저장되므로(services/invoiceIssuedAt)
//   UTC 날짜로 «오늘» 을 잡으면 한국 00~09시에 방금 보낸 청구서가 09시까지 발행액에서 빠진다.
//   ★ UTC 보다 느린 시간대(미국)는 UTC 날짜를 그대로 쓴다 — 수금·업무는 아직 UTC 하루로 세므로 «오늘» 을 하루 당기면
//     저녁에 받은 돈이 빠진다. 그래서 둘 중 늦은 날짜.
const { addDaysStr } = require('../utils/datetime');
const { dayInTz, businessTz } = require('./invoiceIssuedAt');

function todayOf(tz, now = new Date()) {
  const local = dayInTz(now, tz);
  const utc = now.toISOString().slice(0, 10);
  return local > utc ? local : utc;
}

const statsToday = async (businessId, now = new Date()) => todayOf(await businessTz(businessId), now);

const monthStart = (y, m) => new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 10);

/** @param {string} today 'YYYY-MM-DD' — statsToday(businessId) */
function parsePeriod(q, today) {
  if (q.from && q.to) return { from: q.from, to: q.to, label: `${q.from}~${q.to}` };
  const [y, m] = today.split('-').map(Number);
  const back = (days, label) => ({ from: addDaysStr(today, -days), to: today, label });
  switch (String(q.range || '30d')) {
    case '7d': return back(7, 'Last 7 days');
    case '90d': return back(90, 'Last 90 days');
    case 'month': return { from: monthStart(y, m), to: today, label: 'This month' };
    case 'prev-month': return { from: monthStart(y, m - 1), to: addDaysStr(monthStart(y, m), -1), label: 'Last month' };
    case 'quarter': return { from: monthStart(y, Math.floor((m - 1) / 3) * 3 + 1), to: today, label: 'This quarter' };
    default: return back(30, 'Last 30 days');
  }
}

module.exports = { parsePeriod, statsToday, todayOf };
