import type { ConvCare } from '../pages/QTalk/careList';
import { orderProjectsForMe } from '../utils/projectOrder';
import { apiFetch } from '../contexts/AuthContext';
import { fetchMembers } from './memberList';

/**
 * Q Talk API client — 실데이터 기반. Mock 아님.
 * 백엔드: /opt/planq/dev-backend/routes/projects.js (+ 후속 라우트)
 */

// ─────────────────────────────────────────────
// 공통 타입
// ─────────────────────────────────────────────
export type ProjectStatus = 'active' | 'paused' | 'closed';
export type ChannelType = 'customer' | 'internal' | 'group' | 'platform';   // platform = PlanQ 안내방

export interface ApiProjectMember {
  id: number;
  user_id: number;
  role: string | null;
  role_order: number;
  User?: { id: number; name: string; email: string; name_localized?: Record<string, string> | null; display_name?: string | null; display_name_localized?: Record<string, string> | null };
}

export interface ApiProjectClient {
  id: number;
  project_id: number;
  client_id: number | null;
  contact_user_id: number | null;
  contact_name: string | null;
  contact_email: string | null;
  invited_at: string;
}

export interface ApiProject {
  id: number;
  business_id: number;
  /** 내 즐겨찾기·직접 정렬 순서(사람 단위, 2026-10-23) — 서버 GET /api/projects 가 싣는다 */
  my_pinned_at?: string | null;
  my_sort_order?: number | null;
  name: string;
  description: string | null;
  client_company: string | null;
  status: ProjectStatus;
  start_date: string | null;
  end_date: string | null;
  default_assignee_user_id: number | null;
  owner_user_id: number;
  color: string | null;
  created_at: string;
  updated_at: string;
  Business?: { id: number; brand_name: string | null; name: string; slug: string };
  projectMembers?: ApiProjectMember[];
  projectClients?: ApiProjectClient[];
  my_role_in_project?: 'owner' | 'member' | 'client';
}

// ─────────────────────────────────────────────
// 응답 헬퍼
// ─────────────────────────────────────────────
async function handle<T>(res: Response): Promise<T> {
  let body: { success: boolean; data?: T; message?: string } | null = null;
  try { body = await res.json(); } catch { throw new Error(`HTTP ${res.status}`); }
  if (!res.ok || !body?.success) {
    throw new Error(body?.message || `HTTP ${res.status}`);
  }
  return body.data as T;
}

// ─────────────────────────────────────────────
// Projects
// ─────────────────────────────────────────────
export interface CreateProjectInput {
  business_id: number;
  name: string;
  description?: string;
  client_company?: string;
  start_date?: string;
  end_date?: string;
  color?: string;
  kind?: 'client' | 'internal';
  project_type?: 'fixed' | 'ongoing';
  members: Array<{ user_id: number; role: string | null; is_default: boolean }>;
  clients: Array<{ name: string; email?: string }>;
  /** 검색해 고른 기존 고객 id — 이름·이메일로 다시 만들지 않고 그 고객을 붙인다 */
  client_ids?: number[];
  // #95 — 채널 토글 결과. 비어있으면 백엔드가 대화방을 만들지 않음 (Q Talk·Q Project 경로 일관).
  channels?: Array<{ channel_type: 'customer' | 'internal'; name: string; participant_user_ids: number[] }>;
}

