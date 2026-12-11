// 설정 > 근태 관리 (#208) — **워크스페이스 관리자 영역**
//
// 왜 근태 페이지에서 떼어냈나: 한 화면에 "내 출퇴근"(개인)과 "남의 근태 승인·통계"(관리)를
//   탭으로 묶어 뒀더니 둘 다 어정쩡해졌다. 보는 사람도 권한도 다르다
//   (운영: "내 기록·휴가는 개인영역이잖아. 팀관리는 설정에서 관리자 영역 아니야?").
//   여기는 멤버·권한·청구와 같은 줄 — 관리자가 관리하러 오는 곳이다.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import AttendanceModuleSwitch from '../../components/Settings/AttendanceModuleSwitch';   // 맨 위 켜기/끄기
import { attendanceOn } from '../../utils/workspaceModules';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { ATTENDANCE_REFRESH_EVENT, type AttendanceDay } from '../../hooks/useAttendance';
import { TeamTab } from '../Attendance/TeamTab';
import HolidaySettingsSection from './HolidaySettingsSection';   // #424 휴일·근무일
import LeaveTypeSettingsSection from './LeaveTypeSettingsSection';   // 휴가 종류 — 맨 위(docs/LEAVE_TYPES_DESIGN.md §6.1)
import { AdminFixDrawer } from '../Attendance/AdminFixDrawer';
import AttendanceFixSection from './AttendanceFixSection';
import OfficeNetworkSection from './OfficeNetworkSection';   // 사무실 네트워크 확인 — docs/ATTENDANCE_OFFICE_NETWORK_DESIGN.md §4
import AttendanceScheduleSection from './AttendanceScheduleSection';   // 근무 일정(유연/고정) — docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §5.1
import type { Punct } from '../../hooks/useAttendance';   // 확인할 정정 · 본인 수정 승인 설정 (docs/ATTENDANCE_CHECKIN_PROMPT_DESIGN.md §6.4)
import type { LeaveRequestRow, PresenceRow, StatRow } from '../Attendance/shared';
import { pickableMembers } from '../../utils/pickableMembers';

interface Props { businessId: number }

