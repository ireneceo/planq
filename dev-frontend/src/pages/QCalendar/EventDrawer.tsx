import React, { useEffect, useRef, useState } from 'react';
import PersonName from '../../components/Common/PersonName';
import { toWall, wallStringsToIso, tzFriendlyName, formatRangeIn } from './calTz';
import { allDayDates, allDayIsoRange, localDateOf } from '../../utils/allDayDate';
import ChangeNotifyDialog, { type NotifyChoice, type MailedClient } from './ChangeNotifyDialog';
import CancelMailNote, { type CancelMailChoice } from './CancelMailNote';
import { useClientInviteAsk } from './ClientInviteAsk';
import TzLines from './TzLines';
import TaskLinkPicker from '../../components/Common/TaskLinkPicker';
// 연결 입력 문구는 한 곳에서 온다 (화면마다 적으면 갈라진다)
import { CONNECT_PROMPT } from '../../components/Common/connectPrompts';
// 「미팅 정리」 메뉴는 Q note·Q sale 과 **같은 한 벌**이다 — 여기서 다시 그리지 않는다
import { NewNoteMenu, NewSessionWrap, openQNoteWithKind } from '../../components/QNote/newNoteMenu';
import { usePopoverAnchor } from '../../components/Common/popoverAnchor';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LocationWithCopy from './LocationWithCopy';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import type { CalendarEvent } from './types';
import VisibilityField, { serializeVisibility, parseVisibility, type VisibilityValue } from '../../components/Common/VisibilityField';
import { getEventColors } from './categoryColors';
import CategoryPicker from './CategoryPicker';
import { categoryLabel } from './calendarCategories';
import { toDateKey, formatTime } from './dateUtils';
import DetailDrawer from '../../components/Common/DetailDrawer';
import ShareModal from '../../components/Common/ShareModal';
import AutoSaveField from '../../components/Common/AutoSaveField';
import PlanQSelect from '../../components/Common/PlanQSelect';
import CalendarPicker from '../../components/Common/CalendarPicker';
import RecurrencePicker from '../../components/Common/RecurrencePicker';
import { ProvenanceBadge } from '../../components/Common/SourceHint';
import EventMaterials from './EventMaterials';
import BookingActions from './BookingActions';
import { formatRRuleLabel } from '../../utils/recurrence';
import { isEnterAction } from '../../utils/imeKey';
import LocationAutocomplete from './LocationAutocomplete';
import { reminderOptions, reminderLabel, REMINDER_NONE } from './reminderOptions';
import { formatDay, formatClock, formatDayTime } from '../../utils/dateFormat';

// 30분 스텝 시간 옵션 — NewEventModal 과 동일 패턴
const TIME_OPTIONS = (() => {
  const arr: Array<{ value: string; label: string }> = [];
  for (let h = 0; h < 24; h += 1) {
    for (const m of [0, 30]) {
      const hh = String(h).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      arr.push({ value: `${hh}:${mm}`, label: `${hh}:${mm}` });
    }
  }
  return arr;
})();

interface ProjectOption {
  id: number;
  name: string;
  color?: string | null;
}

interface MemberOption { user_id: number; name: string; role?: string }
interface ClientOption { id: number; display_name?: string | null; company_name?: string | null; biz_name?: string | null; }

interface Props {
  event: CalendarEvent | null;
  // N+63 P2a 후속 — 사용자가 클릭한 instance 의 date (YYYY-MM-DD). master 의 경우 modal single 선택 시 정확한 회차 식별.
  // 없으면 master.start_at 의 date (첫 회차 fallback).
  instanceDate?: string | null;
  projects?: ProjectOption[];
  members?: MemberOption[];
  clients?: ClientOption[];
  myUserId?: number | null;
  myBusinessRole?: string | null;
  onClose: () => void;
  // N+63 P2a — options 로 scope/recurrence_id 전달. 정기 master 시 modal 거치고 parent 가 services 호출
  onUpdate: (patch: Partial<CalendarEvent>, options?: { scope?: 'single' | 'future' | 'all'; recurrence_id?: string }) => Promise<void> | void;
  onDelete: (options?: { scope?: 'single' | 'future' | 'all'; recurrence_id?: string; notify?: CancelMailChoice }) => void;
  onCreateMeetingRoom?: () => Promise<void>;
  // 사이클 N+13: Daily.co → Google Meet 교체. 워크스페이스 Google Calendar 의 **쓰기 권한** 여부.
  //   #242 — 옛 이름 `gcalConnected` 는 "토큰 존재" 로도 읽혀 권한 없는 연결에서 Meet UI 가 노출됐다.
  //   이 값이 게이트하는 것은 전부 쓰기 동작(회의 생성·재발급·팀 동기화 토글)이라 이름을 맞춘다.
  //   ★ Meet 이 개인 연동 우선이 되면서 이 값은 **개인 연동까지 포함**하는 Meet 축이 됐다.
  //     팀 캘린더 동기화 토글과 "구글 캘린더로 보내기" 는 워크스페이스 전용이라 아래 값을 써야 한다.
  gcalCanWrite?: boolean;
  // 팀 축 — 워크스페이스 Google Calendar 쓰기 권한. 팀 동기화·push-to-gcal 전용.
  workspaceCanWrite?: boolean;
  // 개인 Google Calendar 가 연결 + 쓰기 권한까지 있는가 (NewEventModal 과 같은 기준)
  personalCalWritable?: boolean;
  /** 서버가 이미 바꾼 값을 화면에만 반영한다(PUT 없음) — 상담 예약 처리처럼 전용 라우트가 저장한 경우. */
  onLocalPatch?: (patch: Partial<CalendarEvent>) => void;
  /** 연결된 업무 열기 — 캘린더 위에 업무 상세를 띄운다(캘린더 업무 항목과 같은 길) */
  onOpenTask?: (taskId: number) => void;
}

// 시간 + 날짜 → ISO 변환 — 시각은 **워크스페이스 시간대**의 시각이다(NewEventModal 의 mkISO 와 같은 규칙, calTz.ts).
//   종일은 **날짜**다 — UTC 자정 부호화(utils/allDayDate). 기기 자정으로 저장하면 다른 시간대에서 하루 밀렸다.
const mkISO = (dateStr: string, timeStr: string, allDay: boolean, isEnd: boolean, tz: string): string => {
  if (allDay) {
    const r = allDayIsoRange(dateStr, dateStr);
    return isEnd ? r.end_at : r.start_at;
  }
  return wallStringsToIso(dateStr, timeStr, tz);
};

// 편집칸이 읽는 시각 — 시간 일정은 워크스페이스 벽시계, 종일은 그 날짜의 로컬 자정(끝은 23:59:59)
function wallOf(ev: { all_day?: boolean; start_at: string; end_at: string }, key: 'start_at' | 'end_at', tz: string): Date {
  if (ev.all_day) {
    const { date, last } = allDayDates(ev);
    const ds = key === 'start_at' ? date : last;
    if (ds) return localDateOf(ds, key === 'end_at');
  }
  return toWall(ev[key], tz);
}

// 회차 식별자 = **UTC 날짜**(서버 rrule 전개가 inst.toISOString().slice(0,10) 로 만든다). 화면에서 고른 회차는
//   instanceDate 로 오고, 그게 없을 때(?event= 링크로 열었을 때)만 이 값을 쓴다 — 기기 로컬 날짜로 만들면
//   한국 아침 일정(UTC 전날)의 «이 회차만» 이 다른 날을 가리켰다(Fable 행 29 관찰).
const occurrenceKeyOf = (iso: string) => new Date(iso).toISOString().slice(0, 10);