export async function createProject(input: CreateProjectInput): Promise<ApiProject> {
  const res = await apiFetch('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handle<ApiProject>(res);
}

export async function listProjects(businessId: number, status?: ProjectStatus): Promise<ApiProject[]> {
  const qs = new URLSearchParams({ business_id: String(businessId) });
  if (status) qs.set('status', status);
  const res = await apiFetch(`/api/projects?${qs.toString()}`);
  // 프로젝트를 고르는 칸·목록은 «별 먼저 → 내 직접 정렬» 로 받는다(utils/projectOrder 한 벌, 2026-10-23).
  return orderProjectsForMe(await handle<ApiProject[]>(res));
}

export async function getProject(id: number): Promise<ApiProject> {
  const res = await apiFetch(`/api/projects/${id}`);
  return handle<ApiProject>(res);
}

export async function updateProject(id: number, patch: Partial<Pick<ApiProject, 'name' | 'description' | 'client_company' | 'start_date' | 'end_date' | 'status' | 'default_assignee_user_id' | 'color'>>): Promise<ApiProject> {
  const res = await apiFetch(`/api/projects/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handle<ApiProject>(res);
}

export async function closeProject(id: number): Promise<{ id: number; status: string }> {
  const res = await apiFetch(`/api/projects/${id}`, { method: 'DELETE' });
  return handle(res);
}

// ─────────────────────────────────────────────
// Workspace 멤버 (프로젝트 생성 모달에서 사용)
// ─────────────────────────────────────────────
export interface WorkspaceMemberRow {
  id: number;
  business_id: number;
  user_id: number;
  role: 'owner' | 'member' | 'ai';
  // 워크스페이스 표시명 (BusinessMember.name) — 계정명(user.name) 보다 우선 사용.
  name?: string | null;
  name_localized?: Record<string, string> | null;
  /** 기본 역할 — 프로젝트에 넣을 때 미리 채워진다(워크스페이스 역할 사전) */
  default_role?: string | null;
  user: { id: number; name: string; email: string };
}

export async function listBusinessMembers(businessId: number): Promise<WorkspaceMemberRow[]> {
  const res = await fetchMembers(businessId);
  return handle<WorkspaceMemberRow[]>(res);
}

// 워크스페이스 고객 목록 — NewChatModal 의 고객 선택용
export interface WorkspaceClientRow {
  id: number;
  display_name: string | null;
  biz_name: string | null;
  company_name: string | null;
  status: string;
  user_id?: number | null;   // 계정이 붙은 고객만 — 앱 알림을 받을 수 있는가(#462)
  access_kind?: string;      // 관계(문의·추가한 고객·초대 중·참여 중) — 서버 services/clientAccess 값
}

export async function listWorkspaceClients(businessId: number): Promise<WorkspaceClientRow[]> {
  const res = await apiFetch(`/api/clients/${businessId}`);
  return handle<WorkspaceClientRow[]>(res);
}

export async function updateProjectMembers(
  id: number,
  members: Array<{ user_id: number; role: string | null }>
): Promise<ApiProject> {
  const res = await apiFetch(`/api/projects/${id}/members`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ members }),
  });
  return handle<ApiProject>(res);
}

// ─────────────────────────────────────────────
// 읽기 전용 엔드포인트 (청크 2~5 완료 전 UI 가 데이터 표시용으로 사용)
// ─────────────────────────────────────────────
export type SupportedLang = 'ko' | 'en' | 'ja' | 'zh' | 'es';

export interface ApiConversation {
  id: number;
  is_team?: boolean;   // 워크스페이스 «전체» 방(routes/conversations 목록)
  business_id: number;
  project_id: number | null;
  client_id?: number | null;
  // 고객 대화방이면 백엔드가 Client 를 include 해 내려준다 (routes/conversations.js) —
  // 채팅 헤더에서 고객 이름을 눌러 통합 타임라인으로 갈 수 있게 쓴다.
  Client?: { id: number; display_name?: string | null; company_name?: string | null } | null;
  channel_type: 'customer' | 'internal' | 'group' | 'platform';   // platform = PlanQ 안내방
  display_name: string | null;
  title: string | null;
  status: string;
  // 프로젝트 방 «프로젝트 멤버 자동 참여»(직원 응답에만 — 고객 응답엔 없다)
  project_auto_join?: boolean;
  auto_extract_enabled: boolean;
  cue_enabled: boolean;
  cue_reply_mode?: 'auto' | 'draft' | null;   // 방별 Cue 답변 방식(직원 응답에만 · NULL = 워크스페이스 설정)
  last_extracted_message_id: number | null;
  last_message_at: string | null;
  created_at: string;
  translation_enabled: boolean;
  translation_languages: SupportedLang[] | null;
  // 사용자 본인의 핀(즐겨찾기) 시각. null = 핀 안 됨. 백엔드가 사용자별로 채워서 응답.
  my_pinned_at?: string | null;
  my_last_read_at?: string | null;
  // 읽지 않은 메시지 수 (사용자 본인 기준).
  // 본인이 보낸 메시지 제외, last_read_at 이후 메시지만 카운트, 삭제 메시지 제외.
  unread_count?: number;
  // 사이클 N+15-D — 채팅 리스트에 표시할 마지막 메시지 한 줄 (WhatsApp 패턴).
  last_message_preview?: {
    content: string;
    sender_id: number;
    sender_name: string | null;
    sender_name_localized: Record<string, string> | null;
    is_ai: boolean;
    created_at: string;
  } | null;
  participants?: Array<{
    id: number;
    user_id: number;
    role: string;
    User?: { id: number; name: string; email: string; avatar_url?: string | null };
  }>;
  // 응대 상태·담당 — 서버가 직원에게만 싣는다(고객 응답엔 키 없음). null = 문의 없음.
  care?: ConvCare | null;
  // 보관 정보 (보관된 채팅 응답에만 채워짐 — listArchivedConversations)
  name?: string | null;
  archived_at?: string | null;
  archived_by_user_id?: number | null;
  archivedBy?: { id: number; name: string; email: string } | null;
  Project?: { id: number; name: string } | null;
}

export async function pinConversation(businessId: number, conversationId: number): Promise<boolean> {
  const r = await apiFetch(`/api/conversations/${businessId}/${conversationId}/pin`, { method: 'POST' });
  const j = await r.json().catch(() => null);
  return !!j?.success;
}

/** 대화방 알림 끄기/켜기(나만) — docs/QTALK_MUTE_DESIGN.md. 실패면 null. */
export async function setConversationMuted(businessId: number, conversationId: number, muted: boolean): Promise<{ muted_at: string | null } | null> {
  const r = await apiFetch(`/api/conversations/${businessId}/${conversationId}/mute`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ muted }),
  });
  const j = await r.json().catch(() => null);
  return j?.success ? (j.data as { muted_at: string | null }) : null;
}

export async function unpinConversation(businessId: number, conversationId: number): Promise<boolean> {
  const r = await apiFetch(`/api/conversations/${businessId}/${conversationId}/pin`, { method: 'DELETE' });
  const j = await r.json().catch(() => null);
  return !!j?.success;
}

export interface ApiMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  content: string;
  kind: 'text' | 'system' | 'card';
  is_ai: boolean;
  is_internal: boolean;
  reply_to_message_id: number | null;
  ai_draft_approved: boolean | null;
  ai_mode_used?: string;
  ai_confidence?: number;
  ai_source?: string;
  is_edited?: boolean;
  is_deleted?: boolean;
  edited_at?: string | null;
  deleted_at?: string | null;
  pinned_at?: string | null;
  pinned_by_user_id?: number | null;
  // 백엔드 toJSON override 가 createdAt → created_at (snake_case) 으로 통일.
  created_at: string;
  updated_at: string;
  // is_guest — 무로그인 게스트 링크로 들어온 그림자 계정. 화면이 뱃지를 그리는 술어이고
  //   서버(routes/conversations.js·projects.js·guest.js 소켓)와 같은 값을 쓴다 (#259).
  sender?: { id: number; name: string; email: string; is_guest?: boolean };
  attachments?: ApiMessageAttachment[];
  /** 원본 휴지통으로 빠진 첨부 수 — 직원 응답에만(2026-12-08) */
  removed_attachment_count?: number;
  /** Cue 가 답하지 않고 넘긴 고객 글 — 직원 응답에만(services/cueHandoff · 2026-12-15) */
  cue_handoff?: { reason: string; at?: string } | null;
  meta?: ApiMessageMeta | null;
  translations?: Partial<Record<SupportedLang, string>> | null;
  detected_language?: SupportedLang | null;
  // 사이클 N+15-C — 읽음 표시 (Slack/iMessage 패턴).
  // read_by_count: 이 메시지를 sender 외 다른 참여자 중 몇 명이 읽었는지.
  // other_count: 메시지를 받을 다른 참여자 총수 (1:1 vs 그룹 판별용).
  read_by_count?: number;
  other_count?: number;
  // #138 — 이모지 리액션 (백엔드가 메시지에 동봉)
  reactions?: { id: number; user_id: number; emoji: string }[];
}

/** #138 — 리액션 토글. 같은 이모지를 다시 누르면 취소. */
export async function toggleMessageReaction(
  businessId: number, messageId: number, emoji: string,
): Promise<{ toggled: 'added' | 'removed'; reactions: { emoji: string; count: number; mine: boolean }[] }> {
  const r = await apiFetch(`/api/messages/${businessId}/${messageId}/reactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ emoji }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'reaction_failed');
  return j.data;
}

