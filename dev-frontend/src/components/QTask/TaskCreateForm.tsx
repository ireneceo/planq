// TaskCreateForm — 업무 추가 폼의 **단일 원천**.
//
// Irene 2026-09-12: *"업무추가 팝업이 왜 새거야? 기존 업무추가 항목들하고 기능하고 다르고?"*
//   *"뭘 개발해도 새로운거 새로운 디자인. 기능형태 ui/ux 마음대로 생성하지마. 동기화도 다 되어야 해."*
//
// 같은 "업무 추가" 가 여는 자리마다 다르면 사용자는 그것을 고장으로 읽는다. 실제로 베낀 copy 들이
// 이미 갈라져 있었다 — QTaskPage 안에서조차 두 벌(표 아래 인라인 / 우측 드로어)이었고,
//   · 인라인에만 **태그**가 있었다 (드로어에서는 태그를 달 수 없었다)
//   · 드로어는 요청 탭에서도 **예측시간·AI 추천·반복**을 보여줬다 (PERMISSION_MATRIX §5.7 위반 —
//     estimated_hours 는 담당자만. 인라인 쪽에만 그 가드가 있었다)
//   · Q sale 상담 목록은 **제목+설명 2칸**짜리 별개 모달이라 프로젝트·담당자·마감이 아예 없었다
// 그래서 폼을 이 한 파일로 모으고, 부르는 쪽은 **껍데기(drawer/inline)와 맥락만** 넘긴다.
//
// 계약
//   · 값·검증·제출(업로드·첨부 link·태그·반복)은 전부 여기 있다. 부르는 쪽은 onCreated 로 결과만 받는다.
//   · 멤버·프로젝트·태그 사전은 **주면 그것을 쓰고 없으면 스스로 읽는다** — 이미 들고 있는 화면
//     (QTaskPage)은 중복 호출이 없고, 안 들고 있는 화면(Q sale)은 아무것도 준비할 필요가 없다.
//   · 임시저장(draftKind)이 있으면 제목·설명은 **저장본이 정본**이다. 쓰다 닫아도 남고,
//     비우는 것은 제출 성공·명시 취소뿐이다(입력 초안 계약, docs/DRAFT_PERSISTENCE_DESIGN.md).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { mediaPhone } from '../../theme/breakpoints';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { useIsClientHere } from '../../hooks/useWorkspaceCue';
import { fetchMembers } from '../../services/memberList';
import { applyTaskCreateFollowups } from './taskCreateFollowups';
import CreateDrawer from '../Common/CreateDrawer';
import CalendarPicker from '../Common/CalendarPicker';
import PlanQSelect from '../Common/PlanQSelect';
import TaskImportanceField from './TaskImportanceField';
import AssigneeOffHoursHint from './AssigneeOffHoursHint';
import { asPriorityLevel, type TaskPriorityLevel } from '../../utils/taskPriority';
import RichEditor from '../Common/RichEditor';
import AttachmentField from '../Common/AttachmentField';
import PartnerKindBadge from '../Common/PartnerKindBadge';
import TaskWatcherSelect from './TaskWatcherSelect';
import RecurrencePicker from '../Common/RecurrencePicker';
import HelpDot from '../Common/HelpDot';
import TagPicker from './TagPicker';
import TaskCreateOutputKinds from './TaskCreateOutputKinds';
import type { OutputKindLite } from './outputKindLabel';
import { useTaskTagDict } from './useTaskTagDict';
import type { TaskTagLite } from './TagChips';
import { isEnterAction } from '../../utils/imeKey';
import VisibilityChip from '../Common/VisibilityChip';
import VisibilityChangeModal from '../Common/VisibilityChangeModal';
import { useSecurityLevelLabel } from '../Common/SecurityLevelBadge';
import { SegmentedToggle, SegmentedBtn } from '../Common/segmentedToggle';
import { useDraftKey, useDraftText } from '../../hooks/useDraftText';
import DraftRestoredNote, { combineDrafts } from '../Common/DraftRestoredNote';
import { todayInTz } from '../../utils/timezones';
import type { DraftKind } from '../../hooks/draftKinds';
import { orderProjectsForMe } from '../../utils/projectOrder';
import { StarGlyph } from '../../components/Common/StarToggle';
import TaskReminderField from './TaskReminderField';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

export interface TaskFormMember { user_id: number; name: string }
export interface TaskFormProject { id: number; name: string; my_pinned_at?: string | null }

/** 바깥에서 채워 넣는 첫 값 (공유 타깃·음성 캡처 등). 바뀔 때마다 initialNonce 를 올린다. */
export interface TaskCreateInitial {
  title?: string;
  /** HTML — 평문이면 부르는 쪽에서 plainToHtml 로 바꿔 넘긴다(개행이 사라진다) */
  description?: string;
  assigneeId?: number | null;
  projectId?: number | null;
  startDate?: string;
  dueDate?: string;
  fileIds?: number[];
  /** Cue·음성 카드 [자세히 편집] (2026-11-18 Fable 설계) — 카드에서 고른 값을 폼 칸에 그대로 싣는다 */
  asRequest?: boolean;
  reviewerIds?: number[];
  /** 참조자 — 담당·나·컨펌자와 겹치면 저장 때 빠진다(watcherIds 계산) */
  watcherIds?: number[];
  /** 함께 하는 사람(2026-12-05) — 담당·컨펌자와 겹치면 빠진다 */
  collaboratorIds?: number[];
  /** 태그 이름 — 사전(tagDict)에 있는 것만 칸에 들어간다 */
  tagNames?: string[];
  estimatedHours?: number | null;
  /** 옛 호출 호환 — true 면 중요도 «긴급» */
  urgent?: boolean;
  /** 중요도(priority_level) — 업무 상세 «중요도» 칸과 같은 값 */
  priorityLevel?: TaskPriorityLevel | null;
}

export interface TaskCreatedTask { id: number; [k: string]: unknown }

