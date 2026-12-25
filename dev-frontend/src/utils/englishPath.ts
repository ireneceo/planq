// 영어 공개 주소(/en · /en/…)인가 — 첫 화면 언어(i18n.ts)·계정 언어 맞춤(AuthContext)·EnglishRoute 가 같이 쓴다.
//   '/enterprise' 는 아니다.
export const isEnglishPublicPath = (pathname: string): boolean => /^\/en(\/|$)/.test(pathname);
