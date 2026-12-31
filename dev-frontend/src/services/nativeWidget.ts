// 아이폰 위젯 열쇠 — 앱(로그인된 웹뷰)이 위젯 확장에 «오늘 요약» 을 읽을 열쇠를 건넨다 (2026-12-08 · docs/IOS_WIDGET_DESIGN.md)
//
//   위젯 확장은 앱과 다른 프로세스라 앱의 로그인(HttpOnly refresh 쿠키)을 쓰지 못한다. 그래서 서버가 위젯 전용 열쇠
//   (planq_wgt_…, 요약 + «완료 체크» 단추가 있는 앱이면 내 업무 완료·확인 요청)를 주고, 앱이 iOS 키체인(같은 팀 공유 그룹 · 이 기기에서만)에 넣는다.
//   iOS 플러그인: ios/App/App/WidgetBridgePlugin.swift (setCredential / clearCredential / getCredentialInfo / getDeviceId / reload)
//
//   ★ 로그아웃이 되는 모든 길에서 키체인을 비운다(Fable 필수 2) — 일반 로그아웃·refresh 401 강제 로그아웃은 user=null 이 되는 순간
//     syncWidgetCredential(null) 이, 계정 전환·로그아웃은 그 전에 revokeWidgetOnServer() 로 서버 열쇠도 끊는다(옛 JWT 가 살아 있을 때).
//   ★ 아이폰 앱이 아니면 아무것도 하지 않는다(웹·안드로이드·데스크탑).
import { nativePlatform } from './native';

interface WidgetCredentialInfo { userId?: number; businessId?: number; issuedAt?: number; origin?: string; act?: boolean }
interface WidgetBridgePlugin {
  setCredential(o: { token: string; origin: string; userId: number; businessId: number; businessName: string; issuedAt: number; act: boolean }): Promise<void>;
  clearCredential(): Promise<void>;
  getCredentialInfo(): Promise<WidgetCredentialInfo>;
  /** 2026-12-31 뒤 빌드만 있다 — 옛 빌드에서 부르면 거부된다(잡아서 false) */
  getCapabilities(): Promise<{ act?: boolean }>;
  getDeviceId(): Promise<{ deviceId: string }>;
  reload(): Promise<void>;
}

// @capacitor/core 는 native.ts 밖에서 static import 하지 않는다(guard-native-release) — nativeShare 와 같은 지연 등록
// ★ 플러그인 객체를 async 함수에서 그대로 돌려주지 않는다(oauth.ts 와 같은 함정) — Capacitor 프록시는 아무 속성이나 함수로 답해
//   `then` 까지 있는 것처럼 보여 await 가 그것을 부른다: 끝나지 않는 await + «plugin is not implemented» 처리 안 된 거부
//   (2026-12-09 밤 순찰 phone-app 전 화면 pageerror). 그래서 상자({ p })에 담아 돌려준다.
//   위젯 플러그인이 없는 옛 앱 빌드(1.0.1 까지)는 isPluginAvailable 로 걸러 아무것도 안 한다.
let plugin: { p: WidgetBridgePlugin } | null = null;
const getPlugin = async (): Promise<{ p: WidgetBridgePlugin } | null> => {
  if (nativePlatform() !== 'ios') return null;
  if (!plugin) {
    const { Capacitor, registerPlugin } = await import('@capacitor/core');
    if (!Capacitor.isPluginAvailable('WidgetBridge')) return null;
    plugin = { p: registerPlugin<WidgetBridgePlugin>('WidgetBridge') };
  }
  return plugin;
};

const STAFF = ['owner', 'admin', 'member'];
const REISSUE_MS = 24 * 3600 * 1000;   // 서버 만료 30일 — 앱을 열 때 하루 지났으면 새로 받는다

interface WidgetUser { id: number | string; business_id?: number | null; business_role?: string | null }
interface SyncRequest { user: WidgetUser | null; token: string | null; force: boolean; gen: number }

// 요청은 버리지 않고 «마지막 것» 을 이어서 돈다(Fable 완료 검증 차단 2) — 발급 중에 로그아웃이 오면
//   늦게 끝난 발급이 키체인에 열쇠를 넣지 않게, 넣기 직전에 «아직 마지막 요청인가» 를 다시 본다.
let gen = 0;
let pending: SyncRequest | null = null;
let running: Promise<void> | null = null;
const isLatest = (r: SyncRequest) => r.gen === gen;

