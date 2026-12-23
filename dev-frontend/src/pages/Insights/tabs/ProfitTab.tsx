import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ScatterChart, Scatter, XAxis, YAxis, ZAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { fetchTab, type RangePreset, type StatsSegment } from '../../../services/insights';
import {
  InsightRow, InsightCard, InsightStripe, InsightBody, InsightTitle, InsightValue, InsightHint, InsightAction,
  KpiGrid, KpiCard, KpiLabel, KpiValueBig,
  SectionLabel, SectionRow, DownloadBtn, DownloadIcon, ChartCard, ChartEmpty,
  TableWrap, Table, Tr, Th, Td,
  SkeletonGrid, SkeletonCard, ErrorBanner,
  fmtMoney, fmtMoneyAxis, fmtNum, ForeignBadge, PartialBadge,
} from '../components';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { downloadRowsAsCsv } from '../../../utils/csv';

interface Row {
  project_id: number; name: string; client: string; status: string;
  revenue: number; labor_cost: number; direct_cost: number; profit: number;
  margin_pct: number | null; hours: number; est_hours: number; profit_per_hour: number | null;
  has_foreign_currency?: boolean;
  // #211 — 이 행의 인건비가 완전한가(단가 미입력 멤버의 시간이 빠졌는가)
  uncosted_hours?: number; uncosted_member_count?: number; labor_cost_complete?: boolean;
}
// #211 — 고객사 단위 집계. "이 고객사가 남는 장사인가" 를 한 줄로 본다.
interface ClientRow {
  client: string; project_count: number;
  revenue: number; labor_cost: number; direct_cost: number; profit: number;
  margin_pct: number | null; hours: number; profit_per_hour: number | null;
  uncosted_hours: number; uncosted_member_count: number; labor_cost_complete: boolean;
}
interface InternalRow {
  project_id: number; name: string; status: string;
  hours: number; est_hours: number; labor_cost: number; direct_cost: number; total_cost: number;
}
interface Data {
  period: { from: string; to: string; label: string };
  segment?: StatsSegment;
  home_currency?: string;
  has_foreign_currency?: boolean;
  kpis: Record<string, { value: number | null }>;
  bubble?: { project_id: number; name: string; hours: number; revenue: number; profit: number; margin_pct: number | null; has_foreign_currency?: boolean }[];
  table: Row[] | InternalRow[];
  by_client?: ClientRow[];
  labor_cost_coverage?: { uncosted_member_count: number; uncosted_hours: number; complete: boolean };
  internal_investment?: { project_count: number; total_hours: number; total_cost: number };
  insights: { severity: string; title: string; value: string; hint?: string; action_label?: string; action_link?: string }[];
}

