// 랜딩 마케팅 측정 — GTM(안에 GA4·Meta 픽셀) 을 «싣는가» 와 «무엇을 보내는가» 의 한 곳 (2026-10-17).
//   설계 정본 docs/MARKETING_TRACKING_DESIGN.md (Fable 설계 PASS). 이 파일 밖에서 dataLayer·gtag·fbq 를 만지지 않는다.
//
// ★ 범위 = 랜딩(공개 소개) + 가입 화면뿐(§2). 워크스페이스 앱·공유 링크·로그인 사용자·앱(네이티브)·초대 가입은 싣지도 않는다 —
//   제3자 스크립트는 DOM 을 읽을 수 있고, 앱 DOM 에는 고객사 데이터가 있다.
// ★ 태그를 실은 문서에서 범위 밖으로 나가면 문서를 새로 읽는다(leaveScope) — SPA 라 스크립트가 메모리에 남아
//   GA4·픽셀이 앱 주소(pushState)를 따라 보낸다. 철회 순서에 기대지 않고 통째로 버린다.
// ★ 켜는 스위치는 platform_settings.gtm_container_id(서버별 DB) — 비어 있으면 아무것도 안 한다(dev 기본 꺼짐).
// ★ 동의(§4, Fable K2 변형): 한국 방문자 = 기본 켜짐 + 띠(끌 수 있음) / 그 밖 = «허용» 전에는 싣지 않음.
// ★ 개인정보는 싣지 않는다 — 이메일·이름·전화·회사·본문·id·토큰 0. 주소는 경로 + utm_* 만(sanitizeLocation).
//
// ★ OpenAI(ChatGPT 광고) 측정 픽셀(2026-12-20 · docs/marketing/AD_MEASUREMENT_DESIGN.md §4-2 · Fable 조건 1~6) — GTM 밖에서 직접 싣는다.
//   · «실었다» 는 한 깃발(tagsLoaded = GTM ∨ OpenAI) — 범위 밖으로 나가면 어느 쪽이든 문서를 새로 읽는다.
//   · **광고(ads) 동의가 참일 때만** · ID 는 서버가 «켜졌을 때(공지 + 7일)» 만 준다(services/openaiPixel).
//   · **개인정보 입력 칸이 있는 화면(가입·문의·진단)에는 싣지 않는다** — OpenAI «자동 고급 매칭» 은 화면에서 고객 정보를 스스로 찾는데
//     코드로 끄는 설정이 공식 문서에 없다. 실린 채 그 화면으로 가면 문서를 새로 읽어 버린다(mustDropOpenai).
//     가입·문의 전환은 D 단계 서버 전송으로 보낸다(이 픽셀은 페이지 조회 + 광고 클릭 표식 __oppref 만).
//   · SDK 는 source_url 로 **출처 + 경로**(쿼리·# 없음)와 브라우저 정보(client hints)를 스스로 보낸다 — 공식 문서의 «origin 만» 과 달랐다(2026-12-20 실측).
//     처리방침 제8조가 이 범위를 적는다. 우리가 덧붙이는 것은 contents id(페이지 종류)뿐.
//   · 광고 동의를 끄면 oaiq("consent", false)(공식: 쿠키 둘을 지운다) + 우리가 한 번 더 지우고 + 문서 새로 읽기.
import { isNativeApp } from './native';

const GTM_ORIGIN = 'https://www.googletagmanager.com';
const OAI_SDK = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
const OAI_COOKIES = ['__oppref', '__oppcref', '__obref', '__oaiq_consent'];   // __oppcref = 주소에 oppcref(쇼핑 광고 표식)가 있을 때만 · SDK 0.1.106 실측   // __oaiq_consent = SDK 가 «동의 끔» 때 남기는 거부 표시(30일)
// OpenAI SDK 를 절대 싣지 않는 페이지 종류 — 이름·이메일·전화를 치는 칸이 있다
const OAI_FORM_TYPES = new Set(['register', 'contact', 'diagnosis']);
const CONSENT_KEY = 'planq:consent';
const SIGNUP_KEY = 'planq:mkt-signup-sent';
export const CONSENT_OPEN_EVENT = 'planq:open-consent';
export const CONSENT_CHANGED_EVENT = 'planq:consent-changed';

