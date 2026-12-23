// Q조직 D1 — 대시보드 3단(회사/부서) 조직 현황 패널.
//   scope=company → 주간 완료 · 부서별 · 사람별 업무량 / scope=department → 주간 완료 · 사람별 업무량 (2026-12-22 docs/DASHBOARD_ROLE_CHARTS_DESIGN.md).
//   개인(personal)은 기존 DashboardPage 콘텐츠가 담당 (이 컴포넌트는 company/department 만).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { fetchOrgOverview, type OrgOverview } from '../../services/org';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { LegendRow } from '../Common/chartKit';
import { WeeklyDoneChart } from './DashboardChartSlot';
import { rowKeys } from './DashboardBlocks';

interface Props { bizId: number; scope: 'company' | 'department'; departmentId?: number | null; }

const ROWS_MAX = 10;
const C_ON = '#14b8a6'; const C_LATE = '#ef4444';

const OrgScopeOverview: React.FC<Props> = ({ bizId, scope, departmentId }) => {
  const { t } = useTranslation('org');
  const navigate = useNavigate();
  const [data, setData] = useState<OrgOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(false);

  const [allRows, setAllRows] = useState(false);
  // 범위를 바꾼 뒤 늦게 온 옛 응답은 버린다
  const seq = useRef(0);

  // silent = 다시 읽기(소켓·재연결·탭 복귀) — 옛 값을 둔 채 바꿔 깜빡이지 않는다. 실패해도 옛 값 유지.
  const load = useCallback((silent: boolean) => {
    const my = ++seq.current;
    if (!silent) { setLoading(true); setErr(false); }
    fetchOrgOverview(bizId, scope, scope === 'department' ? (departmentId || undefined) : undefined)
      .then((d) => { if (my === seq.current) { setData(d); setErr(false); } })
      .catch(() => { if (my === seq.current && !silent) setErr(true); })
      .finally(() => { if (my === seq.current) setLoading(false); });
  }, [bizId, scope, departmentId]);
  useEffect(() => { setAllRows(false); load(false); return () => { seq.current += 1; }; }, [load]);

  // 실시간 — 방 참여는 대시보드 페이지가 한다. 여기서는 듣기만.
  const silentLoad = useCallback(() => load(true), [load]);
  useVisibilityRefresh(silentLoad);
  useEffect(() => {
    let pending: number | null = null;
    const debounced = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; silentLoad(); }, 250);
    };
    const offs = ['task:new', 'task:updated', 'task:deleted', 'org:updated'].map((ev) => onSocket(ev, debounced));
    window.addEventListener('socket:reconnected', silentLoad);
    return () => {
      if (pending) window.clearTimeout(pending);
      offs.forEach((off) => off());
      window.removeEventListener('socket:reconnected', silentLoad);
    };
  }, [silentLoad]);

  const people = useMemo(() => (data?.byMember || []).filter((m) => m.user_id != null)   // 아직 수락 전인 초대(계정 없음)는 업무가 없다
    .sort((x, y) => Number(!!x.is_ai) - Number(!!y.is_ai) || y.active - x.active || y.overdue - x.overdue), [data]);

  if (loading) return <Skeleton><Bar /><Bar /><Bar /></Skeleton>;
  if (err || !data) return <Dim>{t('dashboard.loadFail', { defaultValue: '조직 현황을 불러오지 못했어요.' }) as string}</Dim>;

  const maxDept = Math.max(1, ...data.byDepartment.map((d) => d.active));
  const maxPerson = Math.max(1, ...people.map((m) => m.active));
  // 부서가 하나도 없으면 «미배정» 한 줄만 나온다 — 그리지 않는다
  const showDepts = scope === 'company' && data.byDepartment.some((d) => d.id != null);
  const shown = allRows ? people : people.slice(0, ROWS_MAX);

  return (
    <Wrap>
      <Stats>
        <StatCard><StatNum>{data.members}</StatNum><StatLabel>{t('dashboard.members') as string}</StatLabel></StatCard>
        <StatCard><StatNum>{data.activeTasks}</StatNum><StatLabel>{t('dashboard.activeTasks') as string}</StatLabel></StatCard>
        <StatCard><StatNum>{data.doneThisWeek}</StatNum><StatLabel>{t('dashboard.doneThisWeek') as string}</StatLabel></StatCard>
        <StatCard $alert={data.overdue > 0}><StatNum $alert={data.overdue > 0}>{data.overdue}</StatNum><StatLabel>{t('dashboard.overdue') as string}</StatLabel></StatCard>
      </Stats>

      <Pair $two={showDepts}>
        {data.weekly && (
          <Section $flush data-testid="org-weekly-done">
            <SecTitle>{t('dashboard.weeklyDone') as string}<Hint>{t('dashboard.weeklyHint') as string}</Hint></SecTitle>
            <WeeklyDoneChart weekly={data.weekly} />
          </Section>
        )}
      {showDepts && (
        <Section>
          <SecTitle>{t('dashboard.byDepartment') as string}</SecTitle>
          {data.byDepartment.map((d) => (
            <BreakRow key={d.id ?? 'none'} data-testid="org-dept-row">
              <BreakName>
                <Dot $c={d.color || '#cbd5e1'} />
                <NameText>{d.name || (t('dashboard.unassignedDept') as string)}</NameText>
                <MutedCount>· {t('dashboard.members') as string} {d.member_count}</MutedCount>
              </BreakName>
              <BreakBarWrap><BreakBar style={{ width: `${(d.active / maxDept) * 100}%` }} /></BreakBarWrap>
              <BreakVal>{d.active}</BreakVal>
            </BreakRow>
          ))}
        </Section>
      )}

      </Pair>

      {people.length > 0 && (
        <Section data-testid="org-workload">
          <SecTitle>{t('dashboard.workload') as string}</SecTitle>
          {people.every((m) => m.active === 0) ? <Dim>{t('dashboard.noActive') as string}</Dim> : (<>
            <LegendRow items={[{ color: C_ON, label: t('dashboard.legendOnTrack') as string }, { color: C_LATE, label: t('dashboard.legendOverdue') as string }]} />
            {shown.map((m) => {
              const go = () => navigate(`/tasks/workspace?assignee=${m.user_id}`);
              return (
                <BreakRow key={m.user_id} $click onClick={go} {...rowKeys(go)} data-testid="org-workload-row">
                  <BreakName><NameText>{m.name}</NameText>{m.job_title && <MutedCount>· {m.job_title}</MutedCount>}</BreakName>
                  <BreakBarWrap>
                    <Stack style={{ width: `${(m.active / maxPerson) * 100}%` }}>
                      {m.active - m.overdue > 0 && <i style={{ flexGrow: m.active - m.overdue, background: C_ON }} />}
                      {m.overdue > 0 && <i style={{ flexGrow: m.overdue, background: C_LATE }} />}
                    </Stack>
                  </BreakBarWrap>
                  <BreakVal>{m.active}{m.overdue > 0 && <OverdueTag>{t('dashboard.overdueN', { n: m.overdue }) as string}</OverdueTag>}</BreakVal>
                </BreakRow>
              );
            })}
            {people.length > ROWS_MAX && (
              <MoreBtn type="button" onClick={() => setAllRows((v) => !v)}>
                {(allRows ? t('dashboard.showLess') : t('dashboard.showMore', { n: people.length - ROWS_MAX })) as string}
              </MoreBtn>
            )}
          </>)}
        </Section>
      )}
    </Wrap>
  );
};

