// 랜딩(공개 소개 페이지) 펼침 메뉴 ↔ 떠 있는 창 — «열린 메뉴와 팝업은 동시에 서지 않는다» (2026-12-17)
//   Irene: «우리 공개페이지 열면 팝업이 메뉴 뒤에서 열려. 모바일에서. 메뉴도 닫혀야 하고 순서도 틀렸어.»
//
// 랜딩 셸(LandingLayout)은 앱 셸(MainLayout)과 다른 트리라 앱의 «메뉴에서 창을 열면 메뉴를 닫는다»(ui-overlays.md 12-14) 가 없었다.
// 계약 — 나중에 연 것이 이긴다:
//   · 창(쿠키 설정·Q helper)이 열리면 LANDING_MENU_CLOSE_EVENT → 메뉴를 닫는다.
//   · 메뉴가 열리면 QHELPER_CLOSE_EVENT → Q helper 팝오버를 닫는다.
//   · Cue 가 폰에서 같은 화면을 옮길 때도 QHELPER_CLOSE_EVENT(utils/cueOpenTarget) — 서랍과 전체 검색창이 듣는다.
//   · 메뉴가 열린 동안 html[data-landing-menu='1'] — 쿠키 동의 띠·Q helper 버튼은 비킨다(display:none, 저장값 불변).
//   · 랜딩 머리줄 높이 html --pq-landing-gnb-h — Q helper 팝오버의 투명 막이 머리줄(햄버거)을 덮지 않게.
// 이벤트 이름은 여기 한 곳(손으로 두 번 쓰지 않는다).
export const LANDING_MENU_CLOSE_EVENT = 'planq:landing-menu-close';
export const QHELPER_CLOSE_EVENT = 'planq:qhelper-close';
export const LANDING_MENU_ATTR = 'landingMenu'; // → html[data-landing-menu]

export const closeLandingMenu = (): void => { window.dispatchEvent(new Event(LANDING_MENU_CLOSE_EVENT)); };
export const closeQhelper = (): void => { window.dispatchEvent(new Event(QHELPER_CLOSE_EVENT)); };