/** 채팅 리액션 이모지 (백엔드 허용 목록과 동일해야 함 — routes/message_reactions.js) */
//   2026-11-24 «오케이도 없고» — 8 → 14 (옛 8개 포함 · 고르는 창은 7칸 2줄)
export const REACTION_EMOJIS = ['👍', '👌', '🆗', '✅', '❤️', '😊', '😂', '🎉', '👏', '🙏', '👀', '🔥', '💯', '😢'];

export type ApiMessageMeta =
  | { card_type: 'post'; post_id: number; share_token: string; share_url: string; title: string; note: string | null }
  | { card_type: string; [k: string]: unknown };

export interface ApiMessageAttachment {
  id: number;
  message_id: number;
  file_name: string;
  file_size: number;
  mime_type?: string | null;
  /** 서버가 계산해 내려주는 미리보기 주소(이미지일 때만).
   *  ★ 프론트에서 id 로 URL 을 조립하지 말 것 — 옛 `/api/message-attachments/:id/raw` 는
   *    무인증 + 순차 정수 id 라 번호만 바꿔가며 **타 워크스페이스 채팅 이미지**가 열렸다. */
  preview_url?: string | null;
  /** 원본 File 레코드 id — 미리보기에서 Drive 편집기를 여는 데 쓴다. */
  file_id?: number | null;
  /** 서버 판단: Drive 편집기로 열 수 있는 파일인가. 실제 권한은 여는 순간 서버가 다시 본다. */
  drive_editable?: boolean;
}

export interface ApiTask {
  id: number;
  project_id: number | null;
  business_id: number;
  title: string;
  assigned_to: number | null;
  status: string;
  due_date: string | null;
  recurrence: string | null;
  created_at: string;
}

export interface ApiNote {
  id: number;
  project_id: number | null;
  conversation_id?: number | null;
  author_user_id: number;
  visibility: 'personal' | 'internal';
  body: string;
  created_at: string;
  updated_at: string;
  author?: { id: number; name: string };
}

export interface ApiIssue {
  id: number;
  project_id: number | null;
  conversation_id?: number | null;
  body: string;
  author_user_id: number;
  created_at: string;
  updated_at: string;
  author?: { id: number; name: string };
}

