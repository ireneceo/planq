// 워크스페이스 Cue·AI 를 이 사람에게 보여도 되나 — 화면 판정 한 곳 (2026-12-28 · D124 Irene «고객이 워크스페이스 ai 를 쓰면 안되지 않아?»).
//   고객에게는 없다(안내 문구도 안 띄운다). 고객이 쓰는 것은 «PlanQ 사용법»·문의뿐이다. 막는 것은 서버(cue_staff_only)이고 여기는 안 보이게 한다.
//   ★ MainLayout 아래에서도 쓰므로 react-router 훅을 쓰지 않는다.
import { useAuth } from '../contexts/AuthContext';

const STAFF = ['owner', 'admin', 'member'];

/** Cue 창·통합 검색 — 지금 워크스페이스의 직원인가(서버 cueWorkspaceAccess.workspaceUsable 과 같은 뜻). */
export function useWorkspaceCue(): boolean {
  const { user } = useAuth();
  return !!user?.business_id && STAFF.includes(user.business_role || '');
}

/** AI 단추 — 이 워크스페이스에서 고객인가. bizId 를 안 주면 지금 워크스페이스(업무 상세처럼 다른 워크스페이스 것을 여는 화면은 준다). */
export function useIsClientHere(bizId?: number | null): boolean {
  const { user } = useAuth();
  if (!user) return false;
  const id = Number(bizId || user.business_id || 0);
  const role = (user.workspaces || []).find((w) => Number(w.business_id) === id)?.role
    || (Number(user.business_id) === id ? user.business_role : null);
  return role === 'client';
}
