// 업무 후보 합치기 — 체크한 후보 여러 개를 새 업무 하나로 (2026-12-07 · docs/TASK_CANDIDATE_MERGE_DESIGN.md · Fable DESIGN-READY)
//   Irene: «수정요청은 일일이 따로 쓰는 거 아닌데 업무 추출이 각각 되거든. 체크해서 합쳐서 한가지 일로»
//   Q talk·Q mail 우측 패널이 같이 쓴다(후보 카드는 TaskCandidateCard 그대로 — 체크박스만 켠다).
//   - 선택 바: 1개 이상 고르면 나타남, 2개부터 «합쳐서 업무 만들기»
//   - AI 덩어리 제안(bundle_key 가 같은 pending 후보 2개+): «이 N개는 한 덩어리로 보여요 [합치기]» → 미리 체크된 창
//   - 창: 제목·담당·마감·설명(항목 글머리표) 미리보기 → POST /api/task-candidates/merge-register
//   AI 는 제안만, 확정은 사람이 한 번 누른다. 담당자 알림이 나가므로 되돌리기는 v1 없음 — 창이 안전장치.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import StandardModal from './StandardModal';
import ModalActionButton from './ModalActionButton';
import PlanQSelect from './PlanQSelect';
import CalendarPicker from './CalendarPicker';
import { mapApiError } from '../../utils/apiError';
import { mergeRegisterCandidates, type MergeRegisterResult } from '../../services/qtalk';
import type { CandidateData, CandidateMember } from './TaskCandidateCard';
import { hasTitleBlank } from './TaskCandidateCard';

interface Props {
  candidates: CandidateData[];            // 이 패널의 후보(처리 끝난 것 섞여도 됨 — pending 만 씀)
  selectedIds: number[];
  onChangeSelected: (ids: number[]) => void;
  members: CandidateMember[];
  onMerged: (candidateIds: number[], result: MergeRegisterResult) => void;
  /** 선택 바에 더 얹을 단추(확인 필요 › 업무 후보의 일괄 버리기·일괄 등록) — 합치기 단추 앞에 선다 */
  extraActions?: React.ReactNode;
  /** 합칠 수 없는 선택이면 그 까닭(예: 출처가 섞임) — 합치기 단추를 끄고 안내 줄에 적는다 */
  mergeBlockedReason?: string | null;
}

const NO_ASSIGNEE = 0;
const ymd = (v?: string | null) => (v ? String(v).slice(0, 10) : '');

// 서버 mergedDefaults 와 같은 규칙 — 담당자는 모두 같을 때만, 마감은 가장 이른 날
function defaultsOf(list: CandidateData[]) {
  const assignees = new Set(list.map((c) => c.guessed_assignee?.user_id ?? null));
  const dues = list.map((c) => ymd(c.guessed_due_date)).filter(Boolean).sort();
  return {
    assigneeId: assignees.size === 1 && !assignees.has(null) ? [...assignees][0] : null,
    dueDate: dues[0] || '',
    description: list.map((c) => {
      const d = (c.description || '').trim();
      return d ? `• ${c.title} — ${d}` : `• ${c.title}`;
    }).join('\n'),
  };
}

