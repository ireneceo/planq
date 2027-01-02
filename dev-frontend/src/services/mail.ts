// services/mail.ts — Q mail M1 frontend API 래퍼
import { apiFetch } from '../contexts/AuthContext';

export interface EmailAccountRow {
  id: number;
  business_id: number;
  email: string;
  display_name: string | null;
  imap_host: string;
  imap_port: number;
  imap_username: string;
  imap_tls: boolean;
  imap_folder: string;
  imap_last_uid: number;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_username: string | null;
  smtp_tls: boolean | null;
  is_active: boolean;
  is_default: boolean;
  // #207 — 이 계정 메일 중 무엇을 알림으로 받을지 (all=전체 / recommended=확인권장+답변필요 / reply_only=답변필요만)
  notify_scope: 'all' | 'recommended' | 'reply_only';
  // #235 — 업무 자동추출 범위 (계정 속성). 'off' 가 기본.
  auto_extract_scope?: 'off' | 'reply_needed' | 'recommended';
  /** 연결 길 — relay = 한국 중계(해외 IP 를 막는 메일 서버). 서버 services/mailRoute 가 정한다 */
  connect_route?: 'direct' | 'relay' | null;
  // 서명 — 계정마다 등록 (발송 시 백엔드가 본문 끝에 붙인다)
  signature_html: string | null;
  /** 영문 서명 — 비우면 signature_html 을 쓴다 (2026-09-18) */
  signature_html_en: string | null;
  signature_enabled: boolean;
  owner_user_id: number | null;
  // 회사 공용 메일함 책임자(NULL = 지정 안 함) — 이름은 화면이 멤버 목록으로 매핑
  responsible_user_id?: number | null;
  /** 공용 메일함 «볼 수 있는 사람» — 'all' 모든 멤버 · 'list' 고른 사람만 (개인 메일함은 null) */
  viewer_mode?: 'all' | 'list' | null;
  /** 내가 이 메일함 메일을 볼 수 있나 — 대표·관리자는 명단 밖이어도 관리하려고 목록에 남는다(false) */
  can_view?: boolean;
  /** 이 사람이 이 메일함에서 할 수 있는 것 — 서버(routes/email_accounts.accountCan)가 정본. 화면은 이것만 읽고 조작부를 그린다 */
  can?: Partial<Record<'edit' | 'credentials' | 'test' | 'sync' | 'deactivate' | 'signature' | 'aliases' | 'folders'
    | 'notify_default' | 'auto_extract' | 'auto_ack' | 'auto_ack_off' | 'display_name' | 'viewers' | 'responsible' | 'set_default' | 'change_scope', boolean>>;
  is_personal: boolean;
  scope: 'team' | 'personal';
  last_sync_at: string | null;
  last_sync_error: string | null;
  fail_count: number;
  auth_type: 'password' | 'google_oauth' | 'microsoft_oauth';
  // 서버 단일 원천(services/emailAccountHealth) 판정. 프론트에서 오류 문자열을 다시 파싱하지 말 것 —
  //   규칙이 두 벌이 되면 서버는 아는데 화면은 모르는 상태가 생긴다(help@ 5일 방치의 원인).
  needs_reconnect: boolean;
  reauth_kind: 'oauth' | 'password' | null;
  has_imap_password: boolean;
  has_smtp_password: boolean;
  created_at: string;
  updated_at: string;
  /** 업체 보낸편지함·스팸함 가져오기 상태 (docs/MAIL_SENT_SPAM_SYNC_DESIGN.md) — 목록·수정 응답에 실린다 */
  extra_folders?: MailExtraFolders;
  /** 받은 메일 «접수 확인» 자동 회신 — 관리 권한이 없으면 { enabled } 만 온다(docs/MAIL_AUTOACK_DESIGN.md §7.1) */
  auto_ack?: MailAutoAckSettings;
}

export interface MailAutoAckSettings {
  enabled: boolean;
  body_ko?: string;
  body_en?: string;
  default_body_ko?: string;
  default_body_en?: string;
  tail_ko?: string;
  tail_en?: string;
  body_max?: number;
  enabled_by?: number | null;
  enabled_at?: string | null;
  /** cap_hour | cap_day | send_fail — 모르는 값은 그대로 보인다 */
  off_reason?: string | null;
  off_at?: string | null;
  sent_24h?: number;
  sending_disabled?: boolean;
}

