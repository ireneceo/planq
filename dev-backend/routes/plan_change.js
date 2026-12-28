// 플랜 변경 처리기 — routes/plan.js 에서 뗐다(2026-12-28 god-file 래칫). 마운트는 그대로 routes/plan.js.
//   POST /api/plan/:businessId/change · GET /api/plan/:businessId/change/preview?to_plan=
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { isWorkspaceAdminReq } = require('../middleware/access_scope');
const planEngine = require('../services/plan');
const billing = require('../services/billing');
const { isPlatformStaff } = require('../services/platformRole');
const memberSeats = require('../services/memberSeats');
const { PLANS, planAtLeast } = require('../config/plans');

// 바꾸기 전 확인 창 — 인원·추가 인원 단가·옮긴 뒤 금액. 청구서와 같은 내역 함수라 화면이 계산하지 않는다. 읽기만.
async function changePreviewHandler(req, res, next) {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const toPlan = String(req.query.to_plan || '');
    if (!['starter', 'basic', 'pro'].includes(toPlan)) return errorResponse(res, 'invalid_plan', 400);
    const r = await memberSeats.changePreview(Number(req.params.businessId), toPlan);
    return r ? successResponse(res, r) : errorResponse(res, 'business_not_found', 404);
  } catch (err) { next(err); }
}

// ─── 플랜 변경 — 내리기는 결제주기 말 예약 · 올리기는 결제로만(platform_admin 보정 예외) ───
// 대표 전용 검사는 라우트(routes/plan.js) 가 앞에서 한다
async function changePlanHandler(req, res, next) {
  try {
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
      // Starter 는 보낸 초대까지 최대 3명 — 넘으면 예약하지 않는다. 3명 이하면 기간 끝 청구서가 추가 인원을 실어 나간다(memberSeats)
      if (to_plan === 'starter') {
        const used = await planEngine.countMemberSeats(businessId);
        if (used > memberSeats.starterSeatLimit()) return res.status(409).json({ success: false, message: 'over_limit', data: { exceeds: memberSeats.overLimitError(used).exceeds } });
      }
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
    const isPlatformAdmin = isPlatformStaff(req);   // 플랫폼 업무 — 실제 관리자 계정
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
}

// 요금제를 바꾸려다 만 미결제 청구 취소 — 규칙은 services/planChangeCancel
async function cancelChangeHandler(req, res, next) {
  try {
    if (!isWorkspaceAdminReq(req)) return errorResponse(res, 'owner_or_admin_only', 403);
    const businessId = Number(req.params.businessId);
    const r = await require('../services/planChangeCancel').cancelPendingChange(businessId);
    require('../services/auditService').logAudit(req, {
      action: 'plan.change_canceled', targetType: 'payment', targetId: r.payment_id, businessId,
      oldValue: { status: 'pending', plan_code: r.plan_code }, newValue: { status: 'canceled' },
    });
    return successResponse(res, r);
  } catch (err) {
    if (['no_cancelable_change', 'card_payment_in_progress', 'card_session_check_failed'].includes(err.code)) return errorResponse(res, err.code, 409);
    return next(err);
  }
}

module.exports = { changePlanHandler, changePreviewHandler, cancelChangeHandler };
