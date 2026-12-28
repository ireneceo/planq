// 플랫폼 관리자 › 워크스페이스 요금 — 할인 걸기 · 추가 옵션(멤버·고객·저장공간) 넣기 · 저장 전 미리보기 (2026-12-28 · D122·D123)
//   설계 docs/ADMIN_DISCOUNT_OPTIONS_DESIGN.md. 금액은 전부 billing.buildRenewalLines 한 벌 — 화면은 계산하지 않는다.
//   ★ 저장은 미결제 플랜 청구 금액을 같은 트랜잭션에서 맞춘다(pendingPlanSync — 입금 통보된 청구는 그대로). 잠금 순서: 청구 → biz.
const { Business, BusinessMember, Subscription, User } = require('../models');
const { sequelize } = require('../config/database');
const { ADDONS, PLANS, ADMIN_DISCOUNT_POLICY, addonUnitPrice, addonMaxUnits, addonTerms, getSellableAddon } = require('../config/plans');
const planEngine = require('./plan');
const billing = require('./billing');
const addonBilling = require('./addonBilling');
const sync = require('./pendingPlanSync');
const adminDiscount = require('./adminDiscount');
const { writeAudit } = require('./auditService');
const { roundMoney, formatMoney } = require('./money');
const { untilInTz, dateStrInTz } = require('../utils/datetime');

const MAX_UNITS = 500;
const err = (code, status = 400, data = null) => Object.assign(new Error(code), { code, statusCode: status, data });
const unitsOf = (a, biz) => Math.ceil(Number(biz[a.field] || 0) / a.unit);
const LIMIT_KEY = { member: 'members_max', clients_10: 'clients_max', storage_5gb: 'storage_bytes' };

async function usedOf(code, businessId, transaction) {
  if (code === 'member') return planEngine.countMemberSeats(businessId, { transaction });
  const u = await planEngine.getUsage(businessId);
  return Number((code === 'clients_10' ? u.clients : u.storage_bytes) || 0);
}
// 관리자가 늘릴 수 있는가 — 그 요금제에서 파는 것만 · 체험 Starter 의 멤버는 안 됨(혼자 체험)
const canAdd = (a, planCode, biz) => a.available_in.includes(planCode) && !(biz.subscription_status === 'trialing' && addonTerms(a, planCode).paid_only);

/** 할인 입력 → 저장할 칸. null = 할인 없음. maxMonthly = 금액형 상한(월 정기 요금의 max_pct) */
function parseDiscount(input, { biz, currency, monthlyBase, now = new Date() }) {
  const off = { admin_discount_type: null, admin_discount_value: null, admin_discount_currency: null, admin_discount_until: null };
  if (input === null || (typeof input === 'object' && input.type === null)) return off;   // 해제는 type:null 을 적어야 한다 — 빠진 것은 해제가 아니다
  if (typeof input !== 'object') throw err('invalid_type');
  const value = typeof input.value === 'number' || typeof input.value === 'string' ? Number(input.value) : NaN;
  if (input.type === 'percent') {
    if (!Number.isInteger(value) || value < 1 || value > ADMIN_DISCOUNT_POLICY.max_pct) throw err('invalid_percent', 400, { max: ADMIN_DISCOUNT_POLICY.max_pct });
  } else if (input.type === 'amount') {
    if (!Number.isFinite(value) || !(value > 0) || roundMoney(value, currency) !== value) throw err('invalid_amount');
    if (value > 99_999_999) throw err('invalid_amount');
    const max = monthlyBase ? roundMoney(monthlyBase * ADMIN_DISCOUNT_POLICY.max_pct / 100, currency) : null;
    if (max !== null && value > max) throw err('discount_too_large', 400, { max, currency });
  } else throw err('invalid_type');
  if (input.until && !/^\d{4}-\d{2}-\d{2}$/.test(input.until)) throw err('invalid_until');
  const until = untilInTz(input.until || null, biz.timezone);
  if (until === undefined || (until && until <= now)) throw err('invalid_until');
  return { admin_discount_type: input.type, admin_discount_value: value, admin_discount_currency: input.type === 'amount' ? currency : null, admin_discount_until: until };
}

