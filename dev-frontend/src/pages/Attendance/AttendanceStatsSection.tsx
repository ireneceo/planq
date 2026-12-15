// 근태·휴가 통계 — 통계 › 근태·휴가 (/stats/attendance)
//
// 2026-12-13 Irene «설정/관리/통계가 뒤엉켜 있는 느낌» → Fable 판정: 돌아보는 숫자는 통계, 매일 처리는 관리, 한 번 정하는 것은 설정.
// 2026-12-15 Irene «필터 제대로 넣고, 월별 일별, 전체 시간 등. 일반적인 출퇴근 기록기에 있는 거 다» → Fable 설계 DESIGN-READY
//   (정의 docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §12):
//   보기 2(요약·기록부) × 기간 4(일·주·월·기간, 최대 366일) × 필터(이름·부서/팀·사람·상태·정렬) · 합계 카드 6 · 합계 줄 · CSV.
//   이 파일은 껍데기(주소 상태·조회·드로어)만 — 머리 StatsToolbar · 카드 StatsSummaryCards · 표 StatsSummaryTable/StatsLedgerTable.
//   숫자는 서버 /api/attendance/report(·/records) 한 벌(services/attendanceReport) — 화면에 식을 두지 않는다.
//   볼 수 있는 사람은 그대로(owner/admin) — 서버 isManager 가 막고, 화면은 InsightsPage 가 가른다.
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import ChromeLink from '../../components/Tab/ChromeLink';
import { AttendanceDailyDrawer } from './AttendanceDailyDrawer';
import { Section, Empty, Hint } from './shared';
import { StatsToolbar } from './report/StatsToolbar';
import { StatsSummaryCards } from './report/StatsSummaryCards';
import { StatsSummaryTable } from './report/StatsSummaryTable';
import { StatsLedgerTable } from './report/StatsLedgerTable';
import { StatsCalendar } from './report/StatsCalendar';
import { csvUsers, csvPeriods, csvRecords, fetchAllRecords } from './report/reportCsv';
import {
  useReportState, useReport, useLiveReload, effectiveUsers, reportQuery, daysBetween, MAX_DAYS,
  type SummaryData, type LedgerData, type Meta, type UserRow, type PeriodRow, type Fact,
} from './report/useAttendanceReport';

const LIMIT = 50;

