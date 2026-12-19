// 메신저 알림 크레딧 충전(S2) — 대표에게만 · 서버 GET /api/messenger/workspace/:biz 의 topup 한 곳을 읽는다(가격·묶음을 화면이 정하지 않는다)
//   설계 docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-9·10 · §7(S2).
//   흐름: [크레딧 충전] → 묶음 고르기(StandardModal) → 확인 창(금액·유효기간·환불 규칙을 문장으로) → 주문(결제 대기)
//        → 계좌이체 [입금했어요](기존 notify-paid) 또는 [카드로 결제](기존 stripe-checkout) → 입금 확인·카드 웹훅 때 서버가 적립.
//   ★ 잔액은 화면이 늘리지 않는다 — 적립은 서버 착지 한 곳(services/messenger/creditPurchase.markCreditPaid).
import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import StandardModal from '../../components/Common/StandardModal';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import ActionButton from '../../components/Common/ActionButton';
import { notifyPaymentPaid, startStripeCheckout } from '../../services/plan';

export interface TopupPack { code: string; credits: number; currency: string; price: number }
export interface TopupOrder {
  payment_id: number; pack: string; credits: number; amount: number; currency: string;
  status: string; notified: boolean; card_open: boolean; created_at: string | null;
}
export interface TopupView {
  available: boolean;
  blocked_reason: string | null;
  currency: string;
  packs: TopupPack[];
  valid_months: number;
  refund_days: number;
  bank_transfer: boolean;
  card: boolean;
  order: TopupOrder | null;
}
interface Bank { name?: string; account?: string; holder?: string }

interface Props {
  businessId: number;
  topup: TopupView;
  /** 주문·취소 뒤 카드 전체를 다시 읽는다(서버 응답이 정본) */
  onChanged: () => void;
}