// 지금 플랜의 월 정기 요금(할인 전) — 금액형 상한의 기준. 청구가 없는 플랜이면 null
function monthlyBaseOf(planCode, biz, currency) {
  if (planCode === 'free' || planCode === 'enterprise') return null;
  const lines = billing.buildRenewalLines({ plan_code: biz.plan, cycle: 'monthly', currency, price: null }, biz);
  return lines.filter((l) => l.kind === 'plan' || l.kind === 'addon').reduce((a, l) => a + Number(l.amount), 0) || null;
}

/** 드로어·모달이 읽는 한 벌. draft = { discount?, addons? } 를 덮어 쓴 값으로 계산한다(저장 안 함) */
async function preview(businessId, draft = {}) {
  const row = await Business.findByPk(businessId);
  if (!row) throw err('business_not_found', 404);
  const saved = { ...row.get({ plain: true }) };
  const { plan, exempt } = await planEngine.getBusinessPlan(businessId);
  const { currency } = await addonBilling.addonCurrencyContext(businessId);
  const biz = { ...saved };
  const addons = [];
  for (const a of Object.values(ADDONS)) {
    const units = unitsOf(a, saved);
    if (a.sellable === false) { if (units > 0) addons.push({ code: a.code, units, unit_price: addonUnitPrice(a, plan.code, currency), unit: a.unit, editable: false }); continue; }
    const used = await usedOf(a.code, businessId);
    const base = plan.limits[LIMIT_KEY[a.code]];
    const need = base === Infinity || base == null ? 0 : Math.max(0, Math.ceil((used - base) / a.unit));
    const max = addonMaxUnits(a, plan.code);
    const add = canAdd(a, plan.code, saved);
    addons.push({
      code: a.code, units, unit: a.unit, unit_price: addonUnitPrice(a, plan.code, currency), used,
      base_limit: base === Infinity ? null : base, editable: add || units > 0,
      min_units: Math.min(units, need), max_units: add ? Math.max(units, max ?? MAX_UNITS) : units,
    });
    if (draft.addons && draft.addons[a.code] !== undefined) {
      const next = Number(draft.addons[a.code]);
      if (!Number.isInteger(next) || next < 0 || next > MAX_UNITS) throw err('invalid_units');
      if (next !== units) biz[a.field] = next * a.unit;
    }
  }
  if (draft.discount !== undefined) Object.assign(biz, parseDiscount(draft.discount, { biz: saved, currency, monthlyBase: monthlyBaseOf(plan.code, biz, currency) }));

  const sub = await billing.getCurrentSubscription(businessId);
  const recurring = billing.recurringChargeFor({ planCode: plan.code, exempt, subscription: sub, biz, currency });
  // 청구서가 저절로 만들어지는가 — 돌고 있는 구독(갱신)·체험(끝나기 7일 전)만. 그 밖은 고객이 결제하기를 눌러야 생긴다
  const auto = (sub && sub.status !== 'pending') ? 'renewal' : saved.subscription_status === 'trialing' ? 'trial' : 'manual';
  let pending = null;
  const payable = exempt ? null : await billing.findPayablePending(businessId);
  if (payable) {
    const p = payable.payment;
    const frozen = !!p.notify_paid_at;   // 열린 카드 결제창은 저장할 때 닫힌다 — 입금 통보만 «그대로» 다
    const after = frozen ? Number(p.amount) : (await sync.invoiceLinesFor(p, payable.subscription, biz)).reduce((x, l) => x + Number(l.amount || 0), 0);
    pending = { id: p.id, amount: Number(p.amount), amount_after: roundMoney(after, p.currency), currency: p.currency, frozen };
  }
  return {
    currency, max_pct: ADMIN_DISCOUNT_POLICY.max_pct, exempt: !!exempt,
    discount: saved.admin_discount_type ? {
      type: saved.admin_discount_type, value: Number(saved.admin_discount_value), currency: saved.admin_discount_currency,
      until: saved.admin_discount_until, note: saved.admin_discount_note, expired: adminDiscount.isExpired(saved),
    } : null,
    addons, recurring,
    // 할인이 다음 청구서가 만들어지기 전에 끝난다 — 합계에 안 실린 까닭을 화면이 말한다
    discount_ends_before_next: !!(recurring && biz.admin_discount_type && !adminDiscount.isExpired(biz) && adminDiscount.isExpired(biz, billing.nextInvoiceAt(sub))),
    recurring_reason: recurring ? null : exempt ? 'exempt' : plan.code === 'enterprise' ? 'enterprise' : 'free',
    billing_source: recurring ? auto : null, next_billing_at: sub && sub.status !== 'pending' ? sub.current_period_end : null,
    pending,
  };
}