export const AttendanceStatsSection: React.FC<{ bizId: number }> = ({ bizId }) => {
  const { t, i18n } = useTranslation('attendance');
  const [state, update] = useReportState();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [page, setPage] = useState(1);
  const [daily, setDaily] = useState<{ userId: number; name: string } | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvFailed, setCsvFailed] = useState(false);

  const users = effectiveUsers(state, meta?.people || []);
  const tooLong = daysBetween(state.from, state.to) > MAX_DAYS;
  const ok = users !== 'none' && !tooLong;
  const baseQuery = ok ? reportQuery(bizId, state, users as number[]) : null;
  const ledgerSort = ['date_desc', 'date_asc', 'name', 'work_desc'].includes(state.sort) ? state.sort : 'date_desc';

  // 필터·기간이 바뀌면 기록부는 첫 쪽으로
  const filterKey = `${baseQuery}|${ledgerSort}|${state.view}`;
  const [lastKey, setLastKey] = useState(filterKey);
  if (lastKey !== filterKey) { setLastKey(filterKey); if (page !== 1) setPage(1); }

  const summary = useReport<SummaryData>(
    state.view === 'summary' && baseQuery ? `/api/attendance/report?${baseQuery}&group=${state.group}` : null,
    (j) => { setMeta({ people: j.data.people, departments: j.data.departments, flags: j.data.flags, scope: j.data.scope }); return j.data; },
  );
  const ledger = useReport<LedgerData>(
    state.view === 'ledger' && baseQuery ? `/api/attendance/report/records?${baseQuery}&sort=${ledgerSort}&limit=${LIMIT}&page=${page}` : null,
    (j) => {
      setMeta({ people: j.people, departments: j.departments, flags: j.flags, scope: j.scope });
      return { rows: j.data, totals: j.totals, total: j.pagination.total, page: j.pagination.page, limit: j.pagination.limit, people: j.people, departments: j.departments, flags: j.flags, scope: j.scope };
    },
  );
  // 달력 — 날짜 행(여럿) + 한 사람이면 그날 기록. 숫자는 같은 서버 응답(새 식 없음)
  const singleUser = meta?.scope === 'me' || (users !== 'none' && users.length === 1);
  const calDays = useReport<SummaryData>(
    state.view === 'calendar' && baseQuery ? `/api/attendance/report?${baseQuery}&group=day` : null,
    (j) => { setMeta({ people: j.data.people, departments: j.data.departments, flags: j.data.flags, scope: j.data.scope }); return j.data; },
  );
  const calFacts = useReport<Map<string, Fact>>(
    state.view === 'calendar' && singleUser && baseQuery ? `/api/attendance/report/records?${baseQuery}&sort=date_asc&limit=200` : null,
    (j) => new Map((j.data as Fact[]).map((f) => [f.work_date, f])),
  );
  const active = state.view === 'summary' ? summary : state.view === 'calendar' ? calDays : ledger;
  useLiveReload(bizId, active.reload);
  useLiveReload(bizId, calFacts.reload);

  const onCsv = async () => {
    if (!baseQuery) return;
    const name = `attendance_${state.view === 'ledger' ? 'records' : state.view === 'calendar' ? 'day' : state.group}_${state.from}_${state.to}.csv`;
    setCsvBusy(true); setCsvFailed(false);
    try {
      if (state.view === 'ledger') {
        const rows = await fetchAllRecords(baseQuery, ledgerSort);
        csvRecords(name, rows, meta?.departments || [], t, i18n.language);
      } else if (state.view === 'calendar' && calDays.data) {
        csvPeriods(name, 'day', calDays.data.rows as PeriodRow[], t, !!meta?.flags.fixed);
      } else if (summary.data) {
        if (state.group === 'user') csvUsers(name, summary.data.rows as UserRow[], meta?.departments || [], t, i18n.language === 'en');
        else csvPeriods(name, state.group, summary.data.rows as PeriodRow[], t, !!meta?.flags.fixed);
      }
    } catch { setCsvFailed(true); } finally { setCsvBusy(false); }
  };

  const openPeriod = (from: string, to: string) => {
    update({ view: 'ledger', unit: from === to ? 'day' : 'range', from, to, sort: '' });
  };

  const fixed = !!meta?.flags.fixed;
  const body = (() => {
    if (tooLong) return null;
    if (users === 'none') return <Empty>{t('report.noMatch')}</Empty>;
    if (active.error) return <Empty data-testid="attn-report-error">{t('report.loadFailed')}</Empty>;
    if (active.data === null) return <Loading aria-busy="true" />;
    // 묶기를 바꾼 직후엔 옛 묶기의 행이 남아 있다 — 같은 묶기의 응답이 올 때까지 그리지 않는다(사람 행을 날짜 행으로 그리면 깨진다)
    if (state.view === 'summary' && summary.data && summary.data.group !== state.group) return <Loading aria-busy="true" />;
    if (state.view === 'summary' && summary.data) {
      const d = summary.data;
      return (
        <>
          <StatsSummaryCards totals={d.totals} fixed={fixed} />
          {d.rows.length === 0 ? <Empty>{t('report.empty')}</Empty> : (
            <StatsSummaryTable bizId={bizId} group={state.group} rows={d.rows} totals={d.totals}
              sort={state.sort} fixed={fixed} office={!!meta?.flags.office} singleUser={(users as number[]).length === 1}
              onOpenDaily={(userId, name) => setDaily({ userId, name })} onOpenPeriod={openPeriod} />
          )}
        </>
      );
    }
    if (state.view === 'calendar' && calDays.data) {
      if (calDays.data.group !== 'day' || (singleUser && calFacts.data === null && !calFacts.error)) return <Loading aria-busy="true" />;
      return (
        <>
          <StatsSummaryCards totals={calDays.data.totals} fixed={fixed} />
          <StatsCalendar from={state.from} to={state.to} days={calDays.data.rows as PeriodRow[]}
            facts={singleUser ? calFacts.data : null} fixed={fixed} onOpenDay={(d) => openPeriod(d, d)} />
        </>
      );
    }
    if (state.view === 'ledger' && ledger.data) {
      const d = ledger.data;
      return (
        <>
          <StatsSummaryCards totals={d.totals} fixed={fixed} />
          <Hint>{t('report.ledgerHint')} <ChromeLink to="/business/settings/attendance" data-testid="attn-ledger-manage">{t('report.goManage')}</ChromeLink></Hint>
          {d.rows.length === 0 ? <Empty>{t('report.empty')}</Empty> : (
            <StatsLedgerTable rows={d.rows} totals={d.totals} total={d.total} page={page} limit={d.limit}
              departments={meta?.departments || []} onPage={setPage} onOpen={(userId, name) => setDaily({ userId, name })} />
          )}
        </>
      );
    }
    return null;
  })();

  return (
    <Section data-testid="attn-stats-section">
      <StatsToolbar state={state} update={update} meta={meta} onCsv={() => { void onCsv(); }} csvBusy={csvBusy} csvFailed={csvFailed}
        csvDisabled={!active.data || (state.view === 'summary' ? !summary.data?.rows.length : state.view === 'calendar' ? !calDays.data?.rows.length : !ledger.data?.total)} />
      <Hint>{t('stats.overtimeHint')}</Hint>
      <Hint>{t('report.weekRefHint')}</Hint>
      <Body>{body}</Body>
      <AttendanceDailyDrawer bizId={bizId} userId={daily?.userId ?? null} name={daily?.name || ''}
        month={state.from.slice(0, 7)} range={{ from: state.from, to: state.to }} onClose={() => setDaily(null)} />
    </Section>
  );
};

const Body = styled.div` margin-top: 12px; `;
const Loading = styled.div` min-height: 120px; `;
