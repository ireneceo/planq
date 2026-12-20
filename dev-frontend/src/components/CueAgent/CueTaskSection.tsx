/**
 * F8 — 업무 상세 위 접이식 «Cue 일감». 이 업무의 최신 일감 하나(by-task 한 벌).
 *   일감 없음 ∧ 담당 = 나 → [Cue에게 맡기기] 만 · 있으면 상태·PC·마지막 진행 · 카드 버튼(JobActions) · [Cue 방에서 보기]
 */
import { useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../Common/ActionButton';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs } from '../../hooks/useCueAgentJobs';
import { useCueT, statusText, cueRoomJobPath, ago } from './common';
import { JobActions } from './CueCards';
import CueDelegateDialog from './CueDelegateDialog';

export default function CueTaskSection({ taskId, isAssignee }: { taskId: number; isAssignee: boolean }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const nav = useChromeNav();
  const [open, setOpen] = useState(true);
  const [ask, setAsk] = useState(false);
  if (!ready || !biz || !snap.loaded) return null;
  const line = snap.byTask.get(Number(taskId));
  if (!line && !isAssignee) return null;
  const canDelegateAgain = !line || ['done', 'stopped'].includes(line.status);
  const dev = snap.status?.device;
  return (
    <Box data-testid="task-detail-cue">
      <Head type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{t('task.section')}</span>
        {line && <St>{statusText(t, line.status, line.trigger_type, line.stop_reason)}</St>}
        <Caret $open={open} aria-hidden>▾</Caret>
      </Head>
      {open && (
        <Body>
          {line ? (
            <>
              <Meta>{dev && dev.label ? t('room.device', { label: dev.label }) : t('room.deviceUnknown')}{dev && dev.last_seen_at ? ` · ${t('room.lastSeen', { when: ago(t, dev.last_seen_at) })}` : ''}</Meta>
              {line.last_line && line.last_line.text && <LastLine><b>{t('card.lastLine')}</b> {line.last_line.text}</LastLine>}
              {line.result_summary && <Result>{line.result_summary}</Result>}
              <JobActions biz={biz} job={{ id: line.job_id, status: line.status, task_id: line.task_id, alternatives: line.alternatives, decline_reason: line.decline_reason, result_summary: line.result_summary, appended: line.appended }} />
              <Row>
                <ActionButton tone="secondary" size="sm" onClick={() => nav(cueRoomJobPath(line.job_id))}>{t('task.openRoom')}</ActionButton>
                {isAssignee && canDelegateAgain && <ActionButton tone="secondary" size="sm" data-testid="task-detail-cue-delegate" onClick={() => setAsk(true)}>{t('delegate.menu')}</ActionButton>}
              </Row>
            </>
          ) : (
            <Row>
              <Meta>{t('task.noJob')}</Meta>
              <ActionButton tone="secondary" size="sm" data-testid="task-detail-cue-delegate" onClick={() => setAsk(true)}>{t('delegate.menu')}</ActionButton>
            </Row>
          )}
        </Body>
      )}
      {ask && <CueDelegateDialog taskId={taskId} onClose={() => setAsk(false)} />}
    </Box>
  );
}

const Box = styled.section`margin: 0 0 12px; border: 1px solid #FECDD3; border-radius: 10px; background: #FFFFFF; overflow: hidden;`;
const Head = styled.button`
  width: 100%; display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: none; background: #FFF1F2; cursor: pointer; text-align: left;
  font-size: 0.8125rem; font-weight: 700; color: #9F1239;
`;
const St = styled.span`font-weight: 500; color: #475569; font-size: 0.75rem; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const Caret = styled.span<{ $open: boolean }>`margin-left: auto; transform: rotate(${(p) => (p.$open ? '180deg' : '0')}); transition: transform 0.15s;`;
const Body = styled.div`padding: 10px 12px; display: flex; flex-direction: column; gap: 8px;`;
const Meta = styled.div`font-size: 0.75rem; color: #64748B;`;
const LastLine = styled.div`font-size: 0.8125rem; color: #334155; overflow-wrap: anywhere; b { font-weight: 600; color: #0F172A; }`;
const Result = styled.div`font-size: 0.8125rem; color: #0F172A; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 200px; overflow: auto; padding: 8px; background: #F8FAFC; border-radius: 8px;`;
const Row = styled.div`display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: space-between;`;
