import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { isAutoNotice } from '../../utils/autoNotice';
import { useCueAgentEnabled } from '../../hooks/useCueAgentEnabled';
import { CueRoom, CueRoomListItem } from '../../components/CueAgent/lazy';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { joinRoom, leaveRoom, onSocket, getSocket } from '../../services/socket';
import LeftPanel from './LeftPanel';
import ArchivedChatsModal from './ArchivedChatsModal';
import ChatPanel from './ChatPanel';
import { useCandidateTrash } from '../../components/Candidates/useCandidateTrash';
import RightPanel from './RightPanel';
import NewProjectModal, { type ProjectFormData } from './NewProjectModal';
import NewChatModal, { type NewChatFormData, type NewChatDraft } from './NewChatModal';
import ClientAddDrawer from '../../components/Clients/ClientAddDrawer';
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import DetailFallback from '../../components/Common/DetailFallback';
import { isOtherWorkspace } from '../../utils/workspaceMatch';
import { PanelLayout } from '../../components/Layout/PanelLayout';
import ChatSettingsModal from './ChatSettingsModal';
import i18n from '../../i18n';
import {
  type MockTaskCandidate, type MockMessage, type MockProject,
  type MockConversation, type MockTask, type MockNote, type MockIssue,
  type TaskStatus,
} from './types';
import { useAuth, apiFetch } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import * as qtalkApi from '../../services/qtalk';
import { getTeamChannel } from '../../services/teamChannel';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { useRevealSelectedRow } from '../../hooks/useRevealSelectedRow';
import { useTabTitle } from '../../hooks/useTabTitle';
import { useReallyVisible } from '../../contexts/TabActiveContext';
import { mapApiError } from '../../utils/apiError';
import FloatingPanelToggle from '../../components/Common/FloatingPanelToggle';
import { ReportProblemLink } from '../../components/Common/ReportProblem';
import { usePanelWidth } from '../../components/Layout/PanelResizeHandle';
import type { ConvCare } from './careList';
import { displayName } from '../../utils/displayName';
import { createOnceById } from '../../utils/onceById';
import { isPanelToggleKey } from '../../utils/panelShortcut';
import { bindAttachmentTrashSignals } from './attachmentTrashSignals';
import { actsAsPlatformAdmin } from '../../utils/platformRole';

/**
 * QTalkPage — 실데이터 기반 (시드 데이터 로드)
 *
 * 프로젝트 선택 시 해당 프로젝트의 채널/메시지/업무/메모/이슈/후보 를 전부 fetch.
 * Write 엔드포인트는 청크 2~5 에서 추가 (현재는 읽기만).
 */

// 작업대 로드가 «프로젝트 멤버 아님» 으로 막힌 표식(오류 문구와 구별)
const NOT_PROJECT_MEMBER = '__not_project_member__';
const STORAGE_LEFT = 'qtalk_left_collapsed';
const STORAGE_RIGHT = 'qtalk_right_collapsed';

// 사이클 N+15-A — 진입 즉시성 캐시 (stale-while-revalidate).
// projects + conversations 만 캐시 (메시지·후보는 fresh 가 더 중요해서 제외).
// 재진입 시 즉시 좌측 리스트 렌더 → 사용자는 spinner 한 번도 안 봄.
// 1h TTL 후 무시 (스키마 변경/보관 처리 등으로 stale 가능성).
const CACHE_KEY = (bid: number) => `qtalk_cache_v1_${bid}`;
const CACHE_TTL_MS = 60 * 60 * 1000;

function loadQtalkCache(bid: number): { projects: MockProject[]; conversations: MockConversation[] } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY(bid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > CACHE_TTL_MS) return null;
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
    };
  } catch { return null; }
}

function saveQtalkCache(bid: number, projects: MockProject[], conversations: MockConversation[]) {
  try {
    localStorage.setItem(CACHE_KEY(bid), JSON.stringify({
      ts: Date.now(),
      projects,
      conversations,
    }));
  } catch { /* quota — 무시 */ }
}

// ─────────────────────────────────────────────
// API → Mock 타입 변환 (기존 panel 컴포넌트 호환)
// ─────────────────────────────────────────────
function apiProjectToMock(p: qtalkApi.ApiProject): MockProject {
  return {
    id: p.id,
    name: p.name,
    description: p.description || undefined,
    client_company: p.client_company || i18n.t('qtalk:fallback.unspecified', { defaultValue: '(미지정)' }),
    status: p.status,
    start_date: p.start_date || undefined,
    end_date: p.end_date || undefined,
    default_assignee_id: p.default_assignee_user_id || p.owner_user_id,
    color: p.color || null,
    members: (p.projectMembers || []).map((m) => ({
      user_id: m.user_id,
      name: displayName(m.User, i18n.language) || `user ${m.user_id}`,
      role: m.role,
      avatar_color: '#64748B',
      is_default_assignee: m.user_id === p.default_assignee_user_id,
      is_pm: !!(m as { is_pm?: boolean }).is_pm,
    })),
    clients: (p.projectClients || []).map((c) => ({
      user_id: c.contact_user_id || 0,
      name: c.contact_name || i18n.t('qtalk:fallback.noName', { defaultValue: '(이름 없음)' }),
      company: p.client_company || i18n.t('qtalk:fallback.clientCompany', { defaultValue: '(고객사)' }),
      avatar_color: '#64748B',
    })),
    unread_count: 0,
    has_cue_activity: false,
  };
}

function apiConversationToMock(c: qtalkApi.ApiConversation): MockConversation {
  let preview: MockConversation['last_message_preview'] = null;
  if (c.last_message_preview) {
    const lp = c.last_message_preview;
    const localizedName = lp.sender_name_localized?.[i18n.language] || lp.sender_name || null;
    preview = {
      content: lp.content,
      sender_id: lp.sender_id,
      sender_name: localizedName,
      is_ai: lp.is_ai,
    };
  }
  return {
    id: c.id,
    project_id: c.project_id || 0,
    channel_type: c.channel_type,
    name: c.is_team ? i18n.t('qtalk:team.name', { defaultValue: '전체' }) : (c.display_name || c.title || i18n.t('qtalk:fallback.noName', { defaultValue: '(이름 없음)' })),
    is_team: !!c.is_team,
    auto_extract_enabled: c.auto_extract_enabled,
    unread_count: c.unread_count || 0,
    last_extracted_message_id: c.last_extracted_message_id,
    last_message_at: c.last_message_at || c.created_at || null,
    last_message_preview: preview,
    my_pinned_at: c.my_pinned_at || null,
    my_last_read_at: c.my_last_read_at || null,
    client: c.Client
      ? { id: c.Client.id, name: c.Client.display_name || c.Client.company_name || String(c.Client.id) }
      : null,
    // 응대 상태·담당 — 서버가 직원에게만 싣는다(키가 없으면 undefined 그대로 — 고객 화면)
    ...(c.care !== undefined ? { care: c.care } : {}),
  };
}

// 거절한 Cue 초안 — 서버가 감사용으로 행을 남기지만 대화에는 그리지 않는다(utils/messageVisibility NOT_REJECTED_DRAFT_WHERE 와 같은 규칙).
//   옛 매퍼가 본문을 비워 그려 «Cue: (빈칸)» 줄이 박혔다(2026-11-25 Irene «거절을 했더니 내용없이 입력이 되었어»).
const isRejectedCueDraft = (m: qtalkApi.ApiMessage) => !!m.is_ai && (m.ai_draft_approved === false || (m.ai_draft_approved as unknown) === 0);
const mapVisibleMessages = (list: qtalkApi.ApiMessage[]) => list.filter((m) => !isRejectedCueDraft(m)).map(apiMessageToMock);

/** 비밀값 표지(meta.secret) — 값은 없다. docs/CHAT_SECRET_MESSAGE_DESIGN.md */
function secretOf(m: qtalkApi.ApiMessage): { state: 'active' | 'erased' } | null {
  const s = (m.meta as { secret?: { v?: number; state?: string } } | null | undefined)?.secret;
  if (!s || Number(s.v) !== 1) return null;
  return { state: s.state === 'erased' ? 'erased' : 'active' };
}

function apiMessageToMock(m: qtalkApi.ApiMessage): MockMessage {
  // Cue AI 메시지 + draft 미승인 → cue_draft 카드 표시.
  // 백엔드와 같은 정의를 쓴다 (routes/conversations.js: is_ai && ai_mode_used='draft' && approved!==true).
  // auto 모드로 이미 발송된 Cue 답변은 approved=true 라 여기 걸리지 않는다.
  const isDraft = m.is_ai && m.ai_mode_used === 'draft' && m.ai_draft_approved === null;

  // 다국어 이름 — viewer 의 i18n 언어 기준 (사이클 F)
  const senderObj = m.sender as ({ name?: string; name_localized?: Record<string,string> | null } | undefined);
  const senderDisplay = senderObj
    ? (senderObj.name_localized?.[i18n.language] || senderObj.name || `user ${m.sender_id}`)
    : `user ${m.sender_id}`;

  return {
    id: m.id,
    conversation_id: m.conversation_id,
    sender_id: m.sender_id,
    sender_name: senderDisplay,
    // 게스트를 먼저 본다 — 그림자 User 는 is_ai=false 라 그냥 두면 'member' 로 떨어져
    //   **링크를 받은 제3자가 우리 직원처럼 보인다** (#259).
    sender_role: m.is_ai ? 'cue' : ((m.sender as { is_guest?: boolean } | undefined)?.is_guest ? 'guest' : 'member'),
    sender_color: m.is_ai ? '#F43F5E' : '#64748B',
    body: m.content,
    created_at: m.created_at,
    reply_to_message_id: m.reply_to_message_id,
    is_question: !m.is_ai && m.content.trim().endsWith('?'),
    cue_draft: isDraft ? {
      body: m.content,
      confidence: m.ai_confidence || 0,
      source: m.ai_source ? { title: m.ai_source, section: '' } : undefined,
      processing_by: null,
    } : undefined,
    reactions: m.reactions || [],   // #138
    // ★ 2026-09-07 — 여기서 **preview_url 을 떨어뜨리고 있었다.** 서버는 이미지 첨부에
    //   preview_url 을 실어 보내는데(services/filePreview) 이 매퍼가 4개 필드만 옮겨서,
    //   화면은 "미리보기 없음" 으로 판정하고 전부 파일 카드로 떨어뜨렸다.
    //   Irene: "채팅에 이 첨부된 파일들 미리보기도 안돼." — PNG 두 장이 정확히 이 경로였다.
    //   ★ `reactions` 도 첨부 객체 안에 잘못 들어가 있어 메시지에는 안 붙고 있었다(같이 바로잡음).
    attachments: (m.attachments || []).map(a => ({
      id: a.id,
      file_name: a.file_name,
      file_size: a.file_size,
      mime_type: a.mime_type,
      preview_url: a.preview_url ?? null,
      file_id: a.file_id ?? null,
      drive_editable: !!a.drive_editable,
    })),
    removed_attachment_count: m.removed_attachment_count || 0,
    cue_handoff: m.cue_handoff || null,
    card: (() => {
      if (m.kind !== 'card' || !m.meta) return null;
      const ct = (m.meta as { card_type?: string }).card_type;
      if (ct === 'post') return m.meta as unknown as import('./types').PostCardMeta;
      if (ct === 'signature_request') return m.meta as unknown as import('./types').SignatureCardMeta;
      if (ct === 'invoice') return m.meta as unknown as import('./types').InvoiceCardMeta;
      if (ct === 'task') return m.meta as unknown as import('./types').TaskCardMeta;
      if (ct === 'file') return m.meta as unknown as import('./types').FileCardMeta;
      if (ct === 'kb_document') return m.meta as unknown as import('./types').KbDocCardMeta;
      if (ct === 'calendar_event') return m.meta as unknown as import('./types').CalendarEventCardMeta;
      if (ct === 'name_card') return m.meta as unknown as import('./types').NameCardMeta;
      if (ct === 'client_profile' || ct === 'member_profile') return m.meta as unknown as import('./types').ProfileCardMeta;
      if (ct === 'invoice_ref') return m.meta as unknown as import('./types').InvoiceRefCardMeta;
      return null;
    })(),
    translations: m.translations ?? null,
    detected_language: m.detected_language ?? null,
    read_by_count: typeof m.read_by_count === 'number' ? m.read_by_count : undefined,
    other_count: typeof m.other_count === 'number' ? m.other_count : undefined,
    is_edited: !!m.is_edited,
    via_agent: ((m.meta as { via?: { agent?: string } } | null | undefined)?.via?.agent) || null,
    is_deleted: !!m.is_deleted,
    edited_at: m.edited_at || null,
    pinned_at: m.pinned_at || null,
    announcement: (() => {
      const a = m.kind === 'text' ? (m.meta as unknown as { announcement?: { title?: string; important?: boolean } } | null | undefined)?.announcement : null;
      return a ? { title: String(a.title || ''), important: a.important === true } : null;
    })(),
    forwarded: m.kind === 'text' && !!(m.meta as { forwarded?: boolean } | null | undefined)?.forwarded,
    // 비밀값 메시지 — 서버(services/messageForward)와 같은 식으로 전달 불가
    forwardable: m.kind === 'text' && !m.is_deleted && !m.is_internal && !(m.is_ai && m.ai_mode_used === 'draft' && !m.ai_draft_approved) && !secretOf(m),
    secret: secretOf(m),
    system: m.kind === 'system'
      ? (((m.meta as { system?: import('./types').SystemLineMeta } | null | undefined)?.system) || { type: 'unknown' })
      : null,
  };
}

function apiTaskToMock(t: qtalkApi.ApiTask): MockTask {
  return {
    id: t.id,
    project_id: t.project_id || 0,
    title: t.title,
    assignee_id: t.assigned_to || 0,
    assignee_name: '',
    due_date: t.due_date || undefined,
    status: (t.status as TaskStatus),
    recurrence: t.recurrence || undefined,
  };
}

function apiNoteToMock(n: qtalkApi.ApiNote): MockNote {
  return {
    id: n.id,
    project_id: n.project_id,
    conversation_id: n.conversation_id ?? null,
    author_id: n.author_user_id,
    author_name: n.author?.name || `user ${n.author_user_id}`,
    visibility: n.visibility,
    body: n.body,
    created_at: n.created_at,
  };
}

function apiIssueToMock(i: qtalkApi.ApiIssue): MockIssue {
  return {
    id: i.id,
    project_id: i.project_id,
    conversation_id: i.conversation_id ?? null,
    body: i.body,
    author_name: i.author?.name || `user ${i.author_user_id}`,
    created_at: i.created_at,
    updated_at: i.updated_at,
  };
}

function apiCandidateToMock(c: qtalkApi.ApiTaskCandidate): MockTaskCandidate {
  return {
    id: c.id,
    project_id: c.project_id,
    conversation_id: c.conversation_id || undefined,
    title: c.title,
    description: c.description || '',
    source_message_ids: [],
    guessed_assignee: c.guessedAssignee ? { user_id: c.guessedAssignee.id, name: c.guessedAssignee.name } : undefined,
    guessed_role: c.guessed_role || undefined,
    guessed_due_date: c.guessed_due_date || undefined,
    similar_task_id: c.similar_task_id || undefined,
    status: c.status,
    bundle_key: c.bundle_key ?? null,
    bundle_title: c.bundle_title ?? null,
    my_role: c.my_role, triage_basis: c.triage_basis, triage_owners: c.triage_owners,
  };
}

// N+93 (#9) — embedded 모드: RightDock 드로어 / 팝아웃 창에서 재사용.
//   URL 싱크 효과를 끄고(호스트 페이지 URL 보존 + /talk 로 navigate 안 함), 초기 대화는 prop 으로 받는다.
//   기본 우측 패널 접힘(좁은 폭에서 대화목록+채팅 우선). 일반 /talk 페이지는 prop 없이 동작 무변경.
interface QTalkPageProps {
  embedded?: boolean;
  initialConvId?: number | null;
  initialProjectId?: number | null;
  /** 팝아웃 창이 주입하는 핀(항상 위) 토글 — 좌측 패널 헤더 우측에 놓인다. 일반 /talk 는 undefined. */
  pinSlot?: React.ReactNode;
  /** embedded 전용 — 선택 컨텍스트 변화 통지. 호스트(팝아웃 창)가 자기 URL 을 replaceState 로 맞춘다. */
  onEmbeddedContextChange?: (projectId: number | null, conversationId: number | null) => void;
}

