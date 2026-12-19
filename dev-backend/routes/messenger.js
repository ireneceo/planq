// 메신저(카카오톡·WhatsApp) 알림 — 내 번호 연결·설정 (설계 docs/messenger-integration/STEP1_OUTBOUND_NOTIFY_DESIGN.md).
//   모두 본인 것만(authenticateToken). 연결은 직원 계정만(고객·게스트 403). 번호 전체는 응답에 싣지 않는다.
//   GET    /api/messenger                  — 채널 준비·내 연결(가린 번호)·설정·보낼 수 있는 종류
//   POST   /api/messenger/:channel/start   — { phone, consent } 그 메신저로 6자리 코드 발송 (외부 발송 — 화면이 번호를 적어 확인받는다)
//   POST   /api/messenger/:channel/confirm — { code } 연결
//   DELETE /api/messenger/:channel         — 끊기(즉시 발송 0)
//   PUT    /api/messenger/settings         — { delay_min: 1|5|30, quiet_on, account_on(결제·체험 안내 — 대표, 기본 켬) }
//   GET    /api/messenger/workspace/:businessId — 이 워크스페이스 업무 알림(선택 기능) 켜짐·이 달 포함량·크레딧·내 번호 1통 차감 · 대표면 이 달 발송 수
//   PUT    /api/messenger/workspace/:businessId — { enabled } 대표만 (docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-1·12)
//   POST   /api/messenger/workspace/:businessId/credit-orders — { pack } 대표만 · 충전 주문(S2 — 입금 확인·카드 웹훅 때만 적립)
//   DELETE /api/messenger/workspace/:businessId/credit-orders/:paymentId — 대표만 · 입금 통보 전 주문 취소
//   (결제는 기존 /api/plan/:biz/payments/:pid/stripe-checkout · notify-paid 를 그대로 — 크레딧 주문은 대표만)
const express = require('express');
const router = express.Router();
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { perUserLimiter } = require('../middleware/costGuard');
const contacts = require('../services/messenger/contacts');
const { configured } = require('../services/messenger/providers');
const { templateId } = require('../services/messenger/templates');
const { MESSENGER_KINDS, OPT_IN_CHANNELS } = require('../services/notificationPrefs');
const { writeAudit } = require('../services/auditService');

const CHANNEL_OK = (ch) => OPT_IN_CHANNELS.includes(ch);
const startLimiter = perUserLimiter('messenger-start', { windowMs: 60 * 1000, max: 3 });
const confirmLimiter = perUserLimiter('messenger-confirm', { windowMs: 60 * 1000, max: 10 });

async function settingsOf(userId) {
  const { MessengerSetting } = require('../models');
  const s = await MessengerSetting.findByPk(userId);
  return { delay_min: s ? s.delay_min : 5, quiet_on: s ? !!s.quiet_on : false, account_on: s ? s.account_on !== false : true };
}

router.get('/', authenticateToken, async (req, res, next) => {
  try {
    const out = {};
    for (const ch of OPT_IN_CHANNELS) {
      const c = await contacts.activeContact(req.user.id, ch);
      // 연결(인증 코드)까지 되는가 — 인증 양식이 있어야 «연결하기» 가 열린다(Fable 차단 1)
      out[ch] = { ready: configured(ch) && !!templateId(ch, 'verify'), contact: contacts.publicView(c) };
    }
    return successResponse(res, {
      channels: out,
      settings: await settingsOf(req.user.id),
      kinds: MESSENGER_KINDS,
      eligible: await contacts.isEligibleAccount(req.user.id),
      is_owner: await contacts.isOwnerSomewhere(req.user.id),
    });
  } catch (err) { next(err); }
});

// audit-exempt: 코드 요청은 messenger_verify_logs 에 남는다(번호는 해시만) — 연결이 되는 순간(confirm)에 감사 기록
router.post('/:channel/start', authenticateToken, startLimiter, async (req, res, next) => {
  try {
    const ch = req.params.channel;
    if (!CHANNEL_OK(ch)) return errorResponse(res, 'invalid_channel', 400);
    const r = await contacts.startConnect({
      userId: req.user.id, channel: ch, phoneInput: req.body?.phone, consent: req.body?.consent === true,
      lang: req.user.language === 'en' ? 'en' : 'ko',
    });
    if (r.error) return errorResponse(res, r.error, r.status);
    return successResponse(res, r);
  } catch (err) { next(err); }
});

