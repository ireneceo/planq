// stores/tabStore.ts — ⑥ 멀티탭 TabStore (탭 상태 단일 원천)
//
// 설계: docs/MULTITAB_DESIGN.md §4. 전역 상태 라이브러리 미도입 원칙 유지 —
//   순수 외부 store + useSyncExternalStore(구독). Context 재렌더 폭발 회피.
//
// strangler(Fable 권장): 트리 스왑 전까지 store 는 미러 모드로 동작 — 현재 단일 BrowserRouter 의
//   location 을 활성 탭 path 로 반영. chrome(사이드바·알림 등)이 이 store 를 소비하도록 하나씩 전환하면
//   각 단계가 단일탭에서 무회귀 검증 가능. P1 트리 스왑 시 미러 어댑터를 끄고 탭별 MemoryRouter 로 승격.

import { getCurrentAccountId, knownDeviceAccountIds } from '../services/accounts';
import { isTabsSpike } from '../utils/tabsBeta';
import { isTouchPrimary } from '../utils/device';
import { navLabelKeyForPath } from '../config/navMenus';
// Q note 녹음 중 이탈 보호(2026-11-19 · docs/QNOTE_RECORDING_LEAVE_GUARD_DESIGN.md) — 녹음 탭은 닫거나 정지하거나 덮어쓰지 않는다
import { tabIsRecording, recordingTabIds, requestLeave, noteDiverted, isRecordingActive } from '../services/recordingGuard';

export type TabKind =
  // P3 로그인 고객 홈 — other 로 두면 설정 탭과 identity 가 같아 서로 덮어쓴다
  | 'home'
  | 'dashboard' | 'inbox' | 'talk' | 'task' | 'note' | 'docs' | 'calendar'
  | 'bill' | 'mail' | 'sale' | 'project' | 'projectDetail' | 'files' | 'clients' | 'info'
  // 플랫폼 관리자 화면. 워크스페이스 kind 와 **반드시 갈라야 한다** — 예전엔 /admin 이
  // PREFIX_KIND 에 없어 전부 'other' 로 떨어졌고, 그 결과 ①탭 이름이 언제나 "설정" 이었으며
  // ②identity 가 다 같아 관리자 화면을 새로 열 때마다 **기존 관리자 탭을 덮어썼다.**
  | 'admin' | 'other';

export interface Tab {
  id: string;
  kind: TabKind;
  title: string;
  path: string;          // 이 탭의 현재 location path+search (단일 원천, 직렬화 가능)
  alive: boolean;        // true=마운트 유지, false=suspend
  lastActiveAt: number;  // LRU
  /** 이 탭이 **어느 자리에서 만들어졌는가** (`b<워크스페이스id>` 또는 `admin`).
   *
   *  ★ 2026-09-09 운영 신고 (Irene): *"운영서버에서 테스트 워크스페이스 가면 워프로랩 문서인
   *    'DB 서버 신규 / 솔루션용' 이게 열려있어. 내가 닫지 않아도 안나와야 하는 거잖아"*
   *
   *  키를 워크스페이스별로 가르고(#405) 기록 순서를 고쳐도(v1.48.14) 이것이 남았다.
   *  이유: 청소(`belongsToScope`)가 **경로만** 봤다 — `/docs?post=12` 는 어느 워크스페이스에서든
   *  "이 범위 것" 으로 판정된다(관리자냐 아니냐만 갈랐다). 그래서 **한 번 섞여 들어온 탭은
   *  걸러낼 방법이 아예 없었다.** 탭이 자기가 어디서 왔는지 모르기 때문이다.
   *  → 만들 때 도장을 찍고, 읽을 때 도장이 다르면 버린다. 도장이 없는 옛 탭은 종전 규칙으로 본다. */
  scope?: string | null;
  indicator?: 'recording' | null; // Q Note 녹음 등 상태 dot (비영속)
}

interface TabState {
  tabs: Tab[];
  activeId: string | null;
  mirror: boolean;       // 미러 모드(트리 스왑 전 단일탭). true 면 openOrFocus 가 실제 네비를 위임.
}

// 메모리에 살려 두는 탭 수 — 데스크탑 4 · **터치 기기(아이패드·안드로이드 태블릿) 2** (2026-11-28).
//   아이패드 «느리고 문제가 반복» 신고(운영 user 32 · PlanQ 앱 1180×820): 진행 중 요청이 같은 초에 전부 0바이트로 끊기고
//   «Importing a module script failed» → 연속 새로고침 — iOS 가 앱 화면 프로세스를 메모리로 죽인 모양이다.
//   탭 모드 keep-alive 는 숨은 탭의 DOM·JS 를 통째로 들고 있다(dev 실측: 탭 하나당 DOM 400~6,000 개 · JS 힙 +1~7MB).
//   태블릿은 데스크탑보다 메모리 한도가 훨씬 낮아 같은 4개가 무겁다 → 2개(보는 탭 + 직전 탭). 잠든 탭은 누르면 다시 그린다
//   (업무 상세는 주소로 다시 열리고, 업무·일정 추가 글·댓글은 임시저장으로 남는다). 판정은 utils/device.isTouchPrimary 한 곳.
const MAX_ALIVE_DESKTOP = 4;
const MAX_ALIVE_TOUCH = 2;
const maxAlive = (): number => (isTouchPrimary() ? MAX_ALIVE_TOUCH : MAX_ALIVE_DESKTOP);
const OPEN_MAX = 10;   // 열린 탭 소프트캡 — 초과 시 최오래 비활성 탭 자동 close
const STORAGE_KEY = 'planq_tabs_v1';

// ★ #405 (Irene 2026-09-03): "플랫폼관리자로 갔는데 워크스페이스 워프로랩에서 열어놓은 탭이
//   다 그대로 있어. 워크스페이스 바뀌어도 탭들 그대로 남아있고 막 섞이고 있는 거 아니야?"
//   저장 키에 워크스페이스가 없어서 **모든 워크스페이스가 탭 목록 한 벌을 공유**했다.
//   워크스페이스 전환은 페이지를 새로 띄우지 않고(AuthContext.switchWorkspace 는 setUser 만
//   한다) 메모리 상태가 그대로 남으므로, 앞 워크스페이스의 탭이 그대로 보였고 그 위에서
//   연 탭이 뒤섞여 저장됐다.
//   → 키를 워크스페이스별로 가른다. 전환 시 앞 것을 그 키에 저장하고 새 키를 불러온다.
let tabScope: string | null = null;
// 한 기기 여러 계정(docs/MULTI_ACCOUNT_DESIGN.md 7절 6) — 탭 목록은 **사람 × 범위** 로 가른다.
//   두 계정이 같은 워크스페이스(b5)에 있으면 범위만으로는 같은 통이라 앞 계정 탭 제목이 뒤 계정에 보인다.
//   범위 문자열(tab.scope 도장)은 그대로 두고 **저장 키**에만 `u<id>::` 를 끼운다(옛 탭 도장과 비교가 안 깨지게).
const uidPart = () => { const u = getCurrentAccountId(); return u ? `u${u}::` : ''; };
// 옛 키(사람 없음)를 물려받아도 되는가 — 이 기기에 계정이 하나뿐일 때만(그 통의 주인이 지금 사람이다).
const mayInheritUnscoped = () => knownDeviceAccountIds().length <= 1;
const scoped = (base: string) => (tabScope ? `${base}::${uidPart()}${tabScope}` : base);

