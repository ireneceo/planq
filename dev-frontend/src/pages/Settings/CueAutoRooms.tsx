// 자동 일이 켜진 방 목록 + 방별 스위치 — CueAutomationsSection 의 «보기» 가 펼친다.
//   싣는 방은 서버가 «이 사람이 이미 바꿀 수 있는 방» 으로 좁혀 준다. 저장은 채팅 설정과 같은 문(updateConversation · setConversationCue).
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import AutoSaveField from '../../components/Common/AutoSaveField';
import { Switch, SwitchKnob } from '../../components/Common/switchShell';
import { updateConversation, setConversationCue } from '../../services/qtalk';
import { getCueAutomationRooms, type CueAutoRoom, type CueRoomKind } from '../../services/cueAutomations';

interface Props { businessId: number; kind: CueRoomKind; onCount: (delta: number) => void }

export default function CueAutoRooms({ businessId, kind, onCount }: Props) {
  const { t } = useTranslation(['settings', 'qtalk']);
  const [data, setData] = useState<{ rooms: CueAutoRoom[]; others: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let dead = false;
    getCueAutomationRooms(businessId, kind).then((d) => { if (!dead) setData(d); }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, [businessId, kind]);

  if (failed) return <Box><Note role="alert">{t('cueAuto.loadFailed')}</Note></Box>;
  if (!data) return <Box><Note>{t('cue.loading')}</Note></Box>;
  return (
    <Box data-testid={`cue-auto-rooms-${kind}`}>
      {data.rooms.length > 0 && (
        <List>{data.rooms.map((r) => <RoomRow key={r.id} businessId={businessId} kind={kind} room={r} onCount={onCount} />)}</List>
      )}
      {data.rooms.length === 0 && <Note>{t('cueAuto.roomsNone')}</Note>}
      {data.others > 0 && <Note data-testid={`cue-auto-others-${kind}`}>{t('cueAuto.roomsOthers', { count: data.others })}</Note>}
    </Box>
  );
}

function RoomRow({ businessId, kind, room, onCount }: Props & { room: CueAutoRoom }) {
  const { t } = useTranslation(['settings', 'qtalk']);
  const [on, setOn] = useState(true);
  const want = useRef(true);
  const saved = useRef(true);
  const name = room.is_team ? t('qtalk:team.name') : room.name || t('qtalk:fallback.noName');
  const save = async () => {
    const next = want.current;
    if (next === saved.current) return;
    try {
      // 다시 켤 때는 끄기 전 방식으로 — «따름» 이던 방을 «바로 답변» 으로 바꿔 놓지 않는다
      if (kind === 'reply') await setConversationCue(businessId, room.id, next ? room.room_mode || 'inherit' : 'off');
      else await updateConversation(room.id, kind === 'extract' ? { auto_extract_enabled: next } : { translation_enabled: next });
      saved.current = next;
      onCount(next ? 1 : -1);
    } catch (e) {
      want.current = saved.current; setOn(saved.current);
      throw e;
    }
  };
  return (
    <Item>
      <Names>
        <RoomName>{name as string}</RoomName>
        {room.project_name && <Project>{room.project_name}</Project>}
      </Names>
      <AutoSaveField type="toggle" onSave={save}>
        <Switch type="button" role="switch" aria-checked={on} aria-label={name as string} $on={on} data-testid={`cue-auto-room-${kind}-${room.id}`}
          onClick={() => { want.current = !want.current; setOn(want.current); }}>
          <SwitchKnob $on={on} />
        </Switch>
      </AutoSaveField>
    </Item>
  );
}

const Box = styled.div`margin-top: 10px; padding: 4px 12px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;`;
const List = styled.ul`list-style: none; margin: 0; padding: 0; max-height: 320px; overflow-y: auto; overscroll-behavior: contain;`;
const Item = styled.li`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; padding: 6px 4px 6px 0;
  & + & { border-top: 1px solid #E2E8F0; }
`;
const Names = styled.div`min-width: 0; display: flex; flex-direction: column; gap: 1px;`;
const RoomName = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
const Project = styled.span`font-size: 0.75rem; color: #64748B; overflow-wrap: anywhere;`;
const Note = styled.p`margin: 0; padding: 8px 0; font-size: 0.75rem; line-height: 1.5; color: #64748B;`;
