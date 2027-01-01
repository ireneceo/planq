// pages/QNote/useRecorderBinding.ts — 노트 화면 ↔ 녹음 엔진·다른 기기 (2026-12-08 Fable U2·U4)
//   정본 docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md · QNotePage(god-file)에서 줄을 늘리지 않으려고 훅으로 뺐다.
//
//   ① 엔진(services/qnoteRecorder)이 이 노트를 녹음 중이면 화면을 붙인다(사건 받기) — 폰에서 다른 메뉴에 갔다 와도 이어 그린다.
//   ② 다른 기기·탭이 이 노트를 녹음 중인지 4초마다 본다(보이는 동안만) → otherLock(어느 기기·언제부터).
//   ③ 다른 기기가 녹음 중이면 보는 연결(/ws/watch)을 열어 받아쓰기를 실시간으로 받는다 — 녹음이 끝나면 닫는다.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTabId } from '../../contexts/TabActiveContext';
import { getSession, buildWatchSocketUrl } from '../../services/qnote';
import { getDeviceKind } from '../../services/recorderDevice';
import type { RecorderLockInfo } from '../../services/qnote';
import type { LiveEvent } from '../../services/qnoteLive';
import {
  getRecorderState, isKeptInBackground, subscribeRecorder, setRecorderListener, recallLockToken, rememberLockToken,
} from '../../services/qnoteRecorder';

type Phase = 'empty' | 'prepared' | 'recording' | 'paused' | 'review';

interface Args {
  activeSessionId: number | null;
  phase: Phase;
  setPhase: (p: Phase) => void;
  reallyVisible: boolean;
  /** 녹음 엔진·보는 연결에서 온 사건을 화면이 그린다(QNotePage.handleLiveEvent) */
  onEvent: (ev: LiveEvent) => void;
}

export function useRecorderBinding({ activeSessionId, phase, setPhase, reallyVisible, onEvent }: Args) {
  const tabId = useTabId();
  const engine = useSyncExternalStore(subscribeRecorder, getRecorderState, getRecorderState);
  const isMine = !!engine && engine.sessionId === activeSessionId;
  // 어느 노트의 정보인지 같이 든다 — 노트가 바뀌면 «비우는 이펙트» 없이 저절로 안 보인다.
  //   (옛 방식은 openReview 가 세운 배너를 노트 전환 이펙트가 지웠다가 폴링이 다시 세워 0.2초 깜빡였다 — Fable 비차단 1)
  const [lockOf, setLockOf] = useState<{ sid: number | null; lock: RecorderLockInfo | null }>({ sid: null, lock: null });
  const sidRef = useRef(activeSessionId);
  sidRef.current = activeSessionId;
  const otherLock = lockOf.sid === activeSessionId ? lockOf.lock : null;
  const setOtherLock = useCallback((next: RecorderLockInfo | null | ((prev: RecorderLockInfo | null) => RecorderLockInfo | null), sid?: number) => {
    setLockOf((cur) => {
      const target = sid ?? sidRef.current;
      const prev = cur.sid === target ? cur.lock : null;
      return { sid: target, lock: typeof next === 'function' ? next(prev) : next };
    });
  }, []);
  const [watching, setWatching] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  // ① 엔진 사건 받기 — 이 노트를 녹음 중일 때
  useEffect(() => {
    if (activeSessionId == null) return;
    setRecorderListener(activeSessionId, (ev) => onEventRef.current(ev));
    return () => { setRecorderListener(null, null); };
  }, [activeSessionId]);

  // 엔진이 이 노트를 녹음 중이면 화면도 «녹음 중»(다시 붙었을 때) · 엔진이 놓았으면 내린다
  useEffect(() => {
    if (activeSessionId == null) return;
    if (isMine && (phase === 'paused' || phase === 'prepared')) setPhase('recording');
    else if (!isMine && phase === 'recording') setPhase('paused');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMine, activeSessionId, phase]);


  // ② 다른 기기·탭이 녹음 중인가 — 내가 녹음 중이 아니고 화면이 보일 때만
  useEffect(() => {
    if (activeSessionId == null) return;
    if (phase !== 'prepared' && phase !== 'paused') return;
    if (isMine || !reallyVisible) return;
    let cancelled = false;
    const check = async () => {
      try {
        const mineTok = recallLockToken(activeSessionId);
        const detail = await getSession(activeSessionId, mineTok);
        if (cancelled) return;
        const lock = detail.recorder_lock;
        if (!lock?.active) rememberLockToken(activeSessionId, null);
        // **남이 쥐고 있을 때만** 막는다. 내 옛 잠금(앱을 다시 연 직후)은 배너 없이 잊는다(12초 뒤 stale)
        setOtherLock(lock?.active && !lock?.mine ? lock : null, activeSessionId);
      } catch { /* noop */ }
    };
    check();
    const iv = window.setInterval(check, 4000);
    return () => { cancelled = true; window.clearInterval(iv); };
  }, [activeSessionId, phase, isMine, reallyVisible]);

  // ③ 보는 연결 — 다른 기기가 녹음하는 동안 받아쓰기를 실시간으로
  const watchOn = !!otherLock?.active && activeSessionId != null && !isMine && reallyVisible;
  useEffect(() => {
    if (!watchOn || activeSessionId == null) { setWatching(false); return; }
    let ws: WebSocket | null = null;
    let closed = false;
    try { ws = new WebSocket(buildWatchSocketUrl(activeSessionId)); } catch { return; }
    ws.onopen = () => { if (!closed) setWatching(true); };
    ws.onmessage = (m) => {
      if (typeof m.data !== 'string') return;
      let ev: LiveEvent;
      try { ev = JSON.parse(m.data) as LiveEvent; } catch { return; }
      if (ev.type === 'recorder_state') {
        if (!ev.recording) {
          // 녹음이 끝났다(멈춤·옮김) — 배너를 내리고 폴링이 다시 판단한다
          setOtherLock(null);
        } else {
          setOtherLock((prev) => (prev ? { ...prev, device_kind: (ev.device_kind as RecorderLockInfo['device_kind']) ?? prev.device_kind, platform: (ev.platform as RecorderLockInfo['platform']) ?? prev.platform, started_at: ev.started_at ?? prev.started_at } : prev));
        }
        return;
      }
      onEventRef.current(ev);
    };
    ws.onclose = () => { if (!closed) setWatching(false); };
    return () => {
      closed = true;
      setWatching(false);
      try { ws?.close(); } catch { /* noop */ }
    };
  }, [watchOn, activeSessionId]);

  return { tabId, engine, isMine, otherLock, setOtherLock, watching };
}

