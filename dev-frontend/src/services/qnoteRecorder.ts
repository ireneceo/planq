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
//   - 새 앱에서는 화면이 꺼져도 이어진다(2026-12-31 · services/nativeRecKeep · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md) — 그때는 화면을 켜 두지 않는다.
//     숨은 화면에서 끊기면 다시 잇지 않고 앱이 «멈췄습니다» 를 알린다. 숨은 채 10분 무음이면 멈춘다.
import { LiveSession, RecorderCancelledError } from './qnoteLive';
import type { LiveEvent } from './qnoteLive';
import type { CaptureMode } from './audio';
import { acquireRecorderLock, releaseRecorderLock, takeoverRecorderLock } from './qnote';
import { registerRecording, unregisterRecording } from './recordingGuard';
import { getDeviceKind } from './recorderDevice';
import { bindKeepEvents, keepBeat, keepOsLabel, keepStart, keepStop } from './nativeRecKeep';
import type { KeepAlert } from './nativeRecKeep';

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
const FATAL_ERRORS = new Set(['qnote_quota_exceeded', 'member_cap_exceeded', 'platform_credit_exhausted', 'session_time_limit', 'recorder_moved', 'recorder_locked']);

let state: RecorderState | null = null;
let live: LiveSession | null = null;
let token: string | null = null;
let listener: { sessionId: number; fn: Listener } | null = null;
const watchers = new Set<() => void>();
let fatalSeen = false;
// 여는 중 (2026-12-23 Irene «눌러도 바로 반응 안해서 또 눌렀더니 꺼졌어») — 잠금·마이크·연결이 다 되기 전에는 «녹음 중» 이라고 말하지 않고,
//   같은 노트의 두 번째 누름은 같은 약속을 기다린다. startSeq 가 바뀌면 그 시작은 취소된 것이다.
let starting: { sessionId: number; promise: Promise<void> } | null = null;
let startSeq = 0;
/** state 는 있지만 아직 다 열리지 않았다 — 밖에는 안 보인다(getRecorderState = null) */
let opening = false;
let openFailure: Error | null = null;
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

export function getRecorderState(): RecorderState | null { return opening ? null : state; }
export function subscribeRecorder(cb: () => void): () => void { watchers.add(cb); return () => { watchers.delete(cb); }; }
/** 화면이 붙는다 — 그 노트의 사건만 받는다. 떨어질 때 null */
export function setRecorderListener(sessionId: number | null, fn: Listener | null) {
  listener = sessionId != null && fn ? { sessionId, fn } : null;
}
/** 지금 연결로 설정 다시 읽기 신호(#241) */
export function reloadRecorderSettings() { try { live?.reloadSettings(); } catch { /* noop */ } }
export function isRecorderLive(): boolean { return !!live && state?.status === 'recording'; }

// ── 화면이 꺼져도 이어 듣기(새 앱만) ─────────────────────────────
/** 앱이 마이크를 붙잡아 주는 중 — 화면이 꺼져도 이어진다 */
let keepActive = false;
let lastChunkAt = 0;
let lastBeatAt = 0;
const BEAT_MS = 10_000;
const STALE_CHUNK_MS = 5000;

export function isKeptInBackground(): boolean { return keepActive; }

async function tellServer(ls: LiveSession | null) {
  if (!ls) return;
  const os = await keepOsLabel();
  if (ls === live) ls.sendClientState({ hidden: document.visibilityState !== 'visible', keep: keepActive, os });
}

/** 연결이 열린 뒤 — 앱에 알리고, 앱이 붙잡아 주면 화면은 꺼져도 된다. 못 하면 옛 방식(화면 켜 두기) */
async function holdBackground() {
  const s = state;
  const ls = live;
  if (s && s.captureMode === 'microphone' && document.visibilityState === 'visible') {
    lastChunkAt = Date.now();
    const ok = await keepStart(s.sessionId, s.startedAt, () => {
      if (!state || live !== ls) { if (!state) keepStop(); return; }
      keepActive = true;
      dropWake();
      void tellServer(ls);
    });
    if (!state || live !== ls) { if (!state) keepStop(); return; }   // 그 사이 멈췄다 — 알림만 남기지 않는다
    keepActive = ok;
  }
  if (keepActive) dropWake(); else void holdWake();
  void tellServer(ls);
}

function dropKeep(alert?: KeepAlert) {
  if (!keepActive) return;
  keepActive = false;
  keepStop(alert);
}