/** 스레드 상세 — 이 스레드에서 나간 자동 접수 확인(장부 mail_auto_acks · 스레드 메시지가 아니다) */
export interface MailAutoAckRecord {
  id: number;
  inbound_message_id: number;
  to_email: string;
  subject: string | null;
  body_text: string | null;
  /** sent | suppressed | failed | claimed — 모르는 값은 그대로 보인다 */
  status: string;
  created_at: string;
  sent_at: string | null;
}

export interface EmailAccountInput {
  email: string;
  display_name?: string | null;
  imap_host: string;
  imap_port?: number;
  imap_username: string;
  imap_password?: string;       // 변경 시만 (PUT). POST 는 필수.
  imap_tls?: boolean;
  imap_folder?: string;
  smtp_host?: string | null;
  smtp_port?: number | null;
  smtp_username?: string | null;
  smtp_password?: string;
  smtp_tls?: boolean;
  is_active?: boolean;
  scope?: 'team' | 'personal';   // POST 시 계정 범위 (회사 공용/개인). 편집 시 무시.
  notify_scope?: 'all' | 'recommended' | 'reply_only';
}

export type MailExtraFolderRole = 'sent' | 'spam';
export interface MailExtraFolderState {
  enabled: boolean;
  folder: string | null;
  found: boolean;
  discovered: boolean;
  last_synced_at: string | null;
  has_error: boolean;
  platform_sender?: boolean;   // 플랫폼 발송에도 쓰는 메일함 — 보낸편지함에서 직접 쓴 메일만 가져온다
}
export interface MailExtraFolders {
  global_off: boolean;
  sent: MailExtraFolderState;
  spam: MailExtraFolderState;
}

export async function setMailExtraFolder(businessId: number, accountId: number, role: MailExtraFolderRole, enabled: boolean): Promise<MailExtraFolders> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${accountId}/folders/${role}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
  return handle<MailExtraFolders>(r);
}

async function handle<T>(r: Response): Promise<T> {
  const j = await r.json();
  if (!r.ok || !j.success) throw new Error(j.message || `HTTP ${r.status}`);
  return j.data as T;
}

export async function listEmailAccounts(businessId: number): Promise<EmailAccountRow[]> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts`);
  return handle<EmailAccountRow[]>(r);
}

export async function createEmailAccount(businessId: number, input: EmailAccountInput): Promise<EmailAccountRow> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handle<EmailAccountRow>(r);
}

export async function updateEmailAccount(
  businessId: number, id: number, patch: Partial<EmailAccountInput>
): Promise<EmailAccountRow> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return handle<EmailAccountRow>(r);
}

export async function testEmailAccount(businessId: number, id: number): Promise<{ ok: boolean; error: string | null; error_code?: string | null; imap_ok?: boolean; smtp_ok?: boolean | null; smtp_error?: string | null }> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${id}/test`, { method: 'POST' });
  return handle(r);
}

