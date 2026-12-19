// 플랫폼 관리자 — 워크스페이스 화면에서 «관리자로 통과» 하는가 (2026-12-19 · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §6 B2)
//
// 서버 규칙과 같은 한 줄: 플랫폼 관리자도 자기가 들어가 있는(역할이 있는) 워크스페이스에선 그 역할만 따른다.
//   business_role 이 있으면(대표·관리자·멤버·고객) 그 역할로만 판정 → 여기선 false.
//   역할이 없는 화면(워크스페이스 없음)만 종전 통과.
// 플랫폼 운영 화면(/admin 길목·메뉴·관리자 받은함 숫자)은 이 함수를 쓰지 않는다 — 그건 user.platform_role 그대로.
export function actsAsPlatformAdmin(user?: { platform_role?: string | null; business_role?: string | null } | null): boolean {
  return !!user && user.platform_role === 'platform_admin' && !user.business_role;
}
