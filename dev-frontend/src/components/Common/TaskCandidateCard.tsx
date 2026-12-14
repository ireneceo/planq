// 공유 업무 후보 카드 (사이클 N+88 통일) — Q Talk · Q mail · Q Note 공통.
//   기존 QTalk/CandidateEditCard 를 일반화: 타입 generic + i18n 'common' ns. 페이지는 API 만 wiring.
//   30년차 원칙: LLM 추출은 hint, 등록 직전 제목·담당·마감 인라인 편집. 담당≠본인 → "요청", 본인/미정 → "등록".
import React, { useState, useMemo, useRef } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect from './PlanQSelect';
import CalendarPicker from './CalendarPicker';
import FloatingMenu from './FloatingMenu';

// 버린 사유 — 서버 화이트리스트와 같은 순서(task_extractor.REJECT_REASONS · 2-C R9)
export const REJECT_REASONS = ['done', 'not_task', 'duplicate', 'other'] as const;
export type RejectReason = typeof REJECT_REASONS[number];

export interface CandidateData {
  id: number;
  title: string;
  description?: string | null;
  guessed_assignee?: { user_id: number; name: string } | null;
  guessed_due_date?: string | null;
  similar_task_id?: number | null;
  // #298 — "이전 후보 보기" 로 함께 내려오는 처리 완료 후보. 없으면(=pending) 기존 편집 카드.
  status?: 'pending' | 'registered' | 'merged' | 'rejected';
  // AI 덩어리 제안(2026-12-07 · docs/TASK_CANDIDATE_MERGE_DESIGN.md B) — 같은 값끼리 한 가지 일로 보인다는 뜻. 합치기는 사람이 확정.
  bundle_key?: string | null;
  bundle_title?: string | null;
}
export interface CandidateMember { user_id: number; name: string }
export interface RegisterOverrides {
  title: string;
  assignee_id: number | null;
  start_date: string | null;
  due_date: string | null;
}
interface Props {
  candidate: CandidateData;
  members: CandidateMember[];
  myUserId?: number;
  onRegister: (id: number, overrides: RegisterOverrides) => void;
  onMerge?: (id: number) => void;
  onReject: (id: number) => void;
  busy?: boolean; // 부모가 제출 중 표시
  // 합치기 체크박스(CandidateMergeBar 와 같이) — onToggleSelect 를 주면 제목 왼쪽에 체크박스가 생긴다
  selected?: boolean;
  onToggleSelect?: (id: number) => void;
  // 2-C «확인 필요 > 업무 후보» 갈래 (PHASE2_2C_CANDIDATES_DESIGN.md R10) — 주지 않으면 종전 카드 그대로
  /** 제목 위 한 줄(출처·경과일·원문 보기·정리 책임자) */
  header?: React.ReactNode;
  /** false 면 처리 버튼을 숨긴다(볼 수만 있는 사람 — 서버 can_act) */
  canAct?: boolean;
  /** 주면 [버리기 ▾] 가 사유 4개 메뉴를 연다(고르면 즉시 버린다 — 메뉴가 한 단계 확인 역할) */
  onRejectReason?: (id: number, reason: RejectReason) => void;
  /** 비슷한 업무 제목 — 주면 [기존 업무에 합치기] 와 그 제목 줄을 보인다 */
  similarTitle?: string | null;
  /** 주면 제목 줄 오른쪽에 휴지통 아이콘 — 누르면 사유 묻지 않고 바로 버린다(2026-12-14 Irene «바로 누르면 삭제되는 아이콘») */
  onQuickDelete?: (id: number) => void;
}

const NO_ASSIGNEE = 0;

// 추출기가 «무엇을» 모를 때 제목에 남기는 빈칸 «[   ]» (task_extractor 규칙 5) — 채우기 전에는 등록하지 않는다.
//   (2026-12-14 Irene «[   ] 작성 이런 이름이 있어» — 빈칸이 그대로 업무 이름이 되던 것)
export const hasTitleBlank = (title: string | null | undefined) => /\[\s*\]/.test(String(title || ''));

