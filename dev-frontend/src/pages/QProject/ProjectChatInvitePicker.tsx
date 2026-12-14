/**
 * 프로젝트 멤버를 추가한 뒤 «채팅방에도 초대할까요?» 를 고르게 돕는 상자 (2026-12-14, Irene
 * «프로젝트에 멤버나 고객 추가할 때 채팅방에도 할지 체크하게 … 자동 아닌 게 맞는 것 같긴 해»).
 *
 * - «자동 참여» 가 켜진 방은 서버가 이미 넣었다(services/project_channel.joinProjectMemberToChannels,
 *   docs/PROJECT_ROOM_MEMBERSHIP_DESIGN.md) — 잠긴 체크로 보여 주기만 한다.
 * - 나머지(고객 채팅·따로 만든 채팅)는 **꺼진 채** 체크박스. 기본값 꺼짐 = 자동 아님.
 * - [초대] = 고른 방마다 기존 문 `POST /api/conversations/:biz/:id/participants` (접근 술어·감사·소켓 신호를 그 문이 한다).
 *   못 넣은 방은 그 줄에 한 줄로 남긴다(삼키지 않는다). 성공 토스트 없음 — 상자가 닫히는 것으로 끝.
 * - 같은 파일에 고객 줄의 «채팅방 상태» 한 줄(ClientChatState)과 고객용 고르기 상자(ClientRoomPicker)도 둔다 —
 *   고객 추가는 방을 새로 만들지 않는다(2026-12-14 · docs/CUSTOMER_ROOM_CREATION_DESIGN.md). 들어갈 방은 사람이 고른다.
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

/** 서버가 판정한 고객의 방(routes/projects.js loadProjectDetail → services/projectClientChat) */
export interface ClientRoomBrief { id: number; title: string | null }

/**
 * 고객 줄 — 그 고객의 채팅방 상태 한 줄. 판정은 서버가 준 chat_rooms·chat_room_on_accept 로만 한다
 *   (conv.client_id 로 스스로 맞추면 사람이 고른 공용 방에서 틀린다 · docs/CUSTOMER_ROOM_CREATION_DESIGN.md §5).
 *   계정 없이 정보만 관리하는 고객은 채팅에 못 들어가니 그리지 않는다.
 */
export const ClientChatState: React.FC<{
  joined: boolean;
  managedOnly: boolean;
  rooms: ClientRoomBrief[] | undefined;
  onAccept: ClientRoomBrief | null | undefined;
  canChoose: boolean;
  onOpen: (convId: number) => void;
  onChoose: () => void;
}> = ({ joined, managedOnly, rooms, onAccept, canChoose, onOpen, onChoose }) => {
  const { t } = useTranslation('qproject');
  if (managedOnly) return null;
  const list = joined ? (rooms || []) : (onAccept ? [onAccept] : []);
  if (list.length) {
    return (
      <ChatLine data-testid="project-client-chat-state" data-state={joined ? 'in_room' : 'on_accept'}>
        <ChatNote>{t('clients.chat.label', '채팅방:')}</ChatNote>
        {list.map((room, i) => (
          <React.Fragment key={room.id}>
            {i > 0 && <ChatNote>,</ChatNote>}
            <ChatLink type="button" onClick={() => onOpen(room.id)}
              title={(joined
                ? t('clients.chat.inRoomTitle', '고객이 이 채팅방에 들어가 있습니다')
                : t('clients.chat.onAcceptTitle', '초대를 수락하면 이 채팅방에 들어갑니다')) as string}>
              {room.title || `#${room.id}`}
            </ChatLink>
          </React.Fragment>
        ))}
        {!joined && <ChatNote>· {t('clients.chat.onAccept', '수락하면 들어갑니다')}</ChatNote>}
      </ChatLine>
    );
  }
  return (
    <ChatLine data-testid="project-client-chat-state" data-state="no_room">
      <ChatNote>{t('clients.chat.noRoom', '채팅방 없음')}</ChatNote>
      {canChoose && (
        <ChatLink type="button" onClick={onChoose} data-testid="project-client-chat-choose">
          {t('clients.chat.choose', '채팅방 정하기')}
        </ChatLink>
      )}
    </ChatLine>
  );
};

