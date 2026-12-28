// 대시보드 블록 — 숫자 띠 · 바로가기 줄 · 이번 주 내 업무 · 이번 달 회사 현황 · 카드 껍데기 (2026-12-15 · Fable 설계 DESIGN-READY)
//
//   - 숫자는 화면에서 다시 세지 않는다: 확인 필요 = /api/dashboard/todo(배지 계약) · 이번 주 업무·시간 = /api/tasks/my-week ·
//     지연 = /api/org/:biz/overview?scope=personal · 회사 현황 = /api/stats/:biz/dashboard-kpis(통계 개요·재무 탭과 같은 함수).
//   - 띠는 역할과 무관하게 같은 4칸. 돈은 대표·관리자 오른쪽 칸 맨 위 카드 하나(멤버 홈에 회사 매출을 올리지 않는다).
//   - 회사 현황 API 가 실패하거나 403 이면 카드를 그리지 않는다(0 으로 그리지 않는다) — 부르는 쪽이 data=null 이면 안 그림.
import React from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import type { DashboardKpis, MyWeekLite, MyWeekTaskLite } from '../../services/dashboard';
import { fmtMoney } from '../../pages/Insights/components';
import { isEnterAction } from '../../utils/imeKey';
import { listRowTitleCss } from '../../theme/tokens';

// ─── 카드 껍데기 (머리 + 전체 보기 + 목록) ───
export const Card = styled.section`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px;
  display: flex; flex-direction: column; min-width: 0; overflow: hidden;
`;
export const CardHead = styled.div`
  display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 8px 0 14px;
  border-bottom: 1px solid #F1F5F9;
`;
export const CardTitle = styled.h2`
  margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A; min-width: 0;
  display: flex; align-items: center; gap: 6px;
`;
export const CardCount = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #0F766E; background: #F0FDFA; border-radius: 999px; padding: 1px 8px;
`;
export const CardLink = styled.button`
  margin-left: auto; background: transparent; border: none; cursor: pointer; flex-shrink: 0;
  font: inherit; font-size: 0.75rem; font-weight: 600; color: #0F766E; padding: 6px 8px; border-radius: 6px;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20,184,166,0.3); }
`;
export const CardEmpty = styled.div`padding: 18px 14px; color: #94A3B8; font-size: 0.8125rem;`;
export const Row = styled.div<{ $clickable?: boolean }>`
  display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 8px 14px;
  & + & { border-top: 1px solid #F1F5F9; }
  ${(p) => p.$clickable && 'cursor: pointer; &:hover { background: #F8FAFC; }'}
  &:focus-visible { outline: none; background: #F0FDFA; }
`;
/** $wrap = 이어지는 업무 안내(context_line) — 누가·어떤 업무·언제를 자르지 않게 제목 아래 줄에 다 보인다(확인 필요 목록과 같은 뜻 · 2026-12-22) */
export const RowMain = styled.div<{ $wrap?: boolean }>`flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px;
  flex-wrap: wrap; row-gap: 2px;  /* 제목 옆에 설명이 96px 도 안 남으면 아랫줄로 — 옛 값은 14px 까지 눌렸다(2026-12-25) */
  @media (max-width: 640px) { flex-direction: column; flex-wrap: nowrap; align-items: stretch; gap: 2px; }
  ${(p) => p.$wrap && 'flex-direction: column; flex-wrap: nowrap; align-items: stretch; gap: 2px;'}
`;
export const RowTitle = styled.span`
  ${listRowTitleCss} color: #0F172A; min-width: 0; flex: 0 1 auto;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
export const RowMeta = styled.span<{ $wrap?: boolean }>`
  font-size: 0.6875rem; color: #64748B; min-width: 0; flex: 1 1 96px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  /* 폰은 세로로 쌓인다 — flex-basis 0 이면 높이가 0 이 되어 글이 아예 안 보인다(2026-12-22 실측 0px) */
  @media (max-width: 640px) { flex: 0 0 auto; }
  ${(p) => p.$wrap && 'flex: 0 0 auto; white-space: normal; overflow-wrap: anywhere; word-break: keep-all; line-height: 1.45;'}
`;
export const RowSide = styled.span<{ $tone?: 'danger' | 'warn' | 'muted' }>`
  margin-left: auto; flex-shrink: 0; font-size: 0.6875rem; font-weight: 600; font-variant-numeric: tabular-nums;
  color: ${(p) => (p.$tone === 'danger' ? '#B91C1C' : p.$tone === 'warn' ? '#B45309' : '#475569')};
