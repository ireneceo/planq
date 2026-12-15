// 사이클 Q-G — Insights 통계·분석 진입점.
// 좌측 nav 의 2뎁스 메뉴 → /stats/{tab} 으로 진입하면 각 TabComponent 가 마운트됨.
// 페이지는 PageShell + 기간 셀렉터 + 탭별 컴포넌트.

import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import PageShell from '../../components/Layout/PageShell';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import { useAuth } from '../../contexts/AuthContext';
import { useIsNarrow } from '../../hooks/useMediaQuery';
import type { PdfTab, RangePreset, StatsSegment, TasksFilter } from '../../services/insights';
import PdfReportButton from './PdfReportButton';
import styled from 'styled-components';
import TasksTab from './tabs/TasksTab';
import OverviewTab from './tabs/OverviewTab';
import ProfitTab from './tabs/ProfitTab';
import TeamTab from './tabs/TeamTab';
import FinanceTab from './tabs/FinanceTab';
import ReportsTab from './tabs/ReportsTab';
import WeeklyTrendTab from './tabs/WeeklyTrendTab';
import EntryTab from './tabs/EntryTab';
import { AttendanceStatsSection } from '../Attendance/AttendanceStatsSection';   // 근태·휴가 — 설정에서 옮겨 옴(2026-12-13)
import { attendanceOn } from '../../utils/workspaceModules';

type TabKey = 'overview' | 'tasks' | 'weekly' | 'profit' | 'team' | 'attendance' | 'finance' | 'entry' | 'reports';
const ALL_TABS: TabKey[] = ['overview', 'tasks', 'weekly', 'profit', 'team', 'attendance', 'finance', 'entry', 'reports'];


