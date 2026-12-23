// services/qnoteRecorder.ts — Q note 녹음 엔진 (화면 밖 단일 인스턴스) · 2026-12-08 Fable 설계 U1·U3·U4·U5
//   정본 docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md
//
//   Irene: «다른 메뉴를 가도 모바일은 계속 듣는 거지? 그럼 녹음중이라고 표시가 되어야 해» ·
//          «녹음하다 다시 키면 자꾸 다른 디바이스에서 하고 있대 … 앱을 닫았다 다시 열면 되고 엉망이야»
//
//   - 녹음(마이크·연결·잠금 토큰)은 화면(QNotePage)이 아니라 여기 산다. 화면은 붙었다 떨어진다(setListener).
//     폰에서 다른 메뉴로 가도 녹음이 이어지고, 돌아오면 서버 DB 에서 본문을 다시 그린 뒤 다시 붙는다.
//   - 잠금은 서버가 연결로 쥔다(/ws/live?lock_token=) — 화면 심박·«되찾기» 없음. 4009 = 다른 기기로 옮겨짐(자동 재개 금지).
//   - 정리는 teardown() 한 곳(마이크·잠금 반납·기억한 토큰·화면 켜 두기·녹음 보호 등록).
//   - 예기치 않게 끊기면 **보이는 화면에서만** 다시 잇는다(1·3·8초, 끊김 1건당 3번, 30분 안) — 숨은 화면에서는 절대 열지 않는다.
//   - 녹음 중 폰·태블릿은 화면을 켜 둔다(wakeLock — 없으면 조용히 건너뜀).
import { LiveSession } from './qnoteLive';
import type { LiveEvent } from './qnoteLive';
import type { CaptureMode } from './audio';
import { acquireRecorderLock, releaseRecorderLock, takeoverRecorderLock } from './qnote';
import { registerRecording, unregisterRecording } from './recordingGuard';
import { getDeviceKind } from './recorderDevice';

export interface RecorderState {
  sessionId: number;
  captureMode: CaptureMode;
  /** 이 녹음이 사는 앱 탭(탭 모드) — 미러 모드(폰)는 null */
  tabId: string | null;
  /** 이 기기에서 녹음을 시작한(또는 옮겨 온) 시각 ms */
  startedAt: number;
  status: 'recording' | 'reconnecting';
}

type Listener = (ev: LiveEvent) => void;

const GUARD_KEY = 'qnote-engine';
const RETRY_DELAYS = [1000, 3000, 8000];
/** 설정 때문에 갈아 끼울 때 — 옛 연결의 정리(남은 문장 저장·잠금 반납)를 잠깐 기다린다 */
const SETTINGS_SWAP_DELAY = 300;
const RESUME_WINDOW_MS = 30 * 60 * 1000;
/** 이 코드로 닫히면 다시 잇지 않는다 — 서버가 거절했거나(한도·멤버·권한·없음) 다른 기기로 옮겨졌다 */
const FATAL_CODES = new Set([4009, 4029, 4030, 4032, 4031, 4003, 4004]);
/** 이 오류 뒤의 닫힘도 다시 잇지 않는다(월 한도·최장 시간) */
const FATAL_ERRORS = new Set(['qnote_quota_exceeded', 'platform_credit_exhausted', 'session_time_limit', 'recorder_moved', 'recorder_locked']);

let state: RecorderState | null = null;
let live: LiveSession | null = null;
let token: string | null = null;
let listener: { sessionId: number; fn: Listener } | null = null;
const watchers = new Set<() => void>();
let fatalSeen = false;
// 다시 잇기
let droppedAt = 0;
let attempts = 0;
let retryTimer: number | null = null;
let waitingVisible = false;
/** 끊긴 게 아니라 설정을 바꿔 연결을 갈아 끼우는 중 — 화면 문구가 달라진다 */
let settingsSwap = false;
// 화면 켜 두기
let wakeLock: { release: () => Promise<void> } | null = null;

