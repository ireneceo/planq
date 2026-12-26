/**
 * Cue 에이전트(내 PC) — 사람 쪽 API (서버 routes/cue_agent.js · cue_agent_view.js).
 * 모든 길이 `/api/cue-agent/:businessId/*` 이고, 꺼진 워크스페이스는 404 다.
 * ★ 이 파일은 Cue 조각(components/CueAgent/*)에서만 불린다 — 꺼지면 요청 0(설계 4단계 T5).
 * ★ 지시는 직원이 친 글 또는 고정 틀 키뿐 — 후보 제목·원문을 지시로 보내지 않는다(원칙 4).
 */
import { apiFetch } from '../contexts/AuthContext';

export type CueJobStatus = 'queued' | 'waiting_device' | 'claimed' | 'running' | 'waiting_user'
  | 'waiting_approval' | 'review' | 'declined' | 'failed' | 'done' | 'stopped';
export type CueBucket = 'working' | 'needs_me' | 'closed';
export type CueTemplate = 'do_task' | 'draft_reply' | 'summarize' | 'from_candidate';

export interface CueLastLine { kind: string; text: string | null }

export interface CueJob {
  id: number; business_id: number; task_id: number | null; candidate_id: number | null;
  status: CueJobStatus; trigger_type: 'chat' | 'launcher' | 'routine'; ai_mode: string;
  instruction: string | null; instruction_template: CueTemplate | null;
  result_summary: string | null; result_refs: Array<{ kind?: string; id?: number; url?: string; title?: string }> | null;
  decline_reason: string | null; decline_alternatives: string[] | null;
  estimated_hours_saved: number | null; stop_reason: string | null;
  created_at: string; updated_at: string; finished_at: string | null;
  exec_place?: 'server' | 'pc'; key_source?: string; fail_code?: string | null; metered_won?: number;
  bucket?: CueBucket; last_line?: CueLastLine | null; task_visible?: boolean; task_title?: string | null; appended?: boolean;
}

export interface CueTaskLine {
  task_id: number; job_id: number; status: CueJobStatus; bucket: CueBucket; trigger_type: string;
  stop_reason: string | null; decline_reason: string | null; alternatives: string[];
  last_line: CueLastLine | null; task_visible: boolean; task_title: string | null; updated_at: string;
  result_summary: string | null; appended: boolean; exec_place?: 'server' | 'pc';
}

export interface CueEvent {
  id: number; job_id: number | null; seq: number;
  kind: 'instruction' | 'progress' | 'question' | 'answer' | 'approval_requested' | 'approval_decided' | 'declined' | 'stopped' | 'resumed' | 'system';
  actor: 'user' | 'cue' | 'system'; text: string | null; meta: Record<string, unknown> | null; created_at: string;
}

export interface CueStatus {
  working: number; needs_me: number; declined: number; waiting_trigger: number; mode: string;
  device: { label: string | null; platform: string | null; trigger_kind: string | null; last_seen_at: string | null } | null;
}

export interface CueApprovalCard {
  id: number; job_id: number; task_id: number | null; tool: string; arguments: Record<string, unknown>;
  decision: 'approved' | 'revise' | 'rejected' | null; decision_note: string | null; decided_at: string | null;
  consumed: boolean; requested_at: string; preview: unknown; stale: boolean; preview_error: string | null;
  state: 'pending' | 'approved_waiting' | 'executed' | 'revise' | 'rejected' | 'failed';
  /** 6단계 — 요청 순간의 전문 · 바깥 글을 읽은 작업 · 처음 보내는 주소 · 서버에서 실행하는 일감인가 */
  full_text?: string | null; external_content?: boolean; new_recipients?: string[]; server?: boolean;
  target: Array<{ kind: string; id: number; title: string }> | null;
  missing_scopes?: string[];
}

export interface CueSuggest {
  items: Array<{ id: number; title: string; status: string; due_date: string | null; estimated_hours: number | null }>;
  total: { count: number; hours: number; hours_unknown: number };
  ids?: number[];
}

export interface CuePanel {
  connections: Array<{ device_id: number; label: string | null; platform: string | null; trigger_kind: string | null; ai_mode: string; connection_type: string | null; last_seen_at: string | null; connected_at: string | null; abilities: string[] }>;
  routines: Array<{ id: number; kind: string; times_per_day: number | null; enabled: boolean; last_run_at: string | null; next_run_at: string | null }>;
  rules: Array<{ id: number; rule_text: string; source: string; enabled: boolean }>;
  consents: Array<{ kind: string; accepted_at: string }>;
  counts: { working: number; needs_me: number; closed: number };
}

/** PC 연결 프로그램(5단계) — 서버 launchers.view 모양 그대로(열쇠·순번 없음) */
export interface CueLauncher {
  id: number; state: 'pending' | 'confirmed' | 'revoked'; platform: 'mac' | 'windows' | 'linux' | 'other';
  label: string | null; app_version: string | null; alive: boolean; running: boolean;
  last_seen_at: string | null; last_result: string | null; last_result_at: string | null;
  confirm_expires_at: string | null; confirmed_at: string | null; created_at: string;
}

