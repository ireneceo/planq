// 워크스페이스 멤버 명단 GET 한 문 — 같은 때 겹쳐 나가는 요청을 하나로 (2026-12-25).
//   살아 있는 탭이 많으면 새로고침 한 번에 /api/businesses/:id/members 가 11번 나갔다(화면마다 따로 부른다).
//   ★ 나눠 쓰는 것은 **아직 답이 안 온 요청**뿐이다 — 답이 온 뒤에는 새로 묻는다(기억하지 않는다 → 낡은 명단 없음).
//   ★ 명단을 **바꾼 직후** 다시 읽는 곳은 이것을 쓰지 않는다(services/workspace.listMembers) — 바꾸기 전에 떠난 답을 받을 수 있다.
import { apiFetch } from '../contexts/AuthContext';

const inflight = new Map<string, Promise<Response>>();

/** apiFetch 와 똑같이 쓴다 — 부른 곳마다 자기 사본(Response)을 받는다. */
export function fetchMembers(businessId: number | string): Promise<Response> {
  const key = String(businessId);
  let p = inflight.get(key);
  if (!p) {
    p = apiFetch(`/api/businesses/${key}/members`);
    inflight.set(key, p);
    const done = () => { if (inflight.get(key) === p) inflight.delete(key); };
    p.then(done, done);
  }
  return p.then((r) => r.clone());
}