// ★ 2026-09-08 (Irene: "플랫폼관리자랑 다른 워크스페이스 갈 때 … 상단 탭이 해당 워크스페이스나
//   플랫폼관리자 기준으로 바뀌어야 해." / 앞서 "다른 워크스페이스 만들어서 갔는데도 워프로랩 탭
//   열려있던게 나와.")
//   키를 범위별로 가른 것(#405)만으로는 부족했다 — **기록이 전환보다 앞서** 있었다.
//   경로가 먼저 바뀌면 그 순간의 범위(=옛 범위)에 새 경로가 탭으로 박히고, 그 **다음에**
//   MainLayout 의 effect 가 setTabScope 를 건다. 실측(2026-09-08):
//       planq_tabs_v1::b5 = ["/talk","/tasks","/files","/admin/dashboard"]   ← 관리자 탭이 남았다
//   그래서 워크스페이스로 돌아오면 관리자 탭이 같이 열려 있었다. 저장 키만 보면 갈라져 있어
//   정상으로 보인다 — 새는 곳은 **키 안의 내용**이다.
//   → 범위를 **기록 시점에** 결정한다. 경로 하나로 정해지는 것(/admin)은 경로가, 나머지는
//     마지막으로 알려진 워크스페이스가 정한다. effect 는 그대로 두되(워크스페이스 전환처럼
//     경로가 안 바뀌는 변화가 있다) 더 이상 유일한 문이 아니다.
let scopeBizId: number | null = null;
/** MainLayout 이 알려주는 현재 워크스페이스. 범위 판정의 두 입력 중 하나(다른 하나는 경로). */
export function setTabScopeBusiness(id: number | null) { scopeBizId = id; }
/** 이 경로를 기록하기 전에 범위를 맞춘다. 범위를 모르면(부트 중) 아무 것도 하지 않는다.
 *  @returns 범위를 실제로 갈아끼웠는가. **true 면 호출부는 여기서 끝낸다** —
 *    setTabScope 가 새 범위에서 이 경로의 탭을 이미 열고 활성화했기 때문이다.
 *    계속 진행하면 같은 경로의 탭이 하나 더 생긴다(실측: ::admin=["/admin/dashboard","/admin/dashboard"] —
 *    새로 만든 탭에는 아직 pane 이 없어 navigateActive 의 마지막 `newTab` 폴백까지 흘렀다). */
/** 이 경로가 탭 범위를 갈아끼우는가(워크스페이스 ↔ /admin) — 갈아끼우면 탭 목록이 통째로 바뀌어 녹음 탭도 내려간다 */
function scopeWouldChange(path: string): boolean {
  const next = tabScopeOf((path || '/').split('?')[0], scopeBizId);
  return !!next && next !== tabScope;
}
function ensureScopeFor(path: string): boolean {
  const next = tabScopeOf((path || '/').split('?')[0], scopeBizId);
  if (!next || next === tabScope) return false;
  setTabScope(next, path);
  return true;
}

// ── kind ↔ path 매핑 ──────────────────────────────────────────
// path prefix → kind (긴 것 우선). projectDetail 은 id별 복수 탭 허용.
const PREFIX_KIND: Array<[RegExp, TabKind]> = [
  [/^\/admin/, 'admin'],
  [/^\/projects\/p\//, 'projectDetail'],
  [/^\/projects/, 'project'],
  [/^\/tasks/, 'task'],
  [/^\/talk/, 'talk'],
  [/^\/notes/, 'note'],
  [/^\/docs/, 'docs'],
  [/^\/calendar/, 'calendar'],
  [/^\/bills/, 'bill'],
  [/^\/mail/, 'mail'],
  [/^\/sale/, 'sale'],          // Q sale — 목록·상세 같은 kind(고객별 복수 탭은 열지 않는다)
  [/^\/files/, 'files'],
  // 2026-10-16 설정 > 고객 은 Q sale 로 합쳤다 — 옛 주소로 열린 탭도 Q sale 탭이다(리다이렉트 전 한 순간도 같은 kind)
  [/^\/business\/clients/, 'sale'],
  [/^\/info/, 'info'],
  [/^\/inbox/, 'inbox'],
  [/^\/home/, 'home'],
  [/^\/dashboard/, 'dashboard'],
];

export function kindOfPath(path: string): TabKind {
  const p = (path || '/').split('?')[0];
  for (const [re, kind] of PREFIX_KIND) if (re.test(p)) return kind;
  return 'other';
}

// 탭 identity 키 — kind 기준 1개 원칙. projectDetail·docs 상세는 id별 복수 허용.
export function identityOfPath(path: string): string {
  const kind = kindOfPath(path);
  if (kind === 'projectDetail') {
    const m = path.match(/^\/projects\/p\/(\d+)/);
    return m ? `projectDetail:${m[1]}` : 'projectDetail';
  }
  // 관리자 화면은 **화면마다 별개의 탭**이다. 사용자·워크스페이스·결제는 서로 다른 일이라
  // 하나로 합치면 방금 보던 화면이 사라진다. (kind 하나로 묶었을 때 실제로 그랬다.)
  if (kind === 'admin') return `admin:${(path || '').split('?')[0]}`;
  // ★ 2026-09-17 — `other` 도 **화면마다 별개의 탭**이다.
  //   여태 `/notifications`·`/whats-new`·`/settings`·`/profile`·`/stats/*`·`/me/feedback` 이
  //   전부 identity `'other'` 하나를 나눠 써서 **서로를 덮어썼다.** 알림 전체보기를 열면
  //   방금 보던 설정 탭이 사라지는 식이다. 관리자 화면에서 이미 같은 일을 겪고 고쳤는데
  //   (2026-09-10) 나머지 경로는 그대로 남아 있었다 — Irene #414.
  if (kind === 'other') return `other:${(path || '/').split('?')[0]}`;
  return kind;
}

// 운영 #340 — "데스크탑앱이든 다른 앱이든 삭제했다 다시 열면 모든 탭이 그대로 열리게 할 수 있어?
//   마지막 있던 곳으로 바로 들어가고."
//
//   여태 탭 상태는 sessionStorage 에만 있었다 — **앱/브라우저를 닫는 순간 지워지는 저장소**다.
//   그래서 다시 열면 언제나 빈 탭이었다.
//
//   그렇다고 localStorage 로 통째로 옮기면 안 된다: localStorage 는 창끼리 공유되므로
//   PlanQ 를 두 창에 띄운 사람은 두 창이 서로의 탭 목록을 덮어써 싸운다.
//   → 이중 저장. 살아있는 상태는 창별(sessionStorage), **복원용 스냅샷만** 공유(localStorage).
//     새로 켠 창은 sessionStorage 가 비어 있으므로 그때만 스냅샷을 씨앗으로 쓴다.
const RESTORE_KEY = `${STORAGE_KEY}_restore`;
/** 옛 무범위 탭 이관을 이미 끝냈는가. **localStorage** 에 둔다 —
 *  세션/모듈 변수는 새로고침마다 초기화돼 "최초 1회" 를 보장하지 못한다(2026-09-08 회귀). */
const MIGRATED_KEY = `${STORAGE_KEY}_scoped`;
/** 마지막으로 쓰던 범위. **부팅 때 어느 스냅샷을 읽을지** 정하는 데만 쓴다.
 *
 *  ★ 2026-09-09 — 데스크탑 "마지막 위치로 복원"(#340)이 죽어 있었다.
 *    저장은 범위 키(`…_restore::b5`)에 하는데, 부팅 시점에는 워크스페이스를 아직 몰라
 *    (`tabScope === null`) **무범위 키(`…_restore`)를 읽었다.** 그 키는 비어 있어서
 *    복원이 통째로 건너뛰어지고 앱이 start_url(/inbox)에 그대로 섰다.
 *    실측 덤프:
 *      planq_tabs_v1_restore      = {"tabs":[],"activeId":null}   ← 읽는 곳(빈 값)
 *      planq_tabs_v1_restore::b5  = [{"path":"/tasks"}]           ← 저장되는 곳
 *    → 마지막 범위를 적어 두고, 부팅의 **복원 단계에서만** 그 범위의 스냅샷을 읽는다.
 *    범위가 실제로 정해지면(setTabScope) 그 범위의 목록으로 다시 맞춰지므로,
 *    다른 워크스페이스로 들어간 경우에도 그 목록이 남지 않는다(#405 계약 유지).
 */
const LAST_SCOPE_KEY = `${STORAGE_KEY}_lastscope`;
function lastScope(): string | null {
  try { return localStorage.getItem(LAST_SCOPE_KEY); } catch { return null; }
}
function rememberScope(v: string | null) {
  if (!v) return;
  // 사람까지 적는다 — 부팅(사람을 아직 모름) 복원이 그 사람의 스냅샷을 읽게. 계정 전환은 이 값을 지운다(services/accounts).
  try { localStorage.setItem(LAST_SCOPE_KEY, `${uidPart()}${v}`); } catch { /* 무시 */ }
}
function legacyMigrated(): boolean {
  try { return localStorage.getItem(MIGRATED_KEY) === '1'; } catch { return true; }
}
function markLegacyMigrated(): void {
  try { localStorage.setItem(MIGRATED_KEY, '1'); } catch { /* 비허용 무시 */ }
}

// ★ 2026-08-27 — 이 상수는 반드시 `let state = load()` **위**에 있어야 한다.
//   load() 는 함수 선언이라 호이스팅되지만 여기 const 는 TDZ 라, 아래에 두면 load() 안에서
//   RESTORE_KEY 를 읽는 순간 ReferenceError 가 나고 그 자리의 `catch {}` 가 그것을 삼킨다.
//   증상: 복원이 조용히 "없는 기능" 이 된다(운영: 앱을 다시 열면 언제나 확인 필요 한 탭).
//   실제로 그 상태로 배포돼 있었다(2026-08-27 실측 — 스냅샷은 저장돼 있는데 부팅 시 탭 0개).

// 복원 스냅샷(다른 창/지난 실행분)으로 부팅했는가 — 첫 경로 확정 때 한 번만 소비한다.
let bootRestorePending = false;
// 부팅 때 읽은 스냅샷의 주인(계정 id · 0 = 주인 표시가 없는 옛 값 · null = 볼 것 없음).
//   부팅은 계정을 알기 전에 «마지막으로 쓰던 범위» 의 스냅샷을 읽는다. 뒤에 다른 계정으로 확정돼도 보통은 범위가 정해지며
//   목록이 갈리지만, 워크스페이스가 없는 플랫폼 관리자는 범위가 안 정해져 앞 계정의 탭·마지막 주소가 그대로 남았다(2026-12-27).
let bootTabsOwner: number | null = null;
/** 부팅 때 읽은 스냅샷이 지금 계정 것이 아니면 버린다. 계정을 아직 모르면 판단하지 않는다. */
function dropForeignBootTabs() {
  const me = getCurrentAccountId();
  if (bootTabsOwner === null || !me) return;
  const mine = bootTabsOwner === me || (bootTabsOwner === 0 && mayInheritUnscoped());
  bootTabsOwner = null;
  if (mine || tabScope) return;
  bootRestorePending = false;
  pendingSwitch = null;
  set({ tabs: [], activeId: null });
}

// 지난 실행의 위치를 되살릴 자격이 있는 창인가 — **탭 시스템이 켜지는 창만**.
//   #340("앱을 다시 열면 모든 탭이 그대로")은 여러 탭을 되살리는 기능이라 탭 UI 가 전제다.
//   탭이 없는 단일 페이지 모드(모바일 앱·폰 PWA·탭 opt-out 데스크탑)에서 이걸 그대로 적용하면
//   "앱을 완전히 껐다 켜도 지난번 보던 화면 한 장"이 되는데, 그건 복원이 아니라 **시작 화면 납치**다.
//   (Irene 2026-08-29: "앱을 아예 닫았다 열었을 땐 그냥 확인필요로 가는게 맞지 않아?")
//   → 단일 페이지 모드는 manifest start_url(/inbox = 확인 필요)로 그냥 뜬다.
//
//   읽기만 막으면 안 되고 **쓰기도 같이** 막는다: 폰에서 쓴 탭 1개짜리 스냅샷이
//   데스크탑이 남겨둔 여러 탭 스냅샷을 덮어써(last-writer-wins) #340 을 무력화하기 때문이다.
function isRestoreCapable(): boolean {
  try { return isTabsSpike(); } catch { return false; }
}

// 앱(PWA·홈화면·네이티브) 재실행인가 — 브라우저 주소창 진입과 구분한다.
//   앱은 언제나 manifest 의 start_url(=/inbox)로 뜨므로 그 경로는 "사용자가 가려던 곳" 이 아니다.
//   반면 브라우저에서 /inbox 를 직접 연 것은 명시 의도라 복원이 이겨선 안 된다.
function isAppRelaunch(): boolean {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    if (cap?.isNativePlatform?.()) return true;                       // Capacitor 네이티브 앱
    if ((window as unknown as { planqDesktop?: unknown }).planqDesktop) return true; // 데스크탑 앱(Electron) — 늘 / 로 뜬다(services/native.isDesktopApp 과 같은 판정)
    if ((window.navigator as unknown as { standalone?: boolean }).standalone === true) return true; // iOS 홈화면
    return window.matchMedia?.('(display-mode: standalone)').matches ?? false;  // 설치형 PWA(데스크탑 앱)
  } catch { return false; }
}

