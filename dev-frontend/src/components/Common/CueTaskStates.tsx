// Cue 대화에서 만든 업무의 «지금 상태» — 카드 자리의 줄 목록 + 대화 맨 위 한 줄 (2026-12-26 · docs/CUSTOMER_AI_OUTCOME_PLAN.md 6-4)
//   값은 전부 서버가 읽을 때마다 다시 본 것(권한 포함)이다. 못 보는 업무는 제목이 오지 않는다 — 건수만 말한다. AI 를 부르지 않는다.
//   상태 글자·색은 업무 화면과 같은 한 벌(utils/taskLabel).
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { displayStatus, getStatusLabel, STATUS_COLOR } from '../../utils/taskLabel';
import { getRoles, primaryPerspective } from '../../utils/taskRoles';
import { listRowTitleCss } from '../../theme/tokens';
import { fmtMd } from '../QTask/AiCandidateCard';

export interface CueTaskState {
  id: number; title: string; status: string; source?: string; request_ack_at?: string | null;
  planned_week_start?: string | null; start_date?: string | null; due_date: string | null; late: boolean;
  assignee_id: number | null; assignee_name: string | null; created_by?: number; request_by_user_id?: number | null;
  reviewers?: Array<{ user_id: number }>;
}
export interface CueThreadTasks {
  today: string;
  states: Record<string, CueTaskState>;
  summary: { total: number; completed: number; late: number; canceled: number; hidden: number };
}

const FIRST = 7;

/** 대화 맨 위 한 줄 — «7개 중 완료 2 · 지연 1» */
export function CueTasksSummary({ tasks }: { tasks: CueThreadTasks | null | undefined }) {
  const { t } = useTranslation('common');
  if (!tasks || !tasks.summary.total) return null;
  const s = tasks.summary;
  const parts = [
    t('qhelper.tasks.done', { n: s.completed, defaultValue: '완료 {{n}}' }),
    ...(s.late ? [t('qhelper.tasks.late', { n: s.late, defaultValue: '지연 {{n}}' })] : []),
    ...(s.canceled ? [t('qhelper.tasks.canceled', { n: s.canceled, defaultValue: '취소 {{n}}' })] : []),
    ...(s.hidden ? [t('qhelper.tasks.hidden', { n: s.hidden, defaultValue: '볼 수 없는 업무 {{n}}건' })] : []),
  ];
  return (
    <SummaryLine role="status" data-testid="cue-tasks-summary">
      {t('qhelper.tasks.summary', { total: s.total, defaultValue: '이 대화에서 만든 업무 {{total}}개 중' })} <strong>{parts.join(' · ')}</strong>
    </SummaryLine>
  );
}

export function CueTaskStateList({ ids, tasks, onOpen }: { ids: number[]; tasks: CueThreadTasks; onOpen: (id: number) => void }) {
  const { t } = useTranslation('qtask');
  const { t: tc } = useTranslation('common');
  const { user } = useAuth();
  const [all, setAll] = useState(false);
  const rows = ids.map((id) => tasks.states[String(id)]).filter(Boolean);
  const hidden = ids.length - rows.length;
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <List data-testid="cue-task-states">
      {shown.map((r) => {
        const code = displayStatus(r, tasks.today);
        const label = r.late ? t('status.delayed', '지연') as string
          : getStatusLabel(r, primaryPerspective(getRoles(r as never, Number(user?.id || 0))), tasks.today, t as never);
        const color = r.late ? { bg: '#FEE2E2', fg: '#B91C1C' } : (STATUS_COLOR[code] || STATUS_COLOR.not_started);
        return (
          <Row key={r.id} type="button" onClick={() => onOpen(r.id)} data-testid="cue-task-state-row" data-task-id={r.id} data-status={r.status} data-late={r.late ? '1' : '0'}>
            <RowTitle $done={r.status === 'completed' || r.status === 'canceled'}>{r.title}</RowTitle>
            {r.assignee_name && <Meta $name>{r.assignee_name}</Meta>}
            {r.due_date && <Meta>{fmtMd(r.due_date)}</Meta>}
            <Badge style={{ background: color.bg, color: color.fg }}>{label}</Badge>
          </Row>
        );
      })}
      {!all && rows.length > FIRST && (
        <MoreBtn type="button" onClick={() => setAll(true)}>{tc('qhelper.tasks.more', { n: rows.length - FIRST, defaultValue: '{{n}}개 더 보기' })}</MoreBtn>
      )}
      {hidden > 0 && <Hidden data-testid="cue-task-states-hidden">{tc('qhelper.tasks.hidden', { n: hidden, defaultValue: '볼 수 없는 업무 {{n}}건' })}</Hidden>}
    </List>
  );
}

const SummaryLine = styled.div`
  position: sticky; top: 0; z-index: 2; margin-bottom: 10px; padding: 7px 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.75rem; color: #475569;
  box-shadow: 0 -16px 0 0 #FFFFFF;   /* 붙어 있을 때 위쪽 여백으로 지나가는 글이 비치지 않게 */
  strong { color: #0F172A; font-weight: 600; }
`;
const List = styled.div`display: flex; flex-direction: column; margin-top: 6px; background: #fff; border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden;`;
const Row = styled.button`
  display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 5px 10px;
  border: none; border-top: 1px solid #F1F5F9; background: none; cursor: pointer; text-align: left; font-family: inherit;
  &:first-child { border-top: none; }
  &:hover { background: #F8FAFC; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const RowTitle = styled.span<{ $done: boolean }>`
  flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  ${listRowTitleCss}
  color: ${(p) => (p.$done ? '#64748B' : '#0F172A')};
`;
const Meta = styled.span<{ $name?: boolean }>`
  flex-shrink: 0; font-size: 0.75rem; color: #64748B; font-variant-numeric: tabular-nums;
  ${(p) => (p.$name ? 'max-width: 72px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;' : '')}
`;
const Badge = styled.span`flex-shrink: 0; font-size: 0.6875rem; font-weight: 600; border-radius: 4px; padding: 2px 6px; white-space: nowrap;`;
const MoreBtn = styled.button`
  border: none; border-top: 1px solid #F1F5F9; background: none; min-height: 36px; cursor: pointer;
  font-size: 0.75rem; color: #0F766E; font-family: inherit; &:hover { background: #F8FAFC; }
`;
const Hidden = styled.div`padding: 8px 10px; border-top: 1px solid #F1F5F9; font-size: 0.75rem; color: #64748B; &:first-child { border-top: none; }`;
