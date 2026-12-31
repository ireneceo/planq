// 알림 설정 «알림 받기» 표의 한 줄 — 종류 이름·설명 + 채널 칸(스위치 / «—» 없는 칸 / 자물쇠 못 끄는 칸).
//   NotificationSettings 에서 뺐다(2026-12-31 · 그 파일이 800줄을 넘지 않게). 저장·되돌리기는 부모가 한다.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';

interface RowProps<C extends string> {
  kind: string;
  channels: C[];
  values: Record<C, boolean> | undefined;
  hasCell: (ch: C) => boolean;
  /** 못 끄는 칸(서버가 정한다) — 스위치 대신 자물쇠, 이유는 설명 아래 한 줄 */
  isLocked: (ch: C) => boolean;
  onFlip: (ch: C) => void;
  onSave: (ch: C) => Promise<void>;
}

const LockCell: React.FC<{ label: string; testid?: string }> = ({ label, testid }) => (
  <LockWrap role="img" title={label} aria-label={label} data-testid={testid}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  </LockWrap>
);

export default function NotificationKindRow<C extends string>({ kind, channels, values, hasCell, isLocked, onFlip, onSave }: RowProps<C>) {
  const { t } = useTranslation('settings');
  const anyLocked = channels.some((ch) => isLocked(ch));
  return (
    <MatrixRow data-testid={`notif-row-${kind}`}>
      <EventCell>
        <EventLabel>{t(`notifications.eventLabel.${kind}`)}</EventLabel>
        <EventDesc>{t(`notifications.eventDesc.${kind}`)}</EventDesc>
        {anyLocked && <LockReason>{t(`notifications.lockReason.${kind}`)}</LockReason>}
      </EventCell>
      {channels.map((ch) => {
        if (!hasCell(ch)) {
          const label = t('notifications.noChannel', '이 알림은 이 경로로 보내지 않습니다') as string;
          return <ToggleCell key={ch}><NoCell title={label} aria-label={label}>—</NoCell></ToggleCell>;
        }
        if (isLocked(ch)) return <ToggleCell key={ch}><LockCell label={t('notifications.lockedOn') as string} testid={`notif-lock-${kind}-${ch}`} /></ToggleCell>;
        const enabled = values?.[ch] ?? true;   // 기본 ON (열린 문화) — 없는 칸에 죽지 않는다
        return (
          <ToggleCell key={ch}>
            {/* 래퍼가 click 을 받아 300ms 뒤 onSave 를 부르고 ✓/스피너/! 를 그린다.
                계약대로 래퍼 안에는 **저장 대상 컨트롤만** 둔다. */}
            <AutoSaveField type="toggle" onSave={() => onSave(ch)}>
              <Switch
                type="button"
                role="switch"
                data-testid={`notif-${kind}-${ch}`}
                aria-checked={enabled}
                aria-label={`${t(`notifications.eventLabel.${kind}`)} · ${t(`notifications.ch.${ch}`)}`}
                $on={enabled}
                onClick={() => onFlip(ch)}
                title={enabled ? t('common.on', 'ON') as string : t('common.off', 'OFF') as string}
              >
                <SwitchKnob $on={enabled} />
              </Switch>
            </AutoSaveField>
          </ToggleCell>
        );
      })}
    </MatrixRow>
  );
}

/** 보안·약관 — 설정값이 없는 줄(늘 보낸다). 이름·이유만 말한다. */
export function AlwaysOnRow({ kind, channels }: { kind: string; channels: string[] }) {
  const { t } = useTranslation('settings');
  return (
    <MatrixRow data-testid={`notif-row-${kind}`}>
      <EventCell>
        <EventLabel>{t(`notifications.eventLabel.${kind}`)}</EventLabel>
        <EventDesc>{t(`notifications.eventDesc.${kind}`)}</EventDesc>
        <LockReason>{t(`notifications.lockReason.${kind}`)}</LockReason>
      </EventCell>
      {channels.map((ch) => <ToggleCell key={ch}>{ch === 'email' ? <LockCell label={t('notifications.lockedOn') as string} /> : <NoCell aria-hidden>—</NoCell>}</ToggleCell>)}
    </MatrixRow>
  );
}

export const NoCell = styled.span`display:inline-flex; align-items:center; justify-content:center; min-width:36px; color:#CBD5E1; font-size:0.875rem;`;
export const MatrixRow = styled.div`
  display: grid; grid-template-columns: minmax(160px, 1fr) repeat(4, 84px);
  /* 폰 — 160 + 84*4 = 496px 라 375px 화면을 넘겨 오른쪽으로 삐져나갔다(2026-08-25 실측).
     라벨을 줄이고 채널 칸을 좁혀 화면 안에 넣는다(96 + 56*4 = 320px). */
  /* 2026-10-22 — 그래도 360px 에서 설명 칸이 55px 로 짓눌려 한 줄 설명이 4~5줄이 됐다.
     폰은 종류 이름·설명을 한 줄 전폭(EventCell grid-column 1/-1)에 두고 스위치 4개를 그 아래 같은 열에 세운다. */
  @media (max-width: 640px) { grid-template-columns: repeat(4, 1fr); }
  border-top: 1px solid #F1F5F9;
  &:first-child { border-top: none; }
  &:hover { background: #FAFBFC; }
`;
// 묶음 소제목 — 표 전폭 한 줄(폰도 같은 줄)
export const GroupHead = styled.div`
  padding: 14px 14px 6px; font-size: 0.75rem; font-weight: 700; color: #0F766E; letter-spacing: 0.2px;
  border-top: 1px solid #E2E8F0; background: #FFFFFF;
  @media (max-width: 640px) { padding: 14px 0 4px; }
`;
export const EventCell = styled.div`padding: 14px 14px; display: flex; flex-direction: column; gap: 2px;
  @media (max-width: 640px) { grid-column: 1 / -1; padding: 12px 0 4px; min-width: 0; }`;
export const EventLabel = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
export const EventDesc = styled.div`font-size: 0.6875rem; color: #94A3B8; line-height: 1.4;`;
export const ToggleCell = styled.div`padding: 14px 0; display: flex; align-items: center; justify-content: center;
  @media (max-width: 640px) { padding: 2px 0 12px; }`;
const LockWrap = styled.span`display: inline-flex; align-items: center; justify-content: center; min-width: 36px; color: #94A3B8;`;
const LockReason = styled.div`font-size: 0.6875rem; color: #475569; line-height: 1.4;`;
