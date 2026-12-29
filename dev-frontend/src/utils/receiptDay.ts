// 입금일·증빙 발행일·발행기한의 날짜 — 늘 한국 날짜(홈택스 파일 services/hometaxBulk · 회계용 엑셀 accountingExport 와 같은 기준).
//   서버는 시각을 UTC 로 준다. 앞 10자를 자르면 한국 00~09시 입금이 하루 이르게 나온다(2026-12-29).
//   ★ 날짜만 있는 칸(DATEONLY: due_date·written_at)은 이 함수를 거치지 않는다 — 그대로 쓴다.
import { dateStrInTz } from './timezones';

const RECEIPT_TZ = 'Asia/Seoul';

export const kstDay = (v: string | Date): string => dateStrInTz(new Date(v), RECEIPT_TZ);
export const kstToday = (): string => kstDay(new Date());
/** 오늘(한국)부터 그 시각의 한국 날짜까지 며칠 남았나 — 당일 0, 지났으면 음수 */
export const kstDaysUntil = (v: string | Date): number =>
  Math.round((Date.parse(kstDay(v)) - Date.parse(kstToday())) / 86400000);
