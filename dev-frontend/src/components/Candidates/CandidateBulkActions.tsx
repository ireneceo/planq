// 확인 필요 › 업무 후보 — 체크한 후보를 한꺼번에 정리 (2026-12-14 Irene «전체 삭제 수정 담당자지정 등 체크해서 설정하는 기능»)
//
//   합치기 바(CandidateMergeBar)의 선택 줄에 단추 두 개를 얹는다 — 바를 새로 그리지 않는다.
//   - [버리기 ▾] 사유 4개 → 확인창(몇 개를 버리는지) → 후보마다 기존 POST /api/task-candidates/:id/reject
//   - [한꺼번에 등록] 창: 담당·기간을 «후보에 적힌 대로» 또는 하나로 정해 → 후보마다 기존 POST /:id/register
//     (각각 업무 하나씩 — 하나로 합치기는 옆 [합쳐서 업무 만들기])
//   ★ 새 서버 문은 없다 — 후보마다 같은 처리 문이라 권한·감사·알림·실시간 신호가 카드 한 장 처리와 같다.
//   ★ 후보의 추정 담당·마감(AI 추정)을 고쳐 쓰지 않는다 — 추정과 고른 값의 차이는 등록 때 edited 로 남는다(2-C R9).
//   ★ 제목에 빈칸 «[   ]» 이 남은 후보는 한꺼번에 등록하지 않는다(카드에서 채워서 등록).
import React, { useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import StandardModal from '../Common/StandardModal';
import ModalActionButton from '../Common/ModalActionButton';
import PlanQSelect from '../Common/PlanQSelect';
import CalendarPicker from '../Common/CalendarPicker';
import ConfirmDialog from '../Common/ConfirmDialog';
import FloatingMenu from '../Common/FloatingMenu';
import { REJECT_REASONS, hasTitleBlank } from '../Common/TaskCandidateCard';
import type { CandidateMember, RejectReason } from '../Common/TaskCandidateCard';
import type { InboxCandidate } from './CandidateInbox';

export interface BulkOutcome { done: number[]; gone: number[]; failed: number[] }

interface Props {
  selected: InboxCandidate[];
  members: CandidateMember[];
  /** 처리 끝 — 처리된 id(빼기)·사라진 id(남이 먼저 처리)·실패 id(남김) */
  onFinished: (kind: 'reject' | 'delete' | 'register', out: BulkOutcome) => void;
}

const KEEP = -1;          // 후보에 적힌 대로
const NO_ASSIGNEE = 0;    // 담당 미정

async function runEach(ids: number[], path: string, body: (id: number) => unknown): Promise<BulkOutcome> {
  const out: BulkOutcome = { done: [], gone: [], failed: [] };
  // 차례로 보낸다 — 한꺼번에 쏘면 같은 사람·같은 출처 알림·감사가 겹쳐 순서가 뒤섞이고 일반 한도(분당 100)에 걸린다
  for (const id of ids) {
    try {
      const r = await apiFetch(`/api/task-candidates/${id}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(id)) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.success) out.done.push(id);
      else if (r.status === 409 || (r.status === 404 && j?.message === 'candidate_not_found')) out.gone.push(id);
      else out.failed.push(id);
    } catch { out.failed.push(id); }
  }
  return out;
}

const CandidateBulkActions: React.FC<Props> = ({ selected, members, onFinished }) => {
  const { t } = useTranslation('common');
  const [busy, setBusy] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [confirmReason, setConfirmReason] = useState<RejectReason | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [regOpen, setRegOpen] = useState(false);
  const [assignee, setAssignee] = useState<number>(KEEP);
  const [dateMode, setDateMode] = useState<'keep' | 'set'>('keep');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const dateRef = useRef<HTMLButtonElement | null>(null);

  const reasonLabel = (r: RejectReason) => t(`candidate.rejectReason.${r}`, { defaultValue: { done: '이미 함', not_task: '업무 아님', duplicate: '중복', other: '기타' }[r] }) as string;

  const registrable = useMemo(() => selected.filter((c) => !hasTitleBlank(c.title)), [selected]);
  const blankCount = selected.length - registrable.length;

  const assigneeOptions = useMemo(() => {
    const opts: { value: number; label: string }[] = [
      { value: KEEP, label: t('candidate.bulk.keepAssignee', { defaultValue: '후보에 적힌 대로' }) as string },
      { value: NO_ASSIGNEE, label: t('candidate.noAssignee', { defaultValue: '담당 미정' }) as string },
    ];
    members.forEach((m) => opts.push({ value: m.user_id, label: m.name }));
    return opts;
  }, [members, t]);
  const assigneeValue = assigneeOptions.find((o) => o.value === assignee) || assigneeOptions[0];

  const periodLabel = (() => {
    const fmt = (s: string) => (s.length >= 10 ? `${s.slice(5, 7)}/${s.slice(8, 10)}` : '');
    if (!startDate && !dueDate) return '';
    if (startDate && dueDate && startDate !== dueDate) return `${fmt(startDate)} ~ ${fmt(dueDate)}`;
    return fmt(dueDate || startDate);
  })();

  const doReject = async (reason: RejectReason) => {
    setConfirmReason(null);
    if (busy) return;
    setBusy(true);
    try {
      const out = await runEach(selected.map((c) => c.id), 'reject', () => ({ reason }));
      onFinished('reject', out);
    } finally { setBusy(false); }
  };

  // 휴지통 — 카드의 휴지통과 같은 처리(사유 «기타» 로 바로 버림)를 고른 후보 전부에. 여러 개라 확인창 한 번(2026-12-21 Irene «등록·버리기 옆에도 통합 버리기 휴지통»)
  const doDelete = async () => {
    setConfirmDelete(false);
    if (busy) return;
    setBusy(true);
    try {
      const out = await runEach(selected.map((c) => c.id), 'reject', () => ({ reason: 'other' }));
      onFinished('delete', out);
    } finally { setBusy(false); }
  };

  const openRegister = () => {
    setAssignee(KEEP); setDateMode('keep'); setStartDate(''); setDueDate('');
    setRegOpen(true);
  };

  const doRegister = async () => {
    if (busy || !registrable.length) return;
    setBusy(true);
    try {
      const byId = new Map(registrable.map((c) => [c.id, c]));
      // 카드의 [등록] 과 같은 값을 보낸다 — 카드는 «담당 미정» 이면 null 을 보내므로 «적힌 대로» 도 추정값(없으면 null)을 직접 싣는다
      //   (안 보내면 서버는 담당을 «나» 로 채운다 — 카드 한 장 처리와 결과가 달라진다)
      const out = await runEach(registrable.map((c) => c.id), 'register', (id) => {
        const c = byId.get(id);
        return {
          assignee_id: assignee === KEEP ? (c?.guessed_assignee?.id ?? null) : (assignee === NO_ASSIGNEE ? null : assignee),
          start_date: dateMode === 'set' ? (startDate || null) : null,
          due_date: dateMode === 'set' ? (dueDate || null) : (c?.guessed_due_date ? String(c.guessed_due_date).slice(0, 10) : null),
        };
      });
      setRegOpen(false);
      onFinished('register', out);
    } finally { setBusy(false); }
  };

  return (
    <>
      <ReasonWrap>
        <BarBtn type="button" data-testid="candidate-bulk-reject" disabled={busy || !selected.length}
          aria-haspopup="menu" aria-expanded={reasonOpen} onClick={() => setReasonOpen((v) => !v)}>
          {t('candidate.discard', { defaultValue: '버리기' }) as string} ▾
        </BarBtn>
        {reasonOpen && (
          <FloatingMenu onDismiss={() => setReasonOpen(false)}>
            <ReasonMenu role="menu">
              {REJECT_REASONS.map((r) => (
                <ReasonItem key={r} type="button" role="menuitem" data-testid={`candidate-bulk-reject-${r}`}
                  onClick={() => { setReasonOpen(false); setConfirmReason(r); }}>
                  {reasonLabel(r)}
                </ReasonItem>
              ))}
            </ReasonMenu>
          </FloatingMenu>
        )}
      </ReasonWrap>
      <BarBtn type="button" data-testid="candidate-bulk-register" disabled={busy || !selected.length} onClick={openRegister}>
        {t('candidate.bulk.registerOpen', { defaultValue: '한꺼번에 등록' }) as string}
      </BarBtn>
      <TrashBtn type="button" data-testid="candidate-bulk-delete" disabled={busy || !selected.length}
        aria-label={t('candidate.bulk.quickDelete', { defaultValue: '고른 후보 한꺼번에 삭제' }) as string}
        title={t('candidate.bulk.quickDelete', { defaultValue: '고른 후보 한꺼번에 삭제' }) as string}
        onClick={() => setConfirmDelete(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        </svg>
      </TrashBtn>

      <ConfirmDialog
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={doDelete}
        variant="danger"
        title={t('candidate.bulk.quickDeleteTitle', { count: selected.length, defaultValue: '후보 {{count}}개를 삭제할까요?' }) as string}
        message={t('candidate.bulk.quickDeleteMessage', { defaultValue: '사유를 묻지 않고 바로 버립니다.' }) as string}
        confirmText={t('candidate.bulk.quickDeleteConfirm', { count: selected.length, defaultValue: '{{count}}개 삭제' }) as string}
      />

      <ConfirmDialog
        isOpen={!!confirmReason}
        onClose={() => setConfirmReason(null)}
        onConfirm={() => confirmReason && doReject(confirmReason)}
        variant="danger"
        title={t('candidate.bulk.rejectTitle', { count: selected.length, defaultValue: '후보 {{count}}개를 버릴까요?' }) as string}
        message={t('candidate.bulk.rejectMessage', { reason: confirmReason ? reasonLabel(confirmReason) : '', defaultValue: '사유 «{{reason}}» 로 버립니다. 버린 후보는 목록에서 빠지고 되돌릴 수 없어요.' }) as string}
        confirmText={t('candidate.bulk.rejectConfirm', { count: selected.length, defaultValue: '{{count}}개 버리기' }) as string}
      />

      <StandardModal open={regOpen} onClose={() => !busy && setRegOpen(false)} size="md"
        title={t('candidate.bulk.registerTitle', { count: registrable.length, defaultValue: '후보 {{count}}개를 각각 업무로 등록' }) as string}
        footer={(
          <>
            <ModalActionButton onClick={() => setRegOpen(false)} disabled={busy}>{t('candidate.mergeBox.cancel', { defaultValue: '취소' }) as string}</ModalActionButton>
            <ModalActionButton variant="primary" data-testid="candidate-bulk-register-submit" onClick={doRegister} disabled={busy || !registrable.length}>
              {busy ? (t('candidate.bulk.registering', { defaultValue: '등록하는 중…' }) as string)
                : (t('candidate.bulk.registerSubmit', { count: registrable.length, defaultValue: '{{count}}개 등록' }) as string)}
            </ModalActionButton>
          </>
        )}>
        <Hint>{t('candidate.bulk.registerHint', { defaultValue: '후보마다 업무가 하나씩 생깁니다. 하나로 묶으려면 [합쳐서 업무 만들기] 를 쓰세요.' }) as string}</Hint>
        <Row>
          <Field>
            <Label>{t('candidate.assignee', { defaultValue: '담당' }) as string}</Label>
            <PlanQSelect size="sm" value={assigneeValue} options={assigneeOptions}
              onChange={(v) => { const n = (v as { value: number })?.value; setAssignee(n === undefined ? KEEP : n); }} />
          </Field>
          <Field>
            <Label>{t('candidate.period', { defaultValue: '기간' }) as string}</Label>
            <DateTrigger ref={dateRef} type="button" $empty={dateMode === 'keep' || !periodLabel} data-testid="candidate-bulk-date"
              onClick={() => { setDateMode('set'); setPickerOpen(true); }}>
              {dateMode === 'keep'
                ? (t('candidate.bulk.keepDate', { defaultValue: '후보에 적힌 대로' }) as string)
                : (periodLabel || (t('candidate.bulk.noDate', { defaultValue: '날짜 없음' }) as string))}
            </DateTrigger>
            {dateMode === 'set' && (
              <KeepLink type="button" onClick={() => { setDateMode('keep'); setStartDate(''); setDueDate(''); }}>
                {t('candidate.bulk.backToKeep', { defaultValue: '후보에 적힌 대로 두기' }) as string}
              </KeepLink>
            )}
            {pickerOpen && (
              <CalendarPicker isOpen anchorRef={dateRef} startDate={startDate || dueDate} endDate={dueDate || startDate}
                onRangeSelect={(s, e) => { setStartDate(s || ''); setDueDate(e || ''); }} onClose={() => setPickerOpen(false)} />
            )}
          </Field>
        </Row>
        <TitleList data-testid="candidate-bulk-list">
          {selected.map((c) => (
            <TitleItem key={c.id} $skip={hasTitleBlank(c.title)}>
              {c.title}
              {hasTitleBlank(c.title) && <SkipTag>{t('candidate.bulk.skipBlank', { defaultValue: '빈칸 — 카드에서 채워서 등록' }) as string}</SkipTag>}
            </TitleItem>
          ))}
        </TitleList>
        {blankCount > 0 && (
          <SkipLine data-testid="candidate-bulk-skip">
            {t('candidate.bulk.skipCount', { count: blankCount, defaultValue: '제목에 빈칸 [   ] 이 있는 {{count}}개는 빼고 등록해요' }) as string}
          </SkipLine>
        )}
      </StandardModal>
    </>
  );
};

export default CandidateBulkActions;

const BarBtn = styled.button`
  white-space: nowrap; padding: 5px 10px; border: 1px solid #CBD5E1; border-radius: 6px; background: #FFF;
  color: #334155; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; } &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { min-height: 44px; }
`;
// 카드 휴지통(TaskCandidateCard TrashBtn)과 같은 아이콘·색 — 높이는 같은 줄 버튼에 맞춰 늘린다(stretch), 테두리는 BarBtn 과 같게
const TrashBtn = styled.button`
  flex-shrink: 0; width: 30px; align-self: stretch; padding: 0; /* 높이는 같은 줄 BarBtn 에 맞춰 늘린다(stretch) — 따로 숫자를 두지 않는다(UI 규격 래칫) */ display: inline-flex; align-items: center; justify-content: center;
  background: #FFF; border: 1px solid #CBD5E1; border-radius: 6px; color: #94A3B8; cursor: pointer;
  &:hover:not(:disabled) { color: #EF4444; background: #FEF2F2; border-color: #FECACA; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { width: 44px; height: 44px; }
`;
const ReasonWrap = styled.span`position: relative; display: inline-flex;`;
const ReasonMenu = styled.div`
  min-width: 140px; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12); padding: 4px; display: flex; flex-direction: column; z-index: 1000;
`;
const ReasonItem = styled.button`
  text-align: left; padding: 8px 10px; min-height: 36px; background: transparent; border: none; border-radius: 6px;
  font-size: 0.8125rem; color: #0F172A; cursor: pointer;
  &:hover { background: #F1F5F9; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const Hint = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; margin-bottom: 12px;`;
const Row = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 10px; @media (max-width: 480px) { grid-template-columns: 1fr; }`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; min-width: 0;`;
const Label = styled.label`font-size: 0.75rem; font-weight: 600; color: #475569;`;
const DateTrigger = styled.button<{ $empty?: boolean }>`
  height: 36px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 6px; font-size: 0.8125rem; font-family: inherit; font-weight: 500;
  color: ${(p) => (p.$empty ? '#94A3B8' : '#0F172A')}; background: #FFF; cursor: pointer; text-align: left;
  &:hover { border-color: #CBD5E1; } &:focus { outline: none; border-color: #14B8A6; }
`;
const KeepLink = styled.button`
  align-self: flex-start; background: none; border: none; padding: 0; font-size: 0.6875rem; color: #0F766E; cursor: pointer;
  &:hover { text-decoration: underline; }
`;
const TitleList = styled.ul`
  margin: 14px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px;
  max-height: 220px; overflow-y: auto; border-top: 1px solid #F1F5F9; padding-top: 10px;
`;
const TitleItem = styled.li<{ $skip?: boolean }>`
  font-size: 0.8125rem; color: ${(p) => (p.$skip ? '#94A3B8' : '#0F172A')}; line-height: 1.5;
  text-decoration: ${(p) => (p.$skip ? 'line-through' : 'none')}; word-break: break-word;
`;
const SkipTag = styled.span`margin-left: 6px; font-size: 0.6875rem; font-weight: 600; color: #C2410C; display: inline-block; text-decoration: none;`;
const SkipLine = styled.div`margin-top: 8px; font-size: 0.75rem; font-weight: 600; color: #C2410C;`;