`;
export const GroupLabel = styled.div`
  padding: 8px 14px 2px; font-size: 0.6875rem; font-weight: 700; color: #64748B; letter-spacing: 0.2px;
  border-top: 1px solid #F1F5F9; &:first-child { border-top: none; }
`;

// 키보드로도 여는 행(Enter·Space)
export const rowKeys = (go: () => void) => ({
  role: 'button' as const, tabIndex: 0,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (isEnterAction(e) || e.key === ' ')) { e.preventDefault(); go(); } },
});

// ─── 숫자 띠 (모두 같은 4칸) ───
interface BandProps {
  todoTotal: number; urgent: number; today: number; todoLoading: boolean;
  week: MyWeekLite | null; overdue: number | null;
  /** 고객 — 공수(남은 시간·부하)는 우리 쪽 값이라 그리지 않는다 */
  forClient?: boolean;
  onGo: (path: string) => void;
}
export const KpiBand: React.FC<BandProps> = ({ todoTotal, urgent, today, todoLoading, week, overdue, forClient, onGo }) => {
  const { t } = useTranslation('dashboard');
  const est = week?.summary?.total_estimated ?? null;
  const cap = week?.capacity?.weekly_effective ?? week?.capacity?.weekly ?? null;
  const load = est != null && cap ? Math.round((est / cap) * 100) : null;
  const h = (v: number | null) => (v == null ? '—' : `${Math.round(v * 10) / 10}`);
  return (
    <Band data-testid="dashboard-kpi-band" $three={forClient}>
      <BandCell $accent onClick={() => onGo('/inbox')} {...rowKeys(() => onGo('/inbox'))} data-testid="dashboard-inbox-card">
        <BandLabel>{t('inboxCard.label', '확인 필요')}</BandLabel>
        <BandValue $muted={!todoLoading && todoTotal === 0}>{todoLoading ? '—' : todoTotal}</BandValue>
        <BandSub>
          {urgent > 0 && <Pill $kind="urgent">{t('todo.priority.urgent', '긴급')} {urgent}</Pill>}
          {today > 0 && <Pill $kind="today">{t('todo.priority.today', '오늘')} {today}</Pill>}
          {!todoLoading && todoTotal === 0 && <span>{t('inboxCard.allDone', '모두 확인됨')}</span>}
        </BandSub>
      </BandCell>
      <BandCell onClick={() => onGo('/tasks')} {...rowKeys(() => onGo('/tasks'))}>
        <BandLabel>{t('kpi.myWeek', '이번 주 내 업무')}</BandLabel>
        <BandValue>{week ? week.summary.total_tasks : '—'}</BandValue>
        <BandSub>{week && !forClient ? t('kpi.myWeekRemain', { h: h(week.summary.total_remaining), defaultValue: '남은 {{h}}시간' }) : ''}</BandSub>
      </BandCell>
      <BandCell onClick={() => onGo('/tasks')} {...rowKeys(() => onGo('/tasks'))}>
        <BandLabel>{t('kpi.overdue', '지연')}</BandLabel>
        <BandValue $danger={(overdue || 0) > 0}>{overdue == null ? '—' : overdue}</BandValue>
        <BandSub>{t('kpi.overdueSub', '마감 지난 내 업무')}</BandSub>
      </BandCell>
      {!forClient && <BandCell onClick={() => onGo('/tasks')} {...rowKeys(() => onGo('/tasks'))}>
        <BandLabel>{t('kpi.load', '이번 주 부하')}</BandLabel>
        <BandValue $danger={(load || 0) > 100}>{load == null ? '—' : `${load}%`}</BandValue>
        <BandSub>{t('kpi.loadSub', { est: h(est), cap: h(cap), defaultValue: '예상 {{est}}h / 가용 {{cap}}h' })}</BandSub>
      </BandCell>}
    </Band>
  );
};

// ─── 바로가기 줄 (36px — 폰에서는 사이드바가 접혀 있어 유일한 한 번 길이다) ───
export const QuickRow: React.FC<{ onGo: (p: string) => void }> = ({ onGo }) => {
  const { t } = useTranslation('dashboard');
  const items: { path: string; label: string; icon: React.ReactNode }[] = [
    { path: '/talk', label: t('quickActions.newChat', '채팅'), icon: <IcoChat /> },
    { path: '/tasks', label: t('quickActions.newTask', '업무'), icon: <IcoTask /> },
    { path: '/docs', label: t('quickActions.newDoc', '문서'), icon: <IcoDoc /> },
    { path: '/bills', label: t('quickActions.newInvoice', '청구서'), icon: <IcoBill /> },
  ];
  return (
    <Quick aria-label={t('quickActions.label', '빠른 액션') as string}>
      {items.map((it) => (
        <QuickBtn key={it.path} type="button" onClick={() => onGo(it.path)}>{it.icon}<span>{it.label}</span></QuickBtn>
      ))}
    </Quick>
  );
};

// ─── 이번 주 내 업무 (지연 → 오늘 마감 → 진행 중 → 그 밖, 6줄) ───
const DONE = new Set(['completed', 'canceled']);
export function pickMyWeekRows(week: MyWeekLite | null, myId: number | null, max = 6): MyWeekTaskLite[] {
  if (!week || !myId) return [];
  const today = week.today;
  const rank = (x: MyWeekTaskLite) => {
    const due = x.due_date ? String(x.due_date).slice(0, 10) : null;
    if (due && due < today) return 0;
    if (due === today) return 1;
    if (x.status === 'in_progress') return 2;
    return 3;
  };
  return week.tasks
    .filter((x) => Number(x.assignee_id) === Number(myId) && !DONE.has(x.status))
    .sort((a, b) => rank(a) - rank(b) || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
    .slice(0, max);
}
/** 이번 주 내 담당 업무를 완료·남음·지연 셋으로 — 남음+지연 = 카드 머리 숫자. 모르는 상태값은 «남음» 에 들어가 숨지 않는다 */
export function myWeekBand(week: MyWeekLite | null, myId: number | null) {
  const out = { done: 0, remaining: 0, late: 0 };
  if (!week || !myId) return out;
  for (const x of week.tasks) {
    if (Number(x.assignee_id) !== Number(myId) || x.status === 'canceled') continue;
    if (x.status === 'completed') out.done += 1;
    else if (x.due_date && String(x.due_date).slice(0, 10) < week.today) out.late += 1;
    else out.remaining += 1;
  }
  return out;
}
const WeekBand: React.FC<{ band: ReturnType<typeof myWeekBand> }> = ({ band }) => {
  const { t } = useTranslation('dashboard');
  if (band.done + band.remaining + band.late === 0) return null;
  const parts = [['done', band.done], ['remaining', band.remaining], ['late', band.late]] as const;
  return (
    <BandWrap data-testid="dashboard-myweek-band">
      <BandBar role="img" aria-label={t('myWeek.band.aria', { ...band }) as string}>
        {parts.filter(([, n]) => n > 0).map(([k, n]) => <BandSeg key={k} style={{ flexGrow: n, background: BAND_COLOR[k] }} />)}
      </BandBar>
      <BandLegend>
        {parts.map(([k, n]) => <span key={k} data-band={k} data-n={n}><BandDot style={{ background: BAND_COLOR[k] }} />{t(`myWeek.band.${k}`, { n })}</span>)}
      </BandLegend>
    </BandWrap>
  );
};
export const MyWeekCard: React.FC<{ rows: MyWeekTaskLite[]; total: number; band: ReturnType<typeof myWeekBand>; loading: boolean; today: string | null; onGo: (p: string) => void }> = ({ rows, total, band, loading, today, onGo }) => {
  const { t } = useTranslation('dashboard');
  const { t: tq } = useTranslation('qtask');
  // 상태 라벨은 Q task 정본(qtask:status.<값>.assignee). 모르는 값은 키 그대로 보이게(status-values.md).
  const statusLabel = (s: string) => tq(`status.${s}.assignee`, s) as string;
  return (
    <Card data-testid="dashboard-myweek">
      <CardHead>
        <CardTitle>{t('myWeek.title', '이번 주 내 업무')}{total > 0 && <CardCount>{total}</CardCount>}</CardTitle>
        <CardLink type="button" onClick={() => onGo('/tasks')}>{t('preview.viewAll', '전체 보기')}</CardLink>
      </CardHead>
      {!loading && <WeekBand band={band} />}
      {loading ? <CardEmpty>…</CardEmpty> : rows.length === 0 ? (
        <CardEmpty>{t('myWeek.empty', '이번 주에 할 업무가 없습니다')}</CardEmpty>
      ) : rows.map((r) => {
        const due = r.due_date ? String(r.due_date).slice(0, 10) : null;
        const late = !!(due && today && due < today);
        const isToday = !!(due && today && due === today);
        const go = () => onGo(`/tasks?task=${r.id}`);
        return (
          <Row key={r.id} $clickable onClick={go} {...rowKeys(go)}>
            <StatusChip $status={r.status}>{statusLabel(r.status)}</StatusChip>
            <RowMain>
              <RowTitle>{r.title}</RowTitle>
              {r.Project?.name && <RowMeta>{r.Project.name}</RowMeta>}
            </RowMain>
            {r.progress_percent != null && r.progress_percent > 0 && <Progress aria-label={`${r.progress_percent}%`}><ProgressFill $pct={Math.min(100, r.progress_percent)} /></Progress>}
            <RowSide $tone={late ? 'danger' : isToday ? 'warn' : 'muted'}>
              {due ? (late ? t('myWeek.late', '지연') + ' · ' + due.slice(5).replace('-', '/') : isToday ? t('preview.todo.today', '오늘') : due.slice(5).replace('-', '/')) : t('myWeek.noDue', '마감 없음')}
            </RowSide>
          </Row>
        );
      })}
    </Card>
  );
};

// ─── 이번 달 회사 현황 (대표·관리자만 · 실패면 부르는 쪽이 안 그림) ───
export const CompanyCard: React.FC<{ data: DashboardKpis; onGo: (p: string) => void; children?: React.ReactNode }> = ({ data, onGo, children }) => {
  const { t } = useTranslation('dashboard');
  const cur = data.home_currency || 'KRW';
  const hasForeign = (m?: Record<string, number>) => !!m && Object.values(m).some((v) => Number(v) !== 0);
  const go = () => onGo('/stats/overview?range=month');
  return (
    <Card data-testid="dashboard-company">
      <CardHead>
        <CardTitle>{t('money.title', '이번 달 회사 현황')}</CardTitle>
        <CardLink type="button" onClick={go}>{t('money.viewStats', '통계 보기')}</CardLink>
      </CardHead>
      <MoneyGrid>
        <MoneyCell onClick={go} {...rowKeys(go)}>
          <BandLabel>{t('money.revenue', '수금')}</BandLabel>
          <MoneyValue>{fmtMoney(data.revenue.value, cur)}{hasForeign(data.revenue.by_currency) && <Foreign>{t('money.plusForeign', '+외화')}</Foreign>}</MoneyValue>
          <BandSub>{t('money.prevMonth', { amount: fmtMoney(data.revenue.prev, cur), defaultValue: '지난달 {{amount}}' })}</BandSub>
        </MoneyCell>
        <MoneyCell onClick={() => onGo('/stats/finance')} {...rowKeys(() => onGo('/stats/finance'))}>
          <BandLabel>{t('money.receivable', '미수금')}</BandLabel>
          <MoneyValue>{fmtMoney(data.receivable.value, cur)}{hasForeign(data.receivable.by_currency) && <Foreign>{t('money.plusForeign', '+외화')}</Foreign>}</MoneyValue>
          <BandSub $danger={data.receivable.overdue_count > 0}>{t('money.overdueCount', { n: data.receivable.overdue_count, defaultValue: '연체 {{n}}건' })}</BandSub>
        </MoneyCell>
        <MoneyCell onClick={() => onGo('/projects')} {...rowKeys(() => onGo('/projects'))}>
          <BandLabel>{t('money.activeProjects', '진행 중 프로젝트')}</BandLabel>
          <MoneyValue>{data.active_projects.value}</MoneyValue>
        </MoneyCell>
        <MoneyCell onClick={go} {...rowKeys(go)}>
          <BandLabel>{t('money.newClients', '이번 달 신규 고객')}</BandLabel>
          <MoneyValue>{data.new_clients.value}</MoneyValue>
        </MoneyCell>
      </MoneyGrid>
      {children}
    </Card>
  );
};

// ─── styled ───
const Band = styled.div<{ $three?: boolean }>`
  display: grid; grid-template-columns: repeat(${(p) => (p.$three ? 3 : 4)}, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: 10px; margin-bottom: 10px;
  @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(0, 1fr)); ${(p) => (p.$three ? '& > :first-child { grid-column: 1 / -1; }' : '')} }