export interface Consent { v: 1; analytics: boolean; ads: boolean; at: number }

// ── 범위 ─────────────────────────────────────────────────────────────────────
// 랜딩 방문 집계(dev-backend/routes/landing_visits.js · public/seo-pages.json)와 같은 목록 + 가입 화면.
const LANDING_PAGES: Record<string, string> = {
  '/': 'home', '/features': 'features', '/details': 'details', '/security': 'security', '/start': 'start', '/start-call': 'start_call', '/brochure': 'brochure', '/pricing': 'pricing', '/enterprise': 'enterprise',
  '/service': 'service', '/service/diagnosis': 'diagnosis', '/insights': 'insights_list', '/guide': 'wiki',
  '/about': 'about', '/contact': 'contact', '/app': 'app', '/privacy': 'legal', '/terms': 'legal',
  '/register': 'register',
  // 광고 그룹 전용 랜딩(2026-12-14 · noindex — docs/marketing/AD_MEASUREMENT_DESIGN.md Q2)
  '/for/client-requests': 'ad_landing', '/for/project-management': 'ad_landing', '/for/quotes-invoices': 'ad_landing',
};

function stripPath(pathname: string): string {
  let p = String(pathname || '/').split(/[?#]/)[0].toLowerCase();
  if (p === '/en' || p === '/en/') return '/';
  if (p.startsWith('/en/')) p = p.slice(3);
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p || '/';
}

/** 이 주소의 페이지 종류 — 범위 밖이면 null. */
export function pageTypeOf(pathname: string): string | null {
  const p = stripPath(pathname);
  if (LANDING_PAGES[p]) return LANDING_PAGES[p];
  if (/^\/insights\/[a-z0-9][a-z0-9-]{0,120}$/.test(p)) return 'article';
  if (/^\/guide\/a\/[a-z0-9][a-z0-9-]{0,120}$/.test(p)) return 'wiki';
  if (/^\/compare\/[a-z0-9][a-z0-9-]{0,80}$/.test(p)) return 'compare';
  return null;
}

/** 가입 완료 착지(/register?done=1) — «로그인한 사람 제외» 의 유일한 예외(§3-3). */
export function isSignupDone(pathname: string, search: string): boolean {
  return stripPath(pathname) === '/register' && new URLSearchParams(search).get('done') === '1';
}

/** 태그를 실어도 되는 주소·사람인가. 판정은 여기 한 곳. */
export function isTrackable(pathname: string, search: string, loggedIn: boolean): boolean {
  if (isNativeApp()) return false;
  const type = pageTypeOf(pathname);
  if (!type) return false;
  if (type === 'register') {
    // 초대 가입·다른 곳으로 돌아가는 가입은 획득이 아니고, 주소에 초대 토큰이 실린다 — 싣지 않는다.
    if (new URLSearchParams(search).has('redirect')) return false;
    if (isSignupDone(pathname, search)) return true;
  }
  return !loggedIn;
}

/** 보내는 주소 — 경로 + utm_* 만. 쿼리의 나머지(토큰·plan 등)와 해시는 버린다. */
export function sanitizeLocation(href: string): string {
  try {
    const u = new URL(href);
    const keep = new URLSearchParams();
    u.searchParams.forEach((v, k) => { if (/^utm_[a-z]{1,20}$/i.test(k)) keep.set(k, v.slice(0, 100)); });
    const q = keep.toString();
    return `${u.origin}${u.pathname}${q ? `?${q}` : ''}`;
  } catch { return ''; }
}

// ── 동의 ─────────────────────────────────────────────────────────────────────
export function isKoreanVisitor(): boolean {
  try {
    const langs = [navigator.language, ...(navigator.languages || [])].map((l) => String(l || '').toLowerCase());
    if (langs.some((l) => l.startsWith('ko'))) return true;
    return Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Seoul';
  } catch { return false; }
}

export function readConsent(): Consent | null {
  try {
    const v = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null') as Consent | null;
    if (v && v.v === 1 && typeof v.analytics === 'boolean' && typeof v.ads === 'boolean') return v;
  } catch { /* 저장소를 못 쓰면 고르지 않은 것 */ }
  return null;
}

/** 지금 적용되는 동의 — 고른 값, 없으면 한국 방문자만 기본 켜짐. null = 허용 전(싣지 않음). */
export function effectiveConsent(): { analytics: boolean; ads: boolean } | null {
  const c = readConsent();
  if (c) return { analytics: c.analytics, ads: c.ads };
  return isKoreanVisitor() ? { analytics: true, ads: true } : null;
}

export function saveConsent(analytics: boolean, ads: boolean): void {
  const prev = effectiveConsent();
  try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ v: 1, analytics, ads, at: Date.now() } satisfies Consent)); } catch { /* noop */ }
  if (!ads) {
    // 광고 동의 끔 — OpenAI 쿠키를 지운다(예전 방문에서 남은 것도). 실려 있으면 SDK 에 거부를 알리고 문서를 통째로 버린다.
    if (oaiLoaded) { try { oaiq()('consent', false); } catch { /* noop */ } }
    clearOpenaiCookies();
    if (oaiLoaded) { window.location.reload(); return; }
  }
  if (loadedId) {
    // 이미 실었는데 둘 다 껐으면 스크립트를 통째로 버린다(새로 읽기). 일부만 바뀌면 Consent Mode 로 알린다.
    if (!analytics && !ads) { window.location.reload(); return; }
    if (!prev || prev.analytics !== analytics || prev.ads !== ads) {
      gtag('consent', 'update', consentFields(analytics, ads));
      dl().push({ event: 'pq_consent_update', ads_allowed: ads ? '1' : '0' });
    }
  }
  try { window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT)); } catch { /* noop */ }
}

