/**
 * Cue 에이전트 — 회사 설정·쓸 사람·회사 키·사용량·기록 (서버 routes/cue_agent_admin.js · docs/cue-agent/STAGE6_DESIGN.md §5-1).
 * ★ Cue 조각 안에서만 부른다. 판정(누가 되나·얼마 남았나)은 서버 답만 본다 — 화면이 계산하지 않는다.
 */
import { req } from './cueAgent';

export type CueMemberState = 'none' | 'requested' | 'enabled' | 'disabled';
export type CueKeyMode = 'platform' | 'workspace';
export type CueOnExhaust = 'stop' | 'workspace_key';

export interface CueAgentMe {
  can_run: boolean; reason: string | null; state: CueMemberState; setup_done: boolean; can_manage: boolean; consented: boolean;
  consent_version: string; server_run: boolean;
  today_left_won: number | null; pool_left_won: number | null; approx_jobs: number | null; key_mode: CueKeyMode;
  /** 지금 맡기면 누구 키로 도나 · 한도가 차서 안 받으면 그 까닭(쓸 수 있는 사람인지와 따로) */
  key_source: CueKeyMode | null; limit_reason: string | null;
}
export interface CueKeyState { status: 'none' | 'ok' | 'invalid'; last4: string | null; checked_at: string | null }
export interface CuePool { limit_won: number; used_won: number; metered_won: number; cap_won: number | null; left_won: number; approx_jobs: number | null }
export interface CueSettingValues {
  key_mode: CueKeyMode; on_exhaust: CueOnExhaust; monthly_cap_won: number | null;
  member_daily_won_default: number; member_monthly_won_default: number | null;
}
export interface CueSettingsBase extends CueSettingValues { setup_completed_at: string | null; key: CueKeyState; consent: { version: string; at: string } | null }
export interface CueSettingMember {
  user_id: number; name: string; role: string; state: CueMemberState;
  daily_won: number | null; monthly_won: number | null; requested_at: string | null; request_note: string | null;
}
export interface CueSettings extends CueSettingsBase { members: CueSettingMember[]; pool: CuePool; can_edit_key: boolean; consent_version: string }
export interface CueUsage {
  month: string; key_mode: CueKeyMode; pool: CuePool | null; former_members_won: number;
  members: Array<{ user_id: number; name: string; state: CueMemberState; used_won: number; charged_won: number; jobs: number; daily_cap_won: number | null; monthly_cap_won: number | null }>;
  days: Array<{ day: string; used_won: number }>;
}
export interface CueAuditRow {
  job_id: number; at: string; finished_at: string | null; user: { id: number; name: string | null };
  task: { id: number; title: string } | null; instruction: string | null; template: string | null;
  materials: Array<{ kind: string; id: number; name: string | null }>; searched: boolean; external_content: boolean; exec_place: 'server' | 'pc'; key_source: string;
  metered_won: number; status: string; stop_reason: string | null; fail_code: string | null;
  approvals: Array<{ tool: string; decision: string | null; by: string | null; at: string | null; executed: boolean }>;
}
export type CueSetupBody = CueSettingValues & { members: Array<{ user_id: number; daily_won: number | null }>; consent: true; consent_version: string };

const put = (body: unknown) => ({ method: 'PUT', body });

export const cueAgentAdminApi = {
  me: (b: number) => req<CueAgentMe>(b, 'agent/me'),
  consent: (b: number, version: string) => req<{ consented: boolean }>(b, 'agent/consent', { method: 'POST', body: { version } }),
  requestAccess: (b: number) => req<{ state: string; already_today: boolean }>(b, 'agent/access-request', { method: 'POST', body: {} }),
  requestLimit: (b: number) => req<{ requested: boolean; already_today: boolean }>(b, 'agent/limit-request', { method: 'POST', body: {} }),
  settings: (b: number) => req<CueSettings>(b, 'agent/settings'),
  setup: (b: number, body: CueSetupBody) => req<CueSettingsBase>(b, 'agent/setup', put(body)),
  patch: (b: number, body: Partial<CueSettingValues>) => req<CueSettingsBase>(b, 'agent/settings', { method: 'PATCH', body }),
  saveKey: (b: number, apiKey: string) => req<CueKeyState>(b, 'agent/key', put({ api_key: apiKey, accept_terms: true })),
  deleteKey: (b: number) => req<CueSettingsBase>(b, 'agent/key', { method: 'DELETE' }),
  member: (b: number, userId: number, body: { state?: 'enabled' | 'disabled'; daily_won?: number | null }) =>
    req<{ user_id: number; state: CueMemberState; daily_won: number | null; stopped_jobs: number }>(b, `agent/members/${userId}`, put(body)),
  usage: (b: number, month?: string) => req<CueUsage>(b, `agent/usage${month ? `?month=${month}` : ''}`),
  /** 마지막 쪽 판정은 받은 줄 수로 — 응답 껍데기가 data 만 돌려준다 */
  audit: (b: number, page: number, limit: number, userId?: number) => req<CueAuditRow[]>(b, `agent/audit?page=${page}&limit=${limit}${userId ? `&user_id=${userId}` : ''}`),
};
