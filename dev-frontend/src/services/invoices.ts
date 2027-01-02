// Q Bill 청구서 API 클라이언트
import { staffFetch } from './staffFetch';
import { apiFetch } from '../contexts/AuthContext';
import { downloadBlob } from '../utils/download';
import i18next from 'i18next';

// ─── 타입 ───
export type InvoiceStatus = 'draft' | 'sent' | 'partially_paid' | 'paid' | 'overdue' | 'canceled';
export type InstallmentMode = 'single' | 'split';
export type InstallmentStatus = 'pending' | 'sent' | 'paid' | 'overdue' | 'canceled';
export type TaxInvoiceStatus = 'none' | 'pending' | 'issued' | 'failed' | 'canceled';
export type Currency = 'KRW' | 'USD' | 'EUR';

export interface ApiInvoiceItem {
  id: number;
  description: string;
  detail?: string | null;
  quantity: number;
  unit_price: number;
  amount: number;
  sort_order: number;
}

export interface ApiInstallment {
  id: number;
  invoice_id: number;
  installment_no: number;
  label: string;
  percent: number;
  amount: number;
  due_date: string | null;
  status: InstallmentStatus;
  paid_at: string | null;
  paid_amount: number;
  payer_memo: string | null;
  notify_paid_at: string | null;
  notify_payer_name: string | null;
  tax_invoice_no: string | null;
  tax_invoice_at: string | null;
  cash_receipt_no: string | null;
  cash_receipt_at: string | null;
  milestone_ref: string | null;
  card_pay_url?: string | null;   // 외부 카드 결제 링크(회차)
}

export interface ApiSourcePost {
  id: number;
  category: string | null;
  title: string;
  status: 'draft' | 'published';
  share_token: string | null;
  project_id: number | null;
  shared_at: string | null;
  /** 서명 진행 — 서버 signProgressByEntities 한 벌(문서 목록과 같은 값). 서명 요청이 없으면 null */
  sign?: { total: number; signed: number; state: 'completed' | 'in_progress' | 'rejected' | 'expired' } | null;
  /** 고른 고객의 프로젝트 문서인가(출처 후보에서 먼저 나온다) */
  for_client?: boolean;
}

export interface ApiClient {
  id: number;
  display_name: string | null;
  company_name: string | null;
  biz_name: string | null;
  biz_tax_id: string | null;
  biz_ceo: string | null;
  biz_address: string | null;
  biz_address_en: string | null;
  biz_type: string | null;
  biz_item: string | null;
  is_business: boolean;
  country: string | null;
  tax_invoice_email: string | null;
  billing_contact_email: string | null;
  invite_email: string | null;
}

export interface InvoiceRecurring {
  source: 'client_subscription' | 'project';
  interval: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'semiannual' | 'yearly';
  active: boolean | null;
  status: string | null;
  next_billing_at: string | null;
  billing_day: number | null;
  plan_name: string | null;
}