const EventDrawer: React.FC<Props> = ({
  event, instanceDate, projects = [], members = [], clients = [], myUserId, myBusinessRole,
  onClose, onUpdate, onDelete, onCreateMeetingRoom, gcalCanWrite, workspaceCanWrite, personalCalWritable, onLocalPatch, onOpenTask,
}) => {
  const { t, i18n } = useTranslation('qcalendar');
  const { t: tc } = useTranslation('common');   // 연결 문구 정본
  // 「미팅 정리」 드롭다운 — 좌표·바깥클릭·Esc·포커스는 공용 앵커 한 벌
  const noteAnchor = usePopoverAnchor();
  const { user } = useAuth();
  // 운영 #41 — 워크스페이스 tz 기본 + 개인 tz 보조표시
  const wsTz = user?.workspace_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const personalTz = user?.timezone || null;
  // formatRRuleLabel 은 qtask 네임스페이스의 recur.* 키를 사용
  const { t: tQtask } = useTranslation('qtask');
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [reissuingMeeting, setReissuingMeeting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const dateTriggerRef = useRef<HTMLButtonElement>(null);
  // N+63 P2a — 정기 master 시간 변경 modal (single/future/all 분기)
  const [scopeModalOpen, setScopeModalOpen] = useState(false);
  const [pendingPatch, setPendingPatch] = useState<Partial<CalendarEvent> | null>(null);
  // 편집 권한: 작성자 또는 owner·admin (백엔드 PUT 라우트 calendarPermission.canEditEvent 와 일치)
  // 편집 권한: 작성자 또는 owner (백엔드 PUT 라우트와 일치)
  const canEdit = !!event && (event.created_by === myUserId || (myBusinessRole === 'owner' || myBusinessRole === 'admin'));   // 서버 calendarPermission.canEditEvent 와 같은 술어(admin 포함)
  // ★ 상담 예약(창구 P2)은 시간·참석자·반복·공개범위를 여기서 못 바꾼다 — 고객이 받은 확정 메일·.ics 와
  //   조용히 달라진다. 시간은 BookingActions 의 «다른 시간 제안», 끝내기는 «취소» 로(서버도 409 로 막는다).
  //   살아 있는 예약은 삭제도 막는다 — 지우면 고객은 아무 연락도 못 받는다.
  const canEditSchedule = canEdit && !event?.booking_status;
  const bookingLive = !!event?.booking_status && ['requested', 'proposed', 'confirmed'].includes(event.booking_status)
    && new Date(event.end_at).getTime() > Date.now();
  // 저장된 알림 설정(분). 목록·읽기 표시가 **같은 값**을 보게 한 곳에서 꺼낸다.
  const curReminder = (event as (CalendarEvent & { reminder_minutes?: number | null }) | null)?.reminder_minutes ?? null;

  // local controlled state — props 변경 시 sync. 자동저장 도중 server 응답 덮어쓰기로 인한
  // 입력 깜빡임 방지를 위해 event.id 가 바뀔 때 + 핵심 필드 명시적 변경 시에만 reset.
  const [title, setTitle] = useState(event?.title || '');
  const [description, setDescription] = useState(event?.description || '');
  const [location, setLocation] = useState(event?.location || '');
  const [placeListOpen, setPlaceListOpen] = useState(false);   // 장소 후보가 열린 동안 자동저장 보류(반쪽 입력 저장·알림 방지)
  const [startDate, setStartDate] = useState<string>(() => event ? toDateKey(wallOf(event, 'start_at', wsTz)) : '');
  const [endDate, setEndDate] = useState<string>(() => event ? toDateKey(wallOf(event, 'end_at', wsTz)) : '');
  const [startTime, setStartTime] = useState<string>(() => event ? formatTime(wallOf(event, 'start_at', wsTz)) : '00:00');
  const [endTime, setEndTime] = useState<string>(() => event ? formatTime(wallOf(event, 'end_at', wsTz)) : '23:30');

  useEffect(() => {
    if (!event) return;
    setTitle(event.title);
    setDescription(event.description || '');
    setLocation(event.location || '');
    setStartDate(toDateKey(wallOf(event, 'start_at', wsTz)));
    setEndDate(toDateKey(wallOf(event, 'end_at', wsTz)));
    setStartTime(formatTime(wallOf(event, 'start_at', wsTz)));
    setEndTime(formatTime(wallOf(event, 'end_at', wsTz)));
  }, [event?.id, event?.start_at, event?.end_at, event?.title, event?.description, event?.location]);

  const handleCreateRoom = async () => {
    if (!onCreateMeetingRoom) return;
    setCreatingRoom(true);
    try { await onCreateMeetingRoom(); } finally { setCreatingRoom(false); }
  };

  // P1 — Meet 링크 재발급. POST /:id/meeting 다시 호출 (rrule 정합은 백엔드 fix 가 처리).
  // 옛 링크 만료 / 정기 회의 다음 회차 "회의 없음" 회귀 사용자 self-fix 경로.
  const handleReissueMeeting = async () => {
    if (!onCreateMeetingRoom) return;
    setReissuingMeeting(true);
    try { await onCreateMeetingRoom(); } finally { setReissuingMeeting(false); }
  };

  // 팀 일정이 **어느 구글 캘린더에** 올라가 있나 — 상세 한 줄(docs/TEAM_CALENDAR_PICK_DESIGN.md §3-3).
  //   목록 응답엔 링크가 없어 상세 GET 이 주는 gcal_team_calendar 를 한 번 읽는다(팀 연결이 쓰기 가능할 때만).
  const [teamCal, setTeamCal] = useState<{ is_default: boolean; summary: string | null; is_previous: boolean } | null>(null);
  const evId = event?.id ?? null;
  const evBiz = event?.business_id ?? null;
  useEffect(() => {
    setTeamCal(null);
    if (!evId || !evBiz || !workspaceCanWrite) return;
    let alive = true;
    apiFetch(`/api/calendar/by-business/${evBiz}/${evId}`)
      .then((r) => r.json().catch(() => null))
      .then((j) => { if (alive && j?.success) setTeamCal(j.data?.gcal_team_calendar || null); })
      .catch(() => { /* 표시용 보조 정보 */ });
    return () => { alive = false; };
  }, [evId, evBiz, workspaceCanWrite]);

  // #126 — "구글 캘린더로 보내기" (backfill). push 기능 이전에 만든 일정(gcal_event_id NULL)을 명시적 push.
  const [pushingGcal, setPushingGcal] = useState(false);
  const [gcalPushErr, setGcalPushErr] = useState<string | null>(null);
  const handlePushToGcal = async () => {
    if (!event || !user?.business_id) return;
    setPushingGcal(true); setGcalPushErr(null);
    try {
      const res = await apiFetch(`/api/calendar/by-business/${user.business_id}/${event.id}/push-to-gcal`, { method: 'POST' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGcalPushErr(j?.code === 'gcal_not_connected'
          ? t('drawer.gcalNotConnected', '워크스페이스 Google Calendar 연동이 필요합니다. 설정 > 파일·외부 연동에서 연결하세요.')
          : t('drawer.gcalPushFailed', '구글 캘린더로 보내지 못했습니다.'));
        return;
      }
      // 성공 — gcal_event_id 반영 (부모 갱신)
      if (j?.data?.gcal_event_id) await onUpdate({ gcal_event_id: j.data.gcal_event_id } as Partial<CalendarEvent>);
    } catch {
      setGcalPushErr(t('drawer.gcalPushFailed', '구글 캘린더로 보내지 못했습니다.'));
    } finally { setPushingGcal(false); }
  };

  if (!event) return null;
  const c = getEventColors(event);
  const start = new Date(event.start_at);
  const end = new Date(event.end_at);

  // #135 — 링크만 복사하면 붙여넣은 쪽에서 무슨 회의인지 알 수 없다. 제목 · 일시 · 링크를 함께 복사.
  const copyMeetingLink = async () => {
    if (!event.meeting_url) return;
    const locale = i18n.language === 'en' ? 'en-US' : 'ko-KR';
    // 시각은 화면과 같은 기준(워크스페이스 시간대)으로 찍고 그 시간대 이름을 붙인다 — 2026-10-15 Irene:
    //   tz 를 안 넘겨 기기 시간대(쿠알라룸푸르)로 찍히던 것. 받는 사람은 어느 기준인지 알 수 없었다.
    //   개인 시간대가 다르면 «내 시간» 줄을 화면(TzLines)과 같은 문구로 덧붙인다.
    let lines: string[];
    if (event.all_day) {
      lines = [formatDay(wallOf(event, 'start_at', wsTz), { locale, weekday: true, year: 'always' })];
    } else {
      const dayOf = (x: Date) => formatDay(x, { tz: wsTz, locale, weekday: true, year: 'always' });
      const sameDay = dayOf(start) === dayOf(end);
      const range = sameDay
        ? `${dayOf(start)} ${formatClock(start, { tz: wsTz, locale })}–${formatClock(end, { tz: wsTz, locale })}`
        : `${dayOf(start)} ${formatClock(start, { tz: wsTz, locale })} – ${dayOf(end)} ${formatClock(end, { tz: wsTz, locale })}`;
      lines = [`${range} (${tzFriendlyName(wsTz, i18n.language, start)})`];
      if (personalTz && personalTz !== wsTz) {
        lines.push(t('tz.myTimeLine', {
          tz: tzFriendlyName(personalTz, i18n.language, start),
          range: formatRangeIn(event.start_at, event.end_at, personalTz, i18n.language),
          defaultValue: '내 시간 ({{tz}}): {{range}}',
        }) as string);
      }
    }
    const text = [event.title, ...lines, event.meeting_url].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* 클립보드 거부 — 링크는 화면에 그대로 노출돼 있어 수동 복사 가능 */ }
  };

  // #119 — 시작/마감 각 날짜를 단독 포맷 (시간과 같은 줄에 붙여 표시). 연도 생략(컴팩트).
  const fmtDay = (dstr: string) => {
    if (!dstr) return '';
    const locale = i18n.language === 'en' ? 'en-US' : 'ko-KR';
    return formatDay(dstr, { locale, weekday: true });
  };

  // 시간/날짜 저장 (4 필드 묶음) — debounce 300ms (select)
  // N+63 P2a — master event (rrule != null, recurrence_parent_id null) 의 instance-affecting 필드 변경 시 modal.
  //   instance-affecting (master 면 modal 분기): title/start_at/end_at/all_day/category/location/description/visibility/project_id/color
  //   instance-independent (master 라도 modal X — event 전체 속성): rrule/attendees/reminder_minutes
  const isMaster = !!event?.rrule && !event?.recurrence_parent_id;
  const updateMaybeScoped = (patch: Partial<CalendarEvent>): void | Promise<void> => {
    if (isMaster) {
      setPendingPatch(patch);
      setScopeModalOpen(true);
      return;
    }
    return Promise.resolve(onUpdate(patch));
  };
  // 참석 응답 — **본인 것만**. 서버 라우트는 처음부터 있었는데 부르는 곳이 없었다.
  const [respondingId, setRespondingId] = useState<number | null>(null);
  const respond = async (attendeeId: number, response: 'accepted' | 'declined' | 'tentative') => {
    if (!event || !user?.business_id) return;
    setRespondingId(attendeeId);
    try {
      const r = await apiFetch(`/api/calendar/by-business/${user.business_id}/${event.id}/attendees/${attendeeId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response }),
      });
      if (!r.ok) throw new Error('respond_failed');
      // 목록·드로어가 같은 값을 보게 부모가 다시 읽는다
      onUpdate({ attendees: (event.attendees || []).map((x) => (x.id === attendeeId ? { ...x, response } : x)) as CalendarEvent['attendees'] });
    } finally { setRespondingId(null); }
  };

  // #462 — 시간·종일·장소가 바뀌면 «변경 알림을 보낼까요?» 를 묻는다. 받을 사람이 없으면 묻지 않는다.
  //   이름은 서버(notify-recipients)가 준다 — 실제로 보내는 PUT 과 같은 함수다. 실제 변경 여부도 서버가 다시 판정한다.
  const clientAsk = useClientInviteAsk(event);   // 상세에서 고객을 넣을 때 초대 메일 확인(ClientInviteAsk)
  const [cancelMail, setCancelMail] = useState<CancelMailChoice | undefined>(undefined);   // 삭제 때 고객 취소 메일(CancelMailNote)
  const [notifyAsk, setNotifyAsk] = useState<{ names: string[]; count: number; clientMails: MailedClient[]; resolve: (v: NotifyChoice | 'cancel') => void } | null>(null);
  const askChangeNotify = async (): Promise<NotifyChoice | 'cancel' | null> => {
    if (!event) return null;
    try {
      const r = await apiFetch(`/api/calendar/by-business/${event.business_id}/${event.id}/notify-recipients`, { method: 'POST' });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success || !(j.data?.count || j.data?.client_mails?.length)) return null;
      return await new Promise((resolve) => setNotifyAsk({ names: j.data.names || [], count: j.data.count || 0, clientMails: j.data.client_mails || [], resolve }));
    } catch { return null; }
  };
  const resetFromEvent = () => {
    if (!event) return;
    setLocation(event.location || '');
    setStartDate(toDateKey(wallOf(event, 'start_at', wsTz)));
    setEndDate(toDateKey(wallOf(event, 'end_at', wsTz)));
    setStartTime(formatTime(wallOf(event, 'start_at', wsTz)));
    setEndTime(formatTime(wallOf(event, 'end_at', wsTz)));
  };
  // 묻고 저장 — 취소면 화면 값을 일정 값으로 되돌리고 저장하지 않는다.
  const saveWithNotify = async (patch: Partial<CalendarEvent>) => {
    const choice = await askChangeNotify();
    if (choice === 'cancel') { resetFromEvent(); return; }
    await updateMaybeScoped((choice ? { ...patch, notify: choice } : patch) as Partial<CalendarEvent>);
  };

  const saveSchedule = async (sd: string, ed: string, st: string, et: string, allDay: boolean) => {
    const sISO = mkISO(sd, st, allDay, false, wsTz);
    const eISO = mkISO(ed, et, allDay, true, wsTz);
    // 끝 < 시작은 저장하지 않고 **칸을 저장된 값으로 되돌린다** — 화면에 남겨 두면 저장된 것처럼 보였다(UX 점검 A6)
    if (new Date(eISO) < new Date(sISO)) { resetFromEvent(); return; }
    if (event && new Date(sISO).getTime() === new Date(event.start_at).getTime()
      && new Date(eISO).getTime() === new Date(event.end_at).getTime() && allDay === !!event.all_day) return;
    await saveWithNotify({ start_at: sISO, end_at: eISO, all_day: allDay });
  };
  // modal 에서 사용자가 scope 선택 후 적용
  const applyScopeUpdate = async (scope: 'single' | 'future' | 'all') => {
    if (!pendingPatch || !event) return;
    if (scope === 'all') {
      await onUpdate(pendingPatch);
    } else {
      // N+63 P2a 후속 — instance picker 적용. instanceDate prop 우선, fallback master start_at.
      const recurrenceId = instanceDate || occurrenceKeyOf(event.start_at);
      await onUpdate(pendingPatch, { scope, recurrence_id: recurrenceId });
    }
    setPendingPatch(null);
    setScopeModalOpen(false);
  };

  return (
    <DetailDrawer open={!!event} onClose={onClose} ariaLabel={event.title}>
      <DetailDrawer.Header onClose={onClose}>
        <HeaderInner>
          <ColorBar $color={c.fg} />
          <HeaderTexts>
            {canEdit ? (
              <AutoSaveField key={`ev${event.id}-1`} type="input" onSave={async () => {
                const v = title.trim();
                if (v && v !== event.title) await updateMaybeScoped({ title: v });
              }}>
                <TitleInput
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => { if (isEnterAction(e)) (e.target as HTMLInputElement).blur(); }}
                />
              </AutoSaveField>
            ) : (
              <TitleReadOnly>{event.title}</TitleReadOnly>
            )}
            <MetaRow>
              <CategoryPill $bg={c.bg} $fg={c.fg}>
                {categoryLabel(event.category_ref, t, event.category)}
              </CategoryPill>
              {event.Project && (
                <ProjectChip>
                  <ProjectDot $color={event.Project.color || '#94A3B8'} />
                  {event.Project.name}
                </ProjectChip>
              )}
              <VisibilityTag>{t(`visibility.${event.visibility}`)}</VisibilityTag>
              {/* 작성자는 헤더 메타 — 본문 맨 아래 칸을 따로 둘 정보가 아니다(2026-10-07 Irene) */}
              {event.creator?.name && (
                <CreatorMeta data-testid="event-creator">{t('drawer.createdBy')} · <PersonName userId={event.creator.id || event.created_by} bizId={event.business_id} name={event.creator.name} /></CreatorMeta>
              )}
              {event.rrule && (
                <RecurrenceBadge>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 4 23 10 17 10" />
                    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                  </svg>
                  {formatRRuleLabel(event.rrule, event.start_at?.slice(0, 10), tQtask as unknown as Parameters<typeof formatRRuleLabel>[2], { short: true })}
                </RecurrenceBadge>
              )}
              {/* ★ 2026-09-19 (#411: *"미팅내용 정리하기 기능을 추가해서 Q note 열리게 하고 바로
                  마이크 녹음할지 그냥 메모할지 … 미팅시작할 때 누르게 도와줘"*)
                  메뉴는 Q note 사이드바·Q sale [상담 진행] 과 **같은 한 벌**이다. 고르면 Q note 가
                  새 탭에서 그 모드로 열린다 — 보던 일정을 덮지 않는다. */}
              <NewSessionWrap ref={noteAnchor.wrapRef}>
                <MeetingNoteBtn
                  type="button"
                  data-testid="event-meeting-note"
                  aria-expanded={noteAnchor.open}
                  aria-haspopup="menu"
                  onClick={noteAnchor.toggle}
                >
                  {t('drawer.meetingNote', { defaultValue: '미팅 정리' }) as string}
                  <Caret aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="6 9 12 15 18 9" />
                  </Caret>
                </MeetingNoteBtn>
                {noteAnchor.open && (
                  <NewNoteMenu
                    pos={noteAnchor.pos}
                    panelRef={noteAnchor.panelRef}
                    onMouseLeave={noteAnchor.close}
                    onPick={(kind) => {
                      noteAnchor.close();
                      // 일정의 프로젝트 + 고객 참석자가 한 곳이면 그 고객도 새 노트에 미리 붙인다(둘 이상이면 고르지 않는다)
                      const evClients = Array.from(new Set((event.attendees || []).map((a) => a.client?.id ?? a.client_id).filter((x): x is number => !!x)));
                      openQNoteWithKind(kind, {
                        eventId: event.id, title: event.title,
                        projectId: event.project_id ?? null,
                        clientId: evClients.length === 1 ? evClients[0] : null,
                      });
                    }}
                  />
                )}
              </NewSessionWrap>
              {!canEdit && (
                <ReadOnlyHint title={t('drawer.readOnlyHint', '편집은 작성자 또는 관리자만 가능합니다') as string}>
                  {t('drawer.readOnly', '읽기 전용')}
                </ReadOnlyHint>
              )}
            </MetaRow>
          </HeaderTexts>
          {/* 공유는 업무 상세와 같은 자리(헤더 우측, 닫기 옆 아이콘)다 — 전엔 푸터 좌측이라 상세마다 찾는 곳이 달랐다.
              나만보기(L1)는 발급 불가라 버튼을 두지 않고, 이유는 푸터 문구가 말한다. */}
          {event.vlevel !== 'L1' && (
            <HeaderShareBtn type="button" data-testid="event-share-open" onClick={() => setShareOpen(true)}
              title={t('drawer.share', '공유') as string} aria-label={t('drawer.share', '공유') as string}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
            </HeaderShareBtn>
          )}
        </HeaderInner>
      </DetailDrawer.Header>

      {/* ★ 2026-09-14 — 본문을 **일정 id 로 가른다.** 드로어를 연 채 캘린더에서 다른 일정을 누르면
          같은 인스턴스가 재사용돼 언마운트가 오지 않는다 — 그때 debounce 에 걸려 있던 입력이
          **떠난 일정의 값인데 새 일정의 onSave 로** 터진다(CLAUDE.md 자동저장 절).
          각 AutoSaveField 에도 key 를 붙였다(가드 --category=autosavekey 가 그것을 센다). */}
      <DetailDrawer.Body key={event.id}>
        {/* ⑤B — Cue 대화형 실행으로 추가된 일정: Cue 유래 정보성 배지(표시 전용) */}
        {event.created_via === 'cue' && (
          <ProvenanceRow><ProvenanceBadge label={t('provenance.cue', { ns: 'common' })} /></ProvenanceRow>
        )}
        {/* 고객 창구 상담 예약 — 승인·다른 시간 제안·거절이 여기서 끝난다(확인필요 «상담 신청» 이 이 일정을 연다) */}
        {event.booking_status && user?.business_id && (
          <BookingActions event={event} businessId={user.business_id}
            onChanged={(patch) => onLocalPatch?.(patch)} />
        )}
        {/* 프로젝트 · 분류 — 맨 위(2026-10-07 Irene: «프로젝트 … 최상단», «태그는 기간보다 맨 위로»). 등록 창과 같은 순서. */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          </SectionIcon>
          <SectionBody>
            {/* 프로젝트 · 업무 연결 한 줄(2026-10-20 Irene «1행으로») — 등록 창과 같은 모양.
                업무 제목은 보는 사람 기준(볼 수 없으면 «볼 수 없는 업무»). 편집 권한이 없으면 업무 칸만. */}
            {(canEdit || event.task) && (
              <Grid2 $single={!canEdit}>
                {canEdit && (
                  <Field>
                    <FieldLabel>{t('form.project')}</FieldLabel>
                    <AutoSaveField key={`ev${event.id}-7`} type="select" onSave={async () => { /* onChange 직접 호출 */ }}>
                      <PlanQSelect
                        size="sm"
                        isClearable
                        placeholder={tc(CONNECT_PROMPT.projectNone) as string}
                        options={projects.map((p) => ({ value: p.id, label: p.name }))}
                        value={event.project_id == null
                          ? null
                          : { value: event.project_id, label: projects.find((p) => p.id === event.project_id)?.name || `#${event.project_id}` }
                        }
                        onChange={(opt) => {
                          const v = opt ? Number((opt as { value: number }).value) : null;
                          if (v !== event.project_id) updateMaybeScoped({ project_id: v });
                        }}
                      />
                    </AutoSaveField>
                  </Field>
                )}
                <Field>
                  <FieldLabel>{t('taskLink.label', { defaultValue: '업무 연결' }) as string}</FieldLabel>
                  {canEdit && (
                    <AutoSaveField key={`ev${event.id}-task`} type="select" onSave={async () => { /* onChange 직접 호출 */ }}>
                      <TaskLinkPicker
                        businessId={event.business_id}
                        value={event.task ? { id: event.task.id, title: event.task.title, hidden: event.task.hidden, deleted: event.task.deleted } : null}
                        onChange={(tk) => { const v = tk ? tk.id : null; if (v !== (event.task_id ?? null)) updateMaybeScoped({ task_id: v }); }}
                      />
                    </AutoSaveField>
                  )}
                  {event.task && !event.task.hidden && onOpenTask && (
                    <TaskOpenBtn type="button" data-testid="event-task-open" onClick={() => onOpenTask(event.task!.id)}>
                      {canEdit
                        ? (t('taskLink.open', { defaultValue: '업무 열기' }) as string)
                        : (t('taskLink.taskOf', { title: event.task.title, defaultValue: '업무: {{title}}' }) as string)} ›
                    </TaskOpenBtn>
                  )}
                  {!canEdit && event.task?.hidden && <MutedSmall>{(event.task.deleted ? t('taskLink.deleted', { defaultValue: '삭제된 업무' }) : t('taskLink.hidden', { defaultValue: '볼 수 없는 업무' })) as string}</MutedSmall>}
                </Field>
              </Grid2>
            )}
            <MutedSmall>{t('form.category')}</MutedSmall>
            <CategoryPicker businessId={event.business_id} size="sm" disabled={!canEdit}
              value={event.category_ref?.id ?? event.category_id ?? null} fallbackCode={event.category} currentRef={event.category_ref}
              onChange={(c) => updateMaybeScoped({ category_id: c.id, category: (c.code || 'other') as CalendarEvent['category'],
                category_ref: { id: c.id, code: c.code, name: c.name, color: c.color, is_active: c.is_active } })} />
          </SectionBody>
        </Section>

        {/* 시간 — 인라인 편집 */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('drawer.schedule', '일정')}</MutedSmall>
            {canEditSchedule ? (
              <ScheduleEditor>
                {/* #119 — 시작/마감 각각 [날짜 + 시간] 한 줄로 묶어 표시 (시간이 자기 날짜에 붙음). */}
                <DateTimeRow>
                  <RowLabel>{t('drawer.startLabel', '시작')}</RowLabel>
                  <DateTrigger
                    ref={dateTriggerRef}
                    type="button"
                    data-testid="event-date-start"
                    onClick={() => setDatePickerOpen((x) => !x)}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    <span>{fmtDay(startDate)}</span>
                  </DateTrigger>
                  {!event.all_day && (
                    <AutoSaveField key={`ev${event.id}-2`} type="select" onSave={async () => {
                      await saveSchedule(startDate, endDate, startTime, endTime, false);
                    }}>
                      <TimeWrap>
                        <PlanQSelect
                          size="sm"
                          density="compact"
                          options={TIME_OPTIONS}
                          value={{ value: startTime, label: startTime }}
                          onChange={(opt) => {
                            if (!opt) return;
                            const v = (opt as { value: string }).value;
                            setStartTime(v);
                            // #123 — 종료시간 follow. Fable D-1 — 같은 날짜일 때만(멀티데이는 시각-only dur 왜곡).
                            if (startDate === endDate) {
                              const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
                              const dur = toMin(endTime) - toMin(startTime);
                              const newEnd = Math.min(toMin(v) + (dur > 0 ? dur : 60), 23 * 60 + 30);
                              setEndTime(`${String(Math.floor(newEnd / 60)).padStart(2, '0')}:${String(newEnd % 60).padStart(2, '0')}`);
                            }
                          }}
                        />
                      </TimeWrap>
                    </AutoSaveField>
                  )}
                </DateTimeRow>
                <DateTimeRow>
                  <RowLabel>{t('drawer.endLabel', '마감')}</RowLabel>
                  <DateTrigger
                    type="button"
                    onClick={() => setDatePickerOpen((x) => !x)}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    <span>{fmtDay(endDate)}</span>
                  </DateTrigger>
                  {!event.all_day && (
                    <AutoSaveField key={`ev${event.id}-3`} type="select" onSave={async () => {
                      await saveSchedule(startDate, endDate, startTime, endTime, false);
                    }}>
                      <TimeWrap>
                        <PlanQSelect
                          size="sm"
                          density="compact"
                          options={TIME_OPTIONS}
                          value={{ value: endTime, label: endTime }}
                          onChange={(opt) => opt && setEndTime((opt as { value: string }).value)}
                        />
                      </TimeWrap>
                    </AutoSaveField>
                  )}
                </DateTimeRow>
                <CalendarPicker
                  isOpen={datePickerOpen}
                  startDate={startDate}
                  endDate={endDate}
                  anchorRef={dateTriggerRef}
                  onClose={() => setDatePickerOpen(false)}
                  onRangeSelect={(s, e) => {
                    const sd = s;
                    const ed = e || s;
                    setStartDate(sd);
                    setEndDate(ed);
                    // 날짜는 select 패턴 — 즉시 저장
                    saveSchedule(sd, ed, startTime, endTime, event.all_day);
                  }}
                />
                <AllDayRow>
                  <AutoSaveField key={`ev${event.id}-4`} type="toggle" onSave={async () => {
                    await saveSchedule(startDate, endDate, startTime, endTime, !event.all_day);
                  }}>
                    <CheckboxLabel>
                      <input
                        type="checkbox"
                        data-testid="event-toggle-all_day"
                        checked={event.all_day}
                        onChange={() => { /* AutoSaveField 가 onSave 호출 — saveSchedule 안에서 ENV 토글 */ }}
                      />
                      <span>{t('form.allDay', '종일')}</span>
                    </CheckboxLabel>
                  </AutoSaveField>
                </AllDayRow>
                {/* 시간대 안내 — 편집 중에도 같은 두 줄. 내 시간은 고르는 중인 값으로 바로 다시 센다. */}
                {!event.all_day && startDate && endDate && (
                  <TzLines wsTz={wsTz} myTz={personalTz} testIdPrefix="event"
                    startIso={wallStringsToIso(startDate, startTime, wsTz)} endIso={wallStringsToIso(endDate, endTime, wsTz)} />
                )}
              </ScheduleEditor>
            ) : (
              <>
                <DateLine>{formatDateTimeInTz(start, i18n.language, wsTz)}</DateLine>
                <DateLine>→ {formatDateTimeInTz(end, i18n.language, wsTz)}</DateLine>
                {/* 운영 #41 — 기준 타임존(워크스페이스) 명시 */}
                {!event.all_day && <TzLines wsTz={wsTz} myTz={personalTz} testIdPrefix="event" startIso={event.start_at} endIso={event.end_at} />}
                {event.all_day && <MutedSmall>{t('allDay', '종일')}</MutedSmall>}
              </>
            )}
          </SectionBody>
        </Section>

        {/* 설명 */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="21" y1="6" x2="3" y2="6" /><line x1="21" y1="12" x2="3" y2="12" /><line x1="21" y1="18" x2="3" y2="18" />
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('form.description', '설명')}</MutedSmall>
            {canEdit ? (
              <AutoSaveField key={`ev${event.id}-5`} type="input" onSave={async () => {
                const v = description.trim();
                if ((v || null) !== (event.description || null)) await updateMaybeScoped({ description: v || null });
              }}>
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('form.descriptionPlaceholder', '회의 내용, 안건, 참고 사항...') as string}
                />
              </AutoSaveField>
            ) : (
              <Description>{event.description || <Muted>{t('drawer.noDescription', '설명 없음')}</Muted>}</Description>
            )}
          </SectionBody>
        </Section>

        {/* 미팅자료(#411) — 붙이기·떼기·참석자에게 알리기. 고객은 서버가 열 수 있는 것만 보낸다. */}
        {(canEdit || (event.attachments || []).length > 0) && (
          <Section>
            <SectionIcon>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </SectionIcon>
            <SectionBody>
              <MutedSmall>{t('materials.title')}</MutedSmall>
              <EventMaterials event={event} businessId={event.business_id} canEdit={canEdit}
                onChange={(attachments) => onLocalPatch?.({ attachments })} />
            </SectionBody>
          </Section>
        )}

        {/* 위치 */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle cx="12" cy="10" r="3" />
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('form.location', '위치')}</MutedSmall>
            <LocationWithCopy value={canEdit ? location : event.location}>
            {canEdit ? (
              <AutoSaveField key={`ev${event.id}-6`} type="input" hold={placeListOpen} onSave={async () => {
                const v = location.trim();
                if ((v || null) !== (event.location || null)) await saveWithNotify({ location: v || null });
              }}>
                <LocationAutocomplete
                  input={Input}
                  data-testid="event-location-input"
                  value={location}
                  onChange={setLocation}
                  onOpenChange={setPlaceListOpen}
                  placeholder={t('form.locationPlaceholder', '회의실, 주소 등') as string}
                />
              </AutoSaveField>
            ) : (
              <Plain>{event.location || <Muted>{t('drawer.noLocation', '위치 없음')}</Muted>}</Plain>
            )}
            </LocationWithCopy>
          </SectionBody>
        </Section>

        {/* 회의 — 재발급 버튼 포함 (P1) */}
        {(event.meeting_url || (gcalCanWrite && onCreateMeetingRoom)) && (
          <Section>
            <SectionIcon>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polygon points="23 7 16 12 23 17 23 7" /><rect x="1" y="5" width="15" height="14" rx="2" />
              </svg>
            </SectionIcon>
            <SectionBody>
              <MutedSmall>{t('drawer.meeting')}</MutedSmall>
              {event.meeting_url ? (
                <>
                  {/* N+63 사용자 호소 — 재발급 후 변화 확인 위해 URL 자체 노출.
                      location 자동 덮어쓰기는 사용자 입력 침범 → 별도 영역 (Google Calendar / Outlook 표준 패턴). */}
                  <MeetingUrl
                    href={event.meeting_url}
                    target="_blank"
                    rel="noreferrer"
                    title={event.meeting_url}
                  >
                    {event.meeting_url}
                  </MeetingUrl>
                  <MeetingActions>
                    {/* Google Meet 는 X-Frame-Options 로 iframe embed 불가 — 외부 링크만 */}
                    <CopyBtn as="a" href={event.meeting_url} target="_blank" rel="noreferrer">
                      {t('drawer.joinMeeting')} ↗
                    </CopyBtn>
                    <CopyBtn type="button" onClick={copyMeetingLink}>
                      {copied ? t('drawer.linkCopied') : t('drawer.copyLink')}
                    </CopyBtn>
                    {/* P1 — 재발급 (만료된 옛 링크 / 정기 회의 다음 회차 회복) */}
                    {canEdit && gcalCanWrite && (
                      <ReissueBtn type="button" onClick={handleReissueMeeting} disabled={reissuingMeeting}>
                        {reissuingMeeting ? t('drawer.reissuing', '재발급 중...') : t('drawer.reissueMeeting', '링크 재발급')}
                      </ReissueBtn>
                    )}
                  </MeetingActions>
                  {/* 구글 캘린더·초대 메일은 보는 사람의 구글 계정 시간대로 그린다(구글 동작 — 우리가 바꿀 수 없다). 순간은 같다. */}
                  <MeetingHint data-testid="event-gcal-tz-note">{t('drawer.gcalTzNote', '구글 캘린더·초대 메일에는 각자 구글 계정의 시간대로 표시됩니다. 같은 시각이에요.')}</MeetingHint>
                  {canEdit && (
                    <MeetingHint>{t('drawer.reissueHint', '만료된 링크는 재발급으로 복구하세요. 정기 회의는 모든 회차에 동일 링크가 유효해야 합니다.')}</MeetingHint>
                  )}
                </>
              ) : (
                canEdit && gcalCanWrite && onCreateMeetingRoom && (
                  <CreateRoomBtn onClick={handleCreateRoom} disabled={creatingRoom}>
                    {creatingRoom ? t('drawer.creating') : t('drawer.createRoom')}
                  </CreateRoomBtn>
                )
              )}
            </SectionBody>
          </Section>
        )}

        {/* 참석자 — 인라인 편집 (멤버 picker + 각 row 제거 버튼) */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('drawer.attendees')}</MutedSmall>
            {(event.attendees || []).length === 0 ? (
              <Muted>{t('drawer.noAttendees')}</Muted>
            ) : (
              <AttendeeList>
                {(event.attendees || []).map((a) => {
                  const rawName = a.user?.name || a.client?.display_name || '—';
                  // ★ 2026-09-14 (Irene: *"나 자신을 넣어도 응답대기가 나와? 나라고 나와야지."*)
                  //   내 행은 이름 대신 **나**로 부르고, 응답을 여기서 바꿀 수 있게 한다.
                  // 고객 참석자는 client_id 로 저장된다 — 그 고객 계정이 나면 나다(서버 RSVP 판정과 같은 기준)
                  const myUid = String(user?.id ?? '');   // user.id 는 문자열이다
                  const isMe = (!!a.user_id && String(a.user_id) === myUid)
                    || (!a.user_id && !!a.client?.user_id && String(a.client.user_id) === myUid);
                  const name = isMe ? (t('drawer.me', '나') as string) : rawName;
                  return (
                    <AttendeeRow key={a.id}>
                      <Avatar>{rawName[0]}</Avatar>
                      <AttendeeName>{isMe ? name : <PersonName userId={a.user_id} clientId={a.user_id ? null : (a.client?.id ?? a.client_id)} bizId={event.business_id} name={name} testId="event-attendee-name" />}</AttendeeName>
                      {isMe ? (
                        /* ★ 여태 이 칩은 **표시 전용**이었다 — 서버에는 응답 변경 라우트가 있는데
                           화면에서 부르는 곳이 0곳이라, 참석자는 수락도 거절도 할 수 없었고
                           "응답 대기" 에 영영 머물렀다(memory feedback_backend_done_ui_missing).
                           내 행에만 고르는 문을 연다 — 서버도 본인 응답만 허용한다. */
                        <MyResponseRow>
                          {(['accepted', 'tentative', 'declined'] as const).map((r) => (
                            <MyResponseBtn
                              key={r}
                              type="button"
                              $on={a.response === r}
                              data-testid={`event-response-${r}`}
                              disabled={respondingId === a.id}
                              onClick={() => void respond(a.id, r)}
                            >
                              {t(`response.${r}`)}
                            </MyResponseBtn>
                          ))}
                        </MyResponseRow>
                      ) : (
                        <ResponsePill $response={a.response}>{t(`response.${a.response}`)}</ResponsePill>
                      )}
                      {canEditSchedule && (
                        <AttendeeRemoveBtn
                          type="button"
                          title={t('drawer.removeAttendee', '제거') as string}
                          aria-label={t('drawer.removeAttendee', '제거') as string}
                          onClick={() => {
                            const next = (event.attendees || [])
                              .filter(x => x.id !== a.id)
                              .map(x => ({
                                user_id: x.user_id ?? undefined,
                                client_id: x.client_id ?? undefined,
                                response: x.response,
                              }));
                            onUpdate({ attendees: next as unknown as CalendarEvent['attendees'] });
                          }}
                        >×</AttendeeRemoveBtn>
                      )}
                    </AttendeeRow>
                  );
                })}
              </AttendeeList>
            )}
            {canEditSchedule && (members.length > 0 || clients.length > 0) && (() => {
              const existingUserIds = new Set((event.attendees || []).map(a => a.user_id).filter(Boolean));
              const existingClientIds = new Set((event.attendees || []).map(a => a.client_id).filter(Boolean));
              const addableMembers = members.filter(m => !existingUserIds.has(m.user_id));
              const addableClients = clients.filter(c => !existingClientIds.has(c.id));
              if (addableMembers.length === 0 && addableClients.length === 0) return null;
              // 통합 picker — 멤버/고객 grouped options. value prefix 로 분기:
              //   'u-{userId}' = 멤버, 'c-{clientId}' = 고객
              const groupedOptions = [
                ...(addableMembers.length > 0 ? [{
                  label: t('drawer.attendeeGroupMember', '멤버') as string,
                  options: addableMembers.map(m => ({ value: `u-${m.user_id}`, label: m.name })),
                }] : []),
                ...(addableClients.length > 0 ? [{
                  label: t('drawer.attendeeGroupClient', '고객') as string,
                  options: addableClients.map(c => ({
                    value: `c-${c.id}`,
                    label: c.display_name || c.company_name || `#${c.id}`,
                  })),
                }] : []),
              ];
              return (
                <AddAttendeeRow>
                  <PlanQSelect
                    size="sm"
                    placeholder={t('drawer.addAttendee', '+ 참석자 추가') as string}
                    options={groupedOptions}
                    value={null}
                    onChange={async (opt) => {
                      const v = opt ? String((opt as { value: string }).value) : '';
                      if (!v) return;
                      const [kind, idStr] = v.split('-');
                      const id = Number(idStr);
                      if (!id) return;
                      const newRow = kind === 'c'
                        ? { client_id: id, response: 'pending' as const }
                        : { user_id: id, response: 'pending' as const };
                      const next = [
                        ...(event.attendees || []).map(x => ({
                          user_id: x.user_id ?? undefined,
                          client_id: x.client_id ?? undefined,
                          response: x.response,
                        })),
                        newRow,
                      ];
                      const inv = kind === 'c' ? await clientAsk.askFor(id) : undefined;
                      if (inv === 'cancel') return;
                      onUpdate({ attendees: next as unknown as CalendarEvent['attendees'], ...(inv ? { notify: inv } : {}) } as Partial<CalendarEvent>);
                    }}
                  />
                </AddAttendeeRow>
              );
            })()}
          </SectionBody>
        </Section>

        {/* 정기 일정 — RecurrencePicker */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('recurrence.label', '정기 일정')}</MutedSmall>
            {canEditSchedule ? (
              <RecurrencePicker
                value={event.rrule}
                onChange={(rrule) => {
                  if (rrule !== event.rrule) onUpdate({ rrule });
                }}
                anchorDate={startDate}
              />
            ) : (
              <Plain>
                {event.rrule
                  ? formatRRuleLabel(event.rrule, event.start_at?.slice(0, 10), tQtask as unknown as Parameters<typeof formatRRuleLabel>[2])
                  : t('recurrence.none', '반복 없음')}
              </Plain>
            )}
          </SectionBody>
        </Section>

        {/* 공개 범위 — **알림 위** (Irene 2026-09-14: *"공개범위는 가장 아래가 맞지 않아?"*)
            2026-10-07 Irene 이 등록·상세 순서를 하나로 정했다: «설명, 파일첨부, 장소, 화상미팅, 주요 체크, 보안, 알림». 그래서 공개 범위는 알림 바로 위다.
            자주 건드리는 것이 위, 한 번 정하고 마는 것이 아래다. 일정에서 매번 바꾸는 것은
            시간·설명·참석자이고 공개 범위는 처음에 한 번 정한다. */}
        {canEditSchedule && (
          <Section>
            <SectionIcon>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </SectionIcon>
            <SectionBody>
              <MutedSmall>{t('form.visibility', { defaultValue: '공개' }) as string}</MutedSmall>
                <FieldLabel>{t('form.visibility', { defaultValue: '공개' }) as string}</FieldLabel>
                {/* N+66 — 통합 VisibilityField (NewEventModal · KnowledgePage 정합). 옛 personal/business 2 select 폐지. */}
                <VisibilityField
                  value={parseVisibility({
                    vlevel: event.vlevel ?? null,
                    scope: null,
                    read_policy: null,
                    project_id: event.project_id ?? null,
                    client_id: null,
                    client_ids: event.target_client_ids ?? null,
                    target_member_ids: event.target_member_ids ?? null,
                  })}
                  onChange={(v: VisibilityValue) => {
                    const ser = serializeVisibility(v);
                    const patch: Partial<CalendarEvent> = {
                      vlevel: v.vlevel,
                      target_member_ids: ser.target_member_ids,
                      target_client_ids: v.variant === 'L4' ? ser.client_ids : [],
                      // legacy backward-compat (hook 가 자동 동기지만 explicit)
                      visibility: v.vlevel === 'L1' ? 'personal' : 'business',
                    };
                    if (v.variant === 'L2_project') patch.project_id = ser.project_id;
                    updateMaybeScoped(patch);
                  }}
                  projects={(projects || []).map(p => ({ id: p.id, name: p.name }))}
                  clients={(clients || []).map(c => ({ id: c.id, display_name: c.display_name || c.company_name }))}
                  members={(members || []).map(m => ({ user_id: m.user_id, name: m.name, role: m.role || 'member' }))}
                />
            </SectionBody>
          </Section>
        )}

        {/* N+63 — 임박 알림 (reminder_minutes). 값과 말은 reminderOptions.ts 한곳에서 정한다. */}
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('drawer.reminder', '임박 알림')}</MutedSmall>
            {/* 종일 일정은 기준이 시작일 09:00 이라 목록이 다르다 — 등록 모달과 같은 규칙. */}
            {canEdit ? (
              <AutoSaveField key={`ev${event.id}-8`} type="select" onSave={async () => { /* onChange 직접 호출 */ }}>
                <PlanQSelect
                  size="sm"
                  isClearable
                  placeholder={t('drawer.reminderNone', '알림 없음') as string}
                  options={reminderOptions(!!event.all_day, curReminder, t)
                    .filter((o) => o.value !== REMINDER_NONE)}
                  value={curReminder != null
                    ? { value: curReminder, label: reminderLabel(curReminder, !!event.all_day, t) }
                    : null}
                  onChange={(opt) => {
                    const v = opt ? Number((opt as { value: number }).value) : null;
                    const cur = (event as CalendarEvent & { reminder_minutes?: number | null }).reminder_minutes ?? null;
                    if (v !== cur) onUpdate({ reminder_minutes: v } as unknown as Partial<CalendarEvent>);
                  }}
                />
              </AutoSaveField>
            ) : (
              <Plain>
                {/* ★ 저장된 분(分)을 그대로 "{{count}}분 전" 에 넣으면 **"1440분 전"** 이 된다.
                    등록 모달과 같은 함수로 말한다(reminderOptions.ts). */}
                {curReminder != null
                  ? reminderLabel(curReminder, !!event.all_day, t)
                  : t('drawer.reminderNone', '알림 없음')}
              </Plain>
            )}
          </SectionBody>
        </Section>

        {/* 구글 캘린더 — 팀/개인 각각(계정이 다르다). 끄면 구글에 올라간 일정도 삭제 전파.
            ★ 연결되지 않은 목적지는 아예 안 보여준다 — 체크해도 아무 데도 안 가는 토글은 거짓 안내다.
            (NewEventModal 은 이미 같은 기준으로 게이트한다. 드로어만 빠져 있었다 — 2026-07-31 정합) */}
        {(workspaceCanWrite || personalCalWritable) && (
        <Section>
          <SectionIcon>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
              <line x1="16" y1="2" x2="16" y2="6"/>
              <line x1="8" y1="2" x2="8" y2="6"/>
              <line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
          </SectionIcon>
          <SectionBody>
            <MutedSmall>{t('drawer.gcalSection')}</MutedSmall>
            {(() => {
              const ev = event as CalendarEvent & { gcal_sync_workspace?: boolean; gcal_sync_personal?: boolean; vlevel?: string | null };
              const priv = ev.vlevel === 'L1' || ev.vlevel === 'L2';
              // 연결된 목적지만 계산에 넣는다 — 안 연결된 쪽은 켜져 있어도 실제로 나가는 데가 없다.
              const wsOn = !!workspaceCanWrite && ev.gcal_sync_workspace !== false && !priv;
              const peOn = !!personalCalWritable && ev.gcal_sync_personal !== false;
              // 팀 사본이 실제로 있는 캘린더 — 링크 기준(옛 일정은 옛 캘린더에 남는다)
              const teamWhere = wsOn && teamCal ? (
                <TeamCalWhere data-testid="event-team-calendar">
                  {t('drawer.gcalTeamWhere', {
                    name: teamCal.summary
                      || (teamCal.is_previous ? t('drawer.gcalTeamPrevious', '전에 고른 캘린더') : t('layer.googleDefault', '기본 캘린더')),
                    defaultValue: '팀 일정 → Google 「{{name}}」',
                  }) as string}
                </TeamCalWhere>
              ) : null;
              if (!canEdit) {
                return <>
                  <Plain>{[wsOn ? t('drawer.gcalTeam') : null, peOn ? t('drawer.gcalPersonal') : null]
                    .filter(Boolean).join(' · ') || t('drawer.gcalNone')}</Plain>
                  {teamWhere}
                </>;
              }
              return (
                <>
                  {teamWhere}
                  {workspaceCanWrite && (
                    <GcalSyncRow $disabled={priv} title={priv ? (t('drawer.gcalTeamBlocked') as string) : undefined}>
                      <input type="checkbox" checked={wsOn} disabled={priv}
                        onChange={(e) => onUpdate({ gcal_sync_workspace: e.target.checked } as unknown as Partial<CalendarEvent>)} />
                      <span>{t('drawer.gcalTeam')}</span>
                    </GcalSyncRow>
                  )}
                  {personalCalWritable && (
                    <GcalSyncRow>
                      <input type="checkbox" checked={peOn}
                        onChange={(e) => onUpdate({ gcal_sync_personal: e.target.checked } as unknown as Partial<CalendarEvent>)} />
                      <span>{t('drawer.gcalPersonal')}</span>
                    </GcalSyncRow>
                  )}
                  {/* 회의가 걸린 캘린더 사본은 동기화를 꺼도 지우지 않는다 — 참석자에게 이미 배포된
                    * 링크가 체크박스 하나로 죽으면 복구할 방법이 없기 때문이다. 다만 "껐는데 구글에
                    * 남아 있다" 는 옛 호소와 정반대 방향이라, 왜 남는지 여기서 밝힌다.
                    * (비공개로 바꾸면 팀 사본은 회의가 있어도 회수된다 — 프라이버시가 우선.) */}
                  {/* 조건은 "연결된 목적지가 꺼져 있을 때" 로 좁힌다. `!(wsOn && peOn)` 로 두면
                    * 개인 연동이 없는 사용자는 peOn 이 항상 false 라 **모든 회의 일정에 상시 노출**된다
                    * (보호로 남는 사본이 하나도 없는데도). */}
                  {ev.meeting_provider === 'google_meet' && ev.meeting_url
                    && ((workspaceCanWrite && !wsOn) || (personalCalWritable && !peOn)) && (
                    <MeetingHint>{t('drawer.gcalMeetingKept')}</MeetingHint>
                  )}
                </>
              );
            })()}
          </SectionBody>
        </Section>
        )}

        {/* #126 — Google Calendar sync status + backfill(send old events to Google) */}
        {canEdit && (
          <Section>
            <SectionIcon>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
              </svg>
            </SectionIcon>
            <SectionBody>
              <MutedSmall>{t('drawer.gcalSync', 'Google Calendar')}</MutedSmall>
              {event.gcal_event_id ? (
                <GcalSynced>✓ {t('drawer.gcalSyncedOn', '구글 캘린더에 동기화됨')}</GcalSynced>
              ) : workspaceCanWrite ? (
                /* push-to-gcal 라우트는 워크스페이스 전용이다 — Meet 축(gcalCanWrite)으로 게이트하면
                   개인 연동만 한 사용자에게 버튼이 열리고 누르는 순간 400 이 난다. */
                <>
                  <GcalPushBtn type="button" onClick={handlePushToGcal} disabled={pushingGcal}>
                    {pushingGcal ? t('drawer.gcalPushing', '보내는 중…') : t('drawer.gcalPush', '구글 캘린더로 보내기')}
                  </GcalPushBtn>
                  {gcalPushErr && <GcalErr>{gcalPushErr}</GcalErr>}
                </>
              ) : (
                <MeetingHint>{t('drawer.gcalNeedConnect', '워크스페이스 Google Calendar를 연동하면 이후 일정이 자동으로 구글에 올라갑니다. (설정 > 파일·외부 연동)')}</MeetingHint>
              )}
            </SectionBody>
          </Section>
        )}

      </DetailDrawer.Body>

      <DetailDrawer.Footer>
        {confirmDelete ? (
          // #122 — 정기일정이면 삭제 범위(이 일정만/이후/모두) 선택. 단발이면 단순 확인.
          (isMaster || !!event.recurrence_parent_id) ? (
            <ScopeDeleteGroup>
              <ConfirmText>{t('drawer.deleteScopeTitle', '어느 회차를 삭제할까요?')}</ConfirmText>
              <ScopeDeleteBtn type="button" onClick={() => { onDelete({ scope: 'single', recurrence_id: instanceDate || occurrenceKeyOf(event.start_at) }); setConfirmDelete(false); }}>
                {t('drawer.scopeSingle', '이 일정만')}
              </ScopeDeleteBtn>
              <ScopeDeleteBtn type="button" onClick={() => { onDelete({ scope: 'future', recurrence_id: instanceDate || occurrenceKeyOf(event.start_at) }); setConfirmDelete(false); }}>
                {t('drawer.scopeFuture', '이 일정 이후 모두')}
              </ScopeDeleteBtn>
              <CancelMailNote event={event} onChange={setCancelMail} />
              <ScopeDeleteBtn type="button" $danger onClick={() => { onDelete({ scope: 'all', notify: cancelMail }); setConfirmDelete(false); }}>
                {t('drawer.scopeAll', '모든 일정')}
              </ScopeDeleteBtn>
              <SecondaryBtn type="button" onClick={() => setConfirmDelete(false)}>{t('button.cancel')}</SecondaryBtn>
            </ScopeDeleteGroup>
          ) : (
          <ConfirmGroup>
            <ConfirmText>{t('button.deleteConfirm')}</ConfirmText>
            <CancelMailNote event={event} onChange={setCancelMail} />
            <SecondaryBtn type="button" onClick={() => setConfirmDelete(false)}>{t('button.cancel')}</SecondaryBtn>
            <DangerBtn type="button" onClick={() => { onDelete(cancelMail ? { notify: cancelMail } : undefined); setConfirmDelete(false); }}>
              {t('button.delete')}
            </DangerBtn>
          </ConfirmGroup>
          )
        ) : (
          <FooterRow>
            {/* #104 — 나만보기(L1) 일정은 공개 링크 발급 불가 (개인 자원 누출 차단) */}
            {event.vlevel === 'L1' ? (
              <PrivateShareNote>{t('share.privateBlocked', { defaultValue: '나만보기 일정은 공유할 수 없어요' }) as string}</PrivateShareNote>
            ) : <span />}
            {canEdit && !bookingLive && (
              <DangerBtn type="button" onClick={() => setConfirmDelete(true)}>
                {t('button.delete')}
              </DangerBtn>
            )}
          </FooterRow>
        )}
      </DetailDrawer.Footer>
      {shareOpen && (
        <ShareModal
          open={shareOpen}
          entityType="calendar_event"
          entityId={Number(event.id)}
          entityTitle={event.title}
          onClose={() => setShareOpen(false)}
        />
      )}
      {clientAsk.dialog}
      {notifyAsk && (
        <ChangeNotifyDialog names={notifyAsk.names} count={notifyAsk.count} clientMails={notifyAsk.clientMails}
          onDecide={(c) => { const r = notifyAsk.resolve; setNotifyAsk(null); r(c); }} />
      )}
      {/* N+63 P2a — 정기일정 scope modal. master 시간 변경 시 띄움. zIndex 2100 (drawer 위) */}
      {scopeModalOpen && (
        <>
          <ScopeBackdrop onClick={() => { setScopeModalOpen(false); setPendingPatch(null); }} />
          <ScopeModal role="dialog" aria-modal="true" aria-label={t('drawer.scopeTitle', '변경 범위 선택') as string}>
            <ScopeTitle>{t('drawer.scopeTitle', '변경 범위 선택')}</ScopeTitle>
            <ScopeDesc>{t('drawer.scopeDesc', '이 정기 일정의 어느 회차까지 변경할까요?')}</ScopeDesc>
            <ScopeOption type="button" onClick={() => applyScopeUpdate('single')}>
              <ScopeOptName>{t('drawer.scopeSingle', '이 일정만')}</ScopeOptName>
              <ScopeOptHint>{t('drawer.scopeSingleHint', '선택한 회차만 변경. 다른 회차는 그대로')}</ScopeOptHint>
            </ScopeOption>
            <ScopeOption type="button" onClick={() => applyScopeUpdate('future')}>
              <ScopeOptName>{t('drawer.scopeFuture', '이 일정 이후 모두')}</ScopeOptName>
              <ScopeOptHint>{t('drawer.scopeFutureHint', '이 회차부터 미래 회차까지 변경. 과거 회차는 그대로')}</ScopeOptHint>
            </ScopeOption>
            <ScopeOption type="button" onClick={() => applyScopeUpdate('all')}>
              <ScopeOptName>{t('drawer.scopeAll', '모든 일정')}</ScopeOptName>
              <ScopeOptHint>{t('drawer.scopeAllHint', '과거·미래 모든 회차 변경')}</ScopeOptHint>
            </ScopeOption>
            <ScopeFooter>
              <SecondaryBtn type="button" onClick={() => { setScopeModalOpen(false); setPendingPatch(null); }}>
                {t('button.cancel', '취소')}
              </SecondaryBtn>
            </ScopeFooter>
          </ScopeModal>
        </>
      )}
    </DetailDrawer>
  );
};

