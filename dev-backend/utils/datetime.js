// 워크스페이스 타임존 기준 날짜 유틸.
// Q Task 마감·주간·월간 집계처럼 "오늘/이번 주"의 경계가 워크스페이스 타임존에 의존하는
// 계산은 전부 이 유틸을 거쳐야 한다. 서버 로컬 시간 기준 `new Date()` 직접 사용 금지.

// 'YYYY-MM-DD' (주어진 tz 기준)
function dateStrInTz(date, tz) {
  const d = date instanceof Date ? date : new Date(date);
  if (!tz) return d.toISOString().slice(0, 10);
  // en-CA 는 YYYY-MM-DD 포맷 보장
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'
  });
  return fmt.format(d);
}

// 'YYYY-MM-DD' 오늘
function todayInTz(tz) {
  return dateStrInTz(new Date(), tz);
}

// 주어진 'YYYY-MM-DD' 문자열을 기준으로 해당 주의 월요일 'YYYY-MM-DD' 반환
// (요일 계산은 tz 와 무관 — 이미 해당 tz 에서 산출된 로컬 날짜 문자열이라고 가정)
function mondayOfDateStr(yyyyMmDd) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  // UTC Date 로 생성해서 요일/덧셈이 tz 영향을 받지 않게 한다
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun .. 6=Sat
  const diff = dt.getUTCDate() - day + (day === 0 ? -6 : 1);
  dt.setUTCDate(diff);
  return dt.toISOString().slice(0, 10);
}

function addDaysStr(yyyyMmDd, days) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

// ISO week 'YYYY-Www' → 해당 주 월요일 'YYYY-MM-DD'
function mondayOfIsoWeek(isoWeek) {
  const [y, w] = isoWeek.split('-W').map(Number);
  // ISO week 1 = 1월 4일을 포함하는 주
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const mondayOfWeek1 = new Date(jan4);
  mondayOfWeek1.setUTCDate(jan4.getUTCDate() - jan4Day + 1);
  mondayOfWeek1.setUTCDate(mondayOfWeek1.getUTCDate() + (w - 1) * 7);
  return mondayOfWeek1.toISOString().slice(0, 10);
}

/**
 * DATEONLY 값을 'YYYY-MM-DD' 문자열로 통일한다.
 *
 * ★ 함정: Sequelize DATEONLY 는 이 프로젝트에서 **Date 객체**로 돌아온다(전역 toJSON override 영향).
 *   그래서 `new Date(`${row.start_date}T00:00:00Z`)` 같은 관용구가 조용히 NaN 이 되고,
 *   날짜 계산 결과가 0 으로 나온다 — 에러도 안 나고 화면엔 그냥 "0일" 로 찍힌다(#208 실측).
 *   DATEONLY 는 UTC 자정으로 들고 있으므로 ISO 앞 10자가 그 날짜다.
 */
