// 관리자 > 사용 통계 > 메뉴별 사용량(4차 · 2026-12-19, Irene «제대로 사용하는지는 메뉴별로 업데이트나 정보량이 얼마나 있나 봐야지. 사용빈도.»).
//   서버: GET /api/admin/usage-stats/menus (services/usageAnalytics/menuVolume) — 정의 docs/ADMIN_USAGE_ANALYTICS_DESIGN.md «4차»(Fable 판정이 정본).
//   만든 것 = 그 날 새로 생긴 건수(정보량) · 손댄 것 = 그 날 손댄 대상 수(같은 문서를 열 번 저장해도 1) · 쓴 날 = 사람 몫이 있던 날.
//   사람 이름·근태 시각은 오지 않는다 — 워크스페이스·메뉴 단위 숫자만. 메뉴끼리 단위가 달라 합계를 내지 않는다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import { apiFetch } from '../../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import TopMenusCard, { type TopMenus } from './TopMenusCard';
import { Card, CardTitle, Dim, ErrLine, Head, HideNarrow, Hint, Key, Muted, NARROW, Note, Num, Row, SmallNum, Stat, StatLabel, StatNum, Stats, Tag, TitleRow, n, excludedKey, scopeQs, type Scope } from './kit';

interface Made { human: number; ai: number; system: number; unsplit: number }
interface Touched { human: number; ai: number }
interface MenuRow {
  menu: string; made: Made | null; touched: Touched | null; used_days: number | null; workspaces: number | null;
  max_people: number | null; opened_days: number | null; grade: 'none' | 'tried' | 'used' | null;
  daily: Array<{ date: string; human: number; ai: number; system: number }>;
}
interface TaskFlow { created: number; to_others: number; requests: number; completed: number; open_now: number; overdue_now: number; unacked_now: number }
const FLOW_WINDOW = ['created', 'to_others', 'requests', 'completed'] as const;
const FLOW_NOW = ['open_now', 'overdue_now', 'unacked_now'] as const;
interface Data {
  days: number; since: string; until: string; business: { id: number; name: string | null; excluded: string | null } | null;
  menu_work_from: string | null; backfilled_until: string | null; menu_tracking_from: string; live_from: string | null; recorded_days: number;
  menus: MenuRow[]; task_flow: TaskFlow | null; top_menus: TopMenus | null; other_prefixes: Array<{ prefix: string; n: number }>; workspaces: Array<{ id: number; name: string | null; excluded: string | null }>;
}

const SPLIT = new Set(['task', 'talk', 'calendar', 'mail', 'attendance']); // 사람/AI/자동을 가를 수 있는 메뉴(나머지는 «구분 없음»)
const COLS = '112px 64px minmax(0, 1fr) minmax(0, 1fr) 64px 64px 56px minmax(0, 1.4fr)';
const NARROW_COLS = '88px 48px minmax(0, 1fr) minmax(0, 1fr)';
const GRADE_TONE: Record<string, 'gray' | 'amber' | undefined> = { none: 'gray', tried: 'amber', used: undefined };

