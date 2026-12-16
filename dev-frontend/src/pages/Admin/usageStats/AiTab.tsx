// 관리자 > 사용 통계 > AI — 만든 일 가운데 AI 가 한 몫(업무·대화·일정·메일) + 영역별 AI 비용.
//   서버: GET /api/admin/usage-stats/ai (report.aiOverview). 다섯 통: 외부 AI · AI 자동 · AI 도움(사람 승인) · 자동 처리 · 사람.
//   비율 = AI 셋 ÷ (전체 − 자동 처리). 문서는 «측정 안 함»(누가 썼는지 칸이 없다). 닫힌 날은 다시 세지 않는다.
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import { apiFetch } from '../../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartBox, GRID, ONE, TIP, shortDate } from './charts';
import {
  BarSeg, BarTrack, Card, CardTitle, Dim, ErrLine, Head, Hint, KIND_COLOR, KINDS, Key, Note, Num, Row, Stat, StatLabel, StatNum, Stats, n, pct,
} from './kit';

type Counts = Record<string, number>;
interface Dom { domain: string; counts: Counts; ai: number; denom: number; ratio: number | null }
interface Data {
  days: number; since: string; ai_work_from: string;
  domains: Dom[]; total: { counts: Counts; ai: number; denom: number; ratio: number | null };
  daily: Array<{ date: string; counts: Counts }>;
  cost: Array<{ domain: string; cost_usd: number; calls: number }>;
}

const sumOf = (c: Counts) => KINDS.reduce((a, k) => a + (c[k] || 0), 0);
const money = (v: number) => `$${v >= 1 ? v.toFixed(2) : v.toFixed(4)}`;
const DOM_COLS = '88px minmax(0, 1fr) 56px';
const COST_COLS = 'minmax(0, 1fr) 72px 84px';

