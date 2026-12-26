// 플랫폼 관리자 — 구독 / 결제 라우트.
//
// 왜 별도 파일인가: routes/admin.js 가 god-file 래칫(동결 1006줄)을 넘겨 게이트가 깨졌다.
// CLAUDE.md 규약대로 **베이스라인을 올리지 않고 절출**한다(adminModalKit 절출과 같은 판단).
// 마운트는 server.js 가 아니라 routes/admin.js 가 한다 — `/api/admin` prefix 와
// `authenticateToken + requireRole('platform_admin')` 게이트를 그대로 물려받기 위해서다.
// (여기서 따로 마운트하면 인증 게이트를 다시 걸어야 하고, 빠뜨리면 무인증 구멍이 된다.)
const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { Business, Subscription, Payment, User } = require('../models');
const { createdAtOf, OWNER_ATTRS, ownerOf, businessSearchOr, workspacesWithoutSubscription, workspaceRow, subscriptionRow } = require('../services/adminSubscriptionView');
const { paymentOrigins, businessInfo } = require('../services/adminPaymentView');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { isExemptNow, exemptBusinessIds, liveBusinessIds } = require('../services/billingExemptView');
const { paymentBucketWhere, paymentBucketCounts, LIVE_BIZ_WHERE } = require('../services/adminTodo');

// ============================================
// Subscriptions (플랫폼 → 워크스페이스 PlanQ 구독)
// ============================================

// GET /api/admin/subscriptions — 구독 목록 (status 필터 + 검색)
//   query: ?status=active|past_due|grace|demoted|pending|canceled|trialing|all (default 'all')
//          trialing = 구독 행 없이 체험 중인 워크스페이스(결제 전) · all 에는 구독 행 없는 워크스페이스가 함께 섞인다
//          ?q= 워크스페이스명·주인 이름·이메일 검색
//          ?limit=50 ?offset=0 · ?id= 그 한 줄만(같은 필터 안에서 — 알림 링크가 가리키는 행이 앞 50건 밖일 때)
router.get('/subscriptions', async (req, res, next) => {
  try {
    const status = req.query.status || 'all';
    const q = String(req.query.q || '').trim();
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });
    const onlyId = req.query.id ? (parseInt(req.query.id, 10) || 0) : null;

    if (status === 'trialing') {
      const list = onlyId === null ? await workspacesWithoutSubscription({ q, onlyTrialing: true }) : [];
      return paginatedResponse(res, list.slice(offset, offset + limit).map(workspaceRow), list.length, { limit, page, offset });
    }

    const where = {};
    if (status !== 'all') where.status = status;
    // 'replaced' 는 default 에서 숨김 (plan 변경 이력)
    if (status === 'all') where.status = { [Op.ne]: 'replaced' };
    if (onlyId !== null) where.id = onlyId;

    const include = [{
      model: Business,
      // 삭제된 워크스페이스의 구독 이력은 목록·집계에서 뺀다 (행은 DB 에 보존).
      required: true,
      attributes: ['id', 'name', 'brand_name', 'slug', 'plan', 'subscription_status',
        // 결제 면제 (운영 #275) — 면제 워크스페이스의 옛 강등/연체 구독 행이
        // 현재 상태처럼 보이면 안 된다. 행 단위로 판정 근거를 같이 내려준다.
        'billing_exempt', 'billing_exempt_kind', 'billing_exempt_until',
        // 가입일·체험 종료일 — 결제대기·활성 카드에도 «언제 들어왔고 체험이 언제 끝나나» 가 보여야 한다(2026-11-06 Irene «날짜를 알 수가 없어»).
        'trial_ends_at', 'created_at'],
      where: {
        deleted_at: null,
        ...(q ? { [Op.or]: await businessSearchOr(q) } : {}),
      },
      include: [{ model: User, as: 'owner', attributes: OWNER_ATTRS, required: false }],
    }];

    // 전체 = 구독 행 + 구독 행 없는 워크스페이스. 두 원천을 만든 날 순으로 섞어 자르려면
    // 구독 행은 0 부터 offset+limit 개를 받아 합친 뒤 자른다(관리자 화면 규모 — 수백 건).
    const mixed = status === 'all';
    const { rows: subRows, count } = await Subscription.findAndCountAll({
      where, include, order: [['created_at', 'DESC'], ['id', 'DESC']],
      limit: mixed ? offset + limit : limit, offset: mixed ? 0 : offset, distinct: true,
    });
    const extra = mixed && onlyId === null ? await workspacesWithoutSubscription({ q }) : [];
    const merged = mixed
      ? [...subRows.map((s) => ({ t: new Date(createdAtOf(s)).getTime() || 0, s })),
        ...extra.map((b) => ({ t: new Date(createdAtOf(b)).getTime() || 0, b }))]
        .sort((a, b) => b.t - a.t).slice(offset, offset + limit)
      : subRows.map((s) => ({ s }));
    const rows = merged.filter((m) => m.s).map((m) => m.s);

    // 각 subscription 의 latest pending Payment (mark-paid 액션 대상)
    const subIds = rows.map((s) => s.id);
    const pendingPayments = subIds.length > 0
      ? await Payment.findAll({
          where: { subscription_id: { [Op.in]: subIds }, status: 'pending' },
          attributes: ['id', 'subscription_id', 'amount', 'currency', 'method', 'period_start', 'period_end', 'created_at', 'notify_paid_at', 'notify_payer_name', 'payer_name'],
          order: [['created_at', 'DESC']],
        })
      : [];
    const pendingMap = new Map();
    for (const p of pendingPayments) {
      if (!pendingMap.has(p.subscription_id)) pendingMap.set(p.subscription_id, p);
    }

    return paginatedResponse(res, merged.map((m) => (m.s ? subscriptionRow(m.s, pendingMap.get(m.s.id)) : workspaceRow(m.b))),
      count + extra.length, { limit, page, offset });
  } catch (err) { next(err); }
});

