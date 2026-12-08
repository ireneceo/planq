// 리퍼럴(추천) — 쓰는 문은 이 파일 하나 (2026-12-08 · 제안서 docs/REFERRAL_PROPOSAL_2026-12-08.md §6)
//
// Irene: «앞으로 1년 20% 하고, 신규 가입자 한달 무료» — 숫자는 config/plans.js REFERRAL_POLICY 한 곳.
//
//   추천받은 곳(신규) : 첫 플랜 결제 때 1개월 더(구독 bonus_months — 기존 «지금 결제하면 1개월 더» 와 더하지 않음)
//   추천한 곳        : 신규가 월 결제 2번(연간 1번) + 14일 → businesses.referral_discount_until 을 12개월 늘림
//                      → billing.buildRenewalLines 가 청구를 만들 때 플랜 줄에 −20% 줄을 단다(크레딧·0원 청구 없음)
//
// 흐름: 링크 /r/<code> → 화면이 코드를 들고 있다가 «시작하기» 에서 POST /api/businesses 에 실어 보냄
//       → workspaceCreate.createWorkspace → attributeNewWorkspace (귀속은 여기 한 곳)
//       → billing.createPendingSubscription 이 inviteeOffer 로 보너스 개월
//       → billing.markPaymentPaid 가 onPlanPaid (같은 트랜잭션)
//       → 매일 cron processDue — qualifying 기한 지나면 지급 / 오래된 신규 혜택 무효
//
// 막는 것: 이미 워크스페이스를 가졌던 사람(«새 고객» 아님) · 추천한 곳의 멤버 · 같은 사업자번호 · 결제 면제 ·
//          같은 입금자명(→ 자동 지급 보류, 관리자 확인) · 가입만으로는 0 · 환불되면 다시 센다.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { REFERRAL_POLICY: P } = require('../config/plans');

const DAY = 86400e3;
// 달 더하기 — 31일에서 한 달 뒤가 다음다음 달 1~3일로 넘치지 않게 그 달 마지막 날로 맞춘다(Fable 비차단 9)
function addMonths(d, n) {
  const x = new Date(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return x;
}

// 코드 — 헷갈리는 글자(0 O 1 I L) 뺀 8자
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newCode() {
  const b = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i += 1) s += ALPHABET[b[i] % ALPHABET.length];
  return s;
}
function normalizeCode(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z0-9]{6,16}$/.test(s) ? s : null;
}

/** 워크스페이스의 추천 코드(없으면 만든다). */
async function ensureCode(businessId, userId = null) {
  const { ReferralCode } = require('../models');
  const found = await ReferralCode.findOne({ where: { business_id: businessId } });
  if (found) return found;
  for (let i = 0; i < 5; i += 1) {
    try {
      return await ReferralCode.create({ business_id: businessId, code: newCode(), created_by: userId });
    } catch (e) {
      if (e.name !== 'SequelizeUniqueConstraintError') throw e;
      const again = await ReferralCode.findOne({ where: { business_id: businessId } });
      if (again) return again;   // 동시에 만든 쪽이 이겼다
    }
  }
  throw new Error('referral_code_generate_failed');
}

function sameTaxId(a, b) {
  const n = (v) => String(v || '').replace(/[^0-9A-Za-z]/g, '');
  return !!(n(a) && n(a) === n(b));
}

/**
 * 새 워크스페이스를 추천에 귀속한다 — workspaceCreate.createWorkspace 가 같은 트랜잭션에서 부르는 유일한 문.
 * @returns {Promise<{ attributed: boolean, reason?: string, referral?: object }>}
 */
