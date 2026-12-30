// 세팅 초안 첫 화면(/setup) 판정 — 한 곳 (2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §5-1).
//   지금 워크스페이스의 대표 ∧ setup_prompt = pending 일 때만. 서버(/me)는 값만 싣는다(모든 역할 — 비밀 아님) — 대표 판정은 여기 한 곳.
//   옛 워크스페이스(NULL)·멤버·고객·관리자·고정 탭(다른 워크스페이스 링크)은 절대 안 간다.
//   2026-12-30 — 첫날 3단계가 있는 새 워크스페이스(first_request 값 있음)는 저절로 안 간다. 대시보드 «세팅 초안» 줄로 연다(docs/FIRST_DAY_DESIGN.md §3).
interface MinimalUser { business_role?: string | null; setup_prompt?: string | null; first_request?: string | null; view_pinned?: boolean }

export const SETUP_PATH = '/setup';

export function needsSetup(user: MinimalUser | null | undefined): boolean {
  if (!user || user.view_pinned) return false;
  return user.business_role === 'owner' && user.setup_prompt === 'pending' && !user.first_request;
}
