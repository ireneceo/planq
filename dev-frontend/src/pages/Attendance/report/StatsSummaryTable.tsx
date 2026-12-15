// 근태 통계 › 요약 표 — 사람별(기본) · 날짜별 · 주별 · 월별. 합계 줄은 서버 totals(필터 전체 합 — 페이지 합이 아니다).
//   폰(<768)은 표 대신 카드 목록(사람별 = 이름 + 근무·기준 초과·출근일 3숫자 + «자세히»).
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import PersonName from '../../../components/Common/PersonName';
import ActionButton from '../../../components/Common/ActionButton';
import { useIsNarrow } from '../../../hooks/useMediaQuery';
import { isEnterAction } from '../../../utils/imeKey';
import { placeStatText } from '../PlaceBadge';
import { Muted, Badge } from '../shared';
import type { UserRow, PeriodRow, Totals, ReportGroup } from './useAttendanceReport';
import { hours1, days2, dateLabel } from './reportFormat';

interface Props {
  bizId: number;
  group: ReportGroup;
  rows: (UserRow | PeriodRow)[];
  totals: Totals;
  sort: string;
  fixed: boolean;
  office: boolean;
  singleUser: boolean;
  onOpenDaily: (userId: number, name: string) => void;
  onOpenPeriod: (from: string, to: string) => void;
}

