// 업무 후보 버리기 — 한 번 누르면 바로 지우고 아래에 «되돌리기» (2026-12-28 · docs/CANDIDATE_OWNER_DESIGN.md 5절)
//   ★ 다섯 화면(확인 필요 · Q task · Q talk · Q mail · Q note)이 이 훅 하나를 쓴다 — 문은 POST /api/task-candidates/:id/reject 하나.
//   사유·확인창은 없다. 알림이 떠 있는 동안 이어 지운 것은 한 알림에 합쳐 한 번에 되돌린다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';

const SHOW_MS = 12000;
const RESTORE_MAX = 100;   // 서버 restore 한 번 상한

interface Opts {
  /** 지워졌거나 이미 남이 처리한 후보 — 목록에서 뺀다 */
  onRemoved: (ids: number[]) => void;
  /** 되돌린 뒤 — 목록을 다시 읽는다 */
  onRestored: () => void;
  /** 알림 자리 — 'panel' 은 후보 칸 안(toast 를 놓은 자리 · 스크롤하면 칸 바닥에 붙음), 'screen' 은 화면 아래 가운데.
   *  ★ 아래에 입력창·답장 줄이 있는 화면(Q talk·Q mail·Q note)은 'panel' — 'screen' 은 그 입력창을 12초 덮는다(2026-12-28 Fable FAIL). */
  placement?: 'screen' | 'panel';
}

export function useCandidateTrash({ onRemoved, onRestored, placement = 'panel' }: Opts) {
  const { t } = useTranslation('common');
  const [undoIds, setUndoIds] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<number[]>([]);
  const [restoring, setRestoring] = useState(false);
  const inFlight = useRef(new Set<number>());
  const timer = useRef<number | undefined>(undefined);
  const cb = useRef({ onRemoved, onRestored });
  cb.current = { onRemoved, onRestored };

  const arm = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setUndoIds([]); setError(null); }, SHOW_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const remove = useCallback(async (input: number | number[]) => {
    const ids = (Array.isArray(input) ? input : [input]).filter((id) => !inFlight.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => inFlight.current.add(id));
    setBusyIds([...inFlight.current]);
    const done: number[] = []; const gone: number[] = []; let failed = 0; let forbidden = false;
    // 차례로 — 한꺼번에 쏘면 감사·신호가 뒤섞이고 일반 한도(분당 100)에 걸린다
    for (const id of ids) {
      try {
        const r = await apiFetch(`/api/task-candidates/${id}/reject`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.success) done.push(id);
        else if (r.status === 409 || r.status === 404) gone.push(id);
        else { failed += 1; if (r.status === 403) forbidden = true; }
      } catch { failed += 1; }
    }
    ids.forEach((id) => inFlight.current.delete(id));
    setBusyIds([...inFlight.current]);
    if (done.length || gone.length) {
      cb.current.onRemoved([...done, ...gone]);
      window.dispatchEvent(new CustomEvent('inbox:refresh'));
    }
    if (done.length) setUndoIds((prev) => [...prev, ...done]);
    setError(failed
      ? (forbidden && failed === ids.length ? t('candidate.failForbidden') as string : t('candidate.trash.failed', { count: failed }) as string)
      : gone.length && !done.length ? t('candidate.takenByOther') as string : null);
    arm();
  }, [arm, t]);

  const undo = useCallback(async () => {
    if (restoring || !undoIds.length) return;
    setRestoring(true);
    window.clearTimeout(timer.current);
    const left: number[] = []; let retry = false;
    for (let i = 0; i < undoIds.length; i += RESTORE_MAX) {
      const ids = undoIds.slice(i, i + RESTORE_MAX);
      try {
        const r = await apiFetch('/api/task-candidates/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
        const j = await r.json().catch(() => ({}));
        const failed: { id: number }[] | undefined = j?.data?.failed;
        if (failed) left.push(...failed.map((f) => f.id)); else { left.push(...ids); retry = true; }
      } catch { left.push(...ids); retry = true; }
    }
    setRestoring(false);
    if (left.length < undoIds.length) {
      cb.current.onRestored();
      window.dispatchEvent(new CustomEvent('inbox:refresh'));
    }
    setUndoIds(retry ? left : []);   // 통신 실패만 다시 누를 수 있게 남긴다(시간 지남·권한은 다시 눌러도 같다)
    setError(left.length ? t(retry ? 'candidate.failSave' : 'candidate.trash.restoreFailed', { count: left.length }) as string : null);
    arm();
  }, [arm, restoring, t, undoIds]);

  const Box = placement === 'panel' ? PanelToast : Toast;
  const node = (undoIds.length || error) ? (
    <Box role="status" data-testid="candidate-trash-toast">
      <ToastText>{[undoIds.length ? t('candidate.trash.deleted', { count: undoIds.length }) as string : '', error || ''].filter(Boolean).join(' · ')}</ToastText>
      {undoIds.length > 0 && (
        <UndoBtn type="button" data-testid="candidate-trash-undo" disabled={restoring} onClick={undo}>{t('candidate.trash.undo') as string}</UndoBtn>
      )}
    </Box>) : null;
  const toast = node && placement === 'screen' ? createPortal(node, document.body) : node;

  return { remove, busyIds, toast };
}

const Toast = styled.div`
  position: fixed; left: 50%; transform: translateX(-50%);
  bottom: calc(24px + env(safe-area-inset-bottom, 0px)); z-index: 9000;   /* NotificationToaster 와 같은 층 */
  display: flex; align-items: center; gap: 12px; box-sizing: border-box; max-width: calc(100vw - 32px); width: max-content;
  padding: 8px 8px 8px 16px; border-radius: 10px; background: #0F172A; color: #FFFFFF;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.24); font-size: 0.8125rem;
`;
const PanelToast = styled.div`
  position: sticky; z-index: 5;
  bottom: var(--pq-fab-clearance, 88px);   /* 목록이 길면 칸 바닥에 붙는다 — 우하단 대화 단추가 «되돌리기» 를 덮지 않게 비켜 둔다 */
  box-sizing: border-box; flex-shrink: 0;
  display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 8px 14px;
  padding: 6px 6px 6px 14px; border-radius: 10px; background: #0F172A; color: #FFFFFF;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.24); font-size: 0.8125rem;
`;
const ToastText = styled.span`min-width: 0; line-height: 1.4; padding: 4px 8px 4px 0;`;
const UndoBtn = styled.button`
  flex-shrink: 0; min-height: 32px; padding: 0 12px; background: transparent; border: none; border-radius: 6px;
  color: #5EEAD4; font-size: 0.8125rem; font-weight: 700; cursor: pointer;
  &:hover:not(:disabled) { background: rgba(255, 255, 255, 0.1); } &:disabled { opacity: 0.6; cursor: default; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 1px; }
  @media (max-width: 640px) { min-height: 44px; }
`;
