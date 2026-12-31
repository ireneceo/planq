// TaskPopoutView — Q Task 팝아웃 창 본문 (Fable 설계 2026-07-28)
//
//   RightDock "열기 > Q Task" → window.open('/task-popout') 안에서 마운트된다.
//   QTaskPage(3418줄, URL 접점 27곳)를 embedded 로 이식하지 않고 **전용 경량 뷰**를 둔 이유:
//     - 폭 520px 창에 워크스페이스 탭·주간 리포트·템플릿까지 든 풀 페이지는 맞지 않는다.
//     - QTaskPage 의 navigate/setSearchParams 를 하나라도 놓치면 팝아웃이 /tasks 로 튕긴다
//       (QTalkStandalonePage 주석에 기록된 그 회귀).
//   데이터는 기존 실 API `GET /api/tasks/my-week` 그대로 — 신규 백엔드 0, mock 0.
//   행 클릭 → TaskDetailDrawer (TodoPage 와 동일한 마운트 방식) 로 상세·상태변경까지 이 창에서 끝난다.
//
//   CLAUDE.md §16 실시간 4요소를 처음부터 구현한다:
//     (a) business room join  (b) 백엔드 broadcast(기존 task:*)  (c) listener + 250ms debounce silentLoad
//     (d) useVisibilityRefresh  (+ 같은 창 안전망 window 'inbox:refresh')
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Badge,
  Body,
  Center,
  EmptyLine,
  EmptyTitle,
  GoMainBtn,
  ErrText,
  Head,
  HeadMeta,
  HeadRight,
  HeadIconBtn,
  List,
  MetaChip,
  MetaDue,
  FocusSlot,
  FocusTime,
  RetryBtn,
  Row,
  RowErr,
  RowInner,
  RowLead,
  RowMain,
  RowMeta,
  RowTitle,
  RowTop,
  TagGroupHead,
  TagSlot,
  DoneFilterLabel,
  PrioGapHint,
  DragSlot, DragHandle, DragGrip, PopoutCueSlot,
  Wrap,
  CompactList, StatusDot, CompactProject, DensityIcon,
} from './TaskPopoutView.styles';
import { usePopoutDensity, COMPACT_TEXT_CODES } from './usePopoutDensity';

import { inTodaySet, isUnackedRequestToMe } from '../../utils/todayTaskSet';
import { detectBrowserTz, dateStrInTz } from '../../utils/timezones';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useFocusControl } from '../../hooks/useFocusControl';
import PopoutFocusButton from './PopoutFocusButton';
import { LiveStatusText } from './TaskRowFocusCell';
import PopoutQuickAction from './PopoutQuickAction';
import { joinRoom, leaveRoom, onSocket, getSocket } from '../../services/socket';
import { useVerticalReorder } from '../Common/useVerticalReorder';
import { usePopoutMyOrder } from './usePopoutMyOrder';
import TaskDetailDrawer, { type DrawerMemberOption } from './TaskDetailDrawer';
import PopoutUrgentBand, { type UrgentRequestItem } from './PopoutUrgentBand';
import PopoutInboxBand from './PopoutInboxBand';
import { STATUS_COLOR, displayStatus, getStatusLabel, type StatusCode } from '../../utils/taskLabel';
import { listSeenSuffix } from './reviewSeen';
import { getRoles, primaryPerspective } from '../../utils/taskRoles';
import TagChips, { type TaskTagLite } from './TagChips';
import TagQuickMenu from './TagQuickMenu';
import { quickActionFor, rowAckPending } from './popoutQuickAction';
import { useRowSubmit } from './useRowSubmit';
import { useQuickAction } from './useQuickAction';   // 행 퀵액션 실행(낙관 반영·행 단위 잠금)
import { useTaskTagDict } from './useTaskTagDict';
import TagManageModal from './TagManageModal';
import PopoutViewChips, { type PopoutView } from './PopoutViewChips';
import PopoutScopeTitle from './PopoutScopeTitle';
import PopoutSectionsMenu, { usePopoutSections, EMBEDDED_SECTION_DEFAULTS } from './PopoutSectionsMenu';
import PopoutQuickAdd from './PopoutQuickAdd';
import CueTaskBar from './CueTaskBar';
import { usePopoutQuickAdd } from './usePopoutQuickAdd';
import { useDesktopQuickMode } from './useDesktopQuickMode';
import { createTaskTag } from './createTaskTag';
// ★ bySortRule 은 이제 여기서 직접 안 쓴다 — bySelectedSort 가 마지막 tie-break 으로 그것을 부른다
//   (정본 사슬은 그대로 살아 있고, 이 화면은 '고른 정렬 → 사슬' 순서로만 본다).
import { buildQuickChoicesFromDict, bySelectedSort, byMyOrder, type PopoutSortKey, type OrderView, cmpNullLast } from './popoutSort';
import PopoutSortSelect, { usePopoutSort } from './PopoutSortSelect';
import { requestMainNavigate } from '../Common/PopoutBridge';
import ImportanceChip from './ImportanceChip';
import BatonChip from './baton/BatonChip';
import { pickableMembers } from '../../utils/pickableMembers';
import PopoutEmbedHead, { type PopoutEmbedded } from './PopoutEmbedHead';
import { isCollabOnlyFor, isCollaboratorOf } from '../../utils/taskPeople';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

interface PopoutTask {
  id: number;
  title: string;
  status: string;
  source?: string;
  request_ack_at?: string | null;
  assignee_id: number | null;
  created_by?: number;
  request_by_user_id?: number | null;
  planned_week_start?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  estimated_hours?: number | null;
  actual_hours?: number | null;
  progress_percent?: number;
  // my-week 가 서브쿼리로 실어 보낸다. MySQL COUNT 는 드라이버에 따라 문자열로 오므로 Number() 로 캐스팅해 쓴다.
  reviewer_count?: number | string | null;
  // 우선순위. DB 는 글로벌 단일 컬럼이라 갭(1,2,9)·중복(1,1,2)이 실재한다 — 표시는 항상 재인덱스한다.
  priority_order?: number | null;
  /** 직접 정렬(사람별·보기별) — /my-week 가 싣는다. docs/TASK_USER_ORDER_DESIGN.md */
  my_order?: Partial<Record<OrderView, number>> | null;
  /** #353 ⑤ 중요도 — 주간 랭킹 priority_order 와 다른 것. */
  priority_level?: 'low' | 'normal' | 'high' | 'urgent' | null;
  // my-week 가 실어 보낸다. getRoles 가 reviewer 관점을 메인과 같은 근거로 판정하게 하는 용도.
  reviewers?: Array<{ id?: number; user_id: number; state?: string; is_client?: boolean }>;
  // #250 — my-week 가 배치 2차 쿼리로 실어 보낸다. **이름 사전순 정렬된 상태**라 [0] 이 대표 태그다.
  tags?: TaskTagLite[] | null;
  /** 참조·함께 하는 사람(role) — my-week 가 싣는다(2026-12-05). 함께로 든 행에 «함께» 칩 */
  watchers?: Array<{ user_id: number; role?: string | null }> | null;
  /** 이어지는 업무 칩(서버 계산 locked/ready/slip) — my-week 가 싣는다(docs/TASK_BATON_DESIGN.md §6-3) */
  baton_state?: string | null; baton_reason?: string | null; baton_blocker?: { id?: number; title?: string; hidden?: boolean } | null;
  Project?: { id: number; name: string } | null;
}


