// 한도에 걸린 AI 를 «승인하고 이어 쓰기» 할 수 있는가 — 판정 한 곳. 화면·알림은 이 답만 본다(스스로 판정하지 않는다).
//   설계: Fable (docs/AI_STOP_NOTICE_DESIGN.md §3 ②-13~15) · Irene «이제 ai 사용이 멈춘다 승인하라고 알려야지»
//
//   승인 = 기존 추가 구매(addonBilling.requestAddon) 1묶음. 새 결제 길을 만들지 않는다.
//   blocked_reason: exempt(면제) · free_plan(무료엔 추가 구매가 없다) · trial(체험 중에는 추가 구매를 받지 않는다 — addonBilling.trialBlocksAddon)
//                   · platform_ai_down(우리 쪽 문제로 멈춤 — 결제해도 안 되는 것을 팔지 않는다) · not_available
const { KINDS, usageOf } = require('./usageLimitNotice');
const NEAR_SECONDS = 900;      // 녹음 15분 남음부터 «임박»
const PROVIDER = { qnote: 'deepgram', cue: 'openai' };

async function state(businessId, kind) {
  const planEngine = require('./plan');
  const { biz, plan, exempt } = await planEngine.getBusinessPlan(businessId);
  const no = (reason) => ({ approvable: false, blocked_reason: reason, quote: null, addon_code: KINDS[kind].addonCode });
  if (!biz) return no('not_available');
  if (exempt) return no('exempt');
  if (require('./aiOutage').isOpen(PROVIDER[kind])) return no('platform_ai_down');
  if (plan.code === 'free') return no('free_plan');
  if (require('./addonBilling').trialBlocksAddon(biz)) return no('trial');
  const quote = await require('./addonBilling').quoteAddon({ businessId, addonCode: KINDS[kind].addonCode, quantity: 1 });
  if (!quote) return no('not_available');
  if (quote.mode === 'next_bill') return no('not_available');   // 체험은 위에서 걸렀다 — 도는 구독이 없는 옛 계정이라 «체험 중» 이라 말하지 않는다
  return { approvable: true, blocked_reason: null, quote, addon_code: KINDS[kind].addonCode };
}

/** 한도에 닿았거나 곧 닿나 — 멤버의 승인 요청은 이때만 받는다 */
async function nearLimit(businessId, kind) {
  const u = await usageOf(businessId, kind);
  if (!u) return false;
  return kind === 'qnote' ? u.limit - u.used <= NEAR_SECONDS : u.used >= u.limit * 0.8;
}

module.exports = { state, nearLimit, NEAR_SECONDS };