// 대표에게 — 사람마다 그 사람 언어로(종·메일은 알림 설정대로)
async function notifyOwners(businessId, copy) {
  try {
    const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
    const owners = await BusinessMember.findAll({ where: { business_id: businessId, role: 'owner', removed_at: null }, include: [{ model: User, as: 'user', attributes: ['id', 'language'] }] });
    const { notify } = require('../routes/notifications');
    for (const m of owners) {
      if (!m.user_id) continue;
      const lang = String(m.user?.language || '').startsWith('en') ? 'en' : 'ko';
      await notify({
        userId: m.user_id, businessId, eventKind: 'subscription', ...copy(lang),
        link: '/business/settings/plan', ctaLabel: lang === 'en' ? 'Open billing' : '요금제 보기', workspaceName: biz?.brand_name || biz?.name || null,
      }).catch((e) => console.warn('[adminBilling] notify', businessId, e.message));
    }
  } catch (e) { console.warn('[adminBilling] notifyOwners', businessId, e.message); }
}

const changed = (a, b) => ['admin_discount_type', 'admin_discount_currency'].some((k) => (a[k] || null) !== (b[k] || null))
  || Number(a.admin_discount_value || 0) !== Number(b.admin_discount_value || 0)
  || String(a.admin_discount_until ? new Date(a.admin_discount_until).getTime() : '') !== String(b.admin_discount_until ? new Date(b.admin_discount_until).getTime() : '');

// 커밋 뒤 — 금액이 바뀐 청구는 새 금액 안내, 캐시 비움. 응답의 pending
function afterCommit(businessId, synced) {
  planEngine.invalidateBusinessCache(businessId);
  sync.notifyIfChanged(synced);
  return synced && synced.payment ? { amount: Number(synced.payment.amount), frozen: !!synced.frozen } : null;
}

/** 할인 걸기·바꾸기·없애기 — 이 칸을 쓰는 유일한 문 */
async function setDiscount(businessId, input, { userId, ip = null }) {
  if (!(await Business.findByPk(businessId, { attributes: ['id'] }))) throw err('business_not_found', 404);
  const { currency } = await addonBilling.addonCurrencyContext(businessId);
  const { plan } = await planEngine.getBusinessPlan(businessId);
  await sync.releaseStripeSession(businessId);
  let synced = null; let before; let next; let tz;
  await sequelize.transaction(async (t) => {
    const pay = await sync.lockPayablePending(businessId, t);
    const biz = await Business.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
    before = { ...biz.get({ plain: true }) }; tz = biz.timezone;
    next = parseDiscount(input, { biz: before, currency, monthlyBase: monthlyBaseOf(plan.code, before, currency) });
    next.admin_discount_note = next.admin_discount_type && input.note ? String(input.note).trim().slice(0, 255) || null : null;
    await biz.update({ ...next, admin_discount_set_by: userId, admin_discount_set_at: new Date() }, { transaction: t });
    if (pay) synced = await sync.syncPendingPlanAmount(businessId, { transaction: t, payment: pay, userId });
    const pick = (o) => Object.fromEntries([...adminDiscount.FIELDS, 'admin_discount_note'].map((k) => [k, o[k] ?? null]));
    await writeAudit({ userId, businessId, action: 'business.admin_discount', targetType: 'business', targetId: businessId, ipAddress: ip, oldValue: pick(before), newValue: pick(next) }, { transaction: t });
  });
  const pending = afterCommit(businessId, synced);
  if (changed(before, next)) {
    const on = !!next.admin_discount_type;
    const day = next.admin_discount_until ? dateStrInTz(next.admin_discount_until, tz) : null;
    setImmediate(() => notifyOwners(businessId, (lang) => {
      const en = lang === 'en';
      if (!on) {
        return en ? { title: 'Your discount has ended', body: 'Your next bill will be at the regular price.' }
          : { title: '요금 할인이 종료되었습니다', body: '다음 청구서부터 정상 요금으로 청구됩니다.' };
      }
      const what = next.admin_discount_type === 'percent' ? `${next.admin_discount_value}%`
        : en ? `${formatMoney(next.admin_discount_value, currency, 'en')} per month` : `월 ${formatMoney(next.admin_discount_value, currency, 'ko')}`;
      return en
        ? { title: 'A discount has been applied', body: `Your bills are discounted by ${what} starting with the next one. ${day ? `Applies to bills issued through ${day}.` : 'No end date.'}` }
        : { title: '요금 할인이 적용되었습니다', body: `다음 청구서부터 ${what} 할인됩니다. ${day ? `${day} 까지 만들어지는 청구서에 적용됩니다.` : '종료일 없이 적용됩니다.'}` };
    }));
  }
  return { pending };
}