export const StatsSummaryTable: React.FC<Props> = (p) => {
  const { t, i18n } = useTranslation('attendance');
  const narrow = useIsNarrow(768);
  const [openCard, setOpenCard] = useState<number | null>(null);
  const isUser = p.group === 'user';

  const rows = useMemo(() => {
    const list = [...p.rows];
    if (isUser) {
      const u = list as UserRow[];
      const by: Record<string, (a: UserRow, b: UserRow) => number> = {
        name: (a, b) => String(a.name).localeCompare(String(b.name)),
        overtime_desc: (a, b) => b.overtime_sec - a.overtime_sec || b.work_sec - a.work_sec,
        late_desc: (a, b) => (b.late_count || 0) - (a.late_count || 0) || b.work_sec - a.work_sec,
        days_desc: (a, b) => b.work_days - a.work_days || b.work_sec - a.work_sec,
        work_desc: (a, b) => b.work_sec - a.work_sec || String(a.name).localeCompare(String(b.name)),
      };
      return u.sort(by[p.sort] || by.work_desc);
    }
    const r = list as PeriodRow[];
    return p.sort === 'date_asc' ? r.sort((a, b) => String(a.key).localeCompare(String(b.key))) : r.sort((a, b) => String(b.key).localeCompare(String(a.key)));
  }, [p.rows, p.sort, isUser]);

  const periodLabel = (r: PeriodRow) => {
    if (p.group === 'day') return dateLabel(r.key, i18n.language);
    if (p.group === 'month') return r.key;
    return `${r.from.slice(5).replace('-', '/')} ~ ${r.to.slice(5).replace('-', '/')}`;
  };
  const punctCells = (r: UserRow) => (r.late_count === null || r.late_count === undefined ? (
    <><Td><Muted>{t('punct.flexShort')}</Muted></Td><Td>–</Td><Td>–</Td><Td>–</Td></>
  ) : (<>
    <Td data-testid="stat-late">{r.late_count ? <>{t('punct.countMin', { count: r.late_count, min: r.late_minutes })}{r.late_rate !== null ? <Muted> ({r.late_rate}%)</Muted> : null}</> : '–'}</Td>
    <Td>{r.early_count ? t('punct.countMin', { count: r.early_count, min: r.early_minutes }) : '–'}</Td>
    <Td>{r.no_show_count || '–'}</Td>
    <Td>{r.excused_count || '–'}</Td>
  </>));
  const offWork = (n: number, sec: number) => (n ? t('report.col.weekDays', { count: n, len: hours1(sec) }) : '–');

  if (narrow) {
    return (
      <CardList data-testid="attn-report-cards-list">
        {rows.map((r) => {
          if (isUser) {
            const u = r as UserRow;
            const open = openCard === u.user_id;
            return (
              <MCard key={u.user_id} data-testid="attn-stats-row">
                <MHead>
                  <PersonName userId={u.user_id} bizId={p.bizId} name={u.name} />
                  {u.removed && <Muted> {t('report.removed')}</Muted>}
                </MHead>
                <MNums>
                  <MNum><span>{t('stats.workHours')}</span><b>{hours1(u.work_sec)}</b></MNum>
                  <MNum><span>{t('stats.overtime')}</span><b>{u.overtime_sec ? `+${hours1(u.overtime_sec)}` : '–'}</b></MNum>
                  <MNum><span>{t('stats.workDays')}</span><b>{u.work_days}</b></MNum>
                </MNums>
                {open && (
                  <MMore>
                    <div>{t('report.col.avgWork')} <b>{u.avg_work_sec === null ? '–' : hours1(u.avg_work_sec)}</b></div>
                    <div>{t('stats.avgIn')} <b>{u.avg_clock_in || '–'}</b> · {t('stats.avgOut')} <b>{u.avg_clock_out || '–'}</b></div>
                    <div>{t('report.col.offWork')} <b>{offWork(u.off_work_days, u.off_work_sec)}</b></div>
                    <div>{t('report.col.weeksOver')} <b>{u.weeks_over_ref || '–'}</b></div>
                    <div>{t('stats.leaveUsed')} <b>{days2(u.leave_used_paid)}{u.leave_used_unpaid ? ` (+${days2(u.leave_used_unpaid)})` : ''}</b></div>
                    {p.fixed && u.late_count !== null && <div>{t('stats.lateCount')} <b>{u.late_count}</b> · {t('stats.earlyCount')} <b>{u.early_count}</b> · {t('stats.noShowCount')} <b>{u.no_show_count}</b></div>}
                  </MMore>
                )}
                <MActions>
                  <ActionButton tone="secondary" size="sm" onClick={() => setOpenCard(open ? null : u.user_id)}>{open ? '−' : '+'}</ActionButton>
                  <ActionButton tone="secondary" size="sm" data-testid="attn-stats-daily-open" onClick={() => p.onOpenDaily(u.user_id, u.name)}>{t('daily.open')}</ActionButton>
                </MActions>
              </MCard>
            );
          }
          const pr = r as PeriodRow;
          return (
            <MCard key={pr.key} data-testid="attn-report-period-row" role="button" tabIndex={0} onClick={() => p.onOpenPeriod(pr.from, pr.to)} $click>
              <MHead><strong>{periodLabel(pr)}</strong>{pr.week_over_ref && <> <Badge $tone="info">{t('report.weekBadge')}</Badge></>}</MHead>
              <MNums>
                <MNum><span>{t('report.col.workSum')}</span><b>{hours1(pr.work_sec)}</b></MNum>
                <MNum><span>{t('stats.overtime')}</span><b>{pr.overtime_sec ? `+${hours1(pr.overtime_sec)}` : '–'}</b></MNum>
                <MNum><span>{t('report.col.people')}</span><b>{pr.people}</b></MNum>
              </MNums>
            </MCard>
          );
        })}
      </CardList>
    );
  }

  return (
    <Wrap>
      <Table>
        <thead>
          {isUser ? (
            <tr>
              <Th $sticky>{t('report.col.name')}</Th><Th>{t('stats.workDays')}</Th><Th>{t('stats.workHours')}</Th><Th>{t('report.col.avgWork')}</Th>
              <Th>{t('stats.breakHours')}</Th><Th>{t('stats.overtime')}</Th><Th>{t('report.col.offWork')}</Th>
              <Th title={t('report.weekRefHint') as string}>{t('report.col.weeksOver')}</Th>
              <Th>{t('stats.avgIn')}</Th><Th>{t('stats.avgOut')}</Th><Th>{t('stats.leaveUsed')}</Th>
              <Th title={t('stats.autoClosedHint') as string}>{t('stats.autoClosed')}</Th>
              {p.office && <Th title={t('office.estimate') as string}>{t('office.statTitle')}</Th>}
              {p.fixed && <><Th>{t('stats.lateCount')}</Th><Th>{t('stats.earlyCount')}</Th><Th>{t('stats.noShowCount')}</Th><Th>{t('stats.excusedCount')}</Th></>}
              <Th>{t('daily.column')}</Th>
            </tr>
          ) : (
            <tr>
              <Th $sticky>{t('report.col.period')}</Th><Th>{t('report.col.people')}</Th><Th>{t('report.col.workSum')}</Th><Th>{t('report.col.avgPerson')}</Th>
              <Th>{t('stats.breakHours')}</Th><Th>{t('stats.overtime')}</Th>
              {p.fixed && <><Th>{t('stats.lateCount')}</Th><Th>{t('stats.earlyCount')}</Th><Th>{t('stats.noShowCount')}</Th></>}
              <Th>{t('report.col.leaveDays')}</Th><Th>{t('report.col.offWork')}</Th>
            </tr>
          )}
        </thead>
        <tbody>
          {rows.map((r) => {
            if (isUser) {
              const u = r as UserRow;
              return (
                <tr key={u.user_id} data-testid="attn-stats-row">
                  <Td $sticky><PersonName userId={u.user_id} bizId={p.bizId} name={u.name} />{u.removed && <Muted> {t('report.removed')}</Muted>}</Td>
                  <Td>{u.work_days}</Td>
                  <Td><strong>{hours1(u.work_sec)}</strong></Td>
                  <Td>{u.avg_work_sec === null ? '–' : hours1(u.avg_work_sec)}</Td>
                  <Td>{hours1(u.break_sec)}</Td>
                  <Td>{u.overtime_sec ? `+${hours1(u.overtime_sec)}` : '–'}</Td>
                  <Td>{offWork(u.off_work_days, u.off_work_sec)}</Td>
                  <Td data-testid="stat-weeks-over">{u.weeks_over_ref ? <Badge $tone="info">{t('report.col.weekCount', { count: u.weeks_over_ref })}</Badge> : '–'}</Td>
                  <Td>{u.avg_clock_in || '–'}</Td>
                  <Td>{u.avg_clock_out || '–'}</Td>
                  <Td>{days2(u.leave_used_paid)}{u.leave_used_unpaid ? ` (+${days2(u.leave_used_unpaid)})` : ''}</Td>
                  <Td>{u.auto_closed_count ? <Badge $tone="warn">{u.auto_closed_count}</Badge> : '–'}</Td>
                  {p.office && <Td data-testid="stat-place">{u.office_days === null || u.office_days === undefined ? '–' : placeStatText(u as never, t)}</Td>}
                  {p.fixed && punctCells(u)}
                  <Td><ActionButton tone="secondary" size="sm" data-testid="attn-stats-daily-open" onClick={() => p.onOpenDaily(u.user_id, u.name)}>{t('daily.open')}</ActionButton></Td>
                </tr>
              );
            }
            const pr = r as PeriodRow;
            return (
              <ClickRow key={pr.key} data-testid="attn-report-period-row" tabIndex={0} title={t('report.openRow') as string}
                onClick={() => p.onOpenPeriod(pr.from, pr.to)}
                onKeyDown={(e) => { if (isEnterAction(e)) p.onOpenPeriod(pr.from, pr.to); }}>
                <Td $sticky><strong>{periodLabel(pr)}</strong>{p.singleUser && pr.week_over_ref && <> <Badge $tone="info">{t('report.weekBadge')}</Badge></>}</Td>
                <Td>{pr.people}</Td>
                <Td><strong>{hours1(pr.work_sec)}</strong></Td>
                <Td>{pr.avg_work_sec === null ? '–' : hours1(pr.avg_work_sec)}</Td>
                <Td>{hours1(pr.break_sec)}</Td>
                <Td>{pr.overtime_sec ? `+${hours1(pr.overtime_sec)}` : '–'}</Td>
                {p.fixed && <><Td>{pr.late_count || '–'}</Td><Td>{pr.early_count || '–'}</Td><Td>{pr.no_show_count || '–'}</Td></>}
                <Td>{pr.leave_used_paid + pr.leave_used_unpaid ? days2(pr.leave_used_paid + pr.leave_used_unpaid) : '–'}</Td>
                <Td>{offWork(pr.off_work_days, pr.off_work_sec)}</Td>
              </ClickRow>
            );
          })}
        </tbody>
        <tfoot>
          {isUser ? (
            <tr data-testid="attn-report-total-row">
              <Tf $sticky>{t('report.total')}</Tf>
              <Tf>{p.totals.work_days}</Tf><Tf>{hours1(p.totals.work_sec)}</Tf>
              <Tf>{p.totals.avg_work_sec === null ? '–' : hours1(p.totals.avg_work_sec)}</Tf>
              <Tf>{hours1(p.totals.break_sec)}</Tf>
              <Tf>{p.totals.overtime_sec ? `+${hours1(p.totals.overtime_sec)}` : '–'}</Tf>
              <Tf>{offWork(p.totals.off_work_days, p.totals.off_work_sec)}</Tf>
              <Tf /><Tf>{p.totals.avg_clock_in || '–'}</Tf><Tf>{p.totals.avg_clock_out || '–'}</Tf>
              <Tf>{days2(p.totals.leave_used_paid)}{p.totals.leave_used_unpaid ? ` (+${days2(p.totals.leave_used_unpaid)})` : ''}</Tf>
              <Tf>{p.totals.auto_closed_count || '–'}</Tf>
              {p.office && <Tf />}
              {p.fixed && <><Tf>{p.totals.late_count || '–'}</Tf><Tf>{p.totals.early_count || '–'}</Tf><Tf>{p.totals.no_show_count || '–'}</Tf><Tf>{p.totals.excused_count || '–'}</Tf></>}
              <Tf />
            </tr>
          ) : (
            <tr data-testid="attn-report-total-row">
              <Tf $sticky>{t('report.total')}</Tf>
              <Tf>{p.totals.people}</Tf><Tf>{hours1(p.totals.work_sec)}</Tf>
              <Tf>{p.totals.avg_work_sec === null ? '–' : hours1(p.totals.avg_work_sec)}</Tf>
              <Tf>{hours1(p.totals.break_sec)}</Tf>
              <Tf>{p.totals.overtime_sec ? `+${hours1(p.totals.overtime_sec)}` : '–'}</Tf>
              {p.fixed && <><Tf>{p.totals.late_count || '–'}</Tf><Tf>{p.totals.early_count || '–'}</Tf><Tf>{p.totals.no_show_count || '–'}</Tf></>}
              <Tf>{p.totals.leave_used_paid + p.totals.leave_used_unpaid ? days2(p.totals.leave_used_paid + p.totals.leave_used_unpaid) : '–'}</Tf>
              <Tf>{offWork(p.totals.off_work_days, p.totals.off_work_sec)}</Tf>
            </tr>
          )}
        </tfoot>
      </Table>
    </Wrap>
  );
};

