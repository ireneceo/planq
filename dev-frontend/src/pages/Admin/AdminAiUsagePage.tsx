// 플랫폼 관리자 > AI 사용량 (2026-12-05, Irene «ai api 사용량을 워크스페이스별, 사용자별로»).
//   서버: dev-backend/routes/admin_ai_usage.js — 실비 장부 ai_usage_daily 읽기만(UTC 날짜).
//   워크스페이스 줄을 누르면 사용자·용도·날짜가 그 워크스페이스로, 고객 종류 줄을 누르면 워크스페이스 표까지 그 종류로 좁혀진다.
//   맨 위 운영/개발/합계/OpenAI 는 AiUsageOverview, 모양은 aiUsageKit.
//   종류별 합계는 늘 전체 — 더하면 맨 위 비용과 같다(판정은 서버 services/aiUsageGroups).
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import EmptyState from '../../components/Common/EmptyState';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import AiUsageOverview from './AiUsageOverview';
import AiNoWorkspaceCard, { type NoWorkspaceKind } from './AiNoWorkspaceCard';
import { money, n, WS_COLS, USER_COLS, P_COLS, SelWrap, Note, ServerLine, ServerTag, Hint, Sub, ErrLine, Dim, Stats, Stat, StatNum, StatLabel, Card, TitleRow, CardTitle, LinkBtn, Grid, Head, Row, RowBtn, HideNarrow, Who, Key, Mail, Num, Bars, BarRow, BarDate, BarTrack, BarFill, BarNum, NumNarrow, KeyNarrow } from './aiUsageKit';

interface Sums { cost_usd: number; calls: number; blocked_calls: number; tokens_in: number; tokens_cached: number; tokens_out: number }
interface Totals extends Sums { workspaces: number; users: number }
type GroupKey = 'paid' | 'free_trial' | 'tester' | 'partner' | 'internal' | 'unknown';
interface GroupRow extends Sums { key: GroupKey; workspaces: number }
interface WsRow extends Sums { group: GroupKey; business_id: number; business_name: string | null; users: number }
interface UserRow extends Sums { user_id: number; user_name: string | null; user_email: string | null; business_id: number; business_name: string | null }
interface PurposeRow extends Sums { source: string; purpose: string; model: string }
interface Data {
  days: number; since: string; until: string; business_id: number | null; group: GroupKey | null; server: 'production' | 'development'; ledger_started: string | null;
  totals: Totals; scoped_totals: Totals;
  no_workspace: NoWorkspaceKind[]; groups: GroupRow[]; workspaces: WsRow[]; users: UserRow[]; purposes: PurposeRow[];
  daily: Array<{ date: string; cost_usd: number; calls: number }>;
}

const compact = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : v.toLocaleString());

