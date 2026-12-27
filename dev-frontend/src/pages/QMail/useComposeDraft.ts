// 새 메일 임시저장 — 여러 개 (2026-12-27 · docs/MAIL_MULTI_DRAFT_DESIGN.md §5·§7).
//
// 작성 폼 하나 = «세션» 하나. 세션은 자기 초안 이름(ref)을 들고 있다:
//   · 새 글은 화면이 만든 k-<uuid> 로 첫 저장을 하고, **응답을 받은 뒤로는 숫자 id 만** 쓴다.
//     id 로 하는 저장은 «있을 때만 고친다» 라, 보낸 뒤 늦게 도착한 저장이 초안을 되살리지 못한다.
//   · 저장은 한 줄로 선다(앞 저장이 끝나야 다음) — 보내기는 날아가는 저장까지 기다린 뒤 그 id 로 보낸다.
//   · 보낸 초안은 **서버가** 지운다. 화면은 지우라고 하지 않는다.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../contexts/AuthContext';
import { keepaliveJson } from '../../services/keepaliveFetch';
import { onFlushPendingSaves } from '../../services/pendingSaves';
import { loadServerDraft, type ServerDraft } from './draftLoad';

export interface ComposeForm {
  to_emails: string[]; cc_emails: string[]; bcc_emails: string[];
  subject: string; body_html: string; attachment_file_ids: number[]; account_id: number | null;
}
export interface ComposeDraftItem {
  id: number; to_emails: ServerDraft['to_emails']; subject: string | null; preview?: string; attachment_file_ids: number[] | null;
  created_via: string | null; updated_at: string; send_state: 'sending' | 'stuck' | null;
}
export type ComposeDraftStatus = 'idle' | 'saving' | 'saved' | 'error' | 'loadFailed' | 'gone' | 'openedGone' | 'sending' | 'tooMany';

interface Session {
  biz: number; ref: string; onServer: boolean; ready: boolean;
  closed: boolean;                         // 보내는 중·버림 — 더 저장하지 않는다
  gone: boolean;                           // 서버가 «이미 보냈거나 지운 초안» 이라고 했다
  saved: string | null;                    // 서버에 있는 것과 같은 폼 값 — 같으면 저장하지 않는다(열기만 해서 고쳐지지 않게)
  loaded: boolean;                         // 방금 불러왔다 — 다음 폼 값이 기준(saved)이 된다
  pending: ComposeForm | null; line: Promise<unknown>;
}

const textOf = (html: string) => {
  const d = new DOMParser().parseFromString(html || '', 'text/html');
  return (d.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160);
};
const isEmptyForm = (f: ComposeForm) => !f.to_emails.length && !f.cc_emails.length && !f.bcc_emails.length && !f.subject.trim()
  && !textOf(f.body_html) && !/<img/i.test(f.body_html) && !f.attachment_file_ids.length;