export interface TaskCreateFormProps {
  businessId: number;
  /** 'drawer' = 우측 CreateDrawer(표준 생성 껍데기) · 'inline' = 목록 하단 새 행 */
  layout?: 'drawer' | 'inline';
  /** 'request' = 업무 **요청**(담당자 필수 · 예측시간·AI·반복 숨김 — PERMISSION_MATRIX §5.7) */
  mode?: 'task' | 'request';
  /** 폼 안에서 [내 업무 | 요청하기] 를 바꿀 수 있게 한다 — `mode` 는 첫 값이 된다.
   *  Irene 2026-10-20: *"업무추가할 때 요청하기로 바꾸는 거 쉽게 할 수 없을까? … 요청하기라고 해도 업무추가랑 같은 형국이잖아."*
   *  ★ 2026-11-18 (Irene «권고대로» · Fable docs/TASK_REQUEST_INTENT_DESIGN.md §4) — 요청은 **이 토글의 뜻**으로 정한다(`as_request`).
   *    «업무» 모드에서 남을 담당으로 넣으면 요청이 아닌 배정 업무(자동 컨펌·확인 단계 없음). 그래서 토글은 모든 폼에 보인다(기본 true). */
  allowModeSwitch?: boolean;
  /** 내 업무(오늘·이번 주·전체) — 담당자는 무조건 나 */
  assigneeFixedToMe?: boolean;
  /** 프로젝트가 이미 정해진 화면(Q project 업무 탭) — 프로젝트 칸을 숨기고 이 값으로 고정한다 */
  fixedProjectId?: number | null;
  /** 업무 그룹(워크스트림) 후보. 주면 칸이 생긴다 — 프로젝트 안에서만 뜻이 있다 */
  workstreams?: Array<{ id: number; title: string; status?: string }>;
  /** 그 탭 목록 안에 남게 하는 생성 기본값(단일 원천은 부르는 쪽) */
  createDefaults?: { due_date?: string | null; planned_week_start?: string | null } | null;
  initial?: TaskCreateInitial | null;
  initialNonce?: number;
  /** 쓰다 닫아도 남아야 하는 입력이면 kind + 대상 id */
  draftKind?: DraftKind;
  draftId?: string | null;
  members?: TaskFormMember[];
  projects?: TaskFormProject[];
  tagDict?: TaskTagLite[];
  onTagDictAdd?: (tag: TaskTagLite) => void;
  autoFocus?: boolean;
  drawerTitle?: React.ReactNode;
  submitLabel?: React.ReactNode;
  /** 고객이 이미 정해진 화면(Q sale 고객 패널·전체 프로필) — 만든 업무를 그 고객에 붙인다(tasks.client_id).
   *  칸을 만들지 않는다: 그 화면은 이미 "이 고객" 맥락 안이라 고르게 하면 틀릴 수만 있다. */
  fixedClientId?: number | null;
  /** 주면 «템플릿으로 추가» 단추가 보인다 — 템플릿은 배정 업무로 만들어지므로 «요청하기» 에서는 숨긴다 */
  onPickTemplate?: () => void;
  onClose: () => void;
  onCreated?: (task: TaskCreatedTask) => void;
}

