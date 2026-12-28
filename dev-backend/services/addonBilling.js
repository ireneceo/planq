// Add-on 결제 흐름 — 신청 → 일할 청구서 발행 → 한도 즉시 적용 → mark-paid → 해지
// 2026-05-05 도입. 자체결제(계좌이체) 정책 1순위.
//
// 흐름:
//   1. requestAddon — 사용자가 add-on 신청 (2026-11-15 Fable 설계 R5 — 아래 함수 주석)
//      a) Business.addon_X += quantity 즉시 적용 (한도 늘어남)
//      b) 지금 유료 기간이 돌면 남은 일수 일할 Payment(kind='addon') + 입금 안내 메일
//      c) 미결제 플랜 청구가 있으면 그 금액에 애드온을 더한다(pendingPlanSync) — 체험·유예는 b 없음
//   2. markAddonPaid — owner 가 입금 후 mark-paid 클릭. Payment paid 처리.
//   3. cancelAddon — 사용자 해지 클릭 시 Business.addon_X -= quantity (다음 결제부터 빠짐, 환불 X)
//
// 정기 갱신 — 신청 사이클은 위 일할 청구 한 번. 다음 사이클부터는 플랜 갱신 청구(billing.ensureRenewalPayment)에
//   Business.addon_* 현재값이 합산된다(renewalAddonLines → payments.line_items, FIX_0AB A-④). 해지하면 즉시 0 이므로
//   «다음 결제부터 빠짐» 이 성립한다. 연간은 월단가 ×12(할인 없음).

const { Op } = require('sequelize');
const { writeAudit } = require('./auditService');
const { sequelize } = require('../config/database');
const { Business, Payment, Subscription, BusinessMember, User, AuditLog } = require('../models');
const { ADDONS, getAddon, getSellableAddon, getTopup, addonUnitPrice, addonMaxUnits, addonTerms } = require('../config/plans');
const memberSeats = require('./memberSeats');
const { PLANS: PLAN_TABLE } = require('../config/plans');
const planEngine = require('./plan');
const emailService = require('./emailService');

const DAYS_PER_PERIOD = 30;  // 월 결제 기준
const { roundMoney } = require('./money');

// 갱신 청구에 실을 애드온 줄들 — Business.addon_* 현재값 기준(해지하면 즉시 0 이므로 «다음 결제부터 빠짐» 이 성립)
//   수량 = ceil(필드값 / unit) — 관리자 수기로 unit 배수가 아닌 값이면 올림.
//   단가는 «청구서의 플랜»(planCode) 으로 정한다. 멤버 수는 Starter 를 오갈 때 다시 센다(memberSeats.invoiceMemberUnits — memberSeatsUsed).
function renewalAddonLines(biz, cycle, currency = 'KRW', { planCode, memberSeatsUsed } = {}) {
  if (!planCode) throw new Error('plan_code_required');
  const mult = cycle === 'yearly' ? 12 : 1;
  const qtyOf = (a) => (a.code === 'member'
    ? memberSeats.invoiceMemberUnits({ planCode, bizPlan: biz && biz.plan, owned: biz && biz[a.field], memberSeatsUsed })
    : Math.ceil(Number((biz && biz[a.field]) || 0) / a.unit));
  return Object.values(ADDONS).map((a) => [a, qtyOf(a)]).filter(([, qty]) => qty > 0).map(([a, qty]) => {
    const unit = addonUnitPrice(a, planCode, currency);
    return {
      kind: 'addon', code: a.code, label: a.name_ko || a.name,
      quantity: qty, unit_price: unit, months: mult,
      amount: roundMoney(unit * qty * mult, currency),
    };
  }).filter((l) => l.amount > 0);
}

