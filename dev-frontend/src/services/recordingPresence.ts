// services/recordingPresence.ts — «이 브라우저의 어느 창이 녹음 중인가» (2026-12-11 · Irene «위에 녹음중 표시가 명확히 … 자꾸 까먹어» · «새창으로 열기»)
//
//   녹음 엔진(services/qnoteRecorder)은 창마다 하나다. 노트를 새 창(/note-popout/:id)으로 띄워 거기서 녹음하면
//   본 창은 그 사실을 모른다 — 그래서 본 창 우측 상단·좌측 메뉴에 «녹음 중» 을 그릴 수 없었다.
//   → 녹음하는 창이 BroadcastChannel 로 «나 녹음 중(노트·시작 시각·상태)» 을 알리고, 다른 창은 그것을 받아 그린다.
//
//   - 알림은 엔진 상태가 바뀔 때 + 녹음 중 5초마다(심박). 15초 동안 소식이 없으면 그 창은 끝난 것으로 본다(창이 죽은 경우).
//   - 창이 닫힐 때(pagehide) «끝남» 을 보낸다. 새로 뜬 창은 «누가 녹음 중?» 을 물어 바로 안다.
//   - 이것은 **표시용**이다. 잠금·녹음 판정은 여전히 서버(녹음 연결)가 한다 — 여기 값으로 녹음을 막거나 시작하지 않는다.
//   - BroadcastChannel 이 없는 환경(구형 앱 브라우저)에서는 조용히 이 창 것만 보인다.
import { useSyncExternalStore } from 'react';
import { getRecorderState, subscribeRecorder } from './qnoteRecorder';

export interface RemoteRecording {
  /** 알린 창 — window.name(팝아웃이면 pq-…) · 창 앞으로 가져올 때 쓴다 */
  winName: string;
  sessionId: number;
  startedAt: number;
  status: 'recording' | 'reconnecting';
  /** 알린 창이 노트 새 창인가 */
  popout: boolean;
}

type Msg =
  | { type: 'rec-state'; win: string; winName: string; popout: boolean; rec: { sessionId: number; startedAt: number; status: 'recording' | 'reconnecting' } | null }
  | { type: 'rec-hello'; win: string };

const CHANNEL = 'planq:recording';
const BEAT_MS = 5000;
const STALE_MS = 15000;

const myId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let ch: BroadcastChannel | null = null;
const remotes = new Map<string, RemoteRecording & { at: number }>();
let snapshot: RemoteRecording | null = null;
const watchers = new Set<() => void>();
let beat: number | null = null;

let installed = false;

function isNoteWindow(): boolean {
  try { return /^\/note-popout\/\d+/.test(window.location.pathname); } catch { return false; }
}

function recompute() {
  const now = Date.now();
  let best: (RemoteRecording & { at: number }) | null = null;
  for (const [k, v] of remotes) {
    if (now - v.at > STALE_MS) { remotes.delete(k); continue; }
    if (!best || v.startedAt < best.startedAt) best = v;
  }
  const next: RemoteRecording | null = best
    ? { winName: best.winName, sessionId: best.sessionId, startedAt: best.startedAt, status: best.status, popout: best.popout }
    : null;
  const same = (snapshot === null && next === null) || (!!snapshot && !!next
    && snapshot.winName === next.winName && snapshot.sessionId === next.sessionId
    && snapshot.startedAt === next.startedAt && snapshot.status === next.status);
  if (same) return;
  snapshot = next;
  for (const w of watchers) { try { w(); } catch { /* noop */ } }
}

function post(msg: Msg) { try { ch?.postMessage(msg); } catch { /* noop */ } }

function announce() {
  const st = getRecorderState();
  let winName = '';
  try { winName = window.name || ''; } catch { /* noop */ }
  post({
    type: 'rec-state', win: myId, winName, popout: isNoteWindow(),
    rec: st ? { sessionId: st.sessionId, startedAt: st.startedAt, status: st.status } : null,
  });
  if (st && beat == null) beat = window.setInterval(announce, BEAT_MS);
  if (!st && beat != null) { window.clearInterval(beat); beat = null; }
}

function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  try { ch = new BroadcastChannel(CHANNEL); } catch { ch = null; return; }
  ch.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (!m || (m as any).win === myId) return;
    if (m.type === 'rec-hello') { if (getRecorderState()) announce(); return; }
    if (m.type === 'rec-state') {
      if (m.rec) remotes.set(m.win, { winName: m.winName, popout: m.popout, ...m.rec, at: Date.now() });
      else remotes.delete(m.win);
      recompute();
    }
  };
  subscribeRecorder(announce);
  window.addEventListener('pagehide', () => {
    if (getRecorderState()) post({ type: 'rec-state', win: myId, winName: '', popout: false, rec: null });
  });
  window.setInterval(recompute, BEAT_MS);
  post({ type: 'rec-hello', win: myId });
  if (getRecorderState()) announce();
}

function subscribe(cb: () => void): () => void {
  install();
  watchers.add(cb);
  return () => { watchers.delete(cb); };
}
function getSnapshot(): RemoteRecording | null { return snapshot; }

/** 다른 창(같은 브라우저)에서 녹음 중인 것 — 없으면 null */
export function useRemoteRecording(): RemoteRecording | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** 표시를 그리지 않는 창(노트 새 창)도 자기 녹음을 알리려면 한 번 부른다 — 표시하는 창은 훅이 알아서 부른다 */
export function installRecordingPresence() { install(); }