function consentFields(analytics: boolean, ads: boolean) {
  const a = ads ? 'granted' : 'denied';
  return { analytics_storage: analytics ? 'granted' : 'denied', ad_storage: a, ad_user_data: a, ad_personalization: a };
}

// ── 설정(ID) ─────────────────────────────────────────────────────────────────
export interface TagConfig { gtm: string | null; openai: string | null }
let configPromise: Promise<TagConfig> | null = null;
/** 두 ID — 기존 공개 GET /api/platform/info 의 칸. 모양이 틀리면 꺼짐. OpenAI 는 서버가 켜졌을 때만 준다. */
export function loadTagConfig(): Promise<TagConfig> {
  if (!configPromise) {
    configPromise = fetch('/api/platform/info')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const g = String(j?.data?.gtm_container_id || '').trim();
        const o = String(j?.data?.openai_pixel_id || '').trim();
        return { gtm: /^GTM-[A-Z0-9]{4,12}$/.test(g) ? g : null, openai: /^[A-Za-z0-9]{10,40}$/.test(o) ? o : null };
      })
      .catch(() => ({ gtm: null, openai: null }));
  }
  return configPromise;
}
/** 실을 측정 도구가 하나라도 있나(동의 띠·쿠키 설정 버튼을 보일지). */
export function hasAnyTag(): Promise<boolean> {
  return loadTagConfig().then((c) => !!(c.gtm || c.openai));
}
/** 옛 이름 — GTM 컨테이너 ID */
export function loadContainerId(): Promise<string | null> {
  return loadTagConfig().then((c) => c.gtm);
}