// 지금 돌고 있는 유료 기간 — 일할 청구(A)의 근거. 체험·past_due·유예·잠금이면 null (Fable R5-A).
//   체험 중 선결제자는 current_period_start = 체험 끝이라 max(지금, 시작) 으로 체험일이 빠진다.
async function runningPaidPeriod(businessId, t, now = new Date()) {
  const sub = await Subscription.findOne({
    where: { business_id: businessId, status: 'active', current_period_end: { [Op.gt]: now } },
    order: [['current_period_end', 'DESC']], transaction: t,
  });
  if (!sub) return null;
  let start = sub.current_period_start && new Date(sub.current_period_start) > now ? new Date(sub.current_period_start) : now;
  // 기간 시작이 미래인 경우는 둘이다 — ① 체험 중 선결제(지금은 체험 · 애드온 무료 → 그 기간 시작부터)
  //   ② 갱신을 미리 냄(D57 — 지금 기간도 이미 낸 돈이 돌고 있다 → 지금부터, 다음 기간까지 한 번에). 지금을 덮는 paid 플랜 결제로 가른다(Fable 완료 검증 차단 2).
  let paidAhead = false;
  if (start > now) {
    const covering = await Payment.findOne({
      where: { subscription_id: sub.id, kind: 'plan', status: 'paid', period_start: { [Op.lte]: now }, period_end: { [Op.gt]: now } },
      attributes: ['id'], transaction: t,
    });
    if (covering) { start = now; paidAhead = true; }
  }
  const days = Math.ceil((new Date(sub.current_period_end).getTime() - start.getTime()) / 86400000);
  if (days <= 0) return null;
  return { sub, start, end: new Date(sub.current_period_end), days, paidAhead };
}

// 일할 금액 — 상한은 월간 1개월치 · 연간 12개월치(옛 30일 상한은 연간 구독자에게 1개월치만 받았다).
//   paidAhead — 갱신을 미리 내 남은 날 + 다음 한 기간이 겹쳐 있다 → 상한도 한 기간 더(남은 날이 30일 상한에 잘리지 않게)
function prorateFor(unitPrice, qty, days, cycle, currency, paidAhead = false) {
  const cap = (cycle === 'yearly' ? 12 : 1) * (paidAhead ? 2 : 1);
  return roundMoney(unitPrice * qty * Math.min(days / DAYS_PER_PERIOD, cap), currency);
}

// 신청 청구의 모드·금액 — 신청(requestAddon)과 미리보기(quoteAddon)가 **이 한 함수**를 쓴다(2026-11-29 Fable 설계 6 — 화면이 금액을 계산하지 않는다).
//   running = runningPaidPeriod · pendingPay = 미결제 플랜 청구 · frozen = 그 청구가 얼었나(pendingPlanSync.isFrozen 과 같은 뜻)
function decideAddonCharge({ running, pendingPay, frozen, unitPrice, qty, currency }) {
  const cycle = (running && running.sub.cycle) || (pendingPay && pendingPay.cycle) || 'monthly';
  const nextPeriodAmount = roundMoney(unitPrice * qty * (cycle === 'yearly' ? 12 : 1), currency);
  if (running) return { mode: 'prorated', cycle, nextPeriodAmount, chargeAmount: prorateFor(unitPrice, qty, running.days, running.sub.cycle, currency, !!running.paidAhead), daysRemain: running.days };
  if (pendingPay && frozen) return { mode: 'separate', cycle, nextPeriodAmount, chargeAmount: nextPeriodAmount, daysRemain: null };
  if (pendingPay) return { mode: 'folded', cycle, nextPeriodAmount, chargeAmount: 0, daysRemain: null };
  return { mode: 'next_bill', cycle, nextPeriodAmount, chargeAmount: 0, daysRemain: null };
}

// 애드온 청구 통화 — 돌고 있는 유료 기간 → 미결제 청구 → 결제 통화 판정(billingCurrency) 순. 미리보기·신청·목록 화면이 이 한 함수를 쓴다
//   (목록 카드가 원화를 고정으로 보여 해외 워크스페이스에 ₩ 가 뜨던 것 — 2026-12-09 해외 전수검사).
async function addonCurrencyContext(businessId) {
  const payable = await require('./billing').findPayablePending(businessId);
  const pendingPay = payable ? payable.payment : null;
  const running = await runningPaidPeriod(businessId, null);
  const currency = (running && running.sub.currency) || (pendingPay && pendingPay.currency) || (await require('./billingCurrency').resolveBilling(businessId)).currency;  // 폴백도 판정 한 곳(옛 'KRW' 고정 — 해외 첫 애드온이 원화가 됐다)
  return { currency, running, pendingPay };
}

