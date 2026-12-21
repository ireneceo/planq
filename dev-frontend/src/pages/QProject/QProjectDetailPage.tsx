// /projects/p/:id — 프로젝트 허브 (대시보드/업무/문서/고객/프로세스 파트 5탭)
import PersonName from '../../components/Common/PersonName';
import { canManageProjectMembers } from '../../utils/projectMemberPerm';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HistoryNote, { type HistoryNoteFields } from '../../components/Common/HistoryNote';
import { lazyRetry } from '../../utils/lazyWithRetry';
// 연결 입력 문구는 한 곳에서 온다 (화면마다 적으면 갈라진다)
import { CONNECT_PROMPT } from '../../components/Common/connectPrompts';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { clientOptionLabel } from '../../utils/clientLabel';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import ClientAddDrawer from '../../components/Clients/ClientAddDrawer';
import ClientPanel from '../../components/QSale/ClientPanel';
import PersonBasics from '../../components/People/PersonBasics';
import { fromProjectClient } from '../../components/People/personBasics';
import { canManageClients } from '../../components/Clients/clientPermissions';
import { isOtherWorkspace } from '../../utils/workspaceMatch';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import DetailFallback from '../../components/Common/DetailFallback';
import type { DetailStatus } from '../../hooks/useDetailResource';
import PageShell from '../../components/Layout/PageShell';
import FlowStrip, { useFlow } from '../../components/WorkFlow/FlowStrip';
import { getProjectFlow } from '../../services/workFlow';
import { usePersonPopover, PersonNameButton } from '../../components/Common/usePersonPopover';
import { useTabTitle } from '../../hooks/useTabTitle';
import AutoSaveField, { type AutoSaveHandle } from '../../components/Common/AutoSaveField';
import { useTimeFormat } from '../../hooks/useTimeFormat';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import ProjectCanvas from './canvas/ProjectCanvas'; // 기본 탭 — 즉시 로드(로딩 플래시 없음)
import ProjectShareLinkButton from './ProjectShareLinkButton';
import ProjectChatInvitePicker, { ClientChatState, ClientRoomPicker, hasPickableRooms } from './ProjectChatInvitePicker';
// 노트 탭 = **Q Note 본체**(문서 탭이 PostsPage 를 그대로 쓰는 것과 같은 방식, 2026-09-13).
//   목록만 베껴 그리면 프로젝트 안에서 회의록을 만들지도 고치지도 못한다.
const QNotePage = lazyRetry(() => import('../QNote/QNotePage'));
// 일정 탭 = Q calendar 본체를 프로젝트 scope 로(#461).
const QCalendarPage = lazyRetry(() => import('../QCalendar/QCalendarPage'));
// 나머지 탭은 지연 로드(lazy) — 프로젝트 열 때 모든 탭 코드(+무거운 에디터 tiptap)를 한꺼번에
// 받던 것을 탭 클릭 시점 로드로 분리. 초기 페이지 로드 대폭 경량화.
const TasksTab = lazyRetry(() => import('./TasksTab'));
const DocsTab = lazyRetry(() => import('./DocsTab'));
// #96 — 프로젝트 '문서' 탭은 Q docs PostsPage 를 project scope 로 재사용 (문서·표·첨부 전 기능 동일).
const PostsPage = lazyRetry(() => import('../../components/Docs/PostsPage'));
const TransactionsTab = lazyRetry(() => import('./TransactionsTab'));
const ProjectReportTab = lazyRetry(() => import('./ProjectReportTab'));
const HistoryTab = lazyRetry(() => import('./HistoryTab'));
// 정보 탭 = Q info 본체(KnowledgePage mode=project) — 축소판을 베끼지 않는다(2026-10-29, 항목·링크·편집이 빠져 있었다)
const KnowledgePage = lazyRetry(() => import('../Knowledge/KnowledgePage'));
import PlanQSelect from '../../components/Common/PlanQSelect';
import CalendarPicker from '../../components/Common/CalendarPicker';
import { PROJECT_COLOR_PALETTE } from '../../utils/projectColors';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import { usePinnedDocTabs } from './usePinnedDocTabs';
import { isEnterAction } from '../../utils/imeKey';
import {
  TabBar,
  TabFallback,
  Tab,
  InfoBody, SettingsSideCol,
  OverviewDesc,
  ProjectTabPane,
  ProjectTabFull,
  ProjectCalendarInner,
  ProjectNotesWrap,
  EditGrid,
  EditField,
  EditLabel,
  EditHint,
  EditInput,
  EditTextarea,
  TypeBtn2,
  EditDateRangeTrigger,
  DatePH,
  ColorRow,
  ColorSwatch,
  HexRow,
  HexPreview,
  HexNativePicker,
  HexInput,
  Card,
  CardTitle,
  ProjHistEmpty,
  ProjHistList,
  ProjHistRow,
  ProjHistDot,
  ProjHistBody,
  ProjHistMain,
  ProjHistChip,
  ProjHistArrow,
  ProjHistMeta,
  ConvList,
  ConvRow,
  ConvMoreBtn,
  ConvMenu,
  ConvMenuBtn,
  ConvChannel,
  ConvTitle,
  ClientList,
  ClientRow,
  ClientStatusPill,
  ClientDelBtn,
  InviteSentAt,
  ResendBtn,
  CloseBackdrop,
  CloseDialog,
  CloseHeader,
  CloseBody,
  ClientsChoiceTitle,
  ClientsChoiceHint,
  ClientChoiceList,
  ClientChoiceRow,
  ClientChoiceEmail,
  CloseFooter,
  CFCancelBtn,
  CFConfirmBtn,
  CloseLeft,
  StatusNoteLabel,
  StatusNoteInput,
  StatusNoteHint,
  LinkClientBar,
  LinkClientLabel,
  AddClientRow,
  ClientMain, ClientSide,
  ClientNameBtn,
  AddClientBtn,
  Dim,
  MemberList,
  MemberRow,
  MemberName,
  OwnerTag,
  PmTag,
  PmToggle,
  MemberRemoveBtn,
  AddMemberBox,
  MemberCandidateList,
  MemberCandidateItem,
  MemberEmail,
  AddMemberCancelBtn,
  AddMemberLink,
  IssueList,
  IssueRow,
  IssueBody,
  IssueMeta,
  AddIssueRow,
  AddBtn,
  IssueInput,
  VisTag,
  Empty,
  HeaderActions,
  HeaderBtn,
  BtnNone,
} from './QProjectDetailPage.styles';
import { useProjectHeadCollapse, ProjectHeadCollapsedBar, ProjectHeadCollapseBtn } from './ProjectHeadCollapse';
import { formatDay } from '../../utils/dateFormat';
import RolePicker from '../../components/MemberRole/RolePicker';
import StarToggle from '../../components/Common/StarToggle';
import { setProjectPinned, PROJECT_PREF_EVENT } from '../../services/projectPrefs';
import RoleManageModal from '../../components/MemberRole/RoleManageModal';
import { useMemberRoleDict } from '../../components/MemberRole/useMemberRoleDict';
import FloatingMenu from '../../components/Common/FloatingMenu';
import { PickerFilter } from '../../components/Common/pickerList';
import { isPickableRow } from '../../utils/pickableMembers';
import { textMatches } from '../../utils/searchMatch';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

const PROJECT_COLORS = PROJECT_COLOR_PALETTE.map(p => p.value);

// process 탭 폐지 — Q docs 의 표(table) kind 로 흡수. 이전 url ?tab=process 는 docs 로 fallback.
// 'doc-:id' 형태는 사용자가 메뉴에 추가한 특정 문서 탭 (문서 탭 PostsPage 의 📌 메뉴 추가 버튼).
// 사이클 N+14 — 'info' 의미 분리:
//   'details' = 프로젝트 메타데이터 편집 (옛 'info' 폼). 라벨 "상세정보".
//   'info'    = Q info (KbDocument scope='project'). 라벨 "정보". 문서 다음 위치.
type TabKey = 'dashboard' | 'tasks' | 'calendar' | 'details' | 'settings' | 'info' | 'files' | 'docs' | 'notes' | 'transactions' | 'report' | 'history' | `doc-${number}`;
// 고객(client)에게 숨기는 탭 — 내부 캔버스(전략·403)·고객목록·거래(청구)·보고서·상세메타. 고객은 협업 탭(업무·파일·문서·정보)만.
// 'info'(Q info) — 서버 kb 라우트가 워크스페이스 멤버만 받는다(middleware/permissions checkBusinessAccess). 고객에게 탭을 두면
//   열자마자 403 + 처리 안 된 오류였다(2026-10-07 고객 순찰). 서버 술어와 같게 숨긴다.
const CLIENT_HIDDEN_TABS: TabKey[] = ['dashboard', 'calendar', 'transactions', 'report', 'details', 'settings', 'history', 'info'];

interface BizMember { id: number; user_id: number; default_role?: string | null; user?: { id: number; name: string; email?: string; is_ai?: boolean; display_name?: string | null } }

interface ProjectDetail {
  id: number;
  business_id: number;
  name: string;
  description: string | null;
  client_company: string | null;
  status: string;
  start_date: string | null;
  end_date: string | null;
  project_type?: 'fixed' | 'ongoing';
  kind?: 'client' | 'internal';
  // 멤버에게 보이는 범위 — members(참여 멤버만, 기본) · workspace(워크스페이스 멤버 모두). 2026-10-16
  visibility?: 'members' | 'workspace';
  process_tab_label?: string;
  color?: string | null;
  owner_user_id: number;
  my_role_in_project?: 'owner' | 'admin' | 'member' | 'client' | string;
  /** 내 즐겨찾기(별) — 사람 단위(2026-10-23) */
  my_pinned_at?: string | null;
  Business?: { id: number; name: string; brand_name?: string };
  projectMembers?: { user_id: number; role: string | null; is_pm?: boolean; User?: { id: number; name: string; display_name?: string | null }}[];
  projectClients?: { id: number; client_id?: number | null; contact_name: string; contact_email: string | null; contact_user_id?: number | null; invite_token?: string | null; invited_at?: string | null; client_status?: string | null; company_name?: string | null; job_title?: string | null; department?: string | null; chat_rooms?: { id: number; title: string | null }[]; chat_room_on_accept?: { id: number; title: string | null } | null }[];
}
interface Conv {
  id: number;
  title: string | null;
  channel_type: string;
  unread_count?: number;
  last_message_at?: string | null;
  // 직원 응답에만 실린다(고객 응답에선 서버가 뺀다) — 멤버 추가 뒤 «채팅방에도 초대» 고르기·고객 채팅방 상태 한 줄
  project_auto_join?: boolean | number | null;
  client_id?: number | null;
}
interface TaskRow {
  id: number; title: string; status: string; due_date: string | null; start_date: string | null;
  assignee_id: number | null; assignee?: { id: number; name: string } | null; progress_percent?: number;
  project_id?: number | null;
}

/**
 * 저장 피드백을 onChange 없는 컨트롤까지 넓힌다 (#147).
 *
 * AutoSaveField 는 자식의 onChange 를 가로채 debounce 후 저장한다. 그런데 프로젝트 설정의
 * 절반(타입·구분·상태 버튼, 색상 스와치, 기간 달력, 역할 입력)은 onClick/onBlur 로 저장해서
 * **뱃지가 붙을 자리가 없었다** — 저장은 되는데 사용자는 됐는지 알 수 없었다.
 * AutoSaveField 가 이미 노출하던 triggerSave() 핸들로 그 컨트롤들도 같은 문을 지나게 한다.
 */
const ActionAutoSave: React.FC<{
  type?: 'input' | 'select' | 'toggle' | 'list';
  save: (patch: Record<string, unknown>) => Promise<void>;
  style?: React.CSSProperties;
  children: (fire: (patch: Record<string, unknown>) => void) => React.ReactNode;
}> = ({ type = 'toggle', save, style, children }) => {
  const handle = useRef<AutoSaveHandle>(null);
  const pending = useRef<Record<string, unknown>>({});
  const fire = useCallback((patch: Record<string, unknown>) => {
    pending.current = patch;
    handle.current?.triggerSave();
  }, []);
  return (
    <AutoSaveField ref={handle} type={type} style={style} onSave={async () => { await save(pending.current); }}>
      {children(fire)}
    </AutoSaveField>
  );
};

