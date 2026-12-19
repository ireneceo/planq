// services/invoiceOverdue.js — 청구서 «연체인가» 판정 한 곳 (2026-12-19)
//
// 운영 사례: 성주재단 분할 청구(선금 50% + 잔금 50%). 선금을 결제 완료로 표시해 «부분 결제» 가 됐는데
//   다음 날 연체 cron 이 **청구서 전체 기한**(12-02)만 보고 다시 «연체» 로 바꿨다. 잔금은 «최종 검수» 뒤에
//   받는 회차라 기한이 없었다 — 연체할 것이 없는데 연체로 보였다.
//
// 규칙
//   · 단건(분할 아님) — 청구서 기한(due_date)이 지났으면 연체.
//   · 분할 — 회차로 본다. **아직 안 낸 회차**(paid·canceled 아님) 중 기한이 지난 것이 하나라도 있으면 연체.
//       청구서 전체 기한은 보지 않는다(공개 페이지도 분할이면 그 칸을 그리지 않는다).
//     - 기한이 없는 회차는 «검수 뒤» 같은 조건 회차라 연체가 아니다.
//       단 **아직 한 회차도 안 냈고** 그 회차가 가장 앞 미결제 회차면 청구서 기한을 따른다
//       (회차 날짜를 안 적고 청구서 기한만 적어 보낸 경우 — 옛 동작 유지).
//   · 날짜 비교는 UTC 날짜(cron·날짜 고치기 라우트와 같은 기준 — overdue_handler.isPastDue).
//
// 쓰는 곳: 연체 cron(overdue_handler) · 회차 결제/결제 취소(invoicePayments·routes/invoices) · 날짜 고치기(routes/invoice_dates)
//   · 목록/상세 응답의 overdue_due_date·next_due_date · 대시보드(고객 «결제할 것») · Cue 재무 요약 · 결제 독촉 메일.
//   «연체인가» 를 새로 계산하는 곳은 이 함수를 쓴다 — due_date 만 따로 비교하지 않는다.

const OPEN_INST = (i) => i && i.status !== 'paid' && i.status !== 'canceled';
const dateOf = (v) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const todayUtc = (now = new Date()) => now.toISOString().slice(0, 10);

function isSplit(invoice, installments) {
  return invoice && invoice.installment_mode === 'split' && Array.isArray(installments) && installments.length > 0;
}

/**
 * 미결제 «기한 단위» 목록 — [{ due: 'YYYY-MM-DD'|null, amount, installment_id|null, installment_no|null, label }]
 *   단건은 한 줄(청구서), 분할은 미결제 회차마다 한 줄(위 규칙으로 기한을 정함).
 */
function openDueUnits(invoice, installments) {
  if (!invoice) return [];
  if (invoice.status === 'paid' || invoice.status === 'canceled' || invoice.status === 'draft') return [];
  if (!isSplit(invoice, installments)) {
    const remaining = Math.max(0, Number(invoice.grand_total || 0) - Number(invoice.paid_amount || 0));
    return [{ due: dateOf(invoice.due_date), amount: remaining, installment_id: null, installment_no: null, label: null }];
  }
  const sorted = [...installments].sort((a, b) => Number(a.installment_no || 0) - Number(b.installment_no || 0));
  const anyPaid = sorted.some((i) => i.status === 'paid');
  const open = sorted.filter(OPEN_INST);
  return open.map((i, idx) => {
    let due = dateOf(i.due_date);
    if (!due && !anyPaid && idx === 0) due = dateOf(invoice.due_date);
    return { due, amount: Number(i.amount || 0), installment_id: i.id, installment_no: i.installment_no, label: i.label || null };
  });
}

/** 연체를 만드는 가장 이른 기한(YYYY-MM-DD) — 연체가 아니면 null */
function overdueDueDate(invoice, installments, now = new Date()) {
  const today = todayUtc(now);
  const past = openDueUnits(invoice, installments).map((u) => u.due).filter((d) => d && d < today).sort();
  return past[0] || null;
}

function isInvoiceOverdue(invoice, installments, now = new Date()) {
  return overdueDueDate(invoice, installments, now) !== null;
}

/** 다음에 낼 기한 — 지난 것 포함 가장 이른 미결제 기한(없으면 null) */
function nextDueDate(invoice, installments) {
  const ds = openDueUnits(invoice, installments).map((u) => u.due).filter(Boolean).sort();
  return ds[0] || null;
}

/** 연체 회차 금액 합(독촉 메일 «결제할 금액») — 연체가 아니면 남은 금액 전체 */
function overdueAmount(invoice, installments, now = new Date()) {
  const today = todayUtc(now);
  const units = openDueUnits(invoice, installments);
  const past = units.filter((u) => u.due && u.due < today);
  return (past.length ? past : units).reduce((s, u) => s + u.amount, 0);
}

/**
 * 보낸 청구서의 «열린 상태» — 결제 표시·취소·날짜 고침·cron 이 같은 식으로 정한다.
 *   paid(다 냄) / overdue(위 판정) / partially_paid(일부 냄) / sent
 *   draft·canceled 는 그대로 돌려준다(이 함수가 열지 않는다).
 */
function openStatusOf(invoice, installments, now = new Date()) {
  if (!invoice) return null;
  if (invoice.status === 'draft' || invoice.status === 'canceled') return invoice.status;
  if (isSplit(invoice, installments)) {
    // 합계 식은 결제 표시(invoicePayments.markInstallmentPaid)의 옛 식 그대로 — 돈 판정은 바꾸지 않는다
    const total = installments.reduce((s, i) => s + Number(i.amount || 0), 0);
    const paid = installments.filter((i) => i.status === 'paid').reduce((s, i) => s + Number(i.amount || 0), 0);
    if (paid >= total) return 'paid';
    if (isInvoiceOverdue({ ...plain(invoice), status: 'sent' }, installments, now)) return 'overdue';
    return paid > 0 ? 'partially_paid' : 'sent';
  }
  const paid = Number(invoice.paid_amount || 0);
  if (invoice.status === 'paid') return 'paid';   // 단건 결제는 markInvoicePaid 만 paid 로 만든다
  if (isInvoiceOverdue({ ...plain(invoice), status: 'sent' }, installments, now)) return 'overdue';
  return paid > 0 ? 'partially_paid' : 'sent';
}

function plain(inv) {
  return (inv && typeof inv.get === 'function') ? inv.get({ plain: true }) : inv;
}

module.exports = { openDueUnits, overdueDueDate, isInvoiceOverdue, nextDueDate, overdueAmount, openStatusOf };
