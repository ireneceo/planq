// 사이클 Q-D — Dashboard 진입 페이지 (피드백 반영판)
//   2026-12-15 업그레이드 (Irene «통계에서 의미있는 것 · 역할별 · 할일목록 · 좌우 빈공간» · Fable 설계 DESIGN-READY):
//   - 숫자 띠 4칸(모두 같음) + 바로가기 36px 줄 + 넓은 폭(≥1200) 2칸 그리드(왼쪽 할 일 / 오른쪽 현황·일정·알림)
//   - 대표·관리자만 오른쪽 맨 위 «이번 달 회사 현황»(통계 개요·재무 탭과 같은 함수 — /api/stats/:biz/dashboard-kpis)
//   - 이모지 → 라인 SVG 아이콘
//   - 박스 안 박스 제거 (Section 안의 List background 제거)
//   - "빠른 액션" 라벨 제거
//   - 인사말 제거 (PageShell 의 UserChip 우측 상단으로 이동됨)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import PageShell from '../../components/Layout/PageShell';
import HelpDot from '../../components/Common/HelpDot';
import OrgScopeOverview from '../../components/Dashboard/OrgScopeOverview';
import { fetchOrgOverview, type WeeklyDone } from '../../services/org';
import { RevenueTrend, WeeklyDoneChart } from '../../components/Dashboard/DashboardChartSlot';
import TrialStatusBanner from '../../components/Common/TrialStatusBanner';
import OnboardingCallCard from '../../components/Common/OnboardingCallCard';
import SignupSurveyCard from '../../components/Common/SignupSurveyCard';
import UsageWarningCard from '../../components/Common/UsageWarningCard';
import OnboardingChecklist from '../../components/Onboarding/OnboardingChecklist';
import SetupDoneBand from '../../components/Onboarding/SetupDoneBand';
import { HandedCard, PasteCard, useHandedTasks } from '../../components/Dashboard/FirstDayCards';
import StuckHelp from '../../components/Common/StuckHelp';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { fetchTodo, fetchMyWeek, fetchDashboardKpis, groupByPriority, PRIORITY_LIST, type TodoResponse, type TodoItem, type MyWeekLite, type DashboardKpis } from '../../services/dashboard';
import { TypeIcon } from '../../components/Dashboard/TodoList';
import PlanStatusNotice, { isPlanStatusNotice } from '../../components/Dashboard/PlanStatusNotice';
import { KpiBand, QuickRow, MyWeekCard, CompanyCard, pickMyWeekRows, myWeekBand, Card, CardHead, CardTitle, CardCount, CardLink, CardEmpty, Row, RowMain, RowTitle, RowMeta, RowSide, GroupLabel, rowKeys } from '../../components/Dashboard/DashboardBlocks';
import { useNotifications } from '../../hooks/useNotifications';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { dateStrInTz, detectBrowserTz, todayInTz } from '../../utils/timezones';
import { formatClock } from '../../utils/dateFormat';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

interface CalEventLite {
  id: number;
  title: string;
  start_at: string;
  end_at?: string | null;
  all_day?: boolean;
}

const TODO_MAX = 8;
const EVENTS_MAX = 5;

