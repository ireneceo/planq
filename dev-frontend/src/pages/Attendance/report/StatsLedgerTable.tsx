// 근태 통계 › 기록부 — 하루×사람 한 줄(50씩). 읽기 전용: 정정·승인은 근태 관리 화면(링크만). 행을 누르면 그 사람 날짜별 드로어.
//   뱃지는 기존 것 재사용(PunctBadges · PlaceBadge · 자동마감) — 모양·문구가 근태 화면과 갈라지지 않게.
import React from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import ActionButton from '../../../components/Common/ActionButton';
import { useIsNarrow } from '../../../hooks/useMediaQuery';
import { isEnterAction } from '../../../utils/imeKey';
import { PunctBadges } from '../PunctBadge';
import { PlaceBadge } from '../PlaceBadge';
import { Muted, Badge } from '../shared';
import type { Fact, Totals, Dept } from './useAttendanceReport';
import { hm, dateLabel, leaveText } from './reportFormat';
import { Wrap, Table, Th, Td, Tf, CardList, MCard, MHead, MNums, MNum } from './StatsSummaryTable';

interface Props {
  rows: Fact[];
  totals: Totals;
  total: number;
  page: number;
  limit: number;
  departments: Dept[];
  onPage: (p: number) => void;
  onOpen: (userId: number, name: string) => void;
}

export const StatsLedgerTable: React.FC<Props> = ({ rows, totals, total, page, limit, departments, onPage, onOpen }) => {
  const { t, i18n } = useTranslation('attendance');
  const narrow = useIsNarrow(768);
  const pages = Math.max(1, Math.ceil(total / limit));
  const en = i18n.language === 'en';
  const deptName = (id: number | null) => {
    const d = departments.find((x) => x.id === id);
    return d ? (en && d.name_en) || d.name : '–';
  };
  const showDept = departments.length > 0;

  const inCell = (f: Fact) => (!f.has_record ? '–' : f.clock_in_continued ? <Muted>{t('daily.continued')}</Muted> : f.clock_in || '–');
  const outCell = (f: Fact) => (!f.has_record ? '–' : f.open ? <Muted>{t('daily.working')}</Muted>
    : f.clock_out_continued ? <Muted>{t('daily.continued')}</Muted>
      : <>{f.clock_out}{f.clock_out_next_day ? <Muted> {t('daily.nextDay')}</Muted> : null}</>);
  const basisCell = (f: Fact) => (f.basis_kind === 'off' ? <Muted>{t('daily.dayOff')}</Muted>
    : f.basis_kind === 'schedule' || f.basis_kind === 'member' || f.basis_kind === 'workspace' ? t('daily.hoursShort', { h: Math.round((f.basis_sec / 3600) * 10) / 10 }) : f.basis_kind);
  const badges = (f: Fact) => (
    <Badges>
      <PunctBadges punct={f.punct} />
      {f.leave_units.length > 0 && <Badge $tone="info">{leaveText(f.leave_units, t)}</Badge>}
      {f.auto_closed && <Badge $tone="warn" title={t('stats.autoClosedHint') as string}>{t('daily.auto')}</Badge>}
      {f.place && <PlaceBadge day={f as never} />}
      {f.basis_kind === 'off' && f.work_sec > 0 && <Badge $tone="info">{t('report.status.off_work')}</Badge>}
    </Badges>
  );

  const pager = pages > 1 && (
    <Pager data-testid="attn-ledger-pager">
      <ActionButton tone="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('report.prev') as string}>‹</ActionButton>
      <span>{t('report.pageOf', { page, pages })}</span>
      <ActionButton tone="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('report.next') as string}>›</ActionButton>
    </Pager>
  );

  if (narrow) {
    return (
      <>
        <CardList data-testid="attn-ledger-cards">
          {rows.map((f) => (
            <MCard key={`${f.user_id}-${f.work_date}`} data-testid="attn-ledger-row" $click role="button" tabIndex={0} onClick={() => onOpen(f.user_id, f.name)}>
              <MHead><strong>{dateLabel(f.work_date, i18n.language)}</strong> · {f.name}{f.removed && <Muted> {t('report.removed')}</Muted>}</MHead>
              <MNums>
                <MNum><span>{t('daily.in')} – {t('daily.out')}</span><b>{inCell(f)} – {outCell(f)}</b></MNum>
                <MNum><span>{t('stats.workHours')}</span><b>{f.has_record ? hm(f.work_sec, t) : '–'}</b></MNum>
                <MNum><span>{t('stats.overtime')}</span><b>{Math.round(f.overtime_sec / 60) ? `+${hm(f.overtime_sec, t)}` : '–'}</b></MNum>
              </MNums>
              {badges(f)}
            </MCard>
          ))}
        </CardList>
        {pager}
      </>
    );
  }

  return (
    <>
      <Wrap>
        <Table>
          <thead>
            <tr>
              <Th $sticky>{t('report.col.date')}</Th><Th>{t('report.col.name')}</Th>{showDept && <Th>{t('report.col.dept')}</Th>}
              <Th>{t('daily.in')}</Th><Th>{t('daily.out')}</Th><Th>{t('stats.workHours')}</Th><Th>{t('stats.breakHours')}</Th>
              <Th>{t('report.col.basis')}</Th><Th>{t('stats.overtime')}</Th><Th>{t('report.col.status')}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <Row key={`${f.user_id}-${f.work_date}`} data-testid="attn-ledger-row" tabIndex={0}
                onClick={() => onOpen(f.user_id, f.name)} onKeyDown={(e) => { if (isEnterAction(e)) onOpen(f.user_id, f.name); }}>
                <Td $sticky>{dateLabel(f.work_date, i18n.language)}</Td>
                <Td>{f.name}{f.removed && <Muted> {t('report.removed')}</Muted>}</Td>
                {showDept && <Td>{deptName(f.department_id)}</Td>}
                <Td>{inCell(f)}</Td>
                <Td>{outCell(f)}</Td>
                <Td>{f.has_record ? hm(f.work_sec, t) : '–'}</Td>
                <Td>
                  {f.break_sec ? hm(f.break_sec, t) : '–'}
                  {f.unpunched_break_sec > 0 && <Muted> {t('daily.unpunched', { len: hm(f.unpunched_break_sec, t) })}</Muted>}
                </Td>
                <Td>{basisCell(f)}</Td>
                <Td>{Math.round(f.overtime_sec / 60) ? <strong>+{hm(f.overtime_sec, t)}</strong> : '–'}</Td>
                <Td>{badges(f)}</Td>
              </Row>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid="attn-report-total-row">
              <Tf $sticky>{t('report.total')}</Tf><Tf>{t('report.records', { count: total })}</Tf>{showDept && <Tf />}
              <Tf /><Tf /><Tf>{hm(totals.work_sec, t)}</Tf><Tf>{hm(totals.break_sec, t)}</Tf><Tf />
              <Tf>{totals.overtime_sec ? `+${hm(totals.overtime_sec, t)}` : '–'}</Tf><Tf />
            </tr>
          </tfoot>
        </Table>
      </Wrap>
      {pager}
    </>
  );
};

const Row = styled.tr` cursor: pointer; &:hover td { background: #F8FAFC; } &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; } `;
const Badges = styled.div` display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 4px; &:empty { display: none; } `;
const Pager = styled.div` display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 10px; font-size: 0.8125rem; color: #475569; font-variant-numeric: tabular-nums; `;
