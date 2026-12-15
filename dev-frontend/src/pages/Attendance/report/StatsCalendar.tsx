// 근태 통계 «달력» 보기 (2026-12-15 Irene «달력 보기로도 보게 해줘. 보기형태 캘린더 모양 추가하면 좋겠는데»)
//   새 숫자는 없다 — 같은 서버 응답을 달력 칸에 놓는다:
//   · 여럿 = /report group=day 의 날짜 행(출근 인원 · 총 근무 · 지각 · 휴가 · 자동마감)
//   · 한 사람(사람 1명 골랐거나 멤버 본인) = 위 + /report/records 의 그날 기록(출근–퇴근 · 근무 · 표지)
//   칸을 누르면 그날 기록부(요약의 날짜 행을 누른 것과 같은 길). 월요일 시작(주 52시간 주와 같은 주).
import React from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import { isEnterAction } from '../../../utils/imeKey';
import { PunctBadges } from '../PunctBadge';
import { addDays, dowOf, mondayOf, todayYmd, type PeriodRow, type Fact } from './useAttendanceReport';
import { hours1, days2, weekdayOf } from './reportFormat';

interface Props {
  from: string;   // 그 달 1일
  to: string;     // 그 달 말일
  days: PeriodRow[];
  facts: Map<string, Fact> | null;   // 한 사람일 때만
  fixed: boolean;
  onOpenDay: (ymd: string) => void;
}

export const StatsCalendar: React.FC<Props> = ({ from, to, days, facts, fixed, onOpenDay }) => {
  const { t, i18n } = useTranslation('attendance');
  const byDate = new Map(days.map((d) => [d.key, d]));
  const start = mondayOf(from);
  const end = addDays(mondayOf(to), 6);
  const cells: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) cells.push(d);
  const head = cells.slice(0, 7).map((d) => weekdayOf(d, i18n.language));
  const today = todayYmd();

  return (
    <Grid role="grid" aria-label={t('report.view.calendar') as string} data-testid="attn-report-calendar">
      {head.map((w, i) => <Head key={w} role="columnheader" $weekend={i >= 5}>{w}</Head>)}
      {cells.map((d) => {
        const inMonth = d >= from && d <= to;
        if (!inMonth) return <Cell key={d} $out aria-hidden />;
        const row = byDate.get(d);
        const f = facts?.get(d) || null;
        const weekend = dowOf(d) === 0 || dowOf(d) === 6;
        const has = !!row && (row.work_days > 0 || (row.leave_used_paid + row.leave_used_unpaid) > 0 || (row.no_show_count || 0) > 0 || row.auto_closed_count > 0);
        const open = () => onOpenDay(d);
        return (
          <Cell key={d} role="gridcell" $weekend={weekend} $today={d === today} $clickable={has}
            tabIndex={has ? 0 : -1} data-testid="attn-cal-day" data-date={d}
            onClick={has ? open : undefined} onKeyDown={has ? (e) => { if (isEnterAction(e)) open(); } : undefined}>
            <DayNum $today={d === today}>{Number(d.slice(8))}</DayNum>
            {facts ? (
              f && (
                <>
                  {f.has_record && (
                    <Line data-testid="attn-cal-inout">{f.clock_in || '–'}–{f.open ? t('report.status.working') : (f.clock_out || '–')}</Line>
                  )}
                  {f.work_sec > 0 && <Strong>{hours1(f.work_sec)}{f.overtime_sec >= 360 ? <Over> +{hours1(f.overtime_sec)}</Over> : null}</Strong>}
                  <Tags>
                    {fixed && <PunctBadges punct={f.punct} />}
                    {(f.leave_paid + f.leave_unpaid) > 0 && <Tag $tone="leave">{t('report.status.leave')}</Tag>}
                    {f.auto_closed && <Tag $tone="muted">{t('report.cal.auto')}</Tag>}
                  </Tags>
                </>
              )
            ) : (
              row && has && (
                <>
                  {row.work_days > 0 && <Line>{t('report.cal.people', { n: row.people })}</Line>}
                  {row.work_sec > 0 && <Strong>{hours1(row.work_sec)}</Strong>}
                  <Tags>
                    {fixed && (row.late_count || 0) > 0 && <Tag $tone="warn">{t('report.cal.late', { n: row.late_count })}</Tag>}
                    {fixed && (row.no_show_count || 0) > 0 && <Tag $tone="bad">{t('report.cal.noShow', { n: row.no_show_count })}</Tag>}
                    {(row.leave_used_paid + row.leave_used_unpaid) > 0 && <Tag $tone="leave">{t('report.cal.leave', { n: days2(row.leave_used_paid + row.leave_used_unpaid) })}</Tag>}
                    {row.auto_closed_count > 0 && <Tag $tone="muted">{t('report.cal.autoN', { n: row.auto_closed_count })}</Tag>}
                  </Tags>
                </>
              )
            )}
          </Cell>
        );
      })}
    </Grid>
  );
};

