// 플랫폼 관리자 > AI 사용량 (2026-12-05, Irene «ai api 사용량을 워크스페이스별, 사용자별로»).
//   서버: dev-backend/routes/admin_ai_usage.js — 실비 장부 ai_usage_daily 읽기만(UTC 날짜).
//   워크스페이스 줄을 누르면 사용자·용도·날짜가 그 워크스페이스로 좁혀진다(워크스페이스 표는 늘 전체).
import { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import EmptyState from '../../components/Common/EmptyState';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';

interface Sums { cost_usd: number; calls: number; blocked_calls: number; tokens_in: number; tokens_cached: number; tokens_out: number }
interface Totals extends Sums { workspaces: number; users: number }
interface WsRow extends Sums { business_id: number; business_name: string | null; users: number }
interface UserRow extends Sums { user_id: number; user_name: string | null; user_email: string | null; business_id: number; business_name: string | null }
interface PurposeRow extends Sums { source: string; purpose: string; model: string }
interface Data {
  days: number; since: string; until: string; business_id: number | null; ledger_started: string | null;
  totals: Totals; scoped_totals: Totals;
  workspaces: WsRow[]; users: UserRow[]; purposes: PurposeRow[];
  daily: Array<{ date: string; cost_usd: number; calls: number }>;
}

const money = (v: number) => `$${v >= 1 ? v.toFixed(2) : v.toFixed(4)}`;
const n = (v: number) => v.toLocaleString();
const compact = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : v.toLocaleString());