async function runOne(p: WidgetBridgePlugin, req: SyncRequest): Promise<void> {
  const { user, token } = req;
  const uid = user ? Number(user.id) : 0;
  const bid = user?.business_id ? Number(user.business_id) : 0;
  if (!uid || !bid || !token || !STAFF.includes(String(user?.business_role || ''))) {
    await p.clearCredential().catch(() => {});
    return;
  }
  // 이 앱의 위젯에 «완료 체크» 단추가 있나. 있는데 저장된 열쇠가 그 전 것(읽기만)이면 하루를 기다리지 않고 다시 받는다.
  //   info.act = «단추용으로 받아 둔 열쇠» — 서버 스위치가 꺼져 읽기만 받았어도 true 로 적는다(켤 때마다 다시 받지 않게, 다음 하루 갱신 때 풀린다).
  const act = await p.getCapabilities().then((c) => c?.act === true).catch(() => false);
  const info = await p.getCredentialInfo().catch(() => ({} as WidgetCredentialInfo));
  const fresh = info.userId === uid && info.businessId === bid && info.origin === window.location.origin
    && typeof info.issuedAt === 'number' && Date.now() - info.issuedAt < REISSUE_MS
    && (!act || info.act === true);
  if (fresh && !req.force) return;
  const { deviceId } = await p.getDeviceId();
  const r = await fetch('/api/widget/token', {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ business_id: bid, device_id: deviceId, ...(act ? { act: true } : {}) }),
  });
  if (!isLatest(req)) return;   // 그 사이 로그아웃·전환 — 이 결과는 버린다(다음 요청이 맞춘다)
  if (!r.ok) {
    // 403(멤버 아님·워크스페이스 없음)이면 옛 열쇠도 쓸모없다 — 비운다. 그 밖(429·5xx·네트워크)은 다음 복귀 때 다시(옛 열쇠·캐시는 그대로).
    if (r.status === 403) await p.clearCredential().catch(() => {});
    return;
  }
  const j = await r.json();
  const d = j?.data;
  if (!d?.token || !isLatest(req)) return;
  await p.setCredential({
    token: d.token, origin: window.location.origin, userId: uid, businessId: bid,
    businessName: String(d.business?.name || ''), issuedAt: Date.now(), act,
  });
}

/**
 * 지금 로그인 상태에 맞춰 위젯 열쇠를 맞춘다. user 가 없거나 직원 멤버가 아니면 키체인을 비운다.
 * ★ 부르는 쪽은 **세션 복원이 끝난 뒤에만** 부른다(복원 전 user=null 로 부르면 켤 때마다 열쇠를 지운다 — AuthContext isLoading).
 * 같은 사람·같은 워크스페이스·하루 안이면 아무것도 안 한다. 실패는 삼킨다 — 다음 앱 복귀 때 다시 한다.
 */
export function syncWidgetCredential(user: WidgetUser | null, token: string | null, opts: { force?: boolean } = {}): Promise<void> {
  if (nativePlatform() !== 'ios') return Promise.resolve();
  gen += 1;
  pending = { user, token, force: !!opts.force, gen };
  if (running) return running;
  running = (async () => {
    const p = (await getPlugin())?.p ?? null;
    while (pending) {
      const req = pending;
      pending = null;
      if (!p) continue;
      try { await runOne(p, req); } catch { /* 다음 복귀 때 다시 */ }
    }
  })().finally(() => { running = null; });
  return running;
}

/**
 * 로그아웃·계정 전환 **직전**(옛 JWT 가 살아 있을 때) — 서버의 이 기기 열쇠를 끊고 키체인을 비운다.
 * 서버 호출이 실패해도 키체인은 비운다(열쇠는 30일 뒤 만료 · 비밀번호 재설정 때 회수).
 */
export async function revokeWidgetOnServer(token: string | null): Promise<void> {
  const p = (await getPlugin())?.p;
  if (!p) return;
  gen += 1;          // 진행 중인 발급이 끝나도 키체인에 넣지 않게
  pending = null;
  try {
    if (token) {
      const { deviceId } = await p.getDeviceId();
      await fetch('/api/widget/token', {
        method: 'DELETE', credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ device_id: deviceId }),
      }).catch(() => {});
    }
  } catch { /* 키체인은 아래에서 비운다 */ }
  await p.clearCredential().catch(() => {});
}

/** 이 앱 빌드에 위젯이 들어 있나(아이폰 앱만 참) — «위젯 놓기» 안내용. */
export async function hasIosWidget(): Promise<boolean> {
  return !!(await getPlugin().catch(() => null));
}
