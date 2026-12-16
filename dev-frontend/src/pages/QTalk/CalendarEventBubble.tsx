// 채팅 일정 카드 — ChatPanel 에서 옮김(동작·모양 그대로) + 화상 미팅 카드면 «참여하기»(2026-12-14 · docs/CHAT_MEETING_DESIGN.md).
//   카드는 버튼이라 «참여하기» 는 카드 **밖** 형제 링크로 둔다(버튼 안 버튼 금지).
//   카드 누름 — 멤버(staff)는 진짜 일정 상세(/calendar?event=), 고객은 공개 미리보기(2026-12-16 — 업무 카드와 같은 규칙).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { SharedCard, SharedCardIcon, DocCardBody, DocCardTitle, DocCardLabel, DocCardArrow } from './chatCardShell';
import { openPreviewWindow } from '../../utils/openPreviewWindow';
import { goMainOr } from '../../components/Common/PopoutBridge';
import { tabStore } from '../../stores/tabStore';
import { formatDayTime } from '../../utils/dateFormat';
import type { CalendarEventCardMeta } from './types';

function httpsUrl(u?: string | null): string | null {
  try { const x = new URL(String(u || '')); return x.protocol === 'https:' ? x.toString() : null; } catch { return null; }
}

const CalendarEventBubble: React.FC<{ card: CalendarEventCardMeta; staff?: boolean }> = ({ card: ec, staff = false }) => {
  const { t } = useTranslation('qtalk');
  const fmt = (iso?: string) => {
    if (!iso) return '';
    try { return formatDayTime(iso, { tz: 'Asia/Seoul' }); } catch { return ''; }
  };
  const meetUrl = httpsUrl(ec.meeting_url);
  const cardEl = (
    <SharedCard type="button" data-testid="chat-event-card" onClick={() => {
      if (staff && ec.event_id) { goMainOr(`/calendar?event=${ec.event_id}`, (p) => tabStore.openInNewTab(p)); return; }
      openPreviewWindow(ec.share_url, ec.title);
    }}>
      <SharedCardIcon $tone="calendar">
        {meetUrl ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/></svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        )}
      </SharedCardIcon>
      <DocCardBody>
        <DocCardTitle>{ec.title}</DocCardTitle>
        <DocCardLabel>
          {meetUrl ? t('chat.meeting.cardLabel', '화상 미팅') : t('chat.card.calendarLabel', { defaultValue: '일정' }) as string}
          {ec.start_at && <> · {fmt(ec.start_at)}</>}
          {ec.has_password && <> · {t('chat.card.locked', { defaultValue: '🔒 비번 보호' }) as string}</>}
        </DocCardLabel>
      </DocCardBody>
      <DocCardArrow>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </DocCardArrow>
    </SharedCard>
  );
  if (!meetUrl) return cardEl;
  return (
    <Stack>
      {cardEl}
      <JoinLink href={meetUrl} target="_blank" rel="noopener noreferrer" data-testid="chat-meeting-join">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 10l6-3v10l-6-3"/></svg>
        {t('chat.meeting.join', '참여하기')}
      </JoinLink>
    </Stack>
  );
};
export default CalendarEventBubble;

const Stack = styled.div`display:flex; flex-direction:column; align-items:stretch; gap:6px; min-width:0;`;
const JoinLink = styled.a`
  align-self:flex-start; display:inline-flex; align-items:center; gap:6px; min-height:36px; padding:0 14px;
  border-radius:8px; background:#14B8A6; color:#FFFFFF; font-size:0.8125rem; font-weight:600; text-decoration:none;
  &:hover{ background:#0D9488; }
  &:focus-visible{ outline:2px solid #0F766E; outline-offset:2px; }
`;
