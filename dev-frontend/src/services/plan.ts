// 플랜 서비스 래퍼
import { staffFetch } from './staffFetch';
import { apiFetch } from '../contexts/AuthContext';
import i18next from 'i18next';

export type PlanCode = 'free' | 'starter' | 'basic' | 'pro' | 'enterprise';
export type BillingCycle = 'monthly' | 'yearly';
export type Currency = 'KRW' | 'USD';
export type PlanChangeReason = 'upgrade' | 'downgrade' | 'trial_start' | 'trial_end' | 'expire' | 'admin_adjust' | 'payment_failed' | 'refund';

export interface PlanDef {
  code: PlanCode;
  name: string;
  name_ko: string;
  price_monthly: { KRW: number | null; USD: number | null };
  price_yearly:  { KRW: number | null; USD: number | null };
  target: string;
  target_ko: string;
  limits: {
    members_max: number | null;
    clients_max: number | null;
    projects_max: number | null;
    conversations_max: number | null;
    storage_bytes: number | null;
    file_size_max_bytes: number | null;
    cue_actions_monthly: number | null;
    qnote_minutes_monthly: number | null;
    trash_retention_days: number | null;
    audit_log_retention_days: number | null;
  };
  features: {
    external_cloud: boolean;
    data_export: boolean;
    api_access: boolean;
    sso: boolean;
    priority_support: boolean;
  };
  support: string;
  sla: string | null;
  // 기본 인원을 넘는 1명당 월 요금 · max_units null = 상한 없음. 팔지 않는 요금제(무료·Enterprise)는 null
  extra_member?: { price_monthly: { KRW: number; USD: number }; max_units: number | null } | null;
}

export interface PlanUsage {
  members: number;
  clients: number;
  projects: number;
  conversations: number;
  storage_bytes: number;
  file_count: number;
  cue_actions_this_month: number;
  // 사이클 N+20 — action_type 별 breakdown.
  // 키 예시: 'brief', 'docs_generate', 'kb_embed', 'ai_estimate', 'task_summarize', 'qnote_answer', 'post_draft'
  cue_actions_by_type?: Record<string, number>;
  qnote_minutes_this_month: number;
}

export interface QnoteEstimate {
  estimated_minutes: number;
  current_minutes: number;
  limit_minutes: number | null;
  remaining_minutes: number | null;
  will_exceed: boolean;
  file_size_bytes: number;
}

