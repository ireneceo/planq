import type { TriageFields } from '../../components/Candidates/triage';
import type { ConvCare } from './careList';
// Q Talk 응답 타입 정의 (실 API 응답 모양과 일치).
// Mock 단계의 prefix `Mock*` 는 호환성 위해 유지 — 후속 사이클에서 일괄 rename 예정.

export type ProjectRole = 'owner' | 'member' | 'client';
// 'platform' = PlanQ 안내방(워크스페이스당 하나, 2026-11-04) — 목록 맨 위 고정 · 이름은 화면이 i18n 으로 그린다.
export type ChannelType = 'customer' | 'internal' | 'group' | 'platform';
export type ProjectStatus = 'active' | 'paused' | 'closed';
// 백엔드 Task ENUM 과 동기 — CLAUDE.md § Q Task 상태 ENUM
export type TaskStatus =
  | 'not_started' | 'waiting' | 'in_progress'
  | 'reviewing' | 'revision_requested' | 'done_feedback'
  | 'completed' | 'canceled'
  | 'on_hold' | 'external_review';   // #206

export interface MockMember {
  user_id: number;
  name: string;
  role: string | null;   // 프로젝트 역할(역할 사전 글자) · NULL = 역할 없음
  avatar_color: string;
  is_default_assignee?: boolean;
}

export interface MockClient {
  user_id: number;
  name: string;
  company: string;
  avatar_color: string;
}

export interface PostCardMeta {
  card_type: 'post';
  post_id: number;
  share_token: string;
  share_url: string;
  title: string;
  note: string | null;
}

export interface SignatureCardMeta {
  card_type: 'signature_request';
  entity_type: 'post' | 'document';
  entity_id: number;
  title: string;
  // 2026-09-22 — 새 카드에는 **없다.** 방에 올린 링크는 곧 남의 열쇠다(설계 §4).
  //   옛 카드에는 남아 있지만 화면은 쓰지 않는다.
  sign_url?: string;
  signers: Array<{ email?: string; status: string }>;
  note: string | null;
}

// 통합 공유 6차 — 4 entity 카드 (task/file/kb_document/calendar_event)
export interface TaskCardMeta {
  card_type: 'task';
  task_id: number;
  share_token: string;
  share_url: string;
  title: string;
  note: string | null;
  status?: string;
  due_date?: string | null;
  has_password?: boolean;
}

export interface FileCardMeta {
  card_type: 'file';
  file_id: number;
  share_token: string;
  share_url: string;
  title: string;
  note: string | null;
  mime_type?: string | null;
  file_size?: number;
  has_password?: boolean;
}

export interface KbDocCardMeta {
  card_type: 'kb_document';
  kb_id: number;
  share_token: string;
  share_url: string;
  title: string;
  note: string | null;
  source_type?: string | null;
  has_password?: boolean;
}

export interface CalendarEventCardMeta {
  card_type: 'calendar_event';
  event_id: number;
  share_token: string;
  share_url: string;
  title: string;
  note: string | null;
  start_at?: string;
  end_at?: string;
  has_password?: boolean;
  /** 채팅 «+ 화상 미팅» 으로 만든 카드 — https 화상 주소(docs/CHAT_MEETING_DESIGN.md) */
  meeting_url?: string | null;
  meeting_provider?: string | null;
}

/** 명함 카드(v3 결정 4) — 공개 명함 주소와 요약만. 주인이 링크를 끄면 주소가 닫힌다 */
export interface NameCardMeta {
  card_type: 'name_card';
  name_card_id: number;
  title: string;
  /** 직함 · 회사 */
  subtitle: string | null;
  url?: string;
  has_photo?: boolean;
  /** 다른 카드처럼 덧붙인 말 — 명함 카드는 보내는 쪽이 안 실을 수 있어 선택 */
  note?: string | null;
}

/** 고객·멤버 정보 카드(docs/CHAT_PROFILE_CARDS_DESIGN.md) — id 만. 내용은 볼 때 서버가 보는 사람 권한으로 준다 */
export interface ProfileCardMeta {
  card_type: 'client_profile' | 'member_profile';
  client_id?: number;
  user_id?: number;
  title?: undefined;
  note?: null;
}