const TaskCreateForm: React.FC<TaskCreateFormProps> = ({
  businessId, layout = 'drawer', mode = 'task', allowModeSwitch = true, assigneeFixedToMe = false,
  fixedProjectId = null, fixedClientId = null, workstreams,
  createDefaults = null, initial = null, initialNonce = 0,
  draftKind, draftId = null,
  members: membersProp, projects: projectsProp, tagDict: tagDictProp, onTagDictAdd,
  autoFocus = true, drawerTitle, submitLabel, onPickTemplate, onClose, onCreated,
}) => {
  const { t } = useTranslation('qtask');
  const { user } = useAuth();
  const myId = user ? Number(user.id) : null;
  // 모드는 첫 값(mode)에서 시작하고, allowModeSwitch 면 폼 안에서 바뀐다. 새 진입(initialNonce)마다 첫 값으로 돌아간다.
  const [modeState, setModeState] = useState<'task' | 'request'>(mode);
  useEffect(() => { setModeState(mode); }, [mode, initialNonce]);
  const isRequest = modeState === 'request';
  const bizId = businessId;

  // ── 제목·설명 — 임시저장이 붙어 있으면 저장본이 정본 (NoteThread 와 같은 idiom) ──
  const titleKey = useDraftKey(draftKind ?? 'sale-task-add', draftKind && draftId ? `${draftId}:title` : null, bizId);
  const descKey = useDraftKey(draftKind ?? 'sale-task-add', draftKind && draftId ? `${draftId}:desc` : null, bizId);
  const titleDraft = useDraftText(titleKey);
  const descDraft = useDraftText(descKey);
  const title = titleDraft.text;
  const description = descDraft.text;

  const [assigneePick, setAssigneeId] = useState<number | null>(initial?.assigneeId ?? (isRequest ? null : myId));
  // 내 업무(오늘·이번 주·전체)에서 «내 업무» 로 만들면 담당자는 **언제나 나**다 — 칸은 보이되 바꾸지 못한다.
  //   ★ 2026-10-21 Irene «오늘 내업무에서 업무추가할 때는 이번주 내업무도, 담당자가 항상 나야, 팝아웃에서도»
  //     10-09 에는 칸에서 동료를 고르면 그 사람에게 갔다 — 그 길은 이제 폼 안 [요청하기] 가 맡는다(f4979e74).
  const assigneeLockedToMe = assigneeFixedToMe && !isRequest && myId != null;
  // 요청하기에서 «나» 는 담당자가 아니다 — 값이 어디서 들어왔든(폼이 열린 채 탭이 «요청하기» 로 바뀜·말로 추가·첫 값) 비운다.
  //   ★ 2026-11-17 Irene «요청하기 할 때 자기 이름이 담당자로 들어가는 미스가 없도록 비워줘» — switchMode 만 비우던 구멍.
  const assigneeId = assigneeLockedToMe ? myId : (isRequest && assigneePick === myId ? null : assigneePick);
  const [projectId, setProjectId] = useState<number | null>(fixedProjectId ?? initial?.projectId ?? null);
  const [workstreamId, setWorkstreamId] = useState<number | null>(null);
  // 공개 범위·보안등급(2026-10-12) — 문서와 같은 컴포넌트(VisibilityChip·VisibilityChangeModal·보안 선택).
  //   만들 때부터 정해 두면 처음부터 그 범위로만 보인다. 멤버에게만 보인다(서버도 고객 값은 무시한다).
  const [vis, setVis] = useState<{ vlevel: 'L1' | 'L2' | 'L3' | 'L4'; target_member_ids: number[] }>({ vlevel: 'L3', target_member_ids: [] });
  const [visOpen, setVisOpen] = useState(false);
  const [securityLevel, setSecurityLevel] = useState<'general' | 'internal' | 'confidential'>('general');
  const secLabel = useSecurityLevelLabel();
  const myWsRoleForForm = (user?.workspaces || []).find((w) => w.business_id === Number(bizId))?.role
    || (user?.business_id === Number(bizId) ? user?.business_role : null);
  const isClientHere = useIsClientHere(Number(bizId));   // 고객에게는 Cue 예측이 없다(D124)
  const canPickSecurity = actsAsPlatformAdmin(user)
    || myWsRoleForForm === 'owner' || myWsRoleForForm === 'admin' || myWsRoleForForm === 'member';
  const [startDate, setStartDate] = useState<string>(initial?.startDate ?? '');
  const [dueDate, setDueDate] = useState<string>(initial?.dueDate ?? '');
  // 마감 알림(2026-12-15 · docs/TASK_REMINDER_DESIGN.md) — 기본 꺼짐. 마감일이 있을 때만 서버로 보낸다.
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [estHours, setEstHours] = useState<string>('');
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [outputKinds, setOutputKinds] = useState<OutputKindLite[]>([]);   // 산출물 — 제출 본문 output_kind_ids
  // 컨펌자 — 담당자(일을 하는 사람)와 따로, 끝내기 전에 확인·승인할 사람. 내 업무·요청 둘 다 고른다(2026-10-21 Irene).
  //   저장은 만든 뒤 업무 상세와 같은 문(POST /api/tasks/:id/reviewers)으로 한 명씩 — 서버 canManageReviewers·알림이 그대로 탄다.
  const [reviewerPick, setReviewerIds] = useState<number[]>([]);
  // 참조자(2026-10-27) — 알아야 하거나 일부 도울 사람. 만든 뒤 업무 상세와 같은 문(POST /api/tasks/:id/watchers)으로 한 명씩.
  const [watcherPick, setWatcherIds] = useState<number[]>([]);
  const [collabPick, setCollabIds] = useState<number[]>([]);  // 함께 하는 사람 — 만든 뒤 POST /collaborators 로 한 명씩
  const [uploads, setUploads] = useState<File[]>([]);
  const [existingFileIds, setExistingFileIds] = useState<number[]>(initial?.fileIds ?? []);
  const [existingPostIds, setExistingPostIds] = useState<number[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null); const [partial, setPartial] = useState<string | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);   // 폼이 길어 [추가] 를 누른 자리에선 안 보인다 — 뜨면 보이게 굴린다
  useEffect(() => { if (submitErr || partial) noteRef.current?.scrollIntoView({ block: 'nearest' }); }, [submitErr, partial]);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const dateAnchorRef = useRef<HTMLButtonElement>(null);

  // 반복(정기업무) — UI 는 **공용 RecurrencePicker**(Q Calendar 와 같은 것). 값은 RRULE 문자열 하나.
  //   여기에 프리셋 셀렉트를 다시 그리면 달력과 업무의 반복 UI 가 갈라진다(그 컴포넌트의 주석이
  //   "Q Calendar / (향후) Q Task 가 공유" 라고 적어 둔 자리다 — 이제 실제로 공유한다).
  const [recurrence, setRecurrence] = useState<string | null>(null);
  // 중요도 — 업무 상세 «중요도» 칸(priority_level)과 같은 칸·같은 옵션(2026-11-27 Irene «등록할 때도 상세와 합쳐져야»).
  //   옛 «긴급으로 요청» 토글(남에게 맡길 때만)을 이 칸으로 합쳤다. 남에게 맡기며 «긴급» 이면 담당자에게 «[긴급]» 강조 알림
  //   + 팝아웃 맨 위 띠(services/urgentTaskNotify — 서버가 요청일 때만 보낸다, 상세에서 고를 때와 같음).
  const [priorityLevel, setPriorityLevelState] = useState<TaskPriorityLevel | null>(null);
  const urgent = priorityLevel === 'urgent';
  // 남에게 맡기며 긴급을 고르면 마감을 오늘(워크스페이스 시간대)로 먼저 채운다 — 이미 고른 기간이 있어도 오늘이 우선(2026-10-21 Irene).
  //   시작일이 오늘보다 뒤면 기간이 뒤집히므로 비운다. 긴급에서 벗어나면 우리가 채운 값 그대로일 때만 고르기 전 값으로 되돌린다.
  const urgentPrevDatesRef = useRef<{ start: string; due: string; today: string } | null>(null);
  const setPriorityLevel = (next: TaskPriorityLevel | null, fillToday: boolean) => {
    if (next === 'urgent' && !urgent && fillToday) {
      const today = todayInTz(user?.workspace_timezone || 'Asia/Seoul');
      urgentPrevDatesRef.current = { start: startDate, due: dueDate, today };
      setDueDate(today);
      if (startDate && startDate > today) setStartDate('');
    } else if (next !== 'urgent' && urgent) {
      const prev = urgentPrevDatesRef.current;
      if (prev && dueDate === prev.today && (startDate === prev.start || (startDate === '' && prev.start > prev.today))) {
        setDueDate(prev.due);
        setStartDate(prev.start);
      }
      urgentPrevDatesRef.current = null;
    }
    setPriorityLevelState(next);
  };

  const [aiEstimating, setAiEstimating] = useState(false);
  const [aiEstReason, setAiEstReason] = useState('');

  // ── 바깥에서 들어온 첫 값 — nonce 가 오를 때마다 적용한다.
  //   폼이 이미 열린 채로 같은 진입이 또 오는 경우(퀵메뉴 '+업무' 두 번)에도 내용이 바뀌어야 한다.
  const appliedNonceRef = useRef(-1);
  // 태그는 이름으로 온다 — 사전이 늦게 와도 그때 이름 → id 로 바꿔 넣는다(사전에 없는 이름은 넣지 않는다: 서버도 새 태그를 만들지 않는다)
  const pendingTagNamesRef = useRef<string[] | null>(null);
  useEffect(() => {
    if (!initial || appliedNonceRef.current === initialNonce) return;
    appliedNonceRef.current = initialNonce;
    if (initial.title !== undefined) titleDraft.setText(initial.title);
    if (initial.description !== undefined) descDraft.setText(initial.description);
    if (initial.assigneeId !== undefined) setAssigneeId(initial.assigneeId);
    // 말로 추가에서 남을 담당자로 짚었으면 그건 요청이다 — 나로 고정된 화면에서 이름이 조용히 버려지지 않게
    if (allowModeSwitch && assigneeFixedToMe && initial.assigneeId != null && initial.assigneeId !== myId) setModeState('request');
    if (initial.projectId !== undefined && !fixedProjectId) setProjectId(initial.projectId);
    if (initial.startDate !== undefined) setStartDate(initial.startDate);
    if (initial.dueDate !== undefined) setDueDate(initial.dueDate);
    if (initial.fileIds !== undefined) setExistingFileIds(initial.fileIds);
    // 카드 [자세히 편집] — 요청 여부는 카드에서 사람이 고른 값이 정본이다(위 «나로 고정» 전환보다 뒤에 둔다).
    //   단 «내 업무» 화면(담당 = 나 고정)에서 남을 담당으로 넣은 배정은 표현할 칸이 없어 위 규칙대로 요청으로 둔다.
    if (initial.asRequest !== undefined && allowModeSwitch) {
      const lockedOther = assigneeFixedToMe && initial.assigneeId != null && initial.assigneeId !== myId;
      setModeState(initial.asRequest || lockedOther ? 'request' : 'task');
    }
    if (initial.reviewerIds !== undefined) setReviewerIds(initial.reviewerIds);
    if (initial.watcherIds !== undefined) setWatcherIds(initial.watcherIds);
    if (initial.collaboratorIds !== undefined) setCollabIds(initial.collaboratorIds);
    if (initial.estimatedHours !== undefined) setEstHours(initial.estimatedHours == null ? '' : String(initial.estimatedHours));
    if (initial.priorityLevel !== undefined) setPriorityLevelState(asPriorityLevel(initial.priorityLevel));
    else if (initial.urgent !== undefined) setPriorityLevelState(initial.urgent ? 'urgent' : null);
    pendingTagNamesRef.current = initial.tagNames ?? null;
    if (initial.tagNames !== undefined) setTagIds([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, initialNonce]);

  // ── 멤버·프로젝트·태그 사전 — 주면 쓰고, 없으면 읽는다 ──
  const [membersSelf, setMembersSelf] = useState<TaskFormMember[]>([]);
  useEffect(() => {
    if (membersProp || !bizId) return undefined;
    let alive = true;
    (async () => {
      const r = await fetchMembers(bizId);
      if (!r.ok) return;                       // apiFetch 는 throw 하지 않는다
      const j = await r.json().catch(() => null);
      if (!alive || !j?.success) return;
      setMembersSelf((j.data || [])
        .filter((m: { user_id: number | null }) => m.user_id != null)
        .map((m: { user_id: number; name?: string | null; user?: { name?: string } }) => ({
          user_id: m.user_id, name: m.name || m.user?.name || `user ${m.user_id}`,
        })));
    })();
    return () => { alive = false; };
  }, [membersProp, bizId]);
  const members = membersProp ?? membersSelf;

  const [projectsSelf, setProjectsSelf] = useState<TaskFormProject[]>([]);
  useEffect(() => {
    if (projectsProp || !bizId) return undefined;
    let alive = true;
    (async () => {
      const r = await apiFetch(`/api/projects?business_id=${bizId}&status=active`);
      if (!r.ok) return;
      const j = await r.json().catch(() => null);
      if (!alive || !j?.success || !Array.isArray(j.data)) return;
      setProjectsSelf(orderProjectsForMe(j.data as Array<{ id: number; name: string; my_pinned_at?: string | null; my_sort_order?: number | null }>).map((p) => ({ id: p.id, name: p.name, my_pinned_at: p.my_pinned_at ?? null })));
    })();
    return () => { alive = false; };
  }, [projectsProp, bizId]);
  const projects = projectsProp ?? projectsSelf;
  const projectOptions = useMemo(() => projects.map((p) => ({ value: String(p.id), label: p.name, icon: p.my_pinned_at ? <StarGlyph /> : undefined })), [projects]);

  const selfTags = useTaskTagDict(tagDictProp ? null : (bizId || null));
  const tagDict = tagDictProp ?? selfTags.dict;
  useEffect(() => {
    const names = pendingTagNamesRef.current;
    if (!names || !names.length || !tagDict.length) return;
    const norm = (x: string) => x.trim().toLowerCase();
    const ids = names.map((n) => tagDict.find((g) => norm(g.name) === norm(n))?.id).filter((id): id is number => id != null);
    pendingTagNamesRef.current = null;
    if (ids.length) setTagIds(ids);
  }, [tagDict, initialNonce]);
  const addTagToDict = onTagDictAdd ?? selfTags.add;

  // 프로젝트를 고르면 그 프로젝트의 외부 참여자(고객·협력사·프리랜서)도 담당자 후보가 된다.
  //   프로젝트를 안 골랐으면 내부 멤버만 — 백엔드 assertAssignable 과 같은 규칙.
  const [externals, setExternals] = useState<Array<{ user_id: number; name: string; kind: string }>>([]);
  useEffect(() => {
    if (!bizId || !projectId) { setExternals([]); return undefined; }
    let alive = true;
    (async () => {
      try {
        const r = await apiFetch(`/api/tasks/by-business/${bizId}/assignable-externals?project_id=${projectId}`);
        const j = await r.json();
        if (alive && j.success) {
          setExternals((j.data || []).map((e: { user_id: number; name: string; kind: string }) => ({ user_id: e.user_id, name: e.name, kind: e.kind })));
        }
      } catch { /* 외부 후보는 부가 — 실패해도 내부 멤버로 등록은 된다 */ }
    })();
    return () => { alive = false; };
  }, [bizId, projectId]);

  // 담당자 미선택 시 서버 체인(프로젝트 기본담당자→PM→생성자)이 정하는 **실제 배정자** 미리보기.
  //   값은 서버가 createTask 와 같은 함수로 계산한다(미리보기 ≠ 실제 방지).
  const chainApplies = !assigneeFixedToMe && !isRequest;
  const [resolvedAssignee, setResolvedAssignee] = useState<{ name: string | null; is_me: boolean } | null>(null);
  useEffect(() => {
    if (!chainApplies || !projectId) { setResolvedAssignee(null); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        const r = await apiFetch(`/api/projects/${projectId}`);
        const j = await r.json();
        const rd = j?.success ? j.data?.resolved_default_assignee : null;
        if (!cancelled) setResolvedAssignee(rd ? { name: rd.name, is_me: rd.is_me } : null);
      } catch { if (!cancelled) setResolvedAssignee(null); }
    })();
    return () => { cancelled = true; };
  }, [projectId, chainApplies]);

  // 동작(체인)이 바뀌었으므로 "담당자: 나" 를 고정 문구로 두면 거짓말이 된다.
  const assigneePlaceholder = isRequest
    ? t('add.assigneeRequiredHint', '담당자 선택 (필수)')
    : (resolvedAssignee?.name
      ? (resolvedAssignee.is_me
        ? t('add.assigneeResolvedMe', { name: resolvedAssignee.name, defaultValue: '담당자: {{name}} (나)' })
        : t('add.assigneeResolvedChain', { name: resolvedAssignee.name, defaultValue: '담당자: {{name}} (프로젝트 기본)' }))
      : t('add.assigneeDefault', '담당자: 나'));

  const handleAiEstimate = useCallback(async () => {
    const tt = title.trim();
    if (!tt || aiEstimating) return;
    setAiEstimating(true);
    setAiEstReason('');
    try {
      const r = await apiFetch('/api/tasks/estimate-preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: tt, description: description || undefined }),
      });
      const j = await r.json();
      if (j.success && typeof j.data?.value === 'number') {
        setEstHours(String(j.data.value));
        setAiEstReason(j.data.reason || '');
      }
    } catch (e) { console.warn('[ai-estimate]', e); }
    finally { setAiEstimating(false); }
  }, [title, description, aiEstimating]);

  // ★ 예측시간·반복은 **담당자의 캐파**다 — 남에게 명시적으로 지정한 업무에서는 서버가
  //   §5.7 로 조용히 버린다(services/actions/task_actions.js `isInternalRequest`).
  //   버려질 칸을 보여 주면 사용자는 저장된 줄 알고 잃는다. 그래서 숨기고 **보내지도 않는다**.
  //   미지정(=서버 담당자 체인)은 반복이 살아 있으므로 그대로 노출한다(그 주석의 근거와 같은 규칙).
  const assignedToOther = assigneeId != null && assigneeId !== myId;
  const capacityMine = !isRequest && !assignedToOther;

  const invalid = !title.trim() || (isRequest && !assigneeId);
  // 담당자는 컨펌자가 될 수 없다(서버 assignee_cannot_be_reviewer) — 담당자를 바꾸면 그 사람은 컨펌자 칸에서 빠진다.
  // 업무요청이면 서버가 나(요청자)를 컨펌자로 자동으로 넣는다(task_actions.createTask isRequest) — 화면에도 지울 수 없는 칩으로 보이고,
  //   저장 뒤 따로 붙이지 않는다(이미 있어 409 already_reviewer → «컨펌자를 못 붙였어요» 부분 실패가 났다).
  //   (2026-12-15 Irene «업무요청할 때 내가 컨펌자에 들어가 있는게 덜 헷갈릴 것 같아»)
  const autoMeReviewer = isRequest && myId != null;
  const reviewerIds = reviewerPick.filter((id) => id !== assigneeId && !(autoMeReviewer && id === myId));
  // 한 사람 한 역할 — 나(작성자)·담당자·컨펌자는 참조로 못 넣는다(서버 409 already_named)
  const collaboratorIds = collabPick.filter((id) => id !== assigneeId && !reviewerIds.includes(id) && !(autoMeReviewer && id === myId)).slice(0, 10);
  const watcherIds = watcherPick.filter((id) => id !== assigneeId && id !== myId && !reviewerIds.includes(id) && !collaboratorIds.includes(id));

  const submit = async () => {
    if (submitting || invalid || !bizId || partial) return;
    setSubmitErr(null);
    // 담당자 결정
    //   · 내 업무(오늘·이번 주·전체) : 언제나 나(assigneeLockedToMe — 위 assigneeId 가 이미 나다).
    //     남에게 맡기려면 폼 안 [요청하기] 로 바꾼다.
    //   · 요청 : 선택 필수
    //   · 그 외 : 미선택이면 **null 로 보낸다** — 그래야 서버의 담당자 체인
    //     (프로젝트 기본담당자 → PM → 생성자)이 탄다. 여기서 나로 채우면 그 체인은 영영 죽은 코드다.
    const targetAssignee = assigneeId;
    // 탭 기본값(오늘·이번 주 탭에 남게 하는 마감·주)은 **내 업무** 몫이다 — 요청은 «요청하기» 탭 소속이라 싣지 않는다.
    const tabDefaults = isRequest ? null : createDefaults;
    const finalDue = dueDate || (tabDefaults?.due_date ?? null);
    // 정기업무는 due_date 가 anchor 다(백엔드도 검증) — 없으면 반복을 붙이지 않는다
    // 반복은 담당자와 무관하다(2026-10-12 Irene «담당자가 아니면 반복 못 써? 쓸 수 있어야 해») — 서버도 살린다.
    const recurrenceRule = finalDue ? recurrence : null;
    setSubmitting(true);
    try {
      const r = await (await apiFetch('/api/tasks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business_id: Number(bizId),
          title: title.trim().slice(0, 200),
          description: description.trim() || null,
          assignee_id: targetAssignee,
          project_id: projectId,
          planned_week_start: tabDefaults?.planned_week_start ?? null,
          start_date: startDate || null,
          due_date: finalDue,
          estimated_hours: capacityMine && estHours ? Number(estHours) : null,
          recurrence_rule: recurrenceRule,
          workstream_id: workstreamId,
          // 고객 맥락에서 연 폼이면 그 고객의 업무가 된다 — 서버가 워크스페이스 소속을 확인한다
          client_id: fixedClientId,
          // «요청하기» 뜻 — 서버는 이 값 ∧ 담당자 ≠ 나 일 때만 요청으로 저장한다(자동 컨펌자·확인 단계). 아니면 배정 업무.
          as_request: isRequest && assignedToOther,
          ...(outputKinds.length ? { output_kind_ids: outputKinds.map((k) => k.id) } : {}),
          // 중요도 — 칸이 늘 보이므로 보낸 값 = 화면 값(상세에서 고르는 것과 같은 컬럼)
          ...(priorityLevel ? { priority_level: priorityLevel } : {}),
          ...(reminderMinutes != null && finalDue ? { reminder_minutes: reminderMinutes } : {}),
          ...(canPickSecurity ? { vlevel: vis.vlevel, target_member_ids: vis.target_member_ids, security_level: securityLevel } : {}),
        }),
      })).json();
      if (!r?.success) { setSubmitErr(t('add.failCreate', '업무를 만들지 못했어요. 잠시 후 다시 시도해 주세요.') as string); return; }
      const newTaskId = r.data.id;
      const failed = await applyTaskCreateFollowups(newTaskId, { uploads, existingFileIds, existingPostIds, reviewerIds, collaboratorIds, watcherIds, tagIds });
      // 제출이 끝난 뒤에만 초안을 비운다 — 실패를 삼키고 비우면 저장 실패가 곧 글 삭제다.
      titleDraft.clear();
      descDraft.clear();
      onCreated?.(r.data as TaskCreatedTask);
      // 일부를 못 붙였으면 닫지 않고 말한다 — 업무는 이미 있으니 [추가] 는 막고 무엇을 상세에서 다시 붙일지 알린다(UX 점검 A7)
      if (failed.length) { setPartial(failed.map((k) => t(`add.part.${k}`, k) as string).join(', ')); return; }
      onClose();
    } catch (e) { console.error('[TaskCreateForm submit]', e); setSubmitErr(t('add.failCreate', '업무를 만들지 못했어요. 잠시 후 다시 시도해 주세요.') as string); }
    finally { setSubmitting(false); }
  };

  const formatDateRange = (s: string, d: string) => {
    const fmt = (v: string) => (v ? v.slice(5).replace('-', '/') : '');
    if (s && d) return s === d ? fmt(d) : `${fmt(s)} ~ ${fmt(d)}`;
    if (d) return fmt(d);
    if (s) return fmt(s);
    return '';
  };

  // 모드 전환 — 담당자만 맞춘다(나머지 입력은 그대로 둔다).
  //   → 요청: «나» 는 요청 대상이 아니므로 비운다(필수 칸이 된다) · → 내 업무: 비어 있으면 원래 기본값(나 고정 화면이면 나)
  const switchMode = (next: 'task' | 'request') => {
    if (next === modeState) return;
    setModeState(next);
    if (next === 'request') { if (assigneeId === myId) setAssigneeId(null); }
    else if (assigneeId == null) setAssigneeId(assigneeFixedToMe ? myId : null);
  };

  // 불러온 초안 안내 한 줄(제목·설명 묶음) — 조용히 채워지면 «이게 왜 있지» 가 된다.
  const draftNote = combineDrafts(titleDraft, descDraft);
  const fields = (
    <>
      {draftKind && draftId && <DraftRestoredNote draft={draftNote} />}
      {allowModeSwitch && (
        <ModeRow>
          <SegmentedToggle role="group" aria-label={t('add.modeGroup', '업무 종류') as string}>
            <SegmentedBtn type="button" data-testid="task-add-mode-task" $active={!isRequest} aria-pressed={!isRequest}
              onClick={() => switchMode('task')}>{assigneeFixedToMe ? t('add.modeTask', '내 업무') : t('add.modeTaskPlain', '업무')}</SegmentedBtn>
            <SegmentedBtn type="button" data-testid="task-add-mode-request" $active={isRequest} aria-pressed={isRequest}
              onClick={() => switchMode('request')}>{t('add.modeRequest', '요청하기')}</SegmentedBtn>
          </SegmentedToggle>
          {onPickTemplate && !isRequest && <TemplateBtn type="button" data-testid="task-add-from-template" onClick={onPickTemplate}>{t('add.fromTemplate', '템플릿으로 추가')}</TemplateBtn>}
        </ModeRow>
      )}
      <AddInput autoFocus={autoFocus} value={title} data-draft-kind={draftKind}
        data-testid="task-create-title"
        placeholder={t('add.placeholder', '업무명 입력 후 Ctrl+Enter 로 저장') as string}
        onChange={(e) => titleDraft.setText(e.target.value)}
        onKeyDown={(e) => {
          if (isEnterAction(e) && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void submit(); }
          if (e.key === 'Escape') onClose();
        }} />
      {/* 업무명 안내 — «끝나는 순간이 보이는 이름» (2026-10-12 Irene «업무관리 개념을 소소하게 적용»).
          정적 안내다(입력값으로 판정하지 않는다). 이유는 ⓘ 에 올리면 보인다. 모든 직접 등록 폼이 이 한 벌을 쓴다. */}
      <TitleHint data-testid="task-create-title-hint">
        <TitleHintMark viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <rect x="11" y="6.5" width="2" height="7.5" rx="1" fill="#FFF" />
          <circle cx="12" cy="17" r="1.25" fill="#FFF" />
        </TitleHintMark>
        <span>{t('add.titleHint', '끝나는 순간을 알 수 있게 적어주세요 — 예: «A사 견적서 보내기»')}</span>
        <HelpDot topic="task-title" placement="auto">
          {t('add.titleHintWhy', '')}
        </HelpDot>
      </TitleHint>
      <AddOptRow>
        {!fixedProjectId && (
        <AddOptField data-field="project">
          <AddOptLabel>{t('add.project', '프로젝트')}</AddOptLabel>
          <PlanQSelect size="sm" isClearable
            placeholder={t('add.projectNone', '선택')}
            value={projectId == null ? null : { value: String(projectId), label: projectOptions.find((p) => p.value === String(projectId))?.label || '-' }}
            onChange={(v) => {
              const next = (v as { value?: string })?.value ? Number((v as { value: string }).value) : null;
              setProjectId(next);
              // 프로젝트를 비우면 «특정 프로젝트» 범위는 걸 곳이 없다 — 그대로 두면 «추가» 때 서버가 거절해 업무가 안 만들어진다 → 워크스페이스로 되돌림
              if (next == null) setVis((p) => (p.vlevel === 'L2' && p.target_member_ids.length === 0 ? { vlevel: 'L3', target_member_ids: [] } : p));
            }}
            options={projectOptions} />
        </AddOptField>
        )}
        <AddOptField data-field="assignee">
          <AddOptLabel>{t('add.assignee', '담당자')}{isRequest && ' *'}</AddOptLabel>
          <PlanQSelect size="sm" isClearable={!isRequest && !assigneeLockedToMe} isDisabled={assigneeLockedToMe}
            placeholder={assigneePlaceholder as string}
            value={assigneeId == null ? null : {
              value: String(assigneeId),
              label: (members.find((m) => m.user_id === assigneeId)?.name || externals.find((e) => e.user_id === assigneeId)?.name || '-')
                + (assigneeId === myId ? t('detail.meSuffix', ' (나)') : ''),
            }}
            onChange={(v) => setAssigneeId((v as { value?: string })?.value ? Number((v as { value: string }).value) : null)}
            options={[
              ...members.filter((m) => (isRequest ? m.user_id !== myId : true))
                .map((m) => ({ value: String(m.user_id), label: m.name + (m.user_id === myId ? t('detail.meSuffix', ' (나)') : '') })),
              ...externals.map((e) => ({ value: String(e.user_id), label: e.name, icon: <PartnerKindBadge kind={e.kind} size="xs" /> })),
            ]} />
          {/* 담당자가 «근무 시간에만 알림» 의 근무 밖이면 안내 한 줄(긴급이면 «바로 감») — docs/WORK_HOURS_NOTIFY_DESIGN.md §5-2 */}
          <AssigneeOffHoursHint businessId={bizId ? Number(bizId) : null} assigneeId={assigneeId} myId={myId} urgent={urgent}
            name={members.find((m) => m.user_id === assigneeId)?.name || externals.find((e) => e.user_id === assigneeId)?.name || ''} />
        </AddOptField>
        {/* 2026-12-06 Irene «함께 일하는 사람은 담당자 다음에 바로 … 모바일에서 추가 담당자랑 컨펌자 2열로» —
            순서 담당자 → 함께 → 컨펌자 → 참조(업무 상세와 같다). 폰에서는 두 칸을 한 줄 2열로 묶는다. */}
        <AddOptPair>
          <AddOptField data-field="collaborators" data-testid="task-add-collaborators" style={{ flex: '1 1 200px' }}>
            <AddOptLabel>{t('collab.createLabel', '추가 담당자')}</AddOptLabel>
            <TaskWatcherSelect businessId={bizId ? Number(bizId) : null} myId={myId} value={collaboratorIds}
              placeholder={t('collab.placeholder', '선택 — 이 일을 같이 하는 사람') as string}
              excludeIds={[assigneeId, ...reviewerIds, ...watcherIds, ...(autoMeReviewer ? [myId] : [])]} onChange={setCollabIds} />
          </AddOptField>
          <AddOptField data-field="reviewers" data-testid="task-add-reviewers" style={{ flex: '1 1 200px' }}>
            <AddOptLabel>{t('add.reviewers', '컨펌자')}</AddOptLabel>
            <PlanQSelect<true> size="sm" isMulti isClearable={reviewerIds.length > 0} isSearchable
              placeholder={t('add.reviewersPh', '선택 — 끝내기 전에 확인할 사람') as string}
              value={[
                ...(autoMeReviewer ? [{
                  value: String(myId),
                  label: (members.find((m) => m.user_id === myId)?.name || '-') + t('add.reviewerMeAuto', ' (나 · 요청자)'),
                  isFixed: true,
                }] : []),
                ...reviewerIds.map((id) => ({
                  value: String(id),
                  label: (members.find((m) => m.user_id === id)?.name || externals.find((e) => e.user_id === id)?.name || '-')
                    + (id === myId ? t('detail.meSuffix', ' (나)') : ''),
                })),
              ]}
              onChange={(v) => setReviewerIds((v || []).map((o) => Number(o.value)).filter((id) => !(autoMeReviewer && id === myId)))}
              options={[
                ...members.filter((m) => m.user_id !== assigneeId && !(autoMeReviewer && m.user_id === myId))
                  .map((m) => ({ value: String(m.user_id), label: m.name + (m.user_id === myId ? t('detail.meSuffix', ' (나)') : '') })),
                ...externals.filter((e) => e.user_id !== assigneeId && !members.some((m) => m.user_id === e.user_id))
                  .map((e) => ({ value: String(e.user_id), label: e.name, icon: <PartnerKindBadge kind={e.kind} size="xs" /> })),
              ]} />
          </AddOptField>
        </AddOptPair>
        <AddOptField data-field="watchers" data-testid="task-add-watchers" style={{ flex: '1 1 200px' }}>
          <AddOptLabel>{t('watchers.label', '참조')}</AddOptLabel>
          <TaskWatcherSelect businessId={bizId ? Number(bizId) : null} myId={myId} value={watcherIds}
            excludeIds={[assigneeId, myId, ...reviewerIds, ...collaboratorIds]} onChange={setWatcherIds} />
        </AddOptField>
        <TaskImportanceField value={priorityLevel} onChange={(v) => setPriorityLevel(v, assignedToOther)}
          showUrgentHint={assignedToOther} Field={AddOptField} Label={AddOptLabel} />
        <AddOptField data-field="dates" style={{ flex: '1 1 200px' }}>
          <AddOptLabel>{t('add.dateRange', '시작 ~ 마감')}</AddOptLabel>
          <AddDateTrigger ref={dateAnchorRef} type="button" onClick={() => setDatePickerOpen((v) => !v)}>
            {(startDate || dueDate) ? formatDateRange(startDate, dueDate) : <AddDatePH>{t('add.dateRangePlaceholder', '기간 선택')}</AddDatePH>}
          </AddDateTrigger>
          {datePickerOpen && (
            <CalendarPicker isOpen anchorRef={dateAnchorRef}
              startDate={startDate || dueDate}
              endDate={dueDate || startDate}
              onRangeSelect={(s, d) => { setStartDate(s || ''); setDueDate(d || ''); }}
              onClose={() => setDatePickerOpen(false)} />
          )}
        </AddOptField>
        {canPickSecurity && (
          <AddOptField data-field="reminder" data-testid="task-add-reminder" style={{ flex: '1 1 200px' }}>
            <AddOptLabel>{t('reminder.label', '마감 알림')}</AddOptLabel>
            <TaskReminderField dueDate={dueDate || (isRequest ? null : createDefaults?.due_date) || null} value={reminderMinutes} canEdit onChange={setReminderMinutes} />
          </AddOptField>
        )}
        {/* 요청에서는 예측시간·AI 추천을 숨긴다 — estimated_hours 는 담당자만(PERMISSION_MATRIX §5.7).
            요청자는 명세만 쓴다(기대 시간은 설명에). */}
        {capacityMine && (
          <AddOptField data-field="est" style={{ flex: '0 0 200px' }}>
            <AddOptLabel>{t('add.estHours', '예측(h)')}</AddOptLabel>
            <AddEstWrap>
              <AddEstNumberInput type="number" step="0.5" min="0" placeholder="—"
                value={estHours} onChange={(e) => { setEstHours(e.target.value); setAiEstReason(''); }} />
              {!isClientHere && <AddEstAiBtn type="button" disabled={!title.trim() || aiEstimating} onClick={handleAiEstimate}
                title={!title.trim()
                  ? (t('add.estAiNeedTitle', '제목 입력 후 클릭하면 Cue 가 예측합니다') as string)
                  : (t('add.estAiHint', 'Cue 가 제목·설명으로 시간을 예측합니다') as string)}>
                {aiEstimating ? '…' : (estHours ? t('add.estAiAgain', '다시 만들기') : t('add.estAi', 'Cue 예측'))}
              </AddEstAiBtn>}
            </AddEstWrap>
            {aiEstReason && <AddEstReason title={aiEstReason}>{aiEstReason}</AddEstReason>}
          </AddOptField>
        )}
        {/* 운영 #236/#250 — 태그를 여기서 고르고 새로 만든다. 사전이 비어 있어도 항상 보인다:
            이 자리가 유일한 진입점이므로 숨기면 태그 기능 전체가 발견 불가가 된다. */}
        {workstreams && (
          <AddOptField data-field="workstream" style={{ flex: '1 1 200px' }}>
            <AddOptLabel>{t('add.workstream', '업무 그룹')}</AddOptLabel>
            <PlanQSelect size="sm" isClearable
              placeholder={t('add.workstreamNone', '그룹 없음') as string}
              value={workstreamId == null ? null : {
                value: String(workstreamId),
                label: workstreams.find((w) => w.id === workstreamId)?.title || String(workstreamId),
              }}
              onChange={(v) => setWorkstreamId((v as { value?: string })?.value ? Number((v as { value: string }).value) : null)}
              options={workstreams.filter((w) => !w.status || w.status === 'active')
                .map((w) => ({ value: String(w.id), label: w.title }))} />
          </AddOptField>
        )}
        <AddOptField data-field="tags" style={{ flex: '1 1 220px', minWidth: 200 }}>
          <AddOptLabel>{t('add.tags', '태그')}</AddOptLabel>
          <TagPicker
            bizId={bizId || null}
            dict={tagDict}
            value={tagDict.filter((g) => tagIds.includes(g.id))}
            onChange={setTagIds}
            onDictAdd={addTagToDict} />
        </AddOptField>
      </AddOptRow>
      {/* 반복 — 공용 RecurrencePicker(Q Calendar 와 같은 것). 마감일이 anchor 다.
          남에게 요청하는 업무에도 낸다 — 반복 주기는 의뢰 명세(작성자 영역)다. 예측시간만 담당자 몫(§5.7). */}
      <RecurRow data-field="recur">
        <RecurrencePicker value={recurrence} onChange={setRecurrence}
          anchorDate={dueDate || createDefaults?.due_date || null} />
      </RecurRow>
      {/* 공개 범위·보안등급 — 업무 상세와 같은 자리(반복 아래 «설정» 줄, 2026-10-12). 매일 고르는 칸들 사이에 두면
          폼이 길고 어수선해진다(Irene «공개범위랑 보안등급이 위에 붙어야 할까? 하단에 있는 게 맞지 않을까»). */}
      {canPickSecurity && (
      <AddOptRow data-field="settings">
        {canPickSecurity && (
          <AddOptField data-field="visibility" style={{ flex: '0 1 160px' }}>
            <AddOptLabel>{t('visibility.label', '공개 범위')}</AddOptLabel>
            <VisibilityChip data-testid="task-add-visibility" level={vis.vlevel} onClick={() => setVisOpen(true)} />
          </AddOptField>
        )}
        {canPickSecurity && (
          <AddOptField data-field="security" style={{ flex: '0 1 160px' }}>
            <AddOptLabel>{t('securityLevel.label', { ns: 'common', defaultValue: '보안등급' }) as string}</AddOptLabel>
            <PlanQSelect size="sm"
              value={{ value: securityLevel, label: secLabel(securityLevel) }}
              onChange={(v) => {
                const lv = (((v as { value?: string })?.value) || 'general') as 'general' | 'internal' | 'confidential';
                setSecurityLevel(lv);
                if (lv !== 'general' && vis.vlevel === 'L4') setVis((p) => ({ ...p, vlevel: 'L3' }));   // 외부 공유는 일반만(서버와 같은 규칙)
              }}
              options={(['general', 'internal', 'confidential'] as const).map((lv) => ({ value: lv, label: secLabel(lv) }))} />
          </AddOptField>
        )}
      </AddOptRow>
      )}
      <DescEditorWrap data-field="desc">
        <RichEditor
          value={description}
          onChange={descDraft.setText}
          placeholder={t('add.descPlaceholder', '업무 설명 — 이미지 붙여넣기·드래그 지원') as string}
          uploadUrl={bizId ? `/api/files/${bizId}` : undefined}
          minHeight={layout === 'inline' ? 100 : 120}
        />
      </DescEditorWrap>
      <TaskCreateOutputKinds bizId={bizId || null} value={outputKinds} onChange={setOutputKinds} />
      <AttachToggleRow data-field="attach">
        <AttachToggleBtn type="button" data-testid="task-add-attach" onClick={() => setShowAttach((v) => !v)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" /></svg>
          {showAttach ? t('add.attachHide', '파일·문서 첨부 닫기') : t('add.attachShow', '파일·문서 첨부')}
          {(uploads.length + existingFileIds.length + existingPostIds.length) > 0 &&
            <AttachCount>{uploads.length + existingFileIds.length + existingPostIds.length}</AttachCount>}
        </AttachToggleBtn>
      </AttachToggleRow>
      {showAttach && bizId && (
        <AttachInlineBox>
          <AttachmentField
            businessId={Number(bizId)}
            uploads={uploads}
            onUploadsChange={setUploads}
            existingFileIds={existingFileIds}
            onExistingFileIdsChange={setExistingFileIds}
            includePosts
            existingPostIds={existingPostIds}
            onExistingPostIdsChange={setExistingPostIds}
          />
        </AttachInlineBox>
      )}
      {canPickSecurity && (
        <VisibilityChangeModal
          open={visOpen}
          current={vis.vlevel}
          currentProjectId={projectId ?? null}
          currentTargetMemberIds={vis.target_member_ids}
          canChooseL2
          // «특정 프로젝트» 는 이 업무가 들어갈 프로젝트다 — 프로젝트를 고른 뒤에만 고를 수 있다
          projects={projectId ? [{ id: projectId, name: (projects || []).find((p) => p.id === projectId)?.name || '-' }] : []}
          members={(members || []).map((m) => ({ user_id: m.user_id, name: m.name, role: 'member' }))}
          clients={[]}
          // 외부 공유(L4)는 업무를 만든 뒤 상세의 공유 창에서 — 만들기 전에는 링크가 없다
          hide={{ L4: true }}
          projectEmptyNote={t('visibility.projectEmptyCreate', '위 «프로젝트» 칸에서 먼저 프로젝트를 고르세요. 프로젝트 없이 좁히려면 «특정 멤버» 를 고르세요.') as string}
          onConfirm={({ level, targetMemberIds }) => {
            setVis({ vlevel: level, target_member_ids: level === 'L2' ? (targetMemberIds || []) : [] });
          }}
          onClose={() => setVisOpen(false)}
        />
      )}
    </>
  );

  if (layout === 'inline') {
    return (
      <>
        {/* data-task-add-form — 바깥클릭 핸들러가 폼 내부 클릭을 외부로 읽지 않게 하는 마커 */}
        <InlineAddBox data-task-add-form data-testid="task-create-form">
          {fields}{(submitErr || partial) && <SubmitNote ref={noteRef} role="alert" data-testid="task-create-error">{partial ? t('add.partialDone', { defaultValue: '업무는 만들었지만 {{what}} 은(는) 붙이지 못했어요. 업무 상세에서 다시 붙여 주세요.', what: partial }) : submitErr}</SubmitNote>}
          <AddBtnRow>
            <AddCancelBtn type="button" onClick={onClose}>{t('add.cancel', '취소')}</AddCancelBtn>
            <AddSaveBtn type="button" data-testid="task-create-submit" onClick={submit} disabled={submitting || invalid || !!partial}>
              {submitting ? t('add.saving', '저장 중...') : (submitLabel ?? t('add.save', '추가'))}
            </AddSaveBtn>
          </AddBtnRow>
        </InlineAddBox>
      </>
    );
  }

  return (
    <>
      <CreateDrawer
        open wide
        onClose={onClose}
        title={drawerTitle ?? (isRequest ? t('add.reqBtn', '요청 추가') : t('add.btn', '업무 추가'))}
        onSubmit={submit}
        submitting={submitting}
        submitLabel={submitLabel ?? t('add.save', '추가')}
        submitDisabled={invalid || !!partial}
        submitTestId="task-create-submit"
      >
        <PanelAddForm data-testid="task-create-form">{fields}{(submitErr || partial) && <SubmitNote ref={noteRef} role="alert" data-testid="task-create-error">{partial ? t('add.partialDone', { defaultValue: '업무는 만들었지만 {{what}} 은(는) 붙이지 못했어요. 업무 상세에서 다시 붙여 주세요.', what: partial }) : submitErr}</SubmitNote>}</PanelAddForm>
      </CreateDrawer>
    </>
  );
};

