// Cue 대화의 업무 묶음 — 한 답에 업무가 2개 이상이면 카드를 N장 세우지 않고 **Cue 바와 같은 후보 목록**으로 보인다
//   (2026-10-12 Fable 설계 (다). Irene: «여러 개 업무 추가하면 Q task에 그대로 추가해야 하는데 마음대로 줄이거나
//   팝아웃에서는 하나만 되고»).
//   새 카드를 그리지 않는다 — 후보 한 줄은 AiCandidateCard, 껍데기는 cueBarShell(CueTaskBar 미리보기와 같은 것).
//   확정은 POST /api/tasks/ai-create/confirm mode 'cue_batch' — 행마다 Cue 카드와 같은 실행 문(create_task)을 지난다.
//   부분 실패: 만든 행은 목록에서 빠지고, 못 만든 행은 고칠 수 있는 채 남아 다시 [M개 추가].
// autosave-exempt: 추가하기 전 초안을 대화에 적어 두는 것 — 완료 표시는 [추가] 가 맡고, 추가 요청은 저장 여부와 상관없이 화면 값을 그대로 싣는다
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { mapApiError } from '../../utils/apiError';
import ModalActionButton from '../Common/ModalActionButton';
import AiCandidateCard, { type AiCandidate, type AiCardMember } from './AiCandidateCard';
import { CardList, Actions, ErrorMsg, NoticeMsg } from '../Common/cueBarShell';
import type { CueActionResult } from '../Common/CueActionCard';

export interface CueTaskBatchRow extends AiCandidate {
  /** /help 가 검증·미리보기한 create_task 인자 — 서버가 확정 때 다시 검증한다 */
  cue_args?: Record<string, unknown> & { reviewer_user_ids?: number[] };
  reviewer_count?: number;
  /** 마감이 사용자가 말한 날짜가 아니라 Cue 제안 */
  due_suggested?: boolean;
  /** 어디까지 하면 끝인지 1~3줄(비워도 된다) — 업무 설명 끝에 들어간다 */
  done_criteria?: string;
}
export interface CueTaskBatchProposal {
  tool: 'task_batch';
  base_date: string;
  members: AiCardMember[];
  candidates: CueTaskBatchRow[];
  /** 이 업무들로 이루려는 것 한 줄(비워도 된다) */
  goal?: string;
  lang?: string;
  /** 부탁받은 개수 — 담긴 수보다 많으면 «N개 중 k개만» 을 말한다 */
  requested_count?: number;
  created_count?: number;
}

export function isTaskBatch(p: unknown): p is CueTaskBatchProposal {
  return !!p && typeof p === 'object' && (p as { tool?: string }).tool === 'task_batch'
    && Array.isArray((p as { candidates?: unknown }).candidates);
}

interface Props {
  proposal: CueTaskBatchProposal;
  businessId: number | null;
  /** 전부 추가됐을 때 — 결과 줄(«업무 N개를 추가했어요» + 열기)로 바뀐다 */
  onDone: (r: CueActionResult) => void;
  onDismiss: () => void;
  /** 저장된 대화의 카드 자리 — 고친 것을 저장하고, 만든 번호를 서버가 적는다 */
  cardRef?: { turnId: number; cardIdx: number };
  /** [나머지 담기] — 이 대화에 한마디 보낸다 */
  onFillRest?: (text: string) => void;
}

