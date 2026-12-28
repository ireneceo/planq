// hooks/useCueChat.ts — Cue 대화의 **동작 단일 원천** (#227).
//
// 왜 뽑았는가:
//   Q helper 드로어에만 있던 대화 로직을 채팅·메일 우측 패널에서도 써야 한다.
//   복사하면 반드시 갈라진다 — API 계약, 제안 툴 화이트리스트, 레이트리밋 문구가
//   표면마다 달라지는 순간 "저기선 되는데 여기선 안 되는" 상태가 된다
//   (memory: 베낀 컴포넌트는 반드시 갈라진다 — 껍데기를 뽑아라).
//
// 여기 있는 것: turns/input/submitting 상태 · submit · 답변 피드백 · 확인 카드 상태 · 딥링크
// 여기 없는 것(표면의 몫): 헤더·탭·FAB·단축키·백드롭·렌더
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../contexts/AuthContext';
import { onSocket } from '../services/socket';
import { mapApiError } from '../utils/apiError';
import type { CueProposal, CueActionResult } from '../components/Common/CueActionCard';
import type { CueThreadTasks } from '../components/Common/CueTaskStates';
import { isNativeApp } from '../services/native';

export interface CueTurn {
  q: string;
  a: string;
  loading?: boolean;
  error?: string;
  sources?: Array<{ slug: string; title: string }>;  // Q위키 RAG 근거 article
  logId?: number | null;                              // KNOWLEDGE_LOOP 축2 — 피드백 대상 로그
  feedback?: 'helpful' | 'not_helpful';               // 제출된 피드백 (재클릭 차단)
  correction?: 'active' | 'pending';                   // «틀렸어요» 로 보낸 바로잡음 — 반영됨 / 확인 기다림 (재제출 차단)
  /** #81 — Cue 실행 제안(확인 카드). 한 답에 최대 3장, 서로 독립 — 카드마다 상태·결과를 따로 든다(2026-10-12 Fable D2). */
  actions?: CueTurnAction[];
  /** 흘려 받는 중 서버가 «워크스페이스에서 찾는 중» 이라 알렸다(docs/CUE_STREAMING_DESIGN.md). 글이 흐르기 시작하면 글이 보인다. */
  phase?: 'searching';
  /** 이 질문에 붙인 파일(2026-12-07, docs/CUE_FILE_ATTACH_DESIGN.md) — 내 말 아래 칩 · 다음 턴 history 에 번호로 실린다(«아까 그 파일»). */
  files?: CueFileRef[];
  /** 서버에 저장된 턴 번호(대화 기록 · docs/CUE_HISTORY_SYNC_DESIGN.md). 없으면 화면에만 있는 턴(게스트·저장 실패). */
  id?: number;
  /** 서버가 저장하지 못했다고 알린 턴 — 그 아래 «이 답은 저장되지 못했어요» */
  saved?: boolean;
}
export interface CueFileRef { id: number; name: string }
export interface CueTurnAction {
  proposal: CueProposal;
  status: 'pending' | 'done' | 'dismissed';
  result?: CueActionResult;                           // 실행 결과 (딥링크용)
  /** 저장된 «안 누른 카드» 가 오래돼 실행할 수 없다(서버 판정 — 화면은 시계를 계산하지 않는다) */
  expired?: boolean;
  /** 이 카드로 만든 업무 번호 전부 — 서버가 적는다(일부만 추가된 묶음이면 지금까지 만든 것) */
  created_ids?: number[];
  /** 방금 받은 «화면 열기» — 받은 시각. 기록에서 불러온 턴에는 없다(저절로 열지 않는다) */
  autoAt?: number;
}

/** 대화 기록 옵션 — 없으면(게스트 등) 종전 동작(화면 메모리만). */
export interface CueHistoryOpt {
  kind: 'workspace' | 'help';
  surface?: 'drawer' | 'talk' | 'mail';
  subjectId?: number | null;
}
export interface CueThreadSummary { id: number; title: string; last_turn_at: string; turn_count: number }

