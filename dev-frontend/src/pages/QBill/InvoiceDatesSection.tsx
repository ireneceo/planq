// 청구서 상세 «날짜» 칸 — 발행일 · 결제 기한 · 회차 기한 (2026-12-01)
//   Irene: «정기발행 청구서는 날짜 어떻게 바꿔? 잘못햇을 때?» → 보낸 청구서도 여기서 바로 고친다(취소·재발송 없이).
//   고치면 바로 저장(AutoSaveField) · 고객에게 메일 다시 안 감 · 잠금 판정은 서버(routes/invoice_dates.js)와 같은 술어.
//   설계 docs/INVOICE_DATE_EDIT_DESIGN.md (Fable 설계 판정 FIX 9건 반영).
//   날짜는 목록과 같은 `split('T')[0]` 로 읽는다 — 보이는 값과 고치는 값이 같아야 한다.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import AutoSaveField from '../../components/Common/AutoSaveField';
import SingleDateField from '../../components/Common/SingleDateField';
import { setInvoiceDates, type ApiInvoice, type ApiInstallment, type InvoiceDatesPatch } from '../../services/invoices';

const day = (v: string | null | undefined) => (v ? String(v).split('T')[0] : '');

// 증빙이 하나라도 나갔으면 발행일 잠금 — 서버 receiptIssuedOnInvoice + 회차와 같은 술어
function issuedLocked(inv: ApiInvoice, insts: ApiInstallment[]): boolean {
  return inv.tax_invoice_status === 'issued' || !!inv.tax_invoice_external_id
    || inv.cash_receipt_status === 'issued' || !!inv.cash_receipt_no
    || insts.some((i) => !!i.tax_invoice_no || !!i.cash_receipt_no);
}
function instLockOf(ins: ApiInstallment): 'paid' | 'canceled' | 'receipt_issued' | null {
  if (ins.status === 'paid') return 'paid';
  if (ins.status === 'canceled') return 'canceled';
  if (ins.tax_invoice_no || ins.cash_receipt_no) return 'receipt_issued';
  return null;
}

interface Props {
  invoice: ApiInvoice;
  canEdit: boolean;            // 대표·플랫폼 관리자(서버 owner_only 와 같은 선)
  onSaved: () => Promise<void> | void;
}

/** 날짜 한 줄 — 최신값은 ref 로 읽는다(클로저는 이전 값을 본다). */
function DateRow({ label, sub, value, locked, lockText, clearable, onSave, testId }: {
  label: string; sub?: string; value: string; locked: boolean; lockText?: string; clearable: boolean;
  onSave: (v: string | null) => Promise<void>; testId: string;
}) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  const ref = useRef(v); ref.current = v;
  return (
    <Row data-testid={testId}>
      <Key>
        <KeyLabel>{label}</KeyLabel>
        {sub && <KeySub>{sub}</KeySub>}
      </Key>
      <Val>
        {locked ? (
          <>
            {/* 잠긴 칸도 같은 날짜 칸(못 누름)으로 — 고치는 칸과 날짜 모양이 같아야 한다 */}
            <SingleDateField value={value} onChange={() => { /* 잠김 */ }} disabled size="sm" />
            {lockText && <Lock>{lockText}</Lock>}
          </>
        ) : (
          <AutoSaveField type="select" onSave={async () => {
            const next = ref.current || null;
            if (!next && !clearable) return;   // 발행일은 비울 수 없다
            await onSave(next);
          }}>
            <SingleDateField value={v} onChange={(d) => { ref.current = d; setV(d); }} size="sm" />
          </AutoSaveField>
        )}
      </Val>
    </Row>
  );
}