// GET /api/admin/subscriptions/summary — 카운트 요약 (탭 배지용)
router.get('/subscriptions/summary', async (req, res, next) => {
  try {
    // ★ 면제 워크스페이스는 연체/유예/강등 집계에서 뺀다 (운영 #275).
    //   면제를 켠 뒤에도 옛 demoted 행이 남아 KPI 에 "강등 1" 로 잡히면,
    //   화면이 현재 사실과 다르게 말한다 — Irene 실사례(워프로랩 biz2).
    //   행 자체는 이력이라 지우지 않고, **집계에서만** 분리해 exempt 로 따로 센다.
    //   ★ 행 단위 isExemptNow() 와 **같은 술어**로 뽑는다. raw 플래그만 보면 종료일이 지난
    //     워크스페이스가 집계에서만 면제로 빠져 같은 응답 안에서 자기모순이 난다 (Fable M1).
    const exemptIds = await exemptBusinessIds();
    // 삭제된 워크스페이스의 구독 이력도 집계에서 뺀다 — 목록(required: true)과 숫자가 어긋나면 안 된다.
    const liveIds = await liveBusinessIds();

    const counts = await Subscription.findAll({
      attributes: ['status', [Subscription.sequelize.fn('COUNT', Subscription.sequelize.col('id')), 'count']],
      where: {
        status: { [Op.ne]: 'replaced' },
        business_id: {
          [Op.in]: liveIds.filter((id) => !exemptIds.includes(id)),
        },
      },
      group: ['status'],
      raw: true,
    });
    const out = { active: 0, pending: 0, past_due: 0, grace: 0, demoted: 0, canceled: 0, total: 0, exempt: 0, trialing: 0, no_subscription: 0 };
    for (const c of counts) {
      out[c.status] = Number(c.count);
      out.total += Number(c.count);
    }
    // 면제 구독은 숨기지 않고 별도 항목으로 노출한다(숫자가 사라지는 것도 오정보).
    if (exemptIds.length) {
      out.exempt = Number(await Subscription.count({
        where: {
          status: { [Op.ne]: 'replaced' },
          business_id: { [Op.in]: exemptIds.filter((id) => liveIds.includes(id)) },
        },
      }));
      out.total += out.exempt;
    }
    // 구독 행 없는 워크스페이스 — 목록과 같은 함수로 센다(숫자와 목록이 갈라지지 않게).
    const noSub = await workspacesWithoutSubscription();
    out.trialing = noSub.filter((b) => b.subscription_status === 'trialing').length;
    out.no_subscription = noSub.length - out.trialing;
    out.total += noSub.length;
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// POST /api/admin/subscriptions/:id/mark-paid — pending Payment 활성화 (계좌이체 확인 후)
// audit-exempt: 감사는 services/billing.markPaymentPaid 안(트랜잭션 안·writeAudit, `payment.paid`) 한 곳 — 여기서 또 쓰면 두 줄
router.post('/subscriptions/:id/mark-paid', async (req, res, next) => {
  try {
    const sub = await Subscription.findByPk(req.params.id);
    if (!sub) return errorResponse(res, 'subscription_not_found', 404);

    const pending = await Payment.findOne({
      where: { subscription_id: sub.id, status: 'pending' },
      order: [['created_at', 'ASC']],
    });
    if (!pending) return errorResponse(res, 'no_pending_payment', 400);

    const billing = require('../services/billing');
    // 감사는 services/billing.markPaymentPaid 안(트랜잭션 안·writeAudit, `payment.paid`) 한 곳이다 — 여기서 또 쓰면 두 줄이 된다.
    const result = await billing.markPaymentPaid({
      paymentId: pending.id,
      markedByUserId: req.user.id,
      payerName: req.body?.payer_name || null,
      payerMemo: req.body?.payer_memo || null,
      source: 'admin', actor: { userId: req.user.id, ip: req.ip },
    });

    return successResponse(res, result, 'marked_paid');
  } catch (err) { next(err); }
});

// POST /api/admin/subscriptions/:id/demote — 강제 강등 (Free 로)
router.post('/subscriptions/:id/demote', async (req, res, next) => {
  try {
    const sub = await Subscription.findByPk(req.params.id);
    if (!sub) return errorResponse(res, 'subscription_not_found', 404);
    const reason = req.body?.reason ? String(req.body.reason).slice(0, 255) : 'admin manual demote';

    const billing = require('../services/billing');
    // downgradeToFree 는 구조분해 시그니처({businessId,userId,reason}) — positional 호출은 businessId=undefined 로 항상 실패했다(Fable 발견).
    await billing.downgradeToFree({ businessId: sub.business_id, userId: req.user?.id, reason });

    require('../services/auditService').logAudit(req, {
      action: 'admin.subscription.demote',
      targetType: 'subscription',
      targetId: sub.id,
      newValue: { reason, prev_plan: sub.plan_code },
    });

    return successResponse(res, { demoted: true }, 'demoted');
  } catch (err) { next(err); }
});

// ============================================
// Payments (결제 이력 + 환불·조정)
// ============================================

// GET /api/admin/payments — 결제 이력 목록
//   query: ?status=pending|paid|failed|refunded|canceled|all (default 'all')
//          ?method=bank_transfer|card|portone|manual_adjust
//          ?q= 워크스페이스명
//          ?limit=50 ?offset=0 · ?id= 그 한 줄만(같은 필터 안에서 — 알림 링크가 가리키는 행이 앞 50건 밖일 때)
router.get('/payments', async (req, res, next) => {
  try {
    const status = req.query.status || 'all';
    const method = req.query.method || 'all';
    const q = String(req.query.q || '').trim();
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 50, maxLimit: 200 });
    const onlyId = req.query.id ? (parseInt(req.query.id, 10) || 0) : null;

    const where = {};
    if (status !== 'all') where.status = status;
    if (method !== 'all') where.method = method;
    // 할 일 탭(?todo=1 처리 필요 = 결제 이력 배지 · ?refund=requested · ?tax=pending) — 배지와 같은 술어(adminTodo)·지운 워크스페이스 제외
    const bucket = req.query.todo === '1' ? 'payments'
      : req.query.refund === 'requested' ? 'refund_request'
        : req.query.tax === 'pending' ? 'tax_invoice' : null;
    if (bucket) {
      delete where.status;
      Object.assign(where, paymentBucketWhere(bucket));
    }
    if (onlyId !== null) where.id = onlyId;

    // 검색 = 워크스페이스 이름·slug + 주인 이름·이메일(구독 관리와 같은 함수)
    const bizOr = q ? await businessSearchOr(q) : null;
    const include = [
      {
        model: Business,
        attributes: ['id', 'name', 'brand_name', 'slug', 'created_at', 'trial_ends_at', 'subscription_status'],
        ...(bizOr || bucket ? { where: { ...(bizOr ? { [Op.or]: bizOr } : {}), ...(bucket ? LIVE_BIZ_WHERE : {}) } } : {}),
        required: !!q || !!bucket,
        include: [{ model: User, as: 'owner', attributes: OWNER_ATTRS, required: false }],
      },
      { model: Subscription, attributes: ['id', 'plan_code', 'cycle', 'status'] },
    ];

    const { rows, count } = await Payment.findAndCountAll({
      where, include, order: [['created_at', 'DESC'], ['id', 'DESC']],   // 같은 초에 생긴 행이 쪽 사이에서 겹치거나 빠지지 않게
      limit, offset, distinct: true,
    });

    // 환불 요청 행이 «체험 중 결제» 인지 — 처리 모드(trial/manual)를 화면이 고르지 않게 서버가 판정한다(처리와 같은 술어).
    const trialReq = await require('../services/refundRequest').trialRequestIds(rows);
    // 환불하면 무엇이 같이 바뀌는가(구독 해지·애드온 한도) — 처리와 같은 술어, 결제 완료 행만(docs/REFUND_CANCEL_DESIGN.md §5-1)
    const effects = await require('../services/refundRequest').refundEffects(rows);
    // 알림 크레딧 충전 행 — 지금 남은 충전분(읽기만, 만료면 0). 확인 창이 «남은 N / 쓴 M» 을 말하고, 쓴 게 있으면 그걸 알고 환불하게(Fable 완료 검증 B2).
    const creditLeft = new Map();
    {
      const bizIds = [...new Set(rows.filter((p) => p.kind === 'credit' && p.status === 'paid').map((p) => p.business_id))];
      if (bizIds.length) {
        const [bal] = await Subscription.sequelize.query('SELECT business_id, paid_remaining, paid_expires_at FROM messenger_credit_balances WHERE business_id IN (?)', { replacements: [bizIds] });
        const now = Date.now();
        for (const r of bal) creditLeft.set(r.business_id, (r.paid_expires_at && new Date(r.paid_expires_at).getTime() <= now) ? 0 : Number(r.paid_remaining || 0));
      }
    }
    // 체험 환불 행이면 같이 환불·취소될 애드온 청구(처리와 같은 술어 billing.trialPeriodAddonPayments) — 확인 창이 «같이 환불 n건 X원 · 같이 취소 n건» 을 말한다.
    const trialAddons = new Map();
    for (const p of rows) {
      if (!trialReq.has(p.id)) continue;
      const list = await require('../services/billing').trialPeriodAddonPayments(p);
      const paidL = list.filter((x) => x.status === 'paid');
      const pendL = list.filter((x) => x.status === 'pending');
      trialAddons.set(p.id, {
        paid_count: paidL.length, paid_total: paidL.filter((x) => x.currency === p.currency).reduce((acc, x) => acc + Number(x.amount || 0), 0),
        pending_count: pendL.length, notified_count: pendL.filter((x) => x.notify_paid_at).length,
        card_count: paidL.filter((x) => x.method === 'stripe' || x.method === 'card').length,
      });
    }

    // 누가·언제 가입·어떻게 생긴 청구인가(사용자 선택 / 체험 종료 전 자동 / 갱신 / 애드온)
    const origins = await paymentOrigins(rows);
    const dashUrl = await require('../services/adminPaymentView').stripeDashboardLinker();

    return paginatedResponse(res, rows.map((p) => ({
      id: p.id,
      business: businessInfo(p.Business),
      origin: origins.get(p.id) || null,
      subscription: p.Subscription ? {
        id: p.Subscription.id,
        plan_code: p.Subscription.plan_code,
        cycle: p.Subscription.cycle,
        status: p.Subscription.status,
      } : null,
      method: p.method,
      status: p.status,
      amount: Number(p.amount),
      currency: p.currency,
      cycle: p.cycle,
      period_start: p.period_start,
      period_end: p.period_end,
      payer_name: p.payer_name,
      payer_memo: p.payer_memo,
      // 고객 입금 통보 — 관리자가 확인할 차례인 행 (구독 관리와 같은 표시)
      notify_paid_at: p.notify_paid_at,
      notify_payer_name: p.notify_payer_name,
      paid_at: p.paid_at,
      refunded_at: p.refunded_at,
      refund_reason: p.refund_reason,
      cancel_reason: p.cancel_reason,
      // 매출 계상 여부 (운영 #275) — 행 단위로도 식별 가능해야 합계와 목록이 대조된다.
      is_revenue: p.is_revenue !== false,
      // Payment 는 timestamps 속성이 createdAt 이라 p.created_at 은 비어 있다(화면이 «발행: —» 였다)
      created_at: createdAtOf(p),
      // Day 8 — addon / 세금계산서 신규 필드
      kind: p.kind,
      addon_code: p.addon_code,
      addon_quantity: p.addon_quantity,
      tax_invoice_requested: p.tax_invoice_requested,
      tax_invoice_status: p.tax_invoice_status,
      tax_invoice_data: p.tax_invoice_data,
      tax_invoice_issued_at: p.tax_invoice_issued_at,
      // 체험 중 결제 환불 요청(docs/TRIAL_REFUND_DESIGN.md) — 계좌는 싣지 않는다(있는지만). 읽는 문은 refund-account 하나.
      refund_requested_at: p.refund_requested_at,
      refund_request_note: p.refund_request_note,
      refund_request_trial: trialReq.has(p.id),
      refund_cancels_subscription: !!(effects.get(p.id) || {}).cancels,
      refund_addon_units: (effects.get(p.id) || {}).addonUnits || null,
      refund_topup: (effects.get(p.id) || {}).topup || null,   // 한 번 충전 { kind, units, left }
      refund_credits: (effects.get(p.id) || {}).credits || null,
      refund_credits_left: (p.kind === 'credit' && p.status === 'paid') ? Math.min((effects.get(p.id) || {}).credits || 0, creditLeft.get(p.business_id) ?? 0) : null,
      refund_trial_addons: trialAddons.get(p.id) || null,
      has_refund_account: !!p.refund_account_enc,
      refund_kind: p.refund_kind,
      stripe_refund_id: p.stripe_refund_id,
      has_stripe_intent: !!p.stripe_payment_intent,
      stripe_dashboard_url: dashUrl(p, p.Business),
    })), count, { limit, page, offset });
  } catch (err) { next(err); }
});

// GET /api/admin/payments/summary — 카운트 + 합계
router.get('/payments/summary', async (req, res, next) => {
  try {
    const counts = await Payment.findAll({
      attributes: ['status', [Payment.sequelize.fn('COUNT', Payment.sequelize.col('id')), 'count']],
      group: ['status'],
      raw: true,
    });
    const out = { pending: 0, paid: 0, failed: 0, refunded: 0, canceled: 0, total: 0 };
    for (const c of counts) {
      out[c.status] = Number(c.count);
      out.total += Number(c.count);
    }
    // 할 일 탭 숫자(todo·refund_requested·tax_pending) — 목록 필터·사이드바 배지와 같은 술어
    Object.assign(out, await paymentBucketCounts());
    // 비매출(내부·테스터) 결제 건수 — 위 status 카운트에 섞여 있으므로 따로 노출한다.
    // 숨기지 않고 분리한다: admin 이 합계와 목록을 대조할 때 숫자가 안 맞아 보이면 안 된다.
    out.nonrevenue_paid = Number(await Payment.count({ where: { status: 'paid', is_revenue: false } }));

    // 이번 달 수익 (paid 중 실매출만) + 비매출 분리 (운영 #275)
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [monthRev, monthNonRev] = await Promise.all([
      Payment.sum('amount', { where: { status: 'paid', is_revenue: true, paid_at: { [Op.gte]: monthStart } } }),
      Payment.sum('amount', { where: { status: 'paid', is_revenue: false, paid_at: { [Op.gte]: monthStart } } }),
    ]);
    out.month_revenue = Number(monthRev || 0);
    out.month_nonrevenue = Number(monthNonRev || 0);
    return successResponse(res, out);
  } catch (err) { next(err); }
});

// POST /api/admin/payments/:id/refund — 환불 처리
// 환불 — services/refund.refundPayment 한 함수, 두 모드(docs/TRIAL_REFUND_DESIGN.md §4).
//   body { mode: 'manual'(기본 — 옛 호출 무변경: 결제만 refunded) | 'trial'(체험 중 결제 — 구독·워크스페이스를 체험으로 되돌림),
//          via_stripe: boolean(기본 false — 켜면 Stripe 로 실제 카드 환불), reason,
//          refunded_outside: boolean — 카드 결제를 Stripe 없이 기록할 때 «이미 대시보드에서 돌려줬다» 확인(없으면 409) }
// audit-exempt: 감사는 서비스 안 writeAudit(payment.refunded) 한 곳
router.post('/payments/:id/refund', async (req, res, next) => {
  try {
    const mode = req.body?.mode === 'trial' ? 'trial' : 'manual';
    const r = await require('../services/refund').refundPayment({
      paymentId: Number(req.params.id), mode,
      reason: req.body?.reason, viaStripe: req.body?.via_stripe === true, refundedOutside: req.body?.refunded_outside === true,
      keepSubscription: mode === 'manual' && req.body?.keep_subscription === true,
      cancelNotifiedAddons: mode === 'trial' && req.body?.cancel_notified_addons === true,
      allowCreditPartial: mode === 'manual' && req.body?.allow_credit_partial === true,   // 알림 크레딧 — 일부 쓴 충전분을 알고 환불(남은 만큼만 거둠)
      adminUserId: req.user.id, actor: { userId: req.user.id, ip: req.ip },
    });
    if (mode === 'manual') require('../services/refundRequest').notifyAfterManualRefund(r);   // 대표 알림(§5-6)
    return successResponse(res, {
      refunded: true, already_refunded: !!r.alreadyRefunded, refunded_at: r.payment.refunded_at,
      restored_to: r.restoredTo || null, stripe_refund_id: r.stripeRefundId || null, addon_units_removed: r.addonUnitsRemoved ?? null, credits_removed: r.creditsRemoved ?? null,
      addon_refunded_ids: r.addonRefundedIds || [], addon_canceled_ids: r.addonCanceledIds || [],
    }, 'refunded');
  } catch (err) {
    if (err.statusCode) {
      if (err.detail) return res.status(err.statusCode).json({ success: false, message: err.code || err.message, detail: err.detail });
      return errorResponse(res, err.code || err.message, err.statusCode);
    }
    next(err);
  }
});

// ═════════════════════════════════════════════════════════════
// Day 10 — addon Payment mark-paid + 세금계산서 발행 (admin)
// ═════════════════════════════════════════════════════════════

// POST /admin/payments/:id/mark-paid — kind 자동 판별 (plan 또는 addon)
//   body: { payer_name?, payer_memo?, tax_invoice? }
// audit-exempt: 감사는 서비스 안 — 플랜 billing.markPaymentPaid(`payment.paid`) · 애드온 addonBilling.markAddonPaid(`addon_payment_paid`) · 크레딧 creditPurchase.markCreditPaid(`messenger_credit.paid`)
router.post('/payments/:id/mark-paid', async (req, res, next) => {
  try {
    const p = await Payment.findByPk(req.params.id);
    if (!p) return errorResponse(res, 'payment_not_found', 404);
    if (p.status === 'paid') return successResponse(res, { already_paid: true, payment: p.toJSON() });
    if (p.status !== 'pending') return errorResponse(res, 'invalid_state', 400);

    const taxInvoice = req.body?.tax_invoice && req.body.tax_invoice.biz_no ? req.body.tax_invoice : null;
    // 종류별 착지는 services/paymentLanding 한 곳(플랜 markPaymentPaid · 애드온 markAddonPaid · 알림 크레딧 markCreditPaid)
    const result = await require('../services/paymentLanding').markPaidByKind(p, {
      markedByUserId: req.user.id, payerName: req.body?.payer_name, payerMemo: req.body?.payer_memo,
      taxInvoice, source: 'admin', actor: { userId: req.user.id, ip: req.ip },
    });
    // 감사는 서비스 안 한 곳이다 — 플랜 결제는 billing.markPaymentPaid(`payment.paid`),
    //   애드온은 addonBilling.markAddonPaid(`addon_payment_paid`). 둘 다 트랜잭션 안 writeAudit. 여기서 또 쓰면 두 줄이 된다.
    return successResponse(res, result, 'marked_paid');
  } catch (err) { next(err); }
});

// POST /admin/payments/:id/cancel-topup — 끝내 입금되지 않은 한 번 충전 닫기
// audit-exempt: 감사는 서비스 안 usageTopup.cancelUnpaid(`usage_topup.cancel`) 한 곳
router.post('/payments/:id/cancel-topup', async (req, res, next) => {
  try {
    return successResponse(res, await require('../services/usageTopup').cancelUnpaid({ paymentId: Number(req.params.id), by: 'platform', userId: req.user.id, ip: req.ip }));
  } catch (err) { return err.statusCode ? errorResponse(res, err.code, err.statusCode) : next(err); }
});

// POST /admin/payments/:id/issue-tax-invoice — 세금계산서 발행 마킹
//   현재: Payment.tax_invoice_status='issued' 수동 마킹 + AuditLog. 팝빌 자동 발행은 다음 사이클.
//   body: { issued_by? — 발행 시스템 ('manual'|'popbill'), reference? }
router.post('/payments/:id/issue-tax-invoice', async (req, res, next) => {
  try {
    const p = await Payment.findByPk(req.params.id);
    if (!p) return errorResponse(res, 'payment_not_found', 404);
    if (p.status !== 'paid') return errorResponse(res, 'only_paid_can_issue', 400);
    if (!p.tax_invoice_data || !p.tax_invoice_data.biz_no) return errorResponse(res, 'no_tax_invoice_data', 400);
    if (p.tax_invoice_status === 'issued') return successResponse(res, { already_issued: true });

    const now = new Date();
    await p.update({
      tax_invoice_status: 'issued',
      tax_invoice_issued_at: now,
      tax_invoice_error: null,
    });
    require('../services/auditService').logAudit(req, {
      action: 'admin.payment.tax_invoice_issued',
      targetType: 'payment',
      targetId: p.id,
      newValue: { biz_no: p.tax_invoice_data.biz_no, issued_by: req.body?.issued_by || 'manual', reference: req.body?.reference || null },
    });
    return successResponse(res, { issued: true, issued_at: now });
  } catch (err) { next(err); }
});

// POST /admin/payments/:id/tax-invoice-failed — 발행 실패 마킹 (수동 또는 자동)
router.post('/payments/:id/tax-invoice-failed', async (req, res, next) => {
  try {
    const p = await Payment.findByPk(req.params.id);
    if (!p) return errorResponse(res, 'payment_not_found', 404);
    const error = String(req.body?.error || '발행 실패').slice(0, 500);
    await p.update({ tax_invoice_status: 'failed', tax_invoice_error: error });
    require('../services/auditService').logAudit(req, {
      action: 'admin.payment.tax_invoice_failed',
      targetType: 'payment', targetId: p.id, newValue: { error },
    });
    return successResponse(res, { failed: true });
  } catch (err) { next(err); }
});

// GET /admin/payments/pending-tax-invoices — 발행 대기 결제 목록
router.get('/payments/pending-tax-invoices', async (req, res, next) => {
  try {
    const rows = await Payment.findAll({
      where: { status: 'paid', tax_invoice_status: 'requested' },
      order: [['paid_at', 'DESC']],
      limit: 200,
    });
    return successResponse(res, rows.map(p => ({
      id: p.id,
      business_id: p.business_id,
      kind: p.kind,
      amount: Number(p.amount),
      currency: p.currency,
      paid_at: p.paid_at,
      tax_invoice_data: p.tax_invoice_data,
      tax_invoice_status: p.tax_invoice_status,
    })));
  } catch (err) { next(err); }
});

module.exports = router;
