// 유료 판정 한 벌 — 알림 크론(워크스페이스마다)과 번호 연결 문(코드 발송)이 같이 쓴다(설계 §9 D1 · Fable 완료 검증 B-2).
//   체험 중·무료·멈춘 구독은 돈 드는 발송을 만들지 못한다. 결제 면제는 유료로 본다.
async function paidStatus(businessId) {
  try {
    const { getBusinessPlan } = require('../plan');
    const { Business } = require('../../models');
    const [bp, b] = await Promise.all([getBusinessPlan(businessId), Business.findByPk(businessId, { attributes: ['id', 'name', 'messenger_alerts_enabled'] })]);
    const name = (b && b.name) || 'PlanQ';
    // 워크스페이스 스위치(선택 기능 · 기본 꺼짐 · STEP1_CREDITS_DESIGN §3-1) · 월 포함량을 고를 플랜 코드
    const enabled = !!(b && b.messenger_alerts_enabled);
    const planCode = bp && bp.plan ? bp.plan.code : 'free';
    if (!bp || !bp.biz) return { paid: false, reason: 'no_plan', name, enabled, planCode };
    if (bp.exempt) return { paid: true, name, enabled, planCode };
    if (bp.inTrial) return { paid: false, reason: 'trial', name, enabled, planCode };
    if (!bp.active || !bp.plan || bp.plan.code === 'free') return { paid: false, reason: 'not_paid_plan', name, enabled, planCode };
    return { paid: true, name, enabled, planCode };
  } catch { return { paid: false, reason: 'plan_error', name: 'PlanQ', enabled: false, planCode: 'free' }; }
}


module.exports = { paidStatus };
