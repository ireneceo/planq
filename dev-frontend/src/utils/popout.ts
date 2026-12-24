// 팝아웃(분리 창) 컨텍스트 마커 — 창 단위 영속.
// 분리 창(/talk-popout, /note-popout, /help-popout) 안에서 다른 라우트(/wiki 등)로
// 이동해도 그 창은 끝까지 "팝아웃"으로 취급 → 우측 하단 퀵메뉴·토스터 재노출 차단(#84).
// sessionStorage 는 창(브라우징 컨텍스트)별 격리 → window.open 분리 창에만 표시되고
// 메인 창엔 안 묻음. 한 번 set 하면 그 창 생애 동안 유지(언마운트 해도 안 지움).
import { isNativeApp, isDesktopApp } from '../services/native';
import { isNonAppPath } from './nonAppPath';
import { isPublicSurfacePath } from './publicSurface';

const KEY = 'pq_popout';

// 팝아웃 창이 처음 여는 경로 — 이 경로에서만 «열어 준 창이 있다(window.opener)» 를 팝아웃 증거로 쓴다.
const POPOUT_PATH_RE = /^\/(talk-popout|task-popout|note-popout|help-popout|doc-popout|mail-popout)(\/|$)|^\/memo\//;
// 팝아웃 창이 안에서 옮겨 가는 화면(Q helper → 위키) — 표식이 남아 있어도 정상이다.
const POPOUT_INNER_RE = /^\/(guide|wiki)(\/|$)/;

function pathNow(): string {
  try { return window.location.pathname || ''; } catch { return ''; }
}
function hasPopoutName(): boolean {
  try { return /^pq-/.test(window.name || ''); } catch { return false; }
}

export function markPopoutWindow(): void {
  try {
    // 진짜 분리 창에서만 마킹. 메인 탭이 실수로 /help-popout 직접 열어도(window.open 아님)
    // 오염되지 않게 가드 — window.name='pq-*'(window.open 2nd arg) 또는 팝아웃 경로 + window.opener.
    // ★ opener 만으로는 증거가 아니다 (2026-11-23, Irene «서버는 묻는 중인데 창이 안 떠»).
    //   PopoutBridge 가 **메인 창에서도** 이 함수를 부르는데, 다른 탭(상황판 «시험 계정으로 열기»·메일 링크 등)이
    //   window.open 으로 연 메인 탭은 opener 가 있어 «팝아웃» 으로 찍혔다 → 새로고침부터 출근 묻는 창·우하단 도크가
    //   사라졌다(탭 모드는 크롬을 그대로 그려서 겉으로는 멀쩡해 보였다).
    const realPopout = typeof window !== 'undefined'
      && (hasPopoutName() || (!!window.opener && POPOUT_PATH_RE.test(pathNow())));
    if (realPopout) sessionStorage.setItem(KEY, '1');
  } catch { /* private mode 등 — best-effort */ }
}

/** 메인 창에 잘못 남은 팝아웃 표식을 지운다 — 부팅 때 한 번(main.tsx, 첫 렌더 전).
 *  위 opener 오판으로 이미 찍힌 탭(sessionStorage 는 새로고침에도 남는다)과, 팝아웃 창이 window.open 으로 연
 *  메인 탭(window.open 은 sessionStorage 를 복사한다)이 대상이다. 이름(pq-*)이 있거나 팝아웃 경로면 그대로 둔다. */
export function healStrayPopoutMark(): void {
  try {
    if (sessionStorage.getItem(KEY) !== '1') return;
    if (hasPopoutName()) return;
    const p = pathNow();
    if (POPOUT_PATH_RE.test(p) || POPOUT_INNER_RE.test(p)) return;
    sessionStorage.removeItem(KEY);
  } catch { /* noop */ }
}

export function isPopoutWindow(): boolean {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; }
}

/**
 * 별도 창(window.open 팝아웃)을 열 수 있는 환경인가 — **단일 술어** (2026-10-04).
 *
 * 앱(iOS·Android WebView) 안에는 «창» 이 없다. 거기서 window.open 을 부르면 시스템 브라우저(사파리)로
 * 튀어 나간다 — Irene: *"좌측 메뉴 Cue, 팝아웃 Q helper 가 링크가 웹으로 날라가. 아이패드 앱에서."*
 * 아이패드는 폭이 넓고 UA 도 «Macintosh» 라 폭만 보던 옛 판정이 데스크탑으로 읽었다.
 * 폰 폭(≤768)도 창 개념이 없다. 둘 다 앱 안(드로어·페이지)으로 연다.
 */
