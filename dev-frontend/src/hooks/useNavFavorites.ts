// 사이드바 «빠른 이동» 즐겨찾기 — 읽기(/api/auth/me 의 nav_favorites)·저장(PUT /api/businesses/:id/me/nav-favorites).
//   메뉴 편집(useNavPrefsSave)과 같은 방식: 화면을 먼저 바꾸고, 실패하면 되돌린 뒤 던진다(apiFetch 는 실패해도 안 던진다).
//   설계 docs/SIDEBAR_QUICKNAV_DESIGN.md §4 — 칸을 nav_prefs 와 가른다(«기본으로» 가 즐겨찾기를 지우지 않게).
import { useCallback, useMemo, useRef } from 'react';
import { apiFetch, useAuth } from '../contexts/AuthContext';
import type { NavFavItem, NavFavorites } from '../config/navFavorites';

export function useNavFavorites() {
  const { user, updateUser } = useAuth();
  const items: NavFavItem[] = useMemo(() => user?.nav_favorites?.items || [], [user?.nav_favorites]);
  const userRef = useRef(user);
  userRef.current = user;
  // 저장은 한 번에 하나 — 겹치면 옛 값이 나중에 착지한다. 마지막 요청만 결과를 믿는다.
  const seqRef = useRef(0);

  const save = useCallback(async (next: NavFavItem[]) => {
    const u = userRef.current;
    const bizId = u?.business_id;
    if (!bizId) throw new Error('no_workspace');
    const prev = u?.nav_favorites ?? null;
    const body: NavFavorites | null = next.length ? { v: 1, items: next } : null;
    updateUser({ nav_favorites: body });
    const seq = ++seqRef.current;
    const res = await apiFetch(`/api/businesses/${bizId}/me/nav-favorites`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nav_favorites: body }),
    });
    const j = await res.json().catch(() => null);
    if (!res.ok || !j?.success) {
      if (seq === seqRef.current) updateUser({ nav_favorites: prev });
      throw new Error(j?.message || 'save_failed');
    }
    // 서버가 정리한 값(토큰 쿼리 제거 등)으로 맞춘다
    if (seq === seqRef.current) updateUser({ nav_favorites: j.data?.nav_favorites ?? null });
  }, [updateUser]);

  return { items, save, enabled: !!user?.business_id && user?.business_role !== 'client' };
}