`;
const BandCell = styled.div<{ $accent?: boolean }>`
  display: flex; flex-direction: column; gap: 4px; min-width: 0; min-height: 88px; padding: 12px 14px;
  border-radius: 12px; cursor: pointer; transition: border-color 0.15s, box-shadow 0.15s;
  background: ${(p) => (p.$accent ? 'linear-gradient(135deg, #F0FDFA 0%, #FFFFFF 100%)' : '#FFFFFF')};
  border: 1px solid ${(p) => (p.$accent ? '#CCFBF1' : '#E2E8F0')};
  &:hover { border-color: #14B8A6; box-shadow: 0 4px 12px rgba(20, 184, 166, 0.08); }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.3); }
`;
const BandLabel = styled.div`font-size: 0.6875rem; font-weight: 700; color: #64748B; letter-spacing: 0.2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const BandValue = styled.div<{ $muted?: boolean; $danger?: boolean }>`
  font-size: 1.5rem; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums;
  color: ${(p) => (p.$danger ? '#B91C1C' : p.$muted ? '#94A3B8' : '#0F172A')};
`;
const BandSub = styled.div<{ $danger?: boolean }>`
  display: flex; gap: 6px; flex-wrap: wrap; align-items: center; line-height: 18px;
  font-size: 0.6875rem; color: ${(p) => (p.$danger ? '#B91C1C' : '#64748B')};
`;
const Pill = styled.span<{ $kind: 'urgent' | 'today' }>`
  display: inline-flex; align-items: center; padding: 1px 8px; font-size: 0.6875rem; font-weight: 700; border-radius: 999px;
  ${(p) => (p.$kind === 'urgent' ? 'background:#FEE2E2;color:#B91C1C;' : 'background:#FEF3C7;color:#92400E;')}
`;
const Quick = styled.nav`
  display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap;
  @media (max-width: 640px) { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
`;
const QuickBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 14px; min-width: 0;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; cursor: pointer;
  font: inherit; font-size: 0.8125rem; font-weight: 600; color: #334155;
  & > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  & > svg { color: #0F766E; flex-shrink: 0; }
  &:hover { background: #F0FDFA; border-color: #14B8A6; color: #0F766E; }
  &:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.3); }
  @media (max-width: 640px) { padding: 0 6px; height: 40px; }
`;
const STATUS_TONE: Record<string, [string, string]> = {
  not_started: ['#F1F5F9', '#475569'], waiting: ['#F1F5F9', '#475569'], task_requested: ['#EDE9FE', '#6D28D9'],
  in_progress: ['#CCFBF1', '#0F766E'], reviewing: ['#DBEAFE', '#1D4ED8'], revision_requested: ['#FEE2E2', '#B91C1C'],
  done_feedback: ['#DCFCE7', '#15803D'], on_hold: ['#FEF3C7', '#92400E'], external_review: ['#E0E7FF', '#4338CA'],
};
const StatusChip = styled.span<{ $status: string }>`
  flex-shrink: 0; font-size: 0.6875rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; white-space: nowrap;
  background: ${(p) => (STATUS_TONE[p.$status] || ['#F1F5F9', '#334155'])[0]};
  color: ${(p) => (STATUS_TONE[p.$status] || ['#F1F5F9', '#334155'])[1]};
`;
const Progress = styled.span`
  flex-shrink: 0; width: 44px; height: 4px; border-radius: 2px; background: #E2E8F0; overflow: hidden;
  @media (max-width: 640px) { display: none; }
`;
const ProgressFill = styled.i<{ $pct: number }>`display: block; height: 100%; width: ${(p) => p.$pct}%; background: #14B8A6;`;
const BAND_COLOR = { done: '#0D9488', remaining: '#CBD5E1', late: '#EF4444' } as const;
const BandWrap = styled.div`padding: 10px 14px; border-bottom: 1px solid #F1F5F9;`;
const BandBar = styled.div`display: flex; gap: 2px; height: 8px; border-radius: 4px; overflow: hidden;`;
const BandSeg = styled.i`display: block; flex: 1 1 0; min-width: 4px; height: 100%;`;
const BandLegend = styled.div`
  display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 6px; font-size: 0.6875rem; font-weight: 600; color: #475569;
  & > span { display: inline-flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; }
`;
const BandDot = styled.i`width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0;`;
const MoneyGrid = styled.div`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));`;
const MoneyCell = styled.div`
  display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 12px 14px; cursor: pointer;
  &:nth-child(odd) { border-right: 1px solid #F1F5F9; }
  &:nth-child(n+3) { border-top: 1px solid #F1F5F9; }
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: none; background: #F0FDFA; }
`;
const MoneyValue = styled.div`
  font-size: 1.0625rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
const Foreign = styled.span`margin-left: 6px; font-size: 0.6875rem; font-weight: 600; color: #64748B;`;

// ─── 라인 아이콘 ───
const svgProps = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const IcoChat = () => (<svg {...svgProps}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>);
const IcoTask = () => (<svg {...svgProps}><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>);
const IcoDoc = () => (<svg {...svgProps}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>);
const IcoBill = () => (<svg {...svgProps}><rect x="4" y="3" width="16" height="18" rx="2" /><line x1="8" y1="8" x2="16" y2="8" /><line x1="8" y1="12" x2="16" y2="12" /><line x1="8" y1="16" x2="13" y2="16" /></svg>);
