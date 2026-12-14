/**
 * 프로젝트 멤버를 추가한 뒤 «채팅방에도 초대할까요?» 를 고르게 돕는 상자 (2026-12-14, Irene
 * «프로젝트에 멤버나 고객 추가할 때 채팅방에도 할지 체크하게 … 자동 아닌 게 맞는 것 같긴 해»).
 *
 * - «자동 참여» 가 켜진 방은 서버가 이미 넣었다(services/project_channel.joinProjectMemberToChannels,
 *   docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md) — 잠긴 체크로 보여 주기만 한다.
 * - 나머지(고객 채팅·따로 만든 채팅)는 **꺼진 채** 체크박스. 기본값 꺼짐 = 자동 아님.
 * - [초대] = 고른 방마다 기존 문 `POST /api/conversations/:biz/:id/participants` (접근 술어·감사·소켓 신호를 그 문이 한다).
 *   못 넣은 방은 그 줄에 한 줄로 남긴다(삼키지 않는다). 성공 토스트 없음 — 상자가 닫히는 것으로 끝.
 * - 같은 파일에 고객 줄의 «채팅방 상태» 한 줄(ClientChatState)도 둔다 — 고객은 자기 고객방 하나에만 들어갈 수 있고
 *   (계정이 있으면 서버가 자동으로 넣는다 · 2026-10-07 운영 사고 수정) 화면에는 그 사실이 전혀 없었다.
 */