const InsightsPage: React.FC = () => {
  const { t } = useTranslation('insights');
  const navigate = useNavigate();
  const { user } = useAuth();
  // user.business_id 우선, 없으면 첫 워크스페이스 fallback (platform_admin 같이 active workspace 없는 케이스)
  const bizId = user?.business_id
    ? Number(user.business_id)
    : (user?.workspaces?.[0]?.business_id ? Number(user.workspaces[0].business_id) : null);

  const [params, setParams] = useSearchParams();
  const { tab: tabParam } = useParams<{ tab?: string }>();
  const tab: TabKey = (ALL_TABS.includes(tabParam as TabKey) ? tabParam : 'overview') as TabKey;
  const range = (params.get('range') as RangePreset) || '30d';
  const segment = (['all', 'client', 'internal'].includes(params.get('segment') || '') ? params.get('segment') : 'client') as StatsSegment;
  // 세그먼트 토글은 수익성(profit) 탭에만 — 전용 '내부 투자' 뷰가 있는 유일한 탭.
  //   overview/team/finance 는 매출/가동률이 본질적으로 고객 기반이라 항상 고객(internal 제외) 집계.
  const segmentTabs: TabKey[] = ['profit'];
  // «PDF 보고서» — 1단계 6개 탭(근태·주간 추이는 2단계, 보고서 탭은 이미 PDF). Fable 설계 2026-12-15.
  const PDF_TABS: TabKey[] = ['overview', 'tasks', 'profit', 'team', 'finance', 'entry'];
  const [tasksFilter, setTasksFilter] = useState<TasksFilter | null>(null);
  const onTasksFilter = useCallback((f: TasksFilter) => setTasksFilter(f), []);
  const showSegment = segmentTabs.includes(tab);

  // 근태·휴가 통계 — 남의 근무시간이라 **관리자(owner·admin)만**, 근태 기능이 켜졌을 때만(2026-12-13 Fable 설계 판정).
  //   통계 읽기 권한(insights)을 받은 멤버에게 열리지 않는다 — 서버 /api/attendance/stats 의 isManager 와 같은 선.
  //   (user 를 아직 모르면 판정을 미룬다 — 부팅 중에 개요로 튕기지 않게)
  const attendanceAllowed = !!user && (user.business_role === 'owner' || user.business_role === 'admin') && attendanceOn(user.modules);

  // 잘못된 path → /stats/overview 로 정정
  useEffect(() => {
    if (tabParam && !ALL_TABS.includes(tabParam as TabKey)) {
      navigate('/stats/overview', { replace: true });
    } else if (tab === 'attendance' && user && !attendanceAllowed) {
      navigate('/stats/overview', { replace: true });
    }
  }, [tabParam, tab, user, attendanceAllowed, navigate]);

  // 기간 라벨 — 하드코딩 영어('Last 30 days') 제거, ko/en locale(range.*) 정합. t() 폴백 인라인.
  const RANGE_OPTIONS: PlanQSelectOption[] = [
    { value: '7d',         label: t('range.7d', { defaultValue: '최근 7일' }) as string },
    { value: '30d',        label: t('range.30d', { defaultValue: '최근 30일' }) as string },
    { value: '90d',        label: t('range.90d', { defaultValue: '최근 90일' }) as string },
    { value: 'month',      label: t('range.month', { defaultValue: '이번 달' }) as string },
    { value: 'prev-month', label: t('range.prev-month', { defaultValue: '지난 달' }) as string },
    { value: 'quarter',    label: t('range.quarter', { defaultValue: '이번 분기' }) as string },
  ];

  const setRange = (r: string) => {
    const next = new URLSearchParams(params);
    next.set('range', r);
    setParams(next, { replace: true });
  };
  const setSegment = (s: StatsSegment) => {
    const next = new URLSearchParams(params);
    next.set('segment', s);
    setParams(next, { replace: true });
  };

  const headerActions = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {showSegment && (
        <SegGroup role="group" aria-label={t('segment.label', '프로젝트 구분') as string}>
          {(['client', 'internal', 'all'] as StatsSegment[]).map((s) => (
            <SegBtn key={s} type="button" $active={segment === s} onClick={() => setSegment(s)}>
              {t(`segment.${s}`, s === 'client' ? '고객' : s === 'internal' ? '내부' : '전체')}
            </SegBtn>
          ))}
        </SegGroup>
      )}
      {bizId && PDF_TABS.includes(tab) && (
        <PdfReportButton businessId={bizId} tab={tab as PdfTab} range={range} segment={segment} tasksFilter={tab === 'tasks' ? tasksFilter : null} />
      )}
      {tab !== 'attendance' && <PlanQSelect
        size="sm"
        isClearable={false}
        isSearchable={false}
        value={RANGE_OPTIONS.find((o) => o.value === range) || RANGE_OPTIONS[1]}
        options={RANGE_OPTIONS}
        onChange={(opt) => opt && setRange((opt as PlanQSelectOption).value as string)}
      />}
    </div>
  );

  // 탭별 페이지 타이틀 — 사이드바 메뉴와 일관. 모바일에선 긴 접두어("통계 · Insights ·")가
  //   폭을 잡아먹어 탭명이 ellipsis 로 잘려 다 같아 보였다(#170) → 좁은 폭에선 탭명만 노출.
  const titleNarrow = useIsNarrow(768);
  const tabTitle = t(`tabs.${tab}`, tab);
  const pageTitle = titleNarrow ? tabTitle : `${t('title', '통계 · Insights')} · ${tabTitle}`;

  if (!bizId) {
    return (
      <PageShell title={pageTitle} actions={headerActions}>
        <div style={{
          background: '#FFFFFF', border: '1px solid #E2E8F0', borderRadius: 12,
          padding: '60px 20px', textAlign: 'center',
        }}>
          <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#0F172A', marginBottom: 8 }}>
            {t('noWorkspace.title', '워크스페이스를 선택하세요')}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
            {t('noWorkspace.hint', '좌측 상단에서 워크스페이스를 선택한 후 통계를 확인할 수 있습니다.')}
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title={pageTitle} actions={headerActions}>
      {tab === 'overview' && <OverviewTab businessId={bizId} range={range} />}
      {tab === 'tasks' && <TasksTab businessId={bizId} range={range} onFilterChange={onTasksFilter} />}
      {tab === 'weekly' && <WeeklyTrendTab businessId={bizId} />}
      {tab === 'profit' && <ProfitTab businessId={bizId} range={range} segment={segment} />}
      {tab === 'team' && <TeamTab businessId={bizId} range={range} />}
      {tab === 'attendance' && attendanceAllowed && <AttendanceStatsSection bizId={bizId} />}
      {tab === 'finance' && <FinanceTab businessId={bizId} range={range} />}
      {tab === 'entry' && <EntryTab businessId={bizId} range={range} />}
      {tab === 'reports' && <ReportsTab businessId={bizId} range={range} />}
    </PageShell>
  );
};

const SegGroup = styled.div`display:inline-flex;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:8px;padding:2px;gap:2px;`;
const SegBtn = styled.button<{ $active?: boolean }>`
  padding:5px 12px;font-size:0.75rem;font-weight:600;border:none;border-radius:6px;cursor:pointer;font-family:inherit;white-space:nowrap;
  background:${p => p.$active ? '#FFFFFF' : 'transparent'};
  color:${p => p.$active ? '#0F766E' : '#64748B'};
  box-shadow:${p => p.$active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none'};
  &:hover{color:#0F766E;}
`;

export default InsightsPage;