// 사이클 N+20 — Q Note 업로드 전 토큰 예상 (분 단위)
export async function estimateQnoteUpload(businessId: number, fileSizeBytes: number): Promise<QnoteEstimate> {
  const { apiFetch } = await import('../contexts/AuthContext');
  const res = await apiFetch(`/api/plan/${businessId}/qnote/estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ file_size_bytes: fileSizeBytes }),
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.message || 'estimate failed');
  return json.data;
}

export interface PlanHistoryItem {
  id: number;
  from_plan: PlanCode | null;
  to_plan: PlanCode;
  reason: PlanChangeReason;
  changed_by: string | null;
  note: string | null;
  effective_at: string;
}

// P-2 자체 결제 흐름
export interface SubscriptionInfo {
  id: number;
  plan_code: PlanCode;
  cycle: BillingCycle;
  status: 'pending' | 'active' | 'past_due' | 'grace' | 'demoted' | 'canceled' | 'replaced';
  current_period_end: string | null;
  next_billing_at: string | null;
  grace_ends_at: string | null;
}

export interface PendingPayment {
  cancelable?: boolean;   // 바꾸려다 만 청구 — 고객이 직접 닫을 수 있다(서버 planChangeCancel.isCancelable)
  id: number;
  subscription_id: number;
  method: 'bank_transfer' | 'card' | 'portone' | 'manual_adjust';
  amount: number | string;
  currency: Currency;
  cycle: BillingCycle;
  created_at: string;
  // 고객이 입금 통보를 누른 시각 (있으면 "입금 확인 대기중")
  notify_paid_at?: string | null;
  // 확정 시 기간 끝·체험 승계 일수 — 서버가 확정과 같은 함수로 계산(FIX_0AB A-⑤)
  period_end_preview?: string | null;
  trial_days_carried?: number;
  // 갱신 단계(서버 renewalEarly.stageOf) — upcoming = 기간 안 미리 청구(연체 아님) · overdue = 기간 끝남 · first = 첫 결제·체크아웃
  stage?: 'upcoming' | 'overdue' | 'first';
  due_at?: string | null;   // upcoming = 지금 기간 끝 · overdue = 유예 끝
  // 금액 내역 — 플랜 줄 + 애드온 줄(서버 buildRenewalLines 한 벌). 카드가 «왜 이 금액인가» 를 보인다.
  line_items?: PaymentLineItem[] | null;
}

// 결제 금액 내역 한 줄(FIX_0AB A-④) — 플랜 1줄 + 애드온 n줄
export interface PaymentLineItem {
  kind: 'plan' | 'addon' | 'admin_discount' | 'referral_discount' | 'survey_discount' | 'credit' | 'topup';   // topup = 녹음·Cue 한 번 충전(2026-12-24) · credit = 메신저 알림 크레딧 충전(2026-12-19, credits 칸) · referral_discount = 추천 할인(음수, 2026-12-08) · survey_discount = 가입 설문 첫 결제 할인(음수, 2026-12-15)
  code: string;
  label: string;
  amount: number;
  cycle?: BillingCycle;
  quantity?: number;
  unit_price?: number;
  months?: number;
  pct?: number;     // referral_discount·survey_discount·admin_discount(% 할인일 때만) — 할인 %
  until?: string;   // referral_discount·survey_discount — 할인 끝
  credits?: number; // credit — 충전 크레딧 수
}

export interface PaymentRecord {
  id: number;
  subscription_id: number;
  amount: number | string;
  currency: Currency;
  cycle: BillingCycle | 'once';   // once = 알림 크레딧·녹음/Cue 한 번 충전(갱신 없음)
  kind?: 'plan' | 'addon' | 'credit' | 'topup';
  addon_code?: string | null;
  status: 'pending' | 'paid' | 'failed' | 'refunded' | 'canceled';
  paid_at: string | null;
  period_start: string | null;
  period_end: string | null;
  payer_name: string | null;
  method: string;
  line_items?: PaymentLineItem[] | null;
  refund_requested_at?: string | null;   // 환불 요청 중(routes/plan_refund)
}

// 결제 통화·수단 — 서버 판정(services/billingCurrency.resolveBilling) 그대로. 화면은 이것만 본다.
export interface BillingInfo {
  currency: Currency;
  country: string | null;           // 저장된 청구 국가
  suggested_country: string | null; // 'KR' 이면 원화 제안, null 이면 해외
  locked: boolean;                  // 살아 있는 구독·통보된 결제로 통화가 잠김
  methods: Array<'bank_transfer' | 'card'>;
  card_enabled: boolean;
}

/** 플랜 이름 — 화면 언어(영어면 Basic, 한국어면 베이직) */
export function planDisplayName(p: { name?: string; name_ko?: string } | null | undefined): string {
  if (!p) return '';
  return (i18next.language || '').startsWith('en') ? (p.name || p.name_ko || '') : (p.name_ko || p.name || '');
}

export interface PlanStatus {
  billing?: BillingInfo;
  plan: PlanDef;
  active: boolean;
  in_trial: boolean;
  in_grace: boolean;
  trial_ends_at: string | null;
  grace_ends_at: string | null;
  plan_expires_at: string | null;
  scheduled_plan: PlanCode | null;
  subscription_status: string | null;
  // 결제 면제 (운영 #275) — 내부 워크스페이스·테스터 고객.
  // 결제 유도 UI(배너·CTA·잠금 안내)는 plan/status 조합으로 자체 판정하지 말고 이 필드만 볼 것.
  exempt: boolean;
  exempt_kind: 'internal' | 'tester' | 'partner' | null;
  exempt_until: string | null;
  subscription: SubscriptionInfo | null;
  pending_payment: PendingPayment | null;
  // 지금 플랜의 정기 요금 = 플랜 + 현재 추가 슬롯(서버 billing.buildRenewalLines). 무료·엔터프라이즈·면제면 null.
  recurring_charge?: { cycle: BillingCycle; currency: Currency; amount: number; line_items: PaymentLineItem[] } | null;
  recent_payments: PaymentRecord[];
  pending_addon_payments?: PendingAddonPayment[];
  usage: PlanUsage;
  history: PlanHistoryItem[];
  // 「지금 결제하면 1개월 추가」 — 자격·개월 수 모두 서버 판정. 화면이 결제 이력으로 스스로 세지 않는다.
  prepay_bonus?: { available: boolean; months: number; option: string } | null;
  // 실제 적용 한도(add-on 합산 + 체험 중 Cue·녹음 캡) — 사용량 막대는 이것을 읽는다. ∞ 는 null.
  effective_limits?: Partial<Record<keyof PlanDef['limits'], number | null>> | null;
  // 체험 중 결제 없이 플랜을 바꿀 수 있는가 — 서버 판정(POST trial-plan 과 같은 함수)
  trial_plan_switch?: { available: boolean; reason: string | null } | null;
  // 무료에서 «30일 팀 체험» 을 시작할 수 있는가 — 서버 planEngine.teamTrialAvailability 한 곳(POST trial-plan 과 같은 함수)
  team_trial?: { available: boolean; reason: string | null; days?: number } | null;
  // 체험 중 결제 «해지하고 환불 요청» — 자격·상태 모두 서버 판정(billing.trialRefundability)
  trial_refund?: import('../components/Settings/TrialRefundRequest').TrialRefundState | null;
}

export async function fetchCatalog(): Promise<PlanDef[]> {
  const r = await apiFetch('/api/plan/catalog');
  const j = await r.json();
  return j.success ? (j.data as PlanDef[]) : [];
}

// ★ 2026-11-02 — 같은 순간에 부르는 곳은 **한 요청**을 나눠 쓴다. 앱 첫 화면에서 배너·사용량 카드·사용자 칩·
//   청구 배너·휴지통 보관일 등이 각자 불러 같은 요청이 6번 나갔다(느린 회선의 첫 로딩을 같이 먹는다).
//   끝난 응답은 남겨 두지 않는다 — 결제·입금 직후 다시 부르는 곳이 옛 값을 받으면 안 된다(진행 중인 것만 공유).
//   T — 화면이 자기 쓰는 필드만 적은 좁은 모양으로 받을 때(응답은 같은 객체다).
const statusInFlight = new Map<number, Promise<unknown>>();
export async function fetchStatus<T = PlanStatus>(businessId: number): Promise<T | null> {
  const cur = statusInFlight.get(businessId);
  if (cur) return cur as Promise<T | null>;
  const p = (async (): Promise<T | null> => {
    try {
      const r = await staffFetch(businessId, `/api/plan/${businessId}/status`);
      const j = await r.json();
      return j.success ? (j.data as T) : null;
    } finally {
      statusInFlight.delete(businessId);
    }
  })();
  statusInFlight.set(businessId, p);
  return p;
}

export async function startTrial(businessId: number, planCode: Exclude<PlanCode, 'free' | 'enterprise'>): Promise<boolean> {
  const r = await apiFetch(`/api/plan/${businessId}/start-trial`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_code: planCode }),
  });
  const j = await r.json();
  return !!j.success;
}

// 체험 플랜 바꾸기(결제 없음, 체험 종료일 그대로) — 내릴 때 사용량이 넘으면 서버가 409 over_limit + 넘는 항목을 준다.
export async function switchTrialPlan(businessId: number, planCode: Exclude<PlanCode, 'free' | 'enterprise'>):
  Promise<{ ok: boolean; error?: string; exceeds?: Array<{ key: string; used: number; limit: number }> }> {
  const r = await apiFetch(`/api/plan/${businessId}/trial-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_code: planCode }),
  });
  const j = await r.json().catch(() => null);
  if (r.ok && j?.success) return { ok: true };
  return { ok: false, error: j?.message, exceeds: j?.data?.exceeds };
}

