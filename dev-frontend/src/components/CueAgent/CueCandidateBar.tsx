/**
 * F1 — 업무 후보 카드 위 Cue 줄: «Cue · 내 PC — <낸 사람>» + 의견 한 줄 · 고객이 쓴 글이면 표시 · [Cue에게 맡기기].
 *   맡기기 = 담당 나로 등록(기존 후보 등록 문) → POST /jobs(candidate_id · from_candidate). 둘째 단계가 실패하면
 *   «업무는 만들었어요 · Cue 에게는 못 맡겼어요(이유) [다시 맡기기]»(B10). 업무로만 만들기·무시는 카드의 기존 버튼.
 * ★ 지시 = 고정 틀 'from_candidate' 뿐 — 후보 제목·원문을 지시로 보내지 않는다(원칙 4).
 */
import { useState } from 'react';
import styled from 'styled-components';
import ActionButton from '../Common/ActionButton';
import ConfirmDialog from '../Common/ConfirmDialog';
import { apiFetch } from '../../contexts/AuthContext';
import { useChromeNav } from '../../hooks/useChromeNav';
import { useCueAgentBusinessId } from '../../hooks/useCueAgentEnabled';
import { cueAgentStore } from '../../hooks/useCueAgentJobs';
import { cueAgentApi } from '../../services/cueAgent';
import { useCueT, errorText, cueRoomJobPath } from './common';

export interface CueNotice { tone: 'ok' | 'err'; text: string; action?: { label: string; run: () => void; testId: string } }

interface Props {
  candidateId: number;
  /** 확인창에 그대로 보이는 후보 제목 — 무엇이 업무가 되는지 알고 누르게(설계 §7-1 B10) */
  title: string;
  myUserId: number;
  canAct: boolean;
  suggestion?: { opinion: string | null; user_name: string | null } | null;
  fromClient?: boolean;
  onDone: (candidateId: number, notice: CueNotice, taskId: number) => void;
}

export default function CueCandidateBar({ candidateId, title, myUserId, canAct, suggestion, fromClient, onDone }: Props) {
  const { t, ready } = useCueT();
  const biz = useCueAgentBusinessId();
  const nav = useChromeNav();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  if (!ready || !biz) return null;
  if (!suggestion && !fromClient && !canAct) return null;
  const openRoom = (jobId: number) => ({ label: t('delegate.openRoom'), run: () => nav(cueRoomJobPath(jobId)), testId: 'candidate-cue-open-room' });
  const delegate = async (taskId: number): Promise<CueNotice> => {
    try {
      const job = await cueAgentApi.create(biz, { task_id: taskId, candidate_id: candidateId, instruction_template: 'from_candidate' });
      cueAgentStore.refresh();
      return { tone: 'ok', text: t('candidate.delegated'), action: openRoom(Number(job.id)) };
    } catch (e) {
      const reason = errorText(t, e);
      return {
        tone: 'err', text: t('candidate.halfFail', { reason }),
        action: { label: t('candidate.retryDelegate'), testId: 'candidate-cue-retry', run: () => { void delegate(taskId).then((n) => onDone(candidateId, n, taskId)); } },
      };
    }
  };
  const run = async () => {
    if (busy) return;
    setAsk(false); setBusy(true); setErr(null);
    try {
      const r = await apiFetch(`/api/task-candidates/${candidateId}/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ assignee_id: myUserId }),
      });
      const j = await r.json().catch(() => ({}));
      const taskId = Number(j?.data?.task?.id);
      if (!r.ok || !j.success || !taskId) { setErr(t('error.generic')); setBusy(false); return; }
      onDone(candidateId, await delegate(taskId), taskId);
    } catch { setErr(t('error.generic')); }
    setBusy(false);
  };
  return (
    <Bar data-testid="candidate-cue-bar" data-candidate-id={candidateId}>
      {suggestion && (
        <Line>
          <Badge>{t('candidate.badge', { name: suggestion.user_name || '' })}</Badge>
          {suggestion.opinion && <Opinion title={suggestion.opinion}>{suggestion.opinion}</Opinion>}
        </Line>
      )}
      {fromClient && <ClientChip>{t('candidate.client')}</ClientChip>}
      {canAct && (
        <ActionButton tone="secondary" size="xs" loading={busy} disabled={busy} data-testid="candidate-cue-delegate" onClick={() => setAsk(true)}>
          {t('candidate.delegate')}
        </ActionButton>
      )}
      {err && <Err role="alert">{err}</Err>}
      <ConfirmDialog
        isOpen={ask}
        onClose={() => setAsk(false)}
        onConfirm={run}
        title={t('candidate.confirmTitle')}
        message={t('candidate.confirmBody', { title })}
        confirmText={t('candidate.delegate')}
        variant="info"
      />
    </Bar>
  );
}

const Bar = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 4px 0 2px; min-width: 0;`;
const Line = styled.div`display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1 1 200px;`;
const Badge = styled.span`
  flex-shrink: 0; padding: 2px 8px; line-height: 1.33; border-radius: 999px; display: inline-flex; align-items: center;
  font-size: 0.75rem; font-weight: 700; background: #FFF1F2; color: #9F1239; border: 1px solid #FECDD3;
`;
const Opinion = styled.span`font-size: 0.75rem; color: #475569; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;`;
const ClientChip = styled.span`
  padding: 2px 8px; line-height: 1.33; border-radius: 999px; display: inline-flex; align-items: center;
  font-size: 0.75rem; font-weight: 600; background: #EFF6FF; color: #1E40AF; border: 1px solid #BFDBFE;
`;
const Err = styled.span`font-size: 0.75rem; color: #B91C1C;`;
