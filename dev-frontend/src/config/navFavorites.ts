// config/navFavorites.ts — 사이드바 «빠른 이동» 즐겨찾기의 모양·주소 정리·기본 색 (2026-12-19, Irene «권고대로» · Fable 설계 판정)
// 설계: docs/SIDEBAR_QUICKNAV_DESIGN.md. 서버 검증 정본은 dev-backend/services/navFavorites.js — 허용 목록은 그쪽과 같게 둔다.
//
// ★ 즐겨찾기는 권한이 아니다 — 주소를 기억할 뿐, 여는 순간 그 화면이 평소처럼 권한을 본다.
// ★ 화면은 **탭이 아는 워크스페이스 화면**일 때만 그린다(서버를 지나온 값도 한 번 더 — Fable).

export type NavFavColor = 'white' | 'mint' | 'yellow' | 'pink' | 'blue' | 'purple';
export type NavFavIcon = { emoji: string } | { menu: string } | null;

export interface NavFavItem {
  id: string;
  type: 'menu' | 'path';
  /** type=menu — config/navMenus 키 */
  key?: string;
  /** type=path — 워크스페이스 안 주소(경로+쿼리) */
  path?: string;
  kind?: string | null;
  /** null = 메뉴 이름(i18n) 그대로 */
  label: string | null;
  icon: NavFavIcon;
  color: NavFavColor | null;
}

export interface NavFavorites { v: 1; items: NavFavItem[] }

export const NAV_FAV_MAX = 12;
/** 줄에 바로 보이는 개수 — 나머지는 «빠른 이동» 펼침에서 (폭 188px = 7칸 × 24 + 간격 3 × 6) */
export const NAV_FAV_ROW = 6;
export const NAV_FAV_LABEL_MAX = 60;

/** 사이드바 어두운 바탕 위 동그라미 색 — 글자·아이콘은 진한 남색(#0F172A)으로 그려 대비를 맞춘다 */
export const NAV_FAV_COLORS: Record<NavFavColor, string> = {
  white: '#F1F5F9', mint: '#5EEAD4', yellow: '#FCD34D', pink: '#FDA4AF', blue: '#93C5FD', purple: '#C4B5FD',
};
export const NAV_FAV_COLOR_KEYS = Object.keys(NAV_FAV_COLORS) as NavFavColor[];

/** 아이콘 고르기 창 추천 이모지 */
export const NAV_FAV_EMOJIS = ['📌', '⭐', '🔥', '💡', '📊', '🧾', '🏷️', '🗂️', '🚀', '✅', '❗', '💬'];

// 서버 services/navFavorites.js ALLOWED_FIRST 와 같은 목록
const ALLOWED_FIRST = new Set([
  'dashboard', 'inbox', 'talk', 'mail', 'sale', 'tasks', 'projects', 'calendar', 'notes', 'docs', 'info',
  'files', 'bills', 'knowledge', 'records', 'memo', 'personal-vault', 'signatures', 'me', 'attendance',
  'payroll', 'stats', 'business', 'profile', 'settings', 'notifications', 'whats-new', 'wiki', 'access-requests',
]);
const SECRET_QUERY_RE = /^(token|code|state|key|sig|signature|secret|password|otp|auth|session|sessionid|sid|apikey|api_key|access_key)$|token|secret|jwt/i;
// eslint-disable-next-line no-control-regex
const CTRL_RE = /[\u0000-\u001f\u007f]/;
const INVISIBLE_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/** 즐겨찾기로 둘 수 있는 워크스페이스 안 주소로 정리. 아니면 null(공개·게스트·팝아웃·관리자·로그인 등). */
export function cleanFavPath(input: string | null | undefined): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || raw[0] !== '/' || raw.startsWith('//') || raw.includes('\\') || CTRL_RE.test(raw)) return null;
  let u: URL;
  try { u = new URL(raw, 'https://planq.invalid'); } catch { return null; }
  if (u.origin !== 'https://planq.invalid') return null;
  let decoded = '';
  try { decoded = decodeURIComponent(u.pathname); } catch { return null; }
  if (decoded.startsWith('//') || decoded.includes('\\') || CTRL_RE.test(decoded) || decoded.includes('/../')) return null;
  if (!ALLOWED_FIRST.has(u.pathname.split('/')[1] || '')) return null;
  for (const k of [...u.searchParams.keys()]) if (SECRET_QUERY_RE.test(k)) u.searchParams.delete(k);
  const qs = u.searchParams.toString();
  const out = u.pathname + (qs ? `?${qs}` : '');
  return out.length <= 300 ? out : null;
}

/** 그림 문자 한 개(그래핌 1개)인가 — 서버 isSingleEmoji 와 같은 판정 */
export function isSingleEmoji(s: string): boolean {
  if (!s || s.length > 16 || INVISIBLE_RE.test(s.replace(/\u200d/g, ''))) return false;
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (s: string) => Iterable<unknown> } }).Segmenter;
  if (Seg) { if ([...new Seg('en', { granularity: 'grapheme' }).segment(s)].length !== 1) return false; }
  return /\p{Extended_Pictographic}/u.test(s) || /^\p{Regional_Indicator}{2}$/u.test(s);
}

export function cleanFavLabel(v: string): string | null {
  const s = (v || '').replace(/\s+/g, ' ').trim();
  if (!s || CTRL_RE.test(s) || INVISIBLE_RE.test(s)) return null;
  return [...s].slice(0, NAV_FAV_LABEL_MAX).join('');
}

/** 색을 안 고른 주소형 즐겨찾기의 기본 색 — 이름에서 정해진다(같은 이름은 늘 같은 색) */
export function defaultFavColor(label: string): NavFavColor {
  let h = 0;
  for (const ch of label) h = (h * 31 + (ch.codePointAt(0) || 0)) >>> 0;
  return NAV_FAV_COLOR_KEYS[h % NAV_FAV_COLOR_KEYS.length];
}

/** 이름 첫 글자(그래핌 하나) — 문서 5개를 고정해도 구별되게(Fable) */
export function favInitial(label: string): string {
  const s = (label || '').replace(/^[\s[\](){}«»"'`]+/, '').trim();
  const first = [...s][0] || '?';
  return /[a-z]/.test(first) ? first.toUpperCase() : first;
}

// 주소에 붙는 «항목 하나» 쿼리 — 나머지(folder·tab·view·segment·project 필터…)는 같은 메뉴 화면의 보기 상태다
const ITEM_QUERY = ['thread', 'conv', 'task', 'post', 'doc', 'file', 'event', 'invoice', 'item', 'entry', 'person', 'user', 'member', 'card', 'leave'];
const ID_SEGMENT_RE = /^(\d+|[0-9a-f-]{16,})$/i;

/** 문서·대화·프로젝트 «하나» 를 연 주소인가. 아니면 메뉴 화면 — 메뉴와 같은 아이콘을 그린다(2026-12-26 Irene). */
export function isItemPath(path: string): boolean {
  const [p, q = ''] = (path || '').split('?');
  if (p.split('/').some((seg) => ID_SEGMENT_RE.test(seg))) return true;
  const sp = new URLSearchParams(q);
  if (ITEM_QUERY.some((k) => !!sp.get(k))) return true;
  // Q talk 의 project 는 거르기가 아니라 그 프로젝트 대화방을 연다
  return p.startsWith('/talk') && !!sp.get('project');
}

export function newFavId(): string {
  return `f_${Math.random().toString(36).slice(2, 10)}`;
}
