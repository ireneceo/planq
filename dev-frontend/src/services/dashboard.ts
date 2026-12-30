/**
 * Dashboard To do 서비스 — 실 API `/api/dashboard/todo` 연결.
 * 백엔드 집계: 업무(내 담당/컨펌자/요청자)·캘린더(이번주 이벤트)·초대(멤버/고객).
 * 멘션은 messages.read_at 스키마 미도입으로 Phase 8 이후 확장.
 */
import { apiFetch } from '../contexts/AuthContext';
import { canPurchaseInApp } from '../utils/purchase';

export type TodoPriority = 'urgent' | 'today' | 'waiting' | 'week';

export type TodoType =
  | 'task' | 'event' | 'invite' | 'mention' | 'email'
  | 'task_candidate' | 'invoice'
  | 'leave'          // 휴가 승인 대기 (승인권자에게만 — routes/dashboard.collectLeaveApprovals)
  | 'signature' | 'payment_notify' | 'tax_invoice'
  | 'invoice_draft'  // 발행 대기 정기 청구서 초안 (owner/admin)
  | 'sale'           // Q sale — 답 안 한 문의·미확인 자동기록·다음 할 일 없음·계정 요청 (담당자 귀속)
  | 'planq_subscription'
  | 'booking'        // 고객 창구 상담 신청(담당 멤버에게) — services/todo/bookingBucket.js
  | 'chat';  // PlanQ 플랫폼 → 워크스페이스 구독 청구 (owner 만)

export type TodoVerb =
  | 'ack'
  | 'cue_declined'
  // 이어지는 업무 — 내 차례가 됨 · 내 업무를 다음 사람이 기다림(2026-12-22)
  | 'baton_ready'
  | 'baton_next_waiting'
  | 'confirm'
  | 'approve'
  | 'review'
  | 'pay'
  | 'plan_status'
  | 'revise'
  | 'attend'
  | 'respond'
  | 'accept'
  | 'assign'
  | 'read'
  | 'sign'
  | 'mark_paid'
  | 'issue_tax'
  | 'issue'
  | 'candidate_other'
  | 'sign_rejected'
  | 'sign_revise'
  // #239 — 받은 문서 확인 요청. 업무 승인 verb(confirm)와 뜻이 달라 갈라 둔다.
  | 'doc_confirm'
  // #239 — 외부인이 문서에 의견을 남김. 거절이 아니다.
  | 'doc_commented'
  // Q sale (사이클 1b) — 각각 무엇을 해야 하는지가 동사에 있다
  | 'sale_first_reply'      // 답 안 한 문의 — 첫 응답을 보낸다
  | 'sale_unreviewed'       // 자동으로 쌓인 기록을 확인한다
  | 'sale_next_action'      // 다음 할 일이 없다 — 정한다
  | 'sale_make_project'     // 성사했는데 프로젝트가 없다 — 프로젝트를 만든다(2026-12-07 흐름 잇기)
  | 'sale_account_request'
  | 'chat_unread' // 게스트가 계정을 요청했다 — 초대를 보낸다
  | 'chat_open_inquiry' // 내가 담당이고 고객이 답을 기다리는 문의(읽었어도 답할 때까지 남는다 — docs/QTALK_CARE_DESIGN.md)
  | 'schedule';   // 상담 신청 — 승인·다른 시간 제안·거절 중 하나를 정한다

export interface TodoWorkspace {
  business_id: number;
  brand_name: string;
  role: 'owner' | 'member' | 'client' | 'admin';
}