export default TaskCreateForm;

// ── 스타일 — QTaskPage 에서 그대로 옮겨왔다(두 벌이 되지 않게 여기 한 곳에 둔다) ──
const AddInput = styled.input`flex:1 1 auto;min-width:0;font-size:0.875rem;color:#0F172A;border:1px solid #14B8A6;background:#F0FDFA;padding:6px 10px;border-radius:6px;font-family:inherit;&:focus{outline:none;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}&::placeholder{color:#94A3B8;}`;
const InlineAddBox = styled.div`display:flex;flex-direction:column;gap:8px;margin:8px 14px 20px;padding:12px;background:#F8FAFC;border:1px solid #14B8A6;border-radius:10px;`;
// ★ 여백은 드로어 본문(DetailDrawer.Body)이 준다 — 여기서 20px 을 또 주면 폰에서 좌우가 38px 이 되어
//   다른 화면(14px)보다 눈에 띄게 넓었다(운영 #446). 자기 여백을 두지 않는다.
const PanelAddForm = styled.div`display:flex;flex-direction:column;gap:10px;padding:0;background:transparent;border:none;`;
const TitleHint = styled.div`display:flex;align-items:center;gap:6px;margin-top:-2px;font-size:0.75rem;line-height:1.4;color:#64748B;`;
const TitleHintMark = styled.svg`width:14px;height:14px;flex-shrink:0;color:#F43F5E;`;
const ModeRow = styled.div`display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;`;
const TemplateBtn = styled.button`height:32px;padding:0 12px;background:#F0FDFA;color:#0F766E;border:1px solid #14B8A6;border-radius:8px;font-size:0.75rem;font-weight:600;font-family:inherit;white-space:nowrap;cursor:pointer;transition:background 0.15s,color 0.15s;&:hover{background:#14B8A6;color:#FFF;}`;
const AddOptRow = styled.div`display:flex;gap:8px;flex-wrap:wrap;align-items:flex-start;`;
const DescEditorWrap = styled.div`background:#FFF;border:1px solid #E2E8F0;border-radius:8px;padding:0;overflow:hidden;&:focus-within{border-color:#14B8A6;}`;
const AttachToggleRow = styled.div`display:flex;`;
const AttachToggleBtn = styled.button`display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;font-weight:600;color:#475569;cursor:pointer;font-family:inherit;&:hover{background:#F1F5F9;border-color:#CBD5E1;}`;
const AttachCount = styled.span`display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;background:#14B8A6;color:#FFF;border-radius:8px;font-size:0.625rem;font-weight:700;`;
const AttachInlineBox = styled.div`background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:14px;`;
const AddOptField = styled.div`flex:1 1 140px;min-width:120px;display:flex;flex-direction:column;gap:3px;`;
// 넓은 폭: 묶음이 없는 것처럼(display:contents — 칸이 AddOptRow 의 flex 항목 그대로). 폰: 한 줄 2열.
const AddOptPair = styled.div`display:contents;${mediaPhone}{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px;flex:1 1 100%;min-width:0;& > *{min-width:0;}}`;
const AddOptLabel = styled.label`font-size:0.6875rem;color:#64748B;font-weight:600;`;
const AddEstWrap = styled.div`display:flex;gap:6px;align-items:stretch;`;
const AddEstNumberInput = styled.input`width:60px;flex-shrink:0;height:30px;padding:0 8px;font-size:0.8125rem;color:#0F172A;border:1px solid #E2E8F0;border-radius:6px;background:#FFF;font-family:inherit;text-align:right;&:focus{outline:none;border-color:#14B8A6;}`;
const AddEstAiBtn = styled.button`flex:1;min-width:0;height:30px;padding:0 10px;font-size:0.75rem;font-weight:600;color:#0D9488;background:#F0FDFA;border:1px solid #99F6E4;border-radius:6px;cursor:pointer;font-family:inherit;letter-spacing:0.2px;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;&:hover:not(:disabled){background:#CCFBF1;border-color:#14B8A6;}&:disabled{opacity:0.5;cursor:not-allowed;}`;
const AddEstReason = styled.div`font-size:0.625rem;color:#64748B;margin-top:2px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:150px;`;
const AddDateTrigger = styled.button`height:30px;padding:0 10px;font-size:0.8125rem;color:#0F172A;border:1px solid #E2E8F0;border-radius:6px;background:#FFF;font-family:inherit;cursor:pointer;text-align:left;display:inline-flex;align-items:center;&:hover{border-color:#CBD5E1;}&:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}`;
const AddDatePH = styled.span`color:#94A3B8;`;
const AddBtnRow = styled.div`display:flex;justify-content:flex-end;gap:6px;`;
const AddSaveBtn = styled.button`flex:0 0 auto;padding:6px 14px;font-size:0.8125rem;font-weight:600;background:#14B8A6;color:#FFFFFF;border:none;border-radius:6px;cursor:pointer;&:hover:not(:disabled){background:#0D9488;}&:disabled{background:#CBD5E1;cursor:not-allowed;}`;
const AddCancelBtn = styled.button`flex:0 0 auto;padding:6px 10px;font-size:0.8125rem;color:#64748B;background:transparent;border:1px solid #E2E8F0;border-radius:6px;cursor:pointer;&:hover{background:#F8FAFC;color:#0F172A;}`;
const RecurRow = styled.div`display:flex;flex-direction:column;gap:6px;padding:8px 10px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:6px;`;
const SubmitNote = styled.div`margin-top:8px;font-size:0.8125rem;color:#dc2626;`;
