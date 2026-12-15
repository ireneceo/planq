// 결제 완료 표시 · 증빙 발행번호 입력 — 상세·목록·결제 추적이 같이 쓰는 처리 한 벌 (2026-12-15)
//
//   옛날엔 상세 드로어 안에만 있어 목록·결제 추적에서는 처리할 수 없었고, 분할 회차는 ⋮ 메뉴가
//   뒤 막(z 1000)에 가려 눌러도 닫히기만 했다(Irene «분할 청구에서 결제 마킹이 안돼»).
//   ★ 결제 완료는 묻고 한다 — 어느 회차·얼마인지 문구에 적는다(되돌릴 수는 있지만 고객 화면·매출에 바로 반영된다).
//   ★ 권한은 서버(대표 전용 · assertInvoiceMutationOwner)가 본다. 화면은 caps.canMarkPaid / canMarkReceipt 로 버튼만 가른다.
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { apiFetch } from '../../contexts/AuthContext';
import {
  formatMoney, markInstallmentPaid, updateInvoiceStatus,
  markInstallmentTaxInvoice, markInvoiceTaxInvoice, markInvoiceCashReceipt,
  type ApiInstallment, type ApiInvoice,
} from '../../services/invoices';
import { invoiceErrorText } from './invoiceErrors';
import ReceiptNoModal from './ReceiptNoModal';

type ReceiptTarget = { invoice: ApiInvoice; installmentId: number | null; kind: 'tax' | 'cash' };

export function useInvoicePayActions(onDone: (invoiceId: number) => void | Promise<void>) {
  const { t } = useTranslation('qbill');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<{ title: string; message: string; invoiceId: number; run: () => Promise<void> } | null>(null);
  const [failText, setFailText] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptTarget | null>(null);

  const fail = (e: unknown) => setFailText(invoiceErrorText(e, t) || (e instanceof Error && e.message === 'invalid_state'
    ? t('quick.invalidState', '그 사이 상태가 바뀌었어요. 화면을 다시 확인해 주세요') as string
    : t('detail.financeError', '처리에 실패했습니다') as string));

  /** 결제 완료로 표시 — installment 가 있으면 그 회차, 없으면 청구서 전체 */
  const markPaid = (inv: ApiInvoice, ins: ApiInstallment | null, payerMemo?: string | null) => {
    const message = ins
      ? t('quick.markPaidInstMsg', {
        no: ins.installment_no, label: ins.label || '', amount: formatMoney(ins.amount, inv.currency), number: inv.invoice_number,
        defaultValue: '{{number}} · {{no}}차 «{{label}}» {{amount}} 입금을 확인했나요? 이 회차를 결제 완료로 표시합니다.',
      })
      : t('quick.markPaidMsg', {
        amount: formatMoney(inv.grand_total, inv.currency), number: inv.invoice_number,
        defaultValue: '{{number}} · {{amount}} 입금을 확인했나요? 이 청구서를 결제 완료로 표시합니다.',
      });
    setAsk({
      title: t('detail.confirm.markPaidTitle', '결제 완료 처리') as string,
      message: message as string,
      invoiceId: inv.id,
      run: async () => {
        if (ins) await markInstallmentPaid(inv.business_id, inv.id, ins.id, { paid_at: new Date().toISOString(), ...(payerMemo ? { payer_memo: payerMemo } : {}) });
        else await updateInvoiceStatus(inv.business_id, inv.id, 'paid');
      },
    });
  };

  /** 발행번호 입력 창 — installmentId 가 있으면 그 회차(세금계산서), 없으면 청구서 단위 */
  const openReceipt = (inv: ApiInvoice, installmentId: number | null, kind: 'tax' | 'cash') => setReceipt({ invoice: inv, installmentId, kind });

  const submitReceipt = async (no: string, file: File | null, opts: { date: string; notify: boolean }) => {
    if (!receipt || busy) return;
    const { invoice: inv, installmentId, kind } = receipt;
    setBusy(true);
    try {
      let fileId: number | undefined;
      if (file) {
        const fd = new FormData();
        fd.append('file', file);
        const ur = await apiFetch(`/api/files/${inv.business_id}`, { method: 'POST', body: fd });
        const uj = await ur.json();
        if (!uj.success || !uj.data?.id) throw new Error(uj.message || 'file_upload_failed');
        fileId = Number(uj.data.id);
      }
      // notify_customer 를 늘 명시한다 — 안 보내면 서버 기본이 «발송» 이라 묻지 않고 고객 메일이 나갔다(2026-12-15 Fable 점검 ②)
      const common = { file_id: fileId, notify_customer: opts.notify };
      if (installmentId != null) await markInstallmentTaxInvoice(inv.business_id, inv.id, installmentId, { tax_invoice_no: no, tax_invoice_at: opts.date, ...common });
      else if (kind === 'cash') await markInvoiceCashReceipt(inv.business_id, inv.id, { cash_receipt_no: no, cash_receipt_at: opts.date, ...common });
      else await markInvoiceTaxInvoice(inv.business_id, inv.id, { tax_invoice_no: no, tax_invoice_at: opts.date, ...common });
      setReceipt(null);
      await onDone(inv.id);
    } catch (e) { fail(e); }
    finally { setBusy(false); }
  };

  const dialogs: ReactNode = (
    <>
      {ask && (
        <ConfirmDialog isOpen title={ask.title} message={ask.message} variant="info"
          confirmText={t('quick.markPaidConfirm', '결제 완료로 표시') as string}
          onClose={() => setAsk(null)}
          onConfirm={() => {
            const a = ask; setAsk(null);
            if (busy) return;
            setBusy(true);
            a.run().then(() => onDone(a.invoiceId)).catch(fail).finally(() => setBusy(false));
          }} />
      )}
      {failText && (
        <ConfirmDialog isOpen title={t('quick.failTitle', '처리하지 못했습니다') as string} message={failText} variant="warning"
          confirmText={t('common.confirm', '확인') as string} onConfirm={() => setFailText(null)} onClose={() => setFailText(null)} />
      )}
      <ReceiptNoModal
        open={!!receipt}
        kind={receipt?.kind || 'tax'}
        title={receipt ? receiptTitle(receipt, t) : ''}
        busy={busy}
        notifyEmail={receipt?.invoice.receipt_notify_email || null}
        onClose={() => setReceipt(null)}
        onSubmit={submitReceipt}
      />
    </>
  );

  return { busy, markPaid, openReceipt, dialogs };
}

function receiptTitle(r: ReceiptTarget, t: TFunction<'qbill'>): string {
  const ins = r.installmentId != null ? (r.invoice.installments || []).find((i) => i.id === r.installmentId) : null;
  const base = (r.kind === 'cash' ? t('detail.tax.cashPromptTitle', '현금영수증 번호 입력') : t('detail.tax.issuePromptTitle')) as string;
  return ins ? `${base} · ${t('quick.instTag', { no: ins.installment_no, defaultValue: '{{no}}차' })}` : base;
}
