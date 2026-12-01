// 청구서 → 팀 채팅방에 참고 카드 (2026-12-01 Fable 설계 권고 · Irene «권고대로»)
//   방 고르기는 공용 ConversationPicker(공유 받기·메시지 전달과 같은 부품) — 새로 그리지 않는다.
//   목록은 서버가 이미 «고객·게스트 없는 팀 방» 만 준다(routes/invoice_chat.js · profileCard.roomRejectReason 한 함수).
//   카드는 id 만 실리고, 방 사람 중 Q bill 권한이 있는 사람만 번호·금액을 본다 — 그것을 창에 적는다.
//   고르기 → 아래 버튼 «‘방’에 공유» 두 단계(누르는 즉시 보내지 않는다).
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../../components/Common/StandardModal';
import ModalActionButton from '../../components/Common/ModalActionButton';
import ConversationPicker, { conversationLabel } from '../../components/Common/ConversationPicker';
import type { ApiConversation } from '../../services/qtalk';
import { listInvoiceTeamRooms, shareInvoiceToTeamRoom, InvoiceChatError } from '../../services/invoiceChat';

interface Props {
  open: boolean;
  businessId: number;
  invoiceId: number;
  onClose: () => void;
  onShared: (room: { id: number; title: string }) => void;
}

export default function InvoiceTeamShareModal({ open, businessId, invoiceId, onClose, onShared }: Props) {
  const { t } = useTranslation('qbill');
  const [convs, setConvs] = useState<ApiConversation[] | null>(null);
  const [picked, setPicked] = useState<ApiConversation | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setConvs(null); setPicked(null); setErr(null);
    listInvoiceTeamRooms(businessId)
      .then((rows) => { if (!cancelled) setConvs(rows as unknown as ApiConversation[]); })
      .catch(() => { if (!cancelled) setConvs([]); });
    return () => { cancelled = true; };
  }, [open, businessId]);

  const send = async () => {
    if (!picked || busy) return;
    setBusy(true); setErr(null);
    try {
      await shareInvoiceToTeamRoom(businessId, invoiceId, picked.id);
      onShared({ id: picked.id, title: conversationLabel(picked) });
    } catch (e) {
      const code = e instanceof InvoiceChatError ? e.code : '';
      setErr(code === 'room_has_external'
        ? t('detail.teamShare.err.external', '고객·게스트가 있는 방에는 공유할 수 없어요') as string
        : code === 'forbidden'
          ? t('detail.teamShare.err.forbidden', '이 방이나 청구서에 권한이 없어요') as string
          : t('detail.teamShare.err.failed', '공유하지 못했어요. 다시 시도해 주세요') as string);
    } finally { setBusy(false); }
  };

  return (
    <StandardModal open={open} onClose={onClose} title={t('detail.teamShare.title', '어느 팀 채팅방에 공유할까요?') as string} size="md"
      footer={(
        <>
          <ModalActionButton onClick={onClose}>{t('common.cancel', { ns: 'common', defaultValue: '취소' })}</ModalActionButton>
          <ModalActionButton variant="primary" data-testid="invoice-team-share-send" disabled={!picked || busy} onClick={() => void send()}>
            {picked
              ? t('detail.teamShare.send', { room: conversationLabel(picked), defaultValue: '‘{{room}}’에 공유' })
              : t('detail.teamShare.sendIdle', '공유')}
          </ModalActionButton>
        </>
      )}>
      <StandardModal.Body>
        <Note data-testid="invoice-team-share-note">
          {t('detail.teamShare.note', '고객·게스트가 없는 팀 방만 보여요. 방 사람 중 청구서 권한이 있는 사람만 번호·금액을 봅니다.')}
        </Note>
        <ConversationPicker convs={convs} selectedId={picked?.id ?? null} disabled={busy} testIdPrefix="invoice-team-share"
          onPick={(c) => { setPicked((cur) => (cur?.id === c.id ? null : c)); setErr(null); }}
          emptyText={t('detail.teamShare.empty', '공유할 수 있는 팀 채팅방이 없어요') as string} />
        {err && <ErrLine role="alert" data-testid="invoice-team-share-error">{err}</ErrLine>}
      </StandardModal.Body>
    </StandardModal>
  );
}

const Note = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5;`;
const ErrLine = styled.div`font-size: 0.8125rem; color: #B91C1C;`;
