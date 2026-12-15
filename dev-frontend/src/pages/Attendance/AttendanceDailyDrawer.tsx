// 한 사람 × 한 달(또는 통계 화면의 기간) 날짜별 근태 — 통계 › 근태·휴가 «날짜별» (2026-12-15 운영 피드백 #477 · 기준은 근무 일정을 따른다 #479)
//
// 고객 요청: 직원 한 명의 한 달을 날짜별로 — 퇴근 시각 · 그날 기준 초과(연장) 시간 · 월 합계.
//   API GET /api/attendance/stats/daily (수식은 월 표와 한 함수 — 합계 = 월 표 «기준 초과»).
//   우측 상세 껍데기는 공용 DetailDrawer, 표는 근태 공용 Table(같은 화면의 월 표와 같은 모양).
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import DetailDrawer from '../../components/Common/DetailDrawer';
import ActionButton from '../../components/Common/ActionButton';
import { apiFetch } from '../../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { shiftMonth, Empty, TableWrap, Table, Th, Td, Muted, Badge, Hint } from './shared';

interface DailyRow {
  work_date: string;
  clock_in: string | null; clock_in_continued: boolean;
  clock_out: string | null; clock_out_next_day: boolean; clock_out_continued: boolean;
  open: boolean;
  break_sec: number; work_sec: number; overtime_sec: number;
  auto_closed: boolean;
  // 그날 기준(#479) — schedule = 근무 일정(휴게 제외) · member = 멤버 «하루 근무시간» · off = 쉬는 날(근무 전부가 기준 초과)
  //   workspace = 설정 «기준 초과 계산» 의 «모두 하루 N시간» (§13)
  basis_kind: 'schedule' | 'member' | 'workspace' | 'off' | string;
  basis_sec: number; deemed_break_sec: number; unpunched_break_sec: number;
  sched_start: string | null; sched_end: string | null;
  basis_backcast?: boolean;      // 근무 일정을 정하기 전 날짜 — 처음 정한 일정을 기준으로(§13 소급)
  early_skipped_sec?: number;    // 일정 시작 전 근무 중 뺀 몫(설정 «제외» 일 때)
}
interface Basis { kind: string; basis_sec: number; deemed_break_sec: number; sched_start: string | null; sched_end: string | null; backcast?: boolean }
interface DailyData {
  daily_work_hours: number;
  settings?: { ot_hours: number | null; flex_break_min: number | null; early: 'count' | 'skip' };
  basis_uniform: Basis | null;
  days: DailyRow[];
  totals: { work_sec: number; break_sec: number; overtime_sec: number; overtime_days: number };
}

interface Props {
  bizId: number;
  userId: number | null;
  name: string;
  month: string;
  /** 통계 화면의 기간(일·주·기간) — 주면 그 기간을 보여 주고, 한 달 전체면 종전처럼 달 넘기기(2026-12-15 §12) */
  range?: { from: string; to: string };
  onClose: () => void;
}