function onChunk(from: LiveSession) {
  if (from !== live) return;
  const now = Date.now();
  lastChunkAt = now;
  // 음소거된 동안(전화 등)에는 맥박을 내지 않는다 — 앱이 1분 뒤 «멈췄습니다» 를 알린다
  if (!keepActive || now - lastBeatAt < BEAT_MS || !from.isMicLive()) return;
  lastBeatAt = now;
  keepBeat();
}

/** 보이는 화면에서 — 소리가 끊겨 있으면 새로 잇는다. 막 돌아온 순간에는 OS 가 마이크를 푸는 데 잠깐 걸려 조금 뒤에 본다 */
function checkCapture() {
  const ls = live;
  if (!keepActive || !ls) return;
  window.setTimeout(() => {
    if (ls !== live || !state || state.status !== 'recording' || opening || document.visibilityState !== 'visible') return;
    if (ls.isMicLive() && Date.now() - lastChunkAt <= STALE_CHUNK_MS) { void holdBackground(); return; }   // 앱이 알림을 내렸을 수 있다 — 다시 건다
    const since = lastChunkAt;
    dropLive(state.sessionId);
    beginReconnect(false);
    droppedAt = Math.min(droppedAt, since || droppedAt);   // 놓친 시간은 마지막 소리부터
  }, 1500);
}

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
  if (state?.status === 'recording') void tellServer(live);
  if (document.visibilityState !== 'visible') return;
  checkCapture();
  if (state && !keepActive) void holdWake();   // 화면이 다시 보이면 켜 두기를 다시 요청(OS 가 숨길 때 풀었다)
  if (waitingVisible) { waitingVisible = false; scheduleRetry(); }
}
// ★ 창이 사라질 때(pagehide) 따로 반납하지 않는다 — 녹음 연결이 닫히면 서버가 반납한다(U1).
//   pagehide 에 반납하면 bfcache·앱 전환처럼 창이 살아 돌아오는 경우 서버 심박이 «잠금이 바뀌었다» 로 읽고 4009 로 끊는다.
let installed = false;
function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  document.addEventListener('visibilitychange', onVisibility);
  bindKeepEvents({ onStop: stopRecorder, onInterrupted: checkCapture });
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

/** 읽는 쪽 = utils/reloadSafety 한 곳 */
function markOpening(on: boolean) {
  try { if (on) document.body.dataset.recordingOpening = '1'; else delete document.body.dataset.recordingOpening; } catch { /* noop */ }
}

function clearRetry() {
  if (retryTimer) { window.clearTimeout(retryTimer); retryTimer = null; }
  waitingVisible = false;
}

/** 숨은 화면에서 저절로 멈춘 것만 알림으로 말한다 — 사용자가 멈춘 것·보고 있는 화면은 화면이 말한다 */
let autoStop: KeepAlert | null = null;
function keepAlertOnTeardown(): KeepAlert | undefined {
  const a = autoStop; autoStop = null;
  return a && document.visibilityState !== 'visible' ? a : undefined;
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
  opening = false;
  settingsSwap = false;
  fatalSeen = false;
  dropWake();
  dropKeep(keepAlertOnTeardown());
  syncGuard();
  notify();
}

async function openLive(sessionId: number, captureMode: CaptureMode, tok: string) {
  const ls = new LiveSession({ sessionId, captureMode, lockToken: tok, onEvent: (ev) => onLiveEvent(ls, ev), onChunk: () => onChunk(ls) });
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
  if (ev.type === 'warning' && ev.code === 'long_silence') {
    // 화면이 꺼진 채 10분 무음 — 주머니에서 시간만 닳는 기록. 보고 있는 화면은 그대로 둔다
    if (!keepActive || !state || document.visibilityState === 'visible') return;
    const sid = state.sessionId;
    autoStop = 'silence';
    teardown({ release: true });
    emitFor(sid, { type: 'recorder_needs_tap', gapSec: 0, reason: 'silence' });
    return;
  }
  emit(ev);
}

