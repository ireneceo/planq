// 첫날 3단계(/first) 판정 — 한 곳 (2026-12-30 · docs/FIRST_DAY_DESIGN.md §3).
//   지금 워크스페이스의 대표 ∧ first_request = pending 일 때만. 값은 서버(/me)가 싣고 판정은 여기서만 한다.
//   옛 워크스페이스(NULL)·멤버·고객·관리자·고정 탭(다른 워크스페이스 링크)은 절대 안 간다.
//   시작 목적지(/work-check 처럼 가입 입구가 정한 곳)로 가는 길은 막지 않는다 — 다음에 앱을 열 때 뜬다.
import { isSignupStartPath } from './welcomeGate';
import type { NavPrefs } from '../config/navPrefs';

interface MinimalUser { business_role?: string | null; first_request?: string | null; view_pinned?: boolean; nav_prefs?: NavPrefs | null }

export const FIRST_PATH = '/first';
export const PICK_PATH = '/first/menus';

// «나중에» 를 서버에 못 남긴 때 — 이 창에서는 다시 보내지 않는다(안 그러면 /first 로 되돌아와 빠져나갈 길이 없다)
const HOLD_KEY = 'planq_first_hold';
export const holdFirst = () => { try { sessionStorage.setItem(HOLD_KEY, '1'); } catch { /* 저장소가 막힌 창 */ } };
const held = () => { try { return sessionStorage.getItem(HOLD_KEY) === '1'; } catch { return false; } };

export function needsFirst(user: MinimalUser | null | undefined, pathname?: string): boolean {
  if (!user || user.view_pinned || isSignupStartPath(pathname) || held()) return false;
  return user.business_role === 'owner' && user.first_request === 'pending';
}

// ── 쓸 기능 고르기(/first/menus · 2026-12-31) — 첫날 3단계 바로 앞. 표시(pick)는 서버가 새 워크스페이스를 만들 때만 심어,
//    이미 가입한 곳에는 없다. 합류한 직원에게도 없다.
const PICK_HOLD_KEY = 'planq_pick_hold';   // «전부 켜기» 를 서버에 못 남긴 때 — 이 창에서는 다시 보내지 않는다
export const holdPick = () => { try { sessionStorage.setItem(PICK_HOLD_KEY, '1'); } catch { /* 저장소가 막힌 창 */ } };
const pickHeld = () => { try { return sessionStorage.getItem(PICK_HOLD_KEY) === '1'; } catch { return false; } };

export function needsPick(user: MinimalUser | null | undefined, pathname?: string): boolean {
  if (!user || user.view_pinned || isSignupStartPath(pathname) || pickHeld()) return false;
  return user.business_role === 'owner' && !!user.first_request && user.nav_prefs?.pick === 'pending';
}

/** 고르기를 끝낸 뒤 가는 곳 — 첫 부탁을 이미 끝냈거나 «나중에» 했으면 대시보드 */
export const afterPickPath = (user: MinimalUser | null | undefined): string => (user?.first_request === 'pending' ? FIRST_PATH : '/dashboard');

/** 첫날 흐름이 있는 워크스페이스(새로 만든 곳 — first_request 가 있음)의 직원인가. 이미 쓰던 곳은 NULL 이라 늘 거짓이다. */
export function inFirstDayWorkspace(user: MinimalUser | null | undefined): boolean {
  return !!user?.first_request && ['owner', 'admin', 'member'].includes(String(user.business_role));
}
