// 근태 통계 CSV — 지금 보는 보기·기간·필터 그대로(§12). 헤더는 현재 언어, 시간은 분(정수)·시간(소수 2자리).
//   첫 줄 위에 주석 줄을 넣지 않는다(엑셀 정렬이 깨진다). 참고치 문구는 화면에만.
//   기록부는 페이지를 끝까지 돌려 모은다(200씩) — 별도 내보내기 라우트 없음. 수식 주입 가드는 utils/csv 한 곳.
import { apiFetch } from '../../../contexts/AuthContext';
import { downloadRowsAsCsv, type CsvColumn } from '../../../utils/csv';
import type { UserRow, PeriodRow, Fact, Dept, ReportGroup } from './useAttendanceReport';
import { minutes, hours2, days2, weekdayOf, leaveText } from './reportFormat';

type T = (k: string, o?: Record<string, unknown>) => string;

const yes = (b: boolean, t: T) => (b ? t('report.csvCol.yes') : '');

export function csvUsers(name: string, rows: UserRow[], depts: Dept[], t: T, en: boolean) {
  const dept = (id: number | null) => { const d = depts.find((x) => x.id === id); return d ? (en && d.name_en) || d.name : ''; };
  const m = (label: string) => t('report.csvCol.minutes', { label });
  const cols: CsvColumn<UserRow>[] = [
    { key: 'name', header: t('report.col.name'), format: (r) => (r.removed ? `${r.name} ${t('report.removed')}` : r.name) },
    { key: 'dept', header: t('report.col.dept'), format: (r) => dept(r.department_id) },
    { key: 'work_days', header: t('stats.workDays') },
    { key: 'wh', header: t('report.csvCol.hours', { label: t('stats.workHours') }), format: (r) => hours2(r.work_sec) },
    { key: 'wm', header: m(t('stats.workHours')), format: (r) => minutes(r.work_sec) },
    { key: 'bm', header: m(t('stats.breakHours')), format: (r) => minutes(r.break_sec) },
    { key: 'am', header: m(t('report.col.avgWork')), format: (r) => (r.avg_work_sec === null ? '' : minutes(r.avg_work_sec)) },
    { key: 'om', header: m(t('stats.overtime')), format: (r) => minutes(r.overtime_sec) },
    { key: 'offd', header: t('report.csvCol.days', { label: t('report.col.offWork') }), format: (r) => r.off_work_days },
    { key: 'offm', header: m(t('report.col.offWork')), format: (r) => minutes(r.off_work_sec) },
    { key: 'weeks_over_ref', header: t('report.col.weeksOver') },
    { key: 'avg_clock_in', header: t('stats.avgIn'), format: (r) => r.avg_clock_in || '' },
    { key: 'avg_clock_out', header: t('stats.avgOut'), format: (r) => r.avg_clock_out || '' },
    { key: 'lp', header: t('report.csvCol.paidLeave'), format: (r) => days2(r.leave_used_paid) },
    { key: 'lu', header: t('report.csvCol.unpaidLeave'), format: (r) => days2(r.leave_used_unpaid) },
    { key: 'lc', header: t('report.csvCol.count', { label: t('stats.lateCount') }), format: (r) => r.late_count ?? '' },
    { key: 'lm', header: m(t('stats.lateCount')), format: (r) => r.late_minutes ?? '' },
    { key: 'ec', header: t('report.csvCol.count', { label: t('stats.earlyCount') }), format: (r) => r.early_count ?? '' },
    { key: 'em', header: m(t('stats.earlyCount')), format: (r) => r.early_minutes ?? '' },
    { key: 'ns', header: t('stats.noShowCount'), format: (r) => r.no_show_count ?? '' },
    { key: 'ex', header: t('stats.excusedCount'), format: (r) => r.excused_count ?? '' },
    { key: 'ac', header: t('stats.autoClosed'), format: (r) => r.auto_closed_count },
    { key: 'od', header: t('report.csvCol.days', { label: t('report.status.outside') }), format: (r) => (r.office_days === null || r.office_days === undefined ? '' : r.outside_days ?? 0) },
  ];
  downloadRowsAsCsv(name, rows, cols);
}