const DashboardPage: React.FC = () => {
  const { t } = useTranslation('dashboard');
  const { t: tOrg } = useTranslation('org');
  const navigate = useNavigate();
  const { user } = useAuth();
  const bizId = user?.business_id ? Number(user.business_id) : null;
  const myId = user?.id ? Number(user.id) : null;

  // Q조직 D1 — 대시보드 3단(회사/내 부서/개인)
  const [orgScope, setOrgScope] = useState<'personal' | 'department' | 'company'>('personal');
  const [myDeptId, setMyDeptId] = useState<number | null>(null);
  const [myOverdue, setMyOverdue] = useState<number | null>(null);
  // 주간 완료 그래프 — undefined 읽는 중 · null 못 읽음(0 막대로 그리지 않는다)
  const [weekly, setWeekly] = useState<WeeklyDone[] | null | undefined>(undefined);
  const canCompany = user?.business_role === 'owner' || user?.business_role === 'admin';

  // 개인 범위 조직 요약 — 내 부서(토글) · 지연 수(띠). 지연은 화면에서 다시 세지 않는다(서버 overdue 하나).
  const reloadOrg = useCallback(() => {
    if (!bizId) return;
    fetchOrgOverview(bizId, 'personal')
      .then((ov) => { setMyDeptId(ov.byMember?.[0]?.department_id ?? null); setMyOverdue(typeof ov.overdue === 'number' ? ov.overdue : null); setWeekly(ov.weekly ?? null); })
      .catch(() => { setWeekly((prev) => prev ?? null); /* 조직 미설정 — 개인만, 지연 칸은 «—» */ });
  }, [bizId]);
  useEffect(() => { reloadOrg(); }, [reloadOrg]);

  const [todo, setTodo] = useState<TodoResponse | null>(null);
  const [planNoticeOpen, setPlanNoticeOpen] = useState(false);
  const [todoLoading, setTodoLoading] = useState(true);
  const [events, setEvents] = useState<CalEventLite[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [week, setWeek] = useState<MyWeekLite | null>(null);
  const [weekLoading, setWeekLoading] = useState(true);
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);

  // ★ **현재 워크스페이스만.** 인자 없이 부르면 서버가 속한 워크스페이스를 전부 합친다
  //   (routes/dashboard.js). 대시보드의 "확인 필요" 는 사이드바 배지·인박스와 **같은 숫자**여야
  //   하고, 그 범위는 현재 워크스페이스다.
  const reloadTodo = useCallback(() => {
    fetchTodo(bizId ?? undefined)
      .then(setTodo)
      .catch(() => setTodo(null))
      .finally(() => setTodoLoading(false));
  }, [bizId]);

  const reloadWeek = useCallback(() => {
    if (!bizId) { setWeekLoading(false); return; }
    fetchMyWeek(bizId)
      .then(setWeek)
      .catch(() => setWeek(null))
      .finally(() => setWeekLoading(false));
  }, [bizId]);

  const reloadEvents = useCallback(() => {
    if (!bizId) { setEventsLoading(false); return; }
    const today = new Date();
    const weekEnd = new Date(today);
    weekEnd.setDate(today.getDate() + 7);
    const range = `start=${today.toISOString()}&end=${weekEnd.toISOString()}`;
    apiFetch(`/api/calendar/by-business/${bizId}?${range}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.success && Array.isArray(j.data)) {
          const sorted = [...j.data].sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime());
          setEvents(sorted.slice(0, EVENTS_MAX));
        }
      })
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [bizId]);

  // 회사 현황 — 대표·관리자 화면만 부른다(멤버 홈에 회사 매출을 올리지 않는다). 실패·403 이면 카드를 안 그린다.
  const reloadKpis = useCallback(() => {
    if (!bizId || !canCompany) { setKpis(null); return; }
    fetchDashboardKpis(bizId).then(setKpis).catch(() => setKpis(null));
  }, [bizId, canCompany]);

  const reloadAll = useCallback(() => {
    reloadTodo(); reloadWeek(); reloadEvents(); reloadOrg(); reloadKpis();
  }, [reloadTodo, reloadWeek, reloadEvents, reloadOrg, reloadKpis]);
  useEffect(() => { reloadAll(); }, [reloadAll]);

  // N+39-2 — 실시간 동기화 + PWA visibility 안전망
  useVisibilityRefresh(reloadAll);
  useEffect(() => {
    if (!bizId) return;
    let pending: number | null = null;
    let evPending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; reloadTodo(); reloadWeek(); reloadOrg(); }, 250);
    };
    const debouncedEvents = () => {
      debouncedReload();
      if (evPending) return;
      evPending = window.setTimeout(() => { evPending = null; reloadEvents(); }, 250);
    };
    joinRoom(`business:${Number(bizId)}`);
    const offs = [
      onSocket('task:new', debouncedReload), onSocket('task:updated', debouncedReload), onSocket('task:deleted', debouncedReload),
      onSocket('event:created', debouncedEvents), onSocket('event:updated', debouncedEvents), onSocket('event:deleted', debouncedEvents),
      onSocket('inbox:refresh', debouncedReload),
      onSocket('conversation:care', debouncedReload),   // 내가 담당인 응대 중 문의(docs/QTALK_CARE_DESIGN.md)
    ];
    // 끊긴 동안 온 방송은 다시 오지 않는다 — 다시 붙으면 전부 다시 읽는다(realtime.md 16-f)
    const onReconnect = () => reloadAll();
    window.addEventListener('socket:reconnected', onReconnect);
    return () => {
      if (pending) window.clearTimeout(pending);
      if (evPending) window.clearTimeout(evPending);
      leaveRoom(`business:${Number(bizId)}`); offs.forEach((off) => off());
      window.removeEventListener('socket:reconnected', onReconnect);
    };
  }, [bizId, reloadTodo, reloadWeek, reloadOrg, reloadEvents, reloadAll]);

  const totalInbox = todo?.total || 0;
  const urgentCount = todo?.counts?.urgent || 0;
  const todayCount = todo?.counts?.today || 0;
  // 확인 필요 미리보기 — 긴급/오늘/대기/이번 주 묶음 순서로 최대 8줄(숫자는 todo.total 그대로)
  const todoGroups = useMemo(() => {
    const g = groupByPriority((todo?.items || []).filter((it) => it.type !== 'task_candidate'));
    let left = TODO_MAX;
    return PRIORITY_LIST.map((pri) => {
      const rows = g[pri].slice(0, Math.max(0, left));
      left -= rows.length;
      return { pri, rows };
    }).filter((x) => x.rows.length > 0);
  }, [todo]);
  const handed = useHandedTasks(bizId, week);
  const myRows = useMemo(() => pickMyWeekRows(week, myId), [week, myId]);
  const myBand = useMemo(() => myWeekBand(week, myId), [week, myId]);
  const myTotal = useMemo(() => (week && myId ? week.tasks.filter((x) => Number(x.assignee_id) === myId && !['completed', 'canceled'].includes(x.status)).length : 0), [week, myId]);

  // ★ 시각은 **워크스페이스 시간대**로 읽는다(캘린더와 같은 기준 — QCalendarPage wsTz). 여태 ISO 문자열을 잘라
  //   세계 표준시 «01:00» 이 오전 10시 일정에 찍혔고, «오늘» 판정이 오전 9시 전엔 하루 어긋났다(UX 점검 A4).
  //   날짜만 있는 값(업무 마감 'YYYY-MM-DD')은 시간대가 없으니 그대로 쓴다.
  const wsTz = user?.workspace_timezone || detectBrowserTz();
  const dayOf = (iso: string) => (!iso ? '' : iso.length <= 10 ? iso.slice(0, 10) : dateStrInTz(new Date(iso), wsTz));
  const fmtTime = (iso: string) => (!iso || iso.length <= 10 ? '' : formatClock(iso, { tz: wsTz }));
  const fmtDate = (iso: string) => dayOf(iso).slice(5, 10).replace('-', '/');
  const todayStr = todayInTz(wsTz);
  const isToday = (iso: string) => !!iso && dayOf(iso) === todayStr;
  const tomorrowStr = (() => { const d = new Date(`${todayStr}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); })();
  const dayLabel = (iso: string) => (dayOf(iso) === todayStr ? t('preview.todo.today', '오늘') : dayOf(iso) === tomorrowStr ? t('preview.events.tomorrow', '내일') : fmtDate(iso));

  const go = useCallback((path: string) => navigate(path), [navigate]);

  const todoCard = (
    <Card data-testid="dashboard-todo">
      <CardHead>
        <CardTitle>{t('preview.todo.title', '확인 필요')}{totalInbox > 0 && <CardCount>{totalInbox}</CardCount>}</CardTitle>
        <CardLink type="button" onClick={() => go('/inbox')}>{t('preview.viewAll', '전체 보기')}</CardLink>
      </CardHead>
      {todoLoading ? <CardEmpty>…</CardEmpty> : todoGroups.length === 0 ? (
        <CardEmpty>{t('preview.todo.empty', '확인할 항목이 없습니다')}</CardEmpty>
      ) : todoGroups.map(({ pri, rows }) => (
        <React.Fragment key={pri}>
          <GroupLabel>{t(`todo.priority.${pri}`, pri)}</GroupLabel>
          {rows.map((item: TodoItem) => {
            const notice = isPlanStatusNotice(item);  // 앱 안 구독 항목 — 링크 없음(3.1.1), 누르면 안내만
            const open = () => { if (notice) setPlanNoticeOpen(true); else if (item.link) navigate(item.link); };
            const clickable = !!item.link || notice;
            return (
              <Row key={item.id} $clickable={clickable} onClick={open} {...(clickable ? rowKeys(open) : {})}>
                <TypeBadge $priority={pri}><TypeIcon type={item.type} /></TypeBadge>
                <RowMain $wrap={!!item.context_line}>
                  <RowTitle>{item.subject}</RowTitle>
                  <RowMeta $wrap={!!item.context_line} data-testid="dashboard-todo-meta">
                    {t(`todo.verb.${item.verb}`, item.verb)}
                    {item.stage === 'external_review' && ` · ${t('todo.stage.external_review', '외부컨펌중')}`}
                    {item.context && ` · ${item.context}`}
                    {item.meta?.responsible_name && ` · ${t('todo.mailResponsible', { name: item.meta.responsible_name })}`}
                  </RowMeta>
                </RowMain>
                {item.dueAt && <RowSide $tone={isToday(item.dueAt) ? 'warn' : 'muted'}>{isToday(item.dueAt) ? t('preview.todo.today', '오늘') : fmtDate(item.dueAt)}</RowSide>}
              </Row>
            );
          })}
        </React.Fragment>
      ))}
      {/* 업무 후보는 줄로 섞지 않고 한 줄로만 말한다 — 위 «확인 필요» 숫자 = 당장 할 일 + 이 수(2-C R10) */}
      {!todoLoading && (todo?.candidateCount || 0) > 0 && (
        <CandSummary type="button" onClick={() => go('/inbox?seg=candidates')} data-testid="dashboard-candidates-summary">
          {t('todo.candSummary', { n: todo?.candidateCount, defaultValue: '업무 후보 {{n}}건 정리하기' })} →
        </CandSummary>
      )}
    </Card>
  );

  const eventsCard = (
    <Card data-testid="dashboard-events">
      <CardHead>
        <CardTitle>{t('preview.events.title', '이번 주 일정')}</CardTitle>
        <CardLink type="button" onClick={() => go('/calendar')}>{t('preview.viewAll', '전체 보기')}</CardLink>
      </CardHead>
      {eventsLoading ? <CardEmpty>…</CardEmpty> : events.length === 0 ? (
        <CardEmpty>{t('preview.events.empty', '예정된 일정이 없습니다')}</CardEmpty>
      ) : events.map((ev) => {
        const open = () => navigate(`/calendar?event=${ev.id}`);
        return (
          <Row key={ev.id} $clickable onClick={open} {...rowKeys(open)}>
            <EventDate>
              <EventDay $today={isToday(ev.start_at)}>{dayLabel(ev.start_at)}</EventDay>
              <EventTime>{ev.all_day ? t('preview.events.allDay', '종일') : fmtTime(ev.start_at)}</EventTime>
            </EventDate>
            <RowMain><RowTitle>{ev.title}</RowTitle></RowMain>
          </Row>
        );
      })}
    </Card>
  );

  return (
    <PageShell
      title={t('title')}
      helpDot={
        <HelpDot variant="pill" askCue={t('help.cuePrefill', '대시보드의 인박스, 오늘 일정, 확인 필요 카드가 어떻게 구성되는지 알려줘') as string} topic="dashboard">
          {t('help.body', '대시보드는 인박스(확인 필요)·오늘 일정·진행 중 업무를 한눈에 모아 보여줍니다. 카드를 누르면 해당 메뉴로 이동해요.')}
        </HelpDot>
      }
    >
      <HandedCard rows={handed} onGo={go} />
      <PasteCard bizId={bizId} />
      <SetupDoneBand businessId={bizId} />
      <OnboardingChecklist businessId={bizId} variant="dashboard" />
      <TrialStatusBanner businessId={bizId} />
      <SignupSurveyCard businessId={bizId} />
      <OnboardingCallCard businessId={bizId} />
      {/* 한도·업그레이드는 오너가 정한다 — 팀원은 막히는 순간 한도 창이 알린다(2026-10-09 새 팀 첫 길 점검). */}
      {(user?.business_role === 'owner' || actsAsPlatformAdmin(user)) && <UsageWarningCard businessId={bizId} />}
      {/* Q조직 D1 — 3단 스코프 토글 (회사/내 부서/개인) */}
      {bizId && (canCompany || myDeptId) && (
        <ScopeSwitch role="tablist" data-testid="dashboard-scope">
          {canCompany && (
            <ScopeBtn type="button" role="tab" aria-selected={orgScope === 'company'} $active={orgScope === 'company'} onClick={() => setOrgScope('company')}>
              {tOrg('dashboard.scopeCompany') as string}
            </ScopeBtn>
          )}
          {myDeptId && (
            <ScopeBtn type="button" role="tab" aria-selected={orgScope === 'department'} $active={orgScope === 'department'} onClick={() => setOrgScope('department')}>
              {tOrg('dashboard.scopeDepartment') as string}
            </ScopeBtn>
          )}
          <ScopeBtn type="button" role="tab" aria-selected={orgScope === 'personal'} $active={orgScope === 'personal'} onClick={() => setOrgScope('personal')}>
            {tOrg('dashboard.scopePersonal') as string}
          </ScopeBtn>
        </ScopeSwitch>
      )}
      {bizId && orgScope !== 'personal' && (
        <OrgScopeOverview bizId={bizId} scope={orgScope} departmentId={myDeptId} />
      )}
      {orgScope === 'personal' && (<>
        <KpiBand todoTotal={totalInbox} urgent={urgentCount} today={todayCount} todoLoading={todoLoading}
          week={week} overdue={myOverdue} forClient={user?.business_role === 'client'} onGo={go} />
        <QuickRow onGo={go} />
        <Grid>
          <Col>
            {todoCard}
            {handed.length === 0 && <MyWeekCard rows={myRows} total={myTotal} band={myBand} loading={weekLoading} today={week?.today || null} onGo={go} />}
            <Card data-testid="dashboard-weekly-done">
              <CardHead>
                <CardTitle>{t('charts.weeklyDone.title')}</CardTitle>
                <ChartHint>{t('charts.weeklyDone.hint')}</ChartHint>
              </CardHead>
              {weekly === undefined ? <CardEmpty style={{ height: 140, boxSizing: 'border-box' }}>…</CardEmpty>
                : weekly === null ? <CardEmpty>{t('charts.loadFail')}</CardEmpty> : <WeeklyDoneChart weekly={weekly} />}
            </Card>
          </Col>
          <Col>
            {kpis && <CompanyCard data={kpis} onGo={go}><RevenueTrend data={kpis} /></CompanyCard>}
            {eventsCard}
            {/* N+63 — 최근 알림 (Activity Feed, 확인 필요와 분리) */}
            <NotificationsPreview onGo={go} />
          </Col>
        </Grid>
      </>)}
      <StuckHelp screen="dashboard" businessId={bizId} firstDayOnly />
      <PlanStatusNotice open={planNoticeOpen} onClose={() => setPlanNoticeOpen(false)} />
    </PageShell>
  );
};

