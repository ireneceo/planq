import React, { Fragment, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import PersonName from '../../components/Common/PersonName';
import { useTableColumns } from '../../hooks/useTableColumns';
import { cellStyle } from '../../components/Common/DataTable/columns';
import { useTablePrefsStore } from '../../hooks/useTablePrefsStore';
import { ColumnResizeHandle, ColumnSettingsButton } from '../../components/Common/DataTable/ColumnControls';
import { qtaskColumnDefs, QT_SORT, QT_SORT_ICON, QT_CENTER, QT_CELL_STYLE, type QtColKey } from './qtaskColumns';
import { SkeletonList } from '../../components/Common/Skeleton';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { listRowTitleCss, CONTROL } from '../../theme/tokens';
import { escapeConsumedByOverlay } from '../../hooks/useEscapeStack';
import { createTaskTag } from '../../components/QTask/createTaskTag';
import { useTranslation } from 'react-i18next';
import AutoSaveField, { type AutoSaveHandle } from '../../components/Common/AutoSaveField';
import { quickActionFor, rowAckPending } from '../../components/QTask/popoutQuickAction';
import { useRowSubmit } from '../../components/QTask/useRowSubmit';   // 행에서 확인요청 — 누르면 바로(D74)
import { AckBtn as PopAckBtn, AckIcon, SubmitBtn as PopSubmitBtn, SendIcon as RowSendIcon } from '../../components/QTask/TaskPopoutView.styles';   // 체크박스 노출 규칙 — 팝아웃과 단일 원천
import { useAuth } from '../../contexts/AuthContext';
import { useTabActive } from '../../contexts/TabActiveContext';
import { joinRoom, leaveRoom, onSocket, getSocket } from '../../services/socket';
import CapacityWorkdays, { type CapacityInfo } from '../../components/QTask/CapacityWorkdays';
import CommentContextTag from '../../components/QTask/CommentContextTag';   // 댓글이 확인 요청·승인·수정 요청과 함께 남긴 글인지
import { apiFetch } from '../../contexts/AuthContext';
import CalendarPicker from '../../components/Common/CalendarPicker';
import { PanelLayout, Panel } from '../../components/Layout/PanelLayout';
import PlanQSelect from '../../components/Common/PlanQSelect';
import { todayInTz, mondayOfDateStr, addDaysStr, detectBrowserTz } from '../../utils/timezones';
import { inTodaySet, isUnackedRequestToMe, isFutureOnly } from '../../utils/todayTaskSet';
import { STATUS_CODES, STATUS_COLOR, displayStatus, getStatusLabel, statusOptionsFor, type StatusCode } from '../../utils/taskLabel';
import { listSeenText } from '../../components/QTask/reviewSeen';
import { getRoles, primaryPerspective, isReviewingOthersTask } from '../../utils/taskRoles';
import TaskQuickSearch from '../../components/QTask/TaskQuickSearch';
import TaskDetailDrawer from '../../components/QTask/TaskDetailDrawer';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { cacheKey, readCache, hasCache, writeCache } from '../../lib/pageCache';
import TaskRowActionMenu from '../../components/QTask/TaskRowActionMenu';
import { useCueAgentEnabled } from '../../hooks/useCueAgentEnabled';
import { CueTaskChip, CueDelegateDialog, CueTaskFilter, CueSuggestSection } from '../../components/CueAgent/lazy';
import FloatingMenu from '../../components/Common/FloatingMenu';
import { responsiveDrawerWidth } from '../../utils/responsiveDrawer';
import { plainToHtml } from '../../utils/plainToHtml';
import { takeVoiceHandoff, type VoiceHandoff } from '../../utils/voiceHandoff';
import { taskParamsToInitial } from '../../utils/cueFormSeed';
import { identityText } from '../../components/Common/IdentityContext';
import AiTaskCreateModal, { type AiSeed } from '../../components/QTask/AiTaskCreateModal';
import TemplateSelectModal from '../../components/QTask/TemplateSelectModal';
import CueTaskBar from '../../components/QTask/CueTaskBar';
import AiActionButton from '../../components/Common/AiActionButton';
import EmptyState from '../../components/Common/EmptyState';
import { StatusGlyph } from '../../components/Common/Icons';
import SearchBox from '../../components/Common/SearchBox';
import HighlightText from '../../components/Common/HighlightText';
import FloatingPanelToggle, { PANEL_WIDTH_CSS } from '../../components/Common/FloatingPanelToggle';
import TaskCreateForm, { type TaskCreateInitial, type TaskCreatedTask } from '../../components/QTask/TaskCreateForm';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useListKeyboardNav } from '../../hooks/useListKeyboardNav';
import { useRevealSelectedRow } from '../../hooks/useRevealSelectedRow';
import { formatHours, sameHours, utilizationPercent, utilizationStatus, UTIL_COLOR } from '../../utils/hours';
import HelpDot from '../../components/Common/HelpDot';
import { displayName } from '../../utils/displayName';
import { deleteTaskRequest } from '../../utils/taskDeleteError';
import { placeCopiesBelow, copiedTask } from '../../utils/copyPlacement';
import TaskCandidateCard from '../../components/Common/TaskCandidateCard';
import { useMyCandidates } from '../../components/Candidates/useMyCandidates';
import i18nClient from '../../i18n';
import { formatRRuleLabel } from '../../utils/recurrence';
import WeeklyReviewModal from '../../components/QTask/WeeklyReviewModal';
import WeeklyReviewTab from '../../components/QTask/WeeklyReviewTab';
import { type TaskTagLite } from '../../components/QTask/TagChips';
import RowTags from '../../components/QTask/RowTags';
import { DesktopOnly, fmtDueShort } from '../../components/QTask/phoneRow';
import PhoneTaskRow from '../../components/QTask/PhoneTaskRow';   // 폰 목록 행 — 팝아웃 행 모양 + 카드/한 줄 보기(2026-11-06)
import { usePopoutDensity } from '../../components/QTask/usePopoutDensity';
import { DensityIcon } from '../../components/QTask/TaskPopoutView.styles';
import TaskPopoutView from '../../components/QTask/TaskPopoutView';
import { PopoutEmbedSlot } from '../../components/QTask/PopoutEmbedHead';
import { useFocusControl } from '../../hooks/useFocusControl';
import { LiveStatusText, TaskRowFocusButton } from '../../components/QTask/TaskRowFocusCell';
import OpenTaskPopoutButton from '../../components/QTask/OpenTaskPopoutButton';
import { useMenuReset } from '../../hooks/useMenuReset';
import TagManageModal from '../../components/QTask/TagManageModal';
import { usePanelStack } from '../../hooks/usePanelStack';
import { askCue } from '../../utils/cueAsk';
import { isEnterAction } from '../../utils/imeKey';
import ImportanceChip from '../../components/QTask/ImportanceChip';
import BatonChip from '../../components/QTask/baton/BatonChip';
import SecurityLevelBadge from '../../components/Common/SecurityLevelBadge';
import SeriesScopeDialog, { type SeriesScope } from '../../components/QTask/SeriesScopeDialog';
import { needsSeriesScope, isSeriesTask } from '../../utils/taskSeries';
import { belowTabs } from '../../theme/layout';
import { inReviewStage } from '../../utils/reviewStage';
import { SegmentedToggle, SegmentedBtn } from '../../components/Common/segmentedToggle';
import { HeaderCta, CtaPlus } from '../../components/Common/headerCta';
import { useRevealRow } from '../../hooks/useRevealRow';
import { orderProjectsForMe } from '../../utils/projectOrder';
import { isPanelToggleKey } from '../../utils/panelShortcut';
import { collaboratorIdsOf, isCollaboratorOf, isWatcherOnlyOf, isCollabOnlyFor } from '../../utils/taskPeople';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

// #249 — 우측 패널을 인라인으로 붙여둘 최소 뷰포트 폭.
//   이보다 좁으면 overlay(기본 닫힘 + 떠 있는 토글 + ⌘/·Ctrl+\)로 전환해 리스트가 전폭을 쓴다.
//   옛 값 1200 은 "노트북에서 창을 좀 작게 연" 전형(1280~1366)을 못 걸러 업무명이 압사했다.
//   ★ useIsNarrow 인자와 RightPanel 의 media query 가 **반드시 같은 값**이어야 한다 —
//     어긋나면 패널이 사라졌는데 토글도 안 나오는 사각지대가 생긴다.
const RIGHT_PANEL_INLINE_MIN = 1366;