// ─── read-only 일 때 시간 표시 헬퍼 ───
// 운영 #41 — 특정 타임존(워크스페이스/개인) 기준으로 날짜+시간 포맷.
function formatDateTimeInTz(d: Date, lang: string, tz: string): string {
  const locale = lang === 'en' ? 'en-US' : 'ko-KR';
  try {
    return formatDayTime(d, { locale, tz, weekday: true, year: 'always' });
  } catch {
    // 잘못된 tz fallback — 브라우저 로컬
    return formatDayTime(d, { locale, weekday: true, year: 'always' });
  }
}
// 타임존 짧은 라벨 (예: KST, GMT+9). 실패 시 IANA 이름 끝부분.

export default EventDrawer;

// ── styled ──
const TaskOpenBtn = styled.button`
  align-self: flex-start; margin-top: 4px; background: none; border: none; padding: 2px 0; cursor: pointer;
  font-size: 0.8125rem; font-weight: 600; color: #0F766E; text-align: left;
  &:hover { color: #0D9488; text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 4px; }
`;
const CreatorMeta = styled.span`
  display: inline-flex; align-items: center; font-size: 0.6875rem; color: #64748B; white-space: nowrap;
`;
const HeaderInner = styled.div`
  display: flex; align-items: flex-start; gap: 10px; flex: 1; min-width: 0;
`;
const ColorBar = styled.div<{ $color: string }>`
  width: 4px; align-self: stretch; border-radius: 2px; min-height: 44px;
  background: ${({ $color }) => $color}; flex-shrink: 0;
`;
const HeaderTexts = styled.div` flex: 1; min-width: 0; `;
const TitleInput = styled.input`
  width: 100%; border: none; outline: none; background: transparent;
  font-size: 1.125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.2px;
  padding: 0 0 6px; line-height: 1.25;
  border-bottom: 1px solid transparent;
  &:focus { border-bottom-color: #14B8A6; }
`;
const TitleReadOnly = styled.div`
  font-size: 1.125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.2px;
  padding: 0 0 6px; line-height: 1.25;
`;
const MetaRow = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; align-items: center;
`;
const CategoryPill = styled.span<{ $bg: string; $fg: string }>`
  display: inline-flex; align-items: center; padding: 3px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600;
  background: ${({ $bg }) => $bg}; color: ${({ $fg }) => $fg};
