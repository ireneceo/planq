// 대시보드 그래프 자리 — 높이를 먼저 잡고 그래프(recharts)는 늦게 부른다. 주간 완료(개인·부서·회사) · 달별 수금.
//   숫자는 서버가 센 것 그대로: 주간 완료 = /api/org/:biz/overview weekly · 수금 = dashboard-kpis trend. (docs/DASHBOARD_ROLE_CHARTS_DESIGN.md)
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { lazyRetry } from '../../utils/lazyWithRetry';
import { fmtMoney } from '../../pages/Insights/components';
import { formatMonth } from '../../utils/dateFormat';
import type { WeeklyDone } from '../../services/org';
import type { DashboardKpis } from '../../services/dashboard';

const DashboardBars = lazyRetry(() => import('./DashboardCharts'));

const mmdd = (d: string) => d.slice(5).replace('-', '/');

/** 주간 완료 업무 — 최근 8주. 전부 0 이면 축 없는 안내 한 줄 */
export const WeeklyDoneChart: React.FC<{ weekly: WeeklyDone[] }> = ({ weekly }) => {
  const { t } = useTranslation('org');
  if (weekly.every((w) => w.done === 0)) return <ChartNote>{t('dashboard.weeklyEmpty') as string}</ChartNote>;
  const last = weekly.length - 1;
  const points = weekly.map((w, i) => ({
    key: w.week_start, value: w.done,
    label: i === last ? (t('dashboard.weeklyThisWeekShort') as string) : mmdd(w.week_start),
    full: i === last ? `${t('dashboard.weeklyThisWeek')} (${mmdd(w.week_start)}~)` : `${mmdd(w.week_start)}~`,
  }));
  return (
    <ChartSlot $h={140} data-testid="chart-weekly-done">
      <Suspense fallback={null}>
        <DashboardBars points={points} showY ariaLabel={t('dashboard.weeklyDone') as string} format={(n) => t('dashboard.weeklyTip', { n }) as string} />
      </Suspense>
    </ChartSlot>
  );
};

/** 최근 6개월 수금 — 회사 현황 카드 아래쪽(대표·관리자만). 마지막 막대 = 위 «수금» 숫자 */
export const RevenueTrend: React.FC<{ data: DashboardKpis }> = ({ data }) => {
  const { t } = useTranslation('dashboard');
  const trend = data.trend;
  if (!trend || trend.length === 0) return null;
  const last = trend.length - 1;
  const points = trend.map((m, i) => ({
    key: m.month, value: m.revenue, label: formatMonth(m.month),
    full: i === last ? (t('money.trend.thisMonth') as string) : formatMonth(m.month, { year: true }),
  }));
  return (
    <TrendWrap data-testid="chart-revenue-trend">
      <TrendTitle>{t('money.trend.title')}</TrendTitle>
      {trend.every((m) => m.revenue === 0) ? <TrendNote>{t('money.trend.empty')}</TrendNote> : (
        <ChartSlot $h={120} $flush>
          <Suspense fallback={null}>
            <DashboardBars points={points} ariaLabel={t('money.trend.title') as string} format={(v) => fmtMoney(v, data.home_currency)} />
          </Suspense>
        </ChartSlot>
      )}
      {data.trend_has_foreign && <TrendNote>{t('money.trend.foreign')}</TrendNote>}
    </TrendWrap>
  );
};

const ChartSlot = styled.div<{ $h: number; $flush?: boolean }>`
  width: 100%; min-width: 0; box-sizing: border-box; height: ${(p) => p.$h}px;
  padding: ${(p) => (p.$flush ? '0' : '6px 12px 8px 8px')};
  @media (max-width: 640px) { height: 120px; }
`;
const ChartNote = styled.div`padding: 18px 14px; color: #64748B; font-size: 0.8125rem;`;
const TrendWrap = styled.div`border-top: 1px solid #F1F5F9; padding: 10px 14px 12px;`;
const TrendTitle = styled.div`font-size: 0.6875rem; font-weight: 700; color: #64748B; margin-bottom: 4px;`;
const TrendNote = styled.div`font-size: 0.6875rem; color: #64748B; padding-top: 4px;`;