async function attributeNewWorkspace({ business, userId, code, transaction: t }) {
  const { Business, BusinessMember, Client, ReferralCode, Referral } = require('../models');
  // «새 고객» — 이 사람이 이전에 워크스페이스를 가져 본 적이 없어야 한다(두 번째 워크스페이스·해지 후 새로 만들기 제외)
  const ownedBefore = await Business.count({ where: { owner_id: userId, id: { [Op.ne]: business.id } }, transaction: t });
  if (ownedBefore > 0) return { attributed: false, reason: 'not_new_customer' };

  let referrerId = null;
  let source = null;
  const norm = normalizeCode(code);
  if (norm) {
    const rc = await ReferralCode.findOne({ where: { code: norm }, transaction: t });
    if (rc) { referrerId = rc.business_id; source = 'link'; }
  }
  if (!referrerId) {
    // 우리 업체가 초대한 고객이 자기 워크스페이스를 만든 경우 — 관계가 살아 있는(active) 가장 먼저 초대한 곳
    const c = await Client.findOne({
      where: { user_id: userId, status: 'active', business_id: { [Op.ne]: business.id } },
      order: [['created_at', 'ASC']], attributes: ['business_id'], transaction: t,
    });
    if (c) { referrerId = c.business_id; source = 'client_invite'; }
  }
  if (!referrerId) return { attributed: false, reason: norm ? 'code_not_found' : 'none' };

  const referrer = await Business.findByPk(referrerId, { attributes: ['id', 'deleted_at', 'tax_id', 'billing_exempt'], transaction: t });
  if (!referrer || referrer.deleted_at) return { attributed: false, reason: 'referrer_gone' };
  // 추천한 곳의 직원이 만든 곳은 자기 추천이다
  const staff = await BusinessMember.count({
    where: { business_id: referrerId, user_id: userId, removed_at: null, role: { [Op.in]: ['owner', 'admin', 'member'] } }, transaction: t,
  });
  if (staff > 0) return { attributed: false, reason: 'self' };
  if (sameTaxId(referrer.tax_id, business.tax_id)) return { attributed: false, reason: 'same_tax_id' };

  const referral = await Referral.create({
    referrer_business_id: referrerId, invitee_business_id: business.id, invitee_user_id: userId,
    source, status: 'signed_up',
  }, { transaction: t });
  return { attributed: true, referral };
}

/** 신규 혜택(첫 결제 때 1개월 더)을 받을 수 있는가 — /status 와 createPendingSubscription 이 같은 함수. */
async function inviteeOffer(businessId, { transaction = null } = {}) {
  const { Referral } = require('../models');
  const r = await Referral.findOne({ where: { invitee_business_id: businessId }, transaction });
  if (!r || r.status !== 'signed_up') return { available: false, reason: r ? r.status : 'not_referred' };
  if (new Date(r.created_at) <= addMonths(new Date(), -P.invitee_offer_months)) return { available: false, reason: 'offer_expired' };
  const { isFirstPlanPayment, isBillingExempt } = require('./billing');
  if (await isBillingExempt(businessId)) return { available: false, reason: 'billing_exempt' };
  if (!(await isFirstPlanPayment(businessId, transaction))) return { available: false, reason: 'already_paid' };
  return { available: true, bonus_months: P.invitee_bonus_months, offer_until: addMonths(r.created_at, P.invitee_offer_months) };
}

// 이 워크스페이스가 낸(환불 안 된) 플랜 결제 — 조건 판정의 단일 술어
async function paidPlanPayments(businessId, transaction = null) {
  const { Payment } = require('../models');
  return Payment.findAll({
    where: { business_id: businessId, kind: 'plan', status: 'paid' },
    attributes: ['id', 'subscription_id', 'cycle', 'paid_at', 'period_start', 'payer_name', 'amount'],
    order: [['paid_at', 'ASC']], transaction,
  });
}
// 조건을 채운 결제 — 연간이면 첫 연간 결제, 월간이면 «서로 다른 유료 기간» 의 두 번째(첫 유료 기간 시작 + 27일 이후에 시작하는 기간).
//   ★ 건수로 세지 않는다(Fable 완료 검증 B1): 같은 날 같은 플랜을 두 번 결제하면 «두 번째 달까지 남은 고객» 이 아닌데 조건이 찼다.
const PERIOD_GAP_DAYS = 27;
function qualifyingPayment(paid) {
  if (!paid.length) return null;
  const yearly = paid.find((p) => p.cycle === 'yearly');
  if (yearly) return yearly;
  const withStart = paid.filter((p) => p.period_start).sort((a, b) => new Date(a.period_start) - new Date(b.period_start));
  if (withStart.length < P.qualify_monthly_payments) return null;
  const first = new Date(withStart[0].period_start).getTime();
  return withStart.find((p) => new Date(p.period_start).getTime() >= first + PERIOD_GAP_DAYS * DAY) || null;
}
function meetsCondition(paid) {
  return !!qualifyingPayment(paid);
}
// 지급 시각 = 조건을 채운 결제를 낸 날 + 14일(환불 기간)과 그 유료 기간이 실제로 시작하는 날 중 늦은 쪽.
//   미리 낸 두 번째 달은 그 달이 시작해야 «두 번째 달까지 남은 고객» 이다 · 체험 중 연간 결제는 체험 끝까지 환불될 수 있다.
function qualifyAtFor(paid) {
  const q = qualifyingPayment(paid) || paid[paid.length - 1];
  const hold = new Date(new Date(q.paid_at || Date.now()).getTime() + P.qualify_hold_days * DAY);
  const start = q.period_start ? new Date(q.period_start) : null;
  return start && start > hold ? start : hold;
}