export interface TodoItem {
  /** verb 'cue_declined' 일 때만 — 그 Cue 일감(Cue 방 카드로 간다, 4단계 F2) */
  cue_job_id?: number;
  /** 메일 — 회사 공용 메일함 책임자(지정 시만, 서버 services/mailTodoWhere) */
  meta?: { responsible_name?: string | null };
  /** 단계 표시 — 외부컨펌이면 'external_review'. 할 일(verb)·리스트업 조건은 바꾸지 않는다(services/reviewStage). */
  stage?: 'external_review' | null;
  id: string;                    // 타입 접두어 포함: "task-42", "event-7", "invite-12", "mention-103"
  type: TodoType;
  priority: TodoPriority;
  verb: TodoVerb;                // i18n 키의 verb 파트
  // #239 서명 항목의 요청 종류. 라벨은 verb 가 만들지만, 화면이 더 갈라야 할 때의 근거값.
  kind?: 'sign' | 'confirm';
  subject: string;               // 액션 대상: "워프로랩 3월 로고 시안 A안"
  context?: string;              // 추가 설명: "요청: Acme, 3시간 전"
  context_line?: boolean;        // 이어지는 업무 안내 — 설명을 제목 아래 줄에 자르지 않고 보인다
  dueAt?: string | null;         // ISO string
  createdAt?: string | null;     // ISO string — 알림 발생 시점 (사용자: 어느날 알림인지 표시)
  amount?: number;               // 청구서/견적용
  /** 채팅 — 그 방의 안 읽은 **메시지 수**. 세는 단위는 방이고(항목 1개), 이 값은 설명용이다. */
  count?: number;
  currency?: 'KRW' | 'USD' | 'EUR';
  actor?: { name: string; avatarUrl?: string };
  link?: string;                 // 페이지 이동용
  // 우측 드로어용 — 종류마다 다른 여는 방식을 만들지 않는다(업무·일정·영업이 같은 계약을 쓴다).
  //   'client'  : 등록된 고객 → ClientPanel
  //   'inquiry' : 아직 고객이 아닌 문의 → ClientPanel 의 inquiry 분기(받는 쪽 미구현, ref 로 다시 집는다)
  drawer?: {
    kind: 'task' | 'event' | 'client' | 'inquiry';
    /** ★ 문의는 `${source}:${id}` 꼴 **문자열**이다(업무·일정은 숫자). 받는 쪽에서 좁혀 쓴다 */
    id: number | string;
    ref?: { kind: string; id: number; conversation_id?: number };
    /** 상담(미등록 문의) 패널이 그릴 값 — 서버가 통째로 싣는다.
     *  받는 쪽이 다시 조회하면 같은 문의가 두 화면에서 다르게 보일 자리가 생긴다. */
    inquiry?: {
      who: string | null;
      email: string | null;
      company: { name: string; estimated: boolean } | null;
      title: string | null;
      preview: string | null;
      at: string | null;
      needs_reply: boolean;
      source: string;
      open_path: string;
      meta?: Record<string, unknown>;
    };
  };
  inline?: 'invite';             // Accept/Decline 인라인 버튼 활성화
  workspace?: TodoWorkspace;     // cross-workspace 모드 시 부착
  // task_candidate 전용 — 인박스 inline 등록/반려 모달용 (사이클 N+26)
  candidate_id?: number;
  conversation_id?: number | null;
  guessed_assignee?: { id: number; name: string } | null;
}

export interface TodoResponse {
  items: TodoItem[];
  counts: Record<TodoPriority, number>;
  total: number;
  /** 목록에 담긴 수 (종류별 상한 적용 후). total 과 다를 수 있다. */
  shown?: number;
  /** 상한 때문에 목록에서 빠진 수 — 화면이 "외 N건" 을 말해야 한다. */
  hidden?: number;
  taskCount?: number;  // Q Task 메뉴 뱃지 — 받은 요청·수정 요청·내가 컨펌·보낸 요청 (확인 필요 total 의 부분집합)
  billCount?: number;  // Q Bill 메뉴 뱃지 — 청구 관련 액션 대기 건수
  mailReplyCount?: number;  // Q mail 메뉴 뱃지 — 답변 필요 메일 (확인 필요 total 의 부분집합)
  /** Q Talk 메뉴 뱃지 — 안 읽은 **대화방** 수. 채팅 리스트의 방별 숫자(메시지 수)와 단위가 다르다. */
  talkCount?: number;
  saleCount?: number;  // Q sale 메뉴 뱃지 — 내게 귀속된 영업 확인 항목 (확인 필요 total 의 부분집합)
  signReceivedCount?: number;   // 받은 서명 메뉴 — 나에게 온 서명·확인 요청
  docsCount?: number;           // Q docs 메뉴 — 내가 보낸 서명의 거절·의견
  calendarCount?: number;       // Q calendar 메뉴 — 참석 응답·상담 신청
  attendanceCount?: number;     // 근태 메뉴 — 휴가 승인
  workspaces?: TodoWorkspace[];
  /** «당장 할 일» 알약 = total − candidateCount (서버가 준다 — 화면에서 더하거나 빼지 않는다 · 2-C R4) */
  actionCount?: number;
  /** «업무 후보» 알약 — 내가 정리할 후보 수 = GET /api/task-candidates?scope=mine 의 mine_count */
  candidateCount?: number;
}