// 체험 중에는 추가 구매를 받지 않는다 — 0원으로 한도만 늘어 결제 없이 원가가 나갔다(2026-12-23 Irene «권고대로» · D84, 11-15 «체험 중에는 무료» 를 바꿈).
//   체험 비용 한도(plan.getEffectiveLimits)와 같은 술어 — 체험 중에 플랜을 결제하면 active 가 되어 풀린다.
const trialBlocksAddon = (biz) => !!biz && biz.subscription_status === 'trialing';
const trialBlockedError = () => { const e = new Error('addon_trial_blocked'); e.code = 'addon_trial_blocked'; return e; };

// 목록(GET /addons)이 화면에 줄 조건 — 화면은 단가·상한을 스스로 정하지 않는다. remaining_units null = 상한 없음
function catalogTerms(addon, planCode, biz) {
  const max = addonMaxUnits(addon, planCode);
  const owned = Math.ceil(Number(biz[addon.field] || 0) / addon.unit);
  return {
    price_monthly: { KRW: addonUnitPrice(addon, planCode, 'KRW'), USD: addonUnitPrice(addon, planCode, 'USD') },
    max_units: max, remaining_units: max === null ? null : Math.max(0, max - owned),
    ai_per_unit: addonTerms(addon, planCode).ai_per_unit || null,
  };
}

// 상한 — 이미 산 수를 합쳐 본다. 넘으면 던진다(신청·미리보기 공통)
function assertWithinMax(addon, biz, qty) {
  const max = addonMaxUnits(addon, biz.plan);
  if (max === null) return;
  const current = Math.ceil(Number(biz[addon.field] || 0) / addon.unit);
  if (current + qty > max) { const e = new Error('addon_max_exceeded'); e.code = 'addon_max_exceeded'; e.data = { max, current }; throw e; }
}
// Starter ↔ 다른 요금제로 바꾸는 미결제 청구가 있으면 멤버 추가를 받지 않는다 — 단가가 둘이라 접을 금액을 정할 수 없다(해지는 된다)
async function assertNoStarterMove(addon, biz, pendingPay, transaction) {
  if (addon.code !== 'member' || !pendingPay || !pendingPay.subscription_id) return;
  const psub = await Subscription.findByPk(pendingPay.subscription_id, { attributes: ['id', 'plan_code'], transaction });
  if (psub && memberSeats.crossesStarter(psub.plan_code, biz.plan)) { const e = new Error('plan_change_pending'); e.code = 'plan_change_pending'; throw e; }
}

// 신청 전 미리보기 — GET /addons 항목의 quote. 읽기만 한다(잠금·쓰기 없음).
//   ★ 신청 직전에 열린 카드 결제창을 닫으므로(releaseStripeSession) 카드 결제창만 열린 청구는 «얼음» 이 풀려 folded 가 될 수 있다 —
//     그래서 frozen 은 입금 통보(notify_paid_at)만 본다(신청 때 확실히 남는 얼음).
async function quoteAddon({ businessId, addonCode, quantity = 1, biz = null }) {
  const addon = getSellableAddon(addonCode);   // 옛 묶음(cue_1000)은 팔지 않는다
  if (!addon) return null;
  const qty = Math.max(1, Math.min(100, Number(quantity) || 1));
  const b = biz || await Business.findByPk(businessId);
  if (!b || !addon.available_in.includes(b.plan)) return null;
  const { currency, running, pendingPay } = await addonCurrencyContext(businessId);
  assertWithinMax(addon, b, qty);
  await assertNoStarterMove(addon, b, pendingPay);
  const unitPrice = addonUnitPrice(addon, b.plan, currency);
  const d = decideAddonCharge({ running, pendingPay, frozen: !!(pendingPay && pendingPay.notify_paid_at), unitPrice, qty, currency });
  return {
    mode: d.mode, currency, quantity: qty, cycle: d.cycle,
    charge_amount: d.chargeAmount, days: d.daysRemain,
    next_period_addon_amount: d.nextPeriodAmount,
    monthly_amount: roundMoney(unitPrice * qty, currency),   // 확인창 «월 N» — 연간은 다음 결제액(×12)과 다르다
    pending_total_after: d.mode === 'folded' ? roundMoney(Number(pendingPay.amount) + d.nextPeriodAmount, currency) : null,
  };
}