/** markPaymentPaid 가 플랜 결제 확정 트랜잭션 안에서 부른다. */
async function onPlanPaid({ businessId, transaction: t }) {
  const { Referral } = require('../models');
  const r = await Referral.findOne({ where: { invitee_business_id: businessId }, transaction: t, lock: t.LOCK.UPDATE });
  if (!r || !['signed_up', 'qualifying'].includes(r.status)) return null;
  const paid = await paidPlanPayments(businessId, t);
  if (!meetsCondition(paid)) return r;
  await r.update({ status: 'qualifying', qualify_at: qualifyAtFor(paid) }, { transaction: t });
  return r;
}

// 같은 입금자명 — 추천한 곳이 낸 결제의 입금자명과 신규의 입금자명이 같으면 같은 사람일 수 있다(자동 지급 보류)
async function samePayer(referrerId, inviteePaid, t) {
  const names = new Set(inviteePaid.map((p) => String(p.payer_name || '').replace(/\s+/g, '')).filter(Boolean));
  if (!names.size) return false;
  const mine = await paidPlanPayments(referrerId, t);
  return mine.some((p) => names.has(String(p.payer_name || '').replace(/\s+/g, '')));
}

// 월 정가(KRW)로 비교 — 추천받은 곳이 조건을 채운 결제의 플랜 < 추천한 곳 지금 플랜이면 true
async function lowerPlan(referrerId, inviteePaid) {
  const { Subscription, Business } = require('../models');
  const PLANS = require('../config/plans');
  const price = (code) => Number((((PLANS.PLANS || PLANS)[code] || {}).price_monthly || {}).KRW || 0);
  const q = qualifyingPayment(inviteePaid);
  const sub = q && q.subscription_id ? await Subscription.findByPk(q.subscription_id, { attributes: ['plan_code'] }) : null;
  const ref = await Business.findByPk(referrerId, { attributes: ['plan'] });
  if (!sub || !ref) return false;
  return price(sub.plan_code) < price(ref.plan);
}

/**
 * 추천한 곳에 20% 를 연다(cron 자동 · 관리자 승인 공용).
 * 잠금 순서는 pendingPlanSync 와 같게 pay → biz.
 */