export interface ApiTaskCandidate {
  id: number;
  project_id: number | null;
  conversation_id: number | null;
  title: string;
  description: string | null;
  guessed_role: string | null;
  guessed_assignee_user_id: number | null;
  guessed_due_date: string | null;
  similar_task_id: number | null;
  status: 'pending' | 'registered' | 'merged' | 'rejected';
  extracted_at: string;
  guessedAssignee?: { id: number; name: string };
  bundle_key?: string | null;     // AI 덩어리 제안 (docs/TASK_CANDIDATE_MERGE_DESIGN.md B)
  bundle_title?: string | null;
}

export async function listProjectConversations(projectId: number): Promise<ApiConversation[]> {
  const res = await apiFetch(`/api/projects/${projectId}/conversations`);
  return handle<ApiConversation[]>(res);
}

// 워크스페이스 전체 대화 — 독립 대화(project_id null) 포함
export async function listBusinessConversations(businessId: number): Promise<ApiConversation[]> {
  const res = await apiFetch(`/api/conversations/${businessId}`);
  return handle<ApiConversation[]>(res);
}

// 고객 문의 «응대 상태 · 담당자» 바꾸기 — 직원만(서버 routes/conversation_care.js · docs/QTALK_CARE_DESIGN.md).
export interface CareUpdateResult extends ConvCare { conversation_id: number; open_task_count: number }
export async function updateConversationCare(
  businessId: number, conversationId: number,
  body: { state?: string; assignee_user_id?: number | null },
): Promise<CareUpdateResult> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/care`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return handle<CareUpdateResult>(res);
}
/** 이 대화의 진행 중 업무 수 — 상세 응답에서(직원만). 상태 팝오버를 열 때만 부른다. */
export async function fetchConversationOpenTaskCount(businessId: number, conversationId: number): Promise<number> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}`);
  const d = await handle<{ open_task_count?: number }>(res);
  return Number(d?.open_task_count || 0);
}

// 대화방 진입 시 읽음 처리 — last_read_at = NOW(). unread_count 0 으로 리셋.
export async function markConversationRead(businessId: number, conversationId: number): Promise<{ last_read_at: string }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/read`, { method: 'PUT' });
  return handle<{ last_read_at: string }>(res);
}

// 보관함 — admin 만 (workspace owner / platform_admin). 사이클 N+10.
export async function listArchivedConversations(businessId: number): Promise<ApiConversation[]> {
  const res = await apiFetch(`/api/conversations/${businessId}/archived`);
  return handle<ApiConversation[]>(res);
}
export async function unarchiveConversation(businessId: number, conversationId: number): Promise<ApiConversation> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/unarchive`, { method: 'POST' });
  return handle<ApiConversation>(res);
}
export async function deleteConversationHard(businessId: number, conversationId: number): Promise<{ id: number; deleted: true }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}`, { method: 'DELETE' });
  return handle<{ id: number; deleted: true }>(res);
}

// 사이드바 토탈 unread — 워크스페이스 전체 합계.
export async function getUnreadTotal(businessId: number): Promise<{ total: number; by_conversation: Record<number, number> }> {
  const res = await apiFetch(`/api/conversations/${businessId}/unread-total`);
  return handle<{ total: number; by_conversation: Record<number, number> }>(res);
}

export async function listConversationMessages(conversationId: number): Promise<ApiMessage[]> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}/messages`);
  return handle<ApiMessage[]>(res);
}

// 첫 페이지 + **서버가 알려주는 has_more**.
//   ★ 옛 화면은 "받은 개수가 50이면 더 있다" 로 짐작했다. 그 짐작은 고객 화면에서 틀린다 —
//     서버가 안 보이는 것(삭제·내부 메모)을 걸러 주면 받은 개수가 페이지 크기와 달라진다.
//     짐작 말고 서버가 센 값을 쓴다.
export async function listConversationMessagesPaged(
  conversationId: number,
  limit = 50,
): Promise<{ messages: ApiMessage[]; hasMore: boolean; businessId: number | null }> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}/messages?limit=${limit}`);
  let body: { success: boolean; data?: ApiMessage[]; has_more?: boolean; conversation_business_id?: number | null; message?: string } | null = null;
  try { body = await res.json(); } catch { throw new Error(`HTTP ${res.status}`); }
  if (!res.ok || !body?.success) throw new Error(body?.message || `HTTP ${res.status}`);
  // businessId — 이 대화의 워크스페이스(서버가 권한 통과 후 알려준다). 화면이 다른 워크스페이스 대화를 가려낸다.
  return { messages: body.data || [], hasMore: !!body.has_more, businessId: body.conversation_business_id ?? null };
}

// 과거 메시지 무한 로드 — beforeId 보다 오래된 limit 개 (시간순 ASC). hasMore=더 있음.
export async function loadOlderMessages(
  conversationId: number,
  beforeId: number,
  limit = 50,
): Promise<{ messages: ApiMessage[]; hasMore: boolean }> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}/messages?before=${beforeId}&limit=${limit}`);
  let body: { success: boolean; data?: ApiMessage[]; has_more?: boolean; message?: string } | null = null;
  try { body = await res.json(); } catch { throw new Error(`HTTP ${res.status}`); }
  if (!res.ok || !body?.success) throw new Error(body?.message || `HTTP ${res.status}`);
  return { messages: body.data || [], hasMore: !!body.has_more };
}

