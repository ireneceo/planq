// 내 계정 > 보안이 부르는 주소 한 벌 — 본인 확인 창(StepUpDialog)은 apiFetch 가 저절로 띄우고, 닫으면 cancelled 로 돌아온다.
import { apiFetch } from '../../contexts/AuthContext';

export interface SecurityAnswer<T> { ok: boolean; cancelled: boolean; code: string; data: T | null }
export async function callSecurity<T = unknown>(path: string, method: 'POST' | 'DELETE' = 'POST', body: unknown = {}): Promise<SecurityAnswer<T>> {
  try {
    const r = await apiFetch(path, { method, headers: { 'Content-Type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => null);
    return { ok: r.ok, cancelled: j?.code === 'step_up_cancelled', code: j?.code || j?.message || '', data: j?.data ?? null };
  } catch { return { ok: false, cancelled: false, code: 'network', data: null }; }
}

export interface TwoFactor {
  on: boolean; on_at: string | null; can_set_up: boolean; totp: boolean; recovery_codes_left: number; recovery_codes_low: boolean;
  passkeys: { id: number; name: string; created_at: string; last_used_at: string | null }[];
}
export interface BackupEmail { id: number; email: string; usable_at: string }
export interface RecoveryAsk {
  id: number; name: string; email: string; workspace: string | null; asked_at: string; status: 'need_owner' | 'need_staff' | 'waiting'; ready_at: string | null;
  role: 'owner' | 'staff'; approvals: number; needed: number; can_approve: boolean;
}
export interface OwnRecovery { id: number; status: string; ready_at: string | null; asked_at: string }