/** 팀 방 청구서 참고 카드(routes/invoice_chat.js) — id 만. 번호·금액은 볼 때 서버가 보는 사람 권한으로 준다 */
export interface InvoiceRefCardMeta {
  card_type: 'invoice_ref';
  invoice_id: number;
  title?: undefined;
  note?: null;
}

export interface InvoiceCardMeta {
  card_type: 'invoice';
  invoice_id: number;
  invoice_number: string;
  share_token: string;
  share_url: string;
  title: string;
  total: number;
  currency: string;
  installment_mode?: 'single' | 'split';
  status?: 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'canceled';
  paid_at?: string | null;
  paid_amount?: number;
  last_notify_at?: string | null;
  last_notify_installment_id?: number | null;
  last_notify_label?: string | null;
  note: string | null;
}

export interface MockMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_name: string;
  sender_role: 'owner' | 'member' | 'client' | 'cue' | 'guest';
  sender_color: string;
  body: string;
  created_at: string;
  reply_to_message_id?: number | null;
  is_question?: boolean;
  cue_draft?: {
    body: string;
    confidence: number;
    source?: { title: string; section: string };
    processing_by?: { user_id: number; name: string } | null;
  };
  ai_sources?: { doc_id: number; title: string; section: string; snippet: string }[];
  is_ai?: boolean;
  cue_rating?: 1 | -1 | null;
  // preview_url — 서버가 계산해 주는 미리보기 주소(이미지일 때만).
  //   ★ id 로 URL 을 조립하지 말 것: 옛 `/api/message-attachments/:id/raw` 는 무인증 + 순차 정수 id 라
  //     번호만 바꿔가며 타 워크스페이스 채팅 이미지가 열렸다(2026-08-20 삭제).
  attachments?: { id: number; file_name: string; file_size: number; mime_type?: string | null; preview_url?: string | null;
    /** 원본 File id — 미리보기에서 Drive 편집기를 여는 데 쓴다(없으면 편집 버튼을 감춘다). */
    file_id?: number | null; drive_editable?: boolean }[];
  /** 원본 파일을 휴지통에 넣어 빠진 첨부 수 — 직원에게만 서버가 준다(이름 없음). «삭제된 파일» 자리표시(2026-12-08). */
  removed_attachment_count?: number;
  /** Cue 가 답하지 않고 넘긴 고객 글 — 직원에게만 서버가 준다(CueHandoffNote · 2026-12-15). */
  cue_handoff?: { reason: string; at?: string } | null;
  // #138 — 이모지 리액션 (백엔드가 메시지에 동봉)
  reactions?: { id: number; user_id: number; emoji: string }[];
  card?: PostCardMeta | SignatureCardMeta | InvoiceCardMeta | TaskCardMeta | FileCardMeta | KbDocCardMeta | CalendarEventCardMeta | NameCardMeta | ProfileCardMeta | InvoiceRefCardMeta | null;
  translations?: Partial<Record<'ko'|'en'|'ja'|'zh'|'es', string>> | null;
  detected_language?: 'ko'|'en'|'ja'|'zh'|'es' | null;
  // 사이클 N+15-C — 읽음 표시. read_by_count = 본인 제외 참여자 중 읽은 수.
  // other_count = 본인 제외 참여자 총수. 1 = 1:1, 2+ = 그룹.
  read_by_count?: number;
  other_count?: number;
  // 사이클 N+16-E — 메시지 수정 / 삭제 / 핀.
  is_edited?: boolean;
  /** 외부 AI 앱(Claude·ChatGPT)이 이 사람 이름으로 올린 글 — 서버 meta.via.agent(직원 응답에만 실린다 · docs/AGENT_CHAT_SEND_DESIGN.md) */
  via_agent?: string | null;
  is_deleted?: boolean;
  edited_at?: string | null;
  pinned_at?: string | null;
  // «전체» 방 공지(services/team_channel) — 메시지 meta.announcement. 제목은 머리로, 본문은 body 그대로.
  announcement?: { title: string; important?: boolean } | null;
  // 전달 — forwarded = 전달로 생긴 글(«전달된 메시지» 한 줄) · forwardable = 서버 isForwardableMessage 와 같은 판정
  forwarded?: boolean;
  forwardable?: boolean;
  // 시스템 안내줄(kind='system' — «A님이 B님을 초대했어요») — 서버 meta.system. 있으면 가운데 회색 한 줄로만 그린다(docs/CHAT_JOIN_NOTICE_DESIGN.md).
  system?: SystemLineMeta | null;
  /** 비밀값 메시지 표지 — 값은 없다(누를 때 서버에서 읽는다). docs/CHAT_SECRET_MESSAGE_DESIGN.md */
  secret?: { state: 'active' | 'erased' } | null;
}

