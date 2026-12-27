// 무료 «내 업무 점검» API (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md) — 서버 routes/work_check.js
import { apiFetch } from '../contexts/AuthContext';

export interface WorkCheckThreadRow { id: number; subject: string; last_message_at: string | null }
export interface WorkCheckMetrics {
  waits?: number; replied?: number; replied_24h?: number; within_24h_pct?: number | null; within_24h_pct_floor?: number | null; median_h?: number | null;
  reply_needed?: number; reply_needed_over_3d?: number; older_unanswered?: number; unclear_unanswered?: number; def?: number;
  meetings?: number; meeting_hours_week?: number | null; my_open_tasks?: number; my_overdue_tasks?: number | null;
  accounts?: number; period_days?: number;
}
export interface WorkCheckSnapshotView {
  id: number; source: string; created_at: string; period_start: string | null; period_end: string | null; metrics: WorkCheckMetrics;
}
export interface WorkCheckState {
  state: 'connect' | 'reading' | 'ready';
  sync: { accounts: number; inbox_done: number; sent_done: number; errors: number };
  latest: WorkCheckSnapshotView | null;
  live: { reply_needed: { count: number; over_3d: number; items: WorkCheckThreadRow[] }; older_unanswered: { count: number; items: WorkCheckThreadRow[] }; unclear_unanswered: number } | null;
  metrics: WorkCheckMetrics;
  min_sample: number;
  prescriptions: { key: string; path: string }[];
  automations: { key: string }[];
  interests: string[];
  history: WorkCheckSnapshotView[];
  can_run: boolean;
}

async function json<T>(r: Response): Promise<T> {
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) { const e = new Error(j?.message || `http_${r.status}`) as Error & { status?: number }; e.status = r.status; throw e; }
  return j.data as T;
}

export async function getWorkCheck(businessId: number): Promise<WorkCheckState> {
  return json(await apiFetch(`/api/work-check/${businessId}`));
}
export async function runWorkCheck(businessId: number): Promise<WorkCheckSnapshotView> {
  return json(await apiFetch(`/api/work-check/${businessId}/run`, { method: 'POST' }));
}
export async function markWorkCheckInterest(businessId: number, key: string): Promise<{ key: string; added: boolean }> {
  return json(await apiFetch(`/api/work-check/${businessId}/interest`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }),
  }));
}
/** «이미 답했어요» — Q mail 의 «답변 불필요» 와 같은 문(dismiss-reply). 학습 제안은 여기서 적용하지 않는다(§13-2). */
export async function dismissReply(businessId: number, threadId: number): Promise<void> {
  await json(await apiFetch(`/api/businesses/${businessId}/email-threads/${threadId}/dismiss-reply`, { method: 'POST' }));
}
