// «Cue 에게 맡기기» 창 — 업무 줄 ⋮ · 업무 상세 · 업무 후보 카드가 같이 쓴다 (docs/CUE_UNIFY_DESIGN.md 5-3 · 2026-12-24).
//   맡김 = 담당자를 Cue 로 바꾸는 저장 한 번(PUT /tasks/by-business)에 종류·직접 지시를 얹는다. 새 주소 없음.
//   둘째 선택지 «Cue 에이전트» = agent(에이전트가 켜진 곳에서만 CueAgent/CueHandoffWithAgent 가 만들어 넘긴다 — 여기엔 그 문구·요청이 없다).
//   후보에서 열면 먼저 업무로 등록(담당 = 나)하고 맡긴다 — 둘째 단계만 실패하면 «업무는 만들었어요» 라고 말하고 다시 누르면 맡기기만 한다.
import { useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from '../Common/StandardModal';
import ActionButton from '../Common/ActionButton';
import CueStar from '../Common/CueStar';
import { useCueCostText } from '../../hooks/useCueCost';
import { apiFetch } from '../../contexts/AuthContext';
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';

const KINDS = ['summarize', 'draft_reply', 'categorize', 'research'] as const;
/** 종류 → 서버 기록 이름(cue_task_executor 의 count 와 같은 표에서 숫자를 읽는다) */
const COST_ACTION = 'task_execute';
const KNOWN_ERRORS = ['cue_needs_content', 'cue_needs_conversation', 'member_only'];

export interface HandoffTarget {
  title: string;
  taskId?: number;
  candidateId?: number;
  conversationId?: number | null;
  /** 지금 담당이 나인가 — 에이전트는 내 업무만 한다(후보는 등록할 때 내가 담당이 된다) */
  mine?: boolean;
  /** 담당자를 Cue 로 바꿀 수 없는 사람 — Cue 줄을 흐리게 */
  cueOff?: boolean;
}
/** «Cue 에이전트» — 문구·보냄이 다 정해진 채로 온다 */
export interface HandoffAgent {
  name: string;
  desc: string;
  /** 무엇이 줄어드나(회사 사용량·회사 키·내 PC) — 못 쓰는 사람에게는 없다 */
  cost: string | null;
  /** 고를 수 없는 까닭(null = 고를 수 있음) */
  off: string | null;
  /** 풀리는 길 하나 — stay 면 창을 닫지 않고 그 자리에서 결과를 보인다(사용 요청) */
  connect?: { label: string; run: () => void; stay?: boolean; done?: boolean };
  /** 이 선택지를 골랐을 때만 보이는 확인 칸 — required 는 켜야 맡길 수 있다 */
  checks: Array<{ id: string; label: string; hint: string; on: boolean; set: (v: boolean) => void; required: boolean }>;
  kinds: Array<{ key: string; label: string }>;
  submit: (taskId: number, kind: string, text: string) => Promise<{ jobId: number } | { error: string }>;
  doneText: string;
  openRoom: { label: string; run: (jobId: number) => void };
}
export interface HandoffDone { taskId: number; cueUserId: number; task: Record<string, unknown> | null }

export interface CueHandoffProps {
  businessId: number;
  /** 이 워크스페이스의 Cue(없으면 Cue 줄이 없다) */
  cueUserId: number | null;
  myUserId: number;
  target: HandoffTarget;
  onClose: () => void;
  /** 후보가 업무로 등록된 순간(맡기기 성공 여부와 별개) */
  onRegistered?: (taskId: number) => void;
  onDone?: (r: HandoffDone) => void;
  agent?: HandoffAgent;
}

export default function CueHandoffDialog({ businessId, cueUserId, myUserId, target, onClose, onRegistered, onDone, agent }: CueHandoffProps) {
  const { t } = useTranslation('qtask');
  const cueOk = !!cueUserId && !target.cueOff;
  const [who, setWho] = useState<'cue' | 'agent'>(!cueOk && agent && !agent.off ? 'agent' : 'cue');
  const byAgent = who === 'agent' && !!agent;
  const [picked, setPicked] = useState<string | null>(null);
  const kinds = byAgent ? agent.kinds : KINDS.map((k) => ({ key: k as string, label: t(`handoff.kind.${k}`) as string }));
  const kind = kinds.some((k) => k.key === picked) ? (picked as string) : kinds[0].key;   // 하는 쪽을 바꾸면 그쪽에 없는 종류는 첫 종류로
  const canSubmit = byAgent ? !agent.off && agent.checks.every((c) => !c.required || c.on) : cueOk;
  const draft = useDraftText(useDraftKey('cue-handoff-instruction', target.taskId ?? `c${target.candidateId}`, businessId));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ jobId?: number } | null>(null);
  const taskIdRef = useRef<number | null>(target.taskId ?? null);
  const [half, setHalf] = useState(false);
  const cost = useCueCostText(COST_ACTION);

  const submit = async () => {
    if (busy || !canSubmit) return;
    setBusy(true); setErr(null);
    try {
      if (!taskIdRef.current) {
        const r = await apiFetch(`/api/task-candidates/${target.candidateId}/register`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ assignee_id: myUserId }),
        });
        const j = await r.json().catch(() => ({}));
        const id = Number(j?.data?.task?.id);
        if (!r.ok || !j.success || !id) { setErr(t('handoff.errRegister') as string); return; }
        taskIdRef.current = id; setHalf(true);
        onRegistered?.(id);
      }
      if (byAgent) {
        const res = await agent.submit(taskIdRef.current, kind, draft.text.trim());
        if ('error' in res) { setErr(res.error); return; }
        draft.clear();
        setHalf(false); setDone({ jobId: res.jobId });
        return;
      }
      const r = await apiFetch(`/api/tasks/by-business/${businessId}/${taskIdRef.current}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignee_id: cueUserId, cue_kind: kind, cue_instruction: draft.text.trim() || undefined }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.success) {
        setErr(t(`handoff.err.${KNOWN_ERRORS.includes(j?.message) ? j.message : r.status === 403 ? 'forbidden' : 'generic'}`) as string);
        return;
      }
      draft.clear();
      setHalf(false); setDone({});
      onDone?.({ taskId: taskIdRef.current, cueUserId: Number(cueUserId), task: j.data || null });
    } catch { setErr(t('handoff.err.generic') as string); }
    finally { setBusy(false); }
  };

  return (
    <StandardModal open onClose={() => { if (!busy) onClose(); }} title={t('handoff.title')} size="sm"
      footer={done ? (<>
        <ActionButton tone={done.jobId ? 'secondary' : 'primary'} size="md" data-testid="cue-handoff-close" onClick={onClose}>{t('handoff.close')}</ActionButton>
        {done.jobId && agent && (
          <ActionButton tone="primary" size="md" data-testid="cue-handoff-open-room" onClick={() => { onClose(); agent.openRoom.run(Number(done.jobId)); }}>{agent.openRoom.label}</ActionButton>
        )}
      </>) : (<>
        <ActionButton tone="secondary" size="md" disabled={busy} onClick={onClose}>{t('handoff.cancel')}</ActionButton>
        <ActionButton tone="primary" size="md" loading={busy} disabled={busy || !canSubmit} data-testid="cue-handoff-submit" onClick={submit}>{t('handoff.submit')}</ActionButton>
      </>)}>
      <div data-testid="cue-handoff-dialog">
        <Target title={target.title}>«{target.title}»</Target>
        {done ? <Done role="status" data-testid="cue-handoff-done">{done.jobId && agent ? agent.doneText : t('handoff.done')}</Done> : (<>
          <Label as="div" id="cue-handoff-kind">{t('handoff.what')}</Label>
          <Chips role="radiogroup" aria-labelledby="cue-handoff-kind">
            {kinds.map(({ key: k, label }) => {
              const off = !byAgent && k === 'draft_reply' && !target.conversationId;   // 답장은 대화가 있어야 쓴다 — 서버도 같은 이유로 거절한다
              return (
                <Chip key={k} $on={kind === k} $off={off}>
                  <input type="radio" name="cue-handoff-kind" checked={kind === k} disabled={off || busy} onChange={() => setPicked(k)} data-testid={`cue-handoff-${k}`} />
                  {label}
                </Chip>
              );
            })}
          </Chips>
          {!byAgent && !target.conversationId && <Note>{t('handoff.replyOff')}</Note>}
          <Label htmlFor="cue-handoff-text">{t('handoff.instruction')}</Label>
          <Area id="cue-handoff-text" {...draft.bind} rows={3} maxLength={2000} disabled={busy} placeholder={t('handoff.instructionPh') as string} />
          <Label as="div" id="cue-handoff-who">{t('handoff.who')}</Label>
          <WhoList role="radiogroup" aria-labelledby="cue-handoff-who">
            {cueUserId && (
              <Who as="label" $on={!byAgent && cueOk} $off={!cueOk} data-testid="cue-handoff-who-cue">
                <input type="radio" name="cue-handoff-who" checked={!byAgent && cueOk} disabled={!cueOk || busy} onChange={() => setWho('cue')} aria-label="Cue" />
                <div>
                  <WhoName><CueStar size={12} />Cue</WhoName>
                  <Note data-testid="cue-handoff-cost">{t('handoff.whoDesc')}{cost ? ` · ${cost}` : ''}</Note>
                  {!cueOk && <Why>{t('handoff.whoOff')}</Why>}
                </div>
              </Who>
            )}
            {agent && (
              <Who as="label" $on={byAgent && !agent.off} $off={!!agent.off} data-testid="cue-handoff-who-agent">
                <input type="radio" name="cue-handoff-who" checked={byAgent && !agent.off} disabled={!!agent.off || busy} onChange={() => setWho('agent')} aria-label={agent.name} />
                <div>
                  <WhoName>{agent.name}</WhoName>
                  <Note>{agent.desc}{agent.cost ? <span data-testid="cue-handoff-agent-cost"> · {agent.cost}</span> : null}</Note>
                  {agent.off && (
                    <Why data-testid="cue-handoff-agent-off">
                      {agent.off}
                      {agent.connect && <LinkBtn type="button" data-testid="cue-handoff-connect" disabled={agent.connect.done}
                        onClick={() => { if (!agent.connect?.stay) onClose(); agent.connect?.run(); }}>{agent.connect.label}</LinkBtn>}
                    </Why>
                  )}
                </div>
              </Who>
            )}
          </WhoList>
          {byAgent && !agent.off && agent.checks.map((c) => (
            <Check key={c.id} data-testid={`cue-handoff-check-${c.id}`}>
              <input type="checkbox" checked={c.on} disabled={busy} onChange={(e) => c.set(e.target.checked)} />
              <span><b>{c.label}</b><Note as="span">{c.hint}</Note></span>
            </Check>
          ))}
          {half && err && <Err role="alert" data-testid="cue-handoff-half">{t('handoff.half')}</Err>}
          {err && <Err role="alert" data-testid="cue-handoff-error">{err}</Err>}
        </>)}
      </div>
    </StandardModal>
  );
}

const Target = styled.div`margin-bottom: 14px; font-size: 0.875rem; font-weight: 600; color: #0F172A; overflow-wrap: anywhere;`;
const Label = styled.label`display: block; margin: 0 0 6px; font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px;`;
const Chip = styled.label<{ $on: boolean; $off: boolean }>`
  display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 8px; font-size: 0.8125rem;
  cursor: ${(p) => (p.$off ? 'not-allowed' : 'pointer')}; color: ${(p) => (p.$off ? '#94A3B8' : '#0F172A')};
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')};
  input { accent-color: #14B8A6; margin: 0; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const Area = styled.textarea`
  width: 100%; box-sizing: border-box; resize: vertical; margin-bottom: 14px; border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; font: inherit; font-size: 0.875rem;
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
`;
const WhoList = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const Who = styled.div<{ $on: boolean; $off: boolean }>`
  display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 8px; cursor: ${(p) => (p.$off ? 'default' : 'pointer')};
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : p.$off ? '#F8FAFC' : '#FFFFFF')};
  > input { accent-color: #14B8A6; margin: 3px 0 0; }
`;
const WhoName = styled.div`display: flex; align-items: center; gap: 5px; font-size: 0.875rem; font-weight: 700; color: #0F172A; svg { color: #F43F5E; }`;
const Note = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B; margin-bottom: 8px; ${Who} & { margin-bottom: 0; }`;
const Why = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; margin-top: 4px; font-size: 0.75rem; line-height: 1.5; color: #92400E;`;
const Check = styled.label`
  display: flex; align-items: flex-start; gap: 10px; margin-top: 8px; padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer; font-size: 0.8125rem; color: #0F172A;
  > input { accent-color: #14B8A6; margin: 3px 0 0; flex-shrink: 0; }
  > span { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  b { font-weight: 600; }
`;
const LinkBtn = styled.button`
  border: none; background: none; padding: 0; cursor: pointer; font-size: 0.75rem; font-weight: 600; color: #0F766E; text-decoration: underline;
  &:disabled { color: #64748B; text-decoration: none; cursor: default; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const Err = styled.div`margin-top: 8px; font-size: 0.8125rem; color: #B91C1C;`;
const Done = styled.div`font-size: 0.875rem; line-height: 1.6; color: #0F766E;`;