const MessengerTopup: React.FC<Props> = ({ businessId, topup, onChanged }) => {
  const { t, i18n } = useTranslation('settings');
  const [pick, setPick] = useState<string | null>(null);      // 모달 열림 = null 아님
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [bank, setBank] = useState<Bank | null>(null);
  const [payer, setPayer] = useState('');
  const [askCancel, setAskCancel] = useState(false);
  const order = topup.order;
  const cardBack = typeof window !== 'undefined' && /[?&]stripe=success\b/.test(window.location.search);

  // 계좌 안내 — 열린 원화 주문이 있을 때만 읽는다(요금제 화면과 같은 /api/plan/bank-info)
  useEffect(() => {
    if (!order || order.currency !== 'KRW' || order.notified) return;
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch('/api/plan/bank-info');
        const j = await r.json();
        if (alive && j.success && j.data) setBank(j.data as Bank);
      } catch { /* 계좌가 없으면 카드만 */ }
    })();
    return () => { alive = false; };
  }, [order]);

  const num = (n: number) => n.toLocaleString(i18n.language === 'en' ? 'en-US' : 'ko-KR');
  const money = (amount: number, cur: string) => (cur === 'KRW'
    ? t('notifications.messenger.topup.krw', { amount: num(amount) })
    : `${cur === 'USD' ? '$' : `${cur} `}${num(amount)}`) as string;
  const errText = (code: string) => t(`notifications.messenger.topup.err.${code}`, { defaultValue: t('notifications.messenger.err.generic') as string }) as string;
  const chosen = topup.packs.find((p) => p.code === pick) || null;

  const createOrder = async () => {
    if (!chosen || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/messenger/workspace/${businessId}/credit-orders`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pack: chosen.code }),
      });
      const j = await r.json();
      if (!j.success) { setErr(errText(j.message)); return; }
      setPick(null);
      onChanged();
    } catch { setErr(errText('generic')); }
    finally { setBusy(false); }
  };

  const cancelOrder = async () => {
    if (!order || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/messenger/workspace/${businessId}/credit-orders/${order.payment_id}`, { method: 'DELETE' });
      const j = await r.json();
      if (!j.success) { setErr(errText(j.message)); return; }
      onChanged();
    } catch { setErr(errText('generic')); }
    finally { setBusy(false); }
  };

  const notifyPaid = async () => {
    if (!order || busy) return;
    setBusy(true); setErr(null);
    try {
      const ok = await notifyPaymentPaid(businessId, order.payment_id, payer.trim() || undefined);
      if (!ok) { setErr(errText('generic')); return; }
      onChanged();
    } catch { setErr(errText('generic')); }
    finally { setBusy(false); }
  };

  const payByCard = async () => {
    if (!order || busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await startStripeCheckout(businessId, order.payment_id);
      if (r.ok) { window.location.href = r.url; return; }
      setErr(errText(r.code));
    } catch { setErr(errText('generic')); }
    finally { setBusy(false); }
  };

  if (!topup.available && !order) {
    if (topup.blocked_reason === 'sales_closed') return <Note data-testid="messenger-topup-soon">{t('notifications.messenger.topup.salesClosed')}</Note>;   // 판매 스위치 꺼짐(서버 MESSENGER_CREDIT_SALES)
    return topup.blocked_reason === 'billing_exempt'
      ? <Note data-testid="messenger-topup-exempt">{t('notifications.messenger.topup.exempt')}</Note>
      : null;   // 체험·무료는 카드 위 «유료 플랜에서» 안내가 이미 말한다
  }

  return (
    <Box data-testid="messenger-topup">
      {err && <ErrorLine role="alert">{err}</ErrorLine>}
      {cardBack && !order && <Note>{t('notifications.messenger.topup.cardBack')}</Note>}

      {order ? (
        <Order data-testid="messenger-topup-order">
          <OrderHead>
            <strong>{t('notifications.messenger.topup.orderTitle', { credits: num(order.credits), price: money(order.amount, order.currency) })}</strong>
            <Pending>{order.notified ? t('notifications.messenger.topup.notified') : t('notifications.messenger.topup.pending')}</Pending>
          </OrderHead>
          {order.notified ? (
            <Note>{t('notifications.messenger.topup.notifiedNote')}</Note>
          ) : (
            <>
              {order.currency === 'KRW' && bank && bank.account && (
                <BankLine data-testid="messenger-topup-bank">
                  {t('notifications.messenger.topup.bank', { bank: bank.name, account: bank.account, holder: bank.holder, price: money(order.amount, order.currency) })}
                </BankLine>
              )}
              {order.currency === 'KRW' && (
                <PayerRow>
                  <PayerInput value={payer} maxLength={80} onChange={(e) => setPayer(e.target.value)}
                    placeholder={t('notifications.messenger.topup.payerPh') as string} aria-label={t('notifications.messenger.topup.payerPh') as string} />
                  <ActionButton tone="primary" size="sm" disabled={busy} onClick={() => void notifyPaid()} data-testid="messenger-topup-notify">
                    {t('notifications.messenger.topup.notify')}
                  </ActionButton>
                </PayerRow>
              )}
              <Actions>
                {topup.card && (
                  <ActionButton tone={order.currency === 'KRW' ? 'secondary' : 'primary'} size="sm" disabled={busy} onClick={() => void payByCard()} data-testid="messenger-topup-card">
                    {t('notifications.messenger.topup.card')}
                  </ActionButton>
                )}
                <ActionButton tone="secondary" size="sm" disabled={busy} onClick={() => setAskCancel(true)} data-testid="messenger-topup-cancel">
                  {t('notifications.messenger.topup.cancel')}
                </ActionButton>
              </Actions>
              {order.currency !== 'KRW' && !topup.card && <Note>{t('notifications.messenger.topup.noMethod')}</Note>}
            </>
          )}
        </Order>
      ) : (
        <Actions>
          <ActionButton tone="secondary" size="sm" onClick={() => { setErr(null); setPick(topup.packs[0]?.code || ''); }} data-testid="messenger-topup-open">
            {t('notifications.messenger.topup.open')}
          </ActionButton>
        </Actions>
      )}

      {pick !== null && (
        <StandardModal open onClose={() => setPick(null)} size="sm" title={t('notifications.messenger.topup.modalTitle') as string}
          footer={(
            <>
              <ActionButton tone="secondary" size="md" onClick={() => setPick(null)}>{t('notifications.messenger.topup.close')}</ActionButton>
              <ActionButton tone="primary" size="md" disabled={!chosen || busy} onClick={() => setAsk(true)} data-testid="messenger-topup-next">
                {t('notifications.messenger.topup.next')}
              </ActionButton>
            </>
          )}>
          <Packs role="radiogroup" aria-label={t('notifications.messenger.topup.modalTitle') as string}>
            {topup.packs.map((p) => (
              <PackBtn key={p.code} type="button" role="radio" aria-checked={pick === p.code} $on={pick === p.code}
                onClick={() => setPick(p.code)} data-testid={`messenger-topup-pack-${p.code}`}>
                <PackTop><Dot $on={pick === p.code} aria-hidden /><PackCredits>{t('notifications.messenger.topup.packCredits', { credits: num(p.credits) })}</PackCredits></PackTop>
                <PackPrice>{money(p.price, p.currency)}</PackPrice>
              </PackBtn>
            ))}
          </Packs>
          <Note>{t('notifications.messenger.topup.rules', { months: topup.valid_months, days: topup.refund_days })}</Note>
          {err && <ErrorLine role="alert">{err}</ErrorLine>}
        </StandardModal>
      )}

      <ConfirmDialog
        isOpen={ask && !!chosen}
        onClose={() => setAsk(false)}
        onConfirm={() => { setAsk(false); void createOrder(); }}
        title={t('notifications.messenger.topup.confirmTitle') as string}
        message={chosen ? t('notifications.messenger.topup.confirmMsg', {
          credits: num(chosen.credits), price: money(chosen.price, chosen.currency), months: topup.valid_months, days: topup.refund_days,
        }) as string : ''}
        confirmText={t('notifications.messenger.topup.confirmOk') as string}
        variant="info"
        zIndex={1200}
      />
      <ConfirmDialog
        isOpen={askCancel}
        onClose={() => setAskCancel(false)}
        onConfirm={() => { setAskCancel(false); void cancelOrder(); }}
        title={t('notifications.messenger.topup.cancelTitle') as string}
        message={order ? t('notifications.messenger.topup.cancelMsg', { credits: num(order.credits), price: money(order.amount, order.currency) }) as string : ''}
        confirmText={t('notifications.messenger.topup.cancel') as string}
        variant="warning"
      />
    </Box>
  );
};

