/**
 * F8 — 업무 상세 위 접이식 «Cue 에게 맡긴 일». 이 업무의 최신 일감 하나(by-task 한 벌) — 상태·PC·마지막 진행 · 카드 버튼(JobActions) · [Cue 방에서 보기]
 *   일감이 없으면 아무것도 없다. 새로 맡기는 문은 목록 줄 ⋮ 의 «Cue 에게 맡기기» 창 하나(시험 워크스페이스만 · D113).
 */
import { useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../Common/ActionButton';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { useCueAgentJobs } from '../../hooks/useCueAgentJobs';
import { useCueT, statusText, cueRoomJobPath, ago } from './common';
import { JobActions } from './CueCards';

export default function CueTaskSection({ taskId }: { taskId: number }) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const snap = useCueAgentJobs(biz);
  const nav = useChromeNav();
  const [open, setOpen] = useState(true);
  if (!ready || !biz || !snap.loaded) return null;
  const line = snap.byTask.get(Number(taskId));
  if (!line) return null;
  const dev = snap.status?.device;
  return (
    <Box data-testid="task-detail-cue">
      <Head type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span>{t('task.section')}</span>
        <St>{statusText(t, line.status, line.trigger_type, line.stop_reason, line.exec_place)}</St>
        <Caret $open={open} aria-hidden>▾</Caret>
      </Head>
      {open && (
        <Body>
          <Meta>{line.exec_place === 'server' ? t('room.serverLine') : <>{dev && dev.label ? t('room.device', { label: dev.label }) : t('room.deviceUnknown')}{dev && dev.last_seen_at ? ` · ${t('room.lastSeen', { when: ago(t, dev.last_seen_at) })}` : ''}</>}</Meta>
          {line.last_line && line.last_line.text && <LastLine><b>{t('card.lastLine')}</b> {line.last_line.text}</LastLine>}
          {line.result_summary && <Result>{line.result_summary}</Result>}
          <JobActions biz={biz} job={{ id: line.job_id, status: line.status, task_id: line.task_id, alternatives: line.alternatives, decline_reason: line.decline_reason, result_summary: line.result_summary, stop_reason: line.stop_reason, appended: line.appended }} />
          <Row>
            <ActionButton tone="secondary" size="sm" onClick={() => nav(cueRoomJobPath(line.job_id))}>{t('task.openRoom')}</ActionButton>
          </Row>
        </Body>
      )}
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
