// 플랜 API — 현재 플랜 조회 + 카탈로그 + 변경 + 체험 시작 + 예약 다운그레이드 + 이력
const express = require('express');
const router = express.Router();
const { BusinessPlanHistory, User, Business } = require('../models');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const planEngine = require('../services/plan');
const { PLANS, PLAN_ORDER, ADDONS, toPublicJson, planAtLeast, getAddon, listAddonsForPlan,
  bonusMonthsForTrialOption, trialDaysFor, CUE_ACTION_WEIGHTS } = require('../config/plans');
const { sequelize } = require('../config/database');
const { isWorkspaceAdminReq } = require('../middleware/access_scope');
const { adminCheckoutDenial } = require('../services/adminCheckoutGuard');

// ─── 결제 면제 워크스페이스 진입 차단 (운영 #275) ───
// 진짜 게이트는 서비스(createPendingSubscription / requestAddon)에 있다 — cron 도 지나가야 하므로.
// 여기 라우트 가드는 사용자에게 500 대신 명확한 400 을 주기 위한 앞단이다.
// 판정은 plan 엔진 단일 착지점을 재사용한다(자체 판정 금지).
async function blockIfExempt(businessId, res) {
  const { exempt } = await planEngine.getBusinessPlan(businessId);
  if (exempt) { errorResponse(res, 'billing_exempt', 400); return true; }
  return false;
}

// ─── 카탈로그 (공개) ───
router.get('/catalog', authenticateToken, async (req, res, next) => {
  try {
    const catalog = PLAN_ORDER.map(code => toPublicJson(code));
    successResponse(res, catalog);
  } catch (error) { next(error); }
});

// ─── Cue 횟수(기능별 무게) — 화면의 «Cue N회» 는 전부 이 응답을 읽는다(숫자를 화면·문구에 적지 않는다 · CUE_UNIFY_DESIGN 5-4) ───
//   표에 없는 기능 = default(1). 기록(recordUsage)·사전 검사(plan.can)와 같은 표.
router.get('/cue-weights', authenticateToken, (req, res) => {
  successResponse(res, { weights: CUE_ACTION_WEIGHTS, default: 1 });
});

// ─── PlanQ SaaS 결제 계좌 (자체결제 P-2) ───
// emailService.getPlanqBankInfo() 단일 헬퍼 경유. platform_settings 우선 + .env fallback
// + placeholder 가드 ('<예: ...>' 같은 example 복사 사고 차단).
router.get('/bank-info', authenticateToken, async (req, res, next) => {
  try {
    const { getPlanqBankInfo } = require('../services/emailService');
    const { isStripeEnabled } = require('../services/stripeService');
    const bank = await getPlanqBankInfo();
    // 카드 결제(Stripe) 활성 여부 — "설정하면 켜짐". 프론트 CheckoutModal 이 카드 버튼 노출 판단에 사용.
    const stripe_enabled = await isStripeEnabled('platform');
    if (!bank.configured) return successResponse(res, stripe_enabled ? { stripe_enabled } : null);
    return successResponse(res, {
      name: bank.name, account: bank.account, holder: bank.holder,
      name_en: bank.name_en, holder_en: bank.holder_en, swift: bank.swift,
      stripe_enabled,
    });
  } catch (error) { next(error); }
});

