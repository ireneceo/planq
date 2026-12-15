// 청구서의 «지금 처리할 일» — 결제 완료 / 증빙(세금계산서·현금영수증) 발행번호 입력 (2026-12-15)
//
// 왜 한 함수인가: 같은 버튼이 상세 머리줄·회차 줄·청구서 목록·결제 추적 네 곳에 선다.
//   자리마다 조건을 따로 쓰면 한 곳에서만 버튼이 사라진다(Irene «버튼들 다 어디 간거야? … 결제완료랑 병행하는 일»).
//   증빙 판정 재료(receipt_kind·receipt_issue·receipt_timing)는 서버가 목록·상세 모두에 같은 함수로 내려준다.
import type { ApiInstallment, ApiInvoice } from '../../services/invoices';

export const LIVE_STATUSES = ['sent', 'partially_paid', 'overdue'];

export type PayStep = { installment: ApiInstallment | null };
export type ReceiptStep = { kind: 'tax' | 'cash'; installment: ApiInstallment | null };

const openInsts = (inv: ApiInvoice) =>
  [...(inv.installments || [])].filter((i) => i.status !== 'canceled').sort((a, b) => a.installment_no - b.installment_no);

/** 결제 완료로 표시할 다음 대상 — 단건은 청구서, 분할은 아직 안 낸 가장 앞 회차. 없으면 null */
export function nextPayStep(inv: ApiInvoice): PayStep | null {
  if (!LIVE_STATUSES.includes(inv.status)) return null;
  if (inv.installment_mode !== 'split') return { installment: null };
  const ins = openInsts(inv).find((i) => i.status !== 'paid');
  return ins ? { installment: ins } : null;
}

/** 그 회차에 지금 세금계산서 발행번호를 넣을 수 있나(회차마다 발행일 때) — 회차 줄 버튼과 nextReceiptStep 이 같이 쓴다 */
export function installmentTaxOpen(inv: ApiInvoice, ins: ApiInstallment): boolean {
  if (inv.receipt_kind !== 'tax' || inv.installment_mode !== 'split') return false;
  // 초안·취소 청구서에는 열지 않는다(2026-12-15 Fable 점검 ①)
  if (!LIVE_STATUSES.includes(inv.status) && inv.status !== 'paid') return false;
  if (inv.receipt_issue?.mode === 'once') return false;
  if (inv.tax_invoice_status === 'issued' || inv.tax_invoice_external_id) return false;
  if (ins.status === 'canceled' || ins.tax_invoice_no) return false;
  return ins.status === 'paid' || inv.receipt_timing?.mode === 'before_payment';
}

/** 증빙 발행번호를 넣을 다음 대상. 결제 후 발행이면 결제가 끝난 것만, 결제 전 발행이면 미결제도. 없으면 null */
export function nextReceiptStep(inv: ApiInvoice): ReceiptStep | null {
  const kind = inv.receipt_kind;
  if (!kind) return null;
  if (!LIVE_STATUSES.includes(inv.status) && inv.status !== 'paid') return null;
  const before = inv.receipt_timing?.mode === 'before_payment';
  if (kind === 'cash') {
    if (inv.installment_mode === 'split') return null;   // 분할 현금영수증은 증빙 탭에서(회차 줄 버튼은 아직 없음)
    if (inv.cash_receipt_status === 'issued' || inv.cash_receipt_no) return null;
    return inv.status === 'paid' ? { kind: 'cash', installment: null } : null;
  }
  if (inv.tax_invoice_status === 'issued' || inv.tax_invoice_external_id) return null;
  if (inv.installment_mode === 'split' && inv.receipt_issue?.mode !== 'once') {
    const ins = openInsts(inv).find((i) => installmentTaxOpen(inv, i));
    return ins ? { kind: 'tax', installment: ins } : null;
  }
  return inv.status === 'paid' || before ? { kind: 'tax', installment: null } : null;
}