// 메일 서버 «막힘»(우리 서버 접속에 응답 없음) — 판정·기록은 서버 services/mailBlocks 한 곳 (docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   ips = 업체에 허용해 달라고 할 우리 서버 주소(services/mailEgress) · account_id 가 null 이면 내가 등록하다 막힌 주소
export interface MailBlockRow {
  id: number; account_id: number | null; email: string; scope: 'team' | 'personal';
  imap_host: string | null; imap_port: number | null; smtp_host: string | null; smtp_port: number | null;
  imap_blocked: boolean; smtp_blocked: boolean; can_view: boolean;
  first_detected_at: string; last_tried_at: string;
}
export async function listMailBlocks(businessId: number): Promise<{ ips: string[]; rows: MailBlockRow[] }> {
  const get = async () => handle<{ ips: string[]; rows: MailBlockRow[] }>(await apiFetch(`/api/businesses/${businessId}/email-accounts/blocks`));
  // 한 번 실패로 허용할 주소가 빈 안내가 굳지 않게 — 잠깐 뒤 한 번 더(요청 한도·순간 끊김)
  try { return await get(); } catch { await new Promise((r) => window.setTimeout(r, 4000)); return get(); }
}
export async function dismissMailBlock(businessId: number, id: number): Promise<void> {
  await handle(await apiFetch(`/api/businesses/${businessId}/email-accounts/blocks/${id}`, { method: 'DELETE' }));
}
/** 안내 화면 주소 — 서버 알림(mailBlocks.linkOf)과 같은 모양 */
export const mailBlockLink = (b: MailBlockRow) => `/business/settings/mail-accounts?${b.scope === 'personal' ? 'scope=personal&' : ''}blocked=${b.id}`;
/** 새 메일 임시저장 하나 만들기(보내지 않는다) */
export async function saveNewMailDraft(businessId: number, body: { account_id: number; to_emails: string[]; subject: string; body_html: string }): Promise<{ id: number }> {
  return handle(await apiFetch(`/api/businesses/${businessId}/compose-drafts/k-${crypto.randomUUID()}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
}

export async function setDefaultEmailAccount(businessId: number, id: number): Promise<EmailAccountRow> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${id}/set-default`, { method: 'POST' });
  return handle<EmailAccountRow>(r);
}

export async function syncNowEmailAccount(businessId: number, id: number): Promise<{ triggered: boolean; account_id: number }> {
  const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${id}/sync-now`, { method: 'POST' });
  return handle(r);
}

// ─── 서비스별 IMAP/SMTP preset (사용자 친화) ────
export interface MailPreset {
  key: string;
  label: string;
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_port: number;
  hint?: string;  // "Gmail 2FA 사용 시 앱 비밀번호 필요"
}

export const MAIL_PRESETS: MailPreset[] = [
  { key: 'gmail', label: 'Gmail', imap_host: 'imap.gmail.com', imap_port: 993, smtp_host: 'smtp.gmail.com', smtp_port: 587, hint: 'gmailHint' },
  { key: 'outlook', label: 'Outlook 365', imap_host: 'outlook.office365.com', imap_port: 993, smtp_host: 'smtp.office365.com', smtp_port: 587 },
  { key: 'naver', label: 'Naver Mail', imap_host: 'imap.naver.com', imap_port: 993, smtp_host: 'smtp.naver.com', smtp_port: 465 },
  { key: 'daum', label: 'Daum Mail', imap_host: 'imap.daum.net', imap_port: 993, smtp_host: 'smtp.daum.net', smtp_port: 465 },
  { key: 'kakao', label: 'Kakao Mail', imap_host: 'imap.kakao.com', imap_port: 993, smtp_host: 'smtp.kakao.com', smtp_port: 465 },
  { key: 'icloud', label: 'iCloud', imap_host: 'imap.mail.me.com', imap_port: 993, smtp_host: 'smtp.mail.me.com', smtp_port: 587, hint: 'icloudHint' },
  { key: 'custom', label: 'Custom (직접 입력)', imap_host: '', imap_port: 993, smtp_host: '', smtp_port: 587 },
];

// ─── 메일 발신자 분류 규칙 (학습형) ───
//   투명성: 사용자가 학습된 규칙과 그 근거를 보고 지울 수 있어야 한다.
export interface MailSenderRule {
  id: number;
  pattern: string;
  pattern_type: 'address' | 'domain' | 'keyword';
  /** #344 — keyword 규칙이 어디를 보는가 (address·domain 규칙에는 의미 없음) */
  match_field: 'from' | 'subject' | 'body' | 'any';
  verdict: 'no_reply' | 'always_reply' | 'marketing' | 'spam' | 'review';
  /** #344 — 분류와 별개 축. 켜면 그 메일에 별표(중요)가 자동으로 붙는다 */
  mark_important: boolean;
  source: 'learned' | 'manual';
  evidence: { signal?: string; subjects?: string[]; addresses?: string[]; learned_at?: string } | null;
  hit_count: number;
  last_hit_at: string | null;
  created_at: string;
}

export async function listMailRules(businessId: number): Promise<MailSenderRule[]> {
  const r = await apiFetch(`/api/businesses/${businessId}/mail-rules`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'failed');
  return j.data as MailSenderRule[];
}

export async function addMailRule(
  businessId: number, pattern: string, verdict: MailSenderRule['verdict'],
  opts: { pattern_type?: 'address' | 'domain' | 'keyword'; match_field?: MailSenderRule['match_field']; mark_important?: boolean } = {},
): Promise<MailSenderRule & { applied?: { matched: number; changed: number } }> {
  const r = await apiFetch(`/api/businesses/${businessId}/mail-rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pattern, verdict, ...opts }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'failed');
  return j.data as MailSenderRule & { applied?: { matched: number; changed: number } };
}

