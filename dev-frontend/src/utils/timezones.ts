// 타임존 유틸 + preset 목록
// DB 는 UTC 로 저장, 화면 표시는 사용자/워크스페이스 타임존으로 변환

export type TzOption = {
  value: string;          // IANA ID (예: "Asia/Seoul")
  city: string;           // 표시용 도시 (현지어 우선, 영어 fallback)
  region: string;         // 그룹 (예: "Asia", "America")
};

// 자주 쓰는 타임존 preset (검색하면 전체 Intl 목록이 나옴)
export const TIMEZONE_PRESETS: TzOption[] = [
  { value: 'Asia/Seoul', city: 'Seoul', region: 'Asia' },
  { value: 'Asia/Tokyo', city: 'Tokyo', region: 'Asia' },
  { value: 'Asia/Shanghai', city: 'Shanghai', region: 'Asia' },
  { value: 'Asia/Hong_Kong', city: 'Hong Kong', region: 'Asia' },
  { value: 'Asia/Singapore', city: 'Singapore', region: 'Asia' },
  { value: 'Asia/Kuala_Lumpur', city: 'Kuala Lumpur', region: 'Asia' },
  { value: 'Asia/Bangkok', city: 'Bangkok', region: 'Asia' },
  { value: 'Asia/Jakarta', city: 'Jakarta', region: 'Asia' },
  { value: 'Asia/Manila', city: 'Manila', region: 'Asia' },
  { value: 'Asia/Kolkata', city: 'Mumbai', region: 'Asia' },
  { value: 'Asia/Dubai', city: 'Dubai', region: 'Asia' },
  { value: 'Australia/Sydney', city: 'Sydney', region: 'Australia' },
  { value: 'Australia/Melbourne', city: 'Melbourne', region: 'Australia' },
  { value: 'Pacific/Auckland', city: 'Auckland', region: 'Pacific' },
  { value: 'Europe/London', city: 'London', region: 'Europe' },
  { value: 'Europe/Paris', city: 'Paris', region: 'Europe' },
  { value: 'Europe/Berlin', city: 'Berlin', region: 'Europe' },
  { value: 'Europe/Amsterdam', city: 'Amsterdam', region: 'Europe' },
  { value: 'Europe/Madrid', city: 'Madrid', region: 'Europe' },
  { value: 'Europe/Moscow', city: 'Moscow', region: 'Europe' },
  { value: 'America/New_York', city: 'New York', region: 'America' },
  { value: 'America/Chicago', city: 'Chicago', region: 'America' },
  { value: 'America/Denver', city: 'Denver', region: 'America' },
  { value: 'America/Los_Angeles', city: 'Los Angeles', region: 'America' },
  { value: 'America/Toronto', city: 'Toronto', region: 'America' },
  { value: 'America/Vancouver', city: 'Vancouver', region: 'America' },
  { value: 'America/Mexico_City', city: 'Mexico City', region: 'America' },
  { value: 'America/Sao_Paulo', city: 'São Paulo', region: 'America' },
  { value: 'Africa/Johannesburg', city: 'Johannesburg', region: 'Africa' },
  { value: 'UTC', city: 'UTC', region: 'UTC' },
];

// 전체 IANA 타임존 목록 (Intl 지원 시)
export function listAllTimezones(): string[] {
  try {
    const intlAny = Intl as typeof Intl & { supportedValuesOf?: (k: string) => string[] };
    if (typeof intlAny.supportedValuesOf === 'function') {
      return intlAny.supportedValuesOf('timeZone');
    }
  } catch { /* noop */ }
  return TIMEZONE_PRESETS.map((p) => p.value);
}

// IANA ID 에서 도시 이름 파싱 (preset 매칭 못 했을 때 fallback)
export function cityFromTz(tz: string): string {
  if (!tz) return '';
  const preset = TIMEZONE_PRESETS.find((p) => p.value === tz);
  if (preset) return preset.city;
  const parts = tz.split('/');
  const last = parts[parts.length - 1] || tz;
  return last.replace(/_/g, ' ');
}

// 현재 시간을 해당 타임존의 "HH:mm" 으로 포맷
export function formatTimeInTz(date: Date, tz: string, locale = 'en-US'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return '--:--';
  }
}

// 현재 시간을 해당 타임존의 전체 문자열로 (예: "2026-04-17 14:30")
export function formatDateTimeInTz(date: Date, tz: string, locale = 'en-CA'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date).replace(',', '');
  } catch {
    return '';
  }
}

// 해당 타임존의 UTC 오프셋 (예: "+09:00", "-05:00")
export function offsetFromTz(date: Date, tz: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'shortOffset',
    });
    const parts = fmt.formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName');
    if (tzPart) {
      // "GMT+9" → "+09:00", "GMT" → "+00:00"
      const m = /GMT([+-]?\d{1,2})(?::?(\d{2}))?/.exec(tzPart.value);
      if (m) {
        const h = parseInt(m[1] || '0', 10);
        const mins = parseInt(m[2] || '0', 10);
        const sign = h >= 0 ? '+' : '-';
        return `${sign}${String(Math.abs(h)).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      }
      if (tzPart.value === 'GMT') return '+00:00';
    }
  } catch { /* noop */ }
  return '';
}

// 해당 타임존의 약어 (예: "KST", "EST") — fallback 은 offset
export function abbrFromTz(date: Date, tz: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'short',
    });
    const parts = fmt.formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName');
    if (tzPart && !tzPart.value.startsWith('GMT')) return tzPart.value;
  } catch { /* noop */ }
  return offsetFromTz(date, tz);
}

// 브라우저 기본 타임존
// 'YYYY-MM-DD' in given tz — 업무 시간 계산의 하루 경계는 워크스페이스 tz 기준
export function dateStrInTz(date: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function todayInTz(tz: string): string {
  return dateStrInTz(new Date(), tz);
}

// 주어진 YYYY-MM-DD 문자열 기준 해당 주의 월요일 (tz 무관 — 이미 해당 tz 의 날짜 문자열 가정)
export function mondayOfDateStr(yyyyMmDd: string): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = dt.getUTCDate() - day + (day === 0 ? -6 : 1);
  dt.setUTCDate(diff);
  return dt.toISOString().slice(0, 10);
}

export function addDaysStr(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function detectBrowserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** 'YYYY-MM-DD' 의 hour 시(그 시간대 벽시계) → 실제 시각. 서버 utils/wallClock.wallToUtc 와 같은 계산. */
export function wallToUtcMs(ymd: string, hour: number, tz: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  const target = Date.UTC(y, m - 1, d, hour, 0, 0);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p: Record<string, number> = {};
    for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(guess))) if (x.type !== 'literal') p[x.type] = Number(x.value);
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour === 24 ? 0 : p.hour, p.minute, p.second);
    if (seen === target) break;
    guess += target - seen;
  }
  return guess;
}

/** 시간대 이름을 화면 언어로 — «한국 표준시» / «Korean Standard Time». 못 구하면 빈 문자열(부르는 쪽이 도시 이름으로 떨어진다).
 *  근무 시간 권유 창(WorkHoursNudgeHost)이 쓴다(2026-12-15). */
export function tzLongName(tz: string, lang: string): string {
  try {
    const parts = new Intl.DateTimeFormat(lang && lang.startsWith('en') ? 'en' : 'ko', { timeZone: tz, timeZoneName: 'long' }).formatToParts(new Date());
    return parts.find((x) => x.type === 'timeZoneName')?.value || '';
  } catch { return ''; }
}