import React, { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { ConvChannel } from './QProjectDetailPage.styles';

export interface PickerConv {
  id: number;
  title: string | null;
  channel_type: string;
  project_auto_join?: boolean | number | null;
  client_id?: number | null;
}

interface Props {
  businessId: number;
  userId: number;
  userName: string;
  convs: PickerConv[];
  onClose: () => void;
}

/** 상자를 띄울 만한 방이 있는가 — 0개거나 전부 자동 참여면 묻지 않는다 */
export function hasPickableRooms(convs: PickerConv[]): boolean {
  return convs.some((c) => !c.project_auto_join);
}

const ProjectChatInvitePicker: React.FC<Props> = ({ businessId, userId, userName, convs, onClose }) => {
  const { t } = useTranslation('qproject');
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const rows = useMemo(() => [...convs].sort((a, b) => Number(!!b.project_auto_join) - Number(!!a.project_auto_join)), [convs]);

  const channelLabel = (type: string) => (type === 'customer'
    ? t('convs.channelCustomer', '고객')
    : type === 'internal' ? t('convs.channelInternal', '내부') : t('convs.channelGroup', '그룹'));

  const toggle = (id: number) => setPicked((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // autosave-exempt: 액션 버튼(고른 방에 초대)
  const invite = async () => {
    if (submitting || picked.size === 0) return;
    setSubmitting(true);
    const bad = new Set<number>();
    for (const convId of picked) {
      try {
        const r = await apiFetch(`/api/conversations/${businessId}/${convId}/participants`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: userId }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok || !j?.success) bad.add(convId);
      } catch { bad.add(convId); }
    }
    setSubmitting(false);
    if (bad.size === 0) { onClose(); return; }
    setFailed(bad);
    setPicked(bad);   // 넣은 방은 체크에서 빼고, 못 넣은 방만 남겨 다시 시도할 수 있게
  };

  return (
    <Box data-testid="project-member-chat-picker" role="group" aria-label={t('members.chatPick.title', { defaultValue: '{{name}}님을 채팅방에도 초대할까요?', name: userName }) as string}>
      <Title>{t('members.chatPick.title', { defaultValue: '{{name}}님을 채팅방에도 초대할까요?', name: userName })}</Title>
      <List>
        {rows.map((c) => {
          const auto = !!c.project_auto_join;
          return (
            <Row key={c.id} $locked={auto}>
              <input type="checkbox" checked={auto || picked.has(c.id)} disabled={auto || submitting}
                onChange={() => toggle(c.id)} data-testid="project-member-chat-pick-room" data-conv-id={c.id} />
              <ConvChannel $type={c.channel_type}>{channelLabel(c.channel_type)}</ConvChannel>
              <RoomName>{c.title || `#${c.id}`}</RoomName>
              {auto && <AutoTag title={t('members.chatPick.autoTitle', '«자동 참여» 가 켜진 채팅이라 이미 들어갔습니다') as string}>{t('members.chatPick.auto', '자동 참여')}</AutoTag>}
              {failed.has(c.id) && <FailTag role="alert">{t('members.chatPick.failed', '초대 못 함')}</FailTag>}
            </Row>
          );
        })}
      </List>
      {rows.some((c) => c.channel_type === 'customer' && !c.project_auto_join) && (
        <Hint>{t('members.chatPick.customerHint', '고객 채팅에 넣으면 고객도 이 멤버를 보게 됩니다.')}</Hint>
      )}
      <Actions>
        <SkipBtn type="button" onClick={onClose} disabled={submitting} data-testid="project-member-chat-pick-skip">
          {t('members.chatPick.skip', '건너뛰기')}
        </SkipBtn>
        <InviteBtn type="button" onClick={invite} disabled={submitting || picked.size === 0} data-testid="project-member-chat-pick-invite">
          {submitting ? t('members.chatPick.inviting', '초대 중…') : t('members.chatPick.invite', { defaultValue: '{{count}}곳에 초대', count: picked.size })}
        </InviteBtn>
      </Actions>
    </Box>
  );
};

export default ProjectChatInvitePicker;

/** 고객 줄 — 그 고객의 채팅방 상태 한 줄. 계정 없이 정보만 관리하는 고객은 채팅에 못 들어가니 그리지 않는다 */
export const ClientChatState: React.FC<{
  clientId: number | null | undefined;
  joined: boolean;
  managedOnly: boolean;
  convs: PickerConv[];
  onOpen: (convId: number) => void;
}> = ({ clientId, joined, managedOnly, convs, onOpen }) => {
  const { t } = useTranslation('qproject');
  if (managedOnly || !clientId) return null;
  const room = convs.find((c) => c.channel_type === 'customer' && Number(c.client_id) === Number(clientId));
  if (room) {
    return (
      <ChatLine data-testid="project-client-chat-state" data-state={joined ? 'in_room' : 'on_accept'}>
        <ChatLink type="button" onClick={() => onOpen(room.id)}
          title={(joined
            ? t('clients.chat.inRoomTitle', '고객이 이 채팅방에 들어가 있습니다')
            : t('clients.chat.onAcceptTitle', '초대를 수락하면 이 채팅방에 들어갑니다')) as string}>
          {t('clients.chat.room', { defaultValue: '채팅방: {{name}}', name: room.title || `#${room.id}` })}
        </ChatLink>
        {!joined && <ChatNote>{t('clients.chat.onAccept', '수락하면 들어갑니다')}</ChatNote>}
      </ChatLine>
    );
  }
  return (
    <ChatLine data-testid="project-client-chat-state" data-state="no_room">
      <ChatNote>{t('clients.chat.none', '고객 채팅방 없음 — 고객 링크를 보내거나 Q talk 에서 고객 채팅을 만들면 이 고객이 들어갑니다')}</ChatNote>
    </ChatLine>
  );
};

const Box = styled.div`display:flex;flex-direction:column;gap:8px;padding:10px;background:#F0FDFA;border:1px solid #CCFBF1;border-radius:8px;margin-top:6px;`;
const Title = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;`;
const List = styled.div`display:flex;flex-direction:column;gap:4px;max-height:220px;overflow-y:auto;`;
const Row = styled.label<{ $locked: boolean }>`display:flex;align-items:center;gap:8px;min-height:32px;padding:4px 8px;background:#FFF;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#0F172A;cursor:${(p) => (p.$locked ? 'default' : 'pointer')};
  & input{accent-color:#14B8A6;flex-shrink:0;margin:0;}`;
const RoomName = styled.span`flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const AutoTag = styled.span`flex-shrink:0;font-size:0.625rem;font-weight:600;color:#64748B;`;
const FailTag = styled.span`flex-shrink:0;font-size:0.6875rem;font-weight:600;color:#DC2626;`;
const Hint = styled.div`font-size:0.6875rem;color:#64748B;line-height:1.5;`;
const Actions = styled.div`display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;`;
const SkipBtn = styled.button`min-height:32px;padding:5px 12px;background:#FFF;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#475569;cursor:pointer;&:hover:not(:disabled){background:#F8FAFC;}&:disabled{opacity:0.5;cursor:not-allowed;}`;
const InviteBtn = styled.button`min-height:32px;padding:5px 12px;background:#14B8A6;color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer;&:hover:not(:disabled){background:#0D9488;}&:disabled{background:#CBD5E1;cursor:not-allowed;}`;
const ChatLine = styled.div`display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;`;
const ChatLink = styled.button`padding:0;border:none;background:none;font-size:0.6875rem;font-weight:600;color:#0F766E;cursor:pointer;font-family:inherit;text-align:left;&:hover{text-decoration:underline;}`;
const ChatNote = styled.span`font-size:0.6875rem!important;color:#94A3B8!important;line-height:1.4;`;
