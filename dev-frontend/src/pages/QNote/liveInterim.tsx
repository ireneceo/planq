// 녹음 중 «말하는 중» 글자(Deepgram 중간 결과) — 페이지 상태가 아니라 작은 저장소에 둔다.
//
// 2026-12-08 Irene «녹음하면서 노트에 입력하다가 자꾸 멈춰» — 중간 결과는 초당 여러 번 온다.
//   옛 코드는 그 값을 QNotePage 최상위 state 로 들고 있어서 **올 때마다 5천 줄 화면 전체(모든 발화·답 카드)를 다시 그렸다.**
//   그동안 메인 스레드가 막혀 입력칸 타자·한글 조합이 끊겼다(회의가 길수록 심해짐).
//   → 값은 이 저장소에 쓰고, 그 값을 그리는 줄(LiveTypingLine) 하나만 구독한다. 페이지 전체 렌더는 문장 확정(finalized) 때만.
import React, { useEffect, useSyncExternalStore } from 'react';

export interface InterimTranslation {
  ch: number;
  text: string;
}

export interface InterimStore {
  /** is_final 청크 누적(확정된 중간 문장) */
  appendConfirmed: (text: string) => void;
  /** 말하는 중 임시 번역(서버 interim_translation) — 확정 글자가 없을 때 온 것은 버린다 */
  setTranslation: (ch: number, text: string) => void;
  getTranslation: () => InterimTranslation | null;
  /** 확정 글자가 있는가(임시 번역을 받을지 판단) */
  hasConfirmed: () => boolean;
  /** volatile partial — 덮어쓰기 */
  setVolatile: (text: string) => void;
  clear: () => void;
  get: () => string;
  subscribe: (fn: () => void) => () => void;
}

export function createInterimStore(): InterimStore {
  let confirmed = '';
  let volatile = '';
  let snapshot = '';
  // 임시 번역 — useSyncExternalStore 스냅샷이라 바뀔 때만 새 객체(안정 참조)
  let translation: InterimTranslation | null = null;
  const subs = new Set<() => void>();
  const notify = () => subs.forEach((fn) => fn());
  const emit = () => {
    const next = [confirmed, volatile].filter(Boolean).join(' ').trim();
    if (next === snapshot) return;
    snapshot = next;
    notify();
  };
  return {
    appendConfirmed: (text) => { confirmed = confirmed ? `${confirmed} ${text}` : text; volatile = ''; emit(); },
    setVolatile: (text) => { volatile = text; emit(); },
    setTranslation: (ch, text) => {
      if (!confirmed) return;
      if (translation && translation.ch === ch && translation.text === text) return;
      translation = text ? { ch, text } : null;
      notify();
    },
    getTranslation: () => translation,
    hasConfirmed: () => !!confirmed,
    clear: () => {
      const had = translation != null;
      confirmed = ''; volatile = ''; translation = null;
      emit();
      if (had) notify();
    },
    get: () => snapshot,
    subscribe: (fn) => { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}

interface LiveTypingLineProps {
  store: InterimStore;
  /** 말하는 중 글자가 있을 때(translation = 임시 번역, 없으면 null) */
  renderLive: (text: string, translation: string | null) => React.ReactNode;
  /** 아직 말이 없을 때(«듣는 중») */
  renderIdle: () => React.ReactNode;
  /** 글자가 바뀌었을 때(자동 아래 붙이기 — 부르는 쪽이 sticky 여부를 판단) */
  onChange?: () => void;
}

/** 중간 결과만 구독해 그 줄만 다시 그린다. */
export const LiveTypingLine = React.memo(function LiveTypingLine({ store, renderLive, renderIdle, onChange }: LiveTypingLineProps) {
  const text = useSyncExternalStore(store.subscribe, store.get, store.get);
  const tr = useSyncExternalStore(store.subscribe, store.getTranslation, store.getTranslation);
  useEffect(() => { onChange?.(); }, [text, tr, onChange]);
  return <>{text ? renderLive(text, tr?.text ?? null) : renderIdle()}</>;
});
