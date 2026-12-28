import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { toWall, wallDateToIso, useWallEvents, viewRange } from './calTz';
import { useWorkspaceHolidays } from '../../hooks/useWorkspaceHolidays';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import styled from 'styled-components';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import CalendarSyncNotice from '../../components/Calendar/CalendarSyncNotice';
import { useCalendarSyncStatus } from '../../hooks/useCalendarSyncStatus';
import MonthView from './MonthView';
import AgendaView from './AgendaView';
import TimeGridView from './TimeGridView';
import EventDrawer from './EventDrawer';
import PersonalEventDrawerHost from './PersonalEventDrawerHost';
import { useTaskDrawerWidth } from '../../hooks/useDrawerWidth';
import NewEventModal from './NewEventModal';
import { calendarCreateLanding, type CalendarVoiceSeed } from './createLanding';
import { takeVoiceHandoff, type VoiceHandoff } from '../../utils/voiceHandoff';
import type { CalendarEvent, CalendarViewMode, CalendarItem, PersonalCalendarEvent } from './types';
import {
  addDays, addMonths, getWeekDays, startOfDay, startOfMonth, startOfWeek, toDateKey, nextSlot, defaultStartOn,
} from './dateUtils';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import {
  listEvents, createEvent, updateEvent, deleteEvent,
  createMeetingRoom, listTasksForCalendar,
} from '../../services/calendar';
import { inviteResultText, createdResultText } from './gcalSyncText';
import { listProjects } from '../../services/qtalk';
import { taskToEvent, isTaskEvent, personalToEvent, TASK_EVENT_ID_OFFSET } from './taskToEvent';
import TaskDetailDrawer from '../../components/QTask/TaskDetailDrawer';
import DetailFallbackDrawer from '../../components/Common/DetailFallbackDrawer';
import { useDirectDetail } from '../../hooks/useDirectDetail';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import { todayInTz, detectBrowserTz } from '../../utils/timezones';
import { mapApiError } from '../../utils/apiError';

// ─── URL 싱크 ─── (calendarUrl.ts)
import { readUrl, readEmbedded, saveEmbedded } from './calendarUrl';
import { useFromActionHandoff, type FromActionHandoff } from '../../hooks/useFromActionHandoff';
import FromTaskBanner from '../../components/Common/FromTaskBanner';
import CalendarProjectFilter, { byProject } from './ProjectFilter';
import CalendarFrame, { CalendarViewSelect, EmbeddedEnd } from './CalendarFrame';
import { useWallNow } from './pastLook';
import { useUrlDetailParams } from './useUrlDetailParams';
import { useCalendarLayers, layerOf, layersParam, CalendarLayerToggle, GoogleCalendarGroup, FilterLine, useGoogleCalendarVisibility, type PersonalCalSource } from './calendarLayers';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useLiveReload } from '../../hooks/useLiveReload';
import { pickableMembers } from '../../utils/pickableMembers';

const CAL_PROJECT_EVENTS = ['project:new', 'project:updated'] as const;

interface ProjectOption { id: number; name: string; color?: string | null }