const newToken = () => ((crypto as any).randomUUID ? (crypto as any).randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

// 잠금 토큰을 앱 재시작 너머로 기억한다(운영 #388 — 다시 열었을 때 «내 잠금» 을 가려 받으려고). 키는 QNotePage 와 같다.
const lockKeyOf = (sid: number) => `planq_qnote_lock_${sid}`;
// ★ 노트 새 창(/note-popout/:id)은 자기 창 칸(sessionStorage)에 든다 (2026-12-11) — localStorage 는 본 창과 같이 쓰므로
//   본 창이 녹음 중일 때 새 창이 그 토큰을 «내 잠금» 으로 읽어 [이 기기로 옮겨 녹음]·실시간 보기 대신 «이어하기» 를 그렸다.
const lockStore = (): Storage => {
  try { if (/^\/note-popout\/\d+/.test(window.location.pathname)) return sessionStorage; } catch { /* noop */ }
  return localStorage;   // storage-ok: 녹음 잠금 토큰 — 이 기기·이 노트의 값(사람 뜻 아님)
};
export function rememberLockToken(sid: number, tok: string | null) {
  try {
    if (tok) lockStore().setItem(lockKeyOf(sid), tok);
    else lockStore().removeItem(lockKeyOf(sid));
  } catch { /* 저장 못 해도 12초 뒤 stale 로 회복 */ }
}
export function recallLockToken(sid: number): string | null {
  try { return lockStore().getItem(lockKeyOf(sid)); } catch { return null; }
}

function notify() { for (const w of watchers) { try { w(); } catch { /* noop */ } } }
function emit(ev: LiveEvent) {
  if (listener && state && listener.sessionId === state.sessionId) {
    try { listener.fn(ev); } catch (e) { console.error('[qnoteRecorder] listener failed', e); }
  }
}
/** 상태가 끝난 뒤의 사건(옮겨짐·눌러야 함·닫힘)은 sessionId 를 따로 들고 보낸다 */
function emitFor(sessionId: number, ev: LiveEvent) {
  if (listener && listener.sessionId === sessionId) {
    try { listener.fn(ev); } catch (e) { console.error('[qnoteRecorder] listener failed', e); }
  }
}

export function getRecorderState(): RecorderState | null { return state; }
export function subscribeRecorder(cb: () => void): () => void { watchers.add(cb); return () => { watchers.delete(cb); }; }
/** 화면이 붙는다 — 그 노트의 사건만 받는다. 떨어질 때 null */
export function setRecorderListener(sessionId: number | null, fn: Listener | null) {
  listener = sessionId != null && fn ? { sessionId, fn } : null;
}
/** 지금 연결로 설정 다시 읽기 신호(#241) */
export function reloadRecorderSettings() { try { live?.reloadSettings(); } catch { /* noop */ } }
export function isRecorderLive(): boolean { return !!live && state?.status === 'recording'; }

// ── 화면 켜 두기 ──────────────────────────────────────────────
async function holdWake() {
  if (!state) return;
  const kind = getDeviceKind();
  if (kind !== 'phone' && kind !== 'tablet') return;
  try {
    const wl = (navigator as any).wakeLock;
    if (!wl || document.visibilityState !== 'visible') return;
    if (wakeLock) return;
    const sentinel = await wl.request('screen');
    wakeLock = sentinel;
    sentinel.addEventListener?.('release', () => { if (wakeLock === sentinel) wakeLock = null; });
  } catch { /* 지원 안 함·거절 — 조용히 건너뜀 */ }
}
function dropWake() {
  const w = wakeLock;
  wakeLock = null;
  if (w) { w.release().catch(() => { /* noop */ }); }
}

function onVisibility() {
  if (document.visibilityState !== 'visible') return;
  if (state) void holdWake();   // 화면이 다시 보이면 켜 두기를 다시 요청(OS 가 숨길 때 풀었다)
  if (waitingVisible) { waitingVisible = false; scheduleRetry(); }
}
// ★ 창이 사라질 때(pagehide) 따로 반납하지 않는다 — 녹음 연결이 닫히면 서버가 반납한다(U1).
//   pagehide 에 반납하면 bfcache·앱 전환처럼 창이 살아 돌아오는 경우 서버 심박이 «잠금이 바뀌었다» 로 읽고 4009 로 끊는다.
let installed = false;
function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  document.addEventListener('visibilitychange', onVisibility);
  // 실브라우저 시험 손잡이(scripts/e2e/canary-rec-multidevice.js) — 자기 녹음 연결을 «끊긴 것처럼» 만들 뿐, 다른 것을 못 건드린다
  //   개발서버·로컬에서만 싣는다(Fable 비차단 지적 — 운영 번들 창에 두지 않는다)
  if (/^(dev\.|localhost$|127\.)/.test(window.location.hostname)) {
    (window as unknown as { __pqRecorder?: unknown }).__pqRecorder = { simulateDrop: () => onClosed(1006), state: () => getRecorderState() };
  }
}

