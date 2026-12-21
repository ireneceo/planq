// 업무 상세 드로어 — 오버레이(position:fixed) 패널.
// QTaskPage / QProjectDetailPage 양쪽에서 공용. 단일 taskId 를 받아 상세 + 워크플로우
// (리뷰어/히스토리/댓글/첨부/리치 본문) 를 자체 로드·편집.
import { sameHours } from '../../utils/hours';
import HistoryNote, { type HistoryNoteFields } from '../Common/HistoryNote';   // 자동 기록 «설명 줄» 고치기(docs/HISTORY_OVERRIDE_DESIGN.md)
import { useCloseOnTabStripClick } from '../../hooks/useCloseOnTabStripClick';
// 연결 입력 문구는 한 곳에서 온다 (화면마다 적으면 갈라진다)
import { CONNECT_PROMPT } from '../../components/Common/connectPrompts';
import DetailFallback from '../Common/DetailFallback';
import { useCueAgentEnabled } from '../../hooks/useCueAgentEnabled';
import { CueTaskSection } from '../CueAgent/lazy';
import { isOtherWorkspace } from '../../utils/workspaceMatch';
import type { DetailStatus } from '../../hooks/useDetailResource';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { backButtonLook, BackChevron } from '../Layout/PanelHeader';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import FloatingMenu from '../Common/FloatingMenu';
import { renderTextWithLinks as linkify } from '../../utils/linkify';
import { apiFetch, useAuth, isImpersonatingNow } from '../../contexts/AuthContext';
import { onFlushPendingSaves } from '../../services/pendingSaves';
import { keepaliveJson } from '../../services/keepaliveFetch';
import { draftStorageKey, readDraftRecord, writeDraftRecord, clearDraftRecord } from '../../services/draftStore';
import { formatDate } from '../../utils/dateFormat';
import { reviewerSeenSuffix, revisionSeenText } from './reviewSeen';
import { SUBMIT_FROM } from './popoutQuickAction';
import { TASK_SUBMIT_OPEN_EVENT } from './useRowSubmit';
import { onSocket } from '../../services/socket';
import CalendarPicker from '../Common/CalendarPicker';
import SingleDateField from '../Common/SingleDateField';
import PlanQSelect from '../Common/PlanQSelect';
import { type TaskTagLite } from './TagChips';
// #290 — 팝아웃 창 식별. 뷰포트 폭으로 나누면 진짜 폰과 구별되지 않는다(폰엔 이 표식이 없다).
import { isPopoutWindow } from '../../utils/popout';
import TagPicker from './TagPicker';
import IdentityContext from '../Common/IdentityContext';
import PartnerKindBadge from '../Common/PartnerKindBadge';
import RichEditor from '../Common/RichEditor';
import FocusBlock, { useFocusBlock, FocusBlockToggle } from '../Common/FocusBlock';
import ShareModal from '../Common/ShareModal';
import VisibilityChip from '../Common/VisibilityChip';
import VisibilityChangeModal from '../Common/VisibilityChangeModal';
import SecurityLevelBadge, { useSecurityLevelLabel } from '../Common/SecurityLevelBadge';
import ConfirmDialog from '../Common/ConfirmDialog';
import ActionButton from '../Common/ActionButton';
import DrawerFooter from '../Common/DrawerFooter';
import AutoSaveField from '../Common/AutoSaveField';
import { StatusGlyph } from '../Common/Icons';
import {
  buildPresetRRule, buildCustomRRule, parseRRule, presetLabelMap, SELECTABLE_PRESETS,
  formatRRuleLabel,
  type RecurPreset, type RecurEndType, type RecurCustomUnit,
} from '../../utils/recurrence';
import type { TFunction } from 'i18next';
import AttachmentField from '../Common/AttachmentField';
import { useDraftText, useDraftKey } from '../../hooks/useDraftText';
import DraftRestoredNote from '../Common/DraftRestoredNote';
import CueTip from '../Common/CueTip';
import TaskFocusBar from '../Focus/TaskFocusBar';
import DeliverableHistory from './DeliverableHistory';
import TaskAttachments from './TaskAttachments';
import PostPreviewModal from '../Docs/PostPreviewModal';
import RelatedTasksSection from './RelatedTasksSection';
import TaskFlowLine, { BatonAddButton } from './baton/TaskFlowLine';
import TaskActionItemsSection from './TaskActionItemsSection';
import CommentContextTag from './CommentContextTag';
import DescriptionAttachments from './DescriptionAttachments';
import { STATUS_COLOR, displayStatus, getStatusLabel, statusOptionsFor, type StatusCode } from '../../utils/taskLabel';
import { useFocusControl } from '../../hooks/useFocusControl';
import { LiveStatusText } from './TaskRowFocusCell';
import { getRoles, primaryPerspective } from '../../utils/taskRoles';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { CheckIcon } from '../Common/Icons';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import AttachmentList from '../Common/AttachmentList';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { BP } from '../../theme/breakpoints';
import SeriesScopeDialog, { type SeriesScope } from './SeriesScopeDialog';
import { isSeriesTask, needsSeriesScope } from '../../utils/taskSeries';
import { isEnterAction } from '../../utils/imeKey';
import { orderProjectsForMe } from '../../utils/projectOrder';
import { StarGlyph } from '../../components/Common/StarToggle';
import TaskWorkstreamSelect, { useProjectWorkstreams } from './TaskWorkstreamSelect';
import TaskWatcherSelect from './TaskWatcherSelect';
import AssigneeOffHoursHint from './AssigneeOffHoursHint';
import TaskCollaboratorsField, { type CollaboratorRow } from './TaskCollaboratorsField';
import { useOptionalFields, AddFieldMenu, OPT_ORDER, type OptKey } from './TaskDetailOptionalFields';
import { MetaLock } from './metaLock';
import TaskOutputKindsField from './TaskOutputKindsField';
import TaskReminderField from './TaskReminderField';
import PersonName, { withPersonName } from '../Common/PersonName';
import { ToProduceLine } from './OutputKindChips';
import type { OutputKindLite } from './outputKindLabel';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

export interface DrawerTaskPatch {
  id: number;
  title?: string;
  status?: string;
  description?: string | null;
  body?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  estimated_hours?: number | null;
  actual_hours?: number | null;
  progress_percent?: number;
  is_milestone?: boolean;
}


interface DrawerOrgUnit { id: number; name: string; name_en?: string | null }
export interface DrawerMemberOption { user_id: number; name: string; department?: DrawerOrgUnit | null; team?: DrawerOrgUnit | null; }
// D2-b (#66) — 프로젝트 참여 외부 파트너(user 계정 client) 후보. picker 에서 멤버와 합쳐 노출 + 유형 배지.
export interface DrawerExternalOption { user_id: number; name: string; kind: string; company_name?: string | null; }

interface CommentAttach {
  id: number;
  stored_name?: string;
  original_name: string;
  file_size: number;
  mime_type: string | null;
}
interface CommentRow {
  id: number;
  content: string;
  createdAt?: string;
  /** 저장·소켓 응답은 snake_case 로 온다 — 둘 다 받는다 (아래 rowAt) */
  created_at?: string;
  author?: { id?: number; name: string };
  attachments?: CommentAttach[];
  /** 확인 요청·승인·수정 요청과 함께 남긴 글인지 — 서버 services/taskCommentContext 가 싣는다 */
  context?: string | null;
  /** 사유를 비운 수정 요청이 가리키는 «위 댓글»(#466) — 서버 taskCommentContext 가 계산해 싣는다 */
  ref_comment_id?: number | null;
  kind?: string;
}

/** 행 시각을 **한 곳**에서 읽는다 — 이 저장소는 같은 값에 두 이름이 있다(중첩 조회는
 *  `createdAt`, 최상위 저장·소켓·일부 라우트는 `created_at`). 한쪽만 읽어서 두 번 샜다:
 *  ①새 댓글의 시각이 빈 값이 되고, 빈 문자열이 모든 날짜보다 작아 **정렬 맨 위로** 올라갔다
 *  (2026-09-25 신고) ②히스토리 시각이 **2026-04-25 부터 빈칸**이었다.
 *  서버도 두 이름을 함께 싣지만(`dev-backend/utils/rowTimestamps.js`) 옛 응답·옛 캐시를
 *  위해 화면도 둘을 읽는다. 새 시각 표시를 넣을 때도 이 함수를 쓴다. */
const rowAt = (r: { createdAt?: string; created_at?: string } | null | undefined): string =>
  (r && (r.createdAt || r.created_at)) || '';
interface ReviewerRow {
  id: number; user_id: number; state: 'pending'|'approved'|'revision';
  is_client: boolean; reverted_once: boolean; action_at: string | null;
  seen_at?: string | null; seen_tracked?: boolean | number | null;   // «열어봄»(docs/TASK_REVIEW_SEEN_DESIGN.md) — 고객 응답엔 없음
  user?: { id: number; name: string };
}
/** 참조자(2026-10-27) — 상태 없음. 보기·댓글·첨부만 */
interface WatcherRow { id: number; user_id: number; user?: { id: number; name: string } }
interface HistoryRow extends HistoryNoteFields {
  id: number; event_type: string; from_status: string | null; to_status: string | null;
  actor_user_id: number | null; actor_role: string | null; target_user_id: number | null;
  round: number | null;
  /** 서버는 `created_at` 으로 보낸다 — 둘 다 받는다 (rowAt) */
  createdAt?: string; created_at?: string;
  actor?: { id: number; name: string }; target?: { id: number; name: string };
}
type CueKind = 'summarize' | 'draft_reply' | 'categorize' | 'research';
interface CueSource { type: 'conversation' | 'post' | 'kb_document' | 'meeting'; id: number; label: string; }
// #90 — 자동추출 업무의 원본(출처) 링크 (대화/메일/노트)
interface SourceRef { type: 'conversation' | 'email' | 'meeting'; id: number; label: string; route: string | null; }
// 2026-12-20 — kind 는 Cue 가 진행하지 못한 업무(권한 거부)에서 null 이다. 사유는 묶음(group) 키로만 그린다
//   (서버 services/cueTaskNotice.GROUPS · 원문 오류 문장은 응답에 없다).
type CueStallGroup = 'principal' | 'limit' | 'no_content' | 'no_conversation' | 'conversation_access' | 'temporary' | 'closed' | 'none';
interface CueMeta {
  kind: CueKind | null;
  context_ref: Record<string, unknown> | null;
  sources: CueSource[];
  last_event: {
    action: string;
    at: string;
    reason_code: string | null;
    group: CueStallGroup | null;
  } | null;
}
interface TaskDetail {
  id: number; title: string; description: string | null; body: string | null;
  revision_seen_at?: string | null;   // 수정요청 뒤 담당자 «열어봄» — 고객 응답엔 없음
  status: string; priority_order: number | null;
  // #250 — 서버가 이름 사전순으로 실어 보낸다. 편집은 PUT /api/tasks/:id/tags 전용 경로.
  tags?: TaskTagLite[] | null;
  output_kinds?: OutputKindLite[] | null;   // 만들 산출물(docs/TASK_DELIVERABLES_DESIGN.md) — 상세 응답이 싣는다
  /** #353 ⑤ 중요도. 주간 랭킹 priority_order 와 **다른 것** — 이름을 갈라 뒀다. */
  priority_level?: 'low' | 'normal' | 'high' | 'urgent' | null;
  reminder_minutes?: number | null;   // 마감 알림(2026-12-15) — 고객 응답엔 없다
  // 공개 범위·보안등급(2026-10-12) — 문서와 같은 두 축. 고객 응답에는 키가 없다.
  vlevel?: 'L1' | 'L2' | 'L3' | 'L4';
  target_member_ids?: number[] | null;
  security_level?: 'general' | 'internal' | 'confidential';
  /** 일반 밖 업무에서 이름이 박혀 계속 보는 고객(멤버 응답에만 · 2026-12-01) */
  named_clients?: Array<{ user_id: number; name: string | null }>;
  start_date: string | null; due_date: string | null;
  estimated_hours: number | null; actual_hours: number; progress_percent: number;
  // 시스템 자동 vs 사용자 입력 시그널 — 'ai'/'auto' 면 회색 italic, 'user' 면 검정 (사이클 N+6)
  latest_estimation_source?: 'ai' | 'user' | null;
  actual_source?: 'auto' | 'user' | null;
  source?: string; created_via?: string | null; request_by_user_id?: number | null; request_ack_at?: string | null;
  created_at?: string | null;
  // #206 보류 — hold_prev_status 는 서버 내부 복귀용이라 UI 가 읽지 않는다. 사유만 배너에 표시.
  hold_reason?: string | null;
  review_round?: number | null; review_policy?: 'all'|'any';
  /** #466 — 내가 사유를 비우면 가리킬 이번 라운드 내 댓글(없으면 null = 사유 필수). 서버 한 술어 */
  my_revision_ref_comment_id?: number | null;
  assignee_id: number | null; created_by: number; project_id: number | null;
  workstream_id?: number | null;
  is_milestone?: boolean;
  cue_kind?: CueKind | null;
  cue_context_ref?: Record<string, unknown> | null;
  cue_meta?: CueMeta | null;
  source_ref?: SourceRef | null;
  Project?: { id: number; name: string } | null;
  assignee?: { id: number; name: string } | null;
  requester?: { id: number; name: string } | null;
  creator?: { id: number; name: string } | null;
  comments?: CommentRow[];
  daily_progress?: { snapshot_date: string; progress_percent: number; actual_hours: number; estimated_hours: number | null }[];
  recurrence_rule?: string | null;
  /** #349 — 미수행 회차 정책. carry(기본) = 남긴다 / auto_skip = 지난 회차 자동 마감 */
  miss_policy?: 'carry' | 'auto_skip' | null;
  recurrence_parent_id?: number | null;
  /** 회차(인스턴스)에서만 채워진다 — 규칙은 시리즈 부모의 것이라 서버가 같이 내려준다.
   *  회차에도 같은 반복 설정 UI 를 그리기 위한 값이다(회차 자신의 recurrence_rule 은 항상 null). */
  series_recurrence_rule?: string | null;
  /** 시리즈 첫 회차일 — RRULE 의 기준일(DTSTART). 회차 날짜로 규칙을 다시 만들면 시리즈가 통째로 옮겨간다. */
  series_due_date?: string | null;
  /** 못 한 회차 정책 — **시리즈 값**이다. 회차 자신의 `miss_policy` 는 아무도 읽지 않는다
   *  (정리 엔진은 부모 것만 본다). 회차에서는 반드시 이 값을 보여주고 이 값을 고쳐야 한다. */
  series_miss_policy?: 'carry' | 'auto_skip' | null;
}

export interface DrawerProjectOption { id: number; name: string; my_pinned_at?: string | null; }

export interface TaskDetailDrawerProps {
  taskId: number;
  bizId: number;
  myId: number;
  todayStr: string;
  members: DrawerMemberOption[];
  // 프로젝트 변경 옵션 — 호출 측에서 가지고 있으면 전달, 없으면 drawer 가 자체 fetch.
  projects?: DrawerProjectOption[];
  width?: number;
  onWidthChange?: (w: number) => void;
  onClose: () => void;
  onPatch?: (patch: DrawerTaskPatch) => void;
  onRefresh?: () => void;
  // N+63 — 복사 후 새 task drawer 자동 전환 (parent 가 URL ?task= 변경)
  onDuplicated?: (newTaskId: number) => void;
}

// 사이클 N+6: reviewer 0명이면 reviewing/revision_requested 단계 자체가 노출되지 않음.
// 백엔드 PUT 도 같은 가드 (no_reviewers_assigned 400) — 양쪽 동시 적용으로 모순 0.
// 보류 확정 → 드로어 재마운트 사이에 살아남아야 하는 유일한 상태.
//   컴포넌트 밖에 두는 이유는 위 actHold 주석 참조. 소비 즉시 비워 다음에 연 다른 업무의
//   포커스를 훔치지 않게 한다(2차 시도에서 실제로 발생했던 부작용).
let pendingResumeFocusTaskId: number | null = null;