/** 추가 옵션 수(묶음 절대값) — 한도는 바로, 돈은 다음 정기 청구부터(일할 청구 없음 · 2026-12-28 D123) */
async function setAddonUnits(businessId, { code, units }, { userId, ip = null }) {
  const addon = typeof code === 'string' ? getSellableAddon(code) : null;
  if (!addon || !LIMIT_KEY[addon.code]) throw err('invalid_addon_code');
  const next = typeof units === 'number' ? units : NaN;
  if (!Number.isInteger(next) || next < 0 || next > MAX_UNITS ) throw err('invalid_units');
  if (!(await Business.findByPk(businessId, { attributes: ['id'] }))) throw err('business_not_found', 404);
  const { currency } = await addonBilling.addonCurrencyContext(businessId);
  await sync.releaseStripeSession(businessId);
  planEngine.invalidateBusinessCache(businessId);
  const { plan } = await planEngine.getBusinessPlan(businessId);
  let synced = null; let from;
  await sequelize.transaction(async (t) => {
    const pay = await sync.lockPayablePending(businessId, t);
    const biz = await Business.findByPk(businessId, { transaction: t, lock: t.LOCK.UPDATE });
    from = unitsOf(addon, biz);
    if (next === from) return;
    if (next > from) {
      if (!canAdd(addon, plan.code, biz)) throw err('addon_unavailable');
      const max = addonMaxUnits(addon, plan.code);
      if (max !== null && next > max) throw err('addon_max_exceeded', 400, { max });
      await addonBilling.assertNoPlanMove(addon, biz, pay, t).catch((e) => { throw e.code === 'plan_change_pending' ? err(e.code, 409) : e; });
    } else {
      const base = PLANS[plan.code].limits[LIMIT_KEY[addon.code]];
      const limitAfter = base === Infinity ? Infinity : base + next * addon.unit;
      const used = await usedOf(addon.code, businessId, t);
      if (used > limitAfter) throw err('in_use', 409, { used, limit_after: limitAfter });
    }
    await biz.update({ [addon.field]: next * addon.unit }, { transaction: t });
    if (pay) synced = await sync.syncPendingPlanAmount(businessId, { transaction: t, payment: pay, userId });
    await writeAudit({ userId, businessId, action: 'addon.apply', targetType: 'business', targetId: businessId, ipAddress: ip, oldValue: { code, units: from }, newValue: { code, units: next, by: 'platform_admin' } }, { transaction: t });
  });
  const pending = afterCommit(businessId, synced);
  if (next !== from) {
    const price = addonUnitPrice(addon, plan.code, currency) * Math.abs(next - from);
    const up = next > from;
    setImmediate(() => notifyOwners(businessId, (lang) => (lang === 'en'
      ? { title: 'Your add-ons were updated', body: `${addon.name_en}: ${from} → ${next}. The limit applies now, and ${formatMoney(price, currency, 'en')} per month is ${up ? 'added to' : 'removed from'} your bills starting with the next one.` }
      : { title: '추가 옵션이 변경되었습니다', body: `${addon.name_ko} ${from}개 → ${next}개. 한도는 바로 적용되었고, 다음 청구서부터 월 ${formatMoney(price, currency, 'ko')}이 ${up ? '더해집니다' : '빠집니다'}.` })));
  }
  return { code, units: next, previous: from, pending };
}

module.exports = { preview, setDiscount, setAddonUnits };