export default function AiTab({ days }: { days: number }) {
  const { t } = useTranslation('admin');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/usage-stats/ai?days=${days}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const bar = (c: Counts) => {
    const total = sumOf(c) || 1;
    return (
      <BarTrack>
        {KINDS.map((k) => (c[k] ? <BarSeg key={k} $c={KIND_COLOR[k]} $w={(c[k] / total) * 100} title={`${t(`usageStats.kind.${k}`)} ${c[k]}`} /> : null))}
      </BarTrack>
    );
  };
  // 날별 AI 비율 — 서버 비율과 같은 식(AI 셋 ÷ (전체 − 자동 처리)) · 분모 10 미만이면 비움(«—» 규칙)
  const ratioDaily = (data?.daily || []).map((d) => {
    const ai = (d.counts.external_ai || 0) + (d.counts.ai_auto || 0) + (d.counts.ai_assisted || 0);
    const denom = sumOf(d.counts) - (d.counts.system || 0);
    return { date: shortDate(d.date), ratio: denom >= 10 ? Math.round((ai / denom) * 1000) / 10 : null };
  });
  const maxDay = Math.max(1, ...(data?.daily || []).map((d) => sumOf(d.counts)));

  return (
    <>
      <Note>{t('usageStats.ai.note', { from: data?.ai_work_from || '2026-10-09' })}</Note>
      {err && <ErrLine>{err}</ErrLine>}
      {loading && !data ? <Dim>{t('usageStats.loading')}</Dim> : !data || sumOf(data.total.counts) === 0 ? (
        <EmptyState title={t('usageStats.ai.emptyTitle') as string} description={t('usageStats.ai.emptyDesc') as string} />
      ) : (
        <>
          <Stats data-testid="us-ai-stats">
            <Stat><StatNum>{pct(data.total.ratio)}</StatNum><StatLabel>{t('usageStats.ai.ratio')}</StatLabel></Stat>
            <Stat><StatNum>{n(data.total.ai)}</StatNum><StatLabel>{t('usageStats.ai.aiCount')}</StatLabel></Stat>
            <Stat><StatNum>{n(data.total.denom)}</StatNum><StatLabel>{t('usageStats.ai.denom')}</StatLabel></Stat>
            <Stat><StatNum>{n(data.total.counts.system || 0)}</StatNum><StatLabel>{t('usageStats.ai.system')}</StatLabel></Stat>
          </Stats>

          <Card data-testid="us-ai-domains">
            <CardTitle>{t('usageStats.ai.byDomain')}</CardTitle>
            <Legend>{KINDS.map((k) => <LegendItem key={k}><Dot $c={KIND_COLOR[k]} />{t(`usageStats.kind.${k}`)}</LegendItem>)}</Legend>
            <Head $cols={DOM_COLS}><span>{t('usageStats.ai.colDomain')}</span><span>{t('usageStats.ai.colMix')}</span><Num as="span">{t('usageStats.ai.colRatio')}</Num></Head>
            {data.domains.map((d) => (
              <Row key={d.domain} $cols={DOM_COLS} data-testid={`us-ai-${d.domain}`}>
                <Key>{t(`usageStats.domain.${d.domain}`)}</Key>
                <div title={KINDS.map((k) => `${t(`usageStats.kind.${k}`)} ${d.counts[k] || 0}`).join(' · ')}>{bar(d.counts)}</div>
                <Num title={t('usageStats.ai.ratioTitle', { ai: d.ai, denom: d.denom }) as string}>{pct(d.ratio)}</Num>
              </Row>
            ))}
            <Row $cols={DOM_COLS}>
              <Key $muted>{t('usageStats.domain.docs')}</Key>
              <Key $muted>{t('usageStats.ai.notMeasured')}</Key>
              <Num>—</Num>
            </Row>
          </Card>

          <Card data-testid="us-ai-ratio-chart">
            <CardTitle>{t('usageStats.aiChart.title')}</CardTitle>
            <Hint>{t('usageStats.aiChart.hint')}</Hint>
            <ChartBox>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ratioDaily} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={16} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} domain={[0, 100]} unit="%" />
                  <Tooltip {...TIP} formatter={(v) => `${v}%`} />
                  <Line type="linear" dataKey="ratio" name={t('usageStats.aiChart.name') as string} stroke={ONE} strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartBox>
          </Card>

          <Card data-testid="us-ai-daily">
            <CardTitle>{t('usageStats.ai.daily')}</CardTitle>
            <Hint>{t('usageStats.ai.dailyHint')}</Hint>
            <Days>
              {data.daily.slice(-31).map((d) => {
                const total = sumOf(d.counts);
                return (
                  <DayRow key={d.date}>
                    <DayDate>{d.date.slice(5)}</DayDate>
                    <DayTrack $w={(total / maxDay) * 100}>{bar(d.counts)}</DayTrack>
                    <Num>{n(total)}</Num>
                  </DayRow>
                );
              })}
            </Days>
          </Card>

          <Card data-testid="us-ai-cost">
            <CardTitle>{t('usageStats.ai.cost')}</CardTitle>
            <Hint>{t('usageStats.ai.costHint')}</Hint>
            <Head $cols={COST_COLS}><span>{t('usageStats.ai.colDomain')}</span><Num as="span">{t('usageStats.ai.colCalls')}</Num><Num as="span">{t('usageStats.ai.colCost')}</Num></Head>
            {data.cost.length === 0 ? <Dim>{t('usageStats.ai.noCost')}</Dim> : data.cost.map((c) => (
              <Row key={c.domain} $cols={COST_COLS}>
                <Key>{t(`usageStats.domain.${c.domain}`, { defaultValue: c.domain })}</Key>
                <Num>{n(c.calls)}</Num>
                <Num $strong>{money(c.cost_usd)}</Num>
              </Row>
            ))}
          </Card>
        </>
      )}
    </>
  );
}

const Legend = styled.div`display: flex; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 10px; font-size: 0.6875rem; color: #64748b;`;
const LegendItem = styled.span`display: inline-flex; align-items: center; gap: 4px;`;
const Dot = styled.span<{ $c: string }>`width: 10px; aspect-ratio: 1; flex-shrink: 0; border-radius: 3px; background: ${(p) => p.$c};`;
const Days = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const DayRow = styled.div`display: grid; grid-template-columns: 44px minmax(0, 1fr) 48px; align-items: center; gap: 8px; font-size: 0.75rem;`;
const DayDate = styled.span`color: #64748b; font-variant-numeric: tabular-nums;`;
const DayTrack = styled.div<{ $w: number }>`width: ${(p) => Math.max(2, p.$w)}%;`;
