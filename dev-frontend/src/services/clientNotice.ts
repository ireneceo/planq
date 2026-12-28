// 고객 안내 메일 API — 서버 routes/client_notices.js · 설계 docs/CLIENT_NOTICE_MAIL_DESIGN.md §9
import { apiFetch } from '../contexts/AuthContext';

export type NoticeButtonKind = 'post' | 'project' | 'url';
export interface NoticeButton { kind: NoticeButtonKind; label: string; ref_id?: number; url?: string }
export interface NoticeCandidate { id: number; name: string; company: string | null; email: string | null; has_account: boolean; opted_out: boolean }
export interface NoticeSetup {
  clients: NoticeCandidate[];
  projects: { id: number; name: string }[];
  quota: { month_limit: number; month_used: number; day_left: number; per_send_max: number; platform_ok: boolean };
  direct_allowed: boolean;
  sender: { from_name: string | null; reply_to: string | null };
  default_lang: 'ko' | 'en';
  blocked: null | 'free' | 'reply_to' | 'disabled' | 'blocked';
}
export interface NoticeDraft {
  subject: string; body: string; lang: 'ko' | 'en'; buttons: NoticeButton[]; client_ids: number[]; emails: string[];
}
export interface NoticePreview {
  html: string; subject: string;
  recipients: { email: string; name: string | null; client_id: number | null }[];
  excluded: { email: string; reason: string }[];
  promo: { flag: boolean; words: string[] };
  notes: { code: 'post_expires' | 'post_password'; label: string; at?: string }[];
}
export type NoticeRowStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'unknown' | 'skipped';
export interface NoticeSummary {
  id: number; subject: string; status: 'sending' | 'done' | 'stopped'; stop_reason: string | null; created_at: string; created_by_name: string | null;
  counts: { total: number } & Record<NoticeRowStatus, number>;
}
export interface NoticeDetail extends NoticeSummary {
  body: string; lang: 'ko' | 'en'; buttons: NoticeButton[];
  recipients: { id: number; email: string; display_name: string | null; status: NoticeRowStatus; reason: string | null; sent_at: string | null; can_resend: boolean }[];
}
/** 서버가 거절한 까닭 — code 는 번역 키, data 는 숫자·명단 */
export class NoticeApiError extends Error {
  code: string; data: Record<string, unknown>;
  constructor(code: string, data: Record<string, unknown>) { super(code); this.code = code; this.data = data; }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await apiFetch(`/api/client-notices/${path}`, body === undefined ? undefined
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.success) throw new NoticeApiError(r.status === 429 && j.code !== 'usage_limit_exceeded' ? 'too_many_requests' : (j.code || 'generic'), j);
  return j.data as T;
}

export const fetchNoticeSetup = (biz: number, projectId?: number | null) => call<NoticeSetup>(`${biz}/candidates${projectId ? `?project_id=${projectId}` : ''}`);
export const draftNoticeWithAi = (biz: number, body: { instruction: string; lang: 'ko' | 'en'; current?: { subject: string; body: string } }) =>
  call<{ subject: string; body: string; button_label: string; promo_removed: boolean }>(`${biz}/ai-draft`, body);
export const previewNotice = (biz: number, draft: NoticeDraft) => call<NoticePreview>(`${biz}/preview`, draft);
export const sendNotice = (biz: number, draft: NoticeDraft & { idempotency_key: string; promo_ack: boolean }) =>
  call<{ notice: { id: number } }>(`${biz}`, draft);
export const fetchNotices = (biz: number) => call<NoticeSummary[]>(`${biz}`);
export const fetchNotice = (biz: number, id: number) => call<NoticeDetail>(`${biz}/${id}`);
export const resendNotice = (biz: number, id: number, recipientIds?: number[]) =>
  call<{ count: number }>(`${biz}/${id}/resend`, recipientIds ? { recipient_ids: recipientIds } : {});
