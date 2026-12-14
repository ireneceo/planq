// routes/appRedirects.ts — 로그인한 앱 안의 «옛 주소 → 새 주소» 넘기기 표 (2026-12-14)
//
// 왜 한 표인가: 이 넘기기가 App.tsx(폰·좁은 폭 = 미러 모드 라우터)에만 있고 탭 pane(데스크탑·아이패드 = 탭 모드,
//   components/Tab/TabPane.tsx 의 MemoryRouter)에는 없어서, 데스크탑에서 `/admin` 을 열면 탭 이름 «관리» 만 뜨고
//   본문이 비었다(Irene 12-14 AI 테스트 — 폰은 정상). `/stats`·`/todo`·`/records`·`/billing` 도 같은 빈 탭이었다.
//   두 라우터가 이 표 하나를 같이 읽는다. 검사기 `scripts/guard-app-routes.js` 가 App.tsx 에 표 밖 넘기기를 새로 쓰면 막는다.
//
// 공개 화면 넘기기(/beta·/wiki·/blog)는 로그인 밖이라 여기 없다. `/knowledge` 는 쿼리를 들고 가야 해서 따로 둔다.
export const APP_REDIRECTS: ReadonlyArray<{ from: string; to: string }> = [
  { from: '/todo', to: '/inbox' },            // 옛 북마크
  { from: '/stats', to: '/stats/overview' },  // 통계 첫 화면
  { from: '/records', to: '/docs' },          // 폐지된 표 목록 → 문서
  { from: '/billing', to: '/bills' },         // 옛 청구 주소
  { from: '/admin', to: '/admin/dashboard' }, // 플랫폼 관리자 첫 화면
];