interface ServerTurn {
  id: number; q: string; a: string; sources?: Array<{ slug: string; title: string }>;
  actions?: Array<{ proposal: CueProposal; status: 'pending' | 'done' | 'dismissed'; result?: CueActionResult; expired?: boolean; created_ids?: number[] }>;
  files?: CueFileRef[]; log_id?: number | null; feedback?: 'helpful' | 'not_helpful' | null; correction?: 'active' | 'pending' | null;
}
const fromServer = (t: ServerTurn): CueTurn => ({
  id: t.id, q: t.q, a: t.a, sources: t.sources || [], logId: t.log_id ?? null,
  feedback: t.feedback || undefined, correction: t.correction || undefined,
  actions: (t.actions || []).length ? (t.actions || []).map((c) => ({ proposal: c.proposal, status: c.status, result: c.result, expired: !!c.expired, created_ids: c.created_ids })) : undefined,
  files: (t.files || []).length ? t.files : undefined,
});
/** 이어 보기 기준 — 마지막 대화가 이 안이면 열 때 이어서, 넘으면 새 대화(D13) */
const CONTINUE_MS = 12 * 3600 * 1000;

/** 실행 결과 → 그 엔티티를 여는 경로. 서버가 준 주소(open_url)가 있으면 그것을 쓴다(카탈로그 결과의 url). */
export function cueActionDeepLink(r: CueActionResult): string {
  if (r.open_url) {
    try { const u = new URL(r.open_url, window.location.origin); return `${u.pathname}${u.search}`; } catch { /* 아래 표로 */ }
  }
  const id = r.entity_id;
  switch (r.entity_type) {
    case 'task': return `/tasks?task=${id}`;
    case 'event': return `/calendar?event=${id}`;
    case 'project': return `/projects/p/${id}`;
    case 'document': return `/docs?post=${id}`;
    case 'memo': return `/notes`;
    case 'knowledge': return `/info?doc=${id}`;
    case 'mail_draft': return `/mail?thread=${id}&reply=1`;
    case 'file': return `/files?file=${id}`;
    case 'folder': return '/files';
    default: return '/dashboard';
  }
}

/** /api/cue/help 성공 응답의 data — JSON 과 흘려 받은 done 이 같은 칸이다. */
interface CueHelpData {
  answer?: string;
  sources?: Array<{ slug: string; title: string }>;
  log_id?: number | null;
  proposed_action?: unknown;
  proposed_actions?: unknown[];
  /** 대화 기록 — 저장된 대화·턴 번호(새 대화면 제목) · 저장 실패면 saved:false */
  thread_id?: number;
  turn_id?: number;
  thread_title?: string;
  saved?: boolean;
}

/**
 * 흘려 받는 /api/cue/help 본문(SSE) 읽기 — 이벤트: status{kind} · delta{t} · reset · done{…} · error{message}.
 *   글은 한 프레임에 한 번만 화면에 넘긴다. done 없이 끝나면 오류다(조용히 빈 답으로 두지 않는다).
 */
async function readCueStream(body: ReadableStream<Uint8Array>, h: {
  onText: (a: string) => void; onSearching: () => void; onDone: (d: CueHelpData) => void; onError: (code: string) => void;
}) {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = ''; let text = ''; let raf = 0; let finished = false;
  const flushText = () => { raf = 0; h.onText(text); };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(flushText); };
  const cancelRaf = () => { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  const handle = (block: string) => {
    let ev = 'message'; let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) ev = line.slice(6).trim();
      else if (line.startsWith('data:')) data += line.slice(5).trim();
    }
    let j: Record<string, unknown> = {};
    try { j = data ? JSON.parse(data) : {}; } catch { return; }
    if (ev === 'delta') { text += String(j.t ?? ''); schedule(); }
    else if (ev === 'reset') { text = ''; cancelRaf(); h.onText(''); }
    else if (ev === 'status') { if (j.kind === 'searching') { text = ''; cancelRaf(); h.onSearching(); } }
    else if (ev === 'done') { finished = true; cancelRaf(); h.onDone(j as CueHelpData); }
    else if (ev === 'error') { finished = true; cancelRaf(); if (text) h.onText(text); h.onError(String(j.message || 'llm_error')); }
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 2); }
  }
  if (buf.trim()) handle(buf);
  if (!finished) { cancelRaf(); if (text) h.onText(text); h.onError('stream_interrupted'); }
}

