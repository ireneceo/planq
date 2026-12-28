// 추가 인원(멤버 추가)이 요금제가 바뀔 때 어떻게 되는가 — **한 곳** (2026-12-28 · Fable 설계 판정 B2·B5·B6 · docs/STARTER_TEAM_DESIGN.md)
//   단가·상한·AI 몫의 숫자는 config/plans.js ADDONS.member.plan_terms 가 정본이다. 여기는 «몇 자리를 싣나» 만 정한다.
//   ★ 단가는 «청구서의 플랜» 으로 정한다(지금 플랜이 아니다). 그래서 Starter 와 다른 플랜 사이를 오가면 인원 수도 다시 센다.
const PLANS = require('../config/plans');

const starterMax = () => PLANS.addonMaxUnits(PLANS.ADDONS.member, 'starter');
/** Starter 에서 쓸 수 있는 총 인원(기본 + 추가 상한) */
const starterSeatLimit = () => PLANS.PLANS.starter.limits.members_max + starterMax();
/** 지금 쓰는 자리 → Starter 추가 인원 수(0~상한) */
function starterUnitsForSeats(seats) {
  return Math.max(0, Math.min(starterMax(), Number(seats) - PLANS.PLANS.starter.limits.members_max));
}

/**
 * 청구서에 실을 멤버 줄 수량.
 *   starter 청구서 · 지금 starter      → 산 수(상한까지)
 *   starter 청구서 · 지금 다른 플랜    → 쓰는 자리로 다시 센다(memberSeatsUsed 필수 — 없으면 던진다, 조용히 0 금지)
 *   다른 플랜 청구서 · 지금 starter    → 0 (Starter 추가 인원은 올리면 끝난다 — 이중 청구 방지)
 *   그 밖                              → 산 수 그대로
 */
function invoiceMemberUnits({ planCode, bizPlan, owned, memberSeatsUsed }) {
  const have = Math.max(0, Number(owned) || 0);
  if (planCode === 'starter') {
    if (bizPlan === 'starter') return Math.min(have, starterMax());
    if (!Number.isInteger(memberSeatsUsed)) throw new Error('member_seats_required');
    return starterUnitsForSeats(memberSeatsUsed);
  }
  if (bizPlan === 'starter') return 0;
  if (have > 0 && !bizPlan) throw new Error('biz_plan_required');
  return have;
}

/** 이 청구서에 쓰는 자리 수가 필요한가 — 필요할 때만 센다(아니면 undefined) */
async function seatsForInvoice(sub, biz, { transaction } = {}) {
  if (!sub || !biz || sub.plan_code !== 'starter' || biz.plan === 'starter') return undefined;
  return require('./plan').countMemberSeats(biz.id, { transaction });
}

function overLimitError(used) {
  const e = new Error('over_limit'); e.code = 'over_limit'; e.statusCode = 409;
  e.exceeds = [{ key: 'members', used, limit: starterSeatLimit() }];
  return e;
}

/**
 * 플랜이 바뀔 때(결제 확정 말고 — 관리자 변경·체험 전환) addon_members 를 무엇으로 둘까. undefined = 그대로.
 *   결제 확정은 «낸 만큼» 이라 memberUnitsPaid 를 쓴다.
 */
async function memberUnitsAfterChange({ businessId, fromPlan, toPlan, trialing, transaction }) {
  if (toPlan === 'starter') {
    if (trialing) return 0;                       // 체험 Starter 는 혼자
    if (fromPlan === 'starter') return undefined;
    return starterUnitsForSeats(await require('./plan').countMemberSeats(businessId, { transaction }));
  }
  return fromPlan === 'starter' ? 0 : undefined;
}

/** 결제가 확정돼 플랜이 바뀔 때 — Starter 로 가면 그 청구서에 실린(낸) 수량, Starter 를 떠나면 0. undefined = 그대로 */
function memberUnitsPaid({ fromPlan, toPlan, lineItems }) {
  if (fromPlan === toPlan) return undefined;
  if (toPlan === 'starter') {
    const line = (Array.isArray(lineItems) ? lineItems : []).find((l) => l && l.kind === 'addon' && l.code === 'member');
    return Math.min(starterMax(), Math.max(0, Number(line && line.quantity) || 0));
  }
  return fromPlan === 'starter' ? 0 : undefined;
}