export interface ApiInvoice {
  id: number;
  business_id: number;
  card_pay_url?: string | null;   // 외부 카드 결제 링크(단일 발행)
  payer_code?: string | null;     // 입금 코드 — 서버 receiptsDue.payerCodeOf 계산값(#274)
  recurring?: InvoiceRecurring | null;
  client_id: number | null;
  invoice_number: string;
  title: string;
  status: InvoiceStatus;
  installment_mode: InstallmentMode;
  currency: Currency;
  issued_at: string | null;
  due_date: string | null;
  /** 연체를 만든 기한(YYYY-MM-DD) — 연체 아니면 null. 분할은 회차 기한(서버 services/invoiceOverdue 한 곳) */
  overdue_due_date?: string | null;
  /** 다음에 낼 기한 — 미결제 회차/청구서 중 가장 이른 기한(없으면 null) */
  next_due_date?: string | null;
  sent_at: string | null;
  paid_at: string | null;
  total_amount: string | number;
  subtotal: string | number | null;
  vat_rate: string | number;
  /** 금액 기준 — inclusive 면 항목 단가·금액이 세금 포함가 (2026-10-24) */
  tax_mode?: 'exclusive' | 'inclusive';
  /** 상세 응답만 — 워크스페이스 세금 이름 */
  tax_label?: string | null;
  tax_amount: string | number;
  grand_total: string | number;
  paid_amount: string | number;
  notes: string | null;
  share_token: string | null;
  viewed_at: string | null;
  notify_paid_at: string | null;
  notify_payer_name: string | null;
  meta: {
    last_reminder_at?: string; reminder_count?: number;
    last_overdue_notify_stage?: string; last_overdue_notify_at?: string; overdue_notify_count?: number;
    overdue_notify_off?: boolean;
    /** 공휴일이라 늦게 나간 정기 청구서 — 원래 날짜 · 그래서 기한을 발행일로 올렸나 */
    holiday_deferred_from?: string; holiday_due_moved?: boolean;
    /** 입금 코드 번호 뒤 이름을 발행자가 직접 고친 값(빈 값 = 자동: 회사 이름 → 사람 이름) */
    payer_label?: string;
    last_resent_at?: string; resend_count?: number;
    /** 발송 진행 상태 — 서버가 백그라운드로 보내면서 갱신하고 socket 으로 밀어준다.
     *  값 목록은 services/invoiceDelivery.js 의 DELIVERY_STATUSES 와 **같아야 한다**. */
    email_delivery?: InvoiceDelivery;
    chat_delivery?: InvoiceDelivery;
  } | null;
  source_post_id: number | null;
  project_id: number | null;
  bank_snapshot: { bank_name?: string; account_number?: string; account_holder?: string } | null;
  recipient_email: string | null;
  recipient_business_name: string | null;
  recipient_business_number: string | null;
  tax_invoice_status: TaxInvoiceStatus;
  tax_invoice_external_id: string | null;
  tax_invoice_url: string | null;
  tax_invoice_issued_at: string | null;
  // 결제수단 · 증빙 (2026-06-13)
  payment_method?: 'bank_transfer' | 'card' | 'other';
  receipt_type?: 'none' | 'tax_invoice' | 'cash_receipt';
  // 서버가 증빙 큐(receiptsDue)와 **같은 술어**로 판정해 내려주는 파생 필드.
  //   프론트에서 receipt_type/tax_invoice_status 로 자체 판정하면 옛 데이터·정기청구처럼
  //   receipt_type 이 'none' 인 건에서 큐(대기중)와 상세(발행 대상 아님)가 갈라진다.
  receipt_kind?: 'tax' | 'cash' | null;
  /** 해외 회사·해외 고객이라 한국 증빙 대상이 아님(상세에만) — 서버 services/receiptCountry */
  receipt_country_block?: 'seller_foreign' | 'client_foreign' | null;
  /** 증빙 발행 알림이 갈 주소(서버 resolveReceiptNotifyEmailSync) — 발행번호 입력 창이 «받는 곳» 을 적는다 */
  receipt_notify_email?: string | null;
  // 분할 + 세금계산서의 발행 방식 — 서버 receiptsDue.receiptIssueModeOf 판정값(null = 선택 대상 아님).
  //   by: 'client' = 고객 희망 · 'issuer' = 발행자 확정 · null = 기본값. locked_reason 이 있으면 바꿀 수 없다.
  receipt_issue?: {
    mode: ReceiptIssueMode;
    by: 'client' | 'issuer' | null;
    at: string | null;
    locked_reason: 'installment_issued' | 'invoice_issued' | null;
  } | null;
  // 세금계산서 발행 시점 — 서버 receiptsDue.receiptTimingOf 판정값(null = 세금계산서 대상 아님).
  //   by: issuer 확정 · client 고객 희망 · client_default 고객 기본값(Q sale) · null 기본(결제 후).
  receipt_timing?: {
    mode: ReceiptTiming;
    by: 'issuer' | 'client' | 'client_default' | null;
    at: string | null;
    client_default: boolean;
    locked_reason: 'tax_issued' | 'not_open' | null;
  } | null;
  receipt_profile?: {
    biz_type?: 'business' | 'individual';
    biz_name?: string | null; biz_tax_id?: string | null; biz_ceo?: string | null;
    biz_category?: string | null; biz_item?: string | null; biz_address?: string | null; tax_email?: string | null;
    cr_purpose?: 'income_deduction' | 'expense_proof'; cr_identifier?: string | null;
    requested_by_name?: string | null;
  } | null;
  // 서버가 폴백까지 끝낸 증빙 정보 — receipt_profile(고객 직접 입력) 이 없으면 고객 등록 정보로 채워 내려온다.
  //   화면은 이것을 쓴다. receipt_profile 만 보면 계좌이체 정기 구독 고객은 영영 빈칸이다 (2026-09-01).
  receipt_profile_effective?: ApiInvoice['receipt_profile'];
  receipt_profile_source?: 'customer' | 'history' | 'client' | 'recipient' | null;
  /** 받는 쪽 표시값 — 서버 services/invoiceRecipient 한 벌(상세 GET 만). 등록 고객이면 지금 고객 값이 먼저. 발송·PDF 와 같은 값 */
  /** cc = 메일 참조(직원 응답에만 — 서버 invoiceRecipient.mailTargetsOf) */
  recipient?: { name: string | null; tax_id: string | null; ceo: string | null; address: string | null; email: string | null; cc?: string[] };
  receipt_requested_at?: string | null;
  cash_receipt_status?: 'none' | 'pending' | 'issued' | 'failed' | 'canceled';
  cash_receipt_no?: string | null;
  cash_receipt_issued_at?: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  // Includes
  Client?: ApiClient | null;
  client?: ApiClient | null;
  items?: ApiInvoiceItem[];
  installments?: ApiInstallment[];
  sourcePost?: ApiSourcePost | null;
  creator?: { id: number; name: string } | null;
}

export interface ApiConvFound {
  conversation: { id: number; title: string | null; project_id: number | null; last_message_at: string | null } | null;
  suggest_create: boolean;
  /** 'room_shared' = 이 고객의 방에 다른 고객이 있어 카드는 안 보낸다(메일은 나감) */
  reason?: string | null;
}

export interface CreateInvoicePayload {
  title: string;
  client_id?: number | null;
  source_post_id?: number | null;
  project_id?: number | null;
  currency?: Currency;
  vat_rate?: number;
  tax_mode?: 'exclusive' | 'inclusive';
  due_date?: string | null;
  recipient_email?: string | null;
  recipient_business_name?: string | null;
  recipient_business_number?: string | null;
  receipt_type?: 'none' | 'tax_invoice' | 'cash_receipt';
  notes?: string | null;
  installment_mode?: InstallmentMode;
  installments?: { label: string; percent: number; due_date?: string | null; milestone_ref?: string | null }[];
  items: { description: string; detail?: string | null; quantity: number; unit_price: number }[];
  /** 새로 만들 때만 — 첨부(파일·문서). 서버 services/invoiceAttachments */
  attachments?: Array<{ file_id: number; client_visible: boolean } | { post_id: number; client_visible: boolean }>;
}