const PRIORITY_ORDER: TodoPriority[] = ['urgent', 'today', 'waiting', 'week'];

export async function fetchTodo(businessId?: number): Promise<TodoResponse> {
  const qs = businessId ? `?business_id=${businessId}` : '';
  const res = await apiFetch(`/api/dashboard/todo${qs}`);
  const json = await res.json();
  if (!json.success) throw new Error(json.message || 'Failed to fetch todo');
  const data = json.data as TodoResponse;
  // App Store 3.1.1 — 앱 안에서는 PlanQ 구독 청구 항목의 금액·«결제/입금» 문구·결제 화면 링크를 지운다.
  //   항목 자체는 남긴다(«확인 필요 = 메뉴 배지 합» 숫자를 그대로 두려고). 웹은 서버 값 그대로.
  if (!canPurchaseInApp() && Array.isArray(data?.items)) {
    data.items = data.items.map((it) => (it.type === 'planq_subscription'
      ? { ...it, verb: 'plan_status', subject: '', context: undefined, link: undefined, amount: undefined }
      : it));
  }
  return data;
}

export function groupByPriority(items: TodoItem[]): Record<TodoPriority, TodoItem[]> {
  const out: Record<TodoPriority, TodoItem[]> = { urgent: [], today: [], waiting: [], week: [] };
  items.forEach(it => { out[it.priority].push(it); });
  return out;
}

export const PRIORITY_LIST = PRIORITY_ORDER;

// ── 대시보드 업그레이드 (2026-12-15 · Fable 설계) ──
// 대표·관리자 «이번 달 회사 현황» — 통계 개요·재무 탭과 같은 함수로 센 숫자(GET /api/stats/:biz/dashboard-kpis).
export interface DashboardKpis {
  period: { from: string; to: string };
  prev_period: { from: string; to: string };
  home_currency: string;
  revenue: { value: number; prev: number; by_currency?: Record<string, number> };
  receivable: { value: number; overdue_count: number; by_currency?: Record<string, number> };
  active_projects: { value: number };
  new_clients: { value: number };
  /** 최근 6개월 수금(홈 통화) 오래된 달 → 이번 달. 마지막 = revenue.value */
  trend?: { month: string; revenue: number }[];
  trend_has_foreign?: boolean;
}
export async function fetchDashboardKpis(businessId: number): Promise<DashboardKpis> {
  const res = await apiFetch(`/api/stats/${businessId}/dashboard-kpis`);
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.message || `HTTP ${res.status}`);
  return json.data as DashboardKpis;
}

// 이번 주 내 업무 — Q task «이번 주» 와 같은 정본 집합(GET /api/tasks/my-week). 대시보드는 필요한 칸만 읽는다.
export interface MyWeekTaskLite {
  id: number;
  title: string;
  status: string;
  due_date?: string | null;
  progress_percent?: number | null;
  assignee_id?: number | null;
  Project?: { id: number; name: string } | null;
}
export interface MyWeekLite {
  today: string;
  capacity: { weekly?: number; weekly_effective?: number } | null;
  summary: { total_tasks: number; total_estimated: number; total_actual: number; total_remaining: number };
  tasks: MyWeekTaskLite[];
}
export async function fetchMyWeek(businessId: number): Promise<MyWeekLite> {
  const res = await apiFetch(`/api/tasks/my-week?business_id=${businessId}`);
  const json = await res.json();
  if (!res.ok || !json.success) throw new Error(json.message || `HTTP ${res.status}`);
  return json.data as MyWeekLite;
}
