// 로그인 화면 주소를 누구에게 여는가 — App.tsx(껍데기)와 appRoutes.tsx(앱 탭)가 같이 읽는다.
export type PlatformRole = 'platform_admin' | 'business_owner' | 'business_member' | 'client';

/** 직원 화면이지만 워크스페이스 없는 플랫폼 관리자도 쓰던 곳 — 고객(client)만 뺀다 */
export const STAFF_ROLES: PlatformRole[] = ['business_owner', 'business_member', 'platform_admin'];

/** 고객에게 여는 주소의 정본 (2026-12-28 · docs/CLIENT_SCREEN_FIT_DESIGN.md).
 *  새 화면은 roles(직원 전용)를 달거나 여기에 적는다 — 둘 다 아니면 scripts/guard-app-routes.js 가 막는다.
 *  전엔 roles 를 안 적으면 조용히 고객에게도 열려, 직원용 화면 열세 곳이 주소로 열렸다. */
export const CLIENT_OPEN_PATHS = [
  '/dashboard', '/home', '/inbox', '/notifications', '/share-receive', '/business/settings/notifications',
  '/talk', '/talk/:conversationId', '/tasks', '/tasks/:scope',
  '/projects', '/projects/p/:id', '/projects/:view', '/calendar',
  '/docs', '/docs/brief/:id', '/signatures/received', '/signatures/sent',
  '/profile', '/profile/security', '/bills',
  '/me/feedback',   // 고객도 문의를 남기고, 답 알림이 이 주소로 온다
];