// ── 녹음 보호 등록 ─────────────────────────────────────────────
function syncGuard() {
  if (state) {
    registerRecording(GUARD_KEY, {
      tabId: state.tabId,
      stop: () => { stopRecorder(); },
      // 폰(미러 모드)은 엔진이 화면 밖에 살아 메뉴를 옮겨도 녹음이 이어진다 — 이동에는 묻지 않는다
      keepOnNavigate: state.tabId === null,
    });
  } else {
    unregisterRecording(GUARD_KEY);
  }
}

function clearRetry() {
  if (retryTimer) { window.clearTimeout(retryTimer); retryTimer = null; }
  waitingVisible = false;
}

/** 정리 한 곳 — 마이크·연결·잠금·기억한 토큰·화면 켜 두기·녹음 보호 등록 */
function teardown(opts: { release: boolean }) {
  clearRetry();
  const l = live; live = null;
  try { l?.stop(); } catch { /* noop */ }
  const sid = state?.sessionId ?? null;
  if (sid != null && token) {
    if (opts.release) void releaseRecorderLock(sid, token);
    rememberLockToken(sid, null);
  }
  token = null;
  state = null;
  settingsSwap = false;
  fatalSeen = false;
  dropWake();
  syncGuard();
  notify();
}

async function openLive(sessionId: number, captureMode: CaptureMode, tok: string) {
  const ls = new LiveSession({ sessionId, captureMode, lockToken: tok, onEvent: (ev) => onLiveEvent(ls, ev) });
  live = ls;
  try {
    await ls.start();
  } catch (e) {
    if (live === ls) live = null;
    try { ls.stop(); } catch { /* noop */ }
    throw e;
  }
}

function onLiveEvent(from: LiveSession, ev: LiveEvent) {
  if (from !== live) return;   // 옛 연결의 늦은 사건
  if (ev.type === 'error' && FATAL_ERRORS.has(ev.message)) fatalSeen = true;
  if (ev.type === 'closed') { onClosed(ev.code); return; }
  emit(ev);
}

function onClosed(code?: number) {
  if (!state) return;
  const sid = state.sessionId;
  if (code === 4009) {
    // 다른 기기로 옮겨졌다 — 잠금은 이미 그쪽 것. 반납하지 않고(토큰이 달라 서버가 무시하지만) 자동 재개 금지
    teardown({ release: false });
    emitFor(sid, { type: 'recorder_moved' });
    return;
  }
  if ((code != null && FATAL_CODES.has(code)) || fatalSeen) {
    teardown({ release: true });
    emitFor(sid, { type: 'closed', code });
    return;
  }
  // 예기치 않은 끊김(화면 꺼짐·망 끊김·서버 재시작) — 다시 잇기. 서버는 연결 종료로 잠금을 이미 반납했다.
  dropLive(sid);
  if (state.captureMode === 'web_conference') {
    // 화면 공유는 사용자가 다시 골라야 한다 — 자동으로 못 잇는다
    const gap = 0;
    teardown({ release: false });
    emitFor(sid, { type: 'recorder_needs_tap', gapSec: gap, code });
    return;
  }
  beginReconnect(false);
}

/** 지금 연결만 놓는다(녹음 상태는 유지) — 서버가 연결 종료로 잠금을 반납하고, 말하던 문장을 저장한다 */
function dropLive(sid: number) {
  const l = live; live = null;
  try { l?.stop(); } catch { /* noop */ }
  if (token) rememberLockToken(sid, null);
  token = null;
}

function beginReconnect(forSettings: boolean) {
  if (!state) return;
  settingsSwap = forSettings;
  state = { ...state, status: 'reconnecting' };
  droppedAt = Date.now();
  attempts = 0;
  notify();
  emit({ type: 'recorder_reconnecting', attempt: 0, settings: forSettings });
  scheduleRetry(forSettings ? SETTINGS_SWAP_DELAY : undefined);
}

/** 받아쓰기 언어·어휘가 바뀌었다 — 마이크 녹음이면 연결을 갈아 끼워 바로 이어 녹음한다(새 연결이 DB 에서 새 설정을 읽는다).
 *  false = 자동으로 못 잇는다(온라인 회의는 탭 공유를 다시 골라야 한다) → 화면이 멈추고 안내한다. */
export function restartForSettings(): boolean {
  if (!state || state.captureMode !== 'microphone') return false;
  if (state.status === 'reconnecting') return true;   // 이미 새로 잇는 중 — 그 연결이 새 설정을 읽는다
  dropLive(state.sessionId);
  beginReconnect(true);
  return true;
}

function giveUp(code?: number) {
  if (!state) return;
  const sid = state.sessionId;
  const gapSec = Math.round((Date.now() - droppedAt) / 1000);
  teardown({ release: true });
  emitFor(sid, { type: 'recorder_needs_tap', gapSec, code });
}