const ProfitTab: React.FC<{ businessId: number; range: RangePreset; segment?: StatsSegment }> = ({ businessId, range, segment = 'client' }) => {
  const { t } = useTranslation('insights');
  const navigate = useNavigate();
  const isPhone = useMediaQuery('(max-width: 640px)');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchTab<Data>(businessId, 'profit', range, segment)
      .then((d) => { setData(d); setErr(null); })
      .catch((e) => setErr(e?.message || 'failed'))
      .finally(() => setLoading(false));
  }, [businessId, range, segment]);

  if (err) return <ErrorBanner>{t('error.summary')} — {err}</ErrorBanner>;
  if (loading || !data) return <SkeletonGrid>{[0,1,2,3,4,5].map((i) => <SkeletonCard key={i} />)}</SkeletonGrid>;

  const home = data.home_currency || 'KRW';

  // ── 내부 투자 뷰 (segment=internal) — 매출/마진 아닌 시간·원가 중심 ──
  if (segment === 'internal') {
    const rows = (data.table as InternalRow[]);
    return (
      <>
        <InsightRow>
          {data.insights.map((ins, i) => (
            <InsightCard key={i} $severity={ins.severity} $clickable={false}>
              <InsightStripe $severity={ins.severity} />
              <InsightBody>
                <InsightTitle>{ins.title}</InsightTitle>
                <InsightValue>{ins.value}</InsightValue>
                {ins.hint && <InsightHint>{ins.hint}</InsightHint>}
              </InsightBody>
            </InsightCard>
          ))}
        </InsightRow>
        <KpiGrid>
          <KpiCard><KpiLabel>{t('profit.kpi.internalProjects', '내부 프로젝트')}</KpiLabel><KpiValueBig>{fmtNum(data.kpis.internal_projects?.value ?? 0)}</KpiValueBig></KpiCard>
          <KpiCard><KpiLabel>{t('profit.kpi.internalHours', '내부 투자 시간')}</KpiLabel><KpiValueBig>{fmtNum(data.kpis.internal_hours?.value ?? 0, 'h')}</KpiValueBig></KpiCard>
          <KpiCard><KpiLabel>{t('profit.kpi.internalCost', '내부 투자 원가')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.internal_cost?.value ?? 0, home)}</KpiValueBig></KpiCard>
        </KpiGrid>
        <SectionRow style={{ marginTop: 24 }}>
          <SectionLabel>{t('profit.internal.tableTitle', '내부 프로젝트별 투자')}</SectionLabel>
        </SectionRow>
        {rows.length === 0 ? (
          <ChartCard><ChartEmpty>{t('profit.internal.empty', '내부 프로젝트가 없습니다 — 프로젝트 설정에서 "내부 프로젝트"로 표시하세요')}</ChartEmpty></ChartCard>
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <Tr>
                  <Th>{t('profit.col.name', '프로젝트')}</Th>
                  <Th $num>{t('profit.col.hours', '시간')}</Th>
                  <Th $num>{t('profit.col.laborCost', '노동비')}</Th>
                  <Th $num>{t('profit.col.directCost', '직접비')}</Th>
                  <Th $num>{t('profit.col.totalCost', '총 원가')}</Th>
                </Tr>
              </thead>
              <tbody>
                {rows.slice(0, 50).map((r) => (
                  <Tr key={r.project_id} $clickable onClick={() => navigate(`/projects/p/${r.project_id}`)}>
                    <Td>{r.name}</Td>
                    <Td $num>{fmtNum(r.hours, 'h')}</Td>
                    <Td $num>{fmtMoney(r.labor_cost, home)}</Td>
                    <Td $num>{fmtMoney(r.direct_cost, home)}</Td>
                    <Td $num>{fmtMoney(r.total_cost, home)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </>
    );
  }

  const bubble = data.bubble || [];
  const pnlRows = (data.table as Row[]);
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
        <KpiCard><KpiLabel>{t('profit.kpi.activeProjects', '활성 프로젝트')}</KpiLabel><KpiValueBig>{fmtNum(data.kpis.active_projects.value)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('profit.kpi.negativeMargin', '마진 음수')}</KpiLabel><KpiValueBig>{fmtNum(data.kpis.negative_margin.value)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('profit.kpi.avgPph', 'Profit per Hour')}</KpiLabel><KpiValueBig>{data.kpis.avg_profit_per_hour.value == null ? '—' : `${fmtMoney(data.kpis.avg_profit_per_hour.value, home)}/h`}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('profit.kpi.totalRevenue', '매출 합계')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.total_revenue.value, home)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('profit.kpi.totalProfit', '이익 합계')}</KpiLabel><KpiValueBig>{fmtMoney(data.kpis.total_profit.value, home)}</KpiValueBig></KpiCard>
        <KpiCard><KpiLabel>{t('profit.kpi.totalHours', '총 투입 시간')}</KpiLabel><KpiValueBig>{fmtNum(data.kpis.total_hours.value, 'h')}</KpiValueBig></KpiCard>
      </KpiGrid>

      {(data.internal_investment && data.internal_investment.project_count > 0) && (
        <InternalNote>
          {t('profit.internalNote', '내부 프로젝트 {{n}}개 · {{h}}h 는 수익성에서 제외됨 — "내부" 탭에서 확인', {
            n: data.internal_investment.project_count, h: fmtNum(data.internal_investment.total_hours),
          })}
        </InternalNote>
      )}

      <SectionLabel>{t('profit.chart.bubble.title', '프로젝트 손익 분포')}</SectionLabel>
      <ChartCard>
        {bubble.length === 0 ? (
          <ChartEmpty>{t('profit.chart.bubble.empty', '프로젝트 시간·매출 데이터가 누적되면 표시됩니다')}</ChartEmpty>
        ) : (
          <ResponsiveContainer width="100%" height={320}>
            <ScatterChart margin={{ top: 16, right: 24, bottom: 32, left: isPhone ? 0 : 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis type="number" dataKey="hours" name={t('profit.chart.axis.hours', '시간') as string}
                tick={{ fontSize: '0.6875rem', fill: '#64748B' }}
                label={{ value: t('profit.chart.axis.hours', '투입 시간 (h)') as string, position: 'insideBottom', offset: -8, fill: '#64748B', fontSize: '0.6875rem' }} />
              <YAxis type="number" dataKey="revenue" name={t('profit.chart.axis.revenue', '매출') as string}
                width="auto" tick={{ fontSize: '0.6875rem', fill: '#64748B' }} tickFormatter={(v) => fmtMoneyAxis(v, home, isPhone)}
                label={{ value: t('profit.chart.axis.revenue', '매출') as string, angle: -90, position: 'insideLeft', fill: '#64748B', fontSize: '0.6875rem' }} />
              <ZAxis range={[60, 60]} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload;
                  return (
                    <div style={{ background: '#0F172A', color: '#FFF', padding: '10px 12px', borderRadius: 8, fontSize: '0.6875rem', lineHeight: 1.6 }}>
                      <div><strong style={{ color: '#5EEAD4' }}>{p.name}</strong></div>
                      <div>{t('profit.tooltip.hours', '시간')}: {p.hours}h</div>
                      <div>{t('profit.tooltip.revenue', '매출')}: {fmtMoney(p.revenue, home)}</div>
                      <div>{t('profit.tooltip.profit', '이익')}: {fmtMoney(p.profit, home)}</div>
                      {p.margin_pct != null && <div>{t('profit.tooltip.margin', '마진')}: {p.margin_pct.toFixed(1)}%</div>}
                    </div>
                  );
                }}
              />
              <Scatter data={bubble} fill="#14B8A6" />
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {/* #211 — 고객사 단위 집계. 프로젝트 표보다 **위**에 둔다: 대행업에서 먼저 보는 단위가 고객사다.
          적자 고객사가 맨 위로 오도록 서버가 profit 오름차순으로 보낸다. */}
      {(data.by_client?.length || 0) > 0 && (
        <>
          <SectionRow style={{ marginTop: 24 }}>
            <SectionLabel>{t('profit.byClient.title', '고객사별 손익')}</SectionLabel>
            <DownloadBtn type="button"
              onClick={() => downloadRowsAsCsv(`profit_by_client_${data.period.from}_${data.period.to}.csv`, data.by_client || [], [
                { key: 'client', header: t('profit.col.client', '고객') as string },
                { key: 'project_count', header: t('profit.byClient.projects', '프로젝트') as string },
                { key: 'revenue', header: t('profit.col.revenue', '매출') as string },
                { key: 'labor_cost', header: t('profit.col.laborCost', '노동비') as string },
                { key: 'direct_cost', header: t('profit.col.directCost', '직접비') as string },
                { key: 'profit', header: t('profit.col.profit', '이익') as string },
                { key: 'margin_pct', header: t('profit.col.margin', '마진') as string },
                { key: 'hours', header: t('profit.col.hours', '시간') as string },
              ])}>
              <DownloadIcon /> {t('download.csv', 'CSV (Excel)')}
            </DownloadBtn>
          </SectionRow>
          <TableWrap>
            <Table>
              <thead>
                <Tr>
                  <Th>{t('profit.col.client', '고객')}</Th>
                  <Th $num>{t('profit.byClient.projects', '프로젝트')}</Th>
                  <Th $num>{t('profit.col.revenue', '매출')}</Th>
                  <Th $num>{t('profit.col.cost', '비용')}</Th>
                  <Th $num>{t('profit.col.profit', '이익')}</Th>
                  <Th $num>{t('profit.col.margin', '마진')}</Th>
                  <Th $num>{t('profit.col.hours', '시간')}</Th>
                  <Th $num>{t('profit.col.pph', 'Profit/Hr')}</Th>
                </Tr>
              </thead>
              <tbody>
                {(data.by_client || []).map((c) => (
                  <Tr key={c.client}>
                    <Td>{c.client}</Td>
                    <Td $num>{c.project_count}</Td>
                    <Td $num>{fmtMoney(c.revenue, home)}</Td>
                    <Td $num>
                      {fmtMoney(c.labor_cost + c.direct_cost, home)}
                      {!c.labor_cost_complete && <PartialBadge title={t('profit.partialHint', { h: c.uncosted_hours, n: c.uncosted_member_count, defaultValue: '단가 미입력 {{n}}명의 {{h}}h 가 인건비에서 빠졌습니다 — 실제 비용은 이보다 큽니다.' }) as string}>{t('profit.partial', '일부 제외')}</PartialBadge>}
                    </Td>
                    <Td $num style={{ color: c.profit < 0 ? '#B91C1C' : '#0F172A' }}>{fmtMoney(c.profit, home)}</Td>
                    <Td $num>{c.margin_pct == null ? '—' : `${c.margin_pct.toFixed(1)}%`}</Td>
                    <Td $num>{fmtNum(c.hours, 'h')}</Td>
                    <Td $num>{c.profit_per_hour == null ? '—' : `${fmtMoney(c.profit_per_hour, home)}/h`}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </>
      )}

      <SectionRow style={{ marginTop: 24 }}>
        <SectionLabel>{t('profit.table.title', '프로젝트 손익 상세')}</SectionLabel>
        <DownloadBtn type="button" disabled={pnlRows.length === 0}
          onClick={() => downloadRowsAsCsv(`profit_${data.period.from}_${data.period.to}.csv`, pnlRows, [
            { key: 'project_id', header: 'ID' },
            { key: 'name', header: t('profit.col.name', '프로젝트') as string },
            { key: 'client', header: t('profit.col.client', '고객') as string },
            { key: 'revenue', header: t('profit.col.revenue', '매출') as string },
            { key: 'labor_cost', header: t('profit.col.laborCost', '노동비') as string },
            { key: 'direct_cost', header: t('profit.col.directCost', '직접비') as string },
            { key: 'profit', header: t('profit.col.profit', '이익') as string },
            { key: 'margin_pct', header: t('profit.col.margin', '마진') as string },
            { key: 'hours', header: t('profit.col.hours', '시간') as string },
            { key: 'profit_per_hour', header: t('profit.col.pph', 'Profit/Hr') as string },
          ])}>
          <DownloadIcon /> {t('download.csv', 'CSV (Excel)')}
        </DownloadBtn>
      </SectionRow>
      {pnlRows.length === 0 ? (
        <ChartCard><ChartEmpty>{t('profit.table.empty', '프로젝트가 없습니다')}</ChartEmpty></ChartCard>
      ) : (
        <TableWrap>
          <Table>
            <thead>
              <Tr>
                <Th>{t('profit.col.name', '프로젝트')}</Th>
                <Th>{t('profit.col.client', '고객')}</Th>
                <Th $num>{t('profit.col.revenue', '매출')}</Th>
                <Th $num>{t('profit.col.cost', '비용')}</Th>
                <Th $num>{t('profit.col.profit', '이익')}</Th>
                <Th $num>{t('profit.col.margin', '마진')}</Th>
                <Th $num>{t('profit.col.hours', '시간')}</Th>
                <Th $num>{t('profit.col.pph', 'Profit/Hr')}</Th>
              </Tr>
            </thead>
            <tbody>
              {pnlRows.slice(0, 50).map((r) => (
                <Tr key={r.project_id} $clickable onClick={() => navigate(`/projects/p/${r.project_id}`)}>
                  <Td>{r.name}{r.has_foreign_currency && <ForeignBadge>{t('foreignLabel', '외화')}</ForeignBadge>}</Td>
                  <Td>{r.client}</Td>
                  <Td $num>{fmtMoney(r.revenue, home)}</Td>
                  <Td $num>
                    {fmtMoney(r.labor_cost + r.direct_cost, home)}
                    {r.labor_cost_complete === false && <PartialBadge title={t('profit.partialHint', { h: r.uncosted_hours, n: r.uncosted_member_count, defaultValue: '단가 미입력 {{n}}명의 {{h}}h 가 인건비에서 빠졌습니다 — 실제 비용은 이보다 큽니다.' }) as string}>{t('profit.partial', '일부 제외')}</PartialBadge>}
                  </Td>
                  <Td $num style={{ color: r.profit < 0 ? '#B91C1C' : '#0F172A' }}>{fmtMoney(r.profit, home)}</Td>
                  <Td $num>{r.margin_pct == null ? '—' : `${r.margin_pct.toFixed(1)}%`}</Td>
                  <Td $num>{fmtNum(r.hours, 'h')}</Td>
                  <Td $num>{r.profit_per_hour == null ? '—' : `${fmtMoney(r.profit_per_hour, home)}/h`}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
      {data.has_foreign_currency && (
        <ForeignNote>{t('profit.foreignNote', '외화 매출은 홈 통화 손익 집계에서 제외됩니다 ("외화" 표시). 통화별 상세는 개요 탭에서 확인하세요.')}</ForeignNote>
      )}
    </>
  );
};

const ForeignNote = styled.div`
  margin: 12px 0 4px; font-size: 0.75rem; color: #64748B;
`;

const InternalNote = styled.div`
  margin: 4px 0 16px; padding: 8px 12px; font-size: 0.75rem; color: #64748B;
  background: #F8FAFC; border: 1px dashed #E2E8F0; border-radius: 8px;
`;

export default ProfitTab;