// 끝나지 않는 요청은 **영원한 스피너**가 된다. 초기 로드와 프로젝트 로드가 **같은 상한**을 쓴다 —
//   한쪽에만 걸어 두면 다른 쪽에서 같은 사고가 난다(2026-09-02 Irene: "프로젝트 채팅 누르면
//   넘어가서 계속 로딩되고 있어"). 상한에 걸리면 실패로 떨어져 화면이 [다시 시도]를 준다.
function withLoadTimeout<T>(pr: Promise<T>, ms = 15000): Promise<T> {
  return Promise.race([pr, new Promise<T>((_, rj) => setTimeout(() => rj(new Error('timeout')), ms))]);
}

const WorkbenchErrorBar = styled.div`
  position: absolute; top: 8px; right: 8px; z-index: 5;
  display: flex; align-items: center; gap: 10px;
  padding: 8px 12px; border-radius: 8px;
  background: #FEF2F2; border: 1px solid #FECACA; color: #B91C1C;
  font-size: 0.75rem; font-weight: 500;
`;
const WorkbenchRetryBtn = styled.button`
  /* 컨트롤 높이는 토큰(36/40/44)만 — 24px 로 뒀다가 UI 규격 래칫에 걸렸다 */
  height: 36px; padding: 0 12px; border-radius: 6px;
  background: #fff; color: #B91C1C; border: 1px solid #FECACA;
  font-size: 0.6875rem; font-weight: 600; cursor: pointer;
  &:hover { background: #FEF2F2; }
`;
const QTalkPage: React.FC<QTalkPageProps> = ({ embedded = false, initialConvId = null, initialProjectId = null, pinSlot, onEmbeddedContextChange }) => {
  const { t } = useTranslation('qtalk');
  const { t: tErr } = useTranslation('errors');
  const { user } = useAuth();
  const businessId = user?.business_id || null;

  // 캐시 즉시 hydrate — 재진입 시 spinner 없이 좌측 리스트 즉시 표시.
  // businessId 바뀌면 useEffect 에서 다시 hydrate (워크스페이스 전환).
  const initialCache = businessId ? loadQtalkCache(Number(businessId)) : null;
  const [projects, setProjects] = useState<MockProject[]>(initialCache?.projects || []);
  const [conversations, setConversations] = useState<MockConversation[]>(initialCache?.conversations || []);
  const [messages, setMessages] = useState<Record<number, MockMessage[]>>({});
  // 히스토리 로드 완료 여부 — '메시지 배열 존재'와 분리 추적. socket message:new 가 미로드 대화에
  // 1건짜리 배열을 만들어도(=배열은 존재하나 히스토리는 미로드) 전체 히스토리 로드를 막지 않도록 하는 안전핀.
  const [historyLoaded, setHistoryLoaded] = useState<Record<number, boolean>>({});
  // 히스토리 로드가 두 번 다 실패한 대화 — 스켈레톤을 영구로 두지 않고 «다시 시도» 를 보인다(0-J).
  const [historyFailed, setHistoryFailed] = useState<Record<number, boolean>>({});
  const [historyRetry, setHistoryRetry] = useState(0);
  // 다른 워크스페이스 대화를 주소·알림·옛 탭으로 열었을 때 — 그 대화 id 와 워크스페이스 (WORKSPACE_SCOPE_DESIGN Q6)
  const [otherWsConv, setOtherWsConv] = useState<{ convId: number; bizId: number } | null>(null);
  const [tasks, setTasks] = useState<MockTask[]>([]);
  const [notes, setNotes] = useState<MockNote[]>([]);
  const [issues, setIssues] = useState<MockIssue[]>([]);
  const [candidates, setCandidates] = useState<MockTaskCandidate[]>([]);
  // N+36 옵션 D — "이전 후보 보기" 토글. default false (30일 이전 hidden 후보 숨김).
  const [showHiddenCandidates, setShowHiddenCandidates] = useState(false);
  // 채팅방 관리 ⋮ — ConfirmDialog 트리거. archive(보관) / unlink(프로젝트 분리).
  const [archiveConv, setArchiveConv] = useState<MockConversation | null>(null);
  const [unlinkConv, setUnlinkConv] = useState<MockConversation | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [unlinkBusy, setUnlinkBusy] = useState(false);
  const [archivedModalOpen, setArchivedModalOpen] = useState(false);
  // 권한 — workspace owner / admin / platform admin 만 ⋮ 메뉴 노출 (사이클 N+22: admin role 포함).
  // 멤버(member)는 채팅방 보관/분리 권한 없음 — 의도된 차단. PERMISSION_MATRIX §5.3.
  // (project owner 인 member 는 backend 가 허용하지만 UI 진입점은 단순화 — 다음 fix 에서 정교화)
  const canManageConversation = useCallback((_c: MockConversation) => {
    return user?.business_role === 'owner' || user?.business_role === 'admin' || actsAsPlatformAdmin(user);
  }, [user?.business_role, user?.platform_role]);
  // 보관함 진입점 — owner/admin/platform_admin. canManageConversation 과 같은 정책.
  const canViewArchive = user?.business_role === 'owner' || user?.business_role === 'admin' || actsAsPlatformAdmin(user);

  const location = useLocation();
  const navigate = useNavigate();
  // Cue 에이전트 방(`/talk?cue=1`) — 켜진 직원만 · 대화(conv)·프로젝트와 배타(4단계 §7-3 8). 꺼지면 이 값은 늘 false.
  const cueAgentOn = useCueAgentEnabled() && !embedded;
  const cueMode = cueAgentOn && new URLSearchParams(location.search).get('cue') === '1';
  const { conversationId: pathConvId } = useParams<{ conversationId?: string }>();
  // URL: /talk/:conversationId 패스 파라미터 또는 ?project=:pid&conv=:cid 쿼리.
  // 패스 파라미터가 우선 — 다른 화면에서 navigate('/talk/123') 으로 진입하는 케이스.
  const initialParams = new URLSearchParams(location.search);
  // embedded 모드는 호스트 URL 을 읽지 않고 prop 으로 초기 컨텍스트 결정.
  const initialProject = embedded ? initialProjectId : (Number(initialParams.get('project')) || null);
  const initialConv = embedded ? initialConvId : (Number(pathConvId) || Number(initialParams.get('conv')) || null);
  // 인박스 candidate 클릭 진입 시 ?candidate=Y — 우측 candidate 섹션 강조용
  const initialCandidateId = Number(initialParams.get('candidate')) || null;
  const [activeProjectId, setActiveProjectId] = useState<number | null>(initialProject);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(initialConv);
  // 알림·검색으로 연 대화는 **좌측 목록에서도 보여야** 한다 (hooks/useRevealSelectedRow)
  useRevealSelectedRow(activeConversationId);
  // ★ 운영 신고 (Irene, 2026-08-28): "Talk 메시지 왔는데 좌측메뉴에 숫자가 안생겼어. 나는 다른 곳에 있는데."
  //   멀티탭은 keep-alive 라 뒤에 있는 Q Talk 탭도 계속 살아서 소켓을 듣는다. 그런데 읽음 판정이
  //   `document.visibilityState` 였다 — 그건 **브라우저 창** 기준이라 뒤 앱탭에서도 'visible' 이다.
  //   그래서 메시지가 오는 순간 '보고 있다' 로 오판해 unread 를 안 올리고 서버 last_read_at 까지 밀어,
  //   뱃지가 뜰 근거가 사라졌다. `useReallyVisible` = 앱탭 활성 AND 브라우저 visible.
  //   (contexts/TabActiveContext 가 정확히 이 문제 때문에 만들어졌는데 Q Talk 만 안 쓰고 있었다.)
  //   ★ 단일탭에선 tabActive 가 항상 true → 옛 동작과 완전히 동일. 회귀 0.
  const reallyVisible = useReallyVisible();
  // 소켓 핸들러는 effect 안에서 한 번 등록되므로 값을 직접 닫으면 옛 값에 굳는다 → ref 로 읽는다.
  const reallyVisibleRef = useRef(reallyVisible);
  // effect 안에서 최신 user 를 읽는다 (핸들러가 옛 값에 굳지 않게 — 위 reallyVisible 과 같은 이유)
  const userRef = useRef(user);
  useEffect(() => { userRef.current = user; }, [user]);
  const isClientViewer = user?.business_role === 'client';
  // 고객이 보는 자기 대화방 이름 — 서버 제목은 직원 쪽 기준(고객 이름)이라 고객에게는 자기 이름이 방 제목으로 보였다.
  //   고객 화면에서만 프로젝트 없는 고객 방을 상대 워크스페이스 이름으로 보여 준다(DB 제목은 그대로, 2026-11-03 첫 길 점검 · Fable).
  const viewConversations = useMemo(() => {
    if (!isClientViewer) return conversations;
    const ws = user?.business_name || '';
    if (!ws) return conversations;
    return conversations.map((c) => (c.channel_type === 'customer' && !c.project_id ? { ...c, name: ws } : c));
  }, [conversations, isClientViewer, user?.business_name]);
  useEffect(() => { reallyVisibleRef.current = reallyVisible; }, [reallyVisible]);
  // 탭 이름 = 열려 있는 대화방 이름
  useTabTitle(viewConversations.find((c) => c.id === activeConversationId)?.name);
  const [highlightCandidateId, setHighlightCandidateId] = useState<number | null>(initialCandidateId);
  // 진입 시 candidate 강조는 5초 후 자동 해제
  useEffect(() => {
    if (highlightCandidateId == null) return;
    const tm = window.setTimeout(() => setHighlightCandidateId(null), 5000);
    return () => window.clearTimeout(tm);
  }, [highlightCandidateId]);

  // 선택 상태 → URL 싱크. 항상 /talk 베이스로 정규화 (path-param 진입은 1회만 의미 있음).
  // embedded(드로어·팝아웃)에서는 navigate 금지 — 호스트 페이지 URL 보존 + /talk-popout 이 /talk 로 튕기는 회귀 차단.
  useEffect(() => {
    if (embedded) {
      // 팝아웃 창은 navigate 대신 호스트가 자기 URL 만 정직하게 유지한다.
      // 핀 전환 시 PiP 가 **지금 보고 있는 대화**를 열게 하는 근거 (pinHost 가 iframe.src 로 현재 URL 을 쓴다).
      onEmbeddedContextChange?.(activeProjectId, activeConversationId);
      return;
    }
    // Cue 방 주소(?cue=1)에서 아무 대화도 안 골랐으면 주소를 그대로 둔다 — 켜짐 판정(/me)보다 이 효과가 먼저 돌 수 있어
    //   cueMode 가 아니라 주소로 본다(먼저 돌면 cue 가 지워져 Cue 방이 영영 안 열렸다 · 실측). 꺼진 사람은 cueMode 가 false 라 방이 안 그려진다.
    if (new URLSearchParams(location.search).get('cue') === '1' && !activeProjectId && !activeConversationId) return;
    const sp = new URLSearchParams();
    if (activeProjectId) sp.set('project', String(activeProjectId));
    if (activeConversationId) sp.set('conv', String(activeConversationId));
    const qs = sp.toString();
    const next = qs ? `/talk?${qs}` : '/talk';
    if (next !== `${location.pathname}${location.search}`) {
      navigate(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId, activeConversationId]);

  // 알림으로 들어온 진입 신호 — 값이 바뀔 때마다 ChatPanel 이 최신 메시지로 내린다(같은 대화여도).
  const [jumpToLatestSignal, setJumpToLatestSignal] = useState(0);

  // URL 의 conv/project 가 외부 변경 시 (글로벌 검색·인박스 등에서 navigate) 동기화
  useEffect(() => {
    if (embedded) return;
    const sp = new URLSearchParams(location.search);
    // ★ 경로 파라미터(/talk/:conversationId)도 같이 본다.
    //   안 보면 진입 직후 이 effect 가 **아직 비어 있는 location.search** 를 읽어 방금 연 대화를
    //   해제(null)하고, 위 URL 싱크 effect 가 그걸 다시 /talk 로 되돌리며 두 effect 가 진동한다.
    //   결과는 "채팅방이 안 열린 빈 화면" — 청구서 발송·공유 후 '채팅방 가서 보기' 가 그랬다(#246).
    const c = Number(pathConvId) || Number(sp.get('conv')) || null;
    const p = Number(sp.get('project')) || null;
    if (c !== activeConversationId) setActiveConversationId(c);
    if (p !== activeProjectId) setActiveProjectId(p);
    // ★ 2026-09-11 — 알림을 눌러 들어왔다(`jump` 일회용 표식). 같은 대화가 이미 열려 있으면 위 두 줄은
    //   아무것도 안 바꾸고, ChatPanel 의 진입 바닥 고정도 돌지 않아 **전에 올려 둔 자리**에 섰다(Irene 신고).
    //   신호를 올리고 표식은 주소에서 지운다 — 남기면 탭 경로에 박혀 새로고침마다 다시 내린다.
    if (sp.get('jump')) {
      if (c) setJumpToLatestSignal((n) => n + 1);
      sp.delete('jump');
      const qs = sp.toString();
      navigate(`${location.pathname}${qs ? `?${qs}` : ''}`, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, pathConvId]);

  // 캐시 있으면 loading=false (즉시 표시). 캐시 없으면 loading=true → LeftPanel 이 skeleton 렌더.
  // 풀스크린 spinner 게이트는 제거 (사이클 N+15-A): 위치 점프 0 + skeleton 으로 인지 즉시성 확보.
  const [loading, setLoading] = useState(!initialCache);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 프로젝트 작업대(업무·메모·이슈·후보) 로드 실패 — **대화와 분리한다.**
  //   이 값이 있어도 대화는 정상적으로 보인다. 페이지를 덮는 것은 loadError 뿐이다.
  const [projectDataError, setProjectDataError] = useState<string | null>(null);
  // 다시 시도 — 값을 바꿔 초기 로드 effect 를 다시 돌린다.
  const [reloadKey, setReloadKey] = useState(0);

  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem(STORAGE_LEFT) === '1'; } catch { return false; }
  });
  // 좌측 리스트 폭 — 드래그로 조절 (우측 패널과 같은 방식)
  const { width: leftWidth, startResize: startLeftResize } = usePanelWidth('qtalk_left_width', 300, 'left');
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(() => {
    if (embedded) return true; // 좁은 드로어/팝아웃 — 우측 패널 기본 접힘(대화목록+채팅 우선, 토글로 펼침)
    try { return localStorage.getItem(STORAGE_RIGHT) === '1'; } catch { return false; }
  });
  // 우측 패널 리사이즈 (Q Task/Q mail 통일) — localStorage 저장 · clamp 280~560
  const [rightWidth, setRightWidth] = useState<number>(() => {
    try { const v = localStorage.getItem('qtalk_right_width'); return v ? Math.max(280, Math.min(560, Number(v))) : 320; } catch { return 320; }
  });
  const rightResizingRef = useRef(false);
  const startRightResize = (e: React.MouseEvent) => {
    e.preventDefault(); rightResizingRef.current = true;
    document.body.style.userSelect = 'none'; document.body.style.cursor = 'col-resize';
  };
  useEffect(() => {
    const onMove = (e: MouseEvent) => { if (rightResizingRef.current) setRightWidth(Math.max(280, Math.min(560, window.innerWidth - e.clientX))); };
    const onUp = () => { if (rightResizingRef.current) { rightResizingRef.current = false; try { localStorage.setItem('qtalk_right_width', String(rightWidth)); } catch { /* quota */ } document.body.style.userSelect = ''; document.body.style.cursor = ''; } };
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, [rightWidth]);
  // 키보드 단축키: ⌘/ (mac) · Ctrl+\ (win) → 우측 패널 토글 (Q Task/Q mail 통일)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isPanelToggleKey(e)) { e.preventDefault(); setRightCollapsed((v) => { const next = !v; try { localStorage.setItem(STORAGE_RIGHT, next ? '1' : '0'); } catch { /* quota */ } return next; }); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [modalOpen, setModalOpen] = useState(false);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  // 새 대화 창 ↔ 고객 추가 드로어 넘나들기 — 창의 입력값과 방금 추가한 고객
  const [chatRestore, setChatRestore] = useState<{ draft: NewChatDraft; clientId: number | null } | null>(null);
  const [chatClientAddOpen, setChatClientAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // raw API 응답 캐시 — translation_* 같은 필드는 mock 에 안 들어가서 모달 등에서 필요
  const [convsRaw, setConvsRaw] = useState<Record<number, qtalkApi.ApiConversation>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3500);
  }, []);

  // ── Socket.IO 실시간 ──
  // socket handler closure 안에서 stale 안 되도록 ref mirror
  const activeConversationIdRef = useRef<number | null>(null);
  useEffect(() => { activeConversationIdRef.current = activeConversationId; }, [activeConversationId]);
  const activeProjectIdRef = useRef<number | null>(null);
  useEffect(() => { activeProjectIdRef.current = activeProjectId; }, [activeProjectId]);

  // 프로젝트·대화 목록을 서버 최신값으로 다시 받는다 (#150).
  //   대화방 제목은 프로젝트명에서 파생돼 저장되므로(“{프로젝트명} 고객”), 프로젝트 rename 은
  //   좌측 목록·헤더까지 바뀌어야 한다. merge 가 아니라 **server fresh 로 덮어쓴다** —
  //   신규만 merge 하면 옛 제목이 남는다(박제: feedback_visibility_refresh_server_fresh).
  const silentReloadLists = useCallback(async () => {
    if (!businessId) return;
    const bid = Number(businessId);
    try {
      const [projList, convList] = await Promise.all([
        qtalkApi.listProjects(businessId),
        qtalkApi.listBusinessConversations(businessId).catch(() => [] as qtalkApi.ApiConversation[]),
      ]);
      const mappedProjects = projList.map(apiProjectToMock);
      const mappedConvs = convList.map(apiConversationToMock);
      setProjects(mappedProjects);
      setConversations(mappedConvs);
      setConvsRaw((prev) => {
        const next = { ...prev };
        for (const c of convList) next[c.id] = c;
        return next;
      });
      saveQtalkCache(bid, mappedProjects, mappedConvs);   // 캐시의 옛 이름도 같이 무효화
    } catch { /* 다음 신호 또는 foreground 복귀 때 재시도 */ }
  }, [businessId]);
  // 소켓 effect 는 [user?.id] 로만 재실행된다 — 워크스페이스가 바뀌어도 핸들러는 옛 클로저를 붙든다.
  // 이 파일의 기존 관용(ref mirror)대로 최신 함수를 참조한다.
  const silentReloadRef = useRef(silentReloadLists);
  useEffect(() => { silentReloadRef.current = silentReloadLists; }, [silentReloadLists]);

  useEffect(() => {
    if (!user) return; // 로그인 후에만 연결

    // 공유 소켓 (services/socket). business room join → 활성 conv 아닌 다른 conv 메시지도
    // 리스트 unread 실시간 갱신 (backend 가 conv:${id} + business:${bizId} 둘 다 emit).
    // connect/재연결 시 활성 room 재join 은 공유 소켓이 roomRefs 로 자동 처리.
    if (businessId) joinRoom(`business:${businessId}`);
    const offs: Array<() => void> = [];
    const on = <T,>(evt: string, cb: (data: T) => void) => { offs.push(onSocket(evt, cb)); };

    // 프로젝트 rename → 좌측 목록·채팅방 제목 즉시 반영 (#150).
    //   여태 Q Talk 은 이 이벤트를 듣지 않아, 다른 화면에서 이름을 바꿔도 새로고침 전까지 옛 이름이었다.
    let renameTimer: number | null = null;
    const readSyncTimers = new Map<number, number>();   // 대화별 읽음 숫자 서버 맞춤(conversation:read 묶기)
    const reloadSoon = () => {
      if (renameTimer) window.clearTimeout(renameTimer);
      renameTimer = window.setTimeout(() => { void silentReloadRef.current(); }, 250);   // 연속 신호 합치기
    };
    on('project:updated', reloadSoon);
    // 새 프로젝트(다른 사람·AI 앱)도 좌측 프로젝트 목록에 바로(2026-11-03 — 여태 project:new 는 아무 화면도 안 들었다).
    on('project:new', reloadSoon);
    on('conversation:updated', reloadSoon);
    // 응대 상태·담당(직원만 받는다 — 서버 emitConvWide) — 그 방 한 줄만 바꾼다(docs/QTALK_CARE_DESIGN.md)
    on('conversation:care', (d: { conversation_id: number; care: ConvCare | null }) => {
      if (!d?.conversation_id) return;
      setConversations((prev) => prev.map((c) => (c.id === d.conversation_id ? { ...c, care: d.care } : c)));
    });
    // 참여자 추가·제거 신호 — 목록(추가된 본인)과 열려 있는 채팅의 @ 후보(ChatPanel)를 다시 읽힌다.
    on('conversation:participants', (d: { conversation_id: number }) => {
      reloadSoon();
      window.dispatchEvent(new CustomEvent('qtalk:participants-changed', { detail: { conversation_id: d?.conversation_id } }));
    });
    offs.push(() => { if (renameTimer) window.clearTimeout(renameTimer); });

    // #138 — 리액션 실시간 (다른 사람이 누른 것도 즉시 보임). 서버가 conv/business room 양쪽으로 emit.
    on('message:reaction', (p: { message_id: number; conversation_id: number; reactions: { emoji: string; count: number; users: { id: number }[] }[] }) => {
      setMessages((prev) => {
        const arr = prev[p.conversation_id];
        if (!arr) return prev;
        // 서버는 이모지별 집계로 보낸다 → 화면이 쓰는 원시 형태(user_id + emoji)로 되돌린다
        const flat = p.reactions.flatMap((g) => g.users.map((u, i) => ({ id: -(i + 1), user_id: u.id, emoji: g.emoji })));
        return {
          ...prev,
          [p.conversation_id]: arr.map((m) => (m.id === p.message_id ? { ...m, reactions: flat } : m)),
        };
      });
    });

    // 같은 메시지가 두 방(conv:<id> + user:<id>)으로 두 번 온다 — 본문은 아래 setMessages 가 id 로 거르지만
    //   목록 안읽음·사이드바·읽음 처리는 사건마다 돌아 답장 하나에 «2» 가 떴다(2026-11-18). 그 몫만 처음 한 번.
    //   ★ 본문 쪽은 거르지 않는다 — 워크스페이스 사본(meta_partial)이 먼저 오면 온전한 두 번째가 본문을 채워야 한다.
    const firstListArrival = createOnceById();
    // 내 다른 기기에서 읽은 시각(대화별) — 읽음 신호가 그 전에 저장된 메시지보다 먼저 도착하면(보냄·읽음이 겹칠 때)
    //   뒤늦게 온 그 메시지를 안 읽음으로 세지 않는다(Fable 비차단 지적 — 서버 0 인데 화면 1).
    const selfReadAt = new Map<number, number>();

    // 메시지 수신
    on('message:new', (msg: qtalkApi.ApiMessage) => {
      const mapped = apiMessageToMock(msg);
      // 워크스페이스 방 사본(meta_partial)은 카드 열쇠를 덜어낸 것이다 — 본문 캐시에 넣지 않고,
      //   이 대화를 다시 열 때 서버에서 온전한 행을 읽게 한다(목록 미리보기·안읽음은 아래에서 그대로 갱신).
      const partial = !!(msg as unknown as { meta_partial?: boolean }).meta_partial;
      setMessages((prev) => {
        const arr = prev[mapped.conversation_id] || [];
        // 중복 방지 (자기가 보낸 메시지는 이미 추가됨)
        if (arr.some((m) => m.id === mapped.id)) return prev;
        // ★ 내가 보낸 메시지가 소켓으로 먼저 오면 «보내는 중» 임시 사본(음수 id)을 진짜로 바꾼다 (2026-11-04,
        //   Irene «채팅할 때 자꾸 같은 문장이 두 번씩 나와»). 서버는 저장 직후 소켓을 쏘고 알림 준비를 마친 뒤에야
        //   응답을 돌려줘서, 그 사이(첨부가 있으면 올리기가 끝날 때까지) 임시 사본 + 진짜가 나란히 두 줄이었다.
        //   바꿔 끼우면 handleSendMessage 는 «이미 있음» 으로 임시 사본만 걷는다(첨부는 message:attachment 가 붙인다).
        if (!partial && String(mapped.sender_id) === String(userRef.current?.id)) {
          const norm = (s: string | null | undefined) => (s || '').replace(/\s+/g, ' ').trim();
          const idx = arr.findIndex((m) => m.id < 0 && String(m.sender_id) === String(mapped.sender_id) && norm(m.body) === norm(mapped.body));
          if (idx >= 0) {
            const next = arr.slice();
            next[idx] = mapped;
            return { ...prev, [mapped.conversation_id]: next };
          }
        }
        if (partial) {
          setHistoryLoaded((h) => (h[mapped.conversation_id] ? { ...h, [mapped.conversation_id]: false } : h));
          return prev;
        }
        return { ...prev, [mapped.conversation_id]: [...arr, mapped] };
      });
      if (!firstListArrival(mapped.id)) return;
      // 대화 리스트 갱신 — last_message_at 끌어올리고 unread_count 증가 (조건부)
      // - 자기가 보낸 메시지는 unread 증가 X
      // - 현재 보고 있는 활성 대화방이면 unread 증가 X (이미 보고 있는 것)
      const isMine = String(mapped.sender_id) === String(user?.id);
      const isActive = activeConversationIdRef.current === mapped.conversation_id;
      // ★ '읽음'은 실제로 창을 보고 있을 때만 — 활성 대화여도 앱이 백그라운드(또는 화면 꺼짐)면
      //   읽지 않은 것으로 취급 (사용자 호소: 앱만 열어두고 채팅창 안 봤는데 읽음 처리됨).
      const viewing = isActive && reallyVisibleRef.current;
      const readAt = selfReadAt.get(mapped.conversation_id);
      const alreadyRead = readAt !== undefined && new Date(mapped.created_at).getTime() <= readAt;
      setConversations((prev) => {
        // 목록에 없는 방의 메시지 — 방금 나를 넣어 만든 방이다. 목록을 서버에서 다시 읽는다(2026-12-14 운영 «탁부장님 1:1»).
        //   (참여자 신호를 놓친 창·옛 서버의 안전망. reloadSoon 은 250ms 로 합쳐진다.)
        if (!prev.some((c) => c.id === mapped.conversation_id)) { window.setTimeout(reloadSoon, 0); return prev; }
        return prev.map((c) => {
        if (c.id !== mapped.conversation_id) return c;
        // 안내방 자동 글(환영·안내·기능 팁)은 서버도 안읽음으로 세지 않는다(utils/autoNotice — 서버 unreadSql 과 같은 목록).
        const incrementUnread = !isMine && !viewing && !alreadyRead && !isAutoNotice(msg);
        // 사이클 N+15-D — 실시간 last_message_preview 갱신. 채팅 리스트의 한 줄도 즉시 따라옴.
        const previewContent = (mapped.body || '').trim()
          || (mapped.card ? t('preview.card', '[카드]') : (mapped.attachments && mapped.attachments.length > 0 ? t('preview.attachments', { defaultValue: '[첨부 {{count}}개]', count: mapped.attachments.length }) : ''));
        return {
          ...c,
          last_message_at: mapped.created_at,
          unread_count: incrementUnread ? (c.unread_count || 0) + 1 : c.unread_count,
          last_message_preview: previewContent ? {
            content: previewContent.length > 200 ? previewContent.slice(0, 200) : previewContent,
            sender_id: mapped.sender_id,
            sender_name: mapped.sender_name || null,
            is_ai: mapped.sender_role === 'cue',
          } : c.last_message_preview,
        };
        });
      });
      // 사이드바 토탈 unread 갱신 트리거 — 보고 있지 않으면(비활성 or 백그라운드) 미읽음 반영
      if (!isMine && !viewing && !alreadyRead) {
        window.dispatchEvent(new Event('planq:unread-changed'));
      }
      // 활성 conv 도착분 → 백엔드 last_read_at 즉시 갱신 (단, '실제로 보고 있을 때만')
      if (!isMine && viewing && businessId) {
        qtalkApi.markConversationRead(businessId, mapped.conversation_id).catch(() => null);
      }
    });

    // 시스템 안내줄(초대 등) — 서버 services/convSystemMessage 가 `conv:<id>:staff` 에만 보낸다(docs/CHAT_JOIN_NOTICE_DESIGN.md).
    //   메시지가 아니다: 목록 미리보기·안읽음·토스트·읽음 처리를 건드리지 않고, 그 대화 본문이 열려 있으면 붙이기만 한다.
    on('message:system', (msg: qtalkApi.ApiMessage) => {
      const mapped = apiMessageToMock(msg);
      setMessages((prev) => {
        const arr = prev[mapped.conversation_id];
        if (!arr || arr.some((m) => m.id === mapped.id)) return prev;
        return { ...prev, [mapped.conversation_id]: [...arr, mapped] };
      });
    });

    // Cue 넘김 — 직원 방(conv:<id>:staff)에만 오는 신호(번호·사유만 · services/cueHandoff). 그 글에 «넘김» 표시만 붙인다.
    on('cue:handoff', (p: { conversation_id: number; message_id: number; reason: string; at?: string }) => {
      setMessages((prev) => {
        const arr = prev[p.conversation_id];
        if (!arr || !arr.some((m) => m.id === p.message_id)) return prev;
        return { ...prev, [p.conversation_id]: arr.map((m) => (m.id === p.message_id ? { ...m, cue_handoff: { reason: p.reason, at: p.at } } : m)) };
      });
    });

    // 후보 신호 — 본문 없이 신호만 온다(services/candidateSignal · 2-C R7). 보고 있는 범위의 후보만 다시 읽는다.
    on('candidate:new', () => setCandReloadTick((v) => v + 1));
    on('candidate:updated', () => setCandReloadTick((v) => v + 1));

    // 이슈 생성
    on('issue:new', (issue: qtalkApi.ApiIssue) => {
      const mapped = apiIssueToMock(issue);
      setIssues((prev) => {
        if (prev.some((i) => i.id === mapped.id)) return prev;
        return [mapped, ...prev];
      });
    });

    // 메시지 업데이트 (Draft 승인/거절 + 사이클 N+16-E 수정)
    // 비밀값 표지 신호(번호·상태만 — docs/CHAT_SECRET_MESSAGE_DESIGN.md) — 지우면 열린 값도 그 자리에서 닫힌다(SecretChip)
    on('message:secret', (p: { id: number; conversation_id: number; state: 'active' | 'erased' }) => {
      setMessages((prev) => {
        const arr = prev[p.conversation_id];
        if (!arr) return prev;
        return { ...prev, [p.conversation_id]: arr.map((m) => (m.id === p.id ? { ...m, secret: { state: p.state === 'erased' ? 'erased' : 'active' } } : m)) };
      });
    });
    on('message:updated', (msg: qtalkApi.ApiMessage) => {
      // 거절·자동 정리된 Cue 초안 — 자리째 뺀다(빈 줄로 바꿔 끼우지 않는다). 자동 정리는 신호만 온다(본문 없음 · services/cueDrafts).
      if (isRejectedCueDraft(msg)) {
        setMessages((prev) => {
          const arr = prev[msg.conversation_id];
          return arr ? { ...prev, [msg.conversation_id]: arr.filter((m) => m.id !== msg.id) } : prev;
        });
        return;
      }
      const mapped = apiMessageToMock(msg);
      setMessages((prev) => {
        const arr = prev[mapped.conversation_id] || [];
        // 수정 신호에 없는 칸(반응·첨부·읽음 수)은 지금 값을 둔다 — 통째로 바꾸면 고친 순간 반응·읽음 표시가 사라진다
        return { ...prev, [mapped.conversation_id]: arr.map((m) => (m.id === mapped.id ? {
          ...mapped,
          reactions: msg.reactions ? mapped.reactions : m.reactions,
          attachments: msg.attachments ? mapped.attachments : m.attachments,
          read_by_count: mapped.read_by_count ?? m.read_by_count,
          other_count: mapped.other_count ?? m.other_count,
        } : m)) };
      });
    });

    // 사이클 N+16-E — 메시지 삭제 (soft) / 핀 / 언핀 실시간.
    on('message:deleted', (data: { id: number; conversation_id: number }) => {
      setMessages((prev) => {
        const arr = prev[data.conversation_id];
        if (!arr) return prev;
        // ★ 고객에게는 **자리도 보이지 않는다** — 서버(utils/messageVisibility)와 같은 규칙이다.
        //   여기서 is_deleted 만 세팅하면 고객 화면에 "삭제된 메시지" 가 남았다가 새로고침하면
        //   사라져 REST 와 갈렸다. 같은 화면이 경로에 따라 다르면 그것이 곧 버그다.
        if (userRef.current?.business_role === 'client') {
          return { ...prev, [data.conversation_id]: arr.filter((m) => m.id !== data.id) };
        }
        return { ...prev, [data.conversation_id]: arr.map((m) => m.id === data.id ? { ...m, is_deleted: true } : m) };
      });
    });
    on('message:pinned', (data: { id: number; conversation_id: number; pinned_at: string }) => {
      setMessages((prev) => {
        const arr = prev[data.conversation_id];
        if (!arr) return prev;
        return { ...prev, [data.conversation_id]: arr.map((m) => m.id === data.id ? { ...m, pinned_at: data.pinned_at } : m) };
      });
    });
    on('message:unpinned', (data: { id: number; conversation_id: number }) => {
      setMessages((prev) => {
        const arr = prev[data.conversation_id];
        if (!arr) return prev;
        return { ...prev, [data.conversation_id]: arr.map((m) => m.id === data.id ? { ...m, pinned_at: null } : m) };
      });
    });

    // 메시지 첨부 추가 (메시지 생성 직후 link-existing / 업로드 직후 emit)
    //   message:new 가 첨부 비어있는 상태로 먼저 도착하므로, 이 이벤트로 attachments 배열에 append.
    on('message:attachment', (data: { message_id: number; attachment: { id: number; file_name: string; file_size: number; mime_type?: string | null; file_id?: number | null; preview_url?: string | null; drive_editable?: boolean } }) => {
      setMessages((prev) => {
        const next: typeof prev = {};
        let touched = false;
        for (const [convId, list] of Object.entries(prev)) {
          const idx = list.findIndex((m) => m.id === data.message_id);
          if (idx < 0) { next[Number(convId)] = list; continue; }
          touched = true;
          const target = list[idx];
          const existing = target.attachments || [];
          // 중복 방지 (같은 attachment id)
          if (existing.some((a) => a.id === data.attachment.id)) {
            next[Number(convId)] = list;
            continue;
          }
          // ★ 2026-09-16 — 여기서도 **preview_url 을 떨어뜨리고 있었다.**
          //   2026-09-07 에 조회 매퍼(apiMessageToMock)의 같은 결함을 고쳤는데 **실시간 수신
          //   경로는 그대로였다.** 그래서 "받으면 미리보기가 안 되고, 새로고침하면 된다" —
          //   Irene: "채팅에서 png 받으면 미리보기가 안돼 … 클릭해도 미리보기 안나와."
          //   화면은 preview_url 이 없으면 파일 카드로 떨어뜨리고(ChatPanel isImg),
          //   눌러서 열리는 드로어도 이미지 분기가 preview_url 에서 막혀 "다운로드 후 확인" 이 된다.
          //   memory feedback_mapper_drops_server_fields — 서버가 준 필드를 매퍼가 버리면 기능이 사라진다.
          const newAtt = {
            id: data.attachment.id,
            file_name: data.attachment.file_name,
            file_size: data.attachment.file_size,
            mime_type: data.attachment.mime_type ?? null,
            preview_url: data.attachment.preview_url ?? null,
            file_id: data.attachment.file_id ?? null,
            drive_editable: !!data.attachment.drive_editable,
          };
          const updatedMsg = { ...target, attachments: [...existing, newAtt] };
          next[Number(convId)] = list.map((m, i) => (i === idx ? updatedMsg : m));
        }
        return touched ? next : prev;
      });
    });

    // 원본 파일 휴지통 ↔ 채팅 첨부 숨김·되살림 (2026-12-08 · 서버 services/chatAttachmentTrash)
    bindAttachmentTrashSignals(on, setMessages, () => userRef.current?.business_role === 'client', () => activeConversationIdRef.current, mapVisibleMessages);

    // 사이클 N+15-C — 다른 참여자가 대화방을 읽음 → 내 메시지의 read_by_count 실시간 갱신.
    // 같은 conv room 의 모든 socket 으로 broadcast 됨 (자기 자신 포함될 수 있어 sender_id 분기).
    // ★ 이번에 새로 읽은 구간(prev_last_read_at < created_at <= last_read_at)만 +1 — 같은 사람이 대화를 보는 동안
    //   읽음이 반복 방송돼도 이미 센 메시지는 다시 세지 않는다(1명만 읽었는데 «모두 읽음» 이 되던 것). 옛 서버는 하한 없음.
    on('conversation:read', (data: { conversation_id: number; user_id: number; last_read_at: string; prev_last_read_at?: string | null }) => {
      const readerMs = new Date(data.last_read_at).getTime();
      const prevMs = data.prev_last_read_at ? new Date(data.prev_last_read_at).getTime() : -Infinity;
      setMessages((prev) => {
        const arr = prev[data.conversation_id];
        if (!arr) return prev;
        let touched = false;
        const next = arr.map((m) => {
          // reader 가 sender 본인이면 skip (자기 메시지 자기가 읽은 건 카운트 X)
          if (m.sender_id === data.user_id) return m;
          // 이 메시지 created_at 이 reader 의 last_read_at 이하면 읽힘 인정.
          // read_by_count 가 other_count 이상이면 더 늘리지 않음.
          const createdMs = new Date(m.created_at).getTime();
          if (createdMs > readerMs || createdMs <= prevMs) return m;
          const cur = m.read_by_count ?? 0;
          const cap = m.other_count ?? Infinity;
          if (cur >= cap) return m;
          touched = true;
          return { ...m, read_by_count: cur + 1 };
        });
        return touched ? { ...prev, [data.conversation_id]: next } : prev;
      });
      // ★ 위 +1 은 즉시 보이게 하는 몫이고, 맞는 숫자는 서버가 센다 — 커서가 초 단위라 읽음과 같은 초에 온 메시지는
      //   구간 계산에서 빠질 수 있다(실측: 상대가 보고 있는데 마지막 두 통이 «0명 읽음»). 잠깐 뒤 서버 숫자로 맞춘다.
      const convId = data.conversation_id;
      const tm = readSyncTimers.get(convId);
      if (tm) window.clearTimeout(tm);
      readSyncTimers.set(convId, window.setTimeout(() => {
        readSyncTimers.delete(convId);
        qtalkApi.listConversationMessagesPaged(convId).then(({ messages: fresh }) => {
          const byId = new Map(fresh.map((f) => [f.id, f]));
          setMessages((prev) => {
            const arr = prev[convId];
            if (!arr) return prev;
            let touched = false;
            const next = arr.map((m) => {
              const f = byId.get(Number(m.id));
              if (!f || typeof f.read_by_count !== 'number') return m;
              if (f.read_by_count === m.read_by_count && f.other_count === m.other_count) return m;
              touched = true;
              return { ...m, read_by_count: f.read_by_count, other_count: f.other_count };
            });
            return touched ? { ...prev, [convId]: next } : prev;
          });
        }).catch(() => null);
      }, 700));
    });

    // 메시지 번역 완료 (비동기 LLM 결과 — 메시지 자체는 이미 발송됨)
    on('message:translated', (data: { id: number; conversation_id: number; translations: Record<string, string>; detected_language: string }) => {
      setMessages((prev) => {
        const arr = prev[data.conversation_id] || [];
        return { ...prev, [data.conversation_id]: arr.map((m) =>
          m.id === data.id
            ? { ...m, translations: data.translations as MockMessage['translations'], detected_language: data.detected_language as MockMessage['detected_language'] }
            : m
        ) };
      });
    });

    // 다중 디바이스 동기화 — 같은 사람이 다른 기기(폰 등)에서 이 대화를 읽으면 이 창의 안 읽음 숫자도 0.
    //   서버가 읽음 처리 때 user:<id> 방으로 쏜다(conversation:read 는 그 대화방을 연 소켓에만 가고, 그것도 «남이 읽음» 용이다).
    //   읽은 뒤 저장된 메시지는 이 신호보다 뒤에 온다. 읽기 전에 저장됐는데 늦게 온 메시지는 위 selfReadAt 이 거른다.
    //   이 창이 스스로 읽어도 같은 신호가 오지만 이미 0 이라 아무 일도 없다(목록을 다시 받지 않는다).
    on('conversation:self-read', (data: { conversation_id: number; last_read_at?: string }) => {
      if (!data?.conversation_id) return;
      const at = data.last_read_at ? new Date(data.last_read_at).getTime() : NaN;
      if (Number.isFinite(at)) selfReadAt.set(data.conversation_id, Math.max(at, selfReadAt.get(data.conversation_id) ?? 0));
      setConversations((prev) => (prev.some((c) => c.id === data.conversation_id && c.unread_count)
        ? prev.map((c) => (c.id === data.conversation_id ? { ...c, unread_count: 0 } : c))
        : prev));
    });

    // 다중 디바이스 동기화 — 같은 user 의 다른 디바이스에서 핀 토글 시 즉시 반영
    on('conversation:pin', (data: { conversation_id: number; pinned_at: string | null }) => {
      setConversations(prev => prev.map(c =>
        c.id === data.conversation_id ? { ...c, my_pinned_at: data.pinned_at } : c
      ));
    });

    // 메모 생성
    on('note:new', (note: qtalkApi.ApiNote) => {
      const mapped = apiNoteToMock(note);
      setNotes((prev) => {
        if (prev.some((n) => n.id === mapped.id)) return prev;
        return [mapped, ...prev];
      });
    });

    return () => {
      if (businessId) leaveRoom(`business:${businessId}`);
      readSyncTimers.forEach((tm) => window.clearTimeout(tm));
      offs.forEach((f) => f());
    };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 대화방 변경 시 room join/leave + 읽음 처리
  useEffect(() => {
    if (!activeConversationId) return;
    joinRoom(`conversation:${activeConversationId}`);
    return () => { leaveRoom(`conversation:${activeConversationId}`); };
  }, [activeConversationId]);

  // 사이클 N+24 — 채팅 실시간 회복 가드:
  //   visibilitychange / focus / online 시 socket.connected 검사 → 끊어졌으면 강제 connect +
  //   active conv 재join. PWA standalone 모드에서 background → foreground 복귀 시 socket 끊김 회귀
  //   ("알림은 오는데 채팅창 새 메시지 안 올라옴") 차단.
  useEffect(() => {
    const tryRecover = () => {
      // 공유 소켓 재연결 — connect 시 활성 room(business/conversation/project) 자동 재join(roomRefs).
      const s = getSocket();
      if (s && !s.connected) {
        try { s.connect(); } catch { /* noop */ }
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') tryRecover(); };
    window.addEventListener('focus', tryRecover);
    window.addEventListener('online', tryRecover);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', tryRecover);
      window.removeEventListener('online', tryRecover);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // 대화방 진입 시 읽음 처리 — 백엔드 last_read_at = NOW() + 로컬 unread_count 0
  // active 인 동안 새 메시지가 와도 socket handler 가 unread 증가를 막아주므로 진입 시 1 회면 충분.
  // 사이클 N+15-D: await markRead → dispatch 순서 강제. 그래야 useUnreadTotal 의 refresh API 가
  // 이미 last_read_at 갱신된 DB 를 읽음. 옛 fire-and-forget 패턴은 race 로 사이드바 숫자 stale.
  useEffect(() => {
    if (!activeConversationId || !user?.id || !businessId) return;
    let cancelled = false;

    const doMarkRead = () => {
      // 사이클 N+15-D — 채팅 리스트 + 사이드바 동시 차감 (같은 frame).
      let prevUnread = 0;
      setConversations(prev => prev.map(c => {
        if (c.id === activeConversationId) { prevUnread = c.unread_count || 0; return { ...c, unread_count: 0 }; }
        return c;
      }));
      if (prevUnread > 0) {
        window.dispatchEvent(new CustomEvent('planq:unread-changed', { detail: { optimisticDelta: -prevUnread } }));
      }
      (async () => {
        try { await qtalkApi.markConversationRead(businessId, activeConversationId); } catch { /* silent */ }
        if (cancelled) return;
        window.dispatchEvent(new Event('planq:unread-changed'));
      })();
    };

    // ★ '실제로 보고 있을 때만' 읽음 처리. 앱을 열어둔 채(백그라운드 브라우저 창 **또는 백그라운드
    //   앱탭**) 또는 URL 로 대화가 자동 복원만 된 경우엔 읽음 처리하지 않고 미읽음 유지.
    //   (사용자 호소: 채팅창을 열지도 않았는데 읽음 처리되어 뱃지가 0)
    //   reallyVisible 이 deps 에 있으므로, 나중에 그 탭을 실제로 보는 순간 이 effect 가 다시 돌아
    //   그때 읽음 처리된다 — 옛 수동 visibilitychange 리스너가 하던 일을 훅이 대신한다.
    if (!reallyVisible) return () => { cancelled = true; };
    doMarkRead();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId, businessId, reallyVisible]);

  // 모바일 PWA background → foreground 복귀 시 회복:
  //   1) socket 강제 재연결 — disconnect 사이 새 conv/message emit 미수신 가능
  //   2) 활성 대화 messages 직접 재로드 — invalidate 만 하면 useEffect deps 가 [activeConversationId]
  //      뿐이라 재실행 안 되어 빈 상태로 멈춤 (회귀 fix)
  //   3) 대화 목록 merge refresh — 새로 생성된 conv 누락 보정
  useVisibilityRefresh(useCallback(() => {
    const s = getSocket();
    if (s && !s.connected) s.connect();
    if (activeConversationId) {
      qtalkApi.listConversationMessages(activeConversationId).then(msgs => {
        const fresh = mapVisibleMessages(msgs);
        setMessages(prev => {
          // 최신 창(50건)은 **서버 값이 정본**이다 (편집·삭제 반영 — feedback_visibility_refresh_server_fresh).
          // ★ 2026-09-10 — 다만 그 창보다 **더 과거로 이미 불러온 것은 버리지 않는다.**
          //   통째 교체는 목록을 짧게 만들고(과거 페이지 유실) 스크롤 위치가 목록 중간을 가리키게 했다
          //   (알림을 눌러 앱을 열면 "이상한 위치"). 창 밖의 옛 메시지는 앞에 그대로 둔다.
          const existing = prev[activeConversationId] || [];
          if (fresh.length === 0) return { ...prev, [activeConversationId]: existing };
          const oldestFreshId = fresh[0].id;
          const older = existing.filter((m) => m.id < oldestFreshId);
          return { ...prev, [activeConversationId]: older.length ? [...older, ...fresh] : fresh };
        });
        setHistoryLoaded(prev => ({ ...prev, [activeConversationId]: true }));
      }).catch(() => null);
    }
    if (businessId) {
      qtalkApi.listBusinessConversations(businessId).then(apiConvs => {
        const all = apiConvs.map(apiConversationToMock);
        // server fresh data 가 client state 를 덮어쓰는 게 default — background 동안 다른 conv 에
        // 도착한 메시지의 unread_count / last_message_at 이 client 에 반영 안 되던 회귀 fix.
        // 신규만 merge 하면 stale. 단 client-only state (선택 상태 등) 는 별도 ref 로 유지.
        // 박제: feedback_visibility_refresh_server_fresh.md
        setConversations(all);
      }).catch(() => null);
      // 사이드바 토탈 unread 도 같이 갱신
      window.dispatchEvent(new Event('planq:unread-changed'));
    }
  }, [activeConversationId, businessId]));

  // 대화 선택 시 메시지 lazy-load — 프로젝트 단위 초기 로드에 포함되지 않은 독립 대화도
  // 활성화되는 순간 메시지를 불러온다. 이미 캐시된 대화는 skip.
  // 일시적 네트워크 에러로 "히스토리가 다 날아가 보이는" 케이스 방지를 위해 1회 자동 재시도 (1.5s 후).
  // 그래도 실패면 messages[id] 를 undefined 로 두어 사용자가 conv 재클릭 시 재시도되게 함.
  useEffect(() => {
    if (!activeConversationId) return;
    // ★ '메시지 배열 존재'가 아니라 '히스토리 로드 완료' 로 판정 — socket 으로 1건만 들어와 배열이
    //   생긴 경우에도 전체 히스토리를 반드시 로드 (운영 회귀: 초기 로드 실패 + 라이브 메시지 1건 →
    //   히스토리 영영 미로드로 "과거 채팅 사라짐").
    if (historyLoaded[activeConversationId]) return;
    const convIdForLoad = activeConversationId;
    setHistoryFailed((prev) => (prev[convIdForLoad] ? { ...prev, [convIdForLoad]: false } : prev));
    let cancelled = false;
    let retryTimer: number | null = null;
    const load = async (attempt: number) => {
      try {
        // ★ has_more 는 **서버가 센 값**을 쓴다. 옛 화면은 "50개 받았으면 더 있다" 로 짐작했는데,
        //   고객 화면은 서버가 삭제·내부 메모를 걸러 주므로 그 짐작이 틀린다.
        const { messages: msgs, hasMore, businessId: convBizId } = await qtalkApi.listConversationMessagesPaged(activeConversationId);
        if (cancelled) return;
        // ★ 2026-09-11 (WORKSPACE_SCOPE_DESIGN Q6) — 서버는 **그 대화의** 권한만 본다. 알림·옛 탭·딥링크로 다른 워크스페이스
        //   대화가 열리면 지금 워크스페이스 화면에 남의 대화가 그려졌다(좌측 목록엔 없는데 본문만 뜨는 상태).
        //   메시지를 상태에 싣지 않고 전환 안내만 — 대화 id 를 같이 기억해 다른 대화로 옮기면 안내가 사라진다.
        if (isOtherWorkspace(convBizId, businessId)) {
          setOtherWsConv({ convId: activeConversationId, bizId: Number(convBizId) });
          return;
        }
        const loaded = mapVisibleMessages(msgs);
        setOlderState((prev) => ({ ...prev, [activeConversationId]: { hasMore, loading: false } }));
        const loadedIds = new Set(loaded.map((m) => m.id));
        setMessages((prev) => {
          // server fresh(최신 페이지) + 쿼리~응답 사이 socket 으로 먼저 들어온 더 최신 메시지 머지(유실 방지)
          const existing = prev[activeConversationId] || [];
          const extra = existing.filter((m) => !loadedIds.has(m.id));
          const merged = extra.length ? [...loaded, ...extra].sort((a, b) => a.id - b.id) : loaded;
          return { ...prev, [activeConversationId]: merged };
        });
        setHistoryLoaded((prev) => ({ ...prev, [activeConversationId]: true }));
      } catch (err) {
        if (cancelled) return;
        if (attempt === 0) {
          retryTimer = window.setTimeout(() => { if (!cancelled) load(1); }, 1500);
        } else {
          // 두 번째도 실패 — 스켈레톤으로 영구히 두지 않는다. 화면이 «불러오지 못함 · 다시 시도» 를 보인다(0-J).
          console.error('[qtalk] 메시지 로드 2회 실패:', err);
          setHistoryFailed((prev) => ({ ...prev, [convIdForLoad]: true }));
        }
      }
    };
    load(0);
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId, historyRetry]);

  // 과거 메시지 무한 로드 — 위로 스크롤 시 ChatPanel 이 onLoadOlder 호출.
  //   대화별 hasMore/loading 추적. oldest 메시지 id 기준 이전 50개 prepend.
  const [olderState, setOlderState] = useState<Record<number, { hasMore: boolean; loading: boolean }>>({});
  const loadOlderMessages = useCallback(async () => {
    const convId = activeConversationIdRef.current;
    if (!convId) return;
    const cur = messages[convId] || [];
    if (cur.length === 0) return;
    setOlderState((p) => {
      const st = p[convId];
      if (st && (st.loading || !st.hasMore)) return p; // 이미 로딩 중/더 없음
      return { ...p, [convId]: { hasMore: st?.hasMore ?? true, loading: true } };
    });
    const oldestId = cur[0].id;
    try {
      const { messages: older, hasMore } = await qtalkApi.loadOlderMessages(convId, oldestId);
      setMessages((prev) => {
        const existing = prev[convId] || [];
        const existIds = new Set(existing.map((m) => m.id));
        const fresh = mapVisibleMessages(older).filter((m) => !existIds.has(m.id));
        if (fresh.length === 0) return prev;
        return { ...prev, [convId]: [...fresh, ...existing] };
      });
      setOlderState((p) => ({ ...p, [convId]: { hasMore, loading: false } }));
    } catch {
      setOlderState((p) => ({ ...p, [convId]: { hasMore: p[convId]?.hasMore ?? true, loading: false } }));
    }
  }, [messages]);

  // 대화 안 검색 결과로 이동 — 아직 안 불러온 옛 메시지면 거기까지 200개씩 불러온다(최대 10번 = 2000개).
  //   찾으면 true. 화면(ChatPanel)이 그 뒤 그 메시지로 굴린다.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const loadUntilMessage = useCallback(async (msgId: number): Promise<boolean> => {
    const convId = activeConversationIdRef.current;
    if (!convId) return false;
    let list = messagesRef.current[convId] || [];
    if (list.some((m) => m.id === msgId)) return true;
    for (let i = 0; i < 10 && list.length > 0; i += 1) {
      const { messages: older, hasMore } = await qtalkApi.loadOlderMessages(convId, list[0].id, 200);
      const existIds = new Set(list.map((m) => m.id));
      const fresh = mapVisibleMessages(older).filter((m) => !existIds.has(m.id));
      list = [...fresh, ...list];
      setMessages((prev) => {
        const cur = prev[convId] || [];
        const ids = new Set(cur.map((m) => m.id));
        return { ...prev, [convId]: [...fresh.filter((m) => !ids.has(m.id)), ...cur] };
      });
      setOlderState((p) => ({ ...p, [convId]: { hasMore, loading: false } }));
      if (list.some((m) => m.id === msgId)) return true;
      if (!hasMore || fresh.length === 0) break;
    }
    return false;
  }, []);

  // 활성 대화 older 상태 — 첫 로드가 서버의 has_more 를 그대로 심어 둔다(짐작 제거).
  //   olderState 가 아직 없는 순간(캐시로 먼저 그려진 화면 등)에만 옛 짐작을 폴백으로 쓴다.
  const activeMsgCount = activeConversationId ? (messages[activeConversationId]?.length || 0) : 0;
  const activeOlder = activeConversationId ? olderState[activeConversationId] : undefined;
  const hasMoreOlder = activeOlder ? activeOlder.hasMore : activeMsgCount >= 50;
  const loadingOlder = !!activeOlder?.loading;

  // 프로젝트 변경 시 room join/leave — 독립 대화(-1/null)는 스킵
  useEffect(() => {
    if (!activeProjectId || activeProjectId <= 0) return;
    joinRoom(`project:${activeProjectId}`);
    return () => { leaveRoom(`project:${activeProjectId}`); };
  }, [activeProjectId]);

  // ── path-param 진입 시 conv 의 project_id 자동 매핑 ──
  // /talk/:convId 로 진입하면 activeConversationId 만 세팅된 상태.
  // listBusinessConversations 가 끝나 conversations 가 채워지면 그 conv 의 project_id 를 찾아 activeProjectId 도 세팅.
  useEffect(() => {
    if (!activeConversationId) return;
    if (activeProjectId) return;
    const conv = conversations.find(c => c.id === activeConversationId);
    if (conv && conv.project_id) {
      setActiveProjectId(conv.project_id);
    }
  }, [activeConversationId, activeProjectId, conversations]);

  // ── 초기 로드: 프로젝트 + 대화 병렬 fetch + 캐시 저장 ──
  // 사이클 N+15-A: listProjects + listBusinessConversations 직렬 → 병렬. 게이트 spinner 없이
  // 캐시(있으면) 즉시 표시 → 백그라운드 fresh fetch → 도착하면 덮어쓰기 + 캐시 갱신.
  useEffect(() => {
    if (!businessId) { setLoading(false); return; }
    let cancelled = false;
    (async () => {
      try {
        setLoadError(null);
        const bid = Number(businessId);
        // ★ 끝나지 않는 요청은 **영원한 스피너**가 된다 (2026-09-02 운영 신고:
        //   "좌측 메뉴랑 다 나오는데 콘텐츠만 안나오고 로딩중이야. 리스트랑 상세 안나와.").
        //   모바일에서 요청이 한 번 멈추면 finally 가 영영 안 돌아 loading 이 true 로 굳는다.
        //   시간 제한을 걸어 **실패로 떨어뜨린다** — 실패하면 화면이 이유와 다시 시도를 준다.
        const [projList, convList] = await withLoadTimeout(Promise.all([
          qtalkApi.listProjects(businessId),
          // 멤버는 «전체» 방을 먼저 보장한다(없으면 만들고 참여자를 맞춘다 — services/team_channel). 고객은 부르지 않는다(403).
          (userRef.current?.business_role === 'client' ? Promise.resolve(null) : getTeamChannel(bid).catch(() => null))
            .then(() => qtalkApi.listBusinessConversations(businessId)).catch(() => [] as qtalkApi.ApiConversation[]),
        ]));
        if (cancelled) return;

        const mappedProjects = projList.map(apiProjectToMock);
        const mappedConvs = convList.map(apiConversationToMock);
        setProjects(mappedProjects);
        setConversations(mappedConvs);
        setConvsRaw(prev => {
          const next = { ...prev };
          for (const c of convList) next[c.id] = c;
          return next;
        });
        saveQtalkCache(bid, mappedProjects, mappedConvs);

        // 고객은 자기 대화방을 바로 연다(Irene 2026-08-31 «고객만 자동 선택») — 아래 프로젝트 effect 에도 같은 규칙이 있지만
        //   그 effect 는 프로젝트가 골라졌을 때만 돈다. 프로젝트 없는 고객 대화방(초대 수락 때 생기는 환영 방)만 있는 고객은
        //   영영 «대화를 시작해 보세요» 빈 판을 봤다(2026-11-03 첫 길 점검 · Fable). 폰·태블릿 드릴다운은 목록부터(뒤로 가기 규칙).
        const isClientBoot = userRef.current?.business_role === 'client';
        const drilldownBoot = typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches;
        if (isClientBoot && !drilldownBoot && mappedConvs.length > 0) {
          const customer = mappedConvs.find((c) => c.channel_type === 'customer');
          const pick = (customer ?? mappedConvs[0]).id;
          setActiveConversationId((prev) => prev ?? pick);
        }

        if (mappedProjects.length > 0) {
          const params = new URLSearchParams(window.location.search);
          const qpid = Number(params.get('project'));
          if (qpid && mappedProjects.some((p) => p.id === qpid)) {
            setActiveProjectId((prev) => prev ?? qpid);
          }
        }
      } catch (err: unknown) {
        if (cancelled) return;
        setLoadError(mapApiError(err, tErr));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId, reloadKey]);

  // 워크스페이스 전환 시 캐시 재 hydrate — 옛 워크스페이스 state 가 잠시 보이는 회귀 차단
  useEffect(() => {
    if (!businessId) return;
    const cached = loadQtalkCache(Number(businessId));
    if (cached) {
      setProjects(cached.projects);
      setConversations(cached.conversations);
      setLoading(false);
    } else {
      setProjects([]);
      setConversations([]);
      setLoading(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);

  // ── 프로젝트 선택 시 해당 프로젝트 데이터 전부 fetch ──
  useEffect(() => {
    // 독립 대화(activeProjectId<=0 / null)는 프로젝트 데이터 fetch 스킵 — /api/projects/-1/* 404 방지
    if (!activeProjectId || activeProjectId <= 0) return;
    let cancelled = false;
    (async () => {
      try {
        // ★ 이 경로에는 시간 상한이 **없었다** — 초기 로드(위)에만 걸어 두고 여기를 빠뜨렸다.
        //   `/talk?project=N` 으로 들어오면 이 effect 가 화면을 그리는데, 요청 하나가 안 끝나면
        //   finally 가 영영 안 돌아 **스피너가 무한**이다 (Irene 2026-09-02:
        //   "프로젝트 채팅 누르면 넘어가서 계속 로딩되고 있어").
        //   같은 규칙을 같은 함수로 — 상한에 걸리면 실패로 떨어져 화면이 이유와 [다시 시도]를 준다.
        if (!cancelled) setProjectDataError(null);   // 재시도·프로젝트 전환 시 이전 오류를 남기지 않는다
        const [convList, tasksList, notesList, issuesList, candidatesList] = await withLoadTimeout(Promise.all([
          // ★ 5개 중 이것만 .catch() 가 없다 — 의도된 것이다. 대화 목록이 없으면 작업대가 성립하지 않으니
          //   실패를 삼키지 않고 아래 catch 로 보낸다. 다만 그 결과는 **작업대에만** 표시된다(페이지를 안 덮는다).
          qtalkApi.listProjectConversations(activeProjectId),
          qtalkApi.listProjectTasks(activeProjectId).catch(() => [] as qtalkApi.ApiTask[]),
          qtalkApi.listProjectNotes(activeProjectId).catch(() => [] as qtalkApi.ApiNote[]),
          qtalkApi.listProjectIssues(activeProjectId).catch(() => [] as qtalkApi.ApiIssue[]),
          qtalkApi.listProjectCandidates(activeProjectId, showHiddenCandidates).catch(() => [] as qtalkApi.ApiTaskCandidate[]),
        ]));
        if (cancelled) return;

        const mappedConvs = convList.map(apiConversationToMock);
        setConversations((prev) => {
          // 다른 프로젝트 대화는 유지
          const others = prev.filter((c) => c.project_id !== activeProjectId);
          // ★ 프로젝트 대화 API(/api/projects/:id/conversations)는 맨 행만 준다 — 마지막 대화 미리보기·안읽음·핀·읽은 시각이 없다.
          //   그대로 덮으면 대화방을 고르는 순간 목록 줄이 «아직 대화가 없어요»·안읽음 0 으로 바뀌었다(2026-10-29 시연 영상 녹화 중 발견).
          //   그 네 칸은 워크스페이스 목록(/api/conversations/:biz)이 정본이라 이전 값을 지킨다(새 메시지는 소켓이 따로 갱신).
          const byId = new Map(prev.map((c) => [c.id, c]));
          const merged = mappedConvs.map((m) => {
            const old = byId.get(m.id);
            if (!old) return m;
            return {
              ...m,
              last_message_preview: m.last_message_preview ?? old.last_message_preview,
              // 안읽음은 이 API 가 아예 안 준다 — 늘 지금 상태(prev)가 맞다(읽음 처리가 먼저 끝났으면 이미 0)
              unread_count: old.unread_count,
              my_pinned_at: m.my_pinned_at ?? old.my_pinned_at,
              my_last_read_at: m.my_last_read_at ?? old.my_last_read_at,
            };
          });
          return [...others, ...merged];
        });
        // raw 응답도 캐시 (ChatSettingsModal 의 translation_* prefill 용)
        setConvsRaw((prev) => {
          const next = { ...prev };
          for (const c of convList) next[c.id] = c;
          return next;
        });

        // 활성 대화 자동 선택 (customer 채널 우선)
        //   ★ 데스크탑(3컬럼)에서만. ≤1024px 는 리스트↔대화 드릴다운이라 자동 선택이
        //   "뒤로 가기가 안 되는" 버그가 된다 — 뒤로 눌러 null 로 만들어도 목록이 다시
        //   로드되는 순간(소켓 갱신·foreground 복귀) 여기서 대화를 다시 열어버린다.
        //   운영 실측 2026-08-25(iOS 앱): 리스트로 영영 못 돌아감.
        const drilldown = typeof window !== 'undefined'
          && window.matchMedia('(max-width: 1024px)').matches;
        //   ★ 자동 선택은 **고객에게만** (Irene 2026-08-31).
        //     고객은 대화가 사실상 하나라 바로 열리는 게 맞다. 반면 내부 직원은 내부 논의하려고
        //     들어와도 "고객 채널 우선" 규칙이 고객방을 열어버렸다 —
        //     "내부채팅인지 고객채팅인지 뭘 알고 고객채팅으로 바로 보내는 거야?"
        //     내부 사용자는 목록을 보고 고르게 둔다.
        const isClientUser = userRef.current?.business_role === 'client';
        if (!cancelled && mappedConvs.length > 0 && !drilldown && isClientUser) {
          const current = mappedConvs.find((c) => c.id === activeConversationId);
          if (!current) {
            const customer = mappedConvs.find((c) => c.channel_type === 'customer');
            setActiveConversationId(customer?.id ?? mappedConvs[0].id);
          }
        }

        // 사이클 N+15-A — 메시지는 활성 채널 우선, 나머지는 백그라운드 채움.
        // 옛 Promise.all 동기 게이트는 사용자가 활성 대화 메시지를 보기까지 모든 채널 응답을 기다리게
        // 만들어 초기 로드를 N x roundtrip 까지 늘렸음. 활성 conv lazy-load effect (line 495+) 가
        // 이미 즉시 fetch 하므로 여기선 백그라운드 prefetch 만 — 채널 전환 시 즉시성 유지.
        const targetActiveId = (() => {
          const current = mappedConvs.find((c) => c.id === activeConversationId);
          if (current) return current.id;
          const customer = mappedConvs.find((c) => c.channel_type === 'customer');
          return customer?.id ?? mappedConvs[0]?.id;
        })();
        for (const c of mappedConvs) {
          if (c.id === targetActiveId) continue; // active 는 별도 effect 가 처리
          // 히스토리 로드 완료된 대화는 skip — 다시 fetch 하지 않음 (1건 socket 배열만 있는 건 로드 필요)
          if (historyLoaded[c.id]) continue;
          (async () => {
            try {
              const msgs = await qtalkApi.listConversationMessages(c.id);
              if (cancelled) return;
              const loaded = mapVisibleMessages(msgs);
              const loadedIds = new Set(loaded.map((m) => m.id));
              setMessages((prev) => {
                const existing = prev[c.id] || [];
                const extra = existing.filter((m) => !loadedIds.has(m.id));
                const merged = extra.length ? [...loaded, ...extra].sort((a, b) => a.id - b.id) : loaded;
                return { ...prev, [c.id]: merged };
              });
              setHistoryLoaded((prev) => ({ ...prev, [c.id]: true }));
            } catch { /* silent — 채널 전환 시 lazy-load 가 재시도 */ }
          })();
        }

        // 기타 데이터 누적
        setTasks((prev) => {
          const others = prev.filter((t) => t.project_id !== activeProjectId);
          return [...others, ...tasksList.map(apiTaskToMock)];
        });
        setNotes((prev) => {
          const others = prev.filter((n) => n.project_id !== activeProjectId);
          return [...others, ...notesList.map(apiNoteToMock)];
        });
        setIssues((prev) => {
          const others = prev.filter((i) => i.project_id !== activeProjectId);
          return [...others, ...issuesList.map(apiIssueToMock)];
        });
        setCandidates((prev) => {
          const others = prev.filter((c) => c.project_id !== activeProjectId);
          return [...others, ...candidatesList.map(apiCandidateToMock)];
        });
      } catch (err) {
        // ★ 여태 console.error 로만 삼켰다 — 화면은 **아무 말 없이 비어 있거나 로딩 중**이었다
        //   (Irene 2026-08-31 "리스트는 안나오고 계속 로딩중"). 사용자에겐 고장과 구별되지 않는다.
        //   무엇이 실패했는지 말하고, 다시 시도할 길을 준다.
        // eslint-disable-next-line no-console
        console.error('[QTalk] project data load failed', err);
        // ★★ 그런데 **페이지 전체를 오류 화면으로 덮으면 안 된다** (Irene 2026-09-03):
        //   프로젝트에서 파일을 공유하고 [대화방 열기] 를 눌렀더니 "불러오지 못했습니다" 가 떴다.
        //   여기서 실패하는 것은 **프로젝트 작업대 데이터**(대화목록·업무·메모·이슈·후보)이지
        //   대화 자체가 아니다. 그런데 setLoadError 가 페이지 레벨이라 대화까지 통째로 가렸다.
        //   게다가 5개 중 listProjectConversations 만 .catch() 가 없어 그 하나의 실패·타임아웃(15초)이
        //   전체를 throw 시켰다.
        //   → 이 실패는 작업대 영역에만 표시하고, 대화는 계속 보이게 한다.
        // ★ 프로젝트 멤버가 아니어서 막힌 것은 고장이 아니다(운영 #473) — 다시 시도·신고가 아니라 이유와 할 일을 말한다.
        if (!cancelled) setProjectDataError((err instanceof Error && err.message === 'not_project_member') ? NOT_PROJECT_MEMBER : mapApiError(err, tErr));
      } finally {
        // 실패했든 아니든 **로딩은 끝난다**. 안 내리면 스피너가 영원히 돈다.
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeProjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 독립 대화 선택 시 conv 스코프 데이터 fetch (notes/issues/candidates/tasks) ──
  // ★ 2026-12-07 — 주소(?conv=)로 바로 열거나 새로고침하면 activeConversationId 가 대화 목록보다 먼저 정해진다.
  //   deps 가 activeConversationId 뿐이라 그 순간 목록에 없어 return 하고 **다시 안 불렀다** → 독립 대화 작업대의
  //   후보·메모·이슈가 0 으로 남았다(업무 후보 합치기 실브라우저 검사가 잡음). «이 대화가 독립 대화로 확인됨» 을 deps 에 둔다
  //   — 목록 전체를 deps 에 넣으면 새 메시지마다 다시 불린다.
  const activeStandaloneKnown = !!activeConversationId && conversations.some((c) => c.id === activeConversationId && !c.project_id);
  useEffect(() => {
    if (!activeConversationId) return;
    // 활성 대화가 프로젝트 연결이면 프로젝트 useEffect 가 이미 처리함
    const conv = conversations.find(c => c.id === activeConversationId);
    if (!conv || conv.project_id) return;
    let cancelled = false;
    (async () => {
      try {
        const [notesList, issuesList, candList, tasksList] = await Promise.all([
          qtalkApi.listConvNotes(activeConversationId).catch(() => [] as qtalkApi.ApiNote[]),
          qtalkApi.listConvIssues(activeConversationId).catch(() => [] as qtalkApi.ApiIssue[]),
          qtalkApi.listConvCandidates(activeConversationId, showHiddenCandidates).catch(() => [] as qtalkApi.ApiTaskCandidate[]),
          qtalkApi.listConvTasks(activeConversationId).catch(() => [] as qtalkApi.ApiTask[]),
        ]);
        if (cancelled) return;
        // 기존 이 conv 스코프 항목은 덮어쓰기, 다른 스코프는 유지
        setNotes(prev => [
          ...prev.filter(n => n.conversation_id !== activeConversationId),
          ...notesList.map(apiNoteToMock).map(n => ({ ...n, conversation_id: activeConversationId })),
        ]);
        setIssues(prev => [
          ...prev.filter(i => i.conversation_id !== activeConversationId),
          ...issuesList.map(apiIssueToMock).map(i => ({ ...i, conversation_id: activeConversationId })),
        ]);
        setCandidates(prev => [
          ...prev.filter(c => c.conversation_id !== activeConversationId),
          ...candList.map(apiCandidateToMock),
        ]);
        setTasks(prev => [
          ...prev.filter(t => t.conversation_id !== activeConversationId),
          ...tasksList.map(apiTaskToMock).map(t => ({ ...t, conversation_id: activeConversationId })),
        ]);
      } catch { /* silent */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversationId, activeStandaloneKnown]);

  // ── #298 "이전 후보 보기" 가 아무 일도 안 하던 것 ──
  //   위 두 effect 는 showHiddenCandidates 를 **읽으면서 deps 에는 넣지 않았다**(게다가
  //   eslint-disable 로 경고까지 꺼져 있어 정적 검사에도 안 걸렸다). 그래서 토글을 눌러도
  //   버튼 라벨만 "최근만 보기" 로 바뀌고 목록은 그대로 — 기능이 죽은 것으로 보였다.
  //   ★ 위 effect 의 deps 에 넣는 방식은 쓰지 않는다: 대화목록·업무·메모·이슈까지 통째로
  //     다시 불리고 "활성 대화 자동 선택" 까지 재발화해 보고 있던 대화가 튄다.
  //     토글이 바꾸는 건 후보 목록뿐이므로 **후보만** 다시 부른다.
  const hiddenToggleMounted = useRef(false);
  const [candReloadTick, setCandReloadTick] = useState(0);
  useEffect(() => {
    // 최초 1회는 위 두 effect 가 이미 같은 값으로 불렀다 — 중복 호출 방지.
    if (!hiddenToggleMounted.current) { hiddenToggleMounted.current = true; return; }
    let cancelled = false;
    (async () => {
      // 프로젝트에 속한 대화면 프로젝트 스코프가 후보의 주인이다 (위 effect 와 같은 분기).
      if (activeProjectId && activeProjectId > 0) {
        const list = await qtalkApi.listProjectCandidates(activeProjectId, showHiddenCandidates).catch(() => null);
        if (cancelled || !list) return;
        setCandidates((prev) => [
          ...prev.filter((c) => c.project_id !== activeProjectId),
          ...list.map(apiCandidateToMock),
        ]);
        return;
      }
      if (activeConversationId) {
        const list = await qtalkApi.listConvCandidates(activeConversationId, showHiddenCandidates).catch(() => null);
        if (cancelled || !list) return;
        setCandidates((prev) => [
          ...prev.filter((c) => c.conversation_id !== activeConversationId),
          ...list.map(apiCandidateToMock),
        ]);
      }
    })();
    return () => { cancelled = true; };
  }, [showHiddenCandidates, activeProjectId, activeConversationId, candReloadTick]);

  const toggleLeft = () => {
    setLeftCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem(STORAGE_LEFT, next ? '1' : '0'); } catch { /* quota */ }
      return next;
    });
  };
  const toggleRight = () => {
    setRightCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem(STORAGE_RIGHT, next ? '1' : '0'); } catch { /* quota */ }
      return next;
    });
  };

  // 같은 대화를 재클릭하면 선택 해제 (토글). 통일된 UX 원칙 — CLAUDE.md 참조.
  const handleSelectConversation = (projectId: number, conversationId: number) => {
    if (activeConversationId === conversationId) {
      setActiveConversationId(null);
      return;
    }
    // LeftPanel 의 standalone 그룹은 fake projectId=-1 을 넘김 → 독립 채팅은 activeProjectId null.
    setActiveProjectId(projectId > 0 ? projectId : null);
    setActiveConversationId(conversationId);
  };
  const handleSelectChannel = (conversationId: number) => {
    setActiveConversationId(prev => prev === conversationId ? null : conversationId);
  };
  // 모바일 master-detail 드릴다운 — 대화 패널에서 리스트로 돌아가기
  const handleMobileBack = () => {
    setActiveConversationId(null);
  };

  // ── 프로젝트 생성 ──
  const handleCreateProject = async (data: ProjectFormData) => {
    if (!businessId) return;
    try {
      const created = await qtalkApi.createProject({
        business_id: businessId,
        name: data.name,
        description: data.description || undefined,
        client_company: data.client_company || undefined,
        start_date: data.start_date || undefined,
        end_date: data.end_date || undefined,
        color: data.color || undefined,
        kind: data.kind,
        // ★ project_type 을 안 보내 «지속 구독» 을 골라도 일시 프로젝트로 생겼다(프로젝트 화면 경로는 보냈다)
        project_type: data.project_type,
        members: data.members.map((m) => ({ user_id: m.user_id, role: m.role, is_default: m.is_default })),
        clients: data.clients.map((c) => ({ name: c.name, email: c.email })),
        client_ids: data.client_ids,
        // #95 — 채널 토글 전달 (옛 버그: 누락돼 Q Talk 경로에서 토글 무시 + 항상 채널 0개). Q Project 경로와 일관.
        channels: data.channels,
      });
      const mapped = apiProjectToMock(created);
      setProjects((prev) => [mapped, ...prev]);
      setActiveProjectId(mapped.id);
      setActiveConversationId(null);
      setModalOpen(false);
      showNotice(t('page.projectCreated', { name: mapped.name }));
      return true; // 만들기 성공 — 모달이 입력 초안을 지운다
    } catch (err: unknown) {
      showNotice(t('page.createFailed', { msg: mapApiError(err, tErr) }));
      return false;
    }
  };

  // ── 새 대화 생성 ──
  const handleCreateChat = async (data: NewChatFormData) => {
    if (!businessId) return;
    try {
      // "+ 새 프로젝트 만들기" 모드면 프로젝트 먼저 생성 후 그 id 로 채팅 생성.
      // 실패 시 채팅 생성 안 함 (파편 데이터 방지). 프로젝트는 best-effort 로 그대로 둠.
      let finalProjectId = data.project_id;
      if (data.new_project_name && data.new_project_name.trim()) {
        const r = await apiFetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            business_id: businessId,
            name: data.new_project_name.trim(),
            project_type: 'ongoing',
            members: [],
            clients: [],
          }),
        });
        const j = await r.json();
        if (!j.success || !j.data?.id) {
          throw new Error(j.message || (t('page.projectCreateFailed', '프로젝트 생성 실패') as string));
        }
        finalProjectId = j.data.id;
        // 새로 만든 프로젝트를 좌측 리스트에 즉시 반영 (필드 부족분은 기본값 채움)
        setProjects((prev) => prev.some((p) => p.id === j.data.id) ? prev : [
          {
            id: j.data.id, name: j.data.name, business_id: businessId,
            client_company: '', status: 'active',
            default_assignee_id: null, members: [], clients: [],
            has_cue_activity: false, unread_count: 0,
          } as unknown as MockProject,
          ...prev,
        ]);
      }
      const conv = await qtalkApi.createConversation({
        business_id: businessId,
        title: data.title,
        project_id: finalProjectId,
        client_id: data.client_id,
        // 고객을 골랐거나 "링크로 들어올 방" 을 켰으면 고객 대화방이다.
        //   서버(guest_admin)가 `channel_type === 'customer'` 만 링크를 내주므로 여기서 결정된다.
        channel_type: (data.client_id != null || data.guest_link_room) ? 'customer' : undefined,
        participant_user_ids: data.participant_user_ids,
        auto_extract_enabled: data.auto_extract_enabled,
        translation_enabled: data.translation_enabled,
        translation_languages: data.translation_languages,
        project_auto_join: data.project_auto_join,
      });
      const mapped = apiConversationToMock(conv);
      setConversations((prev) => [mapped, ...prev.filter((c) => c.id !== mapped.id)]);
      // raw 응답도 캐시 (설정 모달 prefill 용)
      setConvsRaw((prev) => ({ ...prev, [conv.id]: conv }));
      // 독립 대화(project_id null)는 activeProjectId 도 null 로 초기화해야 ChatPanel 이 standalone 브랜치로 렌더한다.
      setActiveProjectId(conv.project_id || null);
      setActiveConversationId(conv.id);
      setChatModalOpen(false);
      showNotice(t('page.chatCreated', { title: conv.title }));
    } catch (err: unknown) {
      showNotice(t('page.createFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  const [extracting, setExtracting] = useState(false);
  // 작업대 담당자 셀렉트용 워크스페이스 멤버 (Cue 는 RightPanel 에서 걸러진다)
  const [wsMembers, setWsMembers] = useState<Array<{ user_id: number; name: string; role?: string; is_ai?: boolean }>>([]);
  useEffect(() => {
    if (!businessId) return;
    // ★ 고객(Client)은 워크스페이스 멤버 목록을 볼 수 없다 — 부르면 403 이고,
    //   그 403 이 고객 화면 콘솔을 채운다(2026-09-02 재현: 한 화면에 2건).
    //   멘션 후보는 멤버 기능이라 고객에게는 애초에 필요 없다. 아예 부르지 않는다.
    if (user?.business_role === 'client') { setWsMembers([]); return; }
    let alive = true;
    (async () => {
      try {
        const r = await fetchMembers(businessId);
        const j = await r.json();
        if (!alive || !j.success) return;
        setWsMembers((j.data || []).map((m: { user_id: number; name?: string; user?: { name?: string }; role?: string; is_ai?: boolean }) => ({
          user_id: m.user_id,
          name: m.name || m.user?.name || `#${m.user_id}`,
          role: m.role,
          is_ai: m.is_ai,
        })));
      } catch { /* 작업대 담당자 셀렉트는 부가 — 실패해도 채팅은 동작 */ }
    })();
    return () => { alive = false; };
  // user 를 deps 에 넣는다 — 역할이 바뀌면(워크스페이스 전환) 다시 판단해야 한다.
  }, [businessId, user?.business_role]);

  // 청크 2: 메시지 전송 (사이클 O4 — existingFileIds 추가).
  // 사이클 N+15-E — Optimistic local insertion. 사용자 클릭 즉시 메시지 표시 (네트워크 RT 0ms 인상).
  // tempId(음수) → API 성공 시 real id 로 replace. 실패 시 표시는 유지 + 추후 재시도 UI 가능.
  // 반환값 — 저장 성공 여부. 입력창(ChatPanel)이 실패면 비웠던 글·첨부를 되돌린다(2026-10-08 0-J).
  const handleSendMessage = async (body: string, files?: File[], existingFileIds?: number[], existingPostIds?: number[], replyToId?: number): Promise<boolean> => {
    if (!activeConversationId) return false;
    const convId = activeConversationId; // 클로저 안정화
    const hasAttachments = (files && files.length > 0) || (existingFileIds && existingFileIds.length > 0);
    const hasPosts = existingPostIds && existingPostIds.length > 0;
    const content = body.trim();
    if (!content && !hasAttachments && !hasPosts) return false;
    // 옵티미스틱: 사용자 본인 메시지를 즉시 화면에 (음수 tempId).
    const tempId = -Date.now();
    const optimisticMsg: MockMessage | null = (content || hasAttachments) ? {
      id: tempId,
      conversation_id: convId,
      sender_id: Number(user?.id || 0),
      sender_name: displayName(user, i18n.language),
      sender_role: 'member' as const,
      sender_color: '#0D9488',
      body: content,
      created_at: new Date().toISOString(),
      is_question: content.endsWith('?'),
      attachments: [],
      translations: null,
      detected_language: null,
      reply_to_message_id: replyToId || null,
    } : null;
    if (optimisticMsg) {
      setMessages((prev) => ({ ...prev, [convId]: [...(prev[convId] || []), optimisticMsg] }));
      setConversations((prev) => prev.map((c) =>
        c.id === convId ? { ...c, last_message_at: optimisticMsg.created_at } : c
      ));
    }
    try {
      const created = (content || hasAttachments)
        ? await qtalkApi.sendMessage(convId, content, replyToId, hasAttachments ? {
          // 새로 올리는 것이 전부 이미지면 «이미지», 기존 파일(종류 모름)이 섞이거나 다른 파일이면 «파일»
          kind: (!existingFileIds?.length && (files || []).every((f) => f.type.startsWith('image/'))) ? 'image' : 'file',
          count: (files?.length || 0) + (existingFileIds?.length || 0),
        } : undefined)
        : { id: 0 } as Awaited<ReturnType<typeof qtalkApi.sendMessage>>;
      const attachmentResults: qtalkApi.ApiMessageAttachment[] = [];
      // 새 파일(고객 채팅 — 고객은 파일함에 못 올린다)도 고른 순서대로 **하나씩** — 병렬이면 저장 순서가 매번 달랐다.
      let uploadFailed = 0;
      if (files && files.length > 0 && created.id) {
        for (const f of files) {
          try { attachmentResults.push(await qtalkApi.uploadMessageAttachment(convId, created.id, f)); }
          catch { uploadFailed += 1; }
        }
      }
      if (uploadFailed > 0) showNotice(t('page.attachPartFailed', { count: uploadFailed, total: files!.length }));
      // ★ 2026-11-06 — 고른 순서대로 **하나씩** 붙인다. 병렬이면 서버 저장 순서(새로고침 뒤 순서)가 매번 달랐다.
      //   실패는 삼키지 않는다 — 몇 장이 빠졌는지 알린다(옛: 3장 중 2장만 붙어도 아무 말이 없었다).
      let linkFailed = 0;
      if (existingFileIds && existingFileIds.length > 0 && created.id) {
        for (const id of existingFileIds) {
          try { attachmentResults.push(await qtalkApi.linkExistingFileToMessage(convId, created.id, id)); }
          catch { linkFailed += 1; }
        }
      }
      if (linkFailed > 0) showNotice(t('page.attachPartFailed', { count: linkFailed, total: existingFileIds!.length }));
      // post(문서) 첨부 — share-to-chat 으로 카드 메시지 별도 생성
      if (hasPosts) {
        const { sharePostToChat } = await import('../../services/posts');
        await Promise.allSettled(
          existingPostIds!.map((pid) => sharePostToChat(pid, { conversation_id: convId }))
        );
      }
      // 옵티미스틱 메시지를 real id 메시지로 교체. socket message:new 가 이미 추가했을 수도 있어 dedup.
      if (created.id) {
        const mapped = apiMessageToMock({ ...created, attachments: attachmentResults });
        setMessages((prev) => {
          const arr = prev[convId] || [];
          // optimistic tempId 제거 + real id 가 이미 있으면 **첨부를 합쳐** 넣고, 없으면 append
          //   ★ 2026-11-06 «3개 넣었는데 1개» — 11-04 부터 소켓 message:new(첨부 0개)가 거의 늘 먼저 자리를 잡는다.
          //   옛 코드는 그때 여기서 받은 온전한 첨부 목록을 버려, 첨부가 message:attachment 소켓에만 달렸다
          //   (재연결·방 join 이 늦으면 일부만 도착 → 새로고침해야 3개). 응답 순서(= 고른 순서)를 앞에, 소켓으로만 온 것은 뒤에.
          const withoutTemp = arr.filter((m) => m.id !== tempId);
          if (withoutTemp.some((m) => m.id === mapped.id)) {
            return { ...prev, [convId]: withoutTemp.map((m) => {
              if (m.id !== mapped.id) return m;
              const fromResp = mapped.attachments || [];
              const extra = (m.attachments || []).filter((a) => !fromResp.some((x) => x.id === a.id));
              return { ...m, attachments: [...fromResp, ...extra] };
            }) };
          }
          return { ...prev, [convId]: [...withoutTemp, mapped] };
        });
        // 내가 보낸 메시지도 대화 리스트 상단으로 끌어올림
        setConversations((prev) => prev.map((c) =>
          c.id === convId ? { ...c, last_message_at: mapped.created_at } : c
        ));
      }
      // post 만 첨부했거나, post 도 같이 첨부했으면 fresh 로 카드 메시지 끌어옴
      if (hasPosts) {
        try {
          const fresh = await qtalkApi.listConversationMessages(convId);
          setMessages((prev) => ({ ...prev, [convId]: mapVisibleMessages(fresh) }));
        } catch { /* skip */ }
      }
      // 번역 폴링 fallback — Socket.IO `message:translated` 이벤트가 안 도착해도
      // 4초 후 GET 으로 직접 갱신해 translations 보장. 옛 번들에서도 동작.
      const conv = conversations.find(c => c.id === convId);
      if (conv && (conv as MockConversation & { translation_enabled?: boolean }).id) {
        setTimeout(async () => {
          try {
            const fresh = await qtalkApi.listConversationMessages(convId);
            const target = fresh.find(m => m.id === created.id);
            if (target?.translations) {
              setMessages((prev) => {
                const arr = prev[convId] || [];
                return { ...prev, [convId]: arr.map(m =>
                  m.id === created.id
                    ? { ...m, translations: target.translations as MockMessage['translations'], detected_language: target.detected_language as MockMessage['detected_language'] }
                    : m
                ) };
              });
            }
          } catch { /* silent */ }
        }, 4000);
      }
      return true;
    } catch (err: unknown) {
      // 사이클 N+15-E — 옵티미스틱 메시지 실패 시 화면에서 제거 (phantom 방지).
      //   글은 사라지지 않는다 — false 를 받은 입력창이 보내려던 글·첨부를 되돌린다(0-J).
      setMessages((prev) => {
        const arr = prev[convId];
        if (!arr) return prev;
        return { ...prev, [convId]: arr.filter((m) => m.id !== tempId) };
      });
      showNotice(t('page.sendFailed', { msg: mapApiError(err, tErr) }));
      return false;
    }
  };

  // 청크 2: 채널 이름 변경
  // 응대 상태·담당 — 칩(CareChips)의 낙관 갱신·서버 결과·되돌리기를 목록 상태에 합친다
  const handleCareChange = useCallback((conversationId: number, care: ConvCare | null) => {
    setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, care } : c)));
  }, []);

  const handleRenameConversation = async (conversationId: number, name: string) => {
    try {
      const updated = await qtalkApi.updateConversation(conversationId, { display_name: name });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, name: updated.display_name || updated.title || c.name } : c)));
    } catch (err: unknown) {
      showNotice(t('page.renameFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  // 청크 2: 자동 추출 토글
  const handleToggleAutoExtract = async (conversationId: number, enabled: boolean) => {
    try {
      const updated = await qtalkApi.updateConversation(conversationId, { auto_extract_enabled: enabled });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, auto_extract_enabled: updated.auto_extract_enabled } : c)));
    } catch (err: unknown) {
      showNotice(t('page.autoExtractFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  // 청크 4: 이슈 CRUD
  const handleAddIssue = async (body: string) => {
    try {
      let created: qtalkApi.ApiIssue;
      if (activeProjectId) {
        // 프로젝트 대화에서 쓴 이슈도 conversation_id 기록 — 양쪽(채팅/프로젝트)에서 추적 가능.
        created = await qtalkApi.addIssue(activeProjectId, body, activeConversationId || undefined);
      } else if (activeConversationId) {
        created = await qtalkApi.addConvIssue(activeConversationId, body);
      } else {
        return;
      }
      setIssues((prev) => [apiIssueToMock(created), ...prev]);
    } catch (err: unknown) {
      showNotice(t('page.issueAddFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  const handleUpdateIssue = async (id: number, body: string) => {
    try {
      const updated = await qtalkApi.updateIssue(id, body);
      setIssues((prev) => prev.map((i) => (i.id === id ? apiIssueToMock(updated) : i)));
    } catch (err: unknown) {
      showNotice(t('page.issueEditFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  const handleDeleteIssue = async (id: number) => {
    try {
      await qtalkApi.deleteIssue(id);
      setIssues((prev) => prev.filter((i) => i.id !== id));
    } catch (err: unknown) {
      showNotice(t('page.issueDeleteFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  // 청크 4: 메모 추가
  // ★ 성공 여부를 돌려준다 — NoteThread 는 true 일 때만 쓰던 초안을 비운다(실패하면 글이 남아야 한다).
  const handleAddNote = async (body: string, visibility: 'personal' | 'internal'): Promise<boolean> => {
    try {
      let created: qtalkApi.ApiNote;
      if (activeProjectId) {
        // 프로젝트 대화에서 쓴 메모도 conversation_id 기록 — 양쪽에서 추적 + '어느 채팅에서 왔는지' 표시.
        created = await qtalkApi.addNote(activeProjectId, body, visibility, activeConversationId || undefined);
      } else if (activeConversationId) {
        created = await qtalkApi.addConvNote(activeConversationId, body, visibility);
      } else {
        return false;
      }
      setNotes((prev) => [apiNoteToMock(created), ...prev]);
      return true;
    } catch (err: unknown) {
      showNotice(t('page.noteAddFailed', { msg: mapApiError(err, tErr) }));
      return false;
    }
  };

  // 청크 4: 업무 체크박스 토글
  const handleToggleTask = async (id: number) => {
    const task = tasks.find((t) => t.id === id);
    if (!task) return;
    // #206 — 보류/외부컨펌 중엔 완료 전이 불가 (백엔드 가드와 미러). 조용히 무시.
    if (task.status === 'on_hold' || task.status === 'external_review') return;
    const nextStatus = task.status === 'completed' ? 'in_progress' : 'completed';
    try {
      const updated = await qtalkApi.updateTaskStatus(id, nextStatus);
      setTasks((prev) => prev.map((tk) => (tk.id === id ? apiTaskToMock(updated) : tk)));
    } catch (err: unknown) {
      showNotice(t('page.taskStatusFailed', { msg: mapApiError(err, tErr) }));
    }
  };

  // 청크 3: 업무 후보 추출
  const handleExtract = async () => {
    if (!activeConversationId || extracting) return;
    setExtracting(true);
    try {
      const result = await qtalkApi.extractTaskCandidates(activeConversationId);
      if (result.candidates.length > 0) {
        const mapped = result.candidates.map(apiCandidateToMock);
        // socket 의 candidates:created 가 같은 항목을 또 보내므로 id dedup
        setCandidates((prev) => {
          const existing = new Set(prev.map((c) => c.id));
          const fresh = mapped.filter((c) => !existing.has(c.id));
          return fresh.length === 0 ? prev : [...fresh, ...prev];
        });
        setCandReloadTick((v) => v + 1);   // 추출 응답에는 «왜 내 것인가» 칸이 없다 — 목록에서 다시 읽는다
        showNotice(t('extract.found', { count: result.candidates.length }));
      } else if (result.skipped && result.reason === 'no_new_messages') {
        showNotice(t('extract.noNewMessages'));
      } else if (result.fallback) {
        // LLM 키 미설정 또는 LLM 호출 실패
        showNotice(t('extract.llmUnavailable'));
      } else {
        // 메시지는 있는데 추출된 업무 후보가 없음
        showNotice(t('extract.noTasksFound'));
      }
      // 대화 커서 업데이트 (UI에서 last_extracted_message_id 반영)
      if (!result.skipped && activeProjectId) {
        const convList = await qtalkApi.listProjectConversations(activeProjectId);
        setConversations((prev) => {
          const others = prev.filter((c) => c.project_id !== activeProjectId);
          return [...others, ...convList.map(apiConversationToMock)];
        });
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : '';
      if (raw === 'extraction_already_in_progress') {
        showNotice(t('extract.inProgress'));
      } else {
        showNotice(t('extract.failed', { msg: mapApiError(err, tErr) }));
      }
    } finally {
      setExtracting(false);
    }
  };

  // 청크 3: 후보 등록 — 우측 패널 인라인 편집한 값 (title/assignee_id/due_date) 전달.
  const handleRegisterCandidate = async (id: number, overrides?: qtalkApi.RegisterCandidateOverrides) => {
    try {
      const result = await qtalkApi.registerCandidate(id, overrides);
      // 후보 목록에서 제거 (또는 상태 변경)
      setCandidates((prev) => prev.filter((c) => c.id !== id));
      // 새 업무를 tasks에 추가
      if (result.task) {
        setTasks((prev) => [apiTaskToMock(result.task), ...prev]);
      }
    } catch (err: unknown) {
      showNotice(mapApiError(err, tErr));
    }
  };

  // 청크 3: 후보 병합
  const handleMergeCandidate = async (id: number) => {
    const candidate = candidates.find((c) => c.id === id);
    if (!candidate?.similar_task_id) return;
    try {
      await qtalkApi.mergeCandidate(id, candidate.similar_task_id);
      setCandidates((prev) => prev.filter((c) => c.id !== id));
    } catch (err: unknown) {
      showNotice(mapApiError(err, tErr));
    }
  };

  // 후보 여러 개 → 업무 하나로 합친 뒤 (CandidateMergeBar)
  const handleMergedCandidates = (ids: number[], result: qtalkApi.MergeRegisterResult) => {
    setCandidates((prev) => prev.filter((c) => !ids.includes(c.id)));
    if (result.task) setTasks((prev) => [apiTaskToMock(result.task), ...prev]);
  };

  // 후보 버리기 — 한 번 + 되돌리기(다섯 화면 공용 useCandidateTrash)
  const candTrash = useCandidateTrash({
    onRemoved: (ids) => setCandidates((prev) => prev.filter((c) => !ids.includes(c.id))),
    onRestored: () => setCandReloadTick((v) => v + 1),
  });

  // Cue Draft 승인
  const handleCueDraftSend = async (messageId: number, editedBody?: string) => {
    try {
      const updated = await qtalkApi.approveDraft(messageId, editedBody);
      // 메시지 목록에서 해당 메시지 갱신
      const mapped = apiMessageToMock(updated);
      setMessages((prev) => {
        const convMsgs = prev[updated.conversation_id] || [];
        return {
          ...prev,
          [updated.conversation_id]: convMsgs.map((m) => (m.id === messageId ? mapped : m)),
        };
      });
    } catch (err: unknown) {
      showNotice(mapApiError(err, tErr));
    }
  };

  // Cue Draft 거절
  const handleCueDraftReject = async (messageId: number) => {
    try {
      await qtalkApi.rejectDraft(messageId);
      // Draft 거절 → 메시지를 목록에서 제거 (또는 숨김 처리)
      setMessages((prev) => {
        const result: Record<number, MockMessage[]> = {};
        for (const [convId, msgs] of Object.entries(prev)) {
          result[Number(convId)] = msgs.filter((m) => m.id !== messageId);
        }
        return result;
      });
    } catch (err: unknown) {
      showNotice(mapApiError(err, tErr));
    }
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  // 후보 scope: 프로젝트 선택 시 project_id, 독립 대화면 conversation_id 로 필터
  //   #298 — "이전 후보 보기" 켠 동안에는 처리된 후보(등록·병합·반려)도 남긴다.
  //   여기서 pending 으로 한 번 더 거르고 있어서, 서버에서 status=all 로 받아와도 화면에선 사라졌다.
  const candidateStatusOk = (c: MockTaskCandidate) => showHiddenCandidates || c.status === 'pending';
  const projectCandidates = activeProject
    ? candidates.filter((c) => c.project_id === activeProject.id && candidateStatusOk(c))
    : activeConversationId
      ? candidates.filter((c) => c.conversation_id === activeConversationId && candidateStatusOk(c))
      : [];

  if (!businessId) return <PanelLayout><CenteredHint>{t('page.noBusiness', '워크스페이스가 선택되지 않았습니다.')}</CenteredHint></PanelLayout>;
  // 스피너가 끝나지 않는 것과 마찬가지로, **손잡이 없는 오류 문구도 사용자에겐 고장이다.**
  //   전용 버튼을 새로 만들지 않는다 — 공용 DetailFallback 이 이미 그 일을 한다
  //   (UI_DESIGN_GUIDE §0-B). 베껴 만들면 문구·버튼 톤·하니스 계약(data-testid)이 갈라진다.
  if (loadError) return (
    <PanelLayout>
      <DetailFallback
        status="error"
        onRetry={() => { setLoadError(null); setLoading(true); setReloadKey((k) => k + 1); }}
      />
    </PanelLayout>
  );
  // 사이클 N+15-A: 풀스크린 spinner 게이트 제거. LeftPanel/ChatPanel 이 내부 skeleton 으로 처리.
  // 캐시(있으면) 즉시 표시 → 백그라운드 fresh → 사용자는 위치 점프/spinner 한 번도 안 봄.

  return (
    <PanelLayout $embedded={embedded}>
      {/* 좌측 리스트 접기/펼치기 — 공통 FloatingPanelToggle(뷰포트 왼쪽 변 플로팅).
          ≤1024px(mediaTablet)은 리스트↔대화 풀스크린 전환이라 핸들 숨김(hideBelow). */}
      <FloatingPanelToggle
        side="left"
        hideBelow={1024}
        open={!leftCollapsed}
        onToggle={toggleLeft}
        offsetOpen={`${leftWidth}px`}
        ariaLabel={(leftCollapsed ? t('left.expand', { defaultValue: '리스트 열기' }) : t('left.collapse', { defaultValue: '리스트 접기' })) as string}
      />
      <LeftPanel
        width={leftWidth}
        onResizeStart={startLeftResize}
        projects={projects}
        conversations={viewConversations}
        activeProjectId={activeProjectId}
        activeConversationId={activeConversationId}
        loading={loading}
        onSelectConversation={handleSelectConversation}
        onOpenNewChat={() => setChatModalOpen(true)}
        collapsed={leftCollapsed}
        onToggleCollapsed={toggleLeft}
        canManage={canManageConversation}
        onArchive={(c) => setArchiveConv(c)}
        onUnlink={(c) => setUnlinkConv(c)}
        onOpenArchive={!embedded && canViewArchive ? () => setArchivedModalOpen(true) : undefined}
        pinSlot={pinSlot}
        onTogglePin={async (convId, pinned) => {
          // 옵티미스틱 — UI 즉시 반영
          const nowIso = pinned ? new Date().toISOString() : null;
          setConversations((prev) => prev.map((c) =>
            c.id === convId ? { ...c, my_pinned_at: nowIso } : c
          ));
          try {
            const biz = user?.business_id ? Number(user.business_id) : null;
            if (!biz) return;
            const ok = pinned
              ? await qtalkApi.pinConversation(biz, convId)
              : await qtalkApi.unpinConversation(biz, convId);
            if (!ok) {
              // 롤백
              setConversations((prev) => prev.map((c) =>
                c.id === convId ? { ...c, my_pinned_at: pinned ? null : nowIso } : c
              ));
            }
          } catch (e) {
            console.warn('[togglePin]', e);
          }
        }}
        mobileHidden={activeConversationId !== null || cueMode}
        topSlot={cueAgentOn ? <CueRoomListItem active={cueMode} onClick={() => navigate(cueMode ? '/talk' : '/talk?cue=1')} /> : undefined}
      />
      {/* 다른 워크스페이스 대화 — 대화 화면 대신 전환 안내 (WORKSPACE_SCOPE_DESIGN Q6) */}
      {cueMode ? (
        <CueRoom onBack={() => navigate('/talk')} />
      ) : otherWsConv && otherWsConv.convId === activeConversationId ? (
        <OtherWsChatPane data-testid="qtalk-other-workspace">
          <DetailFallback status="other_workspace" businessId={otherWsConv.bizId} onBack={embedded ? undefined : handleMobileBack} />
        </OtherWsChatPane>
      ) : (
      <ChatPanel
        embedded={embedded}
        pinSlot={pinSlot}
        project={activeProject}
        conversations={viewConversations}
        messages={messages}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectChannel}
        onOpenExtract={handleExtract}
        extracting={extracting}
        onSendMessage={handleSendMessage}
        onCueDraftSend={handleCueDraftSend}
        onCueDraftReject={handleCueDraftReject}
        onToggleAutoExtract={handleToggleAutoExtract}
        onCareChange={handleCareChange}
        onRenameConversation={handleRenameConversation}
        onOpenSettings={activeConversationId ? () => setSettingsOpen(true) : undefined}
        candidatesCount={projectCandidates.length}
        onOpenNewChat={isClientViewer ? undefined : () => setChatModalOpen(true)}
        listLoading={loading && conversations.length === 0}
        onMobileBack={handleMobileBack}
        mobileHidden={activeConversationId === null}
        onLoadOlder={loadOlderMessages}
        onLoadUntilMessage={loadUntilMessage}
        jumpToLatestSignal={jumpToLatestSignal}
        hasMoreOlder={hasMoreOlder}
        loadingOlder={loadingOlder}
        loadFailed={!!(activeConversationId && historyFailed[activeConversationId])}
        onRetryLoad={() => setHistoryRetry((n) => n + 1)}
        onFocusCandidates={() => {
          if (rightCollapsed) setRightCollapsed(false);
          // 다음 tick 에 우측 패널의 candidates 섹션으로 스크롤
          setTimeout(() => {
            const el = document.querySelector('[data-section="candidates"]');
            if (el && el instanceof HTMLElement) {
              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
              el.style.transition = 'background 0.3s';
              el.style.background = 'rgba(244, 63, 94, 0.08)';
              setTimeout(() => { el.style.background = ''; }, 1500);
            }
          }, 150);
        }}
      />
      )}
      {/* 우측 작업대 접기/펼치기 — 공통 FloatingPanelToggle(뷰포트 오른쪽 변 플로팅).
          ≤1200px 은 RightPanel 내부 오버레이 플로팅이 담당하므로 여기선 >1200 만(hideBelow).
          대화를 안 고르면 RightPanel 자체가 없다 → 패널이 있을 때만 그린다. */}
      {(activeProject || activeConversationId) && (
        <FloatingPanelToggle
          side="right"
          hideBelow={1200}
          open={!rightCollapsed}
          onToggle={toggleRight}
          offsetOpen={`${rightWidth}px`}
          ariaLabel={`${(rightCollapsed ? t('right.expand', { defaultValue: '작업대 열기' }) : t('right.collapse', { defaultValue: '작업대 접기' })) as string} (⌘/)`}
        />
      )}
      {/* 작업대 데이터 로드 실패 — 대화는 그대로 두고 여기만 알린다 (Irene 2026-09-03).
          안 보여주면 업무·메모·이슈가 **조용히 빈 채로** 있어 사용자는 "원래 없는 것" 으로 읽는다
          (memory feedback_silent_no_output_paths). 다시 시도할 길을 같이 준다. */}
      {projectDataError === NOT_PROJECT_MEMBER && activeProjectId && (
        <WorkbenchErrorBar role="status" data-testid="qtalk-workbench-not-member">
          <span>{t('workbench.notProjectMember', { defaultValue: '이 프로젝트의 멤버가 아니어서 작업대(업무·메모·이슈)를 볼 수 없습니다. 대화는 그대로 할 수 있어요. 대표나 관리자에게 프로젝트 멤버 추가를 요청하세요.' }) as string}</span>
        </WorkbenchErrorBar>
      )}
      {projectDataError && projectDataError !== NOT_PROJECT_MEMBER && activeProjectId && (
        <WorkbenchErrorBar role="alert" data-testid="qtalk-workbench-error">
          <span>{t('workbench.loadFailed', { defaultValue: '작업대 정보를 불러오지 못했습니다' }) as string}</span>
          <WorkbenchRetryBtn type="button" onClick={() => { setProjectDataError(null); setReloadKey((k) => k + 1); }}>
            {t('workbench.retry', { defaultValue: '다시 시도' }) as string}
          </WorkbenchRetryBtn>
          {/* 다시 시도해도 안 되면 신고할 곳이 있어야 한다 — 없으면 사용자는 그냥 포기한다 */}
          <ReportProblemLink context={{
            area: 'qtalk', action: 'workbench_load',
            entity_type: 'project', entity_id: activeProjectId,
            message: projectDataError,
          }} />
        </WorkbenchErrorBar>
      )}

      <RightPanel
        project={activeProject}
        activeConversationId={activeConversationId}
        businessId={businessId}
        members={wsMembers}
        activeConv={viewConversations.find((c) => c.id === activeConversationId) || null}
        extracting={extracting}
        onOpenExtract={handleExtract}
        onToggleAutoExtract={handleToggleAutoExtract}
        conversations={viewConversations}
        tasks={tasks}
        notes={notes}
        issues={issues}
        candidates={projectCandidates}
        showHiddenCandidates={showHiddenCandidates}
        onToggleHiddenCandidates={() => setShowHiddenCandidates(v => !v)}
        collapsed={rightCollapsed}
        onToggleCollapsed={toggleRight}
        width={rightWidth}
        onResizeStart={startRightResize}
        onRegisterCandidate={handleRegisterCandidate}
        onMergeCandidate={handleMergeCandidate}
        onMergedCandidates={handleMergedCandidates}
        onRejectCandidate={candTrash.remove}
        rejectBusyIds={candTrash.busyIds}
        candidateToast={candTrash.toast}
        onAddIssue={handleAddIssue}
        onUpdateIssue={handleUpdateIssue}
        onDeleteIssue={handleDeleteIssue}
        onAddNote={handleAddNote}
        onToggleTask={handleToggleTask}
      />

      <NewProjectModal
        businessId={businessId}
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreateProject}
      />

      <NewChatModal
        businessId={businessId || 0}
        open={chatModalOpen && !!businessId}
        onClose={() => { setChatModalOpen(false); setChatRestore(null); }}
        onCreate={async (d) => { await handleCreateChat(d); setChatRestore(null); }}
        restore={chatRestore}
        // 2026-10-23 — 고객이 목록에 없으면 이 창을 잠깐 닫고 고객 추가 드로어를 연다(팝업 위 팝업 금지).
        //   드로어가 닫히면 같은 입력값으로 다시 열고, 추가했으면 그 고객을 고른다(docs/CLIENT_ADD_INVITE_DESIGN.md §5).
        onAddClient={(draft) => { setChatRestore({ draft, clientId: null }); setChatModalOpen(false); setChatClientAddOpen(true); }}
      />
      {businessId && (
        <ClientAddDrawer
          open={chatClientAddOpen}
          onClose={() => { setChatClientAddOpen(false); setChatModalOpen(true); }}
          businessId={businessId}
          onDone={(cid) => { if (cid) setChatRestore((r) => (r ? { ...r, clientId: cid } : r)); }}
          onOpenExisting={(cid) => setChatRestore((r) => (r ? { ...r, clientId: cid } : r))}
        />
      )}

      {settingsOpen && activeConversationId && convsRaw[activeConversationId] && businessId && (
        <ChatSettingsModal
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          businessId={businessId}
          conversation={convsRaw[activeConversationId]}
          projectName={activeProject?.name || null}
          onUpdated={(next) => {
            setConvsRaw(prev => ({ ...prev, [next.id]: next }));
            // mock 측 display_name + auto_extract 동기화
            setConversations(prev => prev.map(c => c.id === next.id
              ? { ...c, name: next.display_name || next.title || c.name, auto_extract_enabled: next.auto_extract_enabled }
              : c));
          }}
        />
      )}

      {notice && (
        <Toast>
          <ToastDot />
          {notice}
        </Toast>
      )}

      {/* 채팅방 보관 — soft delete. archived_at NOT NULL → 목록 제외, 메시지·파일·할일은 보존. */}
      <ConfirmDialog
        isOpen={!!archiveConv && !archiveBusy}
        variant="danger"
        title={t('left.confirm.archive.title', '이 채팅방을 보관할까요?') as string}
        message={
          t('left.confirm.archive.body', { name: archiveConv?.name || '', defaultValue: '“{{name}}” 를 채팅 목록에서 보관해요. 메시지·파일·업무·할일은 그대로 남고, 워크스페이스 관리자가 다시 활성화할 수 있어요.' }) as string
        }
        confirmText={t('left.confirm.archive.ok', '보관') as string}
        cancelText={t('left.confirm.cancel', '취소') as string}
        onClose={() => setArchiveConv(null)}
        onConfirm={async () => {
          if (!archiveConv || !businessId || archiveBusy) return;
          setArchiveBusy(true);
          try {
            const r = await apiFetch(`/api/conversations/${businessId}/${archiveConv.id}/archive`, { method: 'POST' });
            const j = await r.json();
            if (!r.ok || !j.success) {
              setNotice(j.message === 'workspace_owner_or_project_owner_required'
                ? (t('left.menu.permDenied', '워크스페이스 관리자 또는 프로젝트 owner 만 보관할 수 있어요.') as string)
                : (j.message || (t('left.menu.archiveFailed', '보관에 실패했어요') as string)));
              return;
            }
            // 옵티미스틱 제거 + 활성 채팅이었으면 선택 해제
            setConversations(prev => prev.filter(c => c.id !== archiveConv.id));
            if (activeConversationId === archiveConv.id) setActiveConversationId(null);
          } finally {
            setArchiveBusy(false);
            setArchiveConv(null);
          }
        }}
      />

      {/* 프로젝트에서 분리 — project_id=null. 채팅방·메시지·참여자 모두 그대로 유지. */}
      <ConfirmDialog
        isOpen={!!unlinkConv && !unlinkBusy}
        title={t('left.confirm.unlink.title', '프로젝트에서 분리할까요?') as string}
        message={
          t('left.confirm.unlink.body', { name: unlinkConv?.name || '', defaultValue: '“{{name}}” 의 프로젝트 연결을 해제해요. 채팅방·메시지·참여자는 그대로 유지되고, “일반 대화” 그룹으로 옮겨져요.' }) as string
        }
        confirmText={t('left.confirm.unlink.ok', '분리') as string}
        cancelText={t('left.confirm.cancel', '취소') as string}
        onClose={() => setUnlinkConv(null)}
        onConfirm={async () => {
          if (!unlinkConv || unlinkBusy) return;
          setUnlinkBusy(true);
          try {
            const r = await apiFetch(`/api/projects/conversations/${unlinkConv.id}/unlink`, { method: 'POST' });
            const j = await r.json();
            if (!r.ok || !j.success) {
              setNotice(j.message || (t('left.menu.unlinkFailed', '분리에 실패했어요') as string));
              return;
            }
            // 옵티미스틱 — project_id null 로 변경. 분리된 채팅은 "일반 대화" 그룹으로 자동 이동.
            setConversations(prev => prev.map(c =>
              c.id === unlinkConv.id ? { ...c, project_id: null } : c
            ));
          } finally {
            setUnlinkBusy(false);
            setUnlinkConv(null);
          }
        }}
      />

      {/* 보관함 — workspace admin 만. 복원 시 부모 conversations 다시 fetch (소켓이 자동 갱신 안 함). */}
      {canViewArchive && businessId && (
        <ArchivedChatsModal
          open={archivedModalOpen}
          businessId={businessId}
          onClose={() => setArchivedModalOpen(false)}
          onAfter={async () => {
            try {
              const fresh = await qtalkApi.listBusinessConversations(businessId);
              setConversations(fresh.map(apiConversationToMock));
            } catch { /* silent — modal 안 에러는 ArchivedChatsModal 이 표시 */ }
          }}
        />
      )}
    </PanelLayout>
  );
};

export default QTalkPage;

// 사이클 N+14 후속 — loading/no-business/error 상태에서 Layout wrapper 안 중앙 정렬.
// Empty 대신 사용해 viewport 단위/56px 분기 차이로 spinner 점프 회귀 차단.
const CenteredHint = styled.div`
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #64748B;
  font-size: 0.875rem;
  min-height: 0;
`;

// (사이클 N+15-A) Spinner 컴포넌트 제거 — 풀스크린 게이트 자체가 사라짐.

const Toast = styled.div`
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 20px;
  background: #0F172A;
  color: #F0FDFA;
  border-radius: 12px;
  font-size: 0.8125rem;
  font-weight: 500;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
  z-index: 3000;
  animation: slideUp 0.2s ease-out;
  @keyframes slideUp {
    from { transform: translate(-50%, 12px); opacity: 0; }
    to { transform: translate(-50%, 0); opacity: 1; }
  }
`;

const ToastDot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #5EEAD4;
  box-shadow: 0 0 0 2px rgba(94, 234, 212, 0.3);
`;

// 다른 워크스페이스 대화 안내 — ChatPanel 자리(가운데 칸)를 그대로 차지한다
const OtherWsChatPane = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #FFFFFF;
`;