const newKey = () => {
  if (typeof crypto.randomUUID === 'function') return `k-${crypto.randomUUID()}`;
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `k-${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

interface Opts {
  businessId: number | null;
  /** 새 메일 폼이 열려 있는가(전달은 아니다 — 그건 이 브라우저의 로컬 초안) */
  active: boolean;
  form: ComposeForm;
  /** 화면이 심은 값뿐이다(«이 주소로 새 메일» 의 받는 사람만) — 저장할 글이 아니다 */
  untouched: boolean;
  /** 고른 초안을 읽었다 — late 면 그사이 사람이 쓴 글이 있을 수 있다 */
  onLoaded: (d: ServerDraft, late: boolean) => void;
}

export function useComposeDraft({ businessId, active, form, untouched, onLoaded }: Opts) {
  const [status, setStatus] = useState<ComposeDraftStatus>('idle');
  const [items, setItems] = useState<ComposeDraftItem[]>([]);
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [tick, setTick] = useState(0);     // 폼은 그대로인데 다시 저장해야 할 때
  const sess = useRef<Session | null>(null);
  const formRef = useRef(form); formRef.current = form;
  const untouchedRef = useRef(untouched); untouchedRef.current = untouched;
  const bizRef = useRef(businessId); bizRef.current = businessId;
  const loadedRef = useRef(onLoaded); loadedRef.current = onLoaded;

  // ── 목록 ──
  const refresh = useCallback(async () => {
    if (!businessId) return;
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/compose-drafts`);
      const j = await r.json();
      if (!r.ok || !j?.success) throw new Error(String(r.status));
      if (bizRef.current !== businessId) return;
      setItems(j.data || []); setListState('ready');
    } catch { setListState((s) => (s === 'ready' ? s : 'error')); }
  }, [businessId]);
  useEffect(() => { setItems([]); setListState('loading'); void refresh(); }, [refresh]);
  const patchItems = useCallback((s: Session, fn: (cur: ComposeDraftItem[]) => ComposeDraftItem[]) => {
    if (s.biz === bizRef.current) setItems(fn);   // 워크스페이스를 바꾼 뒤 늦게 온 응답이 다른 목록에 섞이지 않게
  }, []);

  // ── 저장 ──
  const url = (s: Session) => `/api/businesses/${s.biz}/compose-drafts/${s.ref}`;
  const save = useCallback((s: Session, body: ComposeForm): Promise<boolean> => {
    const mine = () => sess.current === s;
    const run = async (): Promise<boolean> => {
      if (mine()) setStatus('saving');
      s.saved = null;
      try {
        const r = await apiFetch(url(s), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json().catch(() => null);
        if (r.ok && j?.success) {
          s.onServer = true; s.ref = String(j.data.id);
          if (s.pending === body) s.pending = null;
          s.saved = JSON.stringify(body);
          const row: ComposeDraftItem = { ...j.data, preview: textOf(body.body_html) };
          patchItems(s, (cur) => (isEmptyForm(body) ? cur.filter((x) => x.id !== row.id) : [row, ...cur.filter((x) => x.id !== row.id)]));
          if (mine()) { setCurrentId(row.id); setStatus('saved'); }
          return true;
        }
        const code = String(j?.message || '');
        if (code === 'draft_gone') { s.ready = false; s.gone = true; }   // 이미 보냈거나 지운 초안 — 여기에 더 저장하지 않는다
        if (mine()) setStatus(code === 'draft_gone' ? 'gone' : code === 'draft_sending' ? 'sending' : code === 'too_many_drafts' ? 'tooMany' : 'error');
      } catch { if (mine()) setStatus('error'); }
      return false;
    };
    const p = s.line.then(run, run);
    s.line = p;
    return p;
  }, [patchItems]);
  /** 걸린 저장을 지금 보낸다 — 저장하지 못했을 때만 false */
  const flush = useCallback((keepalive = false): Promise<boolean> => {
    const s = sess.current;
    if (!s || s.closed || !s.pending) return Promise.resolve(true);
    const body = s.pending;
    s.pending = null;
    if (keepalive) { keepaliveJson(url(s), 'PUT', body); return Promise.resolve(true); }
    return save(s, body);
  }, [save]);

  const key = JSON.stringify(form);
  useEffect(() => {
    const s = sess.current;
    if (!active || !s || !s.ready || s.closed || s.biz !== businessId) return;
    const body = formRef.current;
    if (s.loaded) { s.loaded = false; s.saved = key; }
    if (key === s.saved || (untouched && !s.onServer)) { s.pending = null; return; }
    // 저장된 적 없는 빈 폼은 보낼 것이 없다. 저장된 적이 있으면 빈 값도 보낸다(지운 글이 돌아오지 않게)
    if (isEmptyForm(body) && !s.onServer) { s.pending = null; return; }
    s.pending = body;                       // 1.5초 안에 떠나면 flush 가 보낸다
    const id = setTimeout(() => { if (!s.closed && s.pending === body) void save(s, body); }, 1500);
    return () => clearTimeout(id);
  }, [active, key, tick, untouched, businessId, save]);

  // 로그아웃·워크스페이스 전환 · 창 닫기 · 메일 화면째 떠남
  useEffect(() => {
    const off = onFlushPendingSaves((waitUntil) => { if (sess.current?.pending) waitUntil(flush()); });
    const onHide = () => { void flush(true); };
    window.addEventListener('pagehide', onHide);
    return () => { off(); window.removeEventListener('pagehide', onHide); void flush(); };
  }, [flush]);

  // ── 폼 여닫기 ──
  const load = useCallback(async (s: Session, retried = false) => {
    const alive = () => sess.current === s && !s.closed;
    const res = await loadServerDraft(url(s), alive);
    if (!alive()) return;
    if (!res.ok && res.gone) {               // 링크의 초안이 이미 없다 — 빈 새 글로 두고 까닭을 말한다
      s.ref = newKey(); s.ready = true;
      setCurrentId(null); setStatus('openedGone'); void refresh();
      return;
    }
    if (!res.ok) { setStatus('loadFailed'); return; }   // 못 읽은 초안은 덮지 않는다 — 저장을 잠근 채 둔다
    const late = res.late || retried;
    if (res.draft) loadedRef.current(res.draft, late);
    s.onServer = true; s.ready = true; s.loaded = !late;   // 늦게 읽혔으면 그사이 쓴 글이 섞였다 — 저장한다
    setStatus('idle');
    setTick((n) => n + 1);
  }, [refresh]);
  /** 떠난다 — 걸린 글을 저장하거나, 다 지운 초안이면 서버에서도 지운다 */
  const leave = useCallback((): Promise<boolean> => {
    const s = sess.current;
    if (!s || s.closed) { sess.current = null; return Promise.resolve(true); }
    let done: Promise<boolean>;
    if (s.ready && s.onServer && isEmptyForm(formRef.current)) {
      s.pending = null;
      done = s.line.then(() => apiFetch(url(s), { method: 'DELETE' })).catch(() => null)
        .then(() => { patchItems(s, (cur) => cur.filter((x) => String(x.id) !== s.ref)); return true; });
    } else done = flush();
    sess.current = null; setCurrentId(null); setStatus('idle');
    return done;
  }, [flush, patchItems]);
  /** 연다 — id 없으면 빈 새 글, 있으면 그 초안 */
  const begin = useCallback((id: number | null) => {
    void leave();
    if (!businessId) return;
    const s: Session = { biz: businessId, ref: id ? String(id) : newKey(), onServer: false, ready: !id, closed: false, gone: false, saved: null, loaded: false, pending: null, line: Promise.resolve() };
    sess.current = s; setCurrentId(id); setStatus('idle');
    if (id) void load(s);
  }, [businessId, leave, load]);
  // 폼이 세션 없이 열려 있으면(워크스페이스를 아직 모를 때 열림) 새 글로 시작한다 — 저장 안 되는 폼을 두지 않는다
  useEffect(() => { if (active && businessId && !sess.current) begin(null); }, [active, businessId, begin]);
  const reload = useCallback(() => { const s = sess.current; if (s) void load(s, true); }, [load]);
  /** 지금 쓴 글을 지금 저장한다 — 저장됐거나 저장할 것이 없으면 true */
  const saveNow = useCallback(async (): Promise<boolean> => {
    const s = sess.current;
    if (!s) return true;
    const body = formRef.current;
    if (isEmptyForm(body) || (untouchedRef.current && !s.onServer) || (!s.loaded && JSON.stringify(body) === s.saved)) return true;
    if (!s.ready || s.closed) return false;
    s.pending = null;
    return save(s, body);
  }, [save]);

  // ── 보내기 ──
  /** 저장을 멈추고 날아가는 저장까지 기다린 뒤, 서버에 넘길 초안 이름. 불러오지 못한 초안이면 null — 보지 못한 글을 보냈다고 지우면 안 된다 */
  const beforeSend = useCallback(async (): Promise<string | null> => {
    const s = sess.current;
    if (!s) return null;
    s.closed = true; s.pending = null;
    await s.line;
    return s.ready || s.gone ? s.ref : null;
  }, []);
  /** 안 나갔다 — 다시 저장한다. gone 이면 이 글은 새 초안이 된다(다시 누르면 새 메일로 나간다) */
  const sendFailed = useCallback((gone: boolean) => {
    const s = sess.current;
    if (!s) return;
    s.closed = false;
    if (gone) { s.ref = newKey(); s.onServer = false; s.ready = true; s.gone = false; s.saved = null; setCurrentId(null); void refresh(); }
    setTick((n) => n + 1);
  }, [refresh]);
  const sent = useCallback(() => { sess.current = null; setCurrentId(null); setStatus('idle'); void refresh(); }, [refresh]);
  /** 이미 보냈거나 지운 초안 — 지금 쓴 글을 새 임시저장으로 잇는다 */
  const continueAsNew = useCallback(() => { setStatus('idle'); sendFailed(true); }, [sendFailed]);

  /** 하나 지우기 — 성공하면 true */
  const remove = useCallback(async (id: number): Promise<boolean> => {
    if (!businessId) return false;
    const s = sess.current;
    const own = s && s.ref === String(id) ? s : null;
    if (own) { own.closed = true; own.pending = null; await own.line; }
    const r = await apiFetch(`/api/businesses/${businessId}/compose-drafts/${id}`, { method: 'DELETE' }).catch(() => null);
    if (!r || !r.ok) { if (own) own.closed = false; void refresh(); return false; }
    setItems((cur) => cur.filter((x) => x.id !== id));
    return true;
  }, [businessId, refresh]);

  const current = useMemo(() => items.find((x) => x.id === currentId) || null, [items, currentId]);
  return { status, items, listState, currentId, current, refresh, begin, leave, reload, saveNow, beforeSend, sendFailed, sent, continueAsNew, remove };
}
