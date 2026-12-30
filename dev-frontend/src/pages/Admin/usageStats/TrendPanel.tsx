// 관리자 > 사용 통계 > 워크스페이스 위 «한눈에» — DAU·WAU·MAU·붙는 정도 + 날별 그래프 4개(2026-12-16 Irene «그래프도»).
//   서버: GET /api/admin/usage-stats/trend (services/usageAnalytics/trend) — 정의는 그 파일 머리말.
//   기록이 시작되기 전 날은 0 이 아니라 빈 칸(선이 끊김)으로 그린다 — «안 썼다» 와 «기록 전» 을 섞지 않는다.
//   2차(Fable 확인): WAU·MAU 는 창이 덜 찬 날 null · 기기는 방문 수로 쌓음 · 오늘은 «진행 중» · 활동 시간 막대 + 요일×시각 히트맵.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import styled from 'styled-components';
import DeviceCard, { GROUP_COLOR, type Devices } from './DeviceCard';
import { AXIS, ChartBox, ChartGrid, GRID, LegendRow, ONE, SERIES, TIP, seqColor, shortDate } from './charts';
import { Card, CardTitle, ErrLine, Head, Hint, LinkBtn, Muted, Num, Row, Stat, StatLabel, StatNum, Stats, TitleRow, beforeActive, n, pct, scopeQs, type Scope } from './kit';

interface Day {
  date: string; tracked: boolean; dau: number; visits: number; workspaces: number; wau: number | null; mau: number | null; groups: Record<string, number>;
  today: boolean; active_tracked: boolean; active_seconds: number | null; avg_active_seconds: number | null;
}
interface Data {
  days: number; since: string; end: string; tracking_started: string | null; groups: string[]; devices: Devices;
  summary: { dau_today: number; wau: number | null; mau: number | null; wau_partial: number; mau_partial: number; avg_dau_30: number; stickiness: number | null; visits_window: number };
  daily: Day[]; weekday: Array<{ weekday: number; days: number; avg_dau: number | null }>;
  active_time_from: string; heatmap: Array<{ weekday: number; days: number; minutes: number[] }>;
}

const TABLE_COLS = '72px repeat(5, minmax(0, 1fr))';

