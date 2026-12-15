// 근태 통계 표시 — 반올림은 서버가 준 초 합을 «한 번» (행을 반올림해 더하지 않는다 · §12)
type T = (k: string, o?: Record<string, unknown>) => string;

/** 요약 — 소수 1자리 시간 «12.3h» · 0 은 «0h» */
export const hours1 = (sec: number | null | undefined) => `${Math.round(((sec || 0) / 3600) * 10) / 10}h`;
/** 기록부·드로어 — «3시간 5분» */
export const hm = (sec: number, t: T) => { const m = Math.round((sec || 0) / 60); return t('daily.hm', { h: Math.floor(m / 60), m: m % 60 }); };
/** 일수 — 휴가 배분은 소수가 나올 수 있다(0.5 · 0.33) — 둘째 자리까지 */
export const days2 = (n: number | null | undefined) => String(Math.round((n || 0) * 100) / 100);
export const minutes = (sec: number | null | undefined) => Math.round((sec || 0) / 60);
export const hours2 = (sec: number | null | undefined) => Math.round(((sec || 0) / 3600) * 100) / 100;

export function weekdayOf(ymd: string, lang: string) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ko-KR', { weekday: 'short', timeZone: 'UTC' }).format(d); // datefmt-exempt: 요일 이름만 — 날짜 형식 설정(ymd/mdy)과 무관
}
export const dateLabel = (ymd: string, lang: string) => `${ymd.slice(5).replace('-', '/')} (${weekdayOf(ymd, lang)})`;

/** 휴가 조각 → 글 «종일 휴가» · «오전 반차» · «시간 휴가 2시간» */
export function leaveText(units: { unit: string; half_kind: string | null; hours: number | null }[], t: T) {
  return units.map((u) => {
    if (u.unit === 'full_day') return t('report.leaveUnit.full_day');
    if (u.unit === 'half_day') return u.half_kind === 'am' ? t('report.leaveUnit.half_am') : u.half_kind === 'pm' ? t('report.leaveUnit.half_pm') : t('report.leaveUnit.half');
    if (u.unit === 'hours') return t('report.leaveUnit.hours', { h: u.hours ?? 0 });
    return u.unit;   // 모르는 값은 그대로(status-values)
  }).join(' · ');
}
