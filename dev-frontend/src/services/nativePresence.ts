// 뒤에서 하는 사무실 도착 확인 — 앱(로그인된 웹뷰)이 폰에 «확인 열쇠» 를 건넨다 (2026-12-23 · docs/ATTENDANCE_ARRIVAL_DESIGN.md §9)
//
//   폰이 뒤에서(안드로이드 주기 작업 · 아이폰 백그라운드 새로고침) 서버에 «여기 있어요» 를 보내고, 사무실인지는 서버가 접속 주소로 가린다.
//   열쇠(planq_prs_…)로 열리는 것은 POST /api/widget/presence 하나 — 업무 내용은 못 읽는다. 위젯 열쇠(nativeWidget.ts)와 따로다.
//   도착 알림이 꺼진 워크스페이스·대상이 아닌 사람은 서버가 409 로 열쇠를 주지 않는다 → 폰은 아무것도 하지 않는다.
//   네이티브: android/…/PresenceCheckPlugin.java · ios/App/App/PresenceCheck.swift (이 플러그인이 없는 옛 앱·웹은 아무 일도 안 함)
import { nativePlatform } from './native';

export interface PresenceInfo { phone?: boolean; userId?: number; businessId?: number; issuedAt?: number; origin?: string; deviceId?: string }
interface PresencePlugin {
  getInfo(): Promise<PresenceInfo>;
  configure(o: { token: string; origin: string; userId: number; businessId: number }): Promise<void>;
  clear(): Promise<void>;
}
interface PresenceUser { id: number | string; business_id?: number | null; business_role?: string | null }
interface SyncRequest { user: PresenceUser | null; token: string | null; gen: number }

/** 폰의 확인이 켜졌거나 꺼졌다 — 1회 안내 카드(ArrivalCheckNotice)가 듣는다. */
export const PRESENCE_CHANGED = 'planq:presence-changed';

// 플러그인 프록시를 async 로 그대로 돌려주지 않는다 — nativeWidget.ts 의 같은 줄 설명 참고(then 함정)
let plugin: { p: PresencePlugin } | null = null;
const getPlugin = async (): Promise<{ p: PresencePlugin } | null> => {
  const os = nativePlatform();
  if (os !== 'ios' && os !== 'android') return null;
  if (!plugin) {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isPluginAvailable('PresenceCheck')) return null;
    plugin = { p: registerPlugin<PresencePlugin>('PresenceCheck') };
  }
  return plugin;
};

const STAFF = ['owner', 'admin', 'member'];
const REISSUE_MS = 24 * 3600 * 1000;
const DENIED_MS = 3600 * 1000;   // 대상이 아니라는 답은 1시간 기억 — 앱을 앞으로 올릴 때마다 묻지 않게
const denied = new Map<string, number>();

// 줄 세우기는 nativeWidget.ts 와 같다 — 마지막 요청만 뜻이 있고, 늦게 끝난 발급이 로그아웃 뒤 열쇠를 넣지 않는다
let gen = 0;
let pending: SyncRequest | null = null;
let running: Promise<void> | null = null;
const changed = () => { window.dispatchEvent(new Event(PRESENCE_CHANGED)); };

async function runOne(p: PresencePlugin, req: SyncRequest): Promise<void> {
  const uid = req.user ? Number(req.user.id) : 0;
  const bid = req.user?.business_id ? Number(req.user.business_id) : 0;
  const info = await p.getInfo();
  const drop = async () => { if (info.userId) { await p.clear(); changed(); } };
  if (!uid || !bid || !req.token || !STAFF.includes(String(req.user?.business_role || ''))) { await drop(); return; }
  if (!info.phone || !info.deviceId) return;
  const same = info.userId === uid && info.businessId === bid && info.origin === window.location.origin;
  if (same && typeof info.issuedAt === 'number' && Date.now() - info.issuedAt < REISSUE_MS) return;
  // 사람·워크스페이스가 바뀌었다 — 새 열쇠를 받지 못하더라도 옛 곳의 확인은 멈춘다
  if (!same) await drop();
  const key = `${uid}:${bid}`;
  if (Date.now() - (denied.get(key) || 0) < DENIED_MS) return;
  const r = await fetch('/api/widget/token', {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${req.token}` },
    body: JSON.stringify({ business_id: bid, device_id: info.deviceId, purpose: 'presence' }),
  });
  if (req.gen !== gen) return;
  if (r.status === 409 || r.status === 403) { denied.set(key, Date.now()); await p.clear(); changed(); return; }
  if (!r.ok) return;   // 429·5xx·네트워크 — 다음 복귀 때 다시
  const d = (await r.json())?.data;
  if (!d?.token || req.gen !== gen) return;
  await p.configure({ token: d.token, origin: window.location.origin, userId: uid, businessId: bid });
  changed();
}

/** 지금 로그인 상태에 맞춘다. ★ 세션 복원이 끝난 뒤에만 부른다(AuthContext isLoading). 실패는 삼키고 다음 앱 복귀 때 다시. */
export function syncPresence(user: PresenceUser | null, token: string | null): Promise<void> {
  gen += 1;
  pending = { user, token, gen };
  if (running) return running;
  running = (async () => {
    const p = (await getPlugin())?.p ?? null;
    while (pending) {
      const req: SyncRequest = pending;
      pending = null;
      if (!p) continue;
      try { await runOne(p, req); } catch { /* 다음 복귀 때 다시 */ }
    }
  })().finally(() => { running = null; });
  return running;
}

/** 로그아웃·계정 전환 직전(옛 JWT 가 살아 있을 때) — 서버의 이 기기 열쇠를 끊고 폰의 확인을 끈다. 서버가 실패해도 폰은 끈다. */
export async function revokePresenceOnServer(token: string | null): Promise<void> {
  const p = (await getPlugin())?.p;
  if (!p) return;
  gen += 1;
  pending = null;
  try {
    const { deviceId } = await p.getInfo();
    if (token && deviceId) {
      await fetch('/api/widget/token', {
        method: 'DELETE', credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ device_id: deviceId }),
      });
    }
  } catch { /* 폰은 아래에서 끈다 */ }
  await p.clear().catch(() => {});
  changed();
}

/** 이 폰이 지금 이 사람·이 워크스페이스로 뒤에서 확인하고 있나. */
export async function presenceActive(userId: number, businessId: number): Promise<boolean> {
  try {
    const p = (await getPlugin())?.p;
    if (!p) return false;
    const i = await p.getInfo();
    return i.userId === userId && i.businessId === businessId;
  } catch { return false; }
}
