// 자동 메일 화면들이 같이 쓰는 조각
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { formatDay } from '../../../utils/dateFormat';
import { useTimeFormat } from '../../../hooks/useTimeFormat';
import type { AutoMailError } from '../../../services/autoMail';

/** «1월 2일 오전 9시» — 둘레 글(«오전 9시에 보냅니다»)과 같은 말로 */
export function useSendTime() {
  const { i18n } = useTranslation();
  const { tz } = useTimeFormat();
  const locale = i18n.language?.startsWith('en') ? 'en-US' : 'ko-KR';
  return (iso: string | null | undefined) => {
    if (!iso) return '';
    const d = new Date(iso);
    const onHour = d.getUTCMinutes() === 0;
    const clock = new Intl.DateTimeFormat(locale, { timeZone: tz, hour: 'numeric', hour12: true, ...(onHour ? {} : { minute: '2-digit' as const }) }).format(d);   // datefmt-exempt: «오전 9시» — 둘레 글이 오전/오후로 말하고 공용 formatClock 은 09:00
    return `${formatDay(iso, { tz, locale })} ${clock}`;
  };
}

/** 서버 이유 코드 → 문장. 모르는 코드는 일반 문구로. */
export function useAutoMailError() {
  const { t } = useTranslation('qbill');
  return (e: unknown) => {
    const x = e as AutoMailError;
    const field = x.field ? t(`autoMail.template.${x.field}`, { defaultValue: x.field }) : '';
    return t(`autoMail.error.${x.code}`, { field, token: x.token || '', defaultValue: t('autoMail.error.generic') as string }) as string;
  };
}

export const SmallBtn = styled.button<{ $tone?: 'primary' | 'plain' }>`
  height: 32px; padding: 0 12px; border-radius: 8px; font-size: 0.75rem; font-weight: 600; cursor: pointer; white-space: nowrap; flex-shrink: 0;
  border: 1px solid ${(p) => (p.$tone === 'primary' ? '#14B8A6' : '#E2E8F0')};
  background: ${(p) => (p.$tone === 'primary' ? '#14B8A6' : '#fff')};
  color: ${(p) => (p.$tone === 'primary' ? '#fff' : '#334155')};
  &:hover:not(:disabled) { background: ${(p) => (p.$tone === 'primary' ? '#0D9488' : '#F8FAFC')}; }
  &:disabled { opacity: 0.5; cursor: default; }
  @media (max-width: 640px) { height: 36px; }
`;
export const Note = styled.div<{ $tone?: 'warn' | 'ok' }>`
  font-size: 0.75rem; line-height: 1.5; border-radius: 8px; padding: 8px 10px;
  color: ${(p) => (p.$tone === 'ok' ? '#0F766E' : '#B45309')};
  background: ${(p) => (p.$tone === 'ok' ? '#F0FDFA' : '#FFFBEB')};
  border: 1px solid ${(p) => (p.$tone === 'ok' ? '#99F6E4' : '#FDE68A')};
`;
export const Muted = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
export const StateChip = styled.span<{ $on: boolean }>`
  display: inline-flex; align-items: center; padding: 2px 8px; line-height: 1.4; border-radius: 999px; font-size: 0.6875rem; font-weight: 700; white-space: nowrap; flex-shrink: 0;
  color: ${(p) => (p.$on ? '#0F766E' : '#64748B')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#F1F5F9')};
`;

/** 정기 청구 «다음 청구 예정» 옆 — 공휴일이라 실제로 나가는 시각 */
export function HolidaySend({ at }: { at: string }) {
  const { t } = useTranslation('qbill');
  const when = useSendTime();
  return <Muted as="span" data-testid="holiday-send-at"> {t('autoMail.holidaySend', { when: when(at) })}</Muted>;
}
