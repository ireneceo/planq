// 관리자 > 사용 통계 > 날짜별 접속(3차 · 2026-12-19, Irene «사용자 접속을 누가 했는지 날짜별로 … 매일매일 접속하는지 봐야»).
//   서버: GET /api/admin/usage-stats/people (services/usageAnalytics/people) — 새 정의 없음(접속 = usage_daily 줄).
//   줄 = 사람 × 워크스페이스 · 칸 = 그날 앱을 열었나(진하기 = 방문 수) · 맨 위 숫자 = 그날 접속한 사람 수(= 한눈에 그래프의 DAU).
//   기록 시작 전 날은 «기록 전» 회색 — «안 들어옴» 과 구별. 줄을 누르면 MemberDays(그 사람 날별) — 새 상세를 만들지 않는다.
//   오늘 칸이 왼쪽 끝(최근이 먼저 보이게) · 이름 칸은 가로 스크롤에도 붙어 있다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../../components/Common/EmptyState';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import { apiFetch } from '../../../contexts/AuthContext';
import { useTimeFormat } from '../../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../../hooks/useVisibilityRefresh';
import MemberDays from './MemberDays';
import { Dot } from './OnlineCard';
import type { PeopleData, PersonRow } from './peopleTypes';
import { Card, CardTitle, Dim, ErrLine, Hint, LinkBtn, NARROW, Note, Sub, Tag, TitleRow } from './kit';

const shade = (v: number) => (v >= 6 ? '#0f766e' : v >= 3 ? '#14b8a6' : '#5eead4');

