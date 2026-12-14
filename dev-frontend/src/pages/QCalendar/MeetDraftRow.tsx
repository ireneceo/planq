// 새 일정 창 Meet 줄 — [Google Meet 링크 만들기] → 누르는 순간 링크가 보인다(복사·지우기). 2026-12-14 Irene «바로 안 만들어져서 헷갈려».
//   만들기·지우기·창 닫힘 처리는 useMeetDraft 한 곳. 여기는 그리기만.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useCopy } from '../../components/Knowledge/kbListShell';
import type { MeetDraftState } from './useMeetDraft';
import { AutoMeetingRow, AutoMeetingText } from './eventFormStyles';

const MeetDraftRow: React.FC<{ meet: MeetDraftState; help: string }> = ({ meet, help }) => {
  const { t } = useTranslation('qcalendar');
  const { copied, copy } = useCopy();
  if (meet.url) {
    return (
      <AutoMeetingRow data-testid="new-event-meet-link">
        <LinkRow>
          <LinkText href={meet.url} target="_blank" rel="noopener noreferrer">{meet.url}</LinkText>
          <SmallBtn type="button" onClick={(e) => copy(meet.url as string, e)} data-testid="new-event-meet-copy">
            {copied ? t('meetDraft.copied') : t('meetDraft.copy')}
          </SmallBtn>
          <SmallBtn type="button" onClick={meet.discard} data-testid="new-event-meet-remove">{t('meetDraft.remove')}</SmallBtn>
        </LinkRow>
      </AutoMeetingRow>
    );
  }
  return (
    <AutoMeetingRow>
      <AutoMeetingText>
        <CreateBtn type="button" onClick={meet.create} disabled={meet.busy} data-testid="new-event-meet-create">
          {meet.busy ? t('meetDraft.creating') : t('meetDraft.create')}
        </CreateBtn>
        <small>{meet.error ? t('meetDraft.failed') : help}</small>
      </AutoMeetingText>
    </AutoMeetingRow>
  );
};

export default MeetDraftRow;

const LinkRow = styled.div` display:flex; align-items:center; gap:6px; min-width:0; flex-wrap:wrap; `;
const LinkText = styled.a`
  flex:1; min-width:0; font-size:0.8125rem; font-weight:600; color:#0F766E; overflow-wrap:anywhere; text-decoration:none;
  &:hover{ text-decoration:underline; }
`;
const SmallBtn = styled.button`
  flex-shrink:0; padding:6px 10px; border-radius:6px; background:#fff; color:#475569; font-size:0.75rem; font-weight:500;
  font-family:inherit; border:1px solid #CBD5E1; cursor:pointer; white-space:nowrap; min-height:32px;
  &:hover{ background:#F8FAFC; color:#0F172A; }
`;
const CreateBtn = styled.button`
  align-self:flex-start; padding:8px 14px; border-radius:8px; background:#14B8A6; color:#fff; border:none; cursor:pointer;
  font-size:0.8125rem; font-weight:600; font-family:inherit; min-height:36px;
  &:hover:not(:disabled){ background:#0D9488; } &:disabled{ opacity:0.6; cursor:default; }
`;
