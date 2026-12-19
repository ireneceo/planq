// 목록 행 «확인 요청 보내기» 한 벌 — 팝아웃·메인 표·폰 행이 같이 쓴다(2026-12-19 · docs/TASK_ROW_QUICK_REVIEW_DESIGN.md §2).
//   ★ 같은 업무의 상세가 지금 열려 있으면 작은 창을 띄우지 않고 상세의 확인요청 칸을 연다 —
//     상세 편집기에 아직 저장 안 된 결과물이 있을 수 있어, 그 글을 같이 보내는 문(상세 submitReviewWithNote)으로 보낸다.
import { useCallback, useState } from 'react';
import SubmitReviewDialog from './SubmitReviewDialog';

/** 상세(TaskDetailDrawer)가 듣는 신호 — 그 업무가 열려 있으면 확인요청 칸을 펼친다. */
export const TASK_SUBMIT_OPEN_EVENT = 'pq:task-submit-open';

interface Target { id: number; title?: string; resubmit: boolean }

export function useRowSubmit(opts: { openDetailId: number | null; onSent: (taskId: number) => void }) {
  const { openDetailId, onSent } = opts;
  const [target, setTarget] = useState<Target | null>(null);

  const requestSubmit = useCallback((id: number, title?: string, status?: string) => {
    if (openDetailId === id) {
      try { window.dispatchEvent(new CustomEvent(TASK_SUBMIT_OPEN_EVENT, { detail: { taskId: id } })); } catch { /* noop */ }
      return;
    }
    setTarget({ id, title, resubmit: status === 'revision_requested' });
  }, [openDetailId]);

  const dialog = (
    <SubmitReviewDialog
      key={target?.id ?? 0}
      taskId={target?.id ?? null}
      taskTitle={target?.title}
      resubmit={!!target?.resubmit}
      onClose={() => setTarget(null)}
      onSent={onSent}
    />
  );
  return { requestSubmit, submitDialog: dialog };
}
