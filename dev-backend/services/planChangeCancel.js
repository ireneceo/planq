// 요금제를 바꾸려다 만 미결제 청구를 고객이 직접 취소한다 — **한 곳** (2026-12-28 · D115)
//   업그레이드 창은 여는 순간 청구서를 만든다. 닫아도 남아서, Starter 는 그 청구서 때문에 멤버를 추가할 수 없었다(plan_change_pending).
//   닫는 일은 새 체크아웃이 옛 것을 닫을 때와 같은 함수(billing.replacePendingCheckout). 낸 구독·갱신 청구·입금 통보한 청구는 건드리지 않는다.
const { sequelize } = require('../config/database');

const err = (code) => Object.assign(new Error(code), { code });

/** 취소할 수 있는가 — 지금과 다른 요금제의 아직 안 낸 새 청구 ∧ 입금 통보 전 ∧ 예약한 내리기의 청구가 아님(그건 [예약 취소]) */
function isCancelable(payable, biz) {
  return !!(payable && payable.subscription && biz && payable.subscription.status === 'pending'
    && payable.subscription.plan_code !== biz.plan && !biz.scheduled_plan && !payable.payment.notify_paid_at);
}

/** 반환 { payment_id, plan_code } · 던짐: no_cancelable_change · card_payment_in_progress · card_session_check_failed */
async function cancelPendingChange(businessId) {
  const { Business, Payment } = require('../models');
  const billing = require('./billing'); const pps = require('./pendingPlanSync');
  const attributes = ['id', 'plan', 'scheduled_plan'];
  if (!isCancelable(await billing.findPayablePending(businessId), await Business.findByPk(businessId, { attributes }))) throw err('no_cancelable_change');
  await pps.expireReplaceableSessions(businessId);   // 열린 카드 결제창부터 닫는다 — 이미 결제됐으면 던진다(트랜잭션 전)
  const out = await sequelize.transaction(async (t) => {
    await pps.lockPayablePending(businessId, t);     // 잠금 순서: 청구 → biz
    const biz = await Business.findByPk(businessId, { attributes, transaction: t, lock: t.LOCK.UPDATE });
    const p = await billing.findPayablePending(businessId, { transaction: t });
    const fresh = p && await Payment.findByPk(p.payment.id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!fresh || fresh.status !== 'pending' || fresh.stripe_session_id || !isCancelable({ ...p, payment: fresh }, biz)) throw err('no_cancelable_change');
    await billing.replacePendingCheckout(businessId, t);
    return { payment_id: fresh.id, plan_code: p.subscription.plan_code };
  });
  require('./plan').invalidateBusinessCache(businessId);
  return out;
}

module.exports = { isCancelable, cancelPendingChange };