// ─── 비즈니스 현재 플랜 + 사용량 + 이력 요약 ───
router.get('/:businessId/status', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const { Op } = require('sequelize');
    // P-2: 활성 Subscription + pending Payment 조회 (자체 결제 흐름)
    const SubscriptionModel = require('../models').Subscription;
    const PaymentModel = require('../models').Payment;

    const [{ plan, biz, active, inTrial, inGrace, trialEndsAt, graceEndsAt, exempt, exemptKind, exemptUntil }, usage, historyRows, subscription, payable, recentPayments] = await Promise.all([
      planEngine.getBusinessPlan(businessId),
      planEngine.getUsage(businessId),
      BusinessPlanHistory.findAll({
        where: { business_id: businessId },
        include: [{ model: User, as: 'changer', attributes: ['id', 'name'] }],
        order: [['created_at', 'DESC']],
        limit: 10
      }),
      // ★결제완료(active/grace/past_due) 우선 — 미결제 pending 이 최신이어도 결제분을 현재 구독으로.
      //   plan status 는 플랜 화면(PlanSettings)의 실제 데이터 소스라, billing.getCurrentSubscription 과 정렬 일치 필수
      //   (안 그러면 결제 후 새 체크아웃만 열어도 '미결제/프리' 사고 재현 — Fable 게이트).
      SubscriptionModel.findOne({
        where: { business_id: businessId, status: { [Op.in]: ['pending', 'active', 'past_due', 'grace'] } },
        order: [
          [SubscriptionModel.sequelize.literal(`FIELD(status, 'active', 'grace', 'past_due', 'pending')`), 'ASC'],
          ['created_at', 'DESC'],
        ],
      }),
      // 화면에 «결제하세요» 로 띄울 pending — 확정될 수 있는 플랜 결제만(애드온 제외·죽은 구독 제외).
      //   판정은 markPaymentPaid 와 같은 함수(billing.subscriptionConfirmability) — FIX_0AB A-②.
      billing.findPayablePending(businessId),
      PaymentModel.findAll({
        where: { business_id: businessId, status: { [Op.in]: ['paid', 'refunded'] } },
        order: [['paid_at', 'DESC']],
        limit: 5,
      }),
    ]);

    const pendingPayment = payable ? payable.payment : null;
    // 결제 통화·수단(체크아웃과 같은 함수) — 아래 billing 칸과 «체험 중 정기 요금» 통화가 같은 값을 쓴다.
    const billingInfo = await require('../services/billingCurrency').resolveBilling(businessId);
    successResponse(res, {
      plan: toPublicJson(plan.code),
      active,
      in_trial: !!inTrial,
      in_grace: !!inGrace,
      trial_ends_at: trialEndsAt || null,
      grace_ends_at: graceEndsAt || null,
      plan_expires_at: biz ? biz.plan_expires_at : null,
      scheduled_plan: biz ? biz.scheduled_plan : null,
      subscription_status: biz ? biz.subscription_status : null,
      // ─── 결제 면제 (운영 #275) ───
      // 프론트(배너·PlanSettings·쿼터 다이얼로그)는 이 필드만 보고 결제 유도 UI 를 접는다.
      // 컴포넌트가 plan/status 조합으로 자체 판정하지 말 것 — 술어가 갈라진다.
      exempt: !!exempt,
      exempt_kind: exemptKind || null,
      exempt_until: exemptUntil || null,
      // P-2 자체 결제 정보
      subscription: subscription ? {
        id: subscription.id,
        plan_code: subscription.plan_code,
        cycle: subscription.cycle,
        status: subscription.status,
        current_period_end: subscription.current_period_end,
        next_billing_at: subscription.next_billing_at,
        grace_ends_at: subscription.grace_ends_at,
      } : null,
      // 면제 워크스페이스에는 미결제 안내를 노출하지 않는다 — 면제를 켜기 전에 남아 있던
      // 잔여 pending 이 화면에 "결제하세요" 로 계속 뜨는 것을 막는다 (백필이 취소하기 전에도).
      pending_payment: (pendingPayment && !exempt) ? {
        id: pendingPayment.id,
        subscription_id: pendingPayment.subscription_id,
        method: pendingPayment.method,
        amount: pendingPayment.amount,
        currency: pendingPayment.currency,
        cycle: pendingPayment.cycle,
        created_at: pendingPayment.created_at,
        // 고객이 입금 통보를 누른 시각 (있으면 "입금 확인 대기중")
        notify_paid_at: pendingPayment.notify_paid_at,
        line_items: pendingPayment.line_items || null,   // 플랜 + 애드온 줄(카드가 «왜 이 금액인가» 를 보인다)
        // 확정 시 기간 — 확정과 같은 함수(billing.previewPeriod)로 계산한 값(A-⑤)
        period_end_preview: payable && payable.preview ? payable.preview.period_end : null,
        trial_days_carried: payable && payable.preview ? payable.preview.trial_days_carried : 0, stage: (payable && payable.stage) || 'first', due_at: (payable && payable.due_at) || null,   // 갱신 미리 청구(renewalEarly)
      } : null,
      // 따로 발행된 애드온 청구(일할·별도) 중 아직 안 낸 것 — 화면이 입금 안내·«입금했어요» 를 보인다(2026-11-29 Fable 설계 4).
      //   관리자 미결제 목록과 같은 술어(billing.findPendingAddonPayments). 면제 워크스페이스는 비운다(pending_payment 와 같은 규칙).
      pending_addon_payments: exempt ? [] : (await billing.findPendingAddonPayments(businessId)).map((p) => ({
        id: p.id, addon_code: p.addon_code, addon_quantity: p.addon_quantity,
        amount: p.amount, currency: p.currency, period_start: p.period_start, period_end: p.period_end,
        created_at: p.created_at, notify_paid_at: p.notify_paid_at, kind: p.kind,
      })),
      // 지금 플랜의 정기 요금 = 플랜 + 현재 애드온 — 미결제 청구와 같은 내역 함수(billing.buildRenewalLines).
      //   플랜 카드가 «39,000원» 만 보이면 멤버 추가로 낸 돈이 화면 어디에도 없다(Irene 2026-11-16 지메이트).
      recurring_charge: (() => {
        if (!plan || plan.code === 'free' || plan.code === 'enterprise' || exempt) return null;
        const sub = (subscription && subscription.plan_code === plan.code)
          ? subscription
          : { plan_code: plan.code, cycle: 'monthly', currency: billingInfo.currency || 'KRW', price: null };   // 구독 전(체험) = 결제할 통화 — 해외 워크스페이스에 ₩ 가 뜨던 것(2026-12-09)
        const lines = billing.buildRenewalLines(sub, biz);
        const amount = lines.reduce((acc, l) => acc + Number(l.amount || 0), 0);
        return { cycle: sub.cycle, currency: sub.currency || 'KRW', amount, line_items: lines };
      })(),
      recent_payments: recentPayments.map(p => ({
        id: p.id, subscription_id: p.subscription_id, kind: p.kind,
        amount: p.amount, currency: p.currency, cycle: p.cycle,
        status: p.status, paid_at: p.paid_at,
        period_start: p.period_start, period_end: p.period_end,
        payer_name: p.payer_name, method: p.method,
        line_items: p.line_items || null,   // 금액 내역(플랜 + 애드온, A-④) — 이력 행이 «왜 이 금액인가» 를 말한다
        refund_requested_at: p.refund_requested_at || null,   // 환불 요청 중 — 행에 «요청됨 · 요청 취소» (routes/plan_refund)
      })),
      usage,
      // 월 몫(Cue·Q note)이 다시 채워지는 시각 — 집계 열쇠가 서버 달력 월(services/plan getCueActionsThisMonth 의 year_month)이라 같은 달력으로 낸다.
      //   한도 창의 «다음 달 1일에 다시 채워져요» 는 이 값만 읽는다(Fable 2026-12-15 §5-18).
      usage_resets_at: (() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + 1, 1).toISOString(); })(),
      // 실제로 적용되는 한도(add-on 합산 + 체험 중 비용 캡) — 사용량 막대·경고는 이것을 읽는다.
      //   plan.limits 는 «그 플랜의 정가 한도» 라 체험 중 Cue·녹음 캡(TRIAL_COST_CAPS)을 모른다.
      effective_limits: Object.fromEntries(Object.entries(await planEngine.getEffectiveLimits(businessId))
        .map(([k, v]) => [k, v === Infinity ? null : v])),
      // 체험 중 결제 없이 플랜을 바꿀 수 있는가 — 판정은 planEngine.canSwitchTrialPlan 한 곳(라우트와 같은 함수).
      trial_plan_switch: await planEngine.canSwitchTrialPlan(businessId),
      // 무료에서 «30일 팀 체험» 을 시작할 수 있는가 — 판정은 planEngine.teamTrialAvailability 한 곳(POST trial-plan 과 같은 함수).
      team_trial: { ...(await planEngine.teamTrialAvailability(businessId)), days: trialDaysFor('basic') },
      // 「지금 결제하면 1개월 추가」를 띄울 수 있는가 — 판정은 서버(billing.isFirstPlanPayment) 한 곳.
      //   화면이 결제 이력을 보고 스스로 판정하면 서버 자격 규칙과 갈라진다.
      // 체험 중 결제 «해지하고 환불 요청» — 자격은 billing.trialRefundability 한 함수(docs/TRIAL_REFUND_DESIGN.md §1).
      trial_refund: await billing.trialRefundStatus(businessId),
      // 화상 업무설계·사용안내 신청 카드 — 판정은 접수(POST /api/inquiries)와 같은 함수(services/onboardingCall.availability).
      onboarding_call: await (async () => {
        const av = await require('../services/onboardingCall').availability(businessId, req.user.id);
        return { available: av.available, requested_at: av.requested_at };
      })(),
      // 결제 통화·수단 — 판정은 services/billingCurrency.resolveBilling 한 곳(체크아웃과 같은 함수). 화면은 이것만 본다.
      billing: billingInfo,
      prepay_bonus: {
        available: await billing.isFirstPlanPayment(businessId),
        months: bonusMonthsForTrialOption('prepay_1m_bonus'),
        option: 'prepay_1m_bonus',
      },
      history: historyRows.map(h => ({
        id: h.id,
        from_plan: h.from_plan,
        to_plan: h.to_plan,
        reason: h.reason,
        changed_by: h.changer ? h.changer.name : null,
        note: h.note,
        effective_at: h.effective_at,
      }))
    });
  } catch (error) { next(error); }
});