router.post('/:channel/confirm', authenticateToken, confirmLimiter, async (req, res, next) => {
  try {
    const ch = req.params.channel;
    if (!CHANNEL_OK(ch)) return errorResponse(res, 'invalid_channel', 400);
    const r = await contacts.confirmConnect({ userId: req.user.id, channel: ch, code: req.body?.code, ioApp: req.app });
    if (r.error) return res.status(r.status).json({ success: false, message: r.error, ...(r.attempts_left != null ? { attempts_left: r.attempts_left } : {}) });
    await writeAudit({ userId: req.user.id, action: 'messenger.connect', targetType: 'messenger_contact', newValue: { channel: ch, phone: r.contact.phone_masked } }).catch(() => {});
    return successResponse(res, r.contact);
  } catch (err) { next(err); }
});

router.delete('/:channel', authenticateToken, async (req, res, next) => {
  try {
    const ch = req.params.channel;
    if (!CHANNEL_OK(ch)) return errorResponse(res, 'invalid_channel', 400);
    const n = await contacts.revoke({ userId: req.user.id, channel: ch, reason: 'user' });
    if (n) await writeAudit({ userId: req.user.id, action: 'messenger.disconnect', targetType: 'messenger_contact', newValue: { channel: ch } }).catch(() => {});
    return successResponse(res, { channel: ch, revoked: n });
  } catch (err) { next(err); }
});

// audit-exempt: 본인 메신저 알림 지연·조용한 시간(알림 설정과 같은 수준)
// audit-exempt: 내 알림 지연·밤 시간 선호(알림 설정 표와 같은 개인 설정)
router.put('/settings', authenticateToken, async (req, res, next) => {
  try {
    const { MessengerSetting } = require('../models');
    const delay = Number(req.body?.delay_min);
    if (req.body?.delay_min != null && !MessengerSetting.DELAYS.includes(delay)) return errorResponse(res, 'invalid_delay', 400);
    const cur = await settingsOf(req.user.id);
    const next_ = {
      delay_min: req.body?.delay_min != null ? delay : cur.delay_min,
      quiet_on: req.body?.quiet_on != null ? !!req.body.quiet_on : cur.quiet_on,
      account_on: req.body?.account_on != null ? !!req.body.account_on : cur.account_on,
    };
    await MessengerSetting.upsert({ user_id: req.user.id, ...next_ });
    return successResponse(res, next_);
  } catch (err) { next(err); }
});

// ─── 워크스페이스 업무 알림(선택 기능 · 기본 꺼짐) ───
// 대표 판정 — services/messenger/creditPurchase.isRealOwner 한 벌(켜기·충전 같이)
const { isRealOwner } = require('../services/messenger/creditPurchase');

async function workspaceView(req, businessId) {
  const { paidStatus } = require('../services/messenger/paid');
  const credits = require('../services/messenger/credits');
  const rates = require('../config/messengerRates');
  const { Business } = require('../models');
  const biz = await paidStatus(businessId);
  const row = await Business.findByPk(businessId, { attributes: ['messenger_alerts_enabled_at'] });
  const owner = await isRealOwner(req.user.id, businessId);
  const bal = await credits.status({ businessId, planCode: biz.paid ? biz.planCode : 'free' });
  // 내 연결 번호마다 «1통 N크레딧» · 단가표에 없는 나라는 «아직 지원 안 함»(§3-12)
  const mine = {};
  for (const ch of OPT_IN_CHANNELS) {
    const c = await contacts.activeContact(req.user.id, ch);
    if (!c) continue;
    const r = rates.rateFor(ch, c.phone_e164);
    mine[ch] = r ? { supported: true, credits_per_alert: r.credits, country: r.country } : { supported: false };
  }
  const out = {
    business_id: businessId,
    enabled: biz.enabled,
    enabled_at: row ? row.messenger_alerts_enabled_at : null,
    is_owner: owner,
    paid: biz.paid,
    blocked_reason: biz.paid ? null : biz.reason,   // trial · not_paid_plan · no_plan — 체험·무료는 0통(정책 3)
    plan_code: biz.planCode,
    credits: bal,
    tier_credits: rates.TIER_CREDITS,
    my_numbers: mine,
  };
  if (owner) {
    out.month = await require('../services/messenger/usage').workspaceMonth(businessId);
    out.topup = await topupView(businessId, biz);
  }
  return out;
}