const Grid = styled.div`
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr));
  border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden; background: #E2E8F0; gap: 1px;
`;
const Head = styled.div<{ $weekend?: boolean }>`
  background: #F8FAFC; padding: 8px 6px; text-align: center;
  font-size: 0.75rem; font-weight: 600; color: ${(p) => (p.$weekend ? '#94A3B8' : '#475569')};
`;
const Cell = styled.div<{ $out?: boolean; $weekend?: boolean; $today?: boolean; $clickable?: boolean }>`
  background: ${(p) => (p.$out ? '#F8FAFC' : p.$weekend ? '#FCFCFD' : '#fff')};
  min-height: 96px; padding: 6px 8px; display: flex; flex-direction: column; gap: 3px; min-width: 0; overflow: hidden;
  cursor: ${(p) => (p.$clickable ? 'pointer' : 'default')};
  ${(p) => (p.$today ? 'box-shadow: inset 0 0 0 2px #14B8A6;' : '')}
  &:hover { ${(p) => (p.$clickable ? 'background: #F0FDFA;' : '')} }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
  @media (max-width: 640px) { min-height: 64px; padding: 4px; gap: 2px; }
`;
const DayNum = styled.span<{ $today?: boolean }>`
  font-size: 0.75rem; font-weight: 700; color: ${(p) => (p.$today ? '#0F766E' : '#64748B')}; font-variant-numeric: tabular-nums;
`;
const Line = styled.span`
  font-size: 0.75rem; color: #475569; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  @media (max-width: 640px) { font-size: 0.625rem; }
`;
const Strong = styled.span`
  font-size: 0.875rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; white-space: nowrap;
  @media (max-width: 640px) { font-size: 0.6875rem; }
`;
const Over = styled.span` font-size: 0.75rem; font-weight: 600; color: #B45309; @media (max-width: 640px) { display: none; } `;
// 지각 «513분» 같은 긴 표지가 칸을 밀지 않게 — 칸 폭에서 말줄임
const Tags = styled.span`
  display: flex; flex-wrap: wrap; gap: 3px; min-width: 0; max-width: 100%;
  > * { max-width: 100%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 640px) { > * { font-size: 0.5625rem; padding: 0 3px; } }
`;
const TONES = {
  warn: ['#FFFBEB', '#B45309'], bad: ['#FEF2F2', '#B91C1C'], leave: ['#EFF6FF', '#1D4ED8'], muted: ['#F1F5F9', '#475569'],
} as const;
const Tag = styled.span<{ $tone: keyof typeof TONES }>`
  font-size: 0.6875rem; font-weight: 600; padding: 1px 6px; border-radius: 999px; white-space: nowrap;
  background: ${(p) => TONES[p.$tone][0]}; color: ${(p) => TONES[p.$tone][1]};
  @media (max-width: 640px) { font-size: 0.5625rem; padding: 0 4px; }
`;
