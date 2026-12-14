// 미팅 준비 메모 — 목록·추가·고치기·체크·지우기·점검 (2026-12-14 · docs/QNOTE_MEETING_PREP_DESIGN.md)
//   생성자가 아니면 아무 호출도 하지 않는다(서버도 403). 다른 기기와는 15초 간격 + 화면 복귀 때 다시 읽는다(실시간 소켓은 2단계).
//   같은 창 안의 두 화면(녹음 화면·폰 «다음 물어볼 것» 줄·패널)은 창 안 신호로 맞춘다.
import { useCallback, useEffect, useRef, useState } from 'react';
import i18next from 'i18next';
import {
  addPrep, deletePrep, listPrep, runPrepCheck, updatePrep,
  type PrepAiStatus, type PrepItem, type PrepKind, type PrepList,
} from '../../services/qnotePrep';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

const uiLang = () => ((i18next.resolvedLanguage || i18next.language || 'ko').startsWith('ko') ? 'ko' : 'en');
const EMPTY: PrepList = { items: [], asks_total: 0, asks_checked: 0 };
const POLL_MS = 15_000;
const SIGNAL = 'qnote:prep-changed';

function recount(items: PrepItem[]): PrepList {
  const asks = items.filter((i) => i.kind === 'ask');
  return { items, asks_total: asks.length, asks_checked: asks.filter((a) => a.checked).length };
}
const bySort = (a: PrepItem, b: PrepItem) => (a.sort - b.sort) || (a.id - b.id);

export function usePrepNotes(sessionId: number | null, enabled: boolean) {
  const [list, setList] = useState<PrepList>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const sidRef = useRef(sessionId);
  sidRef.current = sessionId;

  const reload = useCallback(async () => {
    const sid = sidRef.current;
    if (!enabled || sid == null) return;
    try {
      const data = await listPrep(sid, uiLang());
      if (sidRef.current === sid) { setList(data); setLoaded(true); }
    } catch { /* 읽기 실패는 지금 보이는 것을 그대로 둔다 */ }
  }, [enabled]);

  useEffect(() => {
    setList(EMPTY); setLoaded(false); setError(null);
    if (!enabled || sessionId == null) return;
    void reload();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [sessionId, enabled, reload]);

  useVisibilityRefresh(() => { void reload(); });

  // 같은 창의 다른 화면이 바꿨다 — 다시 읽는다
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ sid: number; src: unknown }>).detail;
      if (d && d.sid === sidRef.current && d.src !== srcRef.current) void reload();
    };
    window.addEventListener(SIGNAL, on);
    return () => window.removeEventListener(SIGNAL, on);
  }, [reload]);
  const srcRef = useRef({});
  const signal = (sid: number) => window.dispatchEvent(new CustomEvent(SIGNAL, { detail: { sid, src: srcRef.current } }));

  const apply = (row: PrepItem) => setList((prev) => recount(
    (prev.items.some((x) => x.id === row.id) ? prev.items.map((x) => (x.id === row.id ? row : x)) : [...prev.items, row]).sort(bySort),
  ));

  const add = useCallback(async (kind: PrepKind, text: string, atSeconds?: number | null): Promise<boolean> => {
    const sid = sidRef.current;
    if (sid == null) return false;
    setError(null);
    try {
      const row = await addPrep(sid, kind, text, atSeconds);
      if (sidRef.current === sid) apply(row);
      signal(sid);
      return true;
    } catch (e) {
      setError((e as { code?: string }).code || 'failed');
      return false;
    }
  }, []);

  const update = useCallback(async (id: number, patch: { text?: string; kind?: PrepKind; checked?: boolean; sort?: number; ai_status?: PrepAiStatus | '' }) => {
    const sid = sidRef.current;
    if (sid == null) return false;
    setError(null);
    // 체크는 바로 보이게(실패하면 되돌린다)
    const before = list;
    if (patch.checked !== undefined) {
      setList((prev) => recount(prev.items.map((x) => (x.id === id ? { ...x, checked: !!patch.checked } : x))));
    }
    try {
      const row = await updatePrep(sid, id, patch, uiLang());
      if (sidRef.current === sid) apply(row);
      signal(sid);
      return true;
    } catch (e) {
      if (sidRef.current === sid) setList(before);
      setError((e as { code?: string }).code || 'failed');
      return false;
    }
  }, [list]);

  const remove = useCallback(async (id: number) => {
    const sid = sidRef.current;
    if (sid == null) return;
    const before = list;
    setList((prev) => recount(prev.items.filter((x) => x.id !== id)));
    try { await deletePrep(sid, id); signal(sid); } catch (e) {
      if (sidRef.current === sid) setList(before);
      setError((e as { code?: string }).code || 'failed');
    }
  }, [list]);

  /** 위·아래로 한 칸 — 이웃과의 사이값으로 옮긴다 */
  const move = useCallback(async (id: number, dir: -1 | 1) => {
    const items = list.items;
    const i = items.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= items.length) return;
    const k = j + dir;
    const a = items[j].sort;
    const b = k >= 0 && k < items.length ? items[k].sort : a + dir * 2;
    await update(id, { sort: (a + b) / 2 });
  }, [list, update]);

  const check = useCallback(async (): Promise<string | null> => {
    const sid = sidRef.current;
    if (sid == null) return 'failed';
    setChecking(true);
    try {
      const data = await runPrepCheck(sid, uiLang());
      if (sidRef.current === sid) setList(data);
      signal(sid);
      return null;
    } catch (e) {
      return (e as { code?: string }).code || 'failed';
    } finally {
      setChecking(false);
    }
  }, []);

  return { list, loaded, error, setError, checking, add, update, remove, move, check, reload };
}

export type PrepNotesApi = ReturnType<typeof usePrepNotes>;
