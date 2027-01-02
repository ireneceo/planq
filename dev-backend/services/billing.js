// 자체 결제 서비스 — 플랜 변경 / Subscription 활성화 / 강등 cron
//
// 1순위: 자체 결제 (계좌이체 mark-paid)
// 2순위: PortOne (P-7 마지막 단계, 같은 Subscription 모델 재사용)
//
// 흐름:
//   사용자가 플랜 변경 요청 → createPendingSubscription
//     → 기존 active Subscription 은 'replaced' 로
//     → 신규 Subscription(pending) + Payment(pending) 생성
//     → 입금 안내 메일 발송 (admin 도 동일 안내 받음)
//   admin (workspace owner) mark-paid → activateSubscription
//     → Payment.status='paid', paid_at, marked_by 저장
//     → Subscription.status='active', period 설정
//     → Business.plan 업데이트, BusinessPlanHistory 기록
//   cron (매일 자정):
//     - active 중 current_period_end 지난 것 → past_due
//     - past_due → grace (D+1)
//     - grace_ends_at 지난 것 (D+8) → demoted, Business.plan='free'

const { Op } = require('sequelize');
const { Subscription, Payment, Business, BusinessPlanHistory, User, BusinessMember } = require('../models');
const { sequelize } = require('../config/database');
const { sendBillingInstructionEmail } = require('./emailService');
const PLANS = require('../config/plans');

const GRACE_DAYS = 7;

