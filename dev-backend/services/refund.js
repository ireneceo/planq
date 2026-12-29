// 결제 환불 — 한 함수, 두 모드. 설계 docs/TRIAL_REFUND_DESIGN.md §3·§4
//
//   mode 'trial'  : 체험 중 결제를 «해지하고 환불 요청» 한 건. 결제 → refunded, 구독 → canceled('trial_refund'),
//                   워크스페이스 → 체험(trialing, 종료일 불변) 또는 이미 체험이 끝났으면 past_due + 유예 7일.
//   mode 'manual' : 관리자 [환불]·고객 요청 환불. docs/REFUND_CANCEL_DESIGN.md §5 (Fable DESIGN_OK 2026-10-22):
//                   · 플랜 결제가 그 구독의 마지막 유료 결제(billing.refundCancelsSubscription)면 구독 canceled('refund') + 즉시 무료
//                   · 애드온 결제면 그만큼 한도 회수(addonBilling.revokeUnitsInTx)
//                   · 그 밖(지난 기간 결제 등)·keepSubscription(보상성 환불)이면 결제만 refunded
//                   판정은 트랜잭션 안에서 다시 본다(밖에서 본 값으로 쓰지 않는다).
//
//   ★ 돈 먼저, 장부 나중 — 카드 환불(Stripe)은 트랜잭션 **밖에서** 먼저 하고(idempotencyKey), 실패하면 DB 를 건드리지 않는다.
//     재시도는 같은 키라 Stripe 가 같은 환불을 돌려준다(두 번 나가지 않는다).
//   ★ Stripe 호출은 viaStripe:true 일 때만 — 기본으로 켜면 이미 Stripe 대시보드에서 손으로 돌려준 건을 두 번 환불한다.
//   ★ 카드 결제를 Stripe 없이 «환불» 로 적는 것은 관리자가 «바깥에서 이미 돌려줬다»(refundedOutside) 고 확인할 때만.
//     2026-11-03 운영: 카드 결제가 우리 쪽은 환불·대표 알림까지 나갔는데 돈은 안 돌아갔다 — [환불] 버튼·Stripe 끈 처리·
//     결제 번호 없는 결제가 모두 확인 없이 기록만 했다. viaStripe 인데 결제 번호가 없으면 조용히 건너뛰지 않고 거절한다.
//   ★ 감사는 트랜잭션 안 writeAudit(돈이다 — markPaymentPaid 와 같은 철학).
const { sequelize } = require('../config/database');
const { Payment, Subscription, Business, BusinessPlanHistory, User } = require('../models');
const billing = require('./billing');
const PLANS = require('../config/plans');
const { tr } = require('./notifyCopy');

const GRACE_DAYS = 7;

function err(code, statusCode = 409) { const e = new Error(code); e.code = code; e.statusCode = statusCode; return e; }
const isCardMethod = (p) => p.method === 'stripe' || p.method === 'card';
const isCard = (p) => isCardMethod(p) && !!p.stripe_payment_intent;

// Stripe 거절은 우리 코드(409)로 바꿔 던진다 — Stripe 의 statusCode 를 그대로 흘리면 401(키 오류)이
//   화면의 «로그인 만료» 처리(토큰 갱신 → 같은 요청 재전송)로 빠지고, 404(다른 Stripe 계정의 결제)는
//   «없음» 으로 읽힌다(2026-10-30 Stripe 키 교체 뒤 환불 실패 신고). 어느 경우든 DB 는 건드리기 전이다.
function stripeRefundError(e) {
  if (e && e.code === 'STRIPE_NOT_CONFIGURED') return err('stripe_not_configured', 409);
  if (!e || typeof e.type !== 'string' || !e.type.startsWith('Stripe')) return e;
  console.warn('[refund stripe]', e.type, e.statusCode, e.code || '', e.message);
  if (e.type === 'StripeAuthenticationError') return err('stripe_auth_failed', 409);
  if (e.code === 'resource_missing') return err('stripe_payment_not_found', 409);
  if (e.code) return err(e.code, 409);   // more_permissions_required · charge_already_refunded 등 — 화면이 코드로 안내
  return err(e.type === 'StripePermissionError' ? 'more_permissions_required' : 'stripe_error', 409);
}