function onClosed(code?: number) {
  if (!state) return;
  const sid = state.sessionId;
  autoStop = 'lost';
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
  if (opening) {
    // 아직 열리는 중에 끊겼다 — 다시 잇지 않고 «시작 실패» 로 끝낸다(startRecorder 가 이 까닭을 던진다)
    openFailure = new Error('WebSocket closed while starting');
    teardown({ release: true });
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
  autoStop = null;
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
  if (document.visibilityState !== 'visible') { waitingVisible = true; dropKeep('lost'); return; }
  retryTimer = window.setTimeout(() => { void tryResume(); }, firstDelay ?? RETRY_DELAYS[attempts]);
}

async function tryResume() {
  retryTimer = null;
  if (!state || state.status !== 'reconnecting') return;
  if (document.visibilityState !== 'visible') { waitingVisible = true; dropKeep('lost'); return; }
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
  } catch (e) {
    void releaseRecorderLock(sessionId, tok);
    if (!state || token !== tok) return;   // 그 사이 멈췄거나 새로 시작했다 — 새 것의 토큰을 지우지 않는다
    rememberLockToken(sessionId, null);
    token = null;
    // 소리 장치가 안 깨어났다(PCMStreamer 가 4초 기다린 뒤) = 사람이 눌러야 깨어난다 — 다시 해도 같으니 바로 [녹음 이어하기] 로
    //   (2026-12-24 안드로이드 앱 — 돌아온 뒤 «다시 잇는 중» 으로 24초를 흘려보내며 회의를 놓쳤다)
    const needsTap = e instanceof Error && e.message === 'audio_context_suspended';
    if (needsTap || attempts >= RETRY_DELAYS.length) giveUp(); else scheduleRetry();
    return;
  }
  const gapSec = Math.round((Date.now() - droppedAt) / 1000);
  state = { ...state, status: 'recording' };
  void holdBackground();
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

/** 녹음을 시작한다. 실패하면 던진다(409 = 다른 기기가 녹음 중 — err.status/err.lock · RecorderCancelledError = 여는 중에 멈춤).
 *  잠금·마이크는 정리된 상태로 끝난다. 여는 중에 같은 노트를 또 부르면 **같은 약속**을 돌려준다(잠금 요청·녹음은 하나). */
export function startRecorder(opts: StartOpts): Promise<void> {
  install();
  if (starting?.sessionId === opts.sessionId) return starting.promise;
  if (!starting && state?.sessionId === opts.sessionId && state.status === 'recording') return Promise.resolve();
  // 다른 노트를 녹음 중(또는 여는 중)이면 그것을 먼저 멈춘다(녹음은 한 번에 하나)
  stopRecorder();
  const seq = ++startSeq;
  // 여는 중에도 자동 새로고침을 막는다 (2026-12-28 Irene «버튼을 여러 번 눌러서 겨우 열렸어요») — 새 버전 직후 노트로 옮겨 가는 순간
  //   화면이 새로 열려 녹음이 죽고, 막 잡은 잠금이 12초 남아 다시 눌러도 거절됐다. 다 열리면 recordingActive 가 이어받는다.
  markOpening(true);
  const promise = openRecorder(opts, seq).finally(() => { if (seq === startSeq) { starting = null; markOpening(false); } });
  starting = { sessionId: opts.sessionId, promise };
  return promise;
}

async function openRecorder(opts: StartOpts, seq: number): Promise<void> {
  const tok = newToken();
  if (opts.takeover) {
    // 이 기기 마이크 권한을 먼저 — 못 얻으면 옮기지 않는다(상대 녹음은 그대로)
    if (opts.captureMode === 'microphone' && navigator.mediaDevices?.getUserMedia) {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach((t) => t.stop());
      if (seq !== startSeq) throw new RecorderCancelledError();
    }
    await takeoverRecorderLock(opts.sessionId, tok);
  } else {
    await acquireRecorderLock(opts.sessionId, tok);
  }
  if (seq !== startSeq) { void releaseRecorderLock(opts.sessionId, tok); throw new RecorderCancelledError(); }
  token = tok;
  rememberLockToken(opts.sessionId, tok);
  opening = true;
  openFailure = null;
  state = { sessionId: opts.sessionId, captureMode: opts.captureMode, tabId: opts.tabId, startedAt: Date.now(), status: 'recording' };
  fatalSeen = false;
  try {
    await openLive(opts.sessionId, opts.captureMode, tok);
    if (seq !== startSeq || token !== tok || !state) throw new RecorderCancelledError();
  } catch (e) {
    if (token === tok) teardown({ release: true });
    if (seq === startSeq && openFailure) throw openFailure;
    throw e;
  }
  opening = false;
  state = { ...state, startedAt: Date.now() };   // 실제로 열린 시각 — 화면이 «막 켜졌다» 를 이것으로 안다
  syncGuard();
  await holdBackground();   // 화면이 «꺼져도 이어져요» 를 말할지 이 결과로 정한다
  notify();
}

/** 사용자가 멈춤(또는 여는 중 취소) — 다시 잇지 않는다 */
export function stopRecorder() {
  startSeq += 1;
  starting = null;
  markOpening(false);
  if (!state && !live) return;
  teardown({ release: true });
}

/** 여는 중이면 취소한다 — 이미 녹음 중인 것은 건드리지 않는다 */
export function cancelRecorderStart(sessionId: number) {
  if (starting?.sessionId === sessionId) stopRecorder();
}