export function canOpenSeparateWindow(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeApp()) return false;
  try { return !window.matchMedia('(max-width: 768px)').matches; } catch { return true; }
}

// ─── 고정 워크스페이스 창 (메일 팝아웃, 2026-11-17 Irene «권고대로» · Fable 설계 2단계) ───
//   메일 팝아웃은 **연 워크스페이스에 고정**된다 — 메인 창에서 워크스페이스를 바꿔도 이 창은 그대로이고,
//   창 안 띠에서만 직접 바꾼다. 워크스페이스 단일 정본 계약(.claude/rules/workspace.md 3항)의 **유일한 예외**다.
//   · 값은 이 창의 sessionStorage(창마다 따로). 처음 열 때 주소의 `?ws=` 로 심는다.
//   · ★ **경로가 /mail-popout 일 때만** 고정으로 읽는다 — window.open 은 여는 창의 sessionStorage 를 새 창에
//     복사하므로, 이 창이 연 다른 창(첨부·문서 등)이 고정을 물려받아 엉뚱한 워크스페이스로 뜨면 안 된다.
//   · 서버 정본은 바꾸지 않는다. /api/auth/me?view_ws= 가 그 워크스페이스의 직원 멤버일 때만 그 범위로 답한다.
const PIN_WS_KEY = 'pq_popout_ws';
export const PINNED_WS_PATH = '/mail-popout';

function onPinnedPath(): boolean {
  try { return window.location.pathname === PINNED_WS_PATH; } catch { return false; }
}

