// 메신저 알림 크레딧 충전(S2) — 주문 · 확정(착지) · 환불 자격 한 곳 (설계 docs/messenger-integration/STEP1_CREDITS_DESIGN.md §3-9·10 · §7)
//   · 주문 = Payment(kind 'credit', cycle 'once', subscription_id NULL) — 묶음은 line_items[0] {kind:'credit', code, credits} 스냅샷.
//     플랜 갱신·구독 기간 계산은 kind 'plan' 만 보므로 이 결제는 그쪽에 섞이지 않는다.
//   · 잔액은 **입금 확인(paid) 순간에만** 늘어난다 — markCreditPaid 한 곳(관리자 입금 확인·Stripe 웹훅이 services/paymentLanding 을 거쳐 여기로).
//     결제 행 잠금 → 잔액 행 잠금(credits.grantPurchaseInTx) · 원장 UNIQUE(purchase, payment, id) = 두 번 눌러도 1번.
//   · 대표만 · 유료 플랜만(체험·무료 0 — Irene 정책 3) · 결제 면제(내부)는 팔지 않는다(필요하면 관리자 손 조정).
//   · 한 워크스페이스에 열린 주문은 하나 — 새 주문은 묶이지 않은 옛 주문을 닫는다. 입금 통보·카드 결제창이 걸린 주문은 못 닫는다(409).
//   · 환불 자격(고객 요청) = 결제 7일 안 ∧ 그 묶음 크레딧이 충전분 잔액에 그대로(Irene 12-19 «권고대로» — 설계 §5 4번). 그 밖은 관리자 판단.
const { Op } = require('sequelize');
const R = require('../../config/messengerRates');

const REFUND_DAYS = 7;

// 판매 스위치 — 기본 꺼짐(Fable 완료 검증 B3: 약관(유효기간·환불) 확인 전·실발송(S3) 전에 배포만으로 팔리지 않게).
//   켜기 = 서버 .env MESSENGER_CREDIT_SALES=1(재시작) — 약관 제3조·제4조 알림 크레딧 조항이 운영에 나간 뒤 7일 이상(제13조) · Irene 확인 · S3 뒤(D60). 꺼져 있으면 화면은 «충전 준비 중» · 주문 409. 이미 산 크레딧·입금 확인·환불은 그대로 된다.
const salesOpen = () => process.env.MESSENGER_CREDIT_SALES === '1';

function err(code, statusCode = 409) { const e = new Error(code); e.code = code; e.statusCode = statusCode; return e; }

const packOf = (pay) => {
  const l = Array.isArray(pay && pay.line_items) ? pay.line_items.find((x) => x && x.kind === 'credit') : null;
  return l ? { code: l.code, credits: Number(l.credits) || 0 } : { code: pay && pay.addon_code, credits: Number(pay && pay.addon_quantity) || 0 };
};

function packsFor(currency) {
  return Object.values(R.CREDIT_PACKS).map((p) => ({
    code: p.code, credits: p.credits, currency, price: p.price[currency] != null ? p.price[currency] : null,
  })).filter((p) => p.price != null);
}

const isFrozen = (pay) => !!(pay.notify_paid_at || pay.stripe_session_id);

function orderView(pay) {
  if (!pay) return null;
  const pk = packOf(pay);
  return {
    payment_id: pay.id, pack: pk.code, credits: pk.credits, amount: Number(pay.amount), currency: pay.currency,
    method: pay.method, status: pay.status, notified: !!pay.notify_paid_at, card_open: !!pay.stripe_session_id,
    created_at: pay.created_at || pay.createdAt || null,
  };
}

async function pendingOrder(businessId) {
  const { Payment } = require('../../models');
  return Payment.findOne({ where: { business_id: businessId, kind: 'credit', status: 'pending' }, order: [['id', 'DESC']] });
}

// 카드 결제창이 열려 있으면 먼저 닫는다(트랜잭션 밖) — 닫을 수 없으면(이미 결제 완료·확인 실패) 주문을 그대로 둔다.
async function releaseCardWindow(pay) {
  if (!pay.stripe_session_id) return true;
  try {
    const { getStripeForMerchant } = require('../stripeService');
    const stripe = await getStripeForMerchant('platform');
    const s = await stripe.checkout.sessions.retrieve(pay.stripe_session_id);
    if (s && s.status === 'open') await stripe.checkout.sessions.expire(pay.stripe_session_id);
    else if (!s || s.status !== 'expired') return false;
  } catch (e) {
    if (e && e.code === 'STRIPE_NOT_CONFIGURED') { /* 키가 없으면 열린 창도 결제될 수 없다 */ } else { console.warn('[credit order] stripe expire failed', e.message); return false; }
  }
  const { Payment } = require('../../models');
  await Payment.update({ stripe_session_id: null }, { where: { id: pay.id, status: 'pending', stripe_session_id: pay.stripe_session_id } });
  pay.stripe_session_id = null;
  return true;
}

