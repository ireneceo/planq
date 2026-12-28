// 요금제 화면 «결제 이력» 목록 — 영수증 PDF + 환불 안내·요청 입구 (PlanSettings 에서 분리, 2026-10-12)
//   PlanSettings 는 god-file 래칫 대상이라 환불 입구(RefundHelp)를 붙이며 이 목록을 통째로 옮겼다(동작·모양 그대로).
import React, { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { downloadFromApi } from '../../utils/download';
import { receiptPdfUrl, type PaymentRecord } from '../../services/plan';
import type { TrialRefundState } from './TrialRefundRequest';
import { RefundHelpLine, RefundRowButton } from './RefundHelp';
import RefundRequestModal from './RefundRequestModal';
import { apiFetch } from '../../contexts/AuthContext';
import { useAddonCopy } from '../Common/useAddonCopy';

interface Props {
  businessId: number;
  payments: PaymentRecord[] | null | undefined;
  isOwner: boolean;
  trialRefund: TrialRefundState | null | undefined;
  /** 환불 요청·취소 뒤 /status 를 다시 읽는다 */
  onChanged: () => void;
}

const PaymentHistory: React.FC<Props> = ({ businessId, payments, isOwner, trialRefund, onChanged }) => {
  const { t } = useTranslation('plan');
  const { formatDate } = useTimeFormat();
  const { addonName } = useAddonCopy();
  // 영수증 — 링크(<a href>)로 열면 Authorization 헤더가 안 실려 401 빈 화면이었다(운영 #464).
  //   인증 API 다운로드 한 곳(downloadFromApi)으로 받는다. 받는 중엔 버튼을 막고, 실패는 행 옆에 말한다.
  const [receiptBusy, setReceiptBusy] = useState<number | null>(null);
  const [receiptErr, setReceiptErr] = useState<number | null>(null);
  const openReceipt = async (paymentId: number) => {
    if (receiptBusy) return;
    setReceiptBusy(paymentId); setReceiptErr(null);
    try { await downloadFromApi(receiptPdfUrl(businessId, paymentId), `receipt-${paymentId}.pdf`); }
    catch { setReceiptErr(paymentId); }
    finally { setReceiptBusy(null); }
  };
  const money = (p: PaymentRecord) => (p.currency === 'KRW' ? t('amountKrw', { amount: Number(p.amount).toLocaleString() }) : `${p.currency} ${Number(p.amount).toLocaleString()}`) as string;
  // 환불 요청 — 결제에 묶인 요청(RefundRequestModal). 체험 중 결제(자격 있음)는 위 전용 카드가 받는다.
  const isTrialCandidate = (p: PaymentRecord) => !!(trialRefund?.available && trialRefund.payment_id === p.id);
  const refundable = useMemo(
    () => (payments || []).filter(p => p.status === 'paid' && !p.refund_requested_at && !isTrialCandidate(p)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, trialRefund?.available, trialRefund?.payment_id],
  );
  const [refundPick, setRefundPick] = useState<{ id: number | null } | null>(null);
  const [cancelBusy, setCancelBusy] = useState<number | null>(null);
  const [cancelErr, setCancelErr] = useState<number | null>(null);
  const cancelRequest = async (paymentId: number) => {
    if (cancelBusy) return;
    setCancelBusy(paymentId); setCancelErr(null);
    try {
      const r = await apiFetch(`/api/plan/${businessId}/payments/${paymentId}/refund-request`, { method: 'DELETE' });
      const j = await r.json();
      if (!j?.success) throw new Error(j?.message || 'failed');
      onChanged();
    } catch { setCancelErr(paymentId); }
    finally { setCancelBusy(null); }
  };
  // 체험 중 결제 요청은 전용 카드가 «요청 중 · 요청 취소» 를 보여 준다 — 행에 같은 버튼을 두 번 두지 않는다.
  const trialPending = (p: PaymentRecord) => !!(trialRefund?.requested && trialRefund.request_valid && trialRefund.payment_id === p.id);
  return (
    <>
      {payments?.some(p => p.status === 'paid') && (
        <RefundHelpLine isOwner={isOwner} canRequest={refundable.length > 0} onRequest={() => setRefundPick({ id: null })} />
      )}
      {(!payments || payments.length === 0) ? (
        <Dim>{t('billing.history.empty', '결제 내역이 없습니다')}</Dim>
      ) : (
        <PaymentList>
          {payments.map(p => (
            <PaymentRow key={p.id}>
              <PaymentDate>{p.paid_at ? formatDate(p.paid_at) : '—'}</PaymentDate>
              <PaymentAmount>
                {p.currency === 'KRW' ? t('amountKrw', { amount: Number(p.amount).toLocaleString() }) : `${p.currency} ${Number(p.amount).toLocaleString()}`}
                {/* 금액이 플랜표와 다르면 사용자는 오류로 읽는다 — 내역(플랜 + 애드온)을 같이 적는다(FIX_0AB A-④) */}
                {/* 알림 크레딧 충전(2026-12-19) — 무엇을 샀는지 한 줄 */}
                {p.kind === 'credit' && (
                  <PaymentLines>{t('billing.history.credit', { count: Number(p.line_items?.find(l => l.kind === 'credit')?.credits || 0), defaultValue: '메신저 알림 크레딧 {{count}}' })}</PaymentLines>
                )}
                {p.kind === 'topup' && p.line_items?.[0] && (
                  <PaymentLines>{addonName({ code: p.line_items[0].code, name_ko: p.line_items[0].label })} × {p.line_items[0].quantity || 1}</PaymentLines>
                )}
                {p.line_items && p.line_items.length > 1 && (() => {
                  const planL = p.line_items.find(l => l.kind === 'plan');
                  const planAmt = planL ? Number(planL.amount) : 0;
                  const planStr = p.currency === 'KRW' ? t('amountKrw', { amount: planAmt.toLocaleString() }) : `${p.currency} ${planAmt.toLocaleString()}`;
                  return (
                    <PaymentLines>
                      {p.line_items.some(l => l.kind === 'addon')
                        ? t('billing.history.lines', { plan: planStr, count: p.line_items.filter(l => l.kind === 'addon').length, defaultValue: '플랜 {{plan}} + 애드온 {{count}}건' })
                        : t('billing.history.linesPlanOnly', { plan: planStr, defaultValue: '플랜 {{plan}}' })}
                      {/* 추천 할인 줄(음수) — 금액이 플랜표보다 작은 까닭 */}
                      {p.line_items.some(l => l.kind === 'referral_discount') && t('billing.history.referral', {
                        amount: Math.abs(p.line_items.filter(l => l.kind === 'referral_discount').reduce((a, l) => a + Number(l.amount), 0)).toLocaleString(),
                        defaultValue: ' · 추천 할인 −{{amount}}',
                      })}
                      {/* PlanQ 가 걸어 준 할인 줄(음수, 2026-12-28) */}
                      {p.line_items.some(l => l.kind === 'admin_discount') && t('billing.history.discount', {
                        amount: Math.abs(p.line_items.filter(l => l.kind === 'admin_discount').reduce((a, l) => a + Number(l.amount), 0)).toLocaleString(),
                      })}
                      {/* 가입 설문 첫 결제 할인 줄(음수, 2026-12-15) */}
                      {p.line_items.some(l => l.kind === 'survey_discount') && t('billing.history.survey', {
                        amount: Math.abs(p.line_items.filter(l => l.kind === 'survey_discount').reduce((a, l) => a + Number(l.amount), 0)).toLocaleString(),
                        defaultValue: ' · 가입 설문 할인 −{{amount}}',
                      })}
                    </PaymentLines>
                  );
                })()}
              </PaymentAmount>
              <PaymentMeta>
                {t(`billing.cycle.${p.cycle}`, p.cycle)}
                {p.period_start && p.period_end && ` · ${formatDate(p.period_start)} ~ ${formatDate(p.period_end)}`}
              </PaymentMeta>
              <PaymentStatus $status={p.status}>{t(`billing.payment.status.${p.status}`, p.status)}</PaymentStatus>
              {p.status === 'paid' && (
                <RowActions>
                  <ReceiptLink type="button" onClick={() => openReceipt(p.id)} disabled={receiptBusy === p.id} data-testid="plan-receipt">
                    {t('billing.history.receipt', '영수증')}
                  </ReceiptLink>
                  {p.refund_requested_at ? (
                    <>
                      <RequestedTag data-testid="plan-refund-requested">{t('refundHelp.requested', { date: formatDate(p.refund_requested_at), defaultValue: '환불 요청됨 · {{date}}' })}</RequestedTag>
                      {isOwner && !trialPending(p) && (
                        <ReceiptLink type="button" onClick={() => cancelRequest(p.id)} disabled={cancelBusy === p.id} data-testid="plan-refund-cancel">
                          {t('trialRefund.cancelRequest', '요청 취소')}
                        </ReceiptLink>
                      )}
                    </>
                  ) : isOwner && !isTrialCandidate(p) && (
                    <RefundRowButton onRequest={() => setRefundPick({ id: p.id })} />
                  )}
                  {cancelErr === p.id && <ReceiptError role="alert">{t('trialRefund.errGeneric', '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')}</ReceiptError>}
                  {receiptErr === p.id && <ReceiptError role="alert">{t('billing.history.receiptFailed', '영수증을 받지 못했습니다. 다시 시도해 주세요.')}</ReceiptError>}
                </RowActions>
              )}
            </PaymentRow>
          ))}
        </PaymentList>
      )}
      <RefundRequestModal businessId={businessId} candidates={refundPick ? refundable : null} initialId={refundPick?.id ?? null}
        onClose={() => setRefundPick(null)} onDone={() => { setRefundPick(null); onChanged(); }}
        label={(p) => `${p.paid_at ? formatDate(p.paid_at) : '—'} · ${money(p)}`} />
    </>
  );
};

export default PaymentHistory;

// 영수증·환불 요청을 한 칸에 — 행 grid(5칸)를 늘리지 않는다
const RowActions = styled.div`
  display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end;
`;
const Dim = styled.div`padding:20px;text-align:center;font-size:0.75rem;color:#94A3B8;`;
const PaymentList = styled.div`display: flex; flex-direction: column;`;
const PaymentRow = styled.div`
  display: grid;
  grid-template-columns: 100px 110px 1fr auto auto;
  gap: 12px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid #F1F5F9;
  &:last-child { border-bottom: none; }
  font-size: 0.75rem;
  @media (max-width: 768px) {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto auto;
  }
`;
const PaymentDate = styled.div`color: #64748B; font-variant-numeric: tabular-nums;`;
const PaymentAmount = styled.div`font-weight: 700; color: #0F172A;`;
const PaymentLines = styled.span`display: block; margin-top: 2px; font-size: 0.6875rem; font-weight: 500; color: #64748B;`;
const PaymentMeta = styled.div`color: #64748B;`;
const PaymentStatus = styled.span<{ $status: string }>`
  padding: 2px 8px; border-radius: 999px; font-size: 0.625rem; font-weight: 600;
  background: ${p =>
    p.$status === 'paid' ? '#DCFCE7' :
    p.$status === 'refunded' ? '#FEF3C7' :
    p.$status === 'failed' ? '#FEE2E2' :
    '#F1F5F9'};
  color: ${p =>
    p.$status === 'paid' ? '#15803D' :
    p.$status === 'refunded' ? '#92400E' :
    p.$status === 'failed' ? '#B91C1C' :
    '#64748B'};
`;
const ReceiptLink = styled.button`
  font-size: 0.6875rem; color: #0D9488; font-weight: 600; font-family: inherit;
  text-decoration: none; padding: 4px 10px; background: transparent; cursor: pointer;
  border: 1px solid #5EEAD4; border-radius: 6px;
  &:hover { background: #F0FDFA; }
  &:disabled { opacity: 0.6; cursor: wait; }
`;
const RequestedTag = styled.span`
  font-size: 0.6875rem; font-weight: 600; color: #BE123C; background: #FFE4E6;
  padding: 3px 8px; border-radius: 999px; white-space: nowrap;
`;
const ReceiptError = styled.span`
  font-size: 0.6875rem; color: #DC2626;
`;