interface Options {
  /** 게스트는 auth 없는 public 라우트 (마케팅 비용 — 워크스페이스 사용량 미차감) */
  isGuest: boolean;
  /** 'workspace'(Cue) | 'qhelper'(Q위키) — 서버가 답변 성격을 가른다 */
  mode: string;
  /** 지금 보고 있는 화면. Cue 가 "이 대화방/이 메일" 을 알아듣는 근거다. */
  location: { pathname: string; search?: string };
  /** 레이트리밋 등 서버 코드 → 사용자 문구 (표면의 i18n 을 그대로 쓴다) */
  translateError?: (code: string) => string | null;
  /** mapApiError 용 errors 네임스페이스 t */
  tErr: (k: string, d?: string) => string;
  /** 전송 직후 표면이 할 일 (입력창 높이 초기화 등) */
  onAfterSend?: () => void;
  /** 대화가 갱신될 때마다 호출 — 표면이 캐시에 담아 언마운트 후에도 살릴 수 있다 */
  onTurnsChange?: (turns: CueTurn[]) => void;
  /** 대화 기록 저장·불러오기(로그인 사용자). 없으면 화면 메모리만 — 종전 동작 */
  history?: CueHistoryOpt;
  /** 지금 창의 워크스페이스 — 다른 워크스페이스 기록 신호를 거르고, 바뀌면 기록을 다시 연다 */
  businessId?: number | null;
}

