// 공개 청구서 — 분할 + 세금계산서 «발행 방식»(회차마다 / 완납 뒤 한 번에)과 회차별 발행 상태.
//   서버 파생값(receipt.issue · installments[].tax_issued/supply/vat)만 읽는다 — tax_invoice_status 직독 금지.
//   고객 선택은 «희망», 발행자가 확정한다(Fable 설계 2026-12-01). PublicInvoicePage 가 커져 이 파일로 뺐다.
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';

export type IssueMode = 'per_installment' | 'once';
export type ReceiptTimingMode = 'after_payment' | 'before_payment';
/** 서버 publicTimingView — confirmed = 발행자 확정·고객 기본값(약속) / requested = 고객 희망(요청 전달) */
export interface PublicTiming { mode: ReceiptTimingMode; confirmed: boolean; requested: boolean; can_choose: boolean; locked_reason: string | null }
export interface PublicIssue { mode: IssueMode | null; can_choose: boolean; locked_reason: string | null }
interface IssueInstallment {
  id: number; installment_no: number; label: string; amount: number; status: string;
  tax_issued?: boolean; tax_invoice_file?: boolean; supply?: number | null; vat?: number | null;
}
type Fmt = (amount: number, currency?: string) => string;

export function PublicReceiptIssueBlock({ issue, installments, grandTotal, currency, token, fmt }: {
  issue: PublicIssue; installments: IssueInstallment[]; grandTotal: number; currency: string; token: string; fmt: Fmt;
}) {
  const { t } = useTranslation('qbill');
  if (!issue.mode) return null;
  return (
    <IssueBlock data-testid="public-receipt-issue">
      <IssueHead>
        <span>{t('public.receipt.issueMode.title')}</span>
        <strong>{t(`public.receipt.issueMode.${issue.mode}`)}</strong>
      </IssueHead>
      {issue.mode === 'per_installment' ? (
        <IssueList>
          {installments.filter(i => i.status !== 'canceled').map(i => (
            <IssueRow key={i.id}>
              <IssueRowMain>
                <IssueRowLabel>{i.installment_no}. {i.label}</IssueRowLabel>
                {i.supply != null && i.vat != null && (
                  <IssueRowSub>{t('public.receipt.issueMode.supplyVat', { supply: fmt(i.supply, currency), vat: fmt(i.vat, currency) })}</IssueRowSub>
                )}
              </IssueRowMain>
              <IssueRowRight>
                <strong>{fmt(Number(i.amount), currency)}</strong>
                <IssueRowState $done={!!i.tax_issued}>
                  {i.tax_issued
                    ? t('public.receipt.issueMode.stIssued')
                    : i.status === 'paid' ? t('public.receipt.issueMode.stWaiting') : t('public.receipt.issueMode.stUnpaid')}
                </IssueRowState>
                {i.tax_issued && i.tax_invoice_file && (
                  <IssueFileLink href={`/api/invoices/public/${token}/receipt-file?kind=tax&installId=${i.id}`} target="_blank" rel="noopener noreferrer">
                    {t('public.receipt.download', '발행 파일 다운로드') as string}
                  </IssueFileLink>
                )}
              </IssueRowRight>
            </IssueRow>
          ))}
        </IssueList>
      ) : (
        <IssueOnceLine>{t('public.receipt.issueMode.onceLine', { amount: fmt(Number(grandTotal), currency) })}</IssueOnceLine>
      )}
      <IssueNote>{issue.locked_reason
        ? t(`public.receipt.issueMode.locked.${issue.locked_reason}`)
        : t('public.receipt.issueMode.note')}</IssueNote>
    </IssueBlock>
  );
}

export function PublicReceiptIssueChoice({ issue, value, onChange, installments, currency, fmt }: {
  issue: PublicIssue; value: IssueMode; onChange: (m: IssueMode) => void;
  installments: IssueInstallment[]; currency: string; fmt: Fmt;
}) {
  const { t } = useTranslation('qbill');
  if (!issue.mode) return null;
  const shown = issue.can_choose ? value : issue.mode;
  return (
    <ChoiceField data-testid="public-receipt-issue-choice">
      <ChoiceLabel>{t('public.receipt.issueMode.title')}</ChoiceLabel>
      {issue.can_choose ? (
        <RcToggleRow role="radiogroup" aria-label={t('public.receipt.issueMode.title') as string}>
          {(['per_installment', 'once'] as const).map(m => (
            <RcToggleBtn key={m} type="button" role="radio" aria-checked={value === m} $active={value === m}
              onClick={() => onChange(m)} data-testid={`public-receipt-issue-${m}`}>
              {t(`public.receipt.issueMode.${m}`)}
            </RcToggleBtn>
          ))}
        </RcToggleRow>
      ) : (
        <IssueOnceLine>{t(`public.receipt.issueMode.${issue.mode}`)}</IssueOnceLine>
      )}
      <IssueNote>{shown === 'per_installment'
        ? t('public.receipt.issueMode.perInstHint', {
          list: installments.filter(i => i.status !== 'canceled').map(i => `${i.label} ${fmt(Number(i.amount), currency)}`).join(' · '),
        })
        : t('public.receipt.issueMode.onceHint')}</IssueNote>
    </ChoiceField>
  );
}

