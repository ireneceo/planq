// 연결 제안 · 문서↔고객 이름표 — 서버 routes/link_suggest.js (docs/LINK_SUGGEST_DESIGN.md)
//   실패는 던진다(ok:false 를 삼키면 화면이 «연결됨» 으로 거짓말한다). 조회 실패는 null = 묻지 않는다.
import { apiFetch } from '../contexts/AuthContext';

export type MailReason = 'domain' | 'name';
export interface ThreadSuggestion {
  client: { id: number; name: string; company?: string | null };
  reason: MailReason; address: string; from_name?: string | null; can_add_contact?: boolean;
}
export interface MailSuggestion { thread_id: number; address: string; from_name?: string | null; subject?: string | null; at?: string | null; reason: MailReason }
export interface PostSuggestion { id: number; title: string; reason: 'title' | 'address' | 'body' }
export interface ClientSuggestions { mails: MailSuggestion[]; posts: PostSuggestion[]; can_link: boolean }
export interface LinkSource { source_type: 'email_thread' | 'post'; source_id: number; client_id: number }

const get = async <T,>(url: string): Promise<T | null> => {
  try {
    const r = await apiFetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    return j?.success ? (j.data as T) : null;
  } catch { return null; }
};
const send = async (url: string, method: string, body?: unknown): Promise<void> => {
  const r = await apiFetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new Error(j?.message || 'request_failed');
};

export const fetchThreadSuggestion = (biz: number, threadId: number) => get<ThreadSuggestion>(`/api/link-suggest/${biz}/email-thread/${threadId}`);
export const fetchClientSuggestions = (biz: number, clientId: number) => get<ClientSuggestions>(`/api/link-suggest/${biz}/client/${clientId}`);
export const setDismissed = (biz: number, src: LinkSource, on: boolean) => send(`/api/link-suggest/${biz}/dismiss`, on ? 'POST' : 'DELETE', src);
export const setThreadClient = (biz: number, threadId: number, clientId: number | null) => send(`/api/businesses/${biz}/email-threads/${threadId}`, 'PUT', { client_id: clientId });
/** 이 주소를 고객 담당자로 — 지난 메일과 앞으로 오는 메일이 주소로 붙는다(서버 afterClientAddressesChanged) */
export const addAddressToClient = (biz: number, clientId: number, address: string, name?: string | null) =>
  send(`/api/sale/${biz}/clients/${clientId}/contacts`, 'POST', { name: (name || '').trim() || address.split('@')[0], email: address });
/** null = 문서를 볼 수 없는 사람(메뉴 없음)이거나 못 읽음 → 칸을 그리지 않는다 */
export const fetchClientPosts = (biz: number, clientId: number) => get<Array<{ id: number; title: string }>>(`/api/clients/${biz}/${clientId}/posts`);
export const linkPost = (biz: number, clientId: number, postId: number, via: 'manual' | 'suggest') => send(`/api/clients/${biz}/${clientId}/posts`, 'POST', { post_id: postId, via });
export const unlinkPost = (biz: number, clientId: number, postId: number) => send(`/api/clients/${biz}/${clientId}/posts/${postId}`, 'DELETE');