export default function AttendanceAdminSettings({ businessId }: Props) {
  const { t } = useTranslation('attendance');
  const { user } = useAuth();
  const moduleOn = attendanceOn(user?.modules);   // 꺼져 있으면 스위치 + 휴일만(근태·휴가 API 는 404)
  const year = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);

  const [presence, setPresence] = useState<PresenceRow[]>([]);
  const [teamDays, setTeamDays] = useState<AttendanceDay[]>([]);
  // 그 날 판정 중 근태 행이 없는 미출근(행 없음) — /team 에는 없다
  const [teamNoShows, setTeamNoShows] = useState<{ user_id: number; work_date: string; punct: Punct }[]>([]);
  const [allRequests, setAllRequests] = useState<LeaveRequestRow[]>([]);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [members, setMembers] = useState<{ user_id: number; name: string }[]>([]);
  const [teamDate, setTeamDate] = useState(today);
  // 알림 링크(`?date=YYYY-MM-DD`) — 그날의 팀 근태로 바로 연다. 초기값으로만 읽으면 keep-alive 탭에서
  //   두 번째 알림부터 안 걸리므로 파라미터가 바뀔 때마다 따라간다.
  const [params] = useSearchParams();
  const dateParam = params.get('date');
  useEffect(() => { if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) setTeamDate(dateParam); }, [dateParam]);
  // 휴가 알림 링크(`?leave=<id>`) — `services/leaveTransition.js` 가 만든다.
  //   ★ 2026-09-23 이전엔 **이 값을 읽는 코드가 어디에도 없었다.** 알림을 눌러도 설정 화면만 뜨고
  //     그 신청이 어디 있는지 알 수 없어 «알림은 오는데 화면이 안 떠» 로 신고됐다(#424).
  //     만든 링크는 반드시 읽는 곳이 있어야 한다(memory feedback_produced_link_no_consumer).
  const leaveParam = Number(params.get('leave')) || null;
  const [statMonth, setStatMonth] = useState(() => today.slice(0, 7));
  const [fixTarget, setFixTarget] = useState<AttendanceDay | null>(null);

  const load = useCallback(async () => {
    if (!moduleOn) return;
    const get = async (url: string) => {
      const r = await apiFetch(url);
      if (!r.ok) return null;                    // apiFetch 는 throw 하지 않는다
      const j = await r.json().catch(() => null);
      return j?.success ? j.data : null;
    };
    const [pres, all, team, st, pu] = await Promise.all([
      get(`/api/attendance/presence?business_id=${businessId}`),
      get(`/api/leave/requests?business_id=${businessId}&scope=all&limit=200`),
      get(`/api/attendance/team?business_id=${businessId}&date=${teamDate}`),
      get(`/api/attendance/stats?business_id=${businessId}&month=${statMonth}`),
      get(`/api/attendance/punctuality?business_id=${businessId}&from=${teamDate}&to=${teamDate}`),
    ]);
    if (pu) setTeamNoShows((pu.items || []).filter((x: { day_id: number | null }) => !x.day_id));
    if (pres) setPresence(pres);
    if (all) setAllRequests(all);
    if (team) setTeamDays(team);
    if (st) setStats(st.members || []);
  }, [businessId, teamDate, statMonth, moduleOn]);

  useEffect(() => { void load(); }, [load]);
  useVisibilityRefresh(load);

  // 다른 사람이 출근하거나 휴가를 신청하면 새로고침 없이 반영된다(CLAUDE.md §16).
  useEffect(() => {
    const room = `business:${businessId}`;
    joinRoom(room);
    let timer: number | null = null;
    const debounced = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => { void load(); }, 250);
    };
    const offA = onSocket('attendance:updated', debounced);
    const offL = onSocket('leave:updated', debounced);
    // 근무 일정 변경 · 사유/인정 — 판정이 바뀐다(신호만, 값은 다시 읽는다 · docs/ATTENDANCE_FIXED_SCHEDULE_DESIGN.md §6)
    const offS = onSocket('attendance:schedule', debounced);
    const offE = onSocket('attendance:exception', debounced);
    window.addEventListener(ATTENDANCE_REFRESH_EVENT, debounced);
    return () => {
      if (timer) window.clearTimeout(timer);
      offA(); offL(); offS(); offE(); leaveRoom(room);
      window.removeEventListener(ATTENDANCE_REFRESH_EVENT, debounced);
    };
  }, [businessId, load]);

  useEffect(() => {
    (async () => {
      const r = await apiFetch(`/api/businesses/${businessId}/members`);
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      if (!j?.success) return;
      if (!Array.isArray(j.data)) return;
      // 2026-11-12 — 초대 대기(«#null»)·Cue 제외 → utils/pickableMembers
      setMembers(pickableMembers(j.data).map((m) => ({ user_id: m.user_id, name: m.name })));
    })();
  }, [businessId]);

  const nameOf = useCallback(
    (uid: number) => members.find((m) => m.user_id === uid)?.name || `#${uid}`,
    [members],
  );

  const decide = async (id: number, action: 'approve' | 'reject' | 'cancel') => {
    const r = await apiFetch(`/api/leave/requests/${id}/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
    });
    if (r.ok) await load();
  };

  return (
    <Wrap>
      <AttendanceModuleSwitch businessId={businessId} />
      {/* 휴일·근무일은 캘린더·가용시간이 같이 써서 근태를 꺼도 남는다(서버 business_holidays 도 막지 않는다) */}
      {!moduleOn && <HolidaySettingsSection businessId={businessId} />}
      {moduleOn && (<>
      <Desc>{t('admin.desc') as string}</Desc>
      <AttendanceScheduleSection businessId={businessId} members={members} />
      <OfficeNetworkSection businessId={businessId} />
      <AttendanceFixSection businessId={businessId} />
      <LeaveTypeSettingsSection businessId={businessId} />
      <HolidaySettingsSection businessId={businessId} />
      <TeamTab
        presence={presence} teamDays={teamDays} teamNoShows={teamNoShows} allRequests={allRequests}
        nameOf={nameOf} members={members} bizId={businessId} year={year}
        teamDate={teamDate} setTeamDate={setTeamDate}
        stats={stats} statMonth={statMonth} setStatMonth={setStatMonth}
        onFix={setFixTarget}
        onDecide={decide} onReload={load}
        highlightLeaveId={leaveParam}
      />
      <AdminFixDrawer
        day={fixTarget} onClose={() => setFixTarget(null)}
        nameOf={nameOf} onDone={load}
      />
      </>)}
    </Wrap>
  );
}

const Wrap = styled.div` display: flex; flex-direction: column; `;
const Desc = styled.p`
  margin: 0 0 16px; font-size: 0.8125rem; color: #64748B; line-height: 1.5;
`;