// manifest start_url + 루트 — 앱이 스스로 여는 기본 경로(사용자 의도 아님).
const RELAUNCH_DEFAULT = new Set(['/', '/inbox']);

// ★ 2026-09-08 후속 — **이미 저장된 오염은 코드가 안 지운다.**
//   기록 순서를 고쳐도(위 ensureScopeFor) 그 전에 섞여 저장된 목록은 그대로 남는다.
//   Irene 은 배포 뒤에도 같은 것을 본다: "여전히 다른 워크스페이스에서 탭이 리셋 안돼."
//   그래서 **읽는 순간** 이 범위의 것이 아닌 탭은 버린다. 경로만으로 갈리는 축
//   (관리자 ↔ 워크스페이스)만 판정한다 — 워크스페이스끼리는 경로가 같으므로 키가 이미 가른다.
function belongsToScope(tab: Tab, scope: string | null): boolean {
  if (!scope) return true;                       // 범위를 모르면 판단하지 않는다(부트 중)
  // ★ 도장이 있으면 그것이 답이다 — 경로로는 `/docs?post=12` 가 어느 워크스페이스 문서인지
  //   알 수 없다. 남의 자리에서 온 탭은 여기서 버려진다(운영 신고 2026-09-09).
  if (tab.scope) return tab.scope === scope;
  // 도장이 없는 옛 탭(이 변경 이전에 저장된 것)은 종전 규칙 — 최소한 관리자/워크스페이스는 가른다.
  return isAdminContext((tab.path || '/').split('?')[0]) === (scope === 'admin');
}
function scrub(tabs: Tab[], activeId: string | null): { tabs: Tab[]; activeId: string | null } {
  // ★ kind 는 **경로에서 나오는 파생값**이다. 저장된 값을 그대로 믿으면, 매핑을 고쳐도
  //   이미 열려 있던 탭은 옛 kind 를 들고 있어 고친 티가 안 난다 — 2026-09-10 에 `/admin` 을
  //   PREFIX_KIND 에 넣고도 기존 탭은 계속 'other'(라벨 "설정")로 남을 뻔했다.
  //   경로가 원본이므로 읽을 때마다 다시 계산한다.
  tabs = tabs.map((t) => {
    const k = kindOfPath(t.path || '/');
    return k === t.kind ? t : { ...t, kind: k, title: '' };
  });
  const kept = tabs.filter((t) => belongsToScope(t, tabScope));
  if (kept.length === tabs.length) return { tabs, activeId };
  // 활성 탭이 버려졌으면 남은 것 중 마지막으로. 다 버려졌으면 비운다 —
  //   setTabScope 의 정렬이 지금 화면을 첫 탭으로 세운다(빈 탭 막대가 되지 않는다).
  const stillThere = kept.some((t) => t.id === activeId);
  return { tabs: kept, activeId: stillThere ? activeId : (kept.length ? kept[kept.length - 1].id : null) };
}

