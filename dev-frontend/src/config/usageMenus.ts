// 사용 통계 메뉴 키 — 경로 앞부분 → 서버 사전 키(dev-backend/config/usageMenus.js USAGE_MENUS 와 한 벌 · 검사 dev-backend/scripts/check-usage-menus.js).
// 서버가 사전 밖 키는 버린다. 경로 원문은 보내지 않는다(업무 번호·문서 번호가 섞이지 않게 — docs/ADMIN_USAGE_ANALYTICS_DESIGN.md).
export const USAGE_MENU_BY_PATH: Array<[string, string]> = [
  ['/dashboard', 'dashboard'],
  ['/inbox', 'inbox'],
  ['/talk', 'talk'],
  ['/mail', 'mail'],
  ['/sale', 'sale'],
  ['/tasks', 'task'],
  ['/projects', 'project'],
  ['/calendar', 'calendar'],
  ['/notes', 'note'],
  ['/docs', 'docs'],
  ['/info', 'info'],
  ['/files', 'files'],
  ['/bills', 'bill'],
  ['/attendance', 'attendance'],
  ['/stats', 'stats'],
  ['/business/settings', 'settings'],
];

export function usageMenuOf(pathname: string): string | null {
  for (const [prefix, key] of USAGE_MENU_BY_PATH) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return key;
  }
  return null;
}
