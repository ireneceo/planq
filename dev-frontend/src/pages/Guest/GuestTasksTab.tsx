// 고객 프로젝트 링크 **업무 탭** — GuestProjectPage.tsx 에서 떼어 냈다(2026-12-09, 800줄 래칫 + 일정 순서 재정비).
//
//   Irene 2026-12-09: *"프로젝트 일정이 반대로 되어서 최신이 위야. 완료 빼고 과거부터 아래로 미래가 나와야지."*
//   - 서버는 만든 순서의 역순(created_at DESC)으로 준다. 화면은 **일정 순**(guestTaskStats.compareSchedule 한 술어).
//   - 처음 보이는 것은 **남은 업무**(완료·취소 뺌). 남은 것이 없으면 전체. 알약마다 건수를 붙인다(탭 배지 35 와 목록 25 가 왜 다른지 보이게).
//   - 일정표라 **달 머리**(2026.12 …)로 끊는다 — 히스토리 탭과 같은 모양.
//   - 마감이 지났는데 안 끝난 업무는 기간을 빨갛게(개요 «마감이 지난 업무» 와 같은 뜻).
//   필터는 여전히 화면 안에서만(§F — 서버 인자·주소 싱크 없음).
import { Fragment, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { formatPublicDateRange } from '../../utils/dateFormat';
import { compareSchedule, scheduleMonth, localYmd } from './guestTaskStats';
import { Empty, RetryInline } from './guestShell';
import PlanQSelect from '../../components/Common/PlanQSelect';
import SearchBox from '../../components/Common/SearchBox';
import { FilterBar, FilterSlot, FilterSearchSlot, axisOption } from '../../components/Common/filterBar';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';

export type GuestTask = {
  id: number; title: string; status: string; progress_percent: number;
  start_date: string | null; due_date: string | null; completed_at: string | null;
  is_milestone: boolean; category: string | null; assignee_name: string | null;
};

export const CLOSED = new Set(['completed', 'canceled']);
type StateKey = 'open' | 'done' | 'all';
const STATES: StateKey[] = ['open', 'done', 'all'];

/** 마감이 지났는데 안 끝났는가 — guestTaskStats 의 «지연» 과 같은 뜻(오늘 로컬 날짜 기준). */
export const isOverdue = (k: GuestTask, today = localYmd(new Date())) =>
  !CLOSED.has(k.status) && !!k.due_date && String(k.due_date).slice(0, 10) < today;

type Props = {
  tasks: GuestTask[] | null;
  failed: boolean;
  onRetry: () => void;
  statusLabel: (s: string) => string;
};

export default function GuestTasksTab({ tasks, failed, onRetry, statusLabel }: Props) {
  const { t } = useTranslation('guest');
  const counts = useMemo(() => {
    const list = tasks || [];
    return {
      open: list.filter((k) => !CLOSED.has(k.status)).length,
      done: list.filter((k) => k.status === 'completed').length,
      all: list.length,
    };
  }, [tasks]);
  // 사람이 고르기 전에는 «남은 업무» — 남은 게 없으면 «전체»(빈 목록으로 시작하지 않는다).
  const [picked, setPicked] = useState<StateKey | null>(null);
  const taskState: StateKey = picked ?? (counts.open > 0 ? 'open' : 'all');
  const [taskCat, setTaskCat] = useState('');
  const [taskQ, setTaskQ] = useState('');
  const taskCatOptions = useMemo(() => {
    const cats = [...new Set((tasks || []).map((k) => k.category).filter(Boolean) as string[])].sort();
    return [axisOption(t('filter.category', { defaultValue: '분류' }) as string), ...cats.map((c) => ({ value: c, label: c }))];
  }, [tasks, t]);
  const shown = useMemo(() => {
    const needle = taskQ.trim().toLowerCase();
    return (tasks || []).filter((k) => {
      if (taskState === 'open' && CLOSED.has(k.status)) return false;
      if (taskState === 'done' && k.status !== 'completed') return false;
      if (taskCat && k.category !== taskCat) return false;
      return !needle || k.title.toLowerCase().includes(needle);
    }).sort(compareSchedule);
  }, [tasks, taskState, taskCat, taskQ]);
  const today = localYmd(new Date());

  const stateLabel = (k: StateKey) => (k === 'open' ? t('filter.stateRemaining', { defaultValue: '남은 업무' })
    : k === 'done' ? t('filter.stateDone', { defaultValue: '완료' })
      : t('filter.stateAll', { defaultValue: '전체' }));

  if (failed) {
    return (
      <Note>
        {t('tasks.failed', { defaultValue: '업무를 불러오지 못했습니다.' })}{' '}
        <RetryInline type="button" onClick={onRetry}>{t('retry', { defaultValue: '다시 시도' })}</RetryInline>
      </Note>
    );
  }
  if (tasks === null) return <Note>{t('loading', { defaultValue: '불러오는 중…' })}</Note>;
  if (tasks.length === 0) return <Note>{t('ov.tasksEmpty', { defaultValue: '아직 등록된 업무가 없어요.' })}</Note>;

  return (
    <>
      <FilterBar data-testid="guest-tasks-filter">
        <FilterPills role="tablist" aria-label={t('filter.state', { defaultValue: '상태' }) as string}>
          {STATES.map((k) => (
            <SegmentedBtn key={k} type="button" role="tab" aria-selected={taskState === k} $active={taskState === k}
              data-testid={`guest-tasks-state-${k}`} onClick={() => setPicked(k)}>
              {stateLabel(k)}<PillCount>{counts[k]}</PillCount>
            </SegmentedBtn>
          ))}
        </FilterPills>
        <SearchSlot>
          <SearchBox value={taskQ} onChange={setTaskQ} width="100%"
            placeholder={t('filter.search', { defaultValue: '제목 검색' }) as string}
            ariaLabel={t('filter.search', { defaultValue: '제목 검색' }) as string} />
        </SearchSlot>
        {taskCatOptions.length > 1 && (
          <FilterSlot width={140} testId="guest-tasks-cat">
            <PlanQSelect size="sm" isSearchable={false} options={taskCatOptions}
              aria-label={t('filter.category', { defaultValue: '분류' }) as string}
              value={taskCatOptions.find((o) => o.value === taskCat) || taskCatOptions[0]}
              onChange={(opt: unknown) => setTaskCat(String((opt as { value?: string } | null)?.value ?? ''))} />
          </FilterSlot>
        )}
      </FilterBar>
      {shown.length === 0 ? (
        <Empty data-testid="guest-tasks-nomatch">{t('filter.noMatch', { defaultValue: '조건에 맞는 항목이 없어요.' })}</Empty>
      ) : (
        <TaskList data-testid="guest-tasks-list">
          {/* PC(≥769) 는 칸으로 맞춘다 — 제목 · 담당 · 상태 · 기간 · 진행률. 폰은 제목 아래 한 줄 메타. */}
          <TaskHead aria-hidden>
            <span>{t('col.task', { defaultValue: '업무' })}</span>
            <span>{t('col.assignee', { defaultValue: '담당' })}</span>
            <span>{t('col.status', { defaultValue: '상태' })}</span>
            <span>{t('col.period', { defaultValue: '기간' })}</span>
            <span>{t('col.progress', { defaultValue: '진행률' })}</span>
          </TaskHead>
          {shown.map((k, i) => {
            const month = scheduleMonth(k);
            const prev = i > 0 ? scheduleMonth(shown[i - 1]) : null;
            const late = isOverdue(k, today);
            const range = formatPublicDateRange(k.start_date, k.due_date);
            return (
              <Fragment key={k.id}>
                {month !== prev && (
                  <MonthRow data-testid="guest-tasks-month">
                    {month ? month.replace('-', '.') : t('tasks.noDate', { defaultValue: '날짜 없음' })}
                  </MonthRow>
                )}
                <TaskRow $grid data-testid={`guest-task-${k.id}`} data-overdue={late ? '1' : undefined}>
                  <TaskMain>
                    <TaskTitle $done={k.status === 'completed'}>
                      {k.is_milestone && <Milestone aria-hidden>◆</Milestone>}
                      {k.title}
                    </TaskTitle>
                    <TaskMeta data-meta="">
                      {k.assignee_name && <span>{k.assignee_name}</span>}
                      <TaskStatus $done={k.status === 'completed'}>{statusLabel(k.status)}</TaskStatus>
                      {range && <Late $on={late}>{range}</Late>}
                      {k.status !== 'completed' && (k.progress_percent ?? 0) > 0 && <span>{k.progress_percent}%</span>}
                    </TaskMeta>
                  </TaskMain>
                  <ColCell data-col="assignee">{k.assignee_name || '—'}</ColCell>
                  <ColCell data-col="status"><TaskStatus $done={k.status === 'completed'}>{statusLabel(k.status)}</TaskStatus></ColCell>
                  <ColCell data-col="period"><Late $on={late}>{range || '—'}</Late></ColCell>
                  <TaskPct data-col="progress">
                    <PctBar aria-hidden><PctFill style={{ width: `${Math.max(0, Math.min(100, k.progress_percent ?? 0))}%` }} /></PctBar>
                    <span>{k.progress_percent ?? 0}%</span>
                  </TaskPct>
                </TaskRow>
              </Fragment>
            );
          })}
        </TaskList>
      )}
    </>
  );
}

/** 개요의 업무 한 줄 — 업무 탭 행과 같은 부품(TaskRow·TaskTitle·TaskMeta)을 쓴다. */
export function MiniTask({ title, status, date, who, warn, done, testId }: { title: string; status: string; date: string; who?: string | null; warn?: boolean; done?: boolean; testId?: string }) {
  return (
    <TaskRow data-testid={testId}>
      <TaskMain>
        <TaskTitle>{title}</TaskTitle>
        <TaskMeta>
          {date && <Late $on={!!warn}>{date}</Late>}
          <TaskStatus $done={!!done}>{status}</TaskStatus>
          {who && <span>{who}</span>}
        </TaskMeta>
      </TaskMain>
    </TaskRow>
  );
}

const Note = styled.div`font-size:0.8125rem;color:#94a3b8;`;
// 필터 줄 안의 알약 — 한 줄 안 컨트롤은 **36** 이다(필터줄 계약).
const FilterPills = styled(SegmentedToggle)`height:36px;`;
// 폰 — 건수 붙은 알약 셋이 한 줄을 거의 다 쓴다. 검색칸은 다음 줄 전체 폭(옆에 끼우면 «Search t» 로 잘렸다).
const SearchSlot = styled(FilterSearchSlot)`@media (max-width:640px){ flex:1 1 100%; }`;
const PillCount = styled.span`margin-left:5px;font-size:0.6875rem;font-weight:700;color:#94A3B8;font-variant-numeric:tabular-nums;`;
export const TaskList = styled.div`display:flex;flex-direction:column;gap:0;background:#fff;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;`;
const MonthRow = styled.div`
  padding:7px 14px;background:#F8FAFC;border-bottom:1px solid #F1F5F9;
  font-size:0.75rem;font-weight:700;color:#64748B;font-variant-numeric:tabular-nums;
`;
// 업무 탭 칸 — PC 에서만 칸으로(≥769). 열 폭은 머리줄(TaskHead)과 **같은 한 값**을 쓴다.
const TASK_COLS = 'minmax(0,1fr) 110px 96px 200px 112px';
const TaskHead = styled.div`
  display:none;
  @media (min-width:769px){
    display:grid;grid-template-columns:${TASK_COLS};gap:12px;align-items:center;
    padding:9px 14px;border-bottom:1px solid #F1F5F9;background:#fff;
    font-size:0.6875rem;font-weight:600;color:#94A3B8;
    > span:last-child{text-align:right;}
  }
`;
const ColCell = styled.div`
  display:none;
  @media (min-width:769px){ display:block;min-width:0;font-size:0.75rem;color:#64748B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
`;
const PctBar = styled.span`
  display:none;
  @media (min-width:769px){ display:inline-block;width:56px;height:5px;border-radius:999px;background:#F1F5F9;overflow:hidden;vertical-align:middle; }
`;
const PctFill = styled.span`display:block;height:100%;background:#14B8A6;border-radius:999px;`;
const TaskRow = styled.div<{ $grid?: boolean }>`
  display:flex;align-items:center;gap:10px;padding:11px 14px;border-bottom:1px solid #F1F5F9;
  &:last-child{border-bottom:none;}
  ${p => (p.$grid ? `@media (min-width:769px){
    display:grid;grid-template-columns:${TASK_COLS};gap:12px;
    [data-meta]{display:none;}
    [data-col="progress"]{display:flex;align-items:center;justify-content:flex-end;gap:8px;}
  }` : '')}
`;
const TaskMain = styled.div`flex:1 1 0;min-width:0;`;
const TaskTitle = styled.div<{ $done?: boolean }>`font-size:0.875rem;color:${p => (p.$done ? '#64748B' : '#0F172A')};line-height:1.4;word-break:break-word;`;
const Milestone = styled.span`color:#14B8A6;margin-right:5px;`;
const TaskMeta = styled.div`display:flex;gap:8px;flex-wrap:wrap;margin-top:3px;font-size:0.6875rem;color:#94A3B8;`;
export const TaskStatus = styled.span<{ $done: boolean }>`color:${p => (p.$done ? '#0F766E' : '#64748B')};font-weight:600;`;
// 폰은 진행률 칸이 없다 — 0% 를 줄마다 오른쪽에 세우면 «안 한 것» 이 25번 반복된다. 진행 중이면 메타 줄 끝에 %.
const TaskPct = styled.div`
  display:none;
  @media (min-width:769px){ flex-shrink:0;font-size:0.75rem;font-weight:700;color:#475569; }
`;
const Late = styled.span<{ $on: boolean }>`color:${p => (p.$on ? '#E11D48' : 'inherit')};`;