/** 서버가 준 code(message) 를 그대로 싣는 오류 — 화면이 cueagent:error.<code> 로 옮긴다 */
export class CueApiError extends Error {
  code: string; status: number;
  constructor(code: string, status: number) { super(code); this.code = code; this.status = status; }
}

// path 는 앞 «/» 없이 — `<워크스페이스>/<path>` 로 붙인다
export async function req<T>(businessId: number, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await apiFetch(`/api/cue-agent/${businessId}/${path}`, {
    method: init?.method || 'GET',
    headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  let json: { success?: boolean; data?: T; message?: string } = {};
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok || !json.success) throw new CueApiError(json.message || `http_${res.status}`, res.status);
  return json.data as T;
}

export const cueAgentApi = {
  status: (b: number) => req<CueStatus>(b, 'status'),
  byTask: (b: number, taskId?: number) => req<{ items: CueTaskLine[] }>(b, `by-task${taskId ? `?task_id=${taskId}` : ''}`),
  jobsView: (b: number, bucket?: CueBucket) => req<{ items: CueJob[] }>(b, `jobs-view${bucket ? `?bucket=${bucket}` : ''}`),
  job: (b: number, id: number) => req<CueJob>(b, `jobs/${id}`),
  create: (b: number, body: { task_id: number; instruction?: string; instruction_template?: CueTemplate; candidate_id?: number; exec_place?: 'server' | 'pc' }) =>
    req<CueJob>(b, 'jobs', { method: 'POST', body }),
  stop: (b: number, id: number) => req<CueJob>(b, `jobs/${id}/stop`, { method: 'POST', body: {} }),
  retry: (b: number, id: number, alternativeIndex?: number) =>
    req<CueJob>(b, `jobs/${id}/retry`, { method: 'POST', body: alternativeIndex == null ? {} : { alternative_index: alternativeIndex } }),
  dismiss: (b: number, id: number) => req<CueJob>(b, `jobs/${id}/dismiss`, { method: 'POST', body: {} }),
  answer: (b: number, id: number, text: string) => req<CueJob>(b, `jobs/${id}/answer`, { method: 'POST', body: { text } }),
  appendResult: (b: number, id: number) => req<{ job_id: number; task_id: number; appended: boolean }>(b, `jobs/${id}/append-result`, { method: 'POST', body: {} }),
  confirmResult: (b: number, id: number) => req<CueJob>(b, `jobs/${id}/confirm`, { method: 'POST', body: {} }),
  redo: (b: number, id: number, text: string) => req<CueJob>(b, `jobs/${id}/redo`, { method: 'POST', body: { text } }),
  approval: (b: number, id: number) => req<CueApprovalCard>(b, `approvals/${id}`),
  decide: (b: number, id: number, decision: 'approved' | 'revise' | 'rejected', note?: string, confirmNew?: boolean) =>
    req<{ approval_id: number; decision: string; job: CueJob }>(b, `approvals/${id}/decide`, { method: 'POST', body: { decision, note, ...(confirmNew ? { confirm_new_recipients: true } : {}) } }),
  instruct: (b: number, text: string, jobId?: number) => req<CueEvent>(b, 'instructions', { method: 'POST', body: { text, job_id: jobId } }),
  inboxLatest: (b: number, limit = 100, beforeSeq?: number) =>
    req<{ events: CueEvent[]; has_older: boolean }>(b, `inbox?${beforeSeq ? `before_seq=${beforeSeq}` : 'latest=1'}&limit=${limit}`),
  suggest: (b: number, withIds = false) => req<CueSuggest>(b, `suggest${withIds ? '?ids=1' : ''}`),
  stopAll: (b: number) => req<{ stopped: number; seen: number }>(b, 'stop-all', { method: 'POST', body: {} }),
  panel: (b: number) => req<CuePanel>(b, 'panel'),
  setRoutine: (b: number, id: number, enabled: boolean) => req<{ id: number; enabled: boolean }>(b, `routines/${id}`, { method: 'PATCH', body: { enabled } }),
  deleteRule: (b: number, id: number) => req<{ id: number; deleted: boolean }>(b, `rules/${id}`, { method: 'DELETE' }),
  launchers: (b: number) => req<{ items: CueLauncher[] }>(b, 'launcher'),
  launcherCode: (b: number) => req<{ code: string; expires_at: string }>(b, 'launcher/pair-code', { method: 'POST', body: {} }),
  launcherConfirm: (b: number, id: number) => req<CueLauncher>(b, `launcher/${id}/confirm`, { method: 'POST', body: {} }),
  launcherReject: (b: number, id: number) => req<{ revoked: boolean }>(b, `launcher/${id}/reject`, { method: 'POST', body: {} }),
  launcherRemove: (b: number, id: number) => req<{ revoked: boolean }>(b, `launcher/${id}`, { method: 'DELETE' }),
  launcherStart: (b: number) => req<{ woke: number }>(b, 'launcher/start', { method: 'POST', body: {} }),
};