export interface SendInvoicePayload {
  send_chat?: boolean;
  send_email?: boolean;
  message?: string;
  /** 확인 창에서 본 참조 — 서버 지금 값과 다르면 409 cc_changed (2026-12-03) */
  cc_confirmed?: string[];
}

/** 발송 진행 상태. 서버(services/invoiceDelivery.js)와 같은 값 목록이다.
 *  ★ 값을 늘리면 이 타입과 utils/invoiceDelivery.ts 라벨을 **같이** 고친다 —
 *    한쪽만 늘리면 화면이 조용히 기본값으로 떨어진다(CLAUDE.md 상태값 규약). */
export type DeliveryStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'skipped';
export interface InvoiceDelivery {
  status: DeliveryStatus;
  to?: string;
  reason?: string;
  conversation_id?: number;
  message_id?: number;
  title?: string;
  pdf_attached?: boolean;
  queued_at?: string;
  finished_at?: string;
}

/** 발송은 **응답 뒤 백그라운드**로 돈다 — 이 응답은 "보내기를 걸었다" 는 뜻이지 도달이 아니다.
 *  실제 결과는 invoice.meta.email_delivery / chat_delivery 가 말한다(socket 으로 갱신된다). */
export interface SendInvoiceResult {
  invoice: ApiInvoice;
  deliver: { queued: boolean; chat: boolean; email: boolean };
}

// ─── 헬퍼 ───
async function expectOk<T>(r: Response): Promise<T> {
  const json = await r.json();
  if (!r.ok || json?.success === false) {
    throw new Error(json?.message || `HTTP ${r.status}`);
  }
  return json.data as T;
}

// ─── API ───
export async function listInvoices(businessId: number, opts: { status?: InvoiceStatus } = {}): Promise<ApiInvoice[]> {
  const params = new URLSearchParams();
  if (opts.status) params.set('status', opts.status);
  const qs = params.toString() ? `?${params}` : '';
  const r = await apiFetch(`/api/invoices/${businessId}${qs}`);
  return expectOk<ApiInvoice[]>(r);
}

/** 매출 원장(수금 행 순액, 홈 통화) — 인사이트와 같은 서버 함수(services/stats.ledgerRevenueEvents). 2026-10-08 0-G */
export interface RevenueLedger {
  home_currency: string;
  events: Array<{ paid_at: string; amount: number }>;
  foreign: Record<string, number>;
}
export async function getRevenueLedger(businessId: number): Promise<RevenueLedger> {
  const r = await apiFetch(`/api/invoices/${businessId}/revenue-ledger?months=13`);
  return expectOk<RevenueLedger>(r);
}

export async function getInvoice(businessId: number, invoiceId: number): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}`);
  return expectOk<ApiInvoice>(r);
}

/**
 * 청구서 복사 — 계약은 문서·업무와 **같다**: 내용은 가져오고 이력은 두고 온다.
 * 번호는 새로 채번되고, 발행·결제·증빙·공유 토큰은 따라가지 않는다. 복사본은 항상 `draft`.
 */
export async function duplicateInvoice(businessId: number, invoiceId: number): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/duplicate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  return expectOk<ApiInvoice>(r);
}

export async function createInvoice(businessId: number, payload: CreateInvoicePayload): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return expectOk<ApiInvoice>(r);
}

// 임시저장(draft) 청구서 재편집 — draft 상태만 가능 (PUT). 항목·분할·세금계산서 의향 전체 교체.
export async function updateInvoice(businessId: number, invoiceId: number, payload: CreateInvoicePayload): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return expectOk<ApiInvoice>(r);
}

// draft / canceled 상태만 삭제 가능 (백엔드 정책)
export async function deleteInvoice(businessId: number, invoiceId: number): Promise<void> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}`, { method: 'DELETE' });
  await expectOk(r);
}

export async function sendInvoice(businessId: number, invoiceId: number, opts: SendInvoicePayload = {}): Promise<SendInvoiceResult> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(opts),
  });
  return expectOk<SendInvoiceResult>(r);
}

// 외부 카드 결제 링크 걸기·떼기(빈 값) — 단일=청구서, 분할=회차(installmentId). owner 전용.
export async function setCardPayLink(
  businessId: number, invoiceId: number, url: string, installmentId: number | null = null,
): Promise<{ card_pay_url: string | null; installment_id: number | null }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/card-pay-link`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, installment_id: installmentId }),
  });
  return expectOk(r);
}

// 입금 코드(0009퍼플히어)의 번호 뒤 이름만 이 청구서에서 바꾼다. 빈 값 = 자동.
export async function setPayerLabel(
  businessId: number, invoiceId: number, label: string,
): Promise<{ payer_label: string | null; payer_code: string }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/payer-label`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  });
  return expectOk(r);
}

export async function markInstallmentPaid(
  businessId: number, invoiceId: number, installmentId: number,
  payload: { paid_at?: string; paid_amount?: number; payer_memo?: string } = {}
): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/installments/${installmentId}/mark-paid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return expectOk<ApiInvoice>(r);
}

export async function unmarkInstallmentPaid(
  businessId: number, invoiceId: number, installmentId: number
): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/installments/${installmentId}/unmark-paid`, {
    method: 'POST',
  });
  return expectOk<ApiInvoice>(r);
}

// #187/Q Bill — 단일 invoice 결제 취소 (실수로 결제 확인한 것 되돌림). paid → sent + payment 회수.
export async function unmarkInvoicePaid(businessId: number, invoiceId: number): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/unmark-paid`, { method: 'POST' });
  return expectOk<ApiInvoice>(r);
}