export default OrgScopeOverview;

const Wrap = styled.div`display: flex; flex-direction: column; gap: 16px; margin-bottom: 20px;`;
const Stats = styled.div`
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px;
  @media (max-width: 640px) { grid-template-columns: repeat(2, 1fr); }
`;
const StatCard = styled.div<{ $alert?: boolean }>`
  background: #fff; border: 1px solid ${(p) => (p.$alert ? '#FECACA' : '#e2e8f0')}; border-radius: 12px;
  padding: 16px; display: flex; flex-direction: column; gap: 4px;
`;
const StatNum = styled.div<{ $alert?: boolean }>`font-size: 1.5rem; font-weight: 700; color: ${(p) => (p.$alert ? '#EF4444' : '#0f172a')};`;
const StatLabel = styled.div`font-size: 0.75rem; color: #64748b; font-weight: 600;`;
const Section = styled.div<{ $flush?: boolean }>`
  background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px 18px; min-width: 0;
  ${(p) => p.$flush && 'padding: 16px 8px 8px; & > :first-child { padding: 0 10px; }'}
`;
const Pair = styled.div<{ $two: boolean }>`
  display: grid; gap: 16px; align-items: start; grid-template-columns: minmax(0, 1fr);
  @media (min-width: 1200px) { ${(p) => p.$two && 'grid-template-columns: repeat(2, minmax(0, 1fr));'} }
`;
const Hint = styled.span`margin-left: 8px; font-size: 0.6875rem; font-weight: 500; color: #64748b;`;
const Stack = styled.div`
  display: flex; gap: 2px; height: 100%; border-radius: 999px; overflow: hidden; transition: width 0.3s;
  & > i { display: block; flex: 1 1 0; min-width: 4px; }
`;
const NameText = styled.span`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
const MoreBtn = styled.button`
  width: 100%; min-height: 36px; margin-top: 6px; border: none; border-radius: 8px; background: transparent; cursor: pointer;
  font: inherit; font-size: 0.75rem; font-weight: 600; color: #0F766E;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20,184,166,0.3); }