function scheduleRetry(firstDelay?: number) {
  if (!state || state.status !== 'reconnecting') return;
  clearRetry();
  if (Date.now() - droppedAt > RESUME_WINDOW_MS) { giveUp(); return; }
  if (attempts >= RETRY_DELAYS.length) { giveUp(); return; }
  // ★ 숨은 화면에서는 절대 다시 열지 않는다(과금 연결을 사용자가 못 보는 곳에서 열지 않는다) — 보이면 그때
  if (document.visibilityState !== 'visible') { waitingVisible = true; return; }
  retryTimer = window.setTimeout(() => { void tryResume(); }, firstDelay ?? RETRY_DELAYS[attempts]);
}

async function tryResume() {
  retryTimer = null;
  if (!state || state.status !== 'reconnecting') return;
  if (document.visibilityState !== 'visible') { waitingVisible = true; return; }
  if (Date.now() - droppedAt > RESUME_WINDOW_MS) { giveUp(); return; }
  attempts += 1;
  const { sessionId, captureMode } = state;
  emit({ type: 'recorder_reconnecting', attempt: attempts, settings: settingsSwap });
  const tok = newToken();
  try {
    await acquireRecorderLock(sessionId, tok, true);
  } catch (e: any) {
    // 같은 기기 잠금이면(서버가 옛 연결을 아직 붙잡고 있는 경우의 방어) «옮겨짐» 으로 단정하지 않고 남은 재시도를 이어 간다(Fable B1)
    if (e?.status === 409 && !e?.lock?.same_device) {
      // 그 사이 다른 기기가 녹음을 시작했다 — 이 기기는 보는 기기가 된다
      teardown({ release: false });
      emitFor(sessionId, { type: 'recorder_moved' });
      return;
    }
    if (attempts >= RETRY_DELAYS.length) giveUp(); else scheduleRetry();
    return;
  }
  if (!state || state.status !== 'reconnecting') { void releaseRecorderLock(sessionId, tok); return; }
  token = tok;
  rememberLockToken(sessionId, tok);
  try {
    await openLive(sessionId, captureMode, tok);
  } catch {
    void releaseRecorderLock(sessionId, tok);
    rememberLockToken(sessionId, null);
    token = null;
    if (attempts >= RETRY_DELAYS.length) giveUp(); else scheduleRetry();
    return;
  }
  const gapSec = Math.round((Date.now() - droppedAt) / 1000);
  state = { ...state, status: 'recording' };
  void holdWake();
  notify();
  emit({ type: 'recorder_resumed', gapSec, settings: settingsSwap });
  settingsSwap = false;
}

// ── 시작·멈춤 ──────────────────────────────────────────────────
export interface StartOpts {
  sessionId: number;
  captureMode: CaptureMode;
  tabId: string | null;
  /** «이 기기로 옮겨 녹음» — 잠금을 빼앗고 지금 녹음 중인 기기의 연결을 닫는다 */
  takeover?: boolean;
}

/** 녹음을 시작한다. 실패하면 던진다(409 = 다른 기기가 녹음 중 — err.status/err.lock). 잠금·마이크는 정리된 상태로 끝난다. */
export async function startRecorder(opts: StartOpts): Promise<void> {
  install();
  if (state) {
    if (state.sessionId === opts.sessionId && state.status === 'recording') return;
    // 다른 노트를 녹음 중이면 그것을 먼저 멈춘다(녹음은 한 번에 하나)
    stopRecorder();
  }
  const tok = newToken();
  if (opts.takeover) {
    // 이 기기 마이크 권한을 먼저 — 못 얻으면 옮기지 않는다(상대 녹음은 그대로)
    if (opts.captureMode === 'microphone' && navigator.mediaDevices?.getUserMedia) {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach((t) => t.stop());
    }
    await takeoverRecorderLock(opts.sessionId, tok);
  } else {
    await acquireRecorderLock(opts.sessionId, tok);
  }
  token = tok;
  rememberLockToken(opts.sessionId, tok);
  state = { sessionId: opts.sessionId, captureMode: opts.captureMode, tabId: opts.tabId, startedAt: Date.now(), status: 'recording' };
  fatalSeen = false;
  try {
    await openLive(opts.sessionId, opts.captureMode, tok);
  } catch (e) {
    teardown({ release: true });
    throw e;
  }
  syncGuard();
  void holdWake();
  notify();
}

/** 사용자가 멈춤 — 다시 잇지 않는다 */
export function stopRecorder() {
  if (!state && !live) return;
  teardown({ release: true });
}


