// 분할 청구서 세금계산서 발행 방식(회차마다 / 완납 뒤 한 번에) — 라우트가 쓰는 조각 (2026-12-01, Fable 설계).
//   판정 자체(receiptIssueModeOf·receiptIssueLockOf)는 receiptsDue 한 곳 — 여기는 그 판정에 넣을 행을 읽고 응답 모양을 만든다.
const { InvoiceInstallment } = require('../models');
const { receiptIssueModeOf, receiptIssueLockOf, receiptTimingOf, PRE_PAY_STATUSES } = require('./receiptsDue');

// 회차 발행번호 — 부모 invoice 는 호출부가 이미 business_id(또는 share_token)로 찾은 행이다.
async function taxMarksOf(invoice) {
  return InvoiceInstallment.findAll({ where: { invoice_id: invoice.id }, attributes: ['id', 'tax_invoice_no'] });
}

// 발행자 상세 응답의 receipt_issue — by = 누가 정했나(client 희망 / issuer 확정 / null 기본값)
function issuerIssueView(invoice, installments, kind) {
  const mode = receiptIssueModeOf(invoice, installments || [], kind);
  if (!mode) return null;
  const ri = invoice.meta && invoice.meta.receipt_issue ? invoice.meta.receipt_issue : null;
  const same = !!ri && ri.mode === mode;
  return {
    mode,
    by: same ? (ri.by || null) : null,
    at: same ? (ri.at || null) : null,
    locked_reason: receiptIssueLockOf(invoice, installments || [], 'issuer'),
  };
}

// 공개 응답의 receipt.issue — 고객이 고를 수 있는지까지
function publicIssueView(invoice, installments, kind) {
  const mode = receiptIssueModeOf(invoice, installments || [], kind);
  const locked = mode ? receiptIssueLockOf(invoice, installments || [], 'client') : null;
  return { mode, locked_reason: locked, can_choose: !!mode && !locked };
}

// ─── 세금계산서 발행 시점(결제 전 발행 = 선발행, 2026-12-07 Fable 설계) ───
// 고객이 «희망» 을 바꿀 수 없는 이유 — null 이면 바꿀 수 있다.
//   발행자가 정함 / 이미 발행(청구서·회차 아무거나) / 미결제 발송 상태가 아님(완납·취소·초안)
function receiptTimingLockOf(invoice, installments, who) {
  const list = installments || invoice.installments || [];
  if (list.some((i) => !!i.tax_invoice_no) || invoice.tax_invoice_status === 'issued' || invoice.tax_invoice_external_id) return 'tax_issued';
  if (!PRE_PAY_STATUSES.includes(invoice.status)) return 'not_open';
  const rt = invoice.meta && invoice.meta.receipt_timing;
  if (who === 'client' && rt && rt.by === 'issuer') return 'issuer_decided';
  return null;
}

// 발행자 상세 응답의 receipt_timing — by = issuer 확정 / client 희망 / client_default 고객 기본값 / null 기본
function issuerTimingView(invoice, client, installments, kind) {
  const t = receiptTimingOf(invoice, client, kind);
  if (!t) return null;
  return { ...t, client_default: !!(client && client.tax_invoice_before_payment), locked_reason: receiptTimingLockOf(invoice, installments, 'issuer') };
}

// 공개 응답의 receipt.timing — 고객에게 약속하는 말은 발행자 확정·고객 기본값일 때만(희망 단계는 «요청 전달»)
function publicTimingView(invoice, client, installments, kind) {
  const t = receiptTimingOf(invoice, client, kind);
  if (!t) return null;
  const locked = receiptTimingLockOf(invoice, installments, 'client');
  return { mode: t.mode, confirmed: t.mode === 'before_payment' && (t.by === 'issuer' || t.by === 'client_default'), requested: t.by === 'client', can_choose: !locked, locked_reason: locked };
}

module.exports = { taxMarksOf, issuerIssueView, publicIssueView, receiptTimingLockOf, issuerTimingView, publicTimingView };