`;
const SecTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0f172a; margin-bottom: 12px;`;
const BreakRow = styled.div<{ $click?: boolean }>`
  display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 2fr) 108px; gap: 12px; align-items: center; padding: 7px 0;
  /* 폰 — 이름·숫자 윗줄, 막대 아랫줄(한 줄이면 부서 이름이 글자마다 꺾였다) */
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr) auto; gap: 6px 12px; }
  ${(p) => p.$click && 'cursor: pointer; border-radius: 8px; margin: 0 -8px; padding: 7px 8px; &:hover { background: #f8fafc; }'}
`;
const BreakName = styled.div`font-size: 0.8125rem; font-weight: 600; color: #334155; display: flex; align-items: center; gap: 6px; min-width: 0;`;
const Dot = styled.span<{ $c: string }>`width: 9px; height: 9px; border-radius: 50%; background: ${(p) => p.$c}; flex-shrink: 0;`;
const MutedCount = styled.span`white-space: nowrap; font-size: 0.75rem; color: #94a3b8; font-weight: 500;`;
const BreakBarWrap = styled.div`@media (max-width: 640px) { grid-row: 2; grid-column: 1 / -1; } height: 8px; background: #f1f5f9; border-radius: 999px; overflow: hidden;`;
const BreakBar = styled.div`height: 100%; background: #14b8a6; border-radius: 999px; transition: width 0.3s;`;
const BreakVal = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0f172a; text-align: right; display: flex; align-items: center; gap: 6px; justify-content: flex-end;`;
const OverdueTag = styled.span`font-size: 0.6875rem; font-weight: 700; color: #B91C1C; background: #FEF2F2; white-space: nowrap; border-radius: 999px; padding: 1px 6px;`;
const Dim = styled.div`padding: 24px; text-align: center; font-size: 0.8125rem; color: #94a3b8;`;
const Skeleton = styled.div`display: flex; flex-direction: column; gap: 10px; margin-bottom: 20px;`;
const Bar = styled.div`height: 48px; background: #f1f5f9; border-radius: 12px; animation: pulse 1.2s ease-in-out infinite; @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.5; } }`;
