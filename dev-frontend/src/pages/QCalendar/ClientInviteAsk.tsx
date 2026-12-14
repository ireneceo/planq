// 상세에서 고객 참석자를 넣을 때 «초대 메일을 보낼까요?»(2026-12-14 · Fable 검증 FAIL 2 · 설계 B «새로 들어온 고객 = 초대 메일»)
//   받는 주소는 새 일정 창과 같은 미리보기(POST …/invite/:biz/preview — 서버 발송과 같은 함수)에서 받아 확인창에 적는다.
//   주소가 없는 고객이면 묻지 않고 그냥 넣는다(보낼 곳이 없다). 세 갈래: [취소](안 넣음) · [메일 없이 추가] · [추가하고 메일 보내기].
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { previewEventInvite } from '../../services/calendar';
import type { CalendarEvent } from './types';

export type AddInviteChoice = { client_mail: true; confirmed: Array<{ client_id: number; email: string }> };
type Ask = { name: string; email: string; clientId: number; resolve: (v: AddInviteChoice | undefined | 'cancel') => void };

export function useClientInviteAsk(event: CalendarEvent | null) {
  const { t } = useTranslation('qcalendar');
  const [ask, setAsk] = useState<Ask | null>(null);
  const askFor = useCallback(async (clientId: number): Promise<AddInviteChoice | undefined | 'cancel'> => {
    if (!event || event.booking_status) return undefined;
    try {
      const p = await previewEventInvite(event.business_id, { client_ids: [clientId], project_id: event.project_id ?? null });
      const c = p.clients.find((x) => x.client_id === clientId);
      if (!c?.email) return undefined;
      return await new Promise((resolve) => setAsk({ name: c.name, email: c.email as string, clientId, resolve }));
    } catch { return undefined; }
  }, [event]);
  const done = (v: AddInviteChoice | undefined | 'cancel') => { const r = ask?.resolve; setAsk(null); r?.(v); };
  const dialog = ask ? (
    <ConfirmDialog isOpen variant="info" zIndex={2150}
      title={t('invite.addTitle')}
      message={t('invite.addLead', { target: `${ask.name} <${ask.email}>` })}
      confirmText={t('invite.addSend')} secondaryText={t('invite.addOnly')} cancelText={t('notify.cancel')}
      onConfirm={() => done({ client_mail: true, confirmed: [{ client_id: ask.clientId, email: ask.email }] })}
      onSecondary={() => done(undefined)}
      onClose={() => done('cancel')} />
  ) : null;
  return { askFor, dialog };
}
