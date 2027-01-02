// 자동 결제 메일 API — routes/auto_mail.js (docs/PAYMENT_AUTO_MAIL_DESIGN.md)
import { apiFetch } from '../contexts/AuthContext';

export type MailLang = 'ko' | 'en';
export type AutoMailState = 'on' | 'off' | 'some' | 'always' | 'manual' | 'elsewhere';
export interface AutoMailSettings {
  holiday_pause: boolean; dunning_enabled: boolean; dunning_steps: number[]; dunning_max: number;
  timezone: string; country: string | null; country_from: string | null;
}
export interface AutoMailItem {
  key: string; template_kind: string | null; edited_langs: MailLang[]; state: AutoMailState;
  last_at: string | null; next_at: string | null; days?: number | null; count?: number;
}
export interface AutoMailView { settings: AutoMailSettings; items: AutoMailItem[] }
export interface UpcomingDunning {
  id: number; invoice_id: number; invoice_number: string; title: string; client_name: string; due_date: string;
  step: number; status: 'planned' | 'held'; reason: string | null; send_at: string; noticed: boolean;
}
export interface DeferredSend { id: number; kind: string; ref_id: number; name: string; original_date: string; send_at: string }
export interface UpcomingView { dunning: UpcomingDunning[]; deferred: DeferredSend[]; can_edit: boolean }
export interface MailCopy { subject: string; heading: string; intro: string; outro: string }
export interface EnablePreview {
  lang: MailLang; steps: number[]; max: number; invoice_count: number; recipient_count: number;
  recipients: Array<{ name: string; to: string; cc: string[]; invoices: number }>;
  external_card_count: number; no_address_count: number; from_name: string | null; reply_to: string | null;
  copies: Array<MailCopy & { kind: string }>; token_labels: Record<string, Record<MailLang, string>>;
}
export type DunningMode = 'inherit' | 'on' | 'off';
export interface DunningRow { id: number; step: number; source: 'auto' | 'manual'; status: string; reason: string | null; due_date: string; send_at: string | null; sent_at: string | null }
export interface DunningStateView { scope: string; mode: DunningMode; on: boolean; from: string; workspace_on: boolean; max: number; rows: DunningRow[]; can_edit: boolean }
export interface TemplateView {
  kind: string; lang: MailLang; copy: MailCopy; default_copy: MailCopy; edited: boolean;
  tokens: Array<{ key: string; label: string }>; limits: Record<keyof MailCopy, number>;
  logs: Array<{ id: number; action: 'edit' | 'reset'; at: string; user_name: string | null }>;
}
export type DunningScope = 'workspace' | 'client' | 'invoice';

/** 서버가 준 이유 코드를 들고 다닌다 — 화면이 i18n 으로 그린다 */
export class AutoMailError extends Error {
  code: string; field?: string; token?: string;
  constructor(j: { message?: string; field?: string; token?: string } | null, status: number) {
    super(j?.message || `HTTP ${status}`);
    this.code = j?.message || `http_${status}`; this.field = j?.field; this.token = j?.token || undefined;
  }
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await apiFetch(`/api/auto-mail/${path}`, {
    method, ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new AutoMailError(j, r.status);
  return j.data as T;
}

export const getAutoMail = (biz: number) => call<AutoMailView>(`${biz}`);
export const saveAutoMailSettings = (biz: number, patch: Partial<AutoMailSettings> & { confirmed?: boolean }) => call<AutoMailView>(`${biz}/settings`, 'PUT', patch);
export const getUpcoming = (biz: number) => call<UpcomingView>(`${biz}/upcoming`);
export const actDunning = (biz: number, id: number, act: 'exclude' | 'resume') => call<UpcomingView>(`${biz}/dunning-sends/${id}/${act}`, 'POST', {});
export const getEnablePreview = (biz: number, scope: DunningScope, refId?: number) => call<EnablePreview>(`${biz}/enable-preview?scope=${scope}${refId ? `&ref_id=${refId}` : ''}`);
export const getDunning = (biz: number, scope: 'client' | 'invoice', refId: number) => call<DunningStateView>(`${biz}/dunning/${scope}/${refId}`);
export const setDunning = (biz: number, scope: 'client' | 'invoice', refId: number, mode: DunningMode, confirmed = false) => call<DunningStateView>(`${biz}/dunning/${scope}/${refId}`, 'PUT', { mode, confirmed });
export const getTemplate = (biz: number, kind: string, lang: MailLang) => call<TemplateView>(`${biz}/templates/${kind}?lang=${lang}`);
export const saveTemplate = (biz: number, kind: string, lang: MailLang, copy: MailCopy, confirmed: boolean) => call<TemplateView>(`${biz}/templates/${kind}`, 'PUT', { lang, copy, confirmed });
export const resetTemplate = (biz: number, kind: string, lang: MailLang) => call<TemplateView>(`${biz}/templates/${kind}?lang=${lang}`, 'DELETE');
export const previewTemplate = (biz: number, kind: string, lang: MailLang, copy: MailCopy) => call<{ subject: string; html: string }>(`${biz}/templates/${kind}/preview`, 'POST', { lang, copy });
export const testTemplate = (biz: number, kind: string, lang: MailLang, copy: MailCopy) => call<{ status: string; to: string }>(`${biz}/templates/${kind}/test`, 'POST', { lang, copy });