const CandidateMergeBar: React.FC<Props> = ({ candidates, selectedIds, onChangeSelected, members, onMerged, extraActions, mergeBlockedReason }) => {
  const { t } = useTranslation('common');
  const { t: tErr } = useTranslation('errors');
  const pending = useMemo(() => candidates.filter((c) => !c.status || c.status === 'pending'), [candidates]);
  // 고른 것 중 아직 남아 있는 것만(다른 곳에서 등록·삭제되면 빠진다)
  const selected = useMemo(() => pending.filter((c) => selectedIds.includes(c.id)), [pending, selectedIds]);

  // AI 덩어리 제안 — 같은 bundle_key 의 pending 후보 2개 이상
  const bundles = useMemo(() => {
    const m = new Map<string, CandidateData[]>();
    pending.forEach((c) => { if (c.bundle_key) m.set(c.bundle_key, [...(m.get(c.bundle_key) || []), c]); });
    return [...m.entries()].filter(([, l]) => l.length >= 2).map(([key, list]) => ({ key, list, title: list.find((c) => c.bundle_title)?.bundle_title || '' }));
  }, [pending]);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState<number | null>(null);
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [description, setDescription] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const dateRef = useRef<HTMLButtonElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mergeIds, setMergeIds] = useState<number[]>([]);

  const openDialog = (list: CandidateData[], suggestedTitle?: string) => {
    if (list.length < 2) return;
    const d = defaultsOf(list);
    setMergeIds(list.map((c) => c.id));
    setTitle(suggestedTitle || (t('candidate.mergeBox.defaultTitle', { first: list[0].title, count: list.length - 1, defaultValue: '{{first}} 외 {{count}}건' }) as string));
    setAssigneeId(d.assigneeId);
    setStartDate('');
    setDueDate(d.dueDate);
    setDescription(d.description);
    setError(null);
    setOpen(true);
  };

  // 창이 열린 동안 후보가 사라지면(다른 사람이 처리) 창을 닫는다 — 없는 후보로 보내면 409 뿐이다
  useEffect(() => {
    if (open && mergeIds.some((id) => !pending.some((c) => c.id === id))) setOpen(false);
  }, [open, mergeIds, pending]);

  const assigneeOptions = useMemo(() => {
    const opts: { value: number; label: string }[] = [{ value: NO_ASSIGNEE, label: t('candidate.noAssignee', { defaultValue: '담당 미정' }) as string }];
    members.forEach((m) => opts.push({ value: m.user_id, label: m.name }));
    pending.forEach((c) => {
      const ga = c.guessed_assignee;
      if (ga?.user_id && !opts.some((o) => o.value === ga.user_id)) opts.push({ value: ga.user_id, label: ga.name });
    });
    return opts;
  }, [members, pending, t]);
  const selectedAssignee = assigneeOptions.find((o) => o.value === (assigneeId ?? NO_ASSIGNEE)) || assigneeOptions[0];

  const periodLabel = (() => {
    const fmt = (s: string) => (s.length >= 10 ? `${s.slice(5, 7)}/${s.slice(8, 10)}` : '');
    if (!startDate && !dueDate) return '';
    if (startDate && dueDate && startDate !== dueDate) return `${fmt(startDate)} ~ ${fmt(dueDate)}`;
    return fmt(dueDate || startDate);
  })();

  const submit = async () => {
    if (submitting || !title.trim() || hasTitleBlank(title) || mergeIds.length < 2) return;
    setSubmitting(true); setError(null);
    try {
      const out = await mergeRegisterCandidates({
        candidate_ids: mergeIds, title: title.trim(), description,
        assignee_id: assigneeId, start_date: startDate || null, due_date: dueDate || null,
      });
      setOpen(false);
      onChangeSelected(selectedIds.filter((id) => !mergeIds.includes(id)));
      onMerged(mergeIds, out);
    } catch (e) {
      setError(mapApiError(e, tErr));
    } finally { setSubmitting(false); }
  };

  return (
    <>
      {bundles.map((b) => (
        <Suggest key={b.key} data-testid="candidate-bundle-suggest">
          <SuggestText>
            {t('candidate.mergeBox.suggest', { count: b.list.length, defaultValue: 'Cue: 이 {{count}}개는 한 가지 일로 보여요' }) as string}
            {b.title && <SuggestTitle> · {b.title}</SuggestTitle>}
          </SuggestText>
          <SuggestBtn type="button" onClick={() => { onChangeSelected(b.list.map((c) => c.id)); openDialog(b.list, b.title); }}>
            {t('candidate.mergeBox.suggestAction', { defaultValue: '합치기' }) as string}
          </SuggestBtn>
        </Suggest>
      ))}

      {selected.length > 0 && (
        <Bar data-testid="candidate-merge-bar">
          {/* 글줄(개수·안내)과 단추 줄을 나눈다 — 자리가 모자라면 단추가 아래 줄로 내려가고 글은 패널 폭을 다 쓴다.
              (2026-12-08 Irene «한줄로 긴 문장이 개판»: 안내가 flex:1·min-width:0 이라 단추에 밀려 14px 로 눌려 글자가 19줄로 세로로 쌓였다) */}
          <BarText $hint={selected.length < 2 || !!mergeBlockedReason}>
            <BarCount>{t('candidate.mergeBox.selected', { count: selected.length, defaultValue: '{{count}}개 선택' }) as string}</BarCount>
            {selected.length < 2 && <BarHint>{t('candidate.mergeBox.needTwo', { defaultValue: '2개 이상 고르면 하나로 합칠 수 있어요' }) as string}</BarHint>}
            {selected.length >= 2 && mergeBlockedReason && <BarHint data-testid="candidate-merge-blocked">{mergeBlockedReason}</BarHint>}
          </BarText>
          <BarActions>
            <BarClear type="button" onClick={() => onChangeSelected([])}>{t('candidate.mergeBox.clear', { defaultValue: '선택 해제' }) as string}</BarClear>
            {extraActions}
            <BarPrimary type="button" data-testid="candidate-merge-open" disabled={selected.length < 2 || !!mergeBlockedReason} onClick={() => openDialog(selected)}>
              {t('candidate.mergeBox.open', { defaultValue: '합쳐서 업무 만들기' }) as string}
            </BarPrimary>
          </BarActions>
        </Bar>
      )}

      <StandardModal open={open} onClose={() => !submitting && setOpen(false)} size="md"
        title={t('candidate.mergeBox.title', { count: mergeIds.length, defaultValue: '후보 {{count}}개를 업무 하나로' }) as string}
        footer={(
          <>
            <ModalActionButton onClick={() => setOpen(false)} disabled={submitting}>{t('candidate.mergeBox.cancel', { defaultValue: '취소' }) as string}</ModalActionButton>
            <ModalActionButton variant="primary" data-testid="candidate-merge-submit" onClick={submit} disabled={submitting || !title.trim() || hasTitleBlank(title)}>
              {submitting ? (t('candidate.mergeBox.submitting', { defaultValue: '만드는 중…' }) as string) : (t('candidate.mergeBox.submit', { defaultValue: '업무 만들기' }) as string)}
            </ModalActionButton>
          </>
        )}>
        <Field>
          <Label htmlFor="cand-merge-title">{t('candidate.mergeBox.titleLabel', { defaultValue: '업무 제목' }) as string}</Label>
          {/* draft-exempt: 열 때마다 후보에서 다시 채우는 확정 창 — 닫아도 후보는 그대로 남아 다시 열면 같은 값 */}
          <Input id="cand-merge-title" value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
          {hasTitleBlank(title) && <BlankLine>{t('candidate.titleBlank', { defaultValue: '제목의 [   ] 에 무엇을 할지 채워야 등록할 수 있어요' }) as string}</BlankLine>}
        </Field>
        <Row>
          <Field>
            <Label>{t('candidate.assignee', { defaultValue: '담당' }) as string}</Label>
            <PlanQSelect size="sm" value={selectedAssignee} options={assigneeOptions}
              onChange={(v) => { const n = (v as { value: number })?.value; setAssigneeId(n === NO_ASSIGNEE || n === undefined ? null : n); }} />
          </Field>
          <Field>
            <Label>{t('candidate.period', { defaultValue: '기간' }) as string}</Label>
            <DateTrigger ref={dateRef} type="button" $empty={!periodLabel} onClick={() => setPickerOpen(true)}>
              {periodLabel || (t('candidate.datePlaceholder', { defaultValue: '날짜 선택' }) as string)}
            </DateTrigger>
            {pickerOpen && (
              <CalendarPicker isOpen anchorRef={dateRef} startDate={startDate || dueDate} endDate={dueDate || startDate}
                onRangeSelect={(s, e) => { setStartDate(s || ''); setDueDate(e || ''); }} onClose={() => setPickerOpen(false)} />
            )}
          </Field>
        </Row>
        <Field>
          <Label htmlFor="cand-merge-desc">{t('candidate.mergeBox.descLabel', { defaultValue: '할 일 목록 (업무 설명에 들어갑니다)' }) as string}</Label>
          {/* draft-exempt: 열 때마다 후보에서 다시 채우는 확정 창 — 닫아도 후보는 그대로 남아 다시 열면 같은 값 */}
          <Textarea id="cand-merge-desc" value={description} rows={Math.min(10, Math.max(3, mergeIds.length + 1))} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {error && <ErrorLine role="alert">{error}</ErrorLine>}
      </StandardModal>
    </>
  );
};

