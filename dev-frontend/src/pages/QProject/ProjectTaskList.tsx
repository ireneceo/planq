// 프로젝트 업무 탭용 리스트 — Q Task 테이블 디자인 그대로
// (프로젝트 컬럼·예측·실제 컬럼 제외)
// R1-C3: workstreams prop 이 오면 워크스트림(업무 그룹) 단위로 묶어 표시.
//   그룹 헤더(색·인라인 이름·카운트·진행바·▲▼·삭제) + "(그룹 없음)" + 인라인 추가 그룹
//   + 행별 그룹 드롭다운 + 드래그 핸들. 캔버스↔업무리스트 단일 진실 원천(project_workstreams) 양방향 동기화.
import ProjectTaskRelationChip from './ProjectTaskRelationChip';
import React, { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTableColumns } from '../../hooks/useTableColumns';
import { cellStyle } from '../../components/Common/DataTable/columns';
import { useTablePrefsStore } from '../../hooks/useTablePrefsStore';
import { ColumnResizeHandle, ColumnSettingsButton } from '../../components/Common/DataTable/ColumnControls';
import { projectTaskColumnDefs, PT_SORT, PT_CENTER, PT_CELL_STYLE, type PtColKey } from './projectTaskColumns';
import CalendarPicker from '../../components/Common/CalendarPicker';
import PartnerKindBadge from '../../components/Common/PartnerKindBadge';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import {
  AddGroupBtn,
  AddGroupRow,
  AddTaskInGroupBtn,
  AddTaskInGroupGo,
  AddTaskInGroupInput,
  AddTaskInGroupRow,
  AssigneeDropdown,
  AssigneeLabel,
  AssigneeOpt,
  AssigneeOptInner,
  Col,
  ColRow,
  DateTrigger,
  DelayBadge,
  DescEmpty,
  DescText,
  DetailBtn,
  DragHandle,
  EmptyMsg,
  GroupActions,
  GroupBar,
  GroupBarFill,
  GroupBody,
  GroupCollapseBtn,
  GroupCount,
  GroupDot,
  GroupEmpty,
  GroupHeader,
  GroupIconBtn,
  GroupMenu,
  GroupMenuHint,
  GroupMenuItem,
  GroupMoveWrap,
  GroupPct,
  GroupTitle,
  GroupTitleInput,
  InlineAddRow,
  InlineInput,
  InlineSpacer,
  SliderFill,
  SliderPct,
  SliderRange,
  SliderTrack,
  SliderWrap,
  Spacer,
  StatusDropdown,
  StatusOption,
  StatusPill, SeenUnder,
  TCell,
  TRow,
  TaskCheck,
  TaskTitle,
  TitleInput, PhoneBreak, PhoneLine2,
} from './ProjectTaskList.styles';

import TaskRowActionMenu from '../../components/QTask/TaskRowActionMenu';
import GroupMoveMenu from './GroupMoveMenu';
import FloatingMenu from '../../components/Common/FloatingMenu';
import { GanttHeader, GanttRowTrack, GanttBar, useGanttScrollSync, type GanttRange } from '../../components/Common/GanttTrack';
import { STATUS_COLOR, displayStatus, getStatusLabel, statusOptionsFor, type StatusCode } from '../../utils/taskLabel';
import { listSeenText } from '../../components/QTask/reviewSeen';
import { StatusGlyph } from '../../components/Common/Icons';
import { getRoles, primaryPerspective } from '../../utils/taskRoles';
import { deleteTaskRequest } from '../../utils/taskDeleteError';
import {
  wsColor,
  type Workstream,
} from '../../services/projectCanvas';
import { isEnterAction } from '../../utils/imeKey';
import ImportanceChip from '../../components/QTask/ImportanceChip';
import BatonChip from '../../components/QTask/baton/BatonChip';
import { DesktopOnly, PhoneStatus, PhoneMeta, fmtDueShort } from '../../components/QTask/phoneRow';
import SeriesScopeDialog, { type SeriesScope } from '../../components/QTask/SeriesScopeDialog';
import { needsSeriesScope, isSeriesTask } from '../../utils/taskSeries';
import { formatDay } from '../../utils/dateFormat';
import { toPlainText } from '../../utils/searchMatch';
import useWorkstreamOps from './useWorkstreamOps';
import { sortTaskRows, type TaskSortKey, type TaskSortDir, type TaskGroupMode } from './ProjectTaskFilters';
import { placeCopiesBelow, copiedTask } from '../../utils/copyPlacement'; import { collaboratorIdsOf } from '../../utils/taskPeople';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

export interface TaskRow {
  id: number; project_id: number | null; business_id: number;
  title: string; description?: string | null;
  status: string; due_date: string | null; start_date: string | null;
  progress_percent: number; priority_order?: number | null;
  /** #353 ⑤ 중요도 — 주간 랭킹 priority_order 와 다른 것. */
  priority_level?: 'low' | 'normal' | 'high' | 'urgent' | null;
  /** 이어지는 업무 칩(서버 계산) — docs/TASK_BATON_DESIGN.md §6-3 */
  baton_state?: string | null; baton_reason?: string | null; baton_blocker?: { id?: number; title?: string; hidden?: boolean } | null;
  workstream_id?: number | null;
  // #277 — 표시명 정본은 display_name*. 서버가 applyMemberDisplayName 으로 채워 보내고,
  //   낙관적 갱신도 같은 모양으로 만든다(둘이 다르면 spread 병합에서 계정명이 이긴다).
  assignee_id: number | null; assignee?: { id: number; name: string; display_name?: string | null; display_name_localized?: Record<string, string> | null } | null;
  requester?: { id: number; name: string; display_name?: string | null; display_name_localized?: Record<string, string> | null } | null;
  source?: string; request_by_user_id?: number | null; created_by?: number;
  request_ack_at?: string | null; review_round?: number | null;
  reviewers?: Array<{ id: number; user_id: number; state: 'pending'|'approved'|'revision'; is_client?: boolean }>; watchers?: Array<{ user_id: number; role?: string | null }>;  // role — 함께 하는 사람 «+N»
}

type SortKey = TaskSortKey;