/** 주문 — { payment, replaced:[ids] } */
async function createOrder({ businessId, packCode, userId, taxInvoice = null }) {
  const pack = Object.prototype.hasOwnProperty.call(R.CREDIT_PACKS, packCode) ? R.CREDIT_PACKS[packCode] : null;   // __proto__ 같은 키로 500 나지 않게(Fable 비차단 1)
  if (!pack) throw err('invalid_pack', 400);
  if (!salesOpen()) throw err('credit_sales_closed', 409);
  const ps = await require('./paid').paidStatus(businessId);
  if (!ps.paid) throw err(ps.reason === 'trial' ? 'trial_no_messenger' : 'not_paid_plan', 409);
  const billing = require('../billing');
  if (await billing.isBillingExempt(businessId)) throw err('billing_exempt', 409);
  const { currency } = await require('../addonBilling').addonCurrencyContext(businessId);
  const price = pack.price[currency];
  if (price == null) throw err('currency_not_supported', 400);

  // 옛 열린 주문 — 카드 창은 트랜잭션 전에 닫아 본다(못 닫으면 아래에서 409)
  const prev = await pendingOrder(businessId);
  if (prev && prev.stripe_session_id && !prev.notify_paid_at) await releaseCardWindow(prev);

  const { sequelize } = require('../../config/database');
  const { Payment } = require('../../models');
  const replaced = [];
  const pay = await sequelize.transaction(async (t) => {
    // 같은 워크스페이스 주문을 한 줄로 세운다 — 업체 행을 잠그지 않는다(Fable 완료 검증 B1: 업체 → 결제 순서가 기존 결제 → 업체 경로와 엇갈려 교착).
    //   이름 잠금(GET_LOCK)은 InnoDB 행 잠금 순서에 끼지 않는다 · 같은 연결(트랜잭션)에서 잡고 끝에 놓는다. 그 뒤 결제 행만 잠근다(결제가 먼저 — 다른 경로와 같은 순서).
    const [[g]] = await sequelize.query('SELECT GET_LOCK(?, 5) AS g', { replacements: [`planq_credit_order_${businessId}`], transaction: t });
    if (!g || Number(g.g) !== 1) throw err('credit_order_busy', 409);
    try {
    const open = await Payment.findAll({ where: { business_id: businessId, kind: 'credit', status: 'pending' }, transaction: t, lock: t.LOCK.UPDATE });
    if (open.some(isFrozen)) throw err('credit_order_in_progress', 409);
    for (const o of open) {
      await o.update({ status: 'canceled', cancel_reason: 'credit_reorder' }, { transaction: t });
      replaced.push(o.id);
    }
    const taxFields = (taxInvoice && taxInvoice.biz_no) ? {
      tax_invoice_requested: true,
      tax_invoice_data: {
        biz_no: String(taxInvoice.biz_no || '').slice(0, 20), biz_name: String(taxInvoice.biz_name || '').slice(0, 200),
        ceo_name: String(taxInvoice.ceo_name || '').slice(0, 80), address: String(taxInvoice.address || '').slice(0, 500),
        email: String(taxInvoice.email || '').slice(0, 200),
      },
      tax_invoice_status: 'requested',
    } : {};
    const p = await Payment.create({
      business_id: businessId, subscription_id: null, kind: 'credit', addon_code: pack.code, addon_quantity: pack.credits,
      method: 'bank_transfer', status: 'pending', amount: price, currency, cycle: 'once',
      line_items: [{ kind: 'credit', code: pack.code, label: `메신저 알림 크레딧 ${pack.credits}`, credits: pack.credits, quantity: 1, unit_price: price, amount: price }],
      created_by: userId || null, ...taxFields,
    }, { transaction: t });
    await require('../auditService').writeAudit({
      userId, businessId, action: 'messenger_credit.order', targetType: 'payment', targetId: p.id,
      newValue: { pack: pack.code, credits: pack.credits, amount: price, currency, replaced },
    }, { transaction: t });
    return p;
    } finally {
      await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [`planq_credit_order_${businessId}`], transaction: t }).catch(() => null);
    }
  });
  return { payment: pay, replaced };
}