const TaskDetailDrawer: React.FC<TaskDetailDrawerProps> = ({
  taskId, bizId, myId, todayStr, members, projects: projectsProp,
  width, onWidthChange, onClose, onPatch, onRefresh, onDuplicated,
}) => {
  const { t, i18n } = useTranslation('qtask');
  const { t: tc } = useTranslation('common');   // 연결 문구 정본
  // «지금 작업중» 판정 — 목록·팝아웃과 같은 훅 하나(2026-10-27 Fable 설계 A). 칩 글자만 쓴다.
  const focusLive = useFocusControl({ businessId: bizId, myId });
  const cueAgentOn = useCueAgentEnabled();
  // 댓글 첨부 이미지 라이트박스 — 한 댓글의 이미지들이 갤러리로 묶임
  // 문서 첨부 미리보기 — 화면 전체를 갈아끼우지 않고 그 문서만 연다.
  const [docPreview, setDocPreview] = useState<{ id: number; title: string } | null>(null);
  // 프로젝트 옵션 — props 우선, 없으면 자체 fetch (TodoPage / QCalendarPage 같은 호출 측 호환)
  const [projectsFetched, setProjectsFetched] = useState<DrawerProjectOption[]>([]);
  React.useEffect(() => {
    if (projectsProp || !bizId) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await apiFetch(`/api/projects?business_id=${bizId}&status=active`);
        const j = await r.json();
        if (!cancelled && j.success && Array.isArray(j.data)) {
          setProjectsFetched(orderProjectsForMe(j.data as Array<{ id: number; name: string; my_pinned_at?: string | null; my_sort_order?: number | null }>).map((p) => ({ id: p.id, name: p.name, my_pinned_at: p.my_pinned_at ?? null })));
        }
      } catch { /* ignore — 프로젝트 변경 셀이 비어 있을 뿐 */ }
    })();
    return () => { cancelled = true; };
  }, [projectsProp, bizId]);
  const projects = projectsProp ?? projectsFetched;
  const { user, hasRole } = useAuth();
  const navigate = useNavigate();
  const drawerRef = useRef<HTMLElement>(null);
  useBodyScrollLock(!!taskId);
  useEscapeStack(!!taskId, onClose);
  // 뒤로 가기 = 업무 상세 닫기 (#437). 주소로 연 경우(?task=)는 훅이 알아서 비킨다.
  useBackToClose(!!taskId, onClose);
  useCloseOnTabStripClick(!!taskId, onClose);   // 탭 막대 클릭도 «바깥»(덮개가 탭 아래부터라 못 받는다)
  // 이 인스턴스가 "보류 직후 재마운트된 것" 인지 마운트 시 한 번만 판정하고 즉시 소비한다.
  const resumeFocusRef = useRef<boolean | null>(null);
  if (resumeFocusRef.current === null) {
    resumeFocusRef.current = pendingResumeFocusTaskId != null && pendingResumeFocusTaskId === taskId;
    if (resumeFocusRef.current) pendingResumeFocusTaskId = null;
  }
  useFocusTrap(drawerRef, !!taskId, resumeFocusRef.current ? '[data-testid="task-resume"]' : undefined);

  const [detailTask, setDetailTask] = useState<TaskDetail | null>(null);
  const [detailStatus, setDetailStatus] = useState<DetailStatus>('idle');
  // 다른 워크스페이스 업무를 id 로 열었을 때 그 워크스페이스 — 내용 대신 전환 안내(DetailFallback other_workspace)
  const [otherWsBizId, setOtherWsBizId] = useState<number | null>(null);
  // 업무 설명·결과물 «크게 쓰기» — 우측 480px 안에서 긴 글을 쓰기 답답한 칸만 화면 가운데 판으로(FocusBlock).
  const descFocus = useFocusBlock();
  const bodyFocus = useFocusBlock();
  // 다른 업무로 옮기면 크게 쓰기를 닫는다 — 판이 새 업무 위에 떠 있으면 어느 업무 글인지 헷갈린다.
  const detailIdForFocus = detailTask?.id;
  const { exit: descFocusExit } = descFocus; const { exit: bodyFocusExit } = bodyFocus;
  useEffect(() => { descFocusExit(); bodyFocusExit(); }, [detailIdForFocus, descFocusExit, bodyFocusExit]);
  const [weekFocusH, setWeekFocusH] = useState(0);  // WORK_FLOW §6-B — 이번 주 포커스 시간(이월 배너)
  // KNOWLEDGE_LOOP 축1 — 결과물 KB 저장 (Cue 리서치 결과 등 되먹임, 사람 게이트)
  const [kbSaving, setKbSaving] = useState(false);
  const [kbSaved, setKbSaved] = useState(false);
  const [kbErr, setKbErr] = useState(false);
  const [reviewers, setReviewers] = useState<ReviewerRow[]>([]);
  const [watchers, setWatchers] = useState<WatcherRow[]>([]);
  const [wfLoadedId, setWfLoadedId] = useState<number | null>(null);  // 컨펌자·참조·함께가 도착한 업무 — 도착 전엔 «+ 항목 추가» 를 안 그린다(깜빡임)
  const [collabs, setCollabs] = useState<CollaboratorRow[]>([]);  // 함께 하는 사람(workflow.collaborators — 2026-12-05)
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [reviewPolicy, setReviewPolicy] = useState<'all'|'any'>('all');

  // D2-b (#66) — 이 업무의 project 에 참여 중인 외부 파트너(담당자/컨펌자 후보).
  //   project 없으면 빈 배열(외부인은 프로젝트 스코프 필수 — 백엔드 assertAssignable 와 일치).
  const [externals, setExternals] = useState<DrawerExternalOption[]>([]);
  React.useEffect(() => {
    const pid = detailTask?.project_id;
    if (!pid || !bizId) { setExternals([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const r = await apiFetch(`/api/tasks/by-business/${bizId}/assignable-externals?project_id=${pid}`);
        const j = await r.json();
        if (!cancelled && j.success && Array.isArray(j.data)) {
          setExternals(j.data.map((e: { user_id: number; name: string; kind: string; company_name?: string | null }) => ({ user_id: e.user_id, name: e.name, kind: e.kind, company_name: e.company_name ?? null })));
        } else if (!cancelled) { setExternals([]); }
      } catch { if (!cancelled) setExternals([]); }
    })();
    return () => { cancelled = true; };
  }, [detailTask?.project_id, bizId]);

  // 추진과제 칸 — 프로젝트 업무 탭·캔버스와 같은 정본(project_workstreams)
  const projectWorkstreams = useProjectWorkstreams(detailTask?.project_id);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [aiEstLoading, setAiEstLoading] = useState(false);
  const [timeHintOpen, setTimeHintOpen] = useState(false);
  // Recurrence (정기업무) — 추가 폼과 동일 옵션
  const [recurEnabled, setRecurEnabled] = useState(false);
  const [recurPreset, setRecurPreset] = useState<RecurPreset>('weekly');
  const [recurEndType, setRecurEndType] = useState<RecurEndType>('never');
  const [recurEndCount, setRecurEndCount] = useState<string>('10');
  const [recurEndUntil, setRecurEndUntil] = useState<string>('');
  // custom 옵션은 추가 폼의 별도 모달에서 처리 — 상세에선 preset 만 (추후 보강 가능)
  const [recurCustomEvery] = useState<string>('1');
  const [recurCustomUnit] = useState<RecurCustomUnit>('week');
  // 반복의 정본 — 부모면 자기 규칙, 회차면 시리즈 규칙. 화면·저장이 **같은 값**을 본다.
  //   두 벌로 두면 회차에서 preset 이 늘 '반복 없음' 으로 보이고(회차엔 규칙이 없다),
  //   저장할 때는 또 다른 값을 기준으로 만들어 서로 어긋난다.
  const seriesRule = detailTask?.recurrence_rule ?? detailTask?.series_recurrence_rule ?? null;
  // RRULE 의 기준일은 **시리즈 첫 회차일**이다 — 이 회차의 마감일로 만들면 주기가 이 날짜로 이사한다.
  //   회차면 시리즈 첫 회차일, 그 외(부모·아직 반복 아닌 업무)는 자기 마감일.
  const recurAnchorDue = detailTask?.recurrence_parent_id
    ? (detailTask?.series_due_date ?? null)
    : (detailTask?.due_date ?? null);
  // detailTask 로드되면 기존 규칙 파싱 → 모든 recurrence state 복원 (격주 등 preset 유지)
  React.useEffect(() => {
    const parsed = parseRRule(seriesRule);
    setRecurEnabled(parsed.enabled);
    setRecurPreset(parsed.preset);
    setRecurEndType(parsed.endType);
    setRecurEndCount(String(parsed.endCount));
    setRecurEndUntil(parsed.endUntil || '');
  }, [detailTask?.id, seriesRule]);

  // 현재 폼 상태 → RRULE 문자열 (없으면 null) — 추가 폼의 buildCurrentRRule 와 동일 로직
  // overrides: setState 비동기 우회 — 새 값을 직접 전달
  const buildRecurRule = (
    dueDate: string | null,
    overrides?: { preset?: RecurPreset; endType?: RecurEndType; endCount?: string; endUntil?: string }
  ): string | null => {
    if (!recurEnabled || !dueDate) return null;
    const finalPreset = overrides?.preset ?? recurPreset;
    const finalEndType = overrides?.endType ?? recurEndType;
    const finalEndCount = overrides?.endCount ?? recurEndCount;
    const finalEndUntil = overrides?.endUntil ?? recurEndUntil;
    const end = {
      type: finalEndType,
      count: finalEndType === 'count' ? Number(finalEndCount) || 1 : undefined,
      until: finalEndType === 'until' ? finalEndUntil : undefined,
    };
    if (finalPreset === 'custom') return buildCustomRRule(Number(recurCustomEvery) || 1, recurCustomUnit, end);
    // 운영 #347 — 화면이 표현 못 하는 규칙(advanced)은 다시 만들지 않고 현재 규칙을 그대로 둔다.
    //   여기서 재빌드하면 BYSETPOS·다중 BYDAY 가 통째로 날아간다.
    if (finalPreset === 'advanced') return seriesRule || null;
    return buildPresetRRule(finalPreset, dueDate, end);
  };
  const [statusOpen, setStatusOpen] = useState(false);
  // #290 — 팝아웃 여부는 창 단위 불변값(sessionStorage). 렌더마다 재계산할 이유가 없다.
  const [isPopout] = useState(() => isPopoutWindow());
  // 2026-11-27 Irene «상단에 버튼들이 너무 많아서 보기가 어려운데» — 폰(≤640)도 팝아웃처럼 속성 칸을 요약 한 줄로 접는다
  //   (Fable 설계: 같은 접기를 그대로 · 기본 접힘 · 펼침 기억은 META_OPEN_KEY 그대로). 조건부 렌더라 CSS 가 아니라 폭 훅으로 가른다.
  const isPhone = useMediaQuery(`(max-width: ${BP.phone}px)`);
  const finePointer = useMediaQuery('(hover: hover) and (pointer: fine)');
  const optFields = useOptionalFields(detailTask?.id);
  const metaCollapsible = isPopout || isPhone;
  // 팝아웃에서 관리 필드 접힘 상태. 펼치면 그 창에서는 유지된다(매번 다시 펼치는 마찰 제거).
  const [metaOpen, setMetaOpen] = useState(() => { try { return sessionStorage.getItem(META_OPEN_KEY) === '1'; } catch { return false; } });
  const [openHistory, setOpenHistory] = useState(false);
  const [openDaily, setOpenDaily] = useState(false);

  // 운영 #367 — 쓰다 만 댓글은 업무별로 남는다. 드로어를 닫거나 다른 업무로 옮겨도
  //   그 업무로 돌아오면 되살아난다. (업무가 아직 안 정해졌으면 보존 대상 아님)
  //   ★ 2026-09-11 — 키는 useDraftKey 한 곳(사용자·워크스페이스·업무). 옛 키(워크스페이스 축 없음)는 한 번 옮기고 지운다.
  const commentDraft = useDraftText(useDraftKey('task-comment', detailTask?.id, bizId), {
    legacyKey: detailTask && user?.id ? `planq:draft:task-comment:${user.id}:${detailTask.id}` : null,
  });
  const newComment = commentDraft.text;
  const [commentFiles, setCommentFiles] = useState<File[]>([]);
  const [commentPickerOpen, setCommentPickerOpen] = useState(false);
  const [commentExistingFileIds, setCommentExistingFileIds] = useState<number[]>([]);
  const [commentExistingPostIds, setCommentExistingPostIds] = useState<number[]>([]);
  const [commentSending, setCommentSending] = useState(false);
  // 공유 모달 — 통합 ShareModal
  const [shareOpen, setShareOpen] = useState(false);
  // 공개 범위 변경 창 — 문서와 같은 VisibilityChangeModal (2026-10-12)
  const [visOpen, setVisOpen] = useState(false);
  const secLabel = useSecurityLevelLabel();
  // N+63 — 복사: POST /api/tasks/:id/copy → 응답으로 새 task → parent 가 ?task=newId 로 전환
  const [duplicating, setDuplicating] = useState(false);
  const handleDuplicate = useCallback(async () => {
    if (duplicating || !taskId) return;
    setDuplicating(true);
    try {
      const r = await apiFetch(`/api/tasks/${taskId}/copy`, { method: 'POST' });
      const j = await r.json();
      if (j.success && j.data?.id && onDuplicated) {
        onDuplicated(Number(j.data.id));
      }
    } catch { /* silent — 사용자가 다시 시도 */ }
    finally { setDuplicating(false); }
  }, [taskId, duplicating, onDuplicated]);
  // 댓글 편집/삭제 — 본인 댓글만 (메시지 정책과 동일)
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  // 댓글 수정 초안 — 수정형(edit): 원문(base)이 다른 곳에서 바뀌었으면 옛 초안을 버린다(DRAFT_PERSISTENCE_DESIGN D-C1d)
  const editingCommentBase = editingCommentId != null
    ? ((detailTask?.comments || []).find((cm) => cm.id === editingCommentId)?.content || '')
    : null;
  const editCommentDraft = useDraftText(useDraftKey('task-comment-edit', editingCommentId, bizId), { base: editingCommentBase });
  const editingCommentDraft = editCommentDraft.text;
  const [commentMenuFor, setCommentMenuFor] = useState<number | null>(null);

  useEffect(() => {
    if (commentMenuFor === null) return;
    const onClick = () => setCommentMenuFor(null);
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [commentMenuFor]);

  const submitEditComment = useCallback(async () => {
    if (!detailTask || editingCommentId === null) return;
    const trimmed = editingCommentDraft.trim();
    if (!trimmed) return;
    const r = await apiFetch(`/api/tasks/${detailTask.id}/comments/${editingCommentId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: trimmed }),
    });
    if (r.ok) {
      const j = await r.json();
      setDetailTask(prev => prev ? { ...prev, comments: (prev.comments || []).map(cm => cm.id === editingCommentId ? { ...cm, content: j.data?.content || trimmed } : cm) } : prev);
      editCommentDraft.clear();
      setEditingCommentId(null);
    }
  }, [detailTask, editingCommentId, editingCommentDraft, editCommentDraft]);

  const deleteComment = useCallback(async (commentId: number) => {
    if (!detailTask) return;
    const r = await apiFetch(`/api/tasks/${detailTask.id}/comments/${commentId}`, { method: 'DELETE' });
    if (r.ok) {
      setDetailTask(prev => prev ? { ...prev, comments: (prev.comments || []).filter(cm => cm.id !== commentId) } : prev);
    }
  }, [detailTask]);

  const [revisionOpen, setRevisionOpen] = useState(false);
  // 수정요청 사유·승인 코멘트·확인요청 메모·보류 사유 — 쓰다 나가도 남는다(업무별 초안). 제출·취소 때만 비운다.
  const revisionDraft = useDraftText(useDraftKey('task-revision-note', detailTask?.id, bizId));
  const revisionNote = revisionDraft.text;
  const [approveOpen, setApproveOpen] = useState(false);   // #112c — 승인 코멘트 인라인 폼
  const [holdFormOpen, setHoldFormOpen] = useState(false); // #206 — 보류 사유 인라인 폼 (팝업 위 팝업 금지)
  const holdDraft = useDraftText(useDraftKey('task-hold-reason', detailTask?.id, bizId));
  const holdReason = holdDraft.text;
  const [holdReasonDraft, setHoldReasonDraft] = useState('');  // #206 — 배너 안 사후 편집(AutoSave)
  // #206 §2-10 — 보류 확정 후 [보류 해제]로 포커스 이동.
  //   ref 플래그로는 안 된다: 플래그 세팅이 callAction 의 setState 커밋보다 늦어 effect 가 이미 지나가고,
  //   소비되지 않은 플래그가 남아 **다음에 연 다른 업무의 포커스를 훔친다**.
  //   틱 state 는 그 자체가 새 커밋을 만들므로 배너 커밋 이후 실행이 보장되고 잔존 상태도 없다.
  const approveDraft = useDraftText(useDraftKey('task-approve-note', detailTask?.id, bizId));
  const approveNote = approveDraft.text;
  // 운영 #271 — 확인 요청에도 메시지를 같이 남긴다. 승인 폼(#112c)과 같은 인라인 확장 패턴.
  //   비워도 그대로 요청된다(선택 입력).
  const [submitOpen, setSubmitOpen] = useState(false);
  // 하단 고정 줄의 버튼은 위 «담당자로서·컨펌자로서» 카드와 **같은 함수**를 부른다.
  //   메모를 받는 액션(확인 요청·승인·수정 요청)은 폼이 카드 안에 있으므로, 폼을 열고 그 자리로 데려간다.
  const actionSectionRef = useRef<HTMLDivElement>(null);
  const revealActions = () => {
    window.requestAnimationFrame(() => actionSectionRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  // 목록 행의 «확인 요청 보내기» 를 이 업무가 열려 있을 때 누르면 작은 창 대신 여기 칸을 편다(useRowSubmit) —
  //   편집기에 아직 저장 안 된 결과물이 있으면 이 칸의 보내기가 같이 싣는다.
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<{ taskId?: number }>).detail?.taskId !== taskId) return;
      setSubmitOpen(true); revealActions();
    };
    window.addEventListener(TASK_SUBMIT_OPEN_EVENT, on);
    return () => window.removeEventListener(TASK_SUBMIT_OPEN_EVENT, on);
  }, [taskId]);
  // #466 — 사유를 비운 수정 요청의 «위 댓글 참고» 를 누르면 그 댓글로 데려가 잠깐 테두리를 켠다
  const [flashCommentId, setFlashCommentId] = useState<number | null>(null);
  const jumpToComment = (id: number) => {
    document.querySelector(`[data-testid="task-comment-${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlashCommentId(id);
    window.setTimeout(() => setFlashCommentId((cur) => (cur === id ? null : cur)), 1200);
  };
  const submitDraft = useDraftText(useDraftKey('task-submit-note', detailTask?.id, bizId));
  const submitNote = submitDraft.text;
  // #112 — 수정요청에 참고 파일 첨부 (일반 댓글 첨부와 동일 인프라: context='comment')
  const [revisionFiles, setRevisionFiles] = useState<File[]>([]);
  const [revisionPickerOpen, setRevisionPickerOpen] = useState(false);
  const [revisionExistingFileIds, setRevisionExistingFileIds] = useState<number[]>([]);
  const [revisionExistingPostIds, setRevisionExistingPostIds] = useState<number[]>([]);
  // ★ 이 드로어엔 오류 표시가 없었다 — callAction 이 실패해도 호출부가 그냥 return 해서
  //   "눌렀는데 아무 일도 안 일어남" 이 된다. 특히 첨부는 **댓글만 올라가고 파일이 조용히 사라졌다**.
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingReviewerAdd, setPendingReviewerAdd] = useState<number | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  // 보안등급 ↔ 고객 화면(2026-12-01 CONFIDENTIAL_TIGHTEN §3) — 내릴 때 되묻기 · 올린 뒤 못 보게 된 고객 수
  const [exposureAsk, setExposureAsk] = useState<{ level: string; clients: Array<{ name: string | null; company: string | null }> } | null>(null);
  const [clientHiddenNote, setClientHiddenNote] = useState(0);
  // 일반 밖 업무에 바깥 사람(고객·파트너)을 담당·컨펌으로 넣기 전에 묻는다 — 서버는 막지 않는다(화면 책임 · §3.2)
  const [nameExtAsk, setNameExtAsk] = useState<{ name: string; proceed: () => void } | null>(null);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);  // N+93 — 삭제 실패 이유 표시 (조용한 실패 제거)
  const [deleting, setDeleting] = useState(false);

  const [saveStatus, setSaveStatus] = useState<'idle'|'saving'|'saved'|'error'>('idle');
  // #250 태그 사전 — 자유 입력이 아니라 워크스페이스 사전에서 고른다(오타로 태그가 갈라지지 않게).
  const [tagDict, setTagDict] = useState<TaskTagLite[]>([]);
  const [tagSaving, setTagSaving] = useState(false);
  React.useEffect(() => {
    if (!bizId) return;
    let cancelled = false;
    (async () => {
      const r = await apiFetch(`/api/tasks/tags?business_id=${bizId}`);
      if (!r.ok || cancelled) return;   // apiFetch 는 throw 안 함
      const j = await r.json();
      if (!cancelled) setTagDict(Array.isArray(j?.data) ? j.data : []);
    })();
    return () => { cancelled = true; };
  }, [bizId]);
  const saveStatusTimerRef = useRef<number | null>(null);
  const setSaveStatusTemp = (s: 'saving'|'saved'|'error') => {
    setSaveStatus(s);
    if (saveStatusTimerRef.current) window.clearTimeout(saveStatusTimerRef.current);
    if (s === 'saved') saveStatusTimerRef.current = window.setTimeout(() => setSaveStatus('idle'), 1800);
    if (s === 'error') saveStatusTimerRef.current = window.setTimeout(() => setSaveStatus('idle'), 4000);
  };

  const debouncedRef = useRef<{ [key: string]: number }>({});
  // ★ 나갈 때 확정 저장 (docs/DRAFT_PERSISTENCE_DESIGN.md D-C3) — 설명·결과물 2초 debounce 에 걸린 값.
  //   드로어를 닫는 것은 괜찮다(타이머가 살아 있어 늦게라도 나간다). 사라지는 것은 **로그아웃**(토큰이 먼저 지워져 401)과
  //   **창 닫기·새로고침**(문서가 먼저 죽는다) — 값을 따로 들고 있다가 그 순간 보낸다.
  //   series — 반복 업무의 공유 필드는 범위를 물어야 해 보내지 않는다(물을 화면이 없다 — 로컬 폴백은 다음 라운드).
  type PendingField = { taskId: number; field: string; value: unknown; series: boolean; base: string; title: string };
  // ★ 지금 이 드로어가 보여 주려는 업무(prop) — 저장 클로저가 옛 업무 것인지 가른다(Fable 라운드 2 결함 1)
  const taskIdPropRef = useRef(taskId);
  taskIdPropRef.current = taskId;
  // 범위 물음이 **어느 업무의** 설명을 묻는지 — 물음 상태(seriesAsk)는 patch 만 들고 있어, 업무를 바꾼 뒤
  //   거기서 고르면 지금 업무에 저장되고 취소하면 지금 업무 키로 박혔다(옛 업무 글이 새 업무 DB·로컬 본으로)
  const seriesAskMetaRef = useRef<{ taskId: number; base: string; title: string } | null>(null);
  const pendingFieldsRef = useRef<{ [key: string]: PendingField }>({});
  const flushFieldsRef = useRef<(keepalive: boolean) => Promise<unknown>>(() => Promise.resolve());
  // 반복 업무 설명(범위를 물어야 해 서버로 못 보냄)을 로컬 초안으로 옮긴다 — exceptTaskId 는 그대로 둘 업무
  const parkSeriesRef = useRef<(exceptTaskId?: number) => void>(() => {});
  useEffect(() => {
    const off = onFlushPendingSaves((waitUntil) => {
      // 범위 물음에 걸린 설명·반복 업무 대기분은 서버로 못 보낸다 — 로컬 본으로(로그아웃이면 확인창이 받는다)
      parkSeriesRef.current();
      if (Object.keys(pendingFieldsRef.current).length) waitUntil(flushFieldsRef.current(false));
    });
    // ★ 범위 물음이 떠 있는 채 새로고침하면 그 글이 어디에도 없었다(Fable 라운드 2 결함 2) — 물음에 걸린 값도 옮긴다
    const onPageHide = () => { parkSeriesRef.current(); void flushFieldsRef.current(true); };
    window.addEventListener('pagehide', onPageHide);
    // ★ 드로어가 닫혀도 일반 필드는 타이머가 살아 늦게라도 나간다. 반복 업무 설명은 늦게 터지면 **닫힌 드로어**에
    //   범위 물음을 띄우려다 아무 일도 없이 사라졌다(라운드 2 결함 A) — 닫히는 순간 로컬로 옮긴다.
    return () => { off(); window.removeEventListener('pagehide', onPageHide); parkSeriesRef.current(); };
  }, []);
  // 설명·결과물의 로컬 본 키 — 사칭 창은 남기지 않는다(초안 규칙과 같다)
  const fieldDraftKey = (field: 'description' | 'body', taskId: number) =>
    (isImpersonatingNow() ? null : draftStorageKey(field === 'body' ? 'task-body' : 'task-description', user?.id, bizId, taskId));
  const parkFieldDraft = (p: PendingField) => {
    if (p.field !== 'description' && p.field !== 'body') return;
    const k = fieldDraftKey(p.field, p.taskId);
    if (!k) return;
    writeDraftRecord(k, String(p.value ?? ''), Date.now(), { base: p.base, label: p.title, series: p.series });
  };
  // 다시 열었을 때 — 떠나며 남긴 설명·결과물 로컬 본 (D-C1d: 서버==본 → 조용히 삭제 / 서버==원문 → 복원 줄 / 그 외 → 버리고 알림)
  type FieldDraftState = { value: string; key: string; state: 'restored' | 'baseChanged'; hidden?: boolean };
  const [fieldDrafts, setFieldDrafts] = useState<{ description?: FieldDraftState; body?: FieldDraftState }>({});
  // 결과물 에디터에 **지금 떠 있는** 본문. 자동저장은 2초 debounce 라, 마지막 타이핑 직후
  //   "확인 요청" 을 누르면 서버의 body 는 아직 옛것이고 그 옛것이 버전으로 박제된다.
  //   그래서 제출할 때 이 값을 같이 보낸다(서버가 한 트랜잭션에 저장+박제한다).
  const bodyDraftRef = useRef<string | null>(null);
  // 결과물 박제 목록의 마지막 회차. **목록이 정본**이다 — `review_round`(컨펌 라운드 수)는
  //   되돌리기가 만든 백업 회차를 세지 않아 "다음은 v3" 이라 해놓고 v4 가 되는 어긋남이 난다.
  //   DeliverableHistory 가 목록을 읽을 때마다 알려준다.
  //   **-1 = 모름**(아직 못 읽었거나 읽기에 실패). 모르는 동안에는 번호를 아예 말하지 않는다 —
  //   근사치를 쓰던 때 짧게나마 틀린 번호가 떴다(Fable 게이트 2026-09-05).
  const [lastDeliverableRound, setLastDeliverableRound] = useState<number>(-1);

  // ── 리사이즈 핸들 ──
  const [localWidth, setLocalWidth] = useState<number>(width ?? 560);
  useEffect(() => { if (width != null) setLocalWidth(width); }, [width]);
  const resizingRef = useRef(false);
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      const w = Math.max(420, Math.min(1000, window.innerWidth - e.clientX));
      setLocalWidth(w);
    };
    const onUp = () => {
      if (!resizingRef.current) return;
      resizingRef.current = false;
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      onWidthChange?.(localWidth);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [localWidth, onWidthChange]);

  // ── 로드 ──
  const loadWorkflow = useCallback(async (id: number) => {
    try {
      const r = await (await apiFetch(`/api/tasks/${id}/workflow`)).json();
      if (r.success) {
        setReviewers(r.data.reviewers || []); setWatchers(r.data.watchers || []); setCollabs(r.data.collaborators || []);
        setWfLoadedId(id);
        setHistory(r.data.history || []);
        setReviewPolicy(r.data.task?.review_policy || 'all');
      }
    } catch { /* ignore */ }
  }, []);
  // ★ 2026-09-16 (Irene: *"업무상세 댓글에 결과물 버전 추가로 업로드된 거 표시해주면 어때?
  //   소통하다가 언제 중간에 내용이 추가된건지 보면 좋을 듯 해. 담당자가 결과물 넣고 댓글도 남기고
  //   그러고 있네. 아무래도 시점확인이 안되서 그러는 거 아닐까?"*)
  //   결과물 버전과 댓글은 **다른 목적**이라 자리를 합치지 않는다(2026-09-10 박제). 다만
  //   *언제* 결과물이 올라왔는지는 대화의 맥락이다 — 그래서 **시점만** 대화 흐름에 끼워 넣는다.
  //   내용은 넣지 않는다(그건 결과물 이력의 몫이다). 담당자가 «올렸다»고 댓글을 또 쓰는 이유가
  //   그 시점이 안 보여서였다.
  type VerEvent = { id: number; round: number; submitted: boolean; at: string; who: string | null };
  const [verEvents, setVerEvents] = useState<VerEvent[]>([]);
  const loadVerEvents = useCallback(async (id: number) => {
    try {
      const r = await apiFetch(`/api/tasks/${id}/deliverable-versions`);
      if (!r.ok) { setVerEvents([]); return; }
      const j = await r.json().catch(() => null);
      const rows = (j?.data?.versions || j?.versions || []) as Array<Record<string, unknown>>;
      setVerEvents(rows.map((v) => ({
        id: Number(v.id), round: Number(v.round) || 0, submitted: !!v.submitted,
        at: String(v.submitted_at || ''), who: (v.submitter as { name?: string } | null)?.name || null,
      })).filter((v) => v.at));
    } catch { setVerEvents([]); }
  }, []);

  /** 댓글 + 결과물 버전 시점을 **한 줄기**로 세운다 — 시간순. 정렬 축이 둘이면 대화가 어긋나 읽힌다. */
  const mergedThread = useMemo(() => {
    type Node = { at: string; kind: 'comment'; comment: CommentRow } | { at: string; kind: 'version'; ver: VerEvent };
    const nodes: Node[] = [
      ...((detailTask?.comments || []).map((c) => ({ at: rowAt(c), kind: 'comment' as const, comment: c }))),
      ...verEvents.map((v) => ({ at: v.at, kind: 'version' as const, ver: v })),
    ];
    // ★ 시각을 모르는 항목은 **맨 아래**로. 빈 문자열은 모든 날짜보다 작아서 그냥 정렬하면
    //   맨 위로 올라가는데, 시각이 없는 것은 대개 **방금 만든 것**이라 정반대다.
    //   위로 올라가면 사용자는 달린 줄 모른다 (2026-09-25 신고).
    const rank = (s: string) => (s ? s : '￿');
    return nodes.sort((a, b) => {
      const x = rank(a.at); const y = rank(b.at);
      return x < y ? -1 : x > y ? 1 : 0;
    });
  }, [detailTask?.comments, verEvents]);


  const seenPostedRef = useRef<number | null>(null);
  const loadDetail = useCallback(async (id: number) => {
    // ★ 실패를 삼키지 않는다 (2026-08-30). 여태는 `if (dr.success)` 만 처리하고 catch 가
    //   전부 무시해서, 404·403·429·500·네트워크 순단이 **전부 같은 침묵**으로 떨어졌다.
    //   그 결과 드로어가 열린 채 하드코딩 영문 "Loading..." 에 **영원히** 머물렀다.
    //   apiFetch 는 throw 하지 않으므로 r.status 를 본다
    //   (memory feedback_apifetch_no_throw_silent_save).
    setDetailStatus('loading');
    setOtherWsBizId(null);
    try {
      const [res] = await Promise.all([
        apiFetch(`/api/tasks/${id}/detail`),
        loadWorkflow(id),
        loadVerEvents(id),          // 결과물 버전 **시점**을 대화 흐름에 끼우기 위한 재료
      ]);
      if (res.status === 404) { setDetailStatus('not_found'); return; }
      if (res.status === 403) { setDetailStatus('forbidden'); return; }
      if (!res.ok) { setDetailStatus('error'); return; }
      const dr = await res.json().catch(() => null);
      if (!dr || dr.success === false) { setDetailStatus('error'); return; }
      // ★ 2026-09-11 (WORKSPACE_SCOPE_DESIGN Q6) — 서버는 **그 업무의 워크스페이스** 권한만 본다. 알림·딥링크·옛 탭으로
      //   다른 워크스페이스 업무가 열리면 지금 워크스페이스 화면에 남의 업무가 그려졌다. 내용 대신 전환 안내.
      if (isOtherWorkspace(dr.data?.business_id, user?.business_id)) {
        setDetailTask(null);
        setOtherWsBizId(Number(dr.data.business_id));
        setDetailStatus('other_workspace');
        return;
      }
      setDetailTask(dr.data);
      // «열어봄» — 상세를 열 때 한 번(컨펌자: 확인요청 · 담당자: 수정요청). 찍을지는 서버가 정한다(docs/TASK_REVIEW_SEEN_DESIGN.md).
      if (seenPostedRef.current !== id) { seenPostedRef.current = id; void apiFetch(`/api/tasks/${id}/seen`, { method: 'POST' }).catch(() => null); }
      // 서버 본문을 새로 받았으니 에디터 초안 기억도 버린다 — 안 버리면 옛 초안이
      //   다음 제출에 실려 서버가 방금 준 본문을 되돌린다.
      bodyDraftRef.current = null;
      // ★ 여기서 회차 번호를 비우지 않는다. `loadDetail` 은 되돌리기·워크플로 액션마다 불리는데,
      //   그때마다 -1 로 떨어지면 방금 읽은 목록의 값(정본)을 버린다 — 되돌리기 직후 칩이
      //   v4 에서 옛 값으로 떨어지고, 그 상태로 제출하면 화면이 말한 번호와 실제가 갈렸다
      //   (Fable 재게이트 2026-09-05 실측). 목록 조회가 **실패**했을 때만 -1 로 떨어진다
      //   (DeliverableHistory 가 알린다).
      //   비우는 것은 **업무가 바뀔 때만** — 아래 taskId 이펙트가 한다.
      // #206 — 서버 값으로 배너 사유 draft 동기화. 사용자가 타이핑 중인 값을 덮지 않도록
      //   로드/재로드 시점에만 맞춘다 (AutoSave 가 저장 후 detail 을 다시 읽는 경로 포함).
      setHoldReasonDraft(dr.data?.hold_reason || '');
      setDetailStatus('ready');
    } catch {
      setDetailStatus('error');
    }
  }, [loadWorkflow]);

  // 떠난 뒤 다시 열었을 때 — 설명·결과물 로컬 본 판정(D-C1d). 같은 업무를 다시 읽을 때(loadDetail)는 돌지 않는다.
  useEffect(() => {
    const task = detailTask;
    if (!task) { setFieldDrafts({}); return; }
    const norm = (s: string) => s.replace(/<p>\s*<\/p>/gi, '').trim();
    const next: { description?: FieldDraftState; body?: FieldDraftState } = {};
    for (const field of ['description', 'body'] as const) {
      const k = fieldDraftKey(field, task.id);
      const rec = k ? readDraftRecord<string>(k) : null;
      if (!k || !rec || rec.cleared || typeof rec.value !== 'string') continue;
      const server = String(task[field] || '');
      if (norm(rec.value) === norm(server)) { try { localStorage.removeItem(k); } catch { /* noop */ } continue; }
      if (rec.base !== undefined && norm(rec.base) === norm(server)) {
        next[field] = { value: rec.value, key: k, state: 'restored' };
        if (field === 'body') bodyDraftRef.current = rec.value;   // 확인 요청이 복원본을 같이 보내게
      } else {
        try { localStorage.removeItem(k); } catch { /* noop */ }
        next[field] = { value: '', key: k, state: 'baseChanged' };
      }
    }
    setFieldDrafts(next);
  }, [detailTask?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // 떠나는 업무에 걸려 있던 반복 업무 설명은 로컬로 — 늦게 터지면 새로 연 업무 화면에서 범위를 묻고
    //   그 선택이 **새 업무**에 저장될 수 있었다(saveFields 가 지금 업무를 쓴다)
    parkSeriesRef.current(taskId);
    setDetailTask(null);
    setReviewers([]); setWatchers([]); setCollabs([]); setHistory([]); setWfLoadedId(null);
    setEditingTitle(false); setStatusOpen(false);
    setOpenHistory(false); setOpenDaily(false);
    // ★ 운영 #367 — 여기서 댓글 입력을 비우면 **떠나는 업무의 초안이 지워진다**.
    //   (이 시점의 초안 키는 아직 옛 업무 것이다) 초안 훅이 업무 전환을 스스로 처리한다 —
    //   옛 키로 확정 저장하고 새 키의 초안을 읽어 넣는다. 여기서 건드리지 않는다.
    setCommentFiles([]);
    setCommentExistingFileIds([]); setCommentExistingPostIds([]); setCommentPickerOpen(false);
    // ★ 수정요청 메모도 여기서 비우지 않는다 — 위 댓글과 같은 이유. 이 이펙트가 도는 순간 초안 키는 아직
    //   **떠나는 업무** 것이라 clear() 가 그 업무의 메모를 지웠다(드로어를 연 채 다른 업무를 누르면 쓰던 사유가 사라짐).
    //   폼은 `revisionOpen || revisionNote` 로 그려지므로 초안이 있는 업무로 돌아오면 열린 채 보인다.
    setRevisionOpen(false);
    setPendingReviewerAdd(null);
    setDeleteConfirmOpen(false); setDeleting(false);
    setWeekFocusH(0);
    setKbSaving(false); setKbSaved(false);
    // 다른 업무를 열면 옛 업무의 회차 번호가 잠깐 보이지 않게 비운다(목록을 다시 읽을 때까지).
    setLastDeliverableRound(-1);
    loadDetail(taskId);
    // WORK_FLOW §6-B — 이번 주 포커스 시간(이월 배너용). 본인 세션만 집계.
    (async () => {
      try {
        const r = await apiFetch(`/api/focus/task-time?task_id=${taskId}`).then(x => x.json());
        if (r.success && r.data) setWeekFocusH(Math.round((Number(r.data.week_seconds || 0) / 3600) * 10) / 10);
      } catch { /* ignore */ }
    })();
  }, [taskId, loadDetail]);

  // KNOWLEDGE_LOOP 축1 — 결과물(body)을 워크스페이스 KB 로 저장 (HTML → 텍스트 변환)
  const saveBodyToKb = useCallback(async () => {
    if (!detailTask || kbSaving || kbSaved) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = detailTask.body || '';
    const text = (tmp.textContent || '').trim();
    if (!text) return;
    setKbSaving(true);
    setKbErr(false);
    try {
      const r = await apiFetch(`/api/businesses/${bizId}/kb/documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: detailTask.title, body: text.slice(0, 20000), categories: ['업무 결과물'] }),
      });
      const j = await r.json();
      // apiFetch 는 throw 하지 않는다 — 실패를 잡지 않으면 사용자는 성공한 줄 안다.
      if (r.ok && j.success) setKbSaved(true); else setKbErr(true);
    } catch { setKbErr(true); } finally { setKbSaving(false); }
  }, [detailTask, bizId, kbSaving, kbSaved]);

  // §16 — 다른 사람이 승인·수정요청·«열어봄» 하면 서버가 task:updated 를 쏜다 → 컨펌자 칸·이력만 다시 읽는다(본문은 그대로).
  useEffect(() => {
    let timer: number | null = null;
    const off = onSocket<{ id?: number; revision_seen_at?: string | null }>('task:updated', (row) => {
      if (Number(row?.id) !== taskId) return;
      if (row && 'revision_seen_at' in row) setDetailTask(prev => prev && prev.id === taskId ? { ...prev, revision_seen_at: row.revision_seen_at ?? null } : prev);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => { void loadWorkflow(taskId); }, 250);
    });
    return () => { off(); if (timer) window.clearTimeout(timer); };
  }, [taskId, loadWorkflow]);

  // #105 — 포커스 일시정지/재개 시 "실제" 시간 즉시 반영.
  //   backend 는 pause 시점에 recomputeActualHours + broadcast 까지 하지만
  //   드로어는 socket 을 직접 구독하지 않으므로 같은 탭 안전망(focus:refresh)으로 재로드.
  useEffect(() => {
    const onFocusRefresh = () => loadDetail(taskId);
    window.addEventListener('focus:refresh', onFocusRefresh);
    return () => window.removeEventListener('focus:refresh', onFocusRefresh);
  }, [taskId, loadDetail]);

  // ★ Esc 닫기는 **위 useEscapeStack(!!taskId, onClose) 한 곳**이다 (2026-09-08).
  //   여기에 window keydown 을 하나 더 달아 두어 같은 Esc 를 둘이 받았다. 그 손으로 단 쪽은
  //   ① 중첩 계약을 모른다 — 위에 모달이 떠 있어도 뒤의 드로어까지 같이 닫혔다
  //   ② 안쪽 컨트롤이 이미 쓴 Esc 인지 안 본다 — 드로어 안 셀렉트를 열고 Esc 를 한 번 누르면
  //     드롭다운만 닫히면 될 것이 **드로어까지 닫혔다**(실측 재현).
  //   공용 훅은 둘 다 지킨다. 그래서 이 중복을 지운다 — 남겨두면 훅을 고쳐도 여기서 우회된다.
  // 상태 드롭다운 외부 클릭
  useEffect(() => {
    if (!statusOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent) { if (e.key === 'Escape') setStatusOpen(false); return; }
      const tgt = e.target as HTMLElement | null;
      if (tgt && tgt.closest('[data-dropdown="status-detail"]')) return;
      setStatusOpen(false);
    };
    const id = window.setTimeout(() => {
      window.addEventListener('click', close as EventListener);
      window.addEventListener('keydown', close as EventListener);
    }, 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('click', close as EventListener);
      window.removeEventListener('keydown', close as EventListener);
    };
  }, [statusOpen]);

  // ── Save helpers ──
  // 운영 #279 — 여러 필드를 **한 번의 PUT** 으로 보낸다.
  //   기간(start_date+due_date)을 saveField 로 두 번 쏘면 ①요청이 경쟁하고 ②하나가 403 이면
  //   절반만 저장된다. 백엔드 PUT 은 원래 여러 필드를 한 번에 받는다.
  // 시리즈가 공유하는 내용 — 이 필드를 고치면 "어디까지 반영할지" 를 묻는다.
  //   회차마다 달라야 하는 값(status·진행률·마감일·결과물 body)은 목록에 없다 — 물을 이유가 없다.
  //   ★ #353 ⑤ 중요도도 시리즈가 공유한다. **백엔드에만 넣고 여기 빠뜨리면 도달할 수 없다** —
  //     화면이 "어디까지 반영할지" 를 묻지 않고 항상 단건 저장해, 부모에서 긴급으로 바꿔도
  //     회차는 전부 그대로다(Fable 실측). 두 목록은 반드시 같이 움직인다.
  const isSeries = isSeriesTask(detailTask);
  const [seriesAsk, setSeriesAsk] = useState<Record<string, unknown> | null>(null);
  // 무엇을 고치는 중인지에 따라 물어야 할 선택지가 다르다 (내용 3가지 / 반복 주기 2가지).
  const [seriesAskVariant, setSeriesAskVariant] = useState<'content' | 'recurrence'>('content');
  // 태그는 본문 필드가 아니라 별도 엔드포인트라 patch 와 따로 보관한다(같은 다이얼로그를 쓴다).
  const [seriesTagAsk, setSeriesTagAsk] = useState<number[] | null>(null);

  // 이름 박힌 고객 명단만 다시 읽는다(등급을 바꾼 직후 — 상세 전체를 다시 그리지 않게)
  const reloadNamedClients = async () => {
    if (!detailTask) return;
    const id = detailTask.id;
    try {
      const r = await apiFetch(`/api/tasks/${id}/detail`);
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      const list = (j && j.data && j.data.named_clients) || [];
      setDetailTask(prev => (prev && prev.id === id ? { ...prev, named_clients: list } as TaskDetail : prev));
    } catch { /* 안내 줄이라 실패해도 그대로 */ }
  };
  useEffect(() => { setClientHiddenNote(0); setExposureAsk(null); }, [detailTask?.id]);
  const saveFields = async (patch: Record<string, unknown>, scope?: SeriesScope) => {
    if (!detailTask) return;
    // 반복 업무 + 공유 필드 → 범위를 먼저 묻는다 (Q 캘린더 반복 일정과 같은 규칙).
    //   ★ 반복 주기(recurrence_rule) 자체도 시리즈가 공유하는 값이다. 여태 이 목록에 없어서
    //     "이 회차만" 도 아니고 아무 것도 묻지 않은 채 한 행에만 적용됐다(Irene 신고).
    //     단, 켜는 첫 순간(아직 시리즈가 아님)은 물을 것이 없으므로 isSeries 로 걸러진다.
    if (!scope && isSeries) {
      const isRecurPatch = Object.prototype.hasOwnProperty.call(patch, 'recurrence_rule');
      if (needsSeriesScope(detailTask, patch)) {
        const meta = { taskId: detailTask.id, base: String(detailTask.description ?? ''), title: detailTask.title || '' };
        // ★ 이 저장이 **지금 보이는 업무** 것이 아니면 묻지 않는다 — 업무를 바꾼 뒤 옛 에디터의 blur·debounce 가
        //   여기로 오면, 물음은 새 업무 화면에 뜨고 고른 값은 새 업무에 저장됐다(Fable 라운드 2 결함 1, 비가역).
        //   물을 화면이 없으니 그 업무의 로컬 본으로 넘긴다(다시 열면 복원 · 로그아웃이면 확인창).
        if (detailTask.id !== taskIdPropRef.current) { parkAskedDescription(patch, meta); return; }
        seriesAskMetaRef.current = meta;
        setSeriesAskVariant(isRecurPatch ? 'recurrence' : 'content');
        setSeriesAsk(patch);
        return;
      }
    }
    setSaveStatusTemp('saving');
    try {
      const r = await apiFetch(`/api/tasks/by-business/${bizId}/${detailTask.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scope ? { ...patch, series_scope: scope } : patch),
      });
      if (!r.ok) {   // apiFetch 는 throw 안 함 — res.ok 필수
        const j = await r.json().catch(() => null);
        // 보안등급을 내려 고객에게 새로 보이게 되면 서버가 명단을 들고 되묻는다(409) — 화면이 확인 창으로 받는다
        if (r.status === 409 && j && j.code === 'client_exposure_confirm') {
          if (saveStatusTimerRef.current) window.clearTimeout(saveStatusTimerRef.current);
          setSaveStatus('idle');   // 저장이 아니라 «확인 대기» — 저장 표시를 내린다
          return { ok: false as const, code: 'client_exposure_confirm', clients: (j.clients || []) as Array<{ name: string | null; company: string | null }> };
        }
        throw new Error((j && j.message) || 'save_failed');
      }
      const okBody = await r.clone().json().catch(() => null);
      const clientHidden = Number(okBody?.data?.client_hidden || 0);
      // ★ 회차에서 바꾼 반복 규칙은 **이 행이 아니라 시리즈 부모**에 저장된다.
      //   그대로 이 행에 써 넣으면 화면은 저장된 것처럼 보이는데 다시 열면 되돌아간다
      //   (그 값을 서버가 이 행에 준 적이 없다). 회차에서는 시리즈 필드에 반영한다.
      let localPatch: Record<string, unknown> = patch;
      if (detailTask.recurrence_parent_id) {
        if (Object.prototype.hasOwnProperty.call(patch, 'recurrence_rule')) {
          localPatch = { ...localPatch, recurrence_rule: null, series_recurrence_rule: patch.recurrence_rule };
        }
        // ★ 2026-09-08 — `miss_policy` 도 같다. 서버가 이 값을 **시리즈 부모**에 쓰므로,
        //   회차 행에 그대로 써 넣으면 다시 열었을 때 옛 값으로 되돌아간 것처럼 보인다.
        if (Object.prototype.hasOwnProperty.call(patch, 'miss_policy')) {
          localPatch = { ...localPatch, miss_policy: null, series_miss_policy: patch.miss_policy };
        }
      }
      setDetailTask(prev => prev ? { ...prev, ...localPatch } as TaskDetail : prev);
      onPatch?.({ id: detailTask.id, ...patch } as DrawerTaskPatch);
      // 서버에 들어갔으니 떠나며 남긴 로컬 본은 버린다(다시 열 때 복원 줄이 뜨지 않게 · 로그아웃 확인창에 안 걸리게)
      for (const f of ['description', 'body'] as const) {
        if (!Object.prototype.hasOwnProperty.call(patch, f)) continue;
        const k = fieldDraftKey(f, detailTask.id);
        if (k && readDraftRecord(k)) clearDraftRecord(k);
        setFieldDrafts((prev) => (prev[f] ? { ...prev, [f]: undefined } : prev));
      }
      setSaveStatusTemp('saved');
      return { ok: true as const, clientHidden };
    } catch (e) {
      setSaveStatusTemp('error');
      return { ok: false as const, code: e instanceof Error ? e.message : 'save_failed' };
    }
  };
  const saveField = async (field: string, value: unknown) => saveFields({ [field]: value });
  // #250 태그 저장 — 전용 엔드포인트다(PUT by-business 는 tag_ids 를 받지 않는다).
  //   응답의 tags 로 state 를 맞춘다 — 서버가 사전순 정렬해 돌려주므로 대표 태그가 [0] 로 고정된다.
  const saveTags = async (tagIds: number[], scope?: SeriesScope) => {
    if (!detailTask || tagSaving) return;   // 중복 제출 가드 (UI_DESIGN_GUIDE §1.8)
    // ★ 태그도 시리즈가 공유하는 "내용" 이다. 여태 이 경로만 범위를 안 물어서
    //   제목은 전체에 반영되는데 태그는 이 회차에만 남았다(Irene 2026-09-08).
    if (!scope && isSeries) {
      setSeriesAskVariant('content');
      setSeriesTagAsk(tagIds);
      return;
    }
    setTagSaving(true);
    setSaveStatusTemp('saving');
    try {
      const r = await apiFetch(`/api/tasks/${detailTask.id}/tags`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scope ? { tag_ids: tagIds, series_scope: scope } : { tag_ids: tagIds }),
      });
      if (!r.ok) throw new Error('save_failed');   // apiFetch 는 throw 안 함 — res.ok 필수
      const j = await r.json();
      const tags = (j?.data?.tags || []) as TaskTagLite[];
      setDetailTask(prev => prev ? { ...prev, tags } as TaskDetail : prev);
      onPatch?.({ id: detailTask.id, tags } as DrawerTaskPatch);
      setSaveStatusTemp('saved');
    } catch { setSaveStatusTemp('error'); }
    finally { setTagSaving(false); }
  };
  const debouncedSave = (field: string, value: unknown, ms = 2000) => {
    if (!detailTask) return;
    const key = `${detailTask.id}:${field}`;
    if (debouncedRef.current[key]) window.clearTimeout(debouncedRef.current[key]);
    pendingFieldsRef.current[key] = {
      taskId: detailTask.id, field, value,
      series: isSeries && needsSeriesScope(detailTask, { [field]: value }),
      base: String((detailTask as unknown as Record<string, unknown>)[field] ?? ''),
      title: detailTask.title || '',
    };
    debouncedRef.current[key] = window.setTimeout(() => {
      delete pendingFieldsRef.current[key];
      saveField(field, value);
      delete debouncedRef.current[key];
    }, ms);
  };
  // 로그아웃·워크스페이스 전환(flush) · 창 닫기(pagehide keepalive) — 걸려 있는 값을 지금 보낸다
  flushFieldsRef.current = (keepalive) => {
    const sends: Promise<unknown>[] = [];
    for (const [key, p] of Object.entries(pendingFieldsRef.current)) {
      if (debouncedRef.current[key]) { window.clearTimeout(debouncedRef.current[key]); delete debouncedRef.current[key]; }
      delete pendingFieldsRef.current[key];
      // 반복 업무 설명 — 범위를 물을 화면이 없으니 서버로 보내지 않고 로컬에 남긴다(다시 열면 복원 · 로그아웃이면 확인창)
      if (p.series) { parkFieldDraft(p); continue; }
      const url = `/api/tasks/by-business/${bizId}/${p.taskId}`;
      const patch = { [p.field]: p.value };
      // 창이 사라지는 순간은 도착 보장이 없다(60KB 초과면 아예 못 보낸다) — 로컬 백업을 같이 남긴다.
      //   서버에 들어갔으면 다시 열 때 "서버 == 본" 으로 조용히 지워진다.
      if (keepalive) { keepaliveJson(url, 'PUT', patch); parkFieldDraft(p); }
      else sends.push(apiFetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }).catch(() => null));
    }
    return Promise.all(sends);
  };
  parkSeriesRef.current = (exceptTaskId) => {
    for (const [key, p] of Object.entries(pendingFieldsRef.current)) {
      if (!p.series || (exceptTaskId != null && p.taskId === exceptTaskId)) continue;
      if (debouncedRef.current[key]) { window.clearTimeout(debouncedRef.current[key]); delete debouncedRef.current[key]; }
      delete pendingFieldsRef.current[key];
      parkFieldDraft(p);
    }
    // 범위 물음이 떠 있는 채로 떠난다(드로어 닫힘·업무 전환·새로고침·로그아웃) — 그 설명도 **그 업무의** 로컬 본으로, 물음은 닫는다
    const meta = seriesAskMetaRef.current;
    const askTaskId = meta?.taskId ?? detailTask?.id;
    if (seriesAsk && askTaskId != null && Object.prototype.hasOwnProperty.call(seriesAsk, 'description')
      && (exceptTaskId == null || askTaskId !== exceptTaskId)) {
      parkAskedDescription(seriesAsk, meta);
      seriesAskMetaRef.current = null;
      setSeriesAsk(null);
    }
  };
  // 범위 물음에 걸린 설명을 로컬 본으로 — 취소하거나 답하지 않고 떠나면 **에디터에만 보이고 어디에도 없는** 글이 된다.
  //   (라운드 2 카나리 ⑨ 가 잡았다: 설명을 쓰다 다른 곳을 누르면 blur 저장이 범위를 묻고, 거기서 취소하면 그대로 유실)
  // ★ 키는 **물음이 가리키는 업무**(meta)로 잡는다 — 지금 보이는 업무로 잡으면 옛 글이 새 업무 본으로 박힌다(결함 1)
  const parkAskedDescription = (patch: Record<string, unknown>, meta?: { taskId: number; base: string; title: string } | null) => {
    if (!Object.prototype.hasOwnProperty.call(patch, 'description')) return;
    const m = meta || (detailTask ? { taskId: detailTask.id, base: String(detailTask.description ?? ''), title: detailTask.title || '' } : null);
    if (!m) return;
    const value = String(patch.description ?? '');
    parkFieldDraft({ taskId: m.taskId, field: 'description', value, series: true, base: m.base, title: m.title });
    const k = fieldDraftKey('description', m.taskId);
    // 지금 보이는 업무의 것이면 에디터가 보여 주는 글 == 로컬 본 이 되게 복원 상태로 둔다(알림 줄은 방금 한 일이라 숨김)
    if (k && detailTask && detailTask.id === m.taskId) {
      setFieldDrafts((prev) => ({ ...prev, description: { value, key: k, state: 'restored', hidden: true } }));
    }
  };
  // 복원 줄 — DraftRestoredNote 가 받는 모양으로
  const fieldDraftNote = (field: 'description' | 'body') => {
    const d = fieldDrafts[field];
    return {
      restored: d?.state === 'restored' && !d.hidden,
      replaced: false,
      baseChanged: d?.state === 'baseChanged' && !d.hidden,
      text: d?.value || '',
      clear: () => {
        if (d) clearDraftRecord(d.key);
        if (field === 'body') bodyDraftRef.current = null;
        setFieldDrafts((prev) => ({ ...prev, [field]: undefined }));
      },
      dismissNotice: () => setFieldDrafts((prev) => (prev[field] ? { ...prev, [field]: { ...prev[field]!, hidden: true } } : prev)),
    };
  };
  const flushDebounced = (field: string, value: unknown) => {
    if (!detailTask) return;
    const key = `${detailTask.id}:${field}`;
    // ★ 입력이 없었으면 보내지 않는다 (2026-10-07 전체 검사 mobilesweep — 폰에서 설명 칸을 눌렀다 떼기만 해도 PUT 이 나갔다).
    //   타이핑은 언제나 debouncedSave 를 거쳐 대기분을 남긴다 — 대기분이 없다 = 고친 것이 없다(또는 이미 저장됐다).
    //   반복 업무면 까닭 없는 «어디까지 반영» 창이 뜨는 계열이다(memory feedback_blur_save_compare_default_value).
    //   예외: 복원한 초안(restored)은 화면 값이 서버와 다르니 그대로 보낸다.
    const hadPending = !!pendingFieldsRef.current[key] || !!debouncedRef.current[key];
    const restored = (fieldDrafts as Record<string, { state?: string } | undefined>)[field]?.state === 'restored';
    delete pendingFieldsRef.current[key];
    if (debouncedRef.current[key]) {
      window.clearTimeout(debouncedRef.current[key]);
      delete debouncedRef.current[key];
    }
    if (!hadPending && !restored) return;
    saveField(field, value);
  };

  // ── 결과물을 한 회차로 남기고 새로 쓰기 (Irene 2026-09-07) ──────────────────
  //   "업무상세 결과물에 새버전 결과 추가버튼 만들어달라고. 자꾸 직원이 댓글에 달잖아."
  //   여태 버전이 생기는 문이 **"확인 요청 보내기" 하나뿐**이라, 중간 결과를 남길 자리가 없어
  //   담당자가 댓글에 결과물을 붙였다 — 그러면 무엇이 결과물이고 무엇이 대화인지 섞인다.
  //   ★ 자동저장은 2초 debounce 다. 누르기 직전 타이핑이 서버에 아직 없을 수 있으므로 먼저 flush 한다
  //     (제출 경로가 body 를 같이 보내는 것과 같은 이유 — 마지막 타이핑이 박제본에서 빠지면 안 된다).
  const [newVerBusy, setNewVerBusy] = useState(false);
  const saveAsNewVersion = async () => {
    if (newVerBusy || !detailTask) return;
    setNewVerBusy(true);
    try {
      const draft = bodyDraftRef.current;
      if (draft !== null && draft !== undefined) flushDebounced('body', draft);
      await new Promise((r) => window.setTimeout(r, 400));   // flush 가 서버에 닿을 여유
      const r = await apiFetch(`/api/tasks/${detailTask.id}/deliverable-versions`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_new: true }),
      });
      if (!r.ok) {
        // ★ 2026-09-08 — 여태 `empty_body` 말고는 전부 "잠시 후 다시 시도해 주세요" 한 문구였다.
        //   그래서 서버가 **500(`createAuditLog is not defined`)** 을 내던 동안에도 화면은
        //   "잠시 후 다시" 라고만 말했고, 몇 번을 다시 눌러도 같은 결과였다 —
        //   사용자에게는 원인을 알 길이 없었다(Irene 신고 원문이 그 문구다).
        //   이제 **무엇이 막았는지**를 말한다(UI_DESIGN_GUIDE 0-B — 못 하면 말을 한다).
        const j = await r.json().catch(() => ({}));
        const code = String(j?.message || '').split(':')[0];
        if (code === 'empty_body') { setActionError(t('detail.newVersionEmpty') as string); return; }
        const knownWhy = ['only_assignee', 'body_locked'].includes(code) ? code : 'server';
        setActionError(t('detail.newVersionFailedReason', {
          why: t(`detail.newVersionWhy.${knownWhy}`) as string,
        }) as string);
        return;
      }
      bodyDraftRef.current = '';
      await loadDetail(detailTask.id);
    } catch {
      setActionError(t('detail.newVersionFailed') as string);
      await loadVerEvents(detailTask.id);   // 남긴 버전이 대화 흐름에도 바로 보이게
      } finally { setNewVerBusy(false); }
  };

  // 상태 변경 — progress+status 같이 쓰는 로직은 QTaskPage 와 동일
  const changeStatus = async (newStatus: string) => {
    if (!detailTask) return;
    setSaveStatusTemp('saving');
    try {
      await apiFetch(`/api/tasks/${detailTask.id}/time`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ progress_percent: newStatus === 'completed' ? 100 : undefined }),
      });
      const sr = await apiFetch(`/api/tasks/by-business/${bizId}/${detailTask.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      // status 전이는 reviewer 가드(400)·권한(403)으로 거절될 수 있다 — 성공 확인 없이 'saved' 금지(거짓 성공 방지)
      if (!sr.ok) throw new Error('status_change_failed');
      setDetailTask(prev => {
        if (!prev) return prev;
        const u: TaskDetail = { ...prev, status: newStatus };
        if (newStatus === 'completed') u.progress_percent = 100;
        return u;
      });
      onPatch?.({ id: detailTask.id, status: newStatus, progress_percent: newStatus === 'completed' ? 100 : undefined });
      // #93-ⓑ — status 전이는 Focus 세션을 시작/종료/전환시킨다(N+32). 좌측 위젯·인박스 즉시 동기화(깜빡임 없이).
      try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
      try { window.dispatchEvent(new CustomEvent('focus:refresh')); } catch { /* noop */ }
      setSaveStatusTemp('saved');
    } catch { setSaveStatusTemp('error'); }
  };

  // N+93 (#10) — 업무 단계 되돌리기 (직전 상태로). 권한·이력은 backend 가 판정.
  const [reverting, setReverting] = useState(false);
  const revertStatus = async () => {
    if (!detailTask || reverting) return;
    setReverting(true);
    try {
      const r = await apiFetch(`/api/tasks/${detailTask.id}/revert-status`, { method: 'POST' });
      const j = await r.json();
      if (j.success) {
        onPatch?.({ id: detailTask.id, status: j.data.status });
        await loadDetail(detailTask.id);
        setSaveStatusTemp('saved');
      } else {
        setSaveStatusTemp('error');  // nothing_to_revert / 권한 — 조용히(배지 점멸)
      }
    } catch { setSaveStatusTemp('error'); }
    finally { setReverting(false); }
  };

  // #93-ⓑ 전수 — 워크플로우 액션 후 인플레이스 갱신(전체 교체 금지).
  //   기존 setDetailTask(detailR.data) 전체 교체는 본문/액션카드까지 리렌더해 "사라졌다 나타나는" 깜빡임.
  //   (1) status·진행률 등 스칼라는 액션 응답에서 즉시 인플레이스 병합 → 액션카드 지연 점프 제거.
  //   (2) 리뷰어·이력·댓글·첨부는 background 보강하되 body/description(RichEditor 바인딩)은 prev 레퍼런스 유지
  //       → 값이 같아도 새 객체로 교체되며 생기던 에디터 리렌더/깜빡임 원천 차단(RichEditor value===ref 가드 정합).
  const refreshAfterAction = async (taskData?: Record<string, unknown>) => {
    if (!detailTask) return;
    const id = detailTask.id;
    // (1) 액션 응답의 status 등 스칼라 즉시 인플레이스 (네트워크 왕복 전에 액션카드 전환)
    if (taskData && typeof taskData.status === 'string') {
      const td = taskData;
      setDetailTask(prev => prev ? {
        ...prev,
        status: td.status as string,
        progress_percent: (td.progress_percent ?? prev.progress_percent) as number,
        actual_hours: (td.actual_hours ?? prev.actual_hours) as number | null,
        actual_source: (td.actual_source ?? prev.actual_source) as 'auto' | 'user' | null,
      } as TaskDetail : prev);
      onPatch?.({ id, status: td.status as string, progress_percent: td.progress_percent as number | undefined });
    }
    // (2) 리뷰어·이력·댓글·첨부 보강 — body/description 은 prev 유지(깜빡임 방지)
    try {
      const [wfR, detailR] = await Promise.all([
        apiFetch(`/api/tasks/${id}/workflow`).then(r => r.json()),
        apiFetch(`/api/tasks/${id}/detail`).then(r => r.json()),
      ]);
      if (wfR.success) {
        setReviewers(wfR.data.reviewers || []); setWatchers(wfR.data.watchers || []); setCollabs(wfR.data.collaborators || []);
        setHistory(wfR.data.history || []);
        setReviewPolicy(wfR.data.task?.review_policy || 'all');
      }
      if (detailR.success) {
        setDetailTask(prev => prev ? {
          ...prev,
          ...detailR.data,
          body: prev.body,                 // RichEditor 바인딩 — 레퍼런스 유지
          description: prev.description,    // RichEditor 바인딩 — 레퍼런스 유지
        } as TaskDetail : detailR.data);
      }
    } catch { /* ignore */ }
    onRefresh?.();
  };
  // #93-ⓑ — 워크플로(이력·리뷰어)만 갱신. detailTask 전체 교체 없음 → 본문·설명 RichEditor 리렌더 X (깜빡임 제거).
  //   status 같은 가벼운 필드 전이는 호출부가 setDetailTask 로 인플레이스 병합하고, 이력/리뷰어만 이걸로 보강.
  const refreshWorkflowOnly = async (id: number) => {
    try {
      const wfR = await apiFetch(`/api/tasks/${id}/workflow`).then(r => r.json());
      if (wfR.success) {
        setReviewers(wfR.data.reviewers || []); setWatchers(wfR.data.watchers || []); setCollabs(wfR.data.collaborators || []);
        setHistory(wfR.data.history || []);
        setReviewPolicy(wfR.data.task?.review_policy || 'all');
      }
    } catch { /* ignore */ }
  };
  const callAction = async (path: string, method: 'POST'|'DELETE'|'PATCH' = 'POST', body?: unknown) => {
    if (!detailTask || actionBusy) return;
    setActionBusy(true);
    try {
      const opts: RequestInit = { method };
      if (body) { opts.headers = { 'Content-Type': 'application/json' }; opts.body = JSON.stringify(body); }
      const r = await (await apiFetch(`/api/tasks/${detailTask.id}${path}`, opts)).json();
      if (!r.success) setActionError(r.message || (t('action.failed', '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.') as string));
      else setActionError(null);
      if (r.success) {
        // approve 는 { task, new_status }, 나머지 status 전이는 task.toJSON() — 둘 다에서 task 객체 추출.
        const taskData = (r.data && typeof r.data === 'object' && 'task' in r.data) ? r.data.task : r.data;
        await refreshAfterAction(taskData);
        // N+35 — 즉시 인박스 카드 동기화 안전망 (socket broadcast 와 별개로 같은 탭의 TodoPage 즉시 reload).
        // socket 지연/끊김 케이스에서도 카드 갱신 보장. 사용자 호소: "확인필요 카드 실시간 갱신 안 됨"
        try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
        // status 전이(시작/취소/완료 등)는 Focus 위젯 상태에도 영향 → 좌측 위젯 즉시 동기화 (#93-ⓑ 정합).
        try { window.dispatchEvent(new CustomEvent('focus:refresh')); } catch { /* noop */ }
      }
      return r;
    } finally { setActionBusy(false); }
  };
  // #206 보류 / 외부컨펌 — 전용 액션 라우트 경유 (hold_prev_status 세팅·이력·알림이 액션 계층에 있다)

  const actHold = async () => {
    const reason = holdReason.trim();
    const r = await callAction('/hold', 'POST', reason ? { reason } : undefined);
    if (r?.success) {
      setHoldFormOpen(false); holdDraft.clear();
      // 접근성(설계 §2-10) — 눌렀던 [보류] 버튼이 사라지면 focus trap 이 첫 tabbable("돌아가기")로
      //   회수해 키보드 사용자가 위치를 잃는다. 새로 나타난 배너의 [보류 해제]로 옮겨 맥락을 잇는다.
      //   ★ 이 드로어는 보류 성공 직후 언마운트→재마운트된다(실측 +5ms 소멸 / +55ms 재생성).
      //     그래서 인스턴스 내부 state·ref 로는 의도가 전달되지 않는다 — 1~4차 시도가 전부 여기서
      //     죽었다. 모듈 스코프에 남겨 **새 인스턴스가 마운트될 때 소비**한다.
      //   비교 대상은 재마운트된 인스턴스의 `taskId` 프롭이므로 같은 값을 남긴다
      //   (`detailTask` 는 await 이후라 타입상 null 가능 — 그리고 프롭이 진짜 기준이다).
      pendingResumeFocusTaskId = taskId ?? null;
    }
  };
  const actResume = () => callAction('/resume');
  const actExternalReview = async () => {
    if (!detailTask || actionBusy) return;
    const id = detailTask.id;
    setActionBusy(true);
    try {
      const r = await apiFetch(`/api/tasks/by-business/${bizId}/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'external_review' }),
      });
      if (!r.ok) return;   // 가드 거절 시 로컬 반영 금지 (거짓 성공 방지)
      const j = await r.json();
      await refreshAfterAction(j?.data);
      try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
      try { window.dispatchEvent(new CustomEvent('focus:refresh')); } catch { /* noop */ }
    } finally { setActionBusy(false); }
  };
  const actAck = () => callAction('/ack');
  // #271 — 메시지를 곁들인 확인 요청. 백엔드가 note 를 이력 + 댓글 양쪽에 남긴다.
  const submitReviewWithNote = async () => {
    if (!detailTask) return;
    const note = submitNote.trim();
    // ★ 대기 중인 본문 자동저장을 **먼저 거둔다.** 그대로 두면 제출로 status 가 reviewing 이 된 뒤에
    //   뒤늦은 PUT 이 날아가 서버 가드(body_locked)에 막히고, 화면엔 이유 없는 "저장 실패" 만 뜬다.
    const bodyKey = `${detailTask.id}:body`;
    delete pendingFieldsRef.current[bodyKey];   // 제출이 본문을 같이 보낸다 — 떠날 때 따로 보내지 않는다
    if (debouncedRef.current[bodyKey]) {
      window.clearTimeout(debouncedRef.current[bodyKey]);
      delete debouncedRef.current[bodyKey];
    }
    const draft = bodyDraftRef.current;
    const payload: Record<string, unknown> = {};
    if (note) payload.note = note;
    // 손댄 적이 있을 때만 보낸다 — 안 건드렸으면 서버의 현재 본문이 정답이다.
    if (draft !== null && draft !== (detailTask.body || '')) payload.body = draft;
    const r = await callAction('/submit-review', 'POST', Object.keys(payload).length ? payload : undefined);
    if (r?.success) { setSubmitOpen(false); submitDraft.clear(); bodyDraftRef.current = null; }
  };
  const actCancelReview = () => callAction('/cancel-review');
  const actComplete = () => callAction('/complete');
  // #112c — 승인에도 코멘트를 남길 수 있다 (백엔드는 이미 note 를 받아 system_approve 댓글을 만든다).
  //   코멘트는 선택 — 빈 채로 승인해도 그대로 통과. 반려 폼과 같은 인라인 확장 패턴.
  const submitApprove = async () => {
    const note = approveNote.trim();
    const r = await callAction('/reviewers/me/approve', 'POST', note ? { note } : undefined);
    if (r?.success) { setApproveOpen(false); approveDraft.clear(); }
  };
  const actRevert = () => callAction('/reviewers/me/revert');
  const actStart = async () => {
    if (!detailTask || actionBusy) return;
    const id = detailTask.id;
    setActionBusy(true);
    try {
      const r = await apiFetch(`/api/tasks/by-business/${bizId}/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_progress' }),
      });
      if (!r.ok) return;  // 권한·가드 거절 시 로컬 in_progress 적용 금지(거짓 성공 방지). busy 는 finally 가 해제.
      // #93-ⓑ — "진행 시작" 깜빡임 제거: 전체 refetch(refreshAfterAction) 대신 status 만 인플레이스 병합.
      //   본문/설명 RichEditor·댓글 등 무관한 영역은 그대로 두고, 이력·리뷰어만 가볍게 보강.
      setDetailTask(prev => prev ? { ...prev, status: 'in_progress' } as TaskDetail : prev);
      onPatch?.({ id, status: 'in_progress' });
      refreshWorkflowOnly(id);
      // status 'in_progress' 진입 = Focus auto-start trigger (N+32 옵션 A). 좌측 위젯 즉시 동기화.
      try { window.dispatchEvent(new CustomEvent('inbox:refresh')); } catch { /* noop */ }
      try { window.dispatchEvent(new CustomEvent('focus:refresh')); } catch { /* noop */ }
      onRefresh?.();
    } finally { setActionBusy(false); }
  };
  const submitRevision = async () => {
    if (!detailTask) return;
    const note = revisionNote.trim();
    // 비워도 되는 것은 이번 라운드에 내 댓글이 있을 때뿐 — 서버가 다시 판정한다(#466)
    if (!note && !detailTask.my_revision_ref_comment_id) return;
    const hasAttach = revisionFiles.length > 0 || revisionExistingFileIds.length > 0 || revisionExistingPostIds.length > 0;
    const r = await callAction('/reviewers/me/revision', 'POST', { note });
    if (r && !r.success && r.message === 'note_required_for_revision') {
      setActionError(t('errors.note_required_for_revision', '이번 라운드에 남긴 댓글이 없어요. 수정할 내용을 적어 주세요') as string);
    }
    if (!r?.success) return;
    // #112 — 참고 파일을 수정요청 댓글(context='comment')에 연결. addComment 와 동일 인프라.
    const commentId = r.data?.revision_comment_id as number | undefined;
    if (commentId && hasAttach) {
      try {
        // ★ apiFetch 는 HTTP 오류에 **throw 하지 않는다** — 그래서 옛 try/catch 는 500 을 못 잡았고,
        //   첨부가 안 붙었는데 사용자는 붙은 줄 알았다. res.ok 를 직접 본다.
        let failed = 0;
        for (const f of revisionFiles) {
          const fd = new FormData();
          fd.append('file', f, f.name);
          const res = await apiFetch(`/api/tasks/${detailTask.id}/attachments?context=comment&commentId=${commentId}`, { method: 'POST', body: fd });
          if (!res.ok) failed += 1;
        }
        if (revisionExistingFileIds.length > 0 || revisionExistingPostIds.length > 0) {
          const res = await apiFetch(`/api/tasks/${detailTask.id}/attachments/link`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ file_ids: revisionExistingFileIds, post_ids: revisionExistingPostIds, context: 'comment', comment_id: commentId }),
          });
          if (!res.ok) failed += revisionExistingFileIds.length + revisionExistingPostIds.length;
        }
        // 수정요청 전이 자체는 이미 성립했다 — 되돌리지 않고 **무엇이 빠졌는지만** 알린다.
        if (failed > 0) setActionError(t('attach.partialFail', { n: failed, defaultValue: '수정요청은 보냈지만 첨부 {{n}}건이 올라가지 않았습니다. 댓글에서 다시 첨부해 주세요.' }) as string);
        await refreshAfterAction();  // 첨부 반영 위해 댓글 스레드 재조회
      } catch { setActionError(t('attach.failed', '첨부를 올리지 못했습니다. 댓글에서 다시 첨부해 주세요.') as string); }
    }
    setRevisionOpen(false); revisionDraft.clear();
    setRevisionFiles([]); setRevisionExistingFileIds([]); setRevisionExistingPostIds([]); setRevisionPickerOpen(false);
  };
  /** 일반 밖 업무 + 바깥 사람이면 확인 창을 거쳐 proceed, 아니면 바로 proceed. */
  const gateExternalOnRestricted = (uid: number | null, proceed: () => void) => {
    const ext = uid != null ? externals.find(e => e.user_id === uid && !members.some(m => m.user_id === uid)) : undefined;
    if (ext && detailTask && (detailTask.security_level || 'general') !== 'general') { setNameExtAsk({ name: ext.name, proceed }); return; }
    proceed();
  };
  const addReviewer = async (userId: number) => {
    const inActiveRound = detailTask && (detailTask.status === 'reviewing' || detailTask.status === 'revision_requested');
    if (inActiveRound) { setPendingReviewerAdd(userId); return; }
    await callAction('/reviewers', 'POST', { user_id: userId });
  };
  const confirmAddReviewer = async () => {
    if (!pendingReviewerAdd) return;
    await callAction('/reviewers', 'POST', { user_id: pendingReviewerAdd });
    setPendingReviewerAdd(null);
  };
  const removeReviewer = async (userId: number) => { await callAction(`/reviewers/${userId}`, 'DELETE'); };
  // 참조자 — 차이만 보낸다(추가 POST · 빼기 DELETE). 본인 빠지기도 같은 DELETE(서버가 본인이면 관리 권한 없이 허용)
  const changeWatchers = (next: number[]) => {
    const added = next.find(id => !watchers.some(w => w.user_id === id));
    const removed = watchers.find(w => !next.includes(w.user_id));
    if (added != null) void callAction('/watchers', 'POST', { user_id: added });
    else if (removed) void callAction(`/watchers/${removed.user_id}`, 'DELETE');
  };
  const changePolicy = async (p: 'all'|'any') => {
    if (p === reviewPolicy) return;
    await callAction('/policy', 'PATCH', { review_policy: p });
  };

  const handleDelete = async (scope?: 'single' | 'future') => {
    if (!detailTask || deleting) return;
    setDeleting(true);
    setDeleteErr(null);
    try {
      const r = await apiFetch(`/api/tasks/by-business/${bizId}/${detailTask.id}${scope ? `?series_scope=${scope}` : ''}`, { method: 'DELETE' });
      const j = await r.json();
      if (!j.success) {
        // N+93 — 구체 이유 표시 (confirm 다이얼로그 안에 유지). 조용한 실패 제거.
        const code = String(j.message || '');
        const reason = /task has activity/.test(code)
          ? t('detail.delete.errActivity', '이 업무에는 댓글·이력·리뷰어가 있어 작성자가 삭제할 수 없습니다. 워크스페이스 관리자(owner/admin)에게 요청하세요.')
          : /only workspace owner|forbidden/.test(code)
          ? t('detail.delete.errPermission', '삭제 권한이 없습니다. 워크스페이스 관리자(owner/admin)만 삭제할 수 있습니다.')
          : t('detail.delete.errGeneric', '삭제하지 못했습니다. 잠시 후 다시 시도해주세요.');
        setDeleteErr(reason as string);
        return;
      }
      onRefresh?.();
      onClose();
    } catch {
      setDeleteErr(t('detail.delete.errGeneric', '삭제하지 못했습니다. 잠시 후 다시 시도해주세요.') as string);
    } finally {
      setDeleting(false);
    }
  };

  // ── Cue 재실행 ──
  const [cueRerunning, setCueRerunning] = useState(false);
  const [cueRerunError, setCueRerunError] = useState<string | null>(null);
  const rerunCue = async () => {
    if (!detailTask || cueRerunning) return;
    setCueRerunning(true);
    setCueRerunError(null);
    try {
      const r = await apiFetch(`/api/tasks/${detailTask.id}/cue/rerun`, { method: 'POST' });
      const j = await r.json();
      if (!j.success) {
        // 사유 묶음이 오면 그 문구로(영문 코드를 그대로 보이지 않는다) — 다시 읽어 패널 사유 줄도 맞춘다
        setCueRerunError(j.group ? (t(`detail.cue.reason.${j.group}`, t('detail.cue.reason.temporary')) as string) : (j.message || 'unknown_error'));
        if (j.group) {
          try {
            const d = await (await apiFetch(`/api/tasks/${detailTask.id}/detail`)).json();
            if (d.success && d.data?.cue_meta) setDetailTask(prev => prev ? { ...prev, cue_meta: d.data.cue_meta } as TaskDetail : prev);
          } catch { /* 사유 줄 갱신은 부가 */ }
        }
        return;
      }
      setDetailTask(prev => prev ? { ...prev, ...j.data } as TaskDetail : prev);
      onPatch?.({ id: detailTask.id, body: j.data.body, status: j.data.status });
    } catch {
      setCueRerunError('network_error');
    } finally {
      setCueRerunning(false);
    }
  };

  // #121 — 댓글 박스에 이미지 붙여넣기(Cmd+V) 업로드. 스크린샷 붙여넣기 지원 (기존엔 picker 만).
  const handleCommentPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imgs: File[] = [];
    const stamp = Date.now();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'file' && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) {
          const ext = it.type.split('/')[1] || 'png';
          const named = (f.name && f.name !== 'image.png')
            ? f : new File([f], `pasted-${stamp}-${imgs.length + 1}.${ext}`, { type: it.type }); // 한 번에 여러 장이면 같은 이름이 되던 것(2026-11-06)
          imgs.push(named);
        }
      }
    }
    if (imgs.length) {
      e.preventDefault();  // data URI 텍스트 붙여넣기 방지
      setCommentFiles(prev => [...prev, ...imgs]);
    }
  };

  const addComment = async () => {
    if (!detailTask || commentSending) return;
    const hasContent = newComment.trim().length > 0;
    const hasNew = commentFiles.length > 0;
    // 운영 (Irene): 문서(post)만 골랐을 때도 첨부로 인정한다 — 여태 파일만 봤다
    const hasExisting = commentExistingFileIds.length > 0 || commentExistingPostIds.length > 0;
    if (!hasContent && !hasNew && !hasExisting) return;
    setCommentSending(true);
    try {
      const content = newComment.trim() || '(첨부파일)';
      const r = await (await apiFetch(`/api/tasks/${detailTask.id}/comments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      })).json();
      if (!r.success) return;
      const comment = r.data;
      const attached: CommentAttach[] = [];
      // 1) 새 파일 업로드 — ★ 실패한 파일은 입력칸에 남긴다(2026-11-06). 옛: 조용히 버려 «3장 올렸는데 2장» 을 알 길이 없었다.
      const failedFiles: File[] = [];
      for (const f of commentFiles) {
        const fd = new FormData();
        fd.append('file', f, f.name);
        const ur = await apiFetch(`/api/tasks/${detailTask.id}/attachments?context=comment&commentId=${comment.id}`, { method: 'POST', body: fd });
        const uj = await ur.json().catch(() => ({ success: false }));
        if (!uj.success) { failedFiles.push(f); continue; }
        attached.push({
          id: uj.data.id, stored_name: uj.data.stored_name,
          original_name: uj.data.original_name, file_size: uj.data.file_size, mime_type: uj.data.mime_type,
        });
      }
      // 2) 기존 워크스페이스 파일 link
      if (hasExisting) {
        const lr = await apiFetch(`/api/tasks/${detailTask.id}/attachments/link`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_ids: commentExistingFileIds, post_ids: commentExistingPostIds, context: 'comment', comment_id: comment.id }),
        });
        const lj = await lr.json();
        if (lj.success && Array.isArray(lj.data)) {
          for (const a of lj.data) attached.push({
            id: a.id, stored_name: a.stored_name,
            original_name: a.original_name, file_size: a.file_size, mime_type: a.mime_type,
          });
        }
      }
      setDetailTask(prev => prev ? { ...prev, comments: [...(prev.comments || []), { ...comment, attachments: attached }] } : prev);
      commentDraft.clear(); setCommentFiles(failedFiles);
      setCommentExistingFileIds([]); setCommentExistingPostIds([]); setCommentPickerOpen(false);
    } finally { setCommentSending(false); }
  };

  const optionLabel = (status: string, role: string): string => {
    const task = detailTask; if (!task) return status;
    const isReq = task.source === 'internal_request' || task.source === 'qtalk_extract';
    if (status === 'not_started' && isReq && !task.request_ack_at) {
      return t(`status.task_requested.${role}`, t('status.task_requested.observer', '업무요청')) as string;
    }
    return t(`status.${status}.${role}`, t(`status.${status}.observer`, status)) as string;
  };

  // 머리줄 제목 편집 권한 — 본문의 canEditTitle 과 같은 술어(작성자·담당자·owner·admin·platform_admin, 서버 FIELD_RULES.title).
  const headerCanEditTitle = (() => {
    if (!detailTask) return false;
    const roles = getRoles({
      assignee_id: detailTask.assignee_id, created_by: detailTask.created_by,
      request_by_user_id: detailTask.request_by_user_id, reviewers: reviewers.map(rv => ({ user_id: rv.user_id })),
    }, myId);
    const wsRole = (user?.workspaces || []).find(w => w.business_id === bizId)?.role
      || (user?.business_id === bizId ? user?.business_role : null);
    return detailTask.created_by === myId || roles.includes('assignee')
      || wsRole === 'owner' || wsRole === 'admin' || actsAsPlatformAdmin(user);
  })();

  return (<>
    <Backdrop onClick={onClose} />
    <Drawer ref={drawerRef} role="dialog" aria-modal="true" aria-label={detailTask?.title || 'task detail'} $w={localWidth} onMouseDown={(e) => e.stopPropagation()}>
      <ResizeHandle onMouseDown={startResize} />
      <DrawerHeader data-testid="task-detail-header">
        {/* 밴드1 = «< 제목 · 액션» — 다른 상세(문서·메일·노트)와 같은 모양. 뒤로는 아이콘 하나(폰은 ✕ 대신 이것만). */}
        <BackBtn type="button" onClick={onClose} data-testid="task-detail-back"
          aria-label={t('detail.back', '돌아가기') as string} title={t('detail.back', '돌아가기') as string}>
          <BackChevron />
        </BackBtn>
        <HeaderTitleSlot>
          {detailTask && (editingTitle ? (
            <TitleInput autoFocus value={titleDraft}
              onChange={e => setTitleDraft(e.target.value)}
              onBlur={() => {
                if (titleDraft.trim() && titleDraft.trim() !== detailTask.title) {
                  saveField('title', titleDraft.trim());
                }
                setEditingTitle(false);
              }}
              onKeyDown={e => {
                if (isEnterAction(e)) { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                if (e.key === 'Escape') { e.stopPropagation(); setTitleDraft(''); setEditingTitle(false); }
              }} />
          ) : (
            <Title data-testid="task-detail-title"
              role={headerCanEditTitle ? 'button' : undefined}
              tabIndex={headerCanEditTitle ? 0 : undefined}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={headerCanEditTitle
                ? (e) => { e.stopPropagation(); setTitleDraft(detailTask.title); setEditingTitle(true); }
                : undefined}
              onKeyDown={headerCanEditTitle
                ? (e) => { if (isEnterAction(e)) { e.preventDefault(); setTitleDraft(detailTask.title); setEditingTitle(true); } }
                : undefined}
              title={headerCanEditTitle
                ? (t('detail.clickToEdit', '클릭하여 수정') as string)
                : (t('detail.readOnlyHint', '편집 권한이 없습니다 (참고용)') as string)}>
              <TitleText>{detailTask.title}</TitleText>
              {headerCanEditTitle && <TitleEditIcon aria-hidden>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                </svg>
              </TitleEditIcon>}
            </Title>
          ))}
        </HeaderTitleSlot>
        <SaveStatusPill $status={saveStatus}>
          {saveStatus === 'saving' && <><PillSpinner/>{t('save.saving', '저장 중')}</>}
          {saveStatus === 'saved' && <><CheckIcon size={11} style={{ verticalAlign: '-1px' }} /> {t('save.saved', '저장됨')}</>}
          {saveStatus === 'error' && <>! {t('save.error', '저장 실패')}</>}
        </SaveStatusPill>
        {detailTask && (
          <ShareIconBtn type="button" onClick={() => setShareOpen(true)}
            title={t('detail.share', { defaultValue: '공유' }) as string}
            aria-label={t('detail.share', { defaultValue: '공유' }) as string}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
          </ShareIconBtn>
        )}
        {/* N+63 — 복사 (담당자/마감일/시작일/진행률/실제시간 리셋, 본문·설명·예측시간·카테고리·프로젝트 복사) */}
        {detailTask && onDuplicated && (
          <DuplicateIconBtn type="button" onClick={handleDuplicate} disabled={duplicating}
            title={t('detail.duplicate', { defaultValue: '복사 (담당자·날짜 리셋)' }) as string}
            aria-label={t('detail.duplicateShort', { defaultValue: '복사' }) as string}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </DuplicateIconBtn>
        )}
        <CloseBtn onClick={onClose} title={t('detail.close', '닫기') as string}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </CloseBtn>
      </DrawerHeader>
      {actionError && (
        <ActionErrorBar role="alert">
          <span>{actionError}</span>
          <ActionErrorClose type="button" onClick={() => setActionError(null)} aria-label={t('common.close', '닫기') as string}>×</ActionErrorClose>
        </ActionErrorBar>
      )}
      <Scroll>
        {!detailTask ? (
          <DetailFallback
            status={detailStatus === 'ready' ? 'loading' : detailStatus}
            businessId={otherWsBizId}
            onRetry={taskId ? () => { void loadDetail(taskId); } : undefined}
            onBack={onClose}
          />
        ) : (() => {
          const myRoles = getRoles({
            assignee_id: detailTask.assignee_id, created_by: detailTask.created_by,
            request_by_user_id: detailTask.request_by_user_id, reviewers: reviewers.map(rv => ({ user_id: rv.user_id })),
          }, myId);
          const iAmAssignee = myRoles.includes('assignee');
          const iAmReviewer = myRoles.includes('reviewer');
          const iAmRequesterOrOwner = myRoles.includes('requester');
          // 사이클 N+5 — PERMISSION_MATRIX §5.7 책임선 분리:
          //   title/category    → 작성자/담당자/owner/admin
          //   description (의뢰)→ **작성자만** (2026-09-07 — 직급 예외 없음)
          //   body (결과물)     → **담당자만** (2026-09-07 — 직급 예외 없음)
          const iAmCreator = detailTask.created_by === myId;
          const myWsRole = (user?.workspaces || []).find(w => w.business_id === bizId)?.role
            || (user?.business_id === bizId ? user?.business_role : null);
          const isPlatformAdmin = actsAsPlatformAdmin(user);
          const iAmWsOwner = myWsRole === 'owner' || isPlatformAdmin;
          // 단계 직접 변경(드롭다운)은 owner/admin 만 — 일반 멤버는 워크플로 버튼(ack/제출/승인 등)으로만 전이.
          // 단계를 마음대로 점프하면 컨펌·검토 우회됨 (운영 피드백 #10).
          const canDirectStatus = myWsRole === 'owner' || myWsRole === 'admin' || isPlatformAdmin;
          const tz = user?.workspace_timezone || 'Asia/Seoul';
          //   ★ admin 을 빼면 백엔드는 200 인데 화면만 "읽기 전용" 이 된다 — 같은 파일의
  //     canEditTags/Dates/Project 는 이미 admin 을 포함하고 title 만 빠져 있던 옛 불일치다.
  //     게이트 술어는 서버·프론트 양쪽이 같아야 한다(memory feedback_predicate_must_match_both_sides).
  const canEditTitle = iAmCreator || iAmAssignee || iAmWsOwner || myWsRole === 'admin';
          // #250 — 태그는 "이 업무가 무엇에 관한 것인가" 라 title/category 축(의뢰자+수행자 둘 다).
          //   백엔드 routes/task_tags.js `PUT /:id/tags` 분기와 미러다.
          const canEditTags = iAmCreator || iAmAssignee || iAmWsOwner || myWsRole === 'admin';
          // ★ 2026-09-07 — **책임선에는 직급 예외가 없다** (Irene: "owner든 admin이든 누구든
          //   그 기준이 맞는 거 아냐?"). 서버 FIELD_RULES.description/body 와 같은 술어다 —
          //   갈라지면 화면은 열려 있는데 저장이 403 이 되거나(또는 그 반대) 한다.
          //   ★ 이 값이 바뀌면 아래 "확인 요청 중이라 잠겨 있습니다" 안내도 담당자에게만 보인다.
          //     그 문구는 담당자에게 하는 말인데 여태 platform_admin 에게도 떴다(Irene 신고).
          const canEditDescription = iAmCreator;
          const canEditBody = iAmAssignee;
          // ── 결과물은 **상태에 따라 쓰기/읽기가 갈린다** (2026-09-05 재설계) ────────────
          //   Irene: "입력란에 있는게 굳이 아래에 버전으로 또 있는 이유가 뭐야? … 그냥 결과물에
          //           새버전 결과물 입력하기 눌러서 새입력란이 보여야지. 기존 거 저장하고."
          //   같은 칸이 늘 열려 있으니 "지금 쓰는 것" 과 "이미 낸 것" 이 구별되지 않았다.
          //   → 컨펌 중·외부 확인 중·닫힌 뒤에는 **읽기**로 두고, 다시 쓰려면 버튼으로 새 회차를 연다.
          //   ★ 서버 가드(routes/tasks.js `body_locked`)와 **같은 집합**이어야 한다 —
          //     갈라지면 화면은 열려 있는데 저장은 409 로 막히는 "저장 실패" 가 된다.
          const bodyEditable = canEditBody
            && ['not_started', 'waiting', 'in_progress', 'revision_requested', 'on_hold'].includes(detailTask.status);
          // 빈 결과물을 회차로 남기지 않는다(서버도 400 empty_body 로 막는다 — 같은 규칙).
          //   HTML 태그를 걷어낸 실제 글자로 판정한다: `<p></p>` 는 비어 있는 것이다.
          const hasBodyText = String(detailTask.body || '').replace(/<[^>]*>/g, '').trim().length > 0;
          // ★ **모르는 번호는 말하지 않는다.** 예전엔 목록을 읽기 전 `review_round`(컨펌 라운드 수)로
          //   근사했는데, 되돌리기 백업 회차를 안 세는 값이라 잠깐이지만 **틀린 번호**가 떴다
          //   (Fable 게이트 2026-09-05 실측: 30ms 동안 v3 → 실제 v5). 근사치를 없애고,
          //   목록을 읽기 전에는 번호 없는 문구를 쓴다. 정본은 언제나 박제 목록이다.
          const roundKnown = lastDeliverableRound >= 0;
          const shownRound = lastDeliverableRound;
          // ★ 2026-09-08 Irene: "뒤에 버전 붙이면 새것이 이 버전 같잖아. 그럼 다음 새로 생성될
          //   버전이 붙어야지. v2. 그리고 입력란 버전이 지금 무슨 버전인지 알아야하고."
          //   그래서 번호를 **둘로 나눈다**:
          //     · `nextVersionNo`  = 지금 입력란에 쓰는 것이 남으면 될 번호  → 입력란이 이걸 말한다
          //     · `afterSaveVersionNo` = 남긴 **뒤에 새로 쓰게 될** 번호      → 버튼이 이걸 단다
          //   하나로 쓰면 버튼의 (v1)이 "지금 것이 v1" 인지 "새것이 v1" 인지 구별되지 않는다.
          const nextVersionNo = lastDeliverableRound + 1;
          const afterSaveVersionNo = nextVersionNo + 1;
          // 완료된 업무를 이어서 고치는 유일한 문 = 새 회차 시작(actStart). 취소된 업무는 열지 않는다.
          const reviseAvailable = canEditBody && detailTask.status === 'completed';
          const canEditRecurrence = iAmCreator || iAmWsOwner || myWsRole === 'admin';  // 백엔드 FIELD_RULES(작성자 ∨ owner/admin)와 일치 — admin 이 빠져 «읽기 전용» 이었다
          // 공개 범위·보안등급 — 서버 FIELD_RULES.vlevel·security_level(작성자 ∨ owner/admin)과 같은 집합.
          //   고객에게는 칸 자체를 그리지 않는다(고객 응답엔 값이 없다).
          const canEditSecurity = iAmCreator || iAmWsOwner || myWsRole === 'admin';
          const showSecurity = isPlatformAdmin || myWsRole === 'owner' || myWsRole === 'admin' || myWsRole === 'member';
          // 운영 #279 — 기간(착수·마감). 여태 이 플래그가 **아예 없어서** 담당자에게 편집 가능한
          //   UI 를 열어두고 저장 시점에 403 "저장 실패" 만 띄웠다. 백엔드 FIELD_RULES.due_date/
          //   start_date(담당자/작성자/owner/admin)와 정확히 같은 집합이어야 한다.
          //   ★ admin 포함 — 안 넣으면 admin 에게 "읽기 전용 UI 인데 실제로는 저장됨" 불일치가 생긴다.
          const canEditDates = iAmCreator || iAmAssignee || iAmWsOwner || myWsRole === 'admin';
          // 마일스톤(주요 업무) — 백엔드 FIELD_RULES.is_milestone(담당/작성/owner/admin)와 일치
          const canMilestone = iAmCreator || iAmAssignee || canDirectStatus;
          // 프로젝트 이관 = '내 업무 정리' → 담당자·작성자·owner·admin 모두 허용 (운영 #42, 2026-06-16 정책 완화).
          // 백엔드 FIELD_RULES.project_id 와 일치.
          const canEditProject = iAmAssignee || iAmCreator || iAmWsOwner || myWsRole === 'admin';
          const myReviewer = reviewers.find(rv => rv.user_id === myId);
          const dStatus = displayStatus(detailTask, todayStr);
          const sc = STATUS_COLOR[dStatus];
          const role = primaryPerspective(myRoles);
          const statusLabel = getStatusLabel(detailTask, role, todayStr, (k, f) => t(k, f || '') as string);
          const ackAvailable = iAmAssignee && dStatus === 'task_requested';
          const resumeFromRevision = iAmAssignee && detailTask.status === 'revision_requested' && reviewers.length === 0;
          const startAvailable = iAmAssignee && !ackAvailable && (detailTask.status === 'not_started' || detailTask.status === 'waiting' || resumeFromRevision);
          // ★ 2026-12-19 (Irene «진행안했어도 확인요청 보낼 수 있어야» · docs/TASK_ROW_QUICK_REVIEW_DESIGN.md §3) — 시작 전·진행대기에서도.
          //   서버(submitReview)는 원래 받았다. 미확인 요청이면 확인이 먼저(ackAvailable) — 보내기가 확인을 대신하지 않는다.
          //   집합은 목록 행과 같다(popoutQuickAction.SUBMIT_FROM).
          const submitAvailable = iAmAssignee && !ackAvailable && reviewers.length > 0 && SUBMIT_FROM.includes(detailTask.status);
          const SubmitOpenTone = startAvailable ? ActionSecondary : ActionPrimary;   // 시작 전·진행대기: [진행 시작] 이 주 버튼
          const cancelReviewAvailable = iAmAssignee && detailTask.status === 'reviewing';
          const completeSimple = iAmAssignee && reviewers.length === 0 && detailTask.status === 'in_progress';
          // ★ 2026-09-12 (Irene) — 승인완료(done_feedback) 단계 부활. 컨펌이 끝나도 자동으로 닫지 않고
          //   **담당자가 내용을 보고 마무리**한다. 여기가 그 마무리 버튼의 게이트다.
          //   백엔드도 같은 예외를 둔다(task_actions.complete: done_feedback 이면 컨펌자 있어도 통과).
          const completeFinal = iAmAssignee && detailTask.status === 'done_feedback';
          // #206 보류 / 외부컨펌 — 권한 집합은 status 편집과 동일 (담당자·작성자·owner·admin). 최종 방어는 백엔드.
          const canChangeStatus = iAmAssignee || iAmCreator || iAmWsOwner || myWsRole === 'admin';
          const isOnHold = detailTask.status === 'on_hold';
          const isExternalReview = detailTask.status === 'external_review';
          const holdAvailable = canChangeStatus && !isOnHold
            && !['completed', 'canceled'].includes(detailTask.status);
          // #302 — 컨펌 대기(reviewing)·수정요청 중에도 외부컨펌을 건다. 승인·수정요청 전에 고객
          //   확인을 받아야 하는 일이 실제로 있다. 해제하면 **그 라운드로 돌아온다**(hold_prev_status).
          const externalAvailable = canChangeStatus
            && ['in_progress', 'reviewing', 'revision_requested'].includes(detailTask.status);
          // 운영 #273 — "내가 요청받은 것도 외부컨펌을 쓸 수 있어야 하는데."
          //   실은 권한이 아니라 **상태 전제** 였다: 외부컨펌은 진행 중일 때만 연다(설계 의도).
          //   그런데 조건이 어긋나면 버튼이 아예 렌더되지 않아, 사용자에겐 "없는 기능" 으로 보인다.
          //   → 쓸 수 있는 사람에게는 **비활성 상태로 보여주고 왜 잠겼는지 말한다.**
          //     (게이트를 조이면 대기 상태도 같이 손봐야 한다 — 안 그러면 "영영 안 되는 기능" 이 된다.)
          const externalLocked = canChangeStatus && !externalAvailable && !isExternalReview && !isOnHold
            && !['completed', 'canceled'].includes(detailTask.status);
          const assigneeHasAction = ackAvailable || startAvailable || submitAvailable || cancelReviewAvailable || completeSimple || completeFinal || (detailTask.status === 'reviewing' && reviewers.length > 0 && reviewPolicy === 'all');
          const reviewerCanAct = iAmReviewer && (detailTask.status === 'reviewing' || detailTask.status === 'revision_requested');
          const approvedCount = reviewers.filter(rv => rv.state === 'approved').length;
          const canAddReviewer = iAmAssignee || iAmRequesterOrOwner || myWsRole === 'owner' || myWsRole === 'admin';  // 서버 canManageReviewers(담당·요청·owner/admin)와 같은 술어 — owner·admin 이 빠져 남의 업무에 컨펌자 칸이 없었다
          // 드문 칸 — 보임 = 값 있음 ∨ 이번에 꺼냄(TaskDetailOptionalFields). 메뉴에 뜨는 조건 = 그 칸의 기존 편집 술어(새 권한 판정 0).
          const optShown: Record<OptKey, boolean> = {
            collaborators: optFields.isShown('collaborators', collabs.length > 0),
            reviewers: optFields.isShown('reviewers', reviewers.length > 0 || !!pendingReviewerAdd),
            watchers: optFields.isShown('watchers', watchers.length > 0),
            tags: optFields.isShown('tags', (detailTask.tags || []).length > 0),
            reminder: optFields.isShown('reminder', detailTask.reminder_minutes != null),
            milestone: optFields.isShown('milestone', !!detailTask.is_milestone),
            security: optFields.isShown('security', (detailTask.vlevel || 'L3') !== 'L3' || (detailTask.security_level || 'general') !== 'general'),
            recur: optFields.isShown('recur', recurEnabled || !!detailTask.recurrence_parent_id),
          };
          const optCanAdd: Record<OptKey, boolean> = {
            collaborators: canAddReviewer, reviewers: canAddReviewer, watchers: canAddReviewer,
            tags: canEditTags,
            reminder: myWsRole !== 'client' && canEditDates,
            milestone: detailTask.project_id != null && canMilestone,
            security: showSecurity && canEditSecurity,
            recur: canEditRecurrence,
          };
          // 꺼낸 칸의 고르기 메뉴를 바로 연다 — 마우스 기기만(터치는 키보드가 올라와 폼을 덮는다)
          const optAutoOpen = (k: OptKey) => finePointer && optFields.autoOpenFor(k);
          const memberOptions = members.filter(m => m.user_id !== detailTask.assignee_id && !reviewers.some(rv => rv.user_id === m.user_id));
          // D2-b (#66) — 외부 파트너 후보 (멤버와 중복 제거). 담당자/컨펌자 picker 에 배지로 구분 노출.
          const externalCandidates = externals.filter(e => !members.some(m => m.user_id === e.user_id));
          const externalById = new Map(externalCandidates.map(e => [e.user_id, e]));
          const externalReviewerOptions = externalCandidates.filter(e => e.user_id !== detailTask.assignee_id && !reviewers.some(rv => rv.user_id === e.user_id));
          const meSuffix = (uid: number) => (uid === myId ? (t('detail.meSuffix', ' (나)') as string) : '');
          // 담당자 셀렉트 옵션 — 멤버(배지 없음) + 외부 파트너(유형 배지 icon)
          const assigneeOptions = [
            ...members.map(m => ({ value: String(m.user_id), label: m.name + meSuffix(m.user_id) })),
            ...externalCandidates.map(e => ({ value: String(e.user_id), label: e.name, icon: <PartnerKindBadge kind={e.kind} size="xs" /> })),
          ];
          const selectedAssigneeOption = detailTask.assignee_id == null ? null : (() => {
            const uid = detailTask.assignee_id;
            const ext = externalById.get(uid);
            if (ext) return { value: String(uid), label: ext.name, icon: <PartnerKindBadge kind={ext.kind} size="xs" /> };
            const m = members.find(mm => mm.user_id === uid);
            return { value: String(uid), label: (m?.name || detailTask.assignee?.name || '-') + meSuffix(uid) };
          })();

          return (<>
            {/* WORK_FLOW §6-B — 이월 연속성 배너: 지난 주부터 넘어온 활성 업무임을 알리고 과거 이력이 살아있음을 인지시킴. */}
            {(() => {
              const active = ['in_progress','reviewing','revision_requested','waiting','external_review'].includes(detailTask.status);
              const created = (detailTask.created_at || '').slice(0,10);
              const mon = (() => { const d = new Date(); const off = (d.getDay()+6)%7; d.setDate(d.getDate()-off); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
              if (!active || !created || created >= mon) return null;
              const spent = Number(detailTask.actual_hours || 0);
              const spentStr = (Math.round(spent*10)/10).toString();
              const weekStr = weekFocusH.toString();
              return (
                <CarriedBanner>
                  <CarriedTag>{t('detail.carried.tag','이월')}</CarriedTag>
                  <span>{weekFocusH > 0
                    ? t('detail.carried.bodyWeek', { week: weekStr, total: spentStr, defaultValue: '지난주부터 진행 중 · 이번주 {{week}}h · 누적 {{total}}h 투입 — 아래에 이력·대화·메모가 모두 남아 있어요' })
                    : spent > 0
                      ? t('detail.carried.bodySpent', { h: spentStr, defaultValue: '지난주부터 진행 중 · 누적 {{h}}h 투입 — 아래에 이력·대화·메모가 모두 남아 있어요' })
                      : t('detail.carried.body', '지난주부터 진행 중 — 아래에 이력·대화·메모가 모두 남아 있어요')}</span>
                </CarriedBanner>
              );
            })()}
            {/* Cue·AI 앱으로 만든 업무 표시는 혼자 한 줄을 쓰지 않는다 — 아래 메타 줄의 작성 칩에 «AI 작성» 으로 들어간다
                (2026-10-27 Irene «한줄을 차지하잖아 … 다음 줄 날짜 앞에 넣어. AI가 이 날짜에 만들었음으로»). */}
            {/* #90 — 자동추출 업무의 원본(출처) 링크: 어느 대화·메일에서 왔는지 돌아가기 */}
            {detailTask.source_ref && (
              <SourceRefLink
                as={detailTask.source_ref.route ? 'button' : 'div'}
                $clickable={!!detailTask.source_ref.route}
                onClick={detailTask.source_ref.route
                  ? () => { const r = detailTask.source_ref!.route!; onClose(); navigate(r); }
                  : undefined}
                title={detailTask.source_ref.route
                  ? (t('detail.source.open', '원본 보기') as string)
                  : undefined}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                </svg>
                <span>{detailTask.source_ref.type === 'email'
                  ? t('detail.source.fromMail', '원본 메일: {{label}}', { label: detailTask.source_ref.label })
                  : detailTask.source_ref.type === 'meeting'
                    ? t('detail.source.fromNote', '원본 노트: {{label}}', { label: detailTask.source_ref.label })
                    : t('detail.source.fromChat', '원본 대화: {{label}}', { label: detailTask.source_ref.label })}</span>
              </SourceRefLink>
            )}
            <Section>
              {/* 제목은 머리줄(DrawerHeader)로 옮겼다 — 2026-10-13 Irene «업무 상세에 헤더 업무제목이 안 나와».
                  본문 맨 위에만 있으면 조금만 내려도 사라져 지금 무슨 업무인지 알 수 없었다(다른 상세는 밴드1 = «< 제목»). */}
              {/* 업무 흐름 sticky 바 — N+32 옵션 B (단순화). 담당자 본인 + status='in_progress' 일 때만 일시정지/재개.
                  ★ 제목 **아래**에 둔다(2026-10-12 Irene «모바일에서 제목이 안 보여»). 제목 위에 두면 sticky top:0 이라
                    본문을 조금만 올려도 이 바가 Scroll 맨 위에 붙어 제목을 덮는다(폰 390 실측 — 바가 제목 자리를 가렸다). */}
              <TaskFocusBar taskId={detailTask.id} businessId={bizId} assigneeId={detailTask.assignee_id} status={detailTask.status} />
              <Meta>
                <StatusBadgeWrap>
                  {/* 단계 badge — owner/admin 만 직접 변경(드롭다운), 그 외는 읽기전용. 전이는 하단 워크플로 버튼으로. */}
                  {canDirectStatus ? (
                    <StatusBadge as="button" $bg={sc.bg} $fg={sc.fg}
                      onClick={e => { e.stopPropagation(); setStatusOpen(v => !v); }}
                      title={t('list.statusHint', 'Click to change status') as string}
                      aria-haspopup="listbox" aria-expanded={statusOpen}>
                      {focusLive.liveFor(detailTask) ? <LiveStatusText live>{statusLabel}</LiveStatusText> : <><StatusGlyph code={dStatus} /> {statusLabel}</>} ▾
                    </StatusBadge>
                  ) : (
                    <StatusBadge as="span" $bg={sc.bg} $fg={sc.fg} title={statusLabel}>{focusLive.liveFor(detailTask) ? <LiveStatusText live>{statusLabel}</LiveStatusText> : <><StatusGlyph code={dStatus} /> {statusLabel}</>}</StatusBadge>
                  )}
                  {detailTask.review_round != null && detailTask.review_round > 0 &&
                    (detailTask.status === 'reviewing' || detailTask.status === 'revision_requested') &&
                    <RoundBadge title={t('detail.reviewers.roundTip', 'Review round') as string}>R{detailTask.review_round}</RoundBadge>}
                  {revisionSeenText(detailTask, reviewers, myId, t as never) && <SeenNote data-testid="task-revision-seen">{revisionSeenText(detailTask, reviewers, myId, t as never)}</SeenNote>}
                  {statusOpen && (
                    <FloatingMenu onDismiss={() => setStatusOpen(false)}><StatusDropdown data-dropdown="status-detail">
                      {/* reviewers 는 별도 로드된 state — detailTask.reviewers(stale/누락 가능) 대신 사용해야
                          리스트 드롭다운과 동일하게 '확인요청중(reviewing)' 등 컨펌 단계가 노출됨. */}
                      {statusOptionsFor({ ...detailTask, reviewers }).map(s => {
                        const c = STATUS_COLOR[s as StatusCode] || STATUS_COLOR.not_started;
                        return (
                          <StatusOption key={s} $bg={c.bg} $fg={c.fg} $active={detailTask.status === s}
                            onClick={async e => { e.stopPropagation(); setStatusOpen(false); await changeStatus(s); }}>
                            {optionLabel(s, role)}
                          </StatusOption>
                        );
                      })}
                    </StatusDropdown></FloatingMenu>
                  )}
                  {/* Irene 2026-08-24 — 반복 표시는 혼자 한 줄을 쓰지 않고 **단계 배지 다음**에 붙인다
                      ("업무단계표시 진행대기, 진행중 같은 표시 다음에 나오게. 한 줄로 다 나올 수 있는데").
                      아래 반복 셀렉트는 규칙을 **고치는** 자리고, 이 배지는 지금 규칙을 **읽는** 자리다.
                      화면 프리셋이 표현 못 하는 규칙(BYDAY 다중 등)도 문장으로 그대로 나온다. */}
                  {(detailTask.recurrence_rule || detailTask.recurrence_parent_id) && (
                    <RecurBadge title={detailTask.recurrence_rule
                      ? (formatRRuleLabel(detailTask.recurrence_rule, detailTask.due_date, t as unknown as TFunction) as string)
                      : (t('recur.instance', { defaultValue: '정기업무에서 자동 생성된 1회분' }) as string)}>
                      <span aria-hidden="true">↻</span>
                      {detailTask.recurrence_rule
                        ? formatRRuleLabel(detailTask.recurrence_rule, detailTask.due_date, t as unknown as TFunction)
                        : t('recur.instance', { defaultValue: '정기업무에서 자동 생성된 1회분' })}
                    </RecurBadge>
                  )}
                </StatusBadgeWrap>
                {detailTask.Project?.name && <ProjTag>{detailTask.Project.name}</ProjTag>}
                {/* 공개 범위·보안등급은 아래 «설정» 묶음으로 내렸다 — 기본값이 아닐 때만 여기서도 알린다
                    (위에서 안 보여 모르고 지나치지 않게. 일반·워크스페이스 공개는 노이즈라 그리지 않는다). */}
                {showSecurity && (detailTask.vlevel === 'L1' || detailTask.vlevel === 'L2') && (
                  <VisibilityChip level={detailTask.vlevel as 'L1' | 'L2'}
                    onClick={canEditSecurity ? () => setVisOpen(true) : undefined} />
                )}
                {showSecurity && <SecurityLevelBadge level={detailTask.security_level || 'general'} />}
                {(() => {
                  const isReq = detailTask.source === 'internal_request' || detailTask.source === 'qtalk_extract';
                  const reqUserId = detailTask.request_by_user_id ?? detailTask.created_by;
                  const reqName = detailTask.requester?.name || detailTask.creator?.name || '';
                  const asgName = detailTask.assignee?.name || '';
                  // 내가 받은 요청 → "{요청자}에게 요청받음" (from, 로즈)
                  if (detailTask.assignee_id === myId && isReq) {
                    return <DrawerNameChip $type="from" title={t('detail.chip.fromRequester', '요청자') as string}>
                      {reqName
                        ? withPersonName(t('detail.chip.fromLabel', '{{name}}에게 요청받음', { name: '\u0000' }) as string,
                          <PersonName userId={reqUserId} bizId={bizId} name={reqName} testId="task-detail-requester-name" />)
                        : t('detail.chip.fromLabelAnon', '요청받음')}
                    </DrawerNameChip>;
                  }
                  // 내가 보낸 요청 → "{담당자}에게 요청함" (to, 티일)
                  if ((reqUserId === myId) && detailTask.assignee_id != null && detailTask.assignee_id !== myId) {
                    return <DrawerNameChip $type="to" title={t('detail.chip.toAssignee', '담당자') as string}>
                      {asgName
                        ? withPersonName(t('detail.chip.toLabel', '{{name}}에게 요청함', { name: '\u0000' }) as string,
                          <PersonName userId={detailTask.assignee_id} bizId={bizId} name={asgName} testId="task-detail-assignee-name" />)
                        : t('detail.chip.toLabelAnon', '요청함')}
                    </DrawerNameChip>;
                  }
                  // 내가 담당자 (본인 업무, 요청 아님)
                  if (detailTask.assignee_id === myId) {
                    return <DrawerNameChip $type="mine" title={t('detail.chip.mine', '내 업무') as string}>
                      {t('detail.chip.mine', '내 업무')}
                    </DrawerNameChip>;
                  }
                  // 타인 담당 (관찰자/컨펌자 관점) — 작성자는 옆 작성 칩이 늘 보여 주므로 여기는 담당만(2026-10-27)
                  if (asgName) {
                    return <DrawerNameChip $type="observer" title={t('detail.chip.assignee', '담당자') as string}>
                      {`${t('detail.chip.assigneePrefix', '담당')} · `}<PersonName userId={detailTask.assignee_id} bizId={bizId} name={asgName} testId="task-detail-assignee-name" />
                    </DrawerNameChip>;
                  }
                  return null;
                })()}
                {/* 누가·언제·어떻게 만든 업무인지 — «{이름} · {작성|AI 작성|Cue 작성|요청|AI 요청} {날짜}» 한 칩(2026-10-27 Fable).
                    Irene «기본적으로 현재 작성자 표시가 없네? 작성자이름이 나오고 AI작성, 아니면 작성자 이름». 내 업무여도 이름을 쓴다.
                    요청이면 요청자(request_by_user_id → requester → creator). 줄이 감겨도 칩은 쪼개지지 않는다(nowrap). */}
                {detailTask.created_at && (() => {
                  const isReq = detailTask.source === 'internal_request' || detailTask.source === 'qtalk_extract';
                  const who = (isReq ? (detailTask.requester?.name || detailTask.creator?.name) : detailTask.creator?.name) || '';
                  const whoId = isReq ? (detailTask.requester?.id || detailTask.request_by_user_id || detailTask.created_by) : (detailTask.creator?.id || detailTask.created_by);
                  const via = detailTask.created_via === 'agent' ? 'ai' : detailTask.created_via === 'cue' ? 'cue' : detailTask.created_via === 'board' ? 'board' : '';
                  const verb = isReq
                    ? (via === 'ai' ? t('detail.meta.aiRequestedOn', 'AI 요청') : via === 'board' ? t('detail.meta.boardRequestedOn', '상황판 요청') : t('detail.meta.requestedOn', '요청'))
                    : via === 'ai' ? t('detail.meta.aiCreatedOn', 'AI 작성')
                      : via === 'cue' ? t('detail.meta.cueCreatedOn', 'Cue 작성')
                        : t('detail.meta.createdOn', '작성');
                  const date = formatDate(detailTask.created_at, tz);
                  const hint = via === 'ai' ? t('provenance.agentHint', { ns: 'common' })
                    : via === 'cue' ? t('provenance.cue', { ns: 'common' })
                      : via === 'board' ? t('provenance.boardHint', { ns: 'common' }) : '';
                  return (
                    <MetaDate data-testid="task-detail-byline" title={hint ? `${date} · ${hint}` : date}>
                      {who && <MetaByName><PersonName userId={whoId} bizId={bizId} name={who} testId="task-detail-author-name" /></MetaByName>}{who && ' · '}{verb as string} {date}
                    </MetaDate>
                  );
                })()}
              </Meta>

              {/* #206 — "왜 멈춰 있나"는 스크롤 없이 첫 화면에서 보여야 한다(설계 §2-3).
                  role="status" 로 상태 변경이 보조기기에 읽히게 하고, 사유는 배너 안에서 바로 고친다
                  (리스트 드롭다운으로 사유 없이 보류한 경우의 사후 보완 경로). */}
              {(isOnHold || isExternalReview) && (
                <HoldBanner $kind={isOnHold ? 'hold' : 'external'} role="status" data-testid="task-hold-banner">
                  <HoldBannerHead>
                    <HoldBannerTitle>
                      <StatusGlyph code={isOnHold ? 'on_hold' : 'external_review'} size={13} />
                      {isOnHold ? t('hold.banner', 'On hold') : t('hold.externalBanner', 'Awaiting external confirmation')}
                    </HoldBannerTitle>
                    {canChangeStatus && (
                      <ActionSecondary onClick={actResume} disabled={actionBusy}
                        data-testid={isOnHold ? 'task-resume' : 'task-external-resume'}>
                        {isOnHold ? t('hold.resume', 'Resume') : t('hold.externalResume', 'Resume work')}
                      </ActionSecondary>
                    )}
                  </HoldBannerHead>
                  {isOnHold && (canChangeStatus ? (
                    <AutoSaveField type="input" onSave={async () => { await saveField('hold_reason', holdReasonDraft.trim() || null); }}>
                      <HoldReasonInput
                        data-testid="task-hold-reason"
                        placeholder={t('hold.reasonPlaceholder', 'Reason (optional)') as string}
                        maxLength={500}
                        value={holdReasonDraft}
                        aria-label={t('hold.reasonPlaceholder', 'Reason (optional)') as string}
                        onChange={e => setHoldReasonDraft(e.target.value)}
                      />
                    </AutoSaveField>
                  ) : detailTask.hold_reason ? (
                    <HoldReasonText>{detailTask.hold_reason}</HoldReasonText>
                  ) : null)}
                </HoldBanner>
              )}
              {/* 이어지는 업무(바통) 흐름 줄 + 알림에서 들어온 띠 — 우리 쪽만(docs/TASK_BATON_DESIGN.md §6-1). 연결 없으면 그리지 않는다 */}
              {myWsRole !== 'client' && <TaskFlowLine key={`baton-${detailTask.id}`} taskId={detailTask.id} />}
              {/* Cue 에이전트(내 PC) 일감 — 켜진 직원만(꺼지면 조각을 안 싣는다 · 4단계 F8) */}
              {cueAgentOn && <CueTaskSection key={`cue-${detailTask.id}`} taskId={detailTask.id} isAssignee={detailTask.assignee_id === myId} />}
              {/* #290 — 팝아웃은 "오늘 내 업무를 체크하는" 용도(Irene). 관리 필드 8칸이 440px 창에서
                  2열로 쌓여 300px 를 먹는 바람에 정작 업무 내용이 화면 밖으로 밀렸다.
                  팝아웃에서만 기본 접힘 — 섹션 순서·구성은 메인과 동일하게 두고(두 화면이 갈리면
                  검증 표면이 두 배가 된다) 펼치면 편집 기능은 전부 그대로다. */}
              {metaCollapsible && (
                /* 2026-11-14 Irene «접힌건지 몰라서 모르는 사람이 많아» — 회색 글자 한 줄이라 제목처럼 읽혔다.
                   누를 수 있는 줄(테두리·배경)로 만들고, 접혀 있을 때는 안에 든 값 요약 + «펼치기» 를 붙여
                   «여기 더 있다» 가 보이게 한다. 펼친 상태는 이 창에서 기억한다(업무를 바꿔도 다시 접히지 않게). */
                <MetaToggle type="button" data-testid="task-detail-meta-toggle"
                  onClick={() => setMetaOpen(v => { const n = !v; try { sessionStorage.setItem(META_OPEN_KEY, n ? '1' : '0'); } catch { /* 저장 못 해도 화면은 그대로 */ } return n; })}
                  aria-expanded={metaOpen} $open={metaOpen}>
                  <ColArrow $open={metaOpen}>▸</ColArrow>
                  <MetaToggleTitle>{t('detail.meta.toggle', '상세 정보')}</MetaToggleTitle>
                  {!metaOpen && (() => {
                    const parts: string[] = [];
                    // 접힌 채로는 빈 담당자를 알 수 없다 — 없으면 «담당자 없음» 을 요약에 넣는다(Fable 설계 2026-11-27)
                    parts.push(selectedAssigneeOption ? selectedAssigneeOption.label : t('detail.meta.toggleNoAssignee', '담당자 없음') as string);
                    if (detailTask.due_date) parts.push(t('detail.meta.toggleDue', { date: String(detailTask.due_date).slice(5, 10).replace('-', '/'), defaultValue: '마감 {{date}}' }) as string);
                    if (recurEnabled || detailTask.recurrence_parent_id) parts.push(t('detail.meta.toggleRecur', '반복') as string);
                    if (reviewers.length) parts.push(t('detail.meta.toggleReviewers', { count: reviewers.length, defaultValue: '컨펌자 {{count}}' }) as string);
                    return parts.length ? <MetaToggleSummary>{parts.join(' · ')}</MetaToggleSummary> : null;
                  })()}
                  <MetaToggleAction>{metaOpen ? t('detail.meta.toggleClose', '접기') : t('detail.meta.toggleOpen', '펼치기')}</MetaToggleAction>
                </MetaToggle>
              )}
              <MetaGrid $hidden={metaCollapsible && !metaOpen}>
                {/* 2026-10-12 Irene «공개범위·보안등급 추가하고 더 난장판» — 매일 보는 것(담당자·기간)을 맨 위로,
                    라벨은 왼쪽·값은 오른쪽(속성 줄), 셀렉트는 테두리 없는 inline 모양. 공개 범위·보안등급은
                    한 번 정하고 잘 안 바꾸는 것이라 아래 «설정» 묶음(반복하기와 함께)으로 내렸다.
                    기본값이 아니면(나만·특정·내부·기밀) 제목 아래 배지 줄에도 보인다. */}
                <MetaCell>
                  <MetaLabel>{t('detail.meta.assignee', '담당자')}{collabs.length > 0 && <LeadTag>{t('collab.lead', '대표')}</LeadTag>}</MetaLabel>
                  <PlanQSelect size="sm" variant="inline" isClearable
                    placeholder={t('detail.meta.assigneePh', '담당자 선택') as string}
                    value={selectedAssigneeOption}
                    onChange={(v) => {
                      const uid = (v as { value?: string })?.value ? Number((v as { value: string }).value) : null;
                      gateExternalOnRestricted(uid, () => {
                      setDetailTask(prev => {
                        if (!prev) return prev;
                        const m = members.find(mm => mm.user_id === uid);
                        const ext = uid != null ? externalById.get(uid) : undefined;
                        return {
                          ...prev,
                          assignee_id: uid,
                          // #277 — 서버 payload 와 같은 모양으로 만든다. members/externals 의 name 은
                          //   이미 워크스페이스 표시명이므로 display_name 에도 같이 넣어, 이후 어떤
                          //   소켓 payload 와 spread 병합돼도 표시명이 계정명에 지지 않게 한다.
                          assignee: uid != null
                            ? (() => { const nm = ext?.name || m?.name || prev.assignee?.name || '-';
                              return { id: uid, name: nm, display_name: nm }; })()
                            : null,
                        } as TaskDetail;
                      });
                      saveField('assignee_id', uid);
                      });
                    }}
                    options={assigneeOptions} />
                  {/* 정체성 컨텍스트 — 담당자 소속: 직원=부서·팀 / 외부 파트너=유형+회사 (통합 primitive) */}
                  {(() => {
                    if (detailTask.assignee_id == null) return null;
                    const am = members.find(mm => mm.user_id === detailTask.assignee_id);
                    if (am) return <IdentityContext person={{ type: 'member', department: am.department, team: am.team }} lang={i18n.language} />;
                    const ext = externalById.get(detailTask.assignee_id);
                    // 유형 배지(고객·파트너)는 위 셀렉트 값에 이미 붙어 있다 — 여기서 또 그리면 «고객 Kate 고객» 이 된다(Irene 10-29). 회사명만.
                    if (ext) return <IdentityContext person={{ type: 'client', company_name: ext.company_name }} lang={i18n.language} />;
                    return null;
                  })()}
                  {/* 담당자가 근무 시간 밖이면 안내 — 남이 담당일 때만(나면 안 그림) · docs/WORK_HOURS_NOTIFY_DESIGN.md §5-2 */}
                  <AssigneeOffHoursHint businessId={bizId ? Number(bizId) : null} assigneeId={detailTask.assignee_id} myId={myId}
                    urgent={detailTask.priority_level === 'urgent'}
                    name={members.find(mm => mm.user_id === detailTask.assignee_id)?.name || externalById.get(detailTask.assignee_id ?? -1)?.name || ''} />
                </MetaCell>
                <MetaCell>
                  <MetaLabel>{t('detail.meta.period', '기간')}
                    {!canEditDates && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                  </MetaLabel>
                  <DateRangeCell start={detailTask.start_date} due={detailTask.due_date}
                    readOnly={!canEditDates}
                    readOnlyHint={t('detail.meta.datesReadOnly', '기간은 요청자·담당자·관리자만 변경할 수 있어요') as string}
                    onSave={(s, d) => {
                      // 마감일을 지우면 서버가 마감 알림도 끈다 — 화면도 같이(다시 열지 않아도 맞게)
                      saveFields({ start_date: s, due_date: d }).then(() => { if (!d) setDetailTask(prev => (prev ? { ...prev, reminder_minutes: null } : prev)); });
                    }} />
                </MetaCell>
                <MetaCell>
                  <MetaLabel>{t('detail.meta.project', '프로젝트')}
                    {!canEditProject && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                  </MetaLabel>
                  <PlanQSelect size="sm" variant="inline" isClearable
                    isDisabled={!canEditProject}
                    placeholder={tc(CONNECT_PROMPT.projectNone) as string}
                    value={detailTask.project_id == null ? null : {
                      value: String(detailTask.project_id),
                      label: projects.find(p => p.id === detailTask.project_id)?.name
                        || detailTask.Project?.name
                        || '-',
                    }}
                    onChange={async (v) => {
                      if (!canEditProject) return;
                      const pid = (v as { value?: string })?.value ? Number((v as { value: string }).value) : null;
                      const before = { project_id: detailTask.project_id, Project: detailTask.Project, workstream_id: detailTask.workstream_id ?? null };
                      setDetailTask(prev => {
                        if (!prev) return prev;
                        const p = projects.find(pp => pp.id === pid);
                        return {
                          ...prev,
                          project_id: pid,
                          Project: pid != null ? { id: pid, name: p?.name || prev.Project?.name || '-' } : null,
                          workstream_id: null,  // 서버도 프로젝트를 옮기면 추진과제를 비운다
                        } as TaskDetail;
                      });
                      // 서버가 거절하면 화면을 되돌리고 이유를 말한다(#463 — 외부 파트너 담당자·컨펌자는 새 프로젝트 참여자여야 한다)
                      const res = await saveField('project_id', pid);
                      if (res && !res.ok) {
                        setDetailTask(prev => (prev ? { ...prev, ...before } as TaskDetail : prev));
                        const reason = res.code === 'external_assignee_not_in_project' || res.code === 'external_reviewer_not_in_project' || res.code === 'project_closed'
                          ? res.code : 'other';
                        setActionError(t(`detail.moveProjectFailed.${reason}`) as string);
                      }
                    }}
                    options={projects.map(p => ({ value: String(p.id), label: p.name, icon: p.my_pinned_at ? <StarGlyph /> : undefined }))} />
                </MetaCell>
                {/* #353 ⑤ 중요도 — AI 가 판단하거나 사람이 고른다.
                    ★ 왼쪽의 "우선순위 N"(주간 랭킹, priority_order)과 **다른 것**이라
                      이름을 "중요도" 로 갈라 둔다. 값도 다른 컬럼(priority_level)이다.
                    권한은 제목·분류와 같은 축 — 의뢰자·수행자 둘 다 말할 수 있는 성격. */}
                <MetaCell>
                  <MetaLabel>{t('importance.label', '중요도')}
                    {!canEditTitle && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                  </MetaLabel>
                  <PlanQSelect size="sm" variant="inline" isClearable
                    isDisabled={!canEditTitle}
                    placeholder={t('importance.unset', '미지정') as string}
                    value={detailTask.priority_level
                      ? { value: detailTask.priority_level, label: t(`importance.${detailTask.priority_level}`) as string }
                      : null}
                    onChange={(v) => {
                      if (!canEditTitle) return;
                      const val = (v as { value?: string })?.value || null;
                      saveField('priority_level', val);
                    }}
                    options={['urgent', 'high', 'normal', 'low'].map((k) => ({ value: k, label: t(`importance.${k}`) as string }))} />
                </MetaCell>
                {/* 추진과제 — 프로젝트 다음. 그룹이 있는 프로젝트일 때만 · 팝아웃(오늘 내 업무 체크용 축약판)에는 넣지 않는다 */}
                {!isPopout && detailTask.project_id != null && projectWorkstreams.length > 0 && (
                  <MetaCell $full data-testid="task-detail-workstream">
                    <MetaLabel>{t('detail.meta.workstream', '추진과제')}
                      {!canEditProject && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                    </MetaLabel>
                    <TaskWorkstreamSelect workstreams={projectWorkstreams} value={detailTask.workstream_id}
                      disabled={!canEditProject /* 서버 FIELD_RULES.workstream_id = project_id 와 같은 집합(담당·작성·관리자) */}
                      noneLabel={t('list.group.none', '(그룹 없음)') as string}
                      onChange={(id) => { if (canEditProject && id !== (detailTask.workstream_id ?? null)) void saveField('workstream_id', id); }} />
                  </MetaCell>
                )}
                {(() => {
                  const isAssignee = detailTask.assignee_id === myId;
                  const eHours = Number(detailTask.estimated_hours) || 0;
                  return (<>
                    <MetaCell>
                      <MetaLabel>{t('detail.meta.est', '예측')}</MetaLabel>
                      <MetaValueRow>
                        <MetaNumInput key={`e-${detailTask.id}-${eHours}-${detailTask.latest_estimation_source||'none'}`}
                          type="number" step="0.5" min="0"
                          $ai={detailTask.latest_estimation_source === 'ai' && eHours > 0}
                          defaultValue={detailTask.estimated_hours ?? ''} placeholder="-"
                          disabled={!isAssignee}
                          title={
                            detailTask.latest_estimation_source === 'ai' && eHours > 0
                              ? (t('detail.meta.aiEstHint', { defaultValue: 'AI 자동 예측 — 직접 입력하면 확정됩니다' }) as string)
                              : (isAssignee ? undefined : t('detail.meta.assigneeOnly', '담당자만 수정 가능 (참고용)') as string)
                          }
                          onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if ((v === null || !isNaN(v)) && isAssignee && !sameHours(e.target.value, e.target.defaultValue)) saveField('estimated_hours', v); }} />
                        <MetaUnit>h</MetaUnit>
                        {isAssignee && (
                          <AiBtn type="button" disabled={aiEstLoading}
                            onClick={async () => {
                              if (!detailTask) return;
                              setAiEstLoading(true);
                              try {
                                const r = await apiFetch(`/api/tasks/${detailTask.id}/estimate/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json' } });
                                const j = await r.json();
                                if (!r.ok || !j.success) return;
                                const v = Number(j.data.value);
                                if (!Number.isFinite(v)) return;
                                setDetailTask(prev => prev ? { ...prev, estimated_hours: v } as TaskDetail : prev);
                                onPatch?.({ id: detailTask.id, estimated_hours: v });
                                saveField('estimated_hours', v);
                              } catch { /* ignore */ }
                              finally { setAiEstLoading(false); }
                            }}
                            title={t('detail.meta.aiEstimate', 'AI 예측시간 추천') as string}
                            aria-label={t('detail.meta.aiEstimate', 'AI 예측시간 추천') as string}>
                            {aiEstLoading
                              ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><circle cx="12" cy="12" r="9" strokeDasharray="40 16"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/></circle></svg>
                              : <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z"/></svg>}
                            <span>{eHours > 0 ? t('detail.meta.aiEstAgain', 'AI 다시') : t('detail.meta.aiEstShort', 'AI 추천')}</span>
                          </AiBtn>
                        )}
                      </MetaValueRow>
                    </MetaCell>
                    <MetaCell>
                      <MetaLabel>{t('detail.meta.act', '실제')}
                        {/* 자동 누적 안내 — 상시 상자 대신 ⓘ 를 누르면 아래에 펼친다(터치에서도 열린다). */}
                        <MetaInfoBtn type="button" aria-expanded={timeHintOpen}
                          aria-label={t('detail.meta.timeHintToggle', { defaultValue: '실제 시간 안내' }) as string}
                          title={t('detail.meta.timeHint', { defaultValue: '진행 시작·완료 시 실제 시간이 자동 누적됩니다 (값을 바꿔 입력하면 확정)' }) as string}
                          onClick={() => setTimeHintOpen(v => !v)}>i</MetaInfoBtn>
                      </MetaLabel>
                      <MetaValueRow>
                        <MetaNumInput key={`a-${detailTask.id}-${detailTask.actual_hours}-${detailTask.actual_source||'auto'}`}
                          type="number" step="0.5" min="0"
                          $ai={(detailTask.actual_source ?? 'auto') === 'auto' && Number(detailTask.actual_hours) > 0}
                          defaultValue={detailTask.actual_hours ?? ''} placeholder="-"
                          disabled={!isAssignee}
                          title={
                            (detailTask.actual_source ?? 'auto') === 'auto' && Number(detailTask.actual_hours) > 0
                              ? (t('detail.meta.actHint', { defaultValue: '진행 시작·완료 시 자동 누적 — 값을 바꿔 입력하면 확정됩니다' }) as string)
                              : (isAssignee ? undefined : t('detail.meta.assigneeOnly', '담당자만 수정 가능 (참고용)') as string)
                          }
                          onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if ((v === null || !isNaN(v)) && isAssignee && !sameHours(e.target.value, e.target.defaultValue)) saveField('actual_hours', v); }} />
                        <MetaUnit>h</MetaUnit>
                        {detailTask.status === 'in_progress' && (
                          <InProgressDot title={t('detail.meta.inProgressDot', { defaultValue: '진행 중' }) as string}
                            aria-label={t('detail.meta.inProgressDot', { defaultValue: '진행 중' }) as string}>
                            <span /> {t('detail.meta.inProgressDot', { defaultValue: '진행 중' })}
                          </InProgressDot>
                        )}
                      </MetaValueRow>
                    </MetaCell>
                    <MetaCell $full>
                      <MetaLabel>{t('detail.meta.progress', '진행')}</MetaLabel>
                      <MetaValueRow>
                        <MetaRangeInput type="range" min="0" max="100" step="5" value={detailTask.progress_percent || 0}
                          disabled={!isAssignee}
                          title={isAssignee ? undefined : t('detail.meta.assigneeOnly', '담당자만 수정 가능 (참고용)') as string}
                          style={{ '--pq-fill': `${detailTask.progress_percent || 0}%` } as React.CSSProperties}
                          onChange={e => { if (!isAssignee) return; const v = Number(e.target.value); setDetailTask(prev => prev ? { ...prev, progress_percent: v } : prev); }}
                          onMouseUp={e => { if (isAssignee) saveField('progress_percent', Number((e.target as HTMLInputElement).value)); }}
                          onTouchEnd={e => { if (isAssignee) saveField('progress_percent', Number((e.target as HTMLInputElement).value)); }} />
                        <MetaProgressPct>{detailTask.progress_percent || 0}%</MetaProgressPct>
                      </MetaValueRow>
                    </MetaCell>
                  </>);
                })()}
                {/* 2026-12-16 Irene «정신이 없는데. 거의 사용안하는 건 추가로 원할 때» → Fable 설계: 매일 보는 칸(담당자·기간·프로젝트·중요도·예측·실제·진행)은 고정,
                    아래 드문 칸(함께·컨펌자·참조·태그·마감 알림·주요 업무·공개 범위/보안·반복)은 값이 있거나 «+ 항목 추가» 로 꺼냈을 때만(TaskDetailOptionalFields). */}
                {optShown.collaborators && (
                <MetaCell $full data-testid="task-detail-collaborators" data-opt-key="collaborators">
                  <MetaLabel>{t('collab.label', '함께 하는 사람')}{!canAddReviewer && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}</MetaLabel>
                  <TaskCollaboratorsField key={detailTask.id} taskId={detailTask.id} businessId={bizId} myId={myId} rows={collabs} canManage={canAddReviewer}
                    excludeIds={[detailTask.assignee_id, ...reviewers.map(rv => rv.user_id)]} watcherIds={watchers.map(w => w.user_id)}
                    onChanged={() => { void refreshWorkflowOnly(detailTask.id); onRefresh?.(); }} autoOpen={optAutoOpen('collaborators')} />
                </MetaCell>
                )}
                {/* 2026-10-27 Irene «업무상세에도 컨펌자 선택하는게 위에 나와야 … 업무등록폼만 혼자 수정» —
                    맨 아래 접힌 «컨펌자 (N)» 칸을 담당자 옆 속성 줄로. 업무 추가 폼(TaskCreateForm)과 같은 여러 명 고르기.
                    서버에는 차이만 보낸다(추가 POST · 빼기 DELETE) — 확인 중 추가면 종전대로 «회차 초기화» 경고. */}
                {optShown.reviewers && (
                <MetaCell $full data-testid="task-detail-reviewers" data-opt-key="reviewers">
                  <MetaLabel>{t('add.reviewers', '컨펌자')}
                    {!canAddReviewer && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                  </MetaLabel>
                  <PlanQSelect<true> size="sm" variant="inline" isMulti isClearable={false}
                    isDisabled={!canAddReviewer || actionBusy}
                    {...(optAutoOpen('reviewers') && canAddReviewer ? { openMenuOnFocus: true } : {})}
                    placeholder={(canAddReviewer ? t('add.reviewersPh', '선택 — 끝내기 전에 확인할 사람') : t('detail.reviewers.empty', 'No reviewers yet')) as string}
                    value={reviewers.map(rv => {
                      const ext = rv.is_client ? externalById.get(rv.user_id) : undefined;
                      return {
                        value: String(rv.user_id),
                        label: (rv.user?.name || `user ${rv.user_id}`) + meSuffix(rv.user_id)
                          + ' · ' + t(`detail.reviewers.state.${rv.state}`, rv.state),
                        ...(ext ? { icon: <PartnerKindBadge kind={ext.kind} size="xs" /> } : {}),
                      };
                    })}
                    onChange={(v) => {
                      const next = new Set((v || []).map(o => Number(o.value)));
                      const added = [...next].find(id => !reviewers.some(rv => rv.user_id === id));
                      const removed = reviewers.find(rv => !next.has(rv.user_id));
                      if (added != null) gateExternalOnRestricted(added, () => { void addReviewer(added); });
                      else if (removed) void removeReviewer(removed.user_id);
                    }}
                    options={[
                      ...memberOptions.map(m => ({ value: String(m.user_id), label: m.name + meSuffix(m.user_id) })),
                      ...externalReviewerOptions.map(e => ({ value: String(e.user_id), label: e.name, icon: <PartnerKindBadge kind={e.kind} size="xs" /> })),
                    ]} />
                  {/* «열어봄»(docs/TASK_REVIEW_SEEN_DESIGN.md) — 이름표(칩)는 폭이 좁아 꼬리가 잘린다(데스크탑 86px 실측) → 칸 아래 줄로 */}
                  {(() => { const inRound = ['reviewing', 'revision_requested', 'external_review'].includes(detailTask.status);
                    const lines = reviewers.map(rv => { const sfx = reviewerSeenSuffix(rv, myId, inRound, t as never); return sfx ? { id: rv.user_id, text: (rv.user?.name || `user ${rv.user_id}`) + sfx } : null; }).filter(Boolean) as Array<{ id: number; text: string }>;
                    return lines.length ? <SeenList data-testid="task-reviewers-seen">{lines.map(l => <span key={l.id}>{l.text}</span>)}</SeenList> : null; })()}
                  {canAddReviewer && reviewers.length > 1 && <PolicySeg>
                    <PolicySegBtn $active={reviewPolicy === 'all'} onClick={() => changePolicy('all')} disabled={actionBusy}>{t('detail.reviewers.policyAll', 'All must approve')}</PolicySegBtn>
                    <PolicySegBtn $active={reviewPolicy === 'any'} onClick={() => changePolicy('any')} disabled={actionBusy}>{t('detail.reviewers.policyAny', 'Any one is enough')}</PolicySegBtn>
                  </PolicySeg>}
                </MetaCell>
                )}
                {optShown.watchers && (
                <MetaCell $full data-testid="task-detail-watchers" data-opt-key="watchers">
                  <MetaLabel>{t('watchers.label', '참조')}
                    {!canAddReviewer && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                  </MetaLabel>
                  <TaskWatcherSelect variant="inline" businessId={bizId} myId={myId} disabled={!canAddReviewer || actionBusy}
                    placeholder={canAddReviewer ? undefined : t('watchers.empty', '없음') as string}
                    value={watchers.map(w => w.user_id)} names={Object.fromEntries(watchers.map(w => [w.user_id, w.user?.name || '']))}
                    excludeIds={[detailTask.assignee_id, detailTask.created_by, detailTask.request_by_user_id, ...reviewers.map(rv => rv.user_id), ...collabs.map(c => c.user_id)]}
                    onChange={changeWatchers} autoOpen={optAutoOpen('watchers')} />
                  {!canAddReviewer && watchers.some(w => w.user_id === myId) && (
                    <WatcherLeaveBtn type="button" data-testid="task-detail-watcher-leave" disabled={actionBusy}
                      onClick={() => changeWatchers(watchers.filter(w => w.user_id !== myId).map(w => w.user_id))}>
                      {t('watchers.leave', '참조에서 빠지기')}
                    </WatcherLeaveBtn>)}
                </MetaCell>
                )}
                {pendingReviewerAdd && <MetaWide><WarnDialog>
                  <WarnTitle>{t('detail.reviewers.warnTitle', 'Reset current review round?')}</WarnTitle>
                  <WarnBody>{t('detail.reviewers.warnBody', 'Adding a reviewer during an active round resets all reviewers to pending. Previous approvals will need to be re-confirmed.')}</WarnBody>
                  <WarnRow>
                    <ActionSecondary onClick={() => setPendingReviewerAdd(null)}>{t('common.cancel', 'Cancel')}</ActionSecondary>
                    <ActionPrimary onClick={confirmAddReviewer} disabled={actionBusy}>{t('detail.reviewers.warnConfirm', 'Add and reset')}</ActionPrimary>
                  </WarnRow>
                </WarnDialog></MetaWide>}
                {/* #250 업무 태그 — 사전에서 고른다(자유 입력 아님). 오타로 태그가 갈라지지 않게.
                    ★ 프로젝트와 **같은 행 2열**로 둔다 (Irene: "이 2가지 항목이 쓸데없이 길어").
                      옛 전폭 배치는 태그 칩이 줄바꿈되는 것을 피하려던 것인데(#290), 그 대가로
                      두 줄을 먹어 상세가 세로로 길어졌다. 칩이 많으면 셀 안에서 줄바꿈되게 두고,
                      "새 태그" 별도 줄이 사라져(입력창 안 만들기) 실제 높이는 오히려 줄었다. */}
                {optShown.tags && (
                <MetaCell $full data-opt-key="tags">
                  <MetaLabel>{t('detail.meta.tags', '태그')}
                    {!canEditTags && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                  </MetaLabel>
                  <TagPicker variant="inline"
                    bizId={bizId}
                    dict={tagDict}
                    value={detailTask.tags || []}
                    disabled={!canEditTags || tagSaving}
                    onChange={(ids) => { if (canEditTags) saveTags(ids); }}
                    onDictAdd={(tag) => setTagDict(prev => (prev.some(p => p.id === tag.id) ? prev : [...prev, tag]))}
                    autoOpen={optAutoOpen('tags')} />
                </MetaCell>
                )}
                {/* 마감 알림(2026-12-15 · docs/TASK_REMINDER_DESIGN.md) — 고객에게는 없다. 권한 = 기간과 같은 집합(서버 FIELD_RULES.reminder_minutes). */}
                {myWsRole !== 'client' && optShown.reminder && (
                  <MetaCell data-opt-key="reminder">
                    <MetaLabel>{t('reminder.label', '마감 알림')}
                      {!canEditDates && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                    </MetaLabel>
                    <TaskReminderField dueDate={detailTask.due_date} value={detailTask.reminder_minutes ?? null}
                      canEdit={canEditDates} onChange={(v) => { saveField('reminder_minutes', v); }} autoOpen={optAutoOpen('reminder')} />
                  </MetaCell>
                )}
                {detailTask.project_id != null && optShown.milestone && (
                  <MetaCell data-opt-key="milestone">
                    <MetaLabel>{t('detail.meta.milestone', '주요 업무')}</MetaLabel>
                    <MilestoneToggle type="button" role="switch" aria-checked={!!detailTask.is_milestone}
                      $on={!!detailTask.is_milestone} disabled={!canMilestone}
                      title={t('detail.meta.milestoneHint', '일정 타임라인에 마일스톤(◆)으로 강조됩니다') as string}
                      onClick={() => {
                        if (!canMilestone) return;
                        const next = !detailTask.is_milestone;
                        setDetailTask(prev => prev ? { ...prev, is_milestone: next } as TaskDetail : prev);
                        saveField('is_milestone', next);  // saveField 내부에서 onPatch 호출
                      }}>
                      <MsDiamond $on={!!detailTask.is_milestone} />
                      <MsToggleLbl $on={!!detailTask.is_milestone}>{detailTask.is_milestone ? t('detail.meta.milestone', '주요 업무') : '—'}</MsToggleLbl>
                    </MilestoneToggle>
                  </MetaCell>
                )}
              </MetaGrid>
              {/* 시간 자동 누적 안내 — tooltip 만으론 모바일/터치 환경에서 발견 불가 → «실제» 옆 ⓘ 를 누르면 펼친다
                  (2026-10-12 — 상시 상자가 메타 영역 한 줄을 늘 먹었다). */}
              {timeHintOpen && !(metaCollapsible && !metaOpen) && <TimeAutoHint>
                <TimeAutoHintIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </TimeAutoHintIcon>
                {t('detail.meta.timeHint', { defaultValue: '진행 시작·완료 시 실제 시간이 자동 누적됩니다 (값을 바꿔 입력하면 확정)' })}
              </TimeAutoHint>}
              {/* 100% 도달 + reviewer 있는 task — 자동 completed 안 됨. "확인 요청 보내기" 명시 클릭 안내. */}
              {(detailTask.progress_percent || 0) === 100
                && reviewers.length > 0
                && detailTask.status !== 'completed'
                && detailTask.status !== 'reviewing' && (
                <ReviewReminderHint>
                  <ReviewReminderIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12"/>
                  </ReviewReminderIcon>
                  {t('detail.meta.reviewReminder', {
                    defaultValue: '진행 100% 도달 — 컨펌자({{count}}명)에게 "확인 요청 보내기" 버튼을 눌러 완료 흐름을 시작하세요',
                    count: reviewers.length,
                  })}
                </ReviewReminderHint>
              )}

              {showSecurity && optShown.security && (
              <MetaGrid $settings $hidden={metaCollapsible && !metaOpen} data-opt-key="security">
                {/* 공개 범위·보안등급(2026-10-12, docs/TASK_SECURITY_LEVEL_DESIGN.md) — 문서(Q docs)와 **같은 컴포넌트**.
                    공개: VisibilityChip → VisibilityChangeModal(나만·특정 프로젝트·특정 멤버·워크스페이스, 외부는 공유 창으로) ·
                    보안: 일반·내부·기밀(일반 밖이면 외부 공유가 막히고 나가 있던 링크가 끊긴다). 바꾸는 사람은 작성자·대표·관리자. */}
                {showSecurity && (
                  <MetaCell data-testid="task-visibility">
                    <MetaLabel>{t('visibility.label', '공개 범위')}
                      {!canEditSecurity && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                    </MetaLabel>
                    <MetaVisChip data-testid="task-visibility-chip"
                      level={(detailTask.vlevel || 'L3') as 'L1' | 'L2' | 'L3' | 'L4'}
                      onClick={canEditSecurity ? () => setVisOpen(true) : undefined} />
                  </MetaCell>
                )}
                {showSecurity && (
                  <MetaCell data-testid="task-security-level">
                    <MetaLabel>{t('securityLevel.label', { ns: 'common', defaultValue: '보안등급' }) as string}
                      {!canEditSecurity && <MetaLock title={t('detail.readOnly', '읽기 전용') as string} aria-label={t('detail.readOnly', '읽기 전용') as string} />}
                    </MetaLabel>
                    <PlanQSelect size="sm" variant="inline"
                      isDisabled={!canEditSecurity}
                      value={{ value: detailTask.security_level || 'general', label: secLabel(detailTask.security_level || 'general') }}
                      onChange={async (v) => {
                        if (!canEditSecurity) return;
                        const val = ((v as { value?: string })?.value || 'general') as 'general' | 'internal' | 'confidential';
                        if (val === (detailTask.security_level || 'general')) return;
                        const before = { security_level: detailTask.security_level, vlevel: detailTask.vlevel };
                        // 일반 밖으로 올리면 외부(L4)였던 범위는 워크스페이스로 내려간다(서버와 같은 규칙 — services/taskVisibility)
                        setDetailTask(prev => (prev ? { ...prev, security_level: val, ...(val !== 'general' && prev.vlevel === 'L4' ? { vlevel: 'L3' } : {}) } as TaskDetail : prev));
                        const res = await saveField('security_level', val);
                        if (res && !res.ok) {
                          setDetailTask(prev => (prev ? { ...prev, ...before } as TaskDetail : prev));
                          if (res.code === 'client_exposure_confirm' && 'clients' in res) setExposureAsk({ level: val, clients: res.clients || [] });
                        } else if (res && res.ok) {
                          setClientHiddenNote(res.clientHidden || 0);
                          if (val !== 'general') void reloadNamedClients();
                        }
                      }}
                      options={(['general', 'internal', 'confidential'] as const).map((lv) => ({ value: lv, label: secLabel(lv) }))} />
                    {(detailTask.security_level || 'general') !== 'general' && clientHiddenNote > 0 && (
                      <SecNote data-testid="task-client-hidden">{t('securityLevel.clientHidden', { ns: 'common', count: clientHiddenNote, defaultValue: '프로젝트 고객 {{count}}명에게 더 이상 보이지 않습니다.' }) as string}</SecNote>
                    )}
                    {(detailTask.security_level || 'general') !== 'general' && (detailTask.named_clients || []).length > 0 && (
                      <SecNote data-testid="task-named-clients">{t('security.namedClientKeeps', { names: (detailTask.named_clients || []).map(c => c.name || '').filter(Boolean).join(', '), defaultValue: '고객 {{names}} 님은 요청자·컨펌자·담당자라 이 업무를 계속 봅니다.' }) as string}</SecNote>
                    )}
                  </MetaCell>
                )}
              </MetaGrid>
              )}
              {/* 정기업무 인스턴스 표시 — cron 자동 생성된 자식 task.
                  ★ 여기서 **편집 UI 를 숨기지 않는다.** 숨겨 두었더니 사용자는 반복을 아예 바꿀 수 없었다
                    (Irene: "처음 업무에서만 수정되는 것 같은데"). 회차에서 바꾼 규칙은 시리즈 부모에
                    적용되고, 적용 범위는 저장 직전에 묻는다(SeriesScopeDialog, variant='recurrence'). */}
              {/* 반복 설정도 «상세 정보» 묶음이다 — 접혀 있으면(팝아웃·폰) 같이 접고 요약에 «반복» 을 붙인다(2026-11-27).
                  숨기는 것이 아니라 접는 것이다 — [펼치기] 한 번으로 아래 편집 UI 가 그대로 나온다. */}
              {!(metaCollapsible && !metaOpen) && optShown.recur && (<>
              {detailTask.recurrence_parent_id && (
                <MetaRecurRow $disabled>
                  <MetaRecurToggle as="div">
                    <span aria-hidden="true" style={{ fontSize: '0.75rem' }}>↻</span>
                    <span>{t('series.recurInstanceNote', { defaultValue: '이 회차는 반복 업무에서 자동으로 만들어졌어요. 여기서 반복 설정을 바꾸면 시리즈 전체에 적용됩니다.' })}</span>
                  </MetaRecurToggle>
                </MetaRecurRow>
              )}
              {/* 반복하기 — 정기업무 (추가 폼과 동일 옵션). 권한: 작성자/owner/admin. */}
              {(
              <MetaRecurRow $disabled={!canEditRecurrence} data-opt-key="recur">
                <MetaRecurToggle>
                  <input type="checkbox" checked={recurEnabled} disabled={!canEditRecurrence || !recurAnchorDue}
                    onChange={(e) => {
                      if (!canEditRecurrence) return;
                      const enabled = e.target.checked;
                      setRecurEnabled(enabled);
                      // ★ 화면 state 를 직접 쓰지 않는다 — 회차에서는 규칙이 이 행이 아니라
                      //   시리즈 부모에 저장된다. saveFields 가 저장 성공 뒤에 맞는 자리를 갱신한다.
                      if (!enabled) saveField('recurrence_rule', null);
                      else {
                        const rule = buildRecurRule(recurAnchorDue);
                        if (rule) saveField('recurrence_rule', rule);
                      }
                    }} />
                  <span>{t('recur.toggle', '반복하기')}</span>
                  {!canEditRecurrence && <ReadOnlyHint>{t('detail.readOnly', '읽기 전용')}</ReadOnlyHint>}
                  {canEditRecurrence && !recurAnchorDue && <MetaRecurHint>{t('recur.needDueDate', '반복하려면 마감일이 필요해요')}</MetaRecurHint>}
                </MetaRecurToggle>
                {recurEnabled && recurAnchorDue && (() => {
                  // overrides: setState 비동기 우회 — 새 값을 직접 전달
                  const saveRule = (overrides?: { preset?: RecurPreset; endType?: RecurEndType; endCount?: string; endUntil?: string }) => {
                    const rule = buildRecurRule(recurAnchorDue, overrides);
                    if (rule) saveField('recurrence_rule', rule);
                  };
                  // 운영 #347 — 라벨은 utils/recurrence 의 단일 원천에서 온다(3벌 하드코딩 제거).
                  const presetLabels = presetLabelMap(t as unknown as TFunction, recurAnchorDue);
                  return (
                    <MetaRecurOptions>
                      <PlanQSelect size="sm"
                        isDisabled={!canEditRecurrence}
                        /* advanced/custom 은 화면 옵션에 없는 규칙이라 generic 라벨('사용자 지정 규칙')만
                           나와 "선택된 게 표시가 안 된다" 로 읽혔다 — 실제 규칙 문장을 그대로 보여준다. */
                        value={{
                          value: recurPreset,
                          label: (recurPreset === 'advanced' || recurPreset === 'custom') && seriesRule
                            ? (formatRRuleLabel(seriesRule, recurAnchorDue, t as unknown as TFunction) as string)
                            : presetLabels[recurPreset],
                        }}
                        onChange={(v) => {
                          if (!canEditRecurrence) return;
                          const p = (v as { value?: string })?.value as RecurPreset | undefined;
                          if (!p || p === 'custom') return; // custom 은 별도 모달 (추가 폼 흐름) — 상세에선 일단 preset 만
                          setRecurPreset(p);
                          // setState 비동기 우회 — 새 값을 직접 전달
                          saveRule({ preset: p });
                        }}
                        // 운영 #347 — 목록도 단일 원천. custom 은 이 인라인 셀렉트에서 제외한다
                        //   (별도 모달이 필요하고, 위 onChange 가 이미 무시한다 — 목록에 두면 눌러도
                        //    아무 일도 안 일어나는 죽은 옵션이 된다).
                        options={SELECTABLE_PRESETS
                          .filter((k) => k !== 'custom')
                          .map((k) => ({ value: k, label: presetLabels[k] }))} />
                      <PlanQSelect size="sm"
                        isDisabled={!canEditRecurrence}
                        value={{
                          value: recurEndType,
                          label: recurEndType === 'never' ? t('recur.endTypeNever', '계속 반복') as string
                            : recurEndType === 'count' ? t('recur.endTypeCount', '횟수 후 종료') as string
                            : t('recur.endTypeUntil', '특정 날짜까지') as string,
                        }}
                        onChange={(v) => {
                          if (!canEditRecurrence) return;
                          const next = (v as { value?: string })?.value as RecurEndType | undefined;
                          if (!next) return;
                          setRecurEndType(next);
                          saveRule({ endType: next });
                        }}
                        options={[
                          { value: 'never', label: t('recur.endTypeNever', '계속 반복') as string },
                          { value: 'count', label: t('recur.endTypeCount', '횟수 후 종료') as string },
                          { value: 'until', label: t('recur.endTypeUntil', '특정 날짜까지') as string },
                        ]} />
                      {recurEndType === 'count' && (
                        <MetaNumInput type="number" min="1" max="999"
                          disabled={!canEditRecurrence}
                          value={recurEndCount} onChange={e => canEditRecurrence && setRecurEndCount(e.target.value)}
                          onBlur={() => canEditRecurrence && saveRule()}
                          style={{ width: 70 }} />
                      )}
                      {recurEndType === 'until' && (
                        <SingleDateField
                          disabled={!canEditRecurrence}
                          value={recurEndUntil}
                          onChange={(d) => { if (canEditRecurrence) { setRecurEndUntil(d); saveRule({ endUntil: d }); } }}
                          width={140}
                        />
                      )}
                      {/* #349 — 못 한 회차를 어떻게 할지. 루틴은 원래 "그날 안 하면 넘어가는" 성격인데,
                          안 한 회차가 남아 지연으로 쌓이면 프로젝트가 상시 경고 상태가 된다. 기본은 종전대로 남긴다.
                          ★ 별도 줄이 아니라 **같은 행**에 둔다 — 세 셀렉트가 한 이야기(반복 규칙)라
                            줄을 나누면 우측 패널 폭에서 2열로 갈라져 읽기 나빠진다(Irene 2026-08-24). */}
                  {(() => {
                    const missOpts = [
                      { value: 'carry', label: t('recur.missCarry', '못 한 회차는 그대로 남기기') as string },
                      { value: 'auto_skip', label: t('recur.missSkip', '못 한 회차는 자동으로 넘기기') as string },
                    ];
                    // ★ 회차에서는 **시리즈 값**을 보여준다. 회차 자신의 miss_policy 는 아무도 읽지 않는다 —
                    //   그 값을 보여주면 사용자는 시리즈가 'carry' 인데 'auto_skip' 으로 보고 있게 된다
                    //   (운영에서 정확히 그 상태였다: 자식 12건 auto_skip · 부모 7개 전부 carry).
                    const cur = (detailTask.recurrence_parent_id
                      ? detailTask.series_miss_policy
                      : detailTask.miss_policy) || 'carry';
                    return (
                      <PlanQSelect size="sm"
                        isDisabled={!canEditRecurrence}
                        value={missOpts.find(o => o.value === cur) || missOpts[0]}
                        onChange={(v) => {
                          const val = (v as { value?: string } | null)?.value;
                          if (canEditRecurrence && val) saveField('miss_policy', val);
                        }}
                        options={missOpts} />
                    );
                  })()}
                    </MetaRecurOptions>
                  );
                })()}
              </MetaRecurRow>
              )}
              </>)}
              {!(metaCollapsible && !metaOpen) && wfLoadedId === detailTask.id && (
                <AddFieldMenu keys={OPT_ORDER.filter((k) => optCanAdd[k] && !optShown[k])} onPick={(k) => optFields.reveal(k, finePointer)} />
              )}
            </Section>

            {/* 단계 되돌리기 — 하단 액션 영역 앞. 권한·이력은 backend 가 판정. (운영 피드백: 위 제목 옆 X → 액션 앞)
                #206 — 보류/외부컨펌 중에는 숨긴다. 출구는 [보류 해제] 하나로 단일화(설계 §2-3):
                되돌리기와 해제가 같이 있으면 어느 쪽이 보류를 푸는지 모호하다. */}
            {detailTask.status !== 'not_started' && !isOnHold && !isExternalReview && (
              <RevertRow>
                <RevertBtn type="button" onClick={() => revertStatus()} disabled={reverting}
                  title={t('detail.revert.tip', '직전 단계로 되돌리기') as string} aria-label={t('detail.revert.tip', '직전 단계로 되돌리기') as string}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>
                  {t('detail.revert.label', '되돌리기')}
                </RevertBtn>
              </RevertRow>
            )}

            {/* 액션 섹션 — 항상 마운트 유지 (상태 전환 시 섹션 자체가 사라지며 생기는 깜빡임 방지)
              * ★ 조건에 hold/external 을 반드시 포함한다. 빼면 워크플로 버튼이 없는 뷰어
              *   (owner·작성자)에게 보류 진입이 통째로 사라진다. */}
            <Section ref={actionSectionRef} data-testid="task-action-section" data-pq-writing-hide="" style={{ display: (assigneeHasAction || reviewerCanAct || holdAvailable || externalAvailable || externalLocked) ? 'block' : 'none' }}>
              {/* 확인요청·승인·수정요청·보류 칸은 남은 초안만으로도 다시 펼쳐진다 — 그때는 포커스를 뺏지 않는다(autoFocus = 사람이 연 때만).
                * 2026-12-11 밤 drafts ⑩2: 업무를 다시 열자 펼쳐진 보류 칸이 포커스를 가져가 댓글로 치던 글이 그 칸에 들어갔다. */}
              {assigneeHasAction && <ActionCard>
                <ActionCardTitle>{t('detail.actions.assigneeTitle', 'As assignee')}</ActionCardTitle>
                {ackAvailable && <ActionPrimary onClick={actAck} disabled={actionBusy}>{t('detail.actions.ack', 'Acknowledge request')}</ActionPrimary>}
                {startAvailable && <ActionPrimary onClick={actStart} disabled={actionBusy}>{resumeFromRevision ? t('detail.actions.resume', 'Resume work') : t('detail.actions.start', 'Start working')}</ActionPrimary>}
                {submitAvailable && ((submitOpen || !!submitNote) ? (
                  // 확인요청 남길 말은 **선택** — 빨간 테두리(수정요청 칸 모양)는 «꼭 써야 하는 칸» 으로 읽혀 막혔다(2026-12-21 Irene
                  //   «결과물 넣고 확인요청하는데 또 입력란이 뜨니까 애매하네»). 테두리는 중립색 + 칸 위에 «선택 · 비워 두고 보내도 됨» 을 보이게.
                  <SubmitNoteForm data-testid="task-submit-form">
                    <SubmitNoteLabel htmlFor="task-submit-note">{t('detail.actions.submitNoteLabel', '남길 말 (선택) — 비워 두고 바로 보내도 됩니다')}</SubmitNoteLabel>
                    <RevisionInput
                      id="task-submit-note"
                      data-testid="task-submit-note"
                      placeholder={t('detail.actions.submitNotePlaceholder', '컨펌자에게 남길 말이 있나요? (선택 — 댓글로도 남습니다)') as string}
                      {...submitDraft.bind}
                      maxLength={2000}
                      autoFocus={submitOpen}
                    />
                    <DraftRestoredNote draft={submitDraft} />
                    <RevisionRow>
                      <ActionSecondary onClick={() => { setSubmitOpen(false); submitDraft.clear(); }}>{t('common.cancel', 'Cancel')}</ActionSecondary>
                      <ActionPrimary onClick={submitReviewWithNote} disabled={actionBusy} data-testid="task-submit-confirm">
                        {detailTask.status === 'revision_requested' ? t('detail.actions.resubmitReview', 'Resubmit after revision') : t('detail.actions.submitReview', 'Submit for review')}
                      </ActionPrimary>
                    </RevisionRow>
                  </SubmitNoteForm>
                ) : (
                  <SubmitOpenTone onClick={() => setSubmitOpen(true)} disabled={actionBusy} data-testid="task-submit-open">
                    {detailTask.status === 'revision_requested' ? t('detail.actions.resubmitReview', 'Resubmit after revision') : t('detail.actions.submitReview', 'Submit for review')}
                  </SubmitOpenTone>
                ))}
                {cancelReviewAvailable && <ActionSecondary onClick={actCancelReview} disabled={actionBusy}>{t('detail.actions.cancelReview', 'Cancel review request')}</ActionSecondary>}
                {completeSimple && <ActionPrimary onClick={actComplete} disabled={actionBusy}>{t('detail.actions.completeSimple', 'Mark complete')}</ActionPrimary>}
                {completeFinal && <ActionPrimary onClick={actComplete} disabled={actionBusy}>{t('detail.actions.complete', 'Finalize')}</ActionPrimary>}
                {detailTask.status === 'reviewing' && reviewers.length > 0 && reviewPolicy === 'all' && <ActionHint>
                  <ReviewProgressTrack><ReviewProgressFill $w={(approvedCount / reviewers.length) * 100}/></ReviewProgressTrack>
                  <ReviewProgressText>{t('detail.actions.approvedOf', '{{n}} of {{total}} approved', { n: approvedCount, total: reviewers.length })}</ReviewProgressText>
                </ActionHint>}
              </ActionCard>}
              {reviewerCanAct && <ActionCard>
                <ActionCardTitle>{t('detail.actions.reviewerTitle', 'My actions (reviewer)')}</ActionCardTitle>
                {myReviewer?.state === 'pending' && <>
                  {(approveOpen || !!approveNote) ? (
                    <RevisionForm>
                      <RevisionInput
                        data-testid="task-approve-note"
                        placeholder={t('detail.actions.approvePlaceholder', 'Any comment for the assignee? (optional)') as string}
                        {...approveDraft.bind}
                        autoFocus={approveOpen}
                      />
                      <DraftRestoredNote draft={approveDraft} />
                      <RevisionRow>
                        <ActionSecondary onClick={() => { setApproveOpen(false); approveDraft.clear(); }}>{t('common.cancel', 'Cancel')}</ActionSecondary>
                        <ActionPrimary onClick={submitApprove} disabled={actionBusy}>{t('detail.actions.approve', 'Approve')}</ActionPrimary>
                      </RevisionRow>
                    </RevisionForm>
                  ) : (
                    <ActionPrimary onClick={() => setApproveOpen(true)} disabled={actionBusy} data-testid="task-approve-open">{t('detail.actions.approve', 'Approve')}</ActionPrimary>
                  )}
                  {(revisionOpen || !!revisionNote) ? (
                    <RevisionForm>
                      <RevisionInput data-testid="task-revision-note" placeholder={detailTask.my_revision_ref_comment_id
                        ? t('detail.actions.revisionPlaceholderOptional', '어떤 부분을 수정해야 하는지 적어주세요 (비워 두면 위 댓글 참고로 보냅니다)')
                        : t('detail.actions.revisionPlaceholder', 'What needs to change? (required)')}
                        {...revisionDraft.bind} autoFocus={revisionOpen} />
                      <DraftRestoredNote draft={revisionDraft} />
                      {/* #112 — 참고 파일 첨부 (수정 방향을 파일로 전달). 인라인 picker, popup-on-popup 금지. */}
                      {revisionPickerOpen && (
                        <CmtPickerInline>
                          <AttachmentField
                            businessId={bizId}
                            uploads={revisionFiles}
                            onUploadsChange={setRevisionFiles}
                            existingFileIds={revisionExistingFileIds}
                            onExistingFileIdsChange={setRevisionExistingFileIds}
                            includePosts
                            existingPostIds={revisionExistingPostIds}
                            onExistingPostIdsChange={setRevisionExistingPostIds}
                          />
                        </CmtPickerInline>
                      )}
                      {!revisionPickerOpen && revisionFiles.length > 0 && <CmtStagedRow>
                        {revisionFiles.map((f, i) => (
                          <CmtStaged key={i}>
                            {f.name}
                            <CmtStagedX type="button" onClick={() => setRevisionFiles(prev => prev.filter((_, j) => j !== i))}>×</CmtStagedX>
                          </CmtStaged>
                        ))}
                      </CmtStagedRow>}
                      <RevisionRow>
                        <CmtAttachBtn type="button" title={t('detail.attachFile', '파일·문서 첨부') as string}
                          $active={revisionPickerOpen}
                          onClick={() => setRevisionPickerOpen(v => !v)}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                        </CmtAttachBtn>
                        <ActionSecondary onClick={() => { setRevisionOpen(false); revisionDraft.clear(); setRevisionFiles([]); setRevisionExistingFileIds([]); setRevisionExistingPostIds([]); setRevisionPickerOpen(false); }}>{t('common.cancel', 'Cancel')}</ActionSecondary>
                        <ActionDanger onClick={submitRevision} data-testid="task-revision-send" disabled={actionBusy || (!revisionNote.trim() && !detailTask.my_revision_ref_comment_id)}>{t('detail.actions.submitRevision', 'Send revision')}</ActionDanger>
                      </RevisionRow>
                    </RevisionForm>
                  ) : (
                    <ActionDanger onClick={() => setRevisionOpen(true)} disabled={actionBusy} data-testid="task-revision-open">{t('detail.actions.requestRevision', 'Request revision')}</ActionDanger>
                  )}
                </>}
                {myReviewer && myReviewer.state !== 'pending' && <ActionHintRow>
                  <span>{myReviewer.state === 'approved' ? t('detail.actions.youApproved', 'You approved this round.') : t('detail.actions.youRequestedRevision', 'You requested revision.')}</span>
                  {!myReviewer.reverted_once && <TextLink onClick={actRevert} disabled={actionBusy}>{t('detail.actions.revert', 'Undo my decision')}</TextLink>}
                  {myReviewer.reverted_once && <MutedText title={t('detail.actions.revertUsed', 'You already used revert this round.') as string}>{t('detail.actions.revertDisabled', 'Revert used')}</MutedText>}
                </ActionHintRow>}
              </ActionCard>}

              {/* #206 보류 / 외부컨펌 진입 — 전진 액션이 아니므로 Secondary 톤 (UI 3톤 규칙).
                * ★ 운영 #247 — 옛 위치는 어떤 Section 에도 안 들어간 Scroll 직속 고아 노드라,
                *   다른 모든 내용(Section padding 12px 14px)보다 14px 왼쪽으로 튀어나와
                *   드로어 테두리에 붙어 있었다("위치가 이상하고 틀어진 상태").
                * #248 의 "내용을 받아야 하니 위가 맞다" 를 살려 워크플로 액션 Section 안으로
                *   편입한다 — 사유 입력 폼이 화면 중상부에서 펼쳐져 항상 보이고,
                *   맨 아래(삭제 앞)로 내리면 N+63 에서 이미 겪은 "인라인 확장이 스크롤 밖으로
                *   나가 안 보이는" 회귀 + 파괴/비파괴 액션 경계 붕괴가 재발한다. */}
              {(holdAvailable || externalAvailable || externalLocked) && (
                (holdFormOpen || !!holdReason) ? (
                  <RevisionForm>
                    <RevisionInput
                      data-testid="task-hold-reason"
                      placeholder={t('hold.reasonPlaceholder', 'Reason (optional)') as string}
                      {...holdDraft.bind}
                      maxLength={500}
                      autoFocus={holdFormOpen}
                    />
                    <DraftRestoredNote draft={holdDraft} />
                    <RevisionRow>
                      <ActionSecondary onClick={() => { setHoldFormOpen(false); holdDraft.clear(); }}>{t('hold.cancel', 'Cancel')}</ActionSecondary>
                      <ActionPrimary onClick={actHold} disabled={actionBusy} data-testid="task-hold-confirm">
                        {t('hold.confirm', 'Confirm hold')}
                      </ActionPrimary>
                    </RevisionRow>
                  </RevisionForm>
                ) : (
                  <HoldActionRow>
                    {holdAvailable && (
                      <ActionSecondary onClick={() => setHoldFormOpen(true)} disabled={actionBusy} data-testid="task-hold">
                        {t('hold.action', 'Put on hold')}
                      </ActionSecondary>
                    )}
                    {externalAvailable && (
                      <ActionSecondary onClick={actExternalReview} disabled={actionBusy} data-testid="task-external">
                        {t('hold.externalAction', 'Send for external review')}
                      </ActionSecondary>
                    )}
                    {externalLocked && (
                      <ActionSecondary disabled data-testid="task-external-locked"
                        title={t('hold.externalLockedHint', '진행 중인 업무만 외부 컨펌으로 보낼 수 있어요. 업무를 시작하면 열립니다.') as string}>
                        {t('hold.externalAction', 'Send for external review')}
                      </ActionSecondary>
                    )}
                  </HoldActionRow>
                )
              )}
            </Section>

            <Section>
              <SectionTitle>
                {/* #114 — 라벨은 "보는 사람" 관점. 내가 남의 요청을 받은 업무만 "요청 내용",
                    그 외(내 업무·남의 자기업무 등)는 모두 "업무 설명" (옛 "내가 적은 업무 메모"는
                    작성자 관점이라 다른 뷰어에게 오표기 + "메모"→"설명"). */}
                {detailTask.created_by !== myId && detailTask.assignee_id === myId
                  ? t('detail.descriptionRequest', '요청 내용')
                  : t('detail.description', '업무 설명')}
                {!canEditDescription && <ReadOnlyHint>{t('detail.readOnly', '읽기 전용')}</ReadOnlyHint>}
                <FocusBlockToggle on={descFocus.on} onToggle={descFocus.toggle} testId="task-desc-focus-toggle" />
              </SectionTitle>
              {/* 운영 #352 — "지침은 설명, 결과물은 본문" 이 내부 규칙일 뿐 화면 어디에도 없었다.
                  본문(body)에 실행 지침을 쓰면 회차 생성 때 리셋되어 조용히 사라진다.
                  반복 시리즈(부모)에서만, 저장 규칙을 그 자리에서 말한다. */}
              {detailTask.recurrence_rule && !detailTask.recurrence_parent_id && (
                <RecurDescHint>
                  {t('detail.recurDescHint', '이 설명은 매 회차에 함께 생성됩니다. 회차별 결과물은 각 회차의 본문에 작성하세요.')}
                </RecurDescHint>
              )}
              <DescEditorWrap data-testid="task-desc-editor">
                <FocusBlock on={descFocus.on} onExit={descFocus.exit} testId="task-desc-focus" title={detailTask.title}>
                <RichEditor
                  // 업무마다 에디터 인스턴스를 가른다 — 같은 인스턴스를 재사용하면 옛 업무 글이 새 업무 화면·저장으로 섞일 수 있다
                  key={`desc-${detailTask.id}`}
                  value={fieldDrafts.description?.state === 'restored' ? fieldDrafts.description.value : (detailTask.description || '')}
                  onChange={(html) => debouncedSave('description', html, 2000)}
                  onBlur={(html) => flushDebounced('description', html)}
                  placeholder={t('detail.descPlaceholder', '업무 설명 — 이미지 붙여넣기·드래그 지원') as string}
                  uploadUrl={`/api/files/${bizId}`}
                  minHeight={120}
                  readOnly={!canEditDescription}
                />
                </FocusBlock>
              </DescEditorWrap>
              {fieldDrafts.description && <DraftRestoredNote draft={fieldDraftNote('description')} />}
              <TaskOutputKindsField key={`ok-${detailTask.id}`} bizId={bizId} taskId={detailTask.id} value={detailTask.output_kinds || []} isClient={myWsRole === 'client'} isSeries={isSeries} dueDate={detailTask.due_date ?? null} canEdit={iAmCreator || iAmAssignee || iAmWsOwner || myWsRole === 'admin'} onSaved={(ks) => setDetailTask((prev) => (prev ? { ...prev, output_kinds: ks } as TaskDetail : prev))} />
              {/* description 영역 첨부 (의뢰자 자료) — 결과물(body) 영역 첨부와 분리. 권한 = description 편집 권한. */}
              <DescriptionAttachments taskId={detailTask.id} businessId={bizId} canEdit={canEditDescription} myId={myId} />
              {/* 관련 업무 링크 — description 컨텍스트의 일부. 양쪽이 봐야 할 정보라 책임선 무관 workspace 멤버 누구나 편집. */}
              {bizId && (
                <RelatedTasksSection taskId={detailTask.id} businessId={bizId} canEdit={iAmAssignee || iAmCreator || iAmWsOwner || isPlatformAdmin} />
              )}
              {/* 이어지는 업무 — 연결이 없을 때만 조용한 단추(있으면 위 흐름 줄이 대신한다) */}
              {myWsRole !== 'client' && <BatonAddButton key={`baton-add-${detailTask.id}`} taskId={detailTask.id} />}
            </Section>

            <Section>
              <SectionTitle>{t('detail.comments', 'Comments')} ({detailTask.comments?.length || 0})</SectionTitle>
              {/* ★ 결과물 버전이 올라온 **시점**을 대화 사이에 끼운다 (2026-09-16).
                  내용은 넣지 않는다 — 결과물과 대화는 목적이 다르다(2026-09-10 박제).
                  여기 있는 것은 "언제 올라왔나" 뿐이고, 무엇이 올라왔는지는 결과물 이력에서 본다. */}
              {mergedThread.map((node) => (node.kind === 'version' ? (
                <VersionEventRow key={`v-${node.ver.id}`} data-testid={`task-version-event-${node.ver.id}`}>
                  <VersionEventDot aria-hidden />
                  <VersionEventText>
                    {t('detail.versionAdded', {
                      defaultValue: '결과물 v{{n}} 추가됨',
                      n: node.ver.round,
                    }) as string}
                    {node.ver.submitted ? ` · ${t('detail.versionSubmitted', { defaultValue: '확인 요청' }) as string}` : ''}
                    {node.ver.who ? ` · ${node.ver.who}` : ''}
                  </VersionEventText>
                  <VersionEventTime>{node.ver.at.slice(5, 16).replace('T', ' ')}</VersionEventTime>
                </VersionEventRow>
              ) : (((c: CommentRow) => (
                <CommentItem key={c.id} data-testid={`task-comment-${c.id}`} $flash={flashCommentId === c.id}>
                  <CommentHead>
                    <strong><PersonName userId={c.author?.id} bizId={bizId} name={c.author?.name} testId="task-comment-author" /></strong>
                    <span>{rowAt(c).slice(5, 16).replace('T', ' ')}</span>
                    {c.author?.id === myId && (
                      <CommentMoreBtn type="button" data-testid="task-comment-more"
                        title={t('detail.commentMenu', { defaultValue: '편집/삭제' }) as string}
                        aria-label={t('detail.commentMenu', { defaultValue: '편집/삭제' }) as string}
                        onClick={(e) => { e.stopPropagation(); setCommentMenuFor(commentMenuFor === c.id ? null : c.id); }}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="6" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="18" r="1.5"/></svg>
                      </CommentMoreBtn>
                    )}
                    {commentMenuFor === c.id && (
                      <CommentMenu onClick={(e) => e.stopPropagation()}>
                        <CommentMenuBtn type="button" data-testid="task-comment-edit-open" onClick={() => { setEditingCommentId(c.id); setCommentMenuFor(null); }}>
                          {t('detail.commentEdit', { defaultValue: '편집' }) as string}
                        </CommentMenuBtn>
                        <CommentMenuBtn type="button" $danger onClick={() => { deleteComment(c.id); setCommentMenuFor(null); }}>
                          {t('detail.commentDelete', { defaultValue: '삭제' }) as string}
                        </CommentMenuBtn>
                      </CommentMenu>
                    )}
                  </CommentHead>
                  {editingCommentId === c.id ? (
                    <CommentEditWrap>
                      <CommentEditArea
                        autoFocus
                        data-testid="task-comment-edit"
                        {...editCommentDraft.bind}
                        onKeyDown={(e) => {
                          if (isEnterAction(e) && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitEditComment(); }
                          if (e.key === 'Escape') { editCommentDraft.clear(); setEditingCommentId(null); }
                        }}
                        rows={3}
                      />
                      <DraftRestoredNote draft={editCommentDraft} />
                      <CommentEditActions>
                        <CommentEditCancel type="button" onClick={() => { editCommentDraft.clear(); setEditingCommentId(null); }}>
                          {t('common.cancel', '취소')}
                        </CommentEditCancel>
                        <CommentEditSave type="button" onClick={submitEditComment} disabled={!editingCommentDraft.trim()}>
                          {t('common.save', { defaultValue: '저장' }) as string}
                        </CommentEditSave>
                      </CommentEditActions>
                    </CommentEditWrap>
                  ) : (
                    c.kind === 'system_revision' && !c.content?.trim() ? (
                      // 사유를 비운 수정 요청(#466) — «위 댓글 참고». 가리킨 댓글이 스레드에 있으면 눌러서 간다.
                      <CommentBody><CommentContextTag context={c.context} />
                        {c.ref_comment_id && (detailTask.comments || []).some((x) => x.id === c.ref_comment_id) ? (
                          <RevisionRefBtn type="button" data-testid="task-comment-revision-ref"
                            onClick={() => jumpToComment(c.ref_comment_id as number)}>
                            {t('commentContext.revisionSeeAbove', '위 댓글 참고')}
                          </RevisionRefBtn>
                        ) : <span data-testid="task-comment-revision-ref">{t('commentContext.revisionSeeAbove', '위 댓글 참고')}</span>}
                      </CommentBody>
                    ) : c.content && c.content !== '(첨부파일)' && <CommentBody><CommentContextTag context={c.context} />{linkify(c.content)}</CommentBody>
                  )}
                  {/* 댓글 첨부 — 결과물·의뢰 명세와 **같은 공용 목록**(2026-10-02). 여태 여기만 파일을 누르면
                      미리보기 없이 곧바로 내려받았다. 이미지는 한 댓글 안끼리 넘겨 본다. */}
                  {(c.attachments || []).length > 0 && (
                    <CmtAtts onClick={(e) => e.stopPropagation()}>
                      <AttachmentList layout="chips" businessId={Number(bizId) || 0}
                        items={(c.attachments || []).map((a) => ({
                          id: a.id, name: a.original_name, size: a.file_size, mime: a.mime_type,
                          previewUrl: (a.mime_type?.startsWith('image/') && a.stored_name) ? `/api/tasks/public/attach/${a.stored_name}` : null,
                          postId: (a as { post_id?: number | null }).post_id || null,
                          downloadUrl: (a as { post_id?: number | null }).post_id ? null : `/api/tasks/attachments/${a.id}/download`,
                          zipId: (a as { post_id?: number | null }).post_id ? null : `task-${a.id}`,
                        }))} />
                    </CmtAtts>
                  )}
                </CommentItem>
              ))(node.comment))))}
              <CommentComposer>
                <CommentInput data-testid="task-comment-input" {...commentDraft.bind} placeholder={t('detail.writeCommentPaste', '댓글 입력 · 이미지 붙여넣기(Cmd/Ctrl+V) 가능') as string}
                  onPaste={handleCommentPaste}
                  onKeyDown={e => { if (isEnterAction(e) && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addComment(); } }} />
                <DraftRestoredNote draft={commentDraft} />
                {/* 인라인 첨부 picker — popup-on-popup 금지. 같은 영역에서 펼침. */}
                {commentPickerOpen && (
                  <CmtPickerInline>
                    <AttachmentField
                      businessId={bizId}
                      uploads={commentFiles}
                      onUploadsChange={setCommentFiles}
                      existingFileIds={commentExistingFileIds}
                      onExistingFileIdsChange={setCommentExistingFileIds}
                      includePosts
                      existingPostIds={commentExistingPostIds}
                      onExistingPostIdsChange={setCommentExistingPostIds}
                    />
                  </CmtPickerInline>
                )}
                {!commentPickerOpen && commentFiles.length > 0 && <CmtStagedRow>
                  {commentFiles.map((f, i) => (
                    <CmtStaged key={i}>
                      {f.name}
                      <CmtStagedX type="button" onClick={() => setCommentFiles(prev => prev.filter((_, j) => j !== i))}>×</CmtStagedX>
                    </CmtStaged>
                  ))}
                </CmtStagedRow>}
                <CmtComposerRow>
                  <CmtAttachBtn type="button" title={t('detail.attachFile', '파일·문서 첨부') as string}
                    $active={commentPickerOpen}
                    onClick={() => setCommentPickerOpen(v => !v)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
                  </CmtAttachBtn>
                  <CommentSend onClick={addComment} data-testid="task-comment-send"
                    disabled={commentSending || (!newComment.trim() && commentFiles.length === 0 && commentExistingFileIds.length === 0 && commentExistingPostIds.length === 0)}>
                    {commentSending ? t('detail.sending', '전송 중...') : t('detail.send', 'Send')}
                  </CommentSend>
                </CmtComposerRow>
              </CommentComposer>
            </Section>

            {detailTask.cue_meta && (
              <Section>
                <CueHead>
                  <CueBadge>
                    <CueStar aria-hidden>★</CueStar>
                    {t('detail.cue.badge', 'Generated by Cue')}
                  </CueBadge>
                  <CueTip />
                  {detailTask.cue_kind
                    ? <CueKindTag>{t(`detail.cue.kindLabel.${detailTask.cue_kind}`, detailTask.cue_kind) as string}</CueKindTag>
                    : <CueKindTag>{t('detail.cue.kindPending')}</CueKindTag>}
                  <CueRerunBtn type="button" onClick={rerunCue} disabled={cueRerunning} title={t('detail.cue.rerun', 'Rerun') as string}>
                    {cueRerunning ? (
                      <>{t('detail.cue.rerunning', 'Running...')}</>
                    ) : (
                      <>↻ {t('detail.cue.rerun', 'Rerun')}</>
                    )}
                  </CueRerunBtn>
                </CueHead>
                {detailTask.cue_meta.last_event ? (
                  <CueEventLine>
                    <CueEventDot $action={detailTask.cue_meta.last_event.action} />
                    <span>
                      {t(
                        `detail.cue.lastEvent.${detailTask.cue_meta.last_event.action.replace('cue.task_', '')}`,
                        detailTask.cue_meta.last_event.action,
                      )}
                    </span>
                    <CueEventTime>
                      {t('detail.cue.executedAt', { at: formatCueTime(detailTask.cue_meta.last_event.at) })}
                    </CueEventTime>
                  </CueEventLine>
                ) : null}
                {detailTask.cue_meta.last_event?.group && (
                  <CueReasonLine data-testid="task-cue-reason" data-group={detailTask.cue_meta.last_event.group}>
                    {t(`detail.cue.reason.${detailTask.cue_meta.last_event.group}`, t('detail.cue.reason.temporary')) as string}
                  </CueReasonLine>
                )}
                {!detailTask.cue_meta.last_event && (
                  <CueEventLine>
                    <CueEventDot $action={null} />
                    <span>{t('detail.cue.noEvent', 'Not run yet')}</span>
                  </CueEventLine>
                )}
                {detailTask.cue_meta.sources.length > 0 && (
                  <CueSourcesRow>
                    <CueSourcesLabel>{t('detail.cue.sources', 'Sources')}</CueSourcesLabel>
                    {detailTask.cue_meta.sources.map(s => {
                      const tip = t(`detail.cue.sourceType.${s.type}`, s.type) as string;
                      const label = `${tip} · ${s.label}`;
                      if (s.type === 'conversation') {
                        return (
                          <CueSourceChip as="a" key={`${s.type}-${s.id}`} href={`/talk/${s.id}`} title={tip}>
                            {label}
                          </CueSourceChip>
                        );
                      }
                      return (
                        <CueSourceChip key={`${s.type}-${s.id}`} title={tip}>
                          {label}
                        </CueSourceChip>
                      );
                    })}
                  </CueSourcesRow>
                )}
                {cueRerunError && (
                  <CueErrorLine>
                    {t('detail.cue.rerunError', { reason: cueRerunError })}
                  </CueErrorLine>
                )}
              </Section>
            )}

            {/* 결과물 액션 — 결과물을 위해 만들 것(문서·일정)을 적어 두고 담당자가 그 화면에서 만든다.
                설계 docs/TASK_ACTIONS_DESIGN.md §4.1. 고객에게는 내지 않는다(내부 작업 계획 — 서버도 403). */}
            {myWsRole !== 'client' && (
              <Section data-testid="task-actions-section">
                <TaskActionItemsSection taskId={detailTask.id} businessId={bizId || null} />
              </Section>
            )}

            <Section>
              <SectionTitle>
                {t('detail.body', '결과물')}
                {roundKnown && shownRound > 0 && (
                  <BodyVerChip title={t('detail.bodyVerTip', '지금까지 남긴 결과물 회차') as string}>
                    v{shownRound}
                  </BodyVerChip>
                )}
                {!canEditBody && <ReadOnlyHint>{t('detail.readOnly', '읽기 전용')}</ReadOnlyHint>}
                {/* ★ 2026-09-07 — 이름은 **메뉴 이름 그대로** 쓴다: "Q info 에 추가".
                    Irene: "큐 지식에 추가가 뭐야? 큐위키? 이름 다른 것 좀 쓰지마."
                    'Cue 지식' 은 화면 어디에도 없는 지어낸 말이었다 — 가는 곳이 Q info 면 Q info 라고 쓴다.
                    ★ 2026-09-04 — 이름이 "KB에 저장" 이라 (1) KB 가 뭔지 모르고
                    (2) 바로 옆 에디터의 자동저장과 "저장" 이 겹쳐 무엇이 저장되는지 헷갈렸다.
                    Irene: "KB에 저장이라는 거 뭔지 모른다고 전에 말했는데 아직도 이름도 그대로네."
                    → 이름에 **어디로 가고 무엇에 쓰이는지**를 담는다. '저장' 이라는 말은 쓰지 않는다. */}
                {myWsRole !== 'client' && !!detailTask.body && (
                  <>
                    <KbSaveBtn type="button" disabled={kbSaving || kbSaved} onClick={saveBodyToKb}
                      title={t('detail.kbSaveHint') as string}>
                      {kbSaved ? t('detail.kbSaved')
                        : kbSaving ? t('detail.kbSaving')
                          : t('detail.kbSave')}
                    </KbSaveBtn>
                    {kbErr && <KbErrText>{t('detail.kbErr', '추가하지 못했습니다. 잠시 후 다시 시도해 주세요.')}</KbErrText>}
                  </>
                )}
                <FocusBlockToggle on={bodyFocus.on} onToggle={bodyFocus.toggle} testId="task-body-focus-toggle" />
              </SectionTitle>
              <ToProduceLine items={detailTask.output_kinds} />
              {/* 지금 이 칸이 무엇인지 한 줄로 말한다 — 규칙 설명이 아니라 **상태와 다음 동작**. */}
              {bodyEditable ? (
                <BodyModeLine>
                  <span>
                    {roundKnown
                      ? t('detail.bodyEditing', 'v{{n}} 작성 중 · 자동 저장됩니다 — 확인 요청을 보내면 이대로 남습니다.', { n: nextVersionNo })
                      : t('detail.bodyEditingPlain', '작성 중 — 자동 저장됩니다. 확인 요청을 보내면 이 내용이 회차로 남습니다.')}
                  </span>
                  {/* ★ 2026-09-07 Irene: "업무상세 결과물에 새버전 결과 추가버튼 만들어달라고.
                      자꾸 직원이 댓글에 달잖아." — 여태 버전이 생기는 문이 "확인 요청" 하나뿐이라
                      중간 결과를 남길 자리가 없어 **댓글**로 갔다. 여기서 바로 남기고 새로 쓴다. */}
                  <NewVerBtn type="button" data-testid="task-body-new-version"
                    disabled={newVerBusy || !hasBodyText}
                    title={hasBodyText
                      ? (t('detail.newVersionHint', { cur: nextVersionNo, next: afterSaveVersionNo }) as string)
                      : (t('detail.newVersionEmpty') as string)}
                    onClick={saveAsNewVersion}>
                    {newVerBusy
                      ? (t('detail.newVersionSaving') as string)
                      : roundKnown
                        ? (t('detail.newVersion', { n: afterSaveVersionNo }) as string)
                        : (t('detail.newVersionPlain') as string)}
                  </NewVerBtn>
                </BodyModeLine>
              ) : canEditBody ? (
                <BodyLockBar>
                  <BodyLockText>
                    {detailTask.status === 'reviewing'
                      ? t('detail.bodyLocked.reviewing', '확인 요청 중이라 잠겨 있습니다. 컨펌하는 사람이 본 내용과 달라지지 않게 합니다.')
                      : detailTask.status === 'external_review'
                        ? t('detail.bodyLocked.external', '외부 확인 중이라 잠겨 있습니다. 해제하면 다시 쓸 수 있습니다.')
                        : detailTask.status === 'canceled'
                          ? t('detail.bodyLocked.canceled', '취소된 업무입니다. 결과물은 남긴 그대로 보관됩니다.')
                          : t('detail.bodyLocked.completed', '완료된 결과물입니다. 이어서 고치려면 수정본을 시작하세요 — 지금 내용은 그대로 남습니다.')}
                  </BodyLockText>
                  {reviseAvailable && (
                    <ActionSecondary onClick={actStart} disabled={actionBusy} data-testid="task-body-revise">
                      {roundKnown
                        ? t('detail.actions.reviseNew', '수정본 작성하기 (v{{n}})', { n: nextVersionNo })
                        : t('detail.actions.revisePlain', '수정본 작성하기')}
                    </ActionSecondary>
                  )}
                </BodyLockBar>
              ) : null}
              {/* 하니스가 **결과물 입력란만** 집어 보게 표식을 단다 — 같은 화면에 의뢰 명세
                  에디터가 하나 더 있어서, 표식 없이는 둘을 구별 못 해 잠금 검사가 거짓이 된다. */}
              <div data-testid="task-body-editor">
              <FocusBlock on={bodyFocus.on} onExit={bodyFocus.exit} testId="task-body-focus" title={detailTask.title}>
              <RichEditor key={`body-${detailTask.id}`} value={fieldDrafts.body?.state === 'restored' ? fieldDrafts.body.value : (detailTask.body || '')}
                onChange={(html) => { bodyDraftRef.current = html; debouncedSave('body', html, 2000); }}
                onBlur={(html) => { bodyDraftRef.current = html; flushDebounced('body', html); }}
                placeholder={t('detail.bodyPlaceholder', '업무 결과물을 작성하세요.  / 입력 시 블록 추가')}
                uploadUrl={`/api/tasks/${detailTask.id}/attachments?context=description`}
                minHeight={260}
                readOnly={!bodyEditable} />
              </FocusBlock>
              </div>
              {fieldDrafts.body && <DraftRestoredNote draft={fieldDraftNote('body')} />}
              {/* #271·#307 — 회차 이력. 백엔드는 2026-08-22 부터 "확인 요청" 시점 결과물을 박제해
                  왔는데 화면이 없어 사용자에게는 아무것도 달라지지 않은 것으로 보였다. */}
              {/* 이력의 "가져오기" 는 **쓰기 상태일 때만** 낸다. 읽기 상태에서 눌러봐야 서버가
                  막고(body_locked), 무엇보다 "닫힌 결과물이 조용히 바뀌는" 문이 되어선 안 된다. */}
              <DeliverableHistory
                taskId={detailTask.id}
                canRestore={bodyEditable}
                onRoundsLoaded={setLastDeliverableRound}
                reloadKey={`${detailTask.status}:${detailTask.review_round ?? 0}`}
                onRestored={() => { void loadDetail(detailTask.id); }} />
            </Section>

            <TaskAttachments taskId={detailTask.id} businessId={bizId} onChangeCount={() => {}} />


            <Collapsible>
              <ColHeader onClick={() => setOpenDaily(v => !v)}>
                <ColArrow $open={openDaily}>▸</ColArrow>
                <span>{t('detail.dailyLog', 'Daily Log')} ({(detailTask.daily_progress || []).length})</span>
              </ColHeader>
              {openDaily && <ColBody>
                {(detailTask.daily_progress || []).length === 0 ? <Empty>{t('detail.noLog', 'No records yet')}</Empty> : (
                  <DailyGrid>
                    <DailyHead>
                      <span>{t('detail.date', 'Date')}</span>
                      <span>{t('detail.prog', '%')}</span>
                      <span>{t('detail.estUsed', 'Est used')}</span>
                      <span>{t('detail.actUsed', 'Act used')}</span>
                    </DailyHead>
                    {(detailTask.daily_progress || []).map(dp => {
                      const prog = (dp.progress_percent || 0) / 100;
                      const est = Number(dp.estimated_hours) || 0;
                      const act = Number(dp.actual_hours) || 0;
                      return (
                        <DailyRow key={dp.snapshot_date}>
                          <span>{dp.snapshot_date.slice(0, 10).slice(5).replace('-', '/')}</span>
                          <span>{dp.progress_percent || 0}%</span>
                          <span>{(est * prog).toFixed(1)}h</span>
                          <span>{(act * prog).toFixed(1)}h</span>
                        </DailyRow>
                      );
                    })}
                    {/* 합계 행 — 하루 단위 외에 totals 도 추후 추가 가능 */}
                  </DailyGrid>
                )}
              </ColBody>}
            </Collapsible>

            {/* 히스토리 — 가장 아래. 비어있어도 노출 (사용자: 단계이동·변경 이력은 항상 추적되어야) */}
            <Collapsible>
              <ColHeader data-testid="task-history-toggle" onClick={() => setOpenHistory(v => !v)}>
                <ColArrow $open={openHistory}>▸</ColArrow>
                <span>{t('detail.history.title', 'History')} ({history.length})</span>
              </ColHeader>
              {openHistory && <ColBody>
                {history.length === 0 ? (
                  <Empty>{t('detail.history.empty', '아직 변경 이력이 없습니다')}</Empty>
                ) : (
                  <Timeline>
                    {history.map(h => (
                      <TimelineItem key={h.id} data-history-row>
                        <TimelineDot $event={h.event_type}/>
                        <TimelineBody>
                          <TimelineHead>
                            <strong>{h.actor?.name ? <PersonName userId={h.actor.id} bizId={bizId} name={h.actor.name} testId="task-history-actor" /> : '—'}</strong>
                            <TimelineEvent>{
                              // #206 — 보류/해제는 event_type 을 'status_change' 로 기록한다(시간 엔진이
                              //   라운드 경계를 보려면 그래야 한다 — taskActualHours.js:46). 사람이 읽는
                              //   라벨은 to_status/from_status 에서 파생해 "보류/보류 해제"를 유지한다.
                              h.to_status === 'on_hold' ? t('hold.banner', 'On hold')
                                : h.from_status === 'on_hold' ? t('hold.resume', 'Resume')
                                : h.from_status === 'external_review' ? t('hold.externalResume', 'Resume work')
                                  : h.to_status === 'external_review' ? t('hold.externalAction', 'External confirm')
                                    : t(`detail.history.event.${h.event_type}`, h.event_type)
                            }</TimelineEvent>
                            {h.target?.name && <TimelineTarget>→ <PersonName userId={h.target.id} bizId={bizId} name={h.target.name} /></TimelineTarget>}
                            {h.round != null && <TimelineRound>R{h.round}</TimelineRound>}
                          </TimelineHead>
                          <HistoryNote row={h} variant="box" clientSees onChanged={() => refreshWorkflowOnly(detailTask.id)} />
                          <TimelineTime data-testid="task-history-time">{rowAt(h).slice(5, 16).replace('T', ' ')}</TimelineTime>
                        </TimelineBody>
                      </TimelineItem>
                    ))}
                  </Timeline>
                )}
              </ColBody>}
            </Collapsible>

            {(() => {
              const isAdmin = (hasRole('business_owner') || actsAsPlatformAdmin(user));
              const isMine = detailTask.created_by === myId
                || detailTask.assignee_id === myId
                || detailTask.request_by_user_id === myId;
              const canDelete = isAdmin || isMine;
              // 하단 고정 줄 — 왼쪽 [업무 삭제] · 오른쪽 «다음 할 일» 버튼(2026-10-21 Irene).
              //   위 카드와 같은 게이트·같은 함수다. 글자만 «→ 다음 단계» 없이 동작으로 쓴다(detail.footer.*).
              //   되돌리는 동작(확인 요청 취소·내 결정 취소·보류)은 위 카드에만 둔다 — 여기는 앞으로 가는 것만.
              const isResubmit = detailTask.status === 'revision_requested';
              const reviewerPending = reviewerCanAct && myReviewer?.state === 'pending';
              const footerActions: React.ReactNode[] = [];
              if (ackAvailable) footerActions.push(
                <ActionPrimary key="ack" onClick={actAck} disabled={actionBusy} data-testid="task-footer-ack">{t('detail.footer.ack', '요청 확인하기')}</ActionPrimary>);
              if (startAvailable) footerActions.push(
                <ActionPrimary key="start" onClick={actStart} disabled={actionBusy} data-testid="task-footer-start">
                  {resumeFromRevision ? t('detail.footer.resume', '다시 진행하기') : t('detail.footer.start', '진행 시작하기')}
                </ActionPrimary>);
              if (submitAvailable) {
                // 시작 전·진행대기에선 [진행 시작하기] 가 주 버튼, 확인 요청은 보조(2026-12-19 설계 §3)
                const SubmitTone = startAvailable ? ActionSecondary : ActionPrimary;
                footerActions.push(
                <SubmitTone key="submit" disabled={actionBusy} data-testid="task-footer-submit"
                  onClick={() => { if (submitOpen || submitNote) void submitReviewWithNote(); else { setSubmitOpen(true); revealActions(); } }}>
                  {isResubmit ? t('detail.footer.resubmit', '재확인 요청하기') : t('detail.footer.submit', '확인 요청하기')}
                </SubmitTone>);
              }
              if (completeSimple) footerActions.push(
                <ActionPrimary key="complete" onClick={actComplete} disabled={actionBusy} data-testid="task-footer-complete">{t('detail.footer.complete', '완료 처리하기')}</ActionPrimary>);
              if (completeFinal) footerActions.push(
                <ActionPrimary key="final" onClick={actComplete} disabled={actionBusy} data-testid="task-footer-final">{t('detail.footer.final', '최종 완료하기')}</ActionPrimary>);
              if (reviewerPending) {
                footerActions.push(
                  <ActionDanger key="revision" disabled={actionBusy || ((revisionOpen || !!revisionNote) && !revisionNote.trim() && !detailTask.my_revision_ref_comment_id)} data-testid="task-footer-revision"
                    onClick={() => { if (revisionOpen && (revisionNote.trim() || detailTask.my_revision_ref_comment_id)) void submitRevision(); else { setRevisionOpen(true); revealActions(); } }}>
                    {t('detail.footer.revision', '수정 요청하기')}
                  </ActionDanger>);
                footerActions.push(
                  <ActionPrimary key="approve" disabled={actionBusy} data-testid="task-footer-approve"
                    onClick={() => { if (approveOpen || approveNote) void submitApprove(); else { setApproveOpen(true); revealActions(); } }}>
                    {t('detail.footer.approve', '승인하기')}
                  </ActionPrimary>);
              }
              if (!canDelete && footerActions.length === 0) return null;
              // N+63 — 삭제 확인은 ConfirmDialog(modal) — 하단 줄 안에서 펼치지 않는다.
              return (
                <TaskFooter data-testid="task-detail-footer"
                  left={canDelete ? (
                    <ActionDanger onClick={() => setDeleteConfirmOpen(true)} disabled={deleting} data-testid="task-delete-open">
                      {t('detail.delete.button', '업무 삭제')}
                    </ActionDanger>
                  ) : undefined}
                  align={canDelete ? 'space-between' : 'right'}
                  size="sm">
                  {footerActions}
                </TaskFooter>
              );
            })()}
          </>);
        })()}
      </Scroll>
    </Drawer>
    {/* 반복 업무 편집 범위 — 이 회차만 / 이후 모두 / 전체 (Q 캘린더와 같은 규칙) */}
    <SeriesScopeDialog
      open={!!seriesAsk || !!seriesTagAsk}
      variant={seriesAskVariant}
      dueDate={detailTask?.due_date ?? null}
      onClose={() => {
        // 설명을 고치다 범위 물음을 취소했다 — 서버엔 안 갔고 에디터에만 남는다. 로컬 본으로 옮겨
        //   다시 열면 복원·로그아웃이면 확인창에 걸리게 한다(조용히 사라지지 않게)
        if (seriesAsk) parkAskedDescription(seriesAsk, seriesAskMetaRef.current);
        seriesAskMetaRef.current = null;
        setSeriesAsk(null);
        setSeriesTagAsk(null);
        // 취소 — 화면 state 는 이미 새 값으로 바뀌어 있다(선택 즉시 반영해야 미리보기가 된다).
        //   서버는 안 바뀌었으므로 **정본 규칙에서 다시 읽어** 되돌린다. 안 그러면 화면만
        //   바뀐 채 남아 사용자는 저장된 줄 안다(다시 열면 되돌아가는 유령 편집).
        const parsed = parseRRule(seriesRule);
        setRecurEnabled(parsed.enabled);
        setRecurPreset(parsed.preset);
        setRecurEndType(parsed.endType);
        setRecurEndCount(String(parsed.endCount));
        setRecurEndUntil(parsed.endUntil || '');
      }}
      onPick={(scope) => {
        const patch = seriesAsk; const tagIds = seriesTagAsk;
        const meta = seriesAskMetaRef.current;
        seriesAskMetaRef.current = null;
        setSeriesAsk(null); setSeriesTagAsk(null);
        if (tagIds) { void saveTags(tagIds, scope); return; }
        // ★ 물음이 가리키는 업무가 지금 업무가 아니면 저장하지 않는다 — saveFields 는 지금 업무를 쓴다(결함 1, 비가역)
        if (patch && meta && detailTask && meta.taskId !== detailTask.id) { parkAskedDescription(patch, meta); return; }
        if (patch) void saveFields(patch, scope);
      }}
    />
    {detailTask && (
      <VisibilityChangeModal
        open={visOpen}
        current={(detailTask.vlevel || 'L3') as 'L1' | 'L2' | 'L3' | 'L4'}
        currentProjectId={detailTask.project_id ?? null}
        currentTargetMemberIds={detailTask.target_member_ids ?? null}
        canChooseL2
        // «특정 프로젝트» 는 이 업무의 프로젝트다(업무를 다른 프로젝트로 옮기는 것은 프로젝트 칸이 한다)
        projects={detailTask.project_id ? [{ id: detailTask.project_id, name: detailTask.Project?.name || '-' }] : []}
        members={members.map((m) => ({ user_id: m.user_id, name: m.name, role: 'member' }))}
        clients={[]}
        onOpenShare={() => setShareOpen(true)}
        projectEmptyNote={t('visibility.projectEmptyTask', '이 업무는 아직 프로젝트에 연결돼 있지 않아요. 상세의 «프로젝트» 칸에서 먼저 연결하거나 «특정 멤버» 를 고르세요.') as string}
        onConfirm={async ({ level, targetMemberIds }) => {
          const patch: Record<string, unknown> = { vlevel: level, target_member_ids: level === 'L2' ? (targetMemberIds || []) : [] };
          const res = await saveFields(patch);
          if (res && !res.ok) {
            // 프로젝트도 멤버도 없는 «팀 비공개» 는 서버가 거절한다 — 뭉뚱그린 실패 대신 무엇을 하면 되는지
            const noTarget = String(res.code || '').includes('l2_requires_project_or_members');
            setActionError((noTarget
              ? t('visibility.projectEmptyTask', '이 업무는 아직 프로젝트에 연결돼 있지 않아요. 상세의 «프로젝트» 칸에서 먼저 연결하거나 «특정 멤버» 를 고르세요.')
              : t('visibility.saveFailed', '공개 범위를 바꾸지 못했어요')) as string);
            throw new Error(res.code);
          }
        }}
        onClose={() => setVisOpen(false)}
      />
    )}
    {detailTask && (
      <ShareModal
        open={shareOpen}
        entityType="task"
        entityId={detailTask.id}
        entityTitle={detailTask.title}
        onClose={() => setShareOpen(false)}
      />
    )}
    {/* N+63 — 삭제 confirm modal (drawer 위, zIndex 2100). 옛 inline DangerConfirm 은 drawer 끝에 펼쳐져
        사용자 스크롤 위치에 따라 안 보이는 회귀. 가운데 modal 로 항상 노출 보장. */}
    {/* 반복 업무 삭제 — «이 업무만 / 이 업무와 이후 모두» (2026-10-27 Irene, 구글 캘린더와 같은 두 가지) */}
    <SeriesScopeDialog
      open={deleteConfirmOpen && isSeries}
      variant="delete"
      busy={deleting}
      error={deleteErr}
      onPick={(scope) => { if (scope !== 'all') void handleDelete(scope); }}
      onClose={() => { if (!deleting) { setDeleteConfirmOpen(false); setDeleteErr(null); } }}
    />
    <ConfirmDialog
      isOpen={!!nameExtAsk}
      onClose={() => setNameExtAsk(null)}
      onConfirm={() => { const a = nameExtAsk; setNameExtAsk(null); if (a) a.proceed(); }}
      title={t('security.nameClientConfirm.title', { level: secLabel(detailTask?.security_level || 'general'), defaultValue: '{{level}} 업무에 고객을 지정합니다' }) as string}
      message={t('security.nameClientConfirm.body', { name: nameExtAsk?.name || '', defaultValue: '{{name}} 님(고객)에게 이 업무의 제목·본문·공유 댓글이 보입니다. 지정할까요?' }) as string}
      confirmText={t('security.nameClientConfirm.ok', '지정하기') as string}
      cancelText={t('common.cancel', '취소') as string}
      variant="warning"
    />
    <ConfirmDialog
      isOpen={!!exposureAsk}
      onClose={() => setExposureAsk(null)}
      onConfirm={() => {
        const ask = exposureAsk; setExposureAsk(null);
        if (!ask || !detailTask) return;
        setDetailTask(prev => (prev ? { ...prev, security_level: ask.level as TaskDetail['security_level'] } as TaskDetail : prev));
        void saveFields({ security_level: ask.level, confirm_client_exposure: true }).then((r) => {
          if (r && r.ok) { setClientHiddenNote(0); setDetailTask(prev => (prev ? { ...prev, named_clients: [] } as TaskDetail : prev)); }
          else void reloadNamedClients();
        });
      }}
      title={t('securityLevel.exposeConfirm.title', { ns: 'common', defaultValue: '고객에게 보이게 됩니다' }) as string}
      message={t('securityLevel.exposeConfirm.body', { ns: 'common', names: (exposureAsk?.clients || []).map(c => c.name || c.company || '').filter(Boolean).join(', '), count: exposureAsk?.clients.length || 0, defaultValue: '보안등급을 일반으로 내리면 {{names}} 님({{count}}명)이 이 항목을 볼 수 있습니다. 내릴까요?' }) as string}
      confirmText={t('securityLevel.exposeConfirm.ok', { ns: 'common', defaultValue: '내리기' }) as string}
      cancelText={t('common.cancel', '취소') as string}
      variant="warning"
    />
    <ConfirmDialog
      isOpen={deleteConfirmOpen && !isSeries}
      onClose={() => { if (!deleting) { setDeleteConfirmOpen(false); setDeleteErr(null); } }}
      onConfirm={() => void handleDelete()}
      title={t('detail.delete.confirmTitle', '정말 삭제하시겠습니까?') as string}
      message={deleteErr || (t('detail.delete.confirmBody', '삭제된 업무는 복구할 수 없습니다. 댓글·첨부·이력도 함께 사라집니다.') as string)}
      confirmText={(deleting ? t('detail.delete.deleting', '삭제 중...') : t('detail.delete.confirm', '삭제')) as string}
      cancelText={t('common.cancel', '취소') as string}
      variant="danger"
    />
    {docPreview && (
      <PostPreviewModal postId={docPreview.id} title={docPreview.title} onClose={() => setDocPreview(null)} />
    )}
  </>);
};

export default TaskDetailDrawer;

// ─── DateRangeCell (로컬) ───
// 운영 #279 — readOnly 면 **피커를 아예 열지 않는다**. 저장 실패 토스트를 보여주는 것보다
//   못 쓰는 입력을 열지 않는 것이 맞다(시간·진행률 셀이 이미 같은 규칙이다).
const DateRangeCell: React.FC<{
  start: string | null | undefined;
  due: string | null | undefined;
  onSave: (start: string | null, due: string | null) => void;
  readOnly?: boolean;
  readOnlyHint?: string;
}> = ({ start, due, onSave, readOnly, readOnlyHint }) => {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const s = start?.slice(0, 10) || '';
  const d = due?.slice(0, 10) || '';
  const fmt = (v: string) => v ? v.slice(5).replace('-', '/') : '';
  const { t } = useTranslation('qtask');
  // 비어 있으면 «-» 대신 옆 칸들처럼 안내 문구(placeholder)를 보인다. 읽기 전용이면 «-».
  const label = s && d ? (s === d ? fmt(d) : `${fmt(s)} ~ ${fmt(d)}`) : d ? fmt(d) : s ? fmt(s)
    : (readOnly ? '-' : t('detail.meta.periodPh', '기간 선택') as string);
  const hasValue = !!(s || d);
  return (<>
    <DateTrigger ref={anchor} $empty={!hasValue} disabled={!!readOnly} title={readOnly ? readOnlyHint : undefined}
      onClick={e => { e.stopPropagation(); if (readOnly) return; setOpen(v => !v); }}>{label}</DateTrigger>
    {open && !readOnly && <CalendarPicker isOpen={open} startDate={s || d} endDate={d || s} anchorRef={anchor}
      onRangeSelect={(a, b) => { onSave(a || null, b || null); }} onClose={() => setOpen(false)} />}
  </>);
};

// ─── styled ───
const Backdrop = styled.div`
  /* 패널과 같은 기준선(--pq-panel-top, DetailDrawer.Backdrop 과 같은 계약). 2026-10-17 — 여태 --chrome-top 이라 폰에서 0 이어서
     어두운 막이 PlanQ 앱 머리줄을 덮고 그 위 메뉴·대화 버튼 누름을 가로챘다. */
  /* 왼쪽은 고정 메뉴 폭만큼 비운다(--pq-nav-w — DetailDrawer.Backdrop 과 같은 계약, 2026-11-04 메뉴 첫 탭 먹힘). */
  position:fixed;top:var(--pq-panel-top, 0px);left:var(--pq-nav-w, 0px);right:0;bottom:0;background:rgba(15, 23, 42, 0.08);
  z-index:125;
  animation:pqFadeIn 0.22s ease-out;
  @keyframes pqFadeIn{from{opacity:0;}to{opacity:1;}}
  @media (prefers-reduced-motion: reduce){animation:none;}
`;
// 모바일 키보드 대응(#79): 높이를 --vvh 바운드 → 키보드 up 시 드로어가 줄고 하단 액션바/댓글
//   입력이 항상 키보드 위. (bottom:0 은 레이아웃 뷰포트라 키보드 뒤로 감.)
// ★ --vv-top: 키보드가 보이는 영역을 아래로 민 양(main.tsx). DetailDrawer.Panel 과 같은 계약 — 안 더하면 패널이
//   위로 밀리고 --vvh 로 줄인 바닥이 키보드 위에 떠 빈 띠가 된다(2026-10-12 아이패드 수정요청 입력 신고). 평소 0.
const Drawer = styled.aside<{ $w: number }>`
  position:fixed;top:calc(var(--chrome-top, 0px) + var(--vv-top, 0px));right:0;
  height:calc(var(--vvh, 100dvh) - var(--chrome-top, 0px));
  width:min(${p => p.$w}px, calc(100vw - 56px));
  background:#FFF;border-left:1px solid #E2E8F0;
  box-shadow:-16px 0 40px rgba(15,23,42,0.14);display:flex;flex-direction:column;overflow:hidden;z-index:130;
  animation:pqSlideIn 0.28s cubic-bezier(0.22,1,0.36,1);
  @keyframes pqSlideIn{from{transform:translateX(100%);}to{transform:translateX(0);}}
  @media (prefers-reduced-motion: reduce){animation:none;}
  /* RightDock FAB(120) 위로 z-index 130. 모바일 고정 헤더(99) 밑에서 시작 + safe-area 보정 → 닫기 버튼 안 가림(#171/172). */
  /* 헤더와 같은 단일 원천(--pq-mobile-chrome). 따로 계산하면 노치 높이만큼 어긋난다(index.css 주석). */
  /* ★ --pq-panel-top: 폰·태블릿 미러 모드 모두 앱 머리줄 아래(2026-10-17 — 10-05 «폰은 덮는 전면» 되돌림). */
  @media (max-width: 1024px){ top:calc(var(--pq-panel-top, 56px) + var(--vv-top, 0px)); height:calc(var(--vvh, 100dvh) - var(--pq-panel-top, 56px)); }
  /* ≤640 폰 — 풀스크린(여태 min(w,100vw-56)이라 56px 조각으로 뒤 화면이 비쳤다). 좌측 border·그림자 제거. */
  @media (max-width: 640px){ width:100vw; border-left:none; box-shadow:none; }
  /* #290 — 팝아웃 창(440px)엔 메인 모바일 고정 헤더(56px)가 없다. 위 ≤1024 분기가 그 헤더 자리를
     비워두는 바람에 팝아웃에선 **아무것도 없는 56px 띠** 아래로 뒤 리스트가 비쳤다.
     폭으로 분기하면 진짜 폰과 구별되지 않으므로 body[data-popout] 로만 되돌린다(미디어쿼리 뒤 = 우선). */
  body[data-popout='1'] &{
    top:calc(var(--pq-safe-top, 0px) + var(--vv-top, 0px));
    height:calc(var(--vvh, 100dvh) - var(--pq-safe-top, 0px));
  }
`;
const ResizeHandle = styled.div`
  position:absolute;top:0;left:-4px;width:8px;height:100%;cursor:col-resize;z-index:45;
  &:hover{background:rgba(20,184,166,0.25);}&:active{background:rgba(20,184,166,0.45);}
  @media (max-width: 1024px) { display: none; }
`;
const ActionErrorBar = styled.div`display:flex;align-items:flex-start;gap:8px;padding:10px 20px;background:#FEF2F2;border-bottom:1px solid #FECACA;color:#991B1B;font-size:0.78125rem;line-height:1.5;flex-shrink:0;`;
const ActionErrorClose = styled.button`margin-left:auto;background:transparent;border:none;color:#991B1B;font-size:1rem;line-height:1;cursor:pointer;padding:0 2px;&:hover{color:#7F1D1D;}`;
// 밴드1 — 높이 하한 60(폰 56). 제목은 자르지 않으므로(CLAUDE.md 상세 두 밴드) 길면 줄이 늘고 밴드가 자란다.
const DrawerHeader = styled.div`
  min-height:60px;padding:8px 16px 8px 8px;border-bottom:1px solid #E2E8F0;display:flex;align-items:center;gap:6px;
  flex-shrink:0;position:sticky;top:0;background:#FFFFFF;z-index:1;
  @media (max-width: 640px){ min-height:56px; padding:6px 8px 6px 4px; gap:2px; }
`;
const HeaderTitleSlot = styled.div`flex:1;min-width:0;display:flex;align-items:center;`;
// WORK_FLOW §6-B — 이월 연속성 배너 (차분한 slate, 비강조)
const CarriedBanner = styled.div`display:flex;align-items:center;gap:8px;margin:12px 20px 0;padding:8px 12px;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:10px;font-size:0.75rem;font-weight:600;color:#475569;line-height:1.4;`;
const CarriedTag = styled.span`flex-shrink:0;padding:1px 8px;font-size:0.625rem;font-weight:700;color:#FFFFFF;background:#64748B;border-radius:10px;letter-spacing:-0.2px;`;
// #90 — 원본 출처 링크 (대화/메일/노트). route 있으면 button(클릭→이동), 없으면 div(라벨만).
const SourceRefLink = styled.div<{ $clickable?: boolean }>`
  display:flex;align-items:center;gap:7px;margin:12px 20px 0;padding:7px 11px;width:calc(100% - 40px);
  background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;
  font-size:0.75rem;font-weight:600;color:#475569;line-height:1.3;text-align:left;
  ${(p) => p.$clickable ? `cursor:pointer;&:hover{background:#EEF2F7;border-color:#CBD5E1;color:#334155;}` : ''}
  & > svg{flex-shrink:0;color:#94A3B8;}
  & > span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
`;
const BackBtn = styled.button`
  /* 모양은 공용 뒤로 버튼(backButtonLook) — 다른 상세와 같은 ‹ (2026-10-19). */
  ${backButtonLook}
  display:inline-flex;
  /* 이 머리줄은 좌우 여백이 좁아(4px) 공용 -8px 를 그대로 두면 화면 밖으로 밀린다 — 다른 상세와 같은 x(6)에 맞춘다. */
  margin-left:2px;
`;
const CloseBtn = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  /* 폰은 ✕ 를 그리지 않는다 — 왼쪽 뒤로(‹)가 같은 일을 하고, 제목 자리를 돌려준다(다른 폰 상세와 같은 모양). */
  @media (max-width: 640px) { display: none !important; }
width:28px;height:28px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:transparent;border:none;border-radius:6px;color:#64748B;cursor:pointer;outline:none;&:hover{background:#F1F5F9;color:#0F172A;}&:focus{outline:none;}&:focus-visible{outline:2px solid #14B8A6;outline-offset:-2px;}`;
const ShareIconBtn = styled.button`width:28px;height:28px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:transparent;border:none;border-radius:6px;color:#0F766E;cursor:pointer;outline:none;transition:background 0.15s;&:hover{background:#F0FDFA;color:#134E4A;}&:focus-visible{outline:2px solid #14B8A6;outline-offset:-2px;}@media (max-width: 640px){width:40px;height:40px;}`;
const DuplicateIconBtn = styled.button`width:28px;height:28px;flex-shrink:0;display:flex;align-items:center;justify-content:center;background:transparent;border:none;border-radius:6px;color:#64748B;cursor:pointer;outline:none;transition:background 0.15s;&:hover:not(:disabled){background:#F1F5F9;color:#0F172A;}&:focus-visible{outline:2px solid #14B8A6;outline-offset:-2px;}&:disabled{opacity:0.5;cursor:not-allowed;}@media (max-width: 640px){width:40px;height:40px;}`;
const SaveStatusPill = styled.span<{ $status: 'idle'|'saving'|'saved'|'error' }>`
  display:${p => p.$status === 'idle' ? 'none' : 'inline-flex'};align-items:center;gap:4px;flex-shrink:0;white-space:nowrap;padding:3px 10px;border-radius:999px;font-size:0.6875rem;font-weight:600;
  /* 쉬는 동안엔 자리를 차지하지 않는다 — 머리줄에 제목이 들어오면서 투명한 알약이 제목 폭을 먹었다. */
  ${p => p.$status === 'saving' ? 'background:#F0FDFA;color:#0F766E;' : ''}
  ${p => p.$status === 'saved' ? 'background:#D1FAE5;color:#065F46;' : ''}
  ${p => p.$status === 'error' ? 'background:#FEE2E2;color:#991B1B;' : ''}
`;
const PillSpinner = styled.span`
  width:10px;height:10px;border:1.5px solid #14B8A6;border-top-color:transparent;border-radius:50%;
  animation:pqspin 0.7s linear infinite;
  @keyframes pqspin{to{transform:rotate(360deg);}}
`;
// ★ overscroll-behavior: contain (2026-10-16 Irene «위아래 스크롤이 멈춰. 업무명 없어지고 위에 태그 안보이고») —
//   DetailDrawer.Body 에는 있었는데 업무 상세만 빠져 있었다. 본문 끝에서 그 힘이 뒤 화면(MainLayout PageScroll)으로
//   넘어가면, 이 패널(position:fixed)이 그 스크롤 상자 **안**에 그려져 있어 아이폰에서 패널째 위로 끌려 올라가
//   제목·칩이 화면 밖으로 나가고 손가락은 뒤 상자를 굴려 패널은 «멈춘» 것처럼 보였다.
const Scroll = styled.div`flex:1;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;min-width:0;&>*{min-width:0;max-width:100%;}&::-webkit-scrollbar{width:6px;}&::-webkit-scrollbar-thumb{background:#E2E8F0;border-radius:3px;}`;
// #290 — 팝아웃(440px)에서만 여백을 조인다. 터치 타겟(MetaValueRow 28px)·헤더 60px 는 안 건드린다.
const Section = styled.div`border-bottom:1px solid #F1F5F9;padding:12px 14px;
  body[data-popout='1'] &{padding:10px 12px;}
  &:empty{display:none;}`;
const SectionTitle = styled.h4`font-size:0.75rem;font-weight:700;color:#0F172A;margin:0 0 8px;display:flex;align-items:center;gap:8px;
  body[data-popout='1'] &{margin-bottom:6px;}`;
const ReadOnlyHint = styled.span`font-size:0.6875rem;font-weight:500;color:#94A3B8;background:#F1F5F9;border-radius:10px;padding:2px 8px;`;
// 결과물 회차 칩 — 제목 옆에 지금까지 남긴 회차를 붙인다(이력을 펼치지 않아도 보이게).
const BodyVerChip = styled.span`
  font-size:0.6875rem;font-weight:700;color:#0F766E;background:#CCFBF1;
  border-radius:10px;padding:2px 8px;
`;
// 쓰기 상태 한 줄 — 무엇이 저장되고 어디로 남는지.
const BodyModeLine = styled.div`
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  margin:2px 0 6px;font-size:0.75rem;line-height:1.5;color:#64748B;
`;
/* 이 결과를 한 회차로 남기고 입력란을 비우는 버튼. 안내 문장과 같은 줄에 두어
   "지금 쓰는 것"과 "남기는 것"의 관계가 한눈에 보이게 한다. */
const NewVerBtn = styled.button`
  flex-shrink:0;
  padding:5px 10px;border:1px solid #99F6E4;border-radius:999px;background:#F0FDFA;
  font-size:0.75rem;font-weight:700;color:#0F766E;cursor:pointer;
  &:hover:not(:disabled){background:#CCFBF1;}
  &:disabled{opacity:0.5;cursor:default;}
  /* 터치 타겟 — 토큰(36/40/44) 안에서. 32 는 규격 밖이고 손가락에도 작다. */
  @media (hover: none), (max-width: 640px){ min-height:36px; }
`;
// 읽기 상태 띠 — 왜 잠겼는지와, 다시 쓰는 문을 같은 줄에 둔다.
const BodyLockBar = styled.div`
  display:flex;align-items:center;gap:10px;flex-wrap:wrap;
  margin:2px 0 8px;padding:8px 12px;
  background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;
`;
const BodyLockText = styled.span`
  flex:1 1 220px;min-width:0;font-size:0.78125rem;line-height:1.5;color:#475569;
`;
const KbErrText = styled.span`
  margin-left: 8px; font-size: 0.75rem; color: #B91C1C;
`;
const KbSaveBtn = styled.button`
  all:unset;cursor:pointer;margin-left:auto;
  font-size:0.6875rem;font-weight:600;color:#0F766E;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;padding:2px 10px;
  &:hover{background:#CCFBF1;}
  &:disabled{cursor:default;color:#94A3B8;background:#F8FAFC;border-color:#E2E8F0;}
`;
const Title = styled.h3`flex:1;min-width:0;font-size:1rem;font-weight:700;color:#0F172A;margin:0;line-height:1.35;letter-spacing:-0.2px;cursor:pointer;border-radius:6px;padding:4px 6px;transition:background 0.12s;display:flex;align-items:center;gap:6px;word-break:keep-all;overflow-wrap:anywhere;&:hover{background:#F1F5F9;}&:hover > span:last-child{opacity:1;}&:focus{outline:none;}&:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
  body[data-popout='1'] &{font-size:0.9375rem;}`;
const TitleText = styled.span`flex:1;min-width:0;`;
const TitleEditIcon = styled.span`display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:6px;color:#94A3B8;opacity:0;transition:opacity 0.15s, background 0.12s;flex-shrink:0;`;
const RecurBadge = styled.span`
  display:inline-flex;align-items:center;gap:4px;
  padding:2px 8px;border-radius:10px;
  font-size:0.6875rem;font-weight:600;color:#0F766E;background:#CCFBF1;
  max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
`;
const TitleInput = styled.input`flex:1;min-width:0;font-size:1rem;font-weight:700;color:#0F172A;line-height:1.35;width:100%;padding:4px 8px;border:1px solid #14B8A6;border-radius:6px;background:#FFF;font-family:inherit;&:focus{outline:none;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}`;
const Meta = styled.div`display:flex;align-items:center;gap:6px;font-size:0.6875rem;color:#64748B;flex-wrap:wrap;`;
const MetaDate = styled.span`font-size:0.6875rem;color:#94A3B8;white-space:nowrap;flex-shrink:0;`;
const MetaByName = styled.span`color:#475569;font-weight:600;`;
// #247 — 이 행도 Section 밖(Scroll 직속)이라 좌우 padding 0 이면 버튼이 드로어 **우측 테두리에
//   딱 붙는다**. Section 과 같은 14px 인셋을 직접 준다 (보류 버튼과 같은 계열의 "틀어짐").
const RevertRow = styled.div`display:flex;justify-content:flex-end;padding:4px 14px 2px;`;
// #206 — 보류/외부컨펌 배너. 색은 STATUS_COLOR(on_hold orange / external_review sky) 와 같은 계열.
const HoldBanner = styled.div<{ $kind: 'hold' | 'external' }>`
  display:flex;flex-direction:column;align-items:stretch;gap:8px;
  padding:10px 12px;border-radius:10px;margin:6px 0 10px;
  background:${p => (p.$kind === 'hold' ? '#FFEDD5' : '#E0F2FE')};
  border:1px solid ${p => (p.$kind === 'hold' ? '#FDBA74' : '#7DD3FC')};
  color:${p => (p.$kind === 'hold' ? '#9A3412' : '#075985')};
`;
const HoldBannerHead = styled.div`display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;width:100%;`;
const HoldBannerTitle = styled.div`display:inline-flex;align-items:center;gap:6px;font-size:0.8125rem;font-weight:700;line-height:1.4;min-width:0;`;
const HoldReasonInput = styled.input`
  width:100%;box-sizing:border-box;padding:7px 30px 7px 10px;border-radius:8px;font-size:0.8125rem;
  border:1px solid rgba(0,0,0,0.12);background:rgba(255,255,255,0.75);color:inherit;
  &::placeholder{color:currentColor;opacity:0.55;}
  &:focus{outline:2px solid rgba(0,0,0,0.25);outline-offset:1px;background:#FFF;}
`;
const HoldReasonText = styled.div`font-size:0.8125rem;line-height:1.5;word-break:break-word;opacity:0.9;`;
const HoldActionRow = styled.div`display:flex;gap:8px;flex-wrap:wrap;padding:2px 0 6px;`;
const StatusBadgeWrap = styled.span`position:relative;display:inline-flex;align-items:center;gap:4px;`;
const StatusBadge = styled.span<{ $bg: string; $fg: string }>`display:inline-flex;align-items:center;gap:2px;padding:3px 10px;font-size:0.6875rem;font-weight:700;background:${p => p.$bg};color:${p => p.$fg};border:none;border-radius:10px;cursor:pointer;user-select:none;&:hover{filter:brightness(0.95);}`;
const RoundBadge = styled.span`display:inline-flex;align-items:center;padding:2px 6px;font-size:0.625rem;font-weight:800;color:#92400E;background:#FEF3C7;border-radius:6px;letter-spacing:0.3px;`;
const SeenNote = styled.span`font-size:0.75rem;color:#64748B;white-space:nowrap;`;
const SeenList = styled.div`display:flex;flex-direction:column;gap:2px;margin-top:4px;font-size:0.75rem;line-height:1.4;color:#64748B;`;
// N+93 (#10) — 되돌리기 버튼
const RevertBtn = styled.button`
  display:inline-flex; align-items:center; gap:4px; padding:3px 9px;
  font-size:0.6875rem; font-weight:600; color:#64748B;
  background:#FFFFFF; border:1px solid #E2E8F0; border-radius:8px; cursor:pointer;
  transition:all 0.15s;
  &:hover:not(:disabled){ border-color:#CBD5E1; color:#0F172A; background:#F8FAFC; }
  &:disabled{ opacity:0.5; cursor:default; }
`;
const StatusDropdown = styled.div`
  /* 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합 */
  background:#FFF;border:1px solid #E2E8F0;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.12);padding:4px;min-width:140px;`;
const StatusOption = styled.button<{ $bg: string; $fg: string; $active?: boolean }>`
  display:block;width:100%;padding:5px 10px;font-size:0.6875rem;font-weight:600;text-align:left;border:none;border-radius:6px;cursor:pointer;
  background:${p => p.$active ? p.$bg : 'transparent'};color:${p => p.$fg};&:hover{background:${p => p.$bg};}
`;
const ProjTag = styled.span`padding:1px 5px;background:#F1F5F9;color:#64748B;font-size:0.5625rem;font-weight:600;border-radius:4px;`;
const DrawerNameChip = styled.span<{ $type: 'from' | 'to' | 'observer' | 'mine' }>`
  display:inline-flex;align-items:center;padding:2px 8px;font-size:0.6875rem;font-weight:600;
  border-radius:10px;white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis;
  ${p => p.$type === 'from' ? 'color:#BE123C;background:#FFE4E6;'
    : p.$type === 'to' ? 'color:#0F766E;background:#CCFBF1;'
    : p.$type === 'mine' ? 'color:#0F766E;background:#F0FDFA;'
    : 'color:#64748B;background:#F1F5F9;'}
`;
// 추가 폼 (QTaskPage 의 AddOptRow / AddOptField / AddOptLabel) 과 동일한 패턴.
// flex + wrap + 자연 폭. 라벨 위 + 값 아래 (vertical cell).
// #290 — 팝아웃 접힘 토글. Reviewers/History 의 ColHeader 와 같은 생김새를 쓴다(새 패턴 안 만듦).
const META_OPEN_KEY = 'pq:popout-meta-open';
// 2026-11-14 — 접힘을 알아보게: 테두리·연한 배경의 누르는 줄 + 오른쪽 «펼치기/접기». 색은 기존 청록 계열 그대로.
const MetaToggle = styled.button<{ $open: boolean }>`
  display:flex;align-items:center;gap:8px;width:100%;min-height:36px;margin-top:10px;padding:6px 10px;
  background:${p => p.$open ? '#FFFFFF' : '#F8FAFC'};border:1px solid #E2E8F0;border-radius:8px;
  font-size:0.75rem;color:#64748B;cursor:pointer;text-align:left;font-family:inherit;
  &:hover{border-color:#14B8A6;background:#F0FDFA;}
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:1px;}
  /* 폰은 줄 전체가 누르는 곳 — 터치 44px(Fable 검증 2026-11-28 S4) */
  @media (max-width: 640px) { min-height: 44px; }
`;
const MetaToggleTitle = styled.span`flex-shrink:0;font-weight:700;color:#334155;`;
const MetaToggleSummary = styled.span`flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#64748B;`;
const MetaToggleAction = styled.span`flex-shrink:0;margin-left:auto;font-weight:600;color:#0F766E;`;
const MetaGrid = styled.div<{ $hidden?: boolean; $settings?: boolean }>`
  /* 속성 줄 격자 (2026-10-12) — 칸마다 «위 라벨 + 36px 상자» 이던 것을 «왼쪽 라벨 · 오른쪽 값» 줄로.
     넓으면 2열(서랍 480 → 칸 ≈218px), 좁으면(폰·팝아웃 좁은 창) 1열. */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr));
  gap: 2px 16px;
  margin-top: 12px; padding-top: 10px;
  border-top: 1px solid #F1F5F9;
  ${p => p.$settings ? 'margin-top:8px;padding-top:8px;border-top-style:dashed;' : ''}
  /* ★ display 뒤에 와야 이긴다 — 앞에 두면 위 display 가 덮어써 접힘이 안 먹는다. */
  ${p => p.$hidden ? 'display:none;' : ''}
  /* #290 — 좁은 창에서 항목 간격이 헐렁하게 보인다. 팝아웃에서만 조인다. */
  body[data-popout='1'] &{ margin-top:8px; padding-top:8px; }
`;
const SecNote = styled.div`margin-top: 4px; font-size: 0.6875rem; color: #B45309; line-height: 1.45;`;
const MetaCell = styled.div<{ $full?: boolean }>`
  ${p => p.$full ? 'grid-column: 1 / -1;' : ''}
  min-width: 0; min-height: 32px;
  display: grid; grid-template-columns: 72px minmax(0, 1fr); column-gap: 8px; align-items: start;
  /* 첫 자식(라벨) 뒤의 것은 모두 값 칸 — 담당자 소속 줄처럼 값 아래 덧붙는 것도 같은 칸에 쌓인다. */
  > :not(:first-child) { grid-column: 2; }
`;
const MetaLabel = styled.label`
  display: flex; align-items: center; gap: 4px; min-width: 0;
  min-height: 32px; font-size: 0.75rem; color: #64748B; font-weight: 500;
  /* 2026-12-16 — 라벨 폭 72px · 낱말 경계에서 두 줄 허용(«함께 하는 / 사람» 이 «함께 하는 사» 로 잘렸다) */
  white-space: normal; line-height: 1.3; overflow: visible; word-break: keep-all;
`;
// 공개 범위 칩 — 값 칸을 꽉 채우지 않고 글자만큼(옆 셀렉트 값과 같은 줄 가운데).
const MetaVisChip = styled(VisibilityChip)`justify-self: start; align-self: center;`;
const MetaInfoBtn = styled.button`
  flex-shrink: 0; width: 16px; height: 16px; padding: 0; border-radius: 50%;
  border: 1px solid #CBD5E1; background: #FFF; color: #94A3B8;
  font-size: 0.625rem; font-weight: 700; font-style: italic; line-height: 1; font-family: Georgia, serif;
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
  &:hover, &[aria-expanded='true'] { border-color: #14B8A6; color: #0F766E; }
  /* 손가락으로 누를 자리 — 보이는 원은 16px 그대로, 누르는 영역만 넓힌다 */
  position: relative;
  &::after { content: ''; position: absolute; inset: -12px; }
`;
// 마일스톤(주요 업무) 토글 — 다이아몬드 + 라벨. 일정 타임라인 ◆ 와 시각 연동.
const MilestoneToggle = styled.button<{ $on: boolean }>`
  display: inline-flex; align-items: center; gap: 7px; min-height: 28px; align-self: center; justify-self: start;
  padding: 4px 11px 4px 9px; border-radius: 999px; cursor: pointer; font-family: inherit;
  border: 1px solid ${(p) => (p.$on ? '#F59E0B' : '#E2E8F0')};
  background: ${(p) => (p.$on ? '#FFFBEB' : '#fff')};
  &:disabled { cursor: default; opacity: .6; }
  &:not(:disabled):hover { border-color: ${(p) => (p.$on ? '#F59E0B' : '#CBD5E1')}; }
`;
const MsDiamond = styled.span<{ $on: boolean }>`
  width: 11px; height: 11px; transform: rotate(45deg); border-radius: 2px; flex-shrink: 0;
  border: 2px solid ${(p) => (p.$on ? '#F59E0B' : '#CBD5E1')};
  background: ${(p) => (p.$on ? '#F59E0B' : 'transparent')};
`;
const MsToggleLbl = styled.span<{ $on?: boolean }>`font-size: 0.75rem; font-weight: 700; color: ${(p) => (p.$on ? '#92400E' : '#94A3B8')};`;
// 모든 셀 값 영역 height 통일 (28px) — progress range(8px) 와 hour input(28px) 시각 정렬 일치
const MetaValueRow = styled.div`display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 32px;`;
// 시간 자동 누적 상시 안내 — MetaGrid 아래. caption 톤, 1줄.
const TimeAutoHint = styled.div`
  display: flex; align-items: center; gap: 6px;
  margin-top: 8px; padding: 6px 10px;
  background: #F8FAFC; border: 1px solid #F1F5F9; border-radius: 6px;
  font-size: 0.6875rem; color: #64748B; line-height: 1.4;
`;
const TimeAutoHintIcon = styled.svg`width: 12px; height: 12px; flex-shrink: 0; color: #94A3B8;`;
// 100% 도달 + reviewer 있을 때 동적 안내 — Primary 톤 (강조이지만 경고 아님)
const ReviewReminderHint = styled.div`
  display: flex; align-items: flex-start; gap: 6px;
  margin-top: 6px; padding: 8px 10px;
  background: #F0FDFA; border: 1px solid #5EEAD4; border-radius: 6px;
  font-size: 0.75rem; color: #0F766E; font-weight: 500; line-height: 1.4;
`;
const ReviewReminderIcon = styled.svg`width: 14px; height: 14px; flex-shrink: 0; color: #14B8A6; margin-top: 1px;`;
const MetaRecurRow = styled.div<{ $disabled?: boolean }>`
  /* 2026-10-12 — 테두리 상자를 걷고 «설정» 묶음(공개 범위·보안등급) 아래 한 줄로. */
  display: flex; flex-direction: column; gap: 6px;
  padding: 4px 0;
  margin-top: 2px;
  opacity: ${p => p.$disabled ? 0.7 : 1};
`;
const MetaRecurToggle = styled.label`
  display: inline-flex; align-items: center; gap: 8px;
  font-size: 0.8125rem; color: #0F172A; cursor: pointer;
  input { cursor: pointer; }
  input:disabled { cursor: not-allowed; }
`;
const MetaRecurHint = styled.span`font-size: 0.75rem; color: #94A3B8; margin-left: 6px;`;
const MetaRecurOptions = styled.div`
  display: flex; gap: 8px; flex-wrap: wrap; align-items: center;
  padding-top: 4px; border-top: 1px dashed #E2E8F0;
`;
const MetaNumInput = styled.input.attrs({ type: 'number', step: '0.5', min: '0' })<{ $ai?: boolean }>`
  width: 64px; min-width: 0;
  height: 28px; padding: 3px 8px;
  font-size: 0.8125rem;
  color: ${p => p.$ai ? '#94A3B8' : '#0F172A'};
  font-style: ${p => p.$ai ? 'italic' : 'normal'};
  border: 1px solid #E2E8F0; border-radius: 6px;
  font-family: inherit;
  &:focus {
    outline: none; border-color: #14B8A6;
    color: #0F172A; font-style: normal;  /* 편집 진입 시 즉시 검정 톤 — "확정" 시그널 */
  }
  &:disabled {
    color: #94A3B8; background: #F1F5F9;
    border: 1px dashed #E2E8F0; cursor: not-allowed; font-weight: 500; font-style: normal;
  }
  &:disabled::-webkit-outer-spin-button, &:disabled::-webkit-inner-spin-button { display: none; }
`;
const MetaUnit = styled.span`font-size: 0.6875rem; color: #94A3B8; flex-shrink: 0;`;
// 진행 중 dot — 작업 중 (status=in_progress) 일 때 actual_hours 옆 라이브 표시 (Apple Watch 스톱워치 패턴)
const InProgressDot = styled.span`
  display: inline-flex; align-items: center; gap: 4px;
  font-size: 0.625rem; font-weight: 600; color: #DC2626; flex-shrink: 0;
  > span {
    width: 6px; height: 6px; border-radius: 50%;
    background: #DC2626;
    animation: pulse 1.4s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(0.8); }
  }
`;
const AiBtn = styled.button`
  height: 28px; padding: 0 10px;
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  background: linear-gradient(135deg, #14B8A6 0%, #2DD4BF 100%);
  color: #FFFFFF;
  border: none; border-radius: 6px;
  cursor: pointer;
  flex-shrink: 0;
  font-size: 0.6875rem; font-weight: 600;
  transition: transform 0.15s, box-shadow 0.15s, opacity 0.15s;
  box-shadow: 0 2px 6px rgba(20,184,166,0.28);
  &:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 10px rgba(20,184,166,0.4); }
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const MetaProgressPct = styled.span`font-size:0.6875rem;color:#475569;font-weight:600;min-width:32px;text-align:right;flex-shrink:0;white-space:nowrap;`;
const MetaRangeInput = styled.input`
  flex:1 1 0;min-width:0;appearance:none;-webkit-appearance:none;height:8px;border-radius:4px;
  background:linear-gradient(to right,#14B8A6 0%,#14B8A6 var(--pq-fill,0%),#F1F5F9 var(--pq-fill,0%),#F1F5F9 100%);
  outline:none;cursor:pointer;margin:0;padding:0;
  &::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;border-radius:50%;background:#FFF;border:2px solid #14B8A6;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.1);}
  &::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:#FFF;border:2px solid #14B8A6;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,0.1);}
  &::-moz-range-track{background:transparent;}
  &:disabled{
    cursor:not-allowed;opacity:0.5;
    background:linear-gradient(to right,#94A3B8 0%,#94A3B8 var(--pq-fill,0%),#E2E8F0 var(--pq-fill,0%),#E2E8F0 100%);
  }
  &:disabled::-webkit-slider-thumb{border-color:#94A3B8;cursor:not-allowed;}
  &:disabled::-moz-range-thumb{border-color:#94A3B8;cursor:not-allowed;}
`;
// 기간 — 옆 칸(프로젝트·태그·중요도·담당자 = PlanQSelect sm)과 **같은 상자**로 그린다(2026-10-06 Irene:
//   "기간만 왜 입력란 디자인 표시가 제대로 안돼?"). 여태 테두리·배경 없는 25px 글자 버튼이라 비어 있으면
//   옅은 «-» 하나만 떠서 입력란으로 안 보였다. 값은 PlanQSelect sm 과 같다: 높이 36 · 테두리 #E2E8F0 · 둥글기 8 ·
//   글자 13px(0.8125rem) · 좌우 12 · 빈 값은 neutral400 안내 문구 · hover #CBD5E1 · 포커스 민트.
const DateTrigger = styled.button<{ $empty?: boolean }>`
  width:100%;min-height:32px;padding:0 6px;
  font-size:0.8125rem;font-weight:400;font-family:inherit;text-align:left;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis;
  background:transparent;border:1px solid transparent;border-radius:8px;cursor:pointer;
  color:${p => p.$empty ? '#94A3B8' : '#0F172A'};
  transition:border-color 0.15s;
  &:hover:not(:disabled){border-color:#CBD5E1;}
  &:focus-visible{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px #CCFBF1;}
  &:disabled{cursor:default;}
  /* 폰 16px 바닥값은 걷는다 — 이건 입력칸이 아니라 버튼이라 iOS 확대가 없고, 옆 셀렉트 값(13px)과 크기가 달라 튀었다(#406 과 같은 이유). */
`;
// 이중 박스 제거 — RichEditor(EditorShell)가 자체 border/radius 를 가지므로 wrap 은 박스를 두지 않는다.
// 결과물(body) 에디터와 동일하게 단일 박스로 보이게. (Irene — 업무설명 라운드박스 2개 회귀 fix)
const RecurDescHint = styled.div`
  margin: 0 0 8px; padding: 7px 10px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.71875rem; line-height: 1.5; color: #64748B;
`;
const DescEditorWrap = styled.div``;

// Actions
const ActionCard = styled.div`background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;& + &{margin-top:8px;}
  transition:opacity 0.18s ease-out;
  & > button{transition:background 0.15s, color 0.15s, border-color 0.15s;}
`;
const ActionCardTitle = styled.div`font-size:0.625rem;font-weight:700;color:#64748B;text-transform:uppercase;letter-spacing:0.3px;`;
// 사이클 N+19 — 옛 3개 styled 를 공용 ActionButton 으로 alias.
// 사용처 17곳 코드 변경 없이 디자인 시스템 통일 (sm 36px / Primary teal / Secondary gray / Danger red).
type _ABProps = Omit<React.ComponentProps<typeof ActionButton>, 'tone' | 'size'>;
const ActionPrimary: React.FC<_ABProps> = (p) => <ActionButton tone="primary" size="sm" {...p} />;
const ActionSecondary: React.FC<_ABProps> = (p) => <ActionButton tone="secondary" size="sm" {...p} />;
const ActionDanger: React.FC<_ABProps> = (p) => <ActionButton tone="danger" size="sm" {...p} />;
const ActionHint = styled.div`display:flex;flex-direction:column;gap:4px;`;
const ActionHintRow = styled.div`display:flex;align-items:center;gap:8px;font-size:0.75rem;color:#475569;flex-wrap:wrap;`;
const TextLink = styled.button`background:transparent;border:none;color:#0F766E;font-size:0.75rem;font-weight:600;cursor:pointer;padding:0;text-decoration:underline;&:disabled{color:#CBD5E1;cursor:not-allowed;}&:hover:not(:disabled){color:#134E4A;}`;
const MutedText = styled.span`font-size:0.6875rem;color:#94A3B8;`;
const ReviewProgressTrack = styled.div`height:6px;background:#E2E8F0;border-radius:999px;overflow:hidden;`;
const ReviewProgressFill = styled.div<{ $w: number }>`height:100%;background:linear-gradient(90deg,#14B8A6,#0D9488);width:${p => p.$w}%;transition:width 0.25s;`;
const ReviewProgressText = styled.div`font-size:0.6875rem;color:#475569;font-weight:600;`;
const RevisionForm = styled.div`display:flex;flex-direction:column;gap:6px;padding:8px;background:#FFF;border:1px solid #F43F5E;border-radius:8px;`;
const RevisionInput = styled.textarea`width:100%;min-height:60px;padding:6px 8px;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#0F172A;resize:vertical;font-family:inherit;&:focus{outline:none;border-color:#F43F5E;}`;
const SubmitNoteForm = styled(RevisionForm)`border-color:#E2E8F0;& textarea:focus{border-color:#14B8A6;}`;
const SubmitNoteLabel = styled.label`font-size:0.75rem;font-weight:600;color:#475569;`;
const RevisionRow = styled.div`display:flex;gap:6px;align-items:center;justify-content:flex-end;& > button:first-child{margin-right:auto;}`;

// Comments
/* 결과물 버전이 올라온 **시점** 한 줄 (2026-09-16).
   댓글과 섞이되 **다르게 보여야** 한다 — 이건 사람이 쓴 말이 아니라 일어난 일이다.
   그래서 배경 없이 옅은 선 한 줄로 둔다(댓글 카드보다 가볍게). */
const VersionEventRow = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 6px 2px; margin: 2px 0 6px;
  border-top: 1px dashed #E2E8F0;
  color: #64748B; font-size: 0.75rem; font-weight: 600;
  /* ★ 여기에 «> span { flex: 1 }» 을 두지 말 것 (2026-09-17, Irene: "앞에 길게 늘어진 아이콘은 뭐야?").
     이 줄의 자식은 **셋 다 span** 이다 — 점·본문·시각. 자손 선택자(0,1,1)가
     컴포넌트 자기 클래스(0,1,0)를 이겨서 **점에도 flex:1 이 먹었다.**
     그러면 width:6px 이 무시되고(flex-basis 0 + grow) 점이 **가로로 늘어난 막대**가 된다.
     flex-shrink:0 은 커지는 것을 막지 못한다. 늘어날 칸은 **그 칸에만** 지정한다.
     ★ 이 주석에 백틱을 쓰지 말 것 — styled 템플릿이 거기서 끊긴다
       (memory feedback_styled_comment_backtick · 오늘 두 번째다). */
`;

const VersionEventDot = styled.span`
  width: 6px; height: 6px; border-radius: 50%;
  flex: 0 0 auto;            /* 늘지도 줄지도 않는다 — 점은 점이다 */
  background: #14B8A6;
`;

/** 가운데 본문만 남는 자리를 차지한다(늘어나는 칸은 여기 하나). */
const VersionEventText = styled.span`
  flex: 1 1 auto; min-width: 0;
`;

const VersionEventTime = styled.span`
  flex: 0 0 auto;            /* 시각도 늘지 않는다 */
  color: #94A3B8; font-weight: 500;
`;

const CommentItem = styled.div<{ $flash?: boolean }>`
  position:relative;padding:8px 10px;background:#F8FAFC;border-radius:8px;
  box-shadow:${p => (p.$flash ? 'inset 0 0 0 2px #14B8A6' : 'none')};transition:box-shadow .2s;
  & + &{margin-top:6px;}
  &:hover .comment-more-btn{opacity:1;}
`;
const CommentHead = styled.div`
  position:relative;display:flex;gap:8px;align-items:baseline;font-size:0.6875rem;color:#64748B;margin-bottom:3px;
  & strong{color:#0F172A;font-weight:600;}
`;
// #270 — 긴 URL 이 드로어 폭을 넘어 레이아웃을 밀던 것. pre-wrap 만으로는 공백 없는 긴 문자열이 안 접힌다.
const RevisionRefBtn = styled.button`background:transparent;border:none;padding:0;color:#0F766E;font-size:inherit;font-weight:600;cursor:pointer;text-decoration:underline;&:hover{color:#134E4A;}`;
const CommentBody = styled.div`font-size:0.75rem;color:#1E293B;line-height:1.4;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;min-width:0;`;
const CommentMoreBtn = styled.button.attrs({ className: 'comment-more-btn' })`
  margin-left:auto;width:22px;height:22px;background:transparent;border:none;border-radius:4px;
  display:inline-flex;align-items:center;justify-content:center;color:#94A3B8;cursor:pointer;
  opacity:0;transition:opacity 0.15s,background 0.15s;
  &:hover{background:#FFFFFF;color:#0F172A;}
  &:focus-visible{opacity:1;outline:1px solid #14B8A6;}
`;
const CommentMenu = styled.div`
  position:absolute;right:0;top:18px;z-index:20;min-width:120px;padding:4px;
  background:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px;
  box-shadow:0 4px 12px rgba(0,0,0,0.06);
`;
const CommentMenuBtn = styled.button<{$danger?:boolean}>`
  width:100%;padding:6px 10px;text-align:left;font-size:0.75rem;font-weight:500;
  color:${p=>p.$danger?'#DC2626':'#334155'};background:transparent;border:none;border-radius:6px;cursor:pointer;
  &:hover{background:${p=>p.$danger?'#FEF2F2':'#F8FAFC'};}
`;
const CommentEditWrap = styled.div`display:flex;flex-direction:column;gap:6px;`;
const CommentEditArea = styled.textarea`
  width:100%;padding:6px 8px;font-size:0.75rem;color:#0F172A;line-height:1.5;
  border:1px solid #14B8A6;border-radius:6px;background:#fff;font-family:inherit;resize:vertical;
  &:focus{outline:none;box-shadow:0 0 0 3px rgba(20,184,166,0.15);}
`;
const CommentEditActions = styled.div`display:flex;justify-content:flex-end;gap:6px;`;
const CommentEditCancel = styled.button`
  height:26px;padding:0 10px;font-size:0.6875rem;font-weight:600;color:#475569;
  background:#fff;border:1px solid #E2E8F0;border-radius:6px;cursor:pointer;
  &:hover{background:#F8FAFC;}
`;
const CommentEditSave = styled.button`
  height:26px;padding:0 12px;font-size:0.6875rem;font-weight:700;color:#fff;
  background:#14B8A6;border:none;border-radius:6px;cursor:pointer;
  &:hover:not(:disabled){background:#0D9488;}
  &:disabled{background:#CBD5E1;cursor:not-allowed;}
`;
const CommentComposer = styled.div`display:flex;flex-direction:column;gap:6px;margin-top:8px;`;
const CmtComposerRow = styled.div`display:flex;justify-content:flex-end;gap:6px;align-items:center;`;
const CommentInput = styled.textarea`width:100%;padding:6px 10px;border:1px solid #E2E8F0;border-radius:8px;font-size:0.75rem;color:#0F172A;font-family:inherit;resize:vertical;min-height:40px;max-height:120px;&:focus{outline:none;border-color:#14B8A6;}&::placeholder{color:#94A3B8;}`;
const CommentSend = styled.button`padding:6px 14px;background:#14B8A6;color:#FFF;border:none;border-radius:8px;font-size:0.6875rem;font-weight:700;cursor:pointer;white-space:nowrap;&:disabled{background:#CBD5E1;cursor:not-allowed;}&:hover:not(:disabled){background:#0D9488;}`;
const CmtAttachBtn = styled.button<{ $active?: boolean }>`width:32px;height:28px;display:flex;align-items:center;justify-content:center;background:${p=>p.$active?'#F0FDFA':'transparent'};border:1px solid ${p=>p.$active?'#14B8A6':'#E2E8F0'};color:${p=>p.$active?'#0D9488':'#64748B'};border-radius:6px;cursor:pointer;&:hover{border-color:#14B8A6;background:#F0FDFA;color:#0D9488;}`;
const CmtPickerInline = styled.div`background:#FAFBFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px;margin-top:6px;`;
const CmtStagedRow = styled.div`display:flex;flex-wrap:wrap;gap:4px;`;
const CmtStaged = styled.span`display:inline-flex;align-items:center;gap:4px;padding:2px 6px 2px 8px;background:#F0FDFA;color:#0F766E;border:1px solid #99F6E4;border-radius:12px;font-size:0.6875rem;`;
const CmtStagedX = styled.button`width:16px;height:16px;display:flex;align-items:center;justify-content:center;background:transparent;border:none;color:#0F766E;cursor:pointer;font-size:0.875rem;line-height:1;&:hover{color:#DC2626;}`;
const CmtAtts = styled.div`margin-top:6px;`;

// Reviewers
const Collapsible = styled.div`padding:10px 20px;border-bottom:1px solid #F1F5F9;`;
const ColHeader = styled.button`display:flex;align-items:center;gap:8px;width:100%;padding:6px 0;background:transparent;border:none;font-size:0.75rem;font-weight:700;color:#64748B;cursor:pointer;text-align:left;&:hover{color:#0F172A;}`;
const ColArrow = styled.span<{ $open: boolean }>`display:inline-block;font-size:0.625rem;color:#94A3B8;transition:transform 0.15s;transform:rotate(${p => p.$open ? '90deg' : '0deg'});`;
const ColBody = styled.div`padding:8px 0 4px 0;`;
const PolicySeg = styled.div`display:inline-flex;justify-self:start;background:#F1F5F9;border-radius:6px;padding:2px;margin:4px 0 6px;`;
const PolicySegBtn = styled.button<{ $active: boolean }>`padding:3px 10px;font-size:0.6875rem;font-weight:600;border:none;border-radius:4px;cursor:pointer;background:${p => p.$active ? '#FFF' : 'transparent'};color:${p => p.$active ? '#0F766E' : '#64748B'};box-shadow:${p => p.$active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none'};&:disabled{cursor:not-allowed;opacity:0.5;}`;
// 확인 중 컨펌자 추가 경고 — 속성 줄 두 칸을 다 쓴다(한 칸 218px 에 문장이 안 들어간다).
const MetaWide = styled.div`grid-column:1 / -1;`;
// 참조자 본인 빠지기 — 관리 권한이 없어 칸이 잠겨 있을 때만(관리자는 칸에서 바로 뺀다)
const LeadTag = styled.span`margin-left:6px;padding:0 5px;border-radius:4px;background:#F0FDFA;color:#0F766E;font-size:0.625rem;font-weight:700;`;
const WatcherLeaveBtn = styled.button`justify-self:start;margin-top:4px;padding:0;border:none;background:none;font-size:0.6875rem;font-weight:600;color:#64748B;cursor:pointer;text-decoration:underline;&:hover{color:#0F766E;}&:disabled{cursor:not-allowed;opacity:0.5;}`;
const WarnDialog = styled.div`margin-top:8px;padding:10px;background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;display:flex;flex-direction:column;gap:6px;`;
const WarnTitle = styled.div`font-size:0.75rem;font-weight:700;color:#991B1B;`;
const WarnBody = styled.div`font-size:0.6875rem;color:#7F1D1D;line-height:1.5;`;
const WarnRow = styled.div`display:flex;gap:6px;justify-content:flex-end;`;

// 업무 삭제 (위험 영역)
// 하단 줄 — 공용 DrawerFooter(sticky). 스크롤 상자(Scroll) 맨 끝 자식이라 상자 바닥에 붙는다(폰은 고정 안 함 — 내용 끝).
const TaskFooter = styled(DrawerFooter)`margin-top:16px;`;
// N+63 — DangerConfirm / DangerTitle / DangerBody / DangerRow 제거 (ConfirmDialog modal 로 대체)

// History
const Timeline = styled.div`display:flex;flex-direction:column;gap:8px;padding-left:6px;border-left:2px solid #E2E8F0;margin-top:6px;`;
const TimelineItem = styled.div`display:flex;gap:8px;position:relative;padding-left:6px;padding-right:36px;@media (max-width:640px){padding-right:44px;}`;
const TimelineDot = styled.div<{ $event: string }>`position:absolute;left:-13px;top:4px;width:10px;height:10px;border-radius:50%;border:2px solid #FFF;${p => {
  const e = p.$event;
  if (e === 'approve' || e === 'completed') return 'background:#14B8A6;';
  if (e === 'revision') return 'background:#F43F5E;';
  if (e === 'review_submit') return 'background:#92400E;';
  if (e === 'ack') return 'background:#3730A3;';
  if (e === 'revert' || e === 'review_cancel') return 'background:#94A3B8;';
  if (e === 'reviewer_add' || e === 'reviewer_remove' || e === 'watcher_add' || e === 'watcher_remove' || e === 'collaborator_add' || e === 'collaborator_remove') return 'background:#1E40AF;';
  return 'background:#CBD5E1;';
}}`;
const TimelineBody = styled.div`flex:1;font-size:0.75rem;color:#334155;`;
const TimelineHead = styled.div`display:flex;flex-wrap:wrap;align-items:center;gap:4px;`;
const TimelineEvent = styled.span`color:#64748B;`;
const TimelineTarget = styled.span`color:#64748B;`;
const TimelineRound = styled.span`font-size:0.625rem;font-weight:700;color:#0F766E;background:#CCFBF1;padding:0 5px;border-radius:4px;margin-left:auto;`;
const TimelineTime = styled.div`margin-top:2px;font-size:0.625rem;color:#94A3B8;`;

// Daily
const DailyGrid = styled.div`display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:1px;background:#E2E8F0;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden;`;
const DailyHead = styled.div`display:contents;& > span{padding:6px 8px;background:#F8FAFC;font-size:0.625rem;font-weight:700;color:#94A3B8;text-align:center;}`;
const DailyRow = styled.div`display:contents;& > span{padding:6px 8px;background:#FFF;font-size:0.6875rem;color:#0F172A;text-align:center;font-variant-numeric:tabular-nums;}`;

const Empty = styled.div`padding:16px;text-align:center;color:#CBD5E1;font-size:0.6875rem;`;

// ─── Cue 섹션 ───
// 동일 Drawer 의 댓글·히스토리 시각 표기 (`createdAt?.slice(5, 16).replace('T', ' ')`)와 일관 유지.
// 일괄 useTimeFormat 도입은 Drawer 전체 시각 표시를 함께 리팩토링하는 별도 사이클에서 처리.
function formatCueTime(iso: string): string {
  if (!iso) return '';
  return iso.slice(5, 16).replace('T', ' ');
}
const CueHead = styled.div`display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;`;
const CueBadge = styled.span`display:inline-flex;align-items:center;gap:4px;padding:3px 10px;font-size:0.6875rem;font-weight:700;background:linear-gradient(135deg,#FFF1F2 0%,#FFE4E6 100%);color:#9F1239;border:1px solid #FECDD3;border-radius:999px;`;
const CueStar = styled.span`color:#F43F5E;font-size:0.6875rem;line-height:1;`;
const CueKindTag = styled.span`padding:2px 8px;font-size:0.625rem;font-weight:700;color:#0F766E;background:#F0FDFA;border:1px solid #CCFBF1;border-radius:6px;text-transform:uppercase;letter-spacing:0.3px;`;
const CueRerunBtn = styled.button`margin-left:auto;padding:4px 10px;font-size:0.6875rem;font-weight:600;color:#0F766E;background:#FFF;border:1px solid #CBD5E1;border-radius:6px;cursor:pointer;display:inline-flex;align-items:center;gap:3px;&:hover:not(:disabled){border-color:#0F766E;background:#F0FDFA;}&:disabled{color:#94A3B8;cursor:not-allowed;}`;
const CueEventLine = styled.div`display:flex;align-items:center;gap:6px;font-size:0.6875rem;color:#64748B;`;
const CueEventDot = styled.span<{ $action: string | null }>`
  width:6px;height:6px;border-radius:50%;flex-shrink:0;
  background:${p =>
    p.$action === 'cue.task_executed' ? '#10B981' :
    p.$action === 'cue.task_failed' || p.$action === 'cue.task_denied' || p.$action === 'cue.task_transition_blocked' ? '#EF4444' :
    p.$action === 'cue.task_skipped' || p.$action === 'cue.task_skipped_limit' ? '#F59E0B' :
    '#CBD5E1'};
`;
const CueEventTime = styled.span`color:#94A3B8;font-variant-numeric:tabular-nums;`;
const CueReasonLine = styled.div`margin-top:4px;padding-left:12px;font-size:0.6875rem;color:#475569;line-height:1.5;`;
const CueSourcesRow = styled.div`display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px;`;
const CueSourcesLabel = styled.span`font-size:0.625rem;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:0.3px;`;
const CueSourceChip = styled.span`display:inline-flex;align-items:center;padding:3px 8px;font-size:0.6875rem;font-weight:600;color:#0F766E;background:#F0FDFA;border:1px solid #CCFBF1;border-radius:6px;text-decoration:none;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  &[href]{cursor:pointer;}
  &[href]:hover{border-color:#14B8A6;background:#CCFBF1;}
`;
const CueErrorLine = styled.div`margin-top:8px;font-size:0.6875rem;color:#991B1B;background:#FEE2E2;border:1px solid #FECACA;border-radius:6px;padding:6px 10px;`;