function dateList(since: string, until: string) {
  const out: string[] = [];
  for (let d = new Date(`${since}T00:00:00Z`); d.toISOString().slice(0, 10) <= until; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

export default function MenuVolumeTab({ days, scope }: { days: number; scope: Scope }) {
  const { t } = useTranslation('admin');
  const [ws, setWs] = useState<number | null>(null);
  const [wsList, setWsList] = useState<Data['workspaces']>([]);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/usage-stats/menus?days=${days}${scopeQs(scope)}${ws ? `&business_id=${ws}` : ''}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
      if (!ws) setWsList(j.data.workspaces || []); // 고르기 목록은 전체 보기에서 받은 것을 유지
    } finally { setLoading(false); }
  }, [days, scope, ws]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const wsOptions: PlanQSelectOption[] = useMemo(() => [
    { value: '', label: t('usageStats.daily.allWs') as string },
    ...wsList.map((w) => ({ value: String(w.id), label: w.name || (t('usageStats.unnamed', { id: w.id }) as string) })),
  ], [wsList, t]);
  const allDates = useMemo(() => (data ? dateList(data.since, data.until) : []), [data]);
  const menuName = (k: string) => (k === 'other' ? t('usageStats.menus.other') : t(`usageStats.menu.${k}`, { defaultValue: k })) as string;
  const before = (d: string) => !data?.menu_work_from || d < data.menu_work_from;

  const madeCell = (m: MenuRow) => {
    if (!m.made) return <Num as="span"><Muted>—</Muted></Num>;
    const main = m.made.human + m.made.ai + m.made.unsplit;
    const parts: string[] = [];
    if (SPLIT.has(m.menu)) {
      if (m.menu === 'attendance') {
        return (
          <Num as="span" title={t('usageStats.menus.attTitle') as string}>
            {n(m.made.human)}<SmallNum>{t('usageStats.menus.attAuto', { n: m.made.system })}</SmallNum>
          </Num>
        );
      }
      if (m.made.ai) parts.push(t('usageStats.menus.ai', { n: m.made.ai }) as string);
      if (m.made.system) parts.push(t(m.menu === 'mail' ? 'usageStats.menus.inbound' : 'usageStats.menus.auto', { n: m.made.system }) as string);
    } else parts.push(t('usageStats.menus.unsplit') as string);
    return <Num as="span">{n(main)}{parts.length > 0 && <SmallNum>{parts.join(' · ')}</SmallNum>}</Num>;
  };
  const touchedCell = (m: MenuRow) => {
    if (!m.touched) return <Num as="span"><Muted>—</Muted></Num>;
    return <Num as="span">{n(m.touched.human)}{m.touched.ai > 0 && <SmallNum>{t('usageStats.menus.ai', { n: m.touched.ai })}</SmallNum>}</Num>;
  };
  const spark = (m: MenuRow) => {
    if (m.used_days === null) return <Muted>—</Muted>;
    const by = new Map(m.daily.map((d) => [d.date, d]));
    const max = Math.max(1, ...m.daily.map((d) => d.human + d.ai));
    return (
      <Spark aria-hidden>
        {allDates.map((d) => {
          const v = by.get(d);
          if (before(d)) return <Bar key={d} $h={100} $c="repeating-linear-gradient(45deg,#f1f5f9 0 2px,#fff 2px 4px)" title={`${d} · ${t('usageStats.daily.before')}`} />;
          const h = v ? ((v.human + v.ai) / max) * 100 : 0;
          return <Bar key={d} $h={Math.max(h, 4)} $c={v && v.human > 0 ? '#14b8a6' : v && v.ai > 0 ? '#99f6e4' : '#e2e8f0'}
            title={t('usageStats.menus.dayTitle', { date: d, human: v?.human || 0, ai: v?.ai || 0 }) as string} />;
        })}
      </Spark>
    );
  };

  return (
    <>
      <Note>
        {data?.menu_tracking_from && data.until < data.menu_tracking_from && <>{t('usageStats.menus.openedFrom', { from: data.menu_tracking_from })} </>}
        {data?.menu_work_from
          ? t('usageStats.menus.note', { from: data.menu_work_from, until: data.backfilled_until || data.menu_work_from, recorded: data.recorded_days })
          : t('usageStats.menus.noteNoData')}
      </Note>
      {err && <ErrLine>{err}</ErrLine>}
      {data?.top_menus && <TopMenusCard data={data.top_menus} from={data.menu_tracking_from} />}
      <Card data-testid="us-menus">
        <TitleRow>
          <CardTitle>
            {t('usageStats.menus.title')}
            {data?.business && data.business.excluded && <Tag>{t(excludedKey(data.business.excluded))}</Tag>}
          </CardTitle>
          <Tools>
            <WsSel>
              <PlanQSelect size="sm" isSearchable isClearable={false} value={wsOptions.find((o) => o.value === String(ws ?? '')) || wsOptions[0]}
                options={wsOptions} onChange={(o) => setWs(Number((o as PlanQSelectOption)?.value) || null)} />
            </WsSel>
          </Tools>
        </TitleRow>
        <Hint>{t('usageStats.menus.hint')} {t('usageStats.menus.adminMixed')}</Hint>
        {loading && !data ? <Dim>{t('usageStats.loading')}</Dim> : !data || !data.menu_work_from ? (
          <EmptyState title={t('usageStats.menus.empty') as string} />
        ) : (
          <div data-testid="us-menus-table">
            <Head $cols={COLS} $narrow={NARROW_COLS}>
              <span>{t('usageStats.menus.colMenu')}</span>
              <Num as="span" title={t('usageStats.menus.colDaysTitle') as string}>{t('usageStats.menus.colDays')}</Num>
              <Num as="span">{t('usageStats.menus.colMade')}</Num>
              <Num as="span">{t('usageStats.menus.colTouched')}</Num>
              <HideNarrow><Num as="div">{ws ? t('usageStats.menus.colGrade') : t('usageStats.menus.colWs')}</Num></HideNarrow>
              <HideNarrow><Num as="div">{t('usageStats.menus.colPeople')}</Num></HideNarrow>
              <HideNarrow><Num as="div">{t('usageStats.menus.colOpened')}</Num></HideNarrow>
              <HideNarrow><span>{t('usageStats.menus.colTrend')}</span></HideNarrow>
            </Head>
            {data.menus.map((m) => (
              <Row key={m.menu} $cols={COLS} $narrow={NARROW_COLS} data-testid={`us-menu-${m.menu}`}>
                <Key $muted={m.used_days === null}>{menuName(m.menu)}</Key>
                <Num>{m.used_days === null ? <Muted>—</Muted> : <>{n(m.used_days)}<Muted>/{data.recorded_days}</Muted></>}</Num>
                {madeCell(m)}
                {touchedCell(m)}
                <HideNarrow><Num as="div">{ws
                  ? (m.grade ? <Tag $tone={GRADE_TONE[m.grade]}>{t(`usageStats.menus.grade.${m.grade}`)}</Tag> : <Muted>—</Muted>)
                  : (m.workspaces === null ? <Muted>—</Muted> : n(m.workspaces))}</Num></HideNarrow>
                <HideNarrow><Num as="div">{m.max_people === null ? <Muted>—</Muted> : n(m.max_people)}</Num></HideNarrow>
                <HideNarrow><Num as="div">{m.opened_days === null ? <Muted>—</Muted> : (data.until < data.menu_tracking_from ? <Muted>{t('usageStats.daily.before')}</Muted> : n(m.opened_days))}</Num></HideNarrow>
                <HideNarrow>{spark(m)}</HideNarrow>
              </Row>
            ))}
          </div>
        )}
      </Card>

      {data?.task_flow && (
        <Card data-testid="us-task-flow">
          <TitleRow><CardTitle>{t('usageStats.menus.flow.title')}{data.business && <Tag $tone="gray">{data.business.name || t('usageStats.unnamed', { id: data.business.id })}</Tag>}</CardTitle></TitleRow>
          <Hint>{t('usageStats.menus.flow.hint', { since: data.since, until: data.until })}</Hint>
          <Stats>
            {FLOW_WINDOW.map((k) => (
              <Stat key={k} data-testid={`us-flow-${k}`}><StatNum>{n(data.task_flow![k])}</StatNum><StatLabel>{t(`usageStats.menus.flow.${k}`)}</StatLabel></Stat>
            ))}
          </Stats>
          <Hint>{t('usageStats.menus.flow.nowHint')}</Hint>
          <Stats>
            {FLOW_NOW.map((k) => (
              <Stat key={k} data-testid={`us-flow-${k}`}><StatNum>{n(data.task_flow![k])}</StatNum><StatLabel>{t(`usageStats.menus.flow.${k}`)}</StatLabel></Stat>
            ))}
          </Stats>
        </Card>
      )}

      {data && data.menu_work_from && (
        <Card data-testid="us-menus-defs">
          <CardTitle>{t('usageStats.menus.defsTitle')}</CardTitle>
          <Defs>
            <li>{t('usageStats.menus.defMade')}</li>
            <li>{t('usageStats.menus.defTouched')}</li>
            <li>{t('usageStats.menus.defDays')}</li>
            <li>{t('usageStats.menus.defAtt')}</li>
            {data.live_from && <li>{t('usageStats.menus.defLive', { from: data.live_from })}</li>}
          </Defs>
          {data.other_prefixes.length > 0 && (
            <>
              <Hint>{t('usageStats.menus.otherHint')}</Hint>
              <Prefixes data-testid="us-menus-other">
                {data.other_prefixes.map((p) => <code key={p.prefix}>{p.prefix} {n(p.n)}</code>)}
              </Prefixes>
            </>
          )}
        </Card>
      )}
    </>
  );
}

const Tools = styled.div`display: flex; align-items: center; gap: 10px; flex-wrap: wrap; ${NARROW} { width: 100%; }`;
const WsSel = styled.div`min-width: 200px; ${NARROW} { flex: 1; min-width: 0; }`;
// 날별 막대는 그림이지 컨트롤이 아니다 — 높이를 글자 단위로(컨트롤 높이 토큰 대상 아님)
const Spark = styled.div`display: flex; align-items: flex-end; gap: 1px; height: 1.5rem; min-width: 0;`;
const Bar = styled.span<{ $h: number; $c: string }>`flex: 1 1 0; min-width: 1px; height: ${(p) => p.$h}%; background: ${(p) => p.$c}; border-radius: 1px;`;
const Defs = styled.ul`margin: 6px 0 10px; padding-left: 18px; font-size: 0.75rem; color: #475569; line-height: 1.6;`;
const Prefixes = styled.div`display: flex; flex-wrap: wrap; gap: 6px;
  code { font-size: 0.6875rem; background: #f1f5f9; color: #475569; border-radius: 6px; padding: 2px 6px; }`;
