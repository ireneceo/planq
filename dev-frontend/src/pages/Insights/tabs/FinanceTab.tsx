import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { BarChart, Bar, LineChart, Line, Legend, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { fetchTab, type RangePreset, type StatsSegment } from '../../../services/insights';
import {
  InsightRow, InsightCard, InsightStripe, InsightBody, InsightTitle, InsightValue, InsightHint, InsightAction,
  KpiGrid, KpiCard, KpiLabel, KpiValueBig,
  SectionLabel, SectionRow, DownloadBtn, DownloadIcon, ChartCard, ChartEmpty,
  TableWrap, Table, Tr, Th, Td,
  SkeletonGrid, SkeletonCard, ErrorBanner,
  fmtMoney, fmtMoneyAxis, fmtPct, CurrencyBreakdown,
} from '../components';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { downloadRowsAsCsv } from '../../../utils/csv';

interface Data {
  period: { from: string; to: string; label: string };
  home_currency?: string;
  kpis: Record<string, { value: number | null; by_currency?: Record<string, number> }>;
  cost_trend?: { month: string; revenue: number; cost: number; profit: number }[];
  // category 는 내부 코드(rent·project_travel…), category_label 은 서버가 요청자 언어로 붙인 라벨.
  // 코드를 그대로 그리면 화면에 `project_saas` 가 보인다 — 표시는 언제나 label 우선.
  expenses_by_category: { category: string; amount: number; category_label?: string }[];
  expenses_hidden?: boolean;   // 카테고리별 지출은 대표에게만 — 서버가 비워 보낸다
  insights: { severity: string; title: string; value: string; hint?: string; action_label?: string; action_link?: string }[];
}

const FinanceTab: React.FC<{ businessId: number; range: RangePreset; segment?: StatsSegment }> = ({ businessId, range, segment = 'client' }) => {
  const { t } = useTranslation('insights');
  const navigate = useNavigate();
  const isPhone = useMediaQuery('(max-width: 640px)');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchTab<Data>(businessId, 'finance', range, segment)
      .then((d) => { setData(d); setErr(null); })
      .catch((e) => setErr(e?.message || 'failed'))
      .finally(() => setLoading(false));
  }, [businessId, range, segment]);

  if (err) return <ErrorBanner>{t('error.summary')} — {err}</ErrorBanner>;
  if (loading || !data) return <SkeletonGrid>{[0,1,2,3,4,5].map((i) => <SkeletonCard key={i} />)}</SkeletonGrid>;

  const home = data.home_currency || 'KRW';
  const foreignLabel = t('foreignLabel', '외화') as string;
  // 라벨이 없는 옛 응답(배포 전 캐시)도 화면이 비지 않게 코드로 떨어진다.
  const expenseRows = data.expenses_by_category.map((r) => ({ ...r, category_label: r.category_label || r.category }));

  return (
    <>
      <InsightRow>
        {data.insights.map((ins, i) => (
          <InsightCard key={i} $severity={ins.severity} $clickable={!!ins.action_link}
            onClick={() => ins.action_link && navigate(ins.action_link)}>
            <InsightStripe $severity={ins.severity} />
            <InsightBody>
              <InsightTitle>{ins.title}</InsightTitle>
              <InsightValue>{ins.value}</InsightValue>
              {ins.hint && <InsightHint>{ins.hint}</InsightHint>}
              {ins.action_label && <InsightAction>{ins.action_label} →</InsightAction>}
            </InsightBody>
          </InsightCard>
        ))}
      </InsightRow>

      <KpiGrid>
        <KpiCard><KpiLabel>{t('finance.kpi.revenue', '매출')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.revenue.value, home)}</KpiValueBig><CurrencyBreakdown map={data.kpis.revenue.by_currency} label={foreignLabel} /></KpiCard>
        <KpiCard><KpiLabel>{t('finance.kpi.totalCost', '총 비용')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.total_cost.value, home)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('finance.kpi.profit', '이익')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.profit.value, home)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('finance.kpi.margin', '마진')}</KpiLabel><KpiValueBig>{fmtPct(data.kpis.margin_pct.value)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('finance.kpi.receivable', '미수금')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.receivable.value, home)}</KpiValueBig><CurrencyBreakdown map={data.kpis.receivable.by_currency} label={foreignLabel} /></KpiCard>
        <KpiCard><KpiLabel>{t('finance.kpi.overhead', '고정비')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.overhead.value, home)}</KpiValueBig></KpiCard>
      </KpiGrid>

      <SectionLabel>{t('finance.chart.trend.title', '12개월 매출·비용·이익 추이')}</SectionLabel>
      <ChartCard>
        {!data.cost_trend || data.cost_trend.every((m) => m.revenue === 0 && m.cost === 0) ? (
          <ChartEmpty>{t('finance.chart.trend.empty', '결제·비용 데이터가 누적되면 표시됩니다')}</ChartEmpty>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={data.cost_trend} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="month" tick={{ fontSize: '0.6875rem', fill: '#64748B' }} tickFormatter={(v) => String(v).slice(2)} />
              <YAxis width="auto" tick={{ fontSize: '0.6875rem', fill: '#64748B' }} tickFormatter={(v) => fmtMoneyAxis(v, home, isPhone)} />
              <Tooltip formatter={(v) => fmtMoney(typeof v === 'number' ? v : Number(v), home)} />
              <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
              <Line type="monotone" dataKey="revenue" name={t('finance.chart.trend.revenue', '매출') as string} stroke="#14B8A6" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="cost" name={t('finance.chart.trend.cost', '비용') as string} stroke="#F43F5E" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="profit" name={t('finance.chart.trend.profit', '이익') as string} stroke="#0F172A" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <SectionLabel style={{ marginTop: 24 }}>{t('finance.chart.expenses.title', '카테고리별 지출')}</SectionLabel>
      <ChartCard>
        {data.expenses_by_category.length === 0 ? (
          <ChartEmpty>
            {data.expenses_hidden ? t('finance.chart.expenses.hidden') : t('finance.chart.expenses.empty', '비용·고정비를 등록하면 표시됩니다')}
            {!data.expenses_hidden && <ExpenseLink type="button" data-testid="finance-add-expense" onClick={() => navigate('/bills?tab=expenses')}>{t('finance.chart.expenses.add')}</ExpenseLink>}
          </ChartEmpty>
        ) : (
          <ExpenseBars rows={expenseRows.slice(0, 10)} home={home} isPhone={isPhone} />
        )}
      </ChartCard>

      <SectionRow style={{ marginTop: 24 }}>
        <SectionLabel>{t('finance.table.title', '카테고리별 상세')}</SectionLabel>
        <DownloadBtn type="button" disabled={data.expenses_by_category.length === 0}
          onClick={() => downloadRowsAsCsv(`finance_${data.period.from}_${data.period.to}.csv`, expenseRows, [
            { key: 'category_label', header: t('finance.col.category', '카테고리') as string },
            { key: 'amount', header: t('finance.col.amount', '금액') as string },
          ])}>
          <DownloadIcon /> {t('download.csv', 'CSV (Excel)')}
        </DownloadBtn>
      </SectionRow>
      {data.expenses_by_category.length === 0 ? (
        <ChartCard><ChartEmpty>{data.expenses_hidden ? t('finance.chart.expenses.hidden') : t('finance.table.empty', '데이터가 없습니다')}</ChartEmpty></ChartCard>
      ) : (
        <TableWrap>
          <Table>
            <thead>
              <Tr>
                <Th>{t('finance.col.category', '카테고리')}</Th>
                <Th $num>{t('finance.col.amount', '금액')}</Th>
              </Tr>
            </thead>
            <tbody>
              {expenseRows.map((r) => (
                <Tr key={r.category}>
                  <Td>{r.category_label}</Td>
                  <Td $num>{fmtMoney(r.amount, home)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
    </>
  );
};

export default FinanceTab;

const TICK = { fontSize: '0.6875rem', fill: '#64748B' };
const NAME_W = 132;   // 눕혔을 때 이름 칸 — 넘으면 줄이 바뀐다
/** 글자 폭(px) — 축 이름이 나란히 들어가는지 잰다 */
const textWidth = (s: string) => {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return s.length * 11;
  c.font = `${0.6875 * parseFloat(getComputedStyle(document.documentElement).fontSize)}px ${getComputedStyle(document.body).fontFamily}`;
  return c.measureText(s).width;
};

/** 지출 막대 — 이름은 하나도 빠지지 않는다. 나란히 다 안 들어가면(폰·항목 많음) 막대를 눕혀 이름을 왼쪽에 둔다.
 *  recharts 는 겹치는 축 이름을 말없이 빼서 폰에서 세 번째 막대가 이름 없이 떴다(2026-12-29). */
const ExpenseBars: React.FC<{ rows: { category_label: string; amount: number }[]; home: string; isPhone: boolean }> = ({ rows, home, isPhone }) => {
  const { t } = useTranslation('insights');
  const [width, setWidth] = useState(0);
  const nameMax = useMemo(() => Math.max(0, ...rows.map((r) => textWidth(r.category_label))), [rows]);
  const flat = width > 0 && nameMax + 8 > (width - 110) / rows.length;   // 110 = 금액 축 + 좌우 여백
  const money = (v: number) => fmtMoneyAxis(v, home, isPhone);
  return (
    <div data-testid="finance-expense-chart" data-flat={flat ? '1' : '0'}>
      <ResponsiveContainer width="100%" height={flat ? Math.max(180, rows.length * 44 + 48) : 320} onResize={(w) => setWidth(w)}>
        <BarChart key={flat ? 'flat' : 'up'} data={rows} layout={flat ? 'vertical' : 'horizontal'} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
          {flat ? <XAxis type="number" tick={TICK} tickFormatter={money} /> : <XAxis dataKey="category_label" interval={0} tick={TICK} />}
          {flat ? <YAxis type="category" dataKey="category_label" interval={0} width={Math.min(NAME_W, Math.ceil(nameMax) + 16)} tick={TICK} />
            : <YAxis width="auto" tick={TICK} tickFormatter={money} />}
          <Tooltip formatter={(v) => fmtMoney(typeof v === 'number' ? v : Number(v), home)} />
          <Bar dataKey="amount" name={t('finance.chart.expenses.bar', '금액') as string} fill="#F43F5E" maxBarSize={flat ? 22 : undefined} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

const ExpenseLink = styled.button`display: block; margin: 8px auto 0; border: none; background: none; padding: 0; color: #0F766E; font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer;`;