// 대화 안 메시지 검색 — 최근부터 50개 · 스니펫(평문 창)만 온다. 읽기 판정은 목록과 같은 서버 함수.
export interface ConvSearchHit { id: number; created_at: string; sender_id: number; sender_name: string; snippet: string }
export async function searchConversationMessages(conversationId: number, q: string): Promise<{ hits: ConvSearchHit[]; hasMore: boolean }> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}/messages/search?q=${encodeURIComponent(q)}`);
  let body: { success: boolean; data?: ConvSearchHit[]; has_more?: boolean; message?: string } | null = null;
  try { body = await res.json(); } catch { throw new Error(`HTTP ${res.status}`); }
  if (!res.ok || !body?.success) throw new Error(body?.message || `HTTP ${res.status}`);
  return { hits: body.data || [], hasMore: !!body.has_more };
}

export async function listProjectTasks(projectId: number): Promise<ApiTask[]> {
  const res = await apiFetch(`/api/projects/${projectId}/tasks`);
  return handle<ApiTask[]>(res);
}

export async function listProjectNotes(projectId: number): Promise<ApiNote[]> {
  const res = await apiFetch(`/api/projects/${projectId}/notes`);
  return handle<ApiNote[]>(res);
}

export async function listProjectIssues(projectId: number): Promise<ApiIssue[]> {
  const res = await apiFetch(`/api/projects/${projectId}/issues`);
  return handle<ApiIssue[]>(res);
}

// "이전 후보 보기" 토글 — 30일 지나 숨겨진 것(hidden_at) + **이미 처리된 것**(등록·병합·반려) 까지.
//   #298: hidden 만 풀면 대부분의 대화에서 아무 변화가 없다(운영 conv#3 실측 — hidden 0건,
//   처리된 후보 4건). 사용자가 "이전 후보" 라 부르는 건 지나간 후보 전부다.
const oldCandidatesQs = (includeOld: boolean) => (includeOld ? '?include_hidden=true&status=all' : '');
export async function listProjectCandidates(projectId: number, includeHidden = false): Promise<ApiTaskCandidate[]> {
  const res = await apiFetch(`/api/projects/${projectId}/task-candidates${oldCandidatesQs(includeHidden)}`);
  return handle<ApiTaskCandidate[]>(res);
}

// 독립 대화(project_id null) scope — 우측 패널 데이터
export async function listConvNotes(convId: number): Promise<ApiNote[]> {
  const res = await apiFetch(`/api/projects/conversations/${convId}/notes`);
  return handle<ApiNote[]>(res);
}
export async function listConvIssues(convId: number): Promise<ApiIssue[]> {
  const res = await apiFetch(`/api/projects/conversations/${convId}/issues`);
  return handle<ApiIssue[]>(res);
}
// N+36 옵션 D — includeHidden=true 시 backend 가 hidden_at 무관 모두 반환
export async function listConvCandidates(convId: number, includeHidden = false): Promise<ApiTaskCandidate[]> {
  const res = await apiFetch(`/api/projects/conversations/${convId}/task-candidates${oldCandidatesQs(includeHidden)}`);
  return handle<ApiTaskCandidate[]>(res);
}
export async function listConvTasks(convId: number): Promise<ApiTask[]> {
  const res = await apiFetch(`/api/projects/conversations/${convId}/tasks`);
  return handle<ApiTask[]>(res);
}
export async function addConvNote(convId: number, body: string, visibility: 'personal' | 'internal'): Promise<ApiNote> {
  const res = await apiFetch(`/api/projects/conversations/${convId}/notes`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body, visibility }),
  });
  return handle<ApiNote>(res);
}
export async function addConvIssue(convId: number, body: string): Promise<ApiIssue> {
  const res = await apiFetch(`/api/projects/conversations/${convId}/issues`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return handle<ApiIssue>(res);
}

// ─────────────────────────────────────────────
// 쓰기 엔드포인트 — 청크 2: 메시지 전송 + 채널 설정
// ─────────────────────────────────────────────
// attach — 첨부만 보낼 때 알림 문구(«이미지가 첨부되었습니다»)용 종류·개수. 첨부는 메시지를 만든 뒤에 올라가서 서버가 미리 모른다.
export async function sendMessage(conversationId: number, content: string, replyTo?: number, attach?: { kind: 'image' | 'file'; count: number }): Promise<ApiMessage> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      content, reply_to_message_id: replyTo || null,
      ...(attach ? { attachment_kind: attach.kind, attachment_count: attach.count } : {}),
    }),
  });
  return handle<ApiMessage>(res);
}

// 사이클 N+16-E — 메시지 수정 / 삭제 / 핀
export async function editMessage(businessId: number, conversationId: number, messageId: number, content: string): Promise<ApiMessage> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content }),
  });
  return handle<ApiMessage>(res);
}
// ── 비밀값으로 보내기 (2026-12-17 · docs/CHAT_SECRET_MESSAGE_DESIGN.md) ──
//   값은 서버 금고(암호화)에만 — 메시지에는 표지(meta.secret)만. 열 때마다 서버가 기록한다.
export async function sendSecretMessage(businessId: number, conversationId: number,
  body: { label: string; value: string; is_internal?: boolean; reply_to_message_id?: number | null }): Promise<ApiMessage> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/secret-messages`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return handle<ApiMessage>(res);
}
export async function revealSecret(businessId: number, conversationId: number, messageId: number): Promise<string> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}/secret/reveal`, { method: 'POST', cache: 'no-store' });
  return (await handle<{ value: string }>(res)).value;
}
export interface SecretView { user_id: number; name: string | null; viewed_at: string }
export async function fetchSecretViews(businessId: number, conversationId: number, messageId: number): Promise<SecretView[]> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}/secret/views`, { cache: 'no-store' });
  return (await handle<{ views: SecretView[] }>(res)).views;
}
export async function eraseSecret(businessId: number, conversationId: number, messageId: number): Promise<void> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}/secret/erase`, { method: 'POST' });
  await handle<unknown>(res);
}
export async function deleteMessage(businessId: number, conversationId: number, messageId: number): Promise<boolean> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}`, { method: 'DELETE' });
  const j = await res.json().catch(() => null);
  return !!j?.success;
}
// 메시지 첨부 하나씩·한꺼번에 빼기 — 서버 routes/conversation_attachments.js (2026-12-14). 실패하면 던진다.
export async function removeMessageAttachments(businessId: number, conversationId: number, messageId: number, attachmentIds: number[]): Promise<{ removed_ids: number[]; remaining: number }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}/attachments`, {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ attachment_ids: attachmentIds }),
  });
  return handle<{ removed_ids: number[]; remaining: number }>(res);
}
// 다른 대화방으로 전달 — 서버 routes/conversation_forward.js (docs/QTALK_FORWARD_DESIGN.md). 실패하면 서버 code 를 던진다.
export async function forwardMessages(businessId: number, sourceConversationId: number, messageIds: number[], targetConversationId: number): Promise<{ target_conversation_id: number; messages: ApiMessage[] }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${sourceConversationId}/forward`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message_ids: messageIds, target_conversation_id: targetConversationId }),
  });
  const j = await res.json().catch(() => null);
  if (!res.ok || !j?.success) throw new Error(j?.code || j?.message || 'failed');
  return j.data;
}
export async function pinMessage(businessId: number, conversationId: number, messageId: number): Promise<boolean> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}/pin`, { method: 'POST' });
  const j = await res.json().catch(() => null);
  return !!j?.success;
}
export async function unpinMessage(businessId: number, conversationId: number, messageId: number): Promise<boolean> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/messages/${messageId}/pin`, { method: 'DELETE' });
  const j = await res.json().catch(() => null);
  return !!j?.success;
}
export async function listPinnedMessages(businessId: number, conversationId: number): Promise<ApiMessage[]> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/pinned`);
  return handle<ApiMessage[]>(res);
}

export async function uploadMessageAttachment(
  conversationId: number,
  messageId: number,
  file: File
): Promise<ApiMessageAttachment> {
  const fd = new FormData();
  fd.append('file', file, file.name);
  const res = await apiFetch(`/api/message-attachments/${conversationId}/${messageId}`, {
    method: 'POST',
    body: fd,
  });
  return handle<ApiMessageAttachment>(res);
}

// 사이클 O4 — 워크스페이스에 이미 있는 파일을 메시지 첨부로 link (재업로드 없음)
export async function linkExistingFileToMessage(
  conversationId: number,
  messageId: number,
  fileId: number,
): Promise<ApiMessageAttachment> {
  const res = await apiFetch(`/api/message-attachments/${conversationId}/${messageId}/link-existing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_id: fileId }),
  });
  return handle<ApiMessageAttachment>(res);
}