/** 저장 전 미리보기 — 이 조건에 지금 걸리는 메일 수와 예시 (2026-09-10) */
export interface MailRulePreview {
  matched: number;
  /** 그중 내가 볼 수 없는 메일함 건수(대표·관리자만 >0 — 제목은 오지 않는다) */
  hidden_matched?: number;
  capped: boolean;
  samples: Array<{ id: number; subject: string | null; status: string; reply_needed: boolean }>;
}
export async function previewMailRule(
  businessId: number, pattern: string,
  opts: { pattern_type?: 'address' | 'domain' | 'keyword'; match_field?: MailSenderRule['match_field'] } = {},
): Promise<MailRulePreview> {
  const r = await apiFetch(`/api/businesses/${businessId}/mail-rules/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pattern, ...opts }),
  });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'failed');
  return j.data as MailRulePreview;
}

export async function deleteMailRule(businessId: number, ruleId: number): Promise<void> {
  const r = await apiFetch(`/api/businesses/${businessId}/mail-rules/${ruleId}`, { method: 'DELETE' });
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'failed');
}

// ─── 메일 분류 기준 공개·끄기 (2026-10-15, docs/MAIL_CRITERIA_DESIGN.md §3.4) ───
export type MailCriterionFolder = 'reply' | 'review' | 'demote' | 'spam';
export interface MailCriterion {
  id: string;
  folder: MailCriterionFolder;
  lockable: boolean;
  order: number;
  examples: string[];
  /** 엔진이 실제로 찾는 낱말(서버 카탈로그 그대로) */
  terms: string[];
  enabled: boolean;
  hits_30d: number;
}
export interface MailCriteriaResponse {
  items: MailCriterion[];
  can_edit: boolean;
  rule_hits_30d: number;
  manual_hits_30d: number;
  learning: { dismiss: number; spam: number; mark: number; domain_promote: number; recent: MailSenderRule[] };
  /** 사칭 검사의 «안전한 도메인»(관계사) — 메일 상세 안내 줄에서 등록한다 */
  trusted_domains?: string[];
}
export interface MailCriterionImpact {
  scanned: number; moved: number; capped: boolean;
  samples: Array<{ id: number; subject: string | null; from: string; to: string }>;
  by: Record<string, number>;
}
async function okData<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || 'failed');
  return j.data as T;
}
export const getMailCriteria = (businessId: number) =>
  apiFetch(`/api/businesses/${businessId}/mail-criteria`).then((r) => okData<MailCriteriaResponse>(r));
export const previewMailCriterion = (businessId: number, id: string, enabled: boolean) =>
  apiFetch(`/api/businesses/${businessId}/mail-criteria/${id}/preview`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  }).then((r) => okData<MailCriterionImpact & { id: string; enabled: boolean }>(r));
export const trustMailDomain = (businessId: number, threadId: number) =>
  apiFetch(`/api/businesses/${businessId}/mail-trusted-domains`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ thread_id: threadId }),
  }).then((r) => okData<{ domain: string; trusted_domains: string[] }>(r));
export const untrustMailDomain = (businessId: number, domain: string) =>
  apiFetch(`/api/businesses/${businessId}/mail-trusted-domains/${encodeURIComponent(domain)}`, { method: 'DELETE' })
    .then((r) => okData<{ trusted_domains: string[] }>(r));
export const setMailCriterion = (businessId: number, id: string, enabled: boolean) =>
  apiFetch(`/api/businesses/${businessId}/mail-criteria/${id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  }).then((r) => okData<{ id: string; enabled: boolean; off: string[]; applied: MailCriterionImpact }>(r));

/** 손으로 옮길 때 서버가 돌려주는 학습 진행 — 폴더 머리 한 줄 안내가 읽는다 */
export interface MailMarkLearning {
  email: string; verdict: 'always_reply' | 'review' | 'no_reply' | 'spam'; threshold: number; progress: number;
  learned: boolean; rule_id: number | null; moved: number;
  /** 문턱에 닿아 «앞으로도 그렇게 할까요?» 를 물을 차례(2026-12-08 — 서버는 묻기만 하고 규칙을 만들지 않는다) */
  ready?: boolean;
  /** «앞으로도 그렇게» 를 누르면 이미 받은 메일 중 옮겨질 수 */
  would_move?: number;
}
/** 학습 «앞으로도 그렇게» — 서버가 다시 세고 문턱에 닿았을 때만 규칙을 만든다. */
export const confirmMailLearn = (businessId: number, threadId: number, verdict: MailMarkLearning['verdict']) =>
  apiFetch(`/api/businesses/${businessId}/email-threads/learn-confirm`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ thread_id: threadId, verdict }),
  }).then((r) => okData<MailMarkLearning>(r));
export const markMailReview = (businessId: number, threadId: number) =>
  apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/mark-review`, { method: 'POST' })
    .then((r) => okData<{ id: number; status: string; learning: MailMarkLearning | null }>(r));
