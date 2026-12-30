import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import PageShell from '../../components/Layout/PageShell';
import OnboardingChecklist from '../../components/Onboarding/OnboardingChecklist';
import AttendanceWidget from '../../components/Attendance/AttendanceWidget';
import HelpDot from '../../components/Common/HelpDot';
import InsightCards from '../../components/Common/InsightCards';
import TodoList from '../../components/Dashboard/TodoList';
import TodayReview from '../../components/Dashboard/TodayReview';
import OpenTaskPopoutButton from '../../components/QTask/OpenTaskPopoutButton';
import DailyStartModal from '../../components/Focus/DailyStartModal';
import CandidateInbox from '../../components/Candidates/CandidateInbox';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
// 상담 목록과 **같은 변환·같은 등록 함수**를 쓴다 — 베끼면 두 화면이 갈라진다
import { inquiryItemOfDrawer, inquiryViewOf } from '../../utils/saleInquiryView';
// ★ 2026-11-02 — 상세 패널 넷은 **열 때** 받는다. 확인필요는 앱이 처음 여는 화면인데, 닫혀 있는 업무 상세가
//   편집기 엔진(tiptap·코드 강조)까지 끌고 와 첫 화면에서 약 0.8MB 를 더 받고 해석했다(태블릿·앱 첫 실행 느림).
//   업무 상세는 첫 화면이 자리 잡은 뒤 lib/routePrefetch 가 쉬는 틈에 미리 받아 둔다.
const TaskDetailDrawer = lazyRetry(() => import('../../components/QTask/TaskDetailDrawer'));
const EventDrawer = lazyRetry(() => import('../../pages/QCalendar/EventDrawer'));
const ClientPanel = lazyRetry(() => import('../../components/QSale/ClientPanel'));
const ClientAddDrawer = lazyRetry(() => import('../../components/Clients/ClientAddDrawer'));
import { tabStore } from '../../stores/tabStore';
import type { SaleInboxItem } from '../../services/sale';
import { fetchTodo } from '../../services/dashboard';
import type { TodoItem, TodoResponse } from '../../services/dashboard';
import type { CalendarEvent } from '../../pages/QCalendar/types';
import { updateEvent, deleteEvent, createMeetingRoom } from '../../services/calendar';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import { landOnWorkspace } from '../../services/workspaceSync';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { cacheKey, readCache, hasCache, writeCache } from '../../lib/pageCache';
import { joinRoom, leaveRoom, onSocket, getSocket } from '../../services/socket';
import { pickableMembers } from '../../utils/pickableMembers';
import { lazyRetry } from '../../utils/lazyWithRetry';
import { useTaskDrawerWidth } from '../../hooks/useDrawerWidth';

interface MemberOpt { user_id: number; name: string; }

// 인박스 탭 분류 — Q knowledge 패턴 (전체 / 업무 / 서명 / 청구).
// "전체" 가 default 로 priority 그룹 통합 뷰 유지. 카테고리 탭은 좁히기 용도.
type InboxTab = 'all' | 'work' | 'mail' | 'sale' | 'chat' | 'signature' | 'billing';
const TYPE_TO_TAB: Record<string, Exclude<InboxTab, 'all'>> = {
  // 업무 후보(task_candidate)는 여기 없다 — «당장 할 일» 목록이 아니라 맨 위 «업무 후보» 갈래에만 나온다(2-C R10).
  //   서버도 items 에 싣지 않는다(routes/dashboard.js actionAll).
  task: 'work', event: 'work', invite: 'work', mention: 'work',
  // 휴가 승인 — 여기 없으면 탭 분류에서 떨어져 목록에서 사라진다(상태값 규약)
  leave: 'work',
  // 메일은 별도 탭 — "답장하면 끝" 인 1회성 액션이라 확인 필요에 들어온다
  email: 'mail',
  // 채팅 (2026-09-15, Irene: "Talk 안에 안읽은 메시지도 확인필요에 나와야지").
  //   ★ 옛 주석은 "채팅과 달리" 라며 채팅을 뺐었다 — 뒤집힌 결정이다. 메일이 들어오는데
  //     채팅이 안 들어올 이유가 없다(둘 다 "누가 말을 걸었고 내가 답해야 한다").
  //     노이즈는 **방 단위로 세서** 막는다 — 서버 collectChats 가 방 1개 = 항목 1개로 만든다.
  chat: 'chat',
  // Q sale — 영업은 업무와 성격이 다르다(고객을 향한 응답·확인). 여기 없으면 'all' 탭 그룹이
  //   undefined 로 떨어져 **목록에서 조용히 사라진다**(상태값 규약).
  sale: 'sale',
  // 상담 신청(창구 P2) — 영업 탭. 여기 없으면 탭 분류에서 떨어져 목록에서 사라진다.
  booking: 'sale',
  signature: 'signature',
  invoice: 'billing', payment_notify: 'billing', tax_invoice: 'billing',
  invoice_draft: 'billing',
  planq_subscription: 'billing',  // PlanQ 구독 청구 (owner 가 받는 플랫폼 청구)
};
const TAB_LIST: InboxTab[] = ['all', 'work', 'mail', 'sale', 'chat', 'signature', 'billing'];
// 탭이 기대는 메뉴 — 그 메뉴가 «없음» 인 멤버에게는 빈 탭을 세우지 않는다(2026-12-28).
//   업무·서명은 메뉴와 상관없이 나에게 직접 온 것이라 여기 없다.
const TAB_MENU: Partial<Record<InboxTab, string>> = { mail: 'qmail', sale: 'qsale', chat: 'qtalk', billing: 'qbill' };

