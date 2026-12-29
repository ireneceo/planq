// 관리자 > 사용 통계 > 워크스페이스 — 워크스페이스마다 접속·멤버·초대·단계·AI 비율. 줄을 누르면 멤버별 표.
//   서버: GET /api/admin/usage-stats/workspaces (dev-backend/services/usageAnalytics/report.workspaceTable)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import { apiFetch } from '../../../contexts/AuthContext';
import { useTimeFormat } from '../../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import MembersPanel from './MembersPanel';
import TrendPanel from './TrendPanel';
import OnlineCard, { type OnlineData } from './OnlineCard';
import TodayPeople from './TodayPeople';
import { useDur } from './charts';
import {
  Card, CardTitle, Defs, Dim, Muted, beforeActive, ErrLine, Head, HideNarrow, Hint, LinkBtn, NameRow, NameText, Note, Num, RowBtn, Stat, StatLabel, StatNum, Stats, Sub, Tag, Tags, TitleRow, Who, n, pct,
  excludedKey, scopeQs, sortRows, type Scope, type SortDir,
} from './kit';
import SortHead, { nextSort } from './SortHead';

interface WsRow {
  business_id: number; name: string | null; created_at: string; deleted: boolean; plan: string | null; subscription_status: string | null; excluded: 'exempt' | null;
  active_days: number; visits: number; active_people: number; last_seen_at: string | null;
  members_joined: number; invites_pending: number; members_active_7d: number; stage_done: number; ai_ratio: number | null; ai_work_total: number;
  active_seconds: number; person_days: number; avg_active_seconds: number | null;
}
interface Data { days: number; since: string; tracking_started: string | null; active_time_from: string; rows: WsRow[]; total: number; excluded_count?: number }

const COLS = 'minmax(0, 2fr) 64px 72px 64px 64px 84px 72px 56px 60px';
const NARROW_COLS = 'minmax(0, 1fr) 64px 64px 60px';

type SortKey = 'name' | 'people' | 'members7' | 'pending' | 'days' | 'last' | 'active' | 'stage' | 'ai' | 'created';
const SORT_GET: Record<SortKey, (r: WsRow) => string | number | null> = {
  name: (r) => r.name || '', people: (r) => r.active_people, members7: (r) => r.members_active_7d, pending: (r) => r.invites_pending,
  days: (r) => r.active_days, last: (r) => r.last_seen_at, active: (r) => r.avg_active_seconds, stage: (r) => r.stage_done, ai: (r) => r.ai_ratio,
  created: (r) => r.created_at,
};