// ── 닫은 탭 (2026-12-19 · docs/SIDEBAR_QUICKNAV_DESIGN.md §5-3) ──
//   창마다(sessionStorage)·범위마다 최근 10개. 범위를 모르면 쓰지 않는다(persist 와 같은 이유 — 남의 범위 통에 쌓이지 않게).
const CLOSED_KEY = 'planq_closed_tabs_v1';
const CLOSED_MAX = 10;
function readClosed(): string[] {
  if (!tabScope) return [];
  try { const v = JSON.parse(sessionStorage.getItem(scoped(CLOSED_KEY)) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
function writeClosed(list: string[]) {
  if (!tabScope) return;
  try { sessionStorage.setItem(scoped(CLOSED_KEY), JSON.stringify(list.slice(-CLOSED_MAX))); } catch { /* 무시 */ }
}
function rememberClosed(path: string) {
  if (!path || state.mirror) return;
  writeClosed([...readClosed().filter((p) => p !== path), path]);
}

// ── 외부 store 구현 ───────────────────────────────────────────
let state: TabState = load();
const listeners = new Set<() => void>();

function emit() { for (const l of listeners) l(); }
function subscribe(cb: () => void) { listeners.add(cb); return () => { listeners.delete(cb); }; }
function getSnapshot(): TabState { return state; }


function persist() {
  // ★ 범위를 모르는 창(부팅 직후)에서는 **아무 데도 쓰지 않는다.**
  //   여태는 `scoped()` 가 무범위 키로 떨어져, 그 창에 떠 있던 탭이 **워크스페이스 공용 통**에
  //   쌓였다. 다음 부팅이 그 통을 먼저 읽으면 남의 워크스페이스 탭이 그대로 떠오른다 —
  //   운영 신고("테스트 워크스페이스에 워프로랩 문서 탭이 열려있어")의 통로가 이것이다.
  //   범위는 곧 정해지고(setTabScope) 그때 그 범위 키에 확정되므로 잃는 것이 없다.
  if (!tabScope) return;
  const payload = JSON.stringify({ tabs: state.tabs, activeId: state.activeId });
  try { sessionStorage.setItem(scoped(STORAGE_KEY), payload); } catch { /* quota·비허용 무시 */ }
  // 복원 스냅샷 — 마지막으로 쓴 창의 것이 남는다(last-writer-wins). "지난번 그대로" 에는 충분하다.
  //   단일 페이지 모드(폰·탭 opt-out)는 쓰지 않는다 — 탭 1개짜리로 데스크탑 스냅샷을 지운다.
  if (!isRestoreCapable()) return;
  try { localStorage.setItem(scoped(RESTORE_KEY), payload); } catch { /* quota·비허용 무시 */ }
}
function load(): TabState {
  // ① 이 창의 살아있는 상태 (새로고침·같은 창 내 이동)
  //   ★ 범위를 모르면 읽지 않는다 — 무범위 키는 워크스페이스 공용이라 남의 탭이 섞여 있다.
  //     (아래 ② 복원은 lastScope 로 **범위를 특정해서** 읽으므로 그것만 예외다.)
  try {
    let raw = tabScope ? sessionStorage.getItem(scoped(STORAGE_KEY)) : null;
    if (!raw && tabScope && uidPart() && mayInheritUnscoped()) raw = sessionStorage.getItem(`${STORAGE_KEY}::${tabScope}`);
    if (raw) {
      const j = JSON.parse(raw);
      if (Array.isArray(j.tabs)) { const c = scrub(j.tabs, j.activeId ?? null); return { ...c, mirror: true }; }
    }
  } catch { /* 무시 */ }
  // ② 앱을 새로 켠 경우 — 지난번 스냅샷으로 복원한다(#340).
  //    alive 는 되살리지 않는다: 한 번에 전 탭을 마운트하면 첫 화면이 느려지고 LRU 도 즉시 터진다.
  //    활성 탭만 살아나고 나머지는 suspend 상태로 서 있다가 누르면 깨어난다(기존 LRU 동작 그대로).
  try {
    // ★ 범위를 아직 모르는 **부팅 시점**에도 복원이 되어야 한다. 그때는 마지막으로 쓰던
    //   범위의 스냅샷을 읽는다(위 LAST_SCOPE_KEY 주석). 범위를 알면 종전대로 그 범위를 쓴다.
    const restoreScope = tabScope ? `${uidPart()}${tabScope}` : lastScope();
    const restoreKey = restoreScope ? `${RESTORE_KEY}::${restoreScope}` : RESTORE_KEY;
    let raw = isRestoreCapable() ? localStorage.getItem(restoreKey) : null;
    if (!raw && tabScope && uidPart() && mayInheritUnscoped() && isRestoreCapable()) raw = localStorage.getItem(`${RESTORE_KEY}::${tabScope}`);
    if (raw) {
      const j = JSON.parse(raw);
      if (Array.isArray(j.tabs) && j.tabs.length) {
        const c = scrub(j.tabs, j.activeId ?? null);
        const tabs = c.tabs.map((tb: Tab) => ({ ...tb, alive: tb.id === c.activeId }));
        if (tabs.length) {
          if (!tabScope) bootTabsOwner = Number(/^u(\d+)::/.exec(restoreScope || '')?.[1] || 0);
          bootRestorePending = true;   // 첫 경로 확정 때 앱이 연 기본 경로로 덮이지 않게 (applyBootPath/seedFromPath)
          return { tabs, activeId: c.activeId, mirror: true };
        }
      }
    }
  } catch { /* 무시 */ }
  return { tabs: [], activeId: null, mirror: true };
}

function set(next: Partial<TabState>) { state = { ...state, ...next }; persist(); emit(); }

// LRU — alive 탭이 MAX 초과면 가장 오래된 비활성 탭 suspend
//   ★ 녹음 중인 탭은 세지도 고르지도 않는다 — 정지(alive:false)는 언마운트라 녹음이 그 자리에서 멈춘다.
//     온라인 회의 녹음은 사용자가 회의 탭에 가 있는 게 정상이라 Q note 탭이 가장 오래된 비활성 탭이 되기 쉽다.
function applyLru(tabs: Tab[], activeId: string | null): Tab[] {
  const rec = recordingTabIds();
  const alive = tabs.filter((t) => t.alive && !rec.has(t.id));
  const max = maxAlive();
  if (alive.length <= max) return tabs;
  const victims = alive
    .filter((t) => t.id !== activeId)
    .sort((a, b) => a.lastActiveAt - b.lastActiveAt)
    .slice(0, alive.length - max);
  const vset = new Set(victims.map((t) => t.id));
  return tabs.map((t) => (vset.has(t.id) ? { ...t, alive: false } : t));
}

// ── 액션 ─────────────────────────────────────────────────────
let idSeq = 0;
function newId() { return `t${Date.now().toString(36)}_${(idSeq++).toString(36)}`; }

// 미러 모드에서 실제 네비를 위임할 콜백(트리 스왑 전 BrowserRouter 로 이동). setNavigator 로 주입.
// ★ 탭 전환이 끝날 때까지 location→store 역보고를 무시하기 위한 표식 (2026-08-25).
//   증상: "분명 문서가 열려 있었는데 그 탭을 누르면 다른 페이지로 바뀐다."
//   원인: setActive 는 activeId 를 먼저 바꾸고 navigate 를 건다. 그 사이에 라우터가 내는
//   중간 location(직전 화면의 경로·리다이렉트 결과)이 seedFromPath 로 들어와
//   **방금 활성화한 탭의 path 를 덮어썼다.** 사용자에겐 탭이 제멋대로 바뀐 것으로 보이고,
//   그 값이 저장까지 되므로 되돌아오지도 않는다.
//   해결: 전환 시 "이 탭이 가야 할 경로" 를 기억하고, 그 경로가 실제로 도착하기 전까지는
//   역보고를 받지 않는다. 사용자가 탭 안에서 직접 이동한 경우는 도착 이후이므로 정상 반영된다.
let pendingSwitch: { id: string; path: string } | null = null;
//   ★ 표식은 «미러에서 실제로 이동을 건 동안» 만 산다 — 세우고 푸는 곳은 mirrorSwitch·seedFromPath 둘뿐이다(2026-12-27).
//     안 풀리면 그 뒤의 역보고가 전부 버려져 활성 탭이 옛 화면에 굳고, 사이드바·하위 메뉴 판이 지금 화면을 모른다.
//     · 이미 그 주소면 세우지 않는다(라우터가 이동하지 않아 «도착» 이 안 온다 — 맥 앱 1.2.2 하위 메뉴 판)
//     · 이동이 거절되면(녹음 중 LeaveGate) 고르기 전 탭으로 되돌린다 — 화면이 그대로이기 때문이다
//     · 다른 주소로 돌려보내지면(리다이렉트) 그 주소를 받아들인다(seedFromPath)
/** 비교용 주소 — 경로+쿼리만, 브라우저가 적는 모양으로(해시·한글 인코딩 차이로 «도착» 을 놓치지 않게) */
function addressOf(path: string): string {
  try { const u = new URL(path, window.location.origin); return u.pathname + u.search; } catch { return path; }
}
const hereAddress = () => addressOf(window.location.pathname + (window.location.search || ''));
/** 탭 목록을 next 로 바꾸고, 미러면 그 탭의 주소로 실제 이동한다. */
function mirrorSwitch(next: Partial<TabState>, id: string, path: string) {
  const prev = state;
  set(next);
  pendingSwitch = null;
  if (!state.mirror || !navigateDelegate) return;
  const before = hereAddress();
  if (before === addressOf(path)) { navigateDelegate(path); return; }
  pendingSwitch = { id, path };
  navigateDelegate(path);
  if (hereAddress() !== before) return;   // 라우터는 주소를 그 자리에서 바꾼다 — 그대로면 거절된 것
  pendingSwitch = null;
  set({ tabs: prev.tabs, activeId: prev.activeId });
}
let navigateDelegate: ((path: string) => void) | null = null;
// ★ 통로가 아직 없을 때 온 이동은 **버리지 않고 기다린다** (2026-09-14).
//   Irene: *"모바일에서 알림이오면 눌러서 갈 수가 없어 커넥션 문제라고 나와 모든 알림 다."*
//   앱 콜드 스타트(알림 탭의 대부분)에서는 딥링크가 TabMirror 마운트보다 **먼저** 온다.
//   여태 미러 분기는 `if (navigateDelegate) …; return;` 이라 그 순간 **조용히 사라졌고**,
//   부르는 쪽(NativeBridge)은 못 간 것을 뒤늦게 알고 문서 전체 로드로 때웠다 —
//   그 로드가 앱 기동 중에 실패하면 Capacitor 가 오프라인 화면으로 떨어뜨린다.
//   한 건만 들고 있는다(마지막 것이 이긴다). 오래된 것은 의미가 없으므로 유효기간을 둔다.
const PENDING_NAV_TTL_MS = 15000;
let pendingNav: { path: string; at: number } | null = null;
function mirrorNavigate(path: string) {
  if (navigateDelegate) { navigateDelegate(path); return; }
  pendingNav = { path, at: Date.now() };
}
export function setTabNavigator(fn: ((path: string) => void) | null) {
  navigateDelegate = fn;
  if (!fn || !pendingNav) return;
  const p = pendingNav;
  pendingNav = null;
  if (Date.now() - p.at > PENDING_NAV_TTL_MS) return;
  // 통로가 막 붙은 참이다 — 같은 tick 에 부르면 마운트 중 setState 가 된다.
  setTimeout(() => { try { fn(p.path); } catch { /* 부르는 쪽 폴백이 받는다 */ } }, 0);
}

/**
 * 탭 저장 범위를 워크스페이스로 가른다 (#405).
 *
 * @param next 워크스페이스 식별자. 플랫폼 관리자처럼 워크스페이스가 없는 자리는 별도 문자열
 *   (예: 'admin'). null 이면 아직 모른다는 뜻이라 **아무 것도 하지 않는다** — 로그인 부트 중
 *   잠깐 비는 순간에 탭을 날리지 않기 위해서다.
 *
 * 전환 절차: ①지금 화면의 탭을 **앞 범위 키에** 저장 → ②새 범위의 탭을 불러옴 → ③구독자 통지.
 * 첫 지정 때 새 범위가 비어 있으면 범위 없이 저장돼 있던 옛 탭을 그대로 물려받는다
 * (한 번만 — 그러지 않으면 기존 사용자의 탭이 이 변경 한 번에 전부 사라진다).
 */
export function setTabScope(next: string | null, here?: string) {
  if (next === null || next === tabScope) return;
  dropForeignBootTabs();
  bootTabsOwner = null;           // 아래에서 이 범위의 목록으로 갈린다
  const legacyRaw = (() => {
    try { return sessionStorage.getItem(STORAGE_KEY); } catch { return null; }
  })();
  persist();                      // 앞 범위 키에 현재 상태를 남긴다
  const prev = tabScope;
  tabScope = next;
  rememberScope(next);            // 다음 부팅이 어느 스냅샷을 읽을지 (복원 단계 전용)
  let loaded = load();
  // 최초 도입 이관 — 범위 없이 저장돼 있던 탭을 첫 워크스페이스가 물려받는다.
  //
  // ★ 2026-09-08 (Irene: "플랫폼 관리자나 다른 워크스페이스가 탭이 같이 열려. 워크스페이스나
  //   플랫폼관리자를 바꾸면 상단탭이 그 워크스페이스나 플랫폼관리자 탭이 나와야지")
  //   `prev === null` 을 "최초 1회" 로 읽은 것이 틀렸다. tabScope 는 **모듈 변수**라
  //   페이지가 새로 뜰 때마다 null 로 돌아간다. 그리고 범위를 알기 전(부트)에는 저장이
  //   무범위 키로 가므로, 새 범위에 처음 들어갈 때마다 **직전에 보던 탭을 그대로 물려받았다.**
  //   계측 실측: `call next=admin cur=null tabs=/tasks|/talk|/talk|/admin/dashboard`
  //   → 워크스페이스를 바꿔도, 플랫폼 관리자로 들어가도 앞의 탭이 따라왔다.
  //   "한 번만" 은 브라우저에 남는 표시로만 보장된다. 세션 변수로는 못 한다.
  if (prev === null && !legacyMigrated() && loaded.tabs.length === 0 && legacyRaw) {
    try {
      const j = JSON.parse(legacyRaw);
      if (Array.isArray(j.tabs) && j.tabs.length) loaded = { ...scrub(j.tabs, j.activeId ?? null), mirror: true };
    } catch { /* 무시 */ }
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* 무시 */ }
  }
  // ★ mirror 는 **저장소에서 읽을 값이 아니라 실행 모드**다 (2026-09-04 회귀).
  //   Irene: "데스크탑 앱에서 좌측 메뉴가 다 안눌려."
  //   ModeGate 가 탭 모드 진입 때 `setMirror(false)` 로 꺼두는데, load() 는 어떤 경로로도
  //   `mirror: true` 를 돌려준다. 그래서 setTabScope 가 state 를 갈아끼우는 순간 미러가
  //   **되살아났고**, 탭 모드에는 TabMirror 가 없어 navigateDelegate 가 null 이라
  //   `navigateActive` 가 매번 아무 일도 안 하고 끝났다 —
  //       if (state.mirror) { if (navigateDelegate) …; return; }   ← 침묵
  //   탭 막대는 setActive(paneNavigators) 를 써서 멀쩡했고, 사이드바(ChromeLink →
  //   navigateActive)만 죽었다. 신고와 정확히 일치한다.
  //   isTabsSpike() 는 데스크탑 기본 ON 이라 **로그인 데스크탑 전원**이 대상이었다.
  const runtimeMirror = state.mirror;
  state = { ...loaded, mirror: runtimeMirror };
  // 범위가 갈렸으면 앞 범위에서 기다리던 전환 표식은 의미가 없다 — 남기면 새 범위의 첫
  //   location 역보고를 통째로 삼킨다(그 표식의 탭 id 는 이제 존재하지 않는다).
  pendingSwitch = null;
  // ★ 복원된 탭이 **지금 있는 자리**를 이기면 안 된다 (2026-09-04 회귀).
  //   증상: Irene "Q talk 메뉴가 클릭이 안돼". 주소는 /talk 인데 화면은 대시보드였다.
  //   순서가 원인이다 — 부팅 때는 워크스페이스를 아직 모르므로 applyBootPath 가
  //   **범위 없는 키**에 `/talk` 탭을 쓴다. 그 직후 setTabScope 가 범위 키(`::b5`)의
  //   지난 탭(대시보드)을 불러와 state 를 통째로 갈아끼우면서 그 탭이 사라졌다.
  //   저장소 실측으로 확인: `planq_tabs_v1` = /talk, `planq_tabs_v1::b5` = /dashboard,
  //   화면·주소 모두 대시보드.
  //   영향은 메뉴 하나가 아니다 — **주소로 들어오는 모든 경로**(알림 링크·공유 링크·
  //   주소 입력·앱 딥링크)가 마지막 탭으로 튕긴다.
  //   그래서 범위를 갈아끼운 뒤 현재 위치와 활성 탭을 반드시 맞춘다.
  if (typeof window !== 'undefined') {
    // ★ `here` 는 **이제부터 기록할 경로**다. 호출부(ensureScopeFor)가 아는 값을 그대로 쓴다 —
    //   location 이 아직 안 바뀐 시점(탭 모드 pane 내비)에도 맞게 정렬되도록.
    const hereNow = here || (window.location.pathname + (window.location.search || ''));
    const act = activeTab(state);
    // ★ 비교는 **경로 전체**로 한다 — identity 로 비교하면 쿼리가 통째로 버려진다.
    //   identityOfPath 는 화면 종류만 돌려준다(projectDetail 만 id 를 갖는다). 그래서
    //   `/tasks?task=1600` 과 `/tasks?task=99999901` 이 둘 다 'task' 로 같아
    //   **불일치 아님**으로 판정됐고, 복원된 탭의 옛 쿼리가 그대로 남아 주소를 되덮었다.
    //   증상(2026-09-06 실측): 알림·공유 링크로 특정 업무·메일·문서를 열면, 그 화면 탭이
    //   이미 열려 있을 때 **이전에 보던 항목**이 열린다.
    //     /tasks?task=99999901 → /tasks?task=1600
    //     /mail?…thread=99999901 → thread=5594   ·   /docs?post=99999901 → post=459
    //   프로젝트 상세만 멀쩡했던 이유는 id 가 **경로 세그먼트**(/projects/p/:id)라
    //   identity 에 들어가기 때문이다 — 쿼리로 여는 화면만 조용히 새고 있었다.
    //   위 주석의 의도("복원된 탭이 지금 있는 자리를 이기면 안 된다")를 쿼리까지 지킨다.
    //   owner 찾기는 종전대로 identity 로 둔다 — 그래야 탭이 쌓이지 않고 그 탭이 갱신된다.
    // ★ 2026-09-09 — 데스크탑 "마지막 위치로 복원"(#340)이 여기서 죽고 있었다.
    //   앱을 껐다 켜면 순서가 이렇다:
    //     ① 부팅 load() — 아직 워크스페이스를 몰라 복원 스냅샷을 읽고 bootRestorePending 을 세운다
    //     ② applyBootPath('/inbox') → ensureScopeFor 가 범위를 b5 로 갈아끼운다
    //     ③ 그 setTabScope 안의 아래 정렬이 "지금 경로(/inbox)" 를 활성 탭으로 만들어
    //        **복원된 /tasks 를 덮는다** → 앱은 늘 /inbox 에 선다(카나리 실측).
    //   위 주석의 규칙("복원된 탭이 지금 있는 자리를 이기면 안 된다", 2026-09-04)은 그대로 옳다 —
    //   주소로 들어온 경로가 마지막 탭에 튕기면 안 되기 때문이다. 그 규칙을 깎지 않고,
    //   **앱이 스스로 연 기본 경로(start_url)로 재시작한 경우만** 예외로 둔다.
    //   그 세 조건은 applyBootPath 가 이미 쓰던 것과 같다 — 판정을 두 벌로 만들지 않는다.
    const relaunchRestore = bootRestorePending
      && RELAUNCH_DEFAULT.has((hereNow || '/').split('?')[0])
      && isAppRelaunch();
    // ★ 2026-09-11 — **워크스페이스 → 워크스페이스** 로 범위가 바뀔 때는 "지금 경로" 를 새 범위에 싣지 않는다.
    //   Irene: "테스트 워크스페이스에 여전히 워프로랩 탭이 열려. 빠른 녹음 9/11 … 리스트엔 아무것도 없는데."
    //   위 정렬은 **주소로 들어온 경로**(알림·공유 링크·부팅)를 지키려는 것인데, 워크스페이스 전환 순간의 주소는
    //   **앞 워크스페이스의 화면**(/notes/52)이다. 그걸 새 범위의 첫 탭·같은 종류 탭에 덮어써 새 워크스페이스 탭 목록에
    //   남의 노트가 박혔다(memory feedback_scope_key_split_but_content_mixed 와 같은 계열 — 키는 갈렸는데 내용이 섞임).
    //   → 호출부가 경로를 명시하지 않은(here 없음) 워크스페이스 간 전환은 정렬을 건너뛰고, 비었으면 전환기 착지(/talk)로.
    //   부팅(prev=null)·관리자 ↔ 워크스페이스(경로가 범위를 정하는 전환)는 종전대로 정렬한다.
    const WS_SCOPE = /^b\d+$/;
    const workspaceSwap = !here && prev !== null && WS_SCOPE.test(String(prev)) && WS_SCOPE.test(next);
    const landing = workspaceSwap ? '/talk' : hereNow;
    const mismatched = !workspaceSwap && !relaunchRestore && (!act || act.path !== hereNow);
    if (state.tabs.length === 0) {
      // 새 범위가 비었으면 지금 화면을 첫 탭으로. 안 하면 화면은 떠 있는데 탭 막대가 빈다.
      const id = newId();
      state = { tabs: [{ id, kind: kindOfPath(landing), title: '', path: landing, alive: true, lastActiveAt: Date.now(), scope: tabScope }], activeId: id, mirror: runtimeMirror };
    } else if (mismatched) {
      // 같은 종류의 탭이 있으면 그 탭을 지금 경로로 (탭이 쌓이지 않게), 없으면 새로 연다.
      const owner = state.tabs.find((t) => identityOfPath(t.path) === identityOfPath(hereNow));
      if (owner) {
        state = {
          ...state,
          tabs: state.tabs.map((t) => (t.id === owner.id
            ? { ...t, path: hereNow, alive: true, lastActiveAt: Date.now() }
            : t)),
          activeId: owner.id,
        };
      } else {
        const id = newId();
        state = {
          ...state,
          tabs: [...state.tabs, { id, kind: kindOfPath(hereNow), title: '', path: hereNow, alive: true, lastActiveAt: Date.now(), scope: tabScope }],
          activeId: id,
        };
      }
    }
  }
  markLegacyMigrated();           // 이관은 여기서 끝. 다음 범위 전환은 물려받지 않는다.
  persist();                      // 새 범위 키에 즉시 확정
  emit();
}

/** 플랫폼 관리자 모드인가 — 워크스페이스가 아니라 경로로 판정되는 가상 컨텍스트.
 *  WorkspaceSwitcher 도 **이 함수를 부른다**. 같은 술어를 각자 적어 두면 반드시 갈라진다. */
export function isAdminContext(pathname: string): boolean {
  return pathname.startsWith('/admin');
}

/** 탭 범위 식별자. null = 아직 모른다(부트 중) — setTabScope 가 무시한다. */
export function tabScopeOf(pathname: string, businessId: number | null | undefined): string | null {
  if (isAdminContext(pathname)) return 'admin';
  return businessId ? `b${businessId}` : null;
}

// 트리 스왑 후 각 탭 pane 의 MemoryRouter navigate 통로 (mirror 모드에선 navigateDelegate 우선).
const paneNavigators = new Map<string, (path: string) => void>();

// path 에서 대화 id 파싱 (/talk/123 또는 ?conv=123). Toaster 단일 소스.
function convIdOfPath(path: string): number | null {
  const m = path.match(/^\/talk\/(\d+)/) || path.match(/[?&]conv=(\d+)/);
  return m ? Number(m[1]) : null;
}

export const tabStore = {
  subscribe,
  getSnapshot,

  // 브라우저 탭 모델 — 현재(활성) 탭의 경로를 바꾼다(안으로 들어가도 새 탭 X). 사이드바/본문 링크 내비.
  navigateActive(path: string) {
    // 범위가 바뀌면 탭 목록이 통째로 바뀐다(녹음 탭 포함) — 녹음 중이면 먼저 묻는다
    if (!state.mirror && isRecordingActive() && scopeWouldChange(path)) { requestLeave('workspace', () => this.navigateActive(path)); return; }
    if (ensureScopeFor(path)) { if (state.mirror) mirrorNavigate(path); return; }
    // ★ 녹음 탭은 덮어쓰지 않는다 — 다른 화면으로 가는 이동은 새 탭으로 돌린다(묻지 않고 녹음을 살린다).
    //   같은 화면(identity) 안의 이동은 그 화면이 스스로 지킨다(QNotePage guardRecording).
    if (!state.mirror && state.activeId && tabIsRecording(state.activeId)) {
      const cur = state.tabs.find((t) => t.id === state.activeId);
      if (cur && identityOfPath(cur.path) !== identityOfPath(path)) {
        noteDiverted(state.activeId);
        this.openInNewTab(path);
        return;
      }
    }
    if (state.mirror) { mirrorNavigate(path); return; } // location→seedFromPath 가 store 갱신
    const id = state.activeId;
    if (!id) { this.newTab(path); return; }
    this.setTabPath(id, path);
    const nav = paneNavigators.get(id);
    if (nav) { nav(path); return; }
    // pane 이 아직/이미 없다 — 아무 일도 안 일어나는 것보다 새 탭으로라도 착지시킨다.
    //   "눌렀는데 반응 없음" 은 사용자에게 고장과 구별되지 않는다.
    this.newTab(path);
  },

  // 알림·새 소식 드롭다운처럼 **하던 일 위에 얹히는** 진입점 전용.
  //   Irene: "열면 새탭으로 나와야 하는 거 아니야? 드롭다운에서 갑자기 탭 내용 바뀌면 하던 일 문제될 것 같아."
  //   navigateActive 는 보던 탭을 덮어써서, 글 쓰던 중 알림 하나 눌렀다가 그 화면을 잃는다.
  //   같은 화면이 이미 열려 있으면 새로 만들지 않고 그 탭으로 간다 — 탭이 무한정 쌓이지 않게.
  //   미러 모드(단일 탭·모바일)에서는 탭 개념이 없으므로 종전대로 이동한다.
  openInNewTab(path: string) {
    if (!state.mirror && isRecordingActive() && scopeWouldChange(path)) { requestLeave('workspace', () => this.openInNewTab(path)); return; }
    if (ensureScopeFor(path)) { if (state.mirror && navigateDelegate) navigateDelegate(path); return; }
    if (state.mirror) { if (navigateDelegate) navigateDelegate(path); return; }
    const owner = state.tabs.find((t) => identityOfPath(t.path) === identityOfPath(path));
    // 녹음 탭의 주소를 바깥 진입점(알림 등)이 바꾸면 녹음 화면이 다른 노트로 넘어간다 — 그 탭은 보여 주기만 한다
    if (owner && tabIsRecording(owner.id) && owner.path !== path) { this.newTab(path); return; }
    if (owner) {
      this.setTabPath(owner.id, path);
      this.setActive(owner.id);
      const nav = paneNavigators.get(owner.id);
      if (nav) nav(path);
      return;
    }
    this.newTab(path);
  },

  // 새 탭 — 같은 페이지도 중복 허용. '+' / 새탭 드롭다운. OPEN_MAX 초과면 최오래 비활성 탭 close.
  newTab(path = '/dashboard') {
    if (!state.mirror && isRecordingActive() && scopeWouldChange(path)) { requestLeave('workspace', () => this.newTab(path)); return; }
    // 범위가 갈렸으면 그 범위에 이 경로의 탭이 이미 섰다 — 여기서 또 만들면 중복이다.
    if (ensureScopeFor(path)) { if (state.mirror && navigateDelegate) navigateDelegate(path); return; }
    const now = Date.now();
    let tabs = state.tabs;
    if (tabs.length >= OPEN_MAX) {
      // 녹음 탭은 자동으로 닫지 않는다
      const victim = [...tabs].filter((t) => t.id !== state.activeId && !tabIsRecording(t.id)).sort((a, b) => a.lastActiveAt - b.lastActiveAt)[0];
      if (victim) tabs = tabs.filter((t) => t.id !== victim.id);
    }
    const id = newId();
    tabs = [...tabs, { id, kind: kindOfPath(path), title: '', path, alive: true, lastActiveAt: now, scope: tabScope }];
    mirrorSwitch({ tabs: applyLru(tabs, id), activeId: id }, id, path);
  },

  // 부팅 경로 확정 (탭 모드 ModeGate 단일 착지점).
  //   explicit=true 는 알림/공유 딥링크 — 언제나 그 경로가 이긴다.
  //   그 밖에 "복원으로 시작 + 앱이 연 기본 경로(start_url)" 면 마지막 위치를 유지한다.
  applyBootPath(path: string, opts?: { explicit?: boolean }) {
    // ★ 2026-09-09 — 여기서 `bootRestorePending = false; return;` 로 끝내는 바람에
    //   복원 의도가 **범위를 맞추는 순간 버려졌다.** 범위 전환 안의 load() 가 복원 스냅샷을
    //   다시 읽어 표식을 세워도, 바로 다음 줄에서 지워지고 주소는 /inbox 에 남았다.
    //   → 범위는 맞추되(그게 이 줄의 원래 목적이다) **복원 판정은 그대로 이어서 한다.**
    dropForeignBootTabs();
    const swapped = ensureScopeFor(path);
    const restored = bootRestorePending;
    bootRestorePending = false;
    const act = activeTab(state);
    if (!act) { if (!swapped) this.newTab(path || '/dashboard'); return; }
    // 앱(PWA·네이티브)이 스스로 연 기본 경로일 때만 마지막 위치가 이긴다.
    //   브라우저에서 /inbox 를 직접 연 것은 사용자의 명시 의도라 복원이 이겨선 안 된다(음성 대조군).
    if (!opts?.explicit && restored && RELAUNCH_DEFAULT.has((path || '/').split('?')[0]) && isAppRelaunch()) {
      if (state.mirror && navigateDelegate) navigateDelegate(act.path);  // 주소를 마지막 위치로
      return;
    }
    // 범위를 갈아끼웠으면 setTabScope 가 이미 이 경로의 탭을 열고 활성화했다 —
    //   계속 진행하면 같은 경로의 탭이 하나 더 생긴다(2026-09-08 실측).
    if (swapped) return;
    // 같은 종류의 탭이 이미 있으면 그 탭을 그 경로로 (탭이 실행 때마다 쌓이지 않게)
    const owner = state.tabs.find((t) => identityOfPath(t.path) === identityOfPath(path));
    if (!owner) { this.newTab(path); return; }
    this.setTabPath(owner.id, path);
    this.setActive(owner.id);
    const nav = paneNavigators.get(owner.id);
    if (nav) nav(path);
  },

  setActive(id: string) {
    const now = Date.now();
    const tabs = state.tabs.map((t) => (t.id === id ? { ...t, alive: true, lastActiveAt: now } : t));
    const next = { tabs: applyLru(tabs, id), activeId: id };
    const t = tabs.find((x) => x.id === id);
    if (t) mirrorSwitch(next, id, t.path); else set(next);
  },

  closeTab(id: string) {
    // 녹음 중인 탭을 닫으면 녹음이 멈춘다 — 묻고, [멈추고 닫기] 면 녹음을 멈춘 뒤 닫는다
    if (tabIsRecording(id)) { requestLeave('close', () => this.closeTab(id), id); return; }
    const idx = state.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    rememberClosed(state.tabs[idx].path);   // 닫은 탭 다시 열기(⌥⇧T) — 이 창·이 범위에만
    const tabs = state.tabs.filter((t) => t.id !== id);
    let activeId = state.activeId;
    if (activeId === id) {
      const next = tabs[idx] || tabs[idx - 1] || tabs[tabs.length - 1] || null;
      activeId = next ? next.id : null;
      if (next) { mirrorSwitch({ tabs, activeId }, next.id, next.path); return; }
    }
    set({ tabs, activeId });
  },

  // 탭 내부 네비 역보고 (UrlMirror) — 활성 탭 path 갱신. 미러 모드에선 location 변화가 이걸 부른다.
  setTabPath(id: string, path: string) {
    if (!state.tabs.some((t) => t.id === id && t.path !== path)) return;
    // 탭 제목("그 탭이 담고 있는 것")은 **경로가 다른 메뉴로 바뀔 때** 비운다.
    //   옛 구현은 useTabTitle 의 언마운트 cleanup 이 했는데, 탭 LRU 정지(alive:false)에서도
    //   똑같이 발화해 멀쩡한 탭 이름이 메뉴명으로 되돌아갔다. 정지는 이탈이 아니다.
    //   같은 화면 안의 이동(/docs → /docs?post=5)은 kind 가 같으므로 유지 — 깜빡임 방지.
    //   비운 뒤엔 새 화면이 자기 제목을 다시 쓴다. 안 쓰는 화면이면 메뉴명이 맞다.
    set({
      tabs: state.tabs.map((t) => {
        if (t.id !== id) return t;
        const nextKind = kindOfPath(path);
        // ★ kind 만 보면 `other`(설정·내 계정·서명 받기 등 kind 가 없는 화면들) 사이의 이동에서 제목이 남는다 —
        //   /sign/:token 이 심은 문서 이름이 설정 화면 탭에 그대로 붙어 있었다(2026-12-02 탭 이름 전수 점검).
        //   메뉴 표의 이름(쿼리까지 본다)이 바뀌어도 다른 화면이다.
        const sameScreen = nextKind === t.kind && navLabelKeyForPath(path) === navLabelKeyForPath(t.path);
        return { ...t, path, kind: nextKind, title: sameScreen ? t.title : '' };
      }),
    });
  },

  setTabTitle(id: string, title: string) {
    if (!state.tabs.some((t) => t.id === id && t.title !== title)) return;
    set({ tabs: state.tabs.map((t) => (t.id === id ? { ...t, title } : t)) });
  },

  /** 닫은 탭 다시 열기(⌥⇧T · 탭 우클릭) — 가장 최근에 닫은 것부터. 열었으면 true */
  reopenClosedTab(): boolean {
    if (state.mirror) return false;
    const list = readClosed();
    const path = list.pop();
    writeClosed(list);
    if (!path) return false;
    this.newTab(path);
    return true;
  },
  closedTabCount(): number { return state.mirror ? 0 : readClosed().length; },

  setMirror(on: boolean) { set({ mirror: on }); },

  // 탭 순서 이동 (드래그 정렬)
  moveTab(id: string, toIndex: number) {
    const from = state.tabs.findIndex((t) => t.id === id);
    if (from < 0) return;
    const arr = [...state.tabs];
    const [m] = arr.splice(from, 1);
    arr.splice(Math.max(0, Math.min(toIndex, arr.length)), 0, m);
    set({ tabs: arr });
  },

  // 상태 dot (녹음 등) — 비영속
  setTabIndicator(id: string, ind: 'recording' | null) {
    if (!state.tabs.some((t) => t.id === id && (t.indicator ?? null) !== ind)) return;
    set({ tabs: state.tabs.map((t) => (t.id === id ? { ...t, indicator: ind } : t)) });
  },

  // 트리 스왑 후 pane navigator 등록/해제
  registerPaneNavigator(id: string, fn: (path: string) => void) { paneNavigators.set(id, fn); },
  unregisterPaneNavigator(id: string) { paneNavigators.delete(id); },

  // Toaster 단일 소스 — 열린 대화들 / 활성 탭이 보고 있는 대화
  getOpenConversationIds(): Set<number> {
    const s = new Set<number>();
    for (const t of state.tabs) { const c = convIdOfPath(t.path); if (c != null) s.add(c); }
    return s;
  },
  getActiveConversationId(): number | null {
    const t = activeTab(state);
    return t ? convIdOfPath(t.path) : null;
  },

  // 미러 모드 location→store 단일 소스 — 활성 탭 path 갱신(없으면 생성). dedup 안 함(브라우저 탭 모델:
  //   탭 안에서 더 깊이 들어가면 새 탭 만들지 않고 그 탭의 경로만 바뀐다).
  seedFromPath(path: string) {
    dropForeignBootTabs();
    // 계정을 아직 모르는 부팅 — 마지막 위치로 보내는 판정은 계정이 정해진 뒤(ModeGate applyBootPath)로 미룬다.
    //   여기서 하면 앞 계정의 마지막 주소로 먼저 이동해 버리고, 뒤에 계정이 갈려도 그 주소가 남는다.
    if (bootRestorePending && !getCurrentAccountId() && RELAUNCH_DEFAULT.has(path.split('?')[0]) && isAppRelaunch()) return;
    // ★ 범위를 **먼저** 맞춘다. 안 그러면 이 경로가 옛 범위의 탭으로 박힌다(위 ensureScopeFor 주석).
    if (ensureScopeFor(path)) { bootRestorePending = false; return; }
    const now = Date.now();
    const act = state.activeId ? state.tabs.find((t) => t.id === state.activeId) : null;
    // 부팅 1회 — 복원 스냅샷으로 시작한 뒤의 첫 location 은 "사용자의 이동" 이 아니라 "앱이 연 경로" 다.
    //   판정을 applyBootPath 단일 착지점에 위임한다(여기서 갈라 놓으면 두 벌이 되어 어긋난다).
    //   앱이 연 start_url 이면 마지막 위치 유지, 딥링크면 그 경로를 탭으로 연다 — 어느 쪽이든
    //   **복원된 활성 탭의 경로를 덮어쓰지 않는다**(옛 동작: 딥링크 부팅이 복원 탭을 잡아먹었다).
    if (bootRestorePending) { this.applyBootPath(path); return; }
    // 전환 대기 중 — 목표 경로에 도착하기 전의 중간 location 은 무시한다(위 pendingSwitch 주석).
    if (pendingSwitch) {
      if (pendingSwitch.id !== state.activeId) pendingSwitch = null;       // 그 사이 또 바뀌었다면 표식 폐기
      else if (addressOf(path) === addressOf(pendingSwitch.path)) { pendingSwitch = null; return; }  // 도착 — 값은 이미 같다
      else if (addressOf(path) === hereAddress()) pendingSwitch = null;    // 다른 주소로 돌려보내졌다 — 지금 주소가 맞다
      else return;                                                         // 이미 지나간 주소의 늦은 보고 — 덮어쓰지 않는다
    }
    if (act) {
      if (act.path === path) return;
      set({ tabs: state.tabs.map((t) => (t.id === act.id ? { ...t, path, kind: kindOfPath(path), lastActiveAt: now } : t)) });
    } else {
      const id = newId();
      set({ tabs: [...state.tabs, { id, kind: kindOfPath(path), title: '', path, alive: true, lastActiveAt: now, scope: tabScope }], activeId: id });
    }
  },
};

// 활성 탭 (없으면 null)
export function activeTab(s: TabState): Tab | null {
  return s.activeId ? s.tabs.find((t) => t.id === s.activeId) || null : null;
}

// e2e/spike 테스트 훅 — spike 플래그 시에만 window 에 store 노출(tabs 스위트가 조작·검증). 운영 무영향.
if (typeof window !== 'undefined') {
  try {
    if (localStorage.getItem('planq_tabs_spike') === '1') {
      (window as unknown as { __pqTab?: typeof tabStore }).__pqTab = tabStore;
    }
  } catch { /* noop */ }
}
