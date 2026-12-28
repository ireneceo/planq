// 청구서 상세 — 발행자 액션 줄 (2026-12-01 Irene «버튼이 너무 많긴 한데» · Fable 설계 권고 · Irene «권고대로»)
//
//   옛 줄은 상태에 따라 버튼이 최대 11개였다. 지금은 넷: [주 버튼] [보내기 ▾] [편집] [⋯]
//     · 주 버튼(상태별 하나) — 초안: 발송 / 결제 전: 결제 완료 / 그 밖: 없음
//     · 보내기 ▾ — 고객 채팅방에 올리기 · 메일 다시 보내기 · 결제 독촉 · 링크 복사 · 팀 채팅방에 공유 · 나에게 미리보기
//     · ⋯ — 복사 · PDF · 결제 취소 · 청구 취소 · 삭제(맨 아래, 빨강)
//   메뉴는 공용 OverflowMenu(글자 라벨·화면 안 자리). 항목을 늘릴 때 여기 배열에만 더한다.
//
//   ★ 고객 채팅방 올리기는 추적 발송(서버 routes/invoice_chat.js → invoiceDelivery) — 발송 칩·이력에 남는다.
//     방 이름을 확인 창에 적는다(외부 발송 규칙). 이미 그 방에 카드가 있으면 «다시 올릴까요?» 로 따로 묻는다.
//   ★ 초안 «발송» 은 채팅방이 있으면 메일·채팅 둘 다 / 메일만 을 고르게 한다(새 청구서 창의 채팅 체크와 같은 선택).
//     옛 드로어는 채팅을 고를 길이 없었다(send_chat:false 고정).
//   ★ 권한은 서버가 본다 — 여기는 보이고 안 보이고만(발송·결제 표시는 대표 전용 = isOwner).
import { useEffect, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import OverflowMenu, { type OverflowItem } from '../../components/Common/OverflowMenu';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { CheckIcon } from '../../components/Common/Icons';
import type { ApiInstallment, ApiInvoice } from '../../services/invoices';
import type { PayStep, ReceiptStep } from './invoiceNextActions';
import { getInvoiceChatTarget, postInvoiceToCustomerChat, InvoiceChatError, type InvoiceChatTarget } from '../../services/invoiceChat';
import { useMailSender } from '../../components/Common/MailSenderLine';
import { mailSenderText } from '../../services/mailSender';
import InvoiceTeamShareModal from './InvoiceTeamShareModal';

type Note = { tone: 'ok' | 'warn'; text: string };
type Ask = { title: string; message: string; confirmText?: string; secondaryText?: string; onConfirm: () => void; onSecondary?: () => void };

interface Props {
  invoice: ApiInvoice;
  isOwner: boolean;
  isSplit: boolean;
  /** 받는 사람 메일(없으면 null) — 확인 창에 적는다 */
  sendEmail: string | null;
  /** 메일 참조(서버 값) — 확인 창에 적고, 보낼 때 cc_confirmed 로 같이 보낸다(서버가 다르면 409) */
  ccEmails: string[];
  shareUrl: string | null;
  linkCopied: boolean;
  busy: { send: boolean; preview: boolean; resend: boolean; remind: boolean; pdf: boolean; dup: boolean; status: boolean };
  onEdit?: () => void;
  onDuplicate: () => void;
  onSend: (opts: { send_email: boolean; send_chat: boolean; cc_confirmed?: string[] }) => void;
  onPreview: () => void;
  onDelete: () => void;
  onCopyLink: () => void;
  onDownloadPdf: () => void;
  /** 결제 완료로 표시할 다음 대상(invoiceNextActions.nextPayStep) — 대표가 아니면 null */
  payStep: PayStep | null;
  /** 증빙 발행번호를 넣을 다음 대상(nextReceiptStep) — 대표가 아니면 null */
  receiptStep: ReceiptStep | null;
  onMarkPaid: (ins: ApiInstallment | null) => void;
  onReceipt: (step: ReceiptStep) => void;
  onUnmarkPaid: () => void;
  onResend: (ccConfirmed: string[]) => void;
  onRemind: (ccConfirmed: string[]) => void;
  onCancel: () => void;
}

const LIVE = ['sent', 'partially_paid', 'overdue'];
const daysSinceIso = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));