async function grantReward(referralId, { decidedBy = null, now = new Date() } = {}) {
  const { Referral, Business } = require('../models');
  const sync = require('./pendingPlanSync');
  const pre = await Referral.findByPk(referralId);
  if (!pre) throw Object.assign(new Error('referral_not_found'), { statusCode: 404 });
  await sync.releaseStripeSession(pre.referrer_business_id);
  const t = await sequelize.transaction();
  let synced = null;
  let r = null;
  try {
    const locked = await sync.lockPayablePending(pre.referrer_business_id, t);
    r = await Referral.findByPk(referralId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!['qualifying', 'held'].includes(r.status)) { await t.rollback(); return { granted: false, reason: `status_${r.status}` }; }
    // 승인(보류·기한 전)도 조건을 다시 본다 — 보류 중 환불된 건이 승인되지 않게(Fable 비차단 3)
    if (!meetsCondition(await paidPlanPayments(r.invitee_business_id, t))) { await t.rollback(); return { granted: false, reason: 'condition_not_met' }; }
    const biz = await Business.findByPk(r.referrer_business_id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!biz || biz.deleted_at) {
      await r.update({ status: 'void', void_reason: 'referrer_gone', decided_by: decidedBy }, { transaction: t });
      await t.commit();
      return { granted: false, reason: 'referrer_gone' };
    }
    const cur = biz.referral_discount_until && new Date(biz.referral_discount_until) > now ? new Date(biz.referral_discount_until) : now;
    const cap = addMonths(now, P.referrer_max_months_ahead);
    let until = addMonths(cur, P.referrer_discount_months);
    if (until > cap) until = cap;
    await biz.update({ referral_discount_until: until }, { transaction: t });
    await r.update({ status: 'rewarded', rewarded_at: now, reward_until: until, hold_reason: r.hold_reason, decided_by: decidedBy }, { transaction: t });
    // 이미 나가 있는 추천한 곳의 미결제 청구에도 할인을 반영(얼어 있으면 그대로 — 다음 청구부터)
    synced = await sync.syncPendingPlanAmount(r.referrer_business_id, { transaction: t, payment: locked || null, userId: decidedBy });
    await require('./auditService').writeAudit({
      userId: decidedBy, businessId: r.referrer_business_id,
      action: 'referral.rewarded', targetType: 'referral', targetId: r.id,
      newValue: { invitee_business_id: r.invitee_business_id, referral_discount_until: until, by: decidedBy ? 'admin' : 'cron' },
    }, { transaction: t });
    await t.commit();
  } catch (e) {
    if (!t.finished) await t.rollback();
    throw e;
  }
  sync.notifyIfChanged(synced);
  try { require('./plan').invalidateBusinessCache(r.referrer_business_id); } catch { /* noop */ }
  setImmediate(() => { notifyReferrer(r).catch(() => null); });
  return { granted: true, until: r.reward_until };
}

/**
 * 지급 취소(관리자) — 부정·환불을 알게 됐을 때 그 건이 준 12개월을 되돌린다. grantReward 와 같은 잠금·동기화·감사(Fable 완료 검증 B1-3).
 *   할인 끝 날짜를 12개월 당긴다(오늘보다 앞이면 없앤다). 상한(36개월)에 걸려 덜 줬던 건이면 그만큼 더 당겨질 수 있다 — 관리자 화면 문구에 적는다.
 */
async function revokeReward(referralId, { decidedBy = null, reason = 'admin', now = new Date() } = {}) {
  const { Referral, Business } = require('../models');
  const sync = require('./pendingPlanSync');
  const pre = await Referral.findByPk(referralId);
  if (!pre) throw Object.assign(new Error('referral_not_found'), { statusCode: 404 });
  await sync.releaseStripeSession(pre.referrer_business_id);
  const t = await sequelize.transaction();
  let synced = null;
  try {
    const locked = await sync.lockPayablePending(pre.referrer_business_id, t);
    const r = await Referral.findByPk(referralId, { transaction: t, lock: t.LOCK.UPDATE });
    if (r.status !== 'rewarded') { await t.rollback(); return { revoked: false, reason: `status_${r.status}` }; }
    const biz = await Business.findByPk(r.referrer_business_id, { transaction: t, lock: t.LOCK.UPDATE });
    const old = biz && biz.referral_discount_until ? new Date(biz.referral_discount_until) : null;
    let until = old ? addMonths(old, -P.referrer_discount_months) : null;
    if (until && until <= now) until = null;
    if (biz) await biz.update({ referral_discount_until: until }, { transaction: t });
    await r.update({ status: 'void', void_reason: 'revoked', decided_by: decidedBy }, { transaction: t });
    if (biz && !biz.deleted_at) synced = await sync.syncPendingPlanAmount(r.referrer_business_id, { transaction: t, payment: locked || null, userId: decidedBy });
    await require('./auditService').writeAudit({
      userId: decidedBy, businessId: r.referrer_business_id,
      action: 'referral.revoked', targetType: 'referral', targetId: r.id,
      oldValue: { status: 'rewarded', referral_discount_until: old }, newValue: { status: 'void', referral_discount_until: until, reason },
    }, { transaction: t });
    await t.commit();
    sync.notifyIfChanged(synced);
    try { require('./plan').invalidateBusinessCache(r.referrer_business_id); } catch { /* noop */ }
    return { revoked: true, until };
  } catch (e) {
    if (!t.finished) await t.rollback();
    throw e;
  }
}