// 사용자가 add-on 신청 — 한도 즉시 적용 + 청구(2026-11-15 Fable 설계 R5):
//   A. 지금 유료 기간이 돌고 있으면 남은 기간 일할 결제(별도 kind='addon')
//   B. 다음 기간분 — 미결제 플랜 청구가 있으면 그 금액에 더한다(pendingPlanSync). 없으면 다음 청구가 포함한다.
//      그 청구가 이미 얼었고(입금 통보·Stripe) A 도 없으면 한 기간 전액을 별도 결제로.
//   체험 중에는 거절(trialBlocksAddon — D84). 이미 체험 중에 늘려 둔 몫은 그대로이고 첫 결제부터 포함된다.
//   ★ 두 번 눌림 방지 — 같은 워크스페이스·같은 묶음이 10초 안에 또 오면 거절(한도·청구가 두 벌 생긴다). 프로세스 하나(PM2 fork 1).
const recentRequests = new Map();
async function requestAddon(args) {
  const k = `${args.businessId}:${args.addonCode}`;
  const now = Date.now();
  for (const [key, at] of recentRequests) if (now - at > 10_000) recentRequests.delete(key);
  if (recentRequests.has(k)) { const e = new Error('addon_request_in_progress'); e.code = 'addon_request_in_progress'; throw e; }
  recentRequests.set(k, now);
  try { return await requestAddonOnce(args); } catch (e) { recentRequests.delete(k); throw e; }
}

