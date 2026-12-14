// routes/stripeWebhook.js — Stripe webhook (platform merchant = PlanQ 구독).
//   서명검증 필수 → 결제 성공 시 기존 멱등 착지점 billing.markPaymentPaid 호출(webhook 이 진실원천).
//   ⚠️ raw body 필요 — server.js 에서 express.json() 前에 express.raw 로 마운트:
//      app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }), require('./routes/stripeWebhook'));
//   POS routes/webhooks-payments.js 패턴 이식. 분리: SAAS_BILLING_VS_QBILL_SEPARATION.md (payments 만, invoices 무관)
const express = require('express');
const router = express.Router();
const { getStripeForMerchant, getStripeKeysForMerchant } = require('../services/stripeService');
const billing = require('../services/billing');
const Payment = require('../models/Payment');

// 확정하지 못한 카드 결제 — 돈은 Stripe 에 들어왔는데 PlanQ 청구는 그대로다. Stripe 에는 200 을 돌려줘 재전송이 없으므로
//   사람이 알아야 한다(2026-12-08 Fable 해외 USD 2차 지적 ③). 알림 실패는 웹훅 응답을 막지 않는다.
function alertAdmins(pay, what) {
  setImmediate(() => {
    try {
      const { notifyPlatformAdmins, APP_URL } = require('../services/platformNotify');
      const amountStr = require('../services/money').formatMoney(pay.amount, pay.currency, 'ko');
      notifyPlatformAdmins({
        eventKind: 'payment',
        title: `카드 결제 확인 필요 — 결제 #${pay.id} (${amountStr})`,
        body: `워크스페이스 ID ${pay.business_id}. ${what}.`,
        link: `${APP_URL}/admin/payments?payment=${pay.id}`,
        ctaLabel: '결제 보기',
        relatedEntityId: pay.id,
      }).catch(() => null);
    } catch { /* noop */ }
  });
}

// audit-exempt: 결제 확정 감사는 services/billing.markPaymentPaid 가 쓴다. 서명 실패·불일치는 무인증 입력이라 감사하지 않는다(AUDIT_GAPS §B)
router.post('/', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let stripe, webhookSecret;
  try {
    stripe = await getStripeForMerchant('platform');
    ({ webhookSecret } = await getStripeKeysForMerchant('platform'));
  } catch {
    return res.status(503).send('stripe not configured');
  }
  if (!webhookSecret) return res.status(503).send('no webhook secret');

  // 서명 검증 — req.body 는 raw Buffer 여야 함(마운트 시 express.raw)
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    return res.status(400).send(`signature verification failed: ${err.message}`);
  }

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'payment_intent.succeeded') {
      const obj = event.data.object;
      // metadata 는 session·payment_intent 양쪽에 심어둠(startPlatformSubscriptionCheckout)
      const paymentId = Number(obj.metadata?.payment_id || 0);
      const kind = obj.metadata?.kind;
      if (paymentId && (kind === 'saas_subscription' || kind === 'saas_addon')) {
        const pay = await Payment.findByPk(paymentId);
        // 결제가 끝난 이벤트인데 청구가 이미 닫혀 있다(교체·취소) — 돈은 받았는데 확정할 곳이 없다. 관리자에게 알린다.
        //   checkout.session.completed 만 본다(payment_intent.succeeded 는 같은 결제의 두 번째 이벤트라 알림이 겹친다).
        if (pay && pay.status !== 'pending' && pay.status !== 'paid' && event.type === 'checkout.session.completed') {
          console.error(`[stripe-webhook] 닫힌 청구에 카드 결제 도착 — 결제 #${pay.id} status=${pay.status}`);
          alertAdmins(pay, `닫힌 청구(${pay.status})에 카드 결제가 들어옴 — Stripe 에서 환불하거나 수동 처리`);
        }
        // 이미 확정된 청구에 **다른** 결제가 또 도착 — 같은 청구를 두 번 낸 것(웹훅 전 결제창 재오픈 · 입금 확인 뒤 열려 있던 카드 창).
        //   같은 결제의 재전송(PI 가 같음)은 조용히 넘긴다(Fable 2026-12-08 3차 비차단 1).
        if (pay && pay.status === 'paid' && event.type === 'checkout.session.completed') {
          const pi = typeof obj.payment_intent === 'string' ? obj.payment_intent : null;
          if (pi && pay.stripe_payment_intent && pi !== pay.stripe_payment_intent) {
            console.error(`[stripe-webhook] 이미 확정된 청구에 다른 카드 결제 도착 — 결제 #${pay.id} (${pay.stripe_payment_intent} ≠ ${pi})`);
            alertAdmins(pay, `이미 결제 완료된 청구에 카드 결제가 한 번 더 들어옴(${pi}) — Stripe 에서 환불`);
          } else if (pi && !pay.stripe_payment_intent) {
            console.error(`[stripe-webhook] 계좌이체로 확정된 청구에 카드 결제 도착 — 결제 #${pay.id} (${pi})`);
            alertAdmins(pay, `이미 결제 완료(카드 아님)된 청구에 카드 결제가 들어옴(${pi}) — Stripe 에서 환불`);
          }
        }
        if (pay && pay.status === 'pending') {
          // ★ 금액·통화 대조 — Stripe 가 받은 값이 결제 건과 다르면 확정하지 않는다(설계 docs/OVERSEAS_USD_BILLING_DESIGN.md «불일치 → 확정 안 됨»).
          //   session 은 amount_total, payment_intent 는 amount. 값이 없는 이벤트는 대조 없이(옛 동작).
          const paidMinor = obj.amount_total != null ? Number(obj.amount_total) : (obj.amount != null ? Number(obj.amount) : null);
          const paidCur = obj.currency ? String(obj.currency).toUpperCase() : null;
          const { toMinorUnits } = require('../services/money');
          const wantMinor = toMinorUnits(pay.amount, pay.currency);
          if ((paidMinor != null && paidMinor !== wantMinor) || (paidCur && paidCur !== String(pay.currency || 'KRW').toUpperCase())) {
            console.error(`[stripe-webhook] 금액·통화 불일치 — 결제 #${pay.id} 확정 안 함 (받음 ${paidMinor} ${paidCur} / 결제 건 ${wantMinor} ${pay.currency})`);
            alertAdmins(pay, `금액·통화 불일치 (받음 ${paidMinor} ${paidCur} / 청구 ${wantMinor} ${pay.currency})`);
            return res.json({ received: true, mismatch: true });
          }
          await pay.update({
            stripe_payment_intent: typeof obj.payment_intent === 'string' ? obj.payment_intent : (obj.id || pay.stripe_payment_intent),
            stripe_customer_id: obj.customer || pay.stripe_customer_id,
          });
          // 멱등 단일 착지점 — 이미 paid 면 내부에서 alreadyPaid 반환(webhook 재전송 안전). system 호출(marked_by=null).
          if (pay.kind === 'addon') {
            await require('../services/addonBilling').markAddonPaid({ paymentId: pay.id, markedByUserId: null, payerName: 'Stripe' });
          } else {
            await billing.markPaymentPaid({ paymentId: pay.id, markedByUserId: null, payerName: 'Stripe', source: 'stripe_webhook' });
          }
        }
      }
    }
    // 그 외 이벤트는 무시(2xx 로 ack — Stripe 재전송 방지)
    return res.json({ received: true });
  } catch (err) {
    console.error('[stripe-webhook] handler error:', err.message);
    return res.status(500).send('handler error');
  }
});

module.exports = router;
