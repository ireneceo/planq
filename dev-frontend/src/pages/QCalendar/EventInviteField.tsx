// 일정 등록 창 «초대 보내기» 절 (2026-12-14 Irene «초대자에게 바로 내용이랑 화상링크 가야하는데 안물어보고 안가. 이메일이나
//   채팅방에 보내야지» · Fable 판정 B · docs/CALENDAR_INVITE_DESIGN.md).
//   - 멤버(+계정 고객) 앱 알림 — 옛 «참석자에게 알림 보내기»(#462) 그대로.
//   - 고객 메일 — 고객별 받을 주소를 서버 미리보기(services/eventClientInvite.preview)로 보여 준다. 확인창·실제 발송이 같은 함수.
//   - 프로젝트 고객 대화방 — 방이 정확히 하나이고 내가 쓸 수 있을 때만 보인다. 주소 없는 고객이 있으면 기본 켜짐.
//   나 말고 참석자가 1명 이상이면 항상 보인다(옛: 계정 고객만 세서 계정 없는 고객만 고르면 아무것도 안 묻고 안 갔다).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { previewEventInvite, type InvitePreview, type ClientInviteResult } from '../../services/calendar';
import { notifyCountOf } from './AttendeeNotifyField';

export interface InviteValue { send: boolean; message: string; clientMail: boolean; clientChat: boolean }

/** 서버로 보낼 notify — confirmed 는 지금 화면에 보인 주소(서버가 다시 계산해 같은 주소에만 보낸다). */
export function inviteNotifyPayload(v: InviteValue, preview: InvitePreview | null) {
  const confirmed = v.clientMail && preview ? preview.clients.filter((c) => c.email).map((c) => ({ client_id: c.client_id, email: c.email as string })) : [];
  const anyClient = (v.clientMail && confirmed.length > 0) || (v.clientChat && !!preview?.room);
  return {
    send: v.send,
    message: (v.send || anyClient) ? (v.message.trim() || null) : null,
    ...(anyClient ? { client_mail: v.clientMail && confirmed.length > 0, client_chat: v.clientChat && !!preview?.room, room_id: preview?.room?.id ?? null, confirmed } : {}),
  };
}

/** 저장·삭제 뒤 알릴 한 줄 — 몇 명에게 갔는지·못 보낸 사람 수. 보낸 것이 없으면 null. */
export function inviteResultText(t: (k: string, o?: Record<string, unknown>) => string, res: unknown): string | null {
  const r = (res as { client_invite?: ClientInviteResult } | null)?.client_invite;
  if (!r) return null;
  const parts: string[] = [];
  if (r.mail.sent) parts.push(t('invite.resultSent', { count: r.mail.sent }));
  if (r.chat?.posted) parts.push(t('invite.resultChat'));
  const missed = r.mail.skipped.filter((x) => x.reason !== 'already_sent' && x.reason !== 'not_invited').length;
  if (missed) parts.push(t('invite.resultSkipped', { count: missed }));
  return parts.length ? parts.join(' · ') : null;
}

/** 확인창을 띄워야 하나 — 고객에게 실제로 나갈 것이 있을 때만. */
export function inviteNeedsConfirm(v: InviteValue, preview: InvitePreview | null): boolean {
  return !!preview && ((v.clientMail && preview.clients.some((c) => c.email)) || (v.clientChat && !!preview.room));
}

interface Props {
  bizId: number | null | undefined;
  attendeeKeys: string[];
  clients: Array<{ id: number; user_id?: number | null }>;
  myId: number;
  projectId: number | null;
  value: InviteValue;
  onChange: (v: InviteValue) => void;
  onPreview: (p: InvitePreview | null) => void;
}

