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

/** 들어갈 수 있는 워크스페이스 id(오름차순) — canEnter 와 같은 술어의 목록판. */
async function enterableIds(userId) {
  const live = [{ model: Business, required: true, where: { deleted_at: null }, attributes: [] }];
  const [members, clients] = await Promise.all([
    BusinessMember.findAll({ where: { user_id: userId, removed_at: null }, attributes: ['business_id'], include: live, raw: true }),
    Client.findAll({ where: { user_id: userId, status: 'active' }, attributes: ['business_id'], include: live, raw: true }),
  ]);
  return [...new Set([...members, ...clients].map((r) => Number(r.business_id)))].sort((a, b) => a - b);
}

/**
 * 현재 워크스페이스 판정 — **단일 원천** (워크스페이스 단일 정본 설계 C1).
 *   저장값이 사용 가능한 워크스페이스(멤버십·활성 고객, 삭제 제외)면 그것, 아니면 첫 워크스페이스, 없으면 null.
 *   /auth/me · refresh · 전환 · 푸시 숫자(services/appBadge)가 **모두 이 함수**를 쓴다 —
 *   같은 판정을 두 곳에 쓰면 "화면은 A, 서버는 NULL" 같은 어긋남이 다시 생긴다.
 * @param {number|null} storedId  users.active_business_id
 * @param {number[]} availableIds  이 사용자가 쓸 수 있는 워크스페이스 id (오름차순)
 */
function pickActiveBusinessId(storedId, availableIds) {
  const ids = (availableIds || []).map(Number);
  if (storedId && ids.includes(Number(storedId))) return Number(storedId);
  return ids.length ? ids[0] : null;
}

module.exports = { entryStatus, canEnter, enterableIds, pickActiveBusinessId };