`;
const ProjectChip = styled.span`
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 500; background: #F1F5F9; color: #334155;
`;
const ProjectDot = styled.span<{ $color: string }>`
  width: 7px; height: 7px; border-radius: 50%; background: ${({ $color }) => $color};
`;
const VisibilityTag = styled.span`
  font-size: 0.6875rem; color: #94A3B8; padding: 3px 0;
`;
const RecurrenceBadge = styled.span`
  display: inline-flex; align-items: center; gap: 4px;
  padding: 3px 8px; border-radius: 999px;
  font-size: 0.6875rem; font-weight: 600;
  background: #F0FDFA; color: #0F766E;
`;
const ReadOnlyHint = styled.span`
  font-size: 0.6875rem; font-weight: 500;
  color: #94A3B8; background: #F1F5F9;
  border-radius: 10px; padding: 2px 8px;
`;

const Section = styled.div` display: flex; gap: 12px; `;
const ProvenanceRow = styled.div` display: flex; margin-bottom: 4px; `;
const SectionIcon = styled.div`
  width: 20px; color: #94A3B8; flex-shrink: 0; padding-top: 2px;
`;
const SectionBody = styled.div` flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; `;
const DateLine = styled.div`
  font-size: 0.8125rem; font-weight: 500; color: #0F172A; font-variant-numeric: tabular-nums;