/** 예약한 Starter 내리기를 지운다 — 인원이 3명을 넘어 옮길 수 없다. 감사 1행 + 대표에게 종·메일 1번(예약이 지워져 다시 오지 않는다) */
async function cancelStarterSchedule(biz, { used }) {
  const { Business, BusinessMember, User } = require('../models');
  const [n] = await Business.update({ scheduled_plan: null }, { where: { id: biz.id, scheduled_plan: 'starter' } });
  biz.scheduled_plan = null;
  require('./plan').invalidateBusinessCache(biz.id);
  if (!n) return;
  await require('./auditService').writeAudit({
    user_id: null, business_id: biz.id, action: 'plan.downgrade_canceled_over_limit', target_type: 'business', target_id: biz.id,
    old_value: { scheduled_plan: 'starter' }, new_value: { scheduled_plan: null, members_used: used, members_limit: starterSeatLimit() },
  });
  try {
    const row = await Business.findByPk(biz.id, { attributes: ['name', 'brand_name', 'plan'] });
    const owners = await BusinessMember.findAll({ where: { business_id: biz.id, role: 'owner', removed_at: null }, include: [{ model: User, as: 'user', attributes: ['id', 'language'] }] });
    const { notify } = require('../routes/notifications');
    const cur = PLANS.getPlan(row.plan); const max = starterSeatLimit();
    for (const m of owners) {
      if (!m.user_id) continue;
      const en = String(m.user?.language || '').startsWith('en');
      await notify({
        userId: m.user_id, businessId: biz.id, eventKind: 'subscription',
        title: en ? `Your workspace stays on ${cur.name}` : `${cur.name_ko} 요금제를 그대로 이어서 씁니다`,
        body: en
          ? `The change to Starter was canceled because ${used} people use this workspace (Starter allows up to ${max}, including open invitations). The next bill is for ${cur.name}.`
          : `지금 ${used}명이 쓰고 있어 스타터(보낸 초대까지 최대 ${max}명)로 바꾸지 못했습니다. 다음 청구서는 ${cur.name_ko} 요금으로 나갑니다.`,
        link: '/business/settings/plan', ctaLabel: en ? 'Open billing' : '요금제 보기', workspaceName: row.brand_name || row.name || null,
        entityType: 'plan_downgrade_canceled', entityId: biz.id,
      }).catch((e) => console.warn('[memberSeats] notify', biz.id, e.message));
    }
  } catch (e) { console.warn('[memberSeats] schedule notice', biz.id, e.message); }
}

/** 미결제 플랜 청구가 Starter ↔ 다른 플랜 이동인가 — 그동안은 단가가 둘이라 멤버 추가 신청을 받지 않는다 */
function crossesStarter(pendingPlanCode, bizPlan) {
  return !!pendingPlanCode && pendingPlanCode !== bizPlan && (pendingPlanCode === 'starter' || bizPlan === 'starter');
}

/**
 * 요금제 바꾸기 확인 창이 보일 값 — 화면은 금액을 계산하지 않는다. 청구서와 같은 내역 함수(billing.buildRenewalLines).
 */
async function changePreview(businessId, toPlan) {
  const planEngine = require('./plan');
  const billing = require('./billing');
  const { biz } = await planEngine.getBusinessPlan(businessId);
  if (!biz) return null;
  const { currency } = await require('./addonBilling').addonCurrencyContext(businessId);
  const used = await planEngine.countMemberSeats(businessId);
  const blocked = toPlan === 'starter' && used > starterSeatLimit();
  const total = (cycle) => {
    const lines = billing.buildRenewalLines({ plan_code: toPlan, cycle, currency, price: null }, biz, { memberSeatsUsed: used });
    return { lines, amount: lines.reduce((a, l) => a + Number(l.amount || 0), 0) };
  };
  const m = blocked ? null : total('monthly');
  const y = blocked ? null : total('yearly');
  const line = m && m.lines.find((l) => l.kind === 'addon' && l.code === 'member');
  return {
    to_plan: toPlan, currency, members_used: used,
    members_limit: toPlan === 'starter' ? starterSeatLimit() : null,
    member_units: line ? line.quantity : 0,
    unit_price: PLANS.addonUnitPrice(PLANS.ADDONS.member, toPlan, currency),
    monthly_total: m ? m.amount : null, yearly_total: y ? y.amount : null,
    // Starter 를 떠나면 추가 인원은 새 요금제에 포함되고 남은 기간은 환불·이월되지 않는다 — 확인 창에 적을 수
    released_member_units: biz.plan === 'starter' && toPlan !== 'starter' ? Number(biz.addon_members || 0) : 0,
    no_carryover: biz.plan === 'starter' && biz.subscription_status === 'active' && toPlan !== 'starter',
    blocked,
  };
}

module.exports = {
  starterSeatLimit, starterUnitsForSeats, invoiceMemberUnits, seatsForInvoice, overLimitError,
  memberUnitsAfterChange, memberUnitsPaid, cancelStarterSchedule, crossesStarter, changePreview,
};