export default function InvoiceIssuerActions(p: Props) {
  const { t } = useTranslation('qbill');
  const inv = p.invoice;
  const [target, setTarget] = useState<InvoiceChatTarget | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);

  // 고객 방이 어디인지·이미 카드가 있는지 — 발송 결과(채팅 칩)가 바뀌면 다시 묻는다
  const chatDeliveryStatus = inv.meta?.chat_delivery?.status || null;
  useEffect(() => {
    let alive = true;
    getInvoiceChatTarget(inv.business_id, inv.id)
      .then((r) => { if (alive) setTarget(r); })
      .catch(() => { if (alive) setTarget(null); });
    return () => { alive = false; };
  }, [inv.business_id, inv.id, inv.status, chatDeliveryStatus]);

  const room = target?.conversation ? (target.conversation.title || t('detail.chatPost.roomFallback', '고객 대화방') as string) : null;

  // 참조 한 줄 — 확인 창 문구 끝에 붙인다(외부 발송은 어디로 가는지 주소를 적는다). 없으면 빈 문자열
  const cc = p.ccEmails;
  const sender = useMailSender(inv.business_id, p.isOwner);
  const senderText = mailSenderText(t, sender);
  const senderLine = senderText ? `\n\n${senderText}` : '';
  const ccLine = cc.length ? `\n${t('cc.confirmLine', { list: cc.join(', '), defaultValue: '참조: {{list}}' })}` : '';

  // ── 초안 발송: 채팅방이 있으면 «메일·채팅 모두» / «메일만» ─────────────
  const askSend = () => {
    const email = p.sendEmail;
    // 결제 기한이 이미 지났으면 보내자마자 «연체» 가 된다 — 보내기 전에 알린다(2026-12-15 Fable 점검 ⑤)
    //   분할이면 회차 기한으로 본다(서버 services/invoiceOverdue 와 같은 규칙 — 첫 회차에 기한이 없으면 청구서 기한)
    const ymd = (v?: string | null) => (v ? String(v).split('T')[0] : null);
    const insts = inv.installment_mode === 'split' ? (inv.installments || []).filter(i => i.status !== 'canceled' && i.status !== 'paid') : [];
    const due = insts.length
      ? insts.map((i, idx) => ymd(i.due_date) || (idx === 0 ? ymd(inv.due_date) : null)).filter((d): d is string => !!d).sort()[0] || null
      : ymd(inv.due_date);
    const now = new Date(); const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const dueWarn = due && due < todayYmd ? `${t('detail.confirm.duePassed', { date: due, defaultValue: '⚠ 결제 기한({{date}})이 이미 지났습니다. 보내면 바로 «연체» 로 보입니다. 아래 «날짜» 에서 기한을 먼저 고칠 수 있어요.' })}\n\n` : '';
    if (room && email) {
      setAsk({
        title: t('detail.confirm.sendTitle', '청구서 발송') as string,
        message: `${dueWarn}${t('detail.confirm.sendMsgBoth', { email, room, defaultValue: '보낼 곳\n· 메일: {{email}}\n· 채팅: «{{room}}» 방\n\n보낸 뒤에는 되돌릴 수 없습니다.' })}${ccLine}${senderLine}`,
        confirmText: t('detail.confirm.sendBoth', '메일·채팅 모두') as string,
        secondaryText: t('detail.confirm.sendMailOnly', '메일만') as string,
        onConfirm: () => { setAsk(null); p.onSend({ send_email: true, send_chat: true, cc_confirmed: cc }); },
        onSecondary: () => { setAsk(null); p.onSend({ send_email: true, send_chat: false, cc_confirmed: cc }); },
      });
    } else if (room) {
      setAsk({
        title: t('detail.confirm.sendTitle', '청구서 발송') as string,
        message: `${dueWarn}${t('detail.confirm.sendMsgChatOnly', { room, defaultValue: '이 고객은 이메일 주소가 없어 «{{room}}» 방에 청구서 카드로만 보냅니다. 계속할까요?' })}`,
        onConfirm: () => { setAsk(null); p.onSend({ send_email: false, send_chat: true }); },
      });
    } else {
      setAsk({
        title: t('detail.confirm.sendTitle', '청구서 발송') as string,
        message: dueWarn + (email
          ? `${t('detail.confirm.sendMsgTo', { email, defaultValue: '{{email}} 로 청구서 메일을 보냅니다. 보낸 뒤에는 되돌릴 수 없습니다. 계속할까요?' })}${ccLine}${senderLine}`
          : t('detail.confirm.sendMsgNoEmail', '이 고객은 이메일 주소가 없어 메일은 나가지 않습니다. 계속할까요?')) as string,
        onConfirm: () => { setAsk(null); p.onSend({ send_email: true, send_chat: false, cc_confirmed: cc }); },
      });
    }
  };

  // ── 메일 다시 보내기·결제 독촉 — 받는 사람·참조를 적고 묻는다(참조가 붙으면 받는 사람이 늘어나는 외부 발송 · Fable 2026-12-03 ⑥)
  const askMail = (kind: 'resend' | 'remind') => {
    const email = p.sendEmail || '';
    setAsk({
      title: (kind === 'resend' ? t('cc.resendTitle', '메일 다시 보내기') : t('cc.remindTitle', '결제 독촉 보내기')) as string,
      message: `${t('cc.confirmTo', { email, defaultValue: '받는 사람: {{email}}' })}${ccLine}${senderLine}\n\n${t('cc.confirmAsk', '이 주소로 보낼까요?')}`,
      confirmText: t('cc.confirmSend', '보내기') as string,
      onConfirm: () => { setAsk(null); if (kind === 'resend') p.onResend(cc); else p.onRemind(cc); },
    });
  };

  // ── 고객 채팅방에 올리기 ─────────────────────────────────────────
  const postChat = async (force: boolean) => {
    if (chatBusy) return;
    setChatBusy(true); setNote(null);
    try {
      const r = await postInvoiceToCustomerChat(inv.business_id, inv.id, force);
      setNote({ tone: 'ok', text: t('detail.chatPost.queued', { room: r.conversation.title || room || '', defaultValue: '«{{room}}» 방에 올리는 중입니다' }) as string });
    } catch (e) {
      const code = e instanceof InvoiceChatError ? e.code : '';
      if (code === 'already_posted') { askChat(true); return; }   // 그 사이 다른 창에서 올렸다 — 다시 물어본다
      setNote({ tone: 'warn', text: (code === 'no_conversation'
        ? t('detail.chatPost.noRoom', '이 고객과 연결된 대화방이 없어요')
        : code === 'not_postable'
          ? t('detail.chatPost.notPostable', '초안·취소된 청구서는 고객 방에 올릴 수 없어요')
          : code === 'forbidden'
            ? t('detail.chatPost.forbidden', '청구서 쓰기 권한이 없어요')
            : t('detail.chatPost.failed', '올리지 못했어요. 잠시 후 다시 시도해 주세요')) as string });
    } finally { setChatBusy(false); }
  };
  // ── 다른 고객과 같이 쓰는 방 — 사람이 그 방 고객 이름을 보고 고를 때만(docs/CUSTOMER_ROOM_CREATION_DESIGN.md §3) ──
  const sharedRoom = target?.reason === 'room_shared' ? (target.shared_rooms || [])[0] || null : null;
  const postShared = async (sr: NonNullable<typeof sharedRoom>) => {
    if (chatBusy) return;
    setChatBusy(true); setNote(null);
    try {
      const ids = sr.customers.map((c) => Number(c.client_id) || 0);
      const r = await postInvoiceToCustomerChat(inv.business_id, inv.id, true, { conversation_id: sr.id, shared_confirmed: ids });
      setNote({ tone: 'ok', text: t('detail.chatPost.queued', { room: r.conversation.title || sr.title || '', defaultValue: '«{{room}}» 방에 올리는 중입니다' }) as string });
    } catch (e) {
      const code = e instanceof InvoiceChatError ? e.code : '';
      setNote({ tone: 'warn', text: (code === 'room_shared'
        ? t('detail.chatPost.sharedChanged', '그 사이 방의 고객이 바뀌었어요. 다시 확인해 주세요')
        : code === 'forbidden'
          ? t('detail.chatPost.forbidden', '청구서 쓰기 권한이 없어요')
          : t('detail.chatPost.failed', '올리지 못했어요. 잠시 후 다시 시도해 주세요')) as string });
    } finally { setChatBusy(false); }
  };
  const askShared = () => {
    if (!sharedRoom) return;
    const names = sharedRoom.customers.map((c) => c.name).filter(Boolean).join(', ');
    setAsk({
      title: t('detail.chatPost.title', '고객 채팅방에 올리기') as string,
      message: t('detail.chatPost.askShared', { room: sharedRoom.title || '', names, defaultValue: '«{{room}}» 방에는 다른 고객({{names}})도 있어요. 이 청구서(금액 포함)를 그 고객도 보게 됩니다. 올릴까요?' }) as string,
      onConfirm: () => { setAsk(null); void postShared(sharedRoom); },
    });
  };
  const askChat = (already: boolean) => {
    if (!room) return;
    setAsk({
      title: t('detail.chatPost.title', '고객 채팅방에 올리기') as string,
      message: (already
        ? t('detail.chatPost.askAgain', { room, defaultValue: '«{{room}}» 방에 이 청구서가 이미 있어요. 한 번 더 올릴까요?\n(고객에게 따로 알림은 다시 가지 않아요)' })
        : t('detail.chatPost.ask', { room, defaultValue: '«{{room}}» 방에 청구서 카드를 올립니다. 방에 있는 고객·멤버 모두가 봅니다. 계속할까요?' })) as string,
      onConfirm: () => { setAsk(null); void postChat(already); },
    });
  };

  // ── 상태별 주 버튼 ─────────────────────────────────────────────
  const isDraft = inv.status === 'draft';
  const isCanceled = inv.status === 'canceled';
  const live = LIVE.includes(inv.status);
  const canSendTo = !!(inv.client_id || inv.recipient_email);
  let primary: ReactNode = null;
  if (p.isOwner && isDraft) {
    primary = (
      <Btn $primary data-testid="invoice-send" onClick={askSend} disabled={p.busy.send || !canSendTo}
        title={(canSendTo ? t('detail.send.hint', '고객에게 청구서를 발송합니다') : t('detail.send.noRecipient', '받는 사람이 없어 발송할 수 없습니다')) as string}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        {p.busy.send ? t('detail.send.sending', '보내는 중…') : t('detail.send.action', '발송')}
      </Btn>
    );
  } else if (p.payStep) {
    // 분할이면 아직 안 낸 가장 앞 회차를 이름으로 — 2026-12-15 전에는 분할에 주 버튼이 없어 회차 ⋮ 뿐이었다(그마저 안 눌렸다)
    const ins = p.payStep.installment;
    primary = (
      <Btn $primary data-testid="invoice-mark-paid" onClick={() => p.onMarkPaid(ins)} disabled={p.busy.status} title={t('detail.markPaid.hint', '입금 확인 후 결제 완료로 표시') as string}>
        <CheckIcon size={13} style={{ verticalAlign: '-1px' }} />
        {ins ? t('quick.markPaidInst', { no: ins.installment_no, defaultValue: '{{no}}차 결제 완료' }) : t('detail.markPaid.action', '결제 완료')}
      </Btn>
    );
  }
  // 증빙 발행번호 — 결제 완료와 나란히 하는 일이라 머리줄에 같이 선다(Irene 2026-12-15 «병행하는 일»)
  const rs = p.receiptStep;
  const receiptBtn = rs ? (
    <Btn data-testid="invoice-receipt-quick" onClick={() => p.onReceipt(rs)} disabled={p.busy.status}>
      {rs.kind === 'cash'
        ? t('quick.cashNo', '현금영수증 번호 입력')
        : rs.installment ? t('quick.taxNoInst', { no: rs.installment.installment_no, defaultValue: '{{no}}차 세금계산서 발행' }) : t('quick.taxIssue', '세금계산서 발행')}
    </Btn>
  ) : null;

  // ── 보내기 ▾ ─────────────────────────────────────────────────
  const chatReason = !target ? null
    : target.reason === 'no_conversation' || target.reason === 'no_client' ? t('detail.chatPost.reasonNoRoom', '연결된 대화방 없음')
      : target.reason === 'room_shared' ? t('detail.chatPost.reasonShared', '다른 고객과 같은 방')
        : null;
  const sendItems: OverflowItem[] = [];
  if (!isDraft && !isCanceled) {
    sendItems.push({
      key: 'chat', testId: 'invoice-send-menu-chat',
      label: chatBusy ? t('detail.chatPost.busy', '올리는 중…') as string
        : `${t('detail.chatPost.menu', '고객 채팅방에 올리기')}${chatReason ? ` (${chatReason})` : target?.already_posted ? ` (${t('detail.chatPost.menuAgain', '이미 있음')})` : ''}`,
      disabled: chatBusy || !(target?.can_post || target?.can_post_shared),
      onClick: () => (target?.can_post ? askChat(!!target?.already_posted) : askShared()),
    });
  }
  if (!isDraft && !isCanceled && canSendTo) {
    sendItems.push({
      key: 'resend', testId: 'invoice-send-menu-resend', disabled: p.busy.resend,
      // 언제 마지막으로 보냈는지는 메뉴 글자에 붙인다(옛 버튼은 마우스를 올려야 보였다)
      label: p.busy.resend ? t('detail.resend.sending', '보내는 중…') as string
        : `${t('detail.resend.menu', '메일 다시 보내기')}${inv.meta?.last_resent_at ? ` (${t('detail.resend.lastSent', { days: daysSinceIso(inv.meta.last_resent_at), defaultValue: '최근 재발송 · {{days}}일 전' })})` : ''}`,
      onClick: () => askMail('resend'),
    });
  }
  if (live && inv.client_id) {
    sendItems.push({
      key: 'remind', testId: 'invoice-send-menu-remind', disabled: p.busy.remind,
      label: p.busy.remind ? t('detail.reminder.sending', '보내는 중…') as string
        : `${t('detail.reminder.action', '결제 독촉 보내기')}${inv.meta?.last_reminder_at ? ` (${t('detail.reminder.lastSent', { days: daysSinceIso(inv.meta.last_reminder_at), defaultValue: '최근 발송 · {{days}}일 전' })})` : ''}`,
      onClick: () => askMail('remind'),
    });
  }
  sendItems.push({
    key: 'link', testId: 'invoice-send-menu-link', disabled: !p.shareUrl, dividerBefore: sendItems.length > 0,
    label: (p.linkCopied ? t('detail.header.actions.linkCopied', '복사됨') : t('detail.header.actions.copyLink', '링크 복사')) as string,
    onClick: p.onCopyLink,
  });
  sendItems.push({
    key: 'team', testId: 'invoice-send-menu-team',
    label: t('detail.teamShare.menu', '팀 채팅방에 공유') as string,
    onClick: () => setTeamOpen(true),
  });
  if (p.isOwner && isDraft) {
    sendItems.push({
      key: 'preview', testId: 'invoice-send-menu-preview', disabled: p.busy.preview,
      label: p.busy.preview ? t('detail.preview.busy', '보내는 중…') as string : t('detail.preview.btn', '나에게 미리보기') as string,
      onClick: p.onPreview,
    });
  }

  // ── ⋯ ─────────────────────────────────────────────────────────
  const moreItems: OverflowItem[] = [
    { key: 'dup', testId: 'invoice-duplicate', disabled: p.busy.dup,
      label: (p.busy.dup ? t('detail.header.actions.duplicating', '복사 중…') : t('detail.header.actions.duplicate', '복사')) as string, onClick: p.onDuplicate },
    { key: 'pdf', testId: 'invoice-more-pdf', disabled: p.busy.pdf,
      label: (p.busy.pdf ? t('detail.header.actions.pdfBusy', 'PDF 생성 중…') : t('detail.header.actions.downloadPdf', 'PDF 다운로드')) as string, onClick: p.onDownloadPdf },
  ];
  if (p.isOwner && !p.isSplit && inv.status === 'paid') {
    moreItems.push({ key: 'unpaid', testId: 'invoice-more-unpaid', disabled: p.busy.status, label: t('detail.unmarkPaid.action', '결제 취소') as string, onClick: p.onUnmarkPaid });
  }
  if (!isCanceled) {
    moreItems.push({ key: 'cancel', testId: 'invoice-more-cancel', disabled: p.busy.status, label: t('detail.header.actions.cancel', '청구 취소') as string, onClick: p.onCancel });
  }
  if (isDraft || isCanceled) {
    moreItems.push({ key: 'delete', testId: 'invoice-more-delete', danger: true, dividerBefore: true, label: t('detail.header.actions.delete', '삭제') as string, onClick: p.onDelete });
  }

  return (
    <>
      <Row data-testid="invoice-issuer-actions">
        {primary}
        {receiptBtn}
        <OverflowMenu items={sendItems} align="start" label={t('detail.sendMenu.label', '보내기') as string}
          triggerLabel={t('detail.sendMenu.label', '보내기') as string} data-testid="invoice-send-menu" />
        {(isDraft || isCanceled) && p.onEdit && (
          <Btn data-testid="invoice-edit" onClick={p.onEdit}>
            {isCanceled ? t('detail.header.actions.editReissue', '편집·재발행') : t('detail.header.actions.edit', '편집')}
          </Btn>
        )}
        <OverflowMenu items={moreItems} label={t('detail.moreMenu.label', '더보기') as string} data-testid="invoice-more-menu" />
      </Row>
      {note && <NoteLine $tone={note.tone} data-testid="invoice-chat-note">{note.text}</NoteLine>}
      {ask && (
        <ConfirmDialog isOpen title={ask.title} message={ask.message} variant="info"
          confirmText={ask.confirmText} secondaryText={ask.secondaryText} onSecondary={ask.onSecondary}
          onConfirm={ask.onConfirm} onClose={() => setAsk(null)} />
      )}
      <InvoiceTeamShareModal open={teamOpen} businessId={inv.business_id} invoiceId={inv.id} onClose={() => setTeamOpen(false)}
        onShared={(r) => { setTeamOpen(false); setNote({ tone: 'ok', text: t('detail.teamShare.done', { room: r.title, defaultValue: '«{{room}}» 방에 공유했어요' }) as string }); }} />
    </>
  );
}