export async function changePlan(
  businessId: number,
  toPlan: PlanCode,
  billingCycle: BillingCycle = 'monthly'
): Promise<{ upgraded?: boolean; scheduled?: boolean; scheduled_plan?: PlanCode; effective_at?: string; error?: string } | null> {
  const r = await apiFetch(`/api/plan/${businessId}/change`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to_plan: toPlan, billing_cycle: billingCycle }),
  });
  const j = await r.json().catch(() => ({}));
  // 실패를 null 로 삼키면 [확인] 을 눌러도 아무 일이 없는 창이 된다 — 이유 코드를 돌려준다
  return j.success ? j.data : { error: j.message || 'failed' };
}

export async function cancelScheduledChange(businessId: number): Promise<boolean> {
  const r = await apiFetch(`/api/plan/${businessId}/cancel-schedule`, { method: 'POST' });
  const j = await r.json();
  return !!j.success;
}

/** 바꾸려다 만 미결제 청구 취소 — 성공 null, 실패면 이유 코드 */
export async function cancelPendingChange(businessId: number): Promise<string | null> {
  const r = await apiFetch(`/api/plan/${businessId}/change/cancel`, { method: 'POST' });
  const j = await r.json().catch(() => null);
  return j?.success ? null : (j?.message || 'failed');
}

