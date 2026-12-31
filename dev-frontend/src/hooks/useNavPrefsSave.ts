// 사이드바 «메뉴 편집» 저장 — 사람 × 지금 워크스페이스(서버 PUT /api/businesses/:id/me/nav-prefs · services/navPrefs).
//   화면을 먼저 바꾸고, 실패하면 되돌린 뒤 던진다 — 던져야 편집 칸이 «저장하지 못했어요» 를 띄운다
//   (apiFetch 는 실패해도 throw 하지 않는다).
import { useCallback, useRef } from 'react';
import { apiFetch, useAuth } from '../contexts/AuthContext';
import type { NavPrefs } from '../config/navPrefs';

export function useNavPrefsSave() {
  const { user, updateUser } = useAuth();
  // 두 칸(협업·개인)을 같이 편집하다 한꺼번에 저장하면, 렌더 전 값 위에 각자 덮어 한 칸이 사라진다 —
  //   마지막에 저장한 값을 ref 로 들고 그 위에 쌓고(next 가 함수면 그 값을 받는다), 서버에는 누른 순서대로 보낸다.
  const latest = useRef<NavPrefs | null>(null);
  latest.current = user?.nav_prefs ?? null;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  return useCallback(async (change: NavPrefs | null | ((cur: NavPrefs | null) => NavPrefs | null)) => {
    const bizId = user?.business_id;
    if (!bizId) throw new Error('no_workspace');
    const prev = latest.current;
    const next = typeof change === 'function' ? change(prev) : change;
    latest.current = next;
    updateUser({ nav_prefs: next });
    const before = queue.current;
    let done: () => void = () => {};
    queue.current = new Promise<void>((r) => { done = r; });
    await before;
    try {
      const res = await apiFetch(`/api/businesses/${bizId}/me/nav-prefs`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nav_prefs: next }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.success) { latest.current = prev; updateUser({ nav_prefs: prev }); throw new Error('save_failed'); }
    } finally { done(); }
  }, [user, updateUser]);
}
