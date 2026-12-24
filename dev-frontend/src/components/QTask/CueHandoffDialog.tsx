// «Cue 에게 맡기기» 창 — 업무 줄 ⋮ · 업무 상세 · 업무 후보 카드가 같이 쓴다 (docs/CUE_UNIFY_DESIGN.md 5-3 · 2026-12-24).
//   맡김 = 담당자를 Cue 로 바꾸는 저장 한 번(PUT /tasks/by-business)에 종류·직접 지시를 얹는다. 새 주소 없음.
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
type Kind = typeof KINDS[number];
/** 종류 → 서버 기록 이름(cue_task_executor 의 count 와 같은 표에서 숫자를 읽는다) */
const COST_ACTION = 'task_execute';
const KNOWN_ERRORS = ['cue_needs_content', 'cue_needs_conversation', 'member_only'];

export interface HandoffTarget {
  title: string;
  taskId?: number;
  candidateId?: number;
  conversationId?: number | null;
}
export interface HandoffDone { taskId: number; cueUserId: number; task: Record<string, unknown> | null }

interface Props {
  businessId: number;
  cueUserId: number;
  myUserId: number;
  target: HandoffTarget;
  onClose: () => void;
  /** 후보가 업무로 등록된 순간(맡기기 성공 여부와 별개) */
  onRegistered?: (taskId: number) => void;
  onDone?: (r: HandoffDone) => void;
}

export default function CueHandoffDialog({ businessId, cueUserId, myUserId, target, onClose, onRegistered, onDone }: Props) {
  const { t } = useTranslation('qtask');
  const [kind, setKind] = useState<Kind>('summarize');
  const draft = useDraftText(useDraftKey('cue-handoff-instruction', target.taskId ?? `c${target.candidateId}`, businessId));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const taskIdRef = useRef<number | null>(target.taskId ?? null);
  const [half, setHalf] = useState(false);
  const cost = useCueCostText(COST_ACTION);

  const submit = async () => {
    if (busy) return;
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
      setHalf(false); setDone(true);
      onDone?.({ taskId: taskIdRef.current, cueUserId, task: j.data || null });
    } catch { setErr(t('handoff.err.generic') as string); }
    finally { setBusy(false); }
  };

  return (
    <StandardModal open onClose={() => { if (!busy) onClose(); }} title={t('handoff.title')} size="sm"
      footer={done ? (
        <ActionButton tone="primary" size="md" data-testid="cue-handoff-close" onClick={onClose}>{t('handoff.close')}</ActionButton>
      ) : (<>
        <ActionButton tone="secondary" size="md" disabled={busy} onClick={onClose}>{t('handoff.cancel')}</ActionButton>
        <ActionButton tone="primary" size="md" loading={busy} disabled={busy} data-testid="cue-handoff-submit" onClick={submit}>{t('handoff.submit')}</ActionButton>
      </>)}>
      <div data-testid="cue-handoff-dialog">
        <Target title={target.title}>«{target.title}»</Target>
        {done ? <Done role="status" data-testid="cue-handoff-done">{t('handoff.done')}</Done> : (<>
          <Label as="div" id="cue-handoff-kind">{t('handoff.what')}</Label>
          <Chips role="radiogroup" aria-labelledby="cue-handoff-kind">
            {KINDS.map((k) => {
              const off = k === 'draft_reply' && !target.conversationId;   // 답장은 대화가 있어야 쓴다 — 서버도 같은 이유로 거절한다
              return (
                <Chip key={k} $on={kind === k} $off={off}>
                  <input type="radio" name="cue-handoff-kind" checked={kind === k} disabled={off || busy} onChange={() => setKind(k)} data-testid={`cue-handoff-${k}`} />
                  {t(`handoff.kind.${k}`)}
                </Chip>
              );
            })}
          </Chips>
          {!target.conversationId && <Note>{t('handoff.replyOff')}</Note>}
          <Label htmlFor="cue-handoff-text">{t('handoff.instruction')}</Label>
          <Area id="cue-handoff-text" {...draft.bind} rows={3} maxLength={2000} disabled={busy} placeholder={t('handoff.instructionPh') as string} />
          <Label as="div">{t('handoff.who')}</Label>
          <Who>
            <input type="radio" checked readOnly aria-label="Cue" />
            <div>
              <WhoName><CueStar size={12} />Cue</WhoName>
              <Note data-testid="cue-handoff-cost">{t('handoff.whoDesc')}{cost ? ` · ${cost}` : ''}</Note>
            </div>
          </Who>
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
const Who = styled.div`
  display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 1px solid #14B8A6; background: #F0FDFA; border-radius: 8px;
  > input { accent-color: #14B8A6; margin: 3px 0 0; }
`;
const WhoName = styled.div`display: flex; align-items: center; gap: 5px; font-size: 0.875rem; font-weight: 700; color: #0F172A; svg { color: #F43F5E; }`;
const Note = styled.div`font-size: 0.75rem; line-height: 1.5; color: #64748B; margin-bottom: 8px; ${Who} & { margin-bottom: 0; }`;
const Err = styled.div`margin-top: 8px; font-size: 0.8125rem; color: #B91C1C;`;
const Done = styled.div`font-size: 0.875rem; line-height: 1.6; color: #0F766E;`;