const TodoPage: React.FC = () => {
  const { t } = useTranslation('dashboard');
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const bizId = user?.business_id ? Number(user.business_id) : null;
  const myId = user ? Number(user.id) : -1;
  const todayStr = new Date().toISOString().slice(0, 10);

  // 맨 위 두 갈래 — «당장 할 일»(기본) / «업무 후보» (2-C · PHASE2_2C_CANDIDATES_DESIGN.md R10). URL ?seg=candidates.
  //   고객 역할은 갈래 자체가 없다(후보는 내부 자산).
  const isClientRole = user?.business_role === 'client';
  const seg: 'action' | 'candidates' = useMemo(() => (
    !isClientRole && new URLSearchParams(location.search).get('seg') === 'candidates' ? 'candidates' : 'action'
  ), [location.search, isClientRole]);
  const setSeg = (next: 'action' | 'candidates') => {
    const sp = new URLSearchParams(location.search);
    if (next === 'action') sp.delete('seg'); else sp.set('seg', next);
    navigate(`${location.pathname}${sp.toString() ? `?${sp.toString()}` : ''}`, { replace: true });
  };
  const setActiveTab = (tab: InboxTab) => {
    const sp = new URLSearchParams(location.search);
    if (tab === 'all') sp.delete('tab'); else sp.set('tab', tab);
    navigate(`${location.pathname}${sp.toString() ? `?${sp.toString()}` : ''}`, { replace: true });
  };

  // 재진입 즉시 표시 — 지난 응답이 있으면 그것으로 그리고 시작한다(스피너 없이). 곧 아래 load()
  //   가 서버 값으로 덮어쓴다.
  // ★ 캐시 축은 **워크스페이스**다. 예전엔 'all' 이라 한 벌뿐이어서, 워크스페이스를 바꿔도
  //   **직전 워크스페이스의 인박스가 먼저 그려졌다**(load 가 덮어쓰기 전까지). 신고 그대로다.
  const inboxKey = cacheKey('inbox', user?.id, bizId);
  const [data, setData] = useState<TodoResponse | null>(() => readCache<TodoResponse>(inboxKey) ?? null);
  const [loading, setLoading] = useState(() => !hasCache(inboxKey));
  const [err, setErr] = useState<string | null>(null);

  const items = useMemo(() => data?.items || [], [data]);
  const counts = useMemo(() => {
    const c: Record<InboxTab, number> = { all: items.length, work: 0, mail: 0, sale: 0, chat: 0, signature: 0, billing: 0 };
    items.forEach((it) => { const grp = TYPE_TO_TAB[it.type]; if (grp) c[grp] += 1; });
    return c;
  }, [items]);
  // 보이는 탭 — 고객에게는 메일·영업이 없고(2026-11-03 첫 길 점검 · Fable), 메뉴가 «없음» 인 멤버에게는 그 탭이 없다.
  //   단 서버가 실제로 준 항목이 있으면(예: 나에게 온 상담 신청) 남긴다 — 센 숫자가 갈 곳을 잃지 않게.
  const menuLevels = user?.menu_levels;
  const visibleTabs = useMemo(() => TAB_LIST.filter((tab) => {
    if (isClientRole) return tab !== 'mail' && tab !== 'sale';
    const menu = TAB_MENU[tab];
    return !(menu && menuLevels?.[menu] === 'none') || counts[tab] > 0;
  }), [isClientRole, menuLevels, counts]);
  // URL 싱크 — ?tab=work|mail|… (없거나 안 보이는 탭이면 'all')
  const activeTab: InboxTab = useMemo(() => {
    const q = new URLSearchParams(location.search).get('tab') as InboxTab | null;
    return q && visibleTabs.includes(q) ? q : 'all';
  }, [location.search, visibleTabs]);

  const [taskDrawerW, setTaskDrawerW] = useTaskDrawerWidth();
  const [members, setMembers] = useState<MemberOpt[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  // cross-workspace inbox: task 의 정확한 워크스페이스 bizId 추적 (default bizId 와 다를 수 있음)
  const [selectedTaskBizId, setSelectedTaskBizId] = useState<number | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  // ★ 2026-09-13 (Irene: "확인필요에서 영업 탭으로 나오는 리스트는 누르면 Q sale 상담탭에서 열리는
  //   우측패널을 열어줘… 업무상세 우측패널처럼 이용가능하게 맥락을 맞춰")
  //   이 페이지는 이미 업무·일정 상세를 **직접** 띄운다 — 영업도 같은 방식이어야 맥락이 맞는다.
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [selectedClientBizId, setSelectedClientBizId] = useState<number | null>(null);
  // 아직 고객이 **아닌** 문의 — 같은 패널의 inquiry 분기로 연다(Irene 2026-09-13:
  //   "확인필요에서 영업 탭으로 나오는 리스트는 누르면 Q sale 상담탭에서 열리는 우측패널을 열어줘").
  //   서버가 패널이 그릴 값을 통째로 실어 보내므로 여기서 다시 조회하지 않는다.
  //   ★ 패널이 그리는 값(InquiryView)이 아니라 **행 그대로** 들고 있는다 —
  //     [고객으로 등록] 이 ref·이메일을 쓰기 때문이다. 그릴 때만 같은 변환을 통과시킨다.
  const [selectedInquiry, setSelectedInquiry] = useState<SaleInboxItem | null>(null);
  const [selectedInquiryBizId, setSelectedInquiryBizId] = useState<number | null>(null);
  // 등록·초대 실패는 패널 안에서 말한다(눌렀는데 아무 일도 없는 버튼을 만들지 않는다)
  const [panelNotice, setPanelNotice] = useState<string | null>(null);

  // silent=true 이면 skeleton 으로 되돌리지 않고 백그라운드 교체만. 드로어 내부 수정 후
  // 리스트를 업데이트할 때 뒤 리스트가 "깜빡"이지 않도록.
  // ★ **현재 워크스페이스만.** 예전엔 인자 없이 불러 서버가 속한 워크스페이스를 **전부 합쳤다**
  //   (routes/dashboard.js — business_id 생략 = cross-workspace 집계). 그래서 사이드바 배지
  //   (useInboxCount → fetchTodo(businessId), 현재 워크스페이스만)와 이 목록이 **다른 범위**를
  //   보고 있었고, 같은 화면에 두 숫자가 어긋나 있었다(CLAUDE.md 숫자 배지 계약 위반).
  //   Irene 2026-09-10: *"확인필요도 워크스페이스별로 다르게 나와야지. 절대 서로 데이터를
  //   공유하는게 아닌데."* — 범위의 정본은 **현재 워크스페이스**다.
  const load = useCallback((opts?: { silent?: boolean }) => {
    // 캐시로 이미 그려 놓았으면 skeleton 으로 되돌리지 않는다 — 그러면 "매번 로딩" 이 그대로다.
    if (!opts?.silent && !hasCache(inboxKey)) setLoading(true);
    fetchTodo(bizId ?? undefined)
      .then(res => { setData(res); writeCache(inboxKey, res); setErr(null); })
      .catch(e => { setErr(e.message || 'Failed'); })
      .finally(() => { if (!opts?.silent) setLoading(false); });
  }, [inboxKey, bizId]);

  // 오늘의 업무 리뷰도 같은 신호로 갱신한다 — 리스트만 새로 그리고 리뷰가 옛 숫자를 들고 있으면
  //   같은 화면에서 두 숫자가 어긋난다(CLAUDE.md §16 실시간 반영).
  const [reviewTick, setReviewTick] = useState(0);
  const silentLoad = useCallback(() => { setReviewTick((v) => v + 1); return load({ silent: true }); }, [load]);

  useEffect(() => { load(); }, [load]);

  // 실시간 sync — 워크스페이스 socket room 의 task/candidate/invoice 변경 받으면 silentLoad.
  // 사용자: "확인필요도 반영되는 족족 실시간으로 변경되어야 해"
  // socket join 은 data.workspaces 를 따라간다 — 이제 현재 워크스페이스 한 곳이다.
  // (목록이 다른 워크스페이스를 안 그리므로 그쪽 이벤트를 들을 이유도 없다 —
  //  memory `feedback_background_refresh_must_not_repaint`: 안 그리는 자원의 이벤트는 듣지 않는다.)
  const joinedRoomsRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    if (!user) return;
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; silentLoad(); }, 250);
    };
    // 재연결 시 활성 room 재조인은 공유 소켓(services/socket) connect 핸들러가 담당.
    const offs = [
      onSocket('task:new', debouncedReload),
      onSocket('task:updated', debouncedReload),
      onSocket('task:deleted', debouncedReload),
      onSocket('candidate:new', debouncedReload),
      onSocket('candidate:updated', debouncedReload),
      onSocket('invoice:new', debouncedReload),
      onSocket('invoice:updated', debouncedReload),
      onSocket('event:created', debouncedReload),
      onSocket('event:updated', debouncedReload),
      onSocket('event:deleted', debouncedReload),
      // Phase D — 서명/결제알림/세금계산서/PATCH 통합 신호
      onSocket('inbox:refresh', debouncedReload),
      onSocket('permissions:updated', debouncedReload),   // 내 메뉴 권한이 바뀌면 목록·탭도 새로고침 없이
      onSocket('conversation:care', debouncedReload),   // 내가 담당인 응대 중 문의(docs/QTALK_CARE_DESIGN.md)
    ];
    // N+35 — 같은 탭 안 안전망 (socket 지연/끊김 시 즉시 sync).
    // TaskDetailDrawer 의 workflow 액션 성공 시 즉시 dispatch.
    const onLocalRefresh = () => debouncedReload();
    window.addEventListener('inbox:refresh', onLocalRefresh);
    return () => {
      if (pending) window.clearTimeout(pending);
      window.removeEventListener('inbox:refresh', onLocalRefresh);
      // 모든 joined room leave
      for (const id of joinedRoomsRef.current) leaveRoom(`business:${id}`);
      joinedRoomsRef.current.clear();
      offs.forEach((off) => off());
    };
  }, [silentLoad, user?.id]);

  // 모바일 PWA background 복귀 시 missed events 회복
  useVisibilityRefresh(useCallback(() => {
    silentLoad();
    const s = getSocket();
    if (s && !s.connected) s.connect();
  }, [silentLoad]));

  // workspaces 변경 시 join/leave 동기화 — diff 만 joinRoom/leaveRoom.
  useEffect(() => {
    const wanted = new Set<number>((data?.workspaces || []).map(w => w.business_id));
    // default bizId 도 항상 포함 (workspaces 가 비어 있어도)
    if (bizId) wanted.add(bizId);
    const joined = joinedRoomsRef.current;
    // 새로 join 할 room
    for (const id of wanted) if (!joined.has(id)) { joinRoom(`business:${id}`); joined.add(id); }
    // 더 이상 없는 room 은 leave
    for (const id of Array.from(joined)) if (!wanted.has(id)) { leaveRoom(`business:${id}`); joined.delete(id); }
  }, [data?.workspaces, bizId]);

  // 드로어에 필요한 멤버 목록 로드
  useEffect(() => {
    if (!bizId) return;
    fetchMembers(bizId)
      .then(r => r.json())
      .then(j => {
        if (j.success) {
          setMembers(pickableMembers(j.data, undefined, { includeAi: true }).map(m => ({ user_id: m.user_id, name: m.name }))); // 빈 이름·초대 대기 행 제외(2026-11-12)
        }
      })
      .catch(() => { /* noop */ });
  }, [bizId]);


  const handleOpenDrawer = async (item: TodoItem) => {
    if (item.drawer?.kind === 'task') {
      // ★ drawer.id 는 문의 때문에 문자열도 될 수 있다 — 업무·고객은 숫자로 좁혀 쓴다
      setSelectedTaskId(Number(item.drawer.id));
      // cross-workspace: item.workspace.business_id 우선, 없으면 default bizId
      setSelectedTaskBizId(item.workspace?.business_id ?? bizId);
    } else if (item.drawer?.kind === 'client') {
      setSelectedClientId(Number(item.drawer.id));
      setSelectedClientBizId(item.workspace?.business_id ?? bizId);
    } else if (item.drawer?.kind === 'inquiry') {
      // 아직 고객이 아닌 문의 — 상담 목록과 **같은 변환·같은 패널**로 연다.
      //   서버가 값을 통째로 실어 보내므로 여기서 다시 조회하지 않는다(두 화면이 어긋날 자리를 없앤다).
      const it = inquiryItemOfDrawer(item.drawer);
      if (!it) return;              // 모양이 안 맞으면 빈 패널을 띄우지 않는다
      setPanelNotice(null);
      setSelectedInquiry(it);
      setSelectedInquiryBizId(item.workspace?.business_id ?? bizId);
    } else if (item.drawer?.kind === 'event' && bizId) {
      const eventBizId = item.workspace?.business_id ?? bizId;
      try {
        const r = await apiFetch(`/api/calendar/by-business/${eventBizId}/${item.drawer.id}`);
        const j = await r.json();
        if (j.success) setSelectedEvent(j.data as CalendarEvent);
      } catch { /* noop */ }
    }
  };

  // 문의를 고객으로 등록 — 상담 목록과 **같은 드로어**(고객 추가 · 기본 «추가», «초대» 는 받는 주소 확인 뒤).
  //   2026-10-23 옛 «문의 행 + 곧바로 초대 메일» 을 바꿨다(docs/CLIENT_ADD_INVITE_DESIGN.md §4).
  const [registerOpen, setRegisterOpen] = useState(false);
  const handleInquiryRegister = () => { setPanelNotice(null); setRegisterOpen(true); };
  const onInquiryRegistered = (clientId: number | null) => {
    const biz = selectedInquiryBizId ?? bizId;
    // 등록되면 더는 문의가 아니다 — 확인 필요 목록에서도 빠진다
    silentLoad();
    // ★ 페이지로 튕기지 않는다. 방금 만든 고객을 **같은 자리**의 패널로 이어 보여준다.
    if (clientId && biz) {
      setSelectedInquiry(null);
      setSelectedInquiryBizId(null);
      setSelectedClientId(clientId);
      setSelectedClientBizId(biz);
    }
  };

  // 드로어 닫기에서는 refetch 하지 않는다.
  // 실제로 데이터가 바뀐 경우에만 onRefresh 콜백으로 silentLoad 호출 (뒤 리스트 유지).
  const closeTaskDrawer = () => { setSelectedTaskId(null); setSelectedTaskBizId(null); };
  const closeEventDrawer = () => { setSelectedEvent(null); };

  // 초대 수락 — 시작하기 화면(/welcome)과 같은 문(POST /api/me/invites/:type/:id/accept).
  //   ★ 2026-12-05 (UX 점검 A1): 여태 «지금은 UI 제거만» 이라 줄만 지우고 서버를 안 불렀다 — 새로고침하면 돌아오고 멤버도 안 됐다.
  //   실패(이메일 미인증·자리 없음·만료)는 이유를 말해 주는 시작하기 화면으로 보낸다 — 같은 안내를 여기 다시 그리지 않는다.
  //   «거절» 은 없앴다: 서버에 거절이 없고(시작하기 화면에도 없다) 화면에서만 지우면 다시 돌아오는 거짓 동작이었다.
  const handleInviteAction = async (item: TodoItem) => {
    const m = /^invite-(member|client)-(\d+)$/.exec(String(item.id));
    if (!m) return;
    const type = m[1] === 'member' ? 'workspace_member' : 'workspace_client';
    try {
      const r = await apiFetch(`/api/me/invites/${type}/${m[2]}/accept`, { method: 'POST' });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j?.success) {
        const to = typeof j.data?.redirect === 'string' && j.data.redirect.startsWith('/') ? j.data.redirect : '/dashboard';
        if (user) landOnWorkspace(user.id, j.data?.business_id);
        window.location.assign(to);   // 새 워크스페이스 소속으로 앱을 다시 띄운다(시작하기 화면과 같은 동작)
        return;
      }
    } catch { /* 아래에서 안내 화면으로 */ }
    navigate('/welcome');
  };

  // ack/approve/complete 는 TaskDetailDrawer 가 단일 진입점으로 처리.
  // (인박스 행 액션 버튼 제거 후 drawer 만 사용 — UX 단순화)

  // EventDrawer 콜백들
  // Update 는 변경 범위 (제목·시간·참석자 응답 등) 가 넓어 targeted 로 일관 처리 어려움 → silentLoad.
  // Delete 는 해당 event 의 모든 파생 item (respond/attend 복수) 을 로컬에서 제거 (targeted).
  const handleEventUpdate = async (
    patch: Partial<CalendarEvent>,
    options?: { scope?: 'single' | 'future' | 'all'; recurrence_id?: string },
  ) => {
    if (!bizId || !selectedEvent) return;
    const scope = options?.scope || 'all';
    const fullPatch = options?.recurrence_id
      ? { ...patch, recurrence_id: options.recurrence_id, from_date: options.recurrence_id }
      : patch;
    // ★ 2026-09-11 — 조회는 일정의 워크스페이스로 하고 수정·삭제는 현재 워크스페이스로 해 갈라져 있었다(감사 ② C-2).
    //   일정 자신의 business_id 하나로 맞춘다.
    const next = await updateEvent(selectedEvent.business_id || bizId, selectedEvent.id, fullPatch, scope);
    // 저장 응답은 조회보다 좁다 — 덧입힌다(통째 대입하면 상세에서 값이 사라진다)
    setSelectedEvent((prev) => (prev ? { ...prev, ...next } : next));
    silentLoad();
  };
  // 삭제 확인 줄에서 고른 범위·고객 취소 안내(CancelMailNote)를 그대로 넘긴다 — 버리면 «보낸다» 고 적고 0통이 된다(2026-12-14 Fable 검증).
  const handleEventDelete = async (options?: { scope?: 'single' | 'future' | 'all'; recurrence_id?: string; notify?: { client_mail: true; confirmed: Array<{ client_id: number; email: string }> } }) => {
    if (!bizId || !selectedEvent) return;
    const eventId = selectedEvent.id;
    await deleteEvent(selectedEvent.business_id || bizId, eventId, options?.scope || 'all', options?.recurrence_id, options?.notify);
    setSelectedEvent(null);
    setData(prev => {
      if (!prev) return prev;
      const keep = prev.items.filter(i => i.drawer?.kind !== 'event' || i.drawer.id !== eventId);
      const removed = prev.items.length - keep.length;
      const nextCounts = { ...prev.counts };
      prev.items
        .filter(i => i.drawer?.kind === 'event' && i.drawer.id === eventId)
        .forEach(i => { nextCounts[i.priority] = Math.max(0, (nextCounts[i.priority] || 0) - 1); });
      return { ...prev, items: keep, total: Math.max(0, prev.total - removed), counts: nextCounts };
    });
  };
  const handleEventCreateMeetingRoom = async () => {
    if (!bizId || !selectedEvent) return;
    const next = await createMeetingRoom(selectedEvent.business_id || bizId, selectedEvent.id);
    setSelectedEvent(next);
  };

  // 맨 위 두 갈래 — 숫자는 서버(actionCount·candidateCount)가 준 그대로. 합 = 머리 숫자(total)
  const segToggle = (
    <SegmentedToggle role="tablist" aria-label={t('todo.seg.label', '확인 필요 갈래') as string}>
      <SegBtn type="button" role="tab" aria-selected={seg === 'action'} $active={seg === 'action'}
        data-testid="todo-seg-action" onClick={() => setSeg('action')}>
        {t('todo.seg.action', '당장 할 일')}<SegCount>{data?.actionCount ?? (data ? data.total : '')}</SegCount>
      </SegBtn>
      <SegBtn type="button" role="tab" aria-selected={seg === 'candidates'} $active={seg === 'candidates'}
        data-testid="todo-seg-candidates" onClick={() => setSeg('candidates')}>
        {t('todo.seg.candidates', '업무 후보')}<SegCount>{data?.candidateCount ?? 0}</SegCount>
      </SegBtn>
    </SegmentedToggle>
  );

  return (
    <PageShell
      title={t('todo.title')}
      count={data?.total}
      actions={isClientRole ? undefined : <OpenTaskPopoutButton />}
      helpDot={
        <HelpDot variant="pill" askCue={t('todo.help.cuePrefill') as string} topic="todo">
          {t('todo.help.body')}
        </HelpDot>
      }
    >
      {/* #208 — 모바일에서는 사이드바가 접히므로 출퇴근을 첫 화면 최상단에 둔다.
          앱 열기 → 1탭으로 출근이 목표라 데스크탑에서는 감춘다(사이드바 위젯과 중복). */}
      <MobileAttendance><AttendanceWidget variant="card" /></MobileAttendance>
      {/* 팀 적응 단계 (2026-10-09) — 로그인하면 이 화면(확인 필요)으로 온다. 대시보드에만 두면 처음 온 사람이 못 본다
          (Irene 2026-10-11: "처음시작하는 사람의 워크스페이스에 제대로 나와?"). 같은 컴포넌트 · 다 하면·닫으면 사라진다. */}
      <OnboardingChecklist businessId={bizId} variant="inbox" />
      {/* 오늘의 업무 리뷰 (Context Center) — Irene 2026-08-24.
          아래 목록이 "행동" 이라면 이건 "맥락" 이다. 접힌 채로 시작하고, 접혀 있어도 요약 숫자는 보인다. */}
      {!isClientRole && <TodayReview businessId={bizId} refreshKey={reviewTick} />}
      {/* 업무 후보 갈래(+ 범위 토글)는 CandidateInbox 가 같은 줄에 함께 그린다 — Irene 2026-12-08 «필터처럼 한 줄» */}
      {!isClientRole && !(seg === 'candidates' && bizId) && <SegRow>{segToggle}</SegRow>}
      {seg === 'candidates' && bizId ? (
        <CandidateInbox
          businessId={bizId}
          myUserId={myId}
          canSeeAll={user?.business_role === 'owner' || user?.business_role === 'admin'}
          members={members}
          leading={isClientRole ? undefined : segToggle}
          onRegistered={() => { silentLoad(); }}
          onOpenTask={(taskId) => { setSelectedTaskId(taskId); setSelectedTaskBizId(bizId); }}
        />
      ) : (() => {
        const filtered = activeTab === 'all'
          ? items
          : items.filter((it) => TYPE_TO_TAB[it.type] === activeTab);
        return (
          <>
            <TabBar role="tablist">
              {visibleTabs.map((tab) => (
                <TabBtn key={tab} role="tab" type="button" data-testid={`todo-tab-${tab}`} aria-selected={activeTab === tab}
                  $active={activeTab === tab} onClick={() => setActiveTab(tab)}>
                  <span>{t(`todo.tab.${tab}`, {
                    all: '전체', work: '업무', mail: '메일', sale: '영업', chat: '채팅', signature: '서명', billing: '청구',
                  }[tab])}</span>
                  {counts[tab] > 0 && <Count $active={activeTab === tab}>{counts[tab]}</Count>}
                </TabBtn>
              ))}
            </TabBar>
            {/* "전체"·"업무" 탭 — 지연 업무 / 다가오는 일정 인사이트. signature/billing 탭은 무관해서 가림 */}
            {(activeTab === 'all' || activeTab === 'work') && <InsightCards businessId={bizId ?? null} />}
            {/* "서명" 탭 활성 시 — pending 만 보이는 인박스라 전체 history archive 진입점 노출 */}
            {activeTab === 'signature' && (
              <ArchiveHint>
                <ArchiveHintText>{t('todo.signaturesHint', '여기에는 액션 필요한 서명만 보여요. 전체 history 는')}</ArchiveHintText>
                <ArchiveLink to="/signatures/received">
                  {t('todo.signaturesArchive', '받은 서명 archive')} →
                </ArchiveLink>
              </ArchiveHint>
            )}
            {err
              ? <div style={{ padding: 20, color: '#B91C1C' }}>{err}</div>
              : <TodoList
                  items={filtered}
                  /* 전체 탭에서는 업무·메일·서명·청구로 묶어 보여준다 (무엇에 대한 일인지 먼저 보인다).
                     한 카테고리만 보는 탭에서는 그 제목이 군더더기 → 우선순위(긴급·오늘…)로 묶는다. */
                  groupBy={activeTab === 'all' ? 'category' : 'priority'}
                  /* 가려진 건수는 **전체 탭에서만** 말한다 — 다른 탭은 이미 자기 종류만 보고 있어
                     "외 N건" 이 어느 종류의 것인지 알 수 없다. */
                  hiddenCount={activeTab === 'all' ? (data?.hidden || 0) : 0}
                  hideHeader
                  loading={loading}
                  onOpenDrawer={handleOpenDrawer}
                  onInviteAction={handleInviteAction}
                />}
          </>
        );
      })()}

      <Suspense fallback={null}>
      {selectedTaskId !== null && (selectedTaskBizId ?? bizId) !== null && (
        <TaskDetailDrawer
          taskId={selectedTaskId}
          bizId={(selectedTaskBizId ?? bizId) as number}
          myId={myId}
          todayStr={todayStr}
          members={members}
          width={taskDrawerW}
          onWidthChange={setTaskDrawerW}
          onClose={closeTaskDrawer}
          onRefresh={silentLoad}
          onDuplicated={(newId)=>{ setSelectedTaskId(newId); silentLoad(); }}
        />
      )}

      {selectedClientId !== null && (selectedClientBizId ?? bizId) !== null && (
        <ClientPanel
          businessId={(selectedClientBizId ?? bizId) as number}
          clientId={selectedClientId}
          notice={panelNotice}
          onClose={() => { setSelectedClientId(null); setSelectedClientBizId(null); setPanelNotice(null); }}
          onChanged={silentLoad}
        />
      )}

      {/* 아직 고객이 아닌 문의 — Q sale 상담 탭에서 열리는 것과 **같은 패널**이다.
          화면을 따로 만들면 필드와 액션이 갈라진다(2026-09-12 박제). */}
      {selectedInquiry !== null && (selectedInquiryBizId ?? bizId) !== null && (
        <ClientPanel
          businessId={(selectedInquiryBizId ?? bizId) as number}
          clientId={null}
          inquiry={inquiryViewOf(selectedInquiry)}
          notice={panelNotice}
          onClose={() => { setSelectedInquiry(null); setSelectedInquiryBizId(null); setPanelNotice(null); }}
          /* 패널 안에서 **첫 액션 자동 등록**이 일어나면 이 목록도 따라가야 한다 —
             안 붙이면 등록·기록을 했는데 확인 필요 숫자와 행이 그대로다 */
          onChanged={silentLoad}
          onRegister={handleInquiryRegister}
        />
      )}
      {selectedInquiry !== null && (selectedInquiryBizId ?? bizId) !== null && (
        <ClientAddDrawer
          open={registerOpen}
          onClose={() => setRegisterOpen(false)}
          businessId={(selectedInquiryBizId ?? bizId) as number}
          prefill={{ name: selectedInquiry.who || undefined, email: selectedInquiry.email || undefined, company: selectedInquiry.company?.name || undefined }}
          source={selectedInquiry.ref.kind !== 'client' ? { kind: selectedInquiry.ref.kind, id: selectedInquiry.ref.id } : null}
          onDone={onInquiryRegistered}
          onOpenExisting={(cid) => tabStore.openInNewTab(`/sale/${cid}`)}
        />
      )}

      {selectedEvent && (
        <EventDrawer
          event={selectedEvent}
          myUserId={myId}
          myBusinessRole={user?.business_role || null}
          onClose={closeEventDrawer}
          onUpdate={handleEventUpdate}
          onDelete={handleEventDelete}
          onCreateMeetingRoom={handleEventCreateMeetingRoom}
          gcalCanWrite={false}
          workspaceCanWrite={false}
        />
      )}
      </Suspense>
      {/* 업무 흐름 — 오늘 시작 안내 모달 (focus_enabled + daily_prompt true 일 때만) */}
      <DailyStartModal />

    </PageShell>
  );
};