export const AttendanceDailyDrawer: React.FC<Props> = ({ bizId, userId, name, month: initialMonth, range, onClose }) => {
  const { t, i18n } = useTranslation('attendance');
  const [month, setMonth] = useState(initialMonth);
  const [data, setData] = useState<DailyData | null>(null);
  const [failed, setFailed] = useState(false);

  // 기간이 꼭 한 달(1일~말일)이면 달 넘기기, 아니면 그 기간 고정
  const wholeMonth = !range || (range.from.endsWith('-01') && range.from.slice(0, 7) === range.to.slice(0, 7)
    && range.to === new Date(Date.UTC(Number(range.to.slice(0, 4)), Number(range.to.slice(5, 7)), 0)).toISOString().slice(0, 10));
  const rangeFrom = range?.from; const rangeTo = range?.to;
  useEffect(() => { setMonth(initialMonth); }, [initialMonth, userId]);

  const load = useCallback(async () => {
    if (!userId) return;
    const q = wholeMonth ? `month=${month}` : `from=${rangeFrom}&to=${rangeTo}`;
    const r = await apiFetch(`/api/attendance/stats/daily?business_id=${bizId}&user_id=${userId}&${q}`);
    const j = await r.json().catch(() => null);
    if (r.ok && j?.success) { setData(j.data); setFailed(false); } else { setFailed(true); }
  }, [bizId, userId, month, wholeMonth, rangeFrom, rangeTo]);

  useEffect(() => { setData(null); void load(); }, [load]);
  useVisibilityRefresh(load);

  // 출퇴근이 찍히거나 고쳐지면 바로 반영(realtime 16) — 월 표와 같은 신호
  useEffect(() => {
    if (!userId) return undefined;
    const room = `business:${bizId}`;
    joinRoom(room);
    let timer: number | null = null;
    const debounced = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(() => { void load(); }, 250); };
    const offA = onSocket('attendance:updated', debounced);
    window.addEventListener('socket:reconnected', debounced);
    return () => {
      if (timer) window.clearTimeout(timer);
      offA(); leaveRoom(room);
      window.removeEventListener('socket:reconnected', debounced);
    };
  }, [bizId, userId, load]);

  const hm = (sec: number) => {
    const m = Math.round(sec / 60);
    return t('daily.hm', { h: Math.floor(m / 60), m: m % 60 });
  };
  // 합계 = 보이는 날짜별 분의 합 — 초 합계를 따로 반올림하면 손으로 더한 값과 1분씩 어긋난다(실측 13:56 vs 13:55)
  const sumShown = (k: 'work_sec' | 'break_sec' | 'overtime_sec') => (data ? data.days.reduce((s, d) => s + Math.round(d[k] / 60), 0) * 60 : 0);
  const dayLabel = (ymd: string) => {
    const d = new Date(`${ymd}T12:00:00Z`);
    const wd = new Intl.DateTimeFormat(i18n.language === 'en' ? 'en-US' : 'ko-KR', { weekday: 'short', timeZone: 'UTC' }).format(d); // datefmt-exempt: 요일 이름만 — 날짜 형식 설정(ymd/mdy)과 무관
    return `${ymd.slice(5).replace('-', '/')} (${wd})`;
  };

  const hoursOf = (sec: number) => String(Math.round((sec / 3600) * 10) / 10);
  const mixed = !!data && data.days.length > 0 && !data.basis_uniform;
  const basisHint = (dd: DailyData) => {
    const u = dd.basis_uniform;
    if (!u && dd.days.length) return t('daily.basisMixed');
    if (u && u.kind === 'schedule') {
      return t('daily.basisSchedule', {
        hours: hoursOf(u.basis_sec), start: u.sched_start, end: u.sched_end,
        brk: u.deemed_break_sec ? hm(u.deemed_break_sec) : t('daily.breakNone'),
      });
    }
    if (u && u.kind === 'off') return t('daily.basisOff');
    if (u && u.kind === 'workspace') return t('daily.basisWorkspace', { hours: hoursOf(u.basis_sec), brk: u.deemed_break_sec ? hm(u.deemed_break_sec) : t('daily.breakNone') });
    return t('daily.basis', { hours: dd.daily_work_hours, brk: u && u.deemed_break_sec ? hm(u.deemed_break_sec) : t('daily.breakNone') });
  };
  const basisCell = (d: DailyRow) => {
    if (d.basis_kind === 'off') return <Muted>{t('daily.dayOff')}</Muted>;
    if (d.basis_kind === 'schedule' || d.basis_kind === 'member' || d.basis_kind === 'workspace') return t('daily.hoursShort', { h: hoursOf(d.basis_sec) });
    return d.basis_kind;   // 모르는 값은 그대로(status-values 규약)
  };

  return (
    <DetailDrawer open={!!userId} onClose={onClose} ariaLabel={t('daily.title', { name }) as string}>
      <DetailDrawer.Header onClose={onClose}>
        <Title data-testid="attn-daily-title">{t('daily.title', { name })}</Title>
      </DetailDrawer.Header>
      <DetailDrawer.Body>
        {wholeMonth ? (
          <MonthNav>
            <ActionButton tone="secondary" size="sm" aria-label={t('stats.prevMonth') as string} onClick={() => setMonth(shiftMonth(month, -1))}>‹</ActionButton>
            <MonthLabel data-testid="attn-daily-month">{month}</MonthLabel>
            <ActionButton tone="secondary" size="sm" aria-label={t('stats.nextMonth') as string} onClick={() => setMonth(shiftMonth(month, 1))}>›</ActionButton>
          </MonthNav>
        ) : (
          <MonthNav><MonthLabel data-testid="attn-daily-month">{t('report.weekOf', { from: (rangeFrom || '').replace(/-/g, '.'), to: (rangeTo || '').replace(/-/g, '.') })}</MonthLabel></MonthNav>
        )}
        {failed ? <Empty>{t('daily.loadFailed')}</Empty> : data === null ? null : (
          <>
            <Summary data-testid="attn-daily-summary">
              <SumItem><SumLabel>{t('stats.workHours')}</SumLabel><SumValue>{hm(sumShown('work_sec'))}</SumValue></SumItem>
              <SumItem><SumLabel>{t('stats.overtime')}</SumLabel><SumValue data-testid="attn-daily-total-ot">{sumShown('overtime_sec') ? `+${hm(sumShown('overtime_sec'))}` : '–'}</SumValue></SumItem>
              <SumItem><SumLabel>{t('daily.overtimeDays')}</SumLabel><SumValue>{t('daily.days', { count: data.totals.overtime_days })}</SumValue></SumItem>
            </Summary>
            <Hint data-testid="attn-daily-basis">{basisHint(data)}</Hint>
            {data.days.some((d) => d.basis_backcast) && <Hint data-testid="attn-daily-backcast">{t('daily.backcastNote')}</Hint>}
            {data.days.length === 0 ? <Empty>{t('stats.empty')}</Empty> : (
              <TableWrapTop>
                <Table>
                  <thead>
                    <tr>
                      <Th>{t('daily.date')}</Th><Th>{t('daily.in')}</Th><Th>{t('daily.out')}</Th>
                      {mixed && <Th>{t('daily.basisCol')}</Th>}
                      <Th>{t('stats.overtime')}</Th><Th>{t('stats.workHours')}</Th><Th>{t('stats.breakHours')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.days.map((d, i) => (
                      <tr key={`${d.work_date}-${i}`} data-testid="attn-daily-row">
                        <Td>{dayLabel(d.work_date)}{!mixed && d.basis_kind === 'off' && <Muted data-testid="attn-daily-offtag"> {t('daily.dayOff')}</Muted>}</Td>
                        <Td>{d.clock_in_continued ? <Muted>{t('daily.continued')}</Muted> : (d.clock_in || '–')}</Td>
                        <Td>
                          {d.open ? <Muted>{t('daily.working')}</Muted>
                            : d.clock_out_continued ? <Muted>{t('daily.continued')}</Muted>
                              : <>{d.clock_out}{d.clock_out_next_day ? <Muted> {t('daily.nextDay')}</Muted> : null}</>}
                          {d.auto_closed ? <> <Badge $tone="warn" title={`${t('daily.autoLong')} — ${t('stats.autoClosedHint')}`}>{t('daily.auto')}</Badge></> : null}
                        </Td>
                        {mixed && <Td data-testid="attn-daily-basis-cell">{basisCell(d)}</Td>}
                        <Td data-testid="attn-daily-ot">{Math.round(d.overtime_sec / 60) ? <strong>+{hm(d.overtime_sec)}</strong> : '–'}</Td>
                        <Td>
                          {hm(d.work_sec)}
                          {(d.early_skipped_sec || 0) > 0 && <Muted data-testid="attn-daily-early"> {t('daily.earlySkipped', { len: hm(d.early_skipped_sec || 0) })}</Muted>}
                        </Td>
                        <Td>
                          {d.break_sec ? hm(d.break_sec) : '–'}
                          {d.unpunched_break_sec > 0 && ((!d.open && d.overtime_sec > 0) || d.break_sec > 0) && <Muted data-testid="attn-daily-unpunched"> {t('daily.unpunched', { len: hm(d.unpunched_break_sec) })}</Muted>}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <TotalTd>{t('daily.total')}</TotalTd><TotalTd /><TotalTd />{mixed && <TotalTd />}
                      <TotalTd data-testid="attn-daily-foot-ot">{sumShown('overtime_sec') ? `+${hm(sumShown('overtime_sec'))}` : '–'}</TotalTd>
                      <TotalTd>{hm(sumShown('work_sec'))}</TotalTd>
                      <TotalTd>{hm(sumShown('break_sec'))}</TotalTd>
                    </tr>
                  </tfoot>
                </Table>
              </TableWrapTop>
            )}
            <Hint>{t('stats.overtimeHint')}</Hint>
          </>
        )}
      </DetailDrawer.Body>
    </DetailDrawer>
  );
};

const Title = styled.div` font-size: 1rem; font-weight: 700; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; `;
const MonthNav = styled.div` display: flex; align-items: center; gap: 8px; margin-bottom: 12px; `;
const MonthLabel = styled.span` font-size: 0.875rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; `;
const Summary = styled.div` display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; `;
const SumItem = styled.div` border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 12px; background: #fff; min-width: 0; `;
const SumLabel = styled.div` font-size: 0.6875rem; color: #64748B; `;
const SumValue = styled.div` margin-top: 2px; font-size: 0.9375rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; white-space: nowrap; @media (max-width: 640px) { font-size: 0.8125rem; } `;
const TableWrapTop = styled(TableWrap)` margin-top: 12px; @media (max-width: 640px) { th, td { padding-left: 7px; padding-right: 7px; } } `;
const TotalTd = styled(Td)` font-weight: 700; color: #0F172A; background: #F8FAFC; border-bottom: none; `;