`;
const MutedSmall = styled.div`
  font-size: 0.6875rem; font-weight: 500; color: #94A3B8; text-transform: uppercase; letter-spacing: 0.4px;
`;
// 운영 #41 — 타임존 안내 (기준 tz / 개인 tz 보조)
const Plain = styled.div` font-size: 0.8125rem; color: #334155; `;
const TeamCalWhere = styled.div`font-size:0.75rem;color:#64748B;line-height:1.5;padding:2px 0;word-break:break-all;`;
const GcalSyncRow = styled.label<{ $disabled?: boolean }>`display:flex;align-items:center;gap:8px;padding:3px 0;font-size:0.8125rem;color:#334155;cursor:${p=>p.$disabled?'not-allowed':'pointer'};opacity:${p=>p.$disabled?0.55:1};`;
const Muted = styled.span` font-size: 0.75rem; color: #94A3B8; font-style: italic; `;
const Description = styled.div`
  font-size: 0.8125rem; color: #334155; line-height: 1.55; white-space: pre-wrap;
`;

// 시간 편집
const ScheduleEditor = styled.div` display: flex; flex-direction: column; gap: 8px; position: relative; `;
/* ★ 2026-09-14 (Irene: *"일정에서 상세 가면 배치가 엉망이야. 정렬 좀 제대로 해줘."*)
   `flex-wrap: wrap` 이라 480px 패널에서 [시작][날짜][시간] 이 줄바꿈돼 흩어졌다 —
   라벨만 남고 날짜가 다음 줄, 시간이 또 다음 줄로 떨어진다. 세 칸을 **그리드로 고정**한다:
   라벨은 폭이 정해져 있고(시작/마감이 세로로 맞는다), 날짜가 남는 폭을 먹고, 시간은 제 폭만. */