export interface CreateConversationInput {
  business_id: number;
  title: string;
  project_id?: number | null;
  channel_type?: 'customer' | 'internal' | 'direct';
  participant_user_ids?: number[];
  client_id?: number | null;
  // 채팅 설정 — 생성 시점에 결정 (NewChatModal)
  auto_extract_enabled?: boolean;
  translation_enabled?: boolean;
  translation_languages?: SupportedLang[] | null;
  // 프로젝트 내부 방 — 프로젝트 멤버 모두 자동 참여(대표·관리자만 켜진다, 아니면 서버가 끔)
  project_auto_join?: boolean;
}
export async function createConversation(input: CreateConversationInput): Promise<ApiConversation> {
  const { business_id, ...body } = input;
  const res = await apiFetch(`/api/conversations/${business_id}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return handle<ApiConversation>(res);
}

// 1:1 대화 — 둘만의 팀 대화가 있으면 그 방, 없으면 새로(서버가 판정 · 멤버끼리만)
export async function openDirectConversation(businessId: number, userId: number): Promise<{ id: number; reused: boolean }> {
  const res = await apiFetch(`/api/conversations/${businessId}/direct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  });
  return handle<{ id: number; reused: boolean }>(res);
}

// 프로젝트 대화방이면 서버가 프로젝트 멤버로도 넣는다 — project_member: 'added'(넣음) · 'already'(이미 멤버) · 'not_allowed'(대표만 가능, 채팅에만 들어감)
export async function addConversationParticipant(businessId: number, conversationId: number, userId: number, role: 'member' | 'client' = 'member'): Promise<{ project_member?: 'added' | 'already' | 'not_allowed'; joined_rooms?: number }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/participants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId, role }),
  });
  const data = await handle<{ project_member?: 'added' | 'already' | 'not_allowed'; joined_rooms?: number } | null>(res);
  return data || {};
}

