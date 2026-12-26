import type { TFunction } from 'i18next';

/** 분 → 사람이 읽는 시간. 그대로 두면 "64743분" 이 화면에 나온다.
 *  문구는 t() 로 — 시간 단위 표기는 언어마다 다르다(4시간/4 hr).
 *  총 분(하루 이상이면 총 시간)을 **먼저 반올림한 뒤** 나눈다 — 나눈 다음 반올림하면 119.7분이 «1시간 60분» 이 된다.
 *  ★ PDF 판 dev-backend/services/durationText.js 와 같은 규칙·같은 문구 — dev-backend/scripts/check-first-response.js 가 대조한다. */
export function fmtDuration(min: number | null | undefined, t: TFunction): string {
  if (min == null) return '—';
  if (min < 1) return t('duration.under1m');
  const total = Math.round(min);
  if (total < 60) return t('duration.min', { n: total });
  if (total < 60 * 24) {
    const h = Math.floor(total / 60); const m = total % 60;
    return m ? t('duration.hourMin', { h, m }) : t('duration.hour', { h });
  }
  const hours = Math.round(total / 60);
  const d = Math.floor(hours / 24); const h = hours % 24;
  return h ? t('duration.dayHour', { d, h }) : t('duration.day', { d });
}