async function notifyReferrer(r) {
  const { Business, BusinessMember } = require('../models');
  const biz = await Business.findByPk(r.referrer_business_id, { attributes: ['id', 'name', 'brand_name', 'referral_discount_until'] });
  if (!biz) return;
  const owners = await BusinessMember.findAll({ where: { business_id: biz.id, role: 'owner', removed_at: null }, attributes: ['user_id'] });
  const userIds = owners.map((o) => o.user_id).filter(Boolean);
  if (!userIds.length) return;
  const until = new Date(biz.referral_discount_until).toISOString().slice(0, 10);
  const { notifyMany } = require('../routes/notifications');
  await notifyMany({
    userIds, businessId: biz.id, eventKind: 'subscription',
    title: `추천 혜택 — ${until} 까지 요금 ${P.referrer_discount_pct}% 할인`,
    body: '추천하신 곳이 PlanQ 를 이어서 쓰고 있어요. 다음 청구부터 할인이 적용됩니다.',
    link: '/business/settings/plan', ctaLabel: '추천 현황 보기',
    workspaceName: biz.brand_name || biz.name || null,
    entityType: 'referral_reward', entityId: r.id,
    skipChannels: ['email'], suppressEscalation: true,
  });
}

/** 매일 cron — 기한 지난 qualifying 지급(또는 보류) · 오래된 신규 혜택 무효. */
// cron 의 상태 바꾸기 — 조건부 UPDATE(아직 qualifying 일 때만 · 관리자 승인과 겹치면 0행) + 감사 한 줄(Fable 비차단 4)
async function cronTransition(r, patch) {
  const { Referral } = require('../models');
  const [n] = await Referral.update(patch, { where: { id: r.id, status: 'qualifying' } });
  if (n && patch.status) {
    await require('./auditService').writeAudit({
      userId: null, businessId: r.referrer_business_id,
      action: `referral.${patch.status}`, targetType: 'referral', targetId: r.id,
      oldValue: { status: 'qualifying' }, newValue: { ...patch, by: 'cron' },
    }).catch(() => null);
  }
  return n;
}

async function processDue(now = new Date()) {
  const { Referral, Business } = require('../models');
  const stats = { rewarded: 0, held: 0, reverted: 0, voided: 0, errors: 0 };
  const due = await Referral.findAll({ where: { status: 'qualifying', qualify_at: { [Op.lte]: now } }, order: [['id', 'ASC']], limit: 200 });
  // 지운 워크스페이스(추천한 곳)는 할인을 주지 않는다 — 무효로 닫는다(cronalive · services/workspaceAlive 한 술어)
  const aliveReferrers = new Set((await require('./workspaceAlive').filterAliveRows(due, 'referrer_business_id')).map((r) => r.id));
  for (const r of due) {
    try {
      if (!aliveReferrers.has(r.id)) { stats.voided += await cronTransition(r, { status: 'void', void_reason: 'referrer_gone' }); continue; }
      const invitee = await Business.findByPk(r.invitee_business_id, { attributes: ['id', 'deleted_at'] });
      if (!invitee || invitee.deleted_at) { stats.voided += await cronTransition(r, { status: 'void', void_reason: 'invitee_gone' }); continue; }
      if (await require('./billing').isBillingExempt(r.invitee_business_id)) { stats.voided += await cronTransition(r, { status: 'void', void_reason: 'billing_exempt' }); continue; }
      const paid = await paidPlanPayments(r.invitee_business_id);
      if (!meetsCondition(paid)) { stats.reverted += await cronTransition(r, { status: 'signed_up', qualify_at: null }); continue; }   // 환불됨 — 다시 센다
      const q = qualifyAtFor(paid);
      if (q > now) { await cronTransition(r, { qualify_at: q }); continue; }   // 사이에 새 결제·미리 낸 달 — 그때까지
      if (await samePayer(r.referrer_business_id, paid)) { stats.held += await cronTransition(r, { status: 'held', hold_reason: 'same_payer' }); continue; }
      // 추천받은 곳 플랜이 추천한 곳보다 싸면 자동 지급하지 않고 관리자 확인(Irene 2026-12-08 «권고대로» B — 싼 플랜 가짜 소개로 큰 할인 막기)
      if (await lowerPlan(r.referrer_business_id, paid)) { stats.held += await cronTransition(r, { status: 'held', hold_reason: 'lower_plan' }); continue; }
      const g = await grantReward(r.id, { now });
      if (g.granted) stats.rewarded += 1;
    } catch (e) { stats.errors += 1; console.warn('[referral] processDue', r.id, e.message); }
  }
  const [n] = await Referral.update({ status: 'void', void_reason: 'offer_expired' }, {
    where: { status: 'signed_up', created_at: { [Op.lte]: addMonths(now, -P.invitee_offer_months) } },
  });
  stats.voided += n;
  return stats;
}