export default function CueTaskBatch({ proposal, businessId, onDone, onDismiss, cardRef, onFillRest }: Props) {
  const { t } = useTranslation('qtask');
  const { t: tc } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const [rows, setRows] = useState<CueTaskBatchRow[]>(() => proposal.candidates.map((c) => ({ ...c, selected: c.selected !== false })));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedIdx, setFailedIdx] = useState<Set<number>>(new Set());
  const [createdIds, setCreatedIds] = useState<number[]>([]);

  const selected = rows.filter((r) => r.selected);
  // 컨펌자 알림이 나가는 묶음이면 버튼이 받는 사람 수를 말한다(외부 발송은 확인을 받는다 — 무엇이 나가는지 적는다)
  const reviewerCount = useMemo(() => {
    const ids = new Set<number>();
    for (const r of selected) for (const id of (r.cue_args?.reviewer_user_ids || [])) ids.add(Number(id));
    return ids.size;
  }, [selected]);

  const [goal, setGoal] = useState(proposal.goal || '');

  // 고친 목록을 저장 — «전부 추가해 줘» 라고 말하거나 다른 기기에서 열어도 고친 그대로(6-3 ①)
  const dirty = useRef(false);
  const latest = useRef({ rows, goal });
  latest.current = { rows, goal };
  const turnId = cardRef?.turnId; const cardIdx = cardRef?.cardIdx;
  const save = useCallback(async () => {
    if (!dirty.current || !turnId || cardIdx === undefined) return;
    dirty.current = false;
    const body = { goal: latest.current.goal, rows: latest.current.rows.map((r) => ({
      idx: r.idx, title: r.title, selected: r.selected, completed: !!r.completed, start_offset_days: r.start_offset_days, due_offset_days: r.due_offset_days,
      duration_days: r.duration_days, assignee_user_id: r.assignee_user_id, estimated_hours: r.estimated_hours, priority: r.priority, due_suggested: !!r.due_suggested, done_criteria: r.done_criteria || '',
    })) };
    const ok = await apiFetch(`/api/cue/turns/${turnId}/cards/${cardIdx}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.ok, () => false);
    if (!ok) dirty.current = true;   // 다음 고침·추가 때 다시 보낸다(추가는 화면 값을 그대로 싣는다)
  }, [turnId, cardIdx]);
  useEffect(() => {
    if (!dirty.current) return undefined;
    const id = window.setTimeout(() => { void save(); }, 400);
    return () => window.clearTimeout(id);
  }, [rows, goal, save]);
  useEffect(() => () => { void save(); }, [save]);

  const update = (idx: number, patch: Partial<CueTaskBatchRow>) => {
    dirty.current = true;
    setRows((prev) => prev.map((r) => (r.idx === idx ? { ...r, ...patch, ...('due_offset_days' in patch ? { due_suggested: false } : {}) } : r)));
  };
  // 개수 대조 — 담긴 줄 + 이미 추가한 줄이 부탁받은 수보다 적은가(사람이 뺀 줄은 담긴 것으로 센다)
  const want = proposal.requested_count || 0;
  const got = proposal.candidates.length + (proposal.created_count || 0);
  const missing = want > got ? want - got : 0;

  const confirmBatch = async () => {
    if (!businessId || selected.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    dirty.current = false;   // 추가 요청이 화면 값을 그대로 싣는다 — 저장이 뒤늦게 끼어들지 않게
    try {
      const r = await apiFetch('/api/tasks/ai-create/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business_id: businessId, mode: 'cue_batch', base_date: proposal.base_date, candidates: selected, goal, lang: proposal.lang,
          ...(cardRef ? { turn_id: cardRef.turnId, card_idx: cardRef.cardIdx } : {}) }),
      });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.message || 'failed');
      const created = (j.data?.created || []) as Array<{ idx: number; id: number }>;
      const failed = (j.data?.failed || []) as Array<{ index: number; reason: string }>;
      const doneIdx = new Set(created.map((c) => c.idx));
      // 같은 행을 두 번 보내면 서버가 같은 업무를 replayed 로 돌려준다 — 같은 id 는 한 번만 센다
      const allIds = [...new Set([...createdIds, ...((j.data?.task_ids || []) as number[]), ...created.map((c) => c.id)])];
      setCreatedIds(allIds);
      const left = rows.filter((x) => !doneIdx.has(x.idx));
      setRows(left);
      setFailedIdx(new Set(failed.map((f) => f.index)));
      if (j.data?.done || (!failed.length && !left.some((x) => x.selected))) {
        onDone({ tool: 'task_batch', entity_type: 'task', entity_id: allIds[0] ?? null, task_ids: allIds, open_url: '/tasks', count: allIds.length });
        return;
      }
      if (failed.length) {
        setError(t('ai.batch.partial', { added: created.length, failed: failed.length, defaultValue: '{{added}}개를 추가했어요. {{failed}}개는 추가하지 못했어요 — 고쳐서 다시 추가해 주세요.' }) as string);
      }
    } catch (e) {
      setError(mapApiError(e, tErr));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="cue-task-batch">
      <GoalRow>
        <GoalLabel htmlFor={`cue-goal-${turnId || 'x'}`}>{t('ai.batch.goal', '목표')}</GoalLabel>
        {/* draft-exempt: 저장된 대화 카드의 한 칸 — 고치면 서버에 저장된다 */}
        <GoalInput id={`cue-goal-${turnId || 'x'}`} value={goal} maxLength={200} data-testid="cue-task-batch-goal"
          placeholder={t('ai.batch.goalPh', '이 업무들로 이루려는 것 한 줄 (비워도 돼요)') as string}
          onChange={(e) => { dirty.current = true; setGoal(e.target.value); }} />
      </GoalRow>
      {missing > 0 && (
        <NoticeMsg role="alert" data-testid="cue-task-batch-missing">
          {t('ai.batch.missing', { want, got, defaultValue: '{{want}}개 중 {{got}}개만 담겼어요.' })}{' '}
          {onFillRest && <FillBtn type="button" data-testid="cue-task-batch-fill" onClick={async () => { await save(); onFillRest(t('ai.batch.fillAsk', { n: missing, defaultValue: '빠진 {{n}}개도 업무 목록에 담아 줘' }) as string); }}>{t('ai.batch.fill', '나머지 담기')}</FillBtn>}
        </NoticeMsg>
      )}
      <CardList>
        {rows.map((c) => (
          <div key={c.idx}>
            <AiCandidateCard
              candidate={c}
              members={proposal.members}
              baseDate={proposal.base_date}
              onChange={(patch) => update(c.idx, patch)}
              hideRecurrence
              compact
              dueSuggested={!!c.due_suggested}
              detailExtra={(
                <Visible>
                  <VisibleHead>{t('ai.batch.visibleTo', '담당자에게 보이는 글')}</VisibleHead>
                  {goal && !c.cue_args?.workstream_id && <div>{t('ai.batch.goal', '목표')}: {goal}</div>}
                  {c.description && <div>{c.description}</div>}
                  <label>
                    {t('ai.batch.criteria', '완료 기준 (비워도 돼요)')}
                    {/* draft-exempt: 저장된 대화 카드의 한 칸 — 고치면 서버에 저장된다 */}
                    <Criteria rows={2} value={c.done_criteria || ''} maxLength={1000} onChange={(e) => update(c.idx, { done_criteria: e.target.value })} />
                  </label>
                </Visible>
              )}
            />
            {failedIdx.has(c.idx) && <ErrorMsg role="alert">{t('ai.batch.rowFailed', '이 업무는 추가하지 못했어요 — 담당자·날짜를 확인해 주세요')}</ErrorMsg>}
          </div>
        ))}
      </CardList>
      {createdIds.length > 0 && rows.length > 0 && (
        <NoticeMsg role="status">{t('ai.batch.addedSoFar', { n: createdIds.length, defaultValue: '{{n}}개는 이미 추가했어요' })}</NoticeMsg>
      )}
      {error && <ErrorMsg role="alert">{error}</ErrorMsg>}
      <StickyActions>
        <ModalActionButton variant="ai" onClick={() => void confirmBatch()} disabled={!businessId || selected.length === 0 || submitting} data-testid="cue-task-batch-add">
          {submitting
            ? t('ai.confirming', '추가 중...')
            : reviewerCount > 0
              ? t('ai.batch.addWithReviewers', { n: selected.length, m: reviewerCount, defaultValue: '{{n}}개 추가 · 컨펌자 {{m}}명에게 알림' })
              : selected.length === 1
                ? t('ai.confirmOne', '추가')
                : t('ai.batch.addAll', { n: selected.length, defaultValue: '{{n}}개 전부 추가' })}
        </ModalActionButton>
        <ModalActionButton variant="secondary" onClick={onDismiss} disabled={submitting}>{tc('qhelper.action.cancel', '취소')}</ModalActionButton>
      </StickyActions>
    </div>
  );
}

const GoalRow = styled.div`display: flex; align-items: center; gap: 8px; margin: 8px 0 6px;`;
const GoalLabel = styled.label`flex-shrink: 0; font-size: 0.75rem; font-weight: 600; color: #475569;`;
const GoalInput = styled.input`
  flex: 1; min-width: 0; height: 32px; padding: 0 8px; border: 1px solid #E2E8F0; border-radius: 6px; background: #fff;
  font-family: inherit; font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const FillBtn = styled.button`
  border: none; background: none; padding: 4px 2px; cursor: pointer; font-family: inherit; font-size: 0.75rem; font-weight: 700;
  color: #92400E; text-decoration: underline;
`;
const Visible = styled.div`
  display: flex; flex-direction: column; gap: 4px; padding: 8px; background: #F8FAFC; border-radius: 6px;
  font-size: 0.75rem; line-height: 1.5; color: #475569; white-space: pre-wrap; overflow-wrap: anywhere;
  label { display: flex; flex-direction: column; gap: 4px; }
`;
const VisibleHead = styled.div`font-weight: 600; color: #334155;`;
const Criteria = styled.textarea`
  width: 100%; box-sizing: border-box; padding: 6px 8px; border: 1px solid #E2E8F0; border-radius: 6px; background: #fff; resize: vertical;
  font-family: inherit; font-size: 0.8125rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; }
`;
/* 목록이 길어도 추가 단추는 화면 안에 남는다(폰 첫 화면 · 6-6) */
const StickyActions = styled(Actions)`
  position: sticky; bottom: 0; z-index: 1; margin-top: 8px; padding: 8px 0; background: #F0FDFA;
`;
