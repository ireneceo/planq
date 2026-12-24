// 결제 착지 — 종류(kind)마다 «입금 확인 = 무엇을 여는가» 가 다르다. 관리자 입금 확인·Stripe 웹훅이 이 한 함수로 간다.
//   plan → billing.markPaymentPaid(구독 기간) · addon·topup(한 번 충전) → addonBilling.markAddonPaid(한도는 신청 때 이미) ·
//   credit → messenger/creditPurchase.markCreditPaid(알림 크레딧 적립, 2026-12-19).
//   ★ 모르는 kind 는 던진다 — 플랜 착지로 떨어지면 subscription_not_found 로 500 이 나거나(웹훅이면 Stripe 재시도 폭주) 엉뚱한 구독을 건드린다.
//   감사는 각 서비스 안(트랜잭션 안 writeAudit) — 여기서 또 쓰지 않는다.
async function markPaidByKind(pay, { markedByUserId = null, payerName, payerMemo, taxInvoice = null, source = 'manual', actor = null } = {}) {
  if (pay.kind === 'addon' || pay.kind === 'topup') {   // 한 번 충전도 한도는 신청 때 이미 열렸다 — 결제 확정만
    return require('./addonBilling').markAddonPaid({ paymentId: pay.id, markedByUserId, payerName, payerMemo, taxInvoice });
  }
  if (pay.kind === 'credit') {
    return require('./messenger/creditPurchase').markCreditPaid({ paymentId: pay.id, markedByUserId, payerName, payerMemo, taxInvoice, source, actor });
  }
  if (pay.kind === 'plan') {
    return require('./billing').markPaymentPaid({ paymentId: pay.id, markedByUserId, payerName, payerMemo, taxInvoice, source, actor });
  }
  const e = new Error('unknown_payment_kind'); e.code = 'unknown_payment_kind'; e.statusCode = 409; throw e;
}

module.exports = { markPaidByKind };