export interface SystemLineMeta {
  type: string;   // 'join' — 모르는 값이면 body(서버가 쓴 완성 문장)를 그대로 보인다
  via?: string;
  by?: { id: number; name: string } | null;
  users?: { id: number; name: string }[];
}

export interface MockConversation {
  id: number;
  project_id: number | null;
  channel_type: ChannelType;
  name: string;
  auto_extract_enabled: boolean;
  last_message?: string;
  last_message_at?: string | null;
  // 사이클 N+15-D — WhatsApp 스타일 채팅 리스트 한 줄 preview
  last_message_preview?: {
    content: string;
    sender_id: number;
    sender_name: string | null;
    is_ai: boolean;
    is_mine?: boolean; // QTalkPage 가 user.id 와 비교해서 채움
  } | null;
  unread_count: number;
  last_extracted_message_id?: number | null;
  last_extracted_at?: string | null;
  // 사용자 본인의 핀(즐겨찾기) 시각. null/undefined = 핀 안 됨.
  my_pinned_at?: string | null;
  my_last_read_at?: string | null;
  // 연결된 고객 (고객 대화방) — 이름 클릭 시 통합 타임라인으로 이동
  client?: { id: number; name: string } | null;
  // 응대 상태·담당(직원만, 2026-11-12 docs/QTALK_CARE_DESIGN.md). null = 문의 없음 · undefined = 고객 화면(안 옴)
  care?: ConvCare | null;
  // 워크스페이스 «전체» 방(멤버 전원 · 공지) — 이름은 화면이 번역한다
  is_team?: boolean;
}

export interface MockTaskCandidate extends TriageFields {
  id: number;
  project_id: number | null;
  conversation_id?: number;
  title: string;
  description: string;
  source_message_ids: number[];
  guessed_assignee?: { user_id: number; name: string };
  guessed_role?: string;
  guessed_due_date?: string;
  similar_task_id?: number;
  status: 'pending' | 'registered' | 'merged' | 'rejected';
  bundle_key?: string | null;     // AI 덩어리 제안 (docs/TASK_CANDIDATE_MERGE_DESIGN.md B)
  bundle_title?: string | null;
}

export interface MockTask {
  id: number;
  project_id: number | null;
  conversation_id?: number | null;
  title: string;
  assignee_id: number;
  assignee_name: string;
  due_date?: string;
  status: TaskStatus;
  recurrence?: string;
}

export interface MockNote {
  id: number;
  project_id: number | null;
  conversation_id?: number | null;
  author_id: number;
  author_name: string;
  visibility: 'personal' | 'internal';
  body: string;
  created_at: string;
}

export interface MockIssue {
  id: number;
  project_id: number | null;
  conversation_id?: number | null;
  body: string;
  author_name: string;
  created_at: string;
  updated_at: string;
}

export interface MockProject {
  id: number;
  name: string;
  description?: string;
  client_company: string;
  status: ProjectStatus;
  start_date?: string;
  end_date?: string;
  default_assignee_id: number;
  color?: string | null;
  members: MockMember[];
  clients: MockClient[];
  unread_count: number;
  has_cue_activity: boolean;
}
