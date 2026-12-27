import { dateStrInTz } from '../../utils/timezones';

// «언제까지» 날짜(체험·유료 만료·면제 종료일)를 그 워크스페이스 시간대의 날짜 'YYYY-MM-DD' 로.
//   관리자가 고르는 것은 날짜뿐이고 서버는 그 날 끝(23:59:59)까지로 저장한다(dev-backend/utils/datetime.untilInTz) —
//   화면에 시각을 붙이면 «왜 9시야?» 가 된다(2026-12-27 Irene). 표시·날짜 고르기 칸이 이 함수 하나를 쓴다.
export function untilDay(iso: string | null | undefined, tz: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return dateStrInTz(d, tz || 'Asia/Seoul');
}
