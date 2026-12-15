// 근태 통계 합계 카드 6 — 전부 «현재 필터» 기준 서버 totals(§12). 고정 근무가 없으면 지각 카드는 숨긴다.
import React from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import type { Totals } from './useAttendanceReport';
import { hours1, days2 } from './reportFormat';

export const StatsSummaryCards: React.FC<{ totals: Totals; fixed: boolean }> = ({ totals, fixed }) => {
  const { t } = useTranslation('attendance');
  const leave = totals.leave_used_paid + totals.leave_used_unpaid;
  return (
    <Grid data-testid="attn-report-cards">
      <Card data-testid="attn-card-work"><L>{t('report.card.work')}</L><V>{hours1(totals.work_sec)}</V></Card>
      <Card><L>{t('report.card.attend')}</L><V>{t('report.card.attendValue', { people: totals.people, days: totals.work_days })}</V></Card>
      <Card><L>{t('report.card.avg')}</L><V>{totals.avg_work_sec === null ? '–' : hours1(totals.avg_work_sec)}</V></Card>
      <Card data-testid="attn-card-overtime">
        <L>{t('report.card.overtime')}</L>
        <V>{totals.overtime_sec ? `+${hours1(totals.overtime_sec)}` : '–'}</V>
        {!!totals.overtime_people && <S>{t('report.card.overtimePeople', { count: totals.overtime_people })}</S>}
      </Card>
      {fixed && (
        <Card data-testid="attn-card-punct">
          <L>{t('report.card.punct')}</L>
          <V>{`${totals.late_count ?? 0} · ${totals.early_count ?? 0} · ${totals.no_show_count ?? 0}`}</V>
        </Card>
      )}
      <Card>
        <L>{t('report.card.leave')}</L>
        <V>{t('report.card.leaveValue', { days: days2(leave) })}</V>
        {totals.leave_used_unpaid > 0 && <S>{t('report.card.leaveUnpaid', { days: days2(totals.leave_used_unpaid) })}</S>}
      </Card>
    </Grid>
  );
};

const Grid = styled.div`
  display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px;
  @media (max-width: 1200px) { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  @media (max-width: 640px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
`;
const Card = styled.div` border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; background: #fff; min-width: 0; `;
const L = styled.div` font-size: 0.6875rem; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; `;
const V = styled.div` margin-top: 2px; font-size: 1rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; @media (max-width: 640px) { font-size: 0.875rem; } `;
const S = styled.div` margin-top: 1px; font-size: 0.6875rem; color: #94A3B8; `;
