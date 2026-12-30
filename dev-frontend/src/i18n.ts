import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import HttpBackend from 'i18next-http-backend';
import LanguageDetector from 'i18next-browser-languagedetector';
import { publicPathLang } from './utils/englishPath';
import { rememberLanguage } from './utils/langPreference';

export const ALL_NS = ['common', 'auth', 'layout', 'profile', 'qnote', 'settings', 'qtalk', 'qtask', 'qproject', 'qdocs', 'qfile', 'clients', 'qcalendar', 'plan', 'legal', 'admin', 'dashboard', 'qbill', 'knowledge', 'insights', 'qtable', 'landing', 'errors', 'focus', 'qmail', 'qsale', 'wiki', 'org', 'appdownload', 'attendance', 'guest', 'payroll', 'cards', 'welcome', 'wspage', 'workcheck', 'setup', 'first', 'import'];

// 지연 묶음 — 로그인 뒤에도 먼저 받지 않는다. 그 기능 조각이 열릴 때 i18n.loadNamespaces 로 받는다.
//   'cueagent' = Cue 에이전트(내 PC) — 꺼진 워크스페이스·꺼진 서버에서는 번역 파일 요청이 0이어야 한다(4단계 B9).
//   'clientNotice' = 고객 안내 메일 창·더 받지 않기 화면 — 창을 열 때 받는다.
export const LAZY_NS = ['cueagent', 'clientNotice'];

// ★ 2026-11-01 — 첫 방문자(랜딩·로그인·가입)는 33개 1.2MB 를 다 받을 때까지 글자가 안 나왔다
//   (그동안 «pricingPage.plans.basic.name» 같은 이름이 보였고, 고친 뒤엔 빈 화면 1~3초).
//   공개 첫 화면에서는 그 화면이 쓰는 것만 먼저 받고 나머지는 준비된 뒤 뒤에서 받는다.
//   앱 화면(로그인 뒤)은 종전대로 전부 먼저 — t('ns:key') 를 useTranslation 없이 쓰는 곳이 있어 줄이지 않는다.
const PUBLIC_FIRST_NS = ['common', 'landing', 'auth', 'errors', 'legal', 'insights', 'appdownload'];
// ★ 2026-11-02 — 아이폰·아이패드·안드로이드 앱은 «/» 로 열리지만 랜딩을 보여 주지 않고 곧장 확인필요로 간다
//   (App.tsx NativeMarketingRedirect). 그런데 «/» 가 공개 첫 화면으로 잡혀 앱 첫 실행마다 랜딩 번역부터 받고,
//   앱 화면 번역 26개는 1.5초 뒤로 밀렸다. 앱 안에서는 공개 첫 화면 취급을 하지 않는다.
//   (Capacitor 가 문서보다 먼저 심는 전역으로 가른다 — 여기서 @capacitor/core 를 끌어오지 않는다)
const inNativeShell = (() => {
  try {
    const c = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    return !!c?.isNativePlatform?.();
  } catch { return false; }
})();
const startPath = (() => {
  try { return typeof window !== 'undefined' ? window.location.pathname : ''; } catch { return ''; }
})();
const isPublicFirstPath = !inNativeShell && (() => {
  try {
    const p = startPath;
    return /^\/(en(\/|$))?(pricing|features|about|service|security|start|start-call|insights|login|register|forgot-password|contact|details|diagnosis|blog|app|terms|privacy|legal|brochure|enterprise|compare|for|directory|w|guide)?(\/|$)/.test(p);
  } catch { return false; }
})();
// 회사 찾기·워크스페이스 공개 페이지·Q위키는 자기 묶음을 하나 더 쓴다 — 빼면 «dir.companies» 같은 이름이 보인다.
const publicFirstNs = [
  ...PUBLIC_FIRST_NS,
  ...(/^\/(en\/)?(directory|w)(\/|$)/.test(startPath) ? ['wspage', 'guest', 'welcome'] : []),
  ...(/^\/(en\/)?guide(\/|$)/.test(startPath) ? ['wiki'] : []),
];
// ★ 2026-12-25 — 공개 주소로 바로 열면 저장값·브라우저 언어와 상관없이 처음부터 그 주소의 언어로 시작한다(/en/… = 영어).
//   2026-12-28 한국어 주소도 같다 — 브라우저 언어를 따르던 동안 구글봇(영어 브라우저)이 한국어 주소를 전부 영어로 보았다.
//   앱 안은 제외 — 공개 주소가 대개 앱 화면으로 넘어가 앱 언어가 그 언어로 남는다.
const startLang = inNativeShell ? null : publicPathLang(startPath);

