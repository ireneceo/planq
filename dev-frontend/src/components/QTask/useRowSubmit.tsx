// 목록 행 «확인 요청 보내기» 한 벌 — 팝아웃·메인 표·폰 행이 같이 쓴다.
//   ★ 2026-12-22 (Irene «이걸 누르면 그냥 완료했다는 표시야 … 그냥 바로 보내집니다도 알고, 멘트 남기고 싶은 사람만 액션 더»
//     · DECISIONS D74 — D63 의 «작은 확인창» 을 바꿈): **누르면 바로 보낸다.** 보낸 뒤 아래 한 줄이 «보냈습니다» 를 알리고,
//     남길 말이 있는 사람만 그 줄의 [남길 말 쓰기] 로 업무를 열어 댓글을 쓴다. 잘못 눌렀으면 상세 [확인 요청 취소].
//   ★ 고객이 컨펌자면 확인창(받는 사람·주소)을 거친다 — 밖으로 나가는 알림은 확인을 받는다(CLAUDE.md «외부 발송» · D4).
//     목록의 컨펌자 값은 낡을 수 있어 **보내기 직전 서버에서 다시 읽어** 가른다. 이미 확인 중이면 보내지 않는다(받은 승인이 초기화된다).
//   ★ 같은 업무의 상세가 열려 있으면 상세가 보낸다 — 편집기에 아직 저장 안 된 결과물을 같이 싣는 문(submitReviewWithNote)이다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { SyncBar, SyncApplyBtn } from '../Common/syncBarShell';
import SubmitReviewDialog from './SubmitReviewDialog';
import { SUBMIT_FROM } from './popoutQuickAction';
import { rowSubmitErrText } from './rowSubmitError';

/** 상세(TaskDetailDrawer)가 듣는 신호 — 그 업무가 열려 있으면 상세가 보낸다. */
export const TASK_SUBMIT_OPEN_EVENT = 'pq:task-submit-open';

interface Target { id: number; title?: string; resubmit: boolean }
type Note = { kind: 'sending' } | { kind: 'sent'; taskId: number } | { kind: 'error'; text: string };

/** 상세가 열리면 댓글 칸으로 데려간다 — [남길 말 쓰기] 를 누른 사람이 긴 상세를 다시 훑지 않게. */
function focusCommentWhenOpen(tries = 25) {
  const el = [...document.querySelectorAll<HTMLTextAreaElement>('[data-testid="task-comment-input"]')]
    .find((x) => x.getBoundingClientRect().height > 0);
  if (el) { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); return; }
  if (tries > 0) window.setTimeout(() => focusCommentWhenOpen(tries - 1), 200);
}