const TaskCandidateCard: React.FC<Props> = ({ candidate, members, myUserId, onRegister, onMerge, onReject, busy, selected, onToggleSelect, header, canAct = true, onRejectReason, similarTitle, onQuickDelete }) => {
  const { t } = useTranslation('common');
  const [title, setTitle] = useState<string>(candidate.title || '');
  const [assigneeId, setAssigneeId] = useState<number | null>(candidate.guessed_assignee?.user_id ?? null);
  const [startDate, setStartDate] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>(candidate.guessed_due_date || '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const dateAnchorRef = useRef<HTMLButtonElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const doneState = candidate.status && candidate.status !== 'pending' ? candidate.status : null;

  const assigneeOptions = useMemo(() => {
    const opts: { value: number; label: string }[] = [{ value: NO_ASSIGNEE, label: t('candidate.noAssignee', { defaultValue: '담당 미정' }) as string }];
    members.forEach((m) => opts.push({ value: m.user_id, label: m.name }));
    // #90 — standalone 대화는 members 가 비어있어도 자동추출이 담당자를 해석할 수 있음.
    //   guessed_assignee 가 members 에 없으면 옵션에 보강해 화면 표시·등록 가능하게.
    const ga = candidate.guessed_assignee;
    if (ga && ga.user_id && !opts.some((o) => o.value === ga.user_id)) {
      opts.push({ value: ga.user_id, label: ga.name });
    }
    return opts;
  }, [members, t, candidate.guessed_assignee]);
  const selectedAssignee = useMemo(
    () => assigneeOptions.find((o) => o.value === (assigneeId ?? NO_ASSIGNEE)) || assigneeOptions[0],
    [assigneeOptions, assigneeId],
  );

  const buttonMode: 'register' | 'request' = (assigneeId !== null && myUserId != null && assigneeId !== myUserId) ? 'request' : 'register';
  const titleBlank = hasTitleBlank(title);
  const disabled = submitting || !!busy || !title.trim() || titleBlank;

  const handleSubmit = () => {
    if (disabled) return;
    setSubmitting(true);
    try {
      onRegister(candidate.id, { title: title.trim(), assignee_id: assigneeId, start_date: startDate || null, due_date: dueDate || null });
    } finally { setSubmitting(false); }
  };

  const periodLabel = (() => {
    const fmt = (s: string) => s.length >= 10 ? `${s.slice(5, 7)}/${s.slice(8, 10)}` : '';
    if (!startDate && !dueDate) return '';
    if (startDate && dueDate && startDate !== dueDate) return `${fmt(startDate)} ~ ${fmt(dueDate)}`;
    return fmt(dueDate || startDate);
  })();

  // #298 — 이미 처리된 후보(등록·병합·반려)는 **읽기 전용 기록**이다.
  //   "이전 후보 보기" 로만 나타나며, 다시 등록·삭제할 수 있으면 안 된다(중복 등록·기록 파괴).
  if (doneState) {
    return (
      <Card $muted>
        <DoneRow>
          <DoneBadge $state={doneState}>{t(`candidate.state.${doneState}`, { defaultValue: doneState }) as string}</DoneBadge>
          <DoneTitle>{candidate.title}</DoneTitle>
        </DoneRow>
        {candidate.description && <Desc>{candidate.description}</Desc>}
      </Card>
    );
  }

  return (
    <Card $selected={!!selected}>
      {header}
      <TitleRow>
        {onToggleSelect && (
          <SelectBox type="checkbox" checked={!!selected} onChange={() => onToggleSelect(candidate.id)}
            data-testid="candidate-select" aria-label={t('candidate.mergeBox.selectOne', { defaultValue: '합칠 후보로 고르기' }) as string} />
        )}
        <TitleInput value={title} onChange={(e) => setTitle(e.target.value)} readOnly={!canAct} $blank={titleBlank}
          data-testid="candidate-title" aria-invalid={titleBlank || undefined}
          placeholder={t('candidate.titlePlaceholder', { defaultValue: '업무 제목' }) as string} spellCheck={false} />
        {canAct && onQuickDelete && (
          <TrashBtn type="button" data-testid="candidate-quick-delete" disabled={!!busy}
            aria-label={t('candidate.quickDelete', { defaultValue: '이 후보 바로 삭제' }) as string}
            title={t('candidate.quickDelete', { defaultValue: '이 후보 바로 삭제' }) as string}
            onClick={() => onQuickDelete(candidate.id)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </TrashBtn>
        )}
      </TitleRow>
      {titleBlank && canAct && (
        <BlankHint data-testid="candidate-title-blank">
          {t('candidate.titleBlank', { defaultValue: '제목의 [   ] 에 무엇을 할지 채워야 등록할 수 있어요' }) as string}
        </BlankHint>
      )}
      {candidate.description && <Desc>{candidate.description}</Desc>}

      <MetaRow>
        <MetaCol>
          <MetaLabel>{t('candidate.assignee', { defaultValue: '담당' }) as string}</MetaLabel>
          <PlanQSelect size="sm" value={selectedAssignee}
            onChange={(v) => { const next = (v as { value: number })?.value; setAssigneeId(next === NO_ASSIGNEE || next === undefined ? null : next); }}
            options={assigneeOptions} />
        </MetaCol>
        <MetaCol>
          <MetaLabel>{t('candidate.period', { defaultValue: '기간' }) as string}</MetaLabel>
          <DateTrigger ref={dateAnchorRef} type="button" onClick={() => setPickerOpen(true)} $empty={!periodLabel}>
            {periodLabel || (t('candidate.datePlaceholder', { defaultValue: '날짜 선택' }) as string)}
          </DateTrigger>
          {pickerOpen && (
            <CalendarPicker isOpen anchorRef={dateAnchorRef} startDate={startDate || dueDate} endDate={dueDate || startDate}
              onRangeSelect={(s, e) => { setStartDate(s || ''); setDueDate(e || ''); }} onClose={() => setPickerOpen(false)} />
          )}
        </MetaCol>
      </MetaRow>

      {candidate.similar_task_id && similarTitle === undefined && (
        <SimilarWarning>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          {t('candidate.similar', { defaultValue: '유사 업무 발견' }) as string}
        </SimilarWarning>
      )}

      {similarTitle && (
        <SimilarWarning data-testid="candidate-similar">
          {t('candidate.similarTo', { defaultValue: '비슷한 업무: {{title}}', title: similarTitle }) as string}
        </SimilarWarning>
      )}

      {canAct && (<Actions>
        <PrimaryBtn type="button" onClick={handleSubmit} disabled={disabled}>
          {buttonMode === 'request' ? t('candidate.request', { defaultValue: '요청' }) as string : t('candidate.register', { defaultValue: '등록' }) as string}
        </PrimaryBtn>
        {candidate.similar_task_id && onMerge && (similarTitle === undefined || similarTitle) && (
          <SecondaryBtn type="button" data-testid="candidate-merge" onClick={() => onMerge(candidate.id)}>
            {similarTitle ? t('candidate.mergeInto', { defaultValue: '기존 업무에 합치기' }) as string : t('candidate.merge', { defaultValue: '내용 추가' }) as string}
          </SecondaryBtn>
        )}
        {onRejectReason ? (
          <ReasonWrap>
            <GhostBtn type="button" data-testid="candidate-reject" aria-haspopup="menu" aria-expanded={reasonOpen}
              onClick={() => setReasonOpen((v) => !v)}>
              {t('candidate.discard', { defaultValue: '버리기' }) as string} ▾
            </GhostBtn>
            {reasonOpen && (
              <FloatingMenu onDismiss={() => setReasonOpen(false)}>
                <ReasonMenu role="menu" onMouseLeave={() => setReasonOpen(false)}>
                  {REJECT_REASONS.map((r) => (
                    <ReasonItem key={r} type="button" role="menuitem" data-testid={`candidate-reject-${r}`}
                      onClick={() => { setReasonOpen(false); onRejectReason(candidate.id, r); }}>
                      {t(`candidate.rejectReason.${r}`, { defaultValue: { done: '이미 함', not_task: '업무 아님', duplicate: '중복', other: '기타' }[r] }) as string}
                    </ReasonItem>
                  ))}
                </ReasonMenu>
              </FloatingMenu>
            )}
          </ReasonWrap>
        ) : (
          <GhostBtn type="button" onClick={() => onReject(candidate.id)} title={t('candidate.rejectHint', { defaultValue: '이 후보를 모두에게서 제거합니다 (개인 거절 아님)' }) as string}>{t('candidate.reject', { defaultValue: '삭제' }) as string}</GhostBtn>
        )}
      </Actions>)}
    </Card>
  );
};

export default TaskCandidateCard;

const Card = styled.div<{ $muted?: boolean; $selected?: boolean }>`
  background: ${p => p.$muted ? '#F8FAFC' : '#FFFFFF'}; border: 1px solid ${p => p.$selected ? '#14B8A6' : '#E2E8F0'}; border-radius: 10px;
  padding: 12px 14px; display: flex; flex-direction: column; gap: ${p => p.$muted ? '6px' : '10px'};
  & + & { margin-top: 10px; }
`;
// #298 — 처리 완료 후보의 읽기 전용 표시. 상태 색은 뱃지에만 (버튼 3톤 규칙과 충돌 없음).
const DoneRow = styled.div`display: flex; align-items: center; gap: 8px;`;
const DONE_TONE: Record<string, { bg: string; fg: string }> = {
  registered: { bg: '#F0FDFA', fg: '#0F766E' },
  merged: { bg: '#F0F9FF', fg: '#0284C7' },
  rejected: { bg: '#F8FAFC', fg: '#64748B' },
};
const DoneBadge = styled.span<{ $state: string }>`
  flex-shrink: 0;
  font-size: 0.625rem; font-weight: 700; border-radius: 999px; padding: 3px 8px;
  background: ${p => (DONE_TONE[p.$state] || DONE_TONE.rejected).bg};
  color: ${p => (DONE_TONE[p.$state] || DONE_TONE.rejected).fg};
`;
const DoneTitle = styled.div`
  font-size: 0.8125rem; font-weight: 600; color: #475569; line-height: 1.4;
  word-break: break-word;
`;
const TitleRow = styled.div`display: flex; align-items: center; gap: 8px; min-width: 0;`;
const SelectBox = styled.input`
  flex-shrink: 0; margin: 0; accent-color: #14B8A6; cursor: pointer; transform: scale(1.15);
`;
const TitleInput = styled.input<{ $blank?: boolean }>`
  font-size: 0.875rem; font-weight: 600; color: #0F172A;
  border: 1px solid ${(p) => (p.$blank ? '#FDBA74' : 'transparent')}; border-radius: 6px;
  padding: ${(p) => (p.$blank ? '6px 8px' : '6px 0')}; margin: 0;
  background: ${(p) => (p.$blank ? '#FFF7ED' : 'transparent')}; width: 100%; min-width: 0;
  &:hover { background: ${(p) => (p.$blank ? '#FFF7ED' : '#F8FAFC')}; padding: 6px 8px; margin: ${(p) => (p.$blank ? '0' : '0 -8px')}; }
  &:focus { outline: none; border-color: #14B8A6; background: #FFF; padding: 6px 8px; margin: ${(p) => (p.$blank ? '0' : '0 -8px')}; }
`;
const TrashBtn = styled.button`
  flex-shrink: 0; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 6px; color: #94A3B8; cursor: pointer;
  &:hover:not(:disabled) { color: #EF4444; background: #FEF2F2; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
  @media (max-width: 640px) { width: 44px; height: 44px; }  /* 폰 터치 44 */
`;
const BlankHint = styled.div`font-size: 0.6875rem; font-weight: 600; color: #C2410C; margin: -4px 0 0; line-height: 1.4;`;
const Desc = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.5; white-space: pre-wrap; word-break: break-word; padding: 0; margin: -4px 0 0;`;
const MetaRow = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 8px;`;
const MetaCol = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const MetaLabel = styled.label`font-size: 0.625rem; font-weight: 600; color: #94A3B8;`;
const DateTrigger = styled.button<{ $empty?: boolean }>`
  height: 36px; padding: 0 12px; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.8125rem; font-family: inherit; font-weight: 500;
  color: ${(p) => (p.$empty ? '#94A3B8' : '#0F172A')}; background: #FFF; cursor: pointer;
  text-align: left; display: flex; align-items: center; transition: border-color 0.15s;
  &:hover { border-color: #CBD5E1; } &:focus { outline: none; border-color: #14B8A6; }
`;
const SimilarWarning = styled.div`
  display: inline-flex; align-items: center; gap: 4px; font-size: 0.6875rem; font-weight: 600;
  color: #92400E; background: #FEF3C7; border-radius: 6px; padding: 3px 8px; width: fit-content;
`;
const Actions = styled.div`display: flex; gap: 6px; flex-wrap: wrap;`;
const PrimaryBtn = styled.button`
  padding: 6px 14px; background: #14B8A6; color: #FFFFFF; border: none; border-radius: 6px;
  font-size: 0.75rem; font-weight: 700; cursor: pointer; transition: background 0.15s;
  &:hover:not(:disabled) { background: #0D9488; } &:disabled { opacity: 0.5; cursor: not-allowed; }

  @media (max-width: 640px) { min-height: 44px; }  /* 폰 터치 44 (2-C R10) */
`;
const SecondaryBtn = styled.button`
  padding: 6px 14px; background: #FFFFFF; color: #475569; border: 1px solid #CBD5E1; border-radius: 6px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer; &:hover { background: #F8FAFC; }

  @media (max-width: 640px) { min-height: 44px; }  /* 폰 터치 44 (2-C R10) */
`;
const GhostBtn = styled.button`
  padding: 6px 14px; background: transparent; color: #94A3B8; border: none; border-radius: 6px;
  font-size: 0.75rem; font-weight: 500; cursor: pointer; &:hover { color: #EF4444; }

  @media (max-width: 640px) { min-height: 44px; }  /* 폰 터치 44 (2-C R10) */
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