// ─── Types ───
type Scope = 'mine' | 'workspace';
type ListTab = 'today' | 'week' | 'all' | 'requested' | 'watching' | 'weekly-review' | 'workspace-tasks' | 'workspace-weekly' | 'workspace-monthly';
type ViewMode = 'list' | 'kanban';
// 목록 받는 상한 — 1,000건 × 5쪽. 상한 안내 문구도 이 두 값으로 센다(숫자를 두 곳에 적지 않는다).
const TASK_LIST_PAGE = 1000;
const TASK_LIST_PAGES = 5;
const TASK_LIST_MAX = TASK_LIST_PAGE * TASK_LIST_PAGES;
// 처음 그릴 몫 — 최신순이라 대개 열린 업무가 다 들어온다. 나머지는 뒤에서 병렬로 받는다.
const TASK_FIRST_PAGE = 200;
// 한 번에 그리는 행 수 — 목록 끝에 닿으면 이만큼씩 더 그린다(행 하나가 셀렉트·슬라이더·메뉴를 가진 무거운 행이다).
const ROW_CHUNK = 80;
const DONE_RECENT_DAYS = 30;
/** 서버 done=recent 의 기준일(YYYY-MM-DD) — 기간 필터가 이보다 앞이면 끝난 업무를 전부 받는다 */
function doneRecentFromStr(): string {
  const d = new Date(Date.now() - DONE_RECENT_DAYS * 24 * 3600 * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
interface OrgUnitLite { id: number; name: string; name_en?: string | null }
interface MemberOption { user_id: number; name: string; is_ai?: boolean; department?: OrgUnitLite | null; team?: OrgUnitLite | null; }
type SortKey = 'priority_order' | 'title' | 'status' | 'estimated_hours' | 'actual_hours' | 'progress_percent' | 'due_date';
type SortDir = 'asc' | 'desc';

interface TaskRow {
  id: number; title: string; description: string | null; status: string;
  hold_reason?: string | null;   // #206 — 보류 사유(리스트 title·칸반 카드 표시)
  /** 보류·외부컨펌 직전 상태 — 리스트업 판정 전용(utils/reviewStage). 화면에 표시하지 않는다. */
  hold_prev_status?: string | null;
  has_unread?: boolean;
  priority_order: number | null; start_date: string | null; due_date: string | null;
  /** #353 ⑤ 중요도 — 주간 랭킹 priority_order 와 다른 것. */
  priority_level?: 'low' | 'normal' | 'high' | 'urgent' | null;
  /** 보안등급 — 내부·기밀이면 제목 옆 배지(문서·파일·Q info 목록과 같은 표시, 2026-12-01) */
  security_level?: 'general' | 'internal' | 'confidential' | null;
  estimated_hours: number | null; actual_hours: number; progress_percent: number;
  // 최신 estimation 출처 — 'ai' 면 시각 분기 (회색 + ✨), 'user' / null 은 일반
  latest_estimation_source?: 'ai' | 'user' | null;
  // actual_hours 출처 — 'auto' (status 전환 자동 누적, 회색) vs 'user' (직접 입력, 검정). 사이클 N+6.
  actual_source?: 'auto' | 'user' | null;
  planned_week_start: string | null;
  // ★ category 는 **동결** 컬럼이다 (#250 ③청크) — QTask UI 에 노출된 적이 없고, 태그가 그 역할을 맡는다.
  //   새 UI 에 노출하지 말 것. 태그로의 승격/폐기는 후속 결정 항목 (routes/task_tags.js 헤더 참조).
  category: string | null;
  // #250 — 백엔드가 이름 사전순으로 실어 보낸다. [0] 이 대표 태그.
  tags?: TaskTagLite[] | null;
  // 이어지는 업무 칩 — 서버 계산(locked/ready/slip). 고객 응답엔 없다(docs/TASK_BATON_DESIGN.md §6-3)
  baton_state?: string | null; baton_reason?: string | null; baton_blocker?: { id?: number; title?: string; hidden?: boolean } | null;
  completed_at?: string | null;
  assignee_id: number | null; project_id: number | null; created_by: number;
  // Phase 1 워크플로우 필드
  source?: 'manual' | 'internal_request' | 'qtalk_extract';
  request_by_user_id?: number | null;
  request_ack_at?: string | null;
  review_round?: number | null;
  review_policy?: 'all' | 'any';
  reviewers?: Array<{ id: number; user_id: number; state: 'pending'|'approved'|'revision'; is_client?: boolean }>;
  watchers?: Array<{ id: number; user_id: number; role?: 'watcher'|'collaborator' }>;  // role — 함께 하는 사람(2026-12-05)
  Project?: { id: number; name: string } | null;
  assignee?: { id: number; name: string } | null;
  requester?: { id: number; name: string } | null;
  // 정기업무 — parent: rule != null && parent_id == null. instance: rule == null && parent_id != null.
  recurrence_rule?: string | null;
  recurrence_parent_id?: number | null;
  next_occurrence_at?: string | null;
  createdAt: string;
}
interface IssueRow { id: number; body: string; author?: { name: string }; projectName?: string; }
interface NoteRow { id: number; body: string; author?: { name: string }; visibility?: string; projectName?: string; }
interface CommentAttach { id: number; stored_name?: string; original_name: string; file_size: number; mime_type: string | null; }
interface CommentRow { id: number; content: string; createdAt: string; author?: { id?: number; name: string }; Task?: { id: number; title: string }; attachments?: CommentAttach[]; context?: string | null; }

// 라벨·displayStatus·STATUS_COLOR 는 utils 로 이동 — 관점별 라벨 반영
// (utils/taskLabel.ts + utils/taskRoles.ts)

// #206 — 보류/외부컨펌은 회색으로 탈색한다(진행률 값 자체는 보존).
//   teal 로 두면 "지금 흐르는 중"으로 읽혀 보류 상태와 모순.
function sliderColor(status?:string){
  return (status==='on_hold'||status==='external_review') ? '#94A3B8' : '#14B8A6';
}

// 우선순위 번호(1,2,3..)를 매길 때의 정렬 사슬.
//   ★ 팝아웃 `TaskPopoutView.tsx` 의 prioMap 비교자와 **동일**해야 한다 — 두 화면의 번호 칩이 갈리면
//     사용자에겐 버그로 보인다. 사슬: priority(asc) → 완료 뒤로 → 마감(null last) → 제목.
//   ★ 예전에는 "이미 정렬된 filtered 를 priority 만으로 stable sort" 해서 tie 순서가 입력 순서에
//     암묵 의존했다. 입력이 바뀌면 조용히 깨지므로 사슬을 명시한다.
function cmpNullLastStr(a?:string|null,b?:string|null){
  if(!a&&!b)return 0;
  if(!a)return 1;
  if(!b)return -1;
  return a<b?-1:a>b?1:0;
}
function byPriorityChain(a:TaskRow,b:TaskRow):number{
  const p=(a.priority_order||0)-(b.priority_order||0);
  if(p!==0)return p;
  const doneRank=(t:TaskRow)=>(t.status==='completed'||t.status==='canceled')?1:0;
  const d=doneRank(a)-doneRank(b);
  if(d!==0)return d;
  const due=cmpNullLastStr(a.due_date,b.due_date);
  if(due!==0)return due;
  const title=(a.title||'').localeCompare(b.title||'');
  if(title!==0)return title;
  // ★ 맨 끝 절대 tie-break — 서버 services/taskPriority.js byPriorityChain 과 문자 그대로 동일해야 한다.
  //   id 를 **위로 올리지 말 것**(옛 실버그: 두 화면 번호가 갈리고 같은 화면 안에서도 행 순서와
  //   칩 번호가 역전됐다). 여기 맨 끝의 id 는 완전 동률일 때 순서를 결정론적으로 고정할 뿐이다.
  return a.id-b.id;
}

// 날짜 범위 셀 — 시작+마감 통합. 클릭 시 캘린더 피커 열림
// 운영 #279 — readOnly 면 피커를 열지 않는다 (저장 실패를 보여주는 대신 애초에 못 열게).
const DateRangeCell:React.FC<{
  start:string|null|undefined; due:string|null|undefined;
  onSave:(start:string|null,due:string|null)=>void;
  dueColor?:string;
  readOnly?:boolean;
  readOnlyHint?:string;
}>=({start,due,onSave,dueColor,readOnly,readOnlyHint})=>{
  const[open,setOpen]=React.useState(false);
  const anchorRef=React.useRef<HTMLButtonElement>(null);
  const s=start?.slice(0,10)||''; const d=due?.slice(0,10)||'';
  const fmt=(v:string)=>v?v.slice(5).replace('-','/'):'';
  const label=s&&d?(s===d?fmt(d):`${fmt(s)} ~ ${fmt(d)}`):d?fmt(d):s?fmt(s):'-';
  const hasValue=!!(s||d);
  return(<>
    <DateTrigger ref={anchorRef} $color={dueColor} $empty={!hasValue}
      disabled={!!readOnly} title={readOnly?readOnlyHint:undefined}
      onClick={e=>{e.stopPropagation();if(readOnly)return;setOpen(v=>!v);}}>
      {label}
    </DateTrigger>
    {open&&!readOnly&&<CalendarPicker isOpen={open} startDate={s||d} endDate={d||s} anchorRef={anchorRef}
      onRangeSelect={(a,b)=>{onSave(a||null,b||null);}} onClose={()=>setOpen(false)} />}
  </>);
};
// fmtDate removed — using native date inputs now

const QTaskPage:React.FC=()=>{
  const{t}=useTranslation('qtask');
  const{user}=useAuth();
  const isClient = user?.business_role === 'client';
  const bizId=user?.business_id||null;
  const myId=user?Number(user.id):-1;
  // 전체 보고서(통합) 는 owner/admin 전용 — 백엔드 /integrated 게이트와 일치. 멤버에겐 탭 자체 숨김.
  const myWsRole=(user?.workspaces||[]).find((w)=>w.business_id===bizId)?.role
    ||(user?.business_id===bizId?user?.business_role:null);
  const canManageReports=myWsRole==='owner'||myWsRole==='admin'||actsAsPlatformAdmin(user);
  // 운영 #279 — 기간(착수·마감) 편집 가능 여부. 백엔드 FIELD_RULES.due_date/start_date 와 같은 집합
  //   (담당자 OR 작성자 OR owner OR admin). 여태 프론트에 이 판정이 아예 없어 담당자에게 편집 가능한
  //   셀을 열어두고 저장 시점에 403 → "저장 실패" 만 떴다.
  const canEditDatesFor=useCallback((t:{created_by?:number|null;assignee_id?:number|null})=>(
    t.created_by===myId||t.assignee_id===myId
    ||myWsRole==='owner'||myWsRole==='admin'||actsAsPlatformAdmin(user)
  ),[myId,myWsRole,user?.platform_role]);

  const location=useLocation();
  const navigate=useNavigate();
  // pathname 기반 판정 (새로고침 시에도 안정적). useParams 는 라우트 매칭 변형에 취약해서 회피
  const scope:Scope=location.pathname.endsWith('/tasks/workspace')?'workspace':'mine';

  // 탭은 URL ?tab= 로 동기화 (리프레시 후 같은 탭 유지)
  // useState lazy init — 첫 마운트 시 window.location.search 직접 읽어 SSR/hydration 영향 회피
  const[tab,_setTab]=useState<ListTab>(() => {
    const search = typeof window !== 'undefined' ? window.location.search : location.search;
    const v = new URLSearchParams(search).get('tab');
    const mineTabs: ListTab[] = ['today', 'week', 'all', 'requested', 'watching', 'weekly-review'];
    const wsTabs: ListTab[] = ['workspace-tasks', 'workspace-weekly', 'workspace-monthly'];
    const isWorkspace = (typeof window !== 'undefined' ? window.location.pathname : location.pathname).endsWith('/tasks/workspace');
    if (!isWorkspace && mineTabs.includes(v as ListTab)) return v as ListTab;
    if (isWorkspace && wsTabs.includes(v as ListTab)) return v as ListTab;
    // 고객은 «요청하기» 탭으로 연다 (2026-11-06 Irene «권고대로») — 고객의 오늘/이번 주는 «고객이 할 차례(컨펌)» 만 올려
    //   요청한 업무가 단계마다 나왔다 사라졌다. 진행 상황을 단계별로 다 보는 곳은 요청하기 탭이다(목록 기준은 안 바꾼다).
    return isWorkspace ? 'workspace-tasks' : (isClient ? 'requested' : 'week');
  });
  const setTab=(t:ListTab)=>{
    _setTab(t);
    const sp = new URLSearchParams(window.location.search);
    sp.set('tab', t);
    sp.delete('task'); // 탭 변경 시 detail 패널도 같이 정리 (closeDetail race 회피)
    navigate({ pathname: window.location.pathname, search: '?' + sp.toString() }, { replace: true });
  };
  const setScope=(s:Scope)=>{
    // scope 변경 시 적절한 default tab 으로 reset
    let nextTab = tab;
    if(s==='workspace'&&!['workspace-tasks','workspace-weekly','workspace-monthly'].includes(tab))nextTab='workspace-tasks';
    if(s==='mine'&&['workspace-tasks','workspace-weekly','workspace-monthly'].includes(tab))nextTab='week';
    _setTab(nextTab);
    const sp = new URLSearchParams(location.search);
    sp.set('tab', nextTab);
    navigate({ pathname: s==='workspace'?'/tasks/workspace':'/tasks', search: '?' + sp.toString() });
  };
  // 권한 없는 멤버가 URL 로 전체 보고서 탭 직접 진입 시 전체 업무로 폴백 (빈 화면 방지)
  useEffect(()=>{ if((tab==='workspace-weekly'||tab==='workspace-monthly')&&!canManageReports) setTab('workspace-tasks'); },[tab,canManageReports]);  // eslint-disable-line react-hooks/exhaustive-deps
  const[weeklyReviewModalOpen,setWeeklyReviewModalOpen]=useState(false);
  // 우선순위: URL (?view=) > localStorage > 기본값 'list'
  const[viewMode,setViewMode]=useState<ViewMode>(()=>{
    const urlView=new URLSearchParams(location.search).get('view');
    if(urlView==='list'||urlView==='kanban')return urlView;
    try{ return (localStorage.getItem('qtask_view_mode') as ViewMode)||'list'; }catch{ return 'list'; }
  });
  const changeView=(v:ViewMode)=>{
    setViewMode(v);
    try{localStorage.setItem('qtask_view_mode',v);}catch{/* ignore */}
    // URL 싱크 — 기본값 list 는 파라미터 생략
    const sp=new URLSearchParams(location.search);
    if(v==='list')sp.delete('view'); else sp.set('view',v);
    const qs=sp.toString();
    navigate(qs?`${location.pathname}?${qs}`:location.pathname,{replace:true});
  };
  // 재진입 즉시 표시 — 지난 목록이 있으면 그것으로 그리고 시작(전체 화면 "Loading..." 회피).
  //   서버 값이 오면 그대로 덮어쓴다. 캐시는 표시를 앞당길 뿐 진실의 원천이 아니다.
  const taskCacheKey=cacheKey('qtask',myId,bizId);
  const[allTasks,setAllTasks]=useState<TaskRow[]>(()=>readCache<TaskRow[]>(cacheKey('qtask',myId,bizId))??[]);
  // 방금 복사한 업무 → 원본 id (원본 바로 아래에 보이게 · utils/copyPlacement)
  const[copyAnchors,setCopyAnchors]=useState<Map<number,number>>(()=>new Map());
  // 시작/멈춤 + «지금 작업중» (2026-10-27 Fable 설계 B) — 팝아웃과 **같은 훅·같은 버튼**. 훅은 페이지에 한 번.
  //   시작이 상태를 옮기면 그 행만 고친다 — 목록 전체를 다시 받지 않는다(팝아웃 흰 화면과 같은 길).
  const focus=useFocusControl({businessId:bizId?Number(bizId):null,myId,onTaskChanged:(id,status)=>{
    setAllTasks(prev=>prev.map(x=>x.id===id?{...x,status}:x) as never[]);
  }});
  // #403 — 목록에서 반복 시리즈의 공유 값을 바꿀 때 적용 범위를 묻는다 (업무 상세와 같은 규칙).
  const [seriesAsk, setSeriesAsk] = useState<{ taskId: number; patch: Record<string, unknown> } | null>(null);
  const[members,setMembers]=useState<MemberOption[]>(()=>readCache<MemberOption[]>(cacheKey('qtask-members',myId,bizId))??[]);
  const[aiOpen,setAiOpen]=useState(false);
  // 템플릿 적용 화면에서 «AI 로 고쳐 넣기» — 템플릿 항목으로 AI 업무추가를 연다(닫으면 비운다).
  const[aiSeed,setAiSeed]=useState<AiSeed|null>(null);
  const[tplSelOpen,setTplSelOpen]=useState(false);
  const[tplSelInitialId,setTplSelInitialId]=useState<number|null>(null);
  // 인라인 "아래에 업무 추가" — ProjectTaskList 와 동일 패턴
  const[addingBelowId,setAddingBelowId]=useState<number|null>(null);
  const[newBelowTitle,setNewBelowTitle]=useState('');
  const[submittingBelow,setSubmittingBelow]=useState(false);
  const[assigneeFilter,setAssigneeFilter]=useState<number|null>(null); const askedAssignee=Number(new URLSearchParams(location.search).get('assignee'))||null; useEffect(()=>{ if(askedAssignee)setAssigneeFilter(askedAssignee); },[askedAssignee]); // workspace mode 담당자 필터(대시보드 «사람별 업무량» 이 ?assignee= 로 연다)
  // ★ "못 불러옴" 과 "업무 없음" 은 다른 상태다(500 재현으로 실측 — 오류인데 빈 상태가 떴다).
  const[loadError,setLoadError]=useState(false);
  // 끝난 업무는 처음엔 최근 30일만 받는다(조직 0단계 0-5, docs/ORG_STAGE0_DESIGN.md 9절 8).
  //   완료 가리기를 끄거나·완료/취소로 거르거나·검색하거나·기간을 30일 앞으로 옮기면 전부 받는다(fullDone).
  const[fullDone,setFullDone]=useState(false);
  // 받을 수 있는 상한(TASK_LIST_PAGES × TASK_LIST_PAGE)에 닿았으면 화면이 말한다 — 조용히 잘리지 않게
  const[listCapped,setListCapped]=useState(false);
  // 첫 쪽만 그려 놓고 나머지를 받는 중 — 목록 끝이 «불러오는 중» 을 말한다(load 참조)
  const[listPartial,setListPartial]=useState(false);
  // 나눠 그리기 — 처음 ROW_CHUNK 행만 그리고 목록 끝 감시줄이 보이면 더 그린다
  const[rowLimit,setRowLimit]=useState(ROW_CHUNK);
  const rowSentinelRef=useRef<HTMLDivElement|null>(null);
  const[capacity,setCapacity]=useState<CapacityInfo>({daily:8,days:5,rate:1,weekly:40});
  const[issues,setIssues]=useState<IssueRow[]>([]);
  const[notes,setNotes]=useState<NoteRow[]>([]);
  const[loading,setLoading]=useState(()=>!hasCache(cacheKey('qtask',myId,bizId)));
  const[rightCollapsed,setRightCollapsed]=useState(false);
  const[detailTaskId,setDetailTaskId]=useState<number|null>(()=>{
    const q=new URLSearchParams(location.search).get('task');
    return q?Number(q):null;
  });
  // 검색·알림으로 연 업무는 **목록에서도 보여야** 한다 (hooks/useRevealSelectedRow)
  useRevealSelectedRow(detailTaskId);
  // ★ 2·3단 단일 계약(hooks/usePanelStack). 자체 useIsNarrow 판정을 여기로 흡수한다 —
  //   분기점이 페이지마다 흩어져 있어 화면마다 동작이 달랐다(Irene, 2026-08-25).
  //   Q Task 작업대는 넓어야 쓸모 있어 3단 상한만 1366 으로 올린다(계약 안에서).
  const panel = usePanelStack(!!detailTaskId, true, () => closeDetail?.(), RIGHT_PANEL_INLINE_MIN);
  // 계약 값을 그대로 쓴다 — 자체 상태(isNarrow·rightOverlayOpen)를 따로 두면 다시 갈라진다.
  const isNarrow = panel.drilldown || panel.cols === 2;
  // ★ 운영 신고 (Irene, 2026-08-28): "모바일에서 업무추가버튼 누르면 상단 제목이 가려져."
  //   폰에서 이 폼은 전체화면인데 입력에 autoFocus 가 걸려 있어 **열리자마자 키보드가 튀어오른다**.
  //   화면 667 중 330 을 키보드가 먹어, 사용자는 폼을 보기도 전에 좁은 틈만 보게 된다.
  //   폰에서만 자동 포커스를 끈다 — 먼저 폼을 보고, 입력할 때 사용자가 직접 탭한다.
  //   (isNarrow 는 레이아웃 기준이라 태블릿·분할에서도 참이다 — 여기선 폰만 대상이라 별도 판정)
  const isPhone = useMediaQuery('(max-width: 640px)');
  // 폰은 리스트 하나 + 보기 두 가지(카드 / 한 줄) — 팝아웃 «오늘 내 업무» 와 같은 축(Irene 2026-11-06).
  //   칸반은 폰에서 가로로 칸을 넘겨야 해 업무 처리용이 아니다 → 폰에서는 리스트로 그린다(저장된 보기값은 그대로 — 데스크탑에서 다시 칸반).
  const effViewMode:ViewMode=isPhone?'list':viewMode;
  const phoneDensity=usePopoutDensity('planq:qtask:phoneDensity');
  // 폰 «오늘·이번 주» = 팝아웃 본체를 얹는다 — 보일 칸 고르기·바로 입력·보기 기준/정렬이 팝아웃과 같은 모양(2026-11-18 Irene).
  //   고객은 그대로(요청하기 탭 안내 빈 화면 등 고객 전용 흐름이 이 목록에 있다).
  const phonePopout=isPhone&&scope==='mine'&&(tab==='today'||tab==='week')&&!isClient;
  // 폰(≤640)은 상태·태그·담당자 필터를 [필터] 버튼 하나로 접는다 — 펼쳐 두면 목록 위가 화면의 절반을 먹었다(2026-10-15).
  const [phoneFiltersOpen, setPhoneFiltersOpen] = useState(false);
  const rightOverlayOpen = panel.asideOpen;
  const setRightOverlayOpen = (v: boolean | ((x: boolean) => boolean)) =>
    panel.setAsideOpen(typeof v === 'function' ? (v as (x: boolean) => boolean)(panel.asideOpen) : v);
  useBodyScrollLock(isNarrow&&rightOverlayOpen);

  // 키보드 단축키: ⌘/ (mac) · Ctrl+\ (win) → 우측 패널 토글
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{
      if(isPanelToggleKey(e)){
        e.preventDefault();
        if(isNarrow)setRightOverlayOpen(x=>!x);
        else setRightCollapsed(x=>!x);
      }
    };
    window.addEventListener('keydown',onKey);
    return()=>window.removeEventListener('keydown',onKey);
  },[isNarrow]);
  const[holidayDays,setHolidayDays]=useState(0);
  // WORK_FLOW §6 (U5) — 실측 참여율 자동 제안 (포커스 커버리지 충분할 때만 서버가 반환)
  const[rateSuggestion,setRateSuggestion]=useState<{percent:number;focusHours:number;weeks:number}|null>(null);

  // 워크스페이스 tz 기준 오늘/월요일 — 모든 업무 경계 계산의 기준
  const wsTz=user?.workspace_timezone||detectBrowserTz();
  // ★ 자정 롤오버 — "오늘" 탭이 생기면서 필요해졌다. 상수로 두면 창을 밤새 열어둔 사용자의
  //   오늘 목록이 어제에 머문다(주 단위일 땐 주 경계에서만 드러나던 결함).
  //   60초 타이머 + 탭 복귀(visibility) 시 재평가.
  const[todayStr,setTodayStr]=useState<string>(()=>todayInTz(wsTz));
  useEffect(()=>{
    const sync=()=>setTodayStr(prev=>{const now=todayInTz(wsTz);return now===prev?prev:now;});
    sync();
    const id=window.setInterval(sync,60000);
    const onVis=()=>{if(document.visibilityState==='visible')sync();};
    document.addEventListener('visibilitychange',onVis);
    window.addEventListener('focus',onVis);
    return()=>{window.clearInterval(id);document.removeEventListener('visibilitychange',onVis);window.removeEventListener('focus',onVis);};
  },[wsTz]);
  const thisMondayStr=mondayOfDateStr(todayStr);

  // Period range (기본: 이번 주 월~금)
  const[periodFrom,setPeriodFrom]=useState(()=>thisMondayStr);
  const[periodTo,setPeriodTo]=useState(()=>addDaysStr(thisMondayStr,6));

  // Filters
  const[search,setSearch]=useState('');
  const[statusFilter,setStatusFilter]=useState('');
  // Cue 에이전트(내 PC) — 꺼지면 아래 셋은 쓰이지 않는다(조각도 안 실림)
  const cueAgentOn=useCueAgentEnabled();
  const[cueIds,setCueIds]=useState<Set<number>|null>(null);   // 필터 «Cue» 가 고른 업무 id(null = 거르지 않음)
  const[cueDelegateId,setCueDelegateId]=useState<number|null>(null);
  // #250 — 태그 필터. ★ 이 값은 `filtered`(보기 옵션) 에만 들어간다.
  //   weekSet / displayPriorityMap / 서버 재인덱스 입력에는 **절대 닿지 않는다** —
  //   보기 옵션이 우선순위 번호의 정본 집합을 좁히면 필터 밖 업무의 번호와 충돌한다
  //   (2026-07-28 실사고. inWeekCanonical 주석 참조).
  const[tagFilter,setTagFilter]=useState<number|null>(null);
  const[tagDict,setTagDict]=useState<Array<{id:number;name:string;color:string|null;usage_count?:number}>>([]);
  const[tagManageOpen,setTagManageOpen]=useState(false);
  // 기본 true: 체크박스 = 완료 = 리스트에서 사라짐 (완료 업무 다시 보려면 헤더 체크 해제)
  const[hideCompleted,setHideCompleted]=useState(true);
  // week 탭 — "완료 가리기" (다른 탭과 동일 라벨). 기본 체크 해제 = 완료 보임.
  const[hideCompletedInWeek,setHideCompletedInWeek]=useState(false);
  const[rightWidth,setRightWidth]=useState<number>(()=>{
    try{const v=localStorage.getItem('qtask_right_width');return v?Math.max(320,Math.min(720,Number(v))):420;}catch{return 420;}
  });
  const rightResizingRef=useRef(false);
  const[drawerWidth,setDrawerWidth]=useState<number>(()=>responsiveDrawerWidth('qtask_drawer_width'));
  const drawerResizingRef=useRef(false);
  useEffect(()=>{
    const onMove=(e:MouseEvent)=>{
      if(rightResizingRef.current){
        const w=Math.max(320,Math.min(720,window.innerWidth-e.clientX));
        setRightWidth(w);
      }
      if(drawerResizingRef.current){
        const w=Math.max(420,Math.min(1000,window.innerWidth-e.clientX));
        setDrawerWidth(w);
      }
    };
    const onUp=()=>{
      if(rightResizingRef.current){
        rightResizingRef.current=false;
        try{localStorage.setItem('qtask_right_width',String(rightWidth));}catch{}
      }
      if(drawerResizingRef.current){
        drawerResizingRef.current=false;
        try{localStorage.setItem('qtask_drawer_width',String(drawerWidth));}catch{}
      }
      document.body.style.userSelect='';
      document.body.style.cursor='';
    };
    window.addEventListener('mousemove',onMove);
    window.addEventListener('mouseup',onUp);
    return()=>{window.removeEventListener('mousemove',onMove);window.removeEventListener('mouseup',onUp);};
  },[rightWidth,drawerWidth]);
  const startResize=(e:React.MouseEvent)=>{
    e.preventDefault();
    rightResizingRef.current=true;
    document.body.style.userSelect='none';
    document.body.style.cursor='col-resize';
  };
  // 기본 정렬 — 탭에 보이는 칸이 정한다 (2026-10-12, Irene: "기본 소팅이 마감일 기준으로 오래된 것부터 … 제대로 잡아줘")
  //   · 이번 주·오늘 탭: `#` 우선순위 번호(사람이 매긴 순서) → 마감 오래된 순 → 제목
  //   · 그 밖의 탭(전체·요청·워크스페이스): `#` 칸이 없다 → 마감 오래된 순(마감 없음 맨 뒤) → 제목.
  //     priority_order 는 업무의 전역 컬럼이라 지난 주 번호가 남은 업무가 마감과 상관없이 맨 위로 떴다.
  //   · 모든 탭: 완료·취소 맨 아래
  const[sortKey,setSortKey]=useState<SortKey>('priority_order');
  const[sortDir,setSortDir]=useState<SortDir>('asc');
  const hasPrioCol=tab==='week'||tab==='today';
  const titleMinW=scope==='workspace'?TITLE_MIN_W_WS:TITLE_MIN_W;
  const effSortKey:SortKey=(!hasPrioCol&&sortKey==='priority_order')?'due_date':sortKey;

  // Inline edit
  const[addingTask,setAddingTask]=useState(false);
  // 인라인(=표 하단 행 추가) 모드 여부. true=표 아래에서 폼 / false=우측 패널 폼
  const[addInline,setAddInline]=useState(false);
  // 모바일에서 업무추가 폼(우측 패널·오버레이)이 열리면 body 잠금 → data-overlay-open → 우하단 FAB 자동 숨김(#181).
  // 인라인 추가(표 하단)는 오버레이가 아니라 제외. ref-count 방식이라 위 rightOverlayOpen lock 과 병존 안전.
  useBodyScrollLock(isNarrow && addingTask && !addInline);
  // ── 업무 추가 폼 — 값·검증·제출은 components/QTask/TaskCreateForm 한 곳에 있다.
  //   여기는 **열고 닫는 것**과 **첫 값**만 쥔다(공유 타깃·음성 캡처가 채워 넣는 값).
  //   ★ 2026-09-12 — 여태 이 폼이 세 벌(표 아래 인라인 / 우측 드로어 / Q sale 상담)이었고
  //     이미 갈라져 있었다(태그는 인라인에만, 요청 탭 예측시간 가드는 드로어에 없었다).
  const[addInitial,setAddInitial]=useState<TaskCreateInitial|null>(null);
  const[addInitialNonce,setAddInitialNonce]=useState(0);
  // 폼을 여는 문은 하나다 — 열기와 첫 값이 떨어지면 "값이 안 채워진 채 열리는" 경우가 생긴다.
  const openAddForm=useCallback((inline:boolean, init:TaskCreateInitial|null)=>{
    setAddInitial(init);
    setAddInitialNonce(n=>n+1);
    setAddInline(inline);
    setAddingTask(true);
  },[]);
  const closeAddForm=useCallback(()=>{
    setAddingTask(false);
    setAddInline(false);
    setAddInitial(null);
  },[]);
  // 사이드바에서 Q task 를 **다시** 누르면 업무 추가 화면을 접고 목록으로 돌아온다.
  //   이 폼은 URL 에 없어(컴포넌트 state) 주소만으로는 안 닫힌다 — hooks/useMenuReset 참조.
  useMenuReset(closeAddForm, '/tasks');
  const[statusDropdownId,setStatusDropdownId]=useState<number|null>(null);

  // PWA Share Target 등에서 ?prefill= 으로 본문 전달받음. 마운트 시 한 번만 적용.
  // 사이클 N+56 — ?attachFileIds=1,2,3 도 같이 받아 새 task 모달 첨부 prefill.
  const [searchParams, setSearchParams] = useSearchParams();
  // 퀵메뉴 '+업무' 진입 → 일반 업무추가 드로어(일정·메일과 동일한 '추가' 팝업). (Irene — AI 분해모달 아님)
  //
  // 음성 캡처('말로 추가')도 같은 트리거로 들어온다. 다만 내용은 URL 이 아니라 **navigate state**
  // (`{ voice: VoiceHandoff }`) 로 온다 — 전사문을 주소창·히스토리에 남기지 않기 위해서다.
  // ★ state 는 반드시 이 effect 안에서, `setSearchParams` **전에** 읽어야 한다:
  //   setSearchParams 는 state 를 넘기지 않아 호출 순간 location.state 가 지워진다.
  //   (그래서 별도의 정리용 navigate 도 필요 없다 — 넣으면 방금 지운 create=1 이 되살아난다.)
  //   같은 이유로 재적용 방지용 ref 도 두지 않는다: `create=1` 과 state 가 **같이** 사라지므로 재실행은
  //   위 early-return 에서 끝난다. ref 를 두면 한 번 쓰인 뒤 영구 잠겨 **같은 페이지에서 두 번째로 말한
  //   내용이 통째로 버려진다** (시트는 RightDock 소속이라 /tasks→/tasks 이동은 remount 를 안 일으킨다).
  useEffect(() => {
    if (searchParams.get('create') !== '1') return;
    const voice = (location.state as { voice?: VoiceHandoff } | null)?.voice ?? takeVoiceHandoff('task');
    // 음성으로 받은 내용은 폼의 **첫 값**으로 넘긴다(값의 주인은 폼 컴포넌트다).
    //   detail 은 평문 — RichEditor 는 HTML 을 받으므로 여기서 바꿔 넘긴다(그대로 주면 개행이 사라진다).
    //   비어 있으면 **명시적으로 빈 문자열** — 안 그러면 직전 진입의 설명이 그대로 남는다.
    // 카드 [자세히 편집] — 카드에서 고친 도구 인자 그대로(utils/cueFormSeed 한 곳에서 칸으로 옮긴다)
    if (voice?.params) {
      openAddForm(false, taskParamsToInitial(voice.params));
      const nx = new URLSearchParams(searchParams); nx.delete('create'); setSearchParams(nx, { replace: true });
      return;
    }
    openAddForm(false, voice
      ? {
        title: voice.title || voice.text || '',
        description: voice.detail ? plainToHtml(voice.detail) : '',
        // 서버가 워크스페이스 멤버로 확정한 담당자만 쓴다(정확 일치). 확정 실패면 기본 로직대로.
        assigneeId: voice.assignee_user_id || (tab === 'requested' ? null : (myId ?? null)),
        dueDate: voice.when_start ? voice.when_start.slice(0, 10) : '',
      }
      : { assigneeId: tab === 'requested' ? null : (myId ?? null) });
    const next = new URLSearchParams(searchParams); next.delete('create'); setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, tab, myId, location.state, openAddForm]);
  // `/tasks?ai=1` — «AI 로 업무추가» 를 바로 연다(팀 적응 단계 «말로·AI 로 등록» 줄의 [열기], 2026-10-09).
  useEffect(() => {
    if (searchParams.get('ai') !== '1') return;
    setAiOpen(true);
    const next = new URLSearchParams(searchParams); next.delete('ai'); setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  // `/tasks?template=1` — 업무 틀 목록을 바로 연다(프로젝트 업무 탭과 같은 주소 규칙).
  useEffect(() => {
    if (searchParams.get('template') !== '1') return;
    setTplSelInitialId(null); setTplSelOpen(true);
    const next = new URLSearchParams(searchParams); next.delete('template'); setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const prefillAppliedRef = useRef(false);
  useEffect(() => {
    if (prefillAppliedRef.current) return;
    const prefill = searchParams.get('prefill');
    const attachFileIds = searchParams.get('attachFileIds');
    if (prefill || attachFileIds) {
      const init: TaskCreateInitial = {};
      if (prefill) {
        const decoded = decodeURIComponent(prefill);
        const lines = decoded.split('\n');
        init.title = lines[0]?.slice(0, 200) || '';
        // 공유로 들어온 평문을 RichEditor(HTML) 에 그대로 넣으면 개행이 전부 사라지고
        //   `<`·`&` 가 마크업으로 해석된다 (음성 경로와 같은 계열).
        if (lines.length > 1) init.description = plainToHtml(lines.slice(1).join('\n'));
      }
      if (attachFileIds) {
        const ids = attachFileIds.split(',').map(s => Number(s)).filter(n => Number.isFinite(n) && n > 0);
        if (ids.length > 0) init.fileIds = ids;
      }
      openAddForm(true, init);
      const next = new URLSearchParams(searchParams);
      next.delete('prefill');
      next.delete('attachFileIds');
      setSearchParams(next, { replace: true });
      prefillAppliedRef.current = true;
    }
  }, [searchParams, setSearchParams, openAddForm]);

  // 인박스 → 업무 후보 카드 강조 (사이클 N+9). 인박스 task_candidate 클릭 시 ?candidate=Y
  // → 우측 패널의 해당 카드로 스크롤 + flash. all 탭 자동 전환 + 우측 패널 자동 열기.
  // 사이클 N+26: 후보 못 찾을 때 silent 실패 대신 상단 안내 띠 노출 (사용자 표현: "눌러도 없어").
  const candidateFlashRef = useRef(false);
  const [candidateMissing, setCandidateMissing] = useState<string | null>(null);
  useEffect(() => {
    if (candidateFlashRef.current) return;
    const cid = searchParams.get('candidate');
    if (!cid) return;
    // 우측 패널 접혀있으면 펼침 + scope/tab 강제 (다른 탭에서 진입한 경우)
    setRightCollapsed(false);
    if (scope === 'mine' && tab !== 'all') setTab('all');
    // candidates 가 아직 로드 안 됐을 수 있어 polling — 최대 5초.
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      const el = document.querySelector(`[data-candidate-id="${cid}"]`) as HTMLElement | null;
      if (el) {
        clearInterval(timer);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.style.transition = 'background 0.3s, box-shadow 0.3s';
        el.style.boxShadow = '0 0 0 2px rgba(244,63,94,0.5)';
        el.style.background = 'rgba(244,63,94,0.08)';
        setTimeout(() => {
          el.style.boxShadow = '';
          el.style.background = '';
        }, 1800);
        const next = new URLSearchParams(searchParams);
        next.delete('candidate');
        setSearchParams(next, { replace: true });
        candidateFlashRef.current = true;
      } else if (tries >= 25) {  // 5s 대기 후 포기 — 보통 다른 워크스페이스 후보거나 이미 처리됨
        clearInterval(timer);
        candidateFlashRef.current = true;
        setCandidateMissing(cid);
        const next = new URLSearchParams(searchParams);
        next.delete('candidate');
        setSearchParams(next, { replace: true });
      }
    }, 200);
    return () => clearInterval(timer);
    // candidates 변화는 polling 으로 자동 감지 — deps 에 안 넣어도 OK.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setSearchParams]);
  // 지연 뱃지 quick chip popover (사용자 요청: 마감 지난 업무 즉시 갱신 안내)
  const[delayChipsForId,setDelayChipsForId]=useState<number|null>(null);
  // AI 예측시간 호출 상태 (per task)
  const[aiEstLoading,setAiEstLoading]=useState<Record<number,boolean>>({});
  const[aiEstFlash,setAiEstFlash]=useState<Record<number,boolean>>({});
  const[requestedComments,setRequestedComments]=useState<CommentRow[]>([]);
  // 업무 후보 = «내가 정리할 것»(확인 필요·Q task 배지와 같은 서버 함수 · 2-C R10) + 실시간
  const{candidates,setCandidates}=useMyCandidates(bizId??null,scope==='mine'&&tab==='all');
  const[periodPickerOpen,setPeriodPickerOpen]=useState(false);
  const periodAnchorRef=React.useRef<HTMLButtonElement>(null);
  const[dailyProgress,setDailyProgress]=useState<{date:string;est_used:number;act_used:number}[]>([]);
  // #254 — 업무별 기준선(기간 시작 이전 최신 스냅샷). 오늘 라이브 값도 같은 기준으로 Δ 를 내야
  //   과거일(서버 Δ)과 오늘(라이브)이 같은 선 위에 놓인다.
  const[progressBases,setProgressBases]=useState<Record<string,{act:number;est_done:number}>>({});
  const myMemberIdRef=useRef<number|null>(null);   // 가용시간 저장용 member row id (왕복 절약)
  // ★ P0-1 (Irene 승인 2026-08-24) — 쓰기 실패를 **절대 침묵시키지 않는다.**
  //   운영 실측 #228: 10시간·100% 를 넣었는데 요청이 실패했고 화면은 아무 말도 하지 않았다
  //   (`if(!r.ok) return;` + uncontrolled input 이 타이핑한 값을 붙들고 있어 "저장됨" 으로 보인다).
  //   그래서 "그래프가 틀렸다" 는 신고가 반복됐다 — 그래프는 맞았고 데이터가 안 들어갔다.
  const[saveErr,setSaveErr]=useState<string|null>(null);
  const saveErrTimer=useRef<number|undefined>(undefined);
  const reportSaveFail=useCallback((what:string,status?:number)=>{
    // 401 만 «로그인 만료» 다 — 403(권한 없음)을 만료로 말하면 고객 담당자가 완료하다 엉뚱한 안내를 받는다(2026-10-29).
    setSaveErr(status===401
      ? t('save.failAuth',{ defaultValue: '{{what}} 을(를) 저장하지 못했어요 — 로그인이 만료되었을 수 있어요. 새로고침 후 다시 시도해 주세요.', what })as string
      : status===403
      ? t('save.failForbidden',{ defaultValue: '{{what}} 을(를) 바꿀 권한이 없어 저장하지 못했어요.', what })as string
      : t('save.fail',{ defaultValue: '{{what}} 을(를) 저장하지 못했어요. 값이 서버에 반영되지 않았습니다.', what })as string);
    if(saveErrTimer.current)window.clearTimeout(saveErrTimer.current);
    saveErrTimer.current=window.setTimeout(()=>setSaveErr(null),8000);
  },[t]);

  const thisMonday=thisMondayStr;

  // ── 업무 생성 기본값의 단일 원천 ────────────────────────────────────────
  //   "오늘/이번 주 나의 업무" 에서 만든 업무는 **그 목록 안에 남아야 한다.**
  //   여태 규칙이 일반 추가 폼에만 있어서, 같은 탭의 Cue 바·행 아래 추가로 만들면
  //   방금 만든 업무가 즉시 사라졌다(Irene 신고). 정의를 여기 한 곳에 두고 전부 이걸 쓴다.
  //   · due_date = 오늘 → 오늘 탭 술어(due === today) 통과. 주간 술어도 함께 통과.
  //   · planned_week_start = 이번 주 월요일 → 이번 주 탭 술어 통과.
  // 시작/멈춤 칸은 «오늘·이번 주 나의 업무» 에만 — 다른 탭(남의 업무·전체)에서는 뜻이 흐려진다(Fable B).
  const showFocusCol=scope==='mine'&&(tab==='today'||tab==='week')&&!!focus.enabled;
  // 열 순서·폭·숨김 — 목록 폭 기준 자동 빠짐(우측 패널이 열려도 업무 칸 최소폭 유지). 행 padding 14×2 · gap 6.
  const qtDefs=useMemo(()=>qtaskColumnDefs(showFocusCol),[showFocusCol]);
  const qtActive=useCallback((k:QtColKey)=>k==='prio'?(tab==='week'||tab==='today'):k==='assignee'?scope==='workspace':true,[tab,scope]);
  const tablePrefsStore=useTablePrefsStore();   // 계정별 저장(사람 × 워크스페이스)
  const qtColumns=useTableColumns('qtask-list',qtDefs,{titleMinW,padX:28,gap:6,active:qtActive,store:tablePrefsStore});
  const tabCreateDefaults=useMemo(
    ()=>(scope==='mine'&&(tab==='week'||tab==='today'))
      ? { due_date: todayStr, planned_week_start: thisMonday }
      : null,
    [scope,tab,todayStr,thisMonday]
  );

  // ── Load ALL data once ──
  // 1단계: 리스트(전체 업무) + 멤버 — 즉시 렌더를 위한 최소 로드
  const load=useCallback(async()=>{
    // ★ 워크스페이스가 아직 안 잡혔으면 **대기 상태도 같이 끝낸다.**
    //   그냥 return 하면 loading 초기값 true 가 그대로 남아 화면이 영원히 "Loading..." 이다
    //   (memory: feedback_predicate_must_match_both_sides — 안 하기를 추가하는 변경은 대기 상태도 손봐야).
    if(!bizId){ setLoading(false); return; }
    // 캐시로 이미 그려 놓았으면 전체 화면 스피너로 되돌리지 않는다.
    if(!hasCache(taskCacheKey)) setLoading(true);
    try{
      // ★ 앞쪽 먼저 그리고 나머지는 뒤에서 한꺼번에 (2026-10-22 속도 — Irene «업무리스트가 많으니까 늦게 열려»).
      //   종전: 1000건씩 **차례로** 최대 5쪽을 다 받고 나서야 한 줄을 그렸고, 멤버 목록은 그 뒤에야 불렀다.
      //   지금: ① 멤버 목록은 업무와 **같이** 부른다 ② 최신 TASK_FIRST_PAGE 건을 받아 곧바로 그린다(캐시가 없을 때)
      //   ③ 남은 쪽은 **병렬**로 받아 한 번에 이어 붙인다 — 쪽마다 붙이면 정렬·번호가 여러 번 튄다.
      //   받는 중에는 목록 끝이 «불러오는 중» 을 말하고(listPartial), 캐시에는 **다 받은 뒤 한 번만** 쓴다
      //   (잘린 목록을 캐시에 쓰면 다음 진입이 그것을 최신으로 그린다). 상한은 종전 그대로 5,000건.
      const membersP=apiFetch(`/api/businesses/${bizId}/members`).then(r=>r.json()).catch(()=>null);
      const doneQ=fullDone ? '' : '&done=recent';
      const urlAt=(offset:number,limit:number)=>`/api/projects/workspace/${bizId}/all-tasks?offset=${offset}&limit=${limit}${doneQ}`;
      const r1=await(await apiFetch(urlAt(0,TASK_FIRST_PAGE))).json().catch(()=>null);
      // ★ 첫 쪽부터 실패하면 **빈 목록으로 바꾸지 않는다.** 옛 코드는 빈 배열을 상태에 넣고
      //   캐시에까지 써서, 서버 오류가 "업무가 하나도 없음" 으로 보였고 그 상태가 저장됐다.
      //   (뒤쪽 실패는 부분 성공이라 있는 만큼 보여준다 — 종전 동작 유지)
      //   ★ 대기 상태를 같이 끝낸다 — setLoading(false) 는 try 밖에 있어서 return 하면 건너뛴다.
      //     안 그러면 스켈레톤이 영원히 돈다(이 함수 맨 위 주석의 그 함정 그대로).
      if (!r1||!r1.success) { setLoadError(true); setLoading(false); return; }
      setLoadError(false);
      const first:TaskRow[]=r1.data||[];
      const total=Number(r1.pagination?.total)||first.length;
      const want=Math.min(total,TASK_LIST_MAX);
      const more=!!r1.pagination?.has_more&&first.length<want;
      // 캐시로 이미 그려 놓았으면 첫 쪽으로 줄여 그리지 않는다(목록이 잠깐 짧아졌다 다시 길어진다) — 다 받은 뒤 바꾼다.
      const drewFirst=!more||!hasCache(taskCacheKey);
      if(drewFirst){
        setAllTasks(first as never[]);
        setListPartial(more);
        setLoading(false);
      }
      let collected=first;
      if(more){
        const offsets:number[]=[];
        for(let o=first.length;o<want;o+=TASK_LIST_PAGE) offsets.push(o);
        const rest=await Promise.all(offsets.map(o=>
          apiFetch(urlAt(o,Math.min(TASK_LIST_PAGE,want-o))).then(r=>r.json()).catch(()=>null)));
        // 받는 사이에 새 업무가 생기면 쪽 경계가 한 칸 밀려 같은 행이 두 번 올 수 있다 — id 로 한 번만.
        const seen=new Set(first.map(x=>x.id));
        collected=[...first];
        for(const r of rest){
          if(!r||!r.success)continue;
          for(const x of (r.data||[]) as TaskRow[]){ if(!seen.has(x.id)){ seen.add(x.id); collected.push(x); } }
        }
        // 첫 쪽을 이미 그렸으면 그 위에 **덧붙인다** — 받는 사이 실시간(task:new·updated)으로 바뀐 행을 덮어쓰지 않게.
        //   캐시로 그려 둔 경우는 그 목록이 옛것이라 통째로 바꾼다.
        const tail=collected.slice(first.length);
        if(drewFirst) setAllTasks(prev=>{ const have=new Set(prev.map(x=>x.id)); return [...prev, ...tail.filter(x=>!have.has(x.id))] as never[]; });
        else setAllTasks(collected as never[]);
        setListPartial(false);
      }
      setListCapped(total>TASK_LIST_MAX);
      writeCache(taskCacheKey, collected);
      try{
        const mr=await membersP;
        if(mr&&mr.success){
          // 사이클 P8 — Cue (is_ai=true) 도 팀원으로 표시. 자동 실행 가능.
          const opts=(mr.data||[])
            .filter((m:{user_id:number|null})=>m.user_id!=null) // user_id null row (탈퇴/끊김) 제외
            .map((m:{user_id:number;name?:string|null;user?:{name:string;is_ai?:boolean};department?:OrgUnitLite|null;team?:OrgUnitLite|null})=>({
              user_id:m.user_id,
              // 워크스페이스 표시명 (BusinessMember.name) 우선 — 계정명 fallback
              name:m.name||m.user?.name||`user ${m.user_id}`,
              is_ai:!!m.user?.is_ai,
              department:m.department||null,
              team:m.team||null,
            }));
          setMembers(opts);
          writeCache(cacheKey('qtask-members',myId,bizId), opts);
          // 가용시간 저장 때 쓸 내 member row id — 저장할 때마다 목록을 다시 받지 않기 위해.
          const mine=(mr.data||[]).find((m:{user_id:number|null;id:number})=>m.user_id===myId);
          if(mine) myMemberIdRef.current=mine.id;
        }
      }catch{}
    }catch{}
    setLoading(false);
  },[bizId,myId,taskCacheKey,fullDone]);   // myId — members 매핑에서 내 member row id 를 잡는다 · fullDone — 끝난 업무 전부

  useEffect(()=>{load();},[load]);
  // 워크스페이스가 바뀌면 다시 «최근 30일» 부터
  useEffect(()=>{ setFullDone(false); },[bizId]);
  // 끝난 업무가 더 필요한 순간 — 한 번 전부 받으면 그 뒤로는 계속 전부(캐시)
  const wantAllDone =
    (hideCompleted === false && !(scope==='mine'&&(tab==='week'||tab==='today')))
    || statusFilter==='completed' || statusFilter==='canceled'
    || search.trim()!==''
    || (!!periodFrom && periodFrom < doneRecentFromStr());
  useEffect(()=>{ if(wantAllDone&&!fullDone) setFullDone(true); },[wantAllDone,fullDone]);

  // 가용시간 — 서버 정본(/api/tasks/my-week capacity). 근무일·공휴일·휴가 차감은 서버가 센다(#424).
  // ★ capacity 가 없으면 **넣지 않는다** — undefined 가 상태에 들어가면 화면 전체가 죽었다.
  const refreshCapacity=useCallback(async()=>{
    if(!bizId)return;
    const wr=await(await apiFetch(`/api/tasks/my-week?business_id=${bizId}`)).json().catch(()=>null);
    if(wr?.success&&wr.data?.capacity){
      setCapacity(wr.data.capacity);
      // 운영 #50 — 수동 휴일도 백엔드에서 복원 (페이지 이탈 후 0 리셋 버그 fix)
      if(typeof wr.data.capacity?.holidays==='number')setHolidayDays(wr.data.capacity.holidays);
    }
  },[bizId]);
  // 휴일 설정·휴가 승인이 바뀌면 근무일이 바뀐다 — 새로고침 없이 반영(CLAUDE.md §16).
  useEffect(()=>{
    if(!bizId)return;
    let timer:number|null=null;
    const debounced=()=>{ if(timer)window.clearTimeout(timer); timer=window.setTimeout(()=>{void refreshCapacity();},250); };
    const offH=onSocket('holiday:updated',debounced);
    const offL=onSocket('leave:updated',debounced);
    return()=>{ if(timer)window.clearTimeout(timer); offH(); offL(); };
  },[bizId,refreshCapacity]);

  // 2단계: 탭별 lazy 로드 (한 번만)
  const loadedExtrasRef=useRef<{insights?:boolean;requested?:boolean;all?:boolean}>({});
  // scope 바뀌면 insights 재로드 (mine ↔ workspace 프로젝트 범위 다름)
  useEffect(()=>{loadedExtrasRef.current.insights=false;},[scope]);
  useEffect(()=>{
    // 받는 중(listPartial)이면 기다린다 — 이슈·메모의 프로젝트를 고르는 데 전체 업무를 쓴다
    if(!bizId||allTasks.length===0||listPartial)return;
    const ran=loadedExtrasRef.current;
    // 인사이트(Capacity/Burndown/Issues/Notes) 는 모든 탭에서 공통으로 노출되므로 한 번만 로드
    if(!ran.insights){
      ran.insights=true;
      (async()=>{
        try{
          await refreshCapacity();
        }catch{/* ignore */}
        // WORK_FLOW §6 (U5) — 실측 참여율 제안 (서버가 커버리지 충분할 때만 suggested_rate 반환)
        try{
          const sr=await(await apiFetch(`/api/tasks/by-business/${bizId}/participation-suggestion`)).json();
          if(sr.success&&sr.data?.suggested_rate!=null&&sr.data.suggested_percent!==sr.data.current_percent){
            setRateSuggestion({percent:sr.data.suggested_percent,focusHours:sr.data.focus_hours,weeks:sr.data.weeks});
          }else setRateSuggestion(null);
        }catch{/* ignore */}
        // 이슈/메모 (scope 에 따라 소스 달라짐: mine=내가 담당한 프로젝트, workspace=전체 프로젝트 상위 N)
        const projMap=new Map<number,string>();
        const relevantTasks=scope==='workspace'?allTasks:allTasks.filter(x=>x.assignee_id===myId);
        for(const t of relevantTasks){if(t.project_id&&t.Project?.name)projMap.set(t.project_id,t.Project.name);}
        const projIds=[...projMap.keys()].slice(0,scope==='workspace'?10:5);
        const ai:IssueRow[]=[];const an:NoteRow[]=[];
        await Promise.all(projIds.map(async pid=>{
          const pName=projMap.get(pid)||'';
          try{
            const [ir,nr]=await Promise.all([
              apiFetch(`/api/projects/${pid}/issues`).then(r=>r.json()),
              apiFetch(`/api/projects/${pid}/notes`).then(r=>r.json()),
            ]);
            if(ir.success)ai.push(...(ir.data||[]).slice(0,2).map((i:IssueRow)=>({...i,projectName:pName})));
            if(nr.success)an.push(...(nr.data||[]).slice(0,2).map((n:NoteRow)=>({...n,projectName:pName})));
          }catch{/* ignore */}
        }));
        setIssues(ai.slice(0,scope==='workspace'?8:5));setNotes(an.slice(0,scope==='workspace'?8:5));
      })();
    }
    if(tab==='requested'&&!ran.requested){
      ran.requested=true;
      (async()=>{
        try{
          const rc=await(await apiFetch(`/api/tasks/requested-comments?business_id=${bizId}`)).json();
          if(rc.success)setRequestedComments(rc.data||[]);
        }catch{}
      })();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[tab,bizId,allTasks.length,scope,listPartial]);

  // Socket.IO (공유 소켓 services/socket) — 워크스페이스 room 에서 task:* 수신 (Q Talk 후보 등록 즉시 반영)
  useEffect(() => {
    if (!bizId || !user) return;
    joinRoom(`business:${bizId}`);
    const offNew = onSocket('task:new', (task: TaskRow) => {
      setAllTasks((prev) => {
        if (prev.some((t) => t.id === task.id)) return prev;
        return [task, ...prev];
      });
    });
    const offUpd = onSocket('task:updated', (task: TaskRow) => {
      setAllTasks((prev) => {
        // 참조로 막 추가돼 처음 보이는 업무 — 목록에 없으면 넣는다(그 밖의 낯선 행은 종전대로 무시)
        if (!prev.some((t) => t.id === task.id)) return (task.watchers || []).some((w) => w.user_id === myId) ? [task, ...prev] : prev;
        return prev.map((t) => (t.id === task.id ? { ...t, ...task } : t));
      });
    });
    const offDel = onSocket('task:deleted', (meta: { id: number }) => {
      setAllTasks((prev) => prev.filter((t) => t.id !== meta.id));
    });
    // N+93 — 프로젝트명 변경 실시간 반영 (#11). project:updated 수신 시 전체 reload (프로젝트명 갱신).
    const offProj = onSocket('project:updated', () => { load(); });
    // 새 프로젝트(다른 사람·AI 앱)도 프로젝트 필터·묶음에 바로 나오게 — 같은 다시 읽기(2026-11-03).
    const offProjNew = onSocket('project:new', () => { load(); });
    // #250 — 태그 사전 변경(이름/색/삭제)은 전 업무의 칩 표기에 전파된다. 사전만 다시 읽는다.
    //   업무 자체의 태그 지정 변경은 `task:updated`(payload.tags) 가 위 merge 로 처리한다.
    const offTag = onSocket('task_tag:updated', () => { loadTagDict(); });
    return () => {
      leaveRoom(`business:${bizId}`);
      offNew(); offUpd(); offDel(); offProj(); offProjNew(); offTag();
    };
  }, [bizId, user?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // #250 — 태그 사전(필터 드롭다운의 정본). 업무 목록과 별개 축이라 따로 읽는다.
  const loadTagDict=useCallback(async()=>{
    if(!bizId)return;
    const r=await apiFetch(`/api/tasks/tags?business_id=${bizId}`);
    if(!r.ok)return;   // apiFetch 는 throw 안 함 — 실패 시 옛 사전 유지
    const j=await r.json();
    setTagDict(Array.isArray(j?.data)?j.data:[]);
  },[bizId]);
  useEffect(()=>{loadTagDict();},[loadTagDict]);

  // 모바일 PWA background 복귀 시 missed events 회복 — socket 재연결 동안 emit 된
  // task:new/updated/deleted 는 영구 손실되므로 load() 로 보정
  useVisibilityRefresh(useCallback(() => {
    load();
    void refreshCapacity();
    const s = getSocket();
    if (s && !s.connected) s.connect();
  }, [load, refreshCapacity]));

  // Esc 키로 드로어 닫기 (상세 + 업무 추가)
  //   ★ 숨은 앱 탭이면 듣지 않는다(2026-11-23) — 탭을 옮겨도 패널을 남겨 두므로, 다른 탭에서 누른 Esc 가
  //     이 탭의 쓰던 업무 추가·상세를 몰래 닫았다(useEscapeStack 과 같은 판정).
  const qtaskTabActive = useTabActive();
  useEffect(() => {
    if (!qtaskTabActive) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // ★ 열려 있던 드롭다운의 몫인 Esc 는 여기서 받지 않는다 (2026-09-08 실측).
      //   드로어 안 셀렉트를 열고 Esc 를 한 번 누르면 드롭다운만 닫히면 될 것이 **드로어까지 닫혔다.**
      //   이 화면은 Esc 를 **세 곳**에서 듣고 있었다 — 여기 · TaskDetailDrawer 의 손수 단
      //   window 리스너 · 공용 useEscapeStack. 앞의 둘은 중첩 계약도 이 사실도 몰랐다.
      //   판정은 베끼지 않고 **같은 함수**를 부른다.
      if (escapeConsumedByOverlay(e)) return;
      if (addingTask) { closeAddForm(); return; }
      if (detailTaskId) { closeDetail(); return; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addingTask, detailTaskId, qtaskTabActive]);

  // 일별 스냅샷 로드 — WORK_FLOW §6-C: 이번 주 업무 집합(chartTaskIds)으로 스코핑.
  //   chartTaskIds 는 filtered 정의 이후라 아래(weekTotalEst 근처)에서 effect 로 실행.

  // 외부 클릭 시 드롭다운 닫기
  useEffect(()=>{
    if(!statusDropdownId)return;
    // 바깥 클릭(또는 Escape) 시에만 닫기. 드롭다운 자체 클릭은 data-dropdown 내부면 무시.
    const close=(e:MouseEvent|KeyboardEvent)=>{
      if(e instanceof KeyboardEvent){
        if(e.key==='Escape')setStatusDropdownId(null);
        return;
      }
      const target=e.target as HTMLElement|null;
      if(target&&target.closest('[data-dropdown="status"]'))return;
      setStatusDropdownId(null);
    };
    // 여는 트리거 이벤트가 window.click 으로 버블되기 전에 리스너 등록되면 즉시 닫힘.
    // 다음 틱에 등록하여 같은 이벤트에 반응 안 하도록.
    const id=window.setTimeout(()=>{
      window.addEventListener('click',close as EventListener);
      window.addEventListener('keydown',close as EventListener);
    },0);
    return()=>{
      window.clearTimeout(id);
      window.removeEventListener('click',close as EventListener);
      window.removeEventListener('keydown',close as EventListener);
    };
  },[statusDropdownId]);

  // ── Save helpers ──
  // 진행률 ↔ status 자동 전환은 backend (PATCH /time + PUT 양쪽) 가 단독 처리 — 단일 진실 원천.
  // frontend optimistic 만 (응답 socket task:updated 가 정확한 status 로 다시 갱신).
  const saveField=async(taskId:number,field:string,value:unknown)=>{
    try{
      const r=await apiFetch(`/api/tasks/${taskId}/time`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({[field]:value})});
      if(!r.ok){
        // ★ 침묵 금지 — 사유를 말하고, 서버 값으로 되돌려 화면이 거짓말하지 않게 한다.
        reportSaveFail(field==='actual_hours'?t('col.act','실제시간') as string
          :field==='estimated_hours'?t('col.est','예측시간') as string
          :field==='progress_percent'?t('col.progress','진행률') as string:field, r.status);
        load();
        return;
      }
      setAllTasks(prev=>prev.map(t=>{
        if(t.id!==taskId)return t;
        const u={...t,[field]:value};
        if(field==='progress_percent'){
          const pct=Number(value);
          const hasReviewer=(t.reviewers||[]).length>0;
          // ★ #206 R1 — 보류/외부컨펌 중에는 progress→status 자동 전환 정지 (backend PUT 과 미러).
          //   보류한 업무가 진행률 100 입력만으로 소리없이 completed 가 되면 보류 선언이 무시된다.
          const holdBlocks=t.status==='on_hold'||t.status==='external_review';
          // optimistic — backend 의 reviewer 분기와 일치
          if(holdBlocks){
            /* 자동 전환 없음 — 진행률만 반영 */
          } else if(pct===100&&!hasReviewer&&t.status!=='completed'){
            u.status='completed';
          } else if(pct>0&&pct<100&&(t.status==='not_started'||t.status==='task_requested'||t.status==='task_re_requested'||t.status==='waiting')){
            u.status='in_progress';
          } else if(pct===0&&t.status==='in_progress'){
            u.status='not_started';
          } else if(pct<100&&t.status==='completed'){
            u.status='in_progress';
          }
        }
        return u;
      }));
      // N+92 — status/progress 변경은 backend 에서 Focus session 을 전환/종료한다 (routes/tasks.js PATCH /time).
      // 좌측 FocusWidget 이 즉시 반영하도록 focus:refresh dispatch (피드백 ID 15/16 — 30s 폴링 지연 호소 fix).
      if(field==='status'||field==='progress_percent'){
        try{window.dispatchEvent(new CustomEvent('focus:refresh'));}catch{/* noop */}
      }
    }catch{}
  };


  // 프로젝트 옵션 — 워크스페이스 전체 프로젝트 (active) 직접 fetch.
  // 이전 구현: allTasks 에서 distinct → 업무 없는 신규 프로젝트가 드롭다운에 안 떠 검색 불가능.
  const [projects, setProjects] = useState<{ id: number; name: string; my_pinned_at?: string | null }[]>([]);
  useEffect(() => {
    if (!bizId) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await apiFetch(`/api/projects?business_id=${bizId}&status=active`);
        const j = await r.json();
        if (!cancelled && j.success && Array.isArray(j.data)) {
          setProjects(orderProjectsForMe(j.data as Array<{ id: number; name: string; my_pinned_at?: string | null; my_sort_order?: number | null }>).map((p) => ({ id: p.id, name: p.name, my_pinned_at: p.my_pinned_at ?? null })));
        }
      } catch { /* skip */ }
    })();
    return () => { cancelled = true; };
  }, [bizId]);

  // 업무 추가 폼에 넘기는 맥락 — **두 자리(표 아래 인라인 / 우측 드로어)가 같은 값을 받는다.**
  //   값·검증·제출(업로드·첨부 link·태그·반복)은 TaskCreateForm 안에 있다. 여기서 다시 쓰면 갈라진다.
  const addFormProps = {
    businessId: Number(bizId),
    mode: (tab==='requested' ? 'request' : 'task') as 'request'|'task',
    // 내 업무 화면에서는 폼 안에서 [내 업무 | 요청하기] 를 바꾼다 — 요청하려고 탭을 옮겨 다시 열 필요가 없다
    allowModeSwitch: true,   // 2026-11-18 — 요청은 토글의 뜻으로 정한다(모든 폼에 토글, Fable §4-6)
    // 내 업무(오늘·이번 주·전체)에서 만든 업무는 담당자가 나다
    assigneeFixedToMe: scope==='mine'&&(tab==='week'||tab==='today'||tab==='all'),
    createDefaults: tabCreateDefaults,
    initial: addInitial,
    initialNonce: addInitialNonce,
    // 쓰다 닫거나 새로고침해도 제목·설명이 남는다 — 만들기 성공 때만 지운다(2026-11-23)
    draftKind: 'task-create' as const,
    draftId: 'qtask',
    members,
    projects,
    tagDict,
    onTagDictAdd: (tag: TaskTagLite) => setTagDict(prev=>prev.some(g=>g.id===tag.id)
      ? prev
      // TagPicker 의 TaskTagLite 는 color 가 optional — 사전 state 는 필수라 정규화한다.
      : [...prev,{id:tag.id,name:tag.name,color:tag.color??null}]),
    autoFocus: !isPhone,
    onPickTemplate: () => { closeAddForm(); setTplSelInitialId(null); setTplSelOpen(true); },
    onClose: closeAddForm,
    // Socket task:new 가 먼저 도착했을 가능성 — 중복 방지
    // 추가한 업무가 우선순위·마감 순서 어디에 끼었는지 — 그 행으로 스크롤 + 잠깐 강조(정렬은 그대로)
    // 남에게 맡긴 업무(=요청)는 «요청하기» 탭 소속이다 — 다른 탭에서 만들었으면 그 탭으로 옮겨 보여 준다(목록 술어와 같은 판정).
    onCreated: (task: TaskCreatedTask) => {
      setAllTasks(prev=>prev.some(x=>x.id===task.id)?prev:[task as never,...prev]);
      const aid=(task as {assignee_id?:number|null}).assignee_id;
      if(scope==='mine'&&tab!=='requested'&&aid!=null&&aid!==myId) setTab('requested');
      revealRow([task.id]);
    },
  };

  // 우선순위 토글 — #250 ②청크. **재인덱스는 백엔드가 단독 수행**한다.
  //   옛 코드는 여기서 낙관적 state 를 만들고 task 마다 개별 PUT 을 쐈다 —
  //     ① 비원자적이라 중간 실패 시 1,2,4,5 로 깨졌다
  //     ② 정본 집합에 들어온 **남의 업무**(pending 컨펌자·관여완료 분기)는 PATCH /time 이 403 을 내
  //        조용히 부분 실패했다
  //     ③ 팝아웃은 같은 로직이 없어 읽기 전용이었다 (#250 "우선순위 관리도 여기서도 해야 해")
  //   이제 `POST /api/tasks/priority/toggle` 이 정본 집합을 원자적으로 다시 매기고, 응답의
  //   priorities 맵으로 state 를 맞춘다. 서버 사슬은 byPriorityChain 과 문자 그대로 동일하다.
  const [prioBusy,setPrioBusy]=useState(false);   // 중복 제출 가드 (UI_DESIGN_GUIDE §1.8)
  const togglePriority=async(taskId:number, autoSort:boolean=true)=>{
    if(prioBusy)return;   // 더블클릭 = 부여 후 즉시 해제 사고 차단
    if(autoSort){
      setSortKey('priority_order');
      setSortDir('asc');
    }
    setPrioBusy(true);
    try{
      const r=await apiFetch('/api/tasks/priority/toggle',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({business_id:bizId,task_id:taskId,from:periodFrom,to:periodTo}),
      });
      if(!r.ok)return;   // apiFetch 는 throw 안 함 — 실패 시 낙관적 적용 금지(거짓 성공)
      const j=await r.json();
      const map=new Map<number,number|null>((j?.data?.priorities||[]).map((p:{id:number;priority_order:number|null})=>[p.id,p.priority_order]));
      setAllTasks(prev=>prev.map(t=>(map.has(t.id)?{...t,priority_order:map.get(t.id)??null}:t)));
    }catch{}
    finally{setPrioBusy(false);}
  };

  // ── 상세 드로어 오픈/닫기 (URL 싱크) — 로딩/워크플로우는 TaskDetailDrawer 내부 처리 ──
  // 같은 taskId 재호출 시 토글 — 통일된 UX 원칙 (CLAUDE.md)
  const { reveal: revealRow, notice: revealNotice } = useRevealRow((id) => openDetail(id));
  const openDetail=(taskId:number)=>{
    if(detailTaskId===taskId){closeDetail();return;}
    setDetailTaskId(taskId);
    // 열면 안 읽음 뱃지 옵티미스틱 해제 (backend GET /detail 이 알림 read 처리 — 운영 #5)
    setAllTasks(prev=>prev.map(t=>t.id===taskId&&t.has_unread?{...t,has_unread:false}:t));
    const sp=new URLSearchParams(location.search);
    sp.set('task',String(taskId));
    navigate(`${location.pathname}?${sp.toString()}`,{replace:true});
  };
  const closeDetail=()=>{
    setDetailTaskId(null);
    const sp=new URLSearchParams(location.search);
    sp.delete('task');
    const qs=sp.toString();
    navigate(qs?`${location.pathname}?${qs}`:location.pathname,{replace:true});
  };

  // N+92 — URL ?task= → detailTaskId 동기화 (피드백 ID 16#4 fix).
  //   detailTaskId 는 mount 시 1회만 URL 에서 초기화돼서, 이미 /tasks 에 있을 때 외부(좌측 FocusWidget
  //   배너 업무명 클릭 등)에서 navigate(/tasks?task=N) 해도 드로어가 안 열리던 회귀.
  //   URL→state 단방향 sync (openDetail 이 state+URL 둘 다 set 하므로 동일 값 set 은 no-op, 루프 없음).
  useEffect(()=>{
    const q=searchParams.get('task');
    const next=q?Number(q):null;
    setDetailTaskId(prev=>prev===next?prev:next);
  },[searchParams]);

  // 리스트 타이틀/날짜 편집용 간단 저장 (드로어 내부에도 자체 saveField 존재)
  // 운영 #279 — 여러 필드를 한 번의 PUT 으로. 기간을 두 번 쏘면 경쟁 + 부분 저장이 난다.
  const saveTaskFields=async(taskId:number,patch:Record<string,unknown>)=>{
    try{
      const r=await apiFetch(`/api/tasks/by-business/${bizId}/${taskId}`,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(patch)});
      // 실패 시 낙관적 적용 금지 — 그리고 말한다(UX 점검 A8: 여태 조용히 멈춰 바꾼 줄 알았다)
      if(!r.ok){reportSaveFail(t('save.thisChange','이 변경') as string,r.status);return;}
      setAllTasks(prev=>prev.map(t=>t.id===taskId?{...t,...patch}:t));
    }catch{reportSaveFail(t('save.thisChange','이 변경') as string);}
  };
  const saveTaskField=async(taskId:number,field:string,value:unknown)=>saveTaskFields(taskId,{[field]:value});

  // 후보 처리 문은 하나 — 출처(대화·메일·회의)와 무관하게 같은 판정(services/candidateAccess · 2-C R5)
  const candidateBase=(candId:number)=>`/api/task-candidates/${candId}`;
  const registerCandidate=async(candId:number,overrides?:{title?:string;assignee_id?:number|null;start_date?:string|null;due_date?:string|null})=>{
    try{
      const r=await apiFetch(`${candidateBase(candId)}/register`,{
        method:'POST',
        headers:overrides?{'Content-Type':'application/json'}:undefined,
        body:overrides?JSON.stringify(overrides):undefined,
      });
      const j=await r.json().catch(()=>null);
      // 실패 시 candidate 유지(성공 전 제거 금지 — 거짓 등록 방지) + 말한다(2026-12-07 감사 E4: 메일 후보가 400 으로 조용히 멈췄다)
      if(!r.ok||!j?.success){reportSaveFail(t('candidate.registerWhat','업무 등록') as string,r.status);return;}
      setCandidates(prev=>prev.filter(c=>c.id!==candId));
      await load();
      if(j?.data?.task?.id){
        openDetail(j.data.task.id);
      }
    }catch{reportSaveFail(t('candidate.registerWhat','업무 등록') as string);}
  };
  // 운영 #46 — 채팅 후보 카드와 동일하게 거절도 지원 (공유 TaskCandidateCard 사용).
  const rejectCandidate=async(candId:number,reason:string)=>{
    try{
      const r=await apiFetch(`${candidateBase(candId)}/reject`,{method:'POST',body:JSON.stringify({reason})});
      if(r.ok||r.status===409||r.status===404)setCandidates(prev=>prev.filter(c=>c.id!==candId));
      else reportSaveFail(t('candidate.rejectWhat','후보 거절') as string,r.status);
    }catch{reportSaveFail(t('candidate.rejectWhat','후보 거절') as string);}
  };

  // 업무 종류별 선택 가능한 단계 목록
  // 드롭다운 옵션 라벨 — not_started 가 요청 업무면 task_requested 라벨 사용
  const optionLabel=(task:{source?:string;request_ack_at?:string|null},status:string,role:string):string=>{
    const isReq=task.source==='internal_request'||task.source==='qtalk_extract';
    if(status==='not_started'&&isReq&&!task.request_ack_at){
      return t(`status.task_requested.${role}`,t('status.task_requested.observer','업무요청')) as string;
    }
    return t(`status.${status}.${role}`,t(`status.${status}.observer`,status)) as string;
  };

  const changeStatus=async(taskId:number,newStatus:string,opts?:{resetProgress?:boolean})=>{
    try{
      const nextProg=newStatus==='completed'?100:(opts?.resetProgress?0:undefined);
      if(nextProg!==undefined){
        const pr=await apiFetch(`/api/tasks/${taskId}/time`,{method:'PATCH',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({progress_percent:nextProg})});
        if(!pr.ok){ reportSaveFail(t('col.progress','진행률') as string, pr.status); load(); return; }
      }
      // Use the existing PUT route for status
      const sr=await apiFetch(`/api/tasks/by-business/${bizId}/${taskId}`,{method:'PUT',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({status:newStatus})});
      // status 전이는 reviewer 가드(no_reviewers 400)·권한(403)으로 거절될 수 있다 — 성공 시에만 낙관적 적용(거짓 성공 방지)
      if(!sr.ok){ reportSaveFail(t('col.status','상태') as string, sr.status); load(); }
      if(sr.ok){
        setAllTasks(prev=>prev.map(t=>{
          if(t.id!==taskId)return t;
          const u={...t,status:newStatus};
          if(newStatus==='completed'){u.progress_percent=100;}
          if(opts?.resetProgress){u.progress_percent=0;}
          return u;
        }));
        // 완료 시 우선순위 해제
        if(newStatus==='completed'){
          const task=allTasks.find(t=>t.id===taskId);
          if(task?.priority_order)togglePriority(taskId,false);
        }
      }
    }catch{}
    setStatusDropdownId(null);
  };

  const toggleComplete=(task:TaskRow)=>{
    // #206 — 보류/외부컨펌 중엔 완료로 못 간다(백엔드 가드와 미러). 체크박스는 disabled 지만
    //   프로그램적 호출 경로까지 막아 우회를 원천 차단한다.
    if(task.status==='on_hold'||task.status==='external_review')return;
    // ★ Irene 2026-08-24 — "체크 다시 해제하면 진행률 0이 되어야 한다". 리스트·팝아웃 공통 규칙.
    if(task.status==='completed')changeStatus(task.id,'in_progress',{resetProgress:true});
    else changeStatus(task.id,'completed');
  };
  const completeBlocked=(status?:string)=>status==='on_hold'||status==='external_review';
  // ★ 2026-12-19 (Irene «요청확인이 오면 … 확인했다는 체크 · 우측패널을 매번 안눌러도» · docs/TASK_ROW_QUICK_REVIEW_DESIGN.md)
  //   행 앞자리 «요청 확인»(/ack, 확인창 없음) · «확인 요청 보내기»(바로 보냄 · D74). 판정은 팝아웃과 같은 quickActionFor.
  const[ackBusyId,setAckBusyId]=useState<number|null>(null);
  const ackRequest=async(task:TaskRow)=>{
    if(ackBusyId!==null)return;
    setAckBusyId(task.id);
    try{
      const r=await apiFetch(`/api/tasks/${task.id}/ack`,{method:'POST'});
      if(!r.ok){ reportSaveFail(t('rowAck.what','요청 확인') as string, r.status); }
      else{
        const now=new Date().toISOString();
        setAllTasks(prev=>prev.map(x=>x.id!==task.id?x:{...x,request_ack_at:now,status:x.status==='not_started'?'waiting':x.status}));
        try{ window.dispatchEvent(new CustomEvent('inbox:refresh')); }catch{ /* noop */ }
      }
      await load();
    }catch{ /* 네트워크 — 다음 읽기에서 맞춘다 */ }
    finally{ setAckBusyId(null); }
  };
  const{requestSubmit,submitDialog}=useRowSubmit({openDetailId:detailTaskId,onSent:()=>load(),onOpen:(id)=>openDetail(id)});

  const handleSort=(key:SortKey)=>{
    if(effSortKey===key)setSortDir(d=>d==='asc'?'desc':'asc');
    else{setSortKey(key);setSortDir('asc');}
  };

  const today=todayStr;

  // ── 이번 주 canonical 집합 판정 ──
  //   ★ 우선순위 번호와 DB 재인덱스의 정본은 **이 판정**이다. search / statusFilter / 완료 가리기 같은
  //     "보기 옵션" 은 번호에 영향을 주면 안 된다. 예전에는 filtered 를 그대로 입력으로 써서, week 탭에서
  //     검색어만 입력해도 매칭된 부분집합 기준으로 priority_order 를 1..N 으로 silent PUT 재작성 →
  //     검색 밖 task 의 우선순위와 충돌하는 데이터 오염이 났다 (2026-07-28 Fable 설계 게이트가 잡은 실버그).
  //   ★ 백엔드 `my-week` 의 where 절과 **미러**다 (routes/tasks.js). 한쪽만 고치면 메인과 팝아웃의
  //     우선순위 번호가 갈린다 — 실제로 reviewer·관여완료 분기 누락으로 그 결함이 났다.
  // withUnacked — ★ 2026-11-14 미확인 받은 요청은 날짜 무관 이번 주 목록에 든다(서버 weekTaskSet.myWeekWhere 미러,
  //   utils/todayTaskSet.isUnackedRequestToMe = 확인필요 ① 술어). **목록만** 넓힌다 — 그래프·부하(chartWeekTasks)는
  //   false 로 불러 주간 기준을 지킨다(서버 /my-week summary 가 myAssignedWeekWhere 로 가르는 것과 같은 선).
  const inWeekCanonical=useCallback((t:TaskRow, includeDone:boolean, withUnacked:boolean=true)=>{
    // ★ 2026-11-17 날짜가 전부 다음 주 이후인 요청은 빼고(Fable decision B — 서버 unackedRequestWhere 미러). 확인은 확인필요 ① 이 받는다.
    if(withUnacked&&isUnackedRequestToMe(t,myId)&&!isFutureOnly(t,periodFrom,periodTo))return true;
    // 1) 기간/상태 검사 — "이번 주 나의 업무" canonical 규칙 (docs/WORK_FLOW_DESIGN.md §5).
    //  - 완료/취소: "완료시점"이 이번 주인 것만 (completed_at 이 기간 안). 마감 과거여도 이번 주에
    //    끝냈으면 이번 주 업무 (완료시점 기준). completed_at 없으면 제외(언제 끝났는지 모름).
    //  - 미진행(not_started): "이번 주 것"만 — 이번 주 계획(planned_week_start) · 이번 주 마감(due) ·
    //    시작~마감 기간이 이번 주와 겹침 · 마감 없이 이번 주 시작.
    //    옛/미래/날짜없는 미진행은 제외 (착수 안 한 backlog 가 이번 주로 쏟아지는 워프로랩 flood 차단).
    //  - 진행중·검토중·수정요청·대기: 날짜 무관 전부 표시. 한 번 착수한 내 업무는 마감/날짜 없어도
    //    끝까지 이번 주 책임선에 남는다 (요청받아 진행 중인 마감없는 업무 포함).
    const completedStr=(t.completed_at||'').slice(0,10);
    const dueStr=(t.due_date||'').slice(0,10);
    const plannedStr=(t.planned_week_start||'').slice(0,10);
    const startStr=(t.start_date||'').slice(0,10);
    const isDone=t.status==='completed'||t.status==='canceled';
    const inPeriod=(()=>{
      if(isDone) return completedStr ? (completedStr>=periodFrom&&completedStr<=periodTo) : false;
      if(t.status==='not_started'){
        if(plannedStr===periodFrom) return true;            // 이번 주 계획
        // 마감 없는 것은 이번 주 시작일 때만 (날짜 없음·시작만 지난 backlog 제외 — flood 차단)
        if(!dueStr) return !!startStr&&startStr>=periodFrom&&startStr<=periodTo;
        if(dueStr<periodFrom) return true;                   // ★ 지연(마감 지난 미착수)도 이번 주 포함 — Irene 2026-07-05
        if(dueStr<=periodTo) return true;                    // 이번 주 마감
        // ★ 2026-10-29 시작~마감 기간이 이번 주와 겹치면 포함 (마감 다음 주라도 — 서버 weekTaskSet 미러)
        return !!startStr&&startStr<=periodTo;
      }
      // #206 R6 — 보류는 이번 주 무대에서 퇴장(전체 탭·보류 컬럼에만 주차). 서버 my-week 화이트리스트와 미러.
      //   external_review 는 잔류 — 외부를 채근할 책임이 담당자에게 남는다.
      if(t.status==='on_hold') return false;
      // ★ 2026-11-17 진행대기(waiting — 요청 «확인» 이 not_started 를 여기로 옮긴다)는 날짜가 전부 다음 주 이후면 뺀다
      //   (서버 myAssignedWeekWhere waiting 갈래 미러 · Fable decision B). 날짜 없는 것·이번 주·지연은 남는다.
      if(t.status==='waiting') return !isFutureOnly(t,periodFrom,periodTo);
      return true; // in_progress·reviewing·revision_requested·external_review
    })();
    if(!inPeriod) return false;

    // 2) 내가 행동해야 하는 것 + 완료 포함 여부
    // 담당자=나: 활성 단계(reviewing 포함) 모두 표시. 마감 책임이 끝까지 담당자에게 있어
    // 컨펌 대기 중이라도 본인 화면에서 사라지면 안 됨. completed/canceled 는 아래 완료 분기가 담당.
    // 함께 하는 사람(2026-12-05) — 대표 담당과 같은 선(서버 myCollabWeekWhere 미러). 우선순위 번호는 weekSet 에서 뺀다.
    if(t.assignee_id===myId||isCollaboratorOf(t,myId)){
      if(!isDone) return true;
    }
    // 운영 #375 — 외부컨펌을 건 사람이 컨펌 완료 시점을 관리한다. 담당자 분기에만 잔류 규칙이
    //   있어서 의뢰자·작성자가 자기가 건 외부컨펌을 잃었다. 서버 weekTaskSet.myWeekWhere 와 **미러** —
    //   한쪽만 고치면 우선순위 번호가 화면마다 갈린다.
    if(t.status==='external_review'&&(t.request_by_user_id===myId||t.created_by===myId))return true;
    const myRev=t.reviewers?.find(rv=>rv.user_id===myId);
    // ★ 2026-09-11 — 컨펌 단계에서 외부컨펌으로 넘어간 것도 남긴다(서버 weekTaskSet 미러, utils/reviewStage).
    if(myRev&&myRev.state==='pending'&&inReviewStage(t))return true;
    // 내가 관여한 이번 주 완료 (리스트에서는 "완료 가리기" OFF 일 때만, 번호 정본에서는 항상)
    if(includeDone && isDone){
      const involved =
        t.assignee_id===myId || isCollaboratorOf(t,myId) ||
        t.request_by_user_id===myId ||
        t.created_by===myId ||
        !!myRev;
      if(involved) return true;
    }
    return false;
  },[myId,periodFrom,periodTo]);

  // 우선순위 번호·재인덱스의 정본 집합 (보기 옵션 무관). week 탭 밖에서는 쓰지 않는다.
  const weekSet=useMemo(()=>(
    scope==='mine'&&(tab==='week'||tab==='today') ? allTasks.filter(t=>inWeekCanonical(t,true)&&!isCollabOnlyFor(t,myId)) : []  // 함께로만 든 업무는 번호 밖(서버 taskPriority.collabOnlyIds)
  ),[allTasks,scope,tab,inWeekCanonical,myId]);

  // ── Client-side filtering (no reload) ──
  const filtered=useMemo(()=>{
    let list=allTasks;
    if(scope==='workspace'){
      if(assigneeFilter!=null)list=list.filter(t=>t.assignee_id===assigneeFilter);
    }else{
      if(tab==='today'){
        // 오늘 = 이번 주 정본의 부분집합 (utils/todayTaskSet 단일 술어).
        //   주간 판정을 복사하지 않는다 — 세 번째 미러를 만들면 화면 간 우선순위 번호가 갈린다.
        list=list.filter(t=>inWeekCanonical(t,!hideCompletedInWeek)&&inTodaySet(t,todayStr,myId,wsTz,!hideCompletedInWeek));
      }
      if(tab==='week'){
        // 사용자: 기간(periodFrom~periodTo) 기준으로 업무 리스트 + 가용시간 매칭
        // 기간 안에 들어오는 task 중에서 내가 행동해야 하거나 기간 안에 완료한 것.
        // 판정은 canonical 과 **같은 함수** — 다른 건 완료 표시 여부뿐이다.
        list=list.filter(t=>inWeekCanonical(t,!hideCompletedInWeek));
      }
      if(tab==='all')list=list.filter(t=>t.assignee_id===myId||isCollaboratorOf(t,myId)||(t.reviewers||[]).some(rv=>rv.user_id===myId));
      // «요청하기» 탭 = 내가 요청한 것만(request_by). 내가 만들어 남에게 배정한 일반 업무는 요청이 아니다(2026-11-18 Fable §4-7).
      if(tab==='requested')list=list.filter(t=>t.request_by_user_id===myId);
      // 참조(2026-10-27) — 내 할 일이 아니라 알아야 하는 업무. 오늘·이번 주·배지에는 넣지 않는다(Fable 설계 판정)
      if(tab==='watching')list=list.filter(t=>isWatcherOnlyOf(t,myId));  // 함께 하는 사람은 내 업무 쪽(2026-12-05)
    }
    if(search){const q=search.toLowerCase();list=list.filter(t=>t.title.toLowerCase().includes(q)||(t.Project?.name||'').toLowerCase().includes(q));}
    if(statusFilter)list=list.filter(t=>t.status===statusFilter);
    if(cueIds)list=list.filter(t=>cueIds.has(t.id));
    // #250 태그 필터 — 보기 옵션이다. 위 weekSet(정본)에는 관여하지 않는다.
    if(tagFilter!=null)list=list.filter(t=>(t.tags||[]).some(tg=>tg.id===tagFilter));
    // week 탭은 자체 hideCompletedInWeek 로직을 위 위에서 처리. 다른 탭만 일괄 hideCompleted 적용.
    if(hideCompleted && !(scope==='mine'&&(tab==='week'||tab==='today')))list=list.filter(t=>t.status!=='completed'&&t.status!=='canceled');

    // Sort — 기본 복합 정렬: priority_order → due_date → title (nulls-last)
    // 사용자가 특정 컬럼 클릭 시 그 키가 주 정렬, 동률은 priority→due→title 로 tie-break
    list=[...list].sort((a,b)=>{
      // 완료/취소는 항상 맨 아래 (Irene: "완료업무는 맨 아래")
      //   ★ 2026-08-24 — 옛 조건은 week 탭만이라 **오늘 탭에서는 완료가 리스트 사이사이에 끼어** 있었다
      //     (Irene: "완료가 왜 리스트 사이사이에 나와. 맨 아래로 빠져야지").
      //     두 탭 모두 같은 규칙이다 — 완료는 읽을 순서의 끝이다.
      //   ★ 2026-10-12 — 모든 탭으로 넓혔다(전체 탭에서 «완료 가리기» 를 끄면 마감 오래된 옛 완료가 맨 위를 차지했다).
      {
        const aDone=a.status==='completed'||a.status==='canceled';
        const bDone=b.status==='completed'||b.status==='canceled';
        if(aDone&&!bDone)return 1;
        if(!aDone&&bDone)return -1;
      }
      // 0) 미확인 받은 요청은 맨 위 — 오늘·이번 주 기본 정렬(우선순위)일 때만. «확인 먼저» (Irene 2026-11-14 · Fable).
      //    사용자가 다른 칸으로 정렬을 고르면 그 선택을 따른다.
      if(scope==='mine'&&hasPrioCol&&effSortKey==='priority_order'){
        const ua=isUnackedRequestToMe(a,myId), ub=isUnackedRequestToMe(b,myId);
        if(ua&&!ub)return -1;
        if(!ua&&ub)return 1;
      }
      // 1) 주 정렬 (사용자 선택)
      const sk=effSortKey;
      const va=a[sk];const vb=b[sk];
      const aNull=va==null||va===''; const bNull=vb==null||vb==='';
      if(aNull&&!bNull)return 1;
      if(!aNull&&bNull)return -1;
      if(!aNull&&!bNull){
        const cmp=typeof va==='string'&&typeof vb==='string'
          ?(sortDir==='asc'?va.localeCompare(vb):vb.localeCompare(va))
          :(sortDir==='asc'?(Number(va)-Number(vb)):(Number(vb)-Number(va)));
        if(cmp!==0)return cmp;
      }
      // 2) tie-break: priority_order asc (null last) — `#` 칸이 보이는 탭에서만
      if(hasPrioCol&&sk!=='priority_order'){
        const pa=a.priority_order, pb=b.priority_order;
        if(pa!=null&&pb==null)return -1;
        if(pa==null&&pb!=null)return 1;
        if(pa!=null&&pb!=null&&pa!==pb)return pa-pb;
      }
      // 3) tie-break: due_date asc (null last)
      if(sk!=='due_date'){
        const da=a.due_date, db=b.due_date;
        if(da&&!db)return -1;
        if(!da&&db)return 1;
        if(da&&db&&da!==db)return da.localeCompare(db);
      }
      // 4) tie-break: title
      if(sk!=='title'){const c=a.title.localeCompare(b.title);if(c!==0)return c;}
      // 5) 끝 — id (제목까지 같으면 볼 때마다 순서가 바뀌지 않게)
      return a.id-b.id;
    });
    // 방금 복사한 업무는 원본 바로 아래(utils/copyPlacement). 완료가 맨 아래 규칙은 지킨다 — 완료 원본 밑으로 끌어내리지 않는다.
    const isDoneRow=(x:TaskRow)=>x.status==='completed'||x.status==='canceled';
    return placeCopiesBelow(list,copyAnchors,(src,copy)=>isDoneRow(src)===isDoneRow(copy));
  },[allTasks,scope,tab,assigneeFilter,todayStr,myId,search,statusFilter,cueIds,tagFilter,hideCompleted,effSortKey,hasPrioCol,sortDir,hideCompletedInWeek,periodFrom,periodTo,copyAnchors]);

  // (grouped removed — flat list with project column)

  // 키보드 ↑/↓ — 리스트 뷰에서만 활성화
  const taskItemIds=useMemo(()=>filtered.map(t=>t.id),[filtered]);

  // 나눠 그리기 — 보이는 앞부분만 먼저 그린다. 열려 있는 업무(?task=·키보드 ↑/↓)는 그 행까지 그린다.
  //   보기 조건(탭·검색·필터·정렬)이 바뀌면 처음 몫으로 되돌린다. 실시간 갱신으로 filtered 가 바뀌는 것은 되돌리지 않는다
  //   (스크롤해 내려간 목록이 갑자기 짧아진다).
  useEffect(()=>{ setRowLimit(ROW_CHUNK); },[scope,tab,search,statusFilter,assigneeFilter,tagFilter,effSortKey,sortDir,hideCompleted,periodFrom,periodTo]);
  const visibleRows=useMemo(()=>{
    const sel=detailTaskId!=null?filtered.findIndex(t=>t.id===detailTaskId):-1;
    const n=Math.max(rowLimit,sel+1);
    return n>=filtered.length?filtered:filtered.slice(0,n);
  },[filtered,rowLimit,detailTaskId]);
  const hasMoreRows=visibleRows.length<filtered.length;
  useEffect(()=>{
    if(!hasMoreRows||effViewMode!=='list')return;
    const el=rowSentinelRef.current;
    if(!el||typeof IntersectionObserver==='undefined'){ setRowLimit(Infinity); return; }
    const io=new IntersectionObserver((es)=>{ if(es.some(e=>e.isIntersecting)) setRowLimit(n=>n+ROW_CHUNK); },{rootMargin:'800px 0px'});
    io.observe(el);
    return()=>io.disconnect();
  },[hasMoreRows,effViewMode,visibleRows.length]);

  // togglePriority 가 latest weekSet 에 접근하기 위한 ref.
  //   ★ filtered 가 아니라 weekSet — 보기 옵션(검색·상태필터·완료가리기)이 DB 재인덱스 범위를
  //     좁히면 그 밖의 task 우선순위와 충돌한다 (inWeekCanonical 주석 참조).
  const weekSetRef=useRef<typeof weekSet>([]);
  useEffect(()=>{weekSetRef.current=weekSet;},[weekSet]);

  // 표시용 우선순위 인덱스 — canonical weekSet 안에서 priority_order 가 있는 task 들 sort 후 1,2,3..로 매핑.
  // DB 컬럼은 글로벌이라 갭(예: 1,2,9,10) 가능. 표시는 항상 연속.
  // ★ 팝아웃 TaskPopoutView.prioMap 과 같은 결과여야 한다 (같은 집합 + 같은 tie-break).
  const displayPriorityMap=useMemo(()=>{
    const m=new Map<number,number>();
    if(!(scope==='mine'&&(tab==='week'||tab==='today')))return m;
    const inWeek=weekSet.filter(t=>t.priority_order!=null);
    inWeek.sort(byPriorityChain);
    inWeek.forEach((t,i)=>m.set(t.id,i+1));
    return m;
  },[weekSet,scope,tab]);

  // 진입 시 갭 자동 정리 (silent) — 사용자가 토글 안 해도 DB가 1,2,3..로 일치.
  //   #250 ②청크: 옛 코드는 여기서 task 마다 PUT 을 쐈다. 서버가 정본 집합을 원자적으로
  //   재인덱스하는 엔드포인트 **1회 호출**로 대체한다(멱등 — 이미 1..N 이면 UPDATE 0건).
  //   ★ dep 에 weekSet 을 넣지 말 것 — reindex → task:updated N건 → allTasks 갱신 →
  //     weekSet 재계산 → effect 재발화 → reindex … 무한 사이클이 된다.
  //     기간/탭/스코프가 바뀔 때만 한 번 돈다. (서버가 changed=0 이면 broadcast 도 안 한다)
  useEffect(()=>{
    if(!(scope==='mine'&&(tab==='week'||tab==='today')))return;
    if(!bizId)return;
    let cancelled=false;
    (async()=>{
      const r=await apiFetch('/api/tasks/priority/reindex',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({business_id:bizId,from:periodFrom,to:periodTo}),
      });
      if(!r.ok||cancelled)return;
      const j=await r.json();
      if(!j?.data?.changed)return;   // 멱등 — 바뀐 게 없으면 state 도 안 건드린다
      const map=new Map<number,number|null>((j.data.priorities||[]).map((p:{id:number;priority_order:number|null})=>[p.id,p.priority_order]));
      setAllTasks(prev=>prev.map(t=>(map.has(t.id)?{...t,priority_order:map.get(t.id)??null}:t)));
    })();
    return()=>{cancelled=true;};
  },[scope,tab,bizId,periodFrom,periodTo]);

  // 지연 뱃지 quick chip — outside click + ESC 닫기
  useEffect(()=>{
    if(delayChipsForId==null)return;
    const close=()=>setDelayChipsForId(null);
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
    document.addEventListener('click',close);
    document.addEventListener('keydown',onKey);
    return()=>{
      document.removeEventListener('click',close);
      document.removeEventListener('keydown',onKey);
    };
  },[delayChipsForId]);

  // 지연 마감 빠른 갱신 — addDays=0 이면 오늘로
  const extendDue=useCallback((taskId:number,addDays:number)=>{
    const target=addDays===0?todayStr:addDaysStr(todayStr,addDays);
    saveTaskField(taskId,'due_date',target);
    setDelayChipsForId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[todayStr]);

  // AI 예측시간 추천 — 호출 → input 자동 fill + 1초 flash + DB 저장
  const requestAiEstimate=useCallback(async(taskId:number)=>{
    setAiEstLoading(prev=>({...prev,[taskId]:true}));
    try{
      const r=await apiFetch(`/api/tasks/${taskId}/estimate/ai`,{method:'POST',headers:{'Content-Type':'application/json'}});
      const j=await r.json();
      if(!r.ok||!j.success)return;
      const v=Number(j.data.value);
      if(!Number.isFinite(v))return;
      // 입력값 채우기 + DB 저장 (saveField → user 이력 자동 기록)
      saveField(taskId,'estimated_hours',v);
      setAiEstFlash(prev=>({...prev,[taskId]:true}));
      window.setTimeout(()=>setAiEstFlash(prev=>{const n={...prev};delete n[taskId];return n;}),1200);
    }catch{/* ignore */}
    finally{setAiEstLoading(prev=>{const n={...prev};delete n[taskId];return n;});}
  },[]);
  useListKeyboardNav<number>({
    itemIds:taskItemIds,
    activeId:detailTaskId,
    onChange:(id)=>{ setDetailTaskId(id); const sp=new URLSearchParams(location.search); sp.set('task',String(id)); navigate(`${location.pathname}?${sp.toString()}`,{replace:true}); },
    enabled:effViewMode==='list',
    itemSelector:(id)=>`[data-qtask-row="${id}"]`,
  });

  // Summary — 시간/진행율은 담당자만 입력. 합산 정책:
  //  mine 뷰: 본인이 assignee 인 task 만 합산 (= 본인이 직접 처리하는 시간)
  //  workspace 뷰: 모든 task 의 담당자 시간 합산
  // 다른 담당자의 시간은 화면 task 행에 참고용으로 표시 (read-only).
  // #206 V1 — 보류해서 주간 목록에서 빠진 "내 담당" 업무 수. 주간 탭에서만 의미가 있다.
  //   allTasks 기준(주간 필터를 이미 통과 못 한 것들을 세야 하므로 filtered 로는 셀 수 없다).
  const myHoldCount=useMemo(()=>allTasks.filter(t=>t.status==='on_hold'&&t.assignee_id===myId).length,[allTasks,myId]);
  const goToHeldTasks=useCallback(()=>{ setTab('all'); setStatusFilter('on_hold'); },[setTab]);

  const summary=useMemo(()=>{
    let est=0,act=0;
    for(const t of filtered){
      if(t.status==='canceled') continue;
      if(scope==='workspace'){
        est += Number(t.estimated_hours)||0;
        act += Number(t.actual_hours)||0;
      }else{
        // mine: 내가 담당자인 것만
        if(t.assignee_id===myId){
          est += Number(t.estimated_hours)||0;
          act += Number(t.actual_hours)||0;
        }
      }
    }
    // ★ 2026-08-24 (Irene) — "업무 00건, 요청 00건" 으로 표시.
    //   업무 = 담당자가 나 / 요청 = 담당자가 내가 아닌데 목록에 있는 것(= 내가 컨펌해야 할 확인 요청.
    //   utils/todayTaskSet ⑦ 분기가 그것만 끌어온다). 둘의 합이 화면에 보이는 행 수와 같아야
    //   "리스트는 13개인데 헤더는 10건" 같은 어긋남이 생기지 않는다.
    const mineCount = filtered.filter(t=>t.assignee_id===myId||isCollaboratorOf(t,myId)).length;  // 함께 하는 업무도 «업무»(요청 아님)
    const reqCount = filtered.length - mineCount;
    return {
      count: filtered.length,
      mineCount, reqCount,
      myEst: Math.round(est*10)/10,
      reqEst: 0,
      est: Math.round(est*10)/10,
      act: Math.round(act*10)/10,
    };
  },[filtered,myId,scope]);

  // 우측 "이번 주 마무리" 패널 카운트 — "내 할 일(action-pending)" 기준
  // - 받은 업무요청에서 내 할 일: assignee=me && action-pending (task_requested 미ack 또는 revision_requested)
  // - 보낸 업무요청에서 내 할 일: request_by=me && status=reviewing && 내 reviewer pending (내가 컨펌해야 함)
  // ※ 탭 뱃지는 여기가 아니라 badgeCounts 가 만든다 — 뱃지는 "그 탭 목록의 크기" 라는 다른 잣대다(#297).
  //    이 값들을 탭 뱃지로 재사용하면 오늘(목록 크기) 과 이번 주(액션 수) 가 다른 자를 쓰게 된다.
  const panelCounts=useMemo(()=>{
    let received=0,sent=0,review=0;
    const receivedList:TaskRow[]=[], sentList:TaskRow[]=[], reviewList:TaskRow[]=[];
    for(const t of allTasks){
      if(t.assignee_id===myId){
        const ds=displayStatus(t,todayStr);
        if(ds==='task_requested'||t.status==='revision_requested'){received++;receivedList.push(t);}
      }
      // 내가 컨펌자(reviewer)이고 pending — 컨펌해야 할 일 (확인 요청 받음)
      const myRev=t.reviewers?.find(rv=>rv.user_id===myId);
      //   ★ 외부컨펌으로 넘어간 컨펌 단계 포함 — 확인필요 collectTasks 3) 과 같은 술어(utils/reviewStage)
      if(myRev&&myRev.state==='pending'&&inReviewStage(t)){
        review++; reviewList.push(t);
      }
      // 내가 요청자(requester)이고 status=reviewing — 내가 의뢰한 것의 컨펌 진행
      // 단, 내가 그 업무의 pending 컨펌자이면 '확인 요청 받음'(review)이 내 실제 액션 버킷이므로
      // '보낸 업무요청'(sent)에 중복 표시하지 않는다 (한 업무 = 한 버킷). 컨펌자가 아니거나
      // 이미 내 컨펌을 끝낸(approved/revision) 경우에만 내가 의뢰한 것을 watching 으로 표시.
      const isRequester=(t.request_by_user_id===myId)||(t.created_by===myId&&t.assignee_id!=null&&t.assignee_id!==myId);
      if(isRequester&&inReviewStage(t,['reviewing'])){   // 외부컨펌으로 넘어간 컨펌 진행도 포함(collectTasks 4) 미러)
        if(!myRev||myRev.state!=='pending'){sent++;sentList.push(t);}
      }
    }
    return{received,sent,review,receivedList,sentList,reviewList};
  },[allTasks,myId,todayStr]);
  // 탭 뱃지 = **그 탭 목록의 미완료 건수** (완료분 제외: "남은 일" 이 신호다).
  //
  // #297 "오늘 나의 업무가 15인데 어떻게 이번 주 나의 업무가 1이야?"
  //   오늘 뱃지만 목록 크기였고, 나머지는 "내 할 일(action-pending)" 이라는 **다른 잣대**를 쓰고 있었다
  //   (week=받은+보낸+컨펌 합, all=Q Talk 추출 후보 수). 오늘 ⊆ 이번 주 인데 15 vs 1 이 나와
  //   사용자는 "지연 업무가 주간 탭에서 빠지나?" 로 읽었다 — 목록은 멀쩡했고 **뱃지가 딴 걸 세고 있었다**.
  //   (#237 로 오늘 탭이 들어올 때 기존 탭의 잣대를 같이 훑지 않아 생긴 어긋남.)
  //   이제 네 탭 모두 자기 목록을 센다 → 오늘 ≤ 이번 주 ≤ 내 전체 가 항상 성립한다.
  //   action-pending 신호(panelCounts)는 "이번 주 마무리" 패널에 그대로 있고, 추출 후보 수도
  //   우측 "추출된 업무 (N)" 섹션에 이미 있다 — 신호가 사라지는 게 아니라 제자리로 간다.
  const isOpen=useCallback((t:TaskRow)=>t.status!=='completed'&&t.status!=='canceled',[]);
  const badgeCounts=useMemo(()=>{
    if(scope!=='mine')return{today:0,week:0,all:0,requested:0};
    const week=allTasks.filter(t=>inWeekCanonical(t,false));
    return{
      today: week.filter(t=>inTodaySet(t,todayStr,myId,wsTz,false)).length,
      week: week.length,
      // 내 전체업무 탭 목록과 같은 술어 (담당자=나 또는 내가 컨펌자)
      all: allTasks.filter(t=>isOpen(t)&&(t.assignee_id===myId||isCollaboratorOf(t,myId)||(t.reviewers||[]).some(rv=>rv.user_id===myId))).length,
      // 요청하기 탭 목록과 같은 술어 (내가 의뢰했거나, 내가 만들어 남에게 맡긴 것)
      requested: allTasks.filter(t=>isOpen(t)&&t.request_by_user_id===myId).length,   // 위 탭 목록과 같은 술어(2026-11-18)
    };
  },[allTasks,scope,inWeekCanonical,todayStr,myId,wsTz,isOpen]);


  // WORK_FLOW §6 — 가용시간 비교는 잔여(remainingTotal) 기반으로 일원화 (전체 예측 totalMyEst 폐기).
  //   "요청한 task 는 다른 사람 가용시간" 분리 유지(내 assignee 만). 잔여 = 예측×(1−진행률).

  // Project progress — mine=내가 담당한 업무만 집계, workspace=모든 업무 집계
  const projProg=useMemo(()=>{
    const m=new Map<string,{total:number;sum:number}>();
    const source=scope==='workspace'?allTasks:allTasks.filter(x=>x.assignee_id===myId);
    for(const t of source){
      const n=t.Project?.name;if(!n)continue;
      if(!m.has(n))m.set(n,{total:0,sum:0});const p=m.get(n)!;p.total++;p.sum+=t.progress_percent||0;
    }
    return m;
  },[allTasks,myId,scope]);

  // #424 — 근무일은 **서버가 센다**(work_days = 업무일수 − 수동휴일 − 공휴일 − 휴가). 화면은 곱하기만 한다.
  //   전에는 `days − 휴일칸` 을 여기서 다시 계산해 서버가 빼던 휴가가 화면에 안 나왔다.
  //   공휴일·휴가가 0 이면 work_days = days − holidays 라 종전 값과 같다.
  const workDays=capacity.work_days??Math.max(0,capacity.days-holidayDays);
  const effectiveCapacity=Math.round(capacity.daily*workDays*capacity.rate*10)/10;

  // WORK_FLOW §6 — 잔여(remaining) 기반 부하 + 이월(carried) 도출.
  //  잔여 = 예측 × (1 − 진행률) — 거의 끝난 carried-over 업무가 가용을 거짓으로 잡아먹는 왜곡 제거.
  //  이월 = 활성 단계(in_progress~) 이면서 표시 주 시작(periodFrom) 이전에 생성됨 → 지난 주에서 넘어온 업무(derived, 복제 0).
  const taskRemaining=useCallback((t:TaskRow)=>Math.max(0,(Number(t.estimated_hours)||0)*(1-(t.progress_percent||0)/100)),[]);
  // #206 external_review 는 활성 단계(이월 대상). on_hold 는 이번 주 목록에서 빠지므로 여기서도 제외.
  const isCarried=useCallback((t:TaskRow)=>(
    (t.status==='in_progress'||t.status==='reviewing'||t.status==='revision_requested'||t.status==='waiting'||t.status==='external_review')
    && (t.createdAt||'').slice(0,10) < periodFrom
  ),[periodFrom]);
  // 부하 구성 — 내 활성 업무의 잔여를 이월/이번주 신규로 분해 (가용시간 인지 핵심)
  // ★ 집합 = 이번 주 정본 ∩ **담당자=나** (Irene 2026-08-24 명시: "담당자=나 당연하지.
  //   리스트에 담당자 나 아닌 걸 왜 내 업무정보에 넣어"). 내 시간·내 진척이므로 남의 담당 업무는
  //   컨펌자로 관여해도 이 수치에 넣지 않는다. 이 조건을 제거하지 말 것.
  const chartWeekTasks=useMemo(()=>(
    scope==='mine' ? allTasks.filter(t=>inWeekCanonical(t,true,false)&&t.assignee_id===myId&&t.status!=='canceled') : []
  ),[allTasks,scope,myId,inWeekCanonical]);

  // ★ 카드도 **그래프와 같은 집합**(chartWeekTasks = 이번 주 정본 ∩ 담당자=나)을 읽는다.
  //   옛 코드는 `filtered`(보기 옵션 반영)를 써서 대각선 종점(계획=Σ예측시간)과 카드의 '계획' 이
  //   서로 다른 수가 됐다. 같은 이름의 값은 한 집합에서 나와야 한다.
  const loadBreakdown=useMemo(()=>{
    let carried=0, fresh=0, done=0, doneCarried=0, plan=0;
    for(const t of chartWeekTasks){
      // ★ 2026-08-24 — 완료 업무를 여기서 걸러 **계획·진척에서 통째로 빠뜨리고 있었다.**
      //   운영 실측(irene): 계획 완료포함 75.0h vs 제외 55.5h · 진척 19.1h vs 0.3h — 완료 6건이 사라졌다.
      //   그래서 카드(55.5)와 그래프 대각선(75.0)이 갈라졌고, "완료했는데 진척이 안 오른다" 로 보였다.
      //   계획은 완료해도 줄지 않는다(Irene 2026-08-21: "완료하면 시간이 줄어들어버리면 안되지").
      //   완료 제외는 **남은 일** 계산에만 적용한다(완료는 남은 일이 아니다).
      if(t.status==='canceled') continue;
      // 진척(누적) — 남은 일과 **같은 집합·같은 기준**이어야 한다. 분모(남은 일)는 이월을 포함하는데
      //   분자(진척)만 "이번 주 증가분" 이면 한 카드 안에서 자가 두 개가 된다
      //   (Irene 2026-08-24: 주가 바뀌자 진척만 0 이 됐다 — "지연된 업무도 예측시간이 다 들어가야").
      const est=Number(t.estimated_hours)||0;
      plan+=est;                       // 계획 = 모든 예측시간 (완료분 포함) — 카드의 기준선
      const d=Math.max(0, est*((t.progress_percent||0)/100));
      if(d>0){ done+=d; if(isCarried(t)) doneCarried+=d; }
      if(t.status==='completed') continue;   // 남은 일에서만 제외
      const rem=taskRemaining(t); if(rem<=0) continue;
      if(isCarried(t)) carried+=rem; else fresh+=rem;
    }
    carried=Math.round(carried*10)/10; fresh=Math.round(fresh*10)/10;
    return {
      carried, fresh, total:Math.round((carried+fresh)*10)/10,
      done:Math.round(done*10)/10, doneCarried:Math.round(doneCarried*10)/10,
      plan:Math.round(plan*10)/10,
    };
  },[chartWeekTasks,taskRemaining,isCarried]);
  const remainingTotal=loadBreakdown.total;
  // #100 — 남은 예측(Σ예측×미완료)이 가용시간을 넘으면 오버커밋 → 칩을 경고색+초과분 표시.
  //   "가용시간 인지"(§6) 핵심: 계획이 캐파를 초과했음을 즉시 알려 마감 지연 예방.
  // ★ 2026-08-24 (Irene) — 초과 판정 축을 **계획(Σ예측)** 으로. 카드와 상단 칩이 같은 기준을 쓴다.
  //   남은 일 기준이면 진행률을 올리는 것만으로 초과 경고가 사라져 "계획이 캐파를 넘었다" 는 사실이 가려진다.
  const planOverHours=Math.round((loadBreakdown.plan-effectiveCapacity)*10)/10;
  const isOverCap=scope!=='workspace'&&effectiveCapacity>0&&planOverHours>0;

  // ★ 2026-08-24 (Irene: "바꾸자마자 저장해서 바로 반영이 안되고 느려. 실시간 반영 부탁해")
  //   옛 흐름은 **왕복 2회**(멤버목록 조회 → PATCH)를 모두 기다린 뒤에야 숫자를 바꿨다.
  //   → ①내 member row id 는 load 에서 이미 받아 캐시했으므로 목록 재조회를 없앤다
  //     ②화면은 **즉시** 바꾸고(낙관적), 저장이 실패하면 되돌린다. 자동저장 규약(성공 토스트 금지)과 정합.
  const applyCapacity=(field:string,value:number)=>{
    if(field==='daily_work_hours')setCapacity(prev=>({...prev,daily:value,weekly:Math.round(value*prev.days*prev.rate*10)/10}));
    if(field==='weekly_work_days')setCapacity(prev=>({...prev,days:value,weekly:Math.round(prev.daily*value*prev.rate*10)/10,
      ...(prev.work_days!=null?{work_days:Math.max(0,prev.work_days+(value-prev.days))}:{})}));   // 즉시 반영 — 저장 뒤 서버 값으로 맞춘다
    if(field==='participation_rate')setCapacity(prev=>({...prev,rate:value,weekly:Math.round(prev.daily*prev.days*value*10)/10}));
    if(field==='weekly_holidays'){setHolidayDays(value);setCapacity(prev=>({...prev,holidays:value,
      ...(prev.work_days!=null?{work_days:Math.max(0,prev.work_days+((prev.holidays||0)-value))}:{})}));}
  };
  // ★ 2026-09-09 — 저장 표시를 붙인다(Irene 확인: "계산 건드리는 거 아니면 더 좋은 거면 해").
  //   계산식·집합·라벨·축은 **한 글자도 안 건드린다**(memory feedback_capacity_graph_frozen).
  //   같이 고친 것: 실패해도 **조용히 되돌리기만** 했다 — 사용자는 저장이 안 된 것을 모른 채
  //   화면 값이 슬쩍 되돌아가는 것만 봤다. 이제 던져서 래퍼가 ! 를 띄운다.
  //   ※ 이 입력들은 onChange 가 아니라 **onBlur** 로 저장한다(값을 안 바꿨는데 덮어쓰던 사고 때문).
  //     그래서 래퍼의 자식 onChange 가로채기가 안 먹는다 → ref.triggerSave() 로 직접 부른다.
  const capSaveRefs = {
    daily: useRef<AutoSaveHandle>(null),
    days: useRef<AutoSaveHandle>(null),
    rate: useRef<AutoSaveHandle>(null),
  };
  const pendingCapRef = useRef<{ field: string; value: number } | null>(null);
  const saveCapacity=async(field:string,value:number)=>{
    if(!bizId)return;
    const prevCap={...capacity}, prevHol=holidayDays;
    applyCapacity(field,value);                     // ① 즉시 반영 — 기다리지 않는다
    try{
      let memberId=myMemberIdRef.current;
      if(!memberId){                                // 캐시가 없을 때만 1회 조회
        const mr=await(await apiFetch(`/api/businesses/${bizId}/members`)).json();
        const me=mr.data?.find((m:{user_id:number;id:number})=>m.user_id===myId);
        if(!me){ setCapacity(prevCap); setHolidayDays(prevHol); throw new Error('member_not_found'); }
        memberId=me.id; myMemberIdRef.current=me.id;
      }
      const r=await apiFetch(`/api/businesses/${bizId}/members/${memberId}/work-hours`,{
        method:'PATCH',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({[field]:value}),
      });
      // ★ apiFetch 는 throw 하지 않는다 — res.ok 를 봐야 실패를 안다(memory: apifetch_no_throw).
      if(!r.ok){ setCapacity(prevCap); setHolidayDays(prevHol); throw new Error('save_failed'); }
    }catch(e){ setCapacity(prevCap); setHolidayDays(prevHol); throw e; }
    void refreshCapacity();   // #424 — 클램프(근무일 0 아래)까지 서버 값으로 맞춘다
  };
  // 래퍼가 부른다 — 마지막으로 blur 된 칸의 값을 보낸다(한 번에 한 칸만 편집된다).
  const persistCapacity=async()=>{
    const p=pendingCapRef.current;
    if(!p)return;
    pendingCapRef.current=null;
    await saveCapacity(p.field,p.value);
  };
  const stageCapacity=(field:string,value:number,ref:React.RefObject<AutoSaveHandle|null>)=>{
    pendingCapRef.current={field,value};
    ref.current?.triggerSave();
  };

  // ★ #254 — 그래프의 정본 집합. **filtered 파생 금지**: 검색어를 치거나 "완료 가리기" 를 켜면
  //   그래프가 같이 변해서, 보기 옵션이 사실을 바꾸는 상태였다(weekSet 정본 vs filtered 보기 분리 원칙 위반).
  //   탭과도 무관하다 — 어느 탭에서 보든 "이번 주 내 투입" 은 한 값이어야 한다.

  // 주간 진척 그래프 — 번업(0 → 위로 누적 상승, Irene 스펙 2026-06-29):
  //  - estimated_cumulative = Σ(예측시간 × 진행률) 누적 → 예측 진척 라인 (0→base 로 상승, 100% 시 base 도달).
  //  - actual_cumulative   = Σ(실제 입력시간) 누적 → 실제 투입 라인. 가용시간(가로선) 넘으면 그 위로 솟아 초과 시각화.
  //  렌더는 월요일 앞 '시작' 앵커(0h)를 prepend 해 라인이 바닥에서 출발. (EVM 판정칩은 누적값 EV/AC 그대로 사용.)
  //  데이터: /daily-progress 의 est_used(=Σ예측×진행률)·act_used(=Σ실제) 일별 스냅샷 사용, 오늘은 라이브.
  const computedBurndown=useMemo(()=>{
    const days:{label:string;date:string}[]=[];
    const dayNames=[t('weekdayShort.0','일'),t('weekdayShort.1','월'),t('weekdayShort.2','화'),t('weekdayShort.3','수'),t('weekdayShort.4','목'),t('weekdayShort.5','금'),t('weekdayShort.6','토')];
    let cursor=periodFrom;
    while(cursor<=periodTo){
      const [y,m,d]=cursor.split('-').map(Number);
      const dt=new Date(Date.UTC(y,m-1,d));
      days.push({label:dayNames[dt.getUTCDay()],date:cursor});
      cursor=addDaysStr(cursor,1);
    }
    // ★ #254 — 그래프 집합은 정본(chartWeekTasks)이다. filtered 를 쓰면 검색·완료가리기가 사실을 바꾼다.
    const chartTasks=chartWeekTasks;
    // 오늘 라이브 값 (스냅샷은 아침 기준이라 당일 변동 반영 위해 라이브 계산).
    //   ★ 2026-08-24 (Irene 확정) — 두 선은 **같은 축(진행률)** 위에 있다:
    //       진척(예측시간) = 예측시간 × 진행률   /   실제 업무시간 = 실제시간 × 진행률
    //     기준선 차감(Δ)은 걷어냈다 — 실제시간을 아래로 정정하면 Δ 가 0 으로 클램프되어
    //     진행률 100% 인 업무가 그 주 내내 0 만 기여했다(운영 실측 #385).
    //     서버(routes/tasks.js daily-progress)·보고서와 **같은 공식**이다.
    const liveEstDone=chartTasks.reduce((s,t)=>s+(Number(t.estimated_hours)||0)*((t.progress_percent||0)/100),0);
    const liveAct=chartTasks.reduce((s,t)=>s+(Number(t.actual_hours)||0)*((t.progress_percent||0)/100),0);
    const snapMap=new Map(dailyProgress.map(d=>[d.date.slice(0,10),d]));
    const raw=days.map(d=>{
      let estV=0, actV=0;
      const isFuture=d.date>todayStr;
      // ★ "그날 값이 0" 과 "그날 기록이 아예 없다" 는 다른 상태다. 아래 되돌림 판정이 이 둘을
      //   구분해야 한다 — 안 그러면 스냅샷이 빠진 날을 되돌림으로 오탐하거나(옛 게이트가 막던 것),
      //   반대로 진짜 0 으로 떨어진 날을 놓친다(지금 고치는 것).
      let hasData=false;
      // 오늘 actual = max(라이브 actual_hours 합, 백엔드 포커스 누적 라이브) — 진행중 active 포커스도 즉시 반영(운영 #57/#58).
      if(d.date===todayStr){ estV=liveEstDone; actV=Math.max(liveAct, Number(snapMap.get(todayStr)?.act_used||0)); hasData=true; }
      else if(d.date<todayStr){ const s=snapMap.get(d.date); if(s){ estV=Number(s.est_used)||0; actV=Number(s.act_used)||0; hasData=true; } }
      // 미래 = 라인 그리지 않음 (잘림). 주는 "가는 중" 이므로 오늘까지만.
      return{label:d.label,date:d.date,isFuture,hasData,est:Math.round(estV*10)/10,act:Math.round(actV*10)/10};
    });
    // 누적(단조증가) 강제 — 진척·실제는 줄지 않음. 미래는 null (라인 잘림).
    // WORK_FLOW §6 (U4) — 단조완화: 진척이 되돌려진 날(완료→재오픈 등 progress 하락)을 ↓마커로 표면화.
    //   라인 자체는 피크 유지(가독성)하되, 그 날 되돌림이 있었음을 사용자에게 알림.
    let mE=0,mA=0;
    return raw.map(p=>{
      let estReverted=false, actReverted=false;
      if(!p.isFuture && p.hasData){
        // 되돌림 판정은 **기록이 있는 날**에만. 값이 0 이어도 앞서 쌓인 피크보다 낮으면 되돌림이다.
        //   ★ 옛 조건은 `p.est>0` 이었다 — 그래서 하락 폭이 커서 그 주가 통째로 0 으로 클램프되면
        //     ↓마커도 안내 문구도 뜨지 않고 **아무 설명 없는 평평한 0 선**만 남았다.
        //     사용자에겐 "그래프가 죽었다" 로 읽힌다("증가 0" 과 "데이터 없음" 이 같은 화면을 내면 안 된다).
        if(p.est<mE-0.05)estReverted=true; mE=Math.max(mE,p.est);
        if(p.act<mA-0.05)actReverted=true; mA=Math.max(mA,p.act);
      }
      return{
        label:p.label, date:p.date, isFuture:p.isFuture,
        estimated_cumulative: p.isFuture ? null : mE,
        actual_cumulative: p.isFuture ? null : mA,
        reverted: estReverted||actReverted,
      };
    });
  },[chartWeekTasks,periodFrom,periodTo,dailyProgress,todayStr]);

  // 운영 #254/#300 후속 — 그래프가 평평한 0 일 때 **왜** 그런지 가른다.
  //   여태 문구가 "이 기간의 진척 데이터가 없어요" 하나뿐이라, 업무도 있고 기록도 있는데
  //   그 주 증가가 0 인 경우까지 "없다" 고 말했다. 사용자는 그걸 고장으로 읽는다
  //   (#288 "왜 다 없는 거야" 와 같은 계열 — "증가 0" 과 "데이터 없음" 은 다른 상태다).
  //
  //   특히 진행률이 기준(그 주 시작 시점)보다 **내려간** 업무는 Δ 가 0 으로 클램프되어
  //   피크가 아예 안 올라가고, 그래서 되돌림 ↓마커조차 뜨지 않는다 — 설명 없는 평평한 선만 남는다.
  const chartEmptyKind = useMemo<'none'|'noTasks'|'reverted'|'noIncrement'>(()=>{
    const flat = computedBurndown.length>0
      && computedBurndown.every(p=>(p.estimated_cumulative??0)===0 && (p.actual_cumulative??0)===0);
    if(!flat) return 'none';
    if(chartWeekTasks.length===0) return 'noTasks';
    // 지금 진척(예측×진행률)이 그 주 기준선보다 낮은 업무가 있으면 = 진행률이 내려가 클램프된 것
    const baseOf=(id:number)=>progressBases[String(id)]||{act:0,est_done:0};
    const anyBelowBase = chartWeekTasks.some(t=>{
      const now=(Number(t.estimated_hours)||0)*((t.progress_percent||0)/100);
      return now < (baseOf(t.id).est_done||0) - 0.05;
    });
    return anyBelowBase ? 'reverted' : 'noIncrement';
  },[computedBurndown,chartWeekTasks,progressBases]);

  // ★ 2026-08-24 (Irene) — 바가 읽는 값을 **그래프 오늘 점(이번 주 Δ)** 에서
  //   **이번 주 집합의 누적 진척(Σ예측×진행률)** 으로 바꿨다.
  //   주가 바뀌는 순간 Δ 는 구조적으로 0 이 되는데 같은 카드의 '남은 일' 은 이월을 포함한 누적이라,
  //   분자만 리셋되고 분모는 안 되는 상태였다(운영 실측: 남은 57.7h · 실제 13.5h 인데 진척 0.0).
  //   이제 카드 안 세 수가 한 기준이다 — 진척 + 남은 일 = 그 집합의 Σ예측.
  //   그래프는 그대로 Δ(번업) 를 그린다. 이월분을 그래프에 다시 실으면 지난 주 시간이 이번 주 선에
  //   실리던 #254 회귀다 — 두 화면은 **다른 질문**에 답한다(카드=지금 어디까지 / 그래프=이번 주에 얼마나).
  // (옛 주석) 가용시간 바가 **채우는** 값 = 그래프 "진척(예측시간)" 선의 오늘 점.
  //   여태 바는 `남은 일 / 가용시간` 이라 **완료할수록 줄었다** — 24h 는 이번 주에 채워야 할
  //   계획인데 일을 하면 비어가는 셈이었다(Irene: "완료하면 시간이 줄어들어버리면 안되지").
  //   ★ 새 공식을 만들지 않는다 — 차트가 이미 쓰는 정의(Σ예측×진행률의 이번 주 Δ)를 그대로 읽는다.
  //     그래서 **바의 끝점 = 그래프 오늘 점**이 되어 두 화면이 한 이야기를 한다.
  //     (`가용 − 남은 일` 은 여유(headroom)와 같은 수라 계획을 적게 세운 주에 "이미 했다" 는
  //      거짓 표시가 되고, 오버커밋 주엔 음수가 되어 초과 경고와 충돌한다 — Fable 판정으로 기각.)
  // 진척(누적, 이월 포함)은 loadBreakdown.done 이 정본이다 — 카드 보조 줄이 그걸 그대로 읽는다.
  // 그래프 오늘 점(이번 주 Δ) — 카드에서 "이번 주 새로 쌓인 분" 보조 표기에 쓴다.
  const weekDeltaHours=useMemo(()=>{
    const past=computedBurndown.filter(p=>!p.isFuture&&p.estimated_cumulative!=null);
    return past.length?Math.round(Number(past[past.length-1].estimated_cumulative)*10)/10:0;
  },[computedBurndown]);

  // weekTotalEst = Σ예측 = **계획(예측시간)**. chartVerdict(SPI 판정) + 그래프 페이스 대각선의 종점 (Irene 2026-08-24)
  const weekTotalEst=useMemo(()=>(
    Math.round(chartWeekTasks.reduce((s,t)=>s+(Number(t.estimated_hours)||0),0)*10)/10
  ),[chartWeekTasks]);

  // WORK_FLOW §6-C — 그래프 스코핑 키 = 이번 주 차트 대상 업무(내 담당·¬취소) ID 집합(정렬).
  //   ID 집합이 바뀔 때만(주 진입/이탈) 재요청 — 진행률 편집은 같은 집합이라 재요청 안 함.
  const chartTaskIdsKey=useMemo(()=>(
    chartWeekTasks.map(t=>t.id).sort((a,b)=>a-b).join(',')
  ),[chartWeekTasks]);
  useEffect(()=>{
    if(!bizId)return;
    (async()=>{
      try{
        // ★ #254 — scope=mine 이면 **항상** 스코핑한다(집합이 비어도 `&task_ids=`).
        //   빈 값을 안 보내면 서버가 "미지정" 으로 보고 내 전체 업무로 폴백해, 대상 0건인 화면에
        //   전체 누적이 그려진다.
        const idsParam=(scope==='mine')?`&task_ids=${chartTaskIdsKey}`:'';
        const r=await(await apiFetch(`/api/tasks/daily-progress?business_id=${bizId}&from=${periodFrom}&to=${periodTo}${idsParam}`)).json();
        if(r.success){setDailyProgress(r.data?.days||[]);setProgressBases(r.data?.bases||{});}
      }catch{/* ignore */}
    })();
  },[bizId,periodFrom,periodTo,chartTaskIdsKey,scope]);

  // WORK_FLOW §6 (U1) — EVM 신호를 일상어 판정으로 번역.
  //  EV(진척)=오늘 estimated_cumulative, AC(투입)=오늘 actual_cumulative, PV(목표)=weekTotalEst × 경과영업일/총영업일.
  //  SPI=EV/PV(일정), CPI=EV/AC(예산). 전문용어 비노출, 칩+탭설명으로만.
  const chartVerdict=useMemo(()=>{
    const pts=computedBurndown.filter(p=>!p.isFuture);
    const today=pts.length?pts[pts.length-1]:null;
    if(!today||weekTotalEst<=0) return null;
    const ev=today.estimated_cumulative??0;
    const ac=today.actual_cumulative??0;
    if(ev<=0&&ac<=0) return null; // 아직 시작 전 — 칩 숨김
    let elapsedBiz=0;
    // #424 — 근무 요일·휴일은 서버 달력을 따른다(월~금 고정 · 휴일 무시였다).
    const wds=new Set(capacity.work_weekdays||[1,2,3,4,5]);
    const offDates=new Set((capacity.holiday_list||[]).map(h=>h.date));
    for(const p of pts){const[y,m,d]=p.date.split('-').map(Number);const wd=new Date(Date.UTC(y,m-1,d)).getUTCDay();if(wds.has(wd)&&!offDates.has(p.date))elapsedBiz++;}
    const totalBiz=Math.max(1,workDays);
    const weekProgress=elapsedBiz/totalBiz;
    const pv=weekTotalEst*Math.min(1,weekProgress);
    const spi=ev/Math.max(pv,0.1);
    const cpi=ev/Math.max(ac,0.1);
    let key:'onTrack'|'ahead'|'overBudget'|'behind'|'behindPace', tone:'good'|'warn'|'bad';
    // #166 — '가용 페이스'는 궤적이지 매 시점 합격선이 아니다. 주 초반(경과 40% 미만)엔 SPI 노이즈가 커서
    //   '미달' 완료형 판정을 봉인(중립 진행중). 단 심각(spi<0.6)은 유예 무시. 주중=과정형(behindPace)/주말=결과형(behind).
    if(spi<0.85){
      const serious=spi<0.6;
      if(!serious&&weekProgress<0.4){ key='onTrack'; tone='good'; }
      else if(elapsedBiz<totalBiz){ key='behindPace'; tone=serious?'bad':'warn'; }
      else { key='behind'; tone=serious?'bad':'warn'; }
    }
    else if(cpi<0.85){ key='overBudget'; tone='warn'; }
    else if(spi>1.15){ key='ahead'; tone='good'; }
    else { key='onTrack'; tone='good'; }
    return { key, tone, ev:Math.round(ev*10)/10, ac:Math.round(ac*10)/10 };
  },[computedBurndown,weekTotalEst,workDays,capacity.work_weekdays,capacity.holiday_list]);

  if(!bizId)return<EmptyFull>No workspace</EmptyFull>;
  // 로딩 중에 영어 "Loading..." 한 줄만 띄우던 자리. 목록 화면이므로 목록 모양으로 기다린다 —
  //   완료 시 레이아웃이 덜 튀고, 사용자가 "안 눌렸나" 로 읽지 않는다.
  if(loading)return<SkeletonList rows={8}/>;

  const sortIcon=(key:SortKey)=>effSortKey===key?(sortDir==='asc'?'↑':'↓'):'';
  // 필터 줄과 폰 팝아웃 머리줄(PopoutEmbedHead)이 같이 쓴다 — 두 벌로 베끼지 않는다.
  const weekLoadChips=(<>
              <Chip $teal={!isOverCap} $warn={isOverCap}
                title={(isOverCap
                  ? t('summary.overCapHint', { over: formatHours(planOverHours), defaultValue: '계획한 예측시간이 가용시간을 {{over}}h 초과 — 마감 조정·위임·기간 재배분을 검토하세요.' })
                  : t('summary.remainCapHint','내가 담당자인 활성 업무의 남은 일(예측×미완료) / 주간 가용시간')) as string}>
                {scope==='workspace'
                  ? t('summary.workspacePredict', { est: formatHours(summary.myEst) })
                  : isOverCap
                    ? t('summary.planCapOver2', { plan: formatHours(loadBreakdown.plan), cap: formatHours(effectiveCapacity), over: formatHours(planOverHours), defaultValue: '계획 {{plan}}h / 가용 {{cap}}h · {{over}}h 초과' })
                    : t('summary.planCap2', { plan: formatHours(loadBreakdown.plan), cap: formatHours(effectiveCapacity), defaultValue: '계획 {{plan}}h / 가용 {{cap}}h' })}
              </Chip>
              <Chip $coral title={t('summary.actualHint','') as string}>{t('summary.actual', { act: formatHours(summary.act) })}</Chip>
  </>);
  const holdChip=(<>
              {tab==='week'&&myHoldCount>0&&(
                <Chip as="button" type="button" data-testid="qtask-hold-chip"
                  onClick={goToHeldTasks}
                  title={t('weekHold.emptyCta','보류 업무 보기') as string}
                  style={{background:'#FFEDD5',color:'#9A3412',cursor:'pointer',border:'none'}}>
                  <StatusGlyph code="on_hold" /> {t('weekHold.chip',{n:myHoldCount,defaultValue:'보류 {{n}}'})}
                </Chip>
              )}
  </>);
  const addActions=(<>
            <AiActionButton
              testId="qtask-ai-open"
              onClick={()=>setAiOpen(true)}
              label={t('ai.btnShort','AI')}
              title={t('ai.btnHint','자연어 한 줄로 여러 업무 자동 생성') as string}
            />
            <HeaderCta type="button" data-testid="task-add-btn" $collapseOnPhone
              aria-label={(scope==='mine'&&tab==='requested'?t('add.reqBtn','요청 추가'):t('add.btn','업무 추가')) as string}
              title={(scope==='mine'&&tab==='requested'?t('add.reqBtn','요청 추가'):t('add.btn','업무 추가')) as string}
              onClick={()=>{
              // 우측 상단 = panel(드로어) 모드
              openAddForm(false,{assigneeId:tab==='requested'?null:myId});
            }}><CtaPlus /><span data-cta-label>{scope==='mine'&&tab==='requested'?t('add.reqBtn','요청 추가'):t('add.btn','업무 추가')}</span></HeaderCta>
  </>);

  return(
    <PanelLayout>
      <Panel $grow $last onMouseDownCapture={(e)=>{
        // 드로어 열린 상태에서 좌측 리스트의 빈 영역 클릭 → 드로어 닫기
        // (행/버튼/입력/캘린더/폼/포털 클릭은 각자 핸들러로 처리되므로 제외)
        if(!detailTaskId&&!addingTask)return;
        const tgt=e.target as HTMLElement;
        if(tgt.closest('[data-task-row],[data-task-add-form],[data-calendar-picker],[data-portal-anchor],button,a,input,select,textarea,label,[role="button"],[role="dialog"],[data-dropdown]'))return;
        // 폼 내부 div(에디터·드롭다운 등) 도 폼 마커 안에 있으므로 위에서 차단됨.
        // 인라인 폼은 자동 닫기 비활성화 — 명시적으로 취소/저장 버튼으로만 닫는다 (Irene: 기간/반복 클릭 시 닫히던 버그 fix).
        if(addingTask&&!addInline){closeAddForm();return;}
        if(detailTaskId){closeDetail();}
      }}>
        {/* Header — 제목 + 스코프 세그먼트 토글 */}
        <Header data-tour="qtask-header">
          <PageTitle>Q task</PageTitle>
          <HelpDot askCue={t('help.cuePrefill','Q task 페이지의 우선순위, 가용시간, 그래프가 어떻게 작동하는지 알려줘') as string} topic="qtask">
            {t('help.body','이번 주 본인이 행동할 업무, 우선순위 클릭 순서대로 매김(필터 안에서만 1,2,3..). 가용시간 = 일×영업일×효율, 그래프 baseline = 헤더의 내 업무 시간. 마감 지나면 지연 뱃지 클릭으로 마감 갱신.')}
          </HelpDot>
          {scope==='mine'&&tab==='week'&&(
            <FinalizeBtn type="button" onClick={()=>setWeeklyReviewModalOpen(true)} title={t('weeklyReview.finalize','이번 주 마무리') as string}>
              <FinalizeIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
              </FinalizeIcon>
              <FinalizeText>{t('weeklyReview.finalize','이번 주 마무리')}</FinalizeText>
            </FinalizeBtn>
          )}
          {isPhone?(
          <ViewToggle data-testid="qtask-phone-density">
            <ViewBtn $active={!phoneDensity.compact} onClick={()=>{if(phoneDensity.compact)phoneDensity.toggleCompact();}} type="button"
              data-testid="qtask-phone-density-card" aria-pressed={!phoneDensity.compact}
              title={t('phone.densityCard','카드로 보기') as string} aria-label={t('phone.densityCard','카드로 보기') as string}>
              <DensityIcon compact={false} />
            </ViewBtn>
            <ViewBtn $active={phoneDensity.compact} onClick={()=>{if(!phoneDensity.compact)phoneDensity.toggleCompact();}} type="button"
              data-testid="qtask-phone-density-compact" aria-pressed={phoneDensity.compact}
              title={t('phone.densityCompact','한 줄로 보기') as string} aria-label={t('phone.densityCompact','한 줄로 보기') as string}>
              <DensityIcon compact />
            </ViewBtn>
          </ViewToggle>
          ):(
        <ViewToggle>
              <ViewBtn $active={viewMode==='list'} onClick={()=>changeView('list')} type="button" title={t('view.list','리스트')}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              </ViewBtn>
              <ViewBtn $active={viewMode==='kanban'} onClick={()=>changeView('kanban')} type="button" title={t('view.kanban','카드')}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="6" height="18" rx="1"/><rect x="11" y="3" width="6" height="12" rx="1"/><rect x="19" y="3" width="2" height="7" rx="1"/></svg>
              </ViewBtn>
            </ViewToggle>
          )}
          <ScopeToggle>
            <ScopeBtn $active={scope==='mine'} onClick={()=>setScope('mine')} type="button">
              {t('scope.mine','내 업무')}
            </ScopeBtn>
            <ScopeBtn $active={scope==='workspace'} onClick={()=>setScope('workspace')} type="button">
              {t('scope.workspace','전체 업무')}
            </ScopeBtn>
          </ScopeToggle>
          <ScopeMobileWrap>
            <PlanQSelect size="sm"
              value={{value:scope,label:scope==='mine'?t('scope.mine','내 업무'):t('scope.workspace','전체 업무')}}
              onChange={(v)=>setScope((v as {value:string})?.value as Scope||'mine')}
              options={[{value:'mine',label:t('scope.mine','내 업무')},{value:'workspace',label:t('scope.workspace','전체 업무')}]}
            />
          </ScopeMobileWrap>
          {/* #430 — 탭과 무관하게 볼 수 있는 모든 업무(끝난 것·남의 것 포함)를 제목으로 찾아 바로 연다 */}
          {bizId && (
            <TaskQuickSearch bizId={bizId} myId={myId} todayStr={todayStr} members={members}
              onOpen={(id)=>{ if(detailTaskId!==id) openDetail(id); }} />
          )}
        </Header>

        {/* Tabs — 내 업무 모드 (이번 주 내 / 내 전체 / 요청하기 / 지난주 내 업무보고) */}
        {scope==='mine'&&(
          <TabBar>
            <TabBtn type="button" $active={tab==='today'} onClick={()=>setTab('today')}>
              {t('tab.today','오늘 나의 업무')}
              {badgeCounts.today>0&&<TabBadge $active={tab==='today'}>{badgeCounts.today}</TabBadge>}
            </TabBtn>
            <TabBtn type="button" $active={tab==='week'} onClick={()=>setTab('week')}>
              {t('tab.week','이번 주 내 업무')}
              {badgeCounts.week>0&&<TabBadge $active={tab==='week'}>{badgeCounts.week}</TabBadge>}
            </TabBtn>
            <TabBtn type="button" data-testid="qtask-tab-all" $active={tab==='all'} onClick={()=>setTab('all')}>
              {t('tab.all','내 전체업무')}
              {badgeCounts.all>0&&<TabBadge $active={tab==='all'}>{badgeCounts.all}</TabBadge>}
            </TabBtn>
            <TabBtn type="button" data-testid="qtask-tab-requested" $active={tab==='requested'} onClick={()=>setTab('requested')}>
              {t('tab.requested','요청하기')}
              {badgeCounts.requested>0&&<TabBadge $active={tab==='requested'}>{badgeCounts.requested}</TabBadge>}
            </TabBtn>
            <TabBtn type="button" data-testid="qtask-tab-watching" $active={tab==='watching'} onClick={()=>setTab('watching')}>
              {t('tab.watching','참조')}
            </TabBtn>
            <TabBtn type="button" $active={tab==='weekly-review'} onClick={()=>setTab('weekly-review')}>
              {t('tab.weeklyReviewMine', { defaultValue: '나의 보고서' }) as string}
            </TabBtn>
          </TabBar>
        )}

        {/* 인박스에서 진입한 후보를 못 찾았을 때 안내 띠 (cross-workspace / 이미 처리됨) */}
        {candidateMissing && (
          <CandMissingBar role="status">
            <CandMissingIcon>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            </CandMissingIcon>
            <CandMissingBody>
              <CandMissingTitle>{t('candidate.missingTitle', '이 업무 후보를 현재 워크스페이스에서 찾을 수 없습니다')}</CandMissingTitle>
              <CandMissingDesc>{t('candidate.missingDesc', '다른 워크스페이스의 후보이거나 이미 등록·반려되었을 수 있어요. 우측 "추출된 업무" 섹션에서 최신 목록을 확인하세요.')}</CandMissingDesc>
            </CandMissingBody>
            <CandMissingClose type="button" onClick={() => setCandidateMissing(null)} aria-label={t('common.close','닫기') as string}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </CandMissingClose>
          </CandMissingBar>
        )}

        {/* Tabs — 전체 업무 모드 (전체 업무 / 전체 주간보고 / 전체 월간보고) */}
        {scope==='workspace'&&(
          <TabBar>
            <TabBtn type="button" $active={tab==='workspace-tasks'} onClick={()=>setTab('workspace-tasks')}>
              {t('tab.workspaceTasks', { defaultValue: '전체 업무' }) as string}
            </TabBtn>
            {canManageReports && (<>
              <TabBtn type="button" $active={tab==='workspace-weekly'} onClick={()=>setTab('workspace-weekly')}>
                {t('tab.workspaceWeekly', { defaultValue: '전체 주간보고' }) as string}
              </TabBtn>
              <TabBtn type="button" $active={tab==='workspace-monthly'} onClick={()=>setTab('workspace-monthly')}>
                {t('tab.workspaceMonthly', { defaultValue: '전체 월간보고' }) as string}
              </TabBtn>
            </>)}
          </TabBar>
        )}

        {/* 보고서 탭 — 본인 (mine 4번째) */}
        {tab==='weekly-review' && bizId && (
          <WeeklyReviewTab businessId={bizId} userId={myId} reviewScope="mine" />
        )}

        {/* 전체 주간/월간 보고 탭 — workspace (owner/admin 전용). 멤버가 URL 강제 시 전체 업무로 폴백 */}
        {tab==='workspace-weekly' && bizId && canManageReports && (
          <WeeklyReviewTab businessId={bizId} userId={myId} reviewScope="workspace" periodType="weekly" canManage={canManageReports} />
        )}
        {tab==='workspace-monthly' && bizId && canManageReports && (
          <WeeklyReviewTab businessId={bizId} userId={myId} reviewScope="workspace" periodType="monthly" canManage={canManageReports} />
        )}

        {/* Cue에게 말하기 바 — 캐주얼 한마디 → AI 업무 즉시 생성 (리스트 탭에서만, 요청하기 제외) */}
        {bizId && !phonePopout && ((scope==='mine'&&(tab==='week'||tab==='today'||tab==='all')) || (scope==='workspace'&&tab==='workspace-tasks')) && (
          <CueTaskBar
            businessId={bizId}
            projectId={null}
            members={members.map(m=>({user_id:m.user_id,name:m.name}))}
            /* 일반 추가 폼(위 defaultDue)과 **같은 규칙**. 여기가 비어 있어서 Cue 로 만든 업무가
               방금 만든 그 목록에서 바로 사라졌다(Irene). 기본값의 정의는 한 곳에서만 바뀌게 둔다. */
            defaults={tabCreateDefaults}
            onCreated={(created)=>revealRow(created.map(c=>c.id)) /* 목록 반영은 socket task:new — 반영되면 그 행을 보여 준다 */}
            onEditInForm={(init)=>openAddForm(false, init)}
          />
        )}

        {/* 일반 탭 — 기존 리스트 (week/all/requested/workspace-tasks/scope=workspace 기본) */}
        {phonePopout && bizId && (
          <PopoutEmbedSlot data-testid="qtask-phone-popout">
            <TaskPopoutView embedded={{
              tab: tab==='today'?'today':'week', compact: phoneDensity.compact, onOpenTask: openDetail, activeId: detailTaskId,
              headLeft: tab==='week' ? <>{weekLoadChips}{holdChip}</> : null,
              headRight: addActions, onEditInForm: (init)=>openAddForm(false, init),
            }} />
          </PopoutEmbedSlot>
        )}
        {tab!=='weekly-review' && tab!=='workspace-weekly' && tab!=='workspace-monthly' && !phonePopout && (
          <ListScroll>
          {/* Filter bar — 테이블과 함께 스크롤 */}
          <FilterBar>
            <SearchSlot><SearchBox placeholder={t('search','Search tasks...') as string} value={search} onChange={setSearch} width={200} size="md" /></SearchSlot>
            {(()=>{
              const n=(statusFilter?1:0)+(tagFilter!=null?1:0)+(scope==='workspace'&&assigneeFilter!=null?1:0);
              return (
                <PhoneFilterToggle type="button" data-testid="qtask-phone-filter-toggle"
                  $on={phoneFiltersOpen||n>0} aria-expanded={phoneFiltersOpen}
                  onClick={()=>setPhoneFiltersOpen(v=>!v)}>
                  {n>0?t('filter.toggleN',{n,defaultValue:'필터 {{n}}'}):t('filter.toggle','필터')}
                </PhoneFilterToggle>
              );
            })()}
            <FilterGroup $open={phoneFiltersOpen} data-testid="qtask-filter-group">
            {cueAgentOn && <CueTaskFilter onIdsChange={setCueIds} />}
            <div style={{minWidth:140}}>
              <PlanQSelect size="sm" isClearable
                placeholder={t('filter.allStatus','All status')}
                value={statusFilter?{value:statusFilter,label:t(`status.${statusFilter}.observer`,statusFilter)}:null}
                onChange={(v)=>setStatusFilter((v as {value?:string})?.value||'')}
                options={STATUS_CODES.filter(k=>k!=='task_requested').map(k=>({value:k,label:t(`status.${k}.observer`,k)}))} />
            </div>
            {/* #250 태그 필터 — isClearable 이 "전체"(CLAUDE.md 필터 규칙).
                ★ 2026-09-08 — 여태 `tagDict.length>0` 으로 가렸다("죽은 컨트롤을 두지 않는다").
                  그런데 **여기서 태그를 만들 수 있게 되면서** 그 전제가 깨졌다: 태그가 0개일 때
                  컨트롤을 숨기면 **첫 태그를 만들 길이 없다**(실측: 사전 0개 → 필터도 팝아웃 칩도
                  안 뜸 → Irene 이 말한 "태그 없으면 추가" 가 구조적으로 불가능).
                  이제 이 컨트롤은 비어 있어도 살아 있다 — 고르거나, 만들거나.
                ★ 보기 옵션이라 우선순위 정본 집합에는 관여하지 않는다. */}
            {(
              <div style={{minWidth:150}}>
                {/* ★ 2026-09-08 (Irene: "Q task에서도 전체리스트에 있는 태그선택란에서도 만들게 하면 안돼?")
                    여태 생성은 업무 상세·행 메뉴에만 있어서, 태그를 새로 만들려면 업무를 하나 열어야 했다.
                    고르는 자리에서 바로 만든다. 만드는 규칙은 createTaskTag 한 곳이다.
                    ★ 만든 직후 그 태그로 필터가 걸리므로 목록은 0건이 된다 — 방금 만든 태그가 붙은
                      업무는 아직 없으니 그게 사실이다. 빈 목록 문구가 그대로 설명한다. */}
                <PlanQSelect size="sm" isClearable maxMenuHeight={280}
                  creatable
                  formatCreateLabel={(name:string)=>t('tags.createNamed',{name,defaultValue:"'{{name}}' 태그 만들기"}) as string}
                  onCreateOption={(name)=>{void (async()=>{
                    const tag=await createTaskTag(bizId,name);
                    if(!tag)return;
                    setTagDict(prev=>prev.some(g=>g.id===tag.id)?prev:[...prev,{...tag,usage_count:0}]);
                    setTagFilter(tag.id);
                  })();}}
                  placeholder={t('filter.allTags','전체 태그')}
                  value={tagFilter==null?null:{value:String(tagFilter),label:tagDict.find(g=>g.id===tagFilter)?.name||'-'}}
                  onChange={(v)=>setTagFilter((v as {value?:string})?.value?Number((v as {value:string}).value):null)}
                  options={tagDict.map(g=>({value:String(g.id),label:g.name}))} />
              </div>
            )}
            {/* #250 — 태그 사전 관리(이름 변경·삭제). 필터 옆에 두는 이유: 사용자가 태그 목록을
                보는 바로 그 자리다.
                ★ 2026-09-08 (Irene: "만들어져 있는 태그를 삭제는 못하는데? … 어디서 삭제하게 해?")
                  모달은 만들어져 있었는데 **여기서 여는 버튼이 없었다** — 행의 태그 메뉴에서만
                  열려서, 위쪽에서 태그를 고르던 사람은 지울 길이 없었다.
                  이 주석은 "필터 옆에 둔다" 라고 적혀 있었지만 버튼은 사라져 있었다
                  (memory: feedback_completed_but_dead_features — 만든 기능에 문이 없으면 없는 기능이다).
                ★ 셀렉트 안에 X 를 넣지 않는다 — 고르는 동작과 지우는 동작이 1px 차이로 붙으면
                  잘못 눌러 태그가 사라진다. 모달은 **몇 개 업무에서 빠지는지**를 보여주고 지운다. */}
            {tagDict.length>0&&(
              <TagManageBtn type="button" onClick={()=>setTagManageOpen(true)}
                title={t('tags.manageHint','태그 이름 변경·삭제') as string}>
                {t('tags.manage','태그 관리')}
              </TagManageBtn>
            )}
            {/* 팝아웃 열기 — 여태 우하단 도크에만 있어서 정작 업무 화면에서 여는 길이 없었다 (Irene) */}
            <OpenTaskPopoutButton />
            {/* 헤더의 '태그 관리' 버튼은 제거했다 (Irene 2026-08-24) — 행의 + 메뉴 하단에서 연다.
                + 는 "이 업무에 붙이기", 관리는 "사전 자체(이름 변경·삭제)" 로 하는 일이 다르지만
                둘 다 태그 일이라 한 자리에 모으는 편이 헤더도 가볍고 찾기도 쉽다. */}
            {scope==='workspace'&&(
              <div style={{minWidth:160}}>
                <PlanQSelect size="sm" isClearable maxMenuHeight={280}
                  placeholder={t('workspace.allMembers','전체 멤버')}
                  value={assigneeFilter==null?null:{value:String(assigneeFilter),label:(members.find(m=>m.user_id===assigneeFilter)?.name||'-')+(assigneeFilter===myId?` ${t('common.meSuffix',{defaultValue:'(나)'}) as string}`:'')}}
                  onChange={(v)=>setAssigneeFilter((v as {value?:string})?.value?Number((v as {value:string}).value):null)}
                  options={members.map(m=>({value:String(m.user_id),label:m.name+(m.user_id===myId?` ${t('common.meSuffix',{defaultValue:'(나)'}) as string}`:'')}))} />
              </div>
            )}
            {tab!=='week' && tab!=='today' && <HideCheck><input type="checkbox" checked={hideCompleted} onChange={e=>setHideCompleted(e.target.checked)} />{t('filter.hideCompleted','Hide completed')}</HideCheck>}
            {(tab==='week'||tab==='today') && <HideCheck><input type="checkbox" checked={hideCompletedInWeek} onChange={e=>setHideCompletedInWeek(e.target.checked)} />{t('filter.hideCompleted','Hide completed')}</HideCheck>}
            </FilterGroup>
            <ChipRow>
              {/* ★ 2026-08-24 (Irene) — 오늘 탭은 건수만. 계획/가용/초과는 **주간 개념**이라
                  (loadBreakdown.plan = 주간 Σ예측, effectiveCapacity = 1일×영업일) 오늘 탭에 붙으면
                  "오늘의 가용" 으로 읽혀 거짓말이 된다. 이번 주 탭은 종전 그대로 둔다(동결 영역). */}
              {tab==='today' ? (
                <Chip data-testid="qtask-today-count">
                  {t('summary.taskReqCount', { n: summary.mineCount, r: summary.reqCount, defaultValue: '업무 {{n}}건, 요청 {{r}}건' })}
                </Chip>
              ) : (<>
              <Chip>{summary.count}{t('summary.unit','개')}</Chip>
              {weekLoadChips}
              </>)}
              {/* #206 V1 — 보류하면 주간 목록에서 사라진다. 사라졌다는 사실 자체를 여기서 말해주지 않으면
                  사용자는 업무가 없어졌다고 느낀다. 클릭하면 전체 탭 + 보류 필터로 착지. */}
              {holdChip}
            </ChipRow>
            {addActions}
          </FilterBar>

          {/* ★ P0-1 — 저장 실패를 여기서 말한다. 침묵하면 사용자는 "저장됨" 으로 읽는다(#228). */}
          {saveErr&&(
            <SaveErrorBar role="alert" data-testid="qtask-save-error">
              <SaveErrorMark aria-hidden="true">!</SaveErrorMark>
              <span>{saveErr}</span>
              <SaveErrorClose type="button" onClick={()=>setSaveErr(null)}
                aria-label={t('common.close','닫기') as string}>×</SaveErrorClose>
            </SaveErrorBar>
          )}

          {/* Column headers (sortable) */}
          {effViewMode==='list'&&(
          <TableHScroll ref={qtColumns.containerRef}>
            <ColRow>
              {/* ★ 열 순서·폭·숨김은 qtColumns 한 벌(hooks/useTableColumns) — 머리 칸과 행 칸이 같은 cellStyle() 을 받는다.
                  머리 칸을 끌면 좌우 이동, 칸 오른쪽 끝을 끌면 폭(Irene 2026-10-27 «열을 좌우로 이동할 수 있어야»). */}
              {qtColumns.columns.map(c=>{const sk=QT_SORT[c.key];return(
                <Col key={c.key} {...qtColumns.headerProps(c.key,cellStyle(c,{phone:qtColumns.phone,titleMinW}))} $center
                  onClick={sk?()=>handleSort(sk as SortKey):undefined}
                  data-tour={c.key==='prio'?'qtask-priority':undefined}
                  title={c.key==='prio'?t('tab.priorityWeeklyHint','주간 우선순위 번호 — 오늘 탭에서는 번호가 건너뛸 수 있어요') as string:undefined}>
                  {c.key==='prio'?'#':t(c.labelKey.replace('qtask:',''),c.defaultValue)}{sk&&QT_SORT_ICON.has(c.key)?<>{c.key==='prio'?'':' '}{sortIcon(sk as SortKey)}</>:null}
                  {!c.flex&&c.minWidth<c.maxWidth&&<ColumnResizeHandle api={qtColumns} colKey={c.key} />}
                </Col>);})}
              <ColumnSettingsButton api={qtColumns} testId="qtask-columns" />
            </ColRow>

          {/* Flat task list (no grouping) */}
          {visibleRows.map((task)=>{
                const _dispStatus=displayStatus(task,todayStr);
                const sc=STATUS_COLOR[_dispStatus as StatusCode]||STATUS_COLOR.not_started;
                const _role=primaryPerspective(getRoles(task,myId));
                const _statusLabel=getStatusLabel(task,_role,todayStr,(k,f)=>t(k,f||k));
                const _seenText=listSeenText(task,myId,t as never);   // «열어봄»(docs/TASK_REVIEW_SEEN_DESIGN.md) — 표는 알약 아래, 폰은 꼬리
                const prog=task.progress_percent||0;
                const _due=task.due_date?task.due_date.slice(0,10):'';
                const dColor=(!_due||task.status==='completed'||task.status==='canceled')?'default':(_due<todayStr?'overdue':(_due===todayStr?'today':'default'));
                const isDelayed=task.due_date&&task.due_date.slice(0,10)<today&&task.status!=='completed'&&task.status!=='canceled';

                return(
                  <Fragment key={task.id}>
                  {isPhone?(()=>{
                    // 폰 — 팝아웃 행 모양(components/QTask/PhoneTaskRow). 판정·동작은 표 행과 같은 함수를 쓴다:
                    //   체크 노출 quickActionFor · 완료 toggleComplete(해제 = 진행 중 + 진행률 0) · 보류 막기 completeBlocked · 재클릭 토글.
                    const qa=quickActionFor(task.status,(task.reviewers||[]).length,task.assignee_id===myId,rowAckPending(task,myId));
                    const dueStr=(task.due_date||'').slice(0,10);
                    const lateDays=isDelayed&&dueStr?Math.floor((new Date(todayStr).getTime()-new Date(dueStr).getTime())/86400000):0;
                    const relation=scope==='workspace'
                      ? (task.assignee?.name?<NameChip $type="observer"><PersonName userId={task.assignee_id} name={displayName(task.assignee, i18nClient.language)} />{collaboratorIdsOf(task).length>0?` +${collaboratorIdsOf(task).length}`:''}</NameChip>:null)
                      : isCollabOnlyFor(task,myId) ? <NameChip $type="observer" data-testid="task-row-collab-chip">{t('collab.chip','함께')}</NameChip>
                      : (task.assignee_id===myId&&(task.source==='internal_request'||task.source==='qtalk_extract')&&task.requester?.name)
                        ? <NameChip $type="from" title={t('chip.fromRequester','Requester') as string}><PersonName userId={(task.requester?.id||task.request_by_user_id)} name={displayName(task.requester, i18nClient.language)} /></NameChip>
                        : ((task.request_by_user_id===myId||task.created_by===myId)&&task.assignee?.name&&task.assignee_id!==myId)
                          ? <NameChip $type="to" title={t('chip.toAssignee','My requestee') as string}><PersonName userId={task.assignee_id} name={displayName(task.assignee, i18nClient.language)} /></NameChip>
                          : isReviewingOthersTask(task,myId)
                            ? <NameChip $type="review" data-testid="task-row-reviewer-chip" title={displayName(task.assignee, i18nClient.language) || undefined}>{t('roleBadge.reviewer','컨펌자')}</NameChip>
                            : null;
                    return(
                      <PhoneTaskRow
                        taskId={task.id} title={task.title}
                        statusCode={_dispStatus} statusPlain={String(_statusLabel)+(_seenText?` · ${_seenText}`:'')}
                        statusLabel={<LiveStatusText live={focus.liveFor(task)}>{_statusLabel}{_seenText?` · ${_seenText}`:''}</LiveStatusText>}
                        color={sc} compact={phoneDensity.compact} qa={qa}
                        completeBlocked={completeBlocked(task.status)}
                        completeBlockedHint={t('hold.completeBlocked','보류 해제 후 완료 처리할 수 있어요') as string}
                        done={task.status==='completed'||task.status==='canceled'}
                        selected={detailTaskId===task.id} delayed={!!isDelayed}
                        unread={!!task.has_unread}
                        unreadHint={t('list.hasUnread', { defaultValue: '새 활동(댓글·변경) — 열면 사라집니다' }) as string}
                        prioNum={displayPriorityMap.get(task.id)||null}
                        priorityLevel={task.priority_level}
                        projectName={task.Project?.name||null}
                        dueText={_due?t('popout.due','마감 {{date}}',{date:fmtDueShort(_due)}) as string:null}
                        overdueText={isDelayed?(lateDays>=1?t('status.delayedDays',{d:lateDays}):t('status.delayed','Delayed')) as string:null}
                        tags={tagFilter != null ? (task.tags || []).filter(tg => tg.id !== tagFilter) : task.tags}
                        baton={task}
                        cue={cueAgentOn ? <CueTaskChip taskId={task.id} variant="line" /> : undefined}
                        extra={<>
                          <SecurityLevelBadge level={task.security_level || undefined} />
                          {relation}
                          {scope==='mine' && (tab==='week'||tab==='today') && isCarried(task) && <CarriedBadge>{t('list.carried','이월')}</CarriedBadge>}
                          {task.recurrence_rule && (
                            <RecurChip $iconOnly title={formatRRuleLabel(task.recurrence_rule, task.due_date, t, { short: false })}>
                              <RecurIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
                                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                              </RecurIcon>
                            </RecurChip>
                          )}
                        </>}
                        trailing={showFocusCol?<TaskRowFocusButton focus={focus} task={task} />:null}
                        onAction={(a)=>{ if(a==='ack')void ackRequest(task); else toggleComplete(task); }}
                        onSubmit={()=>requestSubmit(task.id,task.title,task.status)}
                        busy={ackBusyId===task.id}
                        onOpen={()=>{ if(detailTaskId===task.id){closeDetail();return;} openDetail(task.id); }}
                      />
                    );
                  })():(
                  <TRow data-task-row data-qtask-row={task.id} data-row-id={task.id} $done={task.status==='completed'} $delayed={!!isDelayed} $selected={detailTaskId===task.id}
                    onClick={(e)=>{
                      // 빈 공간 클릭 → 상세 드로어 오픈. 인터랙티브 요소는 제외 (그 요소가 자체 핸들러 실행)
                      const tgt=e.target as HTMLElement;
                      if(tgt.closest('button,a,input,select,textarea,[role="button"],[data-dropdown]'))return;
                      // 재클릭 토글 (CLAUDE.md UI 규칙) — 행 끝 화살표가 하던 일을 여기서 이어받는다.
                      if(detailTaskId===task.id){closeDetail();return;}
                      openDetail(task.id);
                    }}
                    style={{cursor:'pointer'}}>

                    {(()=>{
                      // 시간 컬럼 — task당 1쌍 (담당자 시간). 모든 사용자가 같은 값을 본다.
                      // 편집은 담당자 본인만 가능. 다른 역할은 read-only (참고용).
                      const e = Number(task.estimated_hours)||0;
                      const a = Number(task.actual_hours)||0;
                      const editable = task.assignee_id===myId;
                      // 열 순서·폭은 qtColumns(useTableColumns) 한 곳에서 — 칸 내용만 여기에 둔다.
                      const cells:Record<QtColKey,React.ReactNode>={
                      // 폰에서는 번호가 붙은 행만 칸을 둔다 — 빈 점 원이 행마다 30px 를 먹었다(번호 매기기는 데스크탑·팝아웃).
                      prio:(isCollabOnlyFor(task,myId)?null:<>
                        <PrioNum $active={!!task.priority_order} $disabled={task.status==='completed'||task.status==='canceled'}
                          disabled={prioBusy}
                          onClick={e=>{e.stopPropagation();if(task.status!=='completed'&&task.status!=='canceled')togglePriority(task.id);}}>
                          {displayPriorityMap.get(task.id)||<PrioEmpty />}
                        </PrioNum>
                      </>),
                    /* ★ 2026-09-08 (Irene: "프로젝트 영역에 조금만 가로 열을 줄여줘 아주 조금.
                        그리고 업무 항목이 업무명 위에 나와야 하는데 왜 이상한 위치에 있어?")
                        헤더는 64px 인데 행은 80px 이었다 — 16px 차이가 뒤 열을 전부 밀어서
                        '업무' 헤더가 업무명 위에 안 왔다(실측 1440px: 헤더 340 / 업무명 356).
                        좁은 쪽(헤더)에 맞춘다 — 줄이는 것과 줄 맞추는 것이 같은 수정이다. */
                      project:(<>
                      <ProjLabel>{task.Project?.name ? <HighlightText text={task.Project.name} query={search} /> : '-'}</ProjLabel>
                      </>),
                      title:(<>
                      {/* 폰에서는 접는다 — 복사·삭제는 상세에서, 아래에 추가는 [+ 업무 추가] 로 */}
                      <DesktopOnly>
                      <TaskRowActionMenu
                        onCueDelegate={cueAgentOn && task.assignee_id===myId ? () => setCueDelegateId(task.id) : undefined}
                        onAddBelow={() => { setNewBelowTitle(''); setAddingBelowId(task.id); }}
                        onCopy={async () => {
                          const r = await apiFetch(`/api/tasks/${task.id}/copy`, { method: 'POST' });
                          if (!r.ok) { const j = await r.json().catch(() => ({})); return { ok: false, message: j?.message }; }  // 실패 표면화(onDelete 패턴)
                          // 원본 바로 아래에 — 응답으로 바로 넣고(소켓 task:new 는 중복이면 무시) 자리를 기억한다
                          const copy = await copiedTask<TaskRow>(r);
                          if (copy) {
                            setAllTasks(prev => prev.some(x => x.id === copy.id) ? prev : [copy, ...prev]);
                            setCopyAnchors(prev => new Map(prev).set(copy.id, task.id));
                          }
                          return { ok: true };
                        }}
                        series={isSeriesTask(task)}
                        onDelete={async (scope) => {
                          const res = await deleteTaskRequest(bizId, task.id, t, scope);
                          // 성공: 즉시 제거(optimistic) — 같이 지운 뒤 회차는 socket task:deleted 가 보정
                          if (res.ok) setAllTasks(prev => prev.filter(x => x.id !== task.id));
                          return res;
                        }}
                      />
                      </DesktopOnly>
                      {/* ★ 행 onClick(상세 열기)과 겹쳐 체크가 먹지 않았다 — 클릭을 여기서 끊는다.
                          (mousedown 까지 끊어야 행의 드래그/선택 처리에 삼켜지지 않는다) */}
                      {/* ★ 2026-08-24 (Irene) — "확인요청·컨펌·요청받은 업무는 리스트에서 완료 체크박스가
                          없어야 하는 거 아니야? 내가 마음대로 완료하면 안 되잖아."
                          팝아웃은 이미 quickActionFor 로 판정하고 있었는데 메인 리스트만 전부 체크박스를
                          내주고 있었다. **같은 순수 함수를 공유**한다 — 규칙이 두 벌이면 반드시 갈린다.
                            · 담당자가 아니면        → 체크박스 없음 (컨펌은 상세에서)
                            · reviewer 가 있고 완료  → 잠긴 ☑ (컨펌으로 완료된 건은 여기서 못 되돌린다)
                            · reviewing / 제출 대기  → 체크박스 없음 (재제출은 승인을 리셋한다)
                          자리는 항상 차지한다 — 안 그리면 제목 좌측선이 행마다 어긋난다. */}
                      {(()=>{
                        const qa=quickActionFor(task.status,(task.reviewers||[]).length,task.assignee_id===myId,rowAckPending(task,myId));
                        if(qa==='ack'){
                          return (
                            <TableAckBtn type="button" data-testid="task-row-ack" disabled={ackBusyId===task.id}
                              aria-label={t('rowAck.label','요청 확인 — 눌러서 확인했다고 알리기') as string}
                              title={t('rowAck.label','요청 확인 — 눌러서 확인했다고 알리기') as string}
                              onClick={e=>{ e.stopPropagation(); void ackRequest(task); }}
                              onMouseDown={e=>e.stopPropagation()}><AckIcon /></TableAckBtn>
                          );
                        }
                        if(qa==='submit'){
                          return (
                            <TableSubmitBtn type="button" data-testid="task-popout-submit-review"
                              aria-label={t('rowSubmit.iconLabel','다 했어요 — 누르면 바로 확인 요청이 갑니다') as string}
                              title={t('rowSubmit.iconLabel','다 했어요 — 누르면 바로 확인 요청이 갑니다') as string}
                              onClick={e=>{ e.stopPropagation(); requestSubmit(task.id,task.title,task.status); }}
                              onMouseDown={e=>e.stopPropagation()}><RowSendIcon /></TableSubmitBtn>
                          );
                        }
                        if(qa==='complete'||qa==='uncheck'){
                          return (
                            <TaskCheck type="checkbox" checked={task.status==='completed'}
                              disabled={completeBlocked(task.status)}
                              data-testid="task-row-check"
                              title={completeBlocked(task.status)?t('hold.completeBlocked','보류 해제 후 완료 처리할 수 있어요') as string:undefined}
                              onClick={e=>e.stopPropagation()}
                              onMouseDown={e=>e.stopPropagation()}
                              onChange={()=>toggleComplete(task)} />
                          );
                        }
                        if(qa==='checked_locked'){
                          return (
                            <TaskCheck type="checkbox" checked readOnly disabled
                              data-testid="task-row-check-locked"
                              title={t('list.checkLocked',{defaultValue:'컨펌으로 완료됨 — 되돌리기는 상세에서'}) as string}
                              onClick={e=>e.stopPropagation()}
                              onMouseDown={e=>e.stopPropagation()} />
                          );
                        }
                        return <CheckSpacer aria-hidden="true" />;
                      })()}
                      {(<>
                        {task.has_unread
                          ? <UnreadDot title={t('list.hasUnread', { defaultValue: '새 활동(댓글·변경) — 열면 사라집니다' }) as string} />
                          : <UnreadDotSpacer aria-hidden="true" />}
                        {/* ★ 2026-09-07 (Irene: "Q task 리스트 모든 디바이스 모든 곳에서 제목 편집기능
                            없애고 클릭하면 다 업무상세 나오게 해줘.") — 제목 클릭은 **상세를 연다.**
                            같은 자리에서 어떤 때는 편집칸이 열리고 어떤 때는 상세가 열리면 무엇을 누른
                            것인지 알 수 없다. 제목 수정은 상세 한 곳에서 한다(그쪽이 권한 판정도 한다).
                            여기서 stopPropagation 을 하지 않는다 — 행의 onClick(openDetail)이 처리한다. */}
                        {/* 잘린 제목은 올려 두면 전체가 보인다(TitleHoverTip — title 을 같이 달지 않는다 · Irene 2026-10-27 «제목이 잘려보이는게 제일 속터져»). */}
                        <TaskTitle $done={task.status==='completed'} data-full-title={task.title} data-testid="task-row-title">
                          <HighlightText text={task.title} query={search} />
                        </TaskTitle>
                        {/* 이어지는 업무 칩 — 누르면 행과 같이 상세가 열린다(흐름 줄이 맨 위에 있다) */}
                        <BatonChip task={task} />
                        {cueAgentOn && <CueTaskChip taskId={task.id} />}
                        {/* 폰은 이 표 행을 그리지 않는다 — 아래 PhoneTaskRow(팝아웃 행 모양)가 맡는다. */}
                        {/* #353 ⑤ 중요도 — 높음·긴급만 그린다. 보통까지 그리면 배경 소음이 된다. */}
                        <ImportanceChip level={task.priority_level} />
                        <SecurityLevelBadge level={task.security_level || undefined} />
                        {/* #250 "리스트에도 태그들 볼 수 있게 하기로 하지 않았어?" — 메인은 3칩 + `+k`.
                            백엔드가 이름 사전순으로 실어 보내므로 여기서 다시 정렬하지 않는다.
                            #290 — 태그로 걸러 보는 중이면 그 태그는 모든 행이 반드시 갖고 있다(필터 술어가 보장).
                            전 행에 같은 칩이 반복되는 건 정보가 아니라 노이즈 — 그 태그만 빼고 나머지는 남긴다. */}
                        {/* Irene 2026-08-23 — "리스트에서도 태그는 추가되어야 하지 않을까?"
                            여태 리스트의 태그는 읽기 전용 칩이라 하나 붙이려면 업무를 열어야 했다.
                            권한 집합은 백엔드 PUT /:id/tags 의 canEdit(담당자·작성자·owner·admin)과 같다
                            — canEditDatesFor 가 이미 그 집합이라 판정을 두 벌로 만들지 않는다.
                            ★ shownTags 는 필터 중인 태그를 뺀 **표시용**, allTags 가 저장 기준이다. */}
                        {/* ★ 2026-08-24 (Irene) — 칩만 여기. 붙이기 + 는 행 끝 > 화살표 **바로 앞**으로 뺀다.
                            칩 바로 뒤에 두면 칩 개수에 따라 + 의 가로 위치가 행마다 달라져 정신없다. */}
                        <RowTags
                          only="chips"
                          taskId={task.id} bizId={bizId} max={3}
                          shownTags={tagFilter != null ? (task.tags || []).filter(tg => tg.id !== tagFilter) : task.tags}
                          allTags={task.tags}
                          editable={!isClient && canEditDatesFor(task)}
                          dict={tagDict}
                          onManage={()=>setTagManageOpen(true)}
                          onSaved={(tags)=>setAllTasks(prev=>prev.map(x=>x.id===task.id?{...x,tags}:x))}
                          onDictAdd={(tag)=>setTagDict(prev=>prev.some(g=>g.id===tag.id)
                            ? prev
                            : [...prev,{id:tag.id,name:tag.name,color:tag.color??null}])}
                        />
                        {/* WORK_FLOW §6 — 이월 배지: 지난 주에서 넘어온 활성 업무. 과거 이력이 살아있음을 인지시킴. */}
                        {scope==='mine' && (tab==='week'||tab==='today') && isCarried(task) && (
                          <CarriedBadge title={t('list.carriedHint', { h: formatHours(task.actual_hours), defaultValue: '지난주에 시작한 업무예요. 이미 {{h}}h 투입 — 열면 이력·대화·메모 전부 볼 수 있어요.' }) as string}>
                            {t('list.carried','이월')}
                          </CarriedBadge>
                        )}
                        {task.recurrence_rule && (
                          /* Irene 2026-08-24 — 리스트에서는 **아이콘만**. "평일 매일"·"매주 월·수·금" 같은
                             문구가 제목 줄을 밀어 반복 표시가 통째로 아래 줄로 떨어졌다. 규칙 전문은
                             hover(title)와 업무 상세에서 본다. */
                          <RecurChip $iconOnly title={formatRRuleLabel(task.recurrence_rule, task.due_date, t, { short: false })}>
                            <RecurIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="23 4 23 10 17 10"/>
                              <polyline points="1 20 1 14 7 14"/>
                              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                            </RecurIcon>
                          </RecurChip>
                        )}
                        {(() => {
                          // workspace 뷰는 담당자 컬럼이 별도로 있어 chip 중복 → 표시 안 함.
                          // mine 뷰만 본인 관계 표시 (요청자/내가 의뢰한 담당자 등)
                          if(scope==='workspace') return null;
                          // 함께 하는 사람으로 든 업무 — «함께» (대표 담당 이름은 툴팁)
                          if(isCollabOnlyFor(task,myId)) return <NameChip $type="observer" data-testid="task-row-collab-chip" title={displayName(task.assignee, i18nClient.language) || undefined}>{t('collab.chip','함께')}</NameChip>;
                          // 내가 받은 요청 → 요청자 (로즈)
                          if(task.assignee_id===myId&&(task.source==='internal_request'||task.source==='qtalk_extract')&&task.requester?.name){
                            return <NameChip $type="from" title={t('chip.fromRequester','Requester') as string}><PersonName userId={(task.requester?.id||task.request_by_user_id)} name={displayName(task.requester, i18nClient.language)} /></NameChip>;
                          }
                          // 내가 보낸 요청 → 담당자 (티일)
                          if((task.request_by_user_id===myId||task.created_by===myId)&&task.assignee?.name&&task.assignee_id!==myId){
                            return <NameChip $type="to" title={t('chip.toAssignee','My requestee') as string}><PersonName userId={task.assignee_id} name={displayName(task.assignee, i18nClient.language)} /></NameChip>;
                          }
                          // 남이 담당, 나는 컨펌자 → «컨펌자» (담당자 이름은 툴팁) — 칩이 없으면 왜 내 목록에 있는지 모른다
                          if(isReviewingOthersTask(task,myId)) return <NameChip $type="review" data-testid="task-row-reviewer-chip" title={displayName(task.assignee, i18nClient.language) || undefined}>{t('roleBadge.reviewer','컨펌자')}</NameChip>;
                          return null;
                        })()}
                        {isDelayed&&(()=>{
                          const dueStr=(task.due_date||'').slice(0,10);
                          const days=dueStr?Math.floor((new Date(todayStr).getTime()-new Date(dueStr).getTime())/86400000):0;
                          const severe=days>=7;
                          const label=days>=1?t('status.delayedDays',{d:days}):t('status.delayed','Delayed');
                          // 운영 #279 — 마감 변경 권한이 없으면 지연 뱃지는 표시만 하고 칩을 열지 않는다.
                          //   (열어봐야 저장이 403 이라 "저장 실패" 만 보게 된다)
                          const dueEditable=canEditDatesFor(task);
                          return(
                            <DelayBadgeWrap>
                              <DelayBadge $severe={severe}
                                onClick={e=>{e.stopPropagation();if(!dueEditable)return;setDelayChipsForId(prev=>prev===task.id?null:task.id);}}
                                title={(dueEditable?t('status.delayedHint','클릭하여 마감 변경'):t('list.datesReadOnly','기간은 요청자·담당자·관리자만 변경할 수 있어요')) as string}>
                                {label}
                              </DelayBadge>
                              {dueEditable&&delayChipsForId===task.id&&(
                                <FloatingMenu onDismiss={()=>setDelayChipsForId(null)}><DelayChipPopover onClick={e=>e.stopPropagation()}>
                                  <DelayChip onClick={e=>{e.stopPropagation();extendDue(task.id,1);}}>{t('status.delayQuick.addDay','+1일')}</DelayChip>
                                  <DelayChip onClick={e=>{e.stopPropagation();extendDue(task.id,7);}}>{t('status.delayQuick.addWeek','+1주')}</DelayChip>
                                  <DelayChip onClick={e=>{e.stopPropagation();extendDue(task.id,0);}}>{t('status.delayQuick.today','오늘')}</DelayChip>
                                </DelayChipPopover></FloatingMenu>
                              )}
                            </DelayBadgeWrap>
                          );
                        })()}
                        {/* 태그 붙이기 — 항상 > 화살표 바로 앞 고정 자리 (위 only="chips" 주석 참조). 폰은 상세에서 붙인다. */}
                        <DesktopOnly>
                        <RowTags
                          only="menu"
                          taskId={task.id} bizId={bizId} max={3}
                          shownTags={task.tags}
                          allTags={task.tags}
                          editable={!isClient && canEditDatesFor(task)}
                          dict={tagDict}
                          onManage={()=>setTagManageOpen(true)}
                          onSaved={(tags)=>setAllTasks(prev=>prev.map(x=>x.id===task.id?{...x,tags}:x))}
                          onDictAdd={(tag)=>setTagDict(prev=>prev.some(g=>g.id===tag.id)
                            ? prev
                            : [...prev,{id:tag.id,name:tag.name,color:tag.color??null}])}
                        />
                        </DesktopOnly>
                      </>)}
                      </>),
                    /* ★ 상세 열기 `>` — **자기 칸**을 갖는다 (Irene 2026-08-31
                        "가로 사이즈가 짧으면 이 화살표가 잘려. 마지막까지 잘리면 안되는 버튼 아니야?").
                        여태 업무명 셀(flex:1 1 0 · overflow:hidden) **안**에 있어서, 제목·뱃지가
                        셀 폭을 넘기면 맨 끝의 이 버튼부터 잘려 나갔다 — 상세를 여는 유일한 버튼인데
                        가로 스크롤로도 닿지 못했다(실측: 리스트 폭이 좁아지면 31px 밖으로 나감).
                        고정폭 칸으로 빼면 업무명 셀이 대신 줄어들어 버튼은 항상 남는다. */
                    /* ★ 2026-09-07 (Irene: "리스트에 > 이거 없어도 돼") — 행 끝 화살표를 없앴다.
                        행 전체가 이미 상세를 여는 버튼이고(위 TRow onClick), 제목 클릭도 같은 일을 한다.
                        같은 일을 하는 세 번째 표적은 자리만 먹는다. 재클릭 토글(열린 행을 다시 눌러 닫기)은
                        행 onClick 이 이어받는다. */
                      assignee:(<>
                        {/* D1 후속 — 담당자 소속(부서·팀)은 hover tooltip 으로 (행 밀집 노이즈 0) */}
                        <AssigneeBox onClick={e=>e.stopPropagation()} title={(()=>{const am=members.find(m=>m.user_id===task.assignee_id);return am?identityText({type:'member',department:am.department,team:am.team},i18nClient.language)||undefined:undefined;})()}>
                          <PlanQSelect size="sm" variant="cell" isClearable
                            placeholder={t('list.assigneePh','담당자') as string}
                            value={task.assignee_id==null ? null : {
                              value: String(task.assignee_id),
                              label: displayName(task.assignee, i18nClient.language) || (members.find(m=>m.user_id===task.assignee_id)?.name || '-'),
                            }}
                            onChange={(v)=>{
                              const uid = (v as {value?:string})?.value ? Number((v as {value:string}).value) : null;
                              const m = members.find(mm=>mm.user_id===uid);
                              // 낙관적 업데이트 — 실패 시 이전 담당자로 원복
                              const prevAssigneeId = task.assignee_id;
                              const prevAssignee = task.assignee;
                              setAllTasks(prev => prev.map(tt => tt.id===task.id
                                ? { ...tt, assignee_id: uid, assignee: uid != null ? { id: uid, name: m?.name || tt.assignee?.name || '-' } : null }
                                : tt));
                              {
                                const revert = () => setAllTasks(prev => prev.map(tt => tt.id===task.id
                                  ? { ...tt, assignee_id: prevAssigneeId, assignee: prevAssignee }
                                  : tt));
                                // #403 — 담당자는 반복 시리즈가 공유하는 값이다. 목록에서 바꿀 때도
                                //   업무 상세와 **같은 물음**을 거친다(적용 범위를 안 물으면 그 회차에만 저장된다).
                                if (needsSeriesScope(task, { assignee_id: uid })) {
                                  revert();   // 범위를 고른 뒤에 적용한다 — 미리 칠해두면 취소가 거짓 저장으로 남는다
                                  setSeriesAsk({ taskId: task.id, patch: { assignee_id: uid } });
                                } else {
                                  // apiFetch 는 non-2xx 에 throw 안 함 — .catch 만 두면 403(권한)에 revert 가 안 터진다(거짓 성공).
                                  apiFetch(`/api/tasks/by-business/${bizId}/${task.id}`, {
                                    method: 'PUT', headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ assignee_id: uid }),
                                  }).then(r => { if (!r.ok) { revert(); reportSaveFail(t('col.assignee', '담당자') as string, r.status); } })
                                    .catch(() => { revert(); reportSaveFail(t('col.assignee', '담당자') as string); });
                                }
                              }
                            }}
                            options={members.map(m=>({value:String(m.user_id),label:m.name+(m.user_id===myId?t('detail.meSuffix',' (나)'):'')}))} />
                          {(()=>{const ids=collaboratorIdsOf(task);if(!ids.length)return null;  /* 함께 하는 사람 «+N» — 이름은 툴팁(칸이 좁으면 먼저 잘린다) */
                            return <CollabMore data-testid="task-row-collab-more" title={ids.map(id=>members.find(m=>m.user_id===id)?.name||`user ${id}`).join(', ')}>+{ids.length}</CollabMore>;})()}
                        </AssigneeBox>
                      </>),
                      status:(<>
                      {showFocusCol&&<TaskRowFocusButton focus={focus} task={task} />}
                      <StatusPillSlot>
                      {/* 함께로만 든 업무는 상태가 대표 담당 몫 — 눌리지 않는다(설계 2.3, 403 받는 드롭다운을 열지 않는다) */}
                      <StatusPill $bg={sc.bg} $fg={sc.fg} $clickable={!isCollabOnlyFor(task,myId)} data-testid="task-row-status"
                        onClick={e=>{e.stopPropagation();if(isCollabOnlyFor(task,myId))return;setStatusDropdownId(statusDropdownId===task.id?null:task.id);}}
                        title={task.status==='on_hold'&&task.hold_reason ? task.hold_reason : isCollabOnlyFor(task,myId) ? t('collab.statusByLead','상태는 대표 담당이 바꿔요') : t('list.statusHint','클릭하면 단계 선택')}
                        aria-haspopup={isCollabOnlyFor(task,myId)?undefined:'listbox'} aria-expanded={statusDropdownId===task.id}
                      >{focus.liveFor(task)?<LiveStatusText live>{_statusLabel}</LiveStatusText>:<><StatusGlyph code={task.status} /> {_statusLabel}</>}</StatusPill>
                      {_seenText&&<SeenUnder data-testid="task-row-seen">{_seenText}</SeenUnder>}
                      {cueAgentOn&&<CueTaskChip taskId={task.id} variant="line" />}
                      {statusDropdownId===task.id&&(
                        <FloatingMenu align="center" onDismiss={()=>setStatusDropdownId(null)}><StatusDropdown data-dropdown="status">
                          {statusOptionsFor(task).map(s=>{const c=STATUS_COLOR[s as StatusCode]||STATUS_COLOR.not_started;return(
                            <StatusOption key={s} $bg={c.bg} $fg={c.fg} $active={task.status===s}
                              onClick={e=>{e.stopPropagation();changeStatus(task.id,s);setStatusDropdownId(null);}}
                            >{optionLabel(task,s,_role)}</StatusOption>
                          );})}
                        </StatusDropdown></FloatingMenu>
                      )}
                      </StatusPillSlot>
                      </>),
                      est:(<>
                          <EstWrap $flash={!!aiEstFlash[task.id]}>
                            <NumInput key={`e${task.id}-${e}`}
                              type="number" step="0.5" min="0"
                              $ai={task.latest_estimation_source==='ai' && e>0}
                              defaultValue={e?formatHours(e):''} placeholder="-"
                              disabled={!editable}
                              title={
                                task.latest_estimation_source==='ai' && e>0
                                  ? (t('list.aiEstimateHint', { defaultValue: 'AI 자동 예측 — 직접 입력하면 확정됩니다' }) as string)
                                  : (editable ? undefined : (t('list.notMyHours','담당자만 수정 가능 (참고용)') as string))
                              }
                              onClick={ev=>ev.stopPropagation()}
                              onBlur={ev=>{const v=Number(ev.target.value);if(!isNaN(v)&&editable&&!sameHours(ev.target.value,ev.target.defaultValue)){saveField(task.id,'estimated_hours',v);(ev.target as HTMLInputElement).value=formatHours(v);}}}
                              onKeyDown={ev=>{if(isEnterAction(ev))(ev.target as HTMLInputElement).blur();}} />
                            {task.latest_estimation_source==='ai' && e>0 && (
                              <AiInlineBadge title={t('list.aiEstimateHint', { defaultValue: 'AI 자동 예측' }) as string} aria-hidden="true">
                                <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z"/></svg>
                              </AiInlineBadge>
                            )}
                            {editable && e===0 && (
                              <AiSparkBtn type="button" disabled={!!aiEstLoading[task.id]}
                                onClick={ev=>{ev.stopPropagation();requestAiEstimate(task.id);}}
                                title={t('list.aiEstimate','AI 예측시간 추천') as string}
                                aria-label={t('list.aiEstimate','AI 예측시간 추천') as string}>
                                {aiEstLoading[task.id]
                                  ? <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><circle cx="12" cy="12" r="9" strokeDasharray="40 16"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/></circle></svg>
                                  : <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z"/></svg>}
                              </AiSparkBtn>
                            )}
                          </EstWrap>
                      </>),
                      act:(<>
                          <ActWrap>
                            <NumInput key={`a${task.id}-${a}-${task.actual_source||'auto'}`}
                              type="number" step="0.5" min="0"
                              $ai={(task.actual_source ?? 'auto') === 'auto' && a > 0}
                              defaultValue={a?formatHours(a):''} placeholder="-"
                              disabled={!editable}
                              title={
                                (task.actual_source ?? 'auto') === 'auto' && a > 0
                                  ? (t('list.actHint', { defaultValue: '진행 시작·완료 시 자동 누적 — 값을 바꿔 입력하면 확정됩니다' }) as string)
                                  : (editable?undefined:t('list.notMyHours','담당자만 수정 가능 (참고용)') as string)
                              }
                              onClick={ev=>ev.stopPropagation()}
                              onBlur={ev=>{const v=Number(ev.target.value);if(!isNaN(v)&&editable&&!sameHours(ev.target.value,ev.target.defaultValue)){saveField(task.id,'actual_hours',v);(ev.target as HTMLInputElement).value=formatHours(v);}}}
                              onKeyDown={ev=>{if(isEnterAction(ev))(ev.target as HTMLInputElement).blur();}} />
                            {task.status==='in_progress' && (
                              <InProgressDotMini role="img"
                                title={t('list.inProgressDot', { defaultValue: '진행 중 — 지금 이 업무의 시간이 쌓이고 있어요' }) as string}
                                aria-label={t('list.inProgressDot', { defaultValue: '진행 중 — 지금 이 업무의 시간이 쌓이고 있어요' }) as string} />
                            )}
                          </ActWrap>
                      </>),
                      progress:(<>
                      {(() => {
                        const progEditable = task.assignee_id===myId;
                        return (
                          <SliderWrap $disabled={!progEditable}>
                            <SliderTrack><SliderFill $w={prog} $color={sliderColor(task.status)} /></SliderTrack>
                            <SliderRange type="range" min="0" max="100" step="5" value={prog}
                              disabled={!progEditable}
                              title={progEditable?undefined:t('list.notMyProgress','담당자만 수정 가능 (참고용)') as string}
                              onClick={e=>e.stopPropagation()}
                              onChange={e=>{ if(!progEditable) return; setAllTasks(prev=>prev.map(x=>x.id===task.id?{...x,progress_percent:Number(e.target.value)}:x)); }}
                              onMouseUp={e=>{ if(progEditable) saveField(task.id,'progress_percent',Number((e.target as HTMLInputElement).value)); }}
                              onTouchEnd={e=>{ if(progEditable) saveField(task.id,'progress_percent',Number((e.target as HTMLInputElement).value)); }} />
                            <SliderPct>{prog}%</SliderPct>
                          </SliderWrap>
                        );
                      })()}
                      </>),
                      dates:(<>
                      <DateRangeCell start={task.start_date} due={task.due_date}
                        dueColor={dColor}
                        readOnly={!canEditDatesFor(task)}
                        readOnlyHint={t('list.datesReadOnly','기간은 요청자·담당자·관리자만 변경할 수 있어요') as string}
                        onSave={(s,d)=>{ saveTaskFields(task.id,{start_date:s,due_date:d}); }} />
                      </>),
                      };
                      return qtColumns.columns.map(c=>(c.key==='prio'&&qtColumns.phone&&!displayPriorityMap.get(task.id))?null:(
                        <TCell key={c.key} $flex={!!c.flex} $center={QT_CENTER.has(c.key)} $start={c.key==='status'&&showFocusCol} data-col={c.key} data-compact={c.compact?'1':undefined}
                          style={{...cellStyle(c,{phone:qtColumns.phone,titleMinW}),...QT_CELL_STYLE[c.key]}}>{cells[c.key]}</TCell>
                      ));
                    })()}
                  </TRow>
                  )}
                  {addingBelowId === task.id && (
                    <QTaskInlineAddRow>
                      <QTaskInlineSpacer />
                      <QTaskInlineInput
                        autoFocus value={newBelowTitle}
                        placeholder={t('list.inlineAddPh', '업무명 입력 (Enter 저장 / Esc 취소)') as string}
                        onChange={e => setNewBelowTitle(e.target.value)}
                        onKeyDown={async e => {
                          if (isEnterAction(e) && newBelowTitle.trim() && !submittingBelow) {
                            setSubmittingBelow(true);
                            try {
                              const r = await apiFetch('/api/tasks', {
                                method: 'POST', headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  business_id: bizId,
                                  project_id: task.project_id,
                                  title: newBelowTitle.trim(),
                                  assignee_id: myId,
                                  start_date: task.start_date || null,
                                  //   기준 업무의 기간을 물려받되, 그 업무에 날짜가 없으면
                                  //   탭 기본값으로 떨어진다 — 안 그러면 오늘/이번 주 탭에서
                                  //   "아래에 추가" 한 업무가 만들자마자 목록에서 사라진다.
                                  due_date: task.due_date || tabCreateDefaults?.due_date || null,
                                  planned_week_start: task.due_date ? null : (tabCreateDefaults?.planned_week_start || null),
                                }),
                              });
                              if (!r.ok) return;  // 실패 시 입력 유지(폼 보존)
                              setAddingBelowId(null); setNewBelowTitle('');
                            } finally { setSubmittingBelow(false); }
                          }
                          if (e.key === 'Escape') { setAddingBelowId(null); setNewBelowTitle(''); }
                        }}
                        onBlur={() => { if (!newBelowTitle.trim()) setAddingBelowId(null); }}
                      />
                    </QTaskInlineAddRow>
                  )}
                  </Fragment>
                );
          })}
          {/* #206 V1 — 주간이 비었는데 보류가 있으면 "없다"가 아니라 "어디 있는지"를 말해야 한다.
              기본 빈 상태만 두면 삭제된 줄 안다. */}
          {/* ★ 실패를 빈 상태로 위장하지 않는다. 아래 빈 상태들보다 **먼저** 판정한다 —
              순서가 뒤면 "업무를 시작해 보세요" 가 먼저 걸려 오류가 영영 안 보인다. */}
          {(hasMoreRows||listPartial)&&!loadError&&(
            <MoreRowsNotice ref={rowSentinelRef} data-testid="qtask-more-rows" aria-live="polite">
              {listPartial?t('list.loadingRest','나머지 업무를 불러오는 중…'):t('list.moreRows','이어서 보여 주는 중…')}
            </MoreRowsNotice>
          )}
          {listCapped&&!loadError&&(
            <CapNotice data-testid="qtask-list-capped">
              {t('list.capped','업무가 많아 최근 {{n}}건만 보여요. 검색이나 필터로 좁혀 보세요.',{n:(TASK_LIST_PAGE*TASK_LIST_PAGES).toLocaleString()})}
            </CapNotice>
          )}
          {loadError&&(
            <EmptyCenterWrap>
            <EmptyState
              icon={
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
              }
              title={t('loadError.title','업무를 불러오지 못했습니다')}
              description={t('loadError.desc','잠시 후 다시 시도해 주세요. 계속 안 되면 네트워크 연결을 확인해 주세요.')}
              ctaLabel={t('loadError.retry','다시 시도') as string}
              onCta={()=>{void load();}}
            />
            </EmptyCenterWrap>
          )}
          {!loadError&&filtered.length===0&&tab==='week'&&myHoldCount>0&&(
            <EmptyCenterWrap>
            <EmptyState
              icon={
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="9" y1="4" x2="9" y2="20" /><line x1="15" y1="4" x2="15" y2="20" />
                </svg>
              }
              title={t('weekHold.emptyTitle','이번 주 활성 업무가 없어요')}
              description={t('weekHold.emptyDesc',{n:myHoldCount,defaultValue:'보류 중인 업무 {{n}}건은 전체 탭에 있어요'})}
              ctaLabel={t('weekHold.emptyCta','보류 업무 보기') as string}
              onCta={goToHeldTasks}
              ctaTestId="qtask-hold-empty-cta"
            />
            </EmptyCenterWrap>
          )}
          {/* 고객 — 오늘/이번 주가 비었으면 «요청한 업무는 요청하기 탭에» (위 초기 탭 주석과 같은 이유) */}
          {!loadError&&filtered.length===0&&isClient&&scope==='mine'&&(tab==='today'||tab==='week')&&!(tab==='week'&&myHoldCount>0)&&(
            <EmptyCenterWrap>
            <EmptyState
              icon={
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              }
              title={t('clientEmpty.title','지금 확인할 업무가 없어요')}
              description={t('clientEmpty.desc','요청한 업무의 진행 단계는 «요청하기» 탭에서 볼 수 있어요. 확인을 부탁받은 업무는 여기에 떠요.')}
              ctaLabel={t('clientEmpty.cta','요청하기 탭 보기') as string}
              onCta={()=>setTab('requested')}
              ctaTestId="qtask-client-empty-requested"
            />
            </EmptyCenterWrap>
          )}
          {!loadError&&filtered.length===0&&!(tab==='week'&&myHoldCount>0)&&!(isClient&&scope==='mine'&&(tab==='today'||tab==='week'))&&(
            <EmptyCenterWrap>
            <EmptyState
              icon={
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              }
              title={t('empty.title','업무를 시작해 보세요')}
              description={<>
                {t('empty.line1','요청을 받고, 배정하고, 결과까지')}
                <br />
                {t('empty.line2','한 화면에서 실행으로 연결됩니다.')}
              </>}
              ctaLabel={scope==='mine'&&tab==='requested'?t('add.reqBtn','요청 추가'):t('add.btn','업무 추가')}
              ctaIcon={
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              }
              onCta={()=>openAddForm(false,{assigneeId:tab==='requested'?null:myId})}
              secondaryCtaLabel={t('empty.askCue','Cue 에게 묻기')}
              onSecondaryCta={()=>askCue(t('help.cuePrefill') as string)}
            />
            </EmptyCenterWrap>
          )}
          {filtered.length>0&&!addingTask&&<BottomAddLink type="button" data-testid="task-add-below"
            onClick={()=>openAddForm(true,{assigneeId:tab==='requested'?null:myId})}>
            + {scope==='mine'&&tab==='requested'?t('add.reqBtn','요청 추가'):t('add.btn','업무 추가')}
          </BottomAddLink>}
          {/* 인라인 추가 폼 — 표 하단에서 새 행 형태 (사용자: 표 아래에서 추가).
              data-task-add-form 마커: 외부 클릭 핸들러가 폼 내부 클릭을 외부로 인식 안 하도록.  */}
          {addingTask&&addInline&&(
            // 우하단 대화 버튼(FAB)이 폼의 [추가] 를 덮지 않게 바닥 여백 — PageShell 과 같은 --pq-fab-clearance 계약.
            <InlineAddSlot><TaskCreateForm {...addFormProps} layout="inline" /></InlineAddSlot>
          )}
          </TableHScroll>
          )}
          {effViewMode==='kanban'&&(
            <KanbanBoard>
              {(function(){
                // 탭별 카드 분류 — 각 컬럼이 고유 필터·헤더 색·제목을 가짐
                type KCol = { key: string; title: string; color: {bg:string;fg:string}; match: (x: TaskRow) => boolean };
                let cols: KCol[] = [];
                if (scope === 'mine' && tab === 'week') {
                  cols = [
                    { key:'requestReceived', title:t('columnGroup.requestReceived','업무요청 받음'), color:STATUS_COLOR.task_requested,
                      match:(x)=>x.assignee_id===myId&&displayStatus(x,todayStr)==='task_requested' },
                    { key:'waiting', title:t('columnGroup.waiting','진행대기'), color:STATUS_COLOR.waiting,
                      match:(x)=>x.assignee_id===myId&&displayStatus(x,todayStr)==='waiting' },
                    { key:'in_progress', title:t('columnGroup.in_progress','진행중'), color:STATUS_COLOR.in_progress,
                      match:(x)=>x.assignee_id===myId&&displayStatus(x,todayStr)==='in_progress' },
                    { key:'external_review', title:t('columnGroup.external_review','외부컨펌중'), color:STATUS_COLOR.external_review,
                      match:(x)=>x.assignee_id===myId&&x.status==='external_review' },
                    { key:'revision', title:t('columnGroup.revision_requested','수정필요'), color:STATUS_COLOR.revision_requested,
                      match:(x)=>x.assignee_id===myId&&displayStatus(x,todayStr)==='revision_requested' },
                  ];
                } else if (scope === 'mine' && tab === 'requested') {
                  // 요청자 관점
                  cols = [
                    { key:'requestSent', title:t('columnGroup.requestSent','요청 보냄'), color:STATUS_COLOR.task_requested,
                      match:(x)=>displayStatus(x,todayStr)==='task_requested' },
                    { key:'waiting', title:t('columnGroup.waiting','진행대기'), color:STATUS_COLOR.waiting,
                      match:(x)=>displayStatus(x,todayStr)==='waiting' },
                    { key:'in_progress', title:t('columnGroup.in_progress','진행중'), color:STATUS_COLOR.in_progress,
                      match:(x)=>x.status==='in_progress' },
                    { key:'external_review', title:t('columnGroup.external_review','외부컨펌중'), color:STATUS_COLOR.external_review,
                      match:(x)=>x.status==='external_review' },
                    { key:'reviewing_obs', title:t('columnGroup.reviewing_obs','확인진행중'), color:STATUS_COLOR.reviewing,
                      match:(x)=>x.status==='reviewing' },
                    { key:'revision_self', title:t('columnGroup.revision_self','수정중'), color:STATUS_COLOR.revision_requested,
                      match:(x)=>x.status==='revision_requested' },
                    { key:'on_hold', title:t('columnGroup.on_hold','보류'), color:STATUS_COLOR.on_hold,
                      match:(x)=>x.status==='on_hold' },
                    { key:'completed', title:fullDone?t('columnGroup.completed','완료'):t('columnGroup.completedRecent','완료 · 최근 {{n}}일',{n:DONE_RECENT_DAYS}), color:STATUS_COLOR.completed,
                      match:(x)=>x.status==='completed' },
                  ];
                } else {
                  // all + workspace : 관찰자 기준
                  cols = [
                    { key:'not_started', title:t('columnGroup.not_started','미진행'), color:STATUS_COLOR.not_started,
                      match:(x)=>displayStatus(x,todayStr)==='not_started' },
                    { key:'task_requested', title:t('columnGroup.task_requested','업무요청'), color:STATUS_COLOR.task_requested,
                      match:(x)=>displayStatus(x,todayStr)==='task_requested' },
                    { key:'waiting', title:t('columnGroup.waiting','진행대기'), color:STATUS_COLOR.waiting,
                      match:(x)=>displayStatus(x,todayStr)==='waiting' },
                    { key:'in_progress', title:t('columnGroup.in_progress','진행중'), color:STATUS_COLOR.in_progress,
                      match:(x)=>x.status==='in_progress' },
                    { key:'external_review', title:t('columnGroup.external_review','외부컨펌중'), color:STATUS_COLOR.external_review,
                      match:(x)=>x.status==='external_review' },
                    { key:'reviewing_obs', title:t('columnGroup.reviewing_obs','확인진행중'), color:STATUS_COLOR.reviewing,
                      match:(x)=>x.status==='reviewing' },
                    { key:'revision_obs', title:t('columnGroup.revision_obs','수정요청'), color:STATUS_COLOR.revision_requested,
                      match:(x)=>x.status==='revision_requested' },
                    { key:'on_hold', title:t('columnGroup.on_hold','보류'), color:STATUS_COLOR.on_hold,
                      match:(x)=>x.status==='on_hold' },
                    { key:'completed', title:fullDone?t('columnGroup.completed','완료'):t('columnGroup.completedRecent','완료 · 최근 {{n}}일',{n:DONE_RECENT_DAYS}), color:STATUS_COLOR.completed,
                      match:(x)=>x.status==='completed' },
                  ];
                }
                // 빈 컬럼(업무 0개) 은 숨김 — 화면 집중도 향상
                const visibleCols=cols.filter(c=>filtered.some(c.match));
                if(visibleCols.length===0){
                  return (
                    <KanbanEmptyBoard>
                      <EmptyState
                        icon={
                          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9 11l3 3L22 4" />
                            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                          </svg>
                        }
                        title={t('empty.title','업무를 시작해 보세요')}
                        description={<>{t('empty.line1','요청을 받고, 배정하고, 결과까지')}<br />{t('empty.line2','한 화면에서 실행으로 연결됩니다.')}</>}
                        ctaLabel={scope==='mine'&&tab==='requested'?t('add.reqBtn','요청 추가'):t('add.btn','업무 추가')}
                        ctaIcon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
                        onCta={()=>openAddForm(false,{assigneeId:tab==='requested'?null:myId})}
                      />
                    </KanbanEmptyBoard>
                  );
                }
                return visibleCols.map(col=>{
                  const items=filtered.filter(col.match);
                  return (
                    <KanbanColumn key={col.key}>
                      <KanbanColHeader style={{background:col.color.bg,color:col.color.fg}}>
                        <span>{col.title}</span>
                        <KanbanCount>{items.length}</KanbanCount>
                      </KanbanColHeader>
                      <KanbanColBody>
                        {items.map(task=>{
                          const prog=task.progress_percent||0;
                          const isDelayed=task.due_date&&task.due_date.slice(0,10)<todayStr&&task.status!=='completed'&&task.status!=='canceled';
                          const myRole=primaryPerspective(getRoles(task,myId));
                          return (
                            <KanbanCard key={task.id} data-task-row data-row-id={task.id} $delayed={!!isDelayed} $done={task.status==='completed'} $selected={detailTaskId===task.id} onClick={()=>openDetail(task.id)}>
                              {isDelayed&&<KanbanDelayBadge>{t('status.delayed','Delayed')}</KanbanDelayBadge>}
                              {task.Project?.name&&<KanbanProject><HighlightText text={task.Project.name} query={search} /></KanbanProject>}
                              <KanbanTitle data-full-title={task.title} data-testid="task-kanban-title">
                                <HighlightText text={task.title} query={search} />
                                <SecurityLevelBadge level={task.security_level || undefined} />
                                {(() => {
                                  if(task.assignee_id===myId&&(task.source==='internal_request'||task.source==='qtalk_extract')&&task.requester?.name){
                                    return <NameChip $type="from"><PersonName userId={(task.requester?.id||task.request_by_user_id)} name={displayName(task.requester, i18nClient.language)} /></NameChip>;
                                  }
                                  if((task.request_by_user_id===myId||task.created_by===myId)&&task.assignee?.name&&task.assignee_id!==myId){
                                    return <NameChip $type="to"><PersonName userId={task.assignee_id} name={displayName(task.assignee, i18nClient.language)} /></NameChip>;
                                  }
                                  if(task.assignee?.name&&task.assignee_id!==myId){
                                    return <NameChip $type="observer"><PersonName userId={task.assignee_id} name={displayName(task.assignee, i18nClient.language)} /></NameChip>;
                                  }
                                  return null;
                                })()}
                              </KanbanTitle>
                              <KanbanRoleRow>
                                <KanbanRoleBadge $role={myRole}>{t(`roleBadge.${myRole}`,myRole)}</KanbanRoleBadge>
                                <KanbanStatusText><StatusGlyph code={task.status} /> {getStatusLabel(task,myRole,todayStr,(k,f)=>t(k,f||k))}</KanbanStatusText>
                              </KanbanRoleRow>
                              {/* #206 — 보류 카드는 "왜 멈췄나"가 카드에서 바로 보여야 컬럼을 훑을 때 판단이 된다 */}
                              {task.status==='on_hold'&&task.hold_reason&&(
                                <KanbanHoldReason title={task.hold_reason}>{task.hold_reason}</KanbanHoldReason>
                              )}
                              <KanbanMeta>
                                {task.due_date&&(
                                  <KanbanDue $overdue={!!isDelayed}>{task.due_date.slice(5,10).replace('-','/')}</KanbanDue>
                                )}
                              </KanbanMeta>
                              {prog>0&&(
                                <KanbanProgress><KanbanProgressFill style={{width:`${prog}%`,background:sliderColor(task.status)}}/></KanbanProgress>
                              )}
                            </KanbanCard>
                          );
                        })}
                        {items.length===0&&<KanbanEmpty>—</KanbanEmpty>}
                      </KanbanColBody>
                    </KanbanColumn>
                  );
                });
              })()}
            </KanbanBoard>
          )}

        </ListScroll>
        )}
      </Panel>

      {/* ════ RIGHT ════ */}
      {/* 우측 패널 접기/펼치기 — 공통 FloatingPanelToggle(뷰포트 변 플로팅, 전 폭 동일 디자인).
          토글은 '인사이트 컬럼(rightWidth)' 전용. 상세 드로어(TaskDetailDrawer, fixed 오버레이,
          폭 drawerWidth)가 열리면 그 위를 덮으므로 토글 숨김 — 닫기는 드로어 자체 CloseBtn 이 담당.
          (혼선 방지: 토글이 rightWidth 만 보고 떠서 drawerWidth 와 어긋나던 회귀 차단) */}
      {!isNarrow && !detailTaskId && !isClient && (
        <FloatingPanelToggle
          side="right"
          open={!rightCollapsed}
          onToggle={()=>setRightCollapsed(v=>!v)}
          offsetOpen={`${rightWidth}px`}
          ariaLabel={`${(rightCollapsed ? t('right.expand','패널 열기') : t('right.collapse','패널 접기')) as string} (⌘/)`}
        />
      )}
      {submitDialog}
      {/* TaskDetailDrawer 는 position:fixed 오버레이 — rightCollapsed 와 무관하게 detailTaskId 만 보고 렌더. */}
      {detailTaskId && bizId && (
        <TaskDetailDrawer
          taskId={detailTaskId}
          bizId={Number(bizId)}
          myId={myId}
          todayStr={todayStr}
          members={members}
          projects={projects}
          width={drawerWidth}
          onWidthChange={(w)=>{setDrawerWidth(w);try{localStorage.setItem('qtask_drawer_width',String(w));}catch{}}}
          onClose={closeDetail}
          onPatch={(patch)=>setAllTasks(prev=>prev.map(t=>t.id===patch.id?({...t,...patch} as TaskRow):t))}
          onRefresh={load}
          onDuplicated={(newId)=>{ openDetail(newId); load(); }}
        />
      )}
      <SeriesScopeDialog
        open={!!seriesAsk}
        variant="content"
        onClose={() => setSeriesAsk(null)}
        onPick={(scope: SeriesScope) => {
          const ask = seriesAsk;
          setSeriesAsk(null);
          if (!ask || !bizId) return;
          apiFetch(`/api/tasks/by-business/${bizId}/${ask.taskId}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...ask.patch, series_scope: scope }),
          }).then(r => { if (r.ok) load(); }).catch(() => { /* 실패 시 목록 그대로 — 화면은 원래 값 */ });
        }}
      />
      {/* ── 탭별 기본 패널 — 항상 렌더. 상세 드로어는 position:fixed로 덮음. ── */}
      {cueAgentOn && cueDelegateId!=null && <CueDelegateDialog taskId={cueDelegateId} onClose={()=>setCueDelegateId(null)} />}
      {isNarrow && rightOverlayOpen && <RightPanelBackdrop onClick={()=>setRightOverlayOpen(false)} />}
      {isNarrow && !detailTaskId && (
        <FloatingPanelToggle
          open={rightOverlayOpen}
          onToggle={()=>setRightOverlayOpen((x)=>!x)}
          ariaLabel={t('right.toggle','인사이트 패널 토글') as string}
        />
      )}
      {/* 고객(client)은 우측 대시보드 카드 미표시 — 업무 상세(detailTaskId)일 때만 패널 노출 */}
      {(((!isNarrow && !rightCollapsed) || (isNarrow && rightOverlayOpen)) && (!isClient || !!detailTaskId))&&(
        <RightPanel $w={rightWidth} $overlay={isNarrow}>
          {!isNarrow && !detailTaskId&&<ResizeHandle onMouseDown={startResize} />}
          <RightHeader>
            <RightTitle>
              {scope==='workspace'
                ? t('scope.workspace','전체 업무')
                : tab==='today' ? t('tab.today','오늘 나의 업무')
                : tab==='week' ? t('tab.week','이번 주 내 업무')
                : tab==='requested' ? t('tab.requested','요청하기')
                : tab==='watching' ? t('tab.watching','참조')
                : tab==='weekly-review' ? t('tab.weeklyReviewMine','나의 업무보고')
                : t('tab.all','내 전체업무')}
            </RightTitle>
          </RightHeader>
          <RightScroll>
            {(()=>{
              // 공통 인사이트 섹션 — 개인(Period/Capacity/Burndown + 진척+이슈+메모)과
              // 워크스페이스 전체 (진척+이슈+메모) 두 변형을 정의. 각 탭에서 필요한 것만 렌더.
              const projectProgressNode = projProg.size>0 ? (
                <RSection>
                  <RSTitle>{t('projects.title','Project Progress')}</RSTitle>
                  {Array.from(projProg.entries()).map(([n,p])=>{const avg=p.total>0?Math.round(p.sum/p.total):0;return(
                    <PPRow key={n}><PPName>{n}</PPName><PPTrack><PPFill $w={avg}/></PPTrack><PPPct>{avg}%</PPPct></PPRow>
                  );})}
                </RSection>
              ) : null;
              const issuesNode = issues.length>0 ? (
                <RSection><RSTitle>{t('issues.title','Issues')}</RSTitle>
                  {issues.map(i=><IssueCard key={i.id}><IBody>{i.body}</IBody><IMeta>{i.projectName&&<IProjTag>{i.projectName}</IProjTag>}{i.author?.name}</IMeta></IssueCard>)}
                </RSection>
              ) : null;
              const notesNode = notes.length>0 ? (
                <RSection><RSTitle>{t('notes.title','Notes')}</RSTitle>
                  {notes.map(n=><NoteCard key={n.id} $internal={n.visibility==='internal'}><IBody>{n.body}</IBody><IMeta>{n.projectName&&<IProjTag>{n.projectName}</IProjTag>}{n.author?.name}</IMeta></NoteCard>)}
                </RSection>
              ) : null;
              const personalInsights = <>
                <RSection>
                  <RSTitle>{t('period.title','Period')}</RSTitle>
                  <DateTrigger ref={periodAnchorRef} style={{width:'100%',padding:'8px 10px',border:'1px solid #E2E8F0',borderRadius:8,fontSize:'0.8125rem',color:'#0F172A',background:'#FAFBFC'}}
                    onClick={()=>setPeriodPickerOpen(v=>!v)}>
                    {periodFrom.replace(/-/g,'/')} ~ {periodTo.replace(/-/g,'/')}
                  </DateTrigger>
                  {periodPickerOpen&&<CalendarPicker isOpen={periodPickerOpen} startDate={periodFrom} endDate={periodTo} anchorRef={periodAnchorRef}
                    onRangeSelect={(s,e)=>{if(s)setPeriodFrom(s);if(e)setPeriodTo(e);}}
                    onClose={()=>setPeriodPickerOpen(false)} />}
                </RSection>
                <RSection>
                  <RSTitle>{t('capacity.title','가용시간')}</RSTitle>
                  {(() => {
                    // WORK_FLOW §6 — 잔여(남은 일) 기반. 활용률 = 남은 일 ÷ 가용.
                    const pct = utilizationPercent(remainingTotal, effectiveCapacity);
                    const status = utilizationStatus(pct);
                    const color = UTIL_COLOR[status];
                    // 여유(가용 − 남은 일) 행은 삭제했다 (Irene 지시, 2026-08-21).
                    //   이미 쓴 시간을 빼지 않아 "20h 일하고 남은 일 13h" 인 주에도 여유 11h 로 나왔다.
                    //   위 진척 줄이 초과를 말하는데 아래에서 여유가 있다고 해 서로 어긋났다.
                    //   오버커밋 경고는 상단 요약 칩(summary.remainCapOver)이 계속 맡는다.
                    // ★ 2026-08-24 (Irene 지시) — 카드의 큰 수 = **계획(모든 예측시간)** / 가용.
                    //   "계획된 예측시간이라고 해서 모든 예측시간이 나와야 해. 이 시간과 기준이 되는
                    //    가용시간을 맞춰야 하고 00h 초과 경고" — 초과 판정 축이 진척이 아니라 계획이다.
                    //   바는 **남은/계획** 이라 100% 에서 시작해 완료할수록 줄어든다
                    //   ("100% 계획된 시간에서 점점 완료하면서 시간이 주는 거야").
                    //   진척(계획−남은)은 아래 보조 줄에서 말한다.
                    const planTotal = loadBreakdown.plan;
                    const planOver = Math.round((planTotal - effectiveCapacity) * 10) / 10;
                    const planIsOver = effectiveCapacity > 0 && planOver > 0;
                    // ★ 2026-08-24 (Irene) — 100% = 계획(예측시간). 그 안에서 **진척이 차오르고**
                    //   남은(계획−진척)이 줄어든다. 색은 초과여도 포인트 민트 고정 —
                    //   "많이 계획할수록 빨강" 은 진척 지표의 의미를 뒤집는다. 초과는 옆 배지가 말한다.
                    const donePct = planTotal > 0
                      ? Math.max(0, Math.min(100, Math.round((loadBreakdown.done / planTotal) * 100))) : 0;
                    return (
                      <CapDashboard>
                        <CapHeadline>
                          <CapBigNum>
                            <CapTinyLabel>{t('capacity.plannedWork', '계획 (예측시간)')}</CapTinyLabel>
                            <CapUsed style={{color: '#0F766E'}}>{formatHours(planTotal)}</CapUsed>
                            <CapSep>/</CapSep>
                            <CapTotal>{formatHours(effectiveCapacity)}h</CapTotal>
                          </CapBigNum>
                          {planIsOver && (
                            <CapOverChip>
                              {t('capacity.overBy', { h: formatHours(planOver), defaultValue: '{{h}}h 초과' })}
                            </CapOverChip>
                          )}
                        </CapHeadline>
                        {/* 계획 100% 안에서 진척이 차오른다 — 빈 부분이 곧 남은 예측시간.
                            % 는 헤드라인이 아니라 **바 바로 옆**에 둔다 — 무엇의 퍼센트인지가 붙어 있어야 읽힌다
                            (Irene 2026-08-24: "%표시가 그래프에 있어야 하는데 이상한 위치에 있어서 이상해"). */}
                        <CapBarRow>
                          <CapBar><CapBarFill style={{background: '#14B8A6', width: `${donePct}%`}}/></CapBar>
                          <CapBarPct>{donePct}%</CapBarPct>
                        </CapBarRow>
                        <CapRemainingRow>
                          <CapRemainingLabel>{t('capacity.remainingEst', '남은 예측시간')}</CapRemainingLabel>
                          <CapRemainingValue style={{color: color.text}}>{formatHours(remainingTotal)}h</CapRemainingValue>
                        </CapRemainingRow>
                        {/* 진척(계획−남은)은 보조 줄. 이월 업무가 이미 쌓아 둔 분까지 포함한 누적이다. */}
                        {loadBreakdown.done > 0 && (
                          <CapDoneNote>
                            {t('capacity.doneWork', '진척 (예측시간)')} {formatHours(loadBreakdown.done)}h
                            {weekDeltaHours > 0 && (
                              <> · {t('capacity.doneThisWeek', { h: formatHours(weekDeltaHours), defaultValue: '이번 주 새로 {{h}}h' })}</>
                            )}
                          </CapDoneNote>
                        )}
                        {remainingTotal > 0 && (
                          <CapBreakdown>
                            {loadBreakdown.carried > 0 && <CapBreakItem><CapBreakDot $carried/>{t('capacity.carriedLoad', { h: formatHours(loadBreakdown.carried), defaultValue: '이월 {{h}}h' })}</CapBreakItem>}
                            <CapBreakItem><CapBreakDot/>{t('capacity.freshLoad', { h: formatHours(loadBreakdown.fresh), defaultValue: '이번 주 신규 {{h}}h' })}</CapBreakItem>
                          </CapBreakdown>
                        )}
                      </CapDashboard>
                    );
                  })()}
                  <CapSettingsRow>
                    <CapSettingsField>
                      <CapFieldLabel>{t('capacity.daily','하루')}</CapFieldLabel>
                      {/* ★ 운영(Irene 2026-08-24) — "루아는 4시간인데 8시간으로 바뀌어 버려".
                          원인: defaultValue 는 **최초 mount 때만** 반영되는 uncontrolled input 인데,
                          capacity 초기 state 가 8 이고 실제 값(4)은 /api/tasks/my-week 로 **나중에** 온다.
                          그래서 칸은 영원히 8. 같은 줄 4칸 중 key 가 있던 휴일·실작업률만 갱신됐고,
                          key 가 없던 이 둘(하루·영업일)이 정확히 신고된 칸이다 → 값 기반 key 로 재mount.
                          ★ 더 심각했던 것: onBlur 은 값을 안 바꿔도 발화한다 — 8 이 찍힌 칸을 클릭했다
                          나가기만 해도 DB 의 4 를 8 로 **덮어썼다**. 그래서 실제 변경일 때만 저장한다. */}
                      <AutoSaveField ref={capSaveRefs.daily} type="select" debounceMs={0} onSave={persistCapacity}>
                      <CapFieldInput key={`daily-${capacity.daily}`} data-testid="capacity-daily" type="number" step="0.5" min="1" max="24"
                        defaultValue={capacity.daily||8}
                        onBlur={e=>{const v=Number(e.target.value);
                          if(!Number.isFinite(v)||v<=0){(e.target as HTMLInputElement).value=String(capacity.daily||8);return;}
                          if(v===capacity.daily)return;   // 안 바꿨으면 저장하지 않는다
                          stageCapacity('daily_work_hours',v,capSaveRefs.daily);}}
                        onKeyDown={e=>{if(isEnterAction(e))(e.target as HTMLInputElement).blur();}} />
                      </AutoSaveField>
                    </CapSettingsField>
                    <CapSettingsField>
                      <CapFieldLabel>{t('capacity.days','영업일')}</CapFieldLabel>
                      <AutoSaveField ref={capSaveRefs.days} type="select" debounceMs={0} onSave={persistCapacity}>
                      <CapFieldInput key={`days-${capacity.days}`} data-testid="capacity-days" type="number" step="1" min="1" max="7"
                        defaultValue={capacity.days||5}
                        onBlur={e=>{const v=Number(e.target.value);
                          if(!Number.isFinite(v)||v<=0){(e.target as HTMLInputElement).value=String(capacity.days||5);return;}
                          if(v===capacity.days)return;
                          stageCapacity('weekly_work_days',v,capSaveRefs.days);}}
                        onKeyDown={e=>{if(isEnterAction(e))(e.target as HTMLInputElement).blur();}} />
                      </AutoSaveField>
                    </CapSettingsField>
                    {/* 실작업률 — 근무시간 중 회의·잡무 제외하고 실제 업무에 쓰는 비율(%). 백엔드 participation_rate(0~1). */}
                    <CapSettingsField>
                      <CapFieldLabel title={t('capacity.participationHint','회의·잡무를 뺀, 근무시간 중 실제 업무에 쓰는 비율. 예: 회의가 많으면 85') as string}>{t('capacity.participation','실작업률 %')}</CapFieldLabel>
                      <AutoSaveField ref={capSaveRefs.rate} type="select" debounceMs={0} onSave={persistCapacity}>
                      <CapFieldInput key={`rate-${capacity.rate}`} data-testid="capacity-rate" type="number" step="5" min="10" max="100"
                        defaultValue={Math.round((capacity.rate||1)*100)}
                        title={t('capacity.participationHint','회의·잡무를 뺀, 근무시간 중 실제 업무에 쓰는 비율. 예: 회의가 많으면 85') as string}
                        onBlur={e=>{const v=Math.max(10,Math.min(100,Math.round(Number(e.target.value)||100)));
                          (e.target as HTMLInputElement).value=String(v);
                          if(Math.abs(v/100-(capacity.rate||1))<0.0001)return;   // 안 바꿨으면 저장 안 함
                          stageCapacity('participation_rate',v/100,capSaveRefs.rate);}}
                        onKeyDown={e=>{if(isEnterAction(e))(e.target as HTMLInputElement).blur();}} />
                      </AutoSaveField>
                    </CapSettingsField>
                  </CapSettingsRow>
                  <CapFormulaHint>
                    {t('capacity.formula', {
                      daily: formatHours(capacity.daily||8),
                      days: workDays,
                      rate: Math.round((capacity.rate||1)*100),
                      total: formatHours(effectiveCapacity),
                      defaultValue: '{{daily}}h × {{days}}일 × {{rate}}% = 주 {{total}}h',
                    })}
                  </CapFormulaHint>
                  <CapacityWorkdays capacity={capacity}
                    canManageHolidays={user?.business_role==='owner'||user?.business_role==='admin'||actsAsPlatformAdmin(user)}
                    onClearManual={()=>saveCapacity('weekly_holidays',0)} />
                  {rateSuggestion && (
                    <CapSuggest title={t('capacity.suggestHint', { focus: formatHours(rateSuggestion.focusHours), weeks: rateSuggestion.weeks, defaultValue: '최근 {{weeks}}주 포커스 실측 {{focus}}h 기준. 포커스를 주 업무 추적에 쓸 때 정확합니다.' }) as string}>
                      {t('capacity.suggest', { weeks: rateSuggestion.weeks, pct: rateSuggestion.percent, defaultValue: '최근 {{weeks}}주 실측 {{pct}}%' })}
                      <CapSuggestBtn type="button" onClick={()=>{ saveCapacity('participation_rate', rateSuggestion.percent/100); setRateSuggestion(null); }}>{t('capacity.suggestApply','적용')}</CapSuggestBtn>
                    </CapSuggest>
                  )}
                </RSection>
                <RSection>
                  <RSTitle>{t('chart.weekly','Weekly Progress')}</RSTitle>
                  {chartVerdict && (
                    <VerdictChip $tone={chartVerdict.tone}
                      title={t(`chart.verdict.${chartVerdict.key}.detail`, { ev: formatHours(chartVerdict.ev), ac: formatHours(chartVerdict.ac), defaultValue: '' }) as string}>
                      <VerdictDot $tone={chartVerdict.tone} />
                      {t(`chart.verdict.${chartVerdict.key}.label`, { defaultValue: chartVerdict.key })}
                    </VerdictChip>
                  )}
                  {(()=>{
                    const W=290,H=160,PL=28,PR=8,PT=12,PB=24;
                    const cw=W-PL-PR, ch=H-PT-PB;
                    // 번업(Irene 스펙 2026-06-29): 0 에서 위로 누적 상승. i=0 = 시작 앵커(월요일 앞, 0h), i=1.. = 영업일.
                    //   실제 투입이 가용시간(가로선)을 넘으면 라인이 그 위로 솟구쳐 시각적으로 초과를 알린다.
                    // ★ 2026-08-24 (Irene 확정) — 페이스 대각선은 **계획(Σ예측시간)** 에 맞춰 올라간다.
                    //   종점이 가로 가용선과 만나는 지점은 주마다 다를 수 있다(계획이 가용보다 많거나 적다).
                    //   옛 정의는 종점을 가용시간에 **고정**해, 계획이 가용과 다른 주에도 늘 같은 각도로 그려졌다.
                    //   계획 미설정(Σ예측 0) 시에만 가용으로 폴백 — 대각선이 통째로 사라지는 회귀 방지.
                    const base=weekTotalEst>0?weekTotalEst:(effectiveCapacity||0);
                    const days=computedBurndown;
                    const N=days.length+1;
                    const step=N>1?cw/(N-1):0;
                    // 실제 투입이 가용/예측을 넘으면 그 위로 솟구쳐야 보이므로 maxY 에 실제·예측 누적 최댓값도 포함.
                    const maxAct=Math.max(0,...days.map(p=>p.actual_cumulative==null?0:p.actual_cumulative));
                    const maxEst=Math.max(0,...days.map(p=>p.estimated_cumulative==null?0:p.estimated_cumulative));
                    // base(=가용)로 y축 기준. Σ예측 선제 인플레 제거. 그려진 실데이터(maxAct/maxEst)는
                    //   잘림 방지 위해 유지 — 가용 초과 시 그때만 y축 확장(초과 솟구침 의도 유지).
                    //   y축에는 가용선도 반드시 포함 — 계획이 가용보다 작은 주에 가로 가용선이 잘리면
                    //   "계획이 가용을 넘었는지" 를 눈으로 못 읽는다.
                    const yMaxBase=Math.max(base, effectiveCapacity, maxAct, maxEst, 1);
                    const yMax=Math.ceil(yMaxBase/5)*5||5;
                    const yTicks=[0,yMax/2,yMax];
                    const xPos=(i:number)=>PL+i*step;
                    const yPos=(v:number)=>PT+ch-(v/yMax)*ch;
                    type Pt={x:number;y:number;v:number};
                    // 예측 누적 = Σ예측×진행률. 시작 앵커(0) + 영업일(오늘까지, 미래 잘림). 100% 완료 시 base 도달.
                    const estPts=[{x:xPos(0),y:yPos(0),v:0} as Pt, ...days.map((p,di)=>(
                      p.isFuture||p.estimated_cumulative==null ? null
                        : ({x:xPos(di+1),y:yPos(p.estimated_cumulative),v:Math.round(p.estimated_cumulative*10)/10} as Pt)
                    ))].filter((p):p is Pt=>!!p);
                    // 실제 누적 = Σ실제투입. 가용시간 넘으면 가로선 위로 상승.
                    const actPts=[{x:xPos(0),y:yPos(0),v:0} as Pt, ...days.map((p,di)=>(
                      p.isFuture||p.actual_cumulative==null ? null
                        : ({x:xPos(di+1),y:yPos(p.actual_cumulative),v:Math.round(p.actual_cumulative*10)/10} as Pt)
                    ))].filter((p):p is Pt=>!!p);
                    // 가용시간 초과량 (실제 누적 최댓값 − 가용)
                    const overCap = effectiveCapacity>0 && maxAct>effectiveCapacity ? Math.round((maxAct-effectiveCapacity)*10)/10 : 0;
                    const actOver = overCap>0;
                    return(
                      <ChartSVG viewBox={`0 0 ${W} ${H}`}>
                        {yTicks.map((v,i)=>(
                          <React.Fragment key={i}>
                            <line x1={PL} y1={yPos(v)} x2={W-PR} y2={yPos(v)} stroke="#F1F5F9" strokeWidth="1" />
                            <text x={PL-4} y={yPos(v)+3} fontSize="9" fill="#94A3B8" textAnchor="end">{v}h</text>
                          </React.Fragment>
                        ))}
                        {/* 운영 #50 — 가용시간 기준선 (가로): 1일 업무시간 × (업무일수 - 휴일) × 참여율 = effectiveCapacity */}
                        {effectiveCapacity>0 && (
                          <>
                            <line x1={PL} y1={yPos(effectiveCapacity)} x2={W-PR} y2={yPos(effectiveCapacity)}
                              stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="2,3" />
                            <text x={W-PR} y={yPos(effectiveCapacity)-4} fontSize="8" fill="#B45309" textAnchor="end" fontWeight="700">
                              {t('chart.capacityLine', { h: effectiveCapacity, defaultValue: `가용 ${effectiveCapacity}h` }) as string}
                            </text>
                          </>
                        )}
                        {/* 페이스 대각선 — 시작 0 → 계획(Σ예측시간). 종점이 가용선과 만나는 지점은 주마다 다르다 (Irene 2026-08-24) */}
                        {base>0 && N>1 && (
                          <line x1={xPos(0)} y1={yPos(0)} x2={xPos(N-1)} y2={yPos(base)}
                            stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="4,4" />
                        )}
                        {/* 예측 진척 라인 (오늘까지) */}
                        {estPts.length>1 && <polyline fill="none" stroke="#14B8A6" strokeWidth="2" points={estPts.map(p=>`${p.x},${p.y}`).join(' ')}/>}
                        {/* 실제 투입 라인 (오늘까지) — 가용 초과 시 빨강 강조 */}
                        {actPts.length>1 && <polyline fill="none" stroke={actOver?'#DC2626':'#F43F5E'} strokeWidth="2" strokeDasharray="4,3" points={actPts.map(p=>`${p.x},${p.y}`).join(' ')}/>}
                        {/* 예측 점·값 */}
                        {estPts.map((p,i)=>(
                          <React.Fragment key={'e'+i}>
                            <circle cx={p.x} cy={p.y} r="3" fill="#14B8A6"/>
                            {p.v>0&&<text x={p.x} y={p.y-6} fontSize="8" fill="#0F766E" textAnchor="middle" fontWeight="700">{p.v}</text>}
                          </React.Fragment>
                        ))}
                        {/* 실제 점·값 */}
                        {actPts.map((p,i)=>(
                          <React.Fragment key={'a'+i}>
                            <circle cx={p.x} cy={p.y} r="3" fill={actOver?'#DC2626':'#F43F5E'}/>
                            {p.v>0&&<text x={p.x} y={p.y+12} fontSize="8" fill={actOver?'#DC2626':'#9F1239'} textAnchor="middle" fontWeight="700">{p.v}</text>}
                          </React.Fragment>
                        ))}
                        {/* 가용시간 초과 마커 — 실제 투입이 가용을 넘으면 (라인이 가로선 위로 솟음) */}
                        {overCap>0 && (
                          <g>
                            <title>{t('chart.overTip',{ h: overCap, base: effectiveCapacity, defaultValue: `이번 주 실제 투입이 가용시간(${effectiveCapacity}h)을 ${overCap}h 넘었어요.` }) as string}</title>
                            <text x={W-PR} y={PT+8} fontSize="9" fill="#DC2626" textAnchor="end" fontWeight="800">
                              {t('chart.over',{ h: overCap, defaultValue: `가용 초과 +${overCap}h` }) as string}
                            </text>
                          </g>
                        )}
                        {/* WORK_FLOW §6 (U4) — 되돌림(progress 하락) 마커: 해당 날 상단에 ▽ 표시 */}
                        {days.map((p,i)=>(p.reverted?(
                          <g key={'rv'+i}>
                            <title>{t('chart.revertedTip','이 날 진척이 일부 되돌려졌어요 (완료 취소·진행률 하향). 그래프 선은 최고치를 유지합니다.') as string}</title>
                            <path d={`M${xPos(i+1)-4},${PT+2} L${xPos(i+1)+4},${PT+2} L${xPos(i+1)},${PT+9} Z`} fill="#F59E0B"/>
                          </g>
                        ):null))}
                        {/* 요일 라벨 — i=0 시작 앵커 + 영업일 (미래 포함, 주 구조 표시) */}
                        <text x={xPos(0)} y={H-6} fontSize="10" fill="#94A3B8" textAnchor="middle" fontWeight="600">{t('chart.weekStart','시작') as string}</text>
                        {days.map((p,i)=>(
                          <text key={'d'+i} x={xPos(i+1)} y={H-6} fontSize="10" fill={p.isFuture?'#CBD5E1':'#64748B'} textAnchor="middle" fontWeight="600">{p.label}</text>
                        ))}
                      </ChartSVG>
                    );
                  })()}
                  <Legend>
                    {/* ★ 2026-08-24 (Irene 확정) — 두 선은 같은 축(진행률) 위에 있고, 재는 자만 다르다.
                        진척(예측시간) = Σ(예측시간 × 진행률)  /  실제 업무시간 = Σ(실제시간 × 진행률)
                        목록의 "남은 …h" = Σ(예측×남은비율) 이라 진척과 더하면 Σ예측이 된다(같은 축). */}
                    <LI title={t('chart.estTip','') as string}><Dot $c="#14B8A6"/>{t('chart.est','진척 (예측시간)')}</LI>
                    <LI title={t('chart.actTip','') as string}><Dot $c="#F43F5E"/>{t('chart.act','실제 업무시간')}</LI>
                    <LI><DashDot $c="#94A3B8"/>{t('chart.pace','계획 페이스')}</LI>
                    <LI><DashDot $c="#F59E0B"/>{t('chart.capacity','가용시간')}</LI>
                    {computedBurndown.some(p=>p.reverted)&&(
                      <LI><RevertTri/>{t('chart.reverted','되돌림')}</LI>
                    )}
                  </Legend>
                  <ChartScopeHint>{t('chart.scopeHint','이번 주 · 내가 담당자인 업무 기준. 검색어·완료 가리기 같은 보기 설정에는 영향받지 않습니다.')}</ChartScopeHint>
                  {chartEmptyKind!=='none'&&(
                    <EmptyChart>
                      {chartEmptyKind==='noTasks'
                        ? t('chart.noData','이 기간의 진척 데이터가 없어요')
                        : chartEmptyKind==='reverted'
                          ? t('chart.revertedFlat','이번 주에는 진행률이 기준보다 내려가 진척 증가가 없어요. 그래프는 최고치를 유지합니다.')
                          : t('chart.noIncrement','이 기간에 새로 기록된 진행이 아직 없어요')}
                    </EmptyChart>
                  )}
                </RSection>
                {cueAgentOn && <CueSuggestSection />}
                {projectProgressNode}
                {issuesNode}
                {notesNode}
              </>;
              const workspaceInsights = <>
                {projectProgressNode}
                {issuesNode}
                {notesNode}
              </>;
              return <>
            {/* 이번 주: 받은/보낸 업무요청 + 개인 인사이트 — count 0 이면 섹션 자체 숨김 */}
            {scope==='mine'&&(tab==='week'||tab==='today')&&<>
              {panelCounts.received>0&&(
                <RSection>
                  <RSTitle>{t('right.received','받은 업무요청')} ({panelCounts.received})</RSTitle>
                  {panelCounts.receivedList.map(x=>(
                    <CandCard key={`rc-${x.id}`} onClick={()=>openDetail(x.id)} style={{cursor:'pointer'}}>
                      <CandTitle>{x.title}</CandTitle>
                      <IMeta>
                        {x.Project?.name&&<IProjTag>{x.Project.name}</IProjTag>}
                        {x.requester?.name&&<span><PersonName userId={x.requester.id||x.request_by_user_id} name={x.requester.name} /></span>}
                      </IMeta>
                    </CandCard>
                  ))}
                </RSection>
              )}
              {panelCounts.review>0&&(
                <RSection>
                  <RSTitle>{t('right.review','확인 요청 받음')} ({panelCounts.review})</RSTitle>
                  {panelCounts.reviewList.map(x=>(
                    <CandCard key={`rv-${x.id}`} onClick={()=>openDetail(x.id)} style={{cursor:'pointer'}}>
                      <CandTitle>{x.title}</CandTitle>
                      <IMeta>
                        {x.Project?.name&&<IProjTag>{x.Project.name}</IProjTag>}
                        {x.assignee?.name&&<span><PersonName userId={x.assignee_id} name={x.assignee.name} /></span>}
                      </IMeta>
                    </CandCard>
                  ))}
                </RSection>
              )}
              {panelCounts.sent>0&&(
                <RSection>
                  <RSTitle>{t('right.sent','보낸 업무요청')} ({panelCounts.sent})</RSTitle>
                  {panelCounts.sentList.map(x=>(
                    <CandCard key={`sc-${x.id}`} onClick={()=>openDetail(x.id)} style={{cursor:'pointer'}}>
                      <CandTitle>{x.title}</CandTitle>
                      <IMeta>
                        {x.Project?.name&&<IProjTag>{x.Project.name}</IProjTag>}
                        {x.assignee?.name&&<span><PersonName userId={x.assignee_id} name={x.assignee.name} /></span>}
                      </IMeta>
                    </CandCard>
                  ))}
                </RSection>
              )}
              {personalInsights}
            </>}

            {/* 요청하기: 받은/확인/보낸 (이번 주 패턴 그대로) + 피드백 + 개인 인사이트 — 모두 count 0 이면 섹션 자체 숨김 */}
            {scope==='mine'&&tab==='requested'&&<>
              {panelCounts.received>0&&(
                <RSection>
                  <RSTitle>{t('right.received','받은 업무요청')} ({panelCounts.received})</RSTitle>
                  {panelCounts.receivedList.map(x=>(
                    <CandCard key={`req-rc-${x.id}`} onClick={()=>openDetail(x.id)} style={{cursor:'pointer'}}>
                      <CandTitle>{x.title}</CandTitle>
                      <IMeta>
                        {x.Project?.name&&<IProjTag>{x.Project.name}</IProjTag>}
                        {x.requester?.name&&<span><PersonName userId={x.requester.id||x.request_by_user_id} name={x.requester.name} /></span>}
                      </IMeta>
                    </CandCard>
                  ))}
                </RSection>
              )}
              {panelCounts.review>0&&(
                <RSection>
                  <RSTitle>{t('right.review','확인 요청 받음')} ({panelCounts.review})</RSTitle>
                  {panelCounts.reviewList.map(x=>(
                    <CandCard key={`req-rv-${x.id}`} onClick={()=>openDetail(x.id)} style={{cursor:'pointer'}}>
                      <CandTitle>{x.title}</CandTitle>
                      <IMeta>
                        {x.Project?.name&&<IProjTag>{x.Project.name}</IProjTag>}
                        {x.assignee?.name&&<span><PersonName userId={x.assignee_id} name={x.assignee.name} /></span>}
                      </IMeta>
                    </CandCard>
                  ))}
                </RSection>
              )}
              {panelCounts.sent>0&&(
                <RSection>
                  <RSTitle>{t('right.sent','보낸 업무요청')} ({panelCounts.sent})</RSTitle>
                  {panelCounts.sentList.map(x=>(
                    <CandCard key={`sr-${x.id}`} onClick={()=>openDetail(x.id)} style={{cursor:'pointer'}}>
                      <CandTitle>{x.title}</CandTitle>
                      <IMeta>
                        {x.Project?.name&&<IProjTag>{x.Project.name}</IProjTag>}
                        {x.assignee?.name&&<span><PersonName userId={x.assignee_id} name={x.assignee.name} /></span>}
                      </IMeta>
                    </CandCard>
                  ))}
                </RSection>
              )}
              {requestedComments.length>0&&<RSection>
                <RSTitle>{t('right.recentFeedback','Recent feedback')}</RSTitle>
                {requestedComments.map(c=>(
                  <CommentItem key={c.id} onClick={()=>c.Task&&openDetail(c.Task.id)} style={{cursor:'pointer'}}>
                    <CommentHead><strong><PersonName userId={c.author?.id} name={c.author?.name} /></strong><span>{c.createdAt?.slice(5,16).replace('T',' ')}</span></CommentHead>
                    {c.Task&&<IProjTag>{c.Task.title}</IProjTag>}
                    <CommentBody><CommentContextTag context={c.context} />{c.content}</CommentBody>
                  </CommentItem>
                ))}
              </RSection>}
              {personalInsights}
            </>}

            {/* 전체업무: 추출된 업무 (있으면만) + 개인 인사이트 */}
            {scope==='mine'&&tab==='all'&&<>
              {candidates.length>0&&(
                <RSection>
                  <RSTitle>{t('right.candidatesExtracted','추출된 업무')} ({candidates.length})</RSTitle>
                  {/* 운영 #46 — 채팅 후보와 동일한 공유 카드(제목·담당·기간 인라인 편집 + 등록/거절) */}
                  {candidates.map(c=>(
                    <div key={c.id} data-candidate-id={c.id}>
                      <TaskCandidateCard
                        candidate={{
                          id:c.id, title:c.title, description:c.description,
                          guessed_assignee:c.guessed_assignee?{user_id:c.guessed_assignee.id,name:c.guessed_assignee.name||''}:null,
                          guessed_due_date:c.guessed_due_date,
                        }}
                        members={members.map(m=>({user_id:m.user_id,name:m.name}))}
                        myUserId={myId}
                        onRegister={(id,ov)=>registerCandidate(id,ov)}
                        onReject={()=>undefined} onRejectReason={(id,r)=>rejectCandidate(id,r)} canAct={c.can_act}
                      />
                    </div>
                  ))}
                </RSection>
              )}
              {personalInsights}
            </>}

            {/* 그 밖의 내 업무 탭(참조·나의 업무보고 …): 탭 고유 섹션 없음 — 기본(개인 인사이트).
                ★ 탭을 하나씩 열거하면 새 탭이 생길 때마다 본문 빈 패널이 된다(참조 c1b7868c·업무보고 b64fbbca 두 번).
                  위 분기에 없는 mine 탭은 전부 여기로 떨어지게 한다. */}
            {scope==='mine'&&!['week','today','requested','all'].includes(tab)&&personalInsights}

            {/* 전체 워크스페이스 업무: 프로젝트 진척(전체) + 이슈 + 메모 — 셋 다 없으면 빈 패널 대신 안내 */}
            {scope==='workspace'&&(projProg.size>0||issues.length>0||notes.length>0
              ? workspaceInsights
              : <EmptyChart>{t('right.workspaceEmpty','아직 보여 줄 프로젝트 진척·이슈·메모가 없어요. 프로젝트에 연결된 업무가 생기면 여기에 모입니다.')}</EmptyChart>)}
            </>;
            })()}
          </RightScroll>
        </RightPanel>
      )}
      {/* ── 업무 추가 우측 패널 (panel 모드만) ── */}
      {/* 제목은 폼이 자기 모드(내 업무/요청)로 정한다 — 폼 안에서 모드를 바꾸면 제목도 따라간다 */}
      {addingTask&&!addInline&&(
        <TaskCreateForm {...addFormProps} layout="drawer" />
      )}
      {/* 주간 보고 마무리 모달 */}
      {weeklyReviewModalOpen && bizId && (
        <WeeklyReviewModal
          businessId={bizId}
          wsTz={wsTz}
          onClose={() => setWeeklyReviewModalOpen(false)}
          onSaved={() => {
            setWeeklyReviewModalOpen(false);
            setTab('weekly-review');
          }}
        />
      )}
      {/* #250 태그 사전 관리 — 삭제 시 usage_count 를 보여주고 지운다(백엔드 CASCADE). */}
      <TagManageModal
        bizId={bizId}
        open={tagManageOpen}
        onClose={()=>setTagManageOpen(false)}
        dict={tagDict}
        onChanged={()=>{loadTagDict();load();}}
      />
      {revealNotice}
      {bizId && (
        <AiTaskCreateModal
          open={aiOpen}
          onClose={()=>{ setAiOpen(false); setAiSeed(null); }}
          businessId={bizId}
          seed={aiSeed}
          projectId={null}
          projects={projects}
          members={members.map(m=>({user_id:m.user_id,name:m.name}))}
          onCreated={(created)=>revealRow(created.map(c=>c.id))}
          onUseTemplate={(id)=>{ setAiOpen(false); setTplSelInitialId(id); setTplSelOpen(true); }}
        />
      )}
      {bizId && (
        <TemplateSelectModal
          open={tplSelOpen}
          onClose={()=>{ setTplSelOpen(false); setTplSelInitialId(null); }}
          businessId={bizId}
          projectId={null}
          members={members.map(m=>({user_id:m.user_id,name:m.name}))}
          onApplied={(created)=>revealRow(created.map(c=>c.id)) /* 목록 반영은 socket task:new */}
          initialTemplateId={tplSelInitialId}
          onRefineWithAi={(seed)=>{ setTplSelOpen(false); setTplSelInitialId(null); setAiSeed(seed); setAiOpen(true); }}
        />
      )}
    </PanelLayout>
  );
};
export default QTaskPage;

// ═══ Candidate Missing 안내 띠 (인박스에서 진입했으나 후보 못 찾았을 때) ═══
const CandMissingBar = styled.div`
  display: flex; align-items: flex-start; gap: 10px;
  margin: 0 20px 12px; padding: 12px 14px;
  background: #FFFBEB; border: 1px solid #FCD34D; border-radius: 10px;
`;
const CandMissingIcon = styled.span`
  display: inline-flex; flex-shrink: 0;
  width: 24px; height: 24px;
  align-items: center; justify-content: center;
  color: #B45309;
`;
const CandMissingBody = styled.div`flex: 1; min-width: 0;`;
const CandMissingTitle = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #92400E; margin-bottom: 2px;
`;
const CandMissingDesc = styled.div`font-size: 0.75rem; color: #78350F; line-height: 1.5;`;
const CandMissingClose = styled.button`
  flex-shrink: 0; width: 24px; height: 24px; padding: 0;
  background: transparent; border: none; border-radius: 4px; cursor: pointer;
  color: #92400E;
  display: inline-flex; align-items: center; justify-content: center;
  &:hover { background: rgba(146, 64, 14, 0.1); }
`;

// ═══ Styled ═══
// ★ 폰(≤640) — 390 실측 머리줄 내용(제목·도움말·마무리·보기·범위·검색)이 ~420px 로 넘쳐 검색 버튼이 화면 밖으로 잘렸다(2026-10-13).
//   여백·간격만 줄인다(폰 밴드1 56 — CLAUDE.md 모바일 입력 절). 넘치면 마지막 수단으로 옆으로 밀린다(잘려 안 보이지 않게).
const Header=styled.div`padding:14px 20px;height:60px;display:flex;align-items:center;gap:12px;border-bottom:1px solid #E2E8F0;flex-shrink:0;
  @media(max-width:640px){height:56px;padding:8px 12px;gap:6px;overflow-x:auto;}@media(max-width:380px){gap:4px;padding:8px 10px;}@media(max-width:640px){scrollbar-width:none;&::-webkit-scrollbar{display:none;}& > *{flex-shrink:0;}}`;
const PageTitle=styled.h1`font-size:1.125rem;font-weight:700;color:#0F172A;margin:0;flex-shrink:0;letter-spacing:-0.2px;`;
const HideCheck=styled.label`display:flex;align-items:center;gap:4px;font-size:0.75rem;color:#64748B;cursor:pointer;white-space:nowrap;& input{accent-color:#0D9488;}`;
const ChipRow=styled.div`display:flex;gap:4px;margin-left:auto;@media (max-width: 640px){order:10;flex:1 1 100%;margin-left:0;overflow-x:auto;white-space:nowrap;&::-webkit-scrollbar{display:none;}& > *{flex-shrink:0;}}`;
// 폰(≤640) 필터 접기 — 데스크탑은 display:contents 라 종전 배치 그대로. 폰은 [검색][필터][AI][+추가] 한 줄 → 펼친 필터 → 요약 칩.
/* ★ 폰은 검색·[필터]·[AI]·[+] 가 한 줄에 선다 — 그 줄의 주 액션(머리줄 정본 32px)에 맞춰 검색·필터도 32 (2026-11-05 · 36/32 섞여 들쭉날쭉, --suite headerrow) */
const SearchSlot=styled.div`display:contents;@media (max-width: 640px){display:block;flex:1 1 0;min-width:0;& > *{width:100% !important;height:32px !important;}}`;
const FilterGroup=styled.div<{$open:boolean}>`display:contents;@media (max-width: 640px){display:${p=>p.$open?'flex':'none'};order:5;flex:1 1 100%;flex-wrap:wrap;align-items:center;gap:8px;& > div{flex:1 1 140px;}}`;
const PhoneFilterToggle=styled.button<{$on:boolean}>`display:none;@media (max-width: 640px){display:inline-flex;align-items:center;flex-shrink:0;height:32px;padding:0 12px;border-radius:8px;font-size:0.8125rem;font-weight:600;cursor:pointer;font-family:inherit;border:1px solid ${p=>p.$on?'#14B8A6':'#E2E8F0'};background:${p=>p.$on?'#F0FDFA':'#FFF'};color:${p=>p.$on?'#0F766E':'#475569'};}`;
const Chip=styled.span<{$teal?:boolean;$coral?:boolean;$warn?:boolean}>`padding:2px 8px;font-size:0.6875rem;font-weight:600;border-radius:6px;background:${p=>p.$warn?'#FEF3C7':p.$teal?'#F0FDFA':p.$coral?'#FFF1F2':'#F1F5F9'};color:${p=>p.$warn?'#B45309':p.$teal?'#0F766E':p.$coral?'#9F1239':'#475569'};`;

const TabBar=styled.div`display:flex;border-bottom:1px solid #E2E8F0;flex-shrink:0;@media(max-width:640px){overflow-x:auto;&::-webkit-scrollbar{display:none;}}`;
const TabBtn=styled.button<{$active?:boolean}>`flex:1;padding:10px 8px;font-size:0.8125rem;font-weight:600;border:none;cursor:pointer;background:transparent;color:${p=>p.$active?'#0F766E':'#94A3B8'};border-bottom:2px solid ${p=>p.$active?'#14B8A6':'transparent'};display:inline-flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap;@media(max-width:640px){flex:none;padding:10px 12px;font-size:0.75rem;}`;
const FinalizeBtn=styled.button`display:inline-flex;align-items:center;gap:6px;padding:6px 14px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:6px;font-size:0.8125rem;font-weight:600;color:#475569;cursor:pointer;transition:background 0.15s, border-color 0.15s;&:hover{background:#F8FAFC;border-color:#CBD5E1;color:#0F172A;}@media(max-width:640px){padding:6px 10px;}`;
const FinalizeIcon=styled.svg`width:16px;height:16px;flex-shrink:0;`;
const FinalizeText=styled.span`@media(max-width:640px){display:none;}`;
const TabBadge=styled.span<{$active?:boolean}>`display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 6px;border-radius:8px;background:${p=>p.$active?'#F43F5E':'#CBD5E1'};color:#FFF;font-size:0.6875rem;font-weight:700;line-height:1;`;
/* 운영 신고 (Irene 2026-09-03): "서브헤더가 제대로 스티키 기능 안되고 헤더 아래로 들어가는 것도 있어"
   실측: /tasks 를 끝까지 스크롤하면 컬럼 헤더(ColRow)가 **화면에서 아예 사라졌다**(스크린샷 확인).

   원인은 아래 두 줄의 조합이었다.
     ListScroll   : overflow-y:auto  ← 실제로 세로 스크롤이 일어나는 곳
     TableHScroll : overflow-x:auto; overflow-y:visible  ← 그 안의 가로 스크롤 래퍼
   CSS 규격상 **한 축이 visible 이고 다른 축이 그렇지 않으면 visible 은 auto 로 계산된다.**
   그래서 TableHScroll 이 세로로도 스크롤 컨테이너가 되고, 그 안의 sticky 는 ListScroll 이 아니라
   **TableHScroll 에 묶인다.** TableHScroll 은 세로로 스크롤하지 않으니 헤더는 붙을 자리가 없어
   내용과 함께 위로 밀려 올라가 패널 밖으로 사라진다(실측 top 379 → 122, 패널 상단 280).
   ※ overflow-y:clip / hidden 으로 바꿔도 안 된다 — 그 둘도 스크롤 컨테이너를 만든다(실브라우저 반증).

   고침: **가로 스크롤을 세로 스크롤러로 올린다.** 그러면 sticky 가 진짜 스크롤러(ListScroll)에 묶여
   목록 맨 위에 붙고, 가로 스크롤도 그대로 된다(실측: sticky top 280 == 패널 top 280, 가로 스크롤 유지).
   TableHScroll 은 래퍼로만 남긴다 — JSX 를 건드리지 않기 위해서다(min-width 를 가진 자식들의 기준). */
const ListScroll=styled.div`flex:1;overflow-y:auto;overflow-x:auto;overscroll-behavior-x:contain;&::-webkit-scrollbar{width:6px;height:6px;}&::-webkit-scrollbar-thumb{background:#E2E8F0;border-radius:3px;}`;
const TableHScroll=styled.div`overflow:visible;`;
const InlineAddSlot=styled.div`padding-bottom:var(--pq-fab-clearance, 88px);`;
const BottomAddLink=styled.button`margin:10px 14px 20px;padding:6px 0;background:transparent;color:#94A3B8;border:none;font-size:0.8125rem;font-weight:500;cursor:pointer;text-align:left;display:block;font-family:inherit;&:hover{color:#0F766E;}`;
// #250 태그 관리 진입 — FilterBar 안의 보조 버튼. 기존 FinalizeBtn 톤을 그대로(bespoke 금지).
const FilterBar=styled.div`display:flex;align-items:center;gap:10px;padding:8px 14px;border-bottom:1px solid #F1F5F9;background:#FFF;flex-wrap:wrap;`;

const ColRow=styled.div`display:flex;align-items:center;gap:6px;padding:6px 14px;border-bottom:1px solid #E2E8F0;background:#F8FAFC;position:sticky;top:0;z-index:1;min-width:520px;@media(max-width:640px){display:none;}`;
// 태그 필터 셀렉트(PlanQSelect size="sm" = CONTROL.sm)와 **같은 높이**로 둔다.
// 손으로 34 를 적었더니 옆 셀렉트(36)보다 2px 낮아 한 줄에서 밑선이 어긋났다. 토큰을 쓴다.
const TagManageBtn=styled.button`
  height:${CONTROL.sm}px;padding:0 10px;flex-shrink:0;
  border:1px solid #E2E8F0;border-radius:8px;background:#fff;
  font-size:0.75rem;font-weight:600;color:#64748B;font-family:inherit;cursor:pointer;
  white-space:nowrap;
  &:hover{border-color:#CBD5E1;color:#0F172A;}
`;
// 업무 칸 최소폭 — 머리줄(Col)과 행(TCell)이 **같은 값**을 쓴다. 머리 180 · 행 240 으로 달라
// 목록이 좁아지면(1280 등) 머리 «업무» 뒤 칸이 행보다 60px 왼쪽에 섰다.
const TITLE_MIN_W=240;
// 전체 업무(담당자 칸이 하나 더 있음)는 1440 + 우측 패널에서도 가로 스크롤 없이 들어가게 조금 좁힌다.
const TITLE_MIN_W_WS=180;
// 폭·숨김은 cellStyle()(인라인)이 준다 — 여기에 폭 prop 을 되살리지 말 것(머리·행 폭 어긋남 #249·09-08·10-14).
const Col=styled.span<{$center?:boolean}>`
  box-sizing:border-box;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-size:0.6875rem;font-weight:700;color:#94A3B8;cursor:pointer;user-select:none;
  ${p=>p.$center&&'display:inline-flex;justify-content:center;align-items:center;gap:4px;text-align:center;'}
  &:hover{color:#475569;}
`;


const TRow=styled.div<{$done?:boolean;$delayed?:boolean;$selected?:boolean}>`display:flex;align-items:center;gap:6px;padding:7px 14px;border-bottom:1px solid #F8FAFC;min-width:520px;@media(max-width:640px){min-width:0;padding:8px 10px;}opacity:${p=>p.$done?0.45:1};${p=>p.$selected?'background:#F0FDFA;box-shadow:inset 3px 0 0 #14B8A6;':p.$delayed&&!p.$done?'box-shadow:inset 3px 0 0 #DC2626;':''}&:hover{background:${p=>p.$selected?'#CCFBF1':p.$delayed&&!p.$done?'#FEF2F2':'#FAFBFC'};}`;
const TCell=styled.div<{$flex?:boolean;$center?:boolean;$start?:boolean}>`
  box-sizing:border-box;
  ${p=>p.$flex
    // #249 — 업무명 셀 최소폭 상향(180→240). 배지들이 shrink 불가라 180px 에서는
    //   업무명 몫이 20~30px(한글 1~2자)까지 압사했다.
    // ★ 2026-09-08 (Irene: "체크박스랑 우측에 나오는 항목명 사이 간격을 좀 줄여줘.
    //   너무 넓은 여백이 있어서 하나의 묶인 느낌이 아니야.")
    //   실측 1440px: 체크박스 끝 399 → 제목 420 = **21px** (간격 6 + 안읽음점 자리 7 + 여백 2 + 간격 6).
    //   간격을 4 로 줄이고 점 자리에서 여백을 뺀다 → 14px. 점 자리는 없애지 않는다 —
    //   없애면 오늘 아침에 맞춘 제목 좌측선이 다시 행마다 어긋난다.
    // ★ 2026-10-13 (Irene «모바일에서 너무 다 생략하고 리스트들이») — 폰(≤640)에서는 한 줄에 제목·태그·지연·+ 가
    //   다 들어가 제목이 «본인 task wit…» 열 글자 남짓으로 잘렸다(390 실측 제목 몫 ~100px).
    //   폰은 줄을 바꾼다: 첫 줄 = 제목(최대 2줄), 둘째 줄 = 태그·지연·요청자 칩. 데스크탑·태블릿은 그대로 한 줄.
    ? `display:flex;align-items:center;gap:4px;overflow:hidden;@media (max-width: 640px){flex-wrap:wrap;row-gap:4px;}`
    : `overflow:hidden;`}
  ${p=>p.$center&&'display:flex;justify-content:center;align-items:center;'}
  ${p=>p.$start&&'justify-content:flex-start;'}
`;
const ProjLabel=styled.span`font-size:0.6875rem;color:#94A3B8;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;`;
const DelayBadge=styled.span<{$severe?:boolean}>`
  padding:1px 6px;font-size:0.5625rem;font-weight:700;border-radius:4px;flex-shrink:0;white-space:nowrap;
  cursor:pointer;user-select:none;transition:background 120ms ease,border-color 120ms ease,color 120ms ease;
  color:${p=>p.$severe?'#fff':'#DC2626'};
  background:${p=>p.$severe?'#DC2626':'#FEF2F2'};
  border:1px solid ${p=>p.$severe?'#DC2626':'#FECACA'};
  &:hover{
    background:${p=>p.$severe?'#B91C1C':'#FEE2E2'};
    border-color:${p=>p.$severe?'#B91C1C':'#FCA5A5'};
  }
  &:focus-visible{outline:2px solid #F43F5E;outline-offset:1px;}
`;
const DelayBadgeWrap=styled.span`position:relative;display:inline-flex;flex-shrink:0;`;
const DelayChipPopover=styled.div`
  /* 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합 */
  display:flex;gap:4px;
  background:#fff;border:1px solid #E2E8F0;border-radius:6px;
  padding:4px;box-shadow:0 4px 12px rgba(15,23,42,0.08);
  white-space:nowrap;
`;
const DelayChip=styled.button`
  padding:4px 10px;font-size:0.6875rem;font-weight:600;
  color:#475569;background:#F1F5F9;
  border:none;border-radius:4px;cursor:pointer;
  transition:background 120ms ease,color 120ms ease;
  &:hover{background:#E2E8F0;color:#0F172A;}
`;
// ★ 2026-09-08 (Irene: "체크박스가 있던 없던 업무이름이 좌측정렬 맞춰줘")
//   `width/height` 만 맞추고 **margin 을 안 껐다.** 브라우저 기본 `<input type=checkbox>` 는
//   `margin: 3px 3px 3px 4px` 이라 실제 차지하는 폭이 15 가 아니라 22 였다 —
//   자리지기(CheckSpacer)는 15 라서 제목 좌측선이 **7px** 어긋났다
//   (실측 1440px: 체크박스 행 x=412 / 자리지기 행 x=405).
//   자리지기를 22 로 늘려 맞추지 않는다 — 기본 margin 은 브라우저마다 달라서 또 갈라진다.
//   상자 하나만 남기고 간격은 행의 gap 이 만든다.
const TaskCheck=styled.input`accent-color:#0D9488;cursor:pointer;width:15px;height:15px;flex-shrink:0;margin:0;`;
// 체크박스를 내주지 않는 행의 자리 유지 — 안 그리면 제목 좌측선이 행마다 어긋난다.
const CheckSpacer=styled.span`width:15px;height:15px;flex-shrink:0;display:inline-block;`;
// 표 행 앞자리는 체크박스 폭(15px) — 팝아웃 버튼(36px)을 그대로 쓰면 그 행만 제목 좌측선이 밀린다. 모양은 같고 크기만 줄인다.
//   누르는 칸은 규격 32px(체크박스보다 크다 — 누르기 쉽게)이고, 음수 여백으로 자리는 15px 만 차지한다.
const TableAckBtn=styled(PopAckBtn)`width:32px;height:32px;margin:-8.5px;&::before{width:16px;aspect-ratio:1;}& > svg{width:9px;aspect-ratio:1;}`;
const TableSubmitBtn=styled(PopSubmitBtn)`width:32px;height:32px;margin:-8.5px;&::before{width:20px;aspect-ratio:1;}& > svg{width:11px;aspect-ratio:1;}`;
// 저장 실패 배너 — UI_DESIGN_GUIDE §1.3 (에러는 인라인, alert 금지)
const SaveErrorBar=styled.div`
  display:flex;align-items:center;gap:8px;
  margin:0 12px 8px;padding:8px 12px;
  background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;
  font-size:0.75rem;color:#991B1B;line-height:1.5;
`;
const SaveErrorMark=styled.span`
  flex-shrink:0;width:16px;height:16px;border-radius:50%;
  background:#DC2626;color:#fff;font-size:0.6875rem;font-weight:800;
  display:inline-flex;align-items:center;justify-content:center;
`;
const SaveErrorClose=styled.button`
  margin-left:auto;flex-shrink:0;background:none;border:none;cursor:pointer;
  font-size:1rem;line-height:1;color:#991B1B;padding:0 2px;
  &:hover{color:#7F1D1D;}
`;
const QTaskInlineAddRow=styled.div`display:flex;align-items:center;gap:8px;padding:6px 12px;background:#F0FDFA;border-bottom:1px solid #F8FAFC;min-width:520px;@media(max-width:640px){min-width:0;padding:8px 10px;}`;
const QTaskInlineSpacer=styled.div`width:24px;flex-shrink:0;`;
const QTaskInlineInput=styled.input`flex:1;min-width:0;padding:4px 8px;height:26px;font-size:0.8125rem;color:#0F172A;background:#FFFFFF;border:1px solid #14B8A6;border-radius:6px;font-family:inherit;&:focus{outline:none;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}&::placeholder{color:#94A3B8;}`;
// #249 — 업무명이 셀 안에서 **최약자**였다. 같은 셀의 형제(체크·이월배지·반복칩·이름칩·지연배지·
//   상세버튼)가 전부 flex-shrink:0 이라, 셀이 좁아지면 그것들이 폭을 먼저 다 먹고 업무명에
//   1~2글자만 남았다("노트북에서 1, 2글자만 보여"). 성장 + 최소폭 바닥을 줘서
//   "업무명 > 장식 배지" 우선순위를 강제한다 — 셀의 overflow:hidden 이 뒤쪽 배지부터 잘라낸다.
const TaskTitle=styled.span<{$done?:boolean}>`${listRowTitleCss}color:#0F172A;cursor:text;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1 1 auto;min-width:96px;@media (max-width: 640px){flex:1 1 0;min-width:0;white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;word-break:keep-all;overflow-wrap:anywhere;}${p=>p.$done&&'text-decoration:line-through;color:#94A3B8;'}&:hover{color:#0F766E;}`;
// WORK_FLOW §6 — 이월 배지 (차분·비강조, slate)
const CarriedBadge=styled.span`flex-shrink:0;display:inline-flex;align-items:center;padding:1px 7px;font-size:0.625rem;font-weight:700;color:#475569;background:#F1F5F9;border-radius:10px;letter-spacing:-0.2px;cursor:help;`;
// 안 읽은 업무 활동(댓글·변경) 점 (운영 #5)
const UnreadDot=styled.span`flex-shrink:0;width:6px;height:6px;border-radius:50%;background:#F43F5E;align-self:center;`;
// 안 읽음 점도 **자리는 항상 차지한다** — 체크박스 자리지기와 같은 이유다.
//   점이 있는 행만 제목이 9px 밀리면 좌측선이 데이터에 따라 흔들린다.
// 폰 목록 줄바꿈 — 너비 100% 빈 칸이 다음 칩들을 둘째 줄로 보낸다. 둘째 줄 첫 칩은 제목 시작선에 맞춘다
//   (폰 ⋮ 36 + 체크 15 + 안읽음 점 6 + 간격 4×3 = 69 — TaskRowActionMenu 폰 규칙과 같은 숫자). 데스크탑·태블릿은 그리지 않는다.
const UnreadDotSpacer=styled.span`flex-shrink:0;width:6px;height:6px;display:inline-block;`;
// 진행 버튼이 붙는 칸은 왼쪽 맞춤(TCell $start) — 버튼 줄·칩 시작선이 행마다 같다(2026-11-22).
//   버튼+칩 묶음을 통째로 가운데 맞추면 칩 글자 길이(진행중 44 · 진행대기 53 · 확인요청중 62px)만큼
//   버튼이 행마다 0~15px 씩 옆으로 밀려 열이 삐뚤삐뚤했다. 칩과 상태 메뉴는 이 칸이 기준이다.
const StatusPillSlot=styled.span`
  display:inline-flex;flex-direction:column;align-items:center;gap:1px;min-width:0;position:relative;
`;
const SeenUnder=styled.span`font-size:0.625rem;line-height:1.1;color:#64748B;white-space:nowrap;`;
const StatusPill=styled.span<{$bg:string;$fg:string;$clickable?:boolean}>`
  padding:2px 8px;background:${p=>p.$bg};color:${p=>p.$fg};font-size:0.625rem;font-weight:700;
  border-radius:8px;white-space:nowrap;${p=>p.$clickable?'cursor:pointer;user-select:none;&:hover{opacity:0.8;}':''}
`;
const StatusDropdown=styled.div`
  /* 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합 */
  background:#FFF;border:1px solid #E2E8F0;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.12);
  padding:4px;min-width:100px;`;
const StatusOption=styled.button<{$bg:string;$fg:string;$active?:boolean}>`
  display:block;width:100%;padding:5px 10px;font-size:0.6875rem;font-weight:600;text-align:left;
  border:none;border-radius:6px;cursor:pointer;
  background:${p=>p.$active?p.$bg:'transparent'};color:${p=>p.$fg};
  &:hover{background:${p=>p.$bg};}
`;
const PrioNum=styled.button<{$active?:boolean;$disabled?:boolean}>`
  width:24px;height:24px;display:flex;align-items:center;justify-content:center;
  font-size:0.75rem;font-weight:800;border-radius:50%;transition:all 0.15s;
  cursor:${p=>p.$disabled?'default':'pointer'};
  ${p=>p.$disabled?`
    color:#E2E8F0;background:transparent;border:2px dashed #F1F5F9;
  `:p.$active?`
    /* 우선순위 번호 = 단순 순서 표시 (danger 아님). 빨강 → Primary Teal 로 변경.
       빨강은 overdue·delete·error 같은 실제 위험에만 남김 (시각 위계 회복). */
    color:#FFF;background:#14B8A6;border:2px solid #14B8A6;
    &:hover{background:#0D9488;border-color:#0D9488;}
  `:`
    color:#CBD5E1;background:transparent;border:2px dashed #E2E8F0;
    &:hover{border-color:#14B8A6;color:#14B8A6;}
  `}
`;
const PrioEmpty=styled.span`display:block;width:6px;height:6px;border-radius:50%;background:#E2E8F0;`;
const EstWrap=styled.span<{$flash?:boolean}>`
  position:relative;display:inline-flex;align-items:center;
  ${p=>p.$flash?'background:#D1FAE5;border-radius:5px;animation:estFlash 1.2s ease-out;':''}
  @keyframes estFlash{0%{background:#A7F3D0;}100%{background:transparent;}}
`;
// 실제시간 셀 wrap — 진행 중 dot 표시용
const ActWrap=styled.span`position:relative;display:inline-flex;align-items:center;gap:5px;min-width:0;`;
// 진행 중 라이브 dot — 작업 중 (status=in_progress) 일 때 actual_hours 옆 (Apple Watch 스톱워치 패턴)
//
// ★ 운영 신고(Irene 2026-08-24) — "실제 시간 옆에 잘려서 보이지 않는 빨강색 깜빡이는 뭐야? 보이지도 않아."
//   원인 둘:
//   ① `position:absolute; right:-6px` 로 **부모 박스 밖**에 찍혀, 열의 overflow 에 그대로 잘렸다.
//      → 흐름 안(inline-flex 형제)으로 넣고 부모 gap 으로 띄운다. 잘릴 자리가 없어진다.
//   ② `aria-hidden="true"` + 6px 점이라 **무엇을 뜻하는지 알 방법이 없었다.**
//      → aria-hidden 제거 + role/aria-label 부여. 마우스를 올리면 "진행 중" 이라고 말한다.
const InProgressDotMini=styled.span`
  flex-shrink:0;
  width:7px;height:7px;border-radius:50%;background:#DC2626;
  animation:actPulse 1.4s ease-in-out infinite;
  @keyframes actPulse{0%,100%{opacity:1;transform:scale(1);}50%{opacity:0.45;transform:scale(0.78);}}
  @media (prefers-reduced-motion: reduce){animation:none;}
`;
const AiSparkBtn=styled.button`
  position:absolute;right:-2px;top:50%;transform:translateY(-50%);
  width:14px;height:14px;
  display:inline-flex;align-items:center;justify-content:center;
  background:transparent;border:none;border-radius:50%;
  color:#F43F5E;cursor:pointer;padding:0;
  opacity:0.55;transition:opacity 0.15s,background 0.15s;
  &:hover{opacity:1;background:#FFF1F2;}
  &:disabled{cursor:wait;}
  &:focus-visible{outline:1px solid rgba(244,63,94,0.5);outline-offset:1px;}
`;
// AI 자동 예측 값 옆 inline ✨ 배지 — 사용자 미확정 표시 (회색 italic NumInput 와 짝)
const AiInlineBadge=styled.span`
  position:absolute;right:-2px;top:50%;transform:translateY(-50%);
  width:12px;height:12px;
  display:inline-flex;align-items:center;justify-content:center;
  color:#F43F5E;opacity:0.65;pointer-events:none;
`;
const NumInput=styled.input<{$ai?:boolean}>`
  width:54px;text-align:center;font-size:0.8125rem;font-weight:600;
  color:${p=>p.$ai?'#94A3B8':'#0F172A'};
  font-style:${p=>p.$ai?'italic':'normal'};
  border:1px solid transparent;background:transparent;padding:3px 2px;border-radius:5px;
  -moz-appearance:textfield;
  &:focus{outline:none;background:#F0FDFA;border-color:#14B8A6;color:#0F172A;font-style:normal;}
  &::placeholder{color:#CBD5E1;}
  &::-webkit-outer-spin-button,&::-webkit-inner-spin-button{
    -webkit-appearance:inner-spin-button;opacity:0.55;height:18px;cursor:pointer;
  }
  &:hover::-webkit-inner-spin-button,&:focus::-webkit-inner-spin-button{opacity:1;}
  &:disabled{
    color:#94A3B8;
    background:#F1F5F9;
    border:1px dashed #E2E8F0;
    cursor:not-allowed;
    font-weight:500;
  }
  &:disabled::-webkit-outer-spin-button,&:disabled::-webkit-inner-spin-button{display:none;}
`;

const SliderWrap=styled.div<{$disabled?:boolean}>`
  /* gap 6→3: 그래프와 % 를 더 붙여 폭을 줄인다 (Irene 2026-08-24) */
  display:flex;align-items:center;gap:3px;width:100%;position:relative;
  ${p=>p.$disabled && `opacity:0.5;cursor:not-allowed;`}
`;
// #78 — 좁은 화면(≤1280px)에선 가로 라인그래프·슬라이더 숨기고 % 만 남겨 업무명 공간 확보
// 진행 칸이 좁아지면(목록 폭 기준 compact — useTableColumns) 막대를 접고 % 만
const SliderTrack=styled.div`flex:1;height:6px;background:#F1F5F9;border-radius:3px;overflow:hidden;[data-compact='1'] &{display:none;}`;
const SliderFill=styled.div<{$w:number;$color:string}>`height:100%;width:${p=>p.$w}%;background:${p=>p.$color};border-radius:3px;`;
const SliderRange=styled.input`position:absolute;left:0;top:-4px;width:calc(100% - 29px);height:18px;opacity:0;cursor:pointer;&:disabled{cursor:not-allowed;}[data-compact='1'] &{display:none;}`;
// % 는 입력 필드가 아니라 표시값이라 작게 — 남는 폭은 업무명·담당자로 간다 (Irene 2026-08-24)
const SliderPct=styled.span`font-size:0.6875rem;font-weight:700;color:#475569;min-width:26px;text-align:right;[data-compact='1'] &{min-width:0;width:100%;text-align:center;}`;

const DateTrigger=styled.button<{$color?:string;$empty?:boolean}>`
  width:100%;padding:4px 6px;font-size:0.75rem;font-weight:600;
  background:transparent;border:1px solid transparent;border-radius:6px;cursor:pointer;
  white-space:nowrap;font-family:inherit;text-align:left;
  color:${p=>p.$empty?'#CBD5E1':p.$color==='overdue'?'#DC2626':p.$color==='today'?'#EA580C':'#64748B'};
  ${p=>p.$color==='overdue'&&!p.$empty?'background:#FEF2F2;':p.$color==='today'&&!p.$empty?'background:#FFF7ED;':''}
  &:hover{border-color:#14B8A6;color:#0F766E;}
`;

const EmptyFull=styled.div`display:flex;align-items:center;justify-content:center;height:100vh;color:#94A3B8;`;
/* [+ 업무 추가] 는 공용 `components/Common/headerCta` 로 옮겼다 (2026-09-14) — 높이 36 만 이 화면 값이다
   (머리줄의 다른 컨트롤이 36 이라 여기만 32 로 낮추면 줄이 들쭉날쭉해진다). 색·모서리·hover 는 공용 값. */
/* 인라인 추가 (표 하단 새 행) — 표와 자연스럽게 연결되도록 좌우 margin 만 적용 */
// 반복 옵션 펼침 (inline 폼 전용 컴팩트 행)
// 빈 상태 — 명시적으로 flex column 안에서 가운데 정렬. 부모(LeftPanel) 의 남은 공간 모두 차지.
const EmptyCenterWrap=styled.div`flex:1;display:flex;align-items:center;justify-content:center;min-height:50vh;width:100%;`;
const MoreRowsNotice=styled.div`padding:14px 12px;text-align:center;color:#94A3B8;font-size:0.75rem;`;
const CapNotice=styled.div`margin:8px 12px;padding:8px 12px;border-radius:8px;background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;font-size:0.75rem;line-height:1.5;`;
/* 우측 패널 추가 폼 — 박스 없이 패널 padding 안에 직접 배치 (박스 안 박스 금지) */
// 행별 그룹: row1=프로젝트/담당자, row2=기간/예측+AI. 모바일에서는 wrap.
const RecurChip=styled.span<{$iconOnly?:boolean}>`display:inline-flex;align-items:center;gap:4px;padding:${p=>p.$iconOnly?'2px 4px':'2px 8px'};font-size:0.6875rem;font-weight:600;color:#0F766E;background:#CCFBF1;border-radius:10px;line-height:1.5;flex-shrink:0;`;
// 반복 아이콘 — "매주 토" 라벨 앞 (텍스트 "반복" 대신 회전 화살표 아이콘)
const RecurIcon=styled.svg`width:11px;height:11px;flex-shrink:0;`;
// Custom recurrence modal
const ViewToggle=styled.div`display:inline-flex;gap:2px;padding:2px;background:#F1F5F9;border-radius:8px;margin-left:auto;`;
const ViewBtn=styled.button<{$active:boolean}>`padding:6px 10px;background:${p=>p.$active?'#FFFFFF':'transparent'};color:${p=>p.$active?'#0F766E':'#94A3B8'};border:none;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;box-shadow:${p=>p.$active?'0 1px 2px rgba(0,0,0,0.06)':'none'};transition:background 0.15s;&:hover{background:${p=>p.$active?'#FFFFFF':'#E2E8F0'};color:#0F766E;}@media(max-width:380px){padding:6px 7px;}`;
/* 연회색 알약 탭은 공용이다 — Q sale 도 같은 것을 쓴다(components/Common/segmentedToggle) */
const ScopeToggle=styled(SegmentedToggle)`@media(max-width:640px){display:none;}`;
const ScopeMobileWrap=styled.div`display:none;min-width:100px;@media(max-width:640px){display:block;}@media(max-width:380px){min-width:92px;}`;

// ── Kanban ──
const KanbanBoard=styled.div`
  display:grid;
  grid-auto-flow:column;
  grid-auto-columns:minmax(240px,1fr);
  gap:12px;
  padding:16px 14px;
  overflow-x:auto;
`;
const KanbanColumn=styled.div`display:flex;flex-direction:column;gap:8px;min-width:220px;`;
const KanbanColHeader=styled.div`display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-radius:8px;font-size:0.75rem;font-weight:700;`;
const KanbanCount=styled.span`font-size:0.6875rem;font-weight:600;opacity:0.8;`;
const KanbanColBody=styled.div`display:flex;flex-direction:column;gap:8px;min-height:40px;`;
const KanbanHoldReason=styled.div`font-size:0.6875rem;line-height:1.4;color:#9A3412;margin-top:2px;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const KanbanCard=styled.div<{$delayed?:boolean;$done?:boolean;$selected?:boolean}>`
  position:relative;
  background:#FFFFFF;
  border:1px solid ${p=>p.$selected?'#F43F5E':'#E2E8F0'};
  border-radius:8px;
  padding:10px 12px;
  cursor:pointer;
  transition:box-shadow 0.15s,border-color 0.15s;
  opacity:${p=>p.$done?0.6:1};
  ${p=>p.$selected?'box-shadow:inset 3px 0 0 #F43F5E;':''}
  &:hover{box-shadow:${p=>p.$selected?'inset 3px 0 0 #F43F5E,0 4px 12px rgba(244,63,94,0.12)':'0 4px 12px rgba(15,23,42,0.08)'};border-color:${p=>p.$selected?'#F43F5E':'#CBD5E1'};}
`;
/* 자리를 차지하는 float — 떠 있으면(absolute) 제목 첫 줄을 덮는다. 제목·프로젝트 줄이 딱지 폭만큼 저절로 비킨다 */
const KanbanDelayBadge=styled.span`float:right;margin:-4px -4px 0 6px;padding:1px 6px;font-size:0.5625rem;font-weight:700;color:#B91C1C;background:#FEE2E2;border-radius:4px;letter-spacing:0.3px;`;
const KanbanProject=styled.div`overflow-wrap:anywhere;font-size:0.625rem;font-weight:600;color:#64748B;text-transform:uppercase;letter-spacing:0.3px;margin-bottom:4px;`;
const KanbanTitle=styled.div`overflow-wrap:anywhere;font-size:0.8125rem;font-weight:600;color:#0F172A;line-height:1.4;margin-bottom:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;`;
const KanbanMeta=styled.div`display:flex;flex-wrap:wrap;gap:4px;align-items:center;`;
const KanbanRoleRow=styled.div`display:flex;align-items:center;gap:6px;margin-bottom:6px;`;
const KanbanRoleBadge=styled.span<{$role:string}>`
  display:inline-block;padding:1px 6px;font-size:0.625rem;font-weight:700;border-radius:4px;
  ${p=>p.$role==='assignee'?'background:#CCFBF1;color:#0F766E;':''}
  ${p=>p.$role==='reviewer'?'background:#FEF3C7;color:#92400E;':''}
  ${p=>p.$role==='requester'?'background:#E0E7FF;color:#3730A3;':''}
  ${p=>p.$role==='observer'?'background:#F1F5F9;color:#64748B;':''}
`;
const KanbanStatusText=styled.span`font-size:0.6875rem;color:#64748B;`;
const KanbanDue=styled.span<{$overdue?:boolean}>`font-size:0.6875rem;font-weight:600;color:${p=>p.$overdue?'#DC2626':'#64748B'};margin-left:auto;`;
const KanbanProgress=styled.div`height:4px;background:#F1F5F9;border-radius:999px;overflow:hidden;margin-top:8px;`;
const KanbanProgressFill=styled.div`height:100%;background:linear-gradient(90deg,#14B8A6,#0D9488);border-radius:999px;transition:width 0.3s;`;
const KanbanEmpty=styled.div`text-align:center;padding:20px 10px;color:#CBD5E1;font-size:0.75rem;`;
const KanbanEmptyBoard=styled.div`
  grid-column:1 / -1;
  padding:60px 20px;
  text-align:center;
  color:#94A3B8;
  font-size:0.8125rem;
  background:#FFFFFF;
  border:1px dashed #E2E8F0;
  border-radius:12px;
`;
const ScopeBtn=SegmentedBtn;
const AssigneeBox=styled.div`display:flex;align-items:center;gap:2px;min-width:0;&>:first-child{flex:1 1 auto;min-width:0;}`;
const CollabMore=styled.span`flex:0 1 auto;min-width:0;overflow:hidden;font-size:0.6875rem;font-weight:600;color:#64748B;white-space:nowrap;`;
const NameChip=styled.span<{$type:'from'|'to'|'observer'|'review'}>`
  display:inline-block;margin-left:6px;padding:1px 7px;font-size:0.6875rem;font-weight:600;
  border-radius:10px;white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;vertical-align:middle;
  ${p=>p.$type==='from'?'color:#BE123C;background:#FFE4E6;':p.$type==='to'?'color:#0F766E;background:#CCFBF1;':p.$type==='review'?'color:#92400E;background:#FEF3C7;':'color:#64748B;background:#F1F5F9;'}
  ${p=>p.$type==='review'&&'flex-shrink:0;'} /* 역할 글자(«컨펌자»)는 이름과 달리 잘리면 뜻이 없다 — 긴 제목 쪽이 줄어든다 */
`;


// Right panel — Q Talk / Q docs 표준 EdgeHandle 패턴 (2026-05-18 통일)
// CollapsedStrip 은 0 폭 anchor — EdgeHandle 만 LeftPanel·RightPanel 경계에 노출.
// N+63 — 시인성·세련도 강화. 옛 8×60 회색 → 12×72 + 진한 색 + chevron 14×14 + hover 시 18×84 teal + nudge animation.
// 평소도 명확히 보이게, hover 시 확실한 affordance, focus ring 강화.
const RightPanel=styled.aside<{$w?:number;$overlay?:boolean}>`background:#FFF;border-left:1px solid #E2E8F0;display:flex;flex-direction:column;overflow:hidden;
  ${p=>p.$overlay?`
    position:fixed;right:0;bottom:0;
    /* 기준선은 theme/layout 의 조각 하나로 — 각자 쓰면 갈라진다(2026-09-06 전수조사). */
    ${belowTabs}
    width:${PANEL_WIDTH_CSS};
    z-index:50;
    box-shadow:-16px 0 40px rgba(15,23,42,0.14);
    animation:pqRpSlide 0.28s cubic-bezier(0.22,1,0.36,1);
    @keyframes pqRpSlide{from{transform:translateX(100%);}to{transform:translateX(0);}}
    padding-bottom:var(--pq-safe-bottom, 0px);
    @media (prefers-reduced-motion: reduce){animation:none;}
  `:`
    width:${p.$w||420}px;flex-shrink:0;position:relative;
    /* ★ 경계는 «미만» 이다 — usePanelStack 은 폭 >= 1366 을 3단(인라인 패널)으로 본다. max-width:1366 이면 정확히 1366px
       (흔한 노트북 폭)에서 패널만 사라지고 토글은 화면 가운데 떠서 표·업무 추가 폼을 덮었다(2026-10-20). */
    @media(max-width:${RIGHT_PANEL_INLINE_MIN - 0.02}px){display:none;}
  `}
`;
const RightPanelBackdrop=styled.div`position:fixed;left:0;right:0;bottom:0;${belowTabs}background:rgba(15, 23, 42, 0.08);-webkit-z-index:45;animation:pqRpFade 0.22s ease-out;@keyframes pqRpFade{from{opacity:0;}to{opacity:1;}}@media (prefers-reduced-motion: reduce){animation:none;}`;
const ResizeHandle=styled.div`position:absolute;top:0;left:-3px;width:6px;height:100%;cursor:col-resize;z-index:5;&:hover{background:rgba(20,184,166,0.2);}&:active{background:rgba(20,184,166,0.4);}`;
const RightHeader=styled.div`height:60px;padding:14px 20px;border-bottom:1px solid #E2E8F0;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;`;
const RightTitle=styled.h2`font-size:0.8125rem;font-weight:700;color:#0F172A;margin:0;letter-spacing:-0.1px;`;
const RightScroll=styled.div`flex:1;overflow-y:auto;overflow-x:hidden;min-width:0;&>*{min-width:0;max-width:100%;}&::-webkit-scrollbar{width:6px;}&::-webkit-scrollbar-thumb{background:#E2E8F0;border-radius:3px;}`;
const RSection=styled.div`border-bottom:1px solid #F1F5F9;padding:12px 14px;`;
const RSTitle=styled.h4`font-size:0.75rem;font-weight:700;color:#0F172A;margin:0 0 8px;`;
const CapFieldLabel=styled.div`font-size:0.625rem;color:#94A3B8;font-weight:600;margin-bottom:3px;`;
const CapFieldInput=styled.input`width:100%;padding:4px 6px;border:1px solid #E2E8F0;border-radius:6px;font-size:0.8125rem;font-weight:600;color:#0F172A;text-align:center;background:#FAFBFC;&:focus{outline:none;border-color:#14B8A6;background:#FFF;}`;
/* 가용시간 대시보드 — 큰 숫자 + 진행바 + 남은 시간 강조 (사용자: 탁월한 UI/UX) */
const CapDashboard=styled.div`display:flex;flex-direction:column;gap:10px;margin-bottom:12px;`;
const CapHeadline=styled.div`display:flex;align-items:baseline;justify-content:space-between;gap:10px;`;
const CapBigNum=styled.div`display:flex;align-items:baseline;gap:6px;`;
const CapTinyLabel=styled.span`font-size:0.6875rem;color:#94A3B8;font-weight:600;`;
const CapUsed=styled.span`font-size:1.5rem;font-weight:800;letter-spacing:-0.4px;`;
const CapSep=styled.span`font-size:1.125rem;color:#CBD5E1;font-weight:600;`;
const CapTotal=styled.span`font-size:0.9375rem;color:#64748B;font-weight:600;`;
const CapBarRow=styled.div`display:flex;align-items:center;gap:8px;`;
const CapBar=styled.div`flex:1;min-width:0;height:8px;background:#F1F5F9;border-radius:4px;overflow:hidden;`;
const CapBarPct=styled.span`flex-shrink:0;font-size:0.6875rem;font-weight:700;color:#0F766E;min-width:30px;text-align:right;`;
const CapBarFill=styled.div`height:100%;border-radius:4px;transition:width 0.25s ease,background 0.15s;`;
const CapOverChip=styled.span`
  flex-shrink:0;padding:2px 8px;border-radius:10px;
  font-size:0.6875rem;font-weight:700;color:#B91C1C;background:#FEE2E2;
`;
const CapDoneNote=styled.div`
  margin-top:4px; font-size:0.6875rem; color:#94A3B8; line-height:1.4;
`;
const CapRemainingRow=styled.div`display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#F8FAFC;border-radius:8px;`;
const CapRemainingLabel=styled.span`font-size:0.6875rem;color:#64748B;font-weight:600;`;
const CapRemainingValue=styled.span`font-size:0.9375rem;font-weight:700;letter-spacing:-0.2px;`;
const CapSettingsRow=styled.div`display:flex;flex-wrap:wrap;gap:6px;`;
const CapSettingsField=styled.div`flex:1;min-width:56px;`;
const CapFormulaHint=styled.div`margin-top:8px;font-size:0.6875rem;color:#94A3B8;font-weight:500;text-align:center;letter-spacing:-0.2px;`;
// WORK_FLOW §6 (U5) — 실측 참여율 제안 (은은하게)
const CapSuggest=styled.div`margin-top:6px;display:flex;align-items:center;justify-content:center;gap:8px;font-size:0.6875rem;color:#64748B;font-weight:600;cursor:help;`;
const CapSuggestBtn=styled.button`padding:2px 10px;font-size:0.6875rem;font-weight:700;color:#0F766E;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;cursor:pointer;transition:background 0.15s;&:hover{background:#CCFBF1;}`;
// WORK_FLOW §6 (U1) — 판정 칩 (EVM→일상어). good/warn/bad 3톤.
const VERDICT_TONE={good:{bg:'#F0FDFA',text:'#0F766E',dot:'#14B8A6'},warn:{bg:'#FFFBEB',text:'#B45309',dot:'#F59E0B'},bad:{bg:'#FEF2F2',text:'#B91C1C',dot:'#EF4444'}} as const;
const VerdictChip=styled.div<{$tone:'good'|'warn'|'bad'}>`display:inline-flex;align-items:center;gap:6px;margin-bottom:8px;padding:4px 10px;font-size:0.75rem;font-weight:700;border-radius:14px;letter-spacing:-0.2px;cursor:help;background:${p=>VERDICT_TONE[p.$tone].bg};color:${p=>VERDICT_TONE[p.$tone].text};`;
const VerdictDot=styled.span<{$tone:'good'|'warn'|'bad'}>`width:7px;height:7px;border-radius:50%;background:${p=>VERDICT_TONE[p.$tone].dot};`;
// WORK_FLOW §6 — 부하 구성(이월/신규) 표시
const CapBreakdown=styled.div`display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:4px 12px;padding:6px 0 2px;`;
const CapBreakItem=styled.span`display:inline-flex;align-items:center;gap:5px;font-size:0.6875rem;color:#64748B;font-weight:600;`;
const CapBreakDot=styled.span<{$carried?:boolean}>`width:7px;height:7px;border-radius:2px;background:${p=>p.$carried?'#94A3B8':'#14B8A6'};`;
const ChartSVG=styled.svg`width:100%;height:160px;display:block;`;
const EmptyChart=styled.div`padding:16px;text-align:center;color:#CBD5E1;font-size:0.6875rem;`;
// 운영 #300 — 그래프가 어느 집합·어느 기간을 그리는지 화면에 적는다.
//   이게 없으면 왼쪽 목록 숫자와 다를 때 사용자는 고장으로 읽는다(실제로 그렇게 신고됐다).
const ChartScopeHint=styled.div`margin-top:6px;font-size:0.65625rem;line-height:1.45;color:#94A3B8;`;
const Legend=styled.div`display:flex;gap:12px;margin-top:6px;`;
const LI=styled.div`display:flex;align-items:center;gap:3px;font-size:0.625rem;color:#64748B;font-weight:600;`;
const Dot=styled.span<{$c:string}>`width:7px;height:7px;border-radius:50%;background:${p=>p.$c};`;
const DashDot=styled.span<{$c:string}>`width:14px;height:0;border-top:2px dashed ${p=>p.$c};flex-shrink:0;`;
// WORK_FLOW §6 (U4) — 되돌림 마커 범례 (▽ 주황)
const RevertTri=styled.span`width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-top:6px solid #F59E0B;flex-shrink:0;`;
const PPRow=styled.div`display:flex;align-items:center;gap:8px;& + &{margin-top:6px;}`;
const PPName=styled.span`font-size:0.6875rem;color:#0F172A;font-weight:500;min-width:60px;max-width:100px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
const PPTrack=styled.div`flex:1;height:5px;background:#F1F5F9;border-radius:3px;overflow:hidden;`;
const PPFill=styled.div<{$w:number}>`height:100%;width:${p=>p.$w}%;background:#14B8A6;border-radius:3px;`;
const PPPct=styled.span`font-size:0.6875rem;font-weight:700;color:#475569;min-width:28px;text-align:right;`;
const IssueCard=styled.div`padding:6px 8px;background:#F8FAFC;border-radius:6px;border-left:2px solid #F43F5E;& + &{margin-top:4px;}`;
const NoteCard=styled.div<{$internal?:boolean}>`padding:6px 8px;background:#F8FAFC;border-radius:6px;border-left:2px solid ${p=>p.$internal?'#0284C7':'#94A3B8'};& + &{margin-top:4px;}`;
// 프로젝트 태그 — 흰 배경 + 포인트(코랄) 글자·테두리. 회색 배경이 코랄 카드 위에서 안 보이던 것 개선(Irene).
const IProjTag=styled.span`padding:1px 6px;background:#FFFFFF;color:#E11D48;border:1px solid #FECDD3;font-size:0.5625rem;font-weight:700;border-radius:999px;margin-right:4px;`;

// Detail slide-over
const CommentItem=styled.div`padding:8px 10px;background:#F8FAFC;border-radius:8px;& + &{margin-top:6px;}`;
const CommentHead=styled.div`display:flex;gap:8px;align-items:baseline;font-size:0.6875rem;color:#64748B;margin-bottom:3px;& strong{color:#0F172A;font-weight:600;}`;
const CommentBody=styled.div`font-size:0.75rem;color:#1E293B;line-height:1.4;white-space:pre-wrap;`;
// Candidate card (전체업무 탭)
const CandCard=styled.div`padding:8px 10px;background:#FFF1F2;border:1px solid #FECDD3;border-radius:8px;& + &{margin-top:6px;}`;
const CandTitle=styled.div`font-size:0.75rem;font-weight:600;color:#9F1239;margin-bottom:4px;`;

// Period row (right panel)

// Detail button on task row
const IBody=styled.div`font-size:0.75rem;color:#1E293B;line-height:1.4;`;
const IMeta=styled.div`font-size:0.625rem;color:#94A3B8;margin-top:2px;`;

// ─── Phase C: 워크플로우 상세 UI ───
// 액션 버튼 — COLOR_GUIDE 준수 (Primary/Secondary/Danger 3톤으로 통일)
// 범위 입력을 진행바처럼 보이게 — 트랙 위에 fill(teal) + 작은 thumb