/** 추천한 곳 화면 — 링크·현황·할인 기간(고객 플랜·이름은 내보내지 않는다 — 건수만). */
async function summary(businessId, userId) {
  const { Referral, Business } = require('../models');
  const code = await ensureCode(businessId, userId);
  const rows = await Referral.findAll({ where: { referrer_business_id: businessId }, attributes: ['status'] });
  const count = (s) => rows.filter((r) => s.includes(r.status)).length;
  const biz = await Business.findByPk(businessId, { attributes: ['referral_discount_until'] });
  const until = biz && biz.referral_discount_until && new Date(biz.referral_discount_until) > new Date() ? biz.referral_discount_until : null;
  return {
    code: code.code,
    path: `/r/${code.code}`,
    policy: {
      referrer_discount_pct: P.referrer_discount_pct,
      referrer_discount_months: P.referrer_discount_months,
      invitee_bonus_months: P.invitee_bonus_months,
      qualify_monthly_payments: P.qualify_monthly_payments,
    },
    counts: {
      signed_up: count(['signed_up']),
      qualifying: count(['qualifying', 'held']),
      rewarded: count(['rewarded']),
    },
    discount_until: until,
    // 이 워크스페이스가 추천받아 온 곳이면 «첫 결제 때 1개월 더» (createPendingSubscription 과 같은 함수)
    invitee_offer: await (async () => { const o = await inviteeOffer(businessId); return o.available ? { available: true, bonus_months: o.bonus_months, offer_until: o.offer_until } : { available: false }; })(),
  };
}

// ─── 청구 내역 줄 — billing.buildRenewalLines 가 부른다(동기). 청구를 만드는 «지금» 할인 기간 안이면 플랜 줄의 % ───
//   keep = 이미 할인이 실린 미결제 청구를 다시 맞출 때 — 그 사이 기간이 끝났어도 그 청구의 할인은 유지한다(애드온을 바꿨다고 할인이 빠지지 않게 · Fable 비차단 2).
//   지급 취소로 칸이 비면(null) keep 이어도 뺀다.
function discountLine(planLine, biz, currency, { now = new Date(), keep = false } = {}) {
  const until = biz && biz.referral_discount_until;
  if (!until || !planLine || !(Number(planLine.amount) > 0)) return null;
  if (new Date(until) <= now && !keep) return null;
  const { roundMoney } = require('./money');
  const amount = roundMoney(Number(planLine.amount) * P.referrer_discount_pct / 100, currency);
  if (!(amount > 0)) return null;
  return {
    kind: 'referral_discount', code: 'referral', label: `추천 할인 ${P.referrer_discount_pct}%`,
    pct: P.referrer_discount_pct, until: new Date(until).toISOString(), amount: -amount,
  };
}

module.exports = {
  normalizeCode, ensureCode, attributeNewWorkspace, inviteeOffer, onPlanPaid,
  grantReward, revokeReward, processDue, summary, discountLine, meetsCondition, qualifyAtFor,
};