export default TodoPage;

// 두 갈래 — 공용 연회색 알약(segmentedToggle). 폰은 전체 폭 50/50 · 터치 44(R10)
const SegRow = styled.div`
  display: flex; margin-bottom: 12px;
  @media (max-width: 640px) {
    & > div { width: 100%; height: 44px; }
  }
`;
const SegBtn = styled(SegmentedBtn)`
  gap: 6px;
  @media (max-width: 640px) { flex: 1 1 0; }
`;
const SegCount = styled.span`
  font-variant-numeric: tabular-nums; font-weight: 700; color: inherit; opacity: 0.85;
`;
const TabBar = styled.div`
  display: flex; gap: 4px;
  padding: 0 4px;
  border-bottom: 1px solid #E2E8F0;
  margin-bottom: 16px;
  overflow-x: auto;
  &::-webkit-scrollbar { display: none; }
`;
const TabBtn = styled.button<{ $active: boolean }>`
  display: inline-flex; align-items: center; gap: 6px;
  padding: 10px 14px;
  background: transparent; border: none;
  border-bottom: 2px solid ${p => p.$active ? '#14B8A6' : 'transparent'};
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  font-size: 0.8125rem; font-weight: ${p => p.$active ? 700 : 500};
  cursor: pointer; white-space: nowrap;
  transition: color 0.15s;
  &:hover { color: #0F172A; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.3); outline-offset: -2px; }
`;
const Count = styled.span<{ $active: boolean }>`
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 20px; padding: 1px 7px;
  font-size: 0.6875rem; font-weight: 700;
  background: ${p => p.$active ? '#14B8A6' : '#E2E8F0'};
  color: ${p => p.$active ? '#FFFFFF' : '#64748B'};
  border-radius: 999px;
`;
const ArchiveHint = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: #F0FDFA;
  border: 1px solid #CCFBF1;
  border-radius: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
`;
const ArchiveHintText = styled.span`
  font-size: 0.75rem;
  color: #334155;
`;
const ArchiveLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  font-weight: 700;
  color: #0F766E;
  text-decoration: none;
  &:hover { text-decoration: underline; }
`;

// #208 — 폰·태블릿 세로에서만. 데스크탑은 사이드바 위젯이 같은 일을 한다.
const MobileAttendance = styled.div`
  display: none;
  @media (max-width: 1024px) { display: block; margin-bottom: 12px; }
`;