export function csvPeriods(name: string, group: ReportGroup, rows: PeriodRow[], t: T, fixed: boolean) {
  const m = (label: string) => t('report.csvCol.minutes', { label });
  const cols: CsvColumn<PeriodRow>[] = [
    { key: 'from', header: t('report.from') },
    { key: 'to', header: t('report.to') },
    { key: 'people', header: t('report.col.people') },
    { key: 'work_days', header: t('stats.workDays') },
    { key: 'wm', header: m(t('report.col.workSum')), format: (r) => minutes(r.work_sec) },
    { key: 'am', header: m(t('report.col.avgPerson')), format: (r) => (r.avg_work_sec === null ? '' : minutes(r.avg_work_sec)) },
    { key: 'bm', header: m(t('stats.breakHours')), format: (r) => minutes(r.break_sec) },
    { key: 'om', header: m(t('stats.overtime')), format: (r) => minutes(r.overtime_sec) },
    ...(fixed ? [
      { key: 'late_count', header: t('stats.lateCount'), format: (r: PeriodRow) => r.late_count ?? '' },
      { key: 'early_count', header: t('stats.earlyCount'), format: (r: PeriodRow) => r.early_count ?? '' },
      { key: 'no_show_count', header: t('stats.noShowCount'), format: (r: PeriodRow) => r.no_show_count ?? '' },
    ] : []),
    { key: 'lv', header: t('report.col.leaveDays'), format: (r) => days2(r.leave_used_paid + r.leave_used_unpaid) },
    { key: 'offd', header: t('report.csvCol.days', { label: t('report.col.offWork') }), format: (r) => r.off_work_days },
    { key: 'offm', header: m(t('report.col.offWork')), format: (r) => minutes(r.off_work_sec) },
  ];
  void group;
  downloadRowsAsCsv(name, rows, cols);
}

/** 기록부 전체 — 200씩 끝까지 */
export async function fetchAllRecords(baseQuery: string, sort: string): Promise<Fact[]> {
  const out: Fact[] = [];
  for (let page = 1; page <= 200; page += 1) {
    const r = await apiFetch(`/api/attendance/report/records?${baseQuery}&sort=${sort}&limit=200&page=${page}`);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) throw new Error(j?.message || 'load_failed');
    out.push(...(j.data as Fact[]));
    if (!j.pagination?.has_more) break;
  }
  return out;
}

export function csvRecords(name: string, rows: Fact[], depts: Dept[], t: T, lang: string) {
  const en = lang === 'en';
  const dept = (id: number | null) => { const d = depts.find((x) => x.id === id); return d ? (en && d.name_en) || d.name : ''; };
  const m = (label: string) => t('report.csvCol.minutes', { label });
  const status = (f: Fact) => {
    const p = f.punct; const s: string[] = [];
    if (p?.applicable && !p.excused) {
      if (p.in_status === 'late') s.push(t('report.status.late'));
      if (p.in_status === 'no_show') s.push(t('report.status.no_show'));
      if (p.out_status === 'early') s.push(t('report.status.early'));
    }
    if (p?.excused) s.push(t('report.csvCol.excused'));
    if (f.open) s.push(t('report.status.working'));
    if (f.basis_kind === 'off' && f.work_sec > 0) s.push(t('report.status.off_work'));
    return s.join(' · ');
  };
  const cols: CsvColumn<Fact>[] = [
    { key: 'work_date', header: t('report.col.date') },
    { key: 'wd', header: t('report.csvCol.weekday'), format: (f) => weekdayOf(f.work_date, lang) },
    { key: 'name', header: t('report.col.name'), format: (f) => (f.removed ? `${f.name} ${t('report.removed')}` : f.name) },
    { key: 'dept', header: t('report.col.dept'), format: (f) => dept(f.department_id) },
    { key: 'in', header: t('daily.in'), format: (f) => (f.clock_in_continued ? t('daily.continued') : f.clock_in || '') },
    { key: 'out', header: t('daily.out'), format: (f) => (f.open ? t('daily.working') : f.clock_out_continued ? t('daily.continued') : f.clock_out || '') },
    { key: 'nd', header: t('report.csvCol.nextDay'), format: (f) => yes(f.clock_out_next_day, t) },
    { key: 'wm', header: m(t('stats.workHours')), format: (f) => minutes(f.work_sec) },
    { key: 'bm', header: m(t('stats.breakHours')), format: (f) => minutes(f.break_sec) },
    { key: 'basm', header: m(t('report.col.basis')), format: (f) => minutes(f.basis_sec) },
    { key: 'bk', header: t('report.csvCol.basisKind'), format: (f) => (['schedule', 'member', 'workspace', 'off'].includes(f.basis_kind) ? t(`report.kind.${f.basis_kind}`) : f.basis_kind) },
    { key: 'om', header: m(t('stats.overtime')), format: (f) => minutes(f.overtime_sec) },
    { key: 'st', header: t('report.col.status'), format: status },
    { key: 'lm', header: m(t('stats.lateCount')), format: (f) => (f.punct?.applicable && !f.punct.excused ? f.punct.late_min || 0 : '') },
    { key: 'em', header: m(t('stats.earlyCount')), format: (f) => (f.punct?.applicable && !f.punct.excused ? f.punct.early_min || 0 : '') },
    { key: 'lv', header: t('report.csvCol.leaveKind'), format: (f) => leaveText(f.leave_units, t) },
    { key: 'pl', header: t('report.csvCol.place'), format: (f) => (f.place ? t(`office.place.${f.place}`, { defaultValue: f.place }) : '') },
    { key: 'ac', header: t('report.csvCol.autoClosed'), format: (f) => yes(f.auto_closed, t) },
  ];
  downloadRowsAsCsv(name, rows, cols);
}