// ── OpenAI 픽셀 ──────────────────────────────────────────────────────────────
type Oaiq = ((...a: unknown[]) => void) & { q?: unknown[] };
function oaiq(): Oaiq {
  const w = window as unknown as { oaiq?: Oaiq };
  if (!w.oaiq) {
    // 공식 로더와 같은 큐 — SDK 가 뜨기 전 부른 것을 담아 두었다가 SDK 가 읽는다.
    // eslint-disable-next-line prefer-rest-params
    const q = function () { (q.q as unknown[]).push(arguments); } as unknown as Oaiq;
    q.q = [];
    w.oaiq = q;
  }
  return w.oaiq;
}
function clearOpenaiCookies(): void {
  try {
    const host = window.location.hostname;
    const parts = host.split('.');
    const domains = ['', host, `.${host}`];
    for (let i = 1; i < parts.length - 1; i += 1) domains.push(`.${parts.slice(i).join('.')}`);
    for (const name of OAI_COOKIES) {
      for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ''}`;
    }
  } catch { /* noop */ }
}
let oaiLoaded = false;
let oaiLastPath = '';
function measureOpenaiPage(kind: string): void {
  // 같은 화면을 두 번 세지 않는다 — 실릴 때 센 화면을 바로 뒤 track 이 또 보내는 경합(Fable 2차 비차단 3)
  //   경로만 본다(의도) — OpenAI 에는 페이지 «종류» 만 가므로 같은 경로에서 쿼리만 바뀌는 이동은 새 페이지가 아니다.
  const path = window.location.pathname;
  if (path === oaiLastPath) return;
  oaiLastPath = path;
  const k = kind.slice(0, 40);
  try { oaiq()('measure', 'page_viewed', { type: 'contents', contents: [{ id: k, name: k, content_type: 'page' }] }); } catch { /* noop */ }
}
// ★ 자동 고급 매칭(Automatic advanced matching) — SDK 는 이 픽셀의 설정 파일(bzrcdn …/pixel-config/v1/<ID>.json)을 읽고,
//   켜져 있으면 화면 전체의 입력(change·keydown·click·submit)과 본문에서 이메일·전화·이름을 찾아 보낸다(2026-12-20 SDK 0.1.106 원문 확인).
//   코드로 끄는 설정이 없고 Ads Manager 에서만 끈다 — 그래서 우리가 **같은 파일을 먼저 읽어 꺼짐(false)일 때만** 싣는다.
//   읽기 실패·모양이 다름·true = 안 싣는다. 입력 화면 제외(OAI_FORM_TYPES)는 그 위에 한 겹 더.
const OAI_CONFIG = (id: string) => `https://bzrcdn.openai.com/pixel-config/v1/${encodeURIComponent(id)}.json`;
const matchingCache = new Map<string, Promise<boolean>>();
/** 이 픽셀의 자동 고급 매칭이 분명히 꺼져 있나. 관리자 화면도 같은 판정을 쓴다. */
export function openaiMatchingState(id: string): Promise<'off' | 'on' | 'unknown'> {
  // 3초 안에 답이 없으면 «모름» = 안 싣는다(닫힌 쪽 · 다른 측정은 이 응답을 기다리지 않는다).
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ac ? window.setTimeout(() => ac.abort(), 3000) : 0;
  return fetch(OAI_CONFIG(id), { credentials: 'omit', cache: 'no-store', signal: ac ? ac.signal : undefined })
    .finally(() => { if (timer) window.clearTimeout(timer); })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && typeof j.automatic_advanced_matching_enabled === 'boolean'
      ? (j.automatic_advanced_matching_enabled ? 'on' : 'off') : 'unknown') as 'off' | 'on' | 'unknown')
    .catch(() => 'unknown' as const);
}
function openaiMatchingOff(id: string): Promise<boolean> {
  if (!matchingCache.has(id)) matchingCache.set(id, openaiMatchingState(id).then((st) => st === 'off'));
  return matchingCache.get(id) as Promise<boolean>;
}
/** 이 주소에 OpenAI SDK 가 있어도 되나(개인정보 입력 화면이 아님). */
export function openaiAllowedAt(pathname: string): boolean {
  const type = pageTypeOf(pathname);
  return !!type && !OAI_FORM_TYPES.has(type);
}
/** OpenAI SDK 가 실린 채 입력 화면으로 왔나 — 그러면 문서를 새로 읽어 SDK 를 버려야 한다. */
export function mustDropOpenai(pathname: string): boolean {
  return oaiLoaded && !openaiAllowedAt(pathname);
}
export function loadState(): { gtm: boolean; openai: boolean } { return { gtm: !!loadedId, openai: oaiLoaded }; }

// ── 싣기·보내기 ──────────────────────────────────────────────────────────────
type DataLayer = Array<unknown> & { push: (...a: unknown[]) => number };
function dl(): DataLayer {
  const w = window as unknown as { dataLayer?: DataLayer };
  if (!w.dataLayer) w.dataLayer = [] as unknown as DataLayer;
  return w.dataLayer;
}
// gtag 는 arguments 객체를 넣어야 GTM 이 명령으로 읽는다(배열이면 데이터로 읽는다).
function gtag(..._args: unknown[]): void {
  // eslint-disable-next-line prefer-rest-params
  dl().push(arguments);
}

let loadedId: string | null = null;
/** 측정 도구가 하나라도 실려 있나 — «한 깃발»(범위 밖 이동·가입 완료 이동이 이것을 본다). */
export function tagsLoaded(): boolean { return !!loadedId || oaiLoaded; }