/** 대표가 주문 취소 — 입금 통보한 주문은 못 닫는다(관리자가 본다) · 카드 창은 먼저 닫아 본다 */
async function cancelOrder({ businessId, paymentId, userId }) {
  const { Payment } = require('../../models');
  const pay = await Payment.findOne({ where: { id: paymentId, business_id: businessId, kind: 'credit' } });
  if (!pay) throw err('payment_not_found', 404);
  if (pay.status !== 'pending') throw err('invalid_state', 409);
  if (pay.notify_paid_at) throw err('credit_order_notified', 409);
  if (pay.stripe_session_id && !(await releaseCardWindow(pay))) throw err('card_payment_in_progress', 409);
  const [n] = await Payment.update({ status: 'canceled', cancel_reason: 'owner_cancel' },
    { where: { id: pay.id, status: 'pending', notify_paid_at: null, stripe_session_id: null } });
  if (n !== 1) throw err('invalid_state', 409);
  await require('../auditService').writeAudit({
    userId, businessId, action: 'messenger_credit.order_cancel', targetType: 'payment', targetId: pay.id,
    newValue: { pack: packOf(pay).code, amount: Number(pay.amount), currency: pay.currency },
  });
  return { canceled: true };
}

/** 착지 — 입금 확인(관리자)·카드 웹훅. 멱등: 이미 paid 면 { alreadyPaid } · 원장 UNIQUE 가 두 번째 적립을 막는다. */
async function markCreditPaid({ paymentId, markedByUserId = null, payerName, payerMemo, taxInvoice, source = 'manual', actor = null }) {
  const { Payment } = require('../../models');
  const pre = await Payment.findByPk(paymentId);
  if (!pre) throw err('payment_not_found', 404);
  if (pre.kind !== 'credit') throw err('not_credit_payment', 400);
  if (pre.status === 'paid') return { payment: pre, alreadyPaid: true };
  if (pre.status !== 'pending') throw err('invalid_state', 400);
  const pk = packOf(pre);
  if (!pk.credits) throw err('credit_pack_invalid', 409);
  const credits = require('./credits');
  await credits.ensureRow(pre.business_id);                 // 잔액 행은 트랜잭션 밖에서(교착 방지 — credits.js 머리말)
  const planCode = await credits.planCodeFor(pre.business_id);
  const isRevenue = !(await require('../billing').isBillingExempt(pre.business_id));

  const { sequelize } = require('../../config/database');
  let grant = null;
  const out = await sequelize.transaction(async (t) => {
    const pay = await Payment.findByPk(paymentId, { transaction: t, lock: t.LOCK.UPDATE });
    if (pay.status === 'paid') return { payment: pay, alreadyPaid: true };
    if (pay.status !== 'pending') throw err('invalid_state', 400);
    const now = new Date();
    const taxFields = (taxInvoice && taxInvoice.biz_no) ? {
      tax_invoice_requested: true,
      tax_invoice_data: {
        biz_no: String(taxInvoice.biz_no || '').slice(0, 20), biz_name: String(taxInvoice.biz_name || '').slice(0, 200),
        ceo_name: String(taxInvoice.ceo_name || '').slice(0, 80), address: String(taxInvoice.address || '').slice(0, 500),
        email: String(taxInvoice.email || '').slice(0, 200),
      },
      tax_invoice_status: 'requested',
    } : {};
    await pay.update({
      status: 'paid', paid_at: now, marked_by: markedByUserId || null, marked_at: now,
      payer_name: payerName ? String(payerName).slice(0, 80) : pay.payer_name,
      payer_memo: payerMemo ? String(payerMemo).slice(0, 255) : pay.payer_memo,
      is_revenue: isRevenue, ...taxFields,
    }, { transaction: t });
    grant = await credits.grantPurchaseInTx({ t, businessId: pay.business_id, paymentId: pay.id, credits: pk.credits, planCode, now });
    await require('../auditService').writeAudit({
      userId: (actor && actor.userId) || markedByUserId || null, businessId: pay.business_id,
      action: 'messenger_credit.paid', targetType: 'payment', targetId: pay.id, ipAddress: (actor && actor.ip) || null,
      newValue: { pack: pk.code, credits: pk.credits, granted: grant.granted, paid_remaining: grant.paid_remaining,
        amount: Number(pay.amount), currency: pay.currency, method: pay.method, source },
    }, { transaction: t });
    return { payment: pay, granted: grant.granted };
  });
  if (out.alreadyPaid) return out;

  setImmediate(() => afterPaid(out.payment, pk).catch((e) => console.warn('[credit paid notify]', e.message)));
  return out;
}

