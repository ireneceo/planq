// Platform Admin 전용 API 래퍼 — 플랜 수동 조정 / 체험 연장 / 이력
import { apiFetch } from '../contexts/AuthContext';
import type { Currency, PaymentLineItem, PlanCode, PlanDef } from './plan';

export interface AdminBusinessRow {
  id: number;
  name: string;
  slug: string;
  plan: PlanCode;
  subscription_status: string;
  plan_expires_at: string | null;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  scheduled_plan: PlanCode | null;
  member_count: number;
  // 결제 면제 (운영 #275) — 내부 워크스페이스·테스터 고객
  billing_exempt: boolean;
  billing_exempt_kind: BillingExemptKind | null;
  billing_exempt_plan: PlanCode | null;
  billing_exempt_until: string | null;
  created_at: string;
}

export type BillingExemptKind = 'internal' | 'tester' | 'partner';

export interface BillingExemptPayload {
  exempt: boolean;
  kind?: BillingExemptKind | null;
  plan?: PlanCode | null;
  until?: string | null;
  note?: string | null;
}

export interface AdminUsage {
  members: number;
  clients: number;
  projects: number;
  conversations: number;
  storage_bytes: number;
  file_count: number;
  cue_actions_this_month: number;
  qnote_minutes_this_month: number;
}

export interface AdminBusinessDetail extends AdminBusinessRow {
  timezone: string | null;
  effective_plan: PlanDef;
  usage: AdminUsage;
  billing_exempt_note: string | null;
  billing_exempt_set_at: string | null;
}

export interface AdminPlanHistoryItem {
  id: number;
  from_plan: PlanCode;
  to_plan: PlanCode;
  reason: string;
  note: string | null;
  changed_by: { id: number; name: string; email: string } | null;
  effective_at: string;
  created_at: string;
}

export async function fetchAdminBusinesses(q = ''): Promise<AdminBusinessRow[]> {
  const url = q ? `/api/admin/businesses?q=${encodeURIComponent(q)}` : '/api/admin/businesses';
  const r = await apiFetch(url);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'list failed');
  return j.data;
}

export async function fetchAdminBusinessDetail(id: number): Promise<AdminBusinessDetail> {
  const r = await apiFetch(`/api/admin/businesses/${id}`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'detail failed');
  return j.data;
}

export async function fetchAdminBusinessHistory(id: number): Promise<AdminPlanHistoryItem[]> {
  const r = await apiFetch(`/api/admin/businesses/${id}/history`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'history failed');
  return j.data;
}

// 워크스페이스 «여정» — 단계·개인 설정·앱·시간줄·막힘 신호 (사용 모양만 — 제목·본문 없음)
export type JourneySetupKey = 'enable_notifications' | 'connect_calendar' | 'install_app' | 'connect_ai_app';
export interface AdminJourneyMember {
  user_id: number;
  name: string;
  role: 'owner' | 'admin' | 'member';
  joined_at: string | null;
  last_seen_at: string | null;
  stage: { current: number | null; stage_count: number };
  setup: Array<{ key: JourneySetupKey; done: boolean }>;
}
export interface AdminJourneySignal { key: string; days?: number; count?: number; stage?: number }
export interface AdminJourney {
  business_id: number;
  summary: {
    stage: number | null; stage_count: number | null; last_seen_at: string | null; created_at: string;
    trial_days_left: number | null; members: number; members_truncated: boolean;
    app_installed: boolean; notifications_on: boolean; calendar_connected: boolean; ai_app_connected: boolean;
    mail_accounts: number; mail_errors: number;
  };
  members: AdminJourneyMember[];
  timeline: Array<{ key: string; at: string }>;
  signals: AdminJourneySignal[];
}

export async function fetchAdminBusinessJourney(id: number): Promise<AdminJourney> {
  const r = await apiFetch(`/api/admin/businesses/${id}/journey`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'journey failed');
  return j.data;
}