// 다음 결제일 계산
function addCycle(date, cycle) {
  const d = new Date(date);
  if (cycle === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (cycle === 'yearly') d.setFullYear(d.getFullYear() + 1);
  return d;
}

// ─── 기간 끝 계산 — **이 공식 하나만 쓴다** ───────────────────────────────
// 보너스(「지금 결제하면 1개월 추가」)는 **첫 결제에만** 더한다. 갱신 결제에 또 더하면
// 한 번 고른 선택지가 영원히 1개월씩 공짜가 된다.
// 공식을 라우트나 cron 이 따로 적기 시작하면 반드시 갈라진다
// (memory feedback_same_value_multiple_formulas).
function computePeriodEnd(periodStart, cycle, bonusMonths = 0) {
  const end = addCycle(periodStart, cycle);
  const bonus = Number(bonusMonths) || 0;
  if (bonus > 0) end.setMonth(end.getMonth() + bonus);
  return end;
}

// 플랜 이름 — 받는 사람 언어(영어면 «Basic», 한국어면 name_ko).
function planNameFor(plan, lang) {
  if (!plan) return '';
  return String(lang || '').startsWith('en') ? (plan.name || plan.name_ko) : (plan.name_ko || plan.name);
}

function getPlanPrice(planCode, cycle, currency = 'KRW') {
  const plan = PLANS.PLANS?.[planCode] || PLANS[planCode];
  if (!plan) return null;
  const priceMap = cycle === 'monthly' ? plan.price_monthly : plan.price_yearly;
  return priceMap?.[currency] ?? 0;
}

// ─── 결제 확정 가능성 (FIX_0AB A-②) ───────────────────────────────────────
// 살아 있는 구독 상태. 이 밖의 구독(replaced/demoted/canceled)에 매달린 pending 결제는 원칙적으로 확정하지 않는다
//   — 죽은 구독이 부활하며 현 플랜을 옛 플랜으로 뒤집는다(N+94).
const LIVE_SUB = ['pending', 'active', 'past_due', 'grace'];

// 결제를 확정해도 되는 구독인가 — 살아 있거나, **잠금으로만** 닫힌 뒤 후계가 없고 플랜이 같은 것.
//   세 조건을 한 곳에 둔다: markPaymentPaid(확정) · findPayablePending(/status) 이 같은 함수를 부른다.
//   잠금 메일은 «입금하면 복구» 를 약속했다 — 고객이 받은 입금 안내(결제 번호·금액)는 그 Payment 것이다.
async function subscriptionConfirmability(sub, biz, { transaction } = {}) {
  if (LIVE_SUB.includes(sub.status)) return { ok: true, revive: false };
  if (sub.status !== 'canceled' || sub.cancel_reason !== 'trial_expired_no_payment') return { ok: false, reason: 'subscription_superseded' };
  const live = await Subscription.count({ where: { business_id: sub.business_id, status: { [Op.in]: LIVE_SUB } }, transaction });
  if (live > 0) return { ok: false, reason: 'subscription_superseded' };
  // 2026-11-25: 체험 끝은 잠금이 아니라 무료로 내려간다(trial.expireTrialToFree) — 무료에서 그 입금 안내로 입금하면 원래 플랜으로 되살린다.
  if (biz && biz.plan !== sub.plan_code && biz.plan !== 'free') return { ok: false, reason: 'plan_mismatch' };
  return { ok: true, revive: true };
}

// ─── 기간 시작 — 한 함수 (FIX_0AB A-⑤) ────────────────────────────────────
// markPaymentPaid(확정)와 /checkout·/status 미리보기가 같이 쓴다(화면이 따로 계산하면 갈라진다).
//   체험 중 첫 결제면 남은 체험일을 잇는다(시작 = trial_ends_at). 끝은 computePeriodEnd 하나.
function resolvePeriodStart({ sub, biz, now = new Date() }) {
  if (sub.current_period_end && new Date(sub.current_period_end) > now) return new Date(sub.current_period_end);   // 연장
  if (!sub.started_at && biz && biz.subscription_status === 'trialing' && biz.trial_ends_at && new Date(biz.trial_ends_at) > now) {
    return new Date(biz.trial_ends_at);   // 체험 잔여 승계
  }
  return now;
}

function previewPeriod({ sub, biz, now = new Date() }) {
  const start = resolvePeriodStart({ sub, biz, now });
  const bonus = !sub.started_at ? (Number(sub.bonus_months) || 0) : 0;
  return {
    period_start: start,
    period_end: computePeriodEnd(start, sub.cycle, bonus),
    bonus_months: bonus,
    trial_days_carried: (start > now && biz && biz.subscription_status === 'trialing' && !sub.started_at)
      ? Math.ceil((start - now) / 86400e3) : 0,
  };
}

// 화면이 «결제하세요» 로 띄워도 되는 pending 플랜 결제 — 확정될 수 있는 것만.
//   addon 은 제외(kind 미필터 버그: 애드온 pending 이 플랜 결제창을 열고 있었다).
//   반환: { payment, subscription, preview } | null
async function findPayablePending(businessId, { transaction } = {}) {
  const rows = await Payment.findAll({
    where: { business_id: businessId, kind: 'plan', status: 'pending' },
    order: [['created_at', 'DESC']], limit: 5, transaction,
  });
  if (!rows.length) return null;
  const biz = await Business.findByPk(businessId, { attributes: ['id', 'plan', 'subscription_status', 'trial_ends_at'], transaction });
  for (const p of rows) {
    const sub = p.subscription_id ? await Subscription.findByPk(p.subscription_id, { transaction }) : null;
    if (sub && (await subscriptionConfirmability(sub, biz, { transaction })).ok) {
      // 단계(upcoming = 기간 안 미리 청구 · overdue = 기간 끝남 · first)와 기한 — 화면이 스스로 조합하지 않게(renewalEarly 한 곳)
      const re = require('./renewalEarly');
      const periodSub = sub.status === 'pending' ? await re.periodSubFor(sub) : sub;
      const stage = periodSub ? re.stageOf(periodSub) : 'first';
      return { payment: p, subscription: sub, preview: previewPeriod({ sub, biz }), stage, due_at: stage === 'first' ? null : re.dueAtOf(periodSub, stage) };
    }
  }
  return null;
}

// 살아 있지 않은 구독(replaced/canceled/demoted)에 매달린 pending 플랜 결제를 닫는다.
//   새 체크아웃이 열릴 때와 결제 확정(다른 active 를 replaced 로 민 뒤) 때 부른다.
async function closeDeadPendingPayments(businessId, transaction) {
  return Payment.update({ status: 'canceled', cancel_reason: 'subscription_not_live' }, {
    where: {
      business_id: businessId, kind: 'plan', status: 'pending',
      subscription_id: { [Op.in]: sequelize.literal(`(SELECT id FROM subscriptions WHERE business_id = ${Number(businessId)} AND status IN ('replaced','canceled','demoted'))`) },
    },
    transaction,
  });
}

// ─── 체험 환불에 딸린 애드온 청구 (2026-11-29 Fable 설계 «체험 환불은 그 선결제 기간의 애드온까지») ───
//   «딸렸다» = 같은 워크스페이스 ∧ kind addon ∧ pending/paid ∧ 기간 시작 ≥ 환불하는 플랜 결제의 기간 시작(−1초).
//   선결제 뒤 신청한 애드온 일할(runningPaidPeriod)은 시작을 그 플랜 기간 시작(= 체험 끝)으로 박으므로 정확히 잡힌다.
//   ★ 애드온 결제에 subscription_id 를 채우는 방식은 쓰지 않는다 — countLaterPaid 가 kind 를 안 걸러 수동 환불 해지 판정이 깨진다.
//   환불 처리(services/refund trial)·/status.trial_refund 금액·관리자 환불 확인 창이 이 한 함수를 쓴다.
async function trialPeriodAddonPayments(planPay, { transaction = null, lock = false } = {}) {
  if (!planPay || !planPay.period_start) return [];
  const from = new Date(new Date(planPay.period_start).getTime() - 1000);
  return Payment.findAll({
    where: { business_id: planPay.business_id, kind: 'addon', status: { [Op.in]: ['pending', 'paid'] }, period_start: { [Op.gte]: from } },
    order: [['id', 'ASC']],
    transaction,
    ...(lock && transaction ? { lock: transaction.LOCK.UPDATE } : {}),
  });
}

// 따로 발행된 애드온 청구(일할·별도) 중 아직 안 낸 것 — 관리자 미결제 목록과 같은 술어(kind addon ∧ pending).
//   /status.pending_addon_payments 로 요금제 화면이 입금 안내·«입금했어요» 를 보인다(메일로만 알던 청구).
async function findPendingAddonPayments(businessId, { transaction = null } = {}) {
  return Payment.findAll({
    where: { business_id: businessId, kind: { [Op.in]: ['addon', 'topup'] }, status: 'pending' },
    order: [['created_at', 'ASC'], ['id', 'ASC']],
    transaction,
  });
}

// 구독이 살아 있지 않게 됐을 때 그 구독 기간의 애드온 미결제(입금 통보 없음)를 닫는다 — 수동 환불 해지(→ 무료)에서 고아가 남지 않게.
//   통보가 있는 건은 사람이 확인해야 하므로 건드리지 않는다.
async function closeOrphanAddonPending(businessId, transaction, cancelReason = 'subscription_not_live') {
  const [n] = await Payment.update({ status: 'canceled', cancel_reason: cancelReason }, {
    where: { business_id: businessId, kind: { [Op.in]: ['addon', 'topup'] }, status: 'pending', notify_paid_at: null },   // 충전은 결제가 닫히면 한도도 닫힌다
    transaction,
  });
  return n;
}

// 미결제 체크아웃(pending 구독 + 그 입금 안내)을 닫는다 — 새 체크아웃(createPendingSubscription)과
//   체험 플랜 전환(routes/plan.js trial-plan)이 같이 쓴다. 옛 플랜 금액의 사전청구가 살아 있으면 안 된다.
//   ★결제완료 active/past_due/grace 는 건드리지 않는다(운영 워프로랩 실사고 — 아래 createPendingSubscription 주석).
//   반환: 닫은 pending 구독 수
async function replacePendingCheckout(businessId, transaction) {
  const [n] = await Subscription.update(
    { status: 'replaced', canceled_at: new Date() },
    { where: { business_id: businessId, status: 'pending' }, transaction },
  );
  // 확정될 수 없는(살아 있지 않은 구독의) pending 결제를 닫는다 — 잠긴 오너가 다른 플랜으로 새로 체크아웃하면
  //   옛 입금 안내는 자동으로 죽는다(FIX_0AB A-② 변경 3).
  await closeDeadPendingPayments(businessId, transaction);
  return n;
}

// 갱신·첫 결제 금액 내역 — 플랜 줄 + 애드온 줄들(FIX_0AB A-④). payments.line_items 에 박제한다.
function planLine(sub) {
  const plan = PLANS.PLANS?.[sub.plan_code] || PLANS[sub.plan_code];
  const amount = (sub.price != null && Number(sub.price) > 0)
    ? Number(sub.price)
    : Number(getPlanPrice(sub.plan_code, sub.cycle, sub.currency || 'KRW') || 0);
  return { kind: 'plan', code: sub.plan_code, label: (plan && (plan.name_ko || plan.name)) || sub.plan_code, cycle: sub.cycle, amount };
}
//   ★ 추가 인원 줄은 청구서의 플랜으로 단가·수를 정한다 — 요금제가 바뀌는 청구서면 memberSeatsUsed(쓰는 자리 · memberSeats.seatsForInvoice)를 넘겨야 한다.
function buildRenewalLines(sub, biz, { keepReferralDiscount = false, keepAdminDiscount = false, adminDiscountAt = undefined, surveyOffer = null, memberSeatsUsed } = {}) {
  const { renewalAddonLines } = require('./addonBilling');   // lazy — addonBilling 이 plan 엔진을 끌어온다
  const plan = planLine(sub);
  // 리퍼럴 — 추천한 곳이면 청구를 만드는 지금 할인 기간 안일 때 플랜 줄의 % 를 뺀 줄(services/referral.discountLine 한 곳).
  //   ★ biz 에 referral_discount_until 이 실려야 한다 — 이 함수를 부르는 곳(체크아웃·갱신·금액 맞추기·/status)이 그 칸을 읽는다.
  const disc = require('./referral').discountLine(plan, biz, sub.currency || 'KRW', { keep: keepReferralDiscount });
  // 가입 설문 — 첫 플랜 결제의 1개월 정가 × 20%(services/signupSurvey). 판정(첫 결제·기한)은 부르는 쪽이 signupSurvey.offerForInvoice 로
  //   미리 해서 surveyOffer 로 넘긴다(이 함수는 동기). ★ % 할인끼리는 겹치지 않는다 — 추천 할인 줄이 있으면 설문 할인은 빠진다.
  const sdisc = !disc && surveyOffer ? require('./signupSurvey').discountLine(plan, sub, surveyOffer) : null;
  const addons = renewalAddonLines(biz || {}, sub.cycle, sub.currency || 'KRW', { planCode: sub.plan_code, memberSeatsUsed });
  // 관리자 할인 — 추천·설문 할인과 겹치지 않고 큰 쪽 하나(같으면 관리자 할인). 범위는 플랜 + 매달 옵션(services/adminDiscount · D122)
  const adisc = require('./adminDiscount').discountLine([plan, ...addons], biz, { cycle: sub.cycle, currency: sub.currency || 'KRW', keep: keepAdminDiscount, now: adminDiscountAt });
  const other = disc || sdisc;
  if (adisc && Math.abs(adisc.amount) >= Math.abs(other ? other.amount : 0)) return [plan, ...addons, adisc];
  return [plan, ...(other ? [other] : []), ...addons];
}

// 다음 정기 청구서가 만들어지는 때 — 돌고 있는 구독은 기간 끝 7일(연 14일) 전, 그 밖은 지금.
//   관리자 할인 종료일을 이 시각으로 본다 — «지금» 으로 보면 그 전에 끝나는 할인이 계속 깎인 금액으로 보인다(Fable 2026-12-28)
function nextInvoiceAt(sub, now = new Date()) {
  if (!sub || sub.status === 'pending' || !sub.current_period_end) return now;
  const at = new Date(new Date(sub.current_period_end).getTime() - require('./renewalEarly').earlyDaysFor(sub.cycle) * 86400000);
  return at > now ? at : now;
}

// 지금 플랜의 정기 요금(한 번의 청구 금액·내역) — 고객 요금제 화면(/status)과 관리자 «다음 정기 청구» 가 같이 쓴다. 청구가 없으면 null
function recurringChargeFor({ planCode, exempt, subscription, biz, currency = 'KRW' }) {
  if (!planCode || planCode === 'free' || planCode === 'enterprise' || exempt) return null;
  const sub = (subscription && subscription.plan_code === planCode)
    ? subscription
    : { plan_code: planCode, cycle: 'monthly', currency, price: null };   // 구독 전(체험) = 결제할 통화 — 해외 워크스페이스에 ₩ 가 뜨던 것(2026-12-09)
  const lines = buildRenewalLines(sub, biz, { adminDiscountAt: nextInvoiceAt(sub) });
  const cur = sub.currency || 'KRW';
  return { cycle: sub.cycle, currency: cur, amount: require('./money').roundMoney(lines.reduce((acc, l) => acc + Number(l.amount || 0), 0), cur), line_items: lines };
}

// ─── 결제 면제 (운영 #275) ───
// 판정은 plan 엔진 것을 그대로 재사용한다 — 여기서 컬럼을 다시 읽어 판정하면 술어가 갈라진다
// (memory feedback_predicate_must_match_both_sides). plan.js 는 billing.js 를 require 하지 않으므로
// lazy require 로 순환참조 없음. 설계: docs/BILLING_EXEMPTION_DESIGN.md
async function isBillingExempt(businessId) {
  const { exempt } = await require('./plan').getBusinessPlan(businessId);
  return !!exempt;
}

function billingExemptError() {
  const e = new Error('billing_exempt');
  e.code = 'billing_exempt';
  return e;
}

// ─── 면제 워크스페이스 구독 정상화 — 단일 헬퍼 ★ ───
// cron(①②③)과 admin 면제 토글이 **모두 이 함수 하나만** 호출한다.
// 복원 로직을 두 곳에 적으면 반드시 갈라진다(Fable 설계 게이트 C4).
//
// 단일-active 불변식 보장: 대상 1건을 markPaymentPaid 와 **동일한 FIELD 정렬**로 고르고,
// 나머지 active/past_due/grace 는 markPaymentPaid:204-214 와 **동일한 where 절**로 replaced 마크.
//
// ★ 트랜잭션 소유권 (Fable 재심 M-A): cron 은 t 없이 부른다. 자체 트랜잭션을 열지 않으면
//   "전부 replaced" 와 "대상 active" 사이 crash 시 active 0건 창이 열린다(단일-active 의 쌍대 위험).
async function restoreExemptSubscription(businessId, { transaction } = {}) {
  const owned = !transaction;
  const t = transaction || await sequelize.transaction();
  try {
    const now = new Date();
    const sub = await Subscription.findOne({
      where: {
        business_id: businessId,
        status: { [Op.in]: ['pending', 'active', 'past_due', 'grace'] },
      },
      order: [
        [sequelize.literal(`FIELD(status, 'active', 'grace', 'past_due', 'pending')`), 'ASC'],
        ['created_at', 'DESC'],
      ],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    let restored = false;
    if (sub) {
      // 대상 외 살아있는 구독 전부 정리 — 중복 active 원천 차단
      await Subscription.update(
        { status: 'replaced', canceled_at: now },
        {
          where: {
            business_id: businessId,
            id: { [Op.ne]: sub.id },
            status: { [Op.in]: ['active', 'past_due', 'grace', 'pending'] },
          },
          transaction: t,
        }
      );

      // ★ update 전에 캡처한다 — Sequelize 의 update 는 인스턴스를 먼저 변이시키므로
      //   update 뒤에 sub.status 를 읽으면 항상 'active' 라 술어가 죽는다
      //   (memory feedback_sequelize_update_mutation). 죽으면 exempt_restored 통계와
      //   백필 로그가 거짓 보고한다.
      const wasActive = sub.status === 'active';

      // period_end 가 이미 미래면 연장하지 않는다 — admin 토글 반복 ON 시 매번 +1사이클 되는 것을
      // 막는 완전 멱등 조건(Fable 재심 권고 5). 과거면 max(now, end) 기준 1사이클만 민다(M3).
      const curEnd = sub.current_period_end ? new Date(sub.current_period_end) : null;
      const needsExtend = !curEnd || curEnd <= now;
      const periodEnd = needsExtend ? addCycle(now, sub.cycle) : curEnd;

      await sub.update({
        status: 'active',
        started_at: sub.started_at || now,
        current_period_start: sub.current_period_start || now,
        current_period_end: periodEnd,
        next_billing_at: periodEnd,
        past_due_at: null, grace_started_at: null, grace_ends_at: null, demoted_at: null,
      }, { transaction: t });
      restored = needsExtend || !wasActive;
    }

    // ★ 구독 row 가 없거나 전부 canceled 인 워크스페이스(biz 4·5 류)에서도 Business 상태는 반드시
    //   정상화한다. no-op 으로 여기까지 건너뛰면 trial cron 이 매일 재스캔하고 admin 목록이
    //   자기모순으로 남는다 (Fable 재심 M-C).
    await Business.update(
      { subscription_status: 'active', grace_ends_at: null, plan_expires_at: null },
      { where: { id: businessId }, transaction: t }
    );

    if (owned) await t.commit();
    try { require('./plan').invalidateBusinessCache(businessId); } catch { /* noop */ }
    return { restored, subscriptionId: sub ? sub.id : null };
  } catch (err) {
    if (owned) await t.rollback();
    throw err;
  }
}

// ─── 1. 플랜 변경 (사용자 요청) — 신규 Subscription + pending Payment 생성 ───
// 이 워크스페이스가 아직 한 번도 플랜 결제를 완료한 적이 없는가 (보너스 자격 판정 단일 원천).
//   addon 결제는 세지 않는다 — 부가 구매는 «첫 구독» 이 아니다.
async function isFirstPlanPayment(businessId, transaction = null) {
  const paid = await Payment.count({
    where: { business_id: businessId, kind: 'plan', status: 'paid' },
    transaction,
  });
  return paid === 0;
}

// ─── 체험 중 결제 환불 자격 (2026-10-09, docs/TRIAL_REFUND_DESIGN.md §1) ───
// Irene: "체험기간은 그대로 주고 체험기간엔 환불 가능." «체험 중 결제» = **낸 돈의 유료 기간이 아직 시작되지 않았다.**
//   요청 라우트·/status·관리자 처리(services/refund)가 **이 한 함수**를 부른다 — 화면이 결제 이력으로 스스로 판정하지 않는다.
//   stage 'request' : 요청 전(이미 요청했으면 already_requested) · 'process' : 관리자 처리(요청 필수, at = 요청 시각)
//   ★ 처리 단계의 기준 시각은 **사용자가 누른 시각**이다 — 관리자가 늦게 눌러도 자격이 사라지지 않는다.
function trialRefundability({ payment, sub, biz, at = new Date(), trialRefundsUsed = 0, stage = 'request' }) {
  const no = (reason) => ({ eligible: false, reason });
  if (!payment || payment.kind !== 'plan') return no('not_plan_payment');
  if (payment.status !== 'paid') return no('not_paid');
  // 체험 중 첫 결제의 지문 — resolvePeriodStart 가 기간 시작을 trial_ends_at 으로 박는다(갱신 결제는 이전 끝).
  const te = biz && biz.trial_ends_at ? new Date(biz.trial_ends_at).getTime() : null;
  const ps = payment.period_start ? new Date(payment.period_start).getTime() : null;
  if (te == null || ps == null || Math.abs(ps - te) > 1000) return no('not_trial_payment');
  if (stage === 'process' && !payment.refund_requested_at) return no('not_requested');
  const basis = stage === 'process' ? new Date(payment.refund_requested_at) : at;
  if (!(ps > basis.getTime())) return no('period_started');
  if (!sub || sub.id !== payment.subscription_id || sub.status !== 'active') return no('subscription_superseded');
  if (Number(trialRefundsUsed) > 0) return no('trial_refund_used');
  if (stage === 'request' && payment.refund_requested_at) return no('already_requested');
  return { eligible: true, reason: null };
}

// 고객 요청(일반) 전액 환불이 구독 해지를 부르는가 — docs/REFUND_CANCEL_DESIGN.md §5-1 (Fable DESIGN_OK 2026-10-22)
//   «이 결제가 지금 열린 유료 기능의 값인가» = 그 구독의 마지막 유료 결제 ∧ 구독이 살아 있음 ∧ 유료 플랜.
//   시계를 쓰지 않는다. laterPaidCount(같은 구독에 이 결제보다 뒤의 paid 결제 수)는 호출부가 센다(countLaterPaid).
//   관리자 목록(refund_cancels_subscription)·처리(refund.refundPayment manual, 트랜잭션 안 재판정)가 같이 쓴다.
const LIVE_SUB_STATUSES = ['active', 'past_due', 'grace'];
function refundCancelsSubscription({ payment, sub, biz, laterPaidCount, now = new Date() }) {
  if (!payment || payment.kind !== 'plan' || payment.status !== 'paid') return false;
  if (!sub || sub.id !== payment.subscription_id || !LIVE_SUB_STATUSES.includes(sub.status)) return false;
  if (!biz || biz.plan === 'free') return false;
  // 미리 낸 갱신(아직 시작 안 한 다음 기간의 값)은 해지가 아니라 기간 되돌리기다 — 지금 기간은 이미 낸 돈이다(D57 · Fable 완료 검증 차단 1)
  if (isUnstartedRenewal({ payment, sub, now })) return false;
  return Number(laterPaidCount) === 0;
}

// 미리 낸 갱신 결제인가 — 그 결제의 기간이 아직 시작 전 ∧ 구독의 지금 기간 끝이 그 결제가 늘린 끝 ∧ 구독이 그 결제 전부터 돌고 있었다.
//   «전부터» = started_at 이 결제 시각보다 1분 이상 앞(첫 결제·체험 선결제는 started_at = 그 결제 시각 — 체험 환불 길이 따로 있다).
//   미리 청구(services/renewalEarly)가 생기기 전에는 갱신 결제가 기간이 끝난 뒤에만 나서 이 경우가 없었다.
function isUnstartedRenewal({ payment, sub, now = new Date() }) {
  if (!payment || payment.kind !== 'plan' || !payment.period_start || !payment.period_end || !payment.paid_at) return false;
  if (!sub || sub.id !== payment.subscription_id || !sub.started_at || !sub.current_period_end) return false;
  if (!(new Date(payment.period_start) > now)) return false;
  if (Math.abs(new Date(sub.current_period_end) - new Date(payment.period_end)) > 1000) return false;
  return new Date(sub.started_at).getTime() < new Date(payment.paid_at).getTime() - 60e3;
}

// 미리 낸 갱신을 환불하면 구독 기간을 그 결제 전으로 되돌린다(트랜잭션 안 · sub 는 FOR UPDATE 로 잡아 넘긴다).
//   끝 = 그 결제의 시작(= 옛 끝) · 시작 = 옛 끝에서 끝나는 직전 paid 결제의 시작(없으면 그대로).
//   워크스페이스 만료일(plan_expires_at — 플랜 판정의 실제 게이트)도 그 결제가 늘린 끝이면 옛 끝으로 되돌린다.
async function rollbackUnstartedRenewalInTx({ pay, sub, biz = null, t }) {
  const prev = await Payment.findOne({
    where: { subscription_id: sub.id, status: 'paid', id: { [Op.ne]: pay.id }, period_end: pay.period_start },
    order: [['paid_at', 'DESC']], transaction: t,
  });
  const before = { current_period_start: sub.current_period_start, current_period_end: sub.current_period_end };
  await sub.update({
    current_period_end: pay.period_start, next_billing_at: pay.period_start,
    ...(prev && prev.period_start ? { current_period_start: prev.period_start } : {}),
  }, { transaction: t });
  if (biz && biz.plan_expires_at && Math.abs(new Date(biz.plan_expires_at) - new Date(pay.period_end)) <= 1000) {
    await biz.update({ plan_expires_at: pay.period_start }, { transaction: t });
    try { require('./plan').invalidateBusinessCache(biz.id); } catch { /* noop */ }
  }
  return { before, after: { current_period_start: sub.current_period_start, current_period_end: sub.current_period_end } };
}

// 같은 구독에서 이 결제보다 뒤(paid_at 이 늦거나, 같으면 id 가 큰)의 paid 결제 수.
async function countLaterPaid(payment, transaction = null) {
  if (!payment || !payment.subscription_id) return 0;
  const paidAt = payment.paid_at ? new Date(payment.paid_at) : null;
  const later = paidAt
    ? { [Op.or]: [{ paid_at: { [Op.gt]: paidAt } }, { paid_at: paidAt, id: { [Op.gt]: payment.id } }] }
    : { id: { [Op.gt]: payment.id } };
  return Payment.count({
    where: { subscription_id: payment.subscription_id, status: 'paid', id: { [Op.ne]: payment.id }, ...later },
    transaction,
  });
}

// 구독 해지 + 즉시 무료 — 호출부의 트랜잭션 안에서(biz·sub 는 FOR UPDATE 로 잡아 넘긴다). §5-2
//   downgradeToFree 와 같은 워크스페이스 칸을 쓰되 자기 트랜잭션을 열지 않고, 구독은 demoted 가 아니라 canceled.
async function cancelToFreeInTx({ biz, sub, t, cancelReason, historyReason, changedBy, note }) {
  const now = new Date();
  const fromPlan = biz.plan;
  if (sub) await sub.update({ status: 'canceled', canceled_at: now, cancel_reason: cancelReason }, { transaction: t });
  await biz.update({
    plan: 'free', subscription_status: 'active', plan_expires_at: null, grace_ends_at: null, scheduled_plan: null,
    ...(fromPlan === 'starter' ? { addon_members: 0 } : {}),   // Starter 추가 인원은 요금제와 같이 끝난다(무료 3명 방지)
  }, { transaction: t });
  if (fromPlan !== 'free') {
    await BusinessPlanHistory.create({
      business_id: biz.id, from_plan: fromPlan, to_plan: 'free', reason: historyReason,
      changed_by: changedBy || null, note: note || null,
    }, { transaction: t });
  }
  return { fromPlan, toPlan: 'free' };
}

// 그 워크스페이스의 «체험 환불 후보» — 가장 최근에 확정된 플랜 결제 + 그 구독 + 워크스페이스 + 체험 환불 사용 횟수.
async function loadTrialRefundContext(businessId, { paymentId = null, transaction = null } = {}) {
  const where = { business_id: businessId, kind: 'plan', status: 'paid' };
  if (paymentId) where.id = paymentId;
  const payment = await Payment.findOne({ where, order: [['paid_at', 'DESC'], ['id', 'DESC']], transaction });
  const sub = payment && payment.subscription_id ? await Subscription.findByPk(payment.subscription_id, { transaction }) : null;
  const biz = await Business.findByPk(businessId, { transaction });
  const trialRefundsUsed = await Payment.count({ where: { business_id: businessId, kind: 'plan', status: 'refunded', refund_kind: 'trial' }, transaction });
  return { payment, sub, biz, trialRefundsUsed };
}

// /status 의 trial_refund — 화면은 이것만 읽는다.
async function trialRefundStatus(businessId) {
  const ctx = await loadTrialRefundContext(businessId);
  const { payment, biz } = ctx;
  const judged = trialRefundability({ ...ctx, stage: 'request' });
  const requested = !!(payment && payment.refund_requested_at);
  // 요청한 뒤에는 «요청 중» 상태를 보여 줘야 하므로 처리 단계 술어로 다시 본다(요청 시각 기준).
  const pending = requested ? trialRefundability({ ...ctx, stage: 'process' }).eligible : false;
  // 같이 환불·취소될 애드온 — 화면·요청 확인 문구·환불 완료 메일은 total_amount(플랜 + 낸 애드온)를 쓴다.
  const addons = (payment && (judged.eligible || pending)) ? await trialPeriodAddonPayments(payment) : [];
  const addonPaid = addons.filter((a) => a.status === 'paid' && a.currency === payment.currency).reduce((acc, a) => acc + Number(a.amount || 0), 0);
  return {
    available: judged.eligible,
    reason: judged.reason,
    requested,
    request_valid: pending,
    payment_id: payment ? payment.id : null,
    amount: payment ? Number(payment.amount) : null,
    addon_amount: addonPaid,
    total_amount: payment ? Number(payment.amount) + addonPaid : null,
    addon_pending_count: addons.filter((a) => a.status === 'pending').length,
    currency: payment ? payment.currency : null,
    method: payment ? payment.method : null,
    requested_at: payment ? payment.refund_requested_at : null,
    trial_ends_at: biz ? biz.trial_ends_at : null,
  };
}

async function createPendingSubscription({ businessId, planCode, cycle, userId, currency = 'KRW', taxInvoice = null, trialOption = null }) {
  // ★ 게이트는 라우트가 아니라 여기(서비스)에 있다 — 청구를 만드는 진입점은 체크아웃 라우트와
  //   services/trial.js 의 cron **둘 다**다. 라우트에만 걸면 cron 이 그대로 지나가 면제
  //   워크스페이스에 청구서와 입금 안내 메일이 나간다 (Fable 설계 게이트 C2).
  if (await isBillingExempt(businessId)) throw billingExemptError();

  const plan = PLANS.PLANS?.[planCode] || PLANS[planCode];
  if (!plan) throw new Error('invalid_plan_code');
  if (planCode === 'free') {
    // Free 로 다운그레이드는 Subscription 없이 바로 처리 (별도 함수)
    return await downgradeToFree({ businessId, userId, reason: 'downgrade' });
  }

  const price = getPlanPrice(planCode, cycle, currency);
  if (price == null) throw new Error('price_not_available');
  if (price === 0) throw new Error('use_downgrade_for_free');

  // 옛 미결제 청구의 열린 카드 결제창을 먼저 닫는다 — 교체된 청구에 돈만 들어오는 길을 막는다(트랜잭션 전 · Stripe API).
  await require('./pendingPlanSync').expireReplaceableSessions(businessId);

  const t = await sequelize.transaction();
  try {
    // 기존 '미결제 pending' 체크아웃만 replaced (재오픈/재클릭 dedupe).
    //   ★결제완료 active/past_due/grace 는 건드리지 않는다 — 새 체크아웃을 열었다고 이미 낸 구독을
    //   미결제로 갈아치우면 결제가 고아가 된다(운영 워프로랩 실사고). 새 결제가 mark-paid 될 때
    //   markPaymentPaid 가 이전 active 를 supersede 한다.
    await replacePendingCheckout(businessId, t);

    // 보너스 개월 — 값은 정책표에서 읽고(요청 본문 신뢰 금지), 자격은 서버가 판정한다.
    //   자격: 이 워크스페이스에 **결제 완료된 플랜 결제가 한 건도 없을 때**(= 첫 유료 결제).
    //   두 번째부터 다시 주면 해지 후 재결제로 무한히 1개월씩 받을 수 있다.
    let bonusMonths = 0;
    if (trialOption) {
      const candidate = PLANS.bonusMonthsForTrialOption(trialOption);
      if (candidate > 0 && await isFirstPlanPayment(businessId, t)) bonusMonths = candidate;
    }
    // 리퍼럴 신규 혜택 — 첫 결제 때 1개월 더. «지금 결제하면 1개월 더» 와 더하지 않는다(큰 쪽 하나 · REFERRAL_POLICY).
    const refOffer = await require('./referral').inviteeOffer(businessId, { transaction: t });
    if (refOffer.available) bonusMonths = Math.max(bonusMonths, refOffer.bonus_months);

    const sub = await Subscription.create({
      business_id: businessId,
      plan_code: planCode,
      cycle, status: 'pending',
      price, currency,
      bonus_months: bonusMonths,
      created_by: userId,
    }, { transaction: t });

    // 금액 = 플랜 + 현재 애드온(연간 ×12) — 갱신 청구와 같은 내역 함수(2026-11-15 Fable R4).
    //   옛: 플랜 줄 하나 → 애드온이 있는 채 업그레이드·재결제하면 새 기간 애드온이 통째로 빠졌다.
    const addonFields = Object.values(PLANS.ADDONS || {}).map((a) => a.field);
    const lineBiz = await Business.findByPk(businessId, { attributes: ['id', 'plan', 'referral_discount_until', ...require('./adminDiscount').FIELDS, ...addonFields], transaction: t });
    // 다른 요금제로 — 새 요금제 기본 인원을 넘는 자리만큼 추가 인원을 실어 청구한다. Starter 는 3명을 넘으면 청구서를 만들지 않는다
    const seats = require('./memberSeats');
    const memberSeatsUsed = await seats.seatsForInvoice(sub, lineBiz, { transaction: t });
    if (seats.exceedsSeatLimit(planCode, memberSeatsUsed)) throw seats.overLimitError(memberSeatsUsed);
    const surveyOffer = await require('./signupSurvey').offerForInvoice(businessId, { transaction: t });
    const lines = buildRenewalLines(sub, lineBiz, { surveyOffer, memberSeatsUsed });
    const { roundMoney } = require('./money');
    const amount = roundMoney(lines.reduce((acc, l) => acc + Number(l.amount || 0), 0), currency);

    const pay = await Payment.create({
      business_id: businessId,
      subscription_id: sub.id,
      method: 'bank_transfer',
      status: 'pending',
      amount, currency, cycle,
      line_items: lines,
      created_by: userId,
      // 세금계산서 (한국 사업자 옵션) — mark-paid 시 발행 시도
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

    await t.commit();

    // 기간 미리보기 — 확정과 같은 함수(resolvePeriodStart·computePeriodEnd). 결제창이 «다음 결제일» 을 서버 값으로 적는다(A-⑤).
    let preview = null;
    try {
      const pbiz = await Business.findByPk(businessId, { attributes: ['id', 'subscription_status', 'trial_ends_at'] });
      preview = previewPeriod({ sub, biz: pbiz });
    } catch (e) { console.warn('[billing] preview failed', e.message); }

    // 입금 안내 이메일 발송 (admin/owner 들에게)
    // 계좌는 PlanQ SaaS 결제 계좌 (platform_settings 우선 + .env fallback). 워크스페이스 자체 계좌가 아님.
    try {
      const biz = await Business.findByPk(businessId, {
        attributes: ['name', 'brand_name'],
      });
      const owners = await BusinessMember.findAll({
        where: { business_id: businessId, role: 'owner', removed_at: null },
        include: [{ model: User, as: 'user', attributes: ['email', 'name', 'language'] }],
      });
      const wsName = biz?.brand_name || biz?.name || '';
      // ★ 달러(해외 카드)는 입금 안내 메일이 없다 — 결제창이 바로 카드 결제로 간다(docs/OVERSEAS_USD_BILLING_DESIGN.md §2).
      for (const m of (currency === 'KRW' ? owners : [])) {
        if (m.user?.email) {
          await sendBillingInstructionEmail({
            to: m.user.email,
            kind: 'plan',
            workspaceName: wsName,
            itemName: planNameFor(plan, m.user.language),
            lang: m.user.language,
            cycle,
            amount: Number(pay.amount),
            currency,
            paymentId: pay.id,
            businessId,
          }).catch(() => null);
        }
      }
      if (!process.env.SMTP_HOST) {
        console.log(`[DEV-BILLING] payment=${pay.id} biz=${businessId} ${planCode}/${cycle} ${pay.amount} ${currency}`);
      }
    } catch (e) {
      console.error('[billing] email failed:', e.message);
    }

    return { subscription: sub, payment: pay, preview };
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
}

// ─── 2. mark-paid (admin 액션) — Subscription 활성화 ───
/**
 * @param {object} p
 * @param {'admin'|'manual'|'stripe_webhook'} [p.source] — 누가 확정했나(감사 원장의 source). 웹훅은 사람이 없다.
 * @param {{userId?:number, ip?:string}} [p.actor] — 감사 행의 행위자·IP. 서비스에는 req 가 없어 호출부가 넘긴다.
 * ★ 결제 확정 감사는 **여기 한 곳**이다(docs/AUDIT_GAPS_DECISIONS.md §B). 수동 문(관리자 2곳)과 Stripe 웹훅이
 *   같은 함수를 부르므로 이 한 줄이 모든 문을 덮는다. 라우트에서 같은 사건을 또 쓰지 않는다(두 줄이 된다).
 */
async function markPaymentPaid({ paymentId, markedByUserId, payerName, payerMemo, taxInvoice, source = 'manual', actor = null }) {
  const t = await sequelize.transaction();
  try {
    const pay = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!pay) throw new Error('payment_not_found');
    if (pay.status === 'paid') { await t.rollback(); return { payment: pay, alreadyPaid: true }; }
    if (pay.status !== 'pending') throw new Error('invalid_state');

    const sub = await Subscription.findByPk(pay.subscription_id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!sub) throw new Error('subscription_not_found');
    // biz 를 먼저 잠근다 — 확정 가능성(플랜 일치)·기간 시작(체험 잔여)이 둘 다 biz 를 본다.
    const biz = await Business.findByPk(sub.business_id, { transaction: t, lock: t.LOCK.UPDATE });
    // ★이미 replaced/demoted 된 죽은 구독에 매달린 고아 pending 결제를 mark-paid 하면
    //   죽은 구독이 부활하며 현 플랜을 옛 플랜으로 뒤집는다(N+94급). 살아있는 구독의 결제만 확정 허용.
    //   예외 하나 — 잠금(trial_expired_no_payment)으로만 닫혔고 후계가 없고 플랜이 같으면 되살린다(A-②).
    const conf = await subscriptionConfirmability(sub, biz, { transaction: t });
    if (!conf.ok) {
      await t.rollback();
      const e = new Error(conf.reason); e.code = conf.reason; e.statusCode = 409;
      throw e;
    }

    const now = new Date();
    // 기간 시작 — 연장이면 기존 끝, 체험 중 첫 결제면 체험 끝, 아니면 지금(resolvePeriodStart 한 함수, A-⑤)
    const periodStart = resolvePeriodStart({ sub, biz, now });
    // ★ 보너스는 **첫 결제(한 번도 활성화된 적 없는 구독)에만**. 갱신 결제는 bonus_months 가 남아 있어도 0 으로 센다.
    //   wasFirst 를 기간 계산보다 먼저 읽는다 — sub.update() 뒤에 읽으면 항상 false 다.
    //   started_at 으로 본다 — 되살린 구독(canceled)도 한 번도 활성화된 적이 없으므로 첫 결제다(A-②).
    const wasFirst = !sub.started_at;
    const appliedBonusMonths = wasFirst ? (Number(sub.bonus_months) || 0) : 0;
    const periodEnd = computePeriodEnd(periodStart, sub.cycle, appliedBonusMonths);

    // 세금계산서 신청 입력 (옵션) — checkout 시 안 받았어도 mark-paid 시점에 추가 가능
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

    // ★ 매출 계상 여부를 결제 확정 시점에 박제한다 (운영 #275).
    //   조인 판정으로 두면 면제를 끄는 순간 과거 내부결제가 매출로 되살아난다(시점 오염).
    const isRevenue = !(await isBillingExempt(pay.business_id));

    await pay.update({
      status: 'paid',
      paid_at: now,
      marked_by: markedByUserId,
      marked_at: now,
      payer_name: payerName ? String(payerName).slice(0, 80) : pay.payer_name,
      payer_memo: payerMemo ? String(payerMemo).slice(0, 255) : pay.payer_memo,
      period_start: periodStart,
      period_end: periodEnd,
      is_revenue: isRevenue,
      ...taxFields,
    }, { transaction: t });

    await sub.update({
      status: 'active',
      started_at: sub.started_at || now,
      current_period_start: periodStart,
      current_period_end: periodEnd,
      next_billing_at: periodEnd,
      past_due_at: null, grace_started_at: null, grace_ends_at: null, demoted_at: null,
      canceled_at: null, cancel_reason: null,   // 되살림(A-②) — 흔적은 감사 행 revived 로 남긴다
    }, { transaction: t });

    // ★새 구독이 활성화되면 그 워크스페이스의 '다른' 결제완료 구독(active/past_due/grace)을 supersede.
    //   createPendingSubscription 이 더 이상 active 를 안 밀어내므로, 실제 승계는 여기(결제확정 시점)에서 한 번만.
    //   (같은 sub 재-mark 는 위 alreadyPaid 가드로 차단되어 자기 자신을 replaced 로 만들 일은 없다)
    await Subscription.update(
      { status: 'replaced', canceled_at: now },
      {
        where: {
          business_id: sub.business_id,
          id: { [Op.ne]: sub.id },
          status: { [Op.in]: ['active', 'past_due', 'grace'] },
        },
        transaction: t,
      }
    );
    // 방금 밀려난 구독에 매달린 pending 결제도 닫는다(A-② 변경 3)
    await closeDeadPendingPayments(sub.business_id, t);

    // Business.plan 동기화 + 이력 기록
    const fromPlan = biz.plan;
    // 요금제가 바뀌는 결제 — 추가 인원은 청구서에 실린 «낸 만큼»(그 뒤 들어온 사람이 더 많으면 그만큼). 같은 요금제 갱신이면 그대로(memberSeats.memberUnitsPaid)
    const memberUnitsBefore = Number(biz.addon_members || 0);
    const memberUnits = await require('./memberSeats').memberUnitsPaid({ businessId: sub.business_id, fromPlan, toPlan: sub.plan_code, lineItems: pay.line_items, transaction: t });
    // ★ 만료일이 새 끝과 다르면 같은 플랜·active 여도 맞춘다 — 갱신을 기간 안에 미리 내면(D57) 플랜·상태는 그대로라
    //   plan_expires_at 이 옛 끝에 남아 옛 끝부터 무료 한도로 판정됐다(planActive.subscriptionState · Fable 완료 검증 2차 차단).
    const expiresStale = !biz.plan_expires_at || Math.abs(new Date(biz.plan_expires_at) - periodEnd) > 1000;
    if (biz.plan !== sub.plan_code || biz.subscription_status !== 'active' || expiresStale) {
      await biz.update({
        plan: sub.plan_code,
        subscription_status: 'active',
        plan_expires_at: periodEnd,
        // 예약 다운그레이드는 **플랜이 바뀐 결제만** 지운다. 같은 플랜 갱신은 예약을 다음 사이클로 넘긴다(A-③).
        scheduled_plan: (sub.plan_code !== fromPlan) ? null : biz.scheduled_plan,
        grace_ends_at: null,   // 잠금 뒤 남은 유예 시각이 planActive 를 흐리지 않게(A-②)
        ...(memberUnits !== undefined ? { addon_members: memberUnits } : {}),
      }, { transaction: t });
    }
    if (wasFirst || fromPlan !== sub.plan_code) {
      await BusinessPlanHistory.create({
        business_id: sub.business_id,
        from_plan: fromPlan,
        to_plan: sub.plan_code,
        reason: fromPlan === 'free' || (PLANS.PLANS?.[fromPlan]?.price_monthly?.[sub.currency || 'KRW'] ?? 0) < Number(sub.price) ? 'upgrade' : 'downgrade',  // 같은 통화끼리 비교(USD 구독을 원화 값과 비교하면 늘 downgrade)
        changed_by: markedByUserId,
        note: `Payment #${pay.id} marked-paid`,
      }, { transaction: t });
    }

    // 리퍼럴 — 추천받은 곳의 플랜 결제가 조건(월 2번·연간 1번)을 채우면 qualifying(지급은 cron, 환불 기간 뒤)
    await require('./referral').onPlanPaid({ businessId: sub.business_id, transaction: t });

    // ★ 감사는 **트랜잭션 안·writeAudit** — 돈이다. 감사 행이 실패하면 결제도 롤백되고(웹훅이면 500 → Stripe 재시도),
    //   «결제는 됐는데 기록이 없는» 상태가 생기지 않는다. alreadyPaid(멱등 재전송)는 위에서 먼저 return 해 0행이다.
    await require('./auditService').writeAudit({
      userId: (actor && actor.userId) || markedByUserId || null,
      businessId: sub.business_id,
      action: 'payment.paid', targetType: 'payment', targetId: pay.id,
      ipAddress: (actor && actor.ip) || null,
      newValue: {
        method: pay.method, pg_provider: pay.stripe_payment_intent ? 'stripe' : null,
        pg_transaction_id: pay.stripe_payment_intent || null,
        amount: Number(pay.amount), source, was_first: wasFirst,
        revived: conf.revive,
        ...(memberUnits !== undefined && memberUnits !== memberUnitsBefore ? { addon_members_before: memberUnitsBefore, addon_members: memberUnits } : {}),
      },
    }, { transaction: t });

    await t.commit();
    // plan engine 캐시 무효화 (Business.plan 변경 후 status 조회가 stale 안 되게)
    try { require('./plan').invalidateBusinessCache(sub.business_id); } catch { /* noop */ }

    // 플랫폼 관리자 알림 — payment 입금 확인 + subscription 활성화 (둘 다 발송)
    setImmediate(() => {
      const { notifyPlatformAdmins, APP_URL } = require('./platformNotify');
      const planLabel = PLANS.PLANS?.[sub.plan_code]?.name_ko || sub.plan_code;
      const cycleLabel = sub.cycle === 'monthly' ? '월간' : sub.cycle === 'yearly' ? '연간' : sub.cycle;
      const amountStr = require('./money').formatMoney(pay.amount, pay.currency, 'ko');
      notifyPlatformAdmins({
        eventKind: 'payment',
        // 비매출(내부·테스터)이면 제목에 표기 — admin 이 입금 확인 시점에 바로 인지하게.
        title: `결제 입금 확인 — ${planLabel} ${cycleLabel} (${amountStr})${isRevenue ? '' : ' · 비매출(내부/테스터)'}`,
        body: `결제 #${pay.id} mark-paid. 워크스페이스 ID ${sub.business_id}, ${pay.payer_name ? `입금자명 ${pay.payer_name}, ` : ''}${pay.payer_memo ? `메모: ${pay.payer_memo}` : ''}`,
        link: `${APP_URL}/admin/payments?payment=${pay.id}`,
        ctaLabel: '결제 보기',
        relatedEntityId: pay.id,
      }).catch(() => null);
      if (wasFirst || fromPlan !== sub.plan_code) {
        notifyPlatformAdmins({
          eventKind: 'subscription',
          title: `구독 변경 — ${fromPlan} → ${sub.plan_code}`,
          body: `워크스페이스 ID ${sub.business_id} 가 ${planLabel} ${cycleLabel} 으로 ${wasFirst ? '신규 활성화' : '변경'} 됐습니다.`,
          link: `${APP_URL}/admin/subscriptions?sub=${sub.id}`,
          ctaLabel: '구독 보기',
          relatedEntityId: sub.id,
        }).catch(() => null);
      }
    });
    return { payment: pay, subscription: sub };
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
}

// ─── 3. Free 강등 (cron 또는 admin) ───
async function downgradeToFree({ businessId, userId, reason = 'expire' }) {
  const t = await sequelize.transaction();
  try {
    const biz = await Business.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!biz) throw new Error('business_not_found');
    const fromPlan = biz.plan;
    await biz.update({
      plan: 'free',
      subscription_status: 'active', // Free 는 active 상태
      plan_expires_at: null,
      scheduled_plan: null,
      ...(fromPlan === 'starter' ? { addon_members: 0 } : {}),   // Starter 추가 인원은 요금제와 같이 끝난다(무료 3명 방지)
    }, { transaction: t });

    // 활성 구독 demoted 처리
    await Subscription.update(
      { status: 'demoted', demoted_at: new Date() },
      {
        where: {
          business_id: businessId,
          status: { [Op.in]: ['active', 'past_due', 'grace'] },
        },
        transaction: t,
      }
    );

    if (fromPlan !== 'free') {
      await BusinessPlanHistory.create({
        business_id: businessId,
        from_plan: fromPlan,
        to_plan: 'free',
        reason,
        changed_by: userId || null,
      }, { transaction: t });
    }
    await t.commit();
    try { require('./plan').invalidateBusinessCache(businessId); } catch { /* noop */ }

    if (fromPlan !== 'free') {
      setImmediate(() => {
        const { notifyPlatformAdmins, APP_URL } = require('./platformNotify');
        notifyPlatformAdmins({
          eventKind: 'subscription',
          title: `구독 강등 — ${fromPlan} → free`,
          body: `워크스페이스 ID ${businessId} 가 free 로 강등됐습니다. 사유: ${reason}.`,
          link: `${APP_URL}/admin/subscriptions`,
          ctaLabel: '구독 보기',
          relatedEntityId: businessId,
        }).catch(() => null);
      });
    }
    return { businessId, fromPlan, toPlan: 'free' };
  } catch (err) {
    if (!t.finished) await t.rollback();
    throw err;
  }
}

// ─── 갱신 pending Payment 보장 (멱등) ───
// 구독이 갱신일 도래/연체(past_due·grace)로 들어가면 "결제할 청구"가 있어야
// 배너 → '결제가 필요한 청구' 카드 → 결제 모달 → mark-paid(연장) 흐름이 동작한다.
// cron 은 상태만 바꾸고 결제 건을 안 만들던 회귀를 막는다. 같은 구독에 pending 이 이미 있으면 재사용.
//   opts.early — 기간 끝 전 미리 청구(docs/RENEWAL_EARLY_BILL_DESIGN.md · services/renewalEarly 가 부른다).
//     예약 플랜이 다르면 청구하지 않는다(새 pending 구독은 기간 끝이 없어 «지금» 시작 + 옛 기간을 자른다 — Fable 12-17).
//     결제 수단이 0(달러인데 카드 꺼짐)이면 만들지 않는다(체험 사전청구와 같은 가드).
async function ensureRenewalPayment(sub, { early = false } = {}) {
  if (!sub || sub.plan_code === 'free') return { payment: null, created: false };

  // 면제 워크스페이스에는 갱신 청구를 만들지 않는다 (운영 #275).
  if (await isBillingExempt(sub.business_id)) {
    return { payment: null, created: false, skipped: 'billing_exempt' };
  }

  // 이 구독에 이미 pending 이 있으면 그것(종전과 같은 순서 — 멱등)
  const own = await Payment.findOne({ where: { subscription_id: sub.id, status: 'pending' }, order: [['created_at', 'DESC']] });
  if (own) return { payment: own, created: false };

  const { ADDONS } = PLANS;
  const addonFields = Object.values(ADDONS || {}).map((a) => a.field);
  const biz = await Business.findByPk(sub.business_id, { attributes: ['id', 'plan', 'scheduled_plan', 'referral_discount_until', ...require('./adminDiscount').FIELDS, ...addonFields] });

  // 가드 1 — 현재 워크스페이스 플랜과 다른 구독이면 갱신 청구를 만들지 않는다.
  // 옛/중복 구독(예: 업그레이드 후 남은 stale starter)에 청구를 만들면, 결제 시
  // markPaymentPaid 가 Business.plan 을 그 옛 플랜으로 덮어써 의도치 않은 강등이 된다. (N+94 운영 사고)
  if (biz && biz.plan && biz.plan !== 'free' && biz.plan !== sub.plan_code) {
    return { payment: null, created: false, skipped: 'plan_mismatch' };
  }

  // 가드 2 — 같은 워크스페이스에 더 뒤까지 유효한 다른 active 구독이 있으면 이 구독은 stale → 스킵.
  const superseding = await Subscription.findOne({
    where: {
      business_id: sub.business_id,
      status: 'active',
      id: { [Op.ne]: sub.id },
      current_period_end: { [Op.gt]: sub.current_period_end || new Date(0) },
    },
  });
  if (superseding) return { payment: null, created: false, skipped: 'superseded' };

  // 예약 다운그레이드 적용(A-③) — 갱신 시점에 예약 플랜의 pending 구독을 만든다. 결제 확정(markPaymentPaid)이
  //   «pending 구독 → active, 다른 active 를 밀어내고 Business.plan 을 그 플랜으로» 를 이미 한다. 새 분기 0.
  let targetPlan = (biz && biz.scheduled_plan && biz.scheduled_plan !== sub.plan_code) ? biz.scheduled_plan : sub.plan_code;
  // free 는 폐지 플랜 — 예약돼 있어도 청구를 만들지 않는다(기존 과금 종료 → 유예 → 강등 경로가 처리)
  if (targetPlan === 'free') return { payment: null, created: false, skipped: 'scheduled_free' };
  if (early && targetPlan !== sub.plan_code) return { payment: null, created: false, skipped: 'scheduled_change_deferred', targetPlan };
  if (early) {
    const bill = await require('./billingCurrency').resolveBilling(sub.business_id);
    if (!bill.methods || bill.methods.length === 0) return { payment: null, created: false, skipped: 'no_method' };
  }
  // Starter 로 내리기를 예약했는데 그사이 인원이 3명을 넘었다 — 예약을 지우고 지금 요금제로 갱신한다(대표에게 한 번 알림).
  //   이미 만든 Starter 청구서가 있으면 그대로 둔다(고객이 본 금액).
  const seats = require('./memberSeats');
  let seatsUsed;
  if (targetPlan === 'starter' && biz && biz.plan !== 'starter') {
    seatsUsed = await seats.seatsForInvoice({ plan_code: targetPlan }, biz);
    if (seatsUsed > seats.starterSeatLimit()) {
      const made = await Subscription.findOne({ where: { business_id: sub.business_id, status: 'pending', plan_code: 'starter' }, attributes: ['id'] });
      const billed = made && await Payment.findOne({ where: { subscription_id: made.id, status: 'pending' }, order: [['created_at', 'DESC']] });
      if (billed) return { payment: billed, created: false };
      if (sub.plan_code === 'starter') return { payment: null, created: false, skipped: 'over_limit' };
      await seats.cancelStarterSchedule(biz, { used: seatsUsed });
      targetPlan = sub.plan_code;
    }
  }
  if (seatsUsed === undefined) seatsUsed = await seats.seatsForInvoice({ plan_code: targetPlan }, biz);   // Pro → Basic 예약도 쓰는 자리로 다시 센다(D116)
  let targetSub = sub;
  if (targetPlan !== sub.plan_code) {
    const cur = sub.currency || 'KRW';
    // 멱등: 이미 예약 플랜의 pending 구독이 있으면 재사용
    targetSub = await Subscription.findOne({ where: { business_id: sub.business_id, status: 'pending', plan_code: targetPlan } })
      || await Subscription.create({
        business_id: sub.business_id, plan_code: targetPlan, cycle: sub.cycle, status: 'pending',
        price: getPlanPrice(targetPlan, sub.cycle, cur), currency: cur, bonus_months: 0, created_by: null,
      });
  }

  const existing = await Payment.findOne({
    where: { subscription_id: targetSub.id, status: 'pending' },
    order: [['created_at', 'DESC']],
  });
  if (existing) return { payment: existing, created: false };

  // 금액 = 플랜(구독에 박제된 price 우선, 없으면 플랜표) + Σ애드온(연간 ×12) — 내역은 line_items 에 박제(A-④)
  //   가입 설문 할인도 같이 판정한다(만들 때 = 동기화 때 — 첫 결제가 환불돼 다시 첫 결제가 되는 드문 경우, Fable 완료 검증 메모)
  const surveyOffer = await require('./signupSurvey').offerForInvoice(sub.business_id);
  const lines = buildRenewalLines(targetSub, biz, { surveyOffer, memberSeatsUsed: seatsUsed });
  const { roundMoney } = require('./money');
  const amount = roundMoney(lines.reduce((acc, l) => acc + Number(l.amount || 0), 0), targetSub.currency || 'KRW');
  if (!(lines[0] && lines[0].amount > 0) || amount <= 0) return { payment: null, created: false };

  const pay = await Payment.create({
    business_id: sub.business_id,
    subscription_id: targetSub.id,
    method: 'bank_transfer',
    status: 'pending',
    amount,
    currency: targetSub.currency || 'KRW',
    cycle: targetSub.cycle,
    line_items: lines,
    created_by: null, // 시스템(cron) 생성
    tax_invoice_status: 'none',
  });

  // 입금 안내 이메일 — owner 들에게 (검증된 수신자만). 실패해도 cron 진행.
  //   미리 청구(구독 active)면 «다음 기간» 안내, 기간이 끝난 뒤(past_due·grace)면 «기간 끝남» 안내 — 단계는 구독 상태로 유도(renewalEarly.stageOf).
  //   ★ 기다리지 않으면 같은 cron 의 연체 단계가 «안내 기록 없음» 으로 보고 한 통 더 보낸다 — 그래서 await(실패는 삼킨다).
  const renewalEarly = require('./renewalEarly');
  await renewalEarly.notifyRenewalStage({ sub, billSub: targetSub, pay, stage: renewalEarly.stageOf(sub) }).catch(() => null);
  return { payment: pay, created: true };
}

// 갱신 청구 입금 안내 메일 (createPendingSubscription 의 메일 로직 재사용)
//   renewal — { stage:'upcoming'|'last_day'|'overdue', periodEnd, dueAt } 이면 «다음 기간·기간 끝남» 문구(renewalEarly 가 넘긴다).
//   없으면 종전 문구(금액이 바뀌어 다시 안내할 때는 구독 상태로 단계를 유도한다 — pendingPlanSync).
async function notifyRenewalDue(sub, pay, renewal = null) {
  if (!renewal) {
    const re = require('./renewalEarly');
    const periodSub = sub.status === 'pending' ? await re.periodSubFor(sub) : sub;
    const stage = periodSub ? re.stageOf(periodSub) : 'first';
    if (stage !== 'first') renewal = re.renewalMailFields(periodSub, stage);
  }
  const plan = PLANS.PLANS?.[sub.plan_code] || PLANS[sub.plan_code];
  if (!plan) return;
  const biz = await Business.findByPk(sub.business_id, { attributes: ['name', 'brand_name'] });
  const owners = await BusinessMember.findAll({
    where: { business_id: sub.business_id, role: 'owner', removed_at: null },
    include: [{ model: User, as: 'user', attributes: ['email', 'name', 'email_verified_at', 'language'] }],
  });
  const wsName = biz?.brand_name || biz?.name || '';
  for (const m of owners) {
    // 자동(cron) 발송이므로 인증된 이메일에만 — 미인증/test 주소 반송 방지 ([[feedback_no_automail_unverified]])
    // 달러 갱신은 계좌 대신 «카드로 결제하기» 안내(메일 함수가 통화로 가른다).
    if (m.user?.email && m.user?.email_verified_at) {
      await sendBillingInstructionEmail({
        to: m.user.email,
        kind: 'plan',
        workspaceName: wsName,
        itemName: planNameFor(plan, m.user.language),
        lang: m.user.language,
        cycle: sub.cycle,
        amount: pay.amount,
        currency: pay.currency,
        paymentId: pay.id,
        businessId: sub.business_id,
        renewal,
      }).catch(() => null);
    }
  }
}

// ─── 면제 종료 사전 안내 (운영 #275) ───
// 면제에 종료일을 걸어두면 그날 이후 **아무 말 없이 청구가 재개**된다.
// 결제 요구가 갑자기 뜨는 것이 이번 사이클의 원래 신고였다 — 같은 일을 우리가 만들면 안 된다.
// D-7 에 한 번, 만료 당일에 한 번 알린다. 중복 발송은 notifications 조회로 막는다(멱등).
const EXEMPT_NOTICE_DAYS_BEFORE = 7;

async function notifyExemptExpiring() {
  const { Op } = require('sequelize');
  const { Notification, BusinessMember } = require('../models');
  const now = new Date();
  const soon = new Date(now.getTime() + EXEMPT_NOTICE_DAYS_BEFORE * 86400 * 1000);
  const stats = { warned: 0, expired_notified: 0 };

  const rows = await Business.findAll({
    where: {
      deleted_at: null,
      billing_exempt: true,
      billing_exempt_until: { [Op.ne]: null, [Op.lte]: soon },
    },
    attributes: ['id', 'name', 'brand_name', 'billing_exempt_until'],
  });

  for (const biz of rows) {
    const until = new Date(biz.billing_exempt_until);
    const past = until <= now;
    // ★ 멱등 키는 **실재하는 컬럼**으로 잡는다. Notification 에 `tag` 컬럼은 없다
    //   (entity_type/entity_id 가 실물). 없는 컬럼으로 조회하면 매 실행 throw 하고
    //   catch 에 삼켜져 "안내가 영영 안 가는" 상태가 된다 — 이 사이클에서 월간 보고서 cron 이
    //   정확히 그렇게 죽어 있었다. 같은 실수를 반복하지 않는다.
    // ★ 멱등 키에 **종료일**을 넣는다 (Fable 중요-2).
    //   business_id 만으로 잡으면 알림 행이 남아 있는 한 **일생 1회**다 —
    //   면제를 다시 걸거나 종료일을 연장하면 두 번째 사이클의 안내가 영영 안 나간다.
    //   같은 조용한 결손 계열이므로 종료일을 키에 포함해 사이클마다 새로 알린다.
    const untilKey = until.toISOString().slice(0, 10).replace(/-/g, '');   // YYYYMMDD
    const entityType = past ? 'exempt_expired' : 'exempt_expiring';
    try {
      const sent = await Notification.findOne({
        where: { business_id: biz.id, entity_type: entityType, entity_id: Number(untilKey) },
        attributes: ['id'],
      });
      if (sent) continue;
      if (await require('./payHoliday').restsUnlessUrgent(biz.id, biz.billing_exempt_until, now)) continue;   // 공휴일 — 내일 다시 본다

      const owners = await BusinessMember.findAll({
        where: { business_id: biz.id, role: 'owner', removed_at: null },
        attributes: ['user_id'],
      });
      const userIds = owners.map((o) => o.user_id).filter(Boolean);
      if (!userIds.length) continue;

      const dateTxt = until.toISOString().slice(0, 10);
      const { notifyMany } = require('../routes/notifications'); const { tr, CTA } = require('./notifyCopy');
      await notifyMany({
        userIds,
        businessId: biz.id,
        eventKind: 'subscription',
        title: past ? tr('무료 이용 기간이 끝났습니다', 'Your free access has ended') : tr(`무료 이용이 ${dateTxt} 에 종료됩니다`, `Your free access ends on ${dateTxt}`),
        body: past
          ? tr('결제 면제 기간이 종료되어 다음 결제 주기부터 정상 요금제로 청구됩니다.', 'Your payment exemption has ended. The regular plan price applies from the next billing cycle.')
          : tr('종료일 이후에는 정상 요금제로 청구됩니다. 결제 정보를 미리 확인해 주세요.', 'After that date the regular plan price applies. Please check your billing details.'),
        link: '/business/settings/plan',
        ctaLabel: CTA.subscription,
        workspaceName: biz.brand_name || biz.name || null,
        entityType,
        entityId: Number(untilKey),
      });
      if (past) stats.expired_notified += 1; else stats.warned += 1;
    } catch (e) {
      console.warn('[exempt-notice]', biz.id, e.message);
    }
  }
  return stats;
}

// ─── 4. cron — 4단계 (active → past_due → grace → demoted) ───
async function runDailyBillingCron() {
  // 지운 워크스페이스(유예 중)는 건너뛴다 — 입금 안내 메일·강등을 만들지 않는다(WORKSPACE_DELETION ⑦). 복구하면 다음 날 날짜로 따라잡는다.
  const { filterAliveRows: filterAlive } = require('./workspaceAlive');
  const now = new Date();
  const stats = {
    active_to_past_due: 0, past_due_to_grace: 0, grace_to_demoted: 0, renewal_payments_created: 0,
    // 면제 관측성 (운영 #275) — 로그로 "면제가 실제로 돌았는가" 를 확인할 수 있어야 한다.
    exempt_skipped: 0, exempt_restored: 0,
  };

  // 0) 기간 끝 N일 전(월간 7 · 연간 14) 갱신 미리 청구 + D-1 안내 — services/renewalEarly (2026-12-17 Fable 판정 A).
  //    ★ 이 호출이 없으면 모듈이 아무리 건강해도 돌지 않는다(배선 누락 — 면제 안내 때와 같은 계열).
  try { await require('./renewalEarly').runEarlyStep(now, stats); } catch (e) { console.warn('[billing cron renewal-early]', e.message); }

  // 1) active 중 current_period_end 지나간 것 → past_due
  const expiringActive = await filterAlive(await Subscription.findAll({
    where: {
      status: 'active',
      current_period_end: { [Op.lt]: now },
    },
  }));
  for (const s of expiringActive) {
    // 면제 워크스페이스는 만료 전이 대신 무료 연장 — 안 하면 매일 만료 판정에 걸린다.
    if (await isBillingExempt(s.business_id)) {
      const { restored } = await restoreExemptSubscription(s.business_id);
      stats.exempt_skipped += 1;
      if (restored) stats.exempt_restored += 1;
      continue;
    }
    await s.update({
      status: 'past_due',
      past_due_at: now,
    });
    stats.active_to_past_due += 1;
  }

  // 2) past_due → grace (즉시 grace 진입, grace_ends_at = past_due_at + GRACE_DAYS)
  const stalePastDue = await filterAlive(await Subscription.findAll({
    where: { status: 'past_due' },
  }));
  for (const s of stalePastDue) {
    // 면제면 grace 로 떨어뜨리지 않고 정상 복원 — 면제를 켠 순간 화면이 정상으로 돌아온다.
    if (await isBillingExempt(s.business_id)) {
      const { restored } = await restoreExemptSubscription(s.business_id);
      stats.exempt_skipped += 1;
      if (restored) stats.exempt_restored += 1;
      continue;
    }
    const startedAt = s.past_due_at || now;
    const endsAt = new Date(startedAt.getTime() + GRACE_DAYS * 86400 * 1000);
    await s.update({
      status: 'grace',
      grace_started_at: startedAt,
      grace_ends_at: endsAt,
    });
    // Business.subscription_status 동기화 + plan 엔진 캐시 무효화
    await Business.update(
      { subscription_status: 'past_due', grace_ends_at: endsAt },
      { where: { id: s.business_id } }
    );
    try { require('./plan').invalidateBusinessCache(s.business_id); } catch { /* noop */ }
    stats.past_due_to_grace += 1;
    // 결제 기한 지남 카카오톡·WhatsApp 안내(대표가 번호를 연결했을 때만 · 밤이면 아침 9시) — v3 A-2a. 실패해도 청구 흐름은 그대로
    try { await require('./messenger/account').queuePayOverdue(s, endsAt, now); } catch (e) { console.warn('[billing cron messenger]', e.message); }
    // 미리 만든 갱신 청구가 있으면 4단계가 새로 안 만들어 연체 안내가 0통이 된다 — 여기서 1회(멱등, renewalEarly).
    try { await require('./renewalEarly').notifyOverdueIfBilled(s, now); } catch (e) { console.warn('[billing cron overdue-notice]', e.message); }
  }

  // 3) grace 만료 → demoted (Free 강등)
  const expiredGrace = await filterAlive(await Subscription.findAll({
    where: {
      status: 'grace',
      grace_ends_at: { [Op.lt]: now },
    },
  }));
  for (const s of expiredGrace) {
    // 면제 워크스페이스는 절대 강등하지 않는다 (운영 #275 — biz 2 가 이미 강등당한 사례).
    if (await isBillingExempt(s.business_id)) {
      const { restored } = await restoreExemptSubscription(s.business_id);
      stats.exempt_skipped += 1;
      if (restored) stats.exempt_restored += 1;
      continue;
    }
    await downgradeToFree({ businessId: s.business_id, reason: 'expire' });
    stats.grace_to_demoted += 1;
  }

  // 4) 갱신 청구 백필 — 아직 강등 안 된 past_due/grace 구독 중 pending 결제가 없는 건에 갱신 청구 생성.
  //    이번 run 에서 막 전이된 건 + 배포 이전부터 grace 였던 레거시 건 모두 멱등 커버.
  const overdueSubs = await filterAlive(await Subscription.findAll({
    where: { status: { [Op.in]: ['past_due', 'grace'] } },
  }));
  for (const s of overdueSubs) {
    const { created } = await ensureRenewalPayment(s);
    if (created) stats.renewal_payments_created += 1;
  }

  // 5) 면제 종료 사전·당일 안내 — 종료일 이후 아무 말 없이 청구가 재개되는 것을 막는다.
  //    ★ 이 호출이 없으면 함수가 아무리 건강해도 **영영 돌지 않는다**(Fable 치명: 배선 누락).
  try {
    const notice = await notifyExemptExpiring();
    stats.exempt_expiring_warned = notice.warned;
    stats.exempt_expired_notified = notice.expired_notified;
  } catch (e) { console.warn('[billing cron exempt-notice]', e.message); }

  return stats;
}

// ─── 5. 영수증 PDF (Puppeteer 재사용) ───
// 영수증 문구 ko/en — 언어 = 내려받는 사람(users.language). 2026-12-08 해외 USD 결제(§3).
const RECEIPT_TEXT = {
  ko: { title: '영수증 / Receipt', no: '영수번호', paidAt: '결제일', plan: '플랜', addon: '애드온', topup: '충전', discount: '할인', other: '기타',
    referral: '추천 할인', survey: '가입 설문 할인', credit: '알림 크레딧', creditName: (n) => `메신저 알림 크레딧 ${n}`, period: '이용 기간', amount: '결제 금액', method: '결제 방식', payer: '입금자명', months: (m) => ` × ${m}개월`,
    cycle: { monthly: '월간', yearly: '연간', once: '1회' }, methods: { bank_transfer: '계좌이체', stripe: '카드', card: '카드' },
    issuer: '발행자 정보', legal: '상호', taxId: '사업자등록번호', rep: '대표자', addr: '주소' },
  en: { title: 'Receipt', no: 'Receipt no.', paidAt: 'Paid on', plan: 'Plan', addon: 'Add-on', topup: 'Top-up', discount: 'Discount', other: 'Other',
    referral: 'Referral discount', survey: 'Signup survey discount', credit: 'Alert credits', creditName: (n) => `Messenger alert credits ${n}`, period: 'Service period', amount: 'Amount paid', method: 'Payment method', payer: 'Payer', months: (m) => ` × ${m} months`,
    cycle: { monthly: 'monthly', yearly: 'yearly', once: 'one-time' }, methods: { bank_transfer: 'Bank transfer', stripe: 'Card', card: 'Card' },
    issuer: 'Issuer', legal: 'Company', taxId: 'Business registration no.', rep: 'Representative', addr: 'Address' },
};

async function buildReceiptPdf(paymentId, { lang } = {}) {
  const L = /^en\b/i.test(String(lang || '')) ? 'en' : 'ko'; const T = RECEIPT_TEXT[L];
  const { formatMoney } = require('./money');
  const pay = await Payment.findByPk(paymentId, {
    include: [{ model: Subscription }],
  });
  if (!pay) throw new Error('payment_not_found');
  const biz = await Business.findByPk(pay.business_id, {
    attributes: ['name', 'brand_name', 'legal_name', 'tax_id', 'representative', 'address', 'bank_name'],
  });
  const plan = PLANS.PLANS?.[pay.Subscription?.plan_code] || {};
  const planLabel = planNameFor(plan, L) || pay.Subscription?.plan_code || '';
  const cycleLabel = T.cycle[pay.cycle] || T.cycle.yearly;
  const amount = formatMoney(pay.amount, pay.currency, L);
  const periodStart = pay.period_start ? new Date(pay.period_start).toISOString().slice(0, 10) : '—';
  const periodEnd = pay.period_end ? new Date(pay.period_end).toISOString().slice(0, 10) : '—';
  const paidAt = pay.paid_at ? new Date(pay.paid_at).toISOString().slice(0, 10) : '—';
  // 금액 내역(A-④) — line_items 가 있으면 줄마다 한 행(플랜 / 애드온 라벨 × 수량), 없으면 종전 한 줄
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const money = (n) => formatMoney(n || 0, pay.currency, L);
  // 줄 라벨은 결제 때 한국어로 박제된다 — 영어 영수증은 코드로 이름을 다시 찾는다(없으면 박제값).
  const lineLabel = (l) => {
    if (L !== 'en') return l.label;
    if (l.kind === 'plan') return planNameFor(PLANS.PLANS?.[l.code] || PLANS[l.code], 'en') || l.label;
    if (l.kind === 'addon') { const a = PLANS.getAddon(l.code); return (a && a.name_en) || l.label; }   // 옛 묶음(cue_1000) 줄도 이름을 찾는다
    if (l.kind === 'topup') { const a = PLANS.getTopup(l.code); return (a && a.name_en) || l.label; }
    if (l.kind === 'referral_discount') return `${T.referral}${l.pct ? ` ${l.pct}%` : ''}`;
    if (l.kind === 'survey_discount') return `${T.survey}${l.pct ? ` ${l.pct}%` : ''}`;
    if (l.kind === 'admin_discount') return `${T.discount}${l.pct ? ` ${l.pct}%` : ''}`;
    if (l.kind === 'credit') return T.creditName(Number(l.credits) || 0);
    return l.label;
  };
  const lineItems = Array.isArray(pay.line_items) ? pay.line_items : null;
  // 줄 종류마다 칸 이름 — 모르는 kind 를 «플랜» 으로 떨어뜨리지 않는다(추천 할인 줄이 «플랜» 으로 찍혔다 · Fable 완료 검증 B2)
  const lineRows = lineItems && lineItems.length ? lineItems.map((l) => {
    if (l.kind === 'addon') return `<tr><th>${T.addon}</th><td>${esc(lineLabel(l))} × ${Number(l.quantity || 1)}${Number(l.months) > 1 ? T.months(Number(l.months)) : ''} — ${money(l.amount)}</td></tr>`;
    if (l.kind === 'topup') return `<tr><th>${T.topup}</th><td>${esc(lineLabel(l))} × ${Number(l.quantity || 1)} — ${money(l.amount)}</td></tr>`;
    if (l.kind === 'referral_discount') return `<tr><th>${T.discount}</th><td>${esc(lineLabel(l) || T.referral)} — ${money(l.amount)}</td></tr>`;
    if (l.kind === 'survey_discount') return `<tr><th>${T.discount}</th><td>${esc(lineLabel(l) || T.survey)} — ${money(l.amount)}</td></tr>`;
    if (l.kind === 'admin_discount') return `<tr><th>${T.discount}</th><td>${l.pct ? `${Number(l.pct)}% — ` : ''}${money(l.amount)}</td></tr>`;
    if (l.kind === 'credit') return `<tr><th>${T.credit}</th><td>${esc(lineLabel(l))} — ${money(l.amount)}</td></tr>`;
    if (l.kind === 'plan') return `<tr><th>${T.plan}</th><td>${esc(lineLabel(l) || planLabel)} (${cycleLabel}) — ${money(l.amount)}</td></tr>`;
    return `<tr><th>${T.other}</th><td>${esc(lineLabel(l) || l.kind)} — ${money(l.amount)}</td></tr>`;
  }).join('') : '';

  const html = `<!doctype html><html lang="${L}"><head><meta charset="utf-8"><style>
    /* ★ 2026-08-27 글꼴 통일(고딕) — 옛 값은 'Malgun Gothic' 단독이었다. 그것은 윈도우 전용이라
       이 PDF 를 렌더하는 리눅스 서버에 없고, 우연한 sans-serif 폴백으로만 고딕이 나오고 있었다.
       청구서 PDF(pdfTemplates.js)와 같은 스택 + 실제 설치명('Noto Sans CJK KR')을 명시한다. */
    body { font-family: 'Noto Sans CJK KR', 'Noto Sans KR', 'Pretendard', -apple-system, sans-serif; padding: 40px; color: #0F172A; }
    h1 { font-size: 24px; margin: 0 0 8px; }
    .sub { color: #64748B; font-size: 12px; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { border: 1px solid #E2E8F0; padding: 10px 12px; text-align: left; font-size: 12px; }
    th { background: #F8FAFC; font-weight: 700; width: 30%; }
    .amount { font-size: 20px; font-weight: 700; color: #0D9488; }
  </style></head><body>
    <h1>${T.title}</h1>
    <div class="sub">PlanQ — ${esc(biz?.brand_name || biz?.name || '')}</div>
    <table>
      <tr><th>${T.no}</th><td>R-${pay.id}-${new Date(pay.paid_at || pay.created_at).getFullYear()}</td></tr>
      <tr><th>${T.paidAt}</th><td>${paidAt}</td></tr>
      ${lineRows || `<tr><th>${T.plan}</th><td>${esc(planLabel)} (${cycleLabel})</td></tr>`}
      ${pay.kind === 'credit' ? '' : `<tr><th>${T.period}</th><td>${periodStart} ~ ${periodEnd}</td></tr>`}
      <tr><th>${T.amount}</th><td class="amount">${amount}</td></tr>
      <tr><th>${T.method}</th><td>${esc(T.methods[pay.method] || pay.method)}</td></tr>
      ${pay.payer_name ? `<tr><th>${T.payer}</th><td>${esc(pay.payer_name)}</td></tr>` : ''}
    </table>
    ${biz?.legal_name || biz?.tax_id ? `
    <h2 style="margin-top:32px;font-size:14px;">${T.issuer}</h2>
    <table>
      ${biz.legal_name ? `<tr><th>${T.legal}</th><td>${esc(biz.legal_name)}</td></tr>` : ''}
      ${biz.tax_id ? `<tr><th>${T.taxId}</th><td>${esc(biz.tax_id)}</td></tr>` : ''}
      ${biz.representative ? `<tr><th>${T.rep}</th><td>${esc(biz.representative)}</td></tr>` : ''}
      ${biz.address ? `<tr><th>${T.addr}</th><td>${esc(biz.address)}</td></tr>` : ''}
    </table>` : ''}
  </body></html>`;

  const { renderPdfFromHtml } = require('./pdfService');
  return renderPdfFromHtml(html);
}

// ─── 6. 현재 구독 조회 ───
async function getCurrentSubscription(businessId) {
  // ★결제완료(active/grace/past_due)를 미결제 pending 보다 우선 반환.
  //   안 그러면 결제한 상태에서 새 체크아웃(pending)을 열면 화면이 '미결제/프리'로 보인다(운영 워프로랩 실사고).
  return await Subscription.findOne({
    where: {
      business_id: businessId,
      status: { [Op.in]: ['pending', 'active', 'past_due', 'grace'] },
    },
    order: [
      [sequelize.literal(`FIELD(status, 'active', 'grace', 'past_due', 'pending')`), 'ASC'],
      ['created_at', 'DESC'],
    ],
  });
}

module.exports = {
  trialPeriodAddonPayments,
  findPendingAddonPayments,
  closeOrphanAddonPending,
  replacePendingCheckout,
  createPendingSubscription,
  computePeriodEnd,
  isFirstPlanPayment,
  trialRefundability,
  refundCancelsSubscription,
  isUnstartedRenewal,
  rollbackUnstartedRenewalInTx,
  countLaterPaid,
  cancelToFreeInTx,
  closeDeadPendingPayments,
  loadTrialRefundContext,
  trialRefundStatus,
  markPaymentPaid,
  downgradeToFree,
  runDailyBillingCron,
  ensureRenewalPayment,
  notifyRenewalDue,
  buildReceiptPdf,
  getCurrentSubscription,
  getPlanPrice,
  // FIX_0AB 0-A — 확정 가능성·미리보기·내역 (한 함수씩)
  LIVE_SUB,
  subscriptionConfirmability,
  findPayablePending,
  closeDeadPendingPayments,
  resolvePeriodStart,
  previewPeriod,
  buildRenewalLines,
  recurringChargeFor,
  nextInvoiceAt,
  // 결제 면제 (운영 #275) — 판정/복원 단일 착지점
  isBillingExempt,
  restoreExemptSubscription,
  notifyExemptExpiring,
};