interface PickRoom { id: number; title: string | null; customers: { client_id: number | null; name: string; pending: boolean }[] }

/**
 * 고객용 고르기 상자 — 이 고객이 들어갈 고객 채팅방 **하나**를 고른다 (2026-12-14, Irene «고객을 추가한다고 채팅방이 각각
 *   생기면 어떻게 해? 고객은 그냥 통합해서 관리하는 경우가 많고, 1:1 필요하면 따로 만들면 되는데» · docs/CUSTOMER_ROOM_CREATION_DESIGN.md §5).
 * - 줄 = 그 프로젝트의 살아 있는 고객방 + 그 방에 이미 있는 고객 이름(수락 대기 포함). 기본값 **꺼짐**(라디오 미선택).
 * - 다른 고객이 있는 방을 고르면 «서로 보게 됩니다» 힌트. 고객방이 0개면 [고객 채팅방 만들기](기존 대화방 만들기 문).
 * - [정하기] = PUT /api/projects/:id/clients/:pcId/chat-room — 계정 있으면 바로 들어가고, 수락 대기면 기억해 둔다.
 */
export const ClientRoomPicker: React.FC<{
  businessId: number;
  projectId: number;
  projectName: string;
  pcId: number;
  clientId: number | null | undefined;
  clientName: string;
  onClose: (changed: boolean) => void;
}> = ({ businessId, projectId, projectName, pcId, clientId, clientName, onClose }) => {
  const { t } = useTranslation('qproject');
  const [rooms, setRooms] = useState<PickRoom[] | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = React.useCallback(async (select?: number) => {
    try {
      const r = await apiFetch(`/api/projects/${projectId}/customer-rooms`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) throw new Error('load');
      setRooms(j.data || []);
      if (select) setPicked(select);
    } catch { setLoadErr(true); setRooms([]); }
  }, [projectId]);
  React.useEffect(() => { void load(); }, [load]);

  const others = (room: PickRoom) => room.customers.filter((c) => !(clientId && Number(c.client_id) === Number(clientId)));
  const pickedRoom = rooms?.find((r) => r.id === picked) || null;

  // autosave-exempt: 액션 버튼(새 고객 채팅방 만들기)
  const createRoom = async () => {
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/conversations/${businessId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, channel_type: 'customer', title: t('clients.chatPick.newRoomTitle', { defaultValue: '{{project}} 고객', project: projectName }) }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success || !j.data?.id) throw new Error('create');
      await load(Number(j.data.id));
    } catch { setErr(t('clients.chatPick.createFailed', '채팅방을 만들지 못했습니다.') as string); }
    setBusy(false);
  };

  // autosave-exempt: 액션 버튼(고른 방으로 정하기)
  const save = async () => {
    if (busy || !picked) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/projects/${projectId}/clients/${pcId}/chat-room`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: picked }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) {
        setErr(j?.message === 'already_member'
          ? t('clients.chatPick.alreadyMember', '이 사람은 워크스페이스 멤버라 고객으로 넣을 수 없습니다.') as string
          : t('clients.chatPick.saveFailed', '정하지 못했습니다. 다시 시도해 주세요.') as string);
        setBusy(false);
        return;
      }
      setBusy(false);
      onClose(true);
    } catch {
      setErr(t('clients.chatPick.saveFailed', '정하지 못했습니다. 다시 시도해 주세요.') as string);
      setBusy(false);
    }
  };

  const title = t('clients.chatPick.title', { defaultValue: '{{name}}님이 들어갈 채팅방', name: clientName });
  return (
    <Box data-testid="project-client-chat-picker" role="group" aria-label={title as string}>
      <Title>{title}</Title>
      {rooms === null ? <Hint>{t('clients.chatPick.loading', '불러오는 중…')}</Hint> : loadErr ? (
        <Hint role="alert">{t('clients.chatPick.loadFailed', '채팅방 목록을 불러오지 못했습니다.')}</Hint>
      ) : rooms.length === 0 ? (
        <>
          <Hint>{t('clients.chatPick.noRooms', '이 프로젝트에 고객 채팅방이 없습니다.')}</Hint>
          <Actions>
            <InviteBtn type="button" onClick={createRoom} disabled={busy} data-testid="project-client-chat-create">
              {t('clients.chatPick.create', '고객 채팅방 만들기')}
            </InviteBtn>
          </Actions>
        </>
      ) : (
        <List role="radiogroup">
          {rooms.map((room) => {
            const os = others(room);
            return (
              <Row key={room.id} $locked={false}>
                <input type="radio" name={`client-room-${pcId}`} checked={picked === room.id} disabled={busy}
                  onChange={() => setPicked(room.id)} data-testid="project-client-chat-pick-room" data-conv-id={room.id} />
                <RoomCol>
                  <RoomName>{room.title || `#${room.id}`}</RoomName>
                  <RoomCustomers data-testid="project-client-chat-room-customers">
                    {os.length
                      ? t('clients.chatPick.customers', {
                        defaultValue: '고객: {{names}}',
                        names: os.map((c) => (c.pending ? t('clients.chatPick.pendingName', { defaultValue: '{{name}}(수락 대기)', name: c.name }) : c.name)).join(', '),
                      })
                      : t('clients.chatPick.noCustomers', '고객 없음')}
                  </RoomCustomers>
                </RoomCol>
              </Row>
            );
          })}
        </List>
      )}
      {pickedRoom && others(pickedRoom).length > 0 && (
        <Hint data-testid="project-client-chat-shared-hint">{t('clients.chatPick.sharedHint', '이 방의 고객끼리 서로의 대화·파일을 보게 됩니다.')}</Hint>
      )}
      {err && <FailTag role="alert">{err}</FailTag>}
      <Actions>
        <SkipBtn type="button" onClick={() => onClose(false)} disabled={busy} data-testid="project-client-chat-skip">
          {t('clients.chatPick.skip', '건너뛰기')}
        </SkipBtn>
        {rooms !== null && rooms.length > 0 && (
          <InviteBtn type="button" onClick={save} disabled={busy || !picked} data-testid="project-client-chat-set">
            {t('clients.chatPick.set', '정하기')}
          </InviteBtn>
        )}
      </Actions>
    </Box>
  );
};