// 한 줄 안의 컨트롤은 같은 높이(36 / 폰 44) — OverflowMenu 트리거와 맞춘다
const Row = styled.div`display: flex; gap: 6px; margin-top: 14px; flex-wrap: wrap; align-items: center;`;
const Btn = styled.button<{ $primary?: boolean }>`
  display: inline-flex; align-items: center; gap: 5px; height: 36px;
  padding: 0 12px; font-size: 0.8125rem; font-weight: 600;
  background: ${(x) => (x.$primary ? '#14B8A6' : '#fff')};
  color: ${(x) => (x.$primary ? '#fff' : '#334155')};
  border: 1px solid ${(x) => (x.$primary ? '#14B8A6' : '#E2E8F0')};
  border-radius: 8px; cursor: pointer; transition: all 0.15s;
  &:hover:not(:disabled) { background: ${(x) => (x.$primary ? '#0D9488' : '#F8FAFC')}; border-color: ${(x) => (x.$primary ? '#0D9488' : '#CBD5E1')}; }
  &:disabled { opacity: 0.5; cursor: default; }
  @media (max-width: 640px) { height: 44px; }
`;
const NoteLine = styled.div<{ $tone: 'ok' | 'warn' }>`
  margin-top: 8px; font-size: 0.75rem; font-weight: 500;
  color: ${(x) => (x.$tone === 'ok' ? '#047857' : '#B45309')};
`;