const DateTimeRow = styled.div`
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  align-items: center; gap: 8px;
`;
const RowLabel = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #64748B;
  white-space: nowrap;
`;
const DateTrigger = styled.button`
  display: flex; align-items: center; gap: 6px;
  width: 100%; min-width: 0;
  span, & > *:not(svg) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  padding: 7px 10px; border: 1px solid #CBD5E1; border-radius: 8px;
  background: #fff; color: #0F172A; font-size: 0.78125rem; font-weight: 500; cursor: pointer;
  svg { color: #64748B; flex-shrink: 0; }
  &:hover { border-color: #14B8A6; }
  &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12); }
`;
const TimeWrap = styled.div` width: 100px; `;
/* 종일 토글도 **한 줄을 다 쓴다** — 왼쪽에만 붙어 있으면 위 두 줄과 좌우가 안 맞는다. */
const AllDayRow = styled.div`
  display: flex; align-items: center;
  padding: 2px 0;
  & > * { width: 100%; }
`;
const CheckboxLabel = styled.label`
  display: inline-flex; align-items: center; gap: 6px; cursor: pointer;
  font-size: 0.78125rem; color: #475569;
  input { accent-color: #14B8A6; cursor: pointer; width: 14px; height: 14px; }
`;

// 카테고리 / project / visibility
const Grid2 = styled.div<{ $single?: boolean }>`
  display: grid;
  grid-template-columns: ${(p) => (p.$single ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1fr)')};
  gap: 10px; margin-top: 4px;
`;
const Field = styled.div` display: flex; flex-direction: column; gap: 4px; min-width: 0; `;
const FieldLabel = styled.label`
  font-size: 0.65625rem; font-weight: 500; color: #94A3B8;
  text-transform: uppercase; letter-spacing: 0.3px;
`;

// input/textarea
const Input = styled.input`
  width: 100%; box-sizing: border-box;
  padding: 8px 11px; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A; outline: none; background: #fff;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12); }
`;
const Textarea = styled.textarea`
  /* 설명 입력란은 **좌우 끝까지** (Irene 2026-09-14: "설명 부분에도 입력란이 끝까지 가게").
     box-sizing 이 없으면 padding+border 만큼 넘쳐 오른쪽이 잘린다. */
  width: 100%; box-sizing: border-box;
  padding: 8px 11px; border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; color: #0F172A; outline: none; resize: vertical;
  font-family: inherit; line-height: 1.5;
  &:focus { border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.12); }
`;

// meeting
// N+63 — URL 자체 표시. 재발급 후 즉시 변화 확인 가능. 텍스트 select·복사 OK, 클릭 시 새 탭 진입.
const MeetingUrl = styled.a`
  display: inline-block;
  padding: 6px 10px;
  background: #F0FDFA;
  border: 1px solid #99F6E4;
  border-radius: 6px;
  font-family: 'SF Mono', 'Monaco', 'Menlo', 'Roboto Mono', monospace;
  font-size: 0.75rem;
  color: #0F766E;
  text-decoration: none;
  word-break: break-all;
  line-height: 1.45;
  user-select: text;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #CCFBF1; border-color: #5EEAD4; text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; }
`;
const MeetingActions = styled.div` display: flex; gap: 6px; flex-wrap: wrap; `;
const MeetingHint = styled.div`
  font-size: 0.6875rem; color: #94A3B8; line-height: 1.45; margin-top: 4px;
`;
const CreateRoomBtn = styled.button`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 14px; border-radius: 8px; font-size: 0.78125rem; font-weight: 600;
  background: #14B8A6; color: #fff; border: none; cursor: pointer;
  &:hover:not(:disabled) { background: #0F766E; }
  &:disabled { background: #CBD5E1; cursor: not-allowed; }
`;
const ReissueBtn = styled.button`
  display: inline-flex; align-items: center;
  padding: 7px 12px; border-radius: 6px; font-size: 0.75rem; font-weight: 500;
  background: #FFFBEB; color: #92400E; border: 1px solid #FDE68A; cursor: pointer;
  &:hover:not(:disabled) { background: #FEF3C7; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
// #126 — Google Calendar 동기화 UI
const GcalSynced = styled.div`
  font-size: 0.78125rem; font-weight: 600; color: #0F766E;
`;
const GcalPushBtn = styled.button`
  display: inline-flex; align-items: center; align-self: flex-start;
  padding: 8px 14px; border-radius: 8px; font-size: 0.78125rem; font-weight: 600;
  background: #F0FDFA; color: #0F766E; border: 1px solid #99F6E4; cursor: pointer;
  &:hover:not(:disabled) { background: #14B8A6; color: #fff; }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const GcalErr = styled.div`
  font-size: 0.75rem; color: #DC2626; margin-top: 6px; line-height: 1.5;
`;
const CopyBtn = styled.button`
  display: inline-flex; align-items: center; padding: 7px 12px; border-radius: 6px;
  background: transparent; color: #475569; font-size: 0.75rem; font-weight: 500;
  border: 1px solid #CBD5E1; cursor: pointer; text-decoration: none;
  &:hover { background: #F8FAFC; color: #0F172A; }
`;

// attendees (read-only)
const AttendeeList = styled.div` display: flex; flex-direction: column; gap: 6px; margin-top: 2px; `;
const AttendeeRow = styled.div` display: flex; align-items: center; gap: 8px; `;
const Avatar = styled.div`
  width: 24px; height: 24px; border-radius: 7px; background: #E2E8F0;
  color: #475569; font-size: 0.6875rem; font-weight: 600;
  display: flex; align-items: center; justify-content: center;
`;
const AttendeeName = styled.div` font-size: 0.8125rem; color: #0F172A; flex: 1; `;
/* 내 행 전용 — 수락/미정/거절을 여기서 고른다. */
const MyResponseRow = styled.div` display: inline-flex; gap: 4px; flex-shrink: 0; `;
const MyResponseBtn = styled.button<{ $on: boolean }>`
  padding: 3px 8px; border-radius: 999px; cursor: pointer;
  font-size: 0.6875rem; font-weight: 700; white-space: nowrap;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')};
  background: ${(p) => (p.$on ? '#14B8A6' : '#fff')};
  color: ${(p) => (p.$on ? '#fff' : '#64748B')};
  &:hover:not(:disabled) { border-color: #14B8A6; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
const ResponsePill = styled.span<{ $response: string }>`
  font-size: 0.65625rem; font-weight: 600; padding: 2px 7px; border-radius: 999px;
  background: ${({ $response }) => ({
    accepted: '#DCFCE7', declined: '#FEE2E2', tentative: '#FEF3C7', pending: '#F1F5F9',
  }[$response] || '#F1F5F9')};
  color: ${({ $response }) => ({
    accepted: '#15803D', declined: '#B91C1C', tentative: '#A16207', pending: '#64748B',
  }[$response] || '#64748B')};
`;
const AttendeeRemoveBtn = styled.button`
  width: 22px; height: 22px; border-radius: 50%;
  background: transparent; border: 1px solid transparent;
  color: #94A3B8; font-size: 1rem; line-height: 1; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  margin-left: 4px; flex-shrink: 0; padding: 0;
  &:hover { background: #FEF2F2; color: #B91C1C; border-color: #FECACA; }
`;
const AddAttendeeRow = styled.div`
  margin-top: 8px;
`;

// footer
const DangerBtn = styled.button`
  padding: 7px 14px; border-radius: 6px; font-size: 0.75rem; font-weight: 500;
  background: transparent; color: #B91C1C; border: 1px solid #FECACA; cursor: pointer;
  &:hover { background: #FEF2F2; }
`;
const SecondaryBtn = styled.button`
  padding: 7px 14px; border-radius: 6px; font-size: 0.75rem; font-weight: 500;
  background: transparent; color: #475569; border: 1px solid #CBD5E1; cursor: pointer;
  &:hover { background: #F8FAFC; color: #0F172A; }
`;
const ConfirmGroup = styled.div` display: flex; align-items: center; gap: 8px; `;
const ConfirmText = styled.div` font-size: 0.75rem; color: #64748B; margin-right: 4px; `;
// #122 — 정기일정 삭제 범위 선택 (footer 안, 세로 배치)
const ScopeDeleteGroup = styled.div`
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
`;
const ScopeDeleteBtn = styled.button<{ $danger?: boolean }>`
  padding: 7px 12px; border-radius: 6px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  background: transparent;
  color: ${p => p.$danger ? '#B91C1C' : '#334155'};
  border: 1px solid ${p => p.$danger ? '#FECACA' : '#CBD5E1'};
  &:hover { background: ${p => p.$danger ? '#FEF2F2' : '#F8FAFC'}; }
`;
const FooterRow = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%;
`;
const PrivateShareNote = styled.span`font-size: 0.6875rem; color: #94A3B8;`;
const HeaderShareBtn = styled.button`
  /* DetailDrawer 닫기 버튼과 같은 규격(34px · 폰 44px) — 나란히 서므로 크기가 다르면 줄이 흔들린다 */
  width: 34px; height: 34px; flex-shrink: 0; border: none; background: transparent;
  color: #0F766E; border-radius: 8px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  &:hover { background: #F0FDFA; color: #134E4A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }
`;

// N+63 P2a — RecurrenceScopeModal styled
const ScopeBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; background: rgba(15, 23, 42, 0.4);
  z-index: 2099;
`;
const ScopeModal = styled.div`
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
  z-index: 2100;
  width: 420px; max-width: calc(100vw - 32px);
  background: #FFFFFF; border-radius: 12px;
  box-shadow: 0 24px 48px rgba(15, 23, 42, 0.2);
  padding: 20px;
  display: flex; flex-direction: column; gap: 10px;
`;
const ScopeTitle = styled.h3`
  margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A;
`;
const ScopeDesc = styled.p`
  margin: 0 0 8px; font-size: 0.8125rem; color: #64748B; line-height: 1.5;
`;
const ScopeOption = styled.button`
  display: flex; flex-direction: column; gap: 3px;
  padding: 12px 14px; border-radius: 8px;
  background: #F8FAFC; border: 1px solid #E2E8F0;
  text-align: left; cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
  &:hover { background: #F0FDFA; border-color: #5EEAD4; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const ScopeOptName = styled.span`
  font-size: 0.875rem; font-weight: 600; color: #0F172A;
`;
const ScopeOptHint = styled.span`
  font-size: 0.75rem; color: #64748B; line-height: 1.45;
`;
const ScopeFooter = styled.div`
  display: flex; justify-content: flex-end; margin-top: 4px;
`;

// 「미팅 정리 ▾」 — 메타줄의 칩들과 같은 높이·모양(칩 줄에 섞이므로 버튼 티를 내지 않는다)
const MeetingNoteBtn = styled.button`
  display: inline-flex; align-items: center; gap: 2px;
  /* ★ 높이를 적지 않는다 — 같은 줄의 형제 칩(CategoryPill·ProjectChip·VisibilityTag)이 전부
     padding 만으로 높이를 맞춘다. 여기만 height 를 박으면 1px 씩 어긋나고, UI 규격 가드도
     그 숫자를 «컨트롤 높이» 로 세어 규격을 지킨 코드가 래칫을 올린다. */
  padding: 3px 8px;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 6px;
  color: #0F766E; font-size: 0.6875rem; font-weight: 700;
  cursor: pointer; white-space: nowrap;
  &:hover { background: #CCFBF1; }
  &:focus-visible { outline: 2px solid #0D9488; outline-offset: 1px; }
`;
// 장식 svg 에 height 를 적지 않는다(UI 규격 가드가 컨트롤 높이로 센다)
const Caret = styled.svg`width: 11px; flex-shrink: 0;`;