export async function markInstallmentTaxInvoice(
  businessId: number, invoiceId: number, installmentId: number,
  // #217 — 여태 `issued_at` 으로 보냈는데 백엔드 회차 tax 라우트는 `tax_invoice_at` 만 읽는다.
  //   그래서 **사용자가 고른 발행일이 조용히 버려지고 오늘 날짜로 저장**됐다 (다른 3경로는 원래 맞았다).
  payload: { tax_invoice_no: string; tax_invoice_at?: string; file_id?: number; notify_customer?: boolean }
): Promise<ApiInstallment> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/installments/${installmentId}/mark-tax-invoice`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return expectOk<ApiInstallment>(r);
}

// 회차별 현금영수증 발행 마킹 (분할 결제 — 회차마다 입금 시점 발급)
export async function markInstallmentCashReceipt(
  businessId: number, invoiceId: number, installmentId: number,
  payload: { cash_receipt_no: string; cash_receipt_at?: string; file_id?: number; notify_customer?: boolean }
): Promise<ApiInstallment> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/installments/${installmentId}/mark-cash-receipt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return expectOk<ApiInstallment>(r);
}

// 보낸 청구서 날짜 고치기 — 발행일·결제 기한·회차 기한(보낸 키만 바뀐다). 대표만 · 고객에게 메일 안 감.
//   서버 routes/invoice_dates.js · 설계 docs/INVOICE_DATE_EDIT_DESIGN.md
export interface InvoiceDatesPatch {
  issued_at?: string;
  due_date?: string | null;
  installments?: { id: number; due_date: string | null }[];
}
export async function setInvoiceDates(
  businessId: number, invoiceId: number, patch: InvoiceDatesPatch,
): Promise<{ changed: boolean; status: InvoiceStatus }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/dates`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
  });
  return expectOk(r);
}

export type ReceiptIssueMode = 'per_installment' | 'once';
export type ReceiptTiming = 'after_payment' | 'before_payment';
// 세금계산서 발행 시점 확정(발행자, 대표 전용) — 결제 전 발행이면 미결제여도 «발행 필요» 목록에 오른다.
export async function setReceiptTiming(businessId: number, invoiceId: number, mode: ReceiptTiming): Promise<unknown> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/receipt-timing`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }),
  });
  return expectOk(r);
}
// 분할 청구서 세금계산서 발행 방식 확정(발행자) — 고객 희망보다 우선하고, 확정하면 고객 화면에서 바꿀 수 없다.
export async function setReceiptIssueMode(
  businessId: number, invoiceId: number, mode: ReceiptIssueMode,
): Promise<{ mode: ReceiptIssueMode; by: 'issuer'; at: string; locked_reason: string | null }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/receipt-issue-mode`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }),
  });
  return expectOk(r);
}

// 단건 청구서 증빙 발행 마킹 (분할 아님) — 세금계산서 / 현금영수증
export async function markInvoiceTaxInvoice(
  businessId: number, invoiceId: number,
  payload: { tax_invoice_no: string; tax_invoice_at?: string; file_id?: number; notify_customer?: boolean }
): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/mark-tax-invoice`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  return expectOk<ApiInvoice>(r);
}

export async function markInvoiceCashReceipt(
  businessId: number, invoiceId: number,
  payload: { cash_receipt_no: string; cash_receipt_at?: string; file_id?: number; notify_customer?: boolean }
): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/mark-cash-receipt`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  return expectOk<ApiInvoice>(r);
}

// 증빙 발행 의무 큐 — 백엔드 단일 진실 원천 (services/receiptsDue)
export interface ReceiptDueRow {
  invoice_id: number;
  business_id: number;
  project_id: number | null;
  invoice_number: string;
  currency: Currency;
  kind: 'tax' | 'cash';
  recipient_name: string | null;
  tax_id: string | null;
  receipt_requested_at: string | null;
  installment_id: number | null;
  installment_no: number | null;
  installment_label: string | null;
  issue_mode?: 'once';   // 분할 청구서를 «완납 뒤 한 번에» 총액 1장으로 발행하는 행
  amount: number;
  /** 증빙에 적을 공급가·세액 — 분할이면 회차 몫(마지막 회차가 차이 흡수, 서버 receiptsDue) */
  supply?: number; vat?: number;
  paid_at: string | null;
  status: 'pending' | 'issued';
  issued_no: string | null;
  issued_at: string | null;
  due_at: string | null;
  /** pre_payment = 결제 전 발행(선발행) 권장일 — 법정 기한이 아니다 */
  due_kind: 'legal' | 'recommended' | 'pre_payment';
  /** 결제 전 발행 행이면 'before_payment' */
  stage?: 'before_payment' | null;
  /** 세금계산서 발행 시점과 누가 정했나 (receiptsDue.receiptTimingOf) */
  timing?: 'after_payment' | 'before_payment';
  timing_by?: 'issuer' | 'client' | 'client_default' | null;
  /** 청구서(회차) 지급기한 YYYY-MM-DD */
  pay_due_date?: string | null;
  /** 발행했는데 아직 입금 전인 일수 — 입금됐으면 null */
  unpaid_days_after_issue?: number | null;
  sent_at?: string | null;
  /** #217 — 발행 마킹 시 고객에게 통지될 주소. null 이면 등록된 수신 주소가 없어 발송 불가.
   *  발송 함수와 같은 서버 헬퍼(services/receiptNotify)로 계산된 값이라 화면과 실제가 갈라지지 않는다. */
  receipt_notify_email?: string | null;
  urgency: 'overdue' | 'soon' | 'normal' | 'done' | 'correction_pending';
  // 정정(수정세금계산서/취소) 유효상태 — RECEIPT_CORRECTION_DESIGN
  effective?: 'pending' | 'issued' | 'corrected' | 'amended' | 'canceled' | 'correction_pending';
  correction?: { reason: CorrectionReason; corrected_no: string; written_at: string | null; amount_delta: number | null } | null;
}