// ─── Q Note 업로드 전 토큰 예상 (사이클 N+20) ───
// 파일 size 기반 분 수 추정 + 현재 한도 잔여 표시 → 사용자가 업로드 전 확인.
// 정확도는 ±50% — 추정용이지 정밀 산출 아님. 분 단위 보수적 (1MB ≈ 1분).
router.post('/:businessId/qnote/estimate', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const fileSizeBytes = Number(req.body?.file_size_bytes);
    if (!fileSizeBytes || fileSizeBytes <= 0) {
      return errorResponse(res, 'file_size_bytes required', 400);
    }
    // 보수적 추정: 평균 STT 음성/영상 1MB ≈ 1분. 최소 1분.
    const estimatedMinutes = Math.max(1, Math.ceil(fileSizeBytes / (1024 * 1024)));

    const [{ plan }, usage] = await Promise.all([
      planEngine.getBusinessPlan(businessId),
      planEngine.getUsage(businessId),
    ]);
    const limits = planEngine.getEffectiveLimits ? await planEngine.getEffectiveLimits(businessId) : null;
    const limitMinutes = limits?.qnote_minutes_monthly ?? plan.limits?.qnote_minutes_monthly ?? null;
    const currentMinutes = Number(usage.qnote_minutes_this_month || 0);
    const remainingMinutes = limitMinutes != null ? Math.max(0, limitMinutes - currentMinutes) : null;
    const willExceed = limitMinutes != null ? (currentMinutes + estimatedMinutes > limitMinutes) : false;

    return successResponse(res, {
      estimated_minutes: estimatedMinutes,
      current_minutes: currentMinutes,
      limit_minutes: limitMinutes,
      remaining_minutes: remainingMinutes,
      will_exceed: willExceed,
      file_size_bytes: fileSizeBytes,
    });
  } catch (e) { next(e); }
});

// 체험 플랜 고르기·바꾸기 — 처리기는 routes/plan_trial.js (무료 → 체험 · 무료 → 30일 팀 체험 · 체험 중 전환)
const { trialPlanHandler } = require('./plan_trial');
router.post('/:businessId/trial-plan', authenticateToken, checkBusinessAccess, trialPlanHandler);
// 옛 이름 — 이미 떠 있는 옛 화면이 부르는 경로. 같은 처리기를 쓴다(따로 두면 갈라진다).
router.post('/:businessId/start-trial', authenticateToken, checkBusinessAccess, trialPlanHandler);

// ─── 플랜 변경 (결제 완료 후 — 현재는 Owner 또는 Admin 만) ───
// 결제 시스템 연동 전 임시. 실제 production 은 결제 콜백에서만 호출.
router.post('/:businessId/change', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (req.businessRole !== 'owner' && req.user.platform_role !== 'platform_admin') {
      return errorResponse(res, 'owner_only', 403);
    }
    const businessId = Number(req.params.businessId);
    const { to_plan, billing_cycle = 'monthly' } = req.body || {};
    if (!to_plan || !PLANS[to_plan]) return errorResponse(res, 'invalid_plan', 400);
    if (!['monthly', 'yearly'].includes(billing_cycle)) return errorResponse(res, 'invalid_billing_cycle', 400);

    const { biz, plan: currentPlan } = await planEngine.getBusinessPlan(businessId);
    if (!biz) return errorResponse(res, 'business_not_found', 404);

    const isUpgrade = planAtLeast(to_plan, currentPlan.code) && to_plan !== currentPlan.code;
    const isDowngrade = !isUpgrade && to_plan !== currentPlan.code;

    if (isDowngrade) {
      // 내릴 플랜에서 살 수 없는 추가 구매를 가지고 있으면 예약하지 않는다(예: 멤버 추가를 들고 Starter 로) — 먼저 그 추가 구매를 정리해야 한다.
      //   유료 기간에 낸 돈이 걸려 있어 자동으로 비우지 않는다(2026-11-29 — 운영 해당 0곳).
      const blocked = require('../config/plans').unavailableAddonFields(biz, to_plan);
      if (blocked.length) return res.status(409).json({ success: false, message: 'addon_not_available_on_target', data: { fields: blocked } });
      // 다운그레이드는 결제주기 말 적용 예약 · 기준일 — 워크스페이스 만료일 → 활성 구독의 기간 끝 → +30일 (FIX_0AB A-③)
      // 미리 만든 같은 플랜 갱신 청구는 닫는다(입금 통보·카드 결제 중이면 409 — renewalEarly, Fable 12-17)
      const closeR = await require('../services/renewalEarly').closeEarlyRenewalForSchedule(businessId).catch((e) => e); if (closeR instanceof Error) return errorResponse(res, closeR.code || 'renewal_payment_in_progress', 409);
      const curSub = biz.plan_expires_at ? null : await billing.getCurrentSubscription(businessId);
      const scheduledAt = biz.plan_expires_at
        || (curSub && curSub.current_period_end ? new Date(curSub.current_period_end) : null)
        || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      biz.scheduled_plan = to_plan;
      biz.plan_expires_at = scheduledAt;
      await biz.save();
      planEngine.invalidateBusinessCache(businessId);
      // 사이클 N+51 — audit. 다운그레이드 예약
      require('../services/auditService').logAudit(req, {
        action: 'plan.downgrade_schedule',
        targetType: 'business',
        targetId: businessId,
        businessId,
        oldValue: { plan: currentPlan.code },
        newValue: { scheduled_plan: to_plan, effective_at: scheduledAt },
      });
      return successResponse(res, {
        scheduled: true,
        scheduled_plan: to_plan,
        effective_at: scheduledAt,
      }, `${scheduledAt.toISOString().slice(0, 10)} 에 ${to_plan} 로 전환 예약됨`);
    }

    // ★ 업그레이드를 여기서 즉시 적용하면 안 된다 (Fable 게이트 경고 1 — 실증됨).
    //   "결제 완료 가정" 이라고 적혀 있었지만 이 라우트는 결제를 확인하지 않는다 → owner 가 API 를
    //   직접 호출하면 돈 한 푼 안 내고 pro 로 올라간다(가격 정책 자체가 무력화).
    //   플랜 활성화의 단일 착지점은 결제 확정(billing.markPaymentPaid)이다 — 계좌이체 확인이든
    //   Stripe webhook 이든 거기서만 Business.plan 이 올라간다.
    //   → 업그레이드 요청은 결제 생성 안내로 돌려보낸다. platform_admin 은 운영 보정을 위해 허용.
    const isPlatformAdmin = require('../services/platformRole').isPlatformStaff(req);   // 플랫폼 업무 — 실제 관리자 계정
    if (!isPlatformAdmin) {
      return errorResponse(res, 'upgrade_requires_payment', 402);
    }

    const days = billing_cycle === 'yearly' ? 365 : 30;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await planEngine.changePlan(businessId, {
      toPlan: to_plan,
      reason: 'upgrade',
      changedBy: req.user.id,
      note: `${billing_cycle} 결제로 ${to_plan} 업그레이드`,
      expiresAt,
      trialEndsAt: null,
      graceEndsAt: null,
      scheduledPlan: null,
    });
    if (biz.subscription_status !== 'active') {
      biz.subscription_status = 'active';
      await biz.save();
    }
    planEngine.invalidateBusinessCache(businessId);
    // 사이클 N+51 — audit. 업그레이드 즉시 적용
    require('../services/auditService').logAudit(req, {
      action: 'plan.upgrade',
      targetType: 'business',
      targetId: businessId,
      businessId,
      oldValue: { plan: currentPlan.code },
      newValue: { plan: to_plan, billing_cycle, expires_at: expiresAt },
    });
    successResponse(res, {
      upgraded: true,
      plan: to_plan,
      billing_cycle,
      expires_at: expiresAt,
    });
  } catch (error) { next(error); }
});