// 프로젝트 방 «프로젝트 멤버 자동 참여» 켜기·끄기 — dry_run 이면 들어갈 사람 명단만.
//   켤 때는 확인창에서 본 명단(expect_user_ids)을 같이 보낸다. 그 사이 바뀌면 409 auto_join_changed + 새 명단(AutoJoinChangedError).
export interface AutoJoinPerson { user_id: number; name: string }
export class AutoJoinChangedError extends Error {
  willJoin: AutoJoinPerson[];
  constructor(willJoin: AutoJoinPerson[]) { super('auto_join_changed'); this.willJoin = willJoin; }
}
export async function previewConversationAutoJoin(businessId: number, conversationId: number): Promise<{ will_join: AutoJoinPerson[]; channel_type: string }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/auto-join`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on: true, dry_run: true }),
  });
  return handle<{ will_join: AutoJoinPerson[]; channel_type: string }>(res);
}
export async function setConversationAutoJoin(businessId: number, conversationId: number, on: boolean, expectUserIds: number[] = []): Promise<{ project_auto_join: boolean; joined_user_ids: number[] }> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/auto-join`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ on, expect_user_ids: expectUserIds }),
  });
  if (res.status === 409) {
    let body: { message?: string; data?: { will_join?: AutoJoinPerson[] } } | null = null;
    try { body = await res.json(); } catch { /* 아래에서 일반 오류 */ }
    if (body?.message === 'auto_join_changed') throw new AutoJoinChangedError(body.data?.will_join || []);
    throw new Error(body?.message || 'HTTP 409');
  }
  return handle<{ project_auto_join: boolean; joined_user_ids: number[] }>(res);
}

// 대화방별 Cue 답변 방식 (직원만 · 고객 방만) — 서버 routes/conversation_cue.js · 판정 services/cueReplyMode (2026-12-09 Fable 설계)
export type CueRoomMode = 'inherit' | 'auto' | 'draft' | 'off';
export interface ConversationCueState {
  room_mode: CueRoomMode;
  workspace_mode: 'auto' | 'draft';
  workspace_paused: boolean;
  effective: 'auto' | 'draft' | 'off';
  blocked: null | 'workspace_paused' | 'room_off' | 'usage_limit';
  usage: { total: number; limit: number | null } | null;
}
export async function getConversationCue(businessId: number, conversationId: number): Promise<ConversationCueState> {
  return handle<ConversationCueState>(await apiFetch(`/api/conversations/${businessId}/${conversationId}/cue`));
}
export async function setConversationCue(businessId: number, conversationId: number, mode: CueRoomMode): Promise<ConversationCueState> {
  return handle<ConversationCueState>(await apiFetch(`/api/conversations/${businessId}/${conversationId}/cue`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }),
  }));
}

// 참여자 패널 데이터 — 현재 참여자 + 추가 후보(멤버/고객) + 미수락 초대고객(안내)
export interface ParticipantPanel {
  participants: { user_id: number; role: string; name: string; email: string; is_ai: boolean }[];
  member_candidates: { user_id: number; name: string; email: string }[];
  client_candidates: { user_id: number; name: string; email: string }[];
  pending_clients: { name: string; email: string }[];
  // 2026-12-15 ADMIN_VISIBILITY — 대표·관리자가 참여 없이 읽는 방인가 + 참여자 아닌 대표·관리자(직원에게만)
  admin_readable?: boolean;
  admin_viewers?: { user_id: number; name: string; role: string }[];
}
export async function fetchParticipantPanel(businessId: number, conversationId: number): Promise<ParticipantPanel> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/participants`);
  return handle<ParticipantPanel>(res);
}

export async function removeConversationParticipant(businessId: number, conversationId: number, userId: number): Promise<void> {
  const res = await apiFetch(`/api/conversations/${businessId}/${conversationId}/participants/${userId}`, {
    method: 'DELETE',
  });
  await handle<unknown>(res);
}

export async function updateConversation(conversationId: number, patch: {
  display_name?: string;
  auto_extract_enabled?: boolean;
  translation_enabled?: boolean;
  translation_languages?: SupportedLang[] | null;
}): Promise<ApiConversation> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handle<ApiConversation>(res);
}

// ─────────────────────────────────────────────
// 청크 4 — 이슈 / 메모 / 업무 쓰기
// ─────────────────────────────────────────────
export async function addIssue(projectId: number, body: string, conversationId?: number | null): Promise<ApiIssue> {
  const res = await apiFetch(`/api/projects/${projectId}/issues`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body, conversation_id: conversationId || null }),
  });
  return handle<ApiIssue>(res);
}

export async function updateIssue(issueId: number, body: string): Promise<ApiIssue> {
  const res = await apiFetch(`/api/projects/issues/${issueId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body }),
  });
  return handle<ApiIssue>(res);
}