export default function EventInviteField({ bizId, attendeeKeys, clients, myId, projectId, value, onChange, onPreview }: Props) {
  const { t } = useTranslation('qcalendar');
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(false);
  const chatTouched = useRef(false);
  const memberCount = notifyCountOf(attendeeKeys, clients, myId);
  const clientIds = attendeeKeys.filter((k) => k.startsWith('c:')).map((k) => Number(k.slice(2)));
  const idsKey = clientIds.join(',');
  const others = attendeeKeys.filter((k) => !(k.startsWith('u:') && Number(k.slice(2)) === myId)).length;

  useEffect(() => {
    if (!bizId || !clientIds.length) { setPreview(null); onPreview(null); return; }
    let alive = true;
    setLoading(true);
    const h = setTimeout(() => {
      previewEventInvite(bizId, { client_ids: clientIds, project_id: projectId })
        .then((p) => {
          if (!alive) return;
          setPreview(p); onPreview(p);
          if (!chatTouched.current) onChange({ ...value, clientChat: !!p.room && p.clients.some((c) => !c.email) });
        })
        .catch(() => { if (alive) { setPreview(null); onPreview(null); } })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(h); };
    // value·onChange·onPreview 는 일부러 뺀다 — 고객 목록·프로젝트가 바뀔 때만 다시 묻는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bizId, idsKey, projectId]);

  if (others === 0) return <Hint>{t('form.attendeesHint', { defaultValue: '고른 사람에게 알림이 갑니다. 만든 사람은 항상 받습니다.' }) as string}</Hint>;
  const anyOut = value.send || value.clientMail || value.clientChat;
  return (
    <Wrap data-testid="new-event-invite">
      {memberCount > 0 && (
        <Check>
          <input type="checkbox" checked={value.send} onChange={(e) => onChange({ ...value, send: e.target.checked })}
            data-testid="new-event-notify-attendees" />
          <span>{t('invite.members', { count: memberCount })}</span>
        </Check>
      )}
      {clientIds.length > 0 && (
        <>
          <Check>
            <input type="checkbox" checked={value.clientMail} onChange={(e) => onChange({ ...value, clientMail: e.target.checked })}
              data-testid="new-event-invite-mail" />
            <span>{t('invite.clientMail')}</span>
          </Check>
          {value.clientMail && (
            <List data-testid="new-event-invite-list">
              {loading && !preview && <li>{t('invite.loading')}</li>}
              {preview?.clients.map((c) => (
                <li key={c.client_id} data-testid={`new-event-invite-row-${c.client_id}`}>
                  <b>{c.name}</b>{' · '}
                  {c.email ? <span>{c.email}</span> : <Muted>{t('invite.noEmail')}</Muted>}
                </li>
              ))}
              <Small>{t('invite.clientMailHelp')}</Small>
            </List>
          )}
          {preview?.room && (
            <Check>
              <input type="checkbox" checked={value.clientChat}
                onChange={(e) => { chatTouched.current = true; onChange({ ...value, clientChat: e.target.checked }); }}
                data-testid="new-event-invite-chat" />
              <span>{preview.room.name ? t('invite.chat', { room: preview.room.name }) : t('invite.chatNoName')}</span>
            </Check>
          )}
        </>
      )}
      {anyOut && (
        // draft-exempt: 초대와 함께 보내는 한 줄 — 등록 창 안에서 쓰고 등록과 함께 나간다(창을 닫으면 등록도 없다)
        <Input value={value.message} maxLength={300} onChange={(e) => onChange({ ...value, message: e.target.value })}
          placeholder={t('notify.messagePh') as string} data-testid="new-event-notify-message" />
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display:flex;flex-direction:column;gap:8px;margin-top:6px;`;
const Check = styled.label`
  display:inline-flex;align-items:flex-start;gap:8px;font-size:0.8125rem;color:#334155;cursor:pointer;line-height:1.4;
  input{margin-top:2px;flex-shrink:0;}
`;
const List = styled.ul`
  list-style:none;margin:0 0 0 24px;padding:8px 10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;
  display:flex;flex-direction:column;gap:4px;font-size:0.8125rem;color:#334155;min-width:0;
  li{overflow-wrap:anywhere;}
`;
const Muted = styled.span`color:#B45309;`;
const Small = styled.li`font-size:0.75rem;color:#64748B;`;
const Hint = styled.div`font-size:0.75rem;color:#64748B;margin-top:6px;`;
const Input = styled.input`
  height:36px;padding:0 12px;border:1px solid #E2E8F0;border-radius:8px;font-size:0.8125rem;color:#0F172A;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,0.15);}
`;
