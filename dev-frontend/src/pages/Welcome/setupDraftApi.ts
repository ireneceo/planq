// 세팅 초안 API — 화면 쪽 한 곳 (2026-12-21 · docs/WORKSPACE_SETUP_DRAFT_DESIGN.md §4 · 서버 routes/setup_draft.js)
//   계산·판정은 서버(services/setupDraft)가 한다. 여기는 부르는 문과 응답 모양만.
import { apiFetch } from '../../contexts/AuthContext';

export type SetupSize = 'solo' | 's2_5' | 's6_15' | 's16_50' | 's51';
export type SetupGroup = 'org' | 'roles' | 'leave' | 'work' | 'templates' | 'documents' | 'page' | 'permission';

export interface SetupAnswers {
  size: SetupSize;
  industry: string;
  sub_industry?: string | null;
  workstyles: string[];
  departments: string[];
  custom_names: string[];
}

export interface SetupRun { id: number; status: 'applied' | 'reverted' | 'partly_reverted'; applied_count: number; created_at: string }

export interface SetupState {
  prompt: 'pending' | 'done' | 'skipped' | null;
  defaults: { industry: string | null; size_guess: SetupSize; lang: 'ko' | 'en' };
  catalog: {
    sizes: SetupSize[];
    workstyles: string[];
    departments: string[];
    subs: string[];
    industry_defaults: Record<string, { workstyles: string[]; depts: { small: string[]; mid: string[]; big: string[] }; sub: boolean }>;
  };
  deep: boolean;
  runs: SetupRun[];
  is_owner: boolean;
}

export interface SetupItem {
  key: string;
  kind: string;
  group: SetupGroup;
  name?: string;
  label_key?: string;
  params?: Record<string, unknown>;
  default_on: boolean;
  exists: boolean;
  owner_only?: boolean;
  editable?: boolean;
  parent?: string | null;
}

export interface SetupPlan { bundle_version: number; answers: SetupAnswers; items: SetupItem[]; notes: string[]; is_owner: boolean }

export interface ApplyResult { run_id: number; applied_count: number; items: Array<{ key: string; outcome: string }> }
export interface RevertResult { run_id: number; results: Array<{ key: string; result: 'removed' | 'restored' | 'kept_in_use' | 'kept_edited' }> }

export class SetupApiError extends Error {
  status: number;
  constructor(code: string, status: number) { super(code); this.status = status; }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await apiFetch(url, init);
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) throw new SetupApiError(j?.message || `HTTP ${r.status}`, r.status);
  return j.data as T;
}
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const getSetupState = (biz: number) => call<SetupState>(`/api/businesses/${biz}/setup`);
export const previewSetup = (biz: number, answers: SetupAnswers) => call<SetupPlan>(`/api/businesses/${biz}/setup/preview`, post({ answers }));
export const applySetup = (biz: number, body: { answers: SetupAnswers; bundle_version: number; items: Array<{ key: string; on: boolean; name?: string }> }) =>
  call<ApplyResult>(`/api/businesses/${biz}/setup/apply`, post(body));
export const revertSetupRun = (biz: number, runId: number) => call<RevertResult>(`/api/businesses/${biz}/setup/runs/${runId}/revert`, post({}));
export const skipSetup = (biz: number) => call<{ changed: boolean }>(`/api/businesses/${biz}/setup/prompt`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'skipped' }) });

export interface MailHint {
  provider: 'google' | 'microsoft' | 'naver' | 'daum' | 'kakao' | 'icloud' | 'hosted' | 'unknown';
  preset: string;           // services/mail MAIL_PRESETS key
  email: string | null;     // 짐작이 안 되면 null
  connected: boolean;
  imap_prefill?: string;
}
export const getMailHint = (biz: number) => call<MailHint>(`/api/businesses/${biz}/setup/mail-hint`);

/** 크기 → 부서 칩 묶음(서버 normalizeAnswers 의 band 와 같은 규칙) */
export function bandOf(size: SetupSize): 'small' | 'mid' | 'big' | null {
  if (size === 'solo') return null;
  return size === 's2_5' ? 'small' : size === 's6_15' ? 'mid' : 'big';
}
