// 목록 줄의 바로 처리 버튼 — 결제 완료 · 증빙 발행번호 (2026-12-15, Irene «리스트에도 액션버튼 처리할 수 있게»)
//   무엇을 그릴지는 invoiceNextActions 한 곳 — 상세 머리줄·회차 줄과 같은 판정. 줄 클릭(상세 열기)과 겹치지 않게 전파를 막는다.
//   결제 추적은 줄이 회차 하나라 그 회차를 직접 넘긴다(only).
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../../components/Common/Icons';
import type { ApiInstallment, ApiInvoice } from '../../services/invoices';
import { nextPayStep, nextReceiptStep, installmentTaxOpen, LIVE_STATUSES, type ReceiptStep } from './invoiceNextActions';

interface Props {
  invoice: ApiInvoice;
  busy?: boolean;
  /** 결제 추적 줄 — 이 회차(또는 단건이면 null)만 다룬다. 없으면 청구서의 다음 대상 */
  only?: { installment: ApiInstallment | null };
  onPay: (inv: ApiInvoice, ins: ApiInstallment | null) => void;
  onReceipt: (inv: ApiInvoice, step: ReceiptStep) => void;
  /** 좁은 칸(청구서 목록 상태 칸)용 짧은 글자 — 온전한 문장은 title 로 */
  short?: boolean;
}

export function quickStepsOf(invoice: ApiInvoice, only?: Props['only']) {
  if (!only) return { pay: nextPayStep(invoice), receipt: nextReceiptStep(invoice) };
  const ins = only.installment;
  if (!ins) {
    // 단건 줄 — 청구서 단위 판정 그대로
    return { pay: invoice.installment_mode === 'split' ? null : nextPayStep(invoice), receipt: invoice.installment_mode === 'split' ? null : nextReceiptStep(invoice) };
  }
  const pay = LIVE_STATUSES.includes(invoice.status) && ins.status !== 'paid' && ins.status !== 'canceled' ? { installment: ins } : null;
  const receipt: ReceiptStep | null = installmentTaxOpen(invoice, ins) ? { kind: 'tax', installment: ins } : null;
  return { pay, receipt };
}

export default function InvoiceQuickButtons({ invoice, busy, only, onPay, onReceipt, short }: Props) {
  const { t } = useTranslation('qbill');
  const { pay, receipt } = quickStepsOf(invoice, only);
  if (!pay && !receipt) return null;
  const stop = (fn: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); fn(); };
  const payNo = pay?.installment && !only ? pay.installment.installment_no : null;
  const payFull = payNo ? t('quick.markPaidInst', { no: payNo, defaultValue: '{{no}}차 결제 완료' }) as string : t('quick.markPaid', '결제 완료') as string;
  const payLabel = short && payNo ? t('quick.markPaidInstShort', { no: payNo, defaultValue: '{{no}}차 결제' }) as string : payFull;
  const rNo = receipt?.installment && !only ? receipt.installment.installment_no : null;
  const rFull = receipt?.kind === 'cash' ? t('quick.cashNo', '현금영수증 번호 입력') as string
    : rNo ? t('quick.taxNoInst', { no: rNo, defaultValue: '{{no}}차 세금계산서 발행' }) as string : t('quick.taxIssue', '세금계산서 발행') as string;
  const rLabel = receipt?.kind === 'cash' ? t('quick.cashShort', '현금영수증') as string
    : short ? (rNo ? t('quick.taxShortInst', { no: rNo, defaultValue: '{{no}}차 계산서' }) as string : t('quick.taxShort', '계산서 발행') as string) : rFull;
  return (
    <Wrap onClick={(e) => e.stopPropagation()}>
      {pay && (
        <QBtn type="button" $primary disabled={busy} title={payFull} data-testid={`bill-quick-pay-${invoice.id}`} onClick={stop(() => onPay(invoice, pay.installment))}>
          <CheckIcon size={11} />
          {payLabel}
        </QBtn>
      )}
      {receipt && (
        <QBtn type="button" disabled={busy} title={rFull} data-testid={`bill-quick-receipt-${invoice.id}`} onClick={stop(() => onReceipt(invoice, receipt))}>
          {rLabel}
        </QBtn>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-wrap: wrap; gap: 4px; align-items: center;`;
const QBtn = styled.button<{ $primary?: boolean }>`
  display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 10px; white-space: nowrap;
  font-size: 0.6875rem; font-weight: 600; border-radius: 6px; cursor: pointer; transition: all 0.15s;
  background: ${(p) => (p.$primary ? '#14B8A6' : '#fff')};
  color: ${(p) => (p.$primary ? '#fff' : '#0F766E')};
  border: 1px solid ${(p) => (p.$primary ? '#14B8A6' : '#99F6E4')};
  &:hover:not(:disabled) { background: ${(p) => (p.$primary ? '#0D9488' : '#F0FDFA')}; }
  &:disabled { opacity: 0.5; cursor: default; }
  @media (max-width: 640px) { height: 36px; }
`;