// N+63 — 최근 알림 5건 미리보기 (Activity Feed). 클릭 시 link 이동, 자동 읽음. 없으면 한 줄 빈 상태(칸이 무너지지 않게).
const NotificationsPreview: React.FC<{ onGo: (p: string) => void }> = ({ onGo }) => {
  const { t } = useTranslation('dashboard');
  const navigate = useNavigate();
  const { items, markRead } = useNotifications({ limit: 5, autoRefresh: true });
  const { formatTimeAgo } = useTimeFormat();
  return (
    <Card data-testid="dashboard-notifications">
      <CardHead>
        <CardTitle>{t('preview.notifications.title', '최근 알림') as string}</CardTitle>
        <CardLink type="button" onClick={() => onGo('/notifications')}>{t('preview.viewAll', '전체 보기') as string}</CardLink>
      </CardHead>
      {items.length === 0 ? <CardEmpty>{t('preview.notifications.empty', '새 알림이 없습니다')}</CardEmpty> : items.map((n) => {
        const open = () => { if (!n.read_at) markRead(n.id); if (n.link) navigate(n.link); };
        return (
          <Row key={n.id} $clickable onClick={open} {...rowKeys(open)}>
            <UnreadDot $on={!n.read_at} />
            <RowMain>
              <RowTitle>{n.title}</RowTitle>
              {n.body && <RowMeta>{n.body.slice(0, 80)}</RowMeta>}
            </RowMain>
            <RowSide $tone="muted">{formatTimeAgo(n.created_at)}</RowSide>
          </Row>
        );
      })}
    </Card>
  );
};

