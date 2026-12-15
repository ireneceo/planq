// «이 사람이 이 워크스페이스에 들어갈 수 있나» — 술어 한 벌 (2026-12-15 · Fable 설계 «다른 워크스페이스 링크는 그 탭에서만»)
//
// 쓰는 곳 두 곳이 같은 판정을 봐야 한다:
//   ① POST /api/auth/switch-workspace — 정본(users.active_business_id)을 바꾸는 전환
//   ② middleware/workspaceContext.adoptPinned — 브라우저 탭 고정(X-Workspace-Pinned)이 정본이 아닌 워크스페이스를 범위로 쓰는 것
// 둘이 같으면 «고정 탭이 할 수 있는 일 = 전환해서 이미 할 수 있는 일» 이라 새 접근 권한이 0 이다.
// 판정: 워크스페이스가 있고 지워지지 않았다 ∧ (해제 안 된 멤버 ∨ 활성 고객).
// 캐시하지 않는다 — 멤버 해제·고객 보관이 다음 요청부터 바로 닫히게.
const { Business, BusinessMember, Client } = require('../models');

/** @returns {Promise<'ok'|'not_found'|'forbidden'>} */
async function entryStatus(userId, businessId) {
  const uid = Number(userId);
  const bid = Number(businessId);
  if (!Number.isInteger(uid) || uid <= 0 || !Number.isInteger(bid) || bid <= 0) return 'forbidden';
  const biz = await Business.findByPk(bid, { attributes: ['id', 'deleted_at'] });
  if (!biz || biz.deleted_at) return 'not_found';
  const member = await BusinessMember.findOne({ where: { user_id: uid, business_id: bid, removed_at: null }, attributes: ['id'] });
  if (member) return 'ok';
  const client = await Client.findOne({ where: { user_id: uid, business_id: bid, status: 'active' }, attributes: ['id'] });
  return client ? 'ok' : 'forbidden';
}

async function canEnter(userId, businessId) {
  return (await entryStatus(userId, businessId)) === 'ok';
}

module.exports = { entryStatus, canEnter };
