// 분할 청구서 세금계산서 발행 방식(회차마다 / 완납 뒤 한 번에) — 라우트가 쓰는 조각 (2026-12-01, Fable 설계).
//   판정 자체(receiptIssueModeOf·receiptIssueLockOf)는 receiptsDue 한 곳 — 여기는 그 판정에 넣을 행을 읽고 응답 모양을 만든다.
const { InvoiceInstallment } = require('../models');
const { receiptIssueModeOf, receiptIssueLockOf } = require('./receiptsDue');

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

module.exports = { taxMarksOf, issuerIssueView, publicIssueView };
