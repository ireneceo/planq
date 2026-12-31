// 공개 주소의 언어 — «주소가 언어를 정한다» (2026-12-28 · docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md 3절 · D127).
//   /en·/en/… = 영어, 그 밖의 검색 대상 공개 주소 = 한국어. 브라우저 언어·저장값·계정 언어로 바꾸지 않는다 —
//   전에는 브라우저 언어를 따라서 구글봇(영어 브라우저)이 한국어 주소를 전부 영어로 보았다(15일간 번역 요청 en 943 · ko 0).
//   첫 화면 언어(i18n.ts)·계정 언어 맞춤(AuthContext)·PathLanguage·공개 링크(PublicLink)·제목(useSeoHead)이 같이 쓴다.
//   ★ 여기서 services/native 를 끌어오지 않는다(i18n.ts 가 맨 먼저 읽는 파일) — 앱·팝아웃 판정은 전역값으로만.

/** 영어 공개 주소(/en · /en/…)인가. '/enterprise' 는 아니다. */
export const isEnglishPublicPath = (pathname: string): boolean => /^\/en(\/|$)/.test(pathname);

export type PageLang = 'ko' | 'en';

/** /en 을 벗긴 한국어 쪽 주소 */
export const stripEn = (pathname: string): string => pathname.replace(/^\/en(?=\/|$)/, '') || '/';

// 한국어·영어 짝이 있는 공개 화면. 로그인·가입·약관·공유 링크·서명·게스트·앱 화면은 없다(그쪽은 보는 사람의 언어).
//   새 공개 페이지를 만들면 여기에도 넣는다 — 빠지면 구글봇에게 영어로 보이고 링크에 /en 이 안 붙는다.
const PAIRED = /^\/(features|details|security|start|start-call|brochure|pricing|enterprise|service(\/(diagnosis|check))?|insights(\/[^/]+)?|guide(\/a\/[^/]+)?|about|contact|app|compare(\/[^/]+)?|for\/[^/]+|directory(\/[^/]+)?|w\/[^/]+)\/?$/;
export const isPairedPath = (pathname: string): boolean => {
  const p = stripEn(pathname);
  return p === '/' || PAIRED.test(p);
};

/** 앱(폰·데스크탑)·팝아웃 창 — 앱 언어로 보는 자리라 한국어 주소를 한국어로 고정하지 않는다(종전 그대로). */
const inAppShell = (): boolean => {
  try {
    const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean }; planqDesktop?: unknown };
    return !!w.Capacitor?.isNativePlatform?.() || !!w.planqDesktop || sessionStorage.getItem('pq_popout') === '1';
  } catch { return false; }
};

/** 이 주소가 정하는 화면 언어. 정하지 않는 화면이면 null. */
export function publicPathLang(pathname: string): PageLang | null {
  if (isEnglishPublicPath(pathname)) return 'en';
  return isPairedPath(pathname) && !inAppShell() ? 'ko' : null;
}

/** 공개 주소를 그 언어의 대표 주소로 — /en 접두어와 끝 «/» 까지. 짝이 없는 주소(가입·로그인·앱·바깥)는 그대로. */
export function publicPathFor(to: string, lang: PageLang): string {
  const m = /^(\/[^?#]*)(.*)$/.exec(to);
  if (!m || to.startsWith('//') || !isPairedPath(m[1])) return to;
  const base = stripEn(m[1]).replace(/\/+$/, '');
  return `${lang === 'en' ? '/en' : ''}${base}/${m[2]}`;
}
