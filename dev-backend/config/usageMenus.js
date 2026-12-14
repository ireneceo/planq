// 사용 통계 — 메뉴 키 사전(닫힌 목록 한 곳) · 메뉴 기록 시행일 (docs/ADMIN_USAGE_ANALYTICS_DESIGN.md · Fable 차단 6)
//
// ★ 화면(dev-frontend/src/config/usageMenus.ts)과 한 벌이다 — 검사 scripts/check-usage-menus.js 가 키 목록을 대조한다.
// ★ 사전 밖 값은 저장하지 않고 버린다 — 경로·id·제목이 섞여 들어오는 것을 막는다.
// ★ MENU_TRACKING_FROM = 처리방침 1.6 시행일(dev-frontend/src/config/policyNotices.ts `privacy_1_6` 의 effective 와 같은 날).
//   이날 전(워크스페이스 시간대 날짜)에는 메뉴 키를 받지 않는다(접속 줄은 그대로 생긴다). 시행일을 미루면 세 곳을 같이 고친다:
//   여기 · policyNotices.ts · legal.json(ko/en) 변경 이력.
const MENU_TRACKING_FROM = '2026-12-29';

// 메뉴 키 → 멤버 메뉴 권한 키(services/permissions — 그 사람의 권한이 none 이면 «해당 없음»). null = 권한 없이 누구나.
const USAGE_MENUS = {
  dashboard: null,
  inbox: null,
  talk: 'qtalk',
  mail: 'qmail',
  sale: 'qsale',
  task: 'qtask',
  project: null,
  calendar: 'qcalendar',
  note: 'qnote',
  docs: 'qdocs',
  info: 'qinfo',
  files: 'qfile',
  bill: 'qbill',
  attendance: null,
  stats: 'insights',
  settings: null,
};

const MENU_KEYS = Object.keys(USAGE_MENUS);

function isUsageMenu(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(USAGE_MENUS, key);
}

module.exports = { MENU_TRACKING_FROM, USAGE_MENUS, MENU_KEYS, isUsageMenu };