export default DashboardPage;

// ─── styled ───
// Q조직 D1 — 3단 스코프 세그먼트
const ScopeSwitch = styled.div`
  display: inline-flex; gap: 2px; padding: 3px; margin-bottom: 16px;
  background: #f1f5f9; border-radius: 10px;
`;
const ScopeBtn = styled.button<{ $active: boolean }>`
  all: unset; cursor: pointer; box-sizing: border-box;
  padding: 6px 14px; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600;
  color: ${(p) => (p.$active ? '#0f172a' : '#64748b')};
  background: ${(p) => (p.$active ? '#ffffff' : 'transparent')};
  box-shadow: ${(p) => (p.$active ? '0 1px 2px rgba(15,23,42,0.08)' : 'none')};
  transition: background 0.15s, color 0.15s;
  &:hover { color: #0f172a; }
`;
// 넓은 폭은 2칸 — 한 줄 목록이 1100px 로 늘어나 좌우가 텅 비던 것을 칸으로 나눈다(폭 캡이 아니라 배치로).
const Grid = styled.div`
  display: grid; gap: 14px; align-items: start;
  grid-template-columns: minmax(0, 1fr);
  @media (min-width: 1200px) { grid-template-columns: minmax(0, 1.6fr) minmax(320px, 1fr); }
`;
const Col = styled.div`display: flex; flex-direction: column; gap: 14px; min-width: 0;`;
const ChartHint = styled.span`margin-left: auto; padding-right: 6px; font-size: 0.6875rem; color: #64748B; text-align: right;`;
const PRI_TONE: Record<string, [string, string]> = {
  urgent: ['#FEE2E2', '#B91C1C'], today: ['#FEF3C7', '#B45309'], waiting: ['#F1F5F9', '#64748B'], week: ['#F0FDFA', '#0F766E'],
};
const TypeBadge = styled.span<{ $priority: string }>`
  flex-shrink: 0; padding: 6px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; line-height: 0;
  background: ${(p) => (PRI_TONE[p.$priority] || PRI_TONE.week)[0]};
  color: ${(p) => (PRI_TONE[p.$priority] || PRI_TONE.week)[1]};
`;
const CandSummary = styled.button`
  display: flex; align-items: center; width: 100%; min-height: 40px; padding: 0 14px;
  background: #F0FDFA; border: none; border-top: 1px solid #CCFBF1;
  font: inherit; font-size: 0.8125rem; font-weight: 600; color: #0F766E; cursor: pointer; text-align: left;
  &:hover { background: #CCFBF1; }
  @media (max-width: 640px) { min-height: 44px; }
`;
const EventDate = styled.div`display: flex; flex-direction: column; align-items: flex-start; width: 52px; flex-shrink: 0;`;
const EventDay = styled.span<{ $today?: boolean }>`font-size: 0.6875rem; font-weight: 700; color: ${(p) => (p.$today ? '#0F766E' : '#0F172A')}; font-variant-numeric: tabular-nums;`;
const EventTime = styled.span`font-size: 0.625rem; color: #64748B; font-variant-numeric: tabular-nums;`;
const UnreadDot = styled.span<{ $on: boolean }>`
  width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;
  background: ${(p) => (p.$on ? '#14B8A6' : 'transparent')};
`;