// scope — 프로젝트 상세 «일정» 탭에 얹을 때(#461). 그 프로젝트로 고정·주소 안 건드림·머리줄 없음.
const QCalendarPage: React.FC<{ scope?: { type: 'project'; businessId: number; projectId: number } }> = ({ scope: pageScope }) => {
  const embedded = !!pageScope;
  const { t, i18n } = useTranslation('qcalendar');
  const { t: tErr } = useTranslation('errors');
  const { t: tc } = useTranslation('common');
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  // 주 시작 요일 — 사용자 설정(내 업무 설정 > 날짜·시간 표시). 자동 = 일요일. 격자·범위·제목이 같은 값을 쓴다.
  const weekStart: 0 | 1 = user?.week_start === 'mon' ? 1 : 0;
  const bizId = user?.business_id || null;
  const myUserId = user?.id ? Number(user.id) : null;

  const initial = useMemo(() => (pageScope ? readEmbedded(pageScope.projectId) : readUrl(location.search)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [anchor, setAnchor] = useState<Date>(initial.date);
  const holidays = useWorkspaceHolidays(bizId, anchor);   // #424 — 휴일 표시(정본: 설정 › 근태 관리)
  const [view, setView] = useState<CalendarViewMode>(initial.view);
  const { layers, toggle: toggleLayer } = useCalendarLayers(location.search, embedded);   // 개인·팀·업무·Google (calendarLayers)
  const [projectId, setProjectId] = useState<number | null>(pageScope ? pageScope.projectId : initial.projectId);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(initial.eventId);
  // N+63 P2a 후속 — 사용자가 클릭한 instance 의 date (YYYY-MM-DD). EventDrawer modal single 선택 시 사용
  const [selectedInstanceDate, setSelectedInstanceDate] = useState<string | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newModalInitial, setNewModalInitial] = useState<Date>(new Date());
  const [calSp, setCalSp] = useSearchParams();
  // 음성 캡처가 넘긴 제목·설명 (navigate state). 모달 mount 시 초기값으로만 소비된다.
  const [newModalNonce, setNewModalNonce] = useState(0);   // 열린 창에 또 넘겨 오면 다시 마운트(첫 값 = useState 초기값)
  const [voiceSeed, setVoiceSeed] = useState<CalendarVoiceSeed | null>(null);
  // 업무 «결과물 액션» 에서 넘어온 새 일정(?new=1&from_action=) — docs/TASK_ACTIONS_DESIGN.md §4.2.
  //   제목 = 액션 이름 · 업무 미리 연결 · 시작 = 업무 마감일 10:00(없으면 다음 정시). 주소는 훅이 즉시 지운다.
  const [fromAction, setFromAction] = useState<FromActionHandoff | null>(null);
  const [fromActionFailed, setFromActionFailed] = useState(false);
  useFromActionHandoff(!embedded, (h) => {
    const now = toWall(new Date(), wsTz);
    let d = nextSlot(now);
    const due = h.task.due_date ? String(h.task.due_date).slice(0, 10) : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(due)) { const [y, m, dd] = due.split('-').map(Number); d = new Date(y, m - 1, dd, 10, 0, 0, 0); }
    setNewModalInitial(d);
    setVoiceSeed({ title: h.action.label, description: h.action.note || '', allDay: false });
    setFromActionFailed(false);
    setFromAction(h);
    setShowNewModal(true);
  }, ['new']);
  // #80 — 퀵메뉴 '+일정' 진입 시 새 일정 모달 자동 오픈
  //
  // 음성 캡처('말로 추가')도 같은 트리거로 들어온다. 내용은 URL 이 아니라 navigate state 로 온다.
  // ★ state 는 `setCalSp` **전에** 읽어야 한다 — setCalSp 는 state 를 넘기지 않아 그 순간 지워진다.
  //   재적용 방지용 ref 는 두지 않는다: `create=1` 과 state 가 **같이** 사라지므로 재실행은 위 early-return
  //   에서 끝난다. ref 를 두면 한 번 쓰인 뒤 영구 잠겨 **같은 페이지에서 두 번째로 말한 내용이 통째로 버려진다**
  //   (시트는 RightDock 소속이라 /calendar→/calendar 이동은 remount 를 일으키지 않는다).
  useEffect(() => {
    if (embedded || calSp.get('create') !== '1') return;   // 얹혔을 때 주소는 주인(프로젝트) 것이다
    const voice = (location.state as { voice?: VoiceHandoff } | null)?.voice ?? takeVoiceHandoff('event');
    const land = calendarCreateLanding(voice, wsTz);
    setNewModalInitial(land.start); setVoiceSeed(land.seed);
    if (land.remount) setNewModalNonce((n) => n + 1);
    setShowNewModal(true);
    const next = new URLSearchParams(calSp); next.delete('create'); setCalSp(next, { replace: true });
  }, [calSp, setCalSp, location.state]); // eslint-disable-line react-hooks/exhaustive-deps -- wsTz 는 계정 값(세션 중 고정)

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [taskEvents, setTaskEvents] = useState<CalendarItem[]>([]);
  // 개인 Google 캘린더 overlay (외부 연동 Phase 2)
  const [personalEvents, setPersonalEvents] = useState<PersonalCalendarEvent[]>([]);
  // 개인 Google 일정 상세 (읽기 전용 패널) — 재클릭 시 닫힘 (리스트 재클릭 토글 규칙)
  const [selectedPersonalId, setSelectedPersonalId] = useState<string | null>(null);

  const showPersonal = layers.has('google');
  const [personalSources, setPersonalSources] = useState<PersonalCalSource[]>([]);   // 어느 계정의 어느 캘린더인지(칩 이름)
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // #242 — Meet 경고는 errorMsg 와 **분리한다**. errorMsg 는 fetchRange 진입부에서 초기화되는데,
  //   일정 생성이 자기 socket 에코(event:created)로 곧바로 fetchRange 를 부르는 바람에
  //   경고가 ~300ms 만에 지워져 사용자에게 사실상 보이지 않았다(Fable 게이트 실측).
  //   이 경고는 조치(재연결)가 필요한 고지라 자동 소거하지 않고 사용자가 닫아야 사라진다.
  const [meetWarnMsg, setMeetWarnMsg] = useState<string | null>(null);
  // 사이클 N+13: Daily.co → Google Meet 교체. 워크스페이스가 Google Calendar 연동되어 있어야 자동 생성 가능.
  // #242 — 토큰 존재 ≠ 캘린더 쓰기 권한. Meet UI 는 이 값으로 게이트한다.
  //   ★ Meet 은 개인 연동 우선이 되면서 이 값이 **개인 연동까지 포함**하는 의미로 넓어졌다.
  //     팀 캘린더 동기화·"구글 캘린더로 보내기" 는 워크스페이스 전용이므로 아래 workspace* 를 쓴다.
  //     (옛 gcalConnected state 는 CalendarSyncNotice 가 workspace 축으로 바뀌면서 소비처가 사라졌다.)
  // #242 — 연동 상태 + 구글 당겨오기는 훅 한 곳에 (페이지는 일정 표시가 본업).
  const {
    status: syncStatus, gcalCanWrite, workspaceCanWrite,
    reload: loadSyncStatus, pull: pullSync,
  } = useCalendarSyncStatus(bizId, () => { void fetchRange(); });
  // ★ 개인 연동 판정은 **서버 한 곳**(pickPersonalConn 기반 video/status)만 쓴다.
  //   예전엔 /me/external-connections 목록을 프론트에서 걸러 따로 판정했는데,
  //   서버는 같은 워크스페이스 연결이 없으면 다른 워크스페이스 연결로 폴백하므로
  //   두 판정이 어긋나 "배너는 연결됐다는데 화면은 아니라는" 상태가 만들어질 수 있었다.
  const personalConnected = !!syncStatus?.personal_connected;
  const googleOn = !embedded && personalConnected;   // 프로젝트 탭엔 Google 층이 없다(구글 일정엔 프로젝트가 없어 byProject 가 다 뺀다 — 죽은 버튼이었다)
  const personalCanWrite = !!syncStatus?.personal_can_write;
  // ★ 캘린더 시간 기준 = 워크스페이스 시간대 설정(calTz.ts 머리말) — 화면엔 벽시계로 넘긴다
  const wsTz = user?.workspace_timezone || detectBrowserTz();
  const today = useMemo(() => toWall(new Date(), wsTz), [wsTz]);
  const wallNow = useWallNow(wsTz);

  // 업무 상세 드로어 (Q Task 페이지로 이동하지 않고 캘린더 위에 오버레이)
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(() => {
    const q = embedded ? null : new URLSearchParams(location.search).get('task');
    return q ? Number(q) : null;
  });
  useUrlDetailParams(location.search, embedded, setSelectedEventId, setSelectedTaskId);   // 열린 화면에서 바뀐 ?event=/?task=
  const [taskDrawerW, setTaskDrawerW] = useTaskDrawerWidth();
  const [members, setMembers] = useState<Array<{ user_id: number; name: string }>>([]);
  const [clientsList, setClientsList] = useState<Array<{ id: number; display_name?: string | null; company_name?: string | null }>>([]);
  useEffect(() => {
    if (!bizId) return;
    fetchMembers(bizId).then((r) => r.json()).then((j) => {
      if (j.success) {
        // 표시명은 공용 헬퍼가 정본이다. 백엔드가 `user` (소문자 alias) 에 워크스페이스 표시명을
        // enrich 해서 내려준다(businesses.js GET /:businessId/members). 여태 대문자 `User` 를 읽어
        // **항상 undefined** → 워크스페이스 표시명이 없는 멤버는 전원 `#1` `#2` 로 보였다.
        // 2026-11-12 — 초대 대기(«#null»)·Cue 는 참석자 후보가 아니다 → utils/pickableMembers
        setMembers(pickableMembers(j.data, i18n.language).map((m) => ({ user_id: m.user_id, name: m.name })));
      }
    }).catch(() => {});
    // N+63 — 클라이언트 attendee picker. active 클라이언트만.
    apiFetch(`/api/clients/${bizId}`).then((r) => r.json()).then((j) => {
      if (j.success) {
        setClientsList((j.data || [])
          .filter((c: { status?: string }) => c.status === 'active')
          .map((c: { id: number; display_name?: string | null; company_name?: string | null }) => ({
            id: c.id, display_name: c.display_name, company_name: c.company_name,
          })));
      }
    }).catch(() => {});
  }, [bizId]);
  const todayStr = todayInTz(wsTz);

  // ─── 범위 조회: view + anchor 기반 ───
  const fetchRange = useCallback(async () => {
    if (!bizId) return;
    setLoading(true); setErrorMsg(null);
    try {
      const { start: rangeStart, end: rangeEnd } = viewRange(view, anchor, weekStart);   // 벽시계 날짜 경계
      // 범위 = 벽시계 날짜 경계 → 실제 시각으로(기기 시계로 보내면 먼 시간대에서 그날이 빠진다 — 실측)
      const startIso = wallDateToIso(rangeStart, wsTz);
      const endIso = wallDateToIso(rangeEnd, wsTz);
      const list = await listEvents(bizId, {
        start: startIso,
        end: endIso,
        scope: 'all',   // 분류(개인·팀·업무·Google)는 화면이 가른다
      });
      setEvents(list);

      // 개인 Google 일정 overlay (연결 + 토글 ON 일 때만). 실패해도 회사 일정은 정상 표시.
      if (googleOn && showPersonal) {
        try {
          const r = await apiFetch(
            `/api/me/calendar/events?business_id=${bizId}&start=${startIso}&end=${endIso}`
          );
          const j = await r.json();
          if (j.success) setPersonalSources(j.data?.connections || []);
          if (j.success) setPersonalEvents((j.data?.events || []).map((raw: Parameters<typeof personalToEvent>[0]) => personalToEvent(raw, t('event.untitled', { defaultValue: '(제목 없음)' }))));
          else setPersonalEvents([]);
        } catch { setPersonalEvents([]); }
      } else {
        setPersonalEvents([]);
      }
    } catch (e) {
      setErrorMsg(mapApiError(e, tErr));
    } finally {
      setLoading(false);
    }
  }, [bizId, view, anchor, googleOn, showPersonal, weekStart, wsTz]);

  // 구글 캘린더별 보기/가리기 (2026-10-12) — 누르면 바로 가리고, 저장 뒤 다시 읽어 새로 켠 캘린더 일정을 가져온다.
  const reloadPersonal = useCallback(() => { void fetchRange(); }, [fetchRange]);
  const googleVis = useGoogleCalendarVisibility(personalSources, reloadPersonal);

  // 구글에서 당겨온 변경이 있으면 화면을 다시 그린다.
  const pullFromGoogle = useCallback(async () => {
    if (await pullSync()) await fetchRange();
  }, [pullSync, fetchRange]);

  useEffect(() => { fetchRange(); }, [fetchRange]);

  // N+39 — PWA visibility 안전망
  useVisibilityRefresh(useCallback(() => {
    void fetchRange();
    void pullFromGoogle();
    loadSyncStatus();   // 배경에 있는 동안 오너가 재연결했을 수 있다 — 배너도 같이 최신화
  }, [fetchRange, pullFromGoogle, loadSyncStatus]));

  // ★ #242 — 화면에 들어오거나 되돌아오면 **구글 변경분을 우리가 당겨온다.**
  //   버튼을 눌러야 최신이 되는 것은 사용자에게 떠넘기는 것이다. 신고의 실체가 정확히 이것이었다
  //   (사용자는 구글에서 고친 직후 캘린더를 보고 "안 반영된다" 고 판단했다 — 다음 폴링을 기다릴 뿐인데).
  //   실패는 삼킨다: 이건 보조 가속이고, 5분/1분 cron 이 여전히 정본 경로다.
  //   서버가 분당 상한을 걸고 있어 연타·탭 전환 폭주도 막힌다.
  useEffect(() => { void pullFromGoogle(); }, [pullFromGoogle]);

  // N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제).
  // 다른 사용자가 일정 추가/수정/삭제 시 본인이 캘린더 열고 있으면 즉시 보임.
  useEffect(() => {
    if (!bizId) return;
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; void fetchRange(); }, 250);
    };
    joinRoom(`business:${bizId}`);
    const offCreated = onSocket('event:created', debouncedReload);
    const offUpdated = onSocket('event:updated', debouncedReload);
    const offDeleted = onSocket('event:deleted', debouncedReload);
    // 개인 캘린더는 사적 공간이라 business room 이 아니라 **본인 room** 으로만 온다
    //   (다중 기기 — 데스크탑에서 고치면 모바일도 따라온다).
    const offPersonal = onSocket('personal_calendar:changed', debouncedReload);
    // 일정 분류 이름·색 바꾸기·삭제(«기타» 로 옮김) — 일정의 category_ref 가 바뀐다(2026-11-27)
    const offCategory = onSocket('calendar_category:updated', debouncedReload);
    // 연동 상태 변경(`calendar:sync-changed`) 구독은 useCalendarSyncStatus 안에 있다 — 그 훅의 본업이다.
    return () => {
      if (pending) window.clearTimeout(pending);
      leaveRoom(`business:${bizId}`);
      offCreated(); offUpdated(); offDeleted(); offPersonal(); offCategory();
    };
  }, [bizId, fetchRange]);

  // 프로젝트 목록 (모달 드롭다운 + 색 상속용)
  const loadProjects = useCallback(() => {
    if (!bizId) return;
    listProjects(bizId).then((rows) => {
      setProjects(rows.map((p) => ({ id: Number(p.id), name: p.name, color: p.color })));
    }).catch(() => { /* silent — 프로젝트 연결은 선택 */ });
  }, [bizId]);
  useEffect(() => { loadProjects(); }, [loadProjects]);
  // 새 프로젝트·이름/색 변경(다른 사람·AI 앱)도 드롭다운·색 상속에 바로 반영(2026-11-03).
  useLiveReload(bizId, CAL_PROJECT_EVENTS, loadProjects);

  // Q Task 업무 가져와 이벤트로 변환
  useEffect(() => {
    if (!bizId) return;
    listTasksForCalendar(bizId).then((rows) => {
      const mapped = rows.map(taskToEvent).filter((x): x is NonNullable<typeof x> => x !== null);
      setTaskEvents(mapped);
    }).catch(() => setTaskEvents([]));
  }, [bizId]);

  // URL 싱크 반영
  useEffect(() => {
    if (pageScope) { saveEmbedded(pageScope.projectId, view, anchor); return; }   // 얹혔을 때 주소는 주인(프로젝트) 것 — 보기·날짜는 이 창에만
    const p = new URLSearchParams();
    // Fable A-4 — view 를 항상 기록. 폰 기본값(agenda)이라 month 선택 시 옛 코드는 안 써서 새로고침하면
    //   agenda 로 되돌아가던 문제. 디바이스 기본값은 무파라미터 최초 방문에만 적용(readUrl defaultView).
    p.set('view', view);
    p.set('date', toDateKey(anchor));
    const lp = layersParam(layers); if (lp) p.set('layers', lp);
    if (projectId) p.set('project', String(projectId));
    if (selectedEventId != null) p.set('event', String(selectedEventId));
    if (selectedTaskId != null) p.set('task', String(selectedTaskId));
    const qs = p.toString();
    navigate({ pathname: '/calendar', search: qs ? `?${qs}` : '' }, { replace: true });
  }, [embedded, view, anchor, layers, projectId, selectedEventId, selectedTaskId, navigate]);

  // 분류 적용 — events + task-as-events + 개인 Google 일정. 한 일정 = 한 분류(layerOf).
  const filteredEvents = useMemo<CalendarItem[]>(() => {
    const personal: CalendarItem[] = (googleOn && showPersonal)
      ? personalEvents.filter((e) => googleVis.isVisible(e.connection_id, e.calendar_id)) : [];
    return byProject([...events, ...taskEvents, ...personal], projectId).filter((e) => layers.has(layerOf(e)));
  }, [events, taskEvents, personalEvents, googleOn, showPersonal, layers, projectId, googleVis.isVisible]);

  const listedEvent = useMemo(
    () => (selectedEventId != null ? events.find((e) => e.id === selectedEventId) || null : null),
    [events, selectedEventId]
  );
  // Q6 — 불러온 날짜 범위에 없는 ?event=(알림·검색 링크)는 그 id 로 직접 묻는다 — 여태 아무 일도 안 일어났다.
  const directEvent = useDirectDetail<CalendarEvent>('event', selectedEventId,
    selectedEventId != null && bizId ? `/api/calendar/by-business/${bizId}/${selectedEventId}` : null, bizId, !!listedEvent);
  const selectedEvent = listedEvent || directEvent?.data || null;

  // 헤더 타이틀
  const headerTitle = useMemo(() => {
    const locale = i18n.language === 'en' ? 'en-US' : 'ko-KR';
    if (view === 'month' || view === 'agenda') {
      return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(anchor);
    }
    if (view === 'week') {
      const ws = startOfWeek(anchor, weekStart);
      const we = addDays(ws, 6);
      const sameMonth = ws.getMonth() === we.getMonth();
      const startFmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(ws);
      const endFmt = sameMonth
        ? new Intl.DateTimeFormat(locale, { day: 'numeric' }).format(we)
        : new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(we);
      const year = ws.getFullYear();
      return `${year} · ${startFmt} – ${endFmt}`;
    }
    // day
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
    }).format(anchor);
  }, [anchor, view, i18n.language, weekStart]);

  const goPrev = useCallback(() => {
    if (view === 'month' || view === 'agenda') setAnchor((d) => startOfMonth(addMonths(d, -1)));
    else if (view === 'week') setAnchor((d) => addDays(d, -7));
    else setAnchor((d) => addDays(d, -1));
  }, [view]);

  const goNext = useCallback(() => {
    if (view === 'month' || view === 'agenda') setAnchor((d) => startOfMonth(addMonths(d, 1)));
    else if (view === 'week') setAnchor((d) => addDays(d, 7));
    else setAnchor((d) => addDays(d, 1));
  }, [view]);

  const goToday = useCallback(() => setAnchor(toWall(new Date(), wsTz)), [wsTz]);
  // #193 — 날짜를 클릭하면 day 뷰로 들어가는데, URL 싱크가 replace 라 브라우저 뒤로가기로도
  //   못 나오고 월 복귀 수단은 헤더의 작은 뷰 드롭다운뿐이라 "뒤로 못 나온다"고 느낀다.
  //   day 뷰에서 눈에 보이는 "월간 보기로" 복귀 버튼 제공(anchor 유지 → 그 날짜의 월을 보여줌).
  const goBackToMonth = useCallback(() => setView('month'), []);

  const handleSelectEvent = useCallback((id: number | string, instanceDate?: string) => {
    // 개인 Google 일정 (string id) — 읽기 전용. PlanQ 안에서 상세를 보여준다.
    //   여태 클릭하면 곧바로 Google Calendar 새 탭으로 튕겨나갔다 ("왜 구글로 가?").
    //   Google 에서 고칠 사람은 패널의 "Google Calendar 에서 열기" 를 누르면 된다.
    if (typeof id === 'string') {
      setSelectedPersonalId((cur) => (cur === id ? null : id));
      return;
    }
    // #104 — task 파생 이벤트(id ≥ OFFSET) 는 TaskDetailDrawer 오버레이. 캘린더 이벤트 id 와 겹침 없음.
    if (id >= TASK_EVENT_ID_OFFSET) {
      const asTask = taskEvents.find((e) => e.id === id);
      if (asTask && isTaskEvent(asTask)) {
        setSelectedTaskId((cur) => (cur === asTask._task_id ? null : asTask._task_id));
      }
      return;
    }
    // 숫자 id = 캘린더 이벤트
    setSelectedEventId((cur) => (cur === id ? null : id));
    setSelectedInstanceDate(instanceDate || null);
  }, [taskEvents, personalEvents]);

  const { viewEvents, selectFromView } = useWallEvents(filteredEvents, wsTz, handleSelectEvent);

  const refreshTasks = useCallback(async () => {
    if (!bizId) return;
    try {
      const { listTasksForCalendar } = await import('../../services/calendar');
      const rows = await listTasksForCalendar(bizId);
      const mapped = rows.map(taskToEvent).filter((x): x is NonNullable<typeof x> => x !== null);
      setTaskEvents(mapped);
    } catch { /* noop */ }
  }, [bizId]);

  const handleSelectDate = useCallback((d: Date) => {
    if (view === 'month' || view === 'agenda') {
      setAnchor(startOfDay(d));
      setView('day');
    } else {
      setAnchor(startOfDay(d));
    }
  }, [view]);

  // #102 — 타임그리드 빈 시간칸 클릭 → 그 시각으로 새 일정 모달 오픈 (prefill)
  //   ★ 여는 쪽에서 voiceSeed 를 지운다. 닫는 쪽(onClose)에만 두면 **저장으로 닫힌 경우**
  //     (handleCreate) 잔재가 남아 다음 '+일정' 이 이전 음성 제목으로 채워진 채 열린다.
  //     여는 경로마다 초기화하면 닫힘 경로가 늘어나도 같은 결함이 재발하지 않는다.
  const handleCreateAt = useCallback((d: Date) => {
    setVoiceSeed(null);
    setNewModalInitial(d);
    setShowNewModal(true);
  }, []);

  const handleOpenNew = useCallback(() => {
    const now = toWall(new Date(), wsTz);
    // 기본 시작: 일 보기면 보고 있는 날(오늘이면 곧 올 30분 칸, 다른 날 09:00), 그 외는 곧 올 30분 칸
    const d = view === 'day' ? defaultStartOn(anchor, now) : nextSlot(now);
    setVoiceSeed(null);
    setNewModalInitial(d);
    setShowNewModal(true);
  }, [view, anchor, wsTz]);

  const handleCreate = useCallback(async (payload: Partial<CalendarEvent>) => {
    if (!bizId) return;
    try {
      const created = await createEvent(bizId, payload as Parameters<typeof createEvent>[1]);
      setEvents((prev) => [...prev, created]);
      // #476 — 꺼 둔 분류·다른 프로젝트 거르기에 걸려 «만들었는데 안 보임» 이었다 → 방금 만든 일정이 보이게 푼다
      if (created && !layers.has(layerOf(created))) toggleLayer(layerOf(created));
      if (created && projectId != null && created.project_id !== projectId && !pageScope) setProjectId(null);
      // 업무 «결과물 액션» 연결이 실패했으면(만든 사람이 담당자가 아님 등) 조용히 넘기지 않는다
      if ((created as { warnings?: string[] })?.warnings?.includes('action_link_failed')) {
        setFromActionFailed(true);
        setErrorMsg(tc('fromTask.linkFailed') as string);
      }
      setFromAction(null);
      setShowNewModal(false);
      // #242 — 일정 저장은 성공(모달 닫힘)이지만 Meet 링크만 실패한 경우. 조용히 넘기면
      //   사용자는 링크 없는 일정을 성공으로 오해한다 → 명시적으로 알린다. 아니면 고객 초대 메일·대화방 결과 한 줄(2026-12-14).
      setMeetWarnMsg(created?.meet_warning ? t('meetLinkFailed') as string : createdResultText(t as never, created));
      // 화상미팅을 건 등록만 상세를 열어 링크를 바로 복사하게(2026-10-12). 실패면 상세의 [재발급]으로. 체크 순간 생성은 안 함(외부 일정이 남는다).
      //   보통 일정은 #124(자동 오픈 안 함, 사용자 요청) 그대로.
      if (created?.id && (created.meeting_url || created.meet_warning)) setSelectedEventId(created.id);
      return created;   // 미팅자료 알림(#411)이 이어 쓴다.
    } catch (e) {
      setErrorMsg(mapApiError(e, tErr));
    }
    // t/tErr 를 deps 에 넣는다 — 빠뜨리면 최초 렌더 시점 언어로 박제돼, 언어를 바꾼 뒤에도
    //   토스트만 옛 언어로 뜬다(Fable 게이트 관찰).
  }, [bizId, t, tErr, tc, layers, toggleLayer, projectId, pageScope]);

  const handleUpdate = useCallback(async (
    patch: Partial<CalendarEvent>,
    options?: { scope?: 'single' | 'future' | 'all'; recurrence_id?: string },
  ) => {
    if (selectedEventId == null || !bizId) return;
    const scope = options?.scope || 'all';
    // 낙관적 업데이트 — scope=all 만 (single/future 는 서버가 새 event 생성하므로 재조회)
    if (scope === 'all') {
      // 알림 선택(#462 notify)은 일정의 값이 아니라 이번 저장의 지시다 — 화면 상태에 섞지 않는다.
      const { notify: _n, ...shown } = patch as Partial<CalendarEvent> & { notify?: unknown }; void _n;
      setEvents((prev) => prev.map((e) => (e.id === selectedEventId ? { ...e, ...shown } as CalendarEvent : e)));
    }
    try {
      const fullPatch = options?.recurrence_id
        ? { ...patch, recurrence_id: options.recurrence_id, from_date: options.recurrence_id }
        : patch;
      const updated = await updateEvent(bizId, selectedEventId, fullPatch, scope);
      setMeetWarnMsg(inviteResultText(t as never, updated));   // 상세에서 넣은 고객·변경 메일 결과 한 줄(2026-12-14)
      if (scope === 'all') {
        setEvents((prev) => prev.map((e) => (e.id === selectedEventId ? updated : e)));
      } else {
        // single/future — 새 event 생성됨. 전체 재조회 + 새 event 선택
        await fetchRange();
        if (updated?.id) setSelectedEventId(updated.id);
      }
    } catch (e) {
      setErrorMsg(mapApiError(e, tErr));
      // 실패 시 재조회로 복구
      fetchRange();
    }
  }, [selectedEventId, bizId, fetchRange, tErr, t]);

  const handleCreateMeetingRoom = useCallback(async () => {
    if (selectedEventId == null || !bizId) return;
    try {
      const updated = await createMeetingRoom(bizId, selectedEventId);
      setEvents((prev) => prev.map((e) => (e.id === selectedEventId ? updated : e)));
    } catch (e) {
      setErrorMsg(mapApiError(e, tErr));
    }
  }, [selectedEventId, bizId]);

  // #122 — 정기일정 삭제 scope(single/future/all). 백엔드·서비스는 이미 지원, UI 배선.
  const handleDelete = useCallback(async (options?: { scope?: 'single' | 'future' | 'all'; recurrence_id?: string; notify?: { client_mail: true; confirmed: Array<{ client_id: number; email: string }> } }) => {
    if (selectedEventId == null || !bizId) return;
    const delScope = options?.scope || 'all';
    try {
      setMeetWarnMsg(inviteResultText(t as never, await deleteEvent(bizId, selectedEventId, delScope, options?.recurrence_id, options?.notify)));
      if (delScope === 'all') {
        // 시리즈 전체 삭제 — 낙관적 제거
        setEvents((prev) => prev.filter((e) => e.id !== selectedEventId));
      } else {
        // single/future — 서버가 시리즈를 수정(자름/예외)하므로 재조회로 정합
        await fetchRange();
      }
      setSelectedEventId(null);
    } catch (e) {
      setErrorMsg(mapApiError(e, tErr));
    }
  }, [selectedEventId, bizId, fetchRange, t]);

  const days = view === 'week' ? getWeekDays(anchor, weekStart) : view === 'day' ? [anchor] : [];

  // 상단 배치(2026-10-13) — 머리줄 큰 단위 → 필터줄 → 년/월. 폰은 보기 고르기를 년/월 줄로(calendarLayers 머리말).
  const isPhone = useMediaQuery('(max-width: 640px)');
  const showProjectFilter = !embedded && projects.length > 0;
  const showGoogleGroup = googleOn && layers.has('google');
  const viewSelect = <CalendarViewSelect view={view} onChange={setView} />;

  const headerActions = (
    <ActionsRow>
      <CalendarLayerToggle layers={layers} onToggle={toggleLayer}
        googleConnected={googleOn} googleSources={personalSources} compact={isPhone} />
      {!isPhone && viewSelect}
      <NewEventBtn onClick={handleOpenNew} type="button" title={t('new')} data-testid="calendar-new-event">
        <NewEventIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </NewEventIcon>
        <NewEventText>{t('new')}</NewEventText>
      </NewEventBtn>
    </ActionsRow>
  );

  return (
    <CalendarFrame embedded={embedded} title={t('title')} actions={headerActions}>
      {/* ★ 이 안내는 **워크스페이스 축**이다. Meet 축으로 넓어진 gcal* 를 먹이면 개인 연동만 한
        * 사용자에게 "워크스페이스 연동됨" 이 거짓으로 뜨고 workspaceBroken 오판까지 난다. */}
      <CalendarSyncNotice
        businessId={bizId ?? null}
        status={syncStatus}
        onChanged={fetchRange}
        onStatusReload={loadSyncStatus}
      />
      {(showProjectFilter || showGoogleGroup) && (
        <FilterLine data-testid="calendar-filter-row">
          {showProjectFilter && <CalendarProjectFilter projects={projects} value={projectId} onChange={setProjectId} />}
          {showGoogleGroup && (
            <GoogleCalendarGroup sources={personalSources} vis={googleVis} businessId={bizId} onReload={reloadPersonal} />
          )}
        </FilterLine>
      )}
      <Toolbar>
        <ToolbarLeft>
          {view === 'day' && (
            <BackToMonthBtn onClick={goBackToMonth} type="button">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              {t('backToMonth', { defaultValue: '월간 보기로' }) as string}
            </BackToMonthBtn>
          )}
          <TodayBtn onClick={goToday} data-testid="calendar-today">{t('today')}</TodayBtn>
          <HeaderTitle>{headerTitle}</HeaderTitle>
          <NavIconBtn onClick={goPrev} aria-label={t('prev')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </NavIconBtn>
          <NavIconBtn onClick={goNext} aria-label={t('next')} data-testid="calendar-next">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </NavIconBtn>
        </ToolbarLeft>
        {isPhone && <ToolbarEnd>{viewSelect}</ToolbarEnd>}
        {embedded && <EmbeddedEnd>{headerActions}</EmbeddedEnd>}{/* 얹힌 모드 — 머리줄이 없어 년/월 줄 끝에. 폰은 다음 줄 */}
      </Toolbar>

      <ViewWrap $agenda={view === 'agenda' || (view === 'month' && isPhone)} $embedded={embedded}>{/* 폰 월 보기도 문서 흐름(달력 + 고른 날 목록) */}
        {view === 'agenda' && (
          <AgendaView
            anchor={anchor}
            today={today}
            now={wallNow}
            events={viewEvents}
            onSelectEvent={selectFromView}
            onSelectDate={handleSelectDate}
            onCreateAt={handleCreateAt} onCreate={handleOpenNew}
            loading={loading}
          />
        )}
        {view === 'month' && (
          <MonthView
            anchor={anchor}
            weekStart={weekStart}
            today={today}
            now={wallNow}
            events={viewEvents}
            holidays={holidays}
            onSelectEvent={selectFromView}
            onSelectDate={handleSelectDate}
            onCreateAt={handleCreateAt}
            compact={isPhone}
          />
        )}
        {(view === 'week' || view === 'day') && (
          <TimeGridView
            anchor={anchor}
            today={today}
            now={wallNow}
            days={days}
            events={viewEvents}
            holidays={holidays}
            onSelectEvent={selectFromView}
            onSelectDate={handleSelectDate}
            onCreateAt={handleCreateAt}
          />
        )}
      </ViewWrap>

      {selectedTaskId != null && bizId && myUserId != null && (
        <TaskDetailDrawer
          taskId={selectedTaskId}
          bizId={bizId}
          myId={myUserId}
          todayStr={todayStr}
          members={members}
          width={taskDrawerW} onWidthChange={setTaskDrawerW}
          onClose={() => setSelectedTaskId(null)}
          onPatch={() => { refreshTasks(); }}
          onRefresh={refreshTasks}
          onDuplicated={(newId) => { setSelectedTaskId(newId); refreshTasks(); }}
        />
      )}
      {selectedEvent && (
        <EventDrawer
          event={selectedEvent}
          instanceDate={selectedInstanceDate}
          projects={projects}
          members={members}
          clients={clientsList}
          myUserId={myUserId}
          myBusinessRole={user?.business_role || null}
          onClose={() => setSelectedEventId(null)}
          onUpdate={handleUpdate}
          onOpenTask={(taskId) => { setSelectedEventId(null); setSelectedTaskId(taskId); }}
          onLocalPatch={(patch) => setEvents((prev) => prev.map((e) => (e.id === selectedEventId ? { ...e, ...patch } as CalendarEvent : e)))}
          onDelete={handleDelete}
          onCreateMeetingRoom={handleCreateMeetingRoom}
          gcalCanWrite={gcalCanWrite}
          workspaceCanWrite={workspaceCanWrite}
          personalCalWritable={personalConnected && personalCanWrite}
        />
      )}
      <DetailFallbackDrawer state={directEvent} onClose={() => setSelectedEventId(null)} />

      <PersonalEventDrawerHost
        selectedId={selectedPersonalId}
        events={personalEvents}
        businessId={bizId}
        onClose={() => setSelectedPersonalId(null)}
        setEvents={setPersonalEvents}
      />

      {showNewModal && (
        <NewEventModal
          key={newModalNonce}
          initialStart={newModalInitial}
          initialTitle={voiceSeed?.title}
          initialDescription={voiceSeed?.description}
          initialAllDay={voiceSeed?.allDay}
          projects={projects}
          initialProjectId={fromAction?.task.project_id ?? (voiceSeed?.form ? (voiceSeed.projectId ?? null) : projectId)}
          seed={voiceSeed?.form || null}
          businessId={bizId}
          fromTask={fromAction ? {
            linkedTask: { id: fromAction.task.id, title: fromAction.task.title },
            actionId: fromAction.can_perform ? fromAction.action.id : null,
            notice: <FromTaskBanner handoff={fromAction} linkFailed={fromActionFailed} />,
          } : null}
          onClose={() => { setShowNewModal(false); setVoiceSeed(null); setFromAction(null); }}
          onCreate={handleCreate}
        />
      )}

      {errorMsg && (
        <ErrorToast onClick={() => setErrorMsg(null)}>{errorMsg}</ErrorToast>
      )}
      {/* #242 — 일정은 저장됐고 Meet 링크만 실패한 경우. 자동 소거 없이 클릭으로만 닫힌다. */}
      {meetWarnMsg && (
        <MeetWarnToast role="status" onClick={() => setMeetWarnMsg(null)}>{meetWarnMsg}</MeetWarnToast>
      )}
      {loading && <LoadingBar />}
    </CalendarFrame>
  );
};