export function useRowSubmit(opts: {
  openDetailId: number | null;
  /** 보낸 뒤 목록 다시 읽기 */
  onSent: (taskId: number) => void | Promise<void>;
  /** «남길 말 쓰기» — 그 업무 상세를 연다 */
  onOpen: (taskId: number) => void;
}) {
  const { openDetailId } = opts;
  const { t } = useTranslation('qtask');
  const [target, setTarget] = useState<Target | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const busyRef = useRef<Set<number>>(new Set());
  const optsRef = useRef(opts);
  useEffect(() => { optsRef.current = opts; });

  // 보냈다는 줄은 잠깐, 못 보냈다는 줄은 조금 더 — 둘 다 × 로 닫는다
  useEffect(() => {
    if (!note || note.kind === 'sending') return;
    const id = window.setTimeout(() => setNote(null), note.kind === 'sent' ? 6000 : 10000);
    return () => window.clearTimeout(id);
  }, [note]);

  const sendNow = useCallback(async (id: number, title?: string, resubmit = false) => {
    if (busyRef.current.has(id)) return;   // 같은 업무 연타
    busyRef.current.add(id);
    setNote({ kind: 'sending' });
    try {
      const wr = await apiFetch(`/api/tasks/${id}/workflow`);
      const wf = await wr.json().catch(() => ({}));
      if (!wr.ok) { setNote({ kind: 'error', text: rowSubmitErrText(t, wf?.message) }); return; }
      const reviewers = (wf?.data?.reviewers || []) as Array<{ is_client?: boolean }>;
      const status = wf?.data?.task?.status as string | undefined;
      if (status && !SUBMIT_FROM.includes(status)) {   // 다른 창에서 이미 보냈거나 끝난 업무 — 목록만 맞춘다
        setNote(null);
        await optsRef.current.onSent(id);
        return;
      }
      if (reviewers.length === 0 || reviewers.some((r) => r.is_client)) {
        setNote(null);
        setTarget({ id, title, resubmit });
        return;
      }
      const r = await apiFetch(`/api/tasks/${id}/submit-review`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        setNote({ kind: 'error', text: rowSubmitErrText(t, j?.message) });
        return;
      }
      setNote({ kind: 'sent', taskId: id });
      try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
      await optsRef.current.onSent(id);
    } catch {
      setNote({ kind: 'error', text: t('popout.act.errNetwork', '연결에 실패했습니다') });
    } finally { busyRef.current.delete(id); }
  }, [t]);

  const requestSubmit = useCallback((id: number, title?: string, status?: string) => {
    if (openDetailId === id) {
      try { window.dispatchEvent(new CustomEvent(TASK_SUBMIT_OPEN_EVENT, { detail: { taskId: id } })); } catch { /* noop */ }
      return;
    }
    void sendNow(id, title, status === 'revision_requested');
  }, [openDetailId, sendNow]);

  const dialog = (
    <>
      <SubmitReviewDialog
        key={target?.id ?? 0}
        taskId={target?.id ?? null}
        taskTitle={target?.title}
        resubmit={!!target?.resubmit}
        onClose={() => setTarget(null)}
        onSent={(id) => { setNote({ kind: 'sent', taskId: id }); void optsRef.current.onSent(id); }}
      />
      {note && (
        <Bar role={note.kind === 'error' ? 'alert' : 'status'} data-testid="task-row-submit-note-bar" data-kind={note.kind}>
          <Text>{note.kind === 'sending' ? t('rowSubmit.sending', '확인 요청을 보내는 중…')
            : note.kind === 'sent' ? t('rowSubmit.sent', '확인 요청을 보냈습니다')
              : t('rowSubmit.failed', { reason: note.text, defaultValue: '확인 요청을 보내지 못했습니다 — {{reason}}' })}</Text>
          {note.kind === 'sent' && openDetailId !== note.taskId && (
            <SyncApplyBtn type="button" data-testid="task-row-submit-write"
              onClick={() => { const id = note.taskId; setNote(null); optsRef.current.onOpen(id); window.setTimeout(focusCommentWhenOpen, 300); }}>
              {t('rowSubmit.writeNote', '남길 말 쓰기')}
            </SyncApplyBtn>
          )}
          {note.kind !== 'sending' && (
            <Close type="button" onClick={() => setNote(null)} aria-label={t('rowSubmit.dismiss', '닫기') as string}>×</Close>
          )}
        </Bar>
      )}
    </>
  );
  return { requestSubmit, submitDialog: dialog };
}

const Bar = styled(SyncBar)`
  top: auto; bottom: calc(16px + var(--pq-safe-bottom, 0px));
  width: max-content;
`;
const Text = styled.div`min-width: 0; line-height: 1.4; padding: 6px 6px 6px 0;`;
const Close = styled.button`
  flex-shrink: 0; width: 36px; height: 36px; border-radius: 8px;
  border: none; background: transparent; color: #CBD5E1;
  font-size: 1.125rem; line-height: 1; cursor: pointer;
  &:hover { background: rgba(255, 255, 255, 0.10); color: #FFFFFF; }
  &:focus-visible { outline: 2px solid #99F6E4; outline-offset: 2px; }
`;
