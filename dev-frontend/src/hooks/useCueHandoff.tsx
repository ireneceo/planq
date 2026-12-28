// «Cue 에게 맡기기» 를 보일지·창 열기 — 세 입구(Q task 목록 ⋮ · 프로젝트 업무 목록 ⋮ · 후보 카드)가 같은 판정을 쓴다.
//   ★ 2026-12-28 Irene «지금 기능이 완전하지 않으면 가려 · 테스트가 필요하면 별도 운용» (D113) — **시험 워크스페이스에서만 보인다.**
//     시험 워크스페이스 = 서버 허용 목록(CUE_AGENT_WORKSPACE_IDS → /me cue_agent). 운영은 목록이 비어 아무 데도 안 보인다.
//     까닭: 업무 내용을 안 보고 네 종류를 늘 내놓아, 현장 방문 같은 못 하는 일도 받아 놓고 진행 100%·확인 요청으로 돌려줬다.
//     업무 상세에는 어느 워크스페이스에서도 두지 않는다(담당자 칸에서 한 줄을 차지했다).
//   그 안에서 보임 = 우리 쪽 사람(고객 아님) ∧ (담당자를 바꿀 수 있음(작성자·대표·관리자 = 서버 FIELD_RULES.assignee_id) ∨ 내가 담당) ∧ 끝나지 않았고 이미 Cue 담당이 아님.
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { fetchMembers } from '../services/memberList';
import { actsAsPlatformAdmin } from '../utils/platformRole';
import { pickableMembers } from '../utils/pickableMembers';
import { useCueAgentBusinessId } from './useCueAgentEnabled';
import { CueHandoffWithAgent } from '../components/CueAgent/lazy';
import type { HandoffDone, HandoffTarget } from '../components/QTask/CueHandoffDialog';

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
  const testing = !!biz && agentBiz === biz;
  const myId = Number(user?.id) || 0;
  const role = (user?.workspaces || []).find((w) => w.business_id === biz)?.role || (user?.business_id === biz ? user?.business_role : null);
  const platform = actsAsPlatformAdmin(user);
  const manager = role === 'owner' || role === 'admin' || platform;
  const mine = manager || role === 'member';
  const enabled = testing && !!myId && mine;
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
  const can = (task: HandoffTask) => enabled && (cueOk(task) || isMine(task))
    && !(cueId && Number(task.assignee_id) === cueId) && task.status !== 'completed' && task.status !== 'canceled';
  const open = (task: HandoffTask) => setTarget({ taskId: task.id, title: task.title, conversationId: task.conversation_id ?? null, mine: isMine(task), cueOff: !cueOk(task) });
  const openCandidate = (c: { id: number; title: string; conversation_id?: number | null }) =>
    setTarget({ candidateId: c.id, title: c.title, conversationId: c.conversation_id ?? null });
  const dialog: ReactNode = target && enabled && biz ? (
    <CueHandoffWithAgent key={target.taskId ?? `c${target.candidateId}`} businessId={biz} cueUserId={cueId} myUserId={myId} target={target}
      onClose={() => setTarget(null)} onDone={opts.onDone}
      onRegistered={target.candidateId ? (taskId) => opts.onRegistered?.(target.candidateId as number, taskId) : undefined} />
  ) : null;
  return { can, open, canCandidate: enabled, openCandidate, dialog };
}