let referrerPatched = false;
/** 범위 안에서만 부른다. ID·동의가 있으면 GTM·OpenAI 를 (각각 한 번) 싣는다. 하나라도 실려 있으면 true. */
export async function ensureLoaded(): Promise<boolean> {
  // 마지막 방어선 — 부르는 쪽이 판정을 빠뜨려도 범위 밖 주소·돌아갈 곳(토큰이 실린다)이 있는 주소에서는 싣지 않는다
  //   (Fable 완료 검증 1차 FAIL: 이메일 가입이 /register?redirect=/c/<토큰> 에서 실을 뻔했다).
  if (!pageTypeOf(window.location.pathname) || new URLSearchParams(window.location.search).has('redirect')) return false;
  const cfg = await loadTagConfig();
  const c = effectiveConsent();
  const wantGtm = !!cfg.gtm && !!c && (c.analytics || c.ads) && !loadedId;
  if (wantGtm && c) {
    if (!referrerPatched) { referrerPatched = true; patchReferrer(); }
    loadGtm(cfg.gtm as string, c);
  }
  // OpenAI — **기다리지 않는다**(설정 파일 확인은 따로 돈다 · Fable 완료 검증 FAIL 2: GA4 페이지뷰가 OpenAI 응답에 묶였다).
  //   실리면 loadOpenai 가 지금 페이지의 page_viewed 를 스스로 보낸다. 그 뒤 화면 안 이동은 track 이 보낸다.
  if (cfg.openai && c && c.ads && !oaiLoaded && openaiAllowedAt(window.location.pathname)) void maybeLoadOpenai(cfg.openai);
  return tagsLoaded();
}

/** 자동 고급 매칭이 «분명히 꺼짐» 일 때만 싣는다(아니면 안 싣는다 — 닫힌 쪽). 기다리는 사이 화면·동의가 바뀌었을 수 있어 다시 본다. */
async function maybeLoadOpenai(pixelId: string): Promise<void> {
  const off = await openaiMatchingOff(pixelId);
  const now = effectiveConsent();
  if (!off || oaiLoaded || !now || !now.ads || !openaiAllowedAt(window.location.pathname)
    || new URLSearchParams(window.location.search).has('redirect')) return;
  if (!referrerPatched) { referrerPatched = true; patchReferrer(); }
  loadOpenai(pixelId);
}

function patchReferrer(): void {
  // 같은 사이트 안에서 온 referrer 는 출처(origin)만 남긴다 — 공유 링크(/public/…/<토큰>·/c/<토큰>) 에서 홈으로 문서 이동하면
  //   document.referrer 에 토큰 주소가 실려 GA4 page_referrer·픽셀이 그대로 읽는다. 사이트 안 이동은 유입 경로로 의미가 없다.
  //   (밖에서 온 referrer — 검색·SNS — 는 그대로 둔다. 링크 쪽 rel="noreferrer" 와 겹으로.)
  try {
    const ref = document.referrer;
    if (ref && new URL(ref).origin === window.location.origin && !pageTypeOf(new URL(ref).pathname)) {
      Object.defineProperty(document, 'referrer', { configurable: true, get: () => `${window.location.origin}/` });
    }
  } catch { /* 못 덮으면 링크 쪽 noreferrer 가 막는다 */ }
}

function loadGtm(id: string, c: { analytics: boolean; ads: boolean }): void {
  // 동의 기본값이 먼저 — GTM 은 큐를 순서대로 읽는다.
  gtag('consent', 'default', consentFields(c.analytics, c.ads));
  dl().push({ 'gtm.start': Date.now(), event: 'gtm.js', ads_allowed: c.ads ? '1' : '0' });
  const s = document.createElement('script');
  s.async = true;
  s.src = `${GTM_ORIGIN}/gtm.js?id=${encodeURIComponent(id)}`;
  s.dataset.pqMarketing = '1';
  document.head.appendChild(s);
  loadedId = id;
}