// ─── 예약 다운그레이드 취소 (owner-only) ───
router.post('/:businessId/cancel-schedule', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  if (req.businessRole !== 'owner' && req.user.platform_role !== 'platform_admin') {
    return errorResponse(res, 'owner_only', 403);
  }
  try {
    const businessId = Number(req.params.businessId);
    const { biz } = await planEngine.getBusinessPlan(businessId);
    if (!biz) return errorResponse(res, 'business_not_found', 404);
    if (!biz.scheduled_plan) return errorResponse(res, 'no_scheduled_change', 400);
    const scheduled = biz.scheduled_plan;
    biz.scheduled_plan = null;
    await biz.save();
    // 갱신 cron 이 이미 예약 플랜의 pending 구독·결제를 만들어 뒀으면 같이 닫는다(A-③) —
    //   다음 cron 이 원래 플랜의 갱신 청구를 만든다(멱등).
    {
      const { Subscription: SubM } = require('../models');
      const { sequelize: sq } = require('../config/database');
      await sq.transaction(async (tx) => {
        await SubM.update({ status: 'replaced', canceled_at: new Date() }, {
          where: { business_id: businessId, status: 'pending', plan_code: scheduled }, transaction: tx,
        });
        await billing.closeDeadPendingPayments(businessId, tx);
      });
    }
    await BusinessPlanHistory.create({
      business_id: businessId,
      from_plan: biz.plan,
      to_plan: biz.plan,
      reason: 'admin_adjust',
      changed_by: req.user.id,
      note: `예약 다운그레이드 취소 (${scheduled} 예정 → 취소)`,
      effective_at: new Date(),
    });
    planEngine.invalidateBusinessCache(businessId);
    // 사이클 N+51 — audit. 예약 다운그레이드 취소
    require('../services/auditService').logAudit(req, {
      action: 'plan.cancel_schedule',
      targetType: 'business',
      targetId: businessId,
      businessId,
      oldValue: { scheduled_plan: scheduled },
      newValue: { scheduled_plan: null },
    });
    successResponse(res, { canceled_scheduled_plan: scheduled });
  } catch (error) { next(error); }
});

// ════════════════════════════════════════════════════════════
// P-2 자체 결제 — Subscription / Payment 흐름
// ════════════════════════════════════════════════════════════

const billing = require('../services/billing');
const { Subscription, Payment } = require('../models');