export default function AdminAiUsagePage() {
  const { t } = useTranslation('admin');
  const [days, setDays] = useState(30);
  const [biz, setBiz] = useState<number | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = `days=${days}${biz === null ? '' : `&business_id=${biz}`}`;
      const r = await apiFetch(`/api/admin/ai-usage?${qs}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days, biz]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const dayOptions: PlanQSelectOption[] = [1, 7, 30, 90].map((d) => ({
    value: String(d), label: (d === 1 ? t('aiUsage.today') : t('aiUsage.lastDays', { count: d })) as string,
  }));
  const wsLabel = (id: number, name: string | null) => (id === 0 ? t('aiUsage.noWorkspace') as string : name || t('aiUsage.deletedWorkspace', { id }) as string);
  const userLabel = (r: UserRow) => (r.user_id === 0 ? t('aiUsage.unknownUser') as string : r.user_name || t('aiUsage.deletedUser', { id: r.user_id }) as string);
  const purposeLabel = (r: PurposeRow) => (r.source === 'qnote' ? `${t('aiUsage.qnote')} · ${r.purpose}` : r.purpose);

  const tot = data?.totals;
  const scoped = data?.scoped_totals;
  const selectedWs = biz === null ? null : data?.workspaces.find((w) => w.business_id === biz);
  const maxDaily = Math.max(0.000001, ...(data?.daily || []).map((d) => d.cost_usd));

  return (
    <PageShell
      title={t('aiUsage.title') as string}
      actions={(
        <SelWrap>
          <PlanQSelect size="sm" isSearchable={false} isClearable={false}
            value={dayOptions.find((o) => o.value === String(days))} options={dayOptions}
            onChange={(o) => setDays(Number((o as PlanQSelectOption)?.value) || 30)} />
        </SelWrap>
      )}
    >
      <Note>{data?.ledger_started ? t('aiUsage.note', { started: data.ledger_started }) : t('aiUsage.noteNoData')}</Note>
      {err && <ErrLine>{err}</ErrLine>}
      {loading && !data ? (
        <Dim>{t('aiUsage.loading')}</Dim>
      ) : !data || !tot || tot.calls + tot.blocked_calls === 0 ? (
        <EmptyState title={t('aiUsage.emptyTitle') as string} description={t('aiUsage.emptyDesc') as string} />
      ) : (
        <>
          <Stats data-testid="aiu-stats">
            <Stat><StatNum>{money(tot.cost_usd)}</StatNum><StatLabel>{t('aiUsage.cost')}</StatLabel></Stat>
            <Stat><StatNum>{n(tot.calls)}</StatNum><StatLabel>{t('aiUsage.calls')}</StatLabel></Stat>
            <Stat>
              <StatNum>{compact(tot.tokens_in + tot.tokens_out)}</StatNum>
              <StatLabel>{t('aiUsage.tokens')} · {t('aiUsage.tokensDetail', { in: compact(tot.tokens_in), out: compact(tot.tokens_out) })}</StatLabel>
            </Stat>
            <Stat><StatNum>{n(tot.workspaces)} · {n(tot.users)}</StatNum><StatLabel>{t('aiUsage.workspaces')} · {t('aiUsage.users')}</StatLabel></Stat>
            {tot.blocked_calls > 0 && <Stat><StatNum $warn>{n(tot.blocked_calls)}</StatNum><StatLabel>{t('aiUsage.blocked')}</StatLabel></Stat>}
          </Stats>

          <Card data-testid="aiu-workspaces">
            <CardTitle>{t('aiUsage.byWorkspace')}</CardTitle>
            <Hint>{t('aiUsage.byWorkspaceHint')}</Hint>
            <Head $cols={WS_COLS}><span>{t('aiUsage.colWorkspace')}</span><span>{t('aiUsage.colUsers')}</span><span>{t('aiUsage.calls')}</span><HideNarrow>{t('aiUsage.tokens')}</HideNarrow><span>{t('aiUsage.cost')}</span></Head>
            {data.workspaces.map((w) => {
              const on = biz === w.business_id;
              return (
                <RowBtn key={w.business_id} type="button" $cols={WS_COLS} $on={on} aria-pressed={on}
                  data-testid={`aiu-ws-${w.business_id}`}
                  onClick={() => setBiz(on ? null : w.business_id)}>
                  <Key $muted={w.business_id === 0} title={wsLabel(w.business_id, w.business_name)}>{wsLabel(w.business_id, w.business_name)}</Key>
                  <Num>{n(w.users)}</Num>
                  <Num>{n(w.calls)}</Num>
                  <NumNarrow>{compact(w.tokens_in + w.tokens_out)}</NumNarrow>
                  <Num $strong>{money(w.cost_usd)}</Num>
                </RowBtn>
              );
            })}
          </Card>

          <Card data-testid="aiu-users">
            <TitleRow>
              <CardTitle>{selectedWs || biz !== null ? t('aiUsage.byUserIn', { name: wsLabel(biz as number, selectedWs?.business_name ?? null) }) : t('aiUsage.byUser')}</CardTitle>
              {biz !== null && <LinkBtn type="button" onClick={() => setBiz(null)}>{t('aiUsage.showAll')}</LinkBtn>}
            </TitleRow>
            {scoped && biz !== null && (
              <Sub>{money(scoped.cost_usd)} · {t('aiUsage.calls')} {n(scoped.calls)}</Sub>
            )}
            <Head $cols={USER_COLS}><span>{t('aiUsage.colUser')}</span><HideNarrow>{t('aiUsage.colWorkspace')}</HideNarrow><span>{t('aiUsage.calls')}</span><HideNarrow>{t('aiUsage.tokens')}</HideNarrow><span>{t('aiUsage.cost')}</span></Head>
            {data.users.length === 0 ? <Dim>{t('aiUsage.emptyTitle')}</Dim> : data.users.map((u) => (
              <Row key={`${u.user_id}-${u.business_id}`} $cols={USER_COLS}>
                <Who>
                  <Key $muted={u.user_id === 0} title={userLabel(u)}>{userLabel(u)}</Key>
                  {u.user_email && <Mail title={u.user_email}>{u.user_email}</Mail>}
                </Who>
                <KeyNarrow $muted={u.business_id === 0} title={wsLabel(u.business_id, u.business_name)}>{wsLabel(u.business_id, u.business_name)}</KeyNarrow>
                <Num>{n(u.calls)}</Num>
                <NumNarrow>{compact(u.tokens_in + u.tokens_out)}</NumNarrow>
                <Num $strong>{money(u.cost_usd)}</Num>
              </Row>
            ))}
          </Card>

          <Grid>
            <Card data-testid="aiu-purposes">
              <CardTitle>{t('aiUsage.byPurpose')}</CardTitle>
              <Head $cols={P_COLS}><span>{t('aiUsage.colPurpose')}</span><span>{t('aiUsage.calls')}</span><span>{t('aiUsage.cost')}</span></Head>
              {data.purposes.map((p) => (
                <Row key={`${p.source}-${p.purpose}-${p.model}`} $cols={P_COLS}>
                  <Who>
                    <Key title={purposeLabel(p)}>{purposeLabel(p)}</Key>
                    <Mail title={p.model}>{p.model}</Mail>
                  </Who>
                  <Num>{n(p.calls)}</Num>
                  <Num $strong>{money(p.cost_usd)}</Num>
                </Row>
              ))}
            </Card>
            <Card data-testid="aiu-daily">
              <CardTitle>{t('aiUsage.daily')}</CardTitle>
              <Bars>
                {data.daily.map((d) => (
                  <BarRow key={d.date}>
                    <BarDate>{d.date.slice(5)}</BarDate>
                    <BarTrack><BarFill style={{ width: `${Math.max(1, Math.round((d.cost_usd / maxDaily) * 100))}%` }} /></BarTrack>
                    <BarNum>{money(d.cost_usd)}</BarNum>
                  </BarRow>
                ))}
              </Bars>
            </Card>
          </Grid>
          <Hint>{t('aiUsage.rowCap')}</Hint>
        </>
      )}
    </PageShell>
  );
}

const WS_COLS = 'minmax(0, 1fr) 48px 64px 72px 84px';
const USER_COLS = 'minmax(0, 1.2fr) minmax(0, 1fr) 64px 72px 84px';
const P_COLS = 'minmax(0, 1fr) 56px 84px';
const NARROW = '@media (max-width: 640px)';

const SelWrap = styled.div`min-width: 130px;`;
const Note = styled.p`margin: 0 0 14px; font-size: 0.75rem; color: #64748b; line-height: 1.5;`;
const Hint = styled.p`margin: 0 0 8px; font-size: 0.6875rem; color: #94a3b8; line-height: 1.5;`;
const Sub = styled.div`margin: -4px 0 8px; font-size: 0.75rem; color: #475569; font-variant-numeric: tabular-nums;`;
const ErrLine = styled.div`margin-bottom: 12px; font-size: 0.8125rem; color: #b91c1c;`;
const Dim = styled.div`padding: 20px 0; text-align: center; color: #94a3b8; font-size: 0.8125rem;`;
const Stats = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 14px;`;
const Stat = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; min-width: 0;`;
const StatNum = styled.div<{ $warn?: boolean }>`font-size: 1.5rem; font-weight: 700; color: ${(p) => (p.$warn ? '#b45309' : '#0f172a')}; font-variant-numeric: tabular-nums;`;
const StatLabel = styled.div`font-size: 0.75rem; color: #64748b; margin-top: 2px; overflow-wrap: anywhere;`;
const Card = styled.div`background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
const TitleRow = styled.div`display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px;
  & > div { margin: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
const CardTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0f172a; margin: 0 0 8px;`;
const LinkBtn = styled.button`flex-shrink: 0; background: none; border: none; padding: 4px 0; color: #0d9488; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }`;
const Grid = styled.div`display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px;`;
// 폰 폭에서는 HideNarrow 칸(토큰·사용자 표의 워크스페이스)을 뺀 칸만 남긴다
const NARROW_COLS: Record<string, string> = {
  [WS_COLS]: 'minmax(0, 1fr) 40px 56px 76px',
  [USER_COLS]: 'minmax(0, 1fr) 56px 76px',
};
const colsFor = (cols: string) => NARROW_COLS[cols] || cols;
const gridRow = (cols: string) => `display: grid; grid-template-columns: ${cols}; gap: 8px; align-items: center; ${NARROW} { grid-template-columns: ${colsFor(cols)}; }`;
const Head = styled.div<{ $cols: string }>`${(p) => gridRow(p.$cols)} padding: 0 0 6px; font-size: 0.6875rem; color: #94a3b8; border-bottom: 1px solid #e2e8f0;
  & > *:not(:first-child) { text-align: right; }
  & > *:nth-child(2) { ${(p) => (p.$cols === USER_COLS ? 'text-align: left;' : '')} }`;
const Row = styled.div<{ $cols: string }>`${(p) => gridRow(p.$cols)} padding: 7px 0; border-bottom: 1px solid #f1f5f9; font-size: 0.8125rem; &:last-child { border-bottom: none; }`;
const RowBtn = styled.button<{ $cols: string; $on: boolean }>`${(p) => gridRow(p.$cols)} width: 100%; text-align: left; font: inherit; font-size: 0.8125rem;
  padding: 7px 6px; margin: 0 -6px; width: calc(100% + 12px); border: none; border-bottom: 1px solid #f1f5f9; border-radius: 6px; cursor: pointer;
  background: ${(p) => (p.$on ? '#f0fdfa' : 'transparent')}; box-shadow: ${(p) => (p.$on ? 'inset 3px 0 0 #14b8a6' : 'none')};
  &:hover { background: ${(p) => (p.$on ? '#f0fdfa' : '#f8fafc')}; }
  &:focus-visible { outline: 2px solid #14b8a6; outline-offset: -2px; }`;
const HideNarrow = styled.span`${NARROW} { display: none; }`;
const Who = styled.div`display: flex; flex-direction: column; min-width: 0;`;
const Key = styled.span<{ $muted?: boolean }>`color: ${(p) => (p.$muted ? '#94a3b8' : '#334155')}; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Mail = styled.span`font-size: 0.6875rem; color: #94a3b8; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const Num = styled.span<{ $strong?: boolean }>`color: #0f172a; font-weight: ${(p) => (p.$strong ? 700 : 500)}; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap;`;
const Bars = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const BarRow = styled.div`display: grid; grid-template-columns: 44px minmax(0, 1fr) 72px; align-items: center; gap: 8px; font-size: 0.75rem;`;
const BarDate = styled.span`color: #64748b; font-variant-numeric: tabular-nums;`;
const BarTrack = styled.div`height: 8px; background: #f1f5f9; border-radius: 4px; overflow: hidden;`;
const BarFill = styled.div`height: 100%; background: #14b8a6; border-radius: 4px;`;
const BarNum = styled.span`text-align: right; font-weight: 600; color: #0f172a; font-variant-numeric: tabular-nums;`;
const NumNarrow = styled(Num)`${NARROW} { display: none; }`;
const KeyNarrow = styled(Key)`${NARROW} { display: none; }`;