function loadOpenai(pixelId: string): void {
  const q = oaiq();
  q('init', { pixelId });
  // 광고 동의가 있을 때만 여기 온다 — 예전에 껐다 켠 방문자의 거부 표시(__oaiq_consent)가 남아 있어도 지금 동의를 알린다(Fable 2차 비차단 1).
  q('consent', true);
  // 실린 그 페이지를 센다(실리기 전 track 은 OpenAI 로 보내지 않았다 — 두 번 세지 않는다).
  measureOpenaiPage(String(pageTypeOf(window.location.pathname) || 'other'));
  const s = document.createElement('script');
  s.async = true;
  s.src = OAI_SDK;
  s.dataset.pqMarketing = 'openai';
  document.head.appendChild(s);
  oaiLoaded = true;
}

export type MarketingEvent =
  | 'pq_page_view' | 'pq_view_pricing' | 'pq_view_service' | 'pq_cta_click' | 'pq_signup_view' | 'pq_sign_up'
  | 'pq_lead' | 'pq_diagnosis_start' | 'pq_diagnosis_complete' | 'pq_diagnosis_email' | 'pq_app_download'
  | 'pq_workcheck_start';   // 무료 «내 업무 점검» 소개 → 시작 버튼 (2026-12-11)

/**
 * 이벤트 한 건. 실려 있지 않거나 지금 주소가 범위 밖이면 아무것도 안 한다.
 *   params 에 개인정보를 넣지 않는다 — 범주값(고른 칸·종류)만.
 */
export function track(
  event: MarketingEvent, params: Record<string, string | number | undefined> = {},
  opts: { onDone?: () => void; to?: 'all' | 'gtm' | 'openai' } = {},
): void {
  const to = opts.to || 'all';
  // OpenAI — 페이지 조회만(전환은 D 단계 서버 전송). 우리가 싣는 것은 페이지 «종류» 하나 — 주소(쿼리 빼고)·브라우저 정보는 SDK 가 스스로(처리방침 제8조).
  if (oaiLoaded && to !== 'gtm' && event === 'pq_page_view' && openaiAllowedAt(window.location.pathname)) {
    measureOpenaiPage(String(params.page_type || pageTypeOf(window.location.pathname) || 'other'));
  }
  if (!loadedId || to === 'openai') { opts.onDone?.(); return; }
  const payload: Record<string, unknown> = {
    event,
    page_location: sanitizeLocation(window.location.href),
    page_path: stripPath(window.location.pathname),
    ...params,
  };
  if (opts.onDone) {
    let called = false;
    const done = () => { if (!called) { called = true; opts.onDone?.(); } };
    payload.eventCallback = done;
    payload.eventTimeout = 2000;
    window.setTimeout(done, 2500);   // GTM 이 못 떠도(차단·네트워크) 사용자를 세워 두지 않는다
  }
  dl().push(payload);
}

/** 범위 밖으로 나갈 때 — 태그를 실은 문서면 새로 읽어 스크립트를 버린다. */
export function leaveScope(): boolean {
  if (!tagsLoaded()) return false;
  window.location.replace(window.location.href);
  return true;
}

/** 가입 전환 — 한 사람 한 번(브라우저 표식). 끝나면 to 로 간다(실었으면 문서 새로 읽기). */
export async function finishSignup(
  params: { method: string; trial_plan?: string }, userId: number | string | undefined,
  to: string, spaNavigate: (to: string) => void,
): Promise<void> {
  const go = () => { if (tagsLoaded()) window.location.replace(to); else spaNavigate(to); };
  let already = false;
  try { already = !!userId && localStorage.getItem(SIGNUP_KEY) === String(userId); } catch { /* noop */ }
  if (already || !(await ensureLoaded())) { go(); return; }
  try { if (userId) localStorage.setItem(SIGNUP_KEY, String(userId)); } catch { /* noop */ }
  track('pq_sign_up', { method: params.method, trial_plan: params.trial_plan }, { onDone: go });
}

/** 링크 주소 → CTA 목적지(측정하는 것만). */
export function ctaTargetOf(href: string): string | null {
  try {
    const u = new URL(href, window.location.href);
    if (u.origin !== window.location.origin) return null;
    const p = stripPath(u.pathname);
    if (p === '/register') return 'register';
    if (p === '/pricing') return 'pricing';
    if (p === '/service') return 'service';
    if (p === '/service/diagnosis') return 'diagnosis';
    if (p === '/contact') return 'contact';
    if (p === '/app') return 'app';
  } catch { /* noop */ }
  return null;
}