/** 엔진이 녹음을 멈추고 보낸 사건의 안내 한 줄 — 서버 거절 코드는 그 문구, 옮겨짐·눌러야 함·그 밖 끊김 */
export function recorderStopText(ev: LiveEvent, t: (k: string, o?: any) => unknown): string {
  if (ev.type === 'recorder_moved') return t('page.errors.recorderMoved', '다른 기기·창에서 기록을 이어받아 여기서는 멈췄어요.') as string;
  const codeKey: Record<number, string> = {
    4030: 'page.errors.quotaExceeded',
    4032: 'page.errors.creditExhausted',   // 우리 쪽 문제 — 결제를 권하지 않는다
    4031: 'page.errors.notMember',
    4029: 'page.errors.tooManyRecordings',
  };
  const code = (ev as { code?: number }).code;
  if (code && codeKey[code]) return t(codeKey[code]) as string;
  if (ev.type === 'recorder_needs_tap' && ev.reason === 'silence') return t('page.errors.recorderSilence', '10분 동안 소리가 없어 음성 기록을 멈췄어요. [기록 이어하기]를 누르면 이어서 기록해요.') as string;
  if (ev.type === 'recorder_needs_tap') {
    const min = Math.round(ev.gapSec / 60);
    return (min >= 1
      ? t('page.errors.recorderNeedsTapGap', { defaultValue: '음성 기록이 멈췄어요 — {{min}}분 동안 기록하지 못했어요. [기록 이어하기]를 눌러 주세요.', min })
      : t('page.errors.connectionClosed', '연결이 끊겨 음성 기록이 멈췄어요. [기록 이어하기]를 누르면 이어서 기록해요.')) as string;
  }
  return t('page.errors.connectionClosed', '연결이 끊겨 음성 기록이 멈췄어요. [기록 이어하기]를 누르면 이어서 기록해요.') as string;
}

/** 폰·태블릿에서 처음 녹음할 때 한 번 — 새 앱이면 «화면을 꺼도 이어져요», 아니면 «화면을 끄거나 앱을 내리면 멈춰요» */
export function phoneTipText(t: (k: string, o?: any) => unknown): string | null {
  const kept = isKeptInBackground();
  if (!shouldShowOnce(kept ? 'planq_qnote_keep_tip' : 'planq_qnote_phone_tip')) return null;
  return (kept
    ? t('page.errors.keepTip', '화면을 끄거나 다른 앱으로 가도 음성 기록이 이어져요. 앱을 종료하면 멈춰요.')
    : t('page.errors.phoneTip', '화면을 끄거나 앱을 내리면 음성 기록이 멈춰요. 기록하는 동안 화면을 켜 둘게요.')) as string;
}

function shouldShowOnce(key: string): boolean {
  const k = getDeviceKind();
  if (k !== 'phone' && k !== 'tablet') return false;
  try {
    if (localStorage.getItem(key)) return false;   // storage-ok: 기기 단위 안내 1회·잠금 토큰 — 사람 뜻 아님
    localStorage.setItem(key, '1');   // storage-ok: 기기 단위 안내 1회·잠금 토큰 — 사람 뜻 아님
  } catch { /* 저장 못 하면 매번 보인다 — 해롭지 않다 */ }
  return true;
}
