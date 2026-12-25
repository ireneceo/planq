// «Cue 에게 맡기기» 를 보일지·창 열기 — 네 입구(목록 ⋮ · 프로젝트 업무 목록 · 업무 상세 · 후보 카드)가 같은 판정을 쓴다.
//   보임 = 우리 쪽 사람(고객 아님) ∧ 이 워크스페이스에 Cue 가 있음 ∧ 담당자를 바꿀 수 있는 사람(작성자·대표·관리자 = 서버 FIELD_RULES.assignee_id)
//        ∧ 끝나지 않았고 이미 Cue 담당이 아님.
//   내 AI(에이전트)가 켜진 워크스페이스면 같은 창에 둘째 선택지가 생기고, 담당자를 못 바꿔도 «내가 담당인 업무» 면 보인다.
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { fetchMembers } from '../services/memberList';
import { actsAsPlatformAdmin } from '../utils/platformRole';
import { pickableMembers } from '../utils/pickableMembers';
import { useCueAgentBusinessId } from './useCueAgentEnabled';
import { CueHandoffWithAgent } from '../components/CueAgent/lazy';
import CueHandoffDialog, { type HandoffDone, type HandoffTarget } from '../components/QTask/CueHandoffDialog';

const cueIds = new Map<number, Promise<number | null>>();
function loadCueId(biz: number): Promise<number | null> {
  let p = cueIds.get(biz);
  if (!p) {
    p = fetchMembers(biz)
      .then((r) => { if (!r.ok) throw new Error('members'); return r.json(); })
      .then((j) => pickableMembers(j?.data, undefined, { includeAi: true }).find((m) => m.is_ai)?.user_id ?? null)
      .catch(() => { cueIds.delete(biz); return null; });   // 실패는 기억하지 않는다
    cueIds.set(biz, p);
  }
  return p;
}

export interface HandoffTask {
  id: number; title: string; status: string;
  created_by?: number | null; assignee_id?: number | null; conversation_id?: number | null;
}

export function useCueHandoff(businessId: number | null | undefined, opts: { onDone?: (r: HandoffDone) => void; onRegistered?: (candidateId: number, taskId: number) => void } = {}) {
  const { user } = useAuth();
  const agentBiz = useCueAgentBusinessId();
  const biz = businessId ? Number(businessId) : null;
  const agentOn = !!biz && agentBiz === biz;
  const myId = Number(user?.id) || 0;
  const role = (user?.workspaces || []).find((w) => w.business_id === biz)?.role || (user?.business_id === biz ? user?.business_role : null);
  const platform = actsAsPlatformAdmin(user);
  const manager = role === 'owner' || role === 'admin' || platform;
  const mine = manager || role === 'member';
  const enabled = !!biz && !!myId && mine;
  const [cueId, setCueId] = useState<number | null>(null);
  const [target, setTarget] = useState<HandoffTarget | null>(null);
  useEffect(() => {
    setCueId(null);
    if (!enabled || !biz) return undefined;
    let dead = false;
    void loadCueId(biz).then((id) => { if (!dead) setCueId(id); });
    return () => { dead = true; };
  }, [enabled, biz]);

  const cueOk = (task: HandoffTask) => !!cueId && (manager || Number(task.created_by) === myId);
  const isMine = (task: HandoffTask) => Number(task.assignee_id) === myId;
  const can = (task: HandoffTask) => enabled && (cueOk(task) || (agentOn && isMine(task)))
    && !(cueId && Number(task.assignee_id) === cueId) && task.status !== 'completed' && task.status !== 'canceled';
  const open = (task: HandoffTask) => setTarget({ taskId: task.id, title: task.title, conversationId: task.conversation_id ?? null, mine: isMine(task), cueOff: !cueOk(task) });
  const openCandidate = (c: { id: number; title: string; conversation_id?: number | null }) =>
    setTarget({ candidateId: c.id, title: c.title, conversationId: c.conversation_id ?? null });
  const Dialog = agentOn ? CueHandoffWithAgent : CueHandoffDialog;
  const dialog: ReactNode = target && (cueId || agentOn) && biz ? (
    <Dialog key={target.taskId ?? `c${target.candidateId}`} businessId={biz} cueUserId={cueId} myUserId={myId} target={target}
      onClose={() => setTarget(null)} onDone={opts.onDone}
      onRegistered={target.candidateId ? (taskId) => opts.onRegistered?.(target.candidateId as number, taskId) : undefined} />
  ) : null;
  return { can, open, canCandidate: enabled && (!!cueId || agentOn), openCandidate, dialog };
}