async function requestAddonOnce({ businessId, addonCode, quantity = 1, userId, taxInvoice = null }) {
  // 세금계산서는 한국 증빙 — 달러(해외) 결제 건에는 받지 않는다(docs/OVERSEAS_USD_BILLING_DESIGN.md §2).
  if (taxInvoice && (await require('./billingCurrency').resolveBilling(businessId)).currency !== 'KRW') taxInvoice = null;
  // ★ 결제 면제 워크스페이스는 애드온 청구도 만들지 않는다 (운영 #275).
  //   게이트는 라우트가 아니라 서비스에 둔다 — pending Payment 를 만드는 3경로 중 하나다
  //   (Fable 재심 M-B). 면제 워크스페이스 한도 부여는 admin 전용 apply 경로로만.
  if (await require('./billing').isBillingExempt(businessId)) {
    const e = new Error('billing_exempt'); e.code = 'billing_exempt'; throw e;
  }

  const addon = getSellableAddon(addonCode);   // 옛 묶음(cue_1000) 신청은 거절 — 해지·환불·입금 확인은 getAddon 으로 옛 것도 읽는다
  if (!addon) throw new Error('invalid_addon_code');
  const qty = Math.max(1, Math.min(100, Number(quantity) || 1));
  if (trialBlocksAddon(await Business.findByPk(businessId, { attributes: ['id', 'subscription_status'] }))) throw trialBlockedError();   // 카드 결제창을 닫기 전에
  const sync = require('./pendingPlanSync');
  await sync.releaseStripeSession(businessId);   // 트랜잭션 전에 — 열린 카드 결제창을 닫아야 금액을 바꿀 수 있다

  const t = await sequelize.transaction();
  let syncResult = null;
  let pay = null;
  let biz = null;
  try {
    // 잠금 순서: 미결제 플랜 청구 → biz (markPaymentPaid 와 같다)
    const pendingPay = await sync.lockPayablePending(businessId, t);
    biz = await Business.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!biz) throw new Error('business_not_found');
    if (!addon.available_in.includes(biz.plan)) throw new Error('addon_not_available_for_plan');
    if (trialBlocksAddon(biz)) throw trialBlockedError();
    assertWithinMax(addon, biz, qty);
    await assertNoStarterMove(addon, biz, pendingPay, t);

    const now = new Date();
    const running = await runningPaidPeriod(businessId, t, now);
    const currency = (running && running.sub.currency) || (pendingPay && pendingPay.currency) || (await require('./billingCurrency').resolveBilling(businessId)).currency;  // 폴백도 판정 한 곳(옛 'KRW' 고정 — 해외 첫 애드온이 원화가 됐다)
    const unitPrice = addonUnitPrice(addon, biz.plan, currency);

    // 1. 한도 즉시 적용(사용자 결정 A 모델)
    const totalUnitsAdded = addon.unit * qty;
    await biz.update({ [addon.field]: Number(biz[addon.field] || 0) + totalUnitsAdded }, { transaction: t });

    // 2. B — 다음 기간분을 미결제 플랜 청구에 접는다
    if (pendingPay) syncResult = await sync.syncPendingPlanAmount(businessId, { transaction: t, payment: pendingPay, userId });
    const frozen = !!(syncResult && syncResult.frozen);

    // 3. A — 돌고 있는 유료 기간 일할 / 얼었고 A 없음 → 한 기간 전액 별도
    const decided = decideAddonCharge({ running, pendingPay, frozen, unitPrice, qty, currency });
    const { mode, cycle, nextPeriodAmount, chargeAmount, daysRemain } = decided;
    let periodStart = null;
    let periodEnd = null;
    if (mode === 'prorated') {
      periodStart = running.start; periodEnd = running.end;
    } else if (mode === 'separate') {
      const billing = require('./billing');
      const psub = await Subscription.findByPk(pendingPay.subscription_id, { transaction: t });
      const pv = psub ? billing.previewPeriod({ sub: psub, biz, now }) : null;
      periodStart = pv ? pv.period_start : now; periodEnd = pv ? pv.period_end : null;
    }

    if (chargeAmount > 0) {
      pay = await Payment.create({
        business_id: businessId,
        subscription_id: null,
        kind: 'addon',
        addon_code: addon.code,
        addon_quantity: qty,
        method: 'bank_transfer',
        status: 'pending',
        amount: chargeAmount,
        currency,
        cycle,
        period_start: periodStart,
        period_end: periodEnd,
        created_by: userId || null,
        tax_invoice_requested: !!(taxInvoice && taxInvoice.biz_no),
        tax_invoice_data: (taxInvoice && taxInvoice.biz_no) ? {
          biz_no: String(taxInvoice.biz_no || '').slice(0, 20),
          biz_name: String(taxInvoice.biz_name || '').slice(0, 200),
          ceo_name: String(taxInvoice.ceo_name || '').slice(0, 80),
          address: String(taxInvoice.address || '').slice(0, 500),
          email: String(taxInvoice.email || '').slice(0, 200),
        } : null,
        tax_invoice_status: (taxInvoice && taxInvoice.biz_no) ? 'requested' : 'none',
      }, { transaction: t });
    }

    await writeAudit({
      user_id: userId || null,
      business_id: businessId,
      action: 'addon_request_created',
      target_type: pay ? 'payment' : 'business',
      target_id: pay ? pay.id : businessId,
      new_value: {
        addon_code: addon.code, addon_field: addon.field, quantity: qty, unit: addon.unit,
        unit_price: unitPrice, currency, mode,
        charge_amount: chargeAmount, days_remaining: daysRemain,
        next_period_addon_amount: nextPeriodAmount,
        pending_payment_id: syncResult && syncResult.payment ? syncResult.payment.id : null,
        pending_total: syncResult && syncResult.payment ? Number(syncResult.payment.amount) : null,
      },
    }, { transaction: t });

    await t.commit();
    try { planEngine.invalidateBusinessCache(businessId); } catch { /* noop */ }

    if (pay) safeSendInstructionEmail({ biz, payment: pay, addon, quantity: qty, daysRemain, currency }).catch(() => null);
    sync.notifyIfChanged(syncResult);

    return {
      mode,
      payment: pay,
      currency,
      prorated_amount: mode === 'prorated' ? chargeAmount : 0,
      charge_amount: chargeAmount,
      days_remaining: daysRemain,
      next_period_addon_amount: nextPeriodAmount,
      pending_total: syncResult && syncResult.payment ? Number(syncResult.payment.amount) : null,
      pending_frozen: frozen,
      quantity: qty,
    };
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
}