const CLOSED = ['completed', 'canceled'];

interface TaskPopoutViewProps {
  /** 헤더 우측에 놓을 핀 토글 (QTaskStandalonePage 가 주입 — 핀 상태는 창이 소유한다) */
  pinSlot?: React.ReactNode;
  /** 폰 Q task «오늘·이번 주» 탭에 얹을 때(2026-11-18 Irene «모바일에서도 팝아웃에서 사용하듯 같은 형태») — PopoutEmbedHead 머리말 */
  embedded?: PopoutEmbedded;
}

const TaskPopoutView: React.FC<TaskPopoutViewProps> = ({ pinSlot, embedded }) => {
  const { t } = useTranslation('qtask');
  const { user } = useAuth();
  const bizId = user?.business_id ? Number(user.business_id) : null;
  const myId = user ? Number(user.id) : -1;
  // 태그 편집 권한 — 백엔드 PUT /api/tasks/:id/tags 의 canEdit 와 **같은 집합**이어야 한다
  //   (담당자 OR 작성자 OR owner OR admin OR platform_admin).
  //   여태 팝아웃은 담당자·작성자만 봐서, owner 인데도 "내가 컨펌자로 들어간 남의 업무" 행에는
  //   버튼이 아예 안 떴다 — 백엔드는 허용하는데 화면이 막고 있던 것(Irene 2026-08-23 "팝아웃에서
  //   여전히 안되는데"). 메인 리스트(canEditDatesFor)는 이미 owner/admin 을 포함하고 있었다.
  // 시작/중지 — 로직은 훅 하나로 뺐다(hooks/useFocusControl). 이 파일이 god-file 선(800줄)을 넘지 않게,
  //   그리고 나중에 다른 목록(대시보드 등)이 같은 컨트롤을 붙일 때 두 벌이 되지 않게.
  // ★ 시작 뒤 다시 읽기는 **조용히**(silentLoad) — load() 는 목록 전체를 «불러오는 중» 으로 갈아 끼워
  //   누르는 순간 화면이 하얗게 비고, 그 한 번이 실패하면 «업무를 불러오지 못했습니다» 로 통째 바뀌었다(2026-10-27 Irene).
  const focus = useFocusControl({ businessId: bizId, myId, onTaskChanged: (id, status) => {
    setTasks((prev) => prev.map((x) => (x.id === id ? { ...x, status } : x)));
    void silentLoad();
  } });

  const canEditTagsFor = useCallback((t: { created_by?: number | null; assignee_id?: number | null }) => (
    t.created_by === myId || t.assignee_id === myId
    || user?.business_role === 'owner' || user?.business_role === 'admin'
    || actsAsPlatformAdmin(user)
  ), [myId, user?.business_role, user?.platform_role]);
  // 로컬 기준 오늘 (toISOString 은 UTC 라 KST 자정 직후 전날로 밀린다).
  //   ★ 상수로 두면 팝아웃을 밤새 열어둔 사용자의 "오늘" 이 어제에 머문다 — 60초 타이머 + 복귀 시 재평가.
  const localToday = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [todayStr, setTodayStr] = useState<string>(localToday);
  const [wsTz, setWsTz] = useState<string | null>(null);  // 시간 기준 = 워크스페이스 tz (/my-week 정본, Irene 2026-08-24)
  const tzGuess = useMemo(() => detectBrowserTz(), []);   // 첫 렌더 폴백. 훅은 무조건 호출(조건부 금지)
  const effTz = wsTz || tzGuess;
  useEffect(() => {
    const sync = () => setTodayStr((p) => { const n = wsTz ? dateStrInTz(new Date(), wsTz) : localToday(); return n === p ? p : n; });
    const id = window.setInterval(sync, 60000);
    const onVis = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', onVis); };
  }, [wsTz]);

  const [tasks, setTasks] = useState<PopoutTask[]>([]);
  const { dict: tagDict, add: addTagToDict, reload: reloadTagDict } = useTaskTagDict(bizId);
  // 태그 사전 관리(이름 변경·삭제) — 리스트와 **같은 모달**을 쓴다(모양이 갈리지 않게).
  const [tagManageOpen, setTagManageOpen] = useState(false);
  /** /my-week 가 준 이번 주 월요일(YYYY-MM-DD). 퀵애드의 planned_week_start 정합 원천. */
  const [weekStart, setWeekStart] = useState<string | null>(null);
  const [members, setMembers] = useState<DrawerMemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [urgentReqs, setUrgentReqs] = useState<UrgentRequestItem[]>([]);   // 긴급 요청 띠 — my-week urgent_requests
  // ★ 2026-08-24 (Irene) — 기본은 **완료도 보이되 아래로**(Q Task 리스트와 같은 방식).
  //   옛 기본(숨김)은 완료를 누르는 순간 행이 사라져 "없어져버린다" 로 읽혔다.
  const [hideDone, setHideDone] = useState(false);
  const [sections, toggleSection] = usePopoutSections(embedded ? EMBEDDED_SECTION_DEFAULTS : undefined);   // 위쪽 세 칸 — 사람마다 기억
  const desktopQuick = useDesktopQuickMode();   // 데스크탑 단축키 창 — 입력 칸은 가려 두었어도 보이고 뜰 때마다 포커스
  const showDone = !hideDone;
  // #237·#258 — 오늘/이번 주 2탭. 팝아웃은 "오늘 해야 할 일" 도구로 쓰이므로 기본은 오늘.
  //   데이터는 /my-week 한 벌을 공유하고 탭은 **클라이언트 필터**다 — 새 요청·새 술어를 만들지 않는다.
  const [ownTab, setPopTab] = useState<'today' | 'week'>(() => {
    try { return localStorage.getItem('planq:taskPopout:tab') === 'week' ? 'week' : 'today'; } catch { return 'today'; }
  });
  const popTab = embedded ? embedded.tab : ownTab;   // 얹힌 화면에서는 범위를 주인(Q task 탭)이 정한다
  useEffect(() => { if (!embedded) try { localStorage.setItem('planq:taskPopout:tab', ownTab); } catch { /* ignore */ } }, [ownTab, embedded]);

  // #258 — 보기 기준은 **탭마다 따로** 기억한다. 원문이 탭별로 다른 디폴트를 지정했기 때문이다:
  //   "오늘의 내 업무에서는 태그별 보기를 디폴트로" / "이번 주 내 업무 탭에서는 마감일순을 디폴트로".
  //   한 벌로 공유하면 탭을 오갈 때마다 상대 탭의 디폴트가 파괴된다.
  const VIEW_KEY = (tab: 'today' | 'week') => `planq:taskPopout:view:${tab}`;
  const readView = (tab: 'today' | 'week'): PopoutView => {
    try {
      const v = localStorage.getItem(VIEW_KEY(tab));
      if (v === 'tag' || v === 'project' || v === 'due') return v;
    } catch { /* ignore */ }
    // 잠깐 있던 «내 순서» 보기(2026-10-12)는 없앴다 — 저장값 'mine' 은 여기서 탭 기본값으로 돌아간다.
    return tab === 'today' ? 'tag' : 'due';
  };
  const [viewMode, setViewMode] = useState<PopoutView>(() => readView(popTab));
  // 정렬 — 탭별로 기억된다. 상태·저장은 PopoutSortSelect 로 절출(god-file 래칫).
  //   그룹(태그별·프로젝트별)은 그대로 두고 **그 안쪽 순서**를 이 값이 정한다.
  const { sortKey, setSortKey } = usePopoutSort(popTab);
  const density = usePopoutDensity();   // 카드 / 촘촘히(한 줄) — 두 탭 공통. 얹힌 화면은 Q task 머리의 폰 밀도를 따른다
  const compact = embedded ? embedded.compact : density.compact;
  const ListEl = compact ? CompactList : List;
  // 탭이 바뀌면 그 탭이 기억한 보기로 갈아탄다(없으면 그 탭의 디폴트).
  useEffect(() => { setViewMode(readView(popTab)); }, [popTab]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(VIEW_KEY(popTab), viewMode); } catch { /* ignore */ } }, [popTab, viewMode]);

  // 응답 순서 가드 — 늦게 도착한 옛 응답이 새 목록을 덮어쓰지 않게 (#205 패턴)
  const seqRef = useRef(0);

  const fetchWeek = useCallback(async (silent: boolean) => {
    if (!bizId) return;
    const seq = ++seqRef.current;
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch(`/api/tasks/my-week?business_id=${bizId}`);
      // apiFetch 는 throw 하지 않는다 — res.ok 를 반드시 본다 (memory: apifetch_no_throw)
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      if (seq !== seqRef.current) return;   // stale 응답 폐기
      if (!json.success) throw new Error('failed');
      setTasks(json.data.tasks || []);
      setUrgentReqs(Array.isArray(json.data.urgent_requests) ? json.data.urgent_requests : []);
      // #258 퀵애드 — 이번 주 monday 는 **서버가 준 값**을 그대로 쓴다. 브라우저 tz 로 다시 계산하면
      //   weekTaskSet 술어(planned_week_start = monday **정확 일치**)와 어긋나 추가한 업무가
      //   그 자리에서 사라진다. 정합 원천은 하나여야 한다 (Fable 설계 C-5).
      if (json.data.week) setWeekStart(String(json.data.week));
      if (json.data.timezone) setWsTz(String(json.data.timezone));   // 워크스페이스 시간·오늘 정본
      if (json.data.today) setTodayStr(String(json.data.today));
      setError(false);
    } catch {
      if (seq !== seqRef.current) return;
      if (!silent) setError(true);          // silent 갱신 실패는 화면을 비우지 않는다
    } finally {
      if (seq === seqRef.current && !silent) setLoading(false);
    }
  }, [bizId]);

  const load = useCallback(() => fetchWeek(false), [fetchWeek]);
  const silentLoad = useCallback(() => fetchWeek(true), [fetchWeek]);

  useEffect(() => { load(); }, [load]);

  // ── 퀵애드 (#258 "바로 바로 추가") ─────────────────────────
  // 기본값은 **탭 문맥**이 정한다. 신규 라우트를 만들지 않고 기존 POST /api/tasks 를 그대로 쓴다
  //   (생성 권한·자동 컨펌자·socket broadcast·감사가 전부 행동 계층 createTask 안에 있다).
  //
  // ★ 게이트 정합 — 추가한 업무가 그 탭에 **남아 있어야** 한다(이전에 "추가 즉시 사라짐" 회귀가 났다):
  //   · 오늘 탭: due_date = 이 뷰의 todayStr → inTodaySet ②(due === today) 통과.
  //     주간 술어도 due_date 가 주 범위 안이라 함께 통과한다.
  //   · 이번 주 탭: planned_week_start = **서버가 준 weekStart** → weekTaskSet 정확 일치 통과.
  //     브라우저에서 monday 를 계산하면 tz 차이로 어긋난다 (Fable 설계 C-5).
  // #309 — "할일 입력할 때 태그/프로젝트도 같이 고를 수 있게".
  //   보기 기준이 바뀌면 고르는 대상도 바뀐다(태그별↔태그 / 프로젝트별↔프로젝트).
  //   기준이 바뀌면 이전 선택은 의미가 없으므로 아래 effect 에서 비운다.
  // 퀵애드 상태·생성은 usePopoutQuickAdd 로 뽑았다 (god-file 래칫 — 800줄).
  // 직접 정렬 — 서버 반영·끌기 저장·실시간(usePopoutMyOrder). 방금 만든 업무는 지금 보기의 맨 위로 붙인다.
  const myOrder = usePopoutMyOrder<PopoutTask>({ bizId, setTasks, silentLoad });
  const openInMyOrder = (view: OrderView) => tasks.filter((tk) => !CLOSED.includes(tk.status)).sort(byMyOrder(view)).map((tk) => tk.id);
  const orderViewRef = useRef<OrderView>('due');   // 퀵애드 콜백이 지금 보기를 읽는다(effView 는 아래에서 정해진다)
  const { quickPick, setQuickPick, quickDue, setQuickDue, quickStart, setQuickStart, quickAdd, projectDict } = usePopoutQuickAdd({
    bizId, myId, popTab, todayStr, weekStart, viewMode, silentLoad,
    onCreated: (newId, recentIds) => myOrder.placeOnTop(orderViewRef.current, newId, [...recentIds, ...openInMyOrder(orderViewRef.current)]),
  });

  // ── 퀵액션 (체크박스 완료처리) ─────────────────────────────
  // 중복 제출 가드는 전역 1건 — 더블클릭도, 다른 행 연타도 요청 1회 (UI_DESIGN_GUIDE §1.8).
  const { busyIds, rowErr, runAction } = useQuickAction({ setTasks, silentLoad });

  // 드로어에 필요한 멤버 목록
  useEffect(() => {
    if (!bizId) return;
    let cancelled = false;
    fetchMembers(bizId)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j?.success) return;
        setMembers(pickableMembers(j.data, undefined, { includeAi: true }).map((m) => ({ user_id: m.user_id, name: m.name }))); // 빈 이름·초대 대기 행 제외(2026-11-12)
      })
      .catch(() => { /* 멤버 목록은 부가 정보 — 실패해도 리스트는 뜬다 */ });
    return () => { cancelled = true; };
  }, [bizId]);

  // §16 (a)(c) — business room join + task 변경 listener (250ms debounce)
  useEffect(() => {
    if (!bizId) return;
    const room = `business:${bizId}`;
    joinRoom(room);
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; silentLoad(); }, 250);
    };
    const offs = [
      onSocket('task:new', debouncedReload),
      onSocket('task:updated', debouncedReload),
      onSocket('task:deleted', debouncedReload),
      onSocket('inbox:refresh', debouncedReload),
    ];
    // §16 (e) — 같은 창 안전망. TaskDetailDrawer 의 workflow 액션이 dispatch 한다.
    const onLocalRefresh = () => debouncedReload();
    window.addEventListener('inbox:refresh', onLocalRefresh);
    return () => {
      if (pending) window.clearTimeout(pending);
      window.removeEventListener('inbox:refresh', onLocalRefresh);
      offs.forEach((off) => off());
      leaveRoom(room);
    };
  }, [bizId, silentLoad]);

  // §16 (d) — background 복귀 / socket 끊김 회복
  useVisibilityRefresh(useCallback(() => {
    silentLoad();
    const s = getSocket();
    if (s && !s.connected) s.connect();
  }, [silentLoad]));

  // 리스트 재클릭 토글 (CLAUDE.md UI 규칙)
  // 얹힌 화면은 주인의 상세(주소 ?task= 싱크·재클릭 토글)로 연다 — 이 창의 상세를 따로 띄우지 않는다.
  const handleRow = (id: number) => (embedded ? embedded.onOpenTask(id) : setSelectedId((prev) => (prev === id ? null : id)));
  const activeId = embedded ? embedded.activeId : selectedId;
  const { requestSubmit, submitDialog } = useRowSubmit({ openDetailId: activeId ?? null, onSent: () => silentLoad(), onOpen: handleRow });

  // 우선순위 번호 버튼은 팝아웃에서 내렸다(2026-10-12 — 끌어 옮기는 «내 순서» 로 대체, priority_order 데이터·메인 번호는 그대로).


  // #250 — "태그기준대로 나열". 다대다라 정렬 키가 모호하므로 **대표 태그(사전순 최소)** 1키로 확정한다.
  //   백엔드 attachTagsTo() 가 이름순 정렬해 보내므로 tags[0] 이 대표다.
  //   ★ 이건 **행 순서만** 바꾼다. prioMap(우선순위 번호)은 절대 건드리지 않는다 —
  //     번호의 정본은 서버 재인덱스 집합이고, 보기 옵션이 번호에 닿으면 안 된다
  //     (QTaskPage 의 weekSet/filtered 분리와 같은 원칙. 이 저장소가 한 번 당한 사고다).
  //     따라서 태그순에서는 칩 번호가 행 순서와 어긋나 보일 수 있는데, 그게 정상이다.
  // 그룹 안쪽의 순서 — 사용자가 고른 값 하나가 정한다. «직접 정렬» 은 **보기마다 다른 순서**를 읽는다
  //   (Irene 2026-10-12: "태그별로 그룹핑된 상태에서 순서 달라야") — 그래서 보기가 인자다.
  const innerSort = (view: OrderView) => bySelectedSort(sortKey, view);
  const SORT_LABELS: Record<PopoutSortKey, string> = {
    recent: t('popout.sortRecent', '최신등록순') as string,
    due: t('popout.sortDue', '마감일순') as string,
    name: t('popout.sortName', '이름순') as string,
    stage: t('popout.sortStage', '업무단계순') as string,
    mine: t('popout.sortMine', '직접 정렬') as string,
  };

  const repTag = (tk: PopoutTask) => (tk.tags && tk.tags.length > 0 ? tk.tags[0].name : null);
  const repProject = (tk: PopoutTask) => (tk.Project?.name || null);

  // 묶음 순서 = 사람이 정한 순서(2026-11-06, Irene «태그별로 순서를 정할 수 있게 … 프로젝트도»).
  //   태그 = 워크스페이스 태그 사전 순서(태그 관리 창 ▲▼ → task_tags.sort_order) · 프로젝트 = 내 프로젝트 순서
  //   (별 먼저 → 프로젝트 목록에서 끈 순서, listProjects=orderProjectsForMe). 사전에 없으면 뒤, 그 안은 이름순.
  const tagRank = useMemo(() => new Map(tagDict.map((g, i) => [Number(g.id), i])), [tagDict]);
  const projectRank = useMemo(() => new Map(projectDict.map((p, i) => [Number(p.id), i])), [projectDict]);
  const rankTag = (tk: PopoutTask) => (tk.tags && tk.tags.length > 0 ? tagRank.get(Number(tk.tags[0].id)) ?? Infinity : Infinity);
  const rankProject = (tk: PopoutTask) => (tk.Project?.id != null ? projectRank.get(Number(tk.Project.id)) ?? Infinity : Infinity);

  // 그룹 보기 공통 — 그룹 키(null last) → 묶음 순위 → 이름 → 같은 그룹 안에서는 기존 사슬 그대로.
  const byGroup = (key: (tk: PopoutTask) => string | null, rank: (tk: PopoutTask) => number, view: OrderView) => (a: PopoutTask, b: PopoutTask): number => {
    const ka = key(a); const kb = key(b);
    if (ka && !kb) return -1;          // 그룹 없는 업무는 맨 뒤 (null last)
    if (!ka && kb) return 1;
    if (ka && kb) {
      const ra = rank(a); const rb = rank(b);
      if (ra !== rb) return ra < rb ? -1 : 1;
      const c = ka.localeCompare(kb);
      if (c !== 0) return c;
    }
    return innerSort(view)(a, b);
  };
  const byTagRule = byGroup(repTag, rankTag, 'tag');
  const byProjectRule = byGroup(repProject, rankProject, 'project');
  // 2026-09-08 — 잠깐 '전체'(그룹 없음)로 바꿨던 것을 '마감일별' 로 되돌린다.
  //   라벨과 동작을 **같이** 되돌려야 문구가 거짓말을 하지 않는다: 마감일이 먼저,
  //   같은 날짜 안쪽만 고른 정렬이 정한다(칩=나열 기준 / 셀렉트=그 안쪽 순서).
  const byDueRule = (a: PopoutTask, b: PopoutTask): number =>
    cmpNullLast(a.due_date, b.due_date) || innerSort('due')(a, b) || (a.id - b.id);

  // '태그별' 노출 기준 = **워크스페이스 태그 사전**. 목록 기준으로 재면 태그 붙은 업무가 완료되는
  //   순간 칩이 사라져 "기능이 없어졌다" 로 읽힌다(Irene 2026-08-23). 행에서 바로 붙일 수 있는 지금은
  //   목록이 비어도 살아있는 컨트롤이다. 사전 로드 전엔 옛 기준으로 OR.
  const hasAnyTag = useMemo(() => tagDict.length > 0 || tasks.some((tk) => (tk.tags?.length || 0) > 0),
    [tagDict.length, tasks]);
  // ★ 칩도 **사전** 기준이어야 한다 — 선택지를 워크스페이스 전체로 넓혔는데 칩만 목록 기준이면
  //   프로젝트가 붙은 업무가 목록에 없을 때 **칩이 없어 그 선택지에 닿을 수조차 없다**
  //   (태그가 정확히 그랬다: 칩은 사전, 선택지는 목록 → 칩은 있는데 고를 게 없었다. 이번엔 그 반대).
  const hasAnyProject = useMemo(() => projectDict.length > 0 || tasks.some((tk) => !!tk.Project?.name),
    [projectDict.length, tasks]);
  // 선택지에 없는 보기(태그 0개인데 'tag' 가 기억돼 있는 등)로 굳어 있으면 마감일별로 코어스한다.
  //   ★ 칩이 사라진 보기가 유효한 채로 남으면 사용자가 되돌릴 수단이 없다.
  //   ★ 정렬·그룹헤더·칩 하이라이트가 **모두 이 값 하나**를 봐야 한다 — viewMode 를 직접 읽는 소비처가
  //     하나라도 남으면 "칩은 마감일별인데 정렬은 태그별" 로 갈린다.
  const effView: PopoutView = (viewMode === 'tag' && !hasAnyTag) || (viewMode === 'project' && !hasAnyProject)
    ? 'due' : viewMode;

  // #309 — 선택지 계산은 popoutSort 로 절출(순수 함수). 규칙 설명도 그 파일에 있다.
  // 선택지 규칙은 popoutSort.buildQuickChoicesFromDict 한 곳 — 사전이 정본이다(2026-09-08 신고 2건).
  const quickChoices = useMemo(() => buildQuickChoicesFromDict(effView, tasks, tagDict, projectDict),
    [effView, tasks, tagDict, projectDict]);
  // 마감일별 기본값 — 이 탭이 뜻하는 날(오늘). 보기 기준이 바뀌면 다시 오늘로 되돌린다.
  useEffect(() => { setQuickDue(todayStr); setQuickStart(''); }, [todayStr, effView]);

  // 기준이 바뀌면 이전 선택은 뜻이 달라진다(태그 id 를 프로젝트로 쓸 수 없다) → 비운다.
  useEffect(() => { setQuickPick(''); }, [effView]);

  orderViewRef.current = effView;
  const baseSortRule = effView === 'tag' ? byTagRule
    : effView === 'project' ? byProjectRule
      : byDueRule;
  // 미확인 받은 요청은 맨 위 — «확인 먼저» (Irene 2026-11-14 · Fable). 묶음 보기(태그·프로젝트)는 머리줄이 갈리지 않게,
  //   직접 정렬은 사람이 정한 순서라 건드리지 않는다. 나열(마감일별)일 때만.
  const pinUnacked = effView === 'due' && sortKey !== 'mine';
  const sortRule = (a: PopoutTask, b: PopoutTask): number => {
    if (pinUnacked) {
      const ua = isUnackedRequestToMe(a as never, myId); const ub = isUnackedRequestToMe(b as never, myId);
      if (ua !== ub) return ua ? -1 : 1;
    }
    return baseSortRule(a, b);
  };
  // 오늘 탭 = 이번 주 응답(/my-week) 위에 utils/todayTaskSet 술어를 얹은 것. 메인 화면과 **같은 함수**다.
  const inTab = useCallback((tk: PopoutTask, includeDone: boolean) => (
    popTab === 'week' ? true : inTodaySet(tk as never, todayStr, myId, effTz, includeDone)
  ), [popTab, todayStr, myId, effTz]);
  const openTasks = useMemo(
    () => tasks.filter((tk) => !CLOSED.includes(tk.status) && inTab(tk, false)).sort(sortRule), [tasks, viewMode, sortKey, inTab, tagRank, projectRank]);   // eslint-disable-line react-hooks/exhaustive-deps
  const doneTasks = useMemo(
    () => tasks.filter((tk) => CLOSED.includes(tk.status) && inTab(tk, true)).sort(sortRule), [tasks, viewMode, sortKey, inTab, tagRank, projectRank]);    // eslint-disable-line react-hooks/exhaustive-deps
  const visible = showDone ? [...openTasks, ...doneTasks] : openTasks;
  // 헤더 카운트 — 보이는 행을 담당자 기준으로 가른다(메인 리스트 summary 와 같은 정의).
  const mineCount = useMemo(() => visible.filter((tk) => tk.assignee_id === myId || isCollaboratorOf(tk, myId)).length, [visible, myId]);  // 함께 하는 업무도 «업무»
  const reqCount = visible.length - mineCount;

  // 끌어 옮기기 — 정렬이 «직접 정렬» 일 때만(이름순 등에서 끌면 되돌아와 헷갈린다). 열린 업무만, 같은 그룹 안에서만.
  const canReorder = sortKey === 'mine';
  const reorderGroup = (tk: PopoutTask) => (effView === 'tag' ? repTag(tk) || '' : effView === 'project' ? repProject(tk) || ''
    : (tk.due_date || '').slice(0, 10));
  const bodyRef = useRef<HTMLDivElement>(null);
  const reorder = useVerticalReorder({ enabled: canReorder, containerRef: bodyRef, onMove: (id, ids) => myOrder.move(effView, id, ids) });

  const fmtDue = (due?: string | null) => (due ? due.slice(5, 10).replace('-', '/') : '');
  const isOverdue = (tk: PopoutTask) =>
    !!tk.due_date && tk.due_date.slice(0, 10) < todayStr && !CLOSED.includes(tk.status);

  // 위쪽 세 칸(Cue·할 일 입력·보기 설정)을 각각 보이고 가림 — Irene 2026-11-10 (PopoutSectionsMenu 머리말). 얹힌 화면도 같은 메뉴.
  const sectionsMenu = (
    <PopoutSectionsMenu sections={sections} onToggle={toggleSection}
      label={t('popout.sections.label', '보일 칸 고르기') as string}
      groupLabel={t('popout.sections.group', '위쪽에 보일 칸') as string}
      labels={{ cue: t('popout.sections.cue', 'Cue') as string, add: t('popout.sections.add', '할 일 입력') as string, view: t('popout.sections.view', '보기 기준 · 정렬') as string }}
      hiddenFilterActive={!sections.view && hideDone && doneTasks.length > 0} />
  );
  // 행 왼쪽 24px 슬롯 — 분기별로 렌더가 다르지만 폭은 항상 같다 (제목 좌측선 정렬 유지).
  if (!bizId) {
    return <Center>{t('popout.noWorkspace', '워크스페이스를 선택한 뒤 다시 열어주세요.')}</Center>;
  }

  return (
    <Wrap>
      {embedded ? (
        <PopoutEmbedHead embedded={embedded} count={t('popout.countSummary', { n: mineCount, r: reqCount, defaultValue: '업무 {{n}}건, 요청 {{r}}건' }) as string}
          menu={sectionsMenu} />
      ) : (
      <Head>
        {/* 제목 = 범위 고르기(오늘 / 이번 주) — 탭 줄을 따로 두지 않는다(Irene 2026-10-12, PopoutScopeTitle 머리말).
            ★ 제목은 고른 범위를 그대로 말한다 — 고정 '이번 주 내 업무' 는 오늘에서 거짓말이 된다. */}
        <PopoutScopeTitle value={popTab} onChange={setPopTab}
          labels={{ today: t('popout.titleToday', '오늘 내 업무'), week: t('popout.title', '이번 주 내 업무') }}
          ariaLabel={t('popout.tabsLabel', '업무 범위') as string}
          hint={t('popout.countSummary', { n: mineCount, r: reqCount, defaultValue: '업무 {{n}}건, 요청 {{r}}건' }) as string} />
        <HeadRight>
          {/* 업무 = 담당자가 나 / 요청 = 내가 컨펌해야 하는 남의 업무(todayTaskSet ⑦). 합 = 보이는 행 수.
              (옛 "N건 진행 · 남은 Nh" 는 오늘 숫자와 주간 숫자가 한 줄에 섞였다 — 2026-08-24) */}
          <HeadMeta data-testid="task-popout-count">
            {t('popout.countSummary', { n: mineCount, r: reqCount, defaultValue: '업무 {{n}}건, 요청 {{r}}건' })}
          </HeadMeta>
          {sectionsMenu}
          {/* 보기 밀도(카드 / 한 줄) — 탭 줄이 빠지며 헤더로 올라왔다(Irene 2026-10-12). */}
          <HeadIconBtn type="button" $active={compact} aria-pressed={compact} data-testid="task-popout-density"
            aria-label={t('popout.densityCompact', '촘촘히 보기 (한 줄)') as string} title={t('popout.densityCompact', '촘촘히 보기 (한 줄)') as string}
            onClick={density.toggleCompact}><DensityIcon compact={compact} /></HeadIconBtn>
          {/* #258 Q Task 로 가는 문 — 메인 탭에 부탁한다(이 창에서 /tasks 를 열면 팝아웃이 본체가 된다).
              메인 탭이 응답했는지 알 길이 없어(단방향 방송) 새 창 폴백은 두지 않는다 — 두 번 눌러 두 탭이 뜨는 혼란이 더 크다. */}
          <GoMainBtn type="button" data-testid="task-popout-go-qtask" onClick={() => requestMainNavigate('/tasks')}>
            {t('popout.goQTask', 'Q Task 열기')}
          </GoMainBtn>
          {pinSlot}
        </HeadRight>
      </Head>
      )}

      {/* 긴급 요청 띠 — 이번 주 목록과 무관하게 맨 위(마감 없는 요청도). 확인하면 빠진다. */}
      <PopoutUrgentBand items={urgentReqs} onOpen={(id) => (embedded ? embedded.onOpenTask(id) : setSelectedId(id))} onAcked={silentLoad} />
      {/* 확인 필요 한 줄 — 누르면 전체(2026-11-06). 팝아웃만 쓰는 사람이 확인 필요를 놓치지 않게. */}
      {bizId && !embedded && <PopoutInboxBand bizId={bizId} onOpenTask={setSelectedId} excludeTaskIds={urgentReqs.map((r) => r.id)} />}

      {/* Cue 에게 말하기 — Q task 목록과 **같은 컴포넌트**(2026-10-12 Fable (다) 7). 여러 개를 나열하면 항목마다 한 건.
          기본값은 Q task «오늘/이번 주» 탭과 같은 규칙(오늘 마감 + 이번 주 버킷) — 만든 업무가 이 목록에 남는다. */}
      {sections.cue && !loading && !error && bizId && (
        <PopoutCueSlot data-testid="task-popout-cue">
          <CueTaskBar businessId={bizId} projectId={null} compact members={members}
            defaults={{ due_date: todayStr, planned_week_start: weekStart }}
            onEditInForm={embedded?.onEditInForm} />
        </PopoutCueSlot>
      )}
      {/* #258 — 퀵애드. 로딩·에러 중에는 내지 않는다(기본값의 원천인 weekStart 가 아직 없다). */}
      {(sections.add || desktopQuick.quick) && !loading && !error && (
        <PopoutQuickAdd
          onAdd={quickAdd}
          focusSignal={desktopQuick.quick ? desktopQuick.focusSignal : undefined}
          placeholder={popTab === 'today'
            ? t('popout.quickAddToday', '오늘 할 일 입력 후 Enter')
            : t('popout.quickAddWeek', '이번 주 할 일 입력 후 Enter')}
          addLabel={t('popout.quickAddBtn', '추가')}
          errorText={t('popout.quickAddFailed', '추가하지 못했습니다')}
          option={quickChoices.length > 0 ? {
            choices: quickChoices,
            value: quickPick,
            onChange: setQuickPick,
            placeholder: effView === 'tag'
              ? (t('popout.quickAddTagPh', '태그 선택') as string)
              : (t('popout.quickAddProjectPh', '프로젝트 선택') as string),
            ariaLabel: effView === 'tag'
              ? (t('popout.quickAddTagAria', '추가할 업무의 태그') as string)
              : (t('popout.quickAddProjectAria', '추가할 업무의 프로젝트') as string),
            // 태그만 만들 수 있다 — 프로젝트는 여기서 만들 것이 아니다(설정·멤버가 딸린 자원).
            ...(effView === 'tag' ? {
              onCreate: (name: string) => { void (async () => {
                const tag = await createTaskTag(bizId, name);
                if (!tag) return;
                addTagToDict(tag);          // 사전에 넣어야 다음에도 고를 수 있다
                setQuickPick(String(tag.id));
              })(); },
              createLabel: (name: string) => t('tags.createNamed', { name, defaultValue: "'{{name}}' 태그 만들기" }) as string,
            } : {}),
          } : null}
          dateOption={effView === 'due' ? {
            start: quickStart,
            due: quickDue,
            onChange: (a: string, b: string) => { setQuickStart(a); setQuickDue(b || a); },
            ariaLabel: t('popout.quickAddDueAria', '추가할 업무의 마감일') as string,
            placeholder: t('add.dateRangePlaceholder', '기간 선택') as string,
          } : null}
        />
      )}

      {/* #258 — 보기 기준 칩. 정본 집합은 그대로고 **나열 방식만** 바뀐다(행 개수 불변). */}
      {sections.view && !loading && !error && (visible.length > 0 || doneTasks.length > 0) && (
        <PopoutViewChips
          value={effView}
          onChange={setViewMode}
          hasAnyTag={hasAnyTag}
          hasAnyProject={hasAnyProject}
          groupLabel={t('popout.viewLabel', '보기 기준') as string}
          /* 완료 가리기 — 태그별·마감일별 칩과 **같은 줄** 오른쪽 끝 (Irene 2026-08-24) */
          trailing={(openTasks.length > 0 || doneTasks.length > 0) ? (
            <DoneFilterLabel>
              <input type="checkbox" checked={hideDone} data-testid="task-popout-hide-done"
                onChange={(e) => setHideDone(e.target.checked)} />
              {t('popout.hideDoneFilter', { count: doneTasks.length, defaultValue: '완료 가리기 ({{count}})' })}
            </DoneFilterLabel>
          ) : null}
          /* 태그 관리 — «태그별» 칩 뒤 톱니(2026-10-12). 글자 버튼이던 때는 줄을 밀어 완료 가리기가 두 줄이 됐다.
             만드는 문(퀵애드)만 있고 지우는 문이 없던 것(2026-09-08)은 그대로 막혀 있다 — 리스트와 같은 모달. */
          onManageTags={tagDict.length > 0 ? () => setTagManageOpen(true) : undefined}
          manageTagsLabel={t('tags.manageHint', '태그 이름 변경·삭제') as string}
          labels={{
            tag: t('popout.viewTag', '태그별'),
            project: t('popout.viewProject', '프로젝트별'),
            due: t('popout.viewDue', '마감일별'),   // 동작도 같이 되돌렸다 — byDueRule 주석 참조
          }}
          /* 정렬 — 이 저장소의 셀렉트 표준은 PlanQSelect 다(raw <select> 는 health-check 가 막는다).
             같은 팝아웃 안 퀵애드도 이것을 쓰므로 별도 창에서도 메뉴가 정상 동작한다. */
          leading={(
            <PopoutSortSelect
              value={sortKey}
              onChange={setSortKey}
              labels={SORT_LABELS}
              ariaLabel={t('popout.sortLabel', '정렬') as string}
            />
          )}
        />
      )}
      <TagManageModal
        bizId={bizId}
        open={tagManageOpen}
        onClose={() => setTagManageOpen(false)}
        dict={tagDict}
        onChanged={() => { void reloadTagDict(); void silentLoad(); }}
      />
      <Body ref={bodyRef}>
        {loading && <Center>{t('popout.loading', '불러오는 중…')}</Center>}

        {!loading && error && (
          <Center>
            <ErrText>{t('popout.error', '업무를 불러오지 못했습니다.')}</ErrText>
            <RetryBtn type="button" data-testid="task-popout-retry" onClick={load}>
              {t('popout.retry', '다시 시도')}
            </RetryBtn>
          </Center>
        )}

        {!loading && !error && visible.length === 0 && (
          <Center>
            {/* 제목과 같은 이유로 탭을 따라간다 — 오늘 탭에서 '이번 주' 라고 말하면 거짓말이다.
                퀵애드가 위에 있으므로 안내도 "적어 두라" 로 바뀐다. */}
            <EmptyTitle>{popTab === 'today'
              ? t('popout.emptyTitleToday', '오늘 할 일이 없습니다')
              : t('popout.emptyTitle', '이번 주 배정된 업무가 없습니다')}</EmptyTitle>
            <EmptyLine>{t('popout.emptyLineAdd', '위에 입력하면 바로 추가됩니다.')}</EmptyLine>
          </Center>
        )}

        {!loading && !error && visible.length > 0 && (
          <ListEl role="list" data-testid="task-popout-list" data-density={compact ? 'compact' : 'card'}>
            {visible.map((tk, vi) => {
              // #237·#258 "태그(업무방식)별로 시각적으로 제대로 보여야" — 그룹 보기에서만 헤더를 낸다.
              //   그룹 키가 바뀌는 지점에 한 줄. 키 없는 묶음은 맨 뒤라 "태그 없음"/"프로젝트 없음" 으로 닫힌다.
              //   마감일별 보기는 그룹이 아니라 나열이므로 헤더가 없다.
              const gKey = effView === 'tag' ? repTag : effView === 'project' ? repProject : null;
              const groupHead = gKey
                ? (vi === 0 || gKey(visible[vi - 1]) !== gKey(tk)
                  ? (gKey(tk) || (effView === 'tag'
                    ? t('popout.noTagGroup', '태그 없음')
                    : t('popout.noProjectGroup', '프로젝트 없음')))
                  : null)
                : null;
              const code = displayStatus(tk, todayStr) as StatusCode;
              const color = STATUS_COLOR[code] || STATUS_COLOR.not_started;
              const role = primaryPerspective(getRoles(tk, myId));
              const rc = Number(tk.reviewer_count ?? 0) || 0;
              const qa = quickActionFor(tk.status, rc, tk.assignee_id === myId, rowAckPending(tk, myId));
              const busy = busyIds.has(tk.id);
              // 시간 측정 상태 — 상세(TaskFocusBar)와 **같은 판정·같은 숫자**를 쓴다(hooks/useFocusControl).
              const focusState = focus.stateFor(tk);
              const focusMin = focus.minutesFor(tk);
              const groupColor = tk.tags && tk.tags.length > 0 ? tk.tags[0].color : null;
              // ★ Row 는 div 다. 체크박스 버튼과 본문 버튼은 **형제** — 중첩하면 button-in-button 이 되어
              //   HTML 상 무효이고 브라우저가 클릭 타깃을 임의로 접는다(stopPropagation 으로 못 막는다).
              return (
                <React.Fragment key={`g-${tk.id}`}>
                {groupHead && <TagGroupHead $color={groupColor || '#CBD5E1'}>{groupHead}</TagGroupHead>}
                <Row
                  role="listitem"
                  data-testid="task-popout-row" data-row-id={tk.id}
                  $active={activeId === tk.id}
                  $dim={CLOSED.includes(tk.status)}
                  {...(canReorder && !CLOSED.includes(tk.status)
                    ? { 'data-reorder-id': tk.id, 'data-reorder-group': reorderGroup(tk) } : {})}
                  data-dragging={reorder.dragId === tk.id ? '1' : undefined}
                  data-drop={reorder.drop?.overId === tk.id && reorder.dragId !== tk.id ? reorder.drop.place : undefined}
                >
                  <RowInner>
                    <RowLead>
                      <PopoutQuickAction taskId={tk.id} qa={qa} busy={busy} onAction={(id, action) => runAction(id, `/${action}`)} onSubmit={(id) => requestSubmit(id, tk.title, tk.status)} />
                    </RowLead>
                    {/* 내 순서 손잡이 — 우선순위 번호가 비운 자리. ★ RowMain(button) **밖 형제**(button-in-button 금지).
                        끌 수 있는 보기에서는 모든 행에 칸을 남긴다(완료 행은 빈 칸) — 제목 좌측선이 안 흔들리게. */}
                    {canReorder && (
                      <DragSlot>
                        {!CLOSED.includes(tk.status) && (
                          <DragHandle type="button" data-testid="task-popout-drag" {...reorder.handleProps(tk.id)}
                            aria-label={t('popout.dragHandle', '끌어서 순서 바꾸기 (Alt+↑/↓) — 이 보기에서만 바뀌어요') as string}
                            title={t('popout.dragHandle', '끌어서 순서 바꾸기 (Alt+↑/↓) — 이 보기에서만 바뀌어요') as string}><DragGrip /></DragHandle>
                        )}
                      </DragSlot>
                    )}
                    <RowMain
                      type="button"
                      data-testid="task-popout-row-open"
                      onClick={() => handleRow(tk.id)}
                    >
                      <RowTop>
                        {compact && !COMPACT_TEXT_CODES.has(code)
                          ? <StatusDot $bg={color.bg} $fg={color.fg} role="img" data-testid="task-popout-status-dot"
                            aria-label={focus.liveFor(tk) ? t('popout.act.workingNow', '지금 작업중') as string : getStatusLabel(tk, role, todayStr, t as never)}
                            title={focus.liveFor(tk) ? t('popout.act.workingNow', '지금 작업중') as string : getStatusLabel(tk, role, todayStr, t as never)} />
                          : <Badge $bg={color.bg} $fg={color.fg}><LiveStatusText live={focus.liveFor(tk)}>{getStatusLabel(tk, role, todayStr, t as never) + listSeenSuffix(tk, myId, t as never)}</LiveStatusText></Badge>}
                        <RowTitle data-row-title="" data-full-title={tk.title}>{tk.title}</RowTitle>
                        {/* #353 ⑤ 중요도 — 목록·프로젝트 목록과 **같은 칩**을 쓴다(베끼면 갈라진다). */}
                        <ImportanceChip level={tk.priority_level} />
                      </RowTop>
                      <RowMeta>
                        {/* #250 — 팝아웃은 폭 520px 라 **대표 1칩 + `+k`** 만. 행이 한 줄을 넘기면 안 된다.
                            메인 리스트는 3칩까지 편다(TagChips max prop).
                            #290 — 태그별 보기에서는 그룹 헤더가 이미 대표 태그를 말한다.
                            같은 걸 행마다 또 그리면 노이즈다(헤더=tags[0], 칩=tags[0] 으로 100% 중복이었다).
                            대표만 빼고 나머지는 남긴다 — 전부 숨기면 다중 태그 정보가 사라진다. */}
                        <BatonChip task={tk} compact />
                        <TagChips tags={effView === 'tag' ? (tk.tags || []).slice(1) : tk.tags} max={1} />
                        {isCollabOnlyFor(tk, myId) && <MetaChip data-testid="popout-collab-chip">{t('collab.chip', '함께')}</MetaChip>}
                        {tk.Project?.name && (compact
                          ? (effView !== 'project' && <CompactProject title={tk.Project.name}>{tk.Project.name}</CompactProject>)
                          : <MetaChip>{tk.Project.name}</MetaChip>)}
                        {tk.due_date && (
                          <MetaDue $overdue={isOverdue(tk)}>
                            {t('popout.due', '마감 {{date}}', { date: fmtDue(tk.due_date) })}
                          </MetaDue>
                        )}
                        {!compact && typeof tk.progress_percent === 'number' && tk.progress_percent > 0 && (
                          <MetaChip>{tk.progress_percent}%</MetaChip>
                        )}
                        {/* 이 업무에 쌓인 시간 — 컨트롤 옆이 아니라 **메타 줄**이다.
                            버튼 옆에 두면 도는 행만 넓어져 행 끝 열이 다시 어긋난다. */}
                        {focusMin > 0 && (
                          <FocusTime $tone={focusState === 'active' ? 'active' : 'paused'}>
                            {t('popout.act.running', '{{n}}분', { n: focusMin })}
                          </FocusTime>
                        )}
                      </RowMeta>
                    </RowMain>
                    {/* Irene 2026-08-23 — 리스트에서도 태그를 붙이고 뗀다.
                        ★ RowMain(button) **밖 형제**여야 한다. 안에 넣으면 button-in-button 이라
                          클릭이 행 열기로 접혀 버튼이 죽는다(위 PrioSlot·RowLead 와 같은 이유).
                        권한은 백엔드 PUT /:id/tags 의 canEdit 집합과 같은 축. */}
                    {/* 시간 측정 — 태그 버튼 **바로 앞** 고정 자리 (Irene 2026-09-10:
                        "열이 안맞아서 이상해. 그냥 뒤쪽 태그추가하는 버튼 앞에 배치해").
                        낼 수 없는 행에도 빈 슬롯을 남긴다 — 안 그러면 행마다 태그 버튼의
                        가로 위치가 달라져 눈이 어지럽다(2026-08-24 에 태그 + 를 옮긴 이유와 같다). */}
                    <FocusSlot>
                      {focus.canFocus(tk) && (
                        <PopoutFocusButton
                          taskId={tk.id}
                          state={focusState}
                          autoPaused={focus.autoPausedFor(tk)}
                          busy={focus.busyTaskId === tk.id}
                          onToggle={() => { void focus.toggle(tk); }}
                        />
                      )}
                    </FocusSlot>
                    {/* 태그 슬롯도 **항상** 그린다(내용만 권한으로 가른다) — 권한은 행마다 다르다
                        (작성자·담당자·owner/admin). 조건부로 지우면 그 행만 폭이 줄어 끝 열이 어긋난다. */}
                    <TagSlot>
                      {canEditTagsFor(tk) && (
                        <TagQuickMenu
                          taskId={tk.id} bizId={bizId} dict={tagDict} value={tk.tags || []}
                          onDictAdd={addTagToDict}
                          onSaved={(tags) => setTasks((prev) => prev.map((x) => (x.id === tk.id ? { ...x, tags } : x)))}
                        />
                      )}
                    </TagSlot>
                  </RowInner>
                  {rowErr?.id === tk.id && (
                    <RowErr role="alert" data-testid="task-popout-row-error">{rowErr.msg}</RowErr>
                  )}
                </Row>
                </React.Fragment>
              );
            })}
          </ListEl>
        )}

        {myOrder.orderErr && (
          <PrioGapHint role="alert" data-testid="task-popout-reorder-error">
            {t('popout.reorderFailed', '순서를 저장하지 못했어요 — 원래 순서로 되돌렸어요. 다시 끌어 주세요.')}
          </PrioGapHint>
        )}
        {embedded?.footer}
      </Body>
      {submitDialog}

      {!embedded && selectedId !== null && (
        <TaskDetailDrawer
          taskId={selectedId}
          bizId={bizId}
          myId={myId}
          todayStr={todayStr}
          members={members}
          onClose={() => setSelectedId(null)}
          onRefresh={silentLoad}
          onDuplicated={(newId) => { setSelectedId(newId); silentLoad(); }}
        />
      )}
    </Wrap>
  );
};

export default TaskPopoutView;

