// 관리자 > 사용 통계 > 흐름 — 그 기간에 만들어진 워크스페이스가 7·14·30일 안에 어디까지 갔나.
//   서버: GET /api/admin/usage-stats/funnel (report.funnel) — 정의는 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «Fable 판정».
//   아직 그 날수가 안 지난 곳은 분모에서 빠진다 · 분모 10 미만이면 «—» · 걸린 날(중앙값)은 관측한 줄만.
//   가입 전(방문 → 가입)은 «방문 집계» 화면이 맡는다 — 여기서 다시 세지 않는다.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import { apiFetch } from '../../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartBox, GRID, ONE, TIP } from './charts';
import { Card, CardTitle, Dim, ErrLine, Head, HideNarrow, Hint, Key, Note, Num, Row, SmallNum, Stat, StatLabel, StatNum, Stats, Sub, TitleRow, Who, n, pct } from './kit';

interface Win { denom: number; reached: number; rate: number | null }
interface Step { key: string; timed_from: string | null; reached_total: number; d7: Win; d14: Win; d30: Win; median_days: number | null; median_n: number }
interface Data { from: string; to: string; cohort: number; deleted: number; excluded: number; steps: Step[] }

const COLS = 'minmax(0, 1.6fr) 84px 84px 84px 72px';
const NARROW_COLS = 'minmax(0, 1fr) 72px 64px';
const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);

export default function FunnelTab({ days }: { days: number }) {
  const { t } = useTranslation('admin');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/usage-stats/funnel?from=${daysAgo(days)}&to=${daysAgo(0)}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const win = (w: Win) => (
    <Num title={t('usageStats.funnel.winTitle', { reached: w.reached, denom: w.denom }) as string}>
      {pct(w.rate)}{w.denom > 0 && <SmallNum>{n(w.reached)}/{n(w.denom)}</SmallNum>}
    </Num>
  );

  return (
    <>
      <Note>
        {t('usageStats.funnel.note')} <Link to="/admin/landing-visits">{t('usageStats.funnel.visitsLink')}</Link>
      </Note>
      {err && <ErrLine>{err}</ErrLine>}
      {loading && !data ? <Dim>{t('usageStats.loading')}</Dim> : !data || data.cohort === 0 ? (
        <EmptyState title={t('usageStats.funnel.emptyTitle') as string} description={t('usageStats.funnel.emptyDesc') as string} />
      ) : (
        <>
          <Stats data-testid="us-funnel-stats">
            <Stat><StatNum>{n(data.cohort)}</StatNum><StatLabel>{t('usageStats.funnel.cohort', { from: data.from, to: data.to })}</StatLabel></Stat>
            <Stat><StatNum>{n(data.deleted)}</StatNum><StatLabel>{t('usageStats.funnel.deleted')}</StatLabel></Stat>
            <Stat><StatNum>{n(data.excluded)}</StatNum><StatLabel>{t('usageStats.funnel.excluded')}</StatLabel></Stat>
          </Stats>
          <Card data-testid="us-funnel-chart">
            <CardTitle>{t('usageStats.funnelChart.title')}</CardTitle>
            <Hint>{t('usageStats.funnelChart.hint')}</Hint>
            <ChartBox $h={Math.max(200, data.steps.length * 30 + 24)}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart layout="vertical" data={data.steps.map((s) => ({ name: t(`usageStats.step.${s.key}`) as string, v: s.reached_total }))}
                  margin={{ top: 0, right: 40, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={GRID} horizontal={false} />
                  <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" tick={{ ...AXIS, width: 400 }} tickLine={false} axisLine={false} width={150} interval={0} />
                  <Tooltip {...TIP} cursor={{ fill: '#f1f5f9' }} />
                  <Bar dataKey="v" name={t('usageStats.funnelChart.name') as string} fill={ONE} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}>
                    <LabelList dataKey="v" position="right" style={{ fontSize: '0.6875rem', fill: '#334155' }} formatter={(v: unknown) => String(v ?? 0)} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartBox>
          </Card>
          <Card data-testid="us-funnel-table">
            <TitleRow><CardTitle>{t('usageStats.funnel.title')}</CardTitle></TitleRow>
            <Hint>{t('usageStats.funnel.hint')}</Hint>
            {data.steps.find((s) => s.timed_from) && <Hint>{t('usageStats.funnel.timedHint', { date: data.steps.find((s) => s.timed_from)?.timed_from })}</Hint>}
            <Head $cols={COLS} $narrow={NARROW_COLS}>
              <span>{t('usageStats.funnel.colStep')}</span>
              <HideNarrow><Num as="span">{t('usageStats.funnel.colD7')}</Num></HideNarrow>
              <Num as="span">{t('usageStats.funnel.colD14')}</Num>
              <HideNarrow><Num as="span">{t('usageStats.funnel.colD30')}</Num></HideNarrow>
              <Num as="span">{t('usageStats.funnel.colMedian')}</Num>
            </Head>
            {data.steps.map((s) => (
              <Row key={s.key} $cols={COLS} $narrow={NARROW_COLS} data-testid={`us-funnel-${s.key}`}>
                <Who>
                  <Key>{t(`usageStats.step.${s.key}`)}</Key>
                  <Sub>{t('usageStats.funnel.reachedTotal', { count: s.reached_total })}</Sub>
                </Who>
                <HideNarrow>{win(s.d7)}</HideNarrow>
                {win(s.d14)}
                <HideNarrow>{win(s.d30)}</HideNarrow>
                <Num title={t('usageStats.funnel.medianTitle', { count: s.median_n }) as string}>
                  {s.median_days === null ? '—' : t('usageStats.funnel.daysValue', { count: s.median_days })}
                </Num>
              </Row>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
