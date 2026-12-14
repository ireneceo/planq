// 일정 삭제 확인 줄 — 초대 메일을 받았던 고객이 있으면 «취소 안내 보내기»(기본 켬)와 받을 주소를 적는다(2026-12-14 · Fable 판정 B).
//   주소는 서버 notify-recipients(client_mails)가 준다 — 실제 발송(services/eventClientInvite)과 같은 판정이다. 없으면 아무것도 안 그린다.
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import type { CalendarEvent } from './types';
import type { MailedClient } from './ChangeNotifyDialog';

export type CancelMailChoice = { client_mail: true; confirmed: Array<{ client_id: number; email: string }> };

export default function CancelMailNote({ event, onChange }: { event: CalendarEvent; onChange: (v: CancelMailChoice | undefined) => void }) {
  const { t } = useTranslation('qcalendar');
  const [list, setList] = useState<MailedClient[]>([]);
  const [on, setOn] = useState(true);
  useEffect(() => {
    let alive = true;
    apiFetch(`/api/calendar/by-business/${event.business_id}/${event.id}/notify-recipients`, { method: 'POST' })
      .then((r) => r.json()).then((j) => { if (alive) setList(j?.data?.client_mails || []); })
      .catch(() => { if (alive) setList([]); });
    return () => { alive = false; onChange(undefined); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, event.business_id]);
  useEffect(() => {
    onChange(list.length && on ? { client_mail: true, confirmed: list.map((c) => ({ client_id: c.client_id, email: c.email })) } : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, on]);
  if (!list.length) return null;
  return (
    <Check data-testid="event-delete-cancel-mail">
      <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
      <span>{t('invite.cancelMail')}<br /><small>{list.map((c) => `${c.name} <${c.email}>`).join(', ')}</small></span>
    </Check>
  );
}

const Check = styled.label`
  display:flex;align-items:flex-start;gap:8px;font-size:0.8125rem;color:#334155;cursor:pointer;line-height:1.5;width:100%;
  input{margin-top:3px;flex-shrink:0;} small{color:#64748B;overflow-wrap:anywhere;}
`;