export default MessengerTopup;

const Box = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
const Order = styled.div`display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid #E2E8F0; border-radius: 8px; background: #F8FAFC;`;
const OrderHead = styled.div`display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 0.8125rem; color: #0F172A;`;
const Pending = styled.span`padding: 2px 8px; border-radius: 999px; font-size: 0.6875rem; font-weight: 700; background: #FFF7ED; color: #B45309;`;
const BankLine = styled.div`font-size: 0.75rem; color: #334155; line-height: 1.5; word-break: keep-all;`;
const PayerRow = styled.div`display: flex; gap: 8px; align-items: center;`;
const PayerInput = styled.input`
  flex: 1; min-width: 0; height: 36px; padding: 0 10px; border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.8125rem; background: #FFFFFF;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }
`;
const Packs = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px;`;
const PackBtn = styled.button<{ $on: boolean }>`
  display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 12px; border-radius: 10px; cursor: pointer; text-align: left;
  border: 1.5px solid ${(p) => (p.$on ? '#0D9488' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')};
  &:hover { border-color: ${(p) => (p.$on ? '#0D9488' : '#94A3B8')}; }
  &:focus { outline: none; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const PackTop = styled.span`display: flex; align-items: center; gap: 8px;`;
const Dot = styled.span<{ $on: boolean }>`
  width: 16px; aspect-ratio: 1; border-radius: 50%; flex-shrink: 0; box-sizing: border-box;   /* 선택 표시 점 — 컨트롤이 아니다(높이 토큰 대상 아님) */
  border: ${(p) => (p.$on ? '5px solid #0D9488' : '1.5px solid #CBD5E1')}; background: #FFFFFF;
`;
const PackCredits = styled.span`font-size: 0.875rem; font-weight: 700; color: #0F172A;`;
const PackPrice = styled.span`font-size: 0.8125rem; color: #334155; font-variant-numeric: tabular-nums;`;
const Note = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5;`;
const ErrorLine = styled.div`padding: 8px 12px; background: #FEF2F2; border: 1px solid #FECACA; color: #991B1B; border-radius: 8px; font-size: 0.75rem;`;
