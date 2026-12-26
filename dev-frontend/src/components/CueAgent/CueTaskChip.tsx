/**
 * F3·F4 — Q task 행의 Cue 표시. 업무별 최신 일감(by-task) 한 벌을 본다(행마다 요청하지 않는다).
 *   variant 'chip' (업무명 끝): «Cue» 칩 — 누르면 팝오버(상태·이유·대안·[다시 맡기기][내가 하기]·[Cue 방에서 보기])
 *   variant 'line' (상태 알약 아래): «Cue · 상태» 작은 글
 * 끝난 일(done)·일감 없음 = 아무것도 없다. 행의 클릭(상세 열기)으로 새지 않게 막는다.
 */
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { usePopoverAnchor } from '../Common/popoverAnchor';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs } from '../../hooks/useCueAgentJobs';
import { useCueT, statusText, cueRoomJobPath } from './common';
import { JobActions } from './CueCards';

export default function CueTaskChip({ taskId, variant = 'chip' }: { taskId: number; variant?: 'chip' | 'line' }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const nav = useChromeNav();
  const pop = usePopoverAnchor({ align: 'start' });
  const line = snap.byTask.get(Number(taskId));
  if (!ready || !biz || !line || line.status === 'done') return null;
  const text = statusText(t, line.status, line.trigger_type, line.stop_reason, line.exec_place);
  const warn = line.bucket === 'needs_me' || line.status === 'failed';
  if (variant === 'line') {
    return <Line $warn={warn} data-testid="task-row-cue-line" title={text}>{t('task.line', { status: text })}</Line>;
  }
  return (
    <Wrap ref={pop.wrapRef} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
      <Chip type="button" $warn={warn} data-testid="task-row-cue-chip" aria-haspopup="dialog" aria-expanded={pop.open}
        aria-label={t('task.line', { status: text })} title={t('task.line', { status: text })} onClick={pop.toggle}>
        {t('task.chip')}
      </Chip>
      {pop.open && pop.pos && createPortal(
        <Panel ref={pop.panelRef} role="dialog" aria-label={t('task.popTitle')} style={pop.style} onClick={(e) => e.stopPropagation()}>
          <PTitle>{t('task.popTitle')} · {text}</PTitle>
          {line.last_line && line.last_line.text && <PLine>{line.last_line.text}</PLine>}
          <JobActions biz={biz} compact job={{ id: line.job_id, status: line.status, task_id: line.task_id, alternatives: line.alternatives, decline_reason: line.decline_reason, result_summary: line.result_summary, stop_reason: line.stop_reason, appended: line.appended }} />
          <RoomLink type="button" onClick={() => { pop.close(); nav(cueRoomJobPath(line.job_id)); }}>{t('task.openRoom')}</RoomLink>
        </Panel>,
        document.body,
      )}
    </Wrap>
  );
}

const Wrap = styled.span`display: inline-flex; align-items: center; flex-shrink: 0;`;
const Chip = styled.button<{ $warn: boolean }>`
  display: inline-flex; align-items: center; padding: 2px 7px; line-height: 1.33; border-radius: 999px; cursor: pointer;
  font-size: 0.75rem; font-weight: 700; flex-shrink: 0;
  background: ${(p) => (p.$warn ? '#FFFBEB' : '#FFF1F2')}; color: ${(p) => (p.$warn ? '#92400E' : '#9F1239')};
  border: 1px solid ${(p) => (p.$warn ? '#FDE68A' : '#FECDD3')};
  &:focus-visible { outline: 2px solid #F43F5E; outline-offset: 1px; }
`;
const Line = styled.span<{ $warn: boolean }>`
  display: block; font-size: 0.625rem; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 160px;
  color: ${(p) => (p.$warn ? '#B45309' : '#9F1239')};
`;
const Panel = styled.div`
  position: fixed; z-index: 9000; width: min(320px, calc(100vw - 16px)); max-height: 70vh; overflow: auto;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
  padding: 12px; display: flex; flex-direction: column; gap: 8px;
`;
const PTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const PLine = styled.div`font-size: 0.8125rem; color: #475569; line-height: 1.5; overflow-wrap: anywhere;`;
const RoomLink = styled.button`
  align-self: flex-start; border: none; background: none; padding: 0; cursor: pointer; font-size: 0.8125rem; color: #0F766E; font-weight: 600;
  &:hover { text-decoration: underline; }
`;