// 사용자(owner) 가 입금 완료 → Payment paid 처리. 한도는 이미 적용돼 있음.
async function markAddonPaid({ paymentId, markedByUserId, payerName, payerMemo, taxInvoice }) {
  const t = await sequelize.transaction();
  try {
    const pay = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!pay) throw new Error('payment_not_found');
    if (pay.kind !== 'addon' && pay.kind !== 'topup') throw new Error('not_addon_payment');
    if (pay.status === 'paid') { await t.rollback(); return { payment: pay, alreadyPaid: true }; }
    if (pay.status !== 'pending') throw new Error('invalid_state');

    const now = new Date();
    const taxFields = (taxInvoice && taxInvoice.biz_no) ? {
      tax_invoice_requested: true,
      tax_invoice_data: {
        biz_no: String(taxInvoice.biz_no || '').slice(0, 20),
        biz_name: String(taxInvoice.biz_name || '').slice(0, 200),
        ceo_name: String(taxInvoice.ceo_name || '').slice(0, 80),
        address: String(taxInvoice.address || '').slice(0, 500),
        email: String(taxInvoice.email || '').slice(0, 200),
      },
      tax_invoice_status: 'requested',
    } : {};
    // ★ 매출 계상 여부를 결제 확정 시점에 박제 — markPaymentPaid 와 동일 규칙 (운영 #275).
    //   여기가 status:'paid' 를 쓰는 두 번째(그리고 마지막) 지점이다 (Fable 설계 게이트 C1).
    const isRevenue = !(await require('./billing').isBillingExempt(pay.business_id));

    await pay.update({
      status: 'paid',
      paid_at: now,
      marked_by: markedByUserId || null,
      marked_at: now,
      payer_name: payerName ? String(payerName).slice(0, 80) : pay.payer_name,
      payer_memo: payerMemo ? String(payerMemo).slice(0, 255) : pay.payer_memo,
      is_revenue: isRevenue,
      ...taxFields,
    }, { transaction: t });

    await writeAudit({
      user_id: markedByUserId || null,
      business_id: pay.business_id,
      action: 'addon_payment_paid',
      target_type: 'payment',
      target_id: pay.id,
      new_value: {
        addon_code: pay.addon_code,
        addon_quantity: pay.addon_quantity,
        amount_krw: Number(pay.amount),   // 옛 칸 이름 — 통화는 아래 currency(달러 애드온이 생겼다)
        currency: pay.currency,
      },
    }, { transaction: t });

    await t.commit();

    // 플랫폼 관리자 알림 — addon 결제 입금 확인
    setImmediate(() => {
      const { notifyPlatformAdmins, APP_URL } = require('./platformNotify');
      const addon = getAddon(pay.addon_code) || getTopup(pay.addon_code);
      const addonName = addon?.name_ko || pay.addon_code;
      notifyPlatformAdmins({
        eventKind: 'payment',
        title: `Add-on 결제 입금 확인 — ${addonName}${pay.addon_quantity > 1 ? ` × ${pay.addon_quantity}` : ''} (${require('./money').formatMoney(pay.amount, pay.currency, 'ko')})`,
        body: `결제 #${pay.id} (Add-on) mark-paid. 워크스페이스 ID ${pay.business_id}.`,
        link: `${APP_URL}/admin/payments?payment=${pay.id}`,
        ctaLabel: '결제 보기',
        relatedEntityId: pay.id,
      }).catch(() => null);
    });
    return { payment: pay };
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
}

// 사용자가 add-on 해지 — 한도 즉시 차감. 환불 X (이미 결제한 부분은 그대로).
// 애드온 한도 회수 — 해지(cancelAddon)와 환불(refund.refundPayment, docs/REFUND_CANCEL_DESIGN.md §5-1)이 같은 산식을 쓴다.
//   0 아래로 내려가지 않는다. t 가 있으면 그 트랜잭션 안에서(biz 는 호출부가 잡아 넘긴다).
async function revokeUnitsInTx({ biz, addonCode, quantity, t }) {
  const addon = getAddon(addonCode);
  if (!addon) throw new Error('invalid_addon_code');
  const removed = addon.unit * Math.max(1, Number(quantity) || 1);
  const previous = Number(biz[addon.field] || 0);
  const current = Math.max(0, previous - removed);
  await biz.update({ [addon.field]: current }, t ? { transaction: t } : undefined);
  return { field: addon.field, previous, current, removed };
}

