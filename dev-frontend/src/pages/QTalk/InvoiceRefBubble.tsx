// 팀 방의 «청구서» 참고 카드 — 서버 routes/invoice_chat.js (2026-12-01 Fable 설계 권고)
//   메시지에는 invoice_id 만 있다. 번호·금액·상태는 볼 때 서버가 **보는 사람의 Q bill 읽기 권한으로** 다시 준다
//   (권한 없는 멤버에게는 금액도 번호도 없다). 상태는 지금 값이라 결제·취소가 저절로 따라온다.
//   누르면 Q bill 의 그 청구서를 새 탭으로(대화를 잃지 않게). 고객 방에 가는 «결제 요청» 카드(card_type invoice)와 다르다.
//   상태 셋 다 보이게 그린다(ok / no_permission / not_available) — 모르는 값을 기본값으로 떨어뜨리지 않는다.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { tabStore } from '../../stores/tabStore';
import { getInvoiceRefCard, type InvoiceRefState, type InvoiceRefView } from '../../services/invoiceChat';
import { SharedCard, SharedCardIcon, DocCardBody, DocCardTitle, DocCardLabel, DocCardArrow } from './chatCardShell';

interface Props { businessId: number; invoiceId: number }

const InvoiceRefBubble: React.FC<Props> = ({ businessId, invoiceId }) => {
  const { t } = useTranslation('qtalk');
  const { t: tBill } = useTranslation('qbill');
  const [res, setRes] = useState<{ state: InvoiceRefState; view: InvoiceRefView | null } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setRes(null); setFailed(false);
    getInvoiceRefCard(businessId, invoiceId)
      .then((r) => { if (alive) setRes(r); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [businessId, invoiceId]);

  const state = failed ? 'load_failed' : res ? res.state : 'loading';
  let title: string;
  let sub: string | null = null;
  let open: (() => void) | null = null;
  if (state === 'ok' && res?.view) {
    const v = res.view;
    const amount = v.currency === 'KRW'
      ? t('chat.invoiceRef.krw', { amount: Number(v.grand_total).toLocaleString('ko-KR'), defaultValue: '{{amount}}원' })
      : `${v.currency} ${Number(v.grand_total).toLocaleString()}`;
    title = v.title || v.invoice_number;
    const statusLabel = tBill(`invoices.status.${v.status}`, { defaultValue: v.status });
    sub = [v.invoice_number, amount, statusLabel].filter(Boolean).join(' · ');
    open = () => tabStore.openInNewTab(`/bills?tab=invoices&invoice=${v.id}`);
  } else if (state === 'no_permission') {
    title = t('chat.invoiceRef.noPermission', '청구서 — 볼 권한이 없어요');
  } else if (state === 'not_available') {
    title = t('chat.invoiceRef.notAvailable', '지금은 볼 수 없는 청구서 (삭제됨)');
  } else if (state === 'load_failed') {
    title = t('chat.invoiceRef.loadFailed', '청구서를 불러오지 못했어요');
  } else {
    title = '…';
  }

  return (
    <SharedCard type="button" data-testid="chat-invoice-ref-card" data-state={state} disabled={!open}
      aria-busy={state === 'loading' ? true : undefined}
      onClick={() => { if (open) open(); }}>
      <SharedCardIcon $tone="task">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /><line x1="6" y1="15" x2="10" y2="15" />
        </svg>
      </SharedCardIcon>
      <DocCardBody>
        <DocCardTitle>{title}</DocCardTitle>
        <DocCardLabel>{t('chat.invoiceRef.label', '청구서 · 팀 공유')}{sub && <> · {sub}</>}</DocCardLabel>
      </DocCardBody>
      {open && (
        <DocCardArrow>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="9 18 15 12 9 6" /></svg>
        </DocCardArrow>
      )}
    </SharedCard>
  );
};

export default InvoiceRefBubble;