// 증빙 신청 창의 두 갈래 버튼 — 사업자/개인·용도·발행 방식이 같은 모양을 쓴다(PublicInvoicePage 와 공유).
export const RcToggleRow = styled.div`display: flex; gap: 8px; margin-bottom: 4px;`;
export const RcToggleBtn = styled.button<{ $active: boolean }>`
  flex: 1; min-height: 44px; padding: 10px 12px; font-size: 0.8125rem; font-weight: 600;
  border-radius: 8px; cursor: pointer; transition: all .12s;
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  background: ${p => p.$active ? '#F0FDFA' : '#FFF'};
  border: 1.5px solid ${p => p.$active ? '#0D9488' : '#E2E8F0'};
  &:hover { border-color: ${p => p.$active ? '#0D9488' : '#CBD5E1'}; }
`;

const ChoiceField = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const ChoiceLabel = styled.div`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const IssueBlock = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  padding: 12px 14px; margin-bottom: 4px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
`;
const IssueHead = styled.div`
  display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap;
  span { font-size: 0.75rem; font-weight: 600; color: #64748B; }
  strong { font-size: 0.8125rem; font-weight: 700; color: #0F172A; }
`;
const IssueList = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const IssueRow = styled.div`
  display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;
  padding: 8px 0; border-top: 1px solid #F1F5F9;
`;
const IssueRowMain = styled.div`display: flex; flex-direction: column; gap: 2px; min-width: 0;`;
const IssueRowLabel = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
const IssueRowSub = styled.div`font-size: 0.6875rem; color: #64748B;`;
const IssueRowRight = styled.div`
  display: flex; flex-direction: column; align-items: flex-end; gap: 2px; flex-shrink: 0;
  strong { font-size: 0.8125rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; white-space: nowrap; }
`;
const IssueRowState = styled.span<{ $done: boolean }>`
  font-size: 0.6875rem; font-weight: 600; color: ${p => (p.$done ? '#166534' : '#64748B')};
`;
const IssueFileLink = styled.a`font-size: 0.6875rem; font-weight: 600; color: #0F766E; text-decoration: underline;`;
const IssueOnceLine = styled.div`font-size: 0.8125rem; color: #334155;`;
const IssueNote = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.5;`;

// 세금계산서 «결제 전 발행» 상태 한 줄 — 약속(확정·고객 기본값)과 요청 전달(고객 희망)을 가른다(Fable 2026-12-07).
export function PublicReceiptTimingLine({ timing }: { timing: PublicTiming | null | undefined }) {
  const { t } = useTranslation('qbill');
  if (!timing || timing.mode !== 'before_payment') return null;
  return (
    <TimingLine data-testid="public-receipt-timing-line">
      {timing.confirmed ? t('public.receipt.timing.confirmed') : t('public.receipt.timing.requested')}
    </TimingLine>
  );
}

// 신청 창 — 세금계산서를 결제 전에 먼저 받을지(희망). 고를 수 없으면(발행자 확정·발행됨) 지금 값만 보인다.
export function PublicReceiptTimingChoice({ timing, value, onChange }: {
  timing: PublicTiming; value: ReceiptTimingMode; onChange: (m: ReceiptTimingMode) => void;
}) {
  const { t } = useTranslation('qbill');
  return (
    <ChoiceField data-testid="public-receipt-timing-choice">
      <ChoiceLabel>{t('public.receipt.timing.title')}</ChoiceLabel>
      {timing.can_choose ? (
        <RcToggleRow role="radiogroup" aria-label={t('public.receipt.timing.title') as string}>
          {(['after_payment', 'before_payment'] as const).map(m => (
            <RcToggleBtn key={m} type="button" role="radio" aria-checked={value === m} $active={value === m}
              onClick={() => onChange(m)} data-testid={`public-receipt-timing-${m}`}>
              {t(`public.receipt.timing.${m}`)}
            </RcToggleBtn>
          ))}
        </RcToggleRow>
      ) : (
        <IssueOnceLine>{t(`public.receipt.timing.${timing.mode}`)}</IssueOnceLine>
      )}
      <IssueNote>{t('public.receipt.timing.note')}</IssueNote>
    </ChoiceField>
  );
}

const TimingLine = styled.div`
  margin: 0 0 10px; padding: 8px 12px; border-radius: 8px; background: #F0FDFA; border: 1px solid #99F6E4;
  font-size: 0.8125rem; color: #0F766E; line-height: 1.5;
`;
