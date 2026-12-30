// 무료 시작 상담 시각 표기 — 항상 한국 시간(docs/START_CALL_DESIGN.md B③). 서버 메일(services/startCallMail.whenOf)과 같은 모양.
//   오전·오후를 Intl 에 맡기지 않는다 — 실행 환경에 따라 한국어가 «PM 1:00» 으로 나온다.
import type { TFunction } from 'i18next';

export const CALL_TZ = 'Asia/Seoul';
const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600000);
const isEn = (lang?: string) => !!lang && lang.toLowerCase().startsWith('en');

/** 한국 날짜 'YYYY-MM-DD' — 날짜별로 묶는 열쇠 */
export const callDay = (iso: string) => kst(iso).toISOString().slice(0, 10);

/** «1월 5일(월)» / "Mon, Jan 5" */
export function callDateText(iso: string, lang?: string): string {
  const en = isEn(lang);
  return new Intl.DateTimeFormat(en ? 'en-US' : 'ko-KR', { timeZone: CALL_TZ, month: en ? 'short' : 'long', day: 'numeric', weekday: 'short' }) // datefmt-exempt: 확정 문구 — 받은 메일(startCallMail.whenOf)과 같은 글자, 사람 표기 설정을 따르지 않는다
    .format(new Date(iso)).replace(/ \(/, '(');
}

/** «오전 10:00» / "10:00 AM" — tCommon 은 common 네임스페이스의 t */
export function callTimeText(iso: string, tCommon: TFunction, lang?: string): string {
  const d = kst(iso); const h = d.getUTCHours();
  const clock = `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  const half = tCommon(h < 12 ? 'onboardingCall.slot.am' : 'onboardingCall.slot.pm') as string;
  return isEn(lang) ? `${clock} ${half}` : `${half} ${clock}`;
}

/** 이 브라우저가 한국 시간대가 아니면 그 자리의 시각(날짜 포함), 한국이면 null */
export function localTimeText(iso: string, lang?: string): string | null {
  const d = new Date(iso);
  if (-d.getTimezoneOffset() === 540) return null;
  return new Intl.DateTimeFormat(isEn(lang) ? 'en-US' : 'ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d); // datefmt-exempt: 신청자 브라우저 시간대의 보조 표시(로그인 전 화면)
}

/** 문장에 넣을 «{날짜} {시간}». 한국 밖이거나 영어면 한국 시간임을 붙인다. */
export function callWhenText(iso: string, tCommon: TFunction, lang?: string): string {
  const en = isEn(lang);
  const mark = en || localTimeText(iso, lang) ? ` ${tCommon('onboardingCall.slot.kst')}` : '';
  return `${callDateText(iso, lang)}${en ? ' at' : ''} ${callTimeText(iso, tCommon, lang)}${mark}`;
}