async function afterPaid(pay, pk) {
  try { const io = global.__planqIo; if (io) io.to(`business:${pay.business_id}`).emit('messenger:workspace', { business_id: pay.business_id }); } catch { /* 신호 실패는 화면 복귀 재조회가 메운다 */ }
  const { notifyPlatformAdmins, APP_URL } = require('../platformNotify');
  const amountStr = require('../money').formatMoney(pay.amount, pay.currency, 'ko');
  notifyPlatformAdmins({
    eventKind: 'payment',
    title: `알림 크레딧 충전 확인 — ${pk.credits} (${amountStr})${pay.is_revenue ? '' : ' · 비매출(내부/테스터)'}`,
    body: `결제 #${pay.id} (메신저 알림 크레딧 ${pk.code}) paid. 워크스페이스 ID ${pay.business_id}.`,
    link: `${APP_URL}/admin/payments?payment=${pay.id}`, ctaLabel: '결제 보기', relatedEntityId: pay.id,
  }).catch(() => null);
  const { Business, BusinessMember, User } = require('../../models');
  const owners = await BusinessMember.findAll({ where: { business_id: pay.business_id, role: 'owner', removed_at: null }, attributes: ['user_id'] });
  const ids = owners.map((o) => o.user_id).filter(Boolean);
  if (!ids.length) return;
  const biz = await Business.findByPk(pay.business_id, { attributes: ['name', 'brand_name'] });
  const users = await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'language'] });
  const { notify } = require('../../routes/notifications');
  for (const u of users) {
    const en = u.language === 'en';
    await notify({
      userId: u.id, businessId: pay.business_id, eventKind: 'payment',
      title: en ? `${pk.credits} messenger alert credits added` : `메신저 알림 크레딧 ${pk.credits} 충전됐습니다`,
      body: en ? 'Credits are used after this month\'s included amount and stay valid for 12 months from your last top-up.'
        : '이번 달 포함량을 다 쓴 뒤에 쓰이고, 마지막 충전일부터 12개월 동안 쓸 수 있습니다.',
      link: '/business/settings/notifications', ctaLabel: en ? 'Notification settings' : '알림 설정',
      workspaceName: (biz && (biz.brand_name || biz.name)) || null,
      entityType: 'payment', entityId: pay.id, skipChannels: ['email'], suppressEscalation: true,
    }).catch(() => null);
  }
}

/** 고객 환불 요청 자격 — 결제 7일 안 ∧ 그 묶음 크레딧이 충전분 잔액에 그대로 남아 있음 */
async function refundability(pay, { now = new Date() } = {}) {
  if (!pay || pay.kind !== 'credit') return { eligible: false, reason: 'not_credit_payment' };
  if (pay.status !== 'paid' || !pay.paid_at) return { eligible: false, reason: 'not_paid' };
  if (now.getTime() - new Date(pay.paid_at).getTime() > REFUND_DAYS * 86400e3) return { eligible: false, reason: 'credit_refund_window_passed' };
  const pk = packOf(pay);
  const credits = require('./credits');
  const bal = await credits.status({ businessId: pay.business_id, planCode: await credits.planCodeFor(pay.business_id) });
  if (bal.paid_remaining < pk.credits) return { eligible: false, reason: 'credit_already_used', paid_remaining: bal.paid_remaining, credits: pk.credits };
  return { eligible: true, credits: pk.credits, paid_remaining: bal.paid_remaining };
}

// 대표 판정 — 실제 대표(owner 멤버 또는 owner_id). 플랫폼 관리자가 owner 로 «통과» 하는 것은 충전 권한이 아니다(routes/messenger 켜기와 같은 술어).
async function isRealOwner(userId, businessId) {
  const { BusinessMember, Business } = require('../../models');
  if (await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null, role: 'owner' }, attributes: ['id'] })) return true;
  return !!(await Business.findOne({ where: { id: businessId, owner_id: userId, deleted_at: null }, attributes: ['id'] }));
}

module.exports = { salesOpen, isRealOwner, REFUND_DAYS, packsFor, packOf, orderView, pendingOrder, createOrder, cancelOrder, markCreditPaid, refundability, isFrozen };
