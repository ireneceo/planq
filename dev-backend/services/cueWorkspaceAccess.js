// Cue 가 «이 사람이 지금 이 워크스페이스를 쓸 수 있나» 를 보는 술어 한 벌 (2026-12-14 routes/cue.js resolveBusinessId 에서 뺌).
//   살아 있는 워크스페이스(deleted_at 없음) ∧ (살아 있는 멤버십(removed_at NULL) ∨ 활성 고객).
//   /api/cue/help 의 범위 판정과 Cue 대화 기록 조회(services/cueHistory · routes/cue_history)가 **같은 함수**를 쓴다 —
//   기록 쪽이 사본을 만들면 «멤버에서 빠졌는데 기록은 보이는» 갈라짐이 생긴다(docs/CUE_HISTORY_SYNC_DESIGN.md §1-5).
async function workspaceUsable(userId, bizId) {
  if (!userId || !bizId) return false;
  const { BusinessMember, Business, Client } = require('../models');
  const biz = await Business.findByPk(bizId, { attributes: ['id', 'deleted_at'] });
  if (!biz || biz.deleted_at) return false;
  const isMember = await BusinessMember.findOne({
    where: { user_id: userId, business_id: bizId, removed_at: null },
    attributes: ['id'],
  });
  if (isMember) return true;
  const isClient = await Client.findOne({
    where: { user_id: userId, business_id: bizId, status: 'active' },
    attributes: ['id'],
  });
  return !!isClient;
}

module.exports = { workspaceUsable };
