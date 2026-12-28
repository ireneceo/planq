// Cue 가 «이 사람이 지금 이 워크스페이스의 Cue 를 쓸 수 있나» 를 보는 술어 한 벌 (2026-12-14 routes/cue.js resolveBusinessId 에서 뺌).
//   살아 있는 워크스페이스(deleted_at 없음) ∧ 살아 있는 멤버십(removed_at NULL).
//   ★ 2026-12-28 Irene «고객이 워크스페이스 ai 를 쓰면 안되지 않아?» — 고객(Client)은 뺐다(결정 D124). 여태 활성 고객도 통과해
//     고객 질문이 회사 Cue 횟수를 썼다. 고객은 «PlanQ 사용법»(qhelper)과 문의만 쓴다. 멤버이면서 고객인 사람은 멤버다(D12).
//   /api/cue/help 의 범위 판정과 Cue 대화 기록 조회(services/cueHistory · routes/cue_history)가 **같은 함수**를 쓴다 —
//   기록 쪽이 사본을 만들면 «멤버에서 빠졌는데 기록은 보이는» 갈라짐이 생긴다(docs/CUE_HISTORY_SYNC_DESIGN.md §1-5).
async function workspaceUsable(userId, bizId) {
  if (!userId || !bizId) return false;
  const { BusinessMember, Business } = require('../models');
  const biz = await Business.findByPk(bizId, { attributes: ['id', 'deleted_at'] });
  if (!biz || biz.deleted_at) return false;
  const isMember = await BusinessMember.findOne({
    where: { user_id: userId, business_id: bizId, removed_at: null },
    attributes: ['id'],
  });
  return !!isMember;
}

module.exports = { workspaceUsable };