// ─── 결제 요청 — 신규 Subscription + pending Payment 생성 + 입금 안내 ───
// body: { plan_code: 'starter'|'basic'|'pro', cycle: 'monthly'|'yearly' }
router.post('/:businessId/checkout', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    // 결제(지불)는 대표·관리자 둘 다 — 2026-11-16 Irene «관리자도 결제할 수 있어야». 환불·플랜 내리기는 대표만 그대로.
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const businessId = Number(req.params.businessId);
    const { plan_code, cycle = 'monthly', tax_invoice, trial_option } = req.body || {};
    if (!plan_code || !PLANS[plan_code]) return errorResponse(res, 'invalid_plan_code', 400);
    if (!['monthly', 'yearly'].includes(cycle)) return errorResponse(res, 'invalid_cycle', 400);
    if (plan_code === 'free') return errorResponse(res, 'use_downgrade_for_free', 400);
    if (await blockIfExempt(businessId, res)) return;

    const adminDenied = await adminCheckoutDenial(req, businessId, plan_code); if (adminDenied) return res.status(adminDenied.status).json(adminDenied.body);

    // ★ 통화는 본문을 믿지 않는다 — 판정 한 곳(services/billingCurrency · docs/OVERSEAS_USD_BILLING_DESIGN.md).
    //   본문에서 받는 것은 청구 국가(billing_country)뿐이고, 살아 있는 구독·통보된 결제로 통화가 잠긴 뒤에는
    //   다른 통화가 되는 나라로 못 바꾼다(409 currency_locked — 갱신·애드온·환불 금액이 엇갈린다).
    const bc = require('../services/billingCurrency');
    // 나라를 저장·되돌릴 때마다 청구서 기본값도 맞춘다 — 사람이 정한 적 없고 발행물 0 일 때만(services/invoiceDefaults.syncIfUntouched · 2026-12-09)
    let prevCountry; // 바꿨다가 409 로 끝나면 되돌린다 — 카드가 꺼진 동안 «해외» 를 한 번 눌러 본 곳이 달러로 남아 체험 사전 청구가 조용히 빠졌다(Fable 비차단 2)
    if (req.body && req.body.billing_country !== undefined) {
      const want = bc.normalizeCountry(req.body.billing_country);
      if (!want) return errorResponse(res, 'invalid_billing_country', 400);
      const cur = await bc.resolveBilling(businessId);
      if (cur.locked && bc.currencyOfCountry(want) !== cur.currency) return errorResponse(res, 'currency_locked', 409);
      prevCountry = cur.country;
      if (want !== cur.country) await Business.update({ billing_country: want }, { where: { id: businessId } }).then(() => require('../services/invoiceDefaults').syncIfUntouched(businessId, { userId: req.user.id }));
      else prevCountry = undefined;
    }
    const bill = await bc.resolveBilling(businessId);
    const currency = bill.currency;
    // 달러는 카드만 — 카드가 꺼져 있으면 낼 길이 없는 청구서·메일을 만들지 않는다.
    if (bill.methods.length === 0) {
      if (prevCountry !== undefined) await Business.update({ billing_country: prevCountry }, { where: { id: businessId } }).then(() => require('../services/invoiceDefaults').syncIfUntouched(businessId, { userId: req.user.id }));
      return errorResponse(res, 'usd_card_unavailable', 409);
    }
    // 세금계산서는 한국 증빙 — 원화 결제에서만 받는다.
    const taxInvoiceIn = currency === 'KRW' && tax_invoice && tax_invoice.biz_no ? tax_invoice : null;

    // ★ 보너스 개월은 **선택지 코드**로만 받는다. 개월 수를 본문으로 받으면 12 를 적어 1년을 가져간다.
    //   모르는 코드는 서비스가 0 으로 떨어뜨린다(fail-closed) — 여기서 400 을 내지 않는 이유는
    //   옛 프론트가 이 필드 없이 부르는 것을 그대로 통과시키기 위해서다.
    let result;
    try {
      result = await billing.createPendingSubscription({
        businessId, planCode: plan_code, cycle, userId: req.user.id, currency,
        taxInvoice: taxInvoiceIn,
        trialOption: typeof trial_option === 'string' ? trial_option : null,
      });
    } catch (e) {
      // 옛 청구의 카드 결제창이 이미 결제됐거나(웹훅이 곧 확정) 확인이 안 되면 교체하지 않는다 — pendingPlanSync.expireReplaceableSessions
      if (e.code === 'card_payment_in_progress' || e.code === 'card_session_check_failed') {
        if (prevCountry !== undefined) await Business.update({ billing_country: prevCountry }, { where: { id: businessId } }).then(() => require('../services/invoiceDefaults').syncIfUntouched(businessId, { userId: req.user.id }));
        return errorResponse(res, e.code, 409);
      }
      throw e;
    }
    // 사이클 N+51 — audit. 결제 요청 (Subscription + pending Payment)
    require('../services/auditService').logAudit(req, {
      action: 'subscription.checkout',
      targetType: 'subscription',
      targetId: result.subscription.id,
      businessId,
      newValue: {
        plan_code,
        cycle,
        currency,
        payment_id: result.payment.id,
        amount: result.payment.amount,
        billing_country: bill.country,
        tax_invoice_requested: !!taxInvoiceIn,
        // 요청한 선택지와 **실제로 부여된** 개월을 같이 남긴다 — 자격 미달로 0 이 된 경우가 보여야 한다.
        trial_option: typeof trial_option === 'string' ? trial_option : null,
        bonus_months: result.subscription.bonus_months,
      },
    });
    return successResponse(res, {
      subscription_id: result.subscription.id,
      payment_id: result.payment.id,
      amount: result.payment.amount,
      currency: result.payment.currency,
      methods: bill.methods,
      status: result.payment.status,
      // 화면이 «1개월 추가가 실제로 붙었는지» 를 스스로 판정하지 않게 서버가 알려준다.
      bonus_months: result.subscription.bonus_months,
      // 다음 결제일·체험 승계 일수 — 확정과 같은 함수(billing.previewPeriod)의 값(A-⑤)
      period_end_preview: result.preview ? result.preview.period_end : null,
      trial_days_carried: result.preview ? result.preview.trial_days_carried : 0,
    });
  } catch (err) { next(err); }
});

// ─── 카드 결제 (Stripe Hosted Checkout) — 기존 pending Payment 를 Stripe 결제로 진행 ───
// body: (없음) — 기존 pending Payment(id)를 Stripe Checkout 세션으로 전환. 성공은 webhook 이 진실원천.
//   결제수단 순서: 은행송금 → 별도 결제링크 → 스트라이프. "설정하면 켜짐"(관리자 UI 에 Stripe 키 입력 시 활성).
//   success/cancel URL 은 서버 상수(APP_URL) 기반 — 클라 입력 open-redirect 방지.
router.post('/:businessId/payments/:paymentId/stripe-checkout', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const businessId = Number(req.params.businessId);
    const paymentId = Number(req.params.paymentId);
    if (await blockIfExempt(businessId, res)) return;
    // 소유권 확인 — 다른 워크스페이스의 Payment 로 결제 세션 열지 못하도록 business 스코프 강제.
    const pay = await Payment.findOne({ where: { id: paymentId, business_id: businessId } });
    if (!pay) return errorResponse(res, 'payment_not_found', 404);
    if (pay.status === 'paid') return errorResponse(res, 'already_paid', 400);
    if (pay.status !== 'pending') return errorResponse(res, 'invalid_state', 400);
    // 알림 크레딧 충전은 대표만(설계 STEP1_CREDITS_DESIGN §3-9)
    if (pay.kind === 'credit' && !(await require('../services/messenger/creditPurchase').isRealOwner(req.user.id, businessId))) return errorResponse(res, 'owner_only', 403);

    // ★ 2026-09-15 — **여기에 게이트가 없었다.** 화면은 `stripe_enabled` 로 버튼을 숨기는데
    //   이 라우트는 그 판정을 보지 않아, 꺼 둔 상태에서도 직접 부르면 **실제 Stripe 세션이 만들어졌다**
    //   (관리자 스위치가 화면 장식이 되는 셈이다 — memory `feedback_predicate_must_match_both_sides`).
    //   같은 술어를 서버에서도 건다: 키 둘 + 관리자 스위치.
    const { isStripeEnabled } = require('../services/stripeService');
    if (!(await isStripeEnabled('platform'))) {
      return errorResponse(res, 'card_payment_disabled', 403);
    }

    const { APP_URL } = require('../services/platformNotify');
    const stripeCheckout = require('../services/stripeCheckoutService');
    try {
      const { url, session_id, reused } = await stripeCheckout.startPlatformSubscriptionCheckout({
        paymentId: pay.id,
        // 알림 크레딧 충전은 산 화면(설정 › 알림)으로 돌아간다
        successUrl: `${APP_URL}/business/settings/${pay.kind === 'credit' ? 'notifications' : 'plan'}?stripe=success&payment_id=${pay.id}`,
        cancelUrl: `${APP_URL}/business/settings/${pay.kind === 'credit' ? 'notifications' : 'plan'}?stripe=cancel&payment_id=${pay.id}`,
      });
      require('../services/auditService').logAudit(req, {
        action: 'subscription.stripe_checkout',
        targetType: 'payment',
        targetId: pay.id,
        businessId,
        newValue: { session_id, amount: pay.amount, currency: pay.currency, reused: !!reused },
      });
      return successResponse(res, { url, session_id });
    } catch (e) {
      // 관리자가 아직 Stripe 키를 저장 안 함 → "설정하면 켜짐" 안내 (계좌이체는 계속 사용 가능).
      if (e.code === 'STRIPE_NOT_CONFIGURED') return errorResponse(res, 'stripe_not_configured', 400);
      if (e.code === 'INVALID_AMOUNT') return errorResponse(res, 'invalid_amount', 400);
      throw e;
    }
  } catch (err) { next(err); }
});