export default function InvoiceDatesSection({ invoice, canEdit, onSaved }: Props) {
  const { t } = useTranslation('qbill');
  const [err, setErr] = useState<string | null>(null);
  const insts = invoice.installments || [];
  const isSplit = invoice.installment_mode === 'split';
  const editableState = ['sent', 'partially_paid', 'overdue', 'paid'].includes(invoice.status);
  if (invoice.status === 'draft' || invoice.status === 'canceled') return null;   // 임시저장은 편집 창에서
  const editable = canEdit && editableState;

  const save = async (patch: InvoiceDatesPatch) => {
    setErr(null);
    try {
      await setInvoiceDates(invoice.business_id, invoice.id, patch);
      await onSaved();
    } catch (e) {
      const code = e instanceof Error ? e.message.split(/[\s—:]/)[0] : '';
      setErr(t(`detail.dates.error.${code}`, { defaultValue: t('detail.dates.error.generic', { defaultValue: '날짜를 바꾸지 못했어요' }) as string }) as string);
      throw e;   // AutoSaveField 가 ! 를 띄운다
    }
  };

  const issuedLock = issuedLocked(invoice, insts);
  const paid = invoice.status === 'paid';
  const lockText = (r: string) => t(`detail.dates.lock.${r}`) as string;

  return (
    <Section data-testid="invoice-dates">
      <Title>{t('detail.dates.title', { defaultValue: '날짜' })}</Title>
      <DateRow
        testId="invoice-dates-issued"
        label={t('detail.dates.issued', { defaultValue: '발행일' }) as string}
        value={day(invoice.issued_at)}
        locked={!editable || issuedLock}
        lockText={editable && issuedLock ? lockText('receipt_issued_issued') : undefined}
        clearable={false}
        onSave={(v) => save({ issued_at: v as string })}
      />
      <DateRow
        testId="invoice-dates-due"
        label={t('detail.dates.due', { defaultValue: '결제 기한' }) as string}
        value={day(invoice.due_date)}
        locked={!editable || paid}
        lockText={editable && paid ? lockText('paid_invoice') : undefined}
        clearable
        onSave={(v) => save({ due_date: v })}
      />
      {isSplit && insts.map((ins) => {
        const lock = instLockOf(ins);
        return (
          <DateRow
            key={ins.id}
            testId={`invoice-dates-inst-${ins.installment_no}`}
            label={`${ins.installment_no}. ${ins.label}`}
            sub={t('detail.dates.instDue', { defaultValue: '회차 기한' }) as string}
            value={day(ins.due_date)}
            locked={!editable || !!lock}
            lockText={editable && lock ? lockText(lock) : undefined}
            clearable
            onSave={(v) => save({ installments: [{ id: ins.id, due_date: v }] })}
          />
        );
      })}
      {editable && <Hint>{t('detail.dates.hint', { defaultValue: '바꾸면 바로 저장돼요. 고객에게 메일이 다시 가지 않고, 결제 페이지·PDF 에 바로 반영돼요.' })}</Hint>}
      {err && <Err role="alert">{err}</Err>}
    </Section>
  );
}

const Section = styled.div`
  background: #fff; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px;
`;
const Title = styled.div`
  font-size: 0.75rem; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.4px;
  margin-bottom: 10px;
`;
const Row = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 6px 0; min-height: 36px;
  & + & { border-top: 1px solid #F1F5F9; }
`;
const Key = styled.div`
  display: flex; flex-direction: column; min-width: 0; flex: 1;
`;
const KeyLabel = styled.span`
  font-size: 0.8125rem; color: #334155; font-weight: 500;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
`;
const KeySub = styled.span`
  font-size: 0.6875rem; color: #94A3B8;
`;
const Val = styled.div`
  display: flex; flex-direction: column; align-items: flex-end; gap: 2px; flex-shrink: 0; width: 150px;
`;
const Lock = styled.span`
  font-size: 0.6875rem; color: #94A3B8; text-align: right;
`;
const Hint = styled.div`
  margin-top: 8px; font-size: 0.6875rem; color: #64748B; line-height: 1.5;
`;
const Err = styled.div`
  margin-top: 6px; font-size: 0.75rem; color: #DC2626;
`;
