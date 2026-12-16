// 사용 통계 — 워크스페이스 시간대 날짜 경계 (Fable 차단 4: UTC 로 자르면 한국 근무자가 하루 «2일 접속» 이 된다).
//   DB 시각은 UTC(config/database timezone '+00:00'). 날짜 칸(usage_date)은 워크스페이스 시간대 날짜.
const DEFAULT_TZ = 'Asia/Seoul';

const fmtCache = new Map();
function fmt(tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    fmtCache.set(tz, f);
  }
  return f;
}

function safeTz(tz) {
  if (!tz || typeof tz !== 'string') return DEFAULT_TZ;
  try { fmt(tz).format(new Date()); return tz; } catch { return DEFAULT_TZ; }
}

function parts(date, tz) {
  const o = {};
  for (const p of fmt(safeTz(tz)).formatToParts(date)) o[p.type] = p.value;
  return o;
}

/** 그 순간의 시간대 날짜 'YYYY-MM-DD' */
function localDate(date, tz) {
  const p = parts(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** 그 순간의 시간대 날짜·시(0~23)·그 시 안에서 지난 ms — 활동 시간을 시 경계에서 나눌 때 */
function localHourParts(date, tz) {
  const p = parts(date, tz);
  return {
    date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24,
    intoHourMs: (Number(p.minute) * 60 + Number(p.second)) * 1000 + date.getUTCMilliseconds(),
  };
}

/** 'YYYY-MM-DD' ± n일 */
function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 시간대 날짜의 0시 → UTC Date (DST 포함 — 두 번 맞춘다) */
function localMidnightUtc(ymd, tz) {
  const z = safeTz(tz);
  let guess = new Date(`${ymd}T00:00:00Z`);
  for (let i = 0; i < 2; i += 1) {
    const p = parts(guess, z);
    const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    const want = Date.parse(`${ymd}T00:00:00Z`);
    guess = new Date(guess.getTime() - (asUtc - want));
  }
  return guess;
}

/** 시간대 날짜 하루의 UTC 구간 [from, to) */
function dayRangeUtc(ymd, tz) {
  return { from: localMidnightUtc(ymd, tz), to: localMidnightUtc(addDays(ymd, 1), tz) };
}

module.exports = { DEFAULT_TZ, safeTz, localDate, localHourParts, addDays, dayRangeUtc, localMidnightUtc };