type Props = {
  tasks: TaskRow[];
  members: { user_id: number; name: string }[];
  businessId: number;
  myId: number;
  selectedId?: number | null;
  onOpen: (id: number) => void;
  onLocalUpdate: (taskId: number, patch: Partial<TaskRow>) => void;
  onRefresh?: () => void;
  showTimeline?: boolean; // split view
  projectStart?: string | null;
  projectEnd?: string | null;
  // R1-C3 — 워크스트림(업무 그룹). 전달되면 그룹 모드로 렌더.
  workstreams?: Workstream[];
  projectId?: number | null;
  onWorkstreamsChanged?: () => void;
  // 2026-10-27 — 정렬·묶기·필터는 위(TasksTab)가 쥔다. tasks 는 걸러진 것, allTasks 는 거르기 전(그룹 진행률·전체 수).
  sortKey: SortKey; sortDir: TaskSortDir; onSort: (k: SortKey) => void;
  groupMode?: TaskGroupMode;
  allTasks?: TaskRow[];
  filterActive?: boolean;
  /** 위 [+ 추진과제] 로 연 맨 위 입력줄 */
  addGroupTop?: boolean; onAddGroupTopClose?: () => void;
};

const ProjectTaskList: React.FC<Props> = ({
  tasks, members, businessId, myId, selectedId, onOpen, onLocalUpdate, onRefresh,
  showTimeline, projectStart, projectEnd,
  workstreams, projectId: projectIdProp, onWorkstreamsChanged,
  sortKey, sortDir, onSort, groupMode = 'workstream', allTasks, filterActive, addGroupTop, onAddGroupTopClose,
}) => {
  const { t } = useTranslation('qtask');
  // 운영 #279 — 기간 편집 권한 판정에 워크스페이스 역할이 필요하다(prop 에는 myId 만 온다).
  const { user } = useAuth();
  const myWsRole = (user?.workspaces || []).find((w) => w.business_id === businessId)?.role
    || (user?.business_id === businessId ? user?.business_role : null);
  const isOwnerOrAdmin = myWsRole === 'owner' || myWsRole === 'admin' || actsAsPlatformAdmin(user);
  const [editingTitle, setEditingTitle] = useState<number | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [copyAnchors, setCopyAnchors] = useState<Map<number, number>>(() => new Map());  // 방금 복사한 업무 → 원본 id
  const [addingBelowId, setAddingBelowId] = useState<number | null>(null);
  const [newBelowTitle, setNewBelowTitle] = useState('');
  const [submittingBelow, setSubmittingBelow] = useState(false);
  // ★ 아래 두 인라인 quick-add 는 `assignee_id: myId` 를 **일부러 명시**한다.
  //   상단 "+ 업무 추가" 드로어 폼은 담당자를 비워 보내 서버 체인(프로젝트 기본담당자→PM→생성자)을 태우지만,
  //   여기는 담당자 셀렉터가 없는 즉석 한 줄 추가다. 체인을 태우면 내가 적은 한 줄이 남의 업무가 되고
  //   내부요청으로 둔갑해(자동 컨펌자 + 배정 알림) 엉뚱한 사람에게 알림이 간다 — 의도 초과다.
  //   "즉석 추가 = 내 것", "폼으로 추가 = 프로젝트 규칙" 으로 나눈 것이 의도된 설계다.
  const submitBelow = async (after: TaskRow) => {
    if (!newBelowTitle.trim() || submittingBelow) return;
    setSubmittingBelow(true);
    try {
      const r = await apiFetch('/api/tasks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: businessId,
          project_id: after.project_id,
          title: newBelowTitle.trim(),
          assignee_id: myId,
          start_date: after.start_date || null,
          due_date: after.due_date || null,
          workstream_id: after.workstream_id ?? null,  // 같은 그룹에 추가
        }),
      });
      if (!r.ok) return;  // apiFetch 는 throw 안 함 — 실패 시 폼 유지(입력 보존), 닫지 않음
      setAddingBelowId(null);
      setNewBelowTitle('');
      onRefresh?.();
    } finally { setSubmittingBelow(false); }
  };
  // #120 — 그룹(워크스트림)별 업무 직접 추가. 빈 그룹도 드래그 없이 바로 추가 가능.
  const [addingInGroup, setAddingInGroup] = useState<number | 'none' | null>(null);
  const [newGroupTaskTitle, setNewGroupTaskTitle] = useState('');
  const [submittingGroupTask, setSubmittingGroupTask] = useState(false);
  const submitGroupTask = async (gid: number | 'none') => {
    if (!newGroupTaskTitle.trim() || submittingGroupTask) return;
    setSubmittingGroupTask(true);
    try {
      const r = await apiFetch('/api/tasks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: businessId,
          project_id: projectId,
          title: newGroupTaskTitle.trim(),
          assignee_id: myId,
          workstream_id: gid === 'none' ? null : gid,  // 이 그룹에 배치
        }),
      });
      if (!r.ok) return;  // 실패 시 폼 유지(입력 보존)
      setAddingInGroup(null);
      setNewGroupTaskTitle('');
      onRefresh?.();
    } finally { setSubmittingGroupTask(false); }
  };
  const [statusOpenId, setStatusOpenId] = useState<number | null>(null);
  const [dateOpenId, setDateOpenId] = useState<number | null>(null);
  const [assigneeOpenId, setAssigneeOpenId] = useState<number | null>(null);
  // 행별 그룹 이동 드롭다운 — **좌표를 같이 들고 있다.**
  //   ★ 2026-09-10 (Irene: "업무명 이름 옆에 폴더모양과 아래로 된 화살표는 뭐야? 아무리 눌러도 반응이 없는데?")
  //     메뉴는 열리고 있었다. 다만 업무명 셀(TCell $flex2)이 `overflow: hidden` 이라
  //     `top:100%` 로 셀 **아래**에 뜨는 절대배치 메뉴가 통째로 잘려 한 픽셀도 안 그려졌다.
  //     사용자에게는 "눌러도 아무 일이 없다" 와 구별되지 않는다.
  //     같은 셀 안의 TaskRowActionMenu 는 이 사실을 알고 이미 createPortal 을 쓴다(그 파일 3행 주석).
  //     셀에 `overflow: visible` 을 주는 쪽은 제목 말줄임 계약(#236·#249)을 깨므로 쓰지 않는다.
  const [groupMenu, setGroupMenu] = useState<{ taskId: number } | null>(null);
  const dateRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  // ─── 그룹(워크스트림) 모드 상태 ───
  const grouped = Array.isArray(workstreams) && groupMode === 'workstream';
  // 묶지 않음 보기의 행 칩 — 그룹이 1개 이상일 때만, 그룹 없는 업무는 칩 없이(Fable)
  const chipFor = (tk: TaskRow) => {
    if (grouped || !workstreams?.length || tk.workstream_id == null) return null;
    const ordered = [...workstreams].sort((a, b) => a.order_index - b.order_index);
    const i = ordered.findIndex(w => w.id === tk.workstream_id);
    return i < 0 ? null : { title: ordered[i].title, color: wsColor(ordered[i], i) };
  };
  const projectId = useMemo(
    () => projectIdProp ?? tasks.find(tk => tk.project_id != null)?.project_id ?? null,
    [projectIdProp, tasks],
  );
  const [collapsed, setCollapsed] = useState<Set<number | 'none'>>(new Set());
  const [dragTaskId, setDragTaskId] = useState<number | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<number | 'none' | null>(null);
  const {
    editingGroupId, setEditingGroupId, groupTitleDraft, setGroupTitleDraft, headerMenuGroupId, setHeaderMenuGroupId,
    addingGroup, setAddingGroup, newGroupTitle, setNewGroupTitle, groupErr,
    submitNewGroup, renameGroup, removeGroup, moveGroup,
  } = useWorkstreamOps({ projectId, workstreams, onWorkstreamsChanged, onAddGroupTopClose, addGroupTop, t });

  const toggleCollapse = (gid: number | 'none') => {
    setCollapsed(prev => { const n = new Set(prev); if (n.has(gid)) n.delete(gid); else n.add(gid); return n; });
  };

  // 모든 인라인 드롭다운(그룹 이동·헤더 ⋯·상태·담당자) 바깥 클릭/Esc 닫기 — data-dropdown 내부 클릭은 유지.
  useEffect(() => {
    if (groupMenu == null && headerMenuGroupId == null && statusOpenId == null && assigneeOpenId == null) return;
    const closeAll = () => { setGroupMenu(null); setHeaderMenuGroupId(null); setStatusOpenId(null); setAssigneeOpenId(null); };
    const onClick = (e: MouseEvent) => { if ((e.target as HTMLElement)?.closest('[data-dropdown]')) return; closeAll(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeAll(); };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('click', onClick); window.removeEventListener('keydown', onKey); };
  }, [groupMenu, headerMenuGroupId, statusOpenId, assigneeOpenId]);

  // D2-b (#66) — 이 프로젝트에 참여한 외부 파트너(담당자 후보). 멤버와 합쳐 인라인 picker 에 노출.
  const [externals, setExternals] = useState<{ user_id: number; name: string; kind: string }[]>([]);
  useEffect(() => {
    if (!projectId || !businessId) { setExternals([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const r = await apiFetch(`/api/tasks/by-business/${businessId}/assignable-externals?project_id=${projectId}`);
        const j = await r.json();
        if (!cancelled && j.success && Array.isArray(j.data)) {
          setExternals(j.data.map((e: { user_id: number; name: string; kind: string }) => ({ user_id: e.user_id, name: e.name, kind: e.kind })));
        } else if (!cancelled) { setExternals([]); }
      } catch { if (!cancelled) setExternals([]); }
    })();
    return () => { cancelled = true; };
  }, [projectId, businessId]);
  // 멤버와 중복 제거 (방어적)
  const externalCandidates = useMemo(
    () => externals.filter(e => !members.some(m => m.user_id === e.user_id)),
    [externals, members],
  );

  // 타임라인 가로 스크롤 동기화 — 공용 훅
  const gantt = useGanttScrollSync();

  // 상태 드롭다운 옵션 라벨 — not_started + 요청업무 + 미ack 면 task_requested 로 표시
  const optionLabel = (task: TaskRow, status: string, role: string): string => {
    const isReq = task.source === 'internal_request' || task.source === 'qtalk_extract';
    if (status === 'not_started' && isReq && !task.request_ack_at) {
      return t(`status.task_requested.${role}`, t('status.task_requested.observer', '업무요청')) as string;
    }
    return t(`status.${status}.${role}`, t(`status.${status}.observer`, status)) as string;
  };

  const handleSort = onSort;
  const sortIcon = (k: SortKey) => sortKey === k ? (sortDir === 'asc' ? '↑' : '↓') : '';

  const today = new Date().toISOString().slice(0, 10);
  // 방금 복사한 업무는 원본 바로 아래 — 그룹별로 나눈 뒤에도 같은 함수를 지나므로 그룹 안에서 붙는다(utils/copyPlacement).
  const sortTasks = (arr: TaskRow[]) => placeCopiesBelow(sortTaskRows(arr, sortKey, sortDir), copyAnchors);
  const sorted = sortTasks(tasks);

  // #403 — 반복 시리즈가 공유하는 값을 목록에서 바로 고칠 때도 **적용 범위를 먼저 묻는다.**
  //   업무 상세에만 물음이 붙어 있어서, 같은 값을 목록에서 고치면 아무 것도 묻지 않고
  //   그 회차에만 저장됐다(Irene: "지금 각각 저장되는 것 같아").
  const [seriesAsk, setSeriesAsk] = useState<{ taskId: number; patch: Record<string, unknown>; variant: 'content' | 'recurrence' } | null>(null);

  // 운영 #279 — 여러 필드는 한 번의 PUT 으로. 기간을 두 번 쏘면 경쟁 + 부분 저장이 난다.
  const saveFields = async (taskId: number, patch: Record<string, unknown>, scope?: SeriesScope) => {
    const row = tasks.find((t) => t.id === taskId) as Record<string, unknown> | undefined;
    if (!scope && needsSeriesScope(row as { recurrence_rule?: string | null; recurrence_parent_id?: number | null } | undefined, patch)) {
      const isRecurPatch = Object.prototype.hasOwnProperty.call(patch, 'recurrence_rule');
      setSeriesAsk({ taskId, patch, variant: isRecurPatch ? 'recurrence' : 'content' });
      return;
    }
    const prevVals: Record<string, unknown> = {};
    for (const k of Object.keys(patch)) prevVals[k] = row?.[k];
    onLocalUpdate(taskId, patch as Partial<TaskRow>);
    const body = scope ? { ...patch, series_scope: scope } : patch;
    const r = await apiFetch(`/api/tasks/by-business/${businessId}/${taskId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { onLocalUpdate(taskId, prevVals as Partial<TaskRow>); return; }  // 실패 시 낙관적 되돌림(assignGroup 패턴)
    // #206 — status 전이는 백엔드가 Focus 세션을 전환/종료한다. 위젯 30초 폴링을 기다리지 않게 즉시 동기화.
    if (patch.status !== undefined) { try { window.dispatchEvent(new CustomEvent('focus:refresh')); } catch { /* noop */ } }
  };
  const saveField = async (taskId: number, field: string, value: unknown) => saveFields(taskId, { [field]: value });
  // 두 렌더 경로(그룹 모드·플랫 모드)가 **같은 다이얼로그**를 쓴다 — 한쪽에만 달면 그쪽에서만 묻는다.
  const seriesDialog = (
    <SeriesScopeDialog
      open={!!seriesAsk}
      variant={seriesAsk?.variant ?? 'content'}
      dueDate={seriesAsk ? ((tasks.find((t) => t.id === seriesAsk.taskId) as { due_date?: string | null } | undefined)?.due_date ?? null) : null}
      onClose={() => setSeriesAsk(null)}
      onPick={(scope) => {
        const ask = seriesAsk;
        setSeriesAsk(null);
        if (ask) void saveFields(ask.taskId, ask.patch, scope);
      }}
    />
  );
  // 운영 #279 — 백엔드 FIELD_RULES.due_date/start_date 와 같은 집합 (담당자/작성자/owner/admin).
  const canEditDatesFor = (t: { created_by?: number | null; assignee_id?: number | null }) => (
    t.created_by === myId || t.assignee_id === myId || isOwnerOrAdmin
  );

  // 업무 → 그룹 이동 (드롭다운·드래그 공용). 실패 시 optimistic 되돌림.
  const assignGroup = async (task: TaskRow, wsId: number | null) => {
    const prev = task.workstream_id ?? null;
    if (prev === wsId) { setGroupMenu(null); return; }
    onLocalUpdate(task.id, { workstream_id: wsId });
    setGroupMenu(null);
    try {
      const r = await apiFetch(`/api/tasks/by-business/${businessId}/${task.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workstream_id: wsId }),
      });
      if (!r.ok) onLocalUpdate(task.id, { workstream_id: prev });  // 권한 등 실패 시 복원
    } catch { onLocalUpdate(task.id, { workstream_id: prev }); }
  };

  // 타임라인 범위 — GanttRange. 업무/프로젝트 일자 합쳐서 최소·최대.
  const range: GanttRange | null = useMemo(() => {
    const datesAll: string[] = [];
    if (projectStart) datesAll.push(projectStart.slice(0, 10));
    if (projectEnd) datesAll.push(projectEnd.slice(0, 10));
    tasks.forEach(t => { if (t.start_date) datesAll.push(t.start_date.slice(0, 10)); if (t.due_date) datesAll.push(t.due_date.slice(0, 10)); });
    if (datesAll.length === 0) return null;
    const s = datesAll.reduce((a, b) => a < b ? a : b);
    const e = datesAll.reduce((a, b) => a > b ? a : b);
    return { from: s, to: e };
  }, [tasks, projectStart, projectEnd]);

  // 열 순서·폭·숨김 — 타임라인을 펴면 다른 표로 저장(폭 기본값이 다르다). 행 padding 12×2 · gap 6.
  const ptDefs = useMemo(() => projectTaskColumnDefs(!!showTimeline), [showTimeline]);
  const ptActive = (k: PtColKey) => (k === 'desc' ? !showTimeline : k === 'gantt' ? !!(showTimeline && range) : true);
  const tablePrefsStore = useTablePrefsStore();   // 계정별 저장(사람 × 워크스페이스)
  const ptColumns = useTableColumns(showTimeline ? 'project-tasks-timeline' : 'project-tasks', ptDefs, { titleMinW: 240, padX: 24, gap: 6, active: ptActive, store: tablePrefsStore });

  const [assigneeColShown, datesColShown] = (['assignee', 'dates'] as const).map(k => !ptColumns.phone && ptColumns.columns.some(c => c.key === k));
  // ─── 단일 업무 행 렌더 (그룹/플랫 공용) ───
  const renderTaskRow = (task: TaskRow) => {
    const isDelayed = !!(task.due_date && task.due_date.slice(0, 10) < today && task.status !== 'completed' && task.status !== 'canceled');
    const dispStatus = displayStatus(task, today);
    const sc = STATUS_COLOR[dispStatus as StatusCode] || STATUS_COLOR.not_started;
    const role = primaryPerspective(getRoles(task, myId));
    const statusLabel = getStatusLabel(task, role, today, (k, f) => t(k, f || k)); const seenText = listSeenText(task, myId, t as never);   // «열어봄» — 표는 알약 아래, 폰은 꼬리
    const isEditing = editingTitle === task.id;
    const prog = task.progress_percent || 0;
    // #206 — 보류/외부컨펌도 완료와 같은 회색(흐르지 않는 상태의 시각 언어)
    const frozen = task.status === 'completed' || task.status === 'on_hold' || task.status === 'external_review';
    const holdBlocked = task.status === 'on_hold' || task.status === 'external_review';
    const sliderColor = frozen ? '#94A3B8' : isDelayed ? '#DC2626' : '#14B8A6';
    return (
      <Fragment key={task.id}>
        <TRow data-task-row $done={task.status === 'completed'} $delayed={isDelayed} $selected={selectedId === task.id} $dragging={dragTaskId === task.id}
          onClick={(e) => {
            const tgt = e.target as HTMLElement;
            if (tgt.closest('button,a,input,select,textarea,[role="button"],[data-dropdown]')) return;
            onOpen(task.id);
          }}
          style={{ cursor: 'pointer' }}>
          {/* #236 — 업무명 셀은 $flex2(바닥 240px). $flex(100px)면 좁은 폭에서 제목이 먼저 뭉개진다
              ("업무명은 마지막까지 적절하게 제대로 보여야 해"). 폭이 모자라면 뒤쪽 메타가 크롭되고
              표 전체는 TableWrap 가로 스크롤로 도달한다 — Q Task 리스트(#249)와 같은 규칙. */}
          {(() => {
            // 열 순서·폭은 ptColumns(useTableColumns) 한 곳 — 칸 내용만 여기에 둔다(Q task 목록과 같은 방식).
            const cells: Record<PtColKey, React.ReactNode> = {
              title: (<>
            {grouped && (
              <DesktopOnly><DragHandle draggable role="button" aria-label={t('list.group.dragMove', '드래그하여 그룹 이동') as string}
                title={t('list.group.dragMove', '드래그하여 그룹 이동') as string}
                onClick={(e) => e.stopPropagation()}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(task.id)); setDragTaskId(task.id); }}
                onDragEnd={() => { setDragTaskId(null); setDragOverGroup(null); }}>
                <svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor"><circle cx="3" cy="3" r="1.3"/><circle cx="9" cy="3" r="1.3"/><circle cx="3" cy="7" r="1.3"/><circle cx="9" cy="7" r="1.3"/><circle cx="3" cy="11" r="1.3"/><circle cx="9" cy="11" r="1.3"/></svg>
              </DragHandle></DesktopOnly>
            )}
            <DesktopOnly><TaskRowActionMenu
              onAddBelow={() => { setNewBelowTitle(''); setAddingBelowId(task.id); }}
              onCopy={async () => {  // 실패 표면화 (onDelete 패턴) — apiFetch throw 안 함
                const r = await apiFetch(`/api/tasks/${task.id}/copy`, { method: 'POST' });
                if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, message: j?.message }; }
                const copy = await copiedTask<TaskRow>(r);  // 원본 바로 아래(같은 추진과제 안)에 보이게 자리를 기억
                if (copy) setCopyAnchors(prev => new Map(prev).set(copy.id, task.id));
                onRefresh?.(); return { ok: true };
              }}
              series={isSeriesTask(task as { recurrence_rule?: string | null; recurrence_parent_id?: number | null })}
              // 성공: 부모가 socket task:deleted 로 즉시 제거 (전체 reload 안 함 — 리프레시 제거)
              onDelete={(scope) => deleteTaskRequest(businessId, task.id, t, scope)}
            /></DesktopOnly>
            {/* #206 — 보류/외부컨펌 중 완료 우회 차단 (백엔드 가드와 미러) */}
            <TaskCheck type="checkbox" checked={task.status === 'completed'} disabled={holdBlocked}
              title={holdBlocked ? t('hold.completeBlocked', '보류 해제 후 완료 처리할 수 있어요') as string : undefined}
              onChange={() => saveField(task.id, 'status', task.status === 'completed' ? 'in_progress' : 'completed')} />
            {isEditing ? (
              <TitleInput autoFocus value={titleDraft}
                onChange={e => setTitleDraft(e.target.value)}
                onClick={e => e.stopPropagation()}
                onMouseDown={e => e.stopPropagation()}
                onBlur={() => { if (titleDraft.trim() && titleDraft !== task.title) saveField(task.id, 'title', titleDraft.trim()); setEditingTitle(null); }}
                onKeyDown={e => { if (isEnterAction(e)) (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditingTitle(null); }} />
            ) : (<>
              <TaskTitle role="button" $done={task.status === 'completed'}
                onClick={(e) => { e.stopPropagation(); setEditingTitle(task.id); setTitleDraft(task.title); }}
                data-full-title={task.title} data-full-title-hint={t('list.titleClickEdit', '클릭하여 업무명 수정') as string} data-testid="project-task-row-title">
                {task.title}
              </TaskTitle>
              {/* #353 ⑤ 중요도 — Q Task 목록과 같은 칩. 폰은 둘째 줄(PhoneLine2)에 상태·마감·사람·지연을 모은다 — 상태·기간 칸이 폰에서 숨는다. */}
              <PhoneBreak aria-hidden="true" /><PhoneLine2><PhoneStatus $bg={sc.bg} $fg={sc.fg}>{statusLabel}{seenText ? ` · ${seenText}` : ''}</PhoneStatus>{!isDelayed && task.due_date && <PhoneMeta>{t('popout.due', '마감 {{date}}', { date: fmtDueShort(task.due_date) })}</PhoneMeta>}
              <BatonChip task={task} /><ImportanceChip level={task.priority_level} />
              <ProjectTaskRelationChip task={task} myId={myId} businessId={businessId} assigneeColShown={assigneeColShown} />
              {isDelayed && !datesColShown && <DelayBadge>{t('status.delayed', '지연')}</DelayBadge>}</PhoneLine2>
              <Spacer />
              {(grouped || !!workstreams?.length) && (
                <GroupMoveMenu
                  chip={chipFor(task)}
                  taskId={task.id}
                  currentWorkstreamId={task.workstream_id ?? null}
                  workstreams={workstreams || []}
                  openAt={groupMenu}
                  onOpen={setGroupMenu}
                  onAssign={(wsId) => assignGroup(task, wsId)}
                  colorOf={wsColor}
                  label={t('list.group.moveTo', '그룹 이동') as string}
                  noneLabel={t('list.group.none', '(그룹 없음)') as string}
                />
              )}
              <DetailBtn $active={selectedId === task.id} onClick={e => { e.stopPropagation(); onOpen(task.id); }} title={t('listRow.detailTitle', '상세 보기') as string}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="9 18 15 12 9 6" /></svg>
              </DetailBtn>
            </>)}
              </>),
              assignee: (<>
            <AssigneeLabel data-dropdown onClick={e => { e.stopPropagation(); setAssigneeOpenId(assigneeOpenId === task.id ? null : task.id); }}>
              {task.assignee?.name || <span style={{ color: '#CBD5E1' }}>{t('listRow.assigneePlaceholder', '담당자')}</span>}{collaboratorIdsOf(task).length > 0 && <span data-testid="pt-collab-more" title={collaboratorIdsOf(task).map(id => members.find(m => m.user_id === id)?.name || `user ${id}`).join(', ')} style={{ color: '#64748B', fontWeight: 600 }}> +{collaboratorIdsOf(task).length}</span>}
            </AssigneeLabel>
            {assigneeOpenId === task.id && (
              <FloatingMenu onDismiss={() => setAssigneeOpenId(null)}><AssigneeDropdown data-dropdown onClick={e => e.stopPropagation()}>
                {members.length === 0 && <AssigneeOpt>{t('listRow.noMembers', '멤버 없음')}</AssigneeOpt>}
                <AssigneeOpt $active={!task.assignee_id} onClick={() => { saveField(task.id, 'assignee_id', null); onLocalUpdate(task.id, { assignee: null }); setAssigneeOpenId(null); }}>{t('listRow.noAssignee', '— 없음 —')}</AssigneeOpt>
                {members.map(m => (
                  <AssigneeOpt key={m.user_id} $active={task.assignee_id === m.user_id}
                    onClick={() => { saveField(task.id, 'assignee_id', m.user_id); onLocalUpdate(task.id, { assignee: { id: m.user_id, name: m.name, display_name: m.name } }); setAssigneeOpenId(null); }}>
                    {m.name}{m.user_id === myId ? t('listRow.meSuffix', ' (나)') : ''}
                  </AssigneeOpt>
                ))}
                {externalCandidates.map(e => (
                  <AssigneeOpt key={`e-${e.user_id}`} $active={task.assignee_id === e.user_id}
                    onClick={() => { saveField(task.id, 'assignee_id', e.user_id); onLocalUpdate(task.id, { assignee: { id: e.user_id, name: e.name, display_name: e.name } }); setAssigneeOpenId(null); }}>
                    <AssigneeOptInner><PartnerKindBadge kind={e.kind} size="xs" />{e.name}</AssigneeOptInner>
                  </AssigneeOpt>
                ))}
              </AssigneeDropdown></FloatingMenu>
            )}
              </>),
              status: (<>
            <StatusPill data-dropdown $bg={sc.bg} $fg={sc.fg} $clickable
              onClick={e => { e.stopPropagation(); setStatusOpenId(statusOpenId === task.id ? null : task.id); }}
              aria-haspopup="listbox" aria-expanded={statusOpenId === task.id}>
              <StatusGlyph code={task.status} /> {statusLabel}
            </StatusPill>{seenText && <SeenUnder data-testid="project-task-row-seen">{seenText}</SeenUnder>}
            {statusOpenId === task.id && (
              <FloatingMenu align="center" onDismiss={() => setStatusOpenId(null)}><StatusDropdown data-dropdown>
                {statusOptionsFor(task).map(s => {
                  const c = STATUS_COLOR[s as StatusCode] || STATUS_COLOR.not_started;
                  return (
                    <StatusOption key={s} $bg={c.bg} $fg={c.fg} $active={task.status === s}
                      onClick={e => { e.stopPropagation(); saveField(task.id, 'status', s); setStatusOpenId(null); }}>
                      {optionLabel(task, s, role)}
                    </StatusOption>
                  );
                })}
              </StatusDropdown></FloatingMenu>
            )}
              </>),
              progress: (<>
            <SliderWrap>
              <SliderTrack><SliderFill $w={prog} $color={sliderColor} /></SliderTrack>
              <SliderRange type="range" min="0" max="100" step="5" value={prog}
                onClick={e => e.stopPropagation()}
                onChange={e => onLocalUpdate(task.id, { progress_percent: Number(e.target.value) })}
                onMouseUp={e => saveField(task.id, 'progress_percent', Number((e.target as HTMLInputElement).value))} />
              <SliderPct>{prog}%</SliderPct>
            </SliderWrap>
              </>),
              dates: (<>
            <DateTrigger ref={el => { dateRefs.current[task.id] = el; }}
              $color={isDelayed ? 'overdue' : (task.due_date?.slice(0, 10) === today ? 'today' : 'default')}
              $empty={!(task.start_date || task.due_date)}
              disabled={!canEditDatesFor(task)}
              title={canEditDatesFor(task) ? undefined : t('listRow.datesReadOnly', '기간은 요청자·담당자·관리자만 변경할 수 있어요') as string}
              onClick={e => { e.stopPropagation(); if (!canEditDatesFor(task)) return; setDateOpenId(dateOpenId === task.id ? null : task.id); }}>
              {(() => {
                const s = task.start_date?.slice(0, 10);
                const d = task.due_date?.slice(0, 10);
                const fmt = (v?: string) => v ? v.slice(5).replace('-', '/') : '';
                if (!s && !d) return t('listRow.emptyDash', '—');
                if (s && d && s !== d) return `${fmt(s)} ~ ${fmt(d)}`;
                return fmt(d || s);
              })()}
            </DateTrigger>
            {dateOpenId === task.id && canEditDatesFor(task) && (
              <CalendarPicker isOpen anchorRef={{ current: dateRefs.current[task.id] }}
                startDate={task.start_date?.slice(0, 10) || ''} endDate={task.due_date?.slice(0, 10) || task.start_date?.slice(0, 10) || ''}
                onRangeSelect={(s, e) => { saveFields(task.id, { start_date: s || null, due_date: e || null }); }}
                onClose={() => setDateOpenId(null)} />
            )}
              </>),
              desc: (<>
              {/* 설명은 서식 있는 글(HTML)이다 — 그대로 그리면 «<p></p>» 가 글자로 보였다. 글자만 한 줄로. */}
              <DescText>{toPlainText(task.description) || <DescEmpty>{t('listRow.emptyDash', '—')}</DescEmpty>}</DescText>
              </>),
              gantt: range && (<>
              <GanttRowTrack registry={gantt} range={range} todayStr={today} showGrid>
                <GanttBar range={range} start={task.start_date} end={task.due_date}
                  bg={sc.bg} fg={sc.fg} label={task.assignee?.name || ''}
                  onClick={(e) => { e.stopPropagation(); onOpen(task.id); }}
                  title={`${formatDay(task.start_date?.slice(0,10))} ~ ${formatDay(task.due_date?.slice(0,10))}`} />
              </GanttRowTrack>
              </>),
            };
            return ptColumns.columns.map(c => (
              <TCell key={c.key} $flex={!!c.flex} $center={PT_CENTER.has(c.key)} data-col={c.key}
                style={{ ...cellStyle(c, { phone: ptColumns.phone, titleMinW: 240 }), ...PT_CELL_STYLE[c.key] }}>{cells[c.key]}</TCell>
            ));
          })()}
        </TRow>
        {addingBelowId === task.id && (
          <InlineAddRow>
            <InlineSpacer />
            <InlineInput
              autoFocus value={newBelowTitle}
              placeholder={t('list.inlineAddPh', '업무명 입력 (Enter 저장 / Esc 취소)') as string}
              onChange={e => setNewBelowTitle(e.target.value)}
              onKeyDown={e => {
                if (isEnterAction(e) && newBelowTitle.trim()) submitBelow(task);
                if (e.key === 'Escape') { setAddingBelowId(null); setNewBelowTitle(''); }
              }}
              onBlur={() => { if (!newBelowTitle.trim()) setAddingBelowId(null); }}
            />
          </InlineAddRow>
        )}
      </Fragment>
    );
  };

  // ─── 그룹 헤더 ───
  const renderGroupHeader = (g: { id: number | 'none'; title: string; color: string; rollup?: { total: number; progress_pct: number } | null; idx: number; isFirst: boolean; isLast: boolean }, count: number | string, pct: number) => {
    const gid = g.id;
    const isCollapsed = collapsed.has(gid);
    const editable = gid !== 'none';
    return (
      <GroupHeader $over={dragOverGroup === gid}
        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragOverGroup !== gid) setDragOverGroup(gid); }}
        onDragLeave={() => setDragOverGroup(prev => prev === gid ? null : prev)}
        onDrop={(e) => {
          e.preventDefault();
          const id = Number(e.dataTransfer.getData('text/plain'));
          const tk = tasks.find(x => x.id === id);
          if (tk) assignGroup(tk, gid === 'none' ? null : gid);
          setDragOverGroup(null); setDragTaskId(null);
        }}>
        <GroupCollapseBtn aria-label={isCollapsed ? t('list.group.expand', '펼치기') as string : t('list.group.collapse', '접기') as string}
          onClick={() => toggleCollapse(gid)}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
            style={{ transform: isCollapsed ? 'rotate(-90deg)' : 'none', transition: 'transform 0.15s' }}>
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </GroupCollapseBtn>
        <GroupDot style={{ background: g.color }} />
        {editingGroupId === gid && editable ? (
          <GroupTitleInput autoFocus value={groupTitleDraft}
            onChange={e => setGroupTitleDraft(e.target.value)}
            onBlur={() => renameGroup(gid as number)}
            onKeyDown={e => { if (isEnterAction(e)) (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditingGroupId(null); }} />
        ) : (
          <GroupTitle $editable={editable}
            onClick={() => { if (editable) { setEditingGroupId(gid as number); setGroupTitleDraft(g.title); } }}
            title={editable ? t('list.group.rename', '클릭하여 이름 변경') as string : undefined}>
            {g.title}
          </GroupTitle>
        )}
        <GroupCount>{count}</GroupCount>
        <GroupBar><GroupBarFill style={{ width: `${pct}%` }} /></GroupBar>
        <GroupPct>{pct}%</GroupPct>
        {editable && (
          <GroupActions>
            <GroupIconBtn disabled={g.isFirst} aria-label={t('list.group.moveUp', '위로') as string} title={t('list.group.moveUp', '위로') as string}
              onClick={() => moveGroup(gid as number, -1)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="18 15 12 9 6 15"/></svg>
            </GroupIconBtn>
            <GroupIconBtn disabled={g.isLast} aria-label={t('list.group.moveDown', '아래로') as string} title={t('list.group.moveDown', '아래로') as string}
              onClick={() => moveGroup(gid as number, 1)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><polyline points="6 9 12 15 18 9"/></svg>
            </GroupIconBtn>
            <GroupMoveWrap data-dropdown>
              <GroupIconBtn data-dropdown aria-label={t('list.group.menu', '그룹 메뉴') as string} title={t('list.group.menu', '그룹 메뉴') as string}
                onClick={() => setHeaderMenuGroupId(headerMenuGroupId === gid ? null : (gid as number))}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>
              </GroupIconBtn>
              {headerMenuGroupId === gid && (
                <FloatingMenu align="end" onDismiss={() => setHeaderMenuGroupId(null)}><GroupMenu data-dropdown>
                  <GroupMenuItem $danger onClick={() => removeGroup(gid as number)}>
                    {t('list.group.delete', '그룹 삭제')}
                  </GroupMenuItem>
                  <GroupMenuHint>{t('list.group.deleteHint', '소속 업무는 미분류로 이동됩니다')}</GroupMenuHint>
                </GroupMenu></FloatingMenu>
              )}
            </GroupMoveWrap>
          </GroupActions>
        )}
      </GroupHeader>
    );
  };

  const colRow = (
    <ColRow ref={ptColumns.containerRef}>
      {/* ★ 머리 칸과 행 칸은 **같은 cellStyle()** 에서 폭을 받는다(#236·10-14 어긋남이 다시 못 생기게).
          머리 칸을 끌면 좌우 이동, 칸 오른쪽 끝을 끌면 폭, 끝의 «열 설정» 에서 숨기기·되돌리기. */}
      {ptColumns.columns.map(c => {
        const sk = PT_SORT[c.key];
        return (
          <Col key={c.key} {...ptColumns.headerProps(c.key, { ...cellStyle(c, { phone: ptColumns.phone, titleMinW: 240 }), ...PT_CELL_STYLE[c.key] })}
            $center={PT_CENTER.has(c.key) || c.key === 'gantt'} onClick={sk ? () => handleSort(sk as SortKey) : undefined}>
            {c.key === 'gantt' && range ? <GanttHeader registry={gantt} range={range} tickMode="auto" />
              : <>{t(c.labelKey.replace('qtask:', ''), c.defaultValue)}{sk ? <> {sortIcon(sk as SortKey)}</> : null}</>}
            {(!c.flex || (c.resizable && ptColumns.columns.some(o => o.key !== c.key && o.flex))) && <ColumnResizeHandle api={ptColumns} colKey={c.key} />}
          </Col>
        );
      })}
      <ColumnSettingsButton api={ptColumns} testId="project-task-columns" />
    </ColRow>
  );

  // ─── 그룹 모드 렌더 ───
  // 새 추진과제 입력줄 — 맨 위(atTop: 위 [+ 추진과제])와 아래(마지막 그룹 다음) 두 자리가 같은 입력줄을 쓴다
  const newGroupInput = (atTop: boolean) => (
    <AddGroupRow data-testid={atTop ? 'project-group-new-top' : 'project-group-new'}>
      <GroupDot style={{ background: '#CBD5E1' }} />
      <GroupTitleInput autoFocus value={newGroupTitle}
        placeholder={t('list.group.newGroupPh', '그룹 이름 입력 (Enter 추가 / Esc 취소)') as string}
        onChange={e => setNewGroupTitle(e.target.value)}
        onKeyDown={e => {
          if (isEnterAction(e)) submitNewGroup(atTop);
          if (e.key === 'Escape') { setNewGroupTitle(''); if (atTop) onAddGroupTopClose?.(); else setAddingGroup(false); }
        }}
        onBlur={() => { if (!newGroupTitle.trim()) { if (atTop) onAddGroupTopClose?.(); else setAddingGroup(false); } }} />
    </AddGroupRow>
  );
  const addGroupBottom = addingGroup && !addGroupTop ? newGroupInput(false) : (
    projectId != null && <AddGroupBtn type="button" data-testid="project-group-add" onClick={() => { onAddGroupTopClose?.(); setNewGroupTitle(''); setAddingGroup(true); }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      {t('list.group.addGroup', '추진과제(그룹) 추가')}
    </AddGroupBtn>
  );

  if (grouped) {
    const ordered = [...(workstreams || [])].sort((a, b) => a.order_index - b.order_index);
    const groups: { id: number | 'none'; title: string; color: string }[] = [
      ...ordered.map((w, i) => ({ id: w.id, title: w.title, color: wsColor(w, i) })),
      { id: 'none' as const, title: t('list.group.none', '(그룹 없음)') as string, color: '#CBD5E1' },
    ];
    // 방어: 삭제된 그룹을 가리키는 stale workstream_id 도 미분류로 버킷 — 어느 그룹에도 안 잡혀 사라지는 회귀 차단.
    const validIds = new Set(ordered.map(w => w.id));
    const groupOf = (tk: TaskRow): number | 'none' => {
      const w = tk.workstream_id ?? null;
      return (w != null && validIds.has(w)) ? w : 'none';
    };
    const byGroup = (gid: number | 'none') => sortTasks(tasks.filter(tk => groupOf(tk) === gid));
    const noneTasks = byGroup('none');

    return (
      <>
        {colRow}
        {addGroupTop && newGroupInput(true)}
        {groupErr && <GroupMenuHint role="alert" style={{ padding: '6px 12px', color: '#B91C1C' }}>{groupErr}</GroupMenuHint>}
        {groups.map((g, gi) => {
          if (g.id === 'none' && noneTasks.length === 0) return null;  // 미분류 0건이면 헤더 숨김
          const gTasks = g.id === 'none' ? noneTasks : byGroup(g.id);
          // 거르는 중이면 걸러진 결과 0건인 그룹은 숨긴다. 진행률은 **거르기 전 전체**로(캔버스·서버 progress_pct 와 한 기준 · Fable),
          //   개수는 «보이는 수 / 전체 수».
          if (filterActive && gTasks.length === 0) return null;
          const all = (allTasks || tasks).filter(tk => groupOf(tk) === g.id);
          const count: number | string = filterActive ? `${gTasks.length} / ${all.length}` : gTasks.length;
          // 진행률 = 업무 progress_percent 평균 (백엔드 serializeWorkstream.progress_pct·캔버스와 동일 공식 — 단일 진실 원천).
          const pct = all.length > 0 ? Math.round(all.reduce((s, tk) => s + (tk.progress_percent || 0), 0) / all.length) : 0;
          const isCollapsed = collapsed.has(g.id);
          return (
            <Fragment key={String(g.id)}>
              {/* 추가 버튼은 **마지막 그룹 바로 다음·«(그룹 없음)» 앞** — 새 그룹이 서버에서 맨 뒤(= 이 자리)에 생긴다.
                  전엔 «(그룹 없음)» 아래 맨 끝에 있어서 누른 곳보다 위에 생겼다(Irene «위로 들어가서 헷갈려»). */}
              {g.id === 'none' && !filterActive && addGroupBottom}
              {renderGroupHeader(
                { id: g.id, title: g.title, color: g.color, idx: gi, isFirst: gi === 0, isLast: gi === ordered.length - 1 },
                count, pct,
              )}
              {!isCollapsed && (
                <GroupBody $over={dragOverGroup === g.id}
                  onDragOver={(e) => { e.preventDefault(); if (dragOverGroup !== g.id) setDragOverGroup(g.id); }}
                  onDragLeave={() => setDragOverGroup(prev => prev === g.id ? null : prev)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = Number(e.dataTransfer.getData('text/plain'));
                    const tk = tasks.find(x => x.id === id);
                    if (tk) assignGroup(tk, g.id === 'none' ? null : g.id);
                    setDragOverGroup(null); setDragTaskId(null);
                  }}>
                  {gTasks.length === 0
                    ? <GroupEmpty>{t('list.group.empty', '이 그룹에 업무가 없습니다 — 아래에서 추가하거나 드래그하세요')}</GroupEmpty>
                    : gTasks.map(renderTaskRow)}
                  {/* #120 — 그룹별 업무 직접 추가 (빈 그룹 포함) */}
                  {projectId != null && (addingInGroup === g.id ? (
                    <AddTaskInGroupRow>
                      <AddTaskInGroupInput autoFocus value={newGroupTaskTitle}
                        placeholder={t('list.group.addTaskPh', '업무 제목 입력 (Enter 추가 / Esc 취소)') as string}
                        onChange={e => setNewGroupTaskTitle(e.target.value)}
                        onKeyDown={e => { if (isEnterAction(e)) submitGroupTask(g.id); if (e.key === 'Escape') { setAddingInGroup(null); setNewGroupTaskTitle(''); } }}
                        onBlur={() => { if (!newGroupTaskTitle.trim()) setAddingInGroup(null); }} />
                      <AddTaskInGroupGo type="button" disabled={submittingGroupTask || !newGroupTaskTitle.trim()} onClick={() => submitGroupTask(g.id)}>
                        {t('list.group.addTaskGo', '추가')}
                      </AddTaskInGroupGo>
                    </AddTaskInGroupRow>
                  ) : (
                    <AddTaskInGroupBtn type="button" onClick={() => { setNewGroupTaskTitle(''); setAddingInGroup(g.id); }}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                      {t('list.group.addTask', '업무 추가')}
                    </AddTaskInGroupBtn>
                  ))}
                </GroupBody>
              )}
            </Fragment>
          );
        })}
        {noneTasks.length === 0 && !filterActive && addGroupBottom}
        {tasks.length === 0 && !addingGroup && <EmptyMsg>{t('list.empty', '업무가 없습니다')}</EmptyMsg>}
        {seriesDialog}
      </>
    );
  }

  // ─── 플랫 모드 (그룹 prop 없을 때 — 기존 동작) ───
  return (
    <>
      {colRow}
      {sorted.map(renderTaskRow)}
      {sorted.length === 0 && <EmptyMsg>{t('list.empty', '업무가 없습니다')}</EmptyMsg>}
      {seriesDialog}
    </>
  );
};

export default ProjectTaskList;