/** 메일 팝아웃 고정 — 고정 창이 아니면 null. 처음 부를 때 주소의 ?ws= 를 심는다. */
function getMailPinnedWorkspace(): number | null {
  if (typeof window === 'undefined' || !onPinnedPath()) return null;
  try {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('ws'));
    if (Number.isInteger(fromUrl) && fromUrl > 0) {
      sessionStorage.setItem(PIN_WS_KEY, String(fromUrl));
      return fromUrl;
    }
    const v = Number(sessionStorage.getItem(PIN_WS_KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch { return null; }
}

// ─── 브라우저 탭 고정 (2026-12-15 · Irene «다른 워크스페이스 링크는 그 브라우저 탭에서만 보고 데스크탑 앱은 건드리지 않기» · Fable 설계) ───
//   브라우저 탭으로 연 앱 화면 주소에 ?ws=N 이 있으면 **그 탭만** N 으로 고정한다 — 정본·다른 창·데스크탑 앱은 그대로.
//   · 심는 것은 부팅 때 한 번(seedTabPinFromBootUrl, main.tsx 첫 렌더 전) — 탭 안 SPA 이동이 심지 않게 getter 에서 심지 않는다.
//   · 앱 표면(데스크탑 Electron · 폰 앱 · 설치형 PWA)은 종전대로 진짜 전환이다 — 그곳은 «그 앱» 이 곧 사람의 작업 공간이다.
//   · 값은 탭의 sessionStorage(새로고침·탭 안 이동은 유지, 새 탭은 정본). window.open 으로 연 창은 물려받는다(그 워크스페이스 항목을 여는 창).
//   · 서버: /api/auth/me?view_ws=N&view_scope=tab(고객 포함) · 요청마다 X-Workspace-Pinned: 1 → workspaceContext.adoptPinned 가
//     전환과 같은 술어(services/workspaceMembership.canEnter)로 확인한 뒤 그 범위로 받는다. 정본·소켓 전파 없음.
const TAB_PIN_KEY = 'pq_tab_ws';

/** 앱 표면 — 데스크탑 앱 · 폰 네이티브 앱 · 설치형 PWA. 여기서는 다른 워크스페이스 링크가 종전대로 진짜 전환이다. */
export function isAppSurface(): boolean {
  try {
    if (isNativeApp() || isDesktopApp()) return true;
    return !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  } catch { return false; }
}

/** 부팅 때 한 번 — 주소의 ?ws= 로 이 탭을 고정한다(브라우저 탭 · 앱 화면 · iframe 아님). 앱 표면이면 남은 고정을 지운다. */
export function seedTabPinFromBootUrl(): void {
  try {
    if (typeof window === 'undefined') return;
    if (isAppSurface() || window.top !== window.self) { sessionStorage.removeItem(TAB_PIN_KEY); return; }
    const path = window.location.pathname || '';
    if (path === PINNED_WS_PATH || isNonAppPath(path) || isPublicSurfacePath(path)) return;
    const ws = Number(new URLSearchParams(window.location.search).get('ws'));
    if (Number.isInteger(ws) && ws > 0) sessionStorage.setItem(TAB_PIN_KEY, String(ws));
  } catch { /* noop */ }
}

/** 이 탭이 고정된 워크스페이스(브라우저 탭 고정) — 없으면 null */
export function getTabPinnedWorkspace(): number | null {
  try {
    if (typeof window === 'undefined' || onPinnedPath()) return null;
    const v = Number(sessionStorage.getItem(TAB_PIN_KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch { return null; }
}

export function clearTabPin(): void {
  try { sessionStorage.removeItem(TAB_PIN_KEY); } catch { /* noop */ }
}

/** 이 탭만 다른 워크스페이스로 — 같은 주소(ws 뗀 것)로 다시 부팅한다. 정본·다른 창 그대로. */
export function repinTab(businessId: number, path?: string): void {
  try {
    sessionStorage.setItem(TAB_PIN_KEY, String(businessId));
    const u = new URL(path || (window.location.pathname + window.location.search + window.location.hash), window.location.origin);
    u.searchParams.delete('ws');
    window.location.replace(u.pathname + u.search + u.hash);
  } catch { /* noop */ }
}

/** 이 창의 고정 종류 — 메일 팝아웃 / 브라우저 탭 / 없음 */
export function getPinKind(): 'mail' | 'tab' | null {
  if (getMailPinnedWorkspace()) return 'mail';
  if (getTabPinnedWorkspace()) return 'tab';
  return null;
}

/** 이 창이 고정된 워크스페이스 — 메일 팝아웃 고정 ?? 브라우저 탭 고정. 고정 창이 아니면 null. */
export function getPinnedWorkspace(): number | null {
  return getMailPinnedWorkspace() ?? getTabPinnedWorkspace();
}

/** 고정 풀기 — 서버가 그 워크스페이스를 못 보게 됐다고 답했을 때(멤버 해제·삭제·고객). 주소의 ?ws= 도 지운다. */
export function clearPinnedWorkspace(): void {
  if (getPinKind() === 'tab') { clearTabPin(); return; }
  try {
    sessionStorage.removeItem(PIN_WS_KEY);
    const u = new URL(window.location.href);
    if (u.searchParams.has('ws')) { u.searchParams.delete('ws'); window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash); }
  } catch { /* noop */ }
}

/** 창 안에서 다른 워크스페이스로 — 이 창만 바뀐다(다른 창·정본 그대로). 보던 메일은 버리고 새로 부팅한다. */
//   keepSearch — 보던 주소(?thread= 등)를 살린다(«다른 워크스페이스 항목» 안내의 [전환해서 열기]).
export function switchPinnedWorkspace(businessId: number, opts?: { keepSearch?: boolean }): void {
  try {
    sessionStorage.setItem(PIN_WS_KEY, String(businessId));
    const sp = opts?.keepSearch ? new URLSearchParams(window.location.search) : new URLSearchParams();
    sp.set('ws', String(businessId));
    window.location.replace(`${PINNED_WS_PATH}?${sp.toString()}`);
  } catch { /* noop */ }
}

// ─── 기기별 워크스페이스 (2026-12-24 · Irene «권고대로» · docs/WORKSPACE_PER_DEVICE_DESIGN.md) ───
//   이 기기(= 저장소 묶음: 브라우저 하나 · 데스크탑 앱 하나 · 폰 앱 하나)가 계정마다 마지막에 고른 워크스페이스.
//   고정 창이 아닌 보통 창은 전부 이 값을 따른다. 우선순위: 메일 고정 → 탭 고정 → 기기 값 → 서버 정본(새 기기).
//   · 고정(getPinKind·getPinnedWorkspace)과 섞지 않는다 — 고정은 «다른 창을 따라가지 않는 창», 기기 값은 «같은 기기 창이 다 같이 보는 곳».
//   · 쓰는 곳: 무조건 쓰기는 사람이 고른 행동(전환·초대 수락·생성·시험 로그인)뿐. 서버 응답으로는 reconcileDeviceWorkspace 만
//     («비었을 때 심기» · «물은 값이 거절됐을 때 교체»). 응답 값으로 무조건 쓰면 탭끼리 서로 덮어 핑퐁이 난다.
//   · 저장소를 못 쓰면(사생활 모드 등) 읽기 null · 쓰기 무시 — 매 부팅이 서버 정본에서 시작한다.
const DEVICE_WS_PREFIX = 'pq_device_ws:';
const DEVICE_WS_MAX = 8;
const posInt = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export const deviceWorkspaceKey = (uid: number): string => `${DEVICE_WS_PREFIX}${uid}`;

export function readDeviceWorkspace(uid: number | null | undefined): number | null {
  if (!posInt(uid)) return null;
  try { return posInt(localStorage.getItem(deviceWorkspaceKey(Number(uid)))); } catch { return null; }   // storage-ok: 열쇠에 계정 번호가 있다 · 로그인 전에도 읽는다
}

export function clearDeviceWorkspace(uid: number | null | undefined): void {
  if (!posInt(uid)) return;
  try { localStorage.removeItem(deviceWorkspaceKey(Number(uid))); } catch { /* noop */ }   // storage-ok: 열쇠에 계정 번호가 있다 · 로그인 전에도 읽는다
}

export function writeDeviceWorkspace(uid: number | null | undefined, ws: number | null | undefined): void {
  if (!posInt(uid)) return;
  const v = posInt(ws);
  if (!v) { clearDeviceWorkspace(uid); return; }
  if (readDeviceWorkspace(uid) === v) return;
  try { localStorage.setItem(deviceWorkspaceKey(Number(uid)), String(v)); } catch { /* noop */ }   // storage-ok: 열쇠에 계정 번호가 있다 · 로그인 전에도 읽는다
}

/** refresh 본문에 싣는 지도 { "<계정id>": 워크스페이스 } — 부팅 순간엔 계정을 모르므로 서버가 자기 계정 값을 고른다. */
export function readDeviceWorkspaceMap(): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    for (let i = 0; i < localStorage.length && Object.keys(out).length < DEVICE_WS_MAX; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(DEVICE_WS_PREFIX)) continue;
      const uid = posInt(k.slice(DEVICE_WS_PREFIX.length));
      const ws = uid ? readDeviceWorkspace(uid) : null;
      if (uid && ws) out[String(uid)] = ws;
    }
  } catch { /* noop */ }
  return out;
}

export interface ViewScope { ws: number; kind: 'mail' | 'tab' | 'device' }

/** 이 창이 서버에 물을 범위. 사칭 창은 기기 값을 읽지 않는다. 탭 고정이 기기 값과 같으면 고정할 까닭이 없어 푼다. */
export function resolveViewScope(uid: number | null | undefined, impersonating: boolean): ViewScope | null {
  const mail = getMailPinnedWorkspace();
  if (mail) return { ws: mail, kind: 'mail' };
  const dev = impersonating ? null : readDeviceWorkspace(uid);
  let tab = getTabPinnedWorkspace();
  if (tab && tab === dev) { clearTabPin(); tab = null; }
  if (tab) return { ws: tab, kind: 'tab' };
  return dev ? { ws: dev, kind: 'device' } : null;
}

/** 서버 답으로 기기 값을 맞춘다 — 위 머리말 규칙. 진행 중이던 옛 답이 방금 고른 새 값을 덮지 못한다(조건부). */
export function reconcileDeviceWorkspace(
  uid: number, view: ViewScope | null, data: { business_id?: unknown; canonical_business_id?: unknown },
): void {
  const cur = readDeviceWorkspace(uid);
  if (view && view.kind !== 'device') {
    if (cur == null) writeDeviceWorkspace(uid, posInt(data.canonical_business_id));
    return;
  }
  const got = posInt(data.business_id);
  if (cur == null) { writeDeviceWorkspace(uid, got); return; }
  if (view && cur === view.ws && got !== view.ws) writeDeviceWorkspace(uid, got);
}
