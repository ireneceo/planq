// 근태 월 통계 — 통계 › 근태·휴가 (/stats/attendance)
//
// 2026-12-13 Irene «설정/관리/통계가 뒤엉켜 있는 느낌» → Fable 설계 판정: 설정 › 근태 관리 맨 아래 있던
//   «월 통계» 를 통계로 옮긴다(돌아보는 숫자는 통계, 매일 처리는 관리, 한 번 정하는 것은 설정).
//   숫자·수식은 그대로 — 같은 API(/api/attendance/stats)를 같은 표로 그린다(TeamTab 에서 떼어 옴).
//   볼 수 있는 사람도 그대로(owner/admin) — 서버 isManager 가 막고, 화면은 InsightsPage 가 가른다.
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import PersonName from '../../components/Common/PersonName';
import ActionButton from '../../components/Common/ActionButton';
import { apiFetch } from '../../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { pickableMembers } from '../../utils/pickableMembers';
import { placeStatText } from './PlaceBadge';
import { AttendanceDailyDrawer } from './AttendanceDailyDrawer';
import {
  type StatRow, shiftMonth, Section, SectionTitle, Empty, TableWrap, Table, Th, Td, Muted, Badge, Hint,
} from './shared';

export const AttendanceStatsSection: React.FC<{ bizId: number }> = ({ bizId }) => {
  const { t } = useTranslation('attendance');
  const [statMonth, setStatMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [stats, setStats] = useState<StatRow[] | null>(null);
  const [members, setMembers] = useState<{ user_id: number; name: string }[]>([]);
  const [dailyUser, setDailyUser] = useState<number | null>(null);   // 날짜별 드로어(#477)

  const load = useCallback(async () => {
    const r = await apiFetch(`/api/attendance/stats?business_id=${bizId}&month=${statMonth}`);
    const j = await r.json().catch(() => null);
    if (r.ok && j?.success) setStats(j.data?.members || []);
    else setStats([]);
  }, [bizId, statMonth]);

  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);

  // 누가 출퇴근하거나 휴가가 처리되면 숫자가 바뀐다 — 새로고침 없이(realtime 16)
  useEffect(() => {
    const room = `business:${bizId}`;
    joinRoom(room);
    let timer: number | null = null;
    const debounced = () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(() => { void load(); }, 250); };
    const offA = onSocket('attendance:updated', debounced);
    const offL = onSocket('leave:updated', debounced);
    const offS = onSocket('attendance:schedule', debounced);
    const offE = onSocket('attendance:exception', debounced);
    window.addEventListener('socket:reconnected', debounced);
    return () => {
      if (timer) window.clearTimeout(timer);
      offA(); offL(); offS(); offE(); leaveRoom(room);
      window.removeEventListener('socket:reconnected', debounced);
    };
  }, [bizId, load]);

  useEffect(() => {
    (async () => {
      const r = await apiFetch(`/api/businesses/${bizId}/members`);
      const j = await r.json().catch(() => null);
      if (r.ok && j?.success && Array.isArray(j.data)) {
        setMembers(pickableMembers(j.data).map((m) => ({ user_id: m.user_id, name: m.name })));
      }
    })();
  }, [bizId]);

  const nameOf = (uid: number) => members.find((m) => m.user_id === uid)?.name || `#${uid}`;
  const rows = stats || [];
  const showPlaceStats = rows.some((r) => r.office_days !== null && r.office_days !== undefined);
  const showPunctStats = rows.some((r) => r.late_count !== null && r.late_count !== undefined);

  return (
    <Section data-testid="attn-stats-section">
      <SectionTitle>{t('stats.title')}</SectionTitle>
      <MonthNav>
        <ActionButton tone="secondary" size="sm" aria-label={t('stats.prevMonth') as string} onClick={() => setStatMonth(shiftMonth(statMonth, -1))}>‹</ActionButton>
        <MonthLabel data-testid="attn-stats-month">{statMonth}</MonthLabel>
        <ActionButton tone="secondary" size="sm" aria-label={t('stats.nextMonth') as string} onClick={() => setStatMonth(shiftMonth(statMonth, 1))}>›</ActionButton>
      </MonthNav>
      <Hint>{t('stats.overtimeHint')}</Hint>
      {stats === null ? null : rows.length === 0 ? <Empty>{t('stats.empty')}</Empty> : (
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>{t('team.member')}</Th><Th>{t('stats.workDays')}</Th><Th>{t('stats.workHours')}</Th>
                <Th>{t('stats.breakHours')}</Th><Th>{t('stats.overtime')}</Th>
                <Th>{t('stats.avgIn')}</Th><Th>{t('stats.avgOut')}</Th>
                <Th>{t('stats.leaveUsed')}</Th><Th title={t('stats.autoClosedHint') as string}>{t('stats.autoClosed')}</Th>
                {showPlaceStats && <Th title={t('office.estimate') as string}>{t('office.statTitle')}</Th>}
                {showPunctStats && (<>
                  <Th>{t('stats.lateCount')}</Th><Th>{t('stats.earlyCount')}</Th><Th>{t('stats.noShowCount')}</Th><Th>{t('stats.excusedCount')}</Th>
                </>)}
                <Th>{t('daily.column')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.user_id} data-testid="attn-stats-row">
                  <Td><PersonName userId={r.user_id} bizId={bizId} name={nameOf(r.user_id)} /></Td>
                  <Td>{r.work_days}</Td>
                  <Td><strong>{r.work_hours}h</strong></Td>
                  <Td>{r.break_hours}h</Td>
                  <Td>{r.overtime_hours ? `+${r.overtime_hours}h` : '–'}</Td>
                  <Td>{r.avg_clock_in || '–'}</Td>
                  <Td>{r.avg_clock_out || '–'}</Td>
                  <Td>{r.leave_used_paid}{r.leave_used_unpaid ? ` (+${r.leave_used_unpaid})` : ''}</Td>
                  <Td>{r.auto_closed_count ? <Badge $tone="warn">{r.auto_closed_count}</Badge> : '–'}</Td>
                  {showPlaceStats && <Td data-testid="stat-place">{placeStatText(r, t)}</Td>}
                  {showPunctStats && (r.late_count === null || r.late_count === undefined ? (
                    <><Td><Muted>{t('punct.flexShort')}</Muted></Td><Td>–</Td><Td>–</Td><Td>–</Td></>
                  ) : (<>
                    <Td data-testid="stat-late">{r.late_count ? t('punct.countMin', { count: r.late_count, min: r.late_minutes }) : '–'}</Td>
                    <Td>{r.early_count ? t('punct.countMin', { count: r.early_count, min: r.early_minutes }) : '–'}</Td>
                    <Td>{r.no_show_count || '–'}</Td>
                    <Td>{r.excused_count || '–'}</Td>
                  </>))}
                  <Td>
                    <ActionButton tone="secondary" size="sm" data-testid="attn-stats-daily-open" onClick={() => setDailyUser(r.user_id)}>{t('daily.open')}</ActionButton>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      )}
      <AttendanceDailyDrawer bizId={bizId} userId={dailyUser} name={dailyUser ? nameOf(dailyUser) : ''} month={statMonth} onClose={() => setDailyUser(null)} />
    </Section>
  );
};

const MonthNav = styled.div` display: flex; align-items: center; gap: 8px; margin-bottom: 8px; `;
const MonthLabel = styled.span` font-size: 0.875rem; font-weight: 700; color: #0F172A; font-variant-numeric: tabular-nums; `;