export default function AdminAiUsagePage() {
  const { t } = useTranslation('admin');
  const [days, setDays] = useState(30);
  const [biz, setBiz] = useState<number | null>(null);
  const [group, setGroup] = useState<GroupKey | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = `days=${days}${biz === null ? '' : `&business_id=${biz}`}${group === null ? '' : `&group=${group}`}`;
      const r = await apiFetch(`/api/admin/ai-usage?${qs}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days, biz, group]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const dayOptions: PlanQSelectOption[] = [1, 7, 30, 90].map((d) => ({
    value: String(d), label: (d === 1 ? t('aiUsage.today') : t('aiUsage.lastDays', { count: d })) as string,
  }));
  const wsLabel = (id: number, name: string | null) => (id === 0 ? t('aiUsage.noWorkspace') as string : name || t('aiUsage.deletedWorkspace', { id }) as string);
  const userLabel = (r: UserRow) => (r.user_id === 0 ? t('aiUsage.unknownUser') as string : r.user_name || t('aiUsage.deletedUser', { id: r.user_id }) as string);
  const purposeLabel = (r: PurposeRow) => (r.source === 'qnote' ? `${t('aiUsage.qnote')} · ${r.purpose}` : r.purpose);

  const groupLabel = (k: GroupKey) => t(`aiUsage.group.${k}`) as string;
  const pickGroup = (k: GroupKey | null) => { setGroup(k); setBiz(null); };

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
      {data && (
        <ServerLine data-testid="aiu-server">
          <ServerTag $prod={data.server === 'production'}>{t(`aiUsage.server.${data.server}`)}</ServerTag>
          <span>{t('aiUsage.serverHint')}</span>
        </ServerLine>
      )}
      <AiUsageOverview />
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

          <Card data-testid="aiu-groups">
            <TitleRow>
              <CardTitle>{t('aiUsage.byGroup')}</CardTitle>
              {group !== null && <LinkBtn type="button" onClick={() => pickGroup(null)}>{t('aiUsage.showAll')}</LinkBtn>}
            </TitleRow>
            <Hint>{t('aiUsage.byGroupHint')}</Hint>
            <Head $cols={WS_COLS}><span>{t('aiUsage.colGroup')}</span><span>{t('aiUsage.colWsCount')}</span><span>{t('aiUsage.calls')}</span><HideNarrow>{t('aiUsage.tokens')}</HideNarrow><span>{t('aiUsage.cost')}</span></Head>
            {data.groups.map((g) => {
              const on = group === g.key;
              return (
                <RowBtn key={g.key} type="button" $cols={WS_COLS} $on={on} aria-pressed={on} data-testid={`aiu-group-${g.key}`}
                  onClick={() => pickGroup(on ? null : g.key)}>
                  <Key $muted={g.calls === 0}>{groupLabel(g.key)}</Key>
                  <Num>{n(g.workspaces)}</Num>
                  <Num>{n(g.calls)}</Num>
                  <NumNarrow>{compact(g.tokens_in + g.tokens_out)}</NumNarrow>
                  <Num $strong>{money(g.cost_usd)}</Num>
                </RowBtn>
              );
            })}
          </Card>

          <Card data-testid="aiu-workspaces">
            <CardTitle>{group === null ? t('aiUsage.byWorkspace') : t('aiUsage.byWorkspaceIn', { name: groupLabel(group) })}</CardTitle>
            <Hint>{t('aiUsage.byWorkspaceHint')}</Hint>
            <Head $cols={WS_COLS}><span>{t('aiUsage.colWorkspace')}</span><span>{t('aiUsage.colUsers')}</span><span>{t('aiUsage.calls')}</span><HideNarrow>{t('aiUsage.tokens')}</HideNarrow><span>{t('aiUsage.cost')}</span></Head>
            {data.workspaces.length === 0 && <Dim>{t('aiUsage.emptyTitle')}</Dim>}
            {data.workspaces.map((w) => {
              const on = biz === w.business_id;
              return (
                <RowBtn key={w.business_id} type="button" $cols={WS_COLS} $on={on} aria-pressed={on}
                  data-testid={`aiu-ws-${w.business_id}`}
                  onClick={() => setBiz(on ? null : w.business_id)}>
                  <Who>
                    <Key $muted={w.business_id === 0} title={wsLabel(w.business_id, w.business_name)}>{wsLabel(w.business_id, w.business_name)}</Key>
                    {w.business_id !== 0 && <Mail>{groupLabel(w.group)}</Mail>}
                  </Who>
                  <Num>{n(w.users)}</Num>
                  <Num>{n(w.calls)}</Num>
                  <NumNarrow>{compact(w.tokens_in + w.tokens_out)}</NumNarrow>
                  <Num $strong>{money(w.cost_usd)}</Num>
                </RowBtn>
              );
            })}
          </Card>

          {group === null && biz === null && <AiNoWorkspaceCard kinds={data.no_workspace} />}

          <Card data-testid="aiu-users">
            <TitleRow>
              <CardTitle>{selectedWs || biz !== null ? t('aiUsage.byUserIn', { name: wsLabel(biz as number, selectedWs?.business_name ?? null) })
                : group !== null ? t('aiUsage.byUserIn', { name: groupLabel(group) }) : t('aiUsage.byUser')}</CardTitle>
              {biz !== null && <LinkBtn type="button" onClick={() => setBiz(null)}>{t('aiUsage.showAll')}</LinkBtn>}
            </TitleRow>
            {scoped && (biz !== null || group !== null) && (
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
