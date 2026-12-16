// 사용 통계 — 지금 접속중 (2026-12-16 · docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «2차» 3 · Fable 설계).
//   정본 = 핑(services/usageAnalytics/ping 이 버림 판정 — 대리 로그인·고객·AI·비멤버 — 을 통과시킨 뒤에만 부른다). 소켓은 안 쓴다.
//   메모리 Map `uid:biz:platform` → { activeAt(입력 있던 신호), seenAt(보이는 창의 아무 신호), menu }. DB 에 쓰지 않는다.
//   상태: 접속중 = now − activeAt ≤ 180초 · 자리 비움 = 그 밖이고 now − seenAt ≤ 180초 · 그 밖은 꺼짐(목록에서 빠짐).
// ★ 단일 프로세스 전제(PM2 fork 1개 — presence.js 와 같음). 재시작하면 비고, 화면 맥박(2분)으로 다시 찬다.
const WINDOW_MS = 180 * 1000;
const map = new Map();

function touch({ userId, businessId, platform, menu, active, nowMs }) {
  const key = `${userId}:${businessId}:${platform}`;
  const o = map.get(key) || { user_id: userId, business_id: businessId, platform, activeAt: 0, seenAt: 0, menu: null };
  o.seenAt = Math.max(o.seenAt, nowMs);
  if (active) o.activeAt = Math.max(o.activeAt, nowMs);
  if (menu) o.menu = menu;
  map.set(key, o);
  if (map.size > 20000) prune(nowMs);
}

function prune(nowMs) {
  for (const [k, o] of map) if (nowMs - o.seenAt > WINDOW_MS && nowMs - o.activeAt > WINDOW_MS) map.delete(k);
}

function stateOf(o, nowMs) {
  if (nowMs - o.activeAt <= WINDOW_MS) return 'active';
  if (nowMs - o.seenAt <= WINDOW_MS) return 'idle';
  return 'off';
}

/** 지금 접속중·자리 비움인 (사람·워크스페이스·기기) 목록 */
function snapshot(nowMs = Date.now()) {
  prune(nowMs);
  const out = [];
  for (const o of map.values()) {
    const state = stateOf(o, nowMs);
    if (state !== 'off') out.push({ ...o, state });
  }
  return out;
}

function forget(userId, businessId) {
  for (const [k, o] of map) if ((userId && o.user_id === userId) || (businessId && o.business_id === businessId)) map.delete(k);
}

function _clear() { map.clear(); }

module.exports = { touch, snapshot, stateOf, forget, WINDOW_MS, _clear };