export async function deleteIssue(issueId: number): Promise<{ id: number; deleted: boolean }> {
  const res = await apiFetch(`/api/projects/issues/${issueId}`, { method: 'DELETE' });
  return handle(res);
}

export async function addNote(projectId: number, body: string, visibility: 'personal' | 'internal', conversationId?: number | null): Promise<ApiNote> {
  const res = await apiFetch(`/api/projects/${projectId}/notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body, visibility, conversation_id: conversationId || null }),
  });
  return handle<ApiNote>(res);
}

export async function deleteNote(noteId: number): Promise<{ id: number; deleted: boolean }> {
  const res = await apiFetch(`/api/projects/notes/${noteId}`, { method: 'DELETE' });
  return handle(res);
}

export async function updateTaskStatus(taskId: number, status: string): Promise<ApiTask> {
  const res = await apiFetch(`/api/projects/tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return handle<ApiTask>(res);
}

// ─────────────────────────────────────────────
// 청크 3 — 업무 후보 추출 + 등록/병합/거절
// ─────────────────────────────────────────────
export interface ExtractResult {
  candidates: ApiTaskCandidate[];
  message_count: number;
  skipped: boolean;
  reason?: string;
  fallback?: boolean;
}

export interface RegisterResult {
  candidate: ApiTaskCandidate;
  task: ApiTask;
}

export interface MergeResult {
  candidate: ApiTaskCandidate;
  task: ApiTask;
}

export async function extractTaskCandidates(conversationId: number): Promise<ExtractResult> {
  const res = await apiFetch(`/api/projects/conversations/${conversationId}/task-candidates/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return handle<ExtractResult>(res);
}

// 우측 패널에서 인라인 편집한 값을 overrides 로 전달. 미입력 필드는 candidate 의 LLM 추측값 사용.
export interface RegisterCandidateOverrides {
  title?: string;
  description?: string;
  assignee_id?: number | null;
  start_date?: string | null; // YYYY-MM-DD or null
  due_date?: string | null;   // YYYY-MM-DD or null
}
export async function registerCandidate(candidateId: number, overrides?: RegisterCandidateOverrides): Promise<RegisterResult> {
  const res = await apiFetch(`/api/projects/task-candidates/${candidateId}/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: overrides ? JSON.stringify(overrides) : undefined,
  });
  return handle<RegisterResult>(res);
}

// 후보 여러 개 → 새 업무 하나 (docs/TASK_CANDIDATE_MERGE_DESIGN.md) — 같은 출처끼리만, 2~20개
export interface MergeRegisterInput {
  candidate_ids: number[];
  title: string;
  description?: string;
  assignee_id?: number | null;
  start_date?: string | null;
  due_date?: string | null;
}
export interface MergeRegisterResult {
  task: ApiTask;
  business_id: number;
  candidates: { id: number; status: 'registered' | 'merged'; registered_task_id: number }[];
}
export async function mergeRegisterCandidates(input: MergeRegisterInput): Promise<MergeRegisterResult> {
  const res = await apiFetch('/api/task-candidates/merge-register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handle<MergeRegisterResult>(res);
}

export async function mergeCandidate(candidateId: number, targetTaskId: number): Promise<MergeResult> {
  const res = await apiFetch(`/api/projects/task-candidates/${candidateId}/merge-into/${targetTaskId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return handle<MergeResult>(res);
}

export async function rejectCandidate(candidateId: number): Promise<ApiTaskCandidate> {
  const res = await apiFetch(`/api/projects/task-candidates/${candidateId}/reject`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return handle<ApiTaskCandidate>(res);
}

// ─────────────────────────────────────────────
// Cue Draft 승인/거절
// ─────────────────────────────────────────────
export async function approveDraft(messageId: number, editedContent?: string): Promise<ApiMessage> {
  const res = await apiFetch(`/api/projects/messages/${messageId}/approve-draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ edited_content: editedContent || undefined }),
  });
  return handle<ApiMessage>(res);
}

export async function rejectDraft(messageId: number): Promise<ApiMessage> {
  const res = await apiFetch(`/api/projects/messages/${messageId}/reject-draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return handle<ApiMessage>(res);
}