export default QCalendarPage;

// ── styled ──
const ActionsRow = styled.div`
  display: flex; align-items: center; gap: 8px;
  @media (max-width: 640px) { gap: 6px; }
`;
const NewEventBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 0 12px; height: 32px; border-radius: 8px; font-size: 0.8125rem; font-weight: 600;
  background: #14B8A6; color: #fff; border: none; cursor: pointer; white-space: nowrap;
  &:hover { background: #0F766E; }
  @media (max-width: 640px) { width: 32px; padding: 0; }
`;
const NewEventIcon = styled.svg`
  width: 16px; height: 16px; flex-shrink: 0;
`;
const NewEventText = styled.span`
  @media (max-width: 640px) { display: none; }
`;

const Toolbar = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 6px 0 14px;
`;
const ToolbarLeft = styled.div`
  display: flex; align-items: center; gap: 6px; min-width: 0;
  @media (max-width: 640px) { gap: 4px; }
`;
// 폰 — 보기 고르기(아젠다·월·주·일)가 년/월 줄 오른쪽 끝에 선다
const ToolbarEnd = styled.div` margin-left: auto; flex-shrink: 0; width: 92px; `;
const TodayBtn = styled.button`
  flex-shrink: 0; white-space: nowrap;
  padding: 6px 12px; border: 1px solid #CBD5E1; border-radius: 6px;
  background: #fff; color: #0F172A; font-size: 0.78125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #F8FAFC; }
  @media (max-width: 640px) { padding: 6px 10px; }
`;
// #193 — day 뷰 전용 월 복귀 버튼. teal 액센트로 "여기서 나가는 길"임을 눈에 띄게.
const BackToMonthBtn = styled.button`
  display: inline-flex; align-items: center; gap: 4px;
  padding: 6px 10px 6px 8px; border: 1px solid #5EEAD4; border-radius: 6px;
  background: #F0FDFA; color: #0F766E; font-size: 0.78125rem; font-weight: 600; cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
  &:hover { background: #CCFBF1; border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  svg { flex-shrink: 0; }
`;
const NavIconBtn = styled.button`
  flex-shrink: 0; width: 30px; height: 30px; border: 1px solid #CBD5E1; border-radius: 6px;
  background: #fff; color: #475569; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  &:hover { background: #F8FAFC; color: #0F172A; }
`;
const HeaderTitle = styled.h2`
  margin: 0 10px 0 10px; font-size: 1.125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.3px;
  white-space: nowrap; flex-shrink: 0;
  @media (max-width: 640px) { font-size: 1rem; margin: 0 4px; }
`;
const ViewWrap = styled.div<{ $agenda?: boolean; $embedded?: boolean }>`
  height: calc(100vh - 60px - 56px - 40px); min-height: 520px;
  display: flex;
  ${({ $embedded }) => $embedded && 'height: auto; flex: 1; min-height: 360px;'} /* 프로젝트 탭 — 상자(ProjectTabFull)가 높이를 정한다 */
  /* #133 아젠다: 고정 높이 대신 문서 흐름으로(PageShell Body 가 스크롤). 그리드 뷰만 고정 높이 유지. */
  ${({ $agenda }) => $agenda && `
    height: auto; min-height: 0; display: block;
  `}
`;
const ErrorToast = styled.div`
  position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
  padding: 10px 16px; border-radius: 8px;
  background: #FEE2E2; color: #B91C1C; font-size: 0.8125rem; font-weight: 500;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12); cursor: pointer;
  z-index: 80;
`;
// #242 — 경고(조치 필요)는 에러(실패)와 톤을 구분한다. Warning 색 + errorMsg 위에 쌓이도록 bottom 을 띄운다.
const MeetWarnToast = styled.div`
  position: fixed; bottom: 64px; left: 50%; transform: translateX(-50%);
  max-width: min(560px, calc(100vw - 32px));
  padding: 10px 16px; border-radius: 8px;
  background: #FFFBEB; color: #92400E; border: 1px solid #FDE68A;
  font-size: 0.8125rem; font-weight: 500; line-height: 1.5;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12); cursor: pointer;
  z-index: 80;
`;
const LoadingBar = styled.div`
  position: fixed; top: 0; left: 0; right: 0; height: 2px;
  background: linear-gradient(90deg, transparent, #14B8A6, transparent);
  background-size: 200% 100%;
  animation: pqLoading 1.2s linear infinite;
  @keyframes pqLoading { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
  z-index: 100;
`;