// ─── owner 입금 통보 (notify-paid) ───
// Irene 결정 2026-06-08: 워크스페이스 owner 의 자가 활성화(mark-paid) 완전 차단.
// owner 는 "입금했어요" 통보만 → 상태 "입금 확인 대기중". 실제 활성화는 platform_admin 이
// /api/admin/subscriptions/:id/mark-paid 에서 입금 확인 후 수행.
// body: { payer_name?, payer_memo?, tax_invoice? }
router.post('/:businessId/payments/:paymentId/notify-paid', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const businessId = Number(req.params.businessId);
    const paymentId = Number(req.params.paymentId);
    const pay = await Payment.findOne({ where: { id: paymentId, business_id: businessId } });
    if (!pay) return errorResponse(res, 'payment_not_found', 404);
    if (pay.status === 'paid') return errorResponse(res, 'already_paid', 400);
    if (pay.status !== 'pending') return errorResponse(res, 'invalid_state', 400);
    // 달러 결제는 카드만 — 계좌 입금 통보 길이 없다(관리자 수동 확정은 남김).
    if (pay.currency !== 'KRW') return errorResponse(res, 'bank_transfer_krw_only', 400);
    if (pay.kind === 'credit' && !(await require('../services/messenger/creditPurchase').isRealOwner(req.user.id, businessId))) return errorResponse(res, 'owner_only', 403);

    const payerName = req.body?.payer_name ? String(req.body.payer_name).slice(0, 80).trim() : null;
    const payerMemo = req.body?.payer_memo ? String(req.body.payer_memo).slice(0, 255).trim() : null;
    const taxInvoice = req.body?.tax_invoice && req.body.tax_invoice.biz_no ? req.body.tax_invoice : null;

    // 세금계산서 입력 stash — admin 이 입금 확인(mark-paid) 시 그대로 발행됨
    const taxFields = taxInvoice ? {
      tax_invoice_requested: true,
      tax_invoice_data: {
        biz_no: String(taxInvoice.biz_no || '').slice(0, 20),
        biz_name: String(taxInvoice.biz_name || '').slice(0, 200),
        ceo_name: String(taxInvoice.ceo_name || '').slice(0, 80),
        address: String(taxInvoice.address || '').slice(0, 500),
        biz_type: String(taxInvoice.biz_type || '').slice(0, 100),  // 업태
        biz_item: String(taxInvoice.biz_item || '').slice(0, 100),  // 종목
        email: String(taxInvoice.email || '').slice(0, 200),
        contact_name: String(taxInvoice.contact_name || '').slice(0, 80),   // 담당자명
        contact_phone: String(taxInvoice.contact_phone || '').slice(0, 40), // 담당자 연락처
      },
      tax_invoice_status: 'requested',
    } : {};

    // 5분 내 중복 통보는 1회만 신규 기록 (멱등). 세금계산서 정보는 중복이어도 갱신 허용.
    const recentMs = pay.notify_paid_at ? Date.now() - new Date(pay.notify_paid_at).getTime() : Infinity;
    const isFresh = recentMs > 5 * 60 * 1000;
    if (isFresh) {
      await pay.update({
        notify_paid_at: new Date(),
        notify_payer_name: payerName,
        payer_name: payerName || pay.payer_name,
        payer_memo: payerMemo || pay.payer_memo,
        ...taxFields,
      });
    } else if (taxInvoice || payerName) {
      await pay.update({
        notify_payer_name: payerName || pay.notify_payer_name,
        payer_name: payerName || pay.payer_name,
        ...taxFields,
      });
    }

    // 감사 로그 (재무 critical)
    require('../services/auditService').logAudit(req, {
      action: 'payment.notify_paid',
      targetType: 'payment',
      targetId: paymentId,
      businessId,
      newValue: { notify_payer_name: payerName, amount: pay.amount, currency: pay.currency },
    });

    // 플랫폼 관리자 알림 — 입금 통보 도착 (확인 필요). 신규 통보일 때만 발송.
    if (isFresh) {
      setImmediate(() => {
        const { notifyPlatformAdmins, APP_URL } = require('../services/platformNotify');
        const amountStr = require('../services/money').formatMoney(pay.amount, pay.currency, 'ko');
        // 링크는 그 건을 가리킨다 — 목록만 열면 체험 체크아웃(통보 없는 대기)들 사이에서 찾아야 한다.
        //   플랜 결제 → 구독 관리의 그 구독 행([입금 확인]) · 추가 구매 → 결제 이력의 그 결제 행. adminTodo 링크와 같은 규칙.
        const link = pay.kind !== 'plan'   // 추가 구매·한 번 충전·알림 크레딧 = 결제 이력의 그 행
          ? `${APP_URL}/admin/payments?status=pending&payment=${pay.id}`
          : `${APP_URL}/admin/subscriptions?status=pending&sub=${pay.subscription_id}`;
        notifyPlatformAdmins({
          eventKind: 'payment',
          title: `입금 통보 도착 — 확인 필요 (${amountStr})`,
          body: `워크스페이스 ID ${businessId} 가 결제 #${pay.id} 입금을 통보했습니다.${payerName ? ` 입금자명 ${payerName}.` : ''} 관리자 확인 후 ${pay.kind === 'credit' ? '알림 크레딧이 충전됩니다' : pay.kind === 'plan' ? '구독이 활성화됩니다' : '결제가 확정됩니다(한도는 이미 열려 있음)'}.`,
          link,
          ctaLabel: '입금 확인',
          relatedEntityId: pay.id,
        }).catch(() => null);
      });
    }

    return successResponse(res, { notified: true, payment_id: pay.id });
  } catch (err) { next(err); }
});

