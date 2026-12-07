// 유료 판정 한 벌 — 알림 크론(워크스페이스마다)과 번호 연결 문(코드 발송)이 같이 쓴다(설계 §9 D1 · Fable 완료 검증 B-2).
//   체험 중·무료·멈춘 구독은 돈 드는 발송을 만들지 못한다. 결제 면제는 유료로 본다.
async function paidStatus(businessId) {
  try {
    const { getBusinessPlan } = require('../plan');
    const { Business } = require('../../models');
    const [bp, b] = await Promise.all([getBusinessPlan(businessId), Business.findByPk(businessId, { attributes: ['id', 'name'] })]);
    const name = (b && b.name) || 'PlanQ';
    if (!bp || !bp.biz) return { paid: false, reason: 'no_plan', name };
    if (bp.exempt) return { paid: true, name };
    if (bp.inTrial) return { paid: false, reason: 'trial', name };
    if (!bp.active || !bp.plan || bp.plan.code === 'free') return { paid: false, reason: 'not_paid_plan', name };
    return { paid: true, name };
  } catch { return { paid: false, reason: 'plan_error', name: 'PlanQ' }; }
}


module.exports = { paidStatus };
