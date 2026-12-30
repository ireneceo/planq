import { SaveRefused, type ReceiptImpact } from './receiptImpact';
import { apiFetch } from '../contexts/AuthContext';
import { fetchMembers } from './memberList';

export interface Workspace {
  id: number;
  slug: string;
  name?: string;
  brand_name?: string;
  brand_name_en?: string | null;
  brand_tagline?: string | null;
  brand_tagline_en?: string | null;
  brand_logo_url?: string | null;
  brand_color?: string | null;
  legal_name?: string | null;
  legal_name_en?: string | null;
  legal_entity_type?: 'corporation' | 'individual' | 'llc' | 'other' | null;
  /** 사업자등록을 한 나라(2글자). null = 안 고름 = 한국 기준 */
  tax_country?: string | null;
  tax_id?: string | null;
  representative?: string | null;
  representative_en?: string | null;
  address?: string | null;
  address_en?: string | null;
  biz_type?: string | null;
  biz_item?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  default_language?: 'ko' | 'en';
  timezone?: string;
  work_hours?: Record<string, [number, number] | null> | null;
  plan?: 'free' | 'basic' | 'pro' | 'enterprise';
  plan_expires_at?: string | null;
  cue_user_id?: number | null;
  cue_mode?: 'smart' | 'auto' | 'draft';   // DB 원값 — 옛 smart 가 남아 있을 수 있다(읽을 때 auto · services/cueReplyMode)
  cue_paused?: boolean;
  owner_id?: number;
}

export interface WorkspaceMember {
  id: number;
  business_id: number;
  user_id: number | null;
  role: 'owner' | 'admin' | 'member' | 'ai';   // admin — 서버가 보내는 값(2026-10-23: 타입에 없어 화면이 관리자를 멤버로 그렸다)
  default_role?: string | null;
  invited_role?: 'member' | 'admin' | null;   // 수락 전 초대 행 — 초대 때 고른 권한
  daily_work_hours?: number | string | null;
  weekly_work_days?: number | null;
  participation_rate?: number | string | null;
  joined_at?: string | null;
  invited_at?: string | null;
  invite_email?: string | null;
  invite_token?: string | null;
  /** 조직 소속 — 설정 > 조직이 정한 값(정본). 멤버 상세·팝오버가 같은 값을 읽는다. */
  job_title?: string | null;
  department?: { id: number; name: string; name_en?: string | null; lead_user_id?: number | null } | null;
  team?: { id: number; name: string; name_en?: string | null; lead_user_id?: number | null } | null;
  user?: {
    id: number;
    name: string;
    // 워크스페이스 표시명 (BusinessMember.name) — 백엔드 members 라우트가 채움. 계정명(name) 대신 이걸 우선 표시.
    display_name?: string | null;
    display_name_localized?: Record<string, string> | null;
    email: string | null;
    avatar_url: string | null;
    is_ai: boolean | number;
    last_login_at?: string | null;
    /** 로그인 ∨ 세션 갱신 중 늦은 쪽 (서버 services/lastActive) */
    last_active_at?: string | null;
    phone?: string | null;
    job_title?: string | null;
    organization?: string | null;
    bio?: string | null;
    expertise?: string | null;
    timezone?: string | null;
  } | null;
}

export interface CueInfo {
  cue_user_id: number | null;
  cue_user?: { id: number; name: string; avatar_url: string | null } | null;
  mode: 'auto' | 'draft';   // 옛 smart 는 서버가 auto 로 정규화(2026-12-09)
  paused: boolean;
  usage: {
    year_month: string;
    action_count: number;
    /** null = 무제한(맞춤 플랜) — 게이트와 같은 plan.getLimit 값 */
    limit: number | null;
    remaining: number | null;
  };
}

async function unwrap<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (!res.ok || !json.success) {
    throw json.code ? new SaveRefused(json) : new Error(json.message || 'Request failed');
  }
  return json.data as T;
}

export async function getWorkspace(id: number): Promise<Workspace & { members?: WorkspaceMember[]; cueUser?: { id: number; name: string; avatar_url: string | null; is_ai: number } }> {
  return unwrap(await apiFetch(`/api/businesses/${id}`));
}

export async function updateBrand(id: number, payload: Partial<Workspace>): Promise<Workspace> {
  return unwrap(await apiFetch(`/api/businesses/${id}/brand`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }));
}

export async function updateLegal(id: number, payload: Partial<Workspace> & { receipt_impact_confirmed?: ReceiptImpact }): Promise<Workspace> {
  return unwrap(await apiFetch(`/api/businesses/${id}/legal`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }));
}

export async function updateSettings(id: number, payload: Partial<Workspace>): Promise<Workspace> {
  return unwrap(await apiFetch(`/api/businesses/${id}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }));
}

export async function listMembers(id: number): Promise<WorkspaceMember[]> {
  return unwrap(await apiFetch(`/api/businesses/${id}/members`));
}

/** 처음 그릴 때 읽는 명단 — 같은 때 겹친 요청을 나눠 쓴다. 명단을 바꾼 직후에는 위 listMembers 를 쓴다. */
export async function listMembersShared(id: number): Promise<WorkspaceMember[]> {
  return unwrap(await fetchMembers(id));
}

export async function inviteMember(id: number, payload: { email: string; default_role?: string }): Promise<WorkspaceMember> {
  return unwrap(await apiFetch(`/api/businesses/${id}/members/invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }));
}

export interface BulkInviteRow { email: string; status: 'ok' | 'invalid' | 'already_member' | 'already_invited' | 'quota' | 'invited' }
export interface BulkInvitePayload { emails: string[]; role?: 'member' | 'admin'; default_role?: string; department_id?: number | null; team_id?: number | null; dry_run?: boolean; message?: string }
/** 여러 명 초대 — dry_run 이면 줄별 판정만(발송 0). 실제 호출은 보낼 수 있는 사람 수가 남은 자리보다 많으면 422(한 통도 안 보냄). */
export async function inviteMembersBulk(id: number, payload: BulkInvitePayload): Promise<{ status: number; results: BulkInviteRow[]; sendable?: number; remaining?: number | null; invited?: number }> {
  const r = await apiFetch(`/api/businesses/${id}/members/invite`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 422) return { status: 422, results: [], remaining: j.remaining ?? 0, sendable: j.sendable };
  if (!r.ok) throw new Error(j?.message || `HTTP ${r.status}`);
  return { status: r.status, ...(j.data || {}), results: j.data?.results || [] };
}

// role 'admin' 은 오너가 «오너 내려놓기» 할 때만(owner→admin) — 서버가 그 외엔 400
export async function updateMemberRole(id: number, memberId: number, role: 'owner' | 'member' | 'admin'): Promise<WorkspaceMember> {
  return unwrap(await apiFetch(`/api/businesses/${id}/members/${memberId}/role`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role }),
  }));
}

export async function removeMember(id: number, memberId: number): Promise<{ id: number; removed: boolean }> {
  return unwrap(await apiFetch(`/api/businesses/${id}/members/${memberId}`, { method: 'DELETE' }));
}

export async function getCueInfo(id: number): Promise<CueInfo> {
  return unwrap(await apiFetch(`/api/businesses/${id}/cue`));
}

export async function updateCue(id: number, payload: { mode?: 'auto' | 'draft'; paused?: boolean }): Promise<{ mode: string; paused: boolean }> {
  return unwrap(await apiFetch(`/api/businesses/${id}/cue`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }));
}