export default function DailyTab({ days, includeExcluded, onToggleExcluded }: { days: number; includeExcluded: boolean; onToggleExcluded: () => void }) {
  const { t } = useTranslation('admin');
  const tf = useTimeFormat();
  const [ws, setWs] = useState<number | null>(null);
  const [data, setData] = useState<PeopleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/admin/usage-stats/people?days=${days}${includeExcluded ? '&include_excluded=1' : ''}${ws ? `&business_id=${ws}` : ''}`);
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.message || `HTTP ${r.status}`); return; }
      setData(j.data); setErr(null);
    } finally { setLoading(false); }
  }, [days, includeExcluded, ws]);
  useEffect(() => { setLoading(true); void load(); }, [load]);
  useVisibilityRefresh(() => { void load(); });

  const wsOptions: PlanQSelectOption[] = useMemo(() => [
    { value: '', label: t('usageStats.daily.allWs') as string },
    ...(data?.workspaces || []).map((w) => ({ value: String(w.business_id), label: w.name || (t('usageStats.unnamed', { id: w.business_id }) as string) })),
  ], [data, t]);
  const pf = (p: string) => t(`usageStats.platform.${p}`, { defaultValue: p }) as string;
  const weekday = (d: string) => t(`usageStats.weekday.${new Date(`${d}T00:00:00Z`).getUTCDay()}`) as string;
  const keyOf = (p: PersonRow) => `${p.business_id}:${p.user_id}`;
  const picked = data?.people.find((p) => keyOf(p) === pick) || null;
  const nameOf = (p: PersonRow) => p.name || (t('usageStats.members.noName', { id: p.user_id }) as string);

  return (
    <>
      <Note>{data?.tracking_started ? t('usageStats.ws.note', { started: data.tracking_started }) : t('usageStats.ws.noteNoData')}</Note>
      {err && <ErrLine>{err}</ErrLine>}
      <Card data-testid="us-daily">
        <TitleRow>
          <CardTitle>{t('usageStats.daily.title')}{data && <Count>{t('usageStats.daily.count', { count: data.total })}</Count>}</CardTitle>
          <Tools>
            <WsSel>
              <FieldLabel>{t('usageStats.daily.wsLabel')}</FieldLabel>
              <PlanQSelect size="sm" isSearchable isClearable={false} value={wsOptions.find((o) => o.value === String(ws ?? '')) || wsOptions[0]}
                options={wsOptions} onChange={(o) => { setPick(null); setWs(Number((o as PlanQSelectOption)?.value) || null); }} />
            </WsSel>
            <LinkBtn type="button" onClick={onToggleExcluded}>{includeExcluded ? t('usageStats.ws.hideExcluded') : t('usageStats.ws.showExcluded')}</LinkBtn>
          </Tools>
        </TitleRow>
        <Hint>{t('usageStats.daily.hint')}</Hint>
        {picked && (
          <MemberDays businessId={picked.business_id} userId={picked.user_id} days={days} name={nameOf(picked)} onClose={() => setPick(null)} />
        )}
        {loading && !data ? <Dim>{t('usageStats.loading')}</Dim> : !data || data.people.length === 0 ? (
          <EmptyState title={t('usageStats.daily.empty') as string} />
        ) : (
          <Scroll data-testid="us-daily-grid">
            {/* 표(table)로 그린다 — CSS grid 칸은 sticky 가 제 칸 밖으로 못 나가 폰에서 이름이 같이 밀려 나갔다 */}
            <Table>
              <thead>
                <tr>
                  <Th $sticky>{t('usageStats.daily.colPerson')}</Th>
                  <Th $num>{t('usageStats.daily.colDays')}</Th>
                  <Th $num>{t('usageStats.daily.colStreak')}</Th>
                  {data.dates.map((d, i) => {
                    const day = Number(d.date.slice(8));
                    return (
                      <Th key={d.date} $day title={t('usageStats.daily.dayTitle', { date: d.date, count: d.people }) as string} data-testid={`us-daily-head-${d.date}`}>
                        <Mo>{i === 0 || day === 1 ? `${Number(d.date.slice(5, 7))}/` : '\u00a0'}</Mo>
                        <span>{day}</span>
                        <Wd $we={[0, 6].includes(new Date(`${d.date}T00:00:00Z`).getUTCDay())}>{weekday(d.date)}</Wd>
                        <DayN>{d.tracked ? d.people : '—'}</DayN>
                      </Th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {data.people.map((p) => {
                  const on = new Map(p.cells.map((c) => [c.date, c]));
                  const k = keyOf(p);
                  return (
                    <Tr key={k} $on={pick === k}>
                      <NameTd>
                        <NameBtn type="button" onClick={() => setPick(pick === k ? null : k)} data-testid={`us-daily-row-${p.business_id}-${p.user_id}`}>
                          <NameLine title={`${t(`usageStats.online.${p.state}`)} · ${nameOf(p)}`}>
                            <Dot $s={p.state} />{nameOf(p)}
                            {p.role && <Tag>{t(`usageStats.role.${p.role}`, { defaultValue: p.role })}</Tag>}
                            {p.excluded && <Tag>{t('usageStats.excluded')}</Tag>}
                          </NameLine>
                          <Sub>{p.ws_name || t('usageStats.unnamed', { id: p.business_id })}{p.last_at ? ` · ${tf.formatDate(p.last_at)}` : ''}</Sub>
                        </NameBtn>
                      </NameTd>
                      <NumTd>{p.days_active}/{data.days}</NumTd>
                      <NumTd>{p.streak ? t('usageStats.daily.streak', { count: p.streak }) : '—'}</NumTd>
                      {data.dates.map((d) => {
                        const c = on.get(d.date);
                        return (
                          <DayTd key={d.date}>
                            {c ? (
                              <Box $c={shade(c.visits)} data-on="1"
                                title={t('usageStats.daily.cellTitle', { date: d.date, visits: c.visits, devices: c.platforms.map(pf).join('·') }) as string} />
                            ) : d.tracked ? (
                              <Box $c="#f1f5f9" title={t('usageStats.daily.emptyCell', { date: d.date }) as string} />
                            ) : (
                              <Box $c="transparent" $before title={t('usageStats.daily.before') as string} />
                            )}
                          </DayTd>
                        );
                      })}
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </Scroll>
        )}
        {data && data.total > data.people.length && <Hint>{t('usageStats.daily.more', { shown: data.people.length, total: data.total })}</Hint>}
      </Card>
    </>
  );
}

const Count = styled.span`margin-left: 8px; font-weight: 700; color: #0f766e;`;
const Tools = styled.div`display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-left: auto;`;
const WsSel = styled.label`display: flex; align-items: center; gap: 6px; min-width: 220px; ${NARROW} { min-width: 0; flex: 1; }`;
const FieldLabel = styled.span`font-size: 0.75rem; color: #64748b; white-space: nowrap;`;
const Scroll = styled.div`overflow-x: auto; margin: 0 -16px; padding: 0 16px;`;
const Table = styled.table`border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; font-size: 0.8125rem;`;
const cell = `padding: 6px 4px; border-bottom: 1px solid #f1f5f9; background: inherit;`;
const Th = styled.th<{ $sticky?: boolean; $num?: boolean; $day?: boolean }>`${cell} background: #fff; font-size: 0.6875rem; font-weight: 400; color: #94a3b8; border-bottom-color: #e2e8f0;
  vertical-align: bottom; white-space: nowrap; text-align: ${(p) => (p.$day ? 'center' : p.$num ? 'right' : 'left')};
  ${(p) => p.$day && 'width: 34px; min-width: 34px; > span { display: block; line-height: 1.3; }'}
  ${(p) => p.$num && 'min-width: 48px;'}
  ${(p) => p.$sticky && 'position: sticky; left: 0; z-index: 2; box-shadow: 1px 0 0 #e2e8f0;'}
  ${NARROW} { ${(p) => p.$day && 'width: 30px; min-width: 30px;'} }`;
const Mo = styled.span`font-size: 0.625rem; color: #cbd5e1;`;
const Wd = styled.span<{ $we: boolean }>`color: ${(p) => (p.$we ? '#f47230' : '#94a3b8')};`;
const DayN = styled.span`margin-top: 2px; font-weight: 700; color: #0f172a; font-variant-numeric: tabular-nums;`;
const Tr = styled.tr<{ $on: boolean }>`background: ${(p) => (p.$on ? '#f0fdfa' : '#fff')}; &:hover { background: #f8fafc; }`;
const NameTd = styled.td`${cell} position: sticky; left: 0; z-index: 1; box-shadow: 1px 0 0 #e2e8f0; padding: 0;
  width: 220px; max-width: 220px; ${NARROW} { width: 136px; max-width: 136px; }`;
const NameBtn = styled.button`display: flex; flex-direction: column; width: 100%; min-width: 0; padding: 6px 8px 6px 4px; border: none; background: transparent;
  text-align: left; font: inherit; cursor: pointer; &:focus-visible { outline: 2px solid #14b8a6; outline-offset: -2px; }`;
const NameLine = styled.span`color: #334155; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const NumTd = styled.td`${cell} text-align: right; color: #0f172a; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap;`;
const DayTd = styled.td`${cell} > span { margin: 0 auto; }`;
const Box = styled.span<{ $c: string; $before?: boolean }>`display: block; width: 18px; aspect-ratio: 1; border-radius: 4px; background: ${(p) => p.$c};
  ${(p) => p.$before && 'background-image: repeating-linear-gradient(45deg, #e2e8f0 0 2px, transparent 2px 5px);'}`;
