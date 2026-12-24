// 노트 요약 상태·호출 한 벌 — 음성 노트(QNotePage)와 글 메모(MemoView)가 같이 쓴다. (2026-12-24)
//
// Irene: *"노트를 요약할 때 간략요약이랑 총정리 방식 둘 다 가능하게 할 수 있어? 그리고 ai로 요청해서 수정 가능하지?"*
// 설계 docs/QNOTE_SUMMARY_MODES_DESIGN.md · D88
//
// - 만들면 총정리와 간략요약이 함께 온다. 보는 쪽은 기기에(사람마다) 기억한다.
// - 고치기는 **보고 있는 쪽**. 쓰기는 summary_rev 로 견줘 늦은 쪽이 409 → 최신을 다시 읽는다.
// - 만드는 사이 다른 노트로 옮겨도 «만드는 중» 은 그 노트의 것이다(sid 로 가른다) — 결과도 그 노트에만 얹는다.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { scopedStorage } from '../../services/accounts';   // 사람(계정)마다 — 한 브라우저를 둘이 써도 섞이지 않게
import {
  generateSessionSummary, getSession, makeSummaryBrief, reviseSummary, undoSummary,
  type NoteSummaryMode, type QNoteSession, type SummaryState,
} from '../../services/qnote';

const MODE_KEY = 'qnote_summary_mode';
type Op = 'generate' | 'revise' | 'brief' | 'undo';
/** 방금 한 일의 결과 안내 — 다시 열면 사라진다(지난 일은 summary_last_change 가 말한다) */
interface Notice { sid: number; kind: 'done' | 'undone' | 'reloaded'; dropped?: number; unverified?: string[]; briefFailed?: boolean }

const ERR: Record<string, string> = {
  ai_unavailable: 'errUnavailable', ai_limit: 'errLimit', ai_empty: 'errEmpty', brief_guard: 'errBriefGuard',
  forbidden: 'errForbidden', nothing_to_undo: 'errNoUndo', instruction_required: 'editEmpty',
};

const toPatch = (d: SummaryState): Partial<QNoteSession> => ({
  summary_key_points: d.key_points, summary_full: d.full_summary, summary_brief: d.brief, summary_brief_stale: d.brief_stale,
  summary_rev: d.summary_rev, summarized_at: d.summarized_at, summary_can_undo: d.can_undo, summary_last_change: d.last_change,
});

export interface NoteSummaryApi {
  session: QNoteSession | null;
  isOwner: boolean;
  mode: NoteSummaryMode;
  setMode: (m: NoteSummaryMode) => void;
  /** 알약을 보일 것인가 — 총정리가 있고 (간략이 있거나 만들 수 있을 때) */
  canSwitch: boolean;
  busy: Op | null;
  error: string | null;
  notice: Notice | null;
  editOpen: boolean;
  setEditOpen: (v: boolean) => void;
  generate: () => void;
  revise: (text: string) => Promise<boolean>;
  makeBrief: () => void;
  undo: () => void;
}

export function useNoteSummary(opts: {
  session: QNoteSession | null;
  isOwner: boolean;
  getText: () => string;
  emptyTextMsg: string;
  onChange: (sid: number, patch: Partial<QNoteSession>) => void;
}): NoteSummaryApi {
  const { session, isOwner, getText, emptyTextMsg, onChange } = opts;
  const { t } = useTranslation('qnote');
  const [picked, setPicked] = useState<NoteSummaryMode>(() => {
    try { return scopedStorage.get(MODE_KEY) === 'brief' ? 'brief' : 'full'; } catch { return 'full'; }
  });
  const [running, setRunning] = useState<Record<number, Op>>({});
  const [err, setErr] = useState<{ sid: number; msg: string } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [editSid, setEditSid] = useState<number | null>(null);

  const sid = session?.id ?? null;
  const hasFull = !!session?.summary_full;
  const canSwitch = hasFull && (isOwner || !!session?.summary_brief);
  const mode: NoteSummaryMode = canSwitch ? picked : 'full';
  const busy = sid != null ? running[sid] ?? null : null;

  const setMode = useCallback((m: NoteSummaryMode) => {
    setPicked(m);
    try { scopedStorage.set(MODE_KEY, m); } catch { /* 저장 공간 없음 */ }
  }, []);

  const run = async (op: Op, call: (id: number, rev: number) => Promise<SummaryState>): Promise<boolean> => {
    if (!session || !isOwner || running[session.id]) return false;
    const id = session.id;
    setErr(null); setNotice(null);
    setRunning((m) => ({ ...m, [id]: op }));
    try {
      const d = await call(id, session.summary_rev ?? 0);
      onChange(id, toPatch(d));
      setNotice({
        sid: id, kind: op === 'undo' ? 'undone' : 'done',
        dropped: d.dropped_numbers, unverified: d.unverified_numbers, briefFailed: !!d.brief_error && !d.brief,
      });
      return true;
    } catch (e) {
      const code = (e as Error)?.message || '';
      if (code === 'summary_changed') {
        // 다른 기기·창이 먼저 바꿨다 — 덮어쓰지 않고 최신을 보여 준다
        try {
          const s = await getSession(id);
          onChange(id, {
            summary_key_points: s.summary_key_points, summary_full: s.summary_full, summary_brief: s.summary_brief,
            summary_brief_stale: s.summary_brief_stale, summary_rev: s.summary_rev, summarized_at: s.summarized_at,
            summary_can_undo: s.summary_can_undo, summary_last_change: s.summary_last_change,
          });
          setNotice({ sid: id, kind: 'reloaded' });
          return false;
        } catch { /* 다시 읽기도 실패 — 아래 일반 오류 */ }
      }
      setErr({ sid: id, msg: code === 'empty_transcript' ? emptyTextMsg : t(`noteSummary.${ERR[code] || 'errFailed'}`) as string });
      return false;
    } finally {
      setRunning((m) => { const n = { ...m }; delete n[id]; return n; });
    }
  };

  const fail = (msg: string) => { if (sid != null) setErr({ sid, msg }); };

  return {
    session, isOwner, mode, setMode, canSwitch, busy,
    error: err && err.sid === sid ? err.msg : null,
    notice: notice && notice.sid === sid ? notice : null,
    editOpen: sid != null && editSid === sid && hasFull && isOwner,
    setEditOpen: (v) => setEditSid(v ? sid : null),
    generate: () => {
      const text = getText().trim();
      if (!text) { fail(emptyTextMsg); return; }
      setEditSid(null);
      void run('generate', (id, rev) => generateSessionSummary(id, text, rev));
    },
    revise: async (input) => {
      const instruction = input.trim();
      if (!instruction) { fail(t('noteSummary.editEmpty', '어떻게 고칠지 적어 주세요.') as string); return false; }
      const target = mode;
      const text = target === 'full' ? getText().trim() : '';
      if (target === 'full' && !text) { fail(emptyTextMsg); return false; }
      return run('revise', (id, rev) => reviseSummary(id, target, instruction, text, rev));
    },
    makeBrief: () => { void run('brief', makeSummaryBrief); },
    undo: () => { void run('undo', undoSummary); },
  };
}