export default CandidateMergeBar;

const Suggest = styled.div`
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px;
  padding: 8px 10px; border-radius: 8px; background: #FFF1F2; border: 1px solid #FECDD3;
`;
const SuggestText = styled.div`flex: 1 1 160px; min-width: 0; font-size: 0.75rem; font-weight: 600; color: #9F1239; line-height: 1.4; word-break: keep-all; overflow-wrap: anywhere;`;
const SuggestTitle = styled.span`font-weight: 500; color: #BE123C;`;
const SuggestBtn = styled.button`
  flex-shrink: 0; margin-left: auto; white-space: nowrap; padding: 5px 12px; border-radius: 6px; border: 1px solid #FDA4AF; background: #FFF;
  color: #BE123C; font-size: 0.75rem; font-weight: 700; cursor: pointer; &:hover { background: #FFE4E6; }
`;
const Bar = styled.div`
  position: sticky; top: 0; z-index: 2;
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-bottom: 10px;
  padding: 8px 10px; border-radius: 8px; background: #F0FDFA; border: 1px solid #99F6E4;
`;
// 안내가 있으면 글줄이 최소 200px 를 요구한다 — 패널이 좁으면(데스크탑 291px·태블릿 391px) 단추가 아래 줄로 내려간다
const BarText = styled.div<{ $hint: boolean }>`
  flex: ${(p) => (p.$hint ? '1 1 200px' : '1 1 auto')}; min-width: 0;
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px;
`;
const BarActions = styled.div`display: flex; align-items: center; gap: 4px; margin-left: auto; min-width: 0; flex-wrap: wrap; justify-content: flex-end;`;
const BarCount = styled.span`font-size: 0.75rem; font-weight: 700; color: #0F766E; white-space: nowrap;`;
const BarHint = styled.span`font-size: 0.6875rem; color: #64748B; line-height: 1.4; word-break: keep-all; overflow-wrap: anywhere;`;
const BarClear = styled.button`
  white-space: nowrap;
  padding: 5px 10px; border: none; background: transparent; color: #64748B; font-size: 0.75rem; font-weight: 500; cursor: pointer;
  &:hover { color: #0F172A; }
`;
const BarPrimary = styled.button`
  white-space: nowrap;
  padding: 6px 12px; background: #14B8A6; color: #FFF; border: none; border-radius: 6px;
  font-size: 0.75rem; font-weight: 700; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; } &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Row = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 10px; @media (max-width: 480px) { grid-template-columns: 1fr; }`;
const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const Input = styled.input`
  height: 36px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.875rem; font-family: inherit; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const Textarea = styled.textarea`
  padding: 10px 12px; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; font-family: inherit; color: #0F172A;
  line-height: 1.6; resize: vertical; &:focus { outline: none; border-color: #14B8A6; }
`;
const DateTrigger = styled.button<{ $empty?: boolean }>`
  height: 36px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 6px; font-size: 0.8125rem; font-family: inherit; font-weight: 500;
  color: ${(p) => (p.$empty ? '#94A3B8' : '#0F172A')}; background: #FFF; cursor: pointer; text-align: left;
  &:hover { border-color: #CBD5E1; } &:focus { outline: none; border-color: #14B8A6; }
`;
const BlankLine = styled.div`font-size: 0.6875rem; font-weight: 600; color: #C2410C;`;
const ErrorLine = styled.div`font-size: 0.75rem; color: #DC2626;`;
