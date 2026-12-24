// cronalive-exempt: 관리자 AI 사용량 — 플랫폼 전체를 고객 종류로 나누는 술어(워크스페이스 단위 작업 아님)
// AI 실비를 «어떤 고객 몫인가» 로 나눈다 (2026-12-24, Irene «고객 종류별·서버별로 나눠서 보이게»).
//   새 칸을 만들지 않는다 — 종류는 이미 있는 businesses.billing_exempt_kind, 면제 여부는 billingExemptView.isExemptNow(만료일 포함),
//   유료 여부는 planActive.subscriptionState 한 곳으로 본다.
//   ★ **지금 상태** 로 나눈다 — 장부에는 그때의 종류가 없다. 면제가 끝난 테스터는 지난 기록까지 유료/무료로 옮겨 간다(화면 안내에 적는다).
//   ★ business_id 0 · 지워져 행이 없는 워크스페이스 = 모름. 추정하지 않는다.
const { isExemptNow } = require('./billingExemptView');
const { subscriptionState } = require('./planActive');

const GROUPS = ['paid', 'free_trial', 'tester', 'partner', 'internal', 'unknown'];
const GROUP_BIZ_COLS = ['id', 'plan', 'subscription_status', 'plan_expires_at', 'grace_ends_at',
  'billing_exempt', 'billing_exempt_kind', 'billing_exempt_until'];

/** 워크스페이스 행(raw) → 종류. 행이 없으면 'unknown'. */
function groupOf(biz) {
  if (!biz || !biz.id) return 'unknown';
  if (isExemptNow(biz)) {
    const kind = biz.billing_exempt_kind || 'internal';   // plan.js getBusinessPlan 과 같은 기본값
    return GROUPS.includes(kind) ? kind : 'unknown';
  }
  const st = subscriptionState({
    plan: biz.plan, status: biz.subscription_status, planExpiresAt: biz.plan_expires_at, graceEndsAt: biz.grace_ends_at,
  });
  return st.code !== 'free' && st.active && biz.subscription_status !== 'trialing' ? 'paid' : 'free_trial';
}

module.exports = { GROUPS, GROUP_BIZ_COLS, groupOf };