/** 요금제를 바꾸기 전 확인 창이 보일 값 — 인원·단가·금액을 서버(memberSeats.changePreview)가 계산한다. 화면은 읽기만 */
export interface ChangePreview {
  to_plan: PlanCode; currency: Currency; members_used: number; members_included: number; members_limit: number | null;
  member_units: number; unit_price: number; monthly_total: number | null; yearly_total: number | null;
  released_member_units: number; no_carryover: boolean; blocked: boolean;
}
export async function fetchChangePreview(businessId: number, toPlan: PlanCode): Promise<ChangePreview | null> {
  const r = await apiFetch(`/api/plan/${businessId}/change/preview?to_plan=${toPlan}`);
  const j = await r.json().catch(() => null);
  return j?.success ? j.data as ChangePreview : null;
}

// ─── P-2 자체 결제 ───

// 결제 요청 — 신규 Subscription + pending Payment 생성
export async function checkout(
  businessId: number,
  planCode: Exclude<PlanCode, 'free' | 'enterprise'>,
  cycle: BillingCycle,
  // 청구 국가(2글자) — 통화는 서버가 정한다(본문 통화는 안 받는다 · docs/OVERSEAS_USD_BILLING_DESIGN.md).
  //   통화가 잠긴 워크스페이스는 null(보내지 않음).
  billingCountry: string | null = null,
  // 체험 선택지 코드. 개월 수는 **서버가 정한다** — 여기로 숫자를 보내지 않는다.
  trialOption?: string | null
): Promise<{ subscription_id: number; payment_id: number; amount: number; currency: Currency; methods?: string[]; bonus_months?: number; period_end_preview?: string | null; trial_days_carried?: number } | { error: string }> {
  const r = await apiFetch(`/api/plan/${businessId}/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan_code: planCode, cycle, ...(billingCountry ? { billing_country: billingCountry } : {}), ...(trialOption ? { trial_option: trialOption } : {}) }),
  });
  const j = await r.json();
  // 실패는 서버 코드를 그대로 돌려준다 — 관리자 결제의 «진행 중 결제 있음»·«내리기는 대표만» 을 화면이 가려 말한다.
  return j.success ? j.data : { error: String(j.message || 'checkout_failed') };
}

// 카드 결제 (Stripe Hosted Checkout) — 기존 pending Payment 를 Stripe 결제 세션으로 전환.
//   반환된 url 로 리다이렉트 → Stripe 페이지에서 카드 결제 → webhook 이 활성화(진실원천).
//   Stripe 미설정(관리자 키 없음)이면 code='stripe_not_configured' — 호출부가 계좌이체 안내 유지.
export async function startStripeCheckout(
  businessId: number,
  paymentId: number
): Promise<{ ok: true; url: string } | { ok: false; code: string }> {
  const r = await apiFetch(`/api/plan/${businessId}/payments/${paymentId}/stripe-checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const j = await r.json();
  if (j.success && j.data?.url) return { ok: true, url: j.data.url };
  return { ok: false, code: j.message || 'checkout_failed' };
}

// 입금 통보 (owner) — 자체 결제 트랙. owner 는 통보만, 실제 활성화는 platform_admin.
// 사업자 정보 입력 시 세금계산서 발행 정보를 함께 stash (관리자 확인 시 발행).
export interface TaxInvoiceInput {
  biz_no: string;        // 사업자등록번호 (예: 123-45-67890)
  biz_name: string;      // 회사명(법인명)/상호
  ceo_name: string;      // 대표자
  address?: string;      // 사업장 주소
  biz_type?: string;     // 업태
  biz_item?: string;     // 종목
  email: string;         // 세금계산서 수신 이메일
  contact_name?: string;  // 담당자명
  contact_phone?: string; // 담당자 연락처
}
export async function notifyPaymentPaid(
  businessId: number,
  paymentId: number,
  payerName?: string,
  payerMemo?: string,
  taxInvoice?: TaxInvoiceInput | null
): Promise<boolean> {
  const r = await apiFetch(`/api/plan/${businessId}/payments/${paymentId}/notify-paid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payer_name: payerName, payer_memo: payerMemo, tax_invoice: taxInvoice || undefined }),
  });
  const j = await r.json();
  return !!j.success;
}

// 영수증 PDF URL
export function receiptPdfUrl(businessId: number, paymentId: number): string {
  return `/api/plan/${businessId}/payments/${paymentId}/receipt.pdf`;
}

// ─── Helpers ───

export function formatPrice(value: number | null, currency: Currency): string {
  // 영어 화면은 «₩39,000» · «Contact us» (2026-12-08 외국인 사용성). 한국어는 종전 그대로.
  const en = (i18next.language || '').startsWith('en');
  if (value === null || value === undefined) return en ? 'Contact us' : '문의';
  if (currency === 'KRW') return en ? `₩${value.toLocaleString('en-US')}` : `${value.toLocaleString()}원`;
  const abs = Math.abs(value);
  return `${value < 0 ? '-' : ''}$${Number.isInteger(abs) ? abs : abs.toFixed(2)}`;
}

export function formatLimit(value: number | null): string {
  if (value === null || value === undefined) return '∞';
  return value.toLocaleString();
}

export function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return '∞';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatMinutes(min: number | null): string {
  if (min === null || min === undefined) return '∞';
  if (min < 60) return String(i18next.language || '').startsWith('ko') ? `${min}분` : `${min} min`;   // 영어 화면에 «0분» 이 뜨던 것
  const h = Math.floor(min / 60);
  const rem = min % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

// 사용률 색상 구간
export function usageColor(ratio: number): 'ok' | 'warn' | 'crit' {
  if (ratio >= 0.95) return 'crit';
  if (ratio >= 0.80) return 'warn';
  return 'ok';
}

// ─── Add-on (추가 슬롯) ───
export type AddonField = 'addon_members' | 'addon_clients' | 'addon_qnote_minutes' | 'addon_cue_actions' | 'addon_storage_bytes';
export interface AddonItem {
  code: string;
  name_ko: string;
  name_en: string;
  price_monthly: { KRW: number; USD: number };   // 지금 요금제의 단가(요금제마다 다를 수 있다 — 서버 addonBilling.catalogTerms)
  unit: number;
  field: AddonField;
  max_units?: number | null;         // 이 요금제에서 살 수 있는 총 수(null = 상한 없음)
  remaining_units?: number | null;   // 앞으로 더 살 수 있는 수
  ai_per_unit?: { cue_actions_monthly: number; qnote_minutes_monthly: number } | null;   // 1개마다 같이 늘어나는 AI 몫
}
export interface AddonStatus {
  plan_code: PlanCode;
  catalog: AddonItem[];
  current: Record<AddonField, number>;
  effective: Record<string, number | null>;
  trial_blocked?: boolean;   // 체험 중 — 추가 구매를 받지 않는다(서버 addonBilling.trialBlocksAddon)
  currency?: Currency;   // 카드 가격 통화(서버 addonCurrencyContext) — 없으면(옛 서버) 원화
  topups?: TopupItem[];   // 한 번 충전(녹음·Cue)
}
/** 한 번 충전 상품 + 지금 남은 충전분(녹음 = 분, Cue = 횟수) */
export interface TopupItem {
  code: string; kind: LimitKind; name_ko: string; name_en: string;
  price: Partial<Record<Currency, number>>; units: number;
  remaining: number; last_day: string | null;
}
/** 충전 확인창이 보일 값 전부 — 서버(usageTopup.quote)가 계산하고 화면은 읽기만 한다 */
export interface TopupQuote {
  mode: 'topup'; code: string; currency: Currency; quantity: number; max_quantity: number;
  pack_units: number; units: number; unit_price: number; charge_amount: number; last_day: string;
  recommended: { packs: number; amount: number };
  usage: { used: number; limit: number | null; per_day: number; short: number; early: boolean; packs: number };
  often: boolean;
}

export async function fetchAddons(businessId: number): Promise<AddonStatus> {
  const r = await apiFetch(`/api/plan/${businessId}/addons`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'fetch addons failed');
  return j.data as AddonStatus;
}

// 신청 전 확인 창의 금액 — 신청과 같은 서버 함수(addonBilling.decideAddonCharge). 화면이 금액을 계산하지 않는다.
export interface AddonQuote {
  mode: 'folded' | 'prorated' | 'separate' | 'next_bill';
  currency: Currency; quantity: number; cycle: BillingCycle;
  charge_amount: number; days: number | null; next_period_addon_amount: number; pending_total_after: number | null;
  monthly_amount?: number;   // 월 단가 × 수량 — 연간이면 next_period_addon_amount(1년치)와 다르다
}

// ─── AI 한도 승인 (docs/AI_STOP_NOTICE_DESIGN.md) — 무엇을 보일지는 서버 판정만 본다 ───
export type LimitKind = 'qnote' | 'cue' | 'agent';   // agent = Cue 에이전트 사용량(원)
/** 멤버별 월 한도를 요금제 화면에서 정하는 것 — 에이전트 몫은 설정 › Cue 에이전트에서 따로 정한다 */
export type MemberCapKind = Exclude<LimitKind, 'agent'>;
export interface LimitApproval {
  kind: LimitKind; addon_code: string; approvable: boolean; quote: TopupQuote | null; can_request: boolean; resets_at: string;
  blocked_reason: 'exempt' | 'free_plan' | 'trial' | 'topup_unpaid' | 'topup_month_limit' | 'platform_ai_down' | 'not_available' | 'not_manager' | null;
}
async function limitCall<T>(path: string, body?: unknown): Promise<T> {
  const r = await apiFetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!j.success) throw new Error(j.message || `HTTP ${r.status}`);
  return j.data as T;
}
export const fetchLimitApproval = (businessId: number, kind: LimitKind, quantity?: number) =>
  limitCall<LimitApproval>(`/api/plan/${businessId}/limit-approval?kind=${kind}${quantity ? `&quantity=${quantity}` : ''}`);
/** 확인창에서 본 금액을 같이 보낸다 — 그사이 달라졌으면 서버가 quote_changed 로 거절한다 */
export const approveLimit = (businessId: number, kind: LimitKind, quote: TopupQuote) =>
  limitCall<{ approved: boolean; currency: Currency; charge_amount: number; payment_id: number }>(`/api/plan/${businessId}/limit-approval/approve`, { kind, quote });
/** 아직 안 낸 충전 취소 — 하나도 안 썼을 때만 된다(판정은 서버) */
export const cancelTopup = (businessId: number, paymentId: number) =>
  limitCall<{ canceled: boolean }>(`/api/plan/${businessId}/topups/${paymentId}/cancel`, {});
export const requestLimitApproval = (businessId: number, kind: LimitKind) =>
  limitCall<{ requested: boolean; already_today: boolean }>(`/api/plan/${businessId}/limit-approval/request`, { kind });
export async function fetchAddonQuote(businessId: number, addonCode: string, quantity: number): Promise<AddonQuote> {
  const r = await apiFetch(`/api/plan/${businessId}/addons/quote?addon_code=${encodeURIComponent(addonCode)}&quantity=${quantity}`);
  const j = await r.json().catch(() => ({}));
  if (!j.success) throw new Error(j.message || 'quote failed');
  return j.data as AddonQuote;
}

// ─── 멤버별 사용량(월 합계) — 대표·관리자는 전체, 멤버는 자기 줄만(서버 services/memberUsage) ───
export interface MemberUsageLine { cue: { total: number; groups: Record<string, number> }; qnote: { seconds: number; meetings: number } }
export interface MemberUsageRow extends MemberUsageLine {
  user_id: number; left: boolean; name: string; name_localized: Record<string, string> | null;
  display_name: string | null; display_name_localized: Record<string, string> | null;
  limitable: boolean;   // 대표·나간 멤버에게는 한도를 못 건다
  caps: { cue: number | null; qnote: number | null };   // 월 한도 — null 제한 없음 · 0 끔 · cue 횟수 / qnote 분
}
export interface MemberUsage {
  month: string; last: boolean; scope: 'all' | 'self'; groups: string[]; members: MemberUsageRow[];
  auto?: MemberUsageLine; before?: number; since?: string | null;
}
export const fetchMemberUsage = (businessId: number, last = false) =>
  limitCall<MemberUsage>(`/api/plan/${businessId}/usage/members${last ? '?month=last' : ''}`);

/** 멤버 월 한도 정하기(대표·관리자) — null = 제한 없음 · 0 = 끔 · cue 횟수 / qnote 분 */
export async function setMemberCap(businessId: number, userId: number, kind: MemberCapKind, monthlyCap: number | null): Promise<void> {
  const r = await apiFetch(`/api/plan/${businessId}/member-limits/${userId}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, monthly_cap: monthlyCap }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.success) throw new Error(j.message || `HTTP ${r.status}`);
}
export const requestMemberCap = (businessId: number, kind: MemberCapKind) =>
  limitCall<{ requested: boolean; already_today: boolean }>(`/api/plan/${businessId}/member-limits/request`, { kind });