// 표 — 머리·합계 줄은 상자 안에서 붙어 있고(sticky), 이름 칸은 가로로 흘러도 남는다.
export const Wrap = styled.div`
  overflow: auto; max-height: min(70vh, 900px);
  border: 1px solid #E2E8F0; border-radius: 10px; background: #fff;
`;
export const Table = styled.table` width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.8125rem; `;
export const Th = styled.th<{ $sticky?: boolean }>`
  position: sticky; top: 0; z-index: ${(p) => (p.$sticky ? 3 : 2)}; ${(p) => (p.$sticky ? 'left: 0;' : '')}
  text-align: left; padding: 10px 12px; background: #F8FAFC; color: #64748B;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap; border-bottom: 1px solid #E2E8F0;
`;
export const Td = styled.td<{ $sticky?: boolean }>`
  padding: 10px 12px; border-bottom: 1px solid #F1F5F9; color: #334155; white-space: nowrap;
  ${(p) => (p.$sticky ? 'position: sticky; left: 0; z-index: 1; background: #fff;' : '')}
`;
export const Tf = styled.td<{ $sticky?: boolean }>`
  position: sticky; bottom: 0; z-index: ${(p) => (p.$sticky ? 3 : 2)}; ${(p) => (p.$sticky ? 'left: 0;' : '')}
  padding: 10px 12px; font-weight: 700; color: #0F172A; background: #F8FAFC; white-space: nowrap; border-top: 1px solid #E2E8F0;
`;
const ClickRow = styled.tr` cursor: pointer; &:hover td { background: #F8FAFC; } &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; } `;
export const CardList = styled.div` display: flex; flex-direction: column; gap: 8px; `;
export const MCard = styled.div<{ $click?: boolean }>` border: 1px solid #E2E8F0; border-radius: 10px; background: #fff; padding: 10px 12px; ${(p) => (p.$click ? 'cursor: pointer;' : '')} `;
export const MHead = styled.div` display: flex; align-items: center; gap: 4px; font-size: 0.8125rem; color: #0F172A; min-width: 0; flex-wrap: wrap; `;
export const MNums = styled.div` display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 8px; `;
export const MNum = styled.div` display: flex; flex-direction: column; min-width: 0; span { font-size: 0.6875rem; color: #64748B; } b { font-size: 0.875rem; color: #0F172A; font-variant-numeric: tabular-nums; } `;
const MMore = styled.div` margin-top: 8px; display: flex; flex-direction: column; gap: 4px; font-size: 0.75rem; color: #475569; b { color: #0F172A; } `;
const MActions = styled.div` display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px; `;