function ymd(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * IANA tz → MySQL CONVERT_TZ 가 받는 `'+09:00'` 형태 오프셋.
 *   서버에 tz 테이블이 없어도 동작하도록 이름 대신 **오프셋**을 만든다.
 *   DST 가 있는 지역은 "지금" 기준 오프셋이다 — 주간 경계 판정 용도라 그 정도면 충분하다.
 */
function tzOffsetOf(tz, at = new Date()) {
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour12: false,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const p = Object.fromEntries(dtf.formatToParts(at).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
    const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
    const diffMin = Math.round((asUTC - at.getTime()) / 60000);
    const sign = diffMin < 0 ? '-' : '+';
    const a = Math.abs(diffMin);
    return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
  } catch { return '+00:00'; }
}

/**
 * tz 의 'YYYY-MM-DD' 가 시작하는 순간(그 날 00:00)을 Date 로.
 *   오프셋을 손으로 적지 않는다 — 그 날의 오프셋으로 후보를 만들고, 후보가 정말 그 날의 첫 초인지
 *   (dateStrInTz 왕복 + 1초 전이 전날) 확인한다. DST 로 어긋나면 후보 시각의 오프셋으로 한 번 더.
 */
function offsetMinutes(tz, at) {
  const o = tzOffsetOf(tz, at);
  const m = o.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}
function startOfDayInTz(yyyyMmDd, tz) {
  const base = Date.parse(`${yyyyMmDd}T00:00:00Z`);
  const ok = (t) => dateStrInTz(new Date(t), tz) === yyyyMmDd
    && dateStrInTz(new Date(t - 1000), tz) === addDaysStr(yyyyMmDd, -1);
  let cand = base - offsetMinutes(tz, new Date(base)) * 60000;
  if (ok(cand)) return new Date(cand);
  cand = base - offsetMinutes(tz, new Date(cand)) * 60000;
  if (ok(cand)) return new Date(cand);
  // 자정 자체가 없는 날(드문 DST) — 그 날의 첫 시각을 분 단위로 찾는다
  for (let t = cand - 3 * 3600000; t <= cand + 3 * 3600000; t += 60000) {
    if (ok(t)) return new Date(t);
  }
  return new Date(cand);
}

/**
 * 목록 필터의 시작·끝(from·to)을 [이상, 미만/이하] 순간으로.
 *   날짜만('YYYY-MM-DD') 온 값은 tz 의 그 날 0시 ~ 하루 끝(다음 날 0시 미만)이다 — new Date('YYYY-MM-DD') 는
 *   UTC 0시라 같은 날을 고르면 0건이 된다(2026-12-27 감사 로그). 시각이 같이 온 값은 그 순간 그대로(끝은 «이하»).
 *   못 읽는 값은 거른다(조건 없음). tz 가 틀리면 fallbackTz.
 * @returns {{ gte?: Date, lt?: Date, lte?: Date }}
 */
function rangeInTz(from, to, tz, fallbackTz = 'Asia/Seoul') {
  let zone = fallbackTz;
  try { if (tz) { new Intl.DateTimeFormat('en-US', { timeZone: String(tz) }); zone = String(tz); } } catch { /* fallbackTz */ }
  const read = (v) => {
    const s = String(v || '').trim();
    const at = new Date(s);
    if (!s || Number.isNaN(at.getTime())) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { at };
    return at.toISOString().slice(0, 10) === s ? { day: s } : null;   // 2월 30일 같은 날
  };
  const out = {};
  const a = read(from);
  const b = read(to);
  if (a) out.gte = a.day ? startOfDayInTz(a.day, zone) : a.at;
  if (b && b.day) out.lt = startOfDayInTz(addDaysStr(b.day, 1), zone);
  else if (b) out.lte = b.at;
  return out;
}

/**
 * «언제까지» 로 고른 값 → 끝나는 순간. 날짜만('YYYY-MM-DD') 온 값은 **그 날을 다 쓰고** 끝난다(tz 의 그 날 23:59:59).
 *   new Date('YYYY-MM-DD') 는 UTC 0시라 한국에서는 그 날 아침 9시에 끝났다(2026-12-27 관리자 체험 종료일 «09:00»).
 *   시각이 같이 온 값은 그 순간 그대로. 빈 값 null · 못 읽는 값(2월 30일 포함) undefined.
 */
function untilInTz(value, tz) {
  if (!value) return null;
  const s = String(value).trim();
  const at = new Date(s);
  if (Number.isNaN(at.getTime())) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return at;
  if (at.toISOString().slice(0, 10) !== s) return undefined;
  return new Date(startOfDayInTz(addDaysStr(s, 1), tz || 'Asia/Seoul').getTime() - 1000);
}

module.exports = {
  untilInTz,
  rangeInTz,
  dateStrInTz,
  startOfDayInTz,
  tzOffsetOf,
  ymd,
  todayInTz,
  mondayOfDateStr,
  addDaysStr,
  mondayOfIsoWeek,
};