export default function TrendPanel({ days, scope }: { days: number; scope: Scope }) {
  const { t } = useTranslation('admin');
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [table, setTable] = useState(false);

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/admin/usage-stats/trend?days=${days}${scopeQs(scope)}`);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
    setData(j.data); setErr(null);
  }, [days, scope]);
  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  // 기록 전 날 = null(선이 끊김)
  const rows = useMemo(() => (data?.daily || []).map((d) => ({
    date: d.today ? `${shortDate(d.date)}*` : shortDate(d.date), full: d.date,
    active: d.active_tracked && d.avg_active_seconds !== null ? Math.round(d.avg_active_seconds / 6) / 10 : null,
    dau: d.tracked ? d.dau : null, wau: d.tracked ? d.wau : null, mau: d.tracked ? d.mau : null,
    visits: d.tracked ? d.visits : null, workspaces: d.tracked ? d.workspaces : null,
    ...Object.fromEntries((data?.groups || []).map((p) => [p, d.tracked ? d.groups[p] : null])),
  })), [data]);
  const weekday = useMemo(() => {
    const order = [1, 2, 3, 4, 5, 6, 0];
    return order.map((w) => ({ name: t(`usageStats.weekday.${w}`) as string, avg: data?.weekday.find((x) => x.weekday === w)?.avg_dau ?? null }));
  }, [data, t]);

  const heat = [1, 2, 3, 4, 5, 6, 0].map((w) => data?.heatmap.find((x) => x.weekday === w) || { weekday: w, days: 0, minutes: Array(24).fill(0) });
  const heatMax = Math.max(0, ...heat.flatMap((r) => r.minutes));

  if (err) return <ErrLine>{err}</ErrLine>;
  if (!data) return null;
  const s = data.summary;
  const pf = (g: string) => t(`usageStats.devices.group_${g}`) as string;
  const people = [
    { key: 'dau', label: t('usageStats.trend.dau') as string },
    { key: 'wau', label: 'WAU' },
    { key: 'mau', label: 'MAU' },
  ];

  return (
    <div data-testid="us-trend">
      <Stats data-testid="us-trend-stats">
        <Stat><StatNum>{n(s.dau_today)}</StatNum><StatLabel>{t('usageStats.trend.dauToday')}</StatLabel></Stat>
        <Stat><StatNum>{n(s.avg_dau_30)}</StatNum><StatLabel>{t('usageStats.trend.avgDau')}</StatLabel></Stat>
        <Stat><StatNum>{n(s.wau)}{s.wau === null && <Partial>({n(s.wau_partial)})</Partial>}</StatNum><StatLabel>{t('usageStats.trend.wau')}</StatLabel></Stat>
        <Stat><StatNum>{n(s.mau)}{s.mau === null && <Partial>({n(s.mau_partial)})</Partial>}</StatNum><StatLabel>{t('usageStats.trend.mau')}</StatLabel></Stat>
        <Stat title={t('usageStats.trend.stickinessTitle') as string}><StatNum>{pct(s.stickiness)}</StatNum><StatLabel>{t('usageStats.trend.stickiness')}</StatLabel></Stat>
      </Stats>

      <Card>
        <TitleRow>
          <CardTitle>{t('usageStats.trend.title')}</CardTitle>
          <LinkBtn type="button" onClick={() => setTable((v) => !v)}>{table ? t('usageStats.trend.chart') : t('usageStats.trend.table')}</LinkBtn>
        </TitleRow>
        <Hint>{t('usageStats.trend.hint')} * = {t('usageStats.trend.today')}.</Hint>
        {(s.wau === null || s.mau === null) && <Hint>{t('usageStats.trend.partialHint')}</Hint>}
        {table ? (
          <div data-testid="us-trend-table">
            <Head $cols={TABLE_COLS}>
              <span>{t('usageStats.trend.colDate')}</span>
              <Num as="span">DAU</Num><Num as="span">WAU</Num><Num as="span">MAU</Num>
              <Num as="span">{t('usageStats.trend.visitsName')}</Num><Num as="span">{t('usageStats.trend.workspacesName')}</Num>
            </Head>
            {[...data.daily].reverse().map((d) => (
              <Row key={d.date} $cols={TABLE_COLS}>
                <span>{d.date.slice(5)}</span>
                {d.tracked ? <>
                  <Num>{n(d.dau)}</Num><Num>{n(d.wau)}</Num><Num>{n(d.mau)}</Num><Num>{n(d.visits)}</Num><Num>{n(d.workspaces)}</Num>
                </> : <><Num>—</Num><Num>—</Num><Num>—</Num><Num>—</Num><Num>—</Num></>}
              </Row>
            ))}
          </div>
        ) : (
          <ChartGrid>
            <div data-testid="us-chart-people">
              <CardTitle>{t('usageStats.trend.peopleChart')}</CardTitle>
              <LegendRow items={people.map((p, i) => ({ color: SERIES[i], label: p.label }))} />
              <ChartBox>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={16} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip {...TIP} />
                    {people.map((p, i) => <Line key={p.key} type="linear" dataKey={p.key} name={p.label} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />)}
                  </LineChart>
                </ResponsiveContainer>
              </ChartBox>
            </div>
            <div data-testid="us-chart-visits">
              <CardTitle>{t('usageStats.trend.visitsChart')}</CardTitle>
              <Hint>{t('usageStats.trend.visitsHint')}</Hint>
              <ChartBox>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={16} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip {...TIP} cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="visits" name={t('usageStats.trend.visitsName') as string} fill={ONE} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartBox>
            </div>
            <div data-testid="us-chart-platform">
              <CardTitle>{t('usageStats.trend.platformChart')}</CardTitle>
              <LegendRow items={data.groups.map((p) => ({ color: GROUP_COLOR[p], label: pf(p) }))} />
              <ChartBox>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={16} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip {...TIP} cursor={{ fill: '#f1f5f9' }} />
                    {data.groups.map((p) => <Bar key={p} dataKey={p} name={pf(p)} stackId="pf" fill={GROUP_COLOR[p]} stroke="#fff" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />)}
                  </BarChart>
                </ResponsiveContainer>
              </ChartBox>
              <Hint>{t('usageStats.trend.platformHint')}</Hint>
            </div>
            <div data-testid="us-chart-weekday">
              <CardTitle>{t('usageStats.trend.weekdayChart')}</CardTitle>
              <Hint>{t('usageStats.trend.weekdayHint')}</Hint>
              <ChartBox>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weekday} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="name" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                    <Tooltip {...TIP} cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="avg" name={t('usageStats.trend.avgName') as string} fill={ONE} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartBox>
            </div>
            <div data-testid="us-chart-active">
              <CardTitle>{t('usageStats.trend.activeChart')}</CardTitle>
              <Hint>{t('usageStats.active.hint')}{beforeActive(data.active_time_from) && <> {t('usageStats.active.before', { date: data.active_time_from })}</>}</Hint>
              <ChartBox>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="date" tick={AXIS} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={16} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} />
                    <Tooltip {...TIP} cursor={{ fill: '#f1f5f9' }} formatter={(v) => t('usageStats.trend.minutes', { v }) as string} />
                    <Bar dataKey="active" name={t('usageStats.trend.activeName') as string} fill={ONE} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </ChartBox>
            </div>
            <div data-testid="us-chart-heatmap">
              <CardTitle>{t('usageStats.trend.heatTitle')}</CardTitle>
              <Hint>{t('usageStats.trend.heatHint')}</Hint>
              <Heat>
                <span />
                {Array.from({ length: 24 }, (_, h) => <HeatHead key={h}>{h % 3 === 0 ? h : ''}</HeatHead>)}
                {heat.map((r) => [
                  <HeatHead key={`w${r.weekday}`} $left>{t(`usageStats.weekday.${r.weekday}`)}</HeatHead>,
                  ...r.minutes.map((v, h) => (
                    <HeatCell key={`${r.weekday}-${h}`} style={{ background: seqColor(v, heatMax) }}
                      title={`${t(`usageStats.weekday.${r.weekday}`)} ${h}:00 — ${t('usageStats.trend.minutes', { v })}`} />
                  )),
                ])}
              </Heat>
              {heatMax === 0 && <Hint style={{ marginTop: 6 }}><Muted>{t('usageStats.active.beforeShort')}</Muted></Hint>}
            </div>
          </ChartGrid>
        )}
      </Card>
      <DeviceCard data={data.devices} />
    </div>
  );
}

const Partial = styled.small`margin-left: 6px; font-size: 0.75rem; font-weight: 500; color: #94a3b8;`;
const Heat = styled.div`display: grid; grid-template-columns: 24px repeat(24, minmax(0, 1fr)); gap: 2px; align-items: center;`;
const HeatHead = styled.span<{ $left?: boolean }>`font-size: 0.625rem; color: #64748b; text-align: ${(p) => (p.$left ? 'left' : 'center')}; font-variant-numeric: tabular-nums;`;
const HeatCell = styled.span`height: 1rem; border-radius: 2px;`;
