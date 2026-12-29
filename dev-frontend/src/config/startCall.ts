// «무료 시작 상담 30분» 신청 주소 — 홈·요금·보안·광고 랜딩·앱이 모두 여기를 쓴다 (2026-12-29 · docs/START_CALL_DESIGN.md).
//   ★ «진단» 은 워프로랩 유료 서비스 이름이라 여기에 쓰지 않는다(D142). 옛 주소 /contact?type=onboarding·diagnosis-call 은 이리로 옮긴다.
//   ★ 주소를 바꾸면 버튼 측정(hooks/useLandingBeacon 의 isStartCallHref)도 같이 맞는지 본다.
export const START_CALL_URL = '/start-call';
export const LEGACY_CALL_TYPES = ['onboarding', 'diagnosis-call'];
export const isStartCallHref = (u: URL): boolean => /^(\/en)?\/start-call\/?$/.test(u.pathname);
