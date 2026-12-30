// 무료 시작 상담 — 시간 고르기 · 완료 글 · 숨긴 칸. 랜딩 /start-call · 앱 대시보드 · 관리자 «시간 변경» 이 같이 쓴다.
//   완료 문구는 Irene 확정 원본·Fable 설계 문구 글자 그대로(docs/START_CALL_DESIGN.md) — 새로 짓지 않는다.
import React, { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { callDay, callDateText, callTimeText, callWhenText, localTimeText } from '../../utils/startCallTime';
import type { CallResult } from '../../hooks/useStartCall';

export const StartCallSlotPicker: React.FC<{ slots: string[]; value: string; onChange: (iso: string) => void; idPrefix: string }> = ({ slots, value, onChange, idPrefix }) => {
  const { t, i18n } = useTranslation('common');
  const lang = i18n.language;
  const days = useMemo(() => {
    const m = new Map<string, string[]>();
    slots.forEach((s) => { const d = callDay(s); m.set(d, [...(m.get(d) || []), s]); });
    return [...m.entries()];
  }, [slots]);
  const [picked, setPicked] = useState('');
  const chosen = value ? callDay(value) : picked;
  const day = days.some(([d]) => d === chosen) ? chosen : days[0]?.[0];
  const times = days.find(([d]) => d === day)?.[1] || [];
  return (
    <Wrap data-testid={`${idPrefix}-slots`}>
      <Chips role="radiogroup" aria-label={t('onboardingCall.slot.dates') as string}>
        {days.map(([d, list]) => (
          <Chip key={d} type="button" role="radio" aria-checked={d === day} $active={d === day} data-testid={`${idPrefix}-day`}
            onClick={() => { if (d !== day) { setPicked(d); onChange(''); } }}>{callDateText(list[0], lang)}</Chip>
        ))}
      </Chips>
      <Chips role="radiogroup" aria-label={t('onboardingCall.slot.times') as string}>
        {times.map((s) => {
          const local = localTimeText(s, lang);
          return (
            <Chip key={s} type="button" role="radio" aria-checked={value === s} $active={value === s} data-testid={`${idPrefix}-time`} data-start={s}
              onClick={() => onChange(value === s ? '' : s)}>
              {callTimeText(s, t, lang)}{local && <Local>{t('onboardingCall.slot.local', { time: local })}</Local>}
            </Chip>
          );
        })}
      </Chips>
    </Wrap>
  );
};

/** 시간이 잡힌 신청의 완료 글 — 회의 링크·메일이 실제로 나갔는지에 따라 갈린다. */
export const StartCallBooked: React.FC<{ result: Pick<CallResult, 'meet' | 'mail' | 'meeting_url'> & { start_at: string } }> = ({ result }) => {
  const { t, i18n } = useTranslation('common');
  const when = callWhenText(result.start_at, t, i18n.language);
  if (result.meet && !result.mail && result.meeting_url) {
    return <>{t('onboardingCall.booked.noMail', { when })} <MeetLink href={result.meeting_url} target="_blank" rel="noopener noreferrer">{result.meeting_url}</MeetLink></>;
  }
  return <>{t(result.meet && result.mail ? 'onboardingCall.booked.body' : 'onboardingCall.booked.noLink', { when })}</>;
};

/** 사람에게 안 보이는 칸 — 자동으로 채우는 프로그램만 채운다. 이름을 흔한 칸과 다르게 둬 브라우저 자동 완성에 걸리지 않게 한다. */
export const StartCallTrap: React.FC<{ store: React.MutableRefObject<string> }> = ({ store }) => (
  <Hidden aria-hidden="true">
    {/* draft-exempt: 사람이 쓰는 칸이 아니다 */}
    <input type="text" name="pq_note2" tabIndex={-1} autoComplete="off" data-1p-ignore data-lpignore="true" defaultValue="" onChange={(e) => { store.current = e.target.value; }} />
  </Hidden>
);

const Wrap = styled.div`display: flex; flex-direction: column; gap: 12px;`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const Chip = styled.button<{ $active: boolean }>`
  min-height: 36px; padding: 4px 14px; display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
  background: ${p => p.$active ? '#F0FDFA' : '#FFFFFF'}; color: ${p => p.$active ? '#0D9488' : '#475569'};
  border: 1px solid ${p => p.$active ? '#14B8A6' : '#E2E8F0'}; border-radius: 999px;
  font-size: 0.8125rem; font-weight: ${p => p.$active ? 600 : 500}; cursor: pointer; font-variant-numeric: tabular-nums;
  &:hover { border-color: ${p => p.$active ? '#14B8A6' : '#CBD5E1'}; }
  @media (max-width: 640px) { min-height: 40px; }
`;
const Local = styled.span`font-size: 0.6875rem; font-weight: 500; color: #64748B;`;
const MeetLink = styled.a`color: #0F766E; font-weight: 600; overflow-wrap: anywhere;`;
const Hidden = styled.div`position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); pointer-events: none;`;