export type CorrectionReason = 'clerical' | 'amount_change' | 'return' | 'cancel' | 'duplicate' | 'other';

export interface CorrectionPayload {
  kind: 'tax' | 'cash';
  reason: CorrectionReason;
  corrected_no: string;
  written_at?: string;
  amount_delta?: number | null;
  customer_note?: string;
  /** #217 — 고객 정정 통지 발송 여부. 미전달 = 발송(기존 동작). false 만 끈다. */
  notify_customer?: boolean;
}

export async function listReceiptsDue(businessId: number): Promise<ReceiptDueRow[]> {
  const r = await apiFetch(`/api/invoices/${businessId}/receipts-due`);
  return expectOk<ReceiptDueRow[]>(r);
}

export interface ApiReceiptCorrection {
  id: number;
  invoice_id: number;
  installment_id: number | null;
  kind: 'tax' | 'cash';
  reason: CorrectionReason;
  original_no: string | null;
  corrected_no: string;
  written_at: string | null;
  amount_delta: string | number | null;
  currency: Currency;
  customer_note: string | null;
  created_at: string;
}

export async function listInvoiceCorrections(businessId: number, invoiceId: number): Promise<ApiReceiptCorrection[]> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/corrections`);
  return expectOk<ApiReceiptCorrection[]>(r);
}

// 청구서 상태 변경 이력 (기본 히스토리)
export interface ApiInvoiceStatusEvent {
  id: number;
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
  changed_by_name: string | null;
}
export async function getInvoiceStatusHistory(businessId: number, invoiceId: number): Promise<ApiInvoiceStatusEvent[]> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/status-history`);
  return expectOk<ApiInvoiceStatusEvent[]>(r);
}

// Q Bill 이벤트 타임라인 — 생애주기(생성→발행→고객열람→(부분)결제→증빙→정정/취소)
export type BillEventType =
  | 'created' | 'sent' | 'viewed' | 'accepted' | 'rejected' | 'converted'
  | 'paid_partial' | 'paid_full' | 'overdue' | 'canceled' | 'refunded'
  | 'tax_issued' | 'tax_failed' | 'commented' | 'delivered';
export interface ApiBillEvent {
  id: number;
  event_type: BillEventType;
  actor: { id: number; name: string | null } | null;   // null = 고객·시스템 행위
  detail: Record<string, unknown> | null;
  created_at: string;
}
export async function getInvoiceTimeline(businessId: number, invoiceId: number): Promise<ApiBillEvent[]> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/timeline`);
  return expectOk<ApiBillEvent[]>(r);
}

// 증빙 수정·취소 마킹 (수정세금계산서 발행 / 현금영수증 취소)
export async function markReceiptCorrection(
  businessId: number, invoiceId: number, installmentId: number | null, payload: CorrectionPayload,
): Promise<void> {
  const path = installmentId
    ? `/api/invoices/${businessId}/${invoiceId}/installments/${installmentId}/corrections`
    : `/api/invoices/${businessId}/${invoiceId}/corrections`;
  const r = await apiFetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  await expectOk(r);
}

// 청구서 PDF 다운로드 (멤버) — 인증 blob fetch. authenticateToken 은 Authorization 헤더만 받아
//   window.open 으로는 401 (헤더 미전달). 그래서 blob 방식 필수.
export async function downloadInvoicePdf(businessId: number, invoiceId: number, filename: string): Promise<void> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/pdf`);
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { const j = await r.json(); msg = j.message || msg; } catch { /* binary */ }
    throw new Error(msg);
  }
  const blob = await r.blob();
  await downloadBlob(blob, `${filename || 'invoice'}.pdf`);
}

export async function cancelInstallment(
  businessId: number, invoiceId: number, installmentId: number
): Promise<{ canceled: true }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/installments/${installmentId}`, {
    method: 'DELETE',
  });
  return expectOk<{ canceled: true }>(r);
}

export async function updateInvoiceStatus(
  businessId: number, invoiceId: number, status: InvoiceStatus
): Promise<ApiInvoice> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return expectOk<ApiInvoice>(r);
}

export interface SendReminderResult {
  sent: true;
  last_reminder_at: string;
  reminder_count: number;
}

export async function sendInvoiceReminder(
  businessId: number, invoiceId: number, message?: string, ccConfirmed?: string[]
): Promise<SendReminderResult> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/send-reminder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(message ? { message } : {}), ...(ccConfirmed ? { cc_confirmed: ccConfirmed } : {}) }),
  });
  return expectOk<SendReminderResult>(r);
}

/** 연체 알림(담당자에게 "독촉 보낼까요?") 끄기/켜기. 고객 발송과 무관 — 내부 알림만. */
export async function setInvoiceOverdueNotify(
  businessId: number, invoiceId: number, enabled: boolean
): Promise<{ enabled: boolean }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/overdue-notify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  return expectOk<{ enabled: boolean }>(r);
}

/** 고객 발송 전, 발행자 본인 이메일로 청구서 PDF 미리보기 발송 (draft 유지).
 *  ★ queued 는 "보내기를 걸었다" 는 뜻이다 — 도달 여부가 아니다. */
export async function sendInvoicePreview(
  businessId: number, invoiceId: number
): Promise<{ queued: boolean; to: string }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/send-preview`, { method: 'POST' });
  return expectOk<{ queued: boolean; to: string }>(r);
}