// 충전(S2) — 대표에게만 · 묶음 가격은 이 워크스페이스 청구 통화로 · 열린 주문 하나 · 쓸 수 있는가(유료 ∧ 면제 아님)
async function topupView(businessId, biz) {
  const cp = require('../services/messenger/creditPurchase');
  const rates = require('../config/messengerRates');
  const billing = require('../services/billing');
  const exempt = await billing.isBillingExempt(businessId);
  const { currency } = await require('../services/addonBilling').addonCurrencyContext(businessId);
  const pending = await cp.pendingOrder(businessId);
  let stripeEnabled = false;
  try { stripeEnabled = await require('../services/stripeService').isStripeEnabled('platform'); } catch { stripeEnabled = false; }
  const open = cp.salesOpen();
  return {
    available: open && !!biz.paid && !exempt,
    blocked_reason: !open ? 'sales_closed' : exempt ? 'billing_exempt' : (biz.paid ? null : biz.reason),
    currency,
    packs: cp.packsFor(currency),
    valid_months: rates.PAID_VALID_MONTHS,
    refund_days: cp.REFUND_DAYS,
    bank_transfer: currency === 'KRW',
    card: stripeEnabled,
    order: cp.orderView(pending),
  };
}

const orderLimiter = perUserLimiter('messenger-credit-order', { windowMs: 60 * 1000, max: 10 });

function sendErr(res, e, next) {
  if (e && e.code && e.statusCode) return errorResponse(res, e.code, e.statusCode);
  return next(e);
}

// POST /api/messenger/workspace/:businessId/credit-orders — { pack } 대표만 · 결제 대기 주문(입금 확인 때만 적립)
// audit-exempt: 감사는 서비스 안 — creditPurchase.createOrder(`messenger_credit.order`, 트랜잭션 안 writeAudit)
router.post('/workspace/:businessId/credit-orders', authenticateToken, checkBusinessAccess, orderLimiter, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await isRealOwner(req.user.id, businessId))) return errorResponse(res, 'owner_only', 403);
    const pack = String(req.body?.pack || '');
    const cp = require('../services/messenger/creditPurchase');
    const r = await cp.createOrder({ businessId, packCode: pack, userId: req.user.id });
    try { req.app.get('io')?.to(`business:${businessId}`).emit('messenger:workspace', { business_id: businessId }); } catch { /* 화면 복귀 재조회가 메운다 */ }
    return successResponse(res, { order: cp.orderView(r.payment), replaced: r.replaced, workspace: await workspaceView(req, businessId) });
  } catch (err) { return sendErr(res, err, next); }
});

// DELETE /api/messenger/workspace/:businessId/credit-orders/:paymentId — 대표만 · 입금 통보 전 주문만
// audit-exempt: 감사는 서비스 안 — creditPurchase.cancelOrder(`messenger_credit.order_cancel`)
router.delete('/workspace/:businessId/credit-orders/:paymentId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await isRealOwner(req.user.id, businessId))) return errorResponse(res, 'owner_only', 403);
    await require('../services/messenger/creditPurchase').cancelOrder({ businessId, paymentId: Number(req.params.paymentId), userId: req.user.id });
    try { req.app.get('io')?.to(`business:${businessId}`).emit('messenger:workspace', { business_id: businessId }); } catch { /* noop */ }
    return successResponse(res, { canceled: true, workspace: await workspaceView(req, businessId) });
  } catch (err) { return sendErr(res, err, next); }
});

router.get('/workspace/:businessId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    return successResponse(res, await workspaceView(req, Number(req.params.businessId)));
  } catch (err) { next(err); }
});

router.put('/workspace/:businessId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (typeof req.body?.enabled !== 'boolean') return errorResponse(res, 'invalid_enabled', 400);
    if (!(await isRealOwner(req.user.id, businessId))) return errorResponse(res, 'owner_only', 403);
    const { Business } = require('../models');
    const b = await Business.findByPk(businessId, { attributes: ['id', 'messenger_alerts_enabled'] });
    if (!b) return errorResponse(res, 'not_found', 404);
    const was = !!b.messenger_alerts_enabled;
    if (was !== req.body.enabled) {
      await Business.update(
        req.body.enabled
          ? { messenger_alerts_enabled: true, messenger_alerts_enabled_by: req.user.id, messenger_alerts_enabled_at: new Date() }
          : { messenger_alerts_enabled: false },
        { where: { id: businessId } },
      );
      await writeAudit({ userId: req.user.id, businessId, action: 'messenger.workspace_toggle', targetType: 'business', targetId: businessId, oldValue: { enabled: was }, newValue: { enabled: req.body.enabled } }).catch(() => {});
      // 같은 워크스페이스의 열린 설정 화면이 다시 읽게 — 신호만(rules/realtime)
      try { req.app.get('io')?.to(`business:${businessId}`).emit('messenger:workspace', { business_id: businessId }); } catch { /* 신호 실패는 화면 복귀 재조회가 메운다 */ }
    }
    return successResponse(res, await workspaceView(req, businessId));
  } catch (err) { next(err); }
});

module.exports = router;