// PlanQ 안내방 받은편지함 (2026-11-04, docs/PLANQ_GUIDE_ROOM_DESIGN.md §2)
// ★ 2026-12-15 안내방은 사람마다 하나(docs/GUIDE_ROOM_PER_USER_DESIGN.md) — 줄 = 워크스페이스 · 사람. userId 없으면 대표 방.
export interface SupportRoomRow {
  business_id: number; user_id: number; user_name: string | null; user_role: string | null;
  conversation_id: number; business_name: string | null;
  human_requested: boolean; unread: number; last_message_at: string | null; last_preview: string;
}
export interface SupportMessage {
  id: number; content: string; created_at: string; is_ai: boolean; is_deleted?: boolean; kind?: string;
  meta?: { platform_staff?: boolean; support_notice?: string } | null;
  sender?: { id: number; name?: string; name_localized?: Record<string, string> | null } | null;
}
export interface SupportRoomDetail {
  business_id: number; business_name: string | null; conversation_id: number;
  user_id?: number; user_name?: string | null;
  human_requested: boolean; cue_muted_until: string | null; messages: SupportMessage[];
  /** 보내면 알림이 가는 사람 수(안내방 참여자) */
  participants?: number;
}
export const SUPPORT_PAGE = 200;   // 서버 한 번 상한
export async function fetchSupportRooms(offset = 0): Promise<{ rows: SupportRoomRow[]; total: number }> {
  const r = await apiFetch(`/api/admin/support/rooms?limit=${SUPPORT_PAGE}&offset=${offset}`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'support rooms failed');
  return { rows: j.data, total: j.pagination?.total ?? j.data.length };
}
/** 안내방 주소 — userId 가 있으면 그 사람 방, 없으면 대표 방. */
export function supportRoomPath(businessId: number, userId?: number | null, tail = ''): string {
  return `/api/admin/support/rooms/${businessId}${tail ? `/${tail}` : ''}${userId ? `?user_id=${userId}` : ''}`;
}
export async function openSupportRoom(businessId: number, userId?: number | null): Promise<SupportRoomDetail> {
  const r = await apiFetch(supportRoomPath(businessId, userId));
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'support room failed');
  return j.data;
}
export async function sendSupportMessage(businessId: number, content: string, ruleKey?: string | null, userId?: number | null): Promise<SupportMessage> {
  const r = await apiFetch(supportRoomPath(businessId, userId, 'messages'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ruleKey ? { content, rule_key: ruleKey } : { content }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'send failed');
  return j.data.message;
}

// 신규 고객 팔로업 (2026-11-06, docs/ADMIN_FOLLOWUP_DESIGN.md) — 사용 모양만(제목·본문 없음)
export interface FollowupHelp { key: string; priority: number; params: { days?: number; count?: number; stage?: number }; sent_at: string | null }
export interface FollowupRow {
  business: { id: number; name: string | null; owner: { id: number; name: string | null; email: string } | null };
  created_at: string | null;
  subscription_status: string | null;
  plan: string | null;
  trial_ends_at: string | null;
  trial_days_left: number | null;
  exempt_kind: string | null;
  stage: { current: number | null; stage_count: number } | null;
  last_seen_at: string | null;
  members: number;
  setup: { app: boolean; notifications: boolean; calendar: boolean; ai_app: boolean; mail_accounts: number; mail_errors: number };
  signals: AdminJourneySignal[];
  help: FollowupHelp[];
  room: { conversation_id: number; last_message_at: string | null; unread: number; last_staff_at: string | null; human_requested: boolean } | null;
  owner_lang: 'ko' | 'en';
}
export type FollowupDays = 7 | 30 | 90 | 365;
export type FollowupSort = 'recent' | 'help';
export async function fetchFollowup(opts: { days: FollowupDays; sort: FollowupSort; q?: string; limit?: number; offset?: number }): Promise<{ rows: FollowupRow[]; total: number }> {
  const qs = new URLSearchParams({ days: String(opts.days), sort: opts.sort, limit: String(opts.limit ?? 50), offset: String(opts.offset ?? 0) });
  if (opts.q) qs.set('q', opts.q);
  const r = await apiFetch(`/api/admin/followup?${qs.toString()}`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'followup failed');
  return { rows: j.data, total: j.pagination?.total ?? j.data.length };
}
export async function fetchFollowupDraft(businessId: number, key: string): Promise<{ key: string; lang: string; text: string }> {
  const r = await apiFetch(`/api/admin/followup/${businessId}/draft?key=${encodeURIComponent(key)}`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'draft failed');
  return j.data;
}

export async function adminChangePlan(
  id: number,
  payload: { to_plan: PlanCode; note?: string | null; plan_expires_at?: string | null; scheduled_plan?: PlanCode | null }
): Promise<void> {
  const r = await apiFetch(`/api/admin/businesses/${id}/plan`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'plan change failed');
}

export async function adminUpdateTrial(id: number, trial_ends_at: string | null): Promise<void> {
  const r = await apiFetch(`/api/admin/businesses/${id}/trial`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trial_ends_at })
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'trial update failed');
}