i18n
  .use(HttpBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    ...(startLang ? { lng: startLang } : {}),
    // ★ 2026-11-02 — 한국어 사용자는 영어 번역을 받지 않는다. 여태 «모자라면 영어로» 때문에 33개 이름공간을
    //   한국어·영어 두 벌(76개 요청) 받고 둘 다 해석했다(CPU ×4 실측 번역 처리 0.4초). ko/en 키는
    //   가드 `--category=parity` 가 0 차이로 막고 있어 한국어에 없는 키가 없다. 다른 언어는 종전대로 영어로 떨어진다.
    fallbackLng: (code: string) => (/^ko\b/.test(code) ? [] : ['en']),
    supportedLngs: ['en', 'ko'],

    ns: isPublicFirstPath ? publicFirstNs : ALL_NS,
    defaultNS: 'common',

    backend: {
      // 빌드 시점의 고정 ID 를 쿼리스트링으로 부착 → 새 배포 후 브라우저가 새 JSON 을 강제로 받음
      // 기존 빌드 JS 는 기존 ID 유지하므로 같은 배포 내에선 캐시 유효
      loadPath: `/locales/{{lng}}/{{ns}}.json?v=${typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'}`,
    },

    detection: {
      order: ['localStorage', 'navigator'],
      caches: [],   // 자동 저장 안 함 — 주소 때문에 정한 언어가 사람의 언어로 남는다. 저장은 utils/langPreference rememberLanguage
      lookupLocalStorage: 'i18nextLng',
    },

    interpolation: {
      escapeValue: false,
    },

    partialBundledLanguages: true,

    react: {
      useSuspense: false,
    },
  });

// ★ 2026-12-05 — 영어 «1 days»·«1 people» (Irene «1일 때 단수로»). 숫자 변수 이름이 count 가 아닌 문구가
//   수백 곳이라 호출부를 다 바꾸지 않고 번역 문구 안에서 고른다:
//   "{{n}} {{n, plural(one: day; other: days)}}" → 1 이면 one, 아니면 other. 숫자·«1,234» 문자열 둘 다.
//   한국어 문구는 이 형식을 쓰지 않는다(단위가 수에 따라 안 바뀜).
const registerPluralFormatter = () => {
  const f = i18n.services?.formatter;
  if (!f) return;
  f.add('plural', (value: unknown, _lng: string | undefined, options: Record<string, unknown>) => {
    const num = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim());
    const pick = num === 1 || num === -1 ? options.one : options.other;
    return typeof pick === 'string' ? pick : String(pick ?? '');
  });
};
registerPluralFormatter();
i18n.on('initialized', registerPluralFormatter);

// 공개 첫 화면이면 나머지 네임스페이스를 첫 글자가 나온 뒤 받는다(로그인 뒤 앱 화면이 기다리지 않게).
if (isPublicFirstPath) {
  const loadRest = () => { i18n.loadNamespaces(ALL_NS).catch(() => { /* 화면이 쓸 때 다시 받는다 */ }); };
  if (i18n.isInitialized) setTimeout(loadRest, 1500);
  else i18n.on('initialized', () => setTimeout(loadRest, 1500));
}

