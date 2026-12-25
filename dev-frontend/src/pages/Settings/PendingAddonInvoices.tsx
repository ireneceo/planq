// 따로 발행된 추가 구매 청구(일할·별도) — 전에는 입금 안내 메일로만 알 수 있었다(2026-11-29 Fable 설계 5).
//   목록은 서버 /status.pending_addon_payments(관리자 미결제 목록과 같은 술어). 입금은 같은 CheckoutModal 을 그 결제 번호로 연다(카드 결제는 플랜 결제에만).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import CheckoutModal from './CheckoutModal';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { cancelTopup, formatPrice, type Currency, type PendingAddonPayment, type PlanDef } from '../../services/plan';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { PayDueCard, PayDueHead, PayDueLabel, PayDueRow, PayDueInfo, PayDuePlan, PayDueAmount, PayDueHint, PayDueBtn, StateBadge } from './payDueStyles';

type BankInfo = React.ComponentProps<typeof CheckoutModal>['bankInfo'];

interface Props {
  businessId: number;
  items: PendingAddonPayment[];
  plan: PlanDef;
  bankInfo: BankInfo;
  // 카드 결제 켜짐(플랫폼) — 달러 애드온 청구만 카드로 받는다
  stripeEnabled?: boolean;
  onPaid: () => void;
}

const PendingAddonInvoices: React.FC<Props> = ({ businessId, items, plan, bankInfo, stripeEnabled, onPaid }) => {
  const { t } = useTranslation('plan');
  const { t: tSet } = useTranslation('settings');
  const { formatDate } = useTimeFormat();
  const [open, setOpen] = useState<PendingAddonPayment | null>(null);
  const [asking, setAsking] = useState<PendingAddonPayment | null>(null);   // 충전 취소 확인
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ id: number; text: string } | null>(null);
  const cancel = async (ap: PendingAddonPayment) => {
    if (busy) return;
    setBusy(true); setError(null);
    try { await cancelTopup(businessId, ap.id); onPaid(); }
    catch (e) { setError({ id: ap.id, text: t([`addonDue.cancelErr.${(e as Error).message}`, 'addonDue.cancelErr.other']) as string }); }
    finally { setBusy(false); setAsking(null); }
  };
  const labelOf = (ap: PendingAddonPayment) => `${tSet(`addon.names.${ap.addon_code}`, ap.addon_code)} × ${ap.addon_quantity || 1}`;
  if (!items.length) return null;
  return (
    <>
      {items.map((ap) => {
        const notified = !!ap.notify_paid_at;
        return (
          <PayDueCard key={ap.id} $notified={notified} data-testid={`addon-due-${ap.id}`}>
            <PayDueHead>
              <PayDueLabel $notified={notified}>
                {notified ? t('addonDue.waitingTitle', '추가 구매 청구 — 입금 확인 대기중') : t('addonDue.title', '추가 구매 청구')}
              </PayDueLabel>
              {notified && <StateBadge $kind="grace">{t('payDue.waitingBadge', '확인 대기')}</StateBadge>}
            </PayDueHead>
            <PayDueRow>
              <PayDueInfo>
                <PayDuePlan>{labelOf(ap)}</PayDuePlan>
                <PayDueAmount>{formatPrice(Number(ap.amount), (ap.currency as Currency) || 'KRW')}</PayDueAmount>
                <PayDueHint>
                  {ap.kind === 'topup' && ap.period_end
                    ? `${t('addonDue.topupUntil', { to: formatDate(ap.period_end) })} `
                    : ap.period_start && ap.period_end
                    ? `${t('addonDue.period', { from: formatDate(ap.period_start), to: formatDate(ap.period_end), defaultValue: '{{from}} ~ {{to}} 기간분' })} `
                    : ''}
                  {notified
                    ? t('addonDue.waitingHint', '입금 통보가 접수되었습니다. 관리자가 확인하면 결제 완료로 바뀝니다.')
                    : (ap.currency || 'KRW') !== 'KRW'
                      ? t('addonDue.hintCard', '한도는 이미 적용돼 있습니다. «결제 진행하기» 를 눌러 카드로 결제해 주세요.')
                      : t('addonDue.hint', '한도는 이미 적용돼 있습니다. 계좌이체로 입금하신 뒤 "입금했어요" 를 눌러주세요.')}
                </PayDueHint>
                {error?.id === ap.id && <CancelError role="alert">{error.text}</CancelError>}
              </PayDueInfo>
              {ap.kind === 'topup' && !notified && (
                <CancelBtn type="button" disabled={busy} onClick={() => setAsking(ap)} data-testid={`topup-cancel-${ap.id}`}>{t('addonDue.cancel')}</CancelBtn>
              )}
              <PayDueBtn type="button" onClick={() => setOpen(ap)} $notified={notified} data-testid={`addon-due-open-${ap.id}`}>
                {notified ? t('payDue.ctaNotified', '다시 통보하기') : t('payDue.cta', '결제 진행하기')}
              </PayDueBtn>
            </PayDueRow>
          </PayDueCard>
        );
      })}
      {asking && (
        <ConfirmDialog isOpen variant="warning" title={t('addonDue.cancelTitle') as string}
          message={t('addonDue.cancelMsg', { item: labelOf(asking), amount: formatPrice(Number(asking.amount), asking.currency || 'KRW') }) as string}
          confirmText={t('addonDue.cancel') as string} cancelText={t('addonDue.cancelKeep') as string}
          onConfirm={() => cancel(asking)} onClose={() => setAsking(null)} />
      )}
      {open && (
        <CheckoutModal
          open
          businessId={businessId}
          plan={plan}
          cycle="monthly"
          bankInfo={bankInfo}
          // 원화 애드온은 계좌이체(종전) · 달러 애드온은 카드만(계좌 길이 없다 — Fable 완료 검증 차단 1)
          stripeEnabled={(open.currency || 'KRW') !== 'KRW' && !!stripeEnabled}
          currency={((open.currency as Currency) || 'KRW')}
          existingPaymentId={open.id}
          existingAmount={Number(open.amount)}
          itemLabel={labelOf(open)}
          onClose={() => setOpen(null)}
          onPaid={() => { setOpen(null); onPaid(); }}
        />
      )}
    </>
  );
};

export default PendingAddonInvoices;

const CancelBtn = styled.button`
  flex-shrink: 0; min-height: 44px; padding: 0 16px; border-radius: 10px; border: 1px solid #CBD5E1; background: #FFFFFF; color: #475569;
  font-size: 0.875rem; font-weight: 600; cursor: pointer;
  &:hover { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: default; }
`;
const CancelError = styled.div`margin-top: 6px; font-size: 0.8125rem; line-height: 1.5; color: #B91C1C;`;