// 결제 면제 설정 (운영 #275) — platform_admin 전용.
// 면제 ON 시 서버가 구독 정상화 + 잔여 미결제 취소까지 한 트랜잭션으로 처리한다.
export async function adminUpdateBillingExempt(id: number, payload: BillingExemptPayload): Promise<void> {
  const r = await apiFetch(`/api/admin/businesses/${id}/billing-exempt`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'billing exemption update failed');
}

export async function fetchAdminPlanCatalog(): Promise<PlanDef[]> {
  const r = await apiFetch(`/api/admin/plans/catalog`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'catalog failed');
  return j.data;
}

// ─── 워크스페이스 요금: 할인 · 추가 옵션 · 다음 정기 청구 (2026-12-28 · routes/admin_workspace_billing) ───
//   금액은 전부 서버 계산 — 화면은 더하지 않는다.
export type AdminDiscountType = 'percent' | 'amount';
export interface AdminDiscountInput { type: AdminDiscountType | null; value?: number; until?: string | null; note?: string | null }
export interface AdminBillingAddon {
  code: string; units: number; unit_price: number; editable: boolean;
  used?: number; base_limit?: number | null; min_units?: number; max_units?: number;
}
export interface AdminBillingPreview {
  currency: Currency; max_pct: number; exempt: boolean;
  discount: { type: AdminDiscountType; value: number; currency: Currency | null; until: string | null; note: string | null; expired: boolean } | null;
  addons: AdminBillingAddon[];
  recurring: { cycle: 'monthly' | 'yearly'; currency: Currency; amount: number; line_items: PaymentLineItem[] } | null;
  discount_ends_before_next: boolean;
  recurring_reason: 'exempt' | 'enterprise' | 'free' | null;
  billing_source: 'renewal' | 'trial' | 'manual' | null;
  next_billing_at: string | null;
  pending: { id: number; amount: number; amount_after: number; currency: Currency; frozen: boolean } | null;
}
export class AdminBillingError extends Error {
  data: { max?: number; currency?: Currency; used?: number; limit_after?: number } | null;
  constructor(code: string, data: AdminBillingError['data']) { super(code); this.data = data; }
}
async function billingCall<T>(id: number, path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await apiFetch(`/api/admin/businesses/${id}/${path}`, method === 'GET' ? undefined : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.success) throw new AdminBillingError(j.message || 'failed', j.data || null);
  return j.data;
}
export const fetchAdminBilling = (id: number) => billingCall<AdminBillingPreview>(id, 'billing-preview');
export const previewAdminBilling = (id: number, draft: { discount?: AdminDiscountInput; addons?: Record<string, number> }) => billingCall<AdminBillingPreview>(id, 'billing-preview', 'POST', draft);
export const adminSetDiscount = (id: number, body: AdminDiscountInput) => billingCall<unknown>(id, 'discount', 'PUT', body);
export const adminSetAddon = (id: number, code: string, units: number) => billingCall<unknown>(id, 'addons', 'PUT', { code, units });