// 프로젝트 설명 — AutoSaveField + draft state (controlled)
const ProjectDescriptionEditor = ({ projectId, initial, onSave }: {
  projectId: number;
  initial: string;
  onSave: (v: string) => Promise<void>;
}) => {
  const [draft, setDraft] = useState(initial);
  useEffect(() => { setDraft(initial); }, [projectId, initial]);
  return (
    <AutoSaveField onSave={async () => { await onSave(draft.trim()); }}>
      {/* 운영 #339 — "칸이라도 넓게 해". 프로젝트 설명은 한두 줄로 끝나지 않는다(배경·범위·주의사항).
          3줄 상자에 긴 글을 넣으면 자기가 쓴 글을 못 본다. */}
      <EditTextarea rows={8} value={draft} onChange={(e) => setDraft(e.target.value)} />
    </AutoSaveField>
  );
};

const QProjectDetailPage: React.FC = () => {
  const { t } = useTranslation('qproject');
  const { t: tc } = useTranslation('common');   // 연결 문구 정본
  const { t: tSale } = useTranslation('qsale');   // 고객 관계 글자(utils/clientLabel)
  const { formatDateTime } = useTimeFormat();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const projectId = id ? Number(id) : 0;
  const [searchParams, setSearchParams] = useSearchParams();

  /* ★ 2026-09-15 — details·settings 가 **빠져 있었다.** 옛 코드에서는 URL 을 처음 한 번만 읽어
     티가 안 났지만, 탭이 URL 을 따라가게 되자(뒤로가기 수정) 그 두 탭은 누르는 즉시
     `?tab=details` → 목록에 없음 → dashboard 로 되돌려져 **열 수 없는 탭**이 됐다.
     (`--suite projecttabs` 가 3폭 모두에서 잡았다 — 목록에 값을 더할 땐 이 배열을 같이 본다.) */
  const validTabs: TabKey[] = ['dashboard', 'tasks', 'calendar', 'info', 'files', 'docs', 'notes', 'transactions', 'report', 'history', 'details', 'settings'];
  const rawTab = searchParams.get('tab');
  // 이전 ?tab=process 진입 호환 — docs 로 fallback · ?tab=clients(옛 고객 탭) → 설정(2026-10-27 설정으로 합침)
  // doc-:id 도 허용 (사용자가 메뉴에 추가한 특정 문서)
  const isDocTabKey = (s: string): s is `doc-${number}` => /^doc-\d+$/.test(s);
  const initialTab: TabKey = (rawTab === 'process'
    ? 'docs'
    : rawTab === 'clients' ? 'settings'
    : (rawTab && (validTabs.includes(rawTab as TabKey) || isDocTabKey(rawTab))) ? (rawTab as TabKey)
    : 'dashboard');
  const [tab, setTabState] = useState<TabKey>(initialTab);
  // 노트 탭이 녹음 중이면 다른 탭으로 옮겨도 그 트리를 살려 둔다(언마운트 = 녹음 중단).
  const [notesRecording, setNotesRecording] = useState(false);
  // 문서 편집 중 프로젝트 머리 접기 — 문서·메뉴에 추가한 문서 탭에서만(ProjectHeadCollapse 머리말)
  const head = useProjectHeadCollapse(tab);

  // 메뉴에 추가한 문서(📌) 탭 — 상태·라벨 조회는 훅으로 분리
  const { pinnedDocIds, pinnedDocLabels } = usePinnedDocTabs(projectId);

  /* ★ 2026-09-15 (Irene: *"탭 이동한 다음 뒤로가기 버튼 누르면 반영 안되고 안 돌아가."*)
     두 가지가 같이 막고 있었다.
       ① `replace: true` — 탭을 옮겨도 히스토리에 **안 쌓인다**. 그래서 뒤로가기는 프로젝트에
          들어오기 **전 화면**으로 나가 버렸다(탭 이동은 없던 일이 된다).
       ② `useState(initialTab)` — URL 을 **처음 한 번만** 읽는다. 히스토리를 되돌려 ?tab 이
          바뀌어도 화면은 그대로다(memory `feedback_url_param_read_once_keepalive`).
     → 탭 전환은 **push**(히스토리에 쌓는다) · URL 이 바뀌면 **따라간다**(아래 useEffect).
     ※ 같은 탭을 다시 누르는 것은 push 하지 않는다 — 뒤로가기 한 번에 한 칸씩 돌아가야 한다. */
  const setTab = (k: TabKey) => {
    setTabState(k);
    const sp = new URLSearchParams(searchParams);
    if (k === 'dashboard') sp.delete('tab'); else sp.set('tab', k);
    // 탭 전환 시 문서 상세(?post) 초기화 — stale ?post 로 문서 탭이 목록 대신 상세로 바로 열리던 문제 방지
    sp.delete('post');
    setSearchParams(sp, { replace: k === tab });
  };

  /* 뒤로/앞으로 — URL 이 바뀌면 탭도 따라간다. (히스토리 이동뿐 아니라 링크·딥링크에도 걸린다) */
  useEffect(() => {
    if (initialTab !== tab) setTabState(initialTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab]);
  // 프로젝트 > 고객 [+ 고객 추가] — Q sale 과 같은 «초대 / 직접 관리» 폼(ClientAddDrawer, Fable 판정 3)
  const [clientAddOpen, setClientAddOpen] = useState(false);
  const [panelClientId, setPanelClientId] = useState<number | null>(null);
  const [issues, setIssues] = useState<{ id: number; body: string; author?: { id?: number; name: string }; created_at: string }[]>([]);
  const [notes, setNotes] = useState<{ id: number; body: string; visibility: string; author?: { id?: number; name: string }; created_at: string }[]>([]);
  const [newIssue, setNewIssue] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newNoteVis, setNewNoteVis] = useState<'personal' | 'internal'>('internal');
  const [submitting, setSubmitting] = useState(false);   // 버튼 비활성화용 (중복 제출 가드)
  const submittingRef = useRef(false);
  const periodAnchorRef = useRef<HTMLButtonElement>(null);
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [detailStatus, setDetailStatus] = useState<DetailStatus>('idle');
  // 다른 워크스페이스 프로젝트를 /projects/p/:id 로 열었을 때 그 워크스페이스 — 내용 대신 전환 안내
  const { user: authUser } = useAuth();
  // 공개 범위를 바꿀 수 있는가 — 서버 PUT /api/projects/:id 와 같은 술어(관리자·PM). 2026-10-16
  const canSetVisibility = !!authUser && (actsAsPlatformAdmin(authUser)
    || authUser.business_role === 'owner' || authUser.business_role === 'admin'
    || (project?.projectMembers || []).some((m) => Number(m.user_id) === Number(authUser.id) && !!m.is_pm));
  // 프로젝트 멤버 추가·빼기·PM·역할 — 서버 PUT /api/projects/:id/members 와 같은 술어(대표·관리자·플랫폼 관리자, utils/projectMemberPerm).
  //   예전엔 누구에게나 버튼을 주고 403 을 삼켜 «넣었는데 잠깐 보였다 사라짐» 이 됐다(2026-11-16 지메이트 신고).
  const canManageMembers = canManageProjectMembers(authUser);
  const [memberSaveErr, setMemberSaveErr] = useState(false);
  const [otherWsBizId, setOtherWsBizId] = useState<number | null>(null);
  // 탭 이름 = 프로젝트 이름. ★ 아래 `if (!projectId) return` 보다 반드시 위 — 훅은 조건부일 수 없다.
  useTabTitle(project?.name);
  const isClient = project?.my_role_in_project === 'client';
  // 역할 사전(설정 > 멤버 «역할 관리» 와 같은 목록). 고객은 사전 API 가 403 이라 부르지 않는다.
  const roleDict = useMemberRoleDict(project && !isClient ? project.business_id : null);
  const [roleManageOpen, setRoleManageOpen] = useState(false);
  // 워크스페이스 관리자(owner·admin) — 역할 이름 변경·삭제. 멤버십 role 타입에 admin 이 빠져 있어 글자로 비교한다.
  const myWsRole: string | undefined = (authUser?.workspaces || []).find((w) => w.business_id === project?.business_id)?.role;
  const canManageRoles = myWsRole === 'owner' || myWsRole === 'admin' || actsAsPlatformAdmin(authUser);
  // 고객이 숨겨진 탭(캔버스 등)으로 진입하면 허용 탭(문서)으로 이동 — 빈/에러 화면 방지.
  useEffect(() => {
    if (isClient && CLIENT_HIDDEN_TABS.includes(tab)) setTab('docs');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isClient, tab]);
  const [statusHistory, setStatusHistory] = useState<(HistoryNoteFields & { id: number; from_status: string | null; to_status: string; created_at: string; changed_by_name: string | null })[]>([]);
  const [convs, setConvs] = useState<Conv[]>([]);
  // 이 프로젝트에 연결된 메일 스레드 수 — 0 이면 "프로젝트 메일" 버튼을 잠근다.
  //   (null = 아직 모름. 모르는 동안은 잠그지 않는다 — 있는데 못 누르는 게 더 나쁘다)
  const [mailCount, setMailCount] = useState<number | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [bizMembers, setBizMembers] = useState<BizMember[]>([]);
  const [bizClients, setBizClients] = useState<{ id: number; display_name: string | null; company_name: string | null; invite_email?: string | null; status?: string | null; user?: { id: number; name: string; email: string } }[]>([]);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addMemberQuery, setAddMemberQuery] = useState('');
  // 방금 추가한 멤버 — 저장이 성공한 뒤에만 «채팅방에도 초대할까요?» 상자를 띄운다(2026-12-14)
  const [chatPickFor, setChatPickFor] = useState<{ userId: number; name: string } | null>(null);
  // 고객 추가 뒤·[채팅방 정하기] — 이 고객이 들어갈 고객 채팅방 고르기(docs/CUSTOMER_ROOM_CREATION_DESIGN.md §5)
  const [clientRoomPickFor, setClientRoomPickFor] = useState<{ pcId: number; clientId: number | null; name: string } | null>(null);
  const clientIdsBeforeAddRef = useRef<Set<number> | null>(null);
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  // 상태 변경 사유 — 히스토리에서 가장 읽고 싶은 것이 "왜 바꿨나" 다.
  //   업무의 수정요청 사유와 같은 성격: 별도 "이력 추가" 기능이 아니라, 그 동작을 하는 순간 같이 받는 한 줄.
  const [statusChangeTo, setStatusChangeTo] = useState<'active' | 'paused' | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);
  const [clientsToRemove, setClientsToRemove] = useState<Set<number>>(new Set());

  // 설정 탭 — 저장 단일 착지점 (#147).
  // apiFetch 는 Response 를 그대로 돌려준다 → 여기서 res.ok 를 보지 않으면 저장이 실패해도
  // 화면은 성공한 척한다(옛 코드가 그랬다). 실패는 throw 해서 AutoSaveField 가 ! 뱃지를 띄운다.
  const saveProject = useCallback(async (patch: Record<string, unknown>) => {
    const res = await apiFetch(`/api/projects/${projectId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error(`save failed: ${res.status}`);
    setProject(prev => (prev ? { ...prev, ...patch } as ProjectDetail : prev));
  }, [projectId]);

  // 텍스트 입력은 controlled — AutoSaveField 표준 패턴(onChange 가로채기)에 태우기 위함
  const [nameDraft, setNameDraft] = useState('');
  const [clientCompanyDraft, setClientCompanyDraft] = useState('');
  const [hexDraft, setHexDraft] = useState('');
  useEffect(() => {
    if (!project) return;
    setNameDraft(project.name || '');
    setClientCompanyDraft(project.client_company || '');
    setHexDraft(project.color || '');
  }, [project?.id, project?.name, project?.client_company, project?.color]); // eslint-disable-line react-hooks/exhaustive-deps

  // 상태 변경 이력 (기본 히스토리) — details 탭 진입 시 + 상태 변경 후 자동 로드
  const projStatusLabel = (s: string) =>
    s === 'active' ? t('edit.statusActive', '진행 중')
      : s === 'paused' ? t('edit.statusPaused', '일시 중지')
        : s === 'closed' ? t('edit.statusClosed', '완료') : s;
  const loadStatusHistory = useCallback(async () => {
    if (!projectId) return;
    try {
      const r = await apiFetch(`/api/projects/${projectId}/status-history`);
      const j = await r.json();
      if (j?.success) setStatusHistory(Array.isArray(j.data) ? j.data : []);
    } catch { /* best-effort */ }
  }, [projectId]);
  useEffect(() => {
    if (tab === 'details') loadStatusHistory();
  }, [tab, project?.status, loadStatusHistory]);
  const [resendingIds, setResendingIds] = useState<Set<number>>(new Set());
  const [resentIds, setResentIds] = useState<Set<number>>(new Set());

  // 프로젝트 고객 초대 재발송 (대기 중인 고객만)
  const resendProjectInvite = async (clientId: number) => {
    if (resendingIds.has(clientId)) return;
    setResendingIds(prev => new Set(prev).add(clientId));
    try {
      const r = await apiFetch(`/api/projects/${projectId}/clients/${clientId}/resend-invite`, { method: 'POST' });
      const j = await r.json();
      if (j.success) {
        setProject(prev => prev ? { ...prev, projectClients: (prev.projectClients || []).map(x => x.id === clientId ? { ...x, invited_at: j.data.invited_at } : x) } : prev);
        setResentIds(prev => new Set(prev).add(clientId));
        setTimeout(() => setResentIds(prev => { const n = new Set(prev); n.delete(clientId); return n; }), 3000);
      }
    } finally {
      setResendingIds(prev => { const n = new Set(prev); n.delete(clientId); return n; });
    }
  };
  const [closing, setClosing] = useState(false);
  const [loading, setLoading] = useState(true);
  // 채팅방 ⋮ 메뉴 — 연결 끊기 / 삭제 (둘 다 ConfirmDialog 후 실행)
  const [convMenuFor, setConvMenuFor] = useState<number | null>(null);
  const [unlinkConv, setUnlinkConv] = useState<Conv | null>(null);
  const [archiveConv, setArchiveConv] = useState<Conv | null>(null);
  const [busyConvAction, setBusyConvAction] = useState(false);

  const handleUnlinkConv = useCallback(async () => {
    if (!unlinkConv || busyConvAction) return;
    setBusyConvAction(true);
    try {
      const r = await apiFetch(`/api/projects/conversations/${unlinkConv.id}/unlink`, { method: 'POST' });
      if (r.ok) {
        setConvs(prev => prev.filter(c => c.id !== unlinkConv.id));
        setUnlinkConv(null);
      }
    } finally { setBusyConvAction(false); }
  }, [unlinkConv, busyConvAction]);

  const handleArchiveConv = useCallback(async () => {
    if (!archiveConv || busyConvAction || !project) return;
    setBusyConvAction(true);
    try {
      const r = await apiFetch(`/api/conversations/${project.business_id}/${archiveConv.id}/archive`, { method: 'POST' });
      if (r.ok) {
        setConvs(prev => prev.filter(c => c.id !== archiveConv.id));
        setArchiveConv(null);
      }
    } finally { setBusyConvAction(false); }
  }, [archiveConv, busyConvAction, project]);

  // 외부 클릭 시 ⋮ 메뉴 닫기
  useEffect(() => {
    if (convMenuFor === null) return;
    const onClick = () => setConvMenuFor(null);
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [convMenuFor]);

  // ★ 2026-09-01 (Irene: "프로젝트>문서에서 편집이 임시저장된 다음 닫혀버려")
  //   이 load 는 소켓 broadcast·복귀 때도 불린다. 그런데 첫 줄에서 페이지 전체 `loading` 을 켜고
  //   아래 렌더 가드가 화면을 통째로 "로드 중…" 으로 갈아치웠다 —
  //   그 안에서 편집 중이던 PostsPage 가 **언마운트**돼 편집 내용·모드가 사라졌다.
  //   기존 문서를 고치면 자동저장 PUT 이 `post:updated` 를 쏘고(routes/posts.js:903),
  //   그 이벤트를 이 페이지가 받아 자기 자신을 리로드했다 — **내 저장이 내 편집창을 죽였다**.
  //   (신규 draft 는 broadcast 를 안 해서 재현되지 않았다. "기존 문서만" 인 이유가 이것이다.)
  //   → 배경 갱신은 silent: 화면을 바꾸지 않고 데이터만 새로 받는다.
  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!projectId) return;
    const silent = opts?.silent === true;
    if (!silent) setLoading(true);
    try {
      // ★ 프로젝트 본체는 **응답 객체**로 받는다 — 여태 곧바로 .json() 해서 404·403·500 이
      //   전부 `if (pr.success)` 의 else 없음으로 사라졌다. 그 결과 없는/권한 없는 프로젝트를
      //   열면 화면이 **아무 말도 하지 않았다** (2026-08-30).
      const [prRes, cr, tr, ir, nr] = await Promise.all([
        apiFetch(`/api/projects/${projectId}`),
        apiFetch(`/api/projects/${projectId}/conversations`).then(r => r.json()),
        apiFetch(`/api/projects/${projectId}/tasks`).then(r => r.json()).catch(() => ({ data: [] })),
        apiFetch(`/api/projects/${projectId}/issues`).then(r => r.json()).catch(() => ({ data: [] })),
        apiFetch(`/api/projects/${projectId}/notes`).then(r => r.json()).catch(() => ({ data: [] })),
      ]);
      // ★ 배경 갱신이 실패했다고 이미 그려진 화면을 지우지 않는다. 순단·429·토큰 회전 한 번에
      //   프로젝트 화면이 "찾을 수 없습니다" 로 바뀌면 편집 중이던 글까지 함께 사라진다.
      //   실패를 화면으로 알리는 것은 **처음 열 때**의 책임이다(그때는 보여줄 것이 없다).
      const failed = (st: DetailStatus) => { if (!silent) { setDetailStatus(st); setProject(null); } };
      if (prRes.status === 404) { failed('not_found'); return; }
      if (prRes.status === 403) { failed('forbidden'); return; }
      if (!prRes.ok) { failed('error'); return; }
      const pr = await prRes.json().catch(() => null);
      if (!pr || pr.success === false) { failed('error'); return; }
      // ★ 2026-09-11 (WORKSPACE_SCOPE_DESIGN Q6) — 서버는 프로젝트 **자기** 워크스페이스 권한만 본다.
      //   옛 탭·딥링크로 다른 워크스페이스 프로젝트가 열리면 지금 워크스페이스 안에 남의 프로젝트가 그려졌다.
      if (pr.success && isOtherWorkspace(pr.data?.business_id, authUser?.business_id)) {
        if (!silent) { setOtherWsBizId(Number(pr.data.business_id)); setDetailStatus('other_workspace'); setProject(null); }
        return;
      }
      if (pr.success) {
        setDetailStatus('ready');
        setProject(pr.data);
        // 비즈니스 멤버 후보 로드 (멤버 추가 드롭다운용)
        if (pr.data.business_id) {
          const [mr, cr] = await Promise.all([
            apiFetch(`/api/businesses/${pr.data.business_id}/members`).then(r => r.json()).catch(() => null),
            apiFetch(`/api/clients/${pr.data.business_id}`).then(r => r.json()).catch(() => null),
          ]);
          // 사이클 P8 — Cue (is_ai=true) 도 팀원으로 노출. 업무 자동 실행 가능.
          // 초대 대기 행(user_id NULL)은 아직 사람이 아니다 — 누르면 addMember(null) 이었다(2026-11-12). Cue 는 그대로.
          if (mr?.success) setBizMembers((mr.data || []).filter((m: BizMember) => isPickableRow(m as never, true)));
          if (cr?.success) setBizClients(cr.data || []);
        }
      }
      if (cr.success) setConvs(cr.data || []);
      // 이 프로젝트에 걸린 메일 스레드가 있는지 (버튼 잠금 판정용). 실패하면 null 유지 = 안 잠근다.
      if (pr?.data?.business_id) {
        apiFetch(`/api/businesses/${pr.data.business_id}/email-threads?project_id=${projectId}&limit=1`)
          .then(r => (r.ok ? r.json() : null))
          .then(j => {
            if (!j || j.success === false) return;
            const n = j.pagination?.total ?? (Array.isArray(j.data) ? j.data.length : null);
            if (typeof n === 'number') setMailCount(n);
          })
          .catch(() => { /* 모르면 잠그지 않는다 */ });
      }
      if (tr.success) setTasks(tr.data || []);
      if (ir.success) setIssues(ir.data || []);
      if (nr.success) setNotes(nr.data || []);
    } finally { if (!silent) setLoading(false); }
  }, [projectId]);

  // 고객을 막 추가했으면 — 새 고객 줄이 아무 방에도 안 들어갔고(수락하면 들어갈 방도 없고) 고객방이 있으면 고르기 상자를 연다.
  //   추가는 방을 새로 만들지 않는다(docs/CUSTOMER_ROOM_CREATION_DESIGN.md §2). 판정은 서버가 준 chat_rooms·chat_room_on_accept.
  useEffect(() => {
    const before = clientIdsBeforeAddRef.current;
    if (!before || !project?.projectClients) return;
    const added = project.projectClients.find((x) => !before.has(x.id));
    if (!added) return;
    clientIdsBeforeAddRef.current = null;
    const managedOnly = !added.contact_user_id && (added.client_status === 'managed' || added.client_status === 'prospect');
    if (managedOnly || (added.chat_rooms || []).length > 0 || added.chat_room_on_accept) return;
    if (!convs.some((cv) => cv.channel_type === 'customer')) return;
    setClientRoomPickFor({ pcId: added.id, clientId: added.client_id ?? null, name: added.contact_name });
  }, [project?.projectClients, convs]);

  useEffect(() => { load(); }, [load]);

  // 내 즐겨찾기(별) — 대화방 별과 같은 방식: 낙관 반영 → 저장 → 실패면 되돌린다.
  const togglePin = useCallback(async (next: boolean) => {
    const prevVal = project?.my_pinned_at ?? null;
    setProject((prev) => (prev ? { ...prev, my_pinned_at: next ? new Date().toISOString() : null } : prev));
    const ok = await setProjectPinned(Number(projectId), next);
    if (!ok) setProject((prev) => (prev ? { ...prev, my_pinned_at: prevVal } : prev));
  }, [project?.my_pinned_at, projectId]);
  // 내 다른 기기·탭에서 이 프로젝트 별이 바뀌면 별만 다시 읽는다(서버는 신호만 — user:<id> 방).
  useEffect(() => {
    if (!projectId) return undefined;
    return onSocket<{ project_id: number | null }>(PROJECT_PREF_EVENT, async (d) => {
      if (d?.project_id == null || Number(d.project_id) !== Number(projectId)) return;   // 순서 신호(null)는 별과 무관
      try {
        const j = await (await apiFetch(`/api/projects/${projectId}`)).json();
        if (j?.success) setProject((prev) => (prev ? { ...prev, my_pinned_at: j.data.my_pinned_at ?? null } : prev));
      } catch { /* 다음 신호·탭 복귀 때 다시 읽는다 */ }
    });
  }, [projectId]);

  // N+39-2 — 실시간 동기화 (CLAUDE.md 16번) + PWA visibility 안전망
  const projectBizId = project?.business_id;
  useVisibilityRefresh(useCallback(() => { void load({ silent: true }); }, [load]));
  // 고객 업무 흐름 «지금 여기 · 다음 할 일» (2026-12-07 · docs/CUSTOMER_FLOW_CONNECT_DESIGN.md) — 내부 사람만(고객은 서버도 404)
  const flow = useFlow(!isClient && projectId ? () => getProjectFlow(Number(projectId)) : null, [projectId, isClient]);
  useEffect(() => {
    if (!projectBizId || !projectId) return;
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; void load({ silent: true }); }, 250);
    };
    // 운영 #48 — task 변경은 전체 reload(=리프레시·위치 점프) 대신 in-place merge (§16(c) 작은 list).
    //   project_id 가 이 프로젝트면 upsert, 다른 프로젝트로 이관됐으면 이 리스트에서 제거(#42 실시간 반영).
    const upsertTask = (task: TaskRow) => {
      if (!task || task.id == null) return;
      if (task.project_id != null && Number(task.project_id) !== Number(projectId)) {
        setTasks((prev) => prev.filter((t) => t.id !== task.id));
        return;
      }
      setTasks((prev) => (prev.some((t) => t.id === task.id)
        ? prev.map((t) => (t.id === task.id ? { ...t, ...task } : t))
        : [task, ...prev]));
    };
    joinRoom(`business:${Number(projectBizId)}`);
    joinRoom(`project:${Number(projectId)}`);
    const offTaskNew = onSocket('task:new', upsertTask);
    const offTaskUpd = onSocket('task:updated', upsertTask);
    const offTaskDel = onSocket('task:deleted', (meta: { id: number }) => setTasks((prev) => prev.filter((t) => t.id !== meta?.id)));
    const offNoteNew = onSocket('note:new', debouncedReload);
    const offIssueNew = onSocket('issue:new', debouncedReload);
    // ★ post:* 는 듣지 않는다 (2026-09-01). 이 페이지는 **문서 데이터를 한 줄도 렌더하지 않는다** —
    //   문서 목록·상세는 안에 얹힌 PostsPage 가 자기 소켓으로 직접 갱신한다(components/Docs/PostsPage.tsx).
    //   그런데 여태 문서가 저장될 때마다 프로젝트·대화·업무·이슈·메모·멤버·고객을 **전부 다시 불렀다**.
    //   실측(글 쓰는 60초): 분당 130건 중 80건이 이 재조회였고, 그것이 편집창을 죽인 그 반응이었다.
    //   되살릴 일이 생긴다면 — 이 페이지가 문서에서 파생된 값을 그리게 됐을 때만이다.
    // 고객 초대 수락/변경 실시간 반영 (참여 고객 리스트 즉시 갱신)
    const offClientUpd = onSocket('client:updated', debouncedReload);
    const offProjClientUpd = onSocket('project_client:updated', debouncedReload);
    // 역할 이름 변경·삭제는 이 프로젝트 멤버 역할 글자도 바꾼다(services/memberRoles) — 다시 읽는다.
    const offRoleUpd = onSocket('member_role:updated', debouncedReload);
    // 이 프로젝트의 이름·기간·상태가 다른 곳(다른 사람·AI 앱·종료)에서 바뀌면 다시 읽는다 — 다른 프로젝트 신호는 거른다.
    const offProjUpd = onSocket('project:updated', (d: { id?: number }) => {
      if (d?.id == null || Number(d.id) === Number(projectId)) debouncedReload();
    });
    return () => {
      if (pending) window.clearTimeout(pending);
      leaveRoom(`business:${Number(projectBizId)}`);
      leaveRoom(`project:${Number(projectId)}`);
      offTaskNew(); offTaskUpd(); offTaskDel();
      offNoteNew(); offIssueNew();
      offClientUpd(); offProjClientUpd(); offRoleUpd(); offProjUpd();
    };
  }, [projectBizId, projectId, load]);


  // ── 멤버 관리 (bulk PUT) ──
  const saveMembers = async (next: { user_id: number; role: string | null; is_pm?: boolean; User?: { id: number; name: string; display_name?: string | null }}[]) => {
    if (!project) return;
    setProject(prev => prev ? { ...prev, projectMembers: next } : prev);
    // 실패를 삼키지 않는다 (#147) — 옛 코드는 catch {} 로 조용히 넘겨서, 저장이 안 돼도
    // 화면은 낙관적 갱신 그대로였다. 이제 throw 해서 호출부(자동저장 뱃지)가 ! 를 띄운다.
    const r = await apiFetch(`/api/projects/${projectId}/members`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ members: next.map(m => ({ user_id: m.user_id, role: m.role || null, is_pm: !!m.is_pm })) }),
    });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.success) throw new Error(j?.message || `members save failed: ${r.status}`);
    // ★ 저장 응답은 GET 보다 **좁다** — `my_role_in_project`·`resolved_default_assignee` 가 없다.
    //   통째로 갈아끼우면 그 값이 화면에서 사라져 권한 표시(isClient 등)가 바뀐다.
    //   덮어쓰지 말고 덧입힌다 (2026-09-18 Q note 와 같은 계열).
    setProject((prev) => (prev ? { ...prev, ...j.data } : j.data));
  };
  // 뱃지가 없는 호출부(추가·삭제·PM 토글) — 실패를 삼키지 않는다: 서버 값으로 되돌리고 한 줄로 알린다
  const saveMembersOptimistic = (next: Parameters<typeof saveMembers>[0]) => {
    setMemberSaveErr(false);
    void saveMembers(next).catch(() => { setMemberSaveErr(true); void load({ silent: true }); });
  };

  // 이슈·메모 등록 (#148) — 옛 코드는 저장 경로가 onKeyDown 안에만 있어서 **Enter 없이는 저장이 불가능**했다
  // (버튼이 없으니 태블릿/모바일에선 등록 자체가 막힘). 버튼과 Enter 가 같은 함수를 지나게 한다.
  const submitIssue = useCallback(async () => {
    const body = newIssue.trim();
    if (!body || submittingRef.current) return;
    submittingRef.current = true; setSubmitting(true);
    try {
      const r = await apiFetch(`/api/projects/${projectId}/issues`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body }),
      });
      const j = await r.json();
      if (j.success) { setIssues(prev => [j.data, ...prev]); setNewIssue(''); }
    } finally { submittingRef.current = false; setSubmitting(false); }
  }, [newIssue, projectId]);

  const submitNote = useCallback(async () => {
    const body = newNote.trim();
    if (!body || submittingRef.current) return;
    submittingRef.current = true; setSubmitting(true);
    try {
      const r = await apiFetch(`/api/projects/${projectId}/notes`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body, visibility: newNoteVis }),
      });
      const j = await r.json();
      if (j.success) { setNotes(prev => [j.data, ...prev]); setNewNote(''); }
    } finally { submittingRef.current = false; setSubmitting(false); }
  }, [newNote, newNoteVis, projectId]);

  // Enter 는 편의 경로일 뿐 — 한글 조합 중(isComposing)엔 발동하지 않는다
  const onEnterSubmit = (fn: () => void) => (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || (e.nativeEvent as unknown as { isComposing?: boolean }).isComposing) return;
    e.preventDefault();
    fn();
  };

  // #167 — 상세정보 탭이 편집 캔버스(ProjectCanvas)를 직접 렌더하므로 옛 읽기전용 전략요약(#148)은 제거.
  const addMember = (userId: number) => {
    const existing = project?.projectMembers || [];
    if (existing.some(m => m.user_id === userId)) return;
    const bm = bizMembers.find(b => b.user_id === userId);
    if (!bm?.user) return;
    // 역할 = 그 사람의 «기본 역할»(설정 > 멤버). 없으면 비움(옛 '팀원' 고정 폐기 — docs/MEMBER_ROLES_DESIGN.md)
    // 저장이 끝난 뒤에 묻는다 — 서버가 «자동 참여» 방에 넣은 뒤라야 그 방을 «이미 들어감» 으로 보여 줄 수 있다
    setMemberSaveErr(false);
    setChatPickFor(null);
    const name = bm.user.display_name || bm.user.name;
    void saveMembers([...existing, { user_id: userId, role: bm.default_role || null, is_pm: false, User: { id: bm.user.id, name: bm.user.name, display_name: bm.user.display_name ?? null } }])
      .then(() => { if (hasPickableRooms(convs)) setChatPickFor({ userId, name }); })
      .catch(() => { setMemberSaveErr(true); void load({ silent: true }); });
    setAddMemberOpen(false);
  };
  const removeMember = (userId: number) => {
    const existing = project?.projectMembers || [];
    saveMembersOptimistic(existing.filter(m => m.user_id !== userId));
  };
  // 역할 입력만 자동저장 뱃지를 받는다 → 실패를 그대로 올린다 (await + throw)
  const updateMemberRole = (userId: number, role: string | null) => {
    const existing = project?.projectMembers || [];
    return saveMembers(existing.map(m => m.user_id === userId ? { ...m, role } : m));
  };
  const togglePm = (userId: number) => {
    if (!project) return;
    // 프로젝트 생성자는 항상 PM — 해제 불가 (서버에서도 강제)
    if (userId === project.owner_user_id) return;
    const existing = project.projectMembers || [];
    saveMembersOptimistic(existing.map(m => m.user_id === userId ? { ...m, is_pm: !m.is_pm } : m));
  };


  // 진행 중 ↔ 일시 중지 — 사유 한 줄을 같이 받아 상태 이력에 남긴다.
  //   완료(closed)는 되돌리기 어려워 별도 확인 모달을 이미 거친다(거기에도 같은 사유 칸을 넣었다).
  const performStatusChange = async () => {
    if (!statusChangeTo) return;
    setStatusSaving(true);
    try {
      const res = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: statusChangeTo, status_note: statusNote.trim() || undefined }),
      });
      // apiFetch 는 throw 하지 않는다 — res.ok 를 안 보면 403 도 성공처럼 지나간다
      if (!res.ok) return;
      setProject(prev => (prev ? { ...prev, status: statusChangeTo } as ProjectDetail : prev));
      setStatusChangeTo(null);
      setStatusNote('');
      void loadStatusHistory();   // 방금 남긴 사유가 바로 보이게
    } finally { setStatusSaving(false); }
  };

  const performCloseProject = async () => {
    if (!project) return;
    setClosing(true);
    try {
      // 1) 체크된 고객은 각자 DELETE /api/projects/:id/clients/:clientId (프로젝트에서만 제거)
      for (const pcId of clientsToRemove) {
        await apiFetch(`/api/projects/${projectId}/clients/${pcId}`, { method: 'DELETE' });
      }
      // 2) 프로젝트 status=closed → 대화도 자동 archived (백엔드 cascade)
      const sr = await apiFetch(`/api/projects/${projectId}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'closed', status_note: statusNote.trim() || undefined }),
      });
      if (!sr.ok) return;  // owner-only(403) 등 거절 시 closed 표시 금지 + 모달 유지(거짓 종료 방지)
      setProject((prev) => prev ? {
        ...prev, status: 'closed',
        projectClients: (prev.projectClients || []).filter((c) => !clientsToRemove.has(c.id)),
      } : prev);
      setClientsToRemove(new Set());
      setStatusNote('');
      setCloseModalOpen(false);
      void loadStatusHistory();   // 방금 남긴 사유가 바로 보이게
    } finally { setClosing(false); }
  };

  const sortedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
      const as = a.start_date || a.due_date || '9999-12-31';
      const bs = b.start_date || b.due_date || '9999-12-31';
      return as.localeCompare(bs);
    });
  }, [tasks]);

  // 멤버 이름을 누르면 사람 카드(이메일·1:1 메시지·명함 — components/Common/usePersonPopover)
  const { openPerson, personNode } = usePersonPopover(project?.business_id);
  if (!projectId) return <PageShell title="Error"><Empty>{t('error.invalidUrl', '잘못된 주소')}</Empty></PageShell>;
  // ★ 보여줄 것이 아직 없을 때만 로딩 화면. 이미 그려진 페이지를 스피너로 덮으면
  //   그 안의 편집기·스크롤·열어둔 패널이 언마운트로 전부 날아간다.
  if (loading && !project) return <PageShell title={t('loading', '로드 중...')}><Empty>{t('loading', '로드 중...')}</Empty></PageShell>;
  // ★ 못 불러온 것 — 여태는 아무 말도 없이 빈 화면이었다 (2026-08-30).
  if (!project && (detailStatus === 'not_found' || detailStatus === 'forbidden' || detailStatus === 'error' || detailStatus === 'other_workspace')) {
    return (
      <PageShell title={t('project', '프로젝트') as string}>
        <DetailFallback status={detailStatus} businessId={otherWsBizId} onRetry={() => load()} onBack={() => navigate('/projects')} />
      </PageShell>
    );
  }
  if (!project) return <PageShell title="Not found"><Empty>{t('error.notFound', '프로젝트를 찾을 수 없습니다')}</Empty></PageShell>;

  return (
    <PageShell
      title={project.name}
      titleAside={!isClient && flow.data ? (
        <FlowStrip data={flow.data} variant="inline" businessId={Number(project.business_id)}
          onIntent={(it) => { if (it === 'close_project') setCloseModalOpen(true); }}
          onChanged={() => { void flow.reload(); }} />
      ) : undefined}
      actions={
        <HeaderActions>
          {/* 내 즐겨찾기(별) — 목록 카드·Q talk 대화방과 같은 별(공용 StarToggle). 켜면 프로젝트 목록·고르는 칸에서 맨 위. */}
          <StarToggle pinned={!!project.my_pinned_at} onToggle={(next) => { void togglePin(next); }}
            data-testid="project-detail-star"
            labelOn={t('star.on', '즐겨찾기') as string} labelOff={t('star.off', '즐겨찾기 해제') as string} />
          {/* 소통 창구로 바로 — 채팅과 메일이 PlanQ 의 두 창구다. 프로젝트에서 한 번에 건너간다. */}
          {/* ★ 없는 곳으로 보내지 않는다 (Irene 2026-08-31):
              "채팅방이 없다면서 프로젝트 채팅 누르면 채팅 메뉴로 가서 없는 건지 아닌지 알수없게 해.
               가기 전부터 프로젝트에서 없다고 알려야지."
              연결된 채팅방이 0이면 누를 수 없게 하고, **왜 못 누르는지**를 그 자리에서 말한다. */}
          <HeaderBtn type="button" disabled={convs.length === 0}
            data-testid="project-open-chat"
            title={(convs.length === 0
              ? t('header.openChatNone', '연결된 채팅방이 없습니다')
              : t('header.openChat', '프로젝트 채팅')) as string}
            onClick={() => { if (convs.length > 0) navigate(`/talk?project=${projectId}`); }}>
            {t('header.openChat', '프로젝트 채팅')}
            {convs.length === 0 && <BtnNone>{t('header.none', '없음')}</BtnNone>}
          </HeaderBtn>
          <HeaderBtn type="button" disabled={mailCount === 0}
            data-testid="project-open-mail"
            title={(mailCount === 0
              ? t('header.openMailNone', '이 프로젝트에 연결된 메일이 없습니다')
              : t('header.openMail', '프로젝트 메일')) as string}
            onClick={() => { if ((mailCount ?? 1) > 0) navigate(`/mail?folder=all&project=${projectId}`); }}>
            {t('header.openMail', '프로젝트 메일')}
            {mailCount === 0 && <BtnNone>{t('header.none', '없음')}</BtnNone>}
          </HeaderBtn>
          {/* 외부 열람 링크 (설계 확정·1차 구현 2026-09-05, docs/PROJECT_EXTERNAL_VIEW_DESIGN.md).
              고객(client)에게는 보이지 않는다 — 고객이 스스로 외부 링크의 문을 열면 안 된다
              (서버도 403 으로 막지만, 누를 수 있는 버튼을 두지 않는 것이 먼저다). */}
          {!isClient && project?.business_id && (
            <ProjectShareLinkButton
              projectId={Number(projectId)}
              projectName={project?.name || ''}
              businessId={Number(project.business_id)}
              clients={(project.projectClients || []).filter((c) => c.client_id).map((c) => ({ id: Number(c.client_id), name: c.contact_name }))}
              overviewThin={!(project.description || '').trim() && !project.start_date && !project.end_date}
            />
          )}
        </HeaderActions>
      }
      /* ★ 2026-09-07 (Irene: "프로젝트 들어간 다음 뒤로가기 안나와") — 여태 "← 목록" 이
         액션 줄 **맨 끝**에 있었다. 폰에서 PageShell 은 액션을 헤더 아래 자기 줄로 내리는데,
         그 줄이 가로로 흘러 맨 끝(=뒤로가기)이 화면 밖에 남았다. 제목 왼쪽으로 옮긴다. */
      onBack={() => navigate('/projects')}
      backLabel={t('backToList', '목록') as string}
      hideHeader={head.collapsed}
    >
      {head.collapsed ? <ProjectHeadCollapsedBar projectName={project.name} section={head.section} onExpand={head.expand} /> : (
      <TabBar>
        {/* ★ 탭 순서 — Irene 2026-09-13 지시 그대로:
            개요 · 업무 · 문서 · 노트 · 파일 · 정보 · 보고서 · 히스토리 · 거래 · 고객 · 상세정보 · 설정
            + 2026-10-07 #461 «일정» 을 업무 다음에(Irene: "프로젝트 탭에 일정도 나와야")
            + 2026-10-27 «고객» 탭을 없애고 참여 고객 카드를 «설정» 의 프로젝트 멤버 옆으로(Irene: "멤버랑 같이 추가하게 … 따로 있는게 이상해")
            (만드는 것 → 쌓이는 것 → 보는 것 → 관리 순이다) */}
        {/* 고객(client)은 협업 탭만 — 캔버스(내부 전략·403)·고객목록·거래·보고서·상세는 숨김 (권한 매트릭스 detail-only) */}
        {(['dashboard', 'tasks', 'calendar', 'docs', 'notes', 'files', 'info', 'report', 'history', 'transactions', 'details', 'settings'] as TabKey[])
          .filter((k) => !(isClient && CLIENT_HIDDEN_TABS.includes(k)))
          .map((k) => (
          <Tab key={k} $active={tab === k} data-testid={`project-tab-${k}`} onClick={() => setTab(k)}>
            {t(`tab.${k}`)}
          </Tab>
        ))}
        {pinnedDocIds.map(id => {
          const tabKey = `doc-${id}` as TabKey;
          const label = pinnedDocLabels[id] || `#${id}`;
          return (
            <Tab key={tabKey} $active={tab === tabKey} onClick={() => setTab(tabKey)} title={label}>
              📄 {label.length > 14 ? label.slice(0, 14) + '…' : label}
            </Tab>
          );
        })}
        {head.canCollapse && <ProjectHeadCollapseBtn onCollapse={head.collapse} />}
      </TabBar>
      )}

      <Suspense fallback={<TabFallback>{t('common.loading', '불러오는 중…')}</TabFallback>}>
      {/* #167 — 개요 탭은 보기 전용. 편집(전략·지표·추진과제·프로젝트 연결)은 상세정보 탭 한 곳. */}
      {tab === 'dashboard' && !isClient && (
        <ProjectTabPane data-testid="project-tab-body-dashboard">
          {/* 운영 #339 — "그리고 개요에 표시되게 하고". 설명은 설정 안에만 있어서, 정작 프로젝트를
              열었을 때 "이게 무슨 일인지" 가 어디에도 안 보였다. 편집은 종전대로 설정 한 곳(단일 원천),
              여기서는 읽기 전용으로 보여주기만 한다. 비어 있으면 아무것도 그리지 않는다. */}
          {!!(project.description || '').trim() && (
            <OverviewDesc>{project.description}</OverviewDesc>
          )}
          <ProjectCanvas projectId={projectId} businessId={project.business_id} readOnly />
        </ProjectTabPane>
      )}

      {tab === 'tasks' && (
        <ProjectTabPane data-testid="project-tab-body-tasks"><TasksTab
          projectId={projectId}
          businessId={project.business_id}
          projectName={project.name}
          tasks={sortedTasks as unknown as import('./TasksTab').TaskRow[]}
          onRefresh={load}
        /></ProjectTabPane>
      )}

      {tab === 'info' && (
        <ProjectTabPane data-testid="project-tab-body-info">
          <KnowledgePage key={projectId} embedded mode="project" projectId={projectId} businessIdOverride={project.business_id} />
        </ProjectTabPane>
      )}

      {tab === 'settings' && (
        <>
        <InfoBody data-testid="project-tab-body-settings">
          <Card>
            <CardTitle>{t('section.editInfo', '기본 정보')}</CardTitle>
            <EditGrid>
              <EditField>
                <EditLabel>{t('edit.projectName', '프로젝트명')}</EditLabel>
                <AutoSaveField
                  type="input"
                  onSave={async () => {
                    const v = nameDraft.trim();
                    if (!v || v === project.name) return;   // 빈 이름 저장 금지 (옛 onBlur 규칙 보존)
                    await saveProject({ name: v });
                  }}
                >
                  <EditInput value={nameDraft} onChange={e => setNameDraft(e.target.value)} />
                </AutoSaveField>
              </EditField>
              <EditField>
                <EditLabel>{t('edit.client', '고객사')}</EditLabel>
                <AutoSaveField
                  type="input"
                  onSave={async () => {
                    const v = clientCompanyDraft.trim();
                    if ((project.client_company || '') === v) return;
                    await saveProject({ client_company: v || null });
                  }}
                >
                  <EditInput value={clientCompanyDraft} onChange={e => setClientCompanyDraft(e.target.value)} />
                </AutoSaveField>
              </EditField>
              <EditField>
                <EditLabel>{t('edit.type', '타입')}</EditLabel>
                <ActionAutoSave type="select" save={saveProject}>
                  {fire => (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <TypeBtn2 $active={project.project_type === 'fixed'} onClick={() => {
                        if (project.project_type === 'fixed') return;
                        fire({ project_type: 'fixed' });
                      }}>{t('edit.typeFixed', '일시 프로젝트')}</TypeBtn2>
                      <TypeBtn2 $active={project.project_type === 'ongoing'} onClick={() => {
                        if (project.project_type === 'ongoing') return;
                        fire({ project_type: 'ongoing' });
                      }}>{t('edit.typeOngoing', '지속 구독')}</TypeBtn2>
                    </div>
                  )}
                </ActionAutoSave>
              </EditField>
              <EditField>
                <EditLabel>{t('edit.kind', '구분')}</EditLabel>
                <ActionAutoSave type="select" save={saveProject}>
                  {fire => (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <TypeBtn2 $active={(project.kind ?? 'client') === 'client'} onClick={() => {
                        if ((project.kind ?? 'client') === 'client') return;
                        fire({ kind: 'client' });
                      }}>{t('edit.kindClient', '고객 프로젝트')}</TypeBtn2>
                      <TypeBtn2 $active={project.kind === 'internal'} onClick={() => {
                        if (project.kind === 'internal') return;
                        fire({ kind: 'internal' });
                      }}>{t('edit.kindInternal', '내부 프로젝트')}</TypeBtn2>
                    </div>
                  )}
                </ActionAutoSave>
                <EditHint>{t('edit.kindHint', '내부 = 자체 투자(비청구). 수익성 통계에서 제외되고 "내부 투자"로 별도 집계됩니다.')}</EditHint>
              </EditField>
              {/* 공개 범위 (2026-10-16) — 바꾸는 것은 관리자·PM 만(서버 PUT 과 같은 술어). 나머지에겐 값만 보인다. */}
              <EditField>
                <EditLabel>{t('edit.visibility', '공개 범위')}</EditLabel>
                <ActionAutoSave type="select" save={saveProject}>
                  {fire => (
                    <div style={{ display: 'flex', gap: 6 }} data-testid="project-visibility">
                      <TypeBtn2 type="button" disabled={!canSetVisibility} $active={(project.visibility ?? 'members') === 'members'} onClick={() => {
                        if ((project.visibility ?? 'members') === 'members') return;
                        fire({ visibility: 'members' });
                      }}>{t('edit.visibilityMembers', '참여 멤버만')}</TypeBtn2>
                      <TypeBtn2 type="button" disabled={!canSetVisibility} $active={project.visibility === 'workspace'} onClick={() => {
                        if (project.visibility === 'workspace') return;
                        fire({ visibility: 'workspace' });
                      }}>{t('edit.visibilityWorkspace', '전체 공개')}</TypeBtn2>
                    </div>
                  )}
                </ActionAutoSave>
                <EditHint>{canSetVisibility
                  ? t('edit.visibilityHint', '참여 멤버만 = 프로젝트 멤버와 관리자만 이 프로젝트와 업무·일정·문서를 봅니다. 전체 공개 = 워크스페이스 멤버 모두에게 보입니다.')
                  : t('edit.visibilityHintReadonly', '공개 범위는 관리자나 PM 만 바꿀 수 있습니다.')}</EditHint>
              </EditField>
              <EditField>
                <EditLabel>{t('edit.status', '상태')}</EditLabel>
                <ActionAutoSave type="select" save={saveProject}>
                  {() => (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <TypeBtn2 $active={project.status === 'active'} onClick={() => {
                        if (project.status === 'active') return;
                        setStatusNote(''); setStatusChangeTo('active');
                      }}>{t('edit.statusActive', '진행 중')}</TypeBtn2>
                      <TypeBtn2 $active={project.status === 'paused'} onClick={() => {
                        if (project.status === 'paused') return;
                        setStatusNote(''); setStatusChangeTo('paused');
                      }}>{t('edit.statusPaused', '일시 중지')}</TypeBtn2>
                      {/* 완료는 되돌리기 어려운 전이 — 확인 모달을 거친다 (자동저장 대상 아님) */}
                      <TypeBtn2 $active={project.status === 'closed'} onClick={() => {
                        if (project.status !== 'closed') setCloseModalOpen(true);
                      }}>{t('edit.statusClosed', '완료')}</TypeBtn2>
                    </div>
                  )}
                </ActionAutoSave>
              </EditField>
              <EditField>
                <EditLabel>{t('edit.period', '기간')}</EditLabel>
                <ActionAutoSave type="select" save={saveProject}>
                  {fire => (
                    <>
                      <EditDateRangeTrigger ref={periodAnchorRef} type="button"
                        onClick={() => setPeriodPickerOpen(v => !v)}>
                        {(project.start_date || project.end_date) ?
                          (project.project_type === 'fixed'
                            ? `${formatDay(project.start_date?.slice(0, 10), { year: 'always' }) || t('info.noValue', '—')} ~ ${formatDay(project.end_date?.slice(0, 10), { year: 'always' }) || t('info.noValue', '—')}`
                            : project.start_date?.slice(0, 10) || t('info.noValue', '—'))
                          : <DatePH>{t('edit.periodPlaceholder', '기간 선택')}</DatePH>}
                      </EditDateRangeTrigger>
                      {periodPickerOpen && (
                        <CalendarPicker
                          isOpen anchorRef={periodAnchorRef}
                          startDate={project.start_date?.slice(0, 10) || ''}
                          endDate={project.end_date?.slice(0, 10) || project.start_date?.slice(0, 10) || ''}
                          singleMode={project.project_type === 'ongoing'}
                          onRangeSelect={(s, e) => {
                            const patch: Record<string, string | null> = { start_date: s || null };
                            if (project.project_type === 'fixed') patch.end_date = e || null;
                            fire(patch);
                          }}
                          onClose={() => setPeriodPickerOpen(false)}
                        />
                      )}
                    </>
                  )}
                </ActionAutoSave>
              </EditField>
              <EditField style={{ gridColumn: '1 / -1' }}>
                <EditLabel>{t('edit.color', '색상')}</EditLabel>
                <ActionAutoSave type="list" save={saveProject}>
                  {fire => (
                    <ColorRow>
                      {PROJECT_COLORS.map(c => (
                        <ColorSwatch key={c} type="button" $active={(project.color || '').toLowerCase() === c.toLowerCase()}
                          style={{ background: c }}
                          title={c}
                          onClick={() => fire({ color: c })} />
                      ))}
                    </ColorRow>
                  )}
                </ActionAutoSave>
                <HexRow>
                  <HexPreview style={{ background: project.color || '#E2E8F0' }} />
                  <ActionAutoSave type="select" save={saveProject}>
                    {fire => (
                      <HexNativePicker
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(project.color || '') ? (project.color as string) : '#14B8A6'}
                        onChange={e => fire({ color: e.target.value })}
                        title={t('edit.colorPicker', '색상 선택기') as string}
                        aria-label={t('edit.colorPicker', '색상 선택기') as string}
                      />
                    )}
                  </ActionAutoSave>
                  <AutoSaveField
                    type="input"
                    onSave={async () => {
                      let v = hexDraft.trim();
                      if (v && !v.startsWith('#')) v = '#' + v;
                      // 형식이 틀리면 저장하지 않고 원래 값으로 되돌린다 (옛 onBlur 규칙 보존)
                      if (v && !/^#[0-9a-fA-F]{6}$/.test(v)) { setHexDraft(project.color || ''); return; }
                      const next = v || null;
                      if ((project.color || null) === next) return;
                      await saveProject({ color: next });
                    }}
                  >
                    <HexInput
                      type="text"
                      maxLength={7}
                      placeholder="#RRGGBB"
                      value={hexDraft}
                      onChange={e => setHexDraft(e.target.value)}
                    />
                  </AutoSaveField>
                </HexRow>
              </EditField>
              <EditField style={{ gridColumn: '1 / -1' }}>
                <EditLabel>{t('edit.description', '설명')}</EditLabel>
                <ProjectDescriptionEditor
                  projectId={projectId}
                  initial={project.description || ''}
                  onSave={async (v) => {
                    const r = await apiFetch(`/api/projects/${projectId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ description: v || null }) });
                    if (!r.ok) throw new Error(`save failed: ${r.status}`);  // 실패 시 저장됨 표시 금지(saveProject 패턴)
                    setProject(prev => prev ? { ...prev, description: v || null } : prev);
                  }}
                />
              </EditField>
            </EditGrid>
          </Card>
          <SettingsSideCol>{/* 2026-12-15 멤버·고객·채팅방을 오른쪽 한 칸에 붙인다 — 그리드 칸에 따로 넣으면 기본 정보 높이로 늘어 빈칸 */}
          <Card>
            <CardTitle>{t('section.members', '프로젝트 멤버')} <small>{(project.projectMembers || []).length}</small></CardTitle>
            {(project.projectMembers || []).length === 0 ? <Dim>{t('members.empty', '멤버가 없습니다')}</Dim> : (
              <MemberList>
                {(project.projectMembers || []).map(m => {
                  const isOwner = m.user_id === project.owner_user_id;
                  const isPm = isOwner || !!m.is_pm;
                  return (
                    <MemberRow key={m.user_id}>
                      <MemberName>
                        <PersonNameButton type="button" data-testid="project-member-name" onClick={(e) => openPerson(m.user_id, e.currentTarget)}>
                          {m.User?.display_name || m.User?.name || `user ${m.user_id}`}
                        </PersonNameButton>
                        {isOwner && <OwnerTag>{t('members.owner', '오너')}</OwnerTag>}
                        {isPm && !isOwner && <PmTag>PM</PmTag>}
                      </MemberName>
                      {/* 역할 — 워크스페이스 역할 사전에서 고르거나 그 자리에서 추가(사전에 생겨 다른 화면에도 보인다) */}
                      <ActionAutoSave
                        type="select"
                        style={{ flex: '0 0 150px', minWidth: 0 }}
                        save={async patch => { await updateMemberRole(m.user_id, (patch.role as string | null) || null); }}
                      >
                        {fire => (
                          <RolePicker bizId={project.business_id} dict={roleDict.dict} onDictAdd={roleDict.add}
                            value={m.role} disabled={isOwner || !canManageMembers}
                            placeholder={t('edit.rolePlaceholder', '역할') as string}
                            onManage={canManageRoles ? () => setRoleManageOpen(true) : undefined}
                            onChange={(v) => { if ((v || null) !== (m.role || null)) fire({ role: v }); }}
                            testId="project-member-role" />
                        )}
                      </ActionAutoSave>
                      {/* PM 체크박스 — 오너는 강제 체크 + disabled */}
                      <PmToggle
                        type="button"
                        $active={isPm}
                        disabled={isOwner || !canManageMembers}
                        onClick={() => togglePm(m.user_id)}
                        title={isOwner
                          ? (t('members.pmOwner', '프로젝트 생성자는 자동 PM') as string)
                          : (isPm
                              ? (t('members.pmOn', 'PM 해제') as string)
                              : (t('members.pmOff', 'PM 지정') as string))}
                        aria-pressed={isPm}
                      >
                        PM
                      </PmToggle>
                      {!isOwner && canManageMembers && (
                        <MemberRemoveBtn type="button" onClick={() => removeMember(m.user_id)} title={t('members.remove', '제거') as string}>×</MemberRemoveBtn>
                      )}
                    </MemberRow>
                  );
                })}
              </MemberList>
            )}
            {memberSaveErr && <Dim role="alert" data-testid="project-member-save-error">{t('members.saveFailed', '멤버 변경을 저장하지 못했습니다. 서버 값으로 되돌렸습니다.')}</Dim>}
            {!canManageMembers && !isClient && <Dim data-testid="project-member-owner-only">{t('members.ownerOnly', '프로젝트 멤버 추가·빼기는 워크스페이스 대표·관리자만 할 수 있습니다.')}</Dim>}
            {canManageMembers && chatPickFor && (project.projectMembers || []).some(m => m.user_id === chatPickFor.userId) && (
              <ProjectChatInvitePicker key={chatPickFor.userId} businessId={Number(project.business_id)}
                userId={chatPickFor.userId} userName={chatPickFor.name} convs={convs}
                onClose={() => setChatPickFor(null)} />
            )}
            {canManageMembers && (() => {
              const joined = new Set((project.projectMembers || []).map(m => m.user_id));
              const candidates = bizMembers.filter(b => !joined.has(b.user_id));
              if (candidates.length === 0) return <Dim style={{ marginTop: 6 }}>{t('members.noCandidates', '추가 가능한 워크스페이스 멤버가 없습니다')}</Dim>;
              return addMemberOpen ? (
                <AddMemberBox>
                  {/* 프로젝트 멤버 = 프로젝트 채팅 참여자(2026-11-16 서버가 같이 넣는다) — 따로 초대할 필요 없다고 알린다 */}
                  <Dim>{t('members.chatLinkHint', '추가하면 이 프로젝트의 채팅방 중 어디에 초대할지 고를 수 있습니다. «자동 참여» 가 켜진 채팅에는 바로 들어갑니다.')}</Dim>
                  {/* 20~30명이면 목록만으로는 못 찾는다 — 8명 넘으면 찾기 칸(문서 공동 편집자·메일 담당과 같은 규칙) */}
                  {candidates.length > 8 && (
                    <PickerFilter value={addMemberQuery} onChange={(e) => setAddMemberQuery(e.target.value)} autoFocus
                      data-testid="project-member-add-search"
                      placeholder={t('members.search', '이름·이메일로 찾기') as string}
                      aria-label={t('members.search', '이름·이메일로 찾기') as string} />
                  )}
                  <MemberCandidateList>
                    {candidates.filter(b => !addMemberQuery.trim()
                      || textMatches(`${b.user?.display_name || ''} ${b.user?.name || ''} ${b.user?.email || ''}`, addMemberQuery)).map(b => (
                      <MemberCandidateItem key={b.user_id} type="button" onClick={() => addMember(b.user_id)}>
                        {b.user?.display_name || b.user?.name || `user ${b.user_id}`}
                        {b.user?.email && <MemberEmail>{b.user.email}</MemberEmail>}
                      </MemberCandidateItem>
                    ))}
                  </MemberCandidateList>
                  <AddMemberCancelBtn type="button" onClick={() => { setAddMemberOpen(false); setAddMemberQuery(''); }}>{t('members.cancel', '취소')}</AddMemberCancelBtn>
                </AddMemberBox>
              ) : (
                <AddMemberLink type="button" onClick={() => setAddMemberOpen(true)}>+ {t('members.add', '멤버 추가')}</AddMemberLink>
              );
            })()}
          </Card>

          <Card>
            <CardTitle>{t('section.projClients', '참여 고객')} <small>{(project.projectClients || []).length}</small></CardTitle>
            {(project.projectClients || []).length === 0 ? <Dim>{t('clients.empty', '고객이 없습니다')}</Dim> : (
              <ClientList>
                {(project.projectClients || []).map(c => {
                  const joined = !!c.contact_user_id;
                  // 직접 관리(초대 없이 정보만) — 초대를 보낸 적이 없으니 «초대 대기»·재발송이 아니다
                  const managedOnly = !joined && (c.client_status === 'managed' || c.client_status === 'prospect');
                  const person = fromProjectClient(c);
                  return (
                    <ClientRow key={c.id} data-testid="project-client-row">
                      <ClientMain>
                        {c.client_id ? (
                          <ClientNameBtn type="button" onClick={() => setPanelClientId(Number(c.client_id))}
                            title={t('clients.openProfile', '고객 프로필 열기') as string}>
                            {c.contact_name}
                          </ClientNameBtn>
                        ) : <strong><PersonName userId={c.contact_user_id} bizId={project?.business_id} name={c.contact_name} /></strong>}
                        <PersonBasics person={person} inline />
                        <ClientChatState joined={joined} managedOnly={managedOnly} rooms={c.chat_rooms} onAccept={c.chat_room_on_accept}
                          canChoose={!isClient} onOpen={(id) => navigate(`/talk?conv=${id}`)}
                          onChoose={() => setClientRoomPickFor({ pcId: c.id, clientId: c.client_id ?? null, name: c.contact_name })} />
                        {clientRoomPickFor?.pcId === c.id && (
                          <ClientRoomPicker key={c.id} businessId={Number(project.business_id)} projectId={projectId}
                            projectName={project.name} pcId={c.id} clientId={c.client_id} clientName={c.contact_name}
                            onClose={(changed) => { setClientRoomPickFor(null); if (changed) void load({ silent: true }); }} />
                        )}
                      </ClientMain>
                      <ClientSide>
                      {!joined && !managedOnly && c.invited_at && (
                        <InviteSentAt title={t('clients.invitedAtTitle', '초대 발송 시각') as string}>
                          {t('clients.invitedAt', { defaultValue: '{{date}} 발송', date: formatDateTime(c.invited_at) })}
                        </InviteSentAt>
                      )}
                      <ClientStatusPill $joined={joined}
                        title={(joined ? t('clients.joinedTitle', '워크스페이스 사용자로 참여 중')
                          : managedOnly ? t('clients.managedTitle', '가입·초대 없이 정보만 관리하는 고객')
                          : t('clients.pendingTitle', '초대 발송 — 수락 대기 중')) as string}>
                        {joined ? t('clients.joined', '참여 중') : managedOnly ? t('clients.managed', '추가한 고객') : t('clients.pending', '초대 중')}
                      </ClientStatusPill>
                      {!joined && !managedOnly && c.contact_email && (
                        <ResendBtn type="button" disabled={resendingIds.has(c.id)}
                          onClick={() => resendProjectInvite(c.id)}>
                          {resentIds.has(c.id)
                            ? t('clients.resent', '발송됨')
                            : resendingIds.has(c.id)
                              ? t('clients.resending', '발송 중…')
                              : t('clients.resend', '재발송')}
                        </ResendBtn>
                      )}
                      <ClientDelBtn type="button" onClick={async () => {
                        const r = await apiFetch(`/api/projects/${projectId}/clients/${c.id}`, { method: 'DELETE' });
                        if ((await r.json()).success) {
                          setProject(prev => prev ? { ...prev, projectClients: (prev.projectClients || []).filter(x => x.id !== c.id) } : prev);
                        }
                      }}>×</ClientDelBtn>
                      </ClientSide>
                    </ClientRow>
                  );
                })}
              </ClientList>
            )}
            {/* 기존 워크스페이스 고객 연결 — **고객 id 로** 붙인다(이름·이메일로 다시 찾으면 계정 없는 고객이 한 줄 더 생겼다) */}
            {(() => {
              const joinedClientIds = new Set((project.projectClients || []).map((c) => c.client_id).filter(Boolean));
              // 보관된 고객은 붙일 수 없다(서버 409 client_archived) — 목록에서 뺀다
              const candidates = bizClients.filter((b) => !joinedClientIds.has(b.id) && b.status !== 'archived');
              if (candidates.length === 0) return null;
              return (
                <LinkClientBar>
                  <LinkClientLabel>{t('clients.linkExisting', '기존 고객 연결')}</LinkClientLabel>
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <PlanQSelect
                    size="sm" isClearable
                    placeholder={tc(CONNECT_PROMPT.clientPick) as string}
                    value={null}
                    onChange={async (opt) => {
                      const v = (opt as { value?: string } | null)?.value;
                      if (!v) return;
                      clientIdsBeforeAddRef.current = new Set((project.projectClients || []).map((x) => x.id));
                      const r = await apiFetch(`/api/projects/${projectId}/clients`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ client_id: Number(v) }),
                      });
                      const j = await r.json().catch(() => null);
                      if (j?.success) void load({ silent: true });
                    }}
                    options={candidates.map((c) => ({
                      value: String(c.id),
                      label: clientOptionLabel(`${c.display_name || c.user?.name || c.company_name || ''}${c.company_name && c.display_name ? ' · ' + c.company_name : ''}${(c.user?.email || c.invite_email) ? ' (' + (c.user?.email || c.invite_email) + ')' : ''}`, c, tSale),
                    }))}
                  />
                  </div>
                </LinkClientBar>
              );
            })()}

            {/* 새 고객 — Q sale 고객 탭과 같은 폼(초대 / 직접 관리). 고객을 관리하는 손이 있는 사람에게만 */}
            {canManageClients(authUser) && (
              <AddClientRow>
                <AddClientBtn type="button" data-testid="project-client-add" onClick={() => setClientAddOpen(true)}>
                  {t('clients.addClient', '+ 고객 추가')}
                </AddClientBtn>
              </AddClientRow>
            )}
          </Card>

          <Card>
            <CardTitle>{t('section.chats', '연결된 채팅방')} <small>{convs.length}</small></CardTitle>
            {convs.length === 0 ? <Dim>{t('convs.empty', '없음')}</Dim> : (
              <ConvList>
                {convs.map(c => (
                  <ConvRow key={c.id} onClick={() => navigate(`/talk?project=${projectId}&conv=${c.id}`)}>
                    <ConvChannel $type={c.channel_type}>{c.channel_type === 'customer' ? t('convs.channelCustomer', '고객') : c.channel_type === 'internal' ? t('convs.channelInternal', '내부') : t('convs.channelGroup', '그룹')}</ConvChannel>
                    <ConvTitle>{c.title || `#${c.id}`}</ConvTitle>
                    <ConvMoreBtn type="button"
                      title={t('convs.moreHint', { defaultValue: '연결 끊기 / 삭제' }) as string}
                      aria-label={t('convs.moreHint', { defaultValue: '연결 끊기 / 삭제' }) as string}
                      onClick={(e) => { e.stopPropagation(); setConvMenuFor(convMenuFor === c.id ? null : c.id); }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="12" cy="6" r="0.5"/><circle cx="12" cy="12" r="0.5"/><circle cx="12" cy="18" r="0.5"/></svg>
                    </ConvMoreBtn>
                    {convMenuFor === c.id && (
                      <FloatingMenu align="end" onDismiss={() => setConvMenuFor(null)}><ConvMenu onClick={(e) => e.stopPropagation()}>
                        <ConvMenuBtn type="button" onClick={() => { setUnlinkConv(c); setConvMenuFor(null); }}>
                          {t('convs.unlink', { defaultValue: '프로젝트 연결 끊기' }) as string}
                        </ConvMenuBtn>
                        <ConvMenuBtn type="button" $danger onClick={() => { setArchiveConv(c); setConvMenuFor(null); }}>
                          {t('convs.archive', { defaultValue: '채팅방 삭제' }) as string}
                        </ConvMenuBtn>
                      </ConvMenu></FloatingMenu>
                    )}
                  </ConvRow>
                ))}
              </ConvList>
            )}
          </Card></SettingsSideCol>
        </InfoBody>
          <ClientAddDrawer
            open={clientAddOpen}
            onClose={() => setClientAddOpen(false)}
            businessId={project.business_id}
            projectId={projectId}
            onDone={() => { clientIdsBeforeAddRef.current = new Set((project.projectClients || []).map((x) => x.id)); void load({ silent: true }); }}
            onOpenExisting={(id) => setPanelClientId(id)}
          />
          <ClientPanel
            businessId={project.business_id}
            clientId={panelClientId}
            onClose={() => setPanelClientId(null)}
            onChanged={() => { void load({ silent: true }); }}
          />
        </>
      )}

      {/* #136 — 정보성(이슈·메모·이력·참여고객)과 설정성(기본정보 편집·멤버·채팅 연결)을 탭으로 분리.
          한 화면에 섞여 있어 정보를 보러 왔는데 편집폼이 먼저 나오는 혼란이 있었다. */}
      {tab === 'details' && (
        <InfoBody data-testid="project-tab-body-details">

          {/* #167 — 편집은 상세정보 탭 한 곳(단일 원천). 개요와 같은 캔버스를 여기서 편집(개요는 읽기전용). */}
          <div style={{ gridColumn: '1 / -1' }}>
            <ProjectCanvas projectId={projectId} businessId={project.business_id} />
          </div>

          <Card>
            <CardTitle>{t('section.issues', '주요 이슈')} <small>{issues.length}</small></CardTitle>
            {issues.length === 0 ? <Dim>{t('issues.empty', '이슈가 없습니다')}</Dim> : (
              <IssueList>
                {issues.map(i => (
                  <IssueRow key={i.id}>
                    <IssueBody>{i.body}</IssueBody>
                    <IssueMeta>{i.author?.name ? <PersonName userId={i.author.id} bizId={project?.business_id} name={i.author.name} /> : t('info.noValue', '—')} · {i.created_at?.slice(5, 10).replace('-', '/')}</IssueMeta>
                  </IssueRow>
                ))}
              </IssueList>
            )}
            <AddIssueRow>
              <IssueInput placeholder={t('issues.addPlaceholder', '이슈 추가...') as string} value={newIssue} onChange={e => setNewIssue(e.target.value)}
                onKeyDown={onEnterSubmit(submitIssue)} />
              <AddBtn type="button" onClick={submitIssue} disabled={!newIssue.trim() || submitting}>
                {t('common.add', '추가')}
              </AddBtn>
            </AddIssueRow>
          </Card>

          <Card>
            <CardTitle>{t('section.notes', '프로젝트 메모')} <small>{notes.length}</small></CardTitle>
            {notes.length === 0 ? <Dim>{t('notes.empty', '메모가 없습니다')}</Dim> : (
              <IssueList>
                {notes.map(n => (
                  <IssueRow key={n.id}>
                    <IssueBody>
                      {n.visibility === 'personal' && <VisTag>{t('notes.visPersonal', '개인')}</VisTag>}
                      {n.visibility === 'internal' && <VisTag $internal>{t('notes.visInternal', '내부')}</VisTag>}
                      {n.body}
                    </IssueBody>
                    <IssueMeta>{n.author?.name ? <PersonName userId={n.author.id} bizId={project?.business_id} name={n.author.name} /> : t('info.noValue', '—')} · {n.created_at?.slice(5, 10).replace('-', '/')}</IssueMeta>
                  </IssueRow>
                ))}
              </IssueList>
            )}
            <AddIssueRow>
              <div style={{ flex: '0 0 90px' }}>
                <PlanQSelect size="sm" isSearchable={false}
                  value={{ value: newNoteVis, label: newNoteVis === 'internal' ? t('notes.visInternal', '내부') : t('notes.visPersonal', '개인') }}
                  onChange={v => setNewNoteVis(((v as { value?: 'personal' | 'internal' } | null)?.value) || 'internal')}
                  options={[{ value: 'internal', label: t('notes.visInternal', '내부') }, { value: 'personal', label: t('notes.visPersonal', '개인') }]} />
              </div>
              <IssueInput placeholder={t('notes.addPlaceholder', '메모 추가...') as string} value={newNote} onChange={e => setNewNote(e.target.value)}
                onKeyDown={onEnterSubmit(submitNote)} />
              <AddBtn type="button" onClick={submitNote} disabled={!newNote.trim() || submitting}>
                {t('common.add', '추가')}
              </AddBtn>
            </AddIssueRow>
          </Card>

          {/* 상태 변경 이력 (기본 히스토리) */}
          <Card>
            <CardTitle>{t('section.statusHistory', '상태 이력')}</CardTitle>
            {statusHistory.length === 0 ? (
              <ProjHistEmpty>{t('section.statusHistoryEmpty', '상태 변경 이력이 없습니다')}</ProjHistEmpty>
            ) : (
              <ProjHistList>
                {statusHistory.map(ev => (
                  <ProjHistRow key={ev.id} data-history-row>
                    <ProjHistDot />
                    <ProjHistBody>
                      <ProjHistMain>
                        {ev.from_status && (
                          <>
                            <ProjHistChip>{projStatusLabel(ev.from_status)}</ProjHistChip>
                            <ProjHistArrow>→</ProjHistArrow>
                          </>
                        )}
                        <ProjHistChip $to>{projStatusLabel(ev.to_status)}</ProjHistChip>
                      </ProjHistMain>
                      <ProjHistMeta>
                        {formatDateTime(ev.created_at)}
                        {ev.changed_by_name && ` · ${ev.changed_by_name}`}
                      </ProjHistMeta>
                      {/* 상태를 바꾸며 남긴 사유 — 히스토리 탭과 같은 글·같은 편집기(docs/HISTORY_OVERRIDE_DESIGN.md) */}
                      <HistoryNote row={ev} variant="box" projectId={projectId} onChanged={loadStatusHistory} />
                    </ProjHistBody>
                  </ProjHistRow>
                ))}
              </ProjHistList>
            )}
          </Card>
        </InfoBody>
      )}
      {/* 파일 — 문서·노트와 **같은 껍데기**(본체를 통째로 얹는 탭). 전에는 이 탭만 높이 계약이
          없어 시작점 20px·스크롤 주체가 달랐다(실측 1024 에서 바깥이 128px 스크롤). */}
      {tab === 'files' && (
        <ProjectTabFull data-testid="project-tab-body-files">
          <DocsTab projectId={projectId} businessId={project.business_id}
            projectName={project.name} projectColor={project.color} />
        </ProjectTabFull>
      )}
      {/* 일정 — Q calendar 본체를 이 프로젝트로 고정해 얹는다(#461). 목록을 다시 그리지 않는다. */}
      {tab === 'calendar' && (
        <ProjectTabFull data-testid="project-tab-body-calendar">
          <ProjectCalendarInner>
            <QCalendarPage scope={{ type: 'project', businessId: project.business_id, projectId }} />
          </ProjectCalendarInner>
        </ProjectTabFull>
      )}
      {tab === 'docs' && (
        <ProjectTabFull data-testid="project-tab-body-docs" $headCollapsed={head.collapsed}>
          <PostsPage scope={{ type: 'project', businessId: project.business_id, projectId }} onEditingChange={head.onDocOpenChange} />
        </ProjectTabFull>
      )}
      {/* 노트 — 문서 탭과 같은 자리·같은 껍데기. Q Note 기능이 그대로 돈다.
          ★ 녹음 중에는 다른 탭으로 옮겨도 **언마운트하지 않는다** — 언마운트가 곧 녹음 중단이다. */}
      {(tab === 'notes' || notesRecording) && (
        <ProjectNotesWrap data-testid="project-tab-body-notes" $hidden={tab !== 'notes'} $headCollapsed={head.collapsed && tab === 'notes'}>
          <QNotePage
            scope={{ type: 'project', businessId: project.business_id, projectId }}
            onRecordingChange={setNotesRecording}
            onDetailOpenChange={head.onNoteOpenChange}
          />
        </ProjectNotesWrap>
      )}
      {tab === 'transactions' && <ProjectTabPane data-testid="project-tab-body-transactions"><TransactionsTab projectId={projectId} /></ProjectTabPane>}
      {tab === 'report' && <ProjectTabPane data-testid="project-tab-body-report"><ProjectReportTab businessId={project.business_id} projectId={projectId} /></ProjectTabPane>}
      {tab === 'history' && <ProjectTabPane data-testid="project-tab-body-history"><HistoryTab projectId={projectId} /></ProjectTabPane>}

      {/* 메뉴에 추가된 문서 탭 (doc-:id) — **문서 탭 상세와 같은 화면**(PostsPage 고정 모드).
          본문만 베낀 축소판이었을 때 표 설명·서명본·목차·첨부가 빠지고 [편집] 이 문서 목록으로 튕겼다(2026-10-06).
          key 로 문서마다 인스턴스를 가른다 — 편집 중 다른 핀 탭으로 가면 그 편집이 새 문서에 섞이면 안 된다. */}
      {isDocTabKey(tab) && (
        <ProjectTabFull data-testid="project-tab-body-pinned-doc" $headCollapsed={head.collapsed}>
          <PostsPage
            key={tab}
            scope={{ type: 'project', businessId: project.business_id, projectId }}
            pinnedPostId={Number(tab.replace('doc-', ''))}
            onEditingChange={head.onDocOpenChange}
          />
        </ProjectTabFull>
      )}
      </Suspense>

      {/* 상태 변경 사유 — 진행 중 / 일시 중지 */}
      {statusChangeTo && (
        <CloseBackdrop onMouseDown={(e) => { if (e.target === e.currentTarget) setStatusChangeTo(null); }}>
          <CloseDialog role="dialog" aria-modal="true"
            aria-label={t('status.dialogAria', '프로젝트 상태 변경') as string}>
            <CloseHeader>
              {statusChangeTo === 'paused'
                ? t('status.titlePaused', '프로젝트 일시 중지')
                : t('status.titleActive', '프로젝트 진행 재개')}
            </CloseHeader>
            <CloseBody>
              <StatusNoteLabel htmlFor="proj-status-note">
                {t('status.noteLabel', '사유 (선택)')}
              </StatusNoteLabel>
              <StatusNoteInput id="proj-status-note" autoFocus value={statusNote} maxLength={1000}
                placeholder={(statusChangeTo === 'paused'
                  ? t('status.notePhPaused', '예: 고객 피드백 대기로 잠시 멈춤')
                  : t('status.notePhActive', '예: 디자인 확정되어 착수')) as string}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setStatusNote(e.target.value)}
                onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                  // Enter 단독 저장 금지 — Ctrl/Cmd+Enter 만 (UI_DESIGN_GUIDE 1.8)
                  if (isEnterAction(e) && (e.metaKey || e.ctrlKey)) void performStatusChange();
                }} />
              <StatusNoteHint>{t('status.noteHint', '히스토리와 상태 이력에 그대로 남습니다.')}</StatusNoteHint>
            </CloseBody>
            <CloseFooter>
              <CFCancelBtn type="button" onClick={() => setStatusChangeTo(null)} disabled={statusSaving}>
                {t('close.cancel', '취소')}
              </CFCancelBtn>
              <CFConfirmBtn type="button" onClick={performStatusChange} disabled={statusSaving}>
                {statusSaving ? t('close.processing', '처리 중…') : t('status.confirm', '변경')}
              </CFConfirmBtn>
            </CloseFooter>
          </CloseDialog>
        </CloseBackdrop>
      )}

      {closeModalOpen && (
        <CloseBackdrop onMouseDown={(e) => { if (e.target === e.currentTarget) setCloseModalOpen(false); }}>
          <CloseDialog>
            <CloseHeader>{t('close.title', '프로젝트 완료 처리')}</CloseHeader>
            <CloseBody>
              {/* 닫기 전에 남은 것 — 흐름 조회의 «보는 사람 기준» 건수(Fable 2). 0 이면 줄을 그리지 않는다. */}
              {flow.data && ((flow.data.counts?.open || 0) > 0 || (flow.data.money?.unpaid || 0) > 0) && (
                <CloseLeft data-testid="project-close-left">
                  {(flow.data.counts?.open || 0) > 0 && <span>{t('close.leftTasks', { count: flow.data.counts!.open })}</span>}
                  {(flow.data.money?.unpaid || 0) > 0 && <span>{t('close.leftUnpaid', { count: flow.data.money!.unpaid })}</span>}
                </CloseLeft>
              )}
              <p>{t('close.intro1', '이 프로젝트를 완료 상태로 전환합니다.')}</p>
              <ul>
                <li>{t('close.intro2', '연결된 대화는 자동으로 보관됩니다 (내용은 유지).')}</li>
                <li>{t('close.intro3', '업무·메모·이슈 데이터는 모두 보존됩니다.')}</li>
              </ul>
              {(project.projectClients || []).length > 0 && (
                <>
                  <ClientsChoiceTitle>{t('close.exportTitle', '고객 내보내기 (선택)')}</ClientsChoiceTitle>
                  <ClientsChoiceHint>{t('close.exportHint', '체크된 고객은 이 프로젝트에서 제외됩니다. 다른 프로젝트에 없으면 워크스페이스에서도 사라집니다. 고객 아이디 자체 삭제는 고객 관리 페이지에서 할 수 있습니다.')}</ClientsChoiceHint>
                  <ClientChoiceList>
                    {(project.projectClients || []).map((c) => (
                      <ClientChoiceRow key={c.id}>
                        <input type="checkbox"
                          checked={clientsToRemove.has(c.id)}
                          onChange={(e) => {
                            const next = new Set(clientsToRemove);
                            if (e.target.checked) next.add(c.id); else next.delete(c.id);
                            setClientsToRemove(next);
                          }} />
                        <strong>{c.contact_name}</strong>
                        <ClientChoiceEmail>{c.contact_email || t('info.noValue', '—')}</ClientChoiceEmail>
                      </ClientChoiceRow>
                    ))}
                  </ClientChoiceList>
                </>
              )}
              <StatusNoteLabel htmlFor="close-status-note">
                {t('status.noteLabel', '사유 (선택)')}
              </StatusNoteLabel>
              <StatusNoteInput id="close-status-note" value={statusNote} maxLength={1000}
                placeholder={t('status.notePhClosed', '예: 최종 산출물 전달 완료') as string}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setStatusNote(e.target.value)} />
              <StatusNoteHint>{t('status.noteHint', '히스토리와 상태 이력에 그대로 남습니다.')}</StatusNoteHint>
            </CloseBody>
            <CloseFooter>
              <CFCancelBtn type="button" onClick={() => setCloseModalOpen(false)} disabled={closing}>{t('close.cancel', '취소')}</CFCancelBtn>
              <CFConfirmBtn type="button" onClick={performCloseProject} disabled={closing}>
                {closing ? t('close.processing', '처리 중…') : t('close.confirm', '완료로 전환')}
              </CFConfirmBtn>
            </CloseFooter>
          </CloseDialog>
        </CloseBackdrop>
      )}

      {/* 역할 관리 — 역할 고르기 목록 끝 «역할 관리…» 로 연다(설정 > 멤버와 같은 창) */}
      {project && !isClient && (
        <RoleManageModal open={roleManageOpen} onClose={() => setRoleManageOpen(false)}
          bizId={project.business_id} dict={roleDict.dict} canManage={canManageRoles} onChanged={roleDict.reload} />
      )}

      {/* 채팅방 ⋮ 메뉴 — 연결 끊기 / 삭제 confirm */}
      <ConfirmDialog
        isOpen={!!unlinkConv}
        onClose={() => setUnlinkConv(null)}
        onConfirm={handleUnlinkConv}
        title={t('convs.unlinkTitle', { defaultValue: '프로젝트 연결 끊기' }) as string}
        message={t('convs.unlinkMessage', { defaultValue: '"{{name}}" 채팅방을 이 프로젝트에서 분리합니다. 채팅방과 메시지는 보존되며 워크스페이스의 일반 채팅으로 전환됩니다.', name: unlinkConv?.title || `#${unlinkConv?.id || ''}` }) as string}
        confirmText={t('convs.unlinkConfirm', { defaultValue: '연결 끊기' }) as string}
        cancelText={t('common.cancel', '취소') as string}
        variant="info"
      />
      <ConfirmDialog
        isOpen={!!archiveConv}
        onClose={() => setArchiveConv(null)}
        onConfirm={handleArchiveConv}
        title={t('convs.archiveTitle', { defaultValue: '채팅방 삭제' }) as string}
        message={t('convs.archiveMessage', { defaultValue: '"{{name}}" 채팅방을 삭제합니다. 모든 멤버에게 더 이상 보이지 않으며 메시지·참가자 데이터는 감사 목적으로 30일 보존됩니다.', name: archiveConv?.title || `#${archiveConv?.id || ''}` }) as string}
        confirmText={t('convs.archiveConfirm', { defaultValue: '삭제' }) as string}
        cancelText={t('common.cancel', '취소') as string}
        variant="danger"
      />
      {personNode}
    </PageShell>
  );
};

export default QProjectDetailPage;