const Box = styled.div`display:flex;flex-direction:column;gap:8px;padding:10px;background:#F0FDFA;border:1px solid #CCFBF1;border-radius:8px;margin-top:6px;`;
const Title = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;`;
const List = styled.div`display:flex;flex-direction:column;gap:4px;max-height:220px;overflow-y:auto;`;
const Row = styled.label<{ $locked: boolean }>`display:flex;align-items:center;gap:8px;min-height:32px;padding:4px 8px;background:#FFF;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#0F172A;cursor:${(p) => (p.$locked ? 'default' : 'pointer')};
  & input{accent-color:#14B8A6;flex-shrink:0;margin:0;}`;
const RoomName = styled.span`flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const RoomCol = styled.span`flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;& > span{flex:none;}`;
const RoomCustomers = styled.span`font-size:0.6875rem;color:#64748B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const AutoTag = styled.span`flex-shrink:0;font-size:0.625rem;font-weight:600;color:#64748B;`;
const FailTag = styled.span`flex-shrink:0;font-size:0.6875rem;font-weight:600;color:#DC2626;`;
const Hint = styled.div`font-size:0.6875rem;color:#64748B;line-height:1.5;`;
const Actions = styled.div`display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap;`;
const SkipBtn = styled.button`min-height:32px;padding:5px 12px;background:#FFF;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#475569;cursor:pointer;&:hover:not(:disabled){background:#F8FAFC;}&:disabled{opacity:0.5;cursor:not-allowed;}`;
const InviteBtn = styled.button`min-height:32px;padding:5px 12px;background:#14B8A6;color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer;&:hover:not(:disabled){background:#0D9488;}&:disabled{background:#CBD5E1;cursor:not-allowed;}`;
const ChatLine = styled.div`display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px;`;
const ChatLink = styled.button`padding:0;border:none;background:none;font-size:0.6875rem;font-weight:600;color:#0F766E;cursor:pointer;font-family:inherit;text-align:left;&:hover{text-decoration:underline;}`;
const ChatNote = styled.span`font-size:0.6875rem!important;color:#94A3B8!important;line-height:1.4;`;