// ── 네이티브 앱 언어 보정 (2026-09-04) ──────────────────────────────────────────
// Irene: "사인인은 로그인 아니잖아. 왜 로그인 안나오고 사인인만 나와? 앱이 왜 달라?"
//
// iOS 앱 번들이 `CFBundleDevelopmentRegion: en` 이고 `CFBundleLocalizations` 가 없어서,
// WKWebView 의 `navigator.language` 가 **기기 언어와 무관하게 `en`** 을 돌려준다.
// 그래서 detection order 의 'navigator' 가 항상 en 을 집는다. 웹은 정상이다
// (실측: 새 방문자 ko-KR → 한국어). **앱에서만** 영어로 뜬 이유가 이것이다.
//
// 그동안 안 보였던 이유: 앱에 옛 `i18nextLng` 가 남아 있었다. 고객처럼 지우고 새로 받으면
// localStorage 가 비어 navigator 로 떨어지면서 처음 드러난다.
//
// 여기서는 Capacitor Device 플러그인으로 **기기 언어를 직접** 읽어 덮는다.
// 사용자가 이미 언어를 골랐으면(localStorage 값 존재) 건드리지 않는다.
// 앱 번들(Info.plist) 도 같이 고치는 것이 정석이지만, 그건 앱 재배포가 필요하고
// 이쪽은 **웹 배포만으로 즉시 반영**된다(앱이 운영 웹을 그대로 띄우는 껍데기라서).
(async () => {
  try {
    if (typeof window === 'undefined') return;
    const isNative = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.();
    if (!isNative) return;
    if (localStorage.getItem('i18nextLng')) return;   // 사용자가 고른 값 존중
    const { Device } = await import('@capacitor/device');
    const { value } = await Device.getLanguageTag();   // 예: 'ko-KR'
    const base = String(value || '').toLowerCase().split('-')[0];
    if (base === 'ko' || base === 'en') { rememberLanguage(base); await i18n.changeLanguage(base); }
  } catch { /* 실패하면 기존 감지 결과 그대로 — 회귀 0 */ }
})();

// ── <html lang> 을 실제 화면 언어에 맞춘다 (2026-09-14) ────────────────────────
// `index.html` 은 `lang="en"` 으로 **고정**이었다. 공개 링크(무인증 미리보기)를 여는 고객사
// 브라우저는 이 값을 보고 ①번역 제안 ②화면낭독기 발음 ③`:lang()` 규칙을 정한다.
// 한국어로 그려 놓고 `lang="en"` 이라고 적어 두면 크롬이 한국어 문서를 영어로 오인해
// "이 페이지를 번역하시겠습니까?" 를 거꾸로 띄운다. 감지 결과를 그대로 반영한다.
// index.html <title> 과 같은 글자일 때만 바꾼다 — «PlanQ …» 로 시작하는 문서·팝아웃 제목을 덮지 않게(Fable 비차단 2).
const DEFAULT_TITLE_KO = 'PlanQ \u2014 \uC77C\uC744 \uC77C\uB2F5\uAC8C \uD558\uB2E4';
const syncHtmlLang = (lng?: string) => {
  try {
    const base = String(lng || i18n.language || 'en').split('-')[0];
    if (typeof document !== 'undefined') document.documentElement.lang = base;
    // index.html 의 기본 탭 제목(한국어 슬로건)이 영어 화면(가입·로그인·시작하기)에 그대로 남던 것 — 페이지가 제목을 정하지 않았을 때만 바꾼다.
    if (typeof document !== 'undefined' && base !== 'ko' && document.title === DEFAULT_TITLE_KO) {
      const tt = i18n.t('common:appTitle');
      if (tt && tt !== 'appTitle') document.title = tt;
    }
  } catch { /* 문서가 없거나 접근 불가 — 표시에만 쓰이므로 삼킨다 */ }
};
i18n.on('languageChanged', syncHtmlLang);
i18n.on('initialized', () => syncHtmlLang());
i18n.on('loaded', () => syncHtmlLang());   // common 네임스페이스가 늦게 오면 그때 제목을 맞춘다
syncHtmlLang();

export default i18n;