async function stripeRefund(payment) {
  try {
    const { getStripeForMerchant } = require('./stripeService');
    const stripe = await getStripeForMerchant('platform');
    const r = await stripe.refunds.create(
      { payment_intent: payment.stripe_payment_intent },
      { idempotencyKey: `planq-refund-${payment.id}` },
    );
    if (r && (r.status === 'failed' || r.status === 'canceled')) {
      console.warn('[refund stripe] refund', r.id, r.status, r.failure_reason || '');
      throw err('stripe_refund_failed', 409);
    }
    return r && r.id ? r.id : null;
  } catch (e) { throw e.statusCode === 409 ? e : stripeRefundError(e); }
}

/**
 * @returns {{ payment, alreadyRefunded?: boolean, restoredTo?: 'trialing'|'past_due'|'free'|null, stripeRefundId?: string|null, addonUnitsRemoved?: number|null }}
 */
async function refundPayment({ paymentId, mode = 'manual', reason, viaStripe = false, refundedOutside = false, keepSubscription = false, cancelNotifiedAddons = false, allowCreditPartial = false, adminUserId = null, actor = null, _stripeRefund = stripeRefund }) {
  if (mode !== 'trial' && mode !== 'manual') throw err('invalid_mode', 400);
  const pre = await Payment.findByPk(paymentId);
  if (!pre) throw err('payment_not_found', 404);
  if (pre.status === 'refunded') return { payment: pre, alreadyRefunded: true, restoredTo: null };
  if (pre.status !== 'paid') throw err('only_paid_can_refund', 400);

  // 알림 크레딧 충전(kind credit)은 체험 환불 대상이 아니다 — 관리자 manual 로만(남은 만큼 거둔다 · messenger/credits.clawbackPurchaseInTx).
  if (pre.kind === 'credit' && mode === 'trial') throw err('credit_not_trial_refundable', 409);
  let creditPlanCode = null;
  if (pre.kind === 'credit') {
    const mc = require('./messenger/credits');
    await mc.ensureRow(pre.business_id);   // 잔액 행은 트랜잭션 밖에서(교착 방지)
    creditPlanCode = await mc.planCodeFor(pre.business_id);
    // 처리 시점에 다시 본다(Fable 완료 검증 B2) — 요청 뒤에 쓴 크레딧까지 전액 환불되지 않게. 이 충전분이 남은 충전분보다 많으면(=일부 썼다)
    //   관리자가 «남은 만큼만 거두고 금액은 전액» 을 알고 넘길 때(allowCreditPartial)만 처리한다. 돈(Stripe)보다 먼저 막는다.
    if (!keepSubscription && !allowCreditPartial) {
      const pk = require('./messenger/creditPurchase').packOf(pre);
      const bal = await mc.status({ businessId: pre.business_id, planCode: creditPlanCode });
      if (bal.paid_remaining < pk.credits) {
        const e = err('credit_partially_used', 409);
        e.detail = { credits: pk.credits, paid_remaining: bal.paid_remaining };
        throw e;
      }
    }
  }

  // 트랜잭션 전에 자격을 먼저 본다 — 자격 없는 건으로 Stripe 에서 돈이 나가면 안 된다(안에서 한 번 더 본다).
  if (mode === 'trial') {
    const ctx = await billing.loadTrialRefundContext(pre.business_id, { paymentId: pre.id });
    const j = billing.trialRefundability({ ...ctx, stage: 'process' });
    if (!j.eligible) throw err(j.reason, 409);
  }

  // 체험 환불은 그 선결제 기간에 딸린 애드온 청구까지 되돌린다(2026-11-29 Fable 설계 — 미결제는 닫고, 낸 것은 같이 환불).
  //   «입금했어요» 를 누른 미결제는 조용히 닫지 않는다 — 관리자가 먼저 입금 확인하거나 «돈 안 들어옴» 을 확인(cancelNotifiedAddons)해야 한다.
  const trialAddons = mode === 'trial' ? await billing.trialPeriodAddonPayments(pre) : [];
  if (mode === 'trial') {
    if (!cancelNotifiedAddons && trialAddons.some((a) => a.status === 'pending' && a.notify_paid_at)) throw err('addon_payment_notified', 409);
    for (const a of trialAddons.filter((x) => x.status === 'paid' && isCardMethod(x))) {
      if (viaStripe && !a.stripe_payment_intent) throw err('stripe_intent_missing', 409);
      if (!viaStripe && !refundedOutside) throw err('card_refund_not_confirmed', 409);
    }
  }

  if (isCardMethod(pre)) {
    if (viaStripe && !pre.stripe_payment_intent) throw err('stripe_intent_missing', 409);
    if (!viaStripe && !refundedOutside) throw err('card_refund_not_confirmed', 409);
  }

  // 애드온 환불은 한도를 회수하고 미결제 플랜 청구도 줄인다 — 열린 카드 결제창이 있으면 먼저 닫는다(트랜잭션 밖 · Fable 검증 B1).
  //   Stripe 환불보다 앞 · 실패해도 환불을 막지 않는다(못 닫으면 sync 가 그 청구를 «얼음» 으로 둔다 — Fable 3차 비차단 2).
  if (mode === 'manual' && pre && pre.kind === 'addon' && !keepSubscription) {
    try { await require('./pendingPlanSync').releaseStripeSession(pre.business_id); } catch (e) { console.warn('[refund] release stripe session failed', e.message); }
  }

  let stripeRefundId = null;
  if (viaStripe && isCard(pre)) stripeRefundId = await _stripeRefund(pre);   // 실패하면 여기서 throw — DB 불변
  // 카드로 낸 딸린 애드온도 돈 먼저(결제별 idempotencyKey — 재시도해도 두 번 안 나간다). 하나라도 실패하면 DB 불변.
  const addonStripeIds = {};
  if (viaStripe) for (const a of trialAddons.filter((x) => x.status === 'paid' && isCard(x))) addonStripeIds[a.id] = await _stripeRefund(a);
  const t = await sequelize.transaction();
  try {
    const pay = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (pay.status === 'refunded') { await t.rollback(); return { payment: pay, alreadyRefunded: true, restoredTo: null, stripeRefundId }; }
    if (pay.status !== 'paid') throw err('only_paid_can_refund', 400);
    const now = new Date();
    const refundReason = reason ? String(reason).slice(0, 255) : (mode === 'trial' ? '체험 중 환불' : '관리자 환불');
    let restoredTo = null;
    let audit = {};
    let addonUnitsRemoved = null;
    let creditsRemoved = null;
    let pendingSync = null;
    const addonRefundedIds = [];
    const addonCanceledIds = [];

    if (mode === 'trial') {
      // 잠금 순서 pay → 딸린 애드온 결제(id 오름차순) → sub → biz
      const addons = await billing.trialPeriodAddonPayments(pay, { transaction: t, lock: true });
      const sub = pay.subscription_id ? await Subscription.findByPk(pay.subscription_id, { transaction: t, lock: t.LOCK.UPDATE }) : null;
      const biz = await Business.findByPk(pay.business_id, { transaction: t, lock: t.LOCK.UPDATE });
      // 애드온을 refunded 로 바꾸기 **전에** 센다 + kind plan 만(애드온 체험 환불이 «체험 환불 1회» 로 세지지 않게)
      const used = await Payment.count({ where: { business_id: pay.business_id, kind: 'plan', status: 'refunded', refund_kind: 'trial' }, transaction: t });
      const j = billing.trialRefundability({ payment: pay, sub, biz, trialRefundsUsed: used, stage: 'process' });
      if (!j.eligible) throw err(j.reason, 409);
      if (!cancelNotifiedAddons && addons.some((a) => a.status === 'pending' && a.notify_paid_at)) throw err('addon_payment_notified', 409);
      for (const a of addons) {
        if (a.status === 'pending') {
          const [n] = await Payment.update({ status: 'canceled', cancel_reason: 'trial_refund' }, {
            where: { id: a.id, status: 'pending', ...(cancelNotifiedAddons ? {} : { notify_paid_at: null }) }, transaction: t,
          });
          if (n === 1) {
            addonCanceledIds.push(a.id);
            // 건별로 남긴다 — 특히 «입금했어요» 를 누른 청구를 관리자가 닫은 사실(Fable 완료 검증 비차단 5)
            await require('./auditService').writeAudit({
              userId: (actor && actor.userId) || adminUserId || null, businessId: a.business_id,
              action: 'payment.canceled', targetType: 'payment', targetId: a.id, ipAddress: (actor && actor.ip) || null,
              newValue: { cancel_reason: 'trial_refund', parent_payment_id: pay.id, amount: Number(a.amount), currency: a.currency,
                addon_code: a.addon_code, notified: !!a.notify_paid_at },
            }, { transaction: t });
          }
        } else if (a.status === 'paid') {
          if (isCardMethod(a) && !addonStripeIds[a.id] && !refundedOutside) throw err('card_refund_not_confirmed', 409);
          await a.update({
            status: 'refunded', refunded_at: now, refund_reason: refundReason, refund_kind: 'trial',
            stripe_refund_id: addonStripeIds[a.id] || a.stripe_refund_id || null, refund_account_enc: null,
          }, { transaction: t });
          addonRefundedIds.push(a.id);
          await require('./auditService').writeAudit({
            userId: (actor && actor.userId) || adminUserId || null, businessId: a.business_id,
            action: 'payment.refunded', targetType: 'payment', targetId: a.id, ipAddress: (actor && actor.ip) || null,
            newValue: { kind: 'trial', parent_payment_id: pay.id, amount: Number(a.amount), currency: a.currency, method: a.method,
              addon_code: a.addon_code, stripe_refund_id: addonStripeIds[a.id] || null, reason: refundReason },
          }, { transaction: t });
        }
      }
      // 애드온 한도(addon_*)는 회수하지 않는다 — 체험으로 돌아가고 «체험 중 애드온은 무료», 다음 체크아웃이 buildRenewalLines 로 포함한다.

      // 아직 안 낸 한 번 충전도 닫는다(체험에는 충전이 없다) — 이미 낸 충전은 산 것이라 그대로 둔다. 통보가 온 건은 사람이 본다
      await Payment.update({ status: 'canceled', cancel_reason: 'trial_refund' }, { where: { business_id: pay.business_id, kind: 'topup', status: 'pending', notify_paid_at: null }, transaction: t });
      await sub.update({ status: 'canceled', canceled_at: now, cancel_reason: 'trial_refund' }, { transaction: t });
      await billing.closeDeadPendingPayments(pay.business_id, t);

      const fromPlan = biz.plan;
      const toPlan = PLANS.resolveTrialPlan(biz.plan);
      const trialLeft = biz.trial_ends_at && new Date(biz.trial_ends_at) > now;
      if (trialLeft) {
        // 체험은 그대로 — 종료일을 늘리지 않는다(«체험기간은 그대로»). 비용 캡은 trialing 으로 자동 복귀.
        await biz.update({ plan: toPlan, subscription_status: 'trialing', plan_expires_at: null, grace_ends_at: null, scheduled_plan: null,
          ...(toPlan === 'starter' ? { addon_members: 0 } : {}) }, { transaction: t });   // 체험 Starter 는 혼자(D115)
        restoredTo = 'trialing';
      } else {
        // 요청은 체험 중에 했는데 처리가 늦었다 — cron 이 만들었을 것과 같은 길(환불 시점부터 유예 7일).
        await biz.update({ plan: toPlan, subscription_status: 'past_due', plan_expires_at: null, grace_ends_at: new Date(now.getTime() + GRACE_DAYS * 86400e3), scheduled_plan: null }, { transaction: t });
        restoredTo = 'past_due';
      }
      await BusinessPlanHistory.create({
        business_id: pay.business_id, from_plan: fromPlan, to_plan: toPlan, reason: 'refund',
        changed_by: adminUserId, note: `Payment #${pay.id} 체험 중 환불`,
      }, { transaction: t });
      audit = {
        // Date 를 그대로 넘기면 감사 마스킹이 {} 로 바꾼다(Fable 비차단 1) — 문자열로 남긴다
        requested_at: pay.refund_requested_at ? new Date(pay.refund_requested_at).toISOString() : null, requested_by: pay.refund_requested_by,
        restored_to: restoredTo, tax_invoice_status: pay.tax_invoice_status || null,
        addon_refunded_ids: addonRefundedIds, addon_canceled_ids: addonCanceledIds,
      };
    }

    if (mode === 'manual') {
      // 잠금 순서 pay → biz(markPaymentPaid·애드온 신청과 같게 — 거꾸로면 교착, Fable 검증 B1). 회수할 애드온 환불일 때만 미리 잠근다.
      const pendingPay = (pay.kind === 'addon' && !keepSubscription && pay.addon_code)
        ? await require('./pendingPlanSync').lockPayablePending(pay.business_id, t) : null;
      const biz = await Business.findByPk(pay.business_id, { transaction: t, lock: t.LOCK.UPDATE });
      if (pay.kind === 'credit') {
        // 알림 크레딧 — 그 결제로 들어온 크레딧 중 남은 만큼 거둔다(이미 쓴 것은 못 거둔다 · 원장 'refund' 결제당 1회). 잠금 pay → biz → 잔액.
        //   보상성 환불(keepSubscription)이면 크레딧은 그대로 둔다(애드온과 같은 뜻).
        if (!keepSubscription) {
          const pk = require('./messenger/creditPurchase').packOf(pay);
          const r = await require('./messenger/credits').clawbackPurchaseInTx({ t, businessId: pay.business_id, paymentId: pay.id, credits: pk.credits, planCode: creditPlanCode, now });
          // 잠근 뒤에도 다시 본다 — 위 확인과 잠금 사이에 쓴 만큼이 생겼으면(돈은 아직 안 나갔을 때만) 되돌린다
          if (r.removed < pk.credits && !allowCreditPartial && !stripeRefundId) throw err('credit_partially_used', 409);
          creditsRemoved = r.removed;
          audit = { credit_pack: pk.code, credits: pk.credits, credits_removed: r.removed, paid_remaining_after: r.paid_remaining, partial_allowed: !!allowCreditPartial };
        }
      } else if (pay.kind === 'topup') {
        // 결제가 refunded 가 되는 순간 충전분이 한도에서 빠진다(usageTopup) — 보상성 환불이면 남긴다
        const left = (await require('./usageTopup').remainingOfPayments([pay.id])).get(pay.id);
        if (keepSubscription) await require('./usageTopup').keepAfterRefund(pay.id, t);
        else addonUnitsRemoved = left ? left.left : 0;
        audit = { topup_code: pay.addon_code, units: left && left.units, units_removed: keepSubscription ? 0 : left && left.left, kept: !!keepSubscription };
      } else if (pay.kind === 'addon') {
        // 돈을 돌려줬는데 한도가 열려 있으면 어긋난다 — 보상성 환불(keepSubscription)이면 그대로 둔다.
        if (!keepSubscription && biz && pay.addon_code) {
          const r = await require('./addonBilling').revokeUnitsInTx({ biz, addonCode: pay.addon_code, quantity: pay.addon_quantity, t });
          addonUnitsRemoved = r.removed;
          // 회수한 만큼 미결제 플랜 청구에서도 뺀다(애드온을 바꾸는 4문 공통 — Fable R4). 얼었으면 그대로.
          pendingSync = pendingPay ? await require('./pendingPlanSync').syncPendingPlanAmount(pay.business_id, { transaction: t, payment: pendingPay, userId: adminUserId }) : null;
          audit = { addon_code: pay.addon_code, addon_field: r.field, addon_units_removed: r.removed, addon_before: r.previous, addon_after: r.current,
            pending_total: pendingSync && pendingSync.payment ? Number(pendingSync.payment.amount) : null };
        }
      } else {
        const sub = pay.subscription_id ? await Subscription.findByPk(pay.subscription_id, { transaction: t, lock: t.LOCK.UPDATE }) : null;
        const laterPaidCount = await billing.countLaterPaid(pay, t);
        const cancels = billing.refundCancelsSubscription({ payment: pay, sub, biz, laterPaidCount });
        // 미리 낸 갱신(다음 기간 값)이면 해지 대신 기간을 그 결제 전으로 되돌린다 — 보상성 환불(keepSubscription)이면 기간 그대로(D57 · Fable 차단 1)
        if (!keepSubscription && sub && billing.isUnstartedRenewal({ payment: pay, sub })) {
          const rb = await billing.rollbackUnstartedRenewalInTx({ pay, sub, biz, t });
          audit = { renewal_rolled_back: true, subscription_id: sub.id,
            period_end_before: rb.before.current_period_end ? new Date(rb.before.current_period_end).toISOString() : null,
            period_end_after: rb.after.current_period_end ? new Date(rb.after.current_period_end).toISOString() : null };
        }
        if (cancels && !keepSubscription) {
          const c = await billing.cancelToFreeInTx({
            biz, sub, t, cancelReason: 'refund', historyReason: 'refund',
            changedBy: adminUserId, note: `Payment #${pay.id} 환불 해지`,
          });
          await billing.closeDeadPendingPayments(pay.business_id, t);
          // 무료로 내려가면 따로 발행된 애드온 미결제도 고아가 된다(통보 없는 것만 — 통보한 건은 사람이 본다).
          await billing.closeOrphanAddonPending(pay.business_id, t);
          restoredTo = 'free';
          audit = { canceled_subscription_id: sub.id, from_plan: c.fromPlan, to_plan: 'free' };
        }
        if (cancels) audit.keep_subscription = !!keepSubscription;
      }
      if (keepSubscription) audit.keep_subscription = true;
    }

    await pay.update({
      status: 'refunded', refunded_at: now, refund_reason: refundReason, refund_kind: mode,
      stripe_refund_id: stripeRefundId || pay.stripe_refund_id || null,
      refund_account_enc: null,   // 처리 끝 — 환불 계좌 파기(보관 최소화)
    }, { transaction: t });

    await require('./auditService').writeAudit({
      userId: (actor && actor.userId) || adminUserId || null,
      businessId: pay.business_id,
      action: 'payment.refunded', targetType: 'payment', targetId: pay.id,
      ipAddress: (actor && actor.ip) || null,
      newValue: {
        kind: mode, amount: Number(pay.amount), currency: pay.currency, method: pay.method,
        stripe_refund_id: stripeRefundId, via_stripe: !!stripeRefundId, reason: refundReason, ...audit,
        ...(isCardMethod(pay) && !stripeRefundId ? { refunded_outside: true } : {}),
      },
    }, { transaction: t });

    await t.commit();
    const addonRefundTotal = trialAddons.filter((a) => addonRefundedIds.includes(a.id) && a.currency === pay.currency).reduce((acc, a) => acc + Number(a.amount || 0), 0);
    try { require('./plan').invalidateBusinessCache(pay.business_id); } catch { /* noop */ }
    require('./pendingPlanSync').notifyIfChanged(pendingSync);

    if (mode === 'trial') {
      setImmediate(async () => {
        try {
          const biz = await Business.findByPk(pay.business_id);
          const owner = biz && biz.owner_id ? await User.findByPk(biz.owner_id, { attributes: ['id', 'email'] }) : null;
          const wsName = biz ? (biz.brand_name || biz.name) : '';
          if (owner && owner.email) {
            await require('./emailService').sendTrialRefundDoneEmail({
              to: owner.email, workspaceName: wsName, amount: Number(pay.amount) + addonRefundTotal, currency: pay.currency, method: pay.method,
              paymentId: pay.id, restoredTo, trialEndsAt: biz.trial_ends_at, graceEndsAt: biz.grace_ends_at, businessId: pay.business_id,
            });
            await require('../routes/notifications').notify({
              userId: owner.id, businessId: pay.business_id, eventKind: 'payment',
              title: tr('환불이 완료됐습니다', 'Your refund is complete'),
              body: restoredTo === 'trialing' ? tr('체험이 그대로 이어집니다.', 'Your trial continues as before.') : tr('체험 기간이 끝나 결제가 필요합니다.', 'Your trial has ended, so payment is needed.'),
              link: '/business/settings/plan', skipChannels: ['email'],   // 전용 메일을 이미 보냈다(두 통 방지)
            });
          }
        } catch (e) { console.warn('[refund notify]', e.message); }
      });
    }
    return { payment: pay, alreadyRefunded: false, restoredTo, stripeRefundId, addonUnitsRemoved, creditsRemoved, addonRefundedIds, addonCanceledIds };
  } catch (e) {
    try { await t.rollback(); } catch { /* already finished */ }
    throw e;
  }
}

module.exports = { refundPayment, GRACE_DAYS };