export default function WorkspacesTab({ days, scope }: { days: number; scope: Scope }) {
  const { t } = useTranslation('admin');
  const tf = useTimeFormat();   // 날짜는 보는 사람 시간대로(서버 값은 UTC 시각)
  const day = (s: string | null) => (s ? tf.formatDate(s) : '—');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [online, setOnline] = useState<OnlineData | null>(null);
  const dur = useDur(t);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'last', dir: 'desc' });
  const [defsOpen, setDefsOpen] = useState(false);
  const onSort = (k: SortKey) => setSort((c) => nextSort(c, k, ['name']));

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/usage-stats/workspaces?days=${days}${scopeQs(scope)}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days, scope]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  // 기본 = 마지막 접속 최근순. 머리 칸을 누르면 그 칸으로(빈 값은 늘 맨 아래). 요약 숫자는 정렬과 무관.
  const rows = useMemo(() => sortRows(data?.rows || [], SORT_GET[sort.key], sort.dir), [data, sort]);
  const sum = useMemo(() => {
    const live = rows.filter((r) => !r.deleted);
    return {
      active: live.filter((r) => r.active_days > 0).length,
      people: live.reduce((a, r) => a + r.active_people, 0),
      pending: live.reduce((a, r) => a + r.invites_pending, 0),
      noTeam: live.filter((r) => r.members_joined <= 1).length,
    };
  }, [rows]);

  // 멤버 표는 «오늘 접속한 사람» 보다 아래, 워크스페이스 표보다 위에 열린다 — 어느 쪽에서 눌러도 그 자리로 데려간다
  const openMembers = useCallback((id: number) => {
    setOpen(id);
    window.requestAnimationFrame(() => document.querySelector('[data-testid="us-members"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, []);

  const label = (r: WsRow) => r.name || (t('usageStats.unnamed', { id: r.business_id }) as string);

  return (
    <>
      <Note>{data?.tracking_started ? t('usageStats.ws.note', { started: data.tracking_started }) : t('usageStats.ws.noteNoData')}</Note>
      {err && <ErrLine>{err}</ErrLine>}
      <OnlineCard onData={setOnline} />
      <TodayPeople days={days} scope={scope} open={open} onOpen={openMembers} />
      {/* 그래프는 하루로는 선이 안 된다 — «오늘» 을 골라도 7일로 그린다 */}
      {data?.tracking_started && <TrendPanel days={Math.max(7, days)} scope={scope} />}
      {loading && !data ? <Dim>{t('usageStats.loading')}</Dim> : !data || rows.length === 0 ? (
        <EmptyState title={t('usageStats.ws.emptyTitle') as string} description={t('usageStats.ws.emptyDesc') as string} />
      ) : (
        <>
          <Stats data-testid="us-ws-stats">
            <Stat><StatNum>{n(sum.active)} / {n(rows.filter((r) => !r.deleted).length)}</StatNum><StatLabel>{(days <= 1 ? t('usageStats.ws.statActiveToday') : t('usageStats.ws.statActive', { days }))}</StatLabel></Stat>
            <Stat><StatNum>{n(sum.people)}</StatNum><StatLabel>{t('usageStats.ws.statPeople')}</StatLabel></Stat>
            <Stat><StatNum>{n(sum.pending)}</StatNum><StatLabel>{t('usageStats.ws.statPending')}</StatLabel></Stat>
            <Stat><StatNum>{n(sum.noTeam)}</StatNum><StatLabel>{t('usageStats.ws.statNoTeam')}</StatLabel></Stat>
          </Stats>

          {open !== null && <MembersPanel businessId={open} days={days} online={online} onClose={() => setOpen(null)} />}

          <Card data-testid="us-ws-table">
            <TitleRow>
              <CardTitle>
                {t('usageStats.ws.title', { count: data.total })}
                {typeof data.excluded_count === 'number' && <Tag data-testid="us-ws-excluded-count">{t(`usageStats.scope.count_${scope}`, { count: data.excluded_count })}</Tag>}
              </CardTitle>
              <LinkBtn type="button" onClick={() => setDefsOpen((v) => !v)} aria-expanded={defsOpen} data-testid="us-ws-defs-toggle">
                {defsOpen ? t('usageStats.ws.defsHide') : t('usageStats.ws.defsShow')}
              </LinkBtn>
            </TitleRow>
            {defsOpen && (
              <Defs data-testid="us-ws-defs">
                {(['people', 'members7', 'pending', 'days', 'last', 'active', 'stage', 'ai'] as const).map((k) => <li key={k}>{t(`usageStats.ws.def.${k}`)}</li>)}
              </Defs>
            )}
            <Hint>{t('usageStats.ws.hint')}</Hint>
            <Head $cols={COLS} $narrow={NARROW_COLS}>
              <SortHead k="name" label={t('usageStats.ws.colWorkspace')} sort={sort} onSort={onSort} />
              <SortHead k="people" label={t('usageStats.ws.colPeople')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.people') as string} />
              <HideNarrow><SortHead k="members7" label={t('usageStats.ws.colMembers')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.members7') as string} /></HideNarrow>
              <HideNarrow><SortHead k="pending" label={t('usageStats.ws.colPending')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.pending') as string} /></HideNarrow>
              <SortHead k="days" label={t('usageStats.ws.colDays')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.days') as string} />
              <HideNarrow><SortHead k="last" label={t('usageStats.ws.colLast')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.last') as string} /></HideNarrow>
              <HideNarrow><SortHead k="active" label={t('usageStats.ws.colActive')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.active') as string} /></HideNarrow>
              <HideNarrow><SortHead k="stage" label={t('usageStats.ws.colStage')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.stage') as string} /></HideNarrow>
              <SortHead k="ai" label={t('usageStats.ws.colAi')} sort={sort} onSort={onSort} right title={t('usageStats.ws.def.ai') as string} />
            </Head>
            {rows.map((r) => (
              <RowBtn key={r.business_id} type="button" $cols={COLS} $narrow={NARROW_COLS} $on={open === r.business_id}
                onClick={() => (open === r.business_id ? setOpen(null) : openMembers(r.business_id))} data-testid={`us-ws-row-${r.business_id}`}>
                <Who>
                  <NameRow title={label(r)}>
                    <NameText $muted={r.deleted}>{label(r)}</NameText>
                    {(r.deleted || r.excluded) && (
                      <Tags>
                        {r.deleted && <Tag $tone="red">{t('usageStats.deleted')}</Tag>}
                        {r.excluded && <Tag title={t(`usageStats.excludedWhy.${r.excluded}`, { defaultValue: '' }) as string}>{t(excludedKey(r.excluded))}</Tag>}
                      </Tags>
                    )}
                  </NameRow>
                  <Sub>{t('usageStats.ws.created', { date: day(r.created_at) })}{r.plan ? ` · ${r.plan}` : ''}</Sub>
                </Who>
                <Num title={t('usageStats.ws.peopleTitle', { active: r.active_people, joined: r.members_joined }) as string}>{n(r.active_people)}/{n(r.members_joined)}</Num>
                <HideNarrow><Num as="div">{n(r.members_active_7d)}</Num></HideNarrow>
                <HideNarrow><Num as="div">{r.invites_pending ? <Tag $tone="amber">{n(r.invites_pending)}</Tag> : '0'}</Num></HideNarrow>
                <Num title={t('usageStats.ws.visitsTitle', { visits: r.visits }) as string}>{n(r.active_days)}</Num>
                <HideNarrow><Num as="div">{day(r.last_seen_at)}</Num></HideNarrow>
                <HideNarrow><Num as="div" title={t('usageStats.ws.activeTitle', { days: r.person_days }) as string}>
                  {r.person_days ? dur(r.avg_active_seconds) : beforeActive(data.active_time_from) ? <Muted>{t('usageStats.active.beforeShort')}</Muted> : '—'}
                </Num></HideNarrow>
                <HideNarrow><Num as="div">{r.stage_done}/5</Num></HideNarrow>
                <Num title={t('usageStats.ws.aiTitle', { total: r.ai_work_total }) as string}>{pct(r.ai_ratio)}</Num>
              </RowBtn>
            ))}
          </Card>
        </>
      )}
    </>
  );
}