export function useCueChat(opts: Options) {
  const { isGuest, mode, location, translateError, tErr, onAfterSend, onTurnsChange, businessId } = opts;
  const history = isGuest ? undefined : opts.history;
  const hKind = history?.kind; const hSurface = history?.surface || 'drawer'; const hSubject = history?.subjectId ?? null;
  const histOn = !!hKind;   // 대화 기록을 켠 화면인가 — submit 안에서는 이것만 본다
  const [input, setInput] = useState('');
  const [turns, setTurnsRaw] = useState<CueTurn[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // 앞선 대화를 서버에 싣기 위한 최신 사본 — submit 클로저가 옛 turns 를 읽지 않게 ref 로 든다.
  const turnsRef = useRef<CueTurn[]>([]);
  // 이어 쓰는 대화 번호(드로어) — submit 클로저가 옛 값을 읽지 않게 ref
  const threadIdRef = useRef<number | null>(null);
  const pendingSignalRef = useRef(false);   // 흘려받는 중에 온 신호 — 끝난 뒤 처리(흐르는 글을 덮지 않는다)
  const refreshRef = useRef<(() => Promise<void>) | null>(null);   // 아래에서 만드는 refresh 를 카드 실행 뒤에 부른다
  // 피드백·바로잡음을 저장된 턴에 한 번 기록(실패 무해 — 화면은 이미 바뀌었다)
  const patchTurn = (id: number, body: Record<string, string>) => {
    apiFetch(`/api/cue/turns/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  };

  // 표면이 캐시할 수 있게 모든 갱신을 한 곳으로 모은다.
  const setTurns = useCallback((updater: CueTurn[] | ((prev: CueTurn[]) => CueTurn[])) => {
    setTurnsRaw((prev) => {
      const next = typeof updater === 'function' ? (updater as (p: CueTurn[]) => CueTurn[])(prev) : updater;
      turnsRef.current = next;
      onTurnsChange?.(next);
      return next;
    });
  }, [onTurnsChange]);

  /**
   * 질문을 보낸다.
   * @param qOverride 명시 질문. **입력창을 거치지 않고 바로 물을 때 반드시 이걸 쓴다.**
   *
   * ★ 왜 인자가 필요한가 (Fable 적발):
   *   `submit()` 은 클로저의 `input` 을 읽는데, 제출 직후 `setInput('')` 으로 비운다.
   *   그래서 "입력값을 setInput 으로 넣고 곧바로 submit()" 하는 호출부는 React 배칭 탓에
   *   **여전히 빈 문자열 클로저를 읽어 조용히 빠져나간다**(`if (!q) return`).
   *   실제로 검색창에서 [지우고 검색으로] 뒤 같은 검색어로 다시 누르면 아무 일도 안 일어났고,
   *   두 번 눌러야 발화했다 — 오류도 안 나서 "그냥 안 눌렸나" 로 보인다.
   *   setInput 재동기화로 때우지 않는다. 질문은 부르는 쪽이 알고 있으니 그대로 받는다.
   *
   * ★ 함정: `onClick={submit}` 처럼 **직접 넘기지 말 것** — 클릭 이벤트 객체가 qOverride 자리에
   *   들어간다. `onClick={() => submit()}` 로 감싼다. (타입이 잡아주지만 any 경유면 샌다.)
   */
  const submit = useCallback(async (qOverride?: string, extra?: { files?: CueFileRef[] }) => {
    const q = (qOverride ?? input).trim();
    if (!q || submitting) return;
    // 붙인 파일 — 번호만 보낸다. 읽기 권한·본문은 서버가 매 턴 다시 본다(services/cueFiles).
    const files = (extra?.files || []).filter((f) => Number.isInteger(f.id) && f.id > 0).slice(0, 5);
    setSubmitting(true);
    // 오류 글은 이 함수 하나로(흘려 받기·JSON 같은 해석) — 표면이 준 글은 그대로 쓴다(다시 옮기면 «처리 중 오류 (…)» 로 싸인다).
    //   한도(429)인데 모르는 말이면 «요청이 너무 많아요». 까닭 코드(ai_budget_blocked 등)는 errors.json 에 있다.
    const errorText = (codes: Array<string | undefined>, status?: number): string => {
      const known = codes.filter((c): c is string => !!c);
      for (const c of known) {
        const own = translateError?.(c); if (own) return own;
        const v = tErr(c, ''); if (v && v !== c) return v;
      }
      if (status === 429) return mapApiError('Too many requests', tErr as never);
      return mapApiError(known[known.length - 1] || `HTTP ${status || 500}`, tErr as never);
    };
    const failTurn = (error: string) => setTurns((prev) => prev.map((tn, i) => i === prev.length - 1 ? { ...tn, error, loading: false, phase: undefined } : tn));
    // ★ 앞선 대화(답이 온 턴만)를 같이 보낸다. 여태 질문 한 줄만 보내 Cue 가 매번 처음 듣는 사람처럼
    //   굴었다 — 자기가 단 "2) …" 를 사용자가 "2번" 이라 해도 못 알아들었다(2026-10-06 신고).
    // ★ 실행한 카드의 결과(무엇을 만들었고 #번호)도 싣는다 — «그 업무에 연결해» 를 다음 턴에 실제 id 로 알아듣게(Fable D3).
    // ★ 이름은 prior — 훅 옵션 `history`(대화 기록 켬)와 같은 이름이면 그것을 가려, 빈 배열도 참이라 «기록 켬» 이 늘 참이 됐다(Fable 2026-12-14 FAIL).
    const prior = turnsRef.current
      .filter((tn) => !tn.loading && !tn.error)
      .map((tn) => ({
        q: tn.q, a: tn.a,
        actions: (tn.actions || []).filter((x) => x.status === 'done' && x.result && !x.result.replayed).map((x) => ({
          tool: x.result!.tool, entity_type: x.result!.entity_type, entity_id: x.result!.entity_id,
          ...(x.result!.task_ids?.length ? { entity_ids: x.result!.task_ids } : {}),
          title: String(x.proposal.params?.title ?? x.proposal.params?.name ?? ''),
        })),
        ...(tn.files?.length ? { file_ids: tn.files.map((f) => f.id) } : {}),
      }))
      .filter((h) => h.a || h.actions.length)
      .slice(-4);
    // 화면 턴 수 제한 없음(대화 기록 — 불러온 턴은 다 보인다). 서버에 싣는 앞 대화만 위에서 최근 4턴.
    //   기록이 없는 화면(게스트)은 종전대로 최근 5턴만 든다.
    setTurns((prev) => [...(histOn ? prev : prev.slice(-4)), { q, a: '', loading: true, ...(files.length ? { files } : {}) }]);
    setInput('');
    onAfterSend?.();
    try {
      const url = isGuest ? '/api/cue/help-public' : '/api/cue/help';
      // app: 앱(iOS/Android)에서 물으면 서버가 요금·체험 안내를 빼고 답한다(App Store 3.1.3(f) · services/cuePrompts appSafe)
      const app = isNativeApp() ? 1 : undefined;
      const body = isGuest
        ? { question: q, app }
        : {
            question: q,
            mode,
            history: prior,
            app,
            can_open: 1,   // 이 화면은 «○○ 열어 줘» 의 여는 단추를 그릴 줄 안다(CueOpenCard)
            ...(files.length ? { file_ids: files.map((f) => f.id), file_meta: files.map((f) => ({ id: f.id, name: f.name })) } : {}),
            // 대화 기록 — 서버가 답을 끝낼 때 저장한다(D3). 패널은 그 대상 대화 하나.
            ...(histOn ? {
              history_on: 1,
              ...(hSurface === 'drawer' ? (threadIdRef.current ? { thread_id: threadIdRef.current } : {}) : { surface: hSurface, subject_id: hSubject }),
            } : {}),
            // ★ search 를 반드시 같이 보낸다. 서버는 path+search 를 이어 붙여
            //   `?conv=` `?thread=` `?project=` 를 읽는다 — 빼면 컨텍스트가 통째로 죽는다.
            page_context: { path: location.pathname, search: location.search || undefined },
          };
      const fetcher = isGuest ? fetch : apiFetch;
      const res = await fetcher(url, {
        method: 'POST',
        // 로그인 사용자는 답을 흘려 받는다 — 서버가 거절(400·409·422·429)하거나 옛 서버면 JSON 이 온다(아래에서 Content-Type 으로 가른다).
        headers: { 'Content-Type': 'application/json', ...(isGuest ? {} : { Accept: 'text/event-stream, application/json' }) },
        body: JSON.stringify(body),
      });
      if (!isGuest && res.ok && /text\/event-stream/i.test(res.headers.get('content-type') || '') && res.body) {
        await readCueStream(res.body, {
          // 조각은 한 프레임에 한 번 모아 그린다(초당 수십 조각 — setState 폭주 방지)
          onText: (a) => setTurns((prev) => prev.map((tn, i) => i === prev.length - 1 ? { ...tn, a, phase: a ? undefined : tn.phase } : tn)),
          onSearching: () => setTurns((prev) => prev.map((tn, i) => i === prev.length - 1 ? { ...tn, a: '', phase: 'searching' } : tn)),
          onDone: (data) => finishTurn(data),
          // 이미 흘린 글은 버리지 않는다 — 부분 글 + 오류 한 줄(Fable 2026-10-23)
          onError: (code) => failTurn(errorText([code])),
        });
        return;
      }
      const j = await res.json().catch(() => null);   // 앞단이 HTML(502 등)을 주면 null
      if (!res.ok || !j?.success) {
        failTurn(errorText([j?.code, j?.message], res.ok ? 502 : res.status));
        return;
      }
      finishTurn(j.data);
    } catch (e) {
      failTurn(mapApiError(e, tErr as never));
    } finally {
      setSubmitting(false);
    }

    // 답 한 건 마무리 — JSON 응답과 흘려 받은 done 이 **같은 함수**를 지난다(흘린 글은 여기서 정본 answer 로 덮인다).
    function finishTurn(data: CueHelpData) {
      const srcs = Array.isArray(data?.sources) ? data.sources : [];
      // 서버가 카탈로그로 검증·미리보기를 마친 제안만 온다(card 가 그 표시) — 화면이 도구 목록을 따로 들지 않는다
      //   proposed_actions(여러 장)가 정본, 없으면 옛 서버의 proposed_action 한 장.
      const raw: unknown[] = Array.isArray(data?.proposed_actions) ? data.proposed_actions : (data?.proposed_action ? [data.proposed_action] : []);
      const actions: CueTurnAction[] = raw
        .filter((pa): pa is CueProposal => !!pa && typeof pa === 'object' && !!(pa as CueProposal).tool && !!(pa as CueProposal).card)
        .map((proposal) => ({ proposal, status: 'pending' as const, ...(proposal.tool === 'open_screen' ? { autoAt: Date.now() } : {}) }));
      // 새 업무 목록은 앞 초안을 대신한다(서버가 앞 카드를 닫는다) — 받기가 끝나면 한 번 다시 읽어 맞춘다
      if (histOn && data?.turn_id && actions.some((x) => x.proposal.tool === 'task_batch')) pendingSignalRef.current = true;
      if (histOn && data?.thread_id && hSurface === 'drawer') { threadIdRef.current = data.thread_id; setThreadId(data.thread_id); }
      setTurns((prev) => prev.map((tn, i) => i === prev.length - 1
        ? {
            ...tn, a: data?.answer || '', loading: false, phase: undefined, sources: srcs, logId: data?.log_id ?? null,
            actions: actions.length ? actions : undefined,
            ...(data?.turn_id ? { id: data.turn_id } : {}),
            ...(histOn && data?.saved === false ? { saved: false } : {}),
          }
        : tn));
    }
  }, [input, submitting, location, isGuest, mode, translateError, tErr, onAfterSend, setTurns, histOn, hSurface, hSubject]);

  // KNOWLEDGE_LOOP 축2 — 답변 피드백 (낙관적 표시, 실패 무해)
  const sendAnswerFeedback = useCallback(async (turnIdx: number, feedback: 'helpful' | 'not_helpful') => {
    let target: CueTurn | undefined;
    setTurns((prev) => {
      target = prev[turnIdx];
      if (!target || target.logId == null || target.feedback) return prev;
      return prev.map((tn, i) => i === turnIdx ? { ...tn, feedback } : tn);
    });
    if (!target || target.logId == null || target.feedback) return;
    if (target.id) patchTurn(target.id, { feedback });
    try {
      const fetcher = isGuest ? fetch : apiFetch;
      await fetcher('/api/cue/help-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ log_id: target.logId, feedback }),
      });
    } catch { /* 피드백 실패는 조용히 무시 */ }
  }, [isGuest, setTurns]);

  // «틀렸어요» — 워크스페이스 답에 맞는 내용 한 줄을 보내 지식 카드로(2026-12-05 · 설계 §3 ⑤). 실패는 사유 키를 돌려 화면이 말한다.
  const sendCorrection = useCallback(async (turnIdx: number, correct: string, businessId: number): Promise<{ ok: boolean; message?: string }> => {
    const target = turnsRef.current[turnIdx];
    if (!target || target.correction || !correct.trim()) return { ok: false };
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/cue-knowledge/correction`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correct: correct.trim(), question: target.q, answer_excerpt: String(target.a || '').slice(0, 200) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) return { ok: false, message: j.message || 'failed' };
      const status: 'active' | 'pending' = j.data?.status === 'active' ? 'active' : 'pending';
      setTurns((prev) => prev.map((tn, i) => (i === turnIdx ? { ...tn, correction: status } : tn)));
      if (target.id) patchTurn(target.id, { correction: status });
      return { ok: true };
    } catch { return { ok: false, message: 'failed' }; }
  }, [setTurns]);

  const setAction = useCallback((turnIdx: number, cardIdx: number, patch: Partial<CueTurnAction>) => {
    setTurns((prev) => prev.map((tn, i) => i === turnIdx
      ? { ...tn, actions: (tn.actions || []).map((x, k) => k === cardIdx ? { ...x, ...patch } : x) }
      : tn));
  }, [setTurns]);
  const onActionExecuted = useCallback((turnIdx: number, cardIdx: number, r: CueActionResult) => {
    setAction(turnIdx, cardIdx, { status: 'done', result: r });
    // 저장된 카드의 «완료»·만든 번호는 서버가 이미 적었다 — 다시 읽어 그 자리를 «지금 상태» 로 바꾼다
    if (turnsRef.current[turnIdx]?.id && r.entity_type === 'task') void refreshRef.current?.();
  }, [setAction]);

  const onActionDismiss = useCallback((turnIdx: number, cardIdx: number) => {
    setAction(turnIdx, cardIdx, { status: 'dismissed' });
    const tn = turnsRef.current[turnIdx];
    if (tn?.id) apiFetch(`/api/cue/turns/${tn.id}/cards/${cardIdx}/dismiss`, { method: 'POST' }).catch(() => null);
  }, [setAction]);

  // ══ 대화 기록(docs/CUE_HISTORY_SYNC_DESIGN.md §2-1 · §3) ══════════════════════════════
  const [threadId, setThreadId] = useState<number | null>(null);
  // 이 대화에서 만든 업무의 지금 상태 — 서버가 읽을 때마다 권한을 다시 본 값
  const [tasks, setTasks] = useState<CueThreadTasks | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [recent, setRecent] = useState<CueThreadSummary[]>([]);
  const submittingRef = useRef(false);
  submittingRef.current = submitting;
  const bizRef = useRef(businessId ?? null);
  bizRef.current = businessId ?? null;

  const turnsUrl = (id: number, q: string) => `/api/cue/threads/${id}/turns${q}`;
  type TurnsResp = { thread: { id: number; kind: string; business_id: number | null }; turns: ServerTurn[]; has_more: boolean; tasks?: CueThreadTasks };
  const readJson = async <T,>(url: string): Promise<T | null> => {
    const r = await apiFetch(url);
    if (r.status === 404) return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.success) throw new Error(j.message || 'failed');
    return j.data as T;
  };

  const newThread = useCallback(() => {
    threadIdRef.current = null; setThreadId(null); setHasMore(false); setTasks(null);
    setTurns([]);
  }, [setTurns]);

  const loadRecent = useCallback(async (limit = 3): Promise<CueThreadSummary[]> => {
    if (!hKind || hSurface !== 'drawer') return [];
    try {
      const r = await apiFetch(`/api/cue/threads?kind=${hKind}&limit=${limit}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) throw new Error('failed');
      const rows = (j.data || []) as CueThreadSummary[];
      setRecent(rows.slice(0, 3)); setHistoryError(false);
      return rows;
    } catch { setHistoryError(true); return []; }
  }, [hKind, hSurface]);

  const openThread = useCallback(async (id: number) => {
    if (!hKind) return;
    setLoadingHistory(true);
    try {
      const d = await readJson<TurnsResp>(turnsUrl(id, '?limit=30'));
      // 다른 워크스페이스 대화면 그리지 않는다(워크스페이스 계약 4) — 새 대화로
      if (!d || (d.thread.kind === 'workspace' && Number(d.thread.business_id) !== Number(bizRef.current))) { newThread(); return; }
      threadIdRef.current = d.thread.id; setThreadId(d.thread.id); setHasMore(!!d.has_more); setTasks(d.tasks || null);
      setTurns(d.turns.map(fromServer)); setHistoryError(false);
    } catch { setHistoryError(true); }
    finally { setLoadingHistory(false); }
  }, [hKind, newThread, setTurns]);

  /** 패널: 그 대상의 대화(서버 정본으로 덮는다 · 캐시는 빨리 그리기용) */
  const subjectRef = useRef(hSubject);
  subjectRef.current = hSubject;
  const loadSubject = useCallback(async () => {
    if (!hKind || hSurface === 'drawer' || !hSubject) return;
    try {
      const d = await readJson<TurnsResp | null>(`/api/cue/threads/by-subject?surface=${hSurface}&subject_id=${hSubject}`);
      if (subjectRef.current !== hSubject) return;   // 그 사이 다른 대화방·메일로 옮겼다 — 늦게 온 답을 새 대상에 얹지 않는다
      if (submittingRef.current) { pendingSignalRef.current = true; return; }   // 받는 중이면 끝난 뒤 다시 읽는다
      if (!d) { if (!turnsRef.current.some((t) => !t.id)) setTurns([]); setHasMore(false); setTasks(null); return; }
      threadIdRef.current = d.thread.id; setThreadId(d.thread.id); setHasMore(!!d.has_more); setTasks(d.tasks || null);
      // 화면에만 있는 턴(오류·저장 실패)은 뒤에 남긴다
      const local = turnsRef.current.filter((t) => !t.id && !t.loading);
      setTurns([...d.turns.map(fromServer), ...local]);
    } catch { /* 패널은 조용히 — 캐시 본이 그대로 보인다 */ }
  }, [hKind, hSurface, hSubject, setTurns]);

  /** 열린 대화를 서버 최신으로 맞춘다 — 새 턴 붙이기 + 카드·피드백 상태 갱신(이미 올려 읽은 옛 턴은 둔다). */
  const refresh = useCallback(async () => {
    if (!hKind) return;
    if (submittingRef.current) { pendingSignalRef.current = true; return; }
    if (hSurface !== 'drawer') { await loadSubject(); return; }
    const id = threadIdRef.current;
    if (!id) return;
    try {
      const d = await readJson<TurnsResp>(turnsUrl(id, '?limit=50'));
      if (submittingRef.current || threadIdRef.current !== id) return;
      if (!d) { newThread(); return; }
      const fetched = d.turns.map(fromServer);
      const minId = fetched.length ? fetched[0].id! : Infinity;
      const older = turnsRef.current.filter((t) => t.id && t.id < minId);
      const local = turnsRef.current.filter((t) => !t.id && !t.loading);
      setTurns([...older, ...fetched, ...local]); setTasks(d.tasks || null);
    } catch { /* 다음 신호·복귀 때 다시 */ }
  }, [hKind, hSurface, loadSubject, newThread, setTurns]);

  refreshRef.current = refresh;

  // 만든 업무가 바뀌면(다른 사람이 완료 등) 상태를 다시 읽는다 — 업무가 있는 대화만, 한꺼번에 온 신호는 한 번으로
  const hasTasks = !!tasks;
  useEffect(() => {
    if (!hKind || !hasTasks) return undefined;
    let timer = 0;
    const bump = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { if (document.visibilityState === 'visible') void refreshRef.current?.(); }, 600); };
    const offs = [onSocket('task:updated', bump), onSocket('task:deleted', bump)];
    window.addEventListener('inbox:refresh', bump);
    return () => { window.clearTimeout(timer); offs.forEach((f) => f()); window.removeEventListener('inbox:refresh', bump); };
  }, [hKind, hasTasks]);

  const loadOlder = useCallback(async () => {
    const id = threadIdRef.current;
    const first = turnsRef.current.find((t) => t.id);
    if (!id || !first?.id || loadingHistory) return;
    setLoadingHistory(true);
    try {
      const d = await readJson<TurnsResp>(turnsUrl(id, `?limit=30&before=${first.id}`));
      if (!d || threadIdRef.current !== id) return;
      setHasMore(!!d.has_more);
      setTurns((prev) => [...d.turns.map(fromServer), ...prev]);
    } catch { setHistoryError(true); }
    finally { setLoadingHistory(false); }
  }, [loadingHistory, setTurns]);

  /** 드로어를 열 때(종류마다 처음 한 번) — 12시간 안의 마지막 대화를 잇거나 새 대화 + 최근 대화 3줄 */
  const startDrawer = useCallback(async () => {
    if (!hKind || hSurface !== 'drawer') return;
    const rows = await loadRecent(3);
    if (submittingRef.current || turnsRef.current.length) return;   // 그 사이 사용자가 이미 물었다
    const top = rows[0];
    if (top && Date.now() - new Date(top.last_turn_at).getTime() < CONTINUE_MS) await openThread(top.id);
  }, [hKind, hSurface, loadRecent, openThread]);

  // 흘려받기가 끝나면 그동안 온 신호를 처리한다
  useEffect(() => {
    if (!submitting && pendingSignalRef.current) { pendingSignalRef.current = false; refresh(); }
  }, [submitting, refresh]);

  // 패널: 대상이 바뀌면 그 대상 대화를 서버에서
  useEffect(() => { if (hKind && hSurface !== 'drawer' && hSubject) loadSubject(); }, [hKind, hSurface, hSubject, loadSubject]);

  // 기기 간 동기화 — user:N 신호(번호만) → 다시 읽기. 창 복귀·소켓 재연결 때도.
  useEffect(() => {
    if (!hKind) return undefined;
    const off = onSocket<{ kind: string; business_id: number | null; thread_id?: number; turn_id?: number; change: string; surface?: string; subject_id?: number | null }>('cue:history_changed', (ev) => {
      if (!ev || ev.kind !== hKind) return;
      if (hKind === 'workspace' && Number(ev.business_id) !== Number(bizRef.current)) return;
      if (ev.change === 'cleared') {
        if (hSurface === 'drawer' || ev.kind === 'workspace') { if (!submittingRef.current) { if (hSurface === 'drawer') newThread(); else setTurns([]); } }
        if (hSurface === 'drawer') loadRecent(3);
        return;
      }
      if (hSurface === 'drawer') {
        if (ev.change === 'turn' && ev.surface && ev.surface !== 'drawer') return;   // 패널 대화는 드로어와 섞지 않는다
        if (ev.change === 'turn' && ev.turn_id && turnsRef.current.some((t) => t.id === ev.turn_id)) return;   // 보낸 기기 자신
        if (ev.change === 'deleted' && ev.thread_id === threadIdRef.current && !submittingRef.current) newThread();
        else if (ev.thread_id && ev.thread_id === threadIdRef.current) refresh();
        loadRecent(3);
      } else {
        if (ev.change === 'turn' && (ev.surface !== hSurface || Number(ev.subject_id) !== Number(hSubject))) return;
        if (ev.change === 'turn' && ev.turn_id && turnsRef.current.some((t) => t.id === ev.turn_id)) return;
        if (ev.change !== 'turn' && ev.thread_id && ev.thread_id !== threadIdRef.current) return;
        refresh();
      }
    });
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    const onRe = () => refresh();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('socket:reconnected', onRe);
    return () => { off(); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('socket:reconnected', onRe); };
  }, [hKind, hSurface, hSubject, refresh, newThread, loadRecent, setTurns]);

  return {
    input, setInput, turns, setTurns, submitting,
    // ★ setSubmitting 을 내주는 이유: Q helper 드로어의 **문의·피드백 탭**이 같은 플래그로
    //   버튼을 잠근다. 별도 상태로 쪼개면 이번 추출이 "동작 무변경" 이 아니게 된다.
    //   새 표면(우측 패널)은 이걸 쓸 일이 없다.
    setSubmitting,
    submit, sendAnswerFeedback, sendCorrection, onActionExecuted, onActionDismiss,
    // 대화 기록
    tasks,
    threadId, hasMore, loadingHistory, historyError, recent,
    newThread, openThread, loadOlder, refresh, startDrawer, loadRecent,
  };
}