// ─── 결제 이력 조회 ───
router.get('/:businessId/payments', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const rows = await Payment.findAll({
      where: { business_id: businessId },
      include: [{ model: Subscription, attributes: ['plan_code', 'cycle', 'status'] }],
      order: [['created_at', 'DESC']],
      limit: 50,
    });
    return successResponse(res, rows.map(r => r.toJSON()));
  } catch (err) { next(err); }
});

// ─── 영수증 PDF ───
router.get('/:businessId/payments/:paymentId/receipt.pdf', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const paymentId = Number(req.params.paymentId);
    const pay = await Payment.findOne({ where: { id: paymentId, business_id: businessId } });
    if (!pay) return errorResponse(res, 'payment_not_found', 404);
    if (pay.status !== 'paid') return errorResponse(res, 'not_paid_yet', 400);
    const pdf = await billing.buildReceiptPdf(paymentId, { lang: req.user.language });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="receipt-${pay.id}.pdf"`);
    res.send(pdf);
  } catch (err) { next(err); }
});

// ─── 현재 활성 구독 조회 ───
router.get('/:businessId/subscription', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const sub = await billing.getCurrentSubscription(businessId);
    return successResponse(res, sub ? sub.toJSON() : null);
  } catch (err) { next(err); }
});

// ════════════════════════════════════════════════════════════
// Add-on (추가 슬롯) — 카탈로그 + 현재 보유 + 신청
// ════════════════════════════════════════════════════════════

// GET /:businessId/addons — 카탈로그 + 현재 보유 슬롯
router.get('/:businessId/addons', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const { biz, plan } = await planEngine.getBusinessPlan(businessId);
    if (!biz) return errorResponse(res, 'business_not_found', 404);
    const catalog = listAddonsForPlan(plan.code).map((a) => ({
      code: a.code,
      name_ko: a.name_ko,
      name_en: a.name_en,
      price_monthly: a.price_monthly,
      unit: a.unit,
      field: a.field,
    }));
    const currentBy = {
      addon_members: Number(biz.addon_members || 0),
      addon_clients: Number(biz.addon_clients || 0),
      addon_qnote_minutes: Number(biz.addon_qnote_minutes || 0),
      addon_cue_actions: Number(biz.addon_cue_actions || 0),
      addon_storage_bytes: Number(biz.addon_storage_bytes || 0),
    };
    return successResponse(res, {
      plan_code: plan.code, trial_blocked: require('../services/addonBilling').trialBlocksAddon(biz),
      catalog,
      current: currentBy,
      topups: await require('../services/usageTopup').catalogFor(businessId, plan.code),   // 한 번 충전(녹음·Cue)
      effective: await planEngine.getEffectiveLimits(businessId),
      // 카드에 보일 통화 — 미리보기·신청과 같은 판정(addonBilling.addonCurrencyContext)
      currency: (await require('../services/addonBilling').addonCurrencyContext(businessId)).currency,
    });
  } catch (err) { next(err); }
});

// GET /:businessId/addons/quote?addon_code=&quantity= — 신청 전 확인 창의 금액(신청과 같은 함수 addonBilling.decideAddonCharge)
//   화면이 금액을 계산하지 않는다(2026-11-29 Fable 설계 6). 읽기만.
router.get('/:businessId/addons/quote', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const q = await require('../services/addonBilling').quoteAddon({
      businessId, addonCode: String(req.query.addon_code || ''), quantity: Number(req.query.quantity) || 1,
    });
    if (!q) return errorResponse(res, 'addon_not_available_for_plan', 400);
    return successResponse(res, q);
  } catch (err) { next(err); }
});

// POST /:businessId/addons/request — 추가 슬롯 신청 (자체결제 흐름)
//   body: { addon_code, quantity }
//   2026-05-05 풀 흐름: 일할 청구서 자동 발행 + 한도 즉시 적용 + 입금 안내 메일.
//   입금 후 owner 가 /addons/orders/:paymentId/mark-paid 로 결제 확정.
router.post('/:businessId/addons/request', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const businessId = Number(req.params.businessId);
    if (await blockIfExempt(businessId, res)) return;
    const { addon_code, quantity = 1, tax_invoice } = req.body || {};
    const addonBilling = require('../services/addonBilling');
    try {
      const r = await addonBilling.requestAddon({
        businessId, addonCode: addon_code, quantity, userId: req.user.id,
        taxInvoice: tax_invoice && tax_invoice.biz_no ? tax_invoice : null,
      });
      // mode: folded(미결제 청구에 더함) · prorated(이번 기간 일할 별도) · separate(입금 확인 중 → 한 기간 별도) · next_bill(도는 기간·미결제 청구 없음 — 다음 청구부터) · 체험 중은 addon_trial_blocked
      return successResponse(res, {
        received: true,
        addon_code,
        quantity: r.quantity,
        mode: r.mode,
        currency: r.currency,
        prorated_amount: r.prorated_amount,
        charge_amount: r.charge_amount,
        days_remaining: r.days_remaining,
        next_period_addon_amount: r.next_period_addon_amount,
        pending_total: r.pending_total,
        payment_id: r.payment ? r.payment.id : null,
      });
    } catch (e) {
      if (e.message === 'invalid_addon_code') return errorResponse(res, 'invalid_addon_code', 400);
      if (e.message === 'addon_not_available_for_plan') return errorResponse(res, 'addon_not_available_for_plan', 400);
      if (e.message === 'business_not_found') return errorResponse(res, 'business_not_found', 404);
      if (e.message === 'addon_request_in_progress') return errorResponse(res, 'addon_request_in_progress', 409);
      if (['billing_exempt', 'addon_trial_blocked'].includes(e.message)) return errorResponse(res, e.message, 400);
      throw e;
    }
  } catch (err) { next(err); }
});

// POST /:businessId/addons/orders/:paymentId/mark-paid — 입금 확인 후 결제 확정.
//   ★ platform_admin 만 (구독 자가활성화 차단과 일관 — Irene 2026-06-08 plan.js:422).
//     owner 자가 mark-paid 를 열어두면 미입금 상태로 결제 처리해 무료로 한도 확보 가능한 우회였다.
//     정식 경로는 admin.js POST /admin/payments/:id/mark-paid (admin 전용). owner 는 신청만.
router.post('/:businessId/addons/orders/:paymentId/mark-paid', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!require('../services/platformRole').isPlatformStaff(req)) {   // 플랫폼 업무 — 멤버인 워크스페이스에서도 입금 확인
      return errorResponse(res, 'admin_only — 애드온 결제 확인은 관리자 입금 확인 후 처리됩니다 (구독과 동일)', 403, 'admin_only');
    }
    const businessId = Number(req.params.businessId);
    const paymentId = Number(req.params.paymentId);
    const { Payment } = require('../models');
    const pay = await Payment.findByPk(paymentId);
    if (!pay) return errorResponse(res, 'payment_not_found', 404);
    if (pay.business_id !== businessId) return errorResponse(res, 'forbidden', 403);
    if (pay.kind !== 'addon') return errorResponse(res, 'not_addon_payment', 400);

    const addonBilling = require('../services/addonBilling');
    const r = await addonBilling.markAddonPaid({
      paymentId,
      markedByUserId: req.user.id,
      payerName: req.body?.payer_name,
      payerMemo: req.body?.payer_memo,
      taxInvoice: req.body?.tax_invoice && req.body.tax_invoice.biz_no ? req.body.tax_invoice : null,
    });
    // 사이클 N+51 — audit. 애드온 결제 완료 (재무)
    require('../services/auditService').logAudit(req, {
      action: 'addon.mark_paid',
      targetType: 'payment',
      targetId: paymentId,
      businessId,
      oldValue: { status: pay.status },
      newValue: {
        already_paid: !!r.alreadyPaid,
        addon_code: pay.addon_code,
        addon_quantity: pay.addon_quantity,
        amount: pay.amount,
        currency: pay.currency,
      },
    });
    return successResponse(res, { paid: true, payment_id: r.payment.id, already_paid: !!r.alreadyPaid });
  } catch (err) { next(err); }
});

// DELETE /:businessId/addons/:addonCode — 사용자가 add-on 해지 (한도 즉시 차감, 환불 X)
//   body: { quantity? } (기본 1 unit 의 1 회분 해지)
router.delete('/:businessId/addons/:addonCode', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (req.businessRole !== 'owner' && req.user.platform_role !== 'platform_admin') {
      return errorResponse(res, 'owner_only', 403);
    }
    const businessId = Number(req.params.businessId);
    const addonCode = String(req.params.addonCode);
    const quantity = Math.max(1, Number(req.body?.quantity) || 1);
    const addonBilling = require('../services/addonBilling');
    try {
      const r = await addonBilling.cancelAddon({ businessId, addonCode, quantity, userId: req.user.id });
      // 사이클 N+51 — audit. 애드온 해지 (한도 즉시 차감, 환불 X)
      require('../services/auditService').logAudit(req, {
        action: 'addon.cancel',
        targetType: 'business',
        targetId: businessId,
        businessId,
        newValue: { addon_code: addonCode, quantity_canceled: quantity, ...r },
      });
      return successResponse(res, { canceled: true, ...r });
    } catch (e) {
      if (e.message === 'invalid_addon_code') return errorResponse(res, 'invalid_addon_code', 400);
      if (e.message === 'business_not_found') return errorResponse(res, 'business_not_found', 404);
      throw e;
    }
  } catch (err) { next(err); }
});

// POST /:businessId/addons/apply — platform_admin 만. 결제 확인 후 수동 적용
//   body: { field, delta }   (field: addon_members | addon_clients | addon_qnote_minutes | addon_cue_actions | addon_storage_bytes)
router.post('/:businessId/addons/apply', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (!require('../services/platformRole').isPlatformStaff(req)) return errorResponse(res, 'admin_only', 403);
    const businessId = Number(req.params.businessId);
    const { field, delta } = req.body || {};
    const allowed = ['addon_members', 'addon_clients', 'addon_qnote_minutes', 'addon_cue_actions', 'addon_storage_bytes'];
    if (!allowed.includes(field)) return errorResponse(res, 'invalid_field', 400);
    const d = Number(delta);
    if (!Number.isFinite(d)) return errorResponse(res, 'invalid_delta', 400);

    // 한도를 바꾸면 미결제 플랜 청구 금액도 같은 트랜잭션에서 맞춘다(애드온을 바꾸는 4문 공통 — Fable R4).
    const { Business } = require('../models');
    const pps = require('../services/pendingPlanSync');
    await pps.releaseStripeSession(businessId);
    let next; let pendingSync = null;
    const found = await sequelize.transaction(async (t) => {
      const pendingPay = await pps.lockPayablePending(businessId, t);
      const biz = await Business.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
      if (!biz) return false;
      next = Math.max(0, Number(biz[field] || 0) + d);
      await biz.update({ [field]: next }, { transaction: t });
      if (pendingPay) pendingSync = await pps.syncPendingPlanAmount(businessId, { transaction: t, payment: pendingPay, userId: req.user.id });
      return true;
    });
    if (!found) return errorResponse(res, 'business_not_found', 404);
    planEngine.invalidateBusinessCache(businessId);
    pps.notifyIfChanged(pendingSync);

    // 애드온 적용 audit — 옛 코드는 BillEvent.create 로 잘못된 스키마(entity_type='addon_apply',
    // kind/payload_json = 미존재 필드)를 호출해 .catch 로 silent 실패했음(bill_events ENUM=quote|invoice).
    // addon-apply 는 bill_events 대상이 아니므로 AuditLog 로 기록 (addon.cancel 과 동일 패턴).
    require('../services/auditService').logAudit(req, {
      action: 'addon.apply',
      targetType: 'business',
      targetId: businessId,
      businessId,
      newValue: { field, delta: d, new_value: next },
    });

    return successResponse(res, { field, new_value: next });
  } catch (err) { next(err); }
});

// ─── cron 수동 트리거 (platform_admin only) ───
router.post('/cron/run', authenticateToken, async (req, res, next) => {
  try {
    if (!require('../services/platformRole').isPlatformStaff(req)) return errorResponse(res, 'admin_only', 403);
    const stats = await billing.runDailyBillingCron();
    // 감사 — 청구 생성 트리거를 **사람이** 눌렀다(건별 청구는 서비스가 따로 남긴다).
    require('../services/auditService').logAudit(req, { action: 'billing.cron_manual_run', targetType: 'platform', targetId: null, businessId: null, newValue: { stats } });
    return successResponse(res, stats);
  } catch (err) { next(err); }
});

module.exports = router;