// 해지 — 한도 즉시 차감(환불 X) + 미결제 플랜 청구 금액을 같이 줄인다(얼었으면 그대로 · Fable R7).
async function cancelAddon({ businessId, addonCode, quantity, userId }) {
  const addon = getAddon(addonCode);
  if (!addon) throw new Error('invalid_addon_code');
  const sync = require('./pendingPlanSync');
  await sync.releaseStripeSession(businessId);
  const t = await sequelize.transaction();
  let syncResult = null;
  let r;
  try {
    const pendingPay = await sync.lockPayablePending(businessId, t);
    const biz = await Business.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!biz) throw new Error('business_not_found');
    // 쓰는 중인 자리는 해지하지 못한다(Starter) — 멤버·초대를 먼저 내보내야 한다. 관리자 환불 회수(revokeUnitsInTx)는 막지 않는다
    if (addonTerms(addon, biz.plan).cancel_needs_free_seat) {
      const have = Number(biz[addon.field] || 0);
      const left = Math.max(0, have - addon.unit * Math.max(1, Number(quantity) || 1));
      const used = await planEngine.countMemberSeats(businessId, { transaction: t });
      const seats = PLAN_TABLE[biz.plan].limits.members_max + left;
      if (have > 0 && used > seats) { const e = new Error('members_in_use'); e.code = 'members_in_use'; e.data = { used, seats_after: seats }; throw e; }
    }
    r = await revokeUnitsInTx({ biz, addonCode, quantity, t });
    if (pendingPay) syncResult = await sync.syncPendingPlanAmount(businessId, { transaction: t, payment: pendingPay, userId });
    await writeAudit({
      user_id: userId || null,
      business_id: businessId,
      action: 'addon_canceled',
      target_type: 'business',
      target_id: businessId,
      old_value: { [addon.field]: r.previous },
      new_value: {
        [addon.field]: r.current, addon_code: addon.code, units_removed: r.removed,
        pending_total: syncResult && syncResult.payment ? Number(syncResult.payment.amount) : null,
        pending_frozen: !!(syncResult && syncResult.frozen),
      },
    }, { transaction: t });
    await t.commit();
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
  try { planEngine.invalidateBusinessCache(businessId); } catch { /* noop */ }
  sync.notifyIfChanged(syncResult);
  return {
    addon_field: r.field, previous: r.previous, current: r.current, removed: r.removed,
    pending_total: syncResult && syncResult.payment ? Number(syncResult.payment.amount) : null,
    frozen: !!(syncResult && syncResult.frozen),
  };
}

async function safeSendInstructionEmail({ biz, payment, addon, quantity, daysRemain, currency = 'KRW', kind = 'addon' }) {
  try {
    const owners = await BusinessMember.findAll({
      where: { business_id: biz.id, role: 'owner', removed_at: null },
      include: [{ model: User, as: 'user', attributes: ['email', 'name', 'language'] }],
    });
    const wsName = biz.brand_name || biz.name;
    for (const m of owners) {
      if (m.user?.email) {
        await emailService.sendBillingInstructionEmail({
          to: m.user.email,
          kind,
          workspaceName: wsName,
          itemName: String(m.user.language || '').startsWith('en') ? (addon.name_en || addon.name_ko) : (addon.name_ko || addon.name_en),
          lang: m.user.language,
          quantity,
          daysRemain,
          amount: Number(payment.amount),
          currency,
          paymentId: payment.id,
          businessId: biz.id,
        }).catch(() => null);
      }
    }
  } catch (e) {
    console.warn('[addonBilling] email failed', e.message);
  }
}

module.exports = { trialBlocksAddon,
  addonCurrencyContext,
  quoteAddon,
  catalogTerms,
  decideAddonCharge,
  revokeUnitsInTx,
  requestAddon,
  markAddonPaid,
  safeSendInstructionEmail,
  cancelAddon,
  prorateFor,
  runningPaidPeriod,
  renewalAddonLines,
};