// 따로 발행된 애드온 청구(일할·별도) 중 안 낸 것 — /status.pending_addon_payments
export interface PendingAddonPayment {
  id: number; kind?: 'addon' | 'topup'; addon_code: string; addon_quantity: number | null;
  amount: number | string; currency: Currency;
  period_start: string | null; period_end: string | null; created_at: string; notify_paid_at: string | null;
}

export async function requestAddon(businessId: number, addonCode: string, quantity: number): Promise<{
  received: boolean; addon_code: string; quantity: number;
  // folded: 미결제 청구에 더함 · prorated: 이번 기간 일할 별도 청구 · separate: 입금 확인 중이라 별도 청구 · next_bill: 체험 — 첫 결제부터 포함
  mode: 'folded' | 'prorated' | 'separate' | 'next_bill';
  currency: Currency;
  prorated_amount: number; charge_amount: number; days_remaining: number | null;
  next_period_addon_amount: number; pending_total: number | null; payment_id: number | null;
}> {
  const r = await apiFetch(`/api/plan/${businessId}/addons/request`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ addon_code: addonCode, quantity }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.success) {
    // 5xx 면 오류 번호(request_id)를 같이 싣는다 — 화면이 «(오류 번호 …)» 를 붙여 운영 로그 한 줄을 바로 찾는다(mapApiError).
    const err = new Error(j.message || `HTTP ${r.status}`) as Error & { status?: number; requestId?: string };
    err.status = r.status;
    if (j.request_id) err.requestId = j.request_id;
    throw err;
  }
  return j.data;
}
