// 첫날 기록 · «막힘 한 줄» 보내기 (docs/FIRST_DAY_DESIGN.md §7·§8). 받는 kind·meta 정본은 서버 services/onboardingEvents.
//   기록은 실패해도 화면을 막지 않는다. 적은 글·이름은 기록에 싣지 않는다.
import { apiFetch } from '../contexts/AuthContext';
import { nativePlatform } from './native';

export type OnboardingScreen = 'welcome' | 'setup' | 'menus' | 'first' | 'dashboard' | 'tasks' | 'invited';

export function recordOnboarding(kind: string, meta?: Record<string, unknown>, businessId?: number | null): void {
  void apiFetch('/api/onboarding-events', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
    body: JSON.stringify({ kind, surface: nativePlatform(), meta, business_id: businessId || undefined }),
  }).catch(() => { /* 기록만 — 화면과 무관 */ });
}

export async function sendStuckLine(screen: OnboardingScreen, line: string, businessId?: number | null): Promise<'ok' | 'rate' | 'failed'> {
  try {
    const r = await apiFetch('/api/stuck', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ screen, line, surface: nativePlatform(), business_id: businessId || undefined }),
    });
    return r.ok ? 'ok' : r.status === 429 ? 'rate' : 'failed';
  } catch { return 'failed'; }
}

// «같이 해 주세요» → /start-call 에 미리 채울 값. 한 번 읽으면 지운다(이 탭 안에서만).
const PREFILL_KEY = 'planq.startCall.prefill';
export interface StartCallPrefill { name?: string; email?: string; company?: string; focus?: string }
export function stashStartCallPrefill(v: StartCallPrefill): void {
  try { sessionStorage.setItem(PREFILL_KEY, JSON.stringify(v)); } catch { /* 못 남기면 빈 칸으로 */ }
}
export function takeStartCallPrefill(): StartCallPrefill {
  try {
    const raw = sessionStorage.getItem(PREFILL_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StartCallPrefill;
  } catch { return {}; }
}
export function clearStartCallPrefill(): void {
  try { sessionStorage.removeItem(PREFILL_KEY); } catch { /* 무시 */ }
}
