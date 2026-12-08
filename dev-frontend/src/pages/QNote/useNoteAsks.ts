// 노트에게 묻기 — 목록·보내기·삭제 (2026-12-08 · Fable DESIGN-READY).
// 기록은 서버 note_asks(생성자 본인만). 생성자가 아니면 아무 호출도 하지 않는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import i18next from 'i18next';
import { createNoteAsk, deleteNoteAsk, listNoteAsks, type NoteAsk } from '../../services/qnote';

export interface PendingAsk { key: number; question: string; error: string | null }

const uiLang = () => ((i18next.resolvedLanguage || i18next.language || 'ko').startsWith('ko') ? 'ko' : 'en');

export function useNoteAsks(sessionId: number | null, enabled: boolean) {
  const [asks, setAsks] = useState<NoteAsk[]>([]);
  const [pending, setPending] = useState<PendingAsk | null>(null);
  const keyRef = useRef(0);
  const sidRef = useRef(sessionId);
  sidRef.current = sessionId;

  useEffect(() => {
    setAsks([]);
    setPending(null);
    if (!enabled || sessionId == null) return;
    let alive = true;
    listNoteAsks(sessionId, uiLang())
      // 목록보다 신호로 받은 답이 먼저 왔을 수 있다 — 덮지 않고 합친다
      .then((rows) => { if (alive) setAsks((prev) => [...rows, ...prev.filter((p) => !rows.some((r) => r.id === p.id))].sort((a, b) => a.id - b.id)); })
      .catch(() => { /* 목록 실패는 빈 묶음 — 묻기는 그대로 된다 */ });
    return () => { alive = false; };
  }, [sessionId, enabled]);

  // 녹음 화면·끝난 노트 화면은 이 훅을 따로 띄운다 — 묻는 중에 녹음을 끝내면 앞 화면은 사라지고 답은 새 화면에 와야 한다.
  //   답이 오면 창 안 신호로 알리고, 같은 노트를 보는 쪽이 받아 넣는다(Fable 완료 검증 비차단 2).
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ sid: number; row: NoteAsk }>).detail;
      if (!d || d.sid !== sidRef.current) return;
      setAsks((prev) => (prev.some((a) => a.id === d.row.id) ? prev : [...prev, d.row]));
    };
    window.addEventListener('qnote:note-ask', on);
    return () => window.removeEventListener('qnote:note-ask', on);
  }, []);

  const run = useCallback(async (question: string, key: number) => {
    const sid = sidRef.current;
    if (sid == null) return;
    try {
      const row = await createNoteAsk(sid, question, uiLang());
      window.dispatchEvent(new CustomEvent('qnote:note-ask', { detail: { sid, row } }));
      if (sidRef.current !== sid) return;
      setAsks((prev) => (prev.some((a) => a.id === row.id) ? prev : [...prev, row]));
      setPending((p) => (p && p.key === key ? null : p));
    } catch (e) {
      if (sidRef.current !== sid) return;
      const code = e instanceof Error ? e.message : 'ai_unavailable';
      setPending((p) => (p && p.key === key ? { ...p, error: code } : p));
    }
  }, []);

  /** 한 번에 1건 — 이미 찾는 중이면 false(칸을 비우지 않는다) */
  const ask = useCallback((question: string): boolean => {
    if (!enabled || sidRef.current == null) return false;
    if (pending && !pending.error) return false;
    const key = ++keyRef.current;
    setPending({ key, question, error: null });
    void run(question, key);
    return true;
  }, [enabled, pending, run]);

  const retry = useCallback(() => {
    if (!pending) return;
    const key = ++keyRef.current;
    setPending({ key, question: pending.question, error: null });
    void run(pending.question, key);
  }, [pending, run]);

  const dismiss = useCallback(() => setPending(null), []);

  const remove = useCallback(async (askId: number) => {
    const sid = sidRef.current;
    if (sid == null) return;
    const before = asks;
    setAsks((prev) => prev.filter((a) => a.id !== askId));
    try { await deleteNoteAsk(sid, askId); }
    catch { if (sidRef.current === sid) setAsks(before); }
  }, [asks]);

  return { asks, pending, busy: !!pending && !pending.error, ask, retry, dismiss, remove };
}
