// 청구서 → 채팅방 — 서버 routes/invoice_chat.js (2026-12-01 Fable 설계 권고 · Irene «권고대로»)
//   고객 방 올리기 = 추적 발송(발송 칩·이력). 팀 방 공유 = 참고 카드(id 만, 볼 때 보는 사람 권한으로 다시 읽는다).
import { apiFetch } from '../contexts/AuthContext';

export interface InvoiceChatTarget {
  conversation: { id: number; title: string | null } | null;
  already_posted: boolean;
  can_post: boolean;
  /** no_client · no_conversation · room_shared · status_draft · status_canceled · null */
  reason: string | null;
  /** room_shared 일 때 — 청구 고객이 들어가 있는 이 프로젝트 고객방(다른 고객과 같이 쓰는 방). 사람이 이름을 보고 고를 때만 올린다 */
  shared_rooms?: SharedRoom[];
  can_post_shared?: boolean;
}
export interface SharedRoom { id: number; title: string | null; customers: { client_id: number | null; name: string }[] }
export interface TeamRoom { id: number; title: string; channel_type: string; last_message_at: string | null }
export type InvoiceRefState = 'ok' | 'no_permission' | 'not_available';
export interface InvoiceRefView {
  id: number; invoice_number: string; title: string; grand_total: number; currency: string; status: string; due_date: string | null;
}

export class InvoiceChatError extends Error {
  code: string; status: number; data: unknown;
  constructor(code: string, status: number, data: unknown) { super(code); this.code = code; this.status = status; this.data = data; }
}

async function unwrap<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new InvoiceChatError(j?.message || `HTTP ${r.status}`, r.status, j?.data ?? null);
  return j.data as T;
}
const base = (biz: number) => `/api/businesses/${biz}`;

export async function getInvoiceChatTarget(biz: number, invoiceId: number): Promise<InvoiceChatTarget> {
  return unwrap(await apiFetch(`${base(biz)}/invoices/${invoiceId}/chat-target`));
}

export async function postInvoiceToCustomerChat(
  biz: number, invoiceId: number, force = false,
  shared?: { conversation_id: number; shared_confirmed: number[] },
): Promise<{ queued: boolean; conversation: { id: number; title: string | null }; payer_notified: boolean }> {
  return unwrap(await apiFetch(`${base(biz)}/invoices/${invoiceId}/chat-post`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ force, ...(shared || {}) }),
  }));
}

export async function listInvoiceTeamRooms(biz: number): Promise<TeamRoom[]> {
  return unwrap(await apiFetch(`${base(biz)}/invoice-team-rooms`));
}

export async function shareInvoiceToTeamRoom(biz: number, invoiceId: number, conversationId: number): Promise<{ message_id: number; conversation: { id: number; title: string | null } }> {
  return unwrap(await apiFetch(`${base(biz)}/invoices/${invoiceId}/team-share`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversation_id: conversationId }),
  }));
}

// 같은 화면의 같은 카드는 한 번만 묻는다(짧게 — 결제·상태가 바뀌면 30초 안에 따라온다)
const cache = new Map<string, { at: number; p: Promise<{ state: InvoiceRefState; view: InvoiceRefView | null }> }>();
export function getInvoiceRefCard(biz: number, invoiceId: number): Promise<{ state: InvoiceRefState; view: InvoiceRefView | null }> {
  const key = `${biz}:${invoiceId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.p;
  const p = apiFetch(`${base(biz)}/invoice-ref-cards/${invoiceId}`)
    .then((r) => unwrap<{ state: InvoiceRefState; view: InvoiceRefView | null }>(r))
    .catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { at: Date.now(), p });
  return p;
}