/** 재발송 — 이미 보낸 청구서를 원본 그대로(PDF 포함, 독촉 톤 없음) 고객에게 다시. 상태 무변경. */
export async function resendInvoice(
  businessId: number, invoiceId: number, message?: string, ccConfirmed?: string[]
): Promise<{ queued: boolean; to: string; cc?: string[]; resend_count: number }> {
  const r = await apiFetch(`/api/invoices/${businessId}/${invoiceId}/resend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(message ? { message } : {}), ...(ccConfirmed ? { cc_confirmed: ccConfirmed } : {}) }),
  });
  return expectOk<{ queued: boolean; to: string; cc?: string[]; resend_count: number }>(r);
}

// ─── 메일 참조(CC) — 2026-12-03 · 서버 routes/invoice_cc.js ───
//   등록 고객이면 고객 칸(그 고객의 모든 청구서 메일·자동 정기청구 포함), 외부 수신이면 그 청구서.
export interface InvoiceCcView {
  to: string | null;
  cc: string[];
  scope: 'client' | 'invoice';
  max: number;
  suggestions?: { email: string; name: string | null }[];
  can_edit?: boolean;
}
export async function getInvoiceCc(businessId: number, invoiceId: number): Promise<InvoiceCcView> {
  return expectOk<InvoiceCcView>(await apiFetch(`/api/invoices/${businessId}/${invoiceId}/cc`));
}
export async function saveInvoiceCc(businessId: number, invoiceId: number, cc: string[]): Promise<InvoiceCcView> {
  return expectOk<InvoiceCcView>(await apiFetch(`/api/invoices/${businessId}/${invoiceId}/cc`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cc_emails: cc }),
  }));
}
export async function getClientInvoiceCc(businessId: number, clientId: number): Promise<InvoiceCcView> {
  return expectOk<InvoiceCcView>(await apiFetch(`/api/invoices/${businessId}/clients/${clientId}/cc`));
}
export async function saveClientInvoiceCc(businessId: number, clientId: number, cc: string[]): Promise<InvoiceCcView> {
  return expectOk<InvoiceCcView>(await apiFetch(`/api/invoices/${businessId}/clients/${clientId}/cc`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cc_emails: cc }),
  }));
}

export async function listSourceCandidates(
  businessId: number, opts: { category?: string; client_id?: number } = {}
): Promise<ApiSourcePost[]> {
  const params = new URLSearchParams();
  if (opts.category) params.set('category', opts.category);
  if (opts.client_id) params.set('client_id', String(opts.client_id));
  const qs = params.toString() ? `?${params}` : '';
  const r = await apiFetch(`/api/invoices/${businessId}/source-candidates${qs}`);
  return expectOk<ApiSourcePost[]>(r);
}

// 청구서 [AI 작성] — 폼에 채울 값만 돌려준다(저장 안 함). 설계 docs/INVOICE_AI_DRAFT_DESIGN.md §7
export interface InvoiceAiWarning { code: string; count?: number; post_id?: number; title?: string; name?: string }
export interface InvoiceAiDraft {
  client: {
    match_id: number | null; match_name: string | null; by: 'fixed' | 'bizno' | 'email' | 'name' | null;
    candidates: { id: number; name: string; status: string }[];
    guess: { name: string | null; company: string | null; email: string | null; biz_tax_id: string | null } | null;
  };
  title: string | null; currency: Currency | null; tax_mode: 'inclusive' | 'exclusive' | null; tax_inclusive_hint: boolean; tax_exempt_hint: boolean;
  items: { description: string; detail: string | null; quantity: number; unit_price: number | null; vat_basis: 'included' | 'excluded' | null }[];
  notes: string | null; due_days: number | null; source_post_id: number | null;
  terms: { post_id: number; title: string | null; invoice_id: number | null; invoice_number: string | null; state: 'invoiced' | 'pending' | 'error' | 'removed' }[];
  skipped: { kind: 'post' | 'file' | 'interactions'; id?: number; name?: string; reason: 'unavailable' | 'payroll' | 'unsupported' | 'no_permission' | 'other_material' }[];
  warnings: InvoiceAiWarning[];
  used_ai: boolean;
}
/** 실패도 몸통을 돌려준다 — 422 no_readable_material 에도 «청구 조건 문서»·«못 읽은 자료» 를 화면이 말해야 한다 */
export async function aiDraftInvoice(businessId: number, body: {
  text?: string; client_hint?: string; client_id?: number | null; post_ids?: number[]; file_ids?: number[]; currency?: Currency; vat_rate?: number;
}): Promise<{ ok: boolean; status: number; message: string | null; data: InvoiceAiDraft | null }> {
  const r = await apiFetch(`/api/invoices/${businessId}/ai-draft`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  let j: { success?: boolean; message?: string; data?: InvoiceAiDraft } = {};
  try { j = await r.json(); } catch { /* 빈 몸통 */ }
  return { ok: r.ok && !!j.success, status: r.status, message: j.message || null, data: j.data || null };
}

// 청구서 발행용 클라이언트 목록 (사업자 정보 포함)
export interface ApiClientLite {
  id: number;
  user_id: number | null;   // 초대 수락 전(invited)에는 null — 프로젝트 contact_user_id 매칭용
  // 'prospect' = Q sale 문의 고객(게스트로 정보만 저장). 공개 결제 링크로 청구할 수 있어 목록에 들어온다 —
  //   정식 고객과 구별되게 라벨이 붙는다(상태값 규약: 새 값이 기본값으로 조용히 떨어지면 그게 버그다).
  //   'managed' = 직접 관리 고객(계정 없이 정보만 관리하는 정식 고객) — 정식 고객이라 태그 없이 고른다.
  status?: 'invited' | 'active' | 'archived' | 'prospect' | 'managed';
  /** 관계(문의·추가한 고객·초대 중·참여 중) — 서버 services/clientAccess 값. 표시는 utils/clientLabel */
  access_kind?: string;
  display_name: string | null;
  company_name: string | null;
  biz_name: string | null;
  biz_tax_id: string | null;
  biz_ceo: string | null;
  biz_address: string | null;
  biz_address_en: string | null;
  is_business: boolean;
  country: string | null;
  tax_invoice_email: string | null;
  billing_contact_email: string | null;
  invite_email: string | null;
  /** 이 고객이 연결된 프로젝트 — 발행 창 고객 목록(client-options)만 싣는다. 판정은 서버 clientAccess.projectsByClient(Q sale 과 같은 술어) */
  projects?: { id: number; name: string; status: string | null }[];
}

/** 청구서 발행 창의 고객 목록 — Q bill 쓰기 권한으로 연다(Q sale 권한 없는 청구 담당자도 고를 수 있게) + 연결 프로젝트 */
export async function listClientOptionsForInvoice(businessId: number): Promise<ApiClientLite[]> {
  const r = await apiFetch(`/api/invoices/${businessId}/client-options`);
  return expectOk<ApiClientLite[]>(r);
}

export async function listClientsForBilling(businessId: number): Promise<ApiClientLite[]> {
  const r = await staffFetch(businessId, `/api/clients/${businessId}`);
  const json = await r.json();
  if (!r.ok || json?.success === false) throw new Error(json?.message || `HTTP ${r.status}`);
  return (json.data as ApiClientLite[]) || [];
}

// 워크스페이스 (발신자) 정보
export interface ApiBusinessInfo {
  id: number;
  name: string | null;
  legal_name: string | null;
  /** 사업자등록을 한 나라 — 한국이 아니면 세금계산서·현금영수증 화면을 닫는다 */
  tax_country?: string | null;
  tax_id: string | null;
  representative: string | null;
  address: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_name: string | null;
  // 해외 송금용 (외화 청구서 공개 결제 페이지 노출)
  swift_code: string | null;
  bank_name_en: string | null;
  bank_account_name_en: string | null;
  default_due_days: number | null;
  default_vat_rate: string | number | null;
  // 세금 설정 (2026-10-24) — 끄면 새로 만드는 것의 기본 세율 0 · 이름은 금액 옆 표기 · 기본 기준
  tax_enabled?: boolean | number | null;
  tax_label?: string | null;
  default_tax_mode?: 'exclusive' | 'inclusive' | null;
  default_currency: string | null;
  /** 청구서 기본값이 추정값(사람이 정한 적 없고 해외 판정) — 새 청구서 창 안내 (services/invoiceDefaults) */
  invoice_defaults_guessed?: boolean;
  // 정기 청구 기본값 + 연체 정책
  auto_invoice_default_mode?: 'auto' | 'draft_review' | null;
  auto_invoice_default_billing_day?: number | null;
  overdue_grace_days?: number | null;
  // Stripe (카드결제) — publishable 평문, secret/webhook 은 설정여부 boolean 만(write-only)
  stripe_publishable_key?: string | null;
  stripe_secret_set?: boolean;
  stripe_webhook_secret_set?: boolean;
  card_payees?: CardPayees | null;
}

// 카드 결제 «대금 받는 곳» — 수단별(Stripe / 외부 결제 링크). 서버 정규화 services/cardPayLink.
export interface CardPayee { name: string | null; reg_no: string | null }
export interface CardPayees { stripe: CardPayee | null; link: CardPayee | null }

export async function getBusinessInfo(businessId: number): Promise<ApiBusinessInfo> {
  const r = await apiFetch(`/api/businesses/${businessId}`);
  const json = await r.json();
  if (!r.ok || json?.success === false) throw new Error(json?.message || `HTTP ${r.status}`);
  return json.data as ApiBusinessInfo;
}

export interface BillingPatch {
  bank_name?: string | null;
  bank_account_number?: string | null;
  bank_account_name?: string | null;
  swift_code?: string | null;
  bank_name_en?: string | null;
  bank_account_name_en?: string | null;
  default_due_days?: number;
  default_vat_rate?: number;
  tax_enabled?: boolean;
  tax_label?: string | null;
  default_tax_mode?: 'exclusive' | 'inclusive';
  default_currency?: string;
  auto_invoice_default_mode?: 'auto' | 'draft_review';
  auto_invoice_default_billing_day?: number;
  overdue_grace_days?: number;
  // Stripe write-only — 값 있으면 저장, 빈문자열=해제, 미전송=보존
  stripe_publishable_key?: string | null;
  stripe_secret?: string;
  stripe_webhook_secret?: string;
  card_payees?: Partial<CardPayees>;
}

export async function updateBusinessBilling(businessId: number, patch: BillingPatch): Promise<ApiBusinessInfo> {
  const r = await apiFetch(`/api/businesses/${businessId}/billing`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const json = await r.json();
  if (!r.ok || json?.success === false) throw new Error(json?.message || `HTTP ${r.status}`);
  return json.data as ApiBusinessInfo;
}

export async function findConversationForClient(
  businessId: number, clientId: number, projectId?: number | null
): Promise<ApiConvFound> {
  const params = new URLSearchParams();
  params.set('client_id', String(clientId));
  if (projectId) params.set('project_id', String(projectId));
  const r = await apiFetch(`/api/invoices/${businessId}/find-conversation?${params}`);
  return expectOk<ApiConvFound>(r);
}

// 색상 헬퍼 (COLOR_GUIDE 토큰)
export function invoiceStatusColor(status: InvoiceStatus): { bg: string; fg: string; dot: string } {
  switch (status) {
    case 'draft':           return { bg: '#F1F5F9', fg: '#475569', dot: '#94A3B8' };
    case 'sent':            return { bg: '#E0F2FE', fg: '#0369A1', dot: '#0EA5E9' };
    case 'partially_paid':  return { bg: '#FEF3C7', fg: '#92400E', dot: '#F59E0B' };
    case 'paid':            return { bg: '#DCFCE7', fg: '#166534', dot: '#22C55E' };
    case 'overdue':         return { bg: '#FEE2E2', fg: '#991B1B', dot: '#DC2626' };
    case 'canceled':        return { bg: '#F1F5F9', fg: '#94A3B8', dot: '#94A3B8' };
    default:                return { bg: '#F1F5F9', fg: '#64748B', dot: '#94A3B8' };
  }
}

export function installmentStatusColor(status: InstallmentStatus): { bg: string; fg: string; dot: string } {
  switch (status) {
    case 'pending': return { bg: '#F1F5F9', fg: '#64748B', dot: '#CBD5E1' };
    case 'sent':    return { bg: '#E0F2FE', fg: '#0369A1', dot: '#0EA5E9' };
    case 'paid':    return { bg: '#DCFCE7', fg: '#166534', dot: '#22C55E' };
    case 'overdue': return { bg: '#FEE2E2', fg: '#991B1B', dot: '#DC2626' };
    case 'canceled':return { bg: '#F1F5F9', fg: '#94A3B8', dot: '#94A3B8' };
    default:        return { bg: '#F1F5F9', fg: '#64748B', dot: '#94A3B8' };
  }
}

export function countByStatus(list: ApiInvoice[]): Record<InvoiceStatus | 'all', number> {
  const acc: Record<string, number> = { all: list.length };
  for (const i of list) acc[i.status] = (acc[i.status] || 0) + 1;
  return acc as Record<InvoiceStatus | 'all', number>;
}

// 헬퍼: 통화별 반올림 — 서버 services/money.js 와 **같은 표**(KRW·JPY 등 0자리, 그 외 2자리, FIX_0AB B-①).
//   화면 미리보기(소계·VAT·회차)가 서버 저장값과 갈라지지 않게 한다.
const ZERO_DECIMAL_CURRENCIES = new Set(['KRW', 'JPY', 'VND', 'CLP', 'KMF', 'XOF', 'XAF', 'BIF', 'DJF', 'GNF', 'PYG', 'RWF', 'UGX', 'VUV', 'XPF']);
export function currencyDecimals(currency: string | null | undefined): number {
  return ZERO_DECIMAL_CURRENCIES.has(String(currency || 'KRW').toUpperCase()) ? 0 : 2;
}
export function roundMoney(n: number | string | null | undefined, currency: string | null | undefined): number {
  const f = 10 ** currencyDecimals(currency);
  return Math.round((Number(n) || 0) * f) / f;
}

// 헬퍼: 금액 포맷
export function formatMoney(amount: number | string | null | undefined, currency: Currency = 'KRW'): string {
  const n = typeof amount === 'string' ? parseFloat(amount) : (amount || 0);
  // 영어 화면은 «₩39,000» (2026-12-08 외국인 사용성 — 영어 화면에 «39,000원» 이 나왔다). 한국어는 종전 그대로.
  if (currency === 'KRW') return (i18next.language || '').startsWith('en') ? `₩${n.toLocaleString('en-US')}` : `${n.toLocaleString('ko-KR')}원`;
  if (currency === 'USD') return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (currency === 'EUR') return `€${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const d = currencyDecimals(currency);
  return `${currency} ${n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}

/** 한국이 아닌 나라인가 — 비어 있으면 한국 기준(서버 services/receiptCountry.outsideKr 과 같은 식) */
export function isForeignCountry(c: string | null | undefined): boolean {
  const s = String(c || '').trim().toUpperCase();
  return !!s && s !== 'KR';
}

/** 증빙 탭·홈택스 묶음을 보일까 (GET /receipt-scope) */
export interface ReceiptScope { applicable: boolean; visible: boolean; ask_country: boolean }
export async function getReceiptScope(businessId: number): Promise<ReceiptScope> {
  return expectOk<ReceiptScope>(await apiFetch(`/api/invoices/${businessId}/receipt-scope`));
}

// 헬퍼: invoice 누락 사업자 정보 검사
export function missingClientBizFields(client: ApiClient | null | undefined): string[] {
  if (!client || !client.is_business || isForeignCountry(client.country)) return [];   // 해외 고객은 세금계산서 칸이 필요 없다
  const m: string[] = [];
  if (!client.biz_name) m.push('biz_name');
  if (!client.biz_tax_id) m.push('biz_tax_id');
  if (!client.biz_ceo) m.push('biz_ceo');
  if (!client.biz_address && !client.biz_address_en) m.push('biz_address');
  return m;
}
