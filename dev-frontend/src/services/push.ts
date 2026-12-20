// Web Push 구독 관리 (사이클 J3).
// 흐름:
//   1) navigator.serviceWorker.register('/sw.js')
//   2) Notification.requestPermission()
//   3) GET /api/push/vapid-public-key
//   4) PushManager.subscribe({ applicationServerKey })
//   5) POST /api/push/subscribe (endpoint, keys, user_agent)
import { getDeviceProof } from './accounts';
import { apiFetch, getAccessToken } from '../contexts/AuthContext';
import { isNativeApp, isDesktopApp } from './native';
import { registerNative, unregisterNative } from './nativePush';
import { isIOSDevice } from '../utils/device';

// ★ 데스크탑 앱(Electron)에는 웹 푸시가 없다 — PushManager 객체는 있지만 subscribe 만 실패하는 «거짓 참» 이다.
//   알림은 앱이 켜져 있는 동안 소켓 → OS 알림(NotificationToaster)으로 온다(docs/DESKTOP_APP_DESIGN.md §3-5·6).
//   조용히 실패하지 않게 사유 'desktop_app' 을 돌려준다 — 화면이 그 사유로 안내 문구를 고른다.
const DESKTOP = { ok: false, reason: 'desktop_app' } as const;

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

export async function isPushSupported(): Promise<boolean> {
  if (isDesktopApp()) return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// self-healing #9 — iOS 는 홈화면에 추가한 standalone PWA 에서만 web push 가 동작.
//   Safari 탭에서는 구독/표시가 안 되므로, iOS + 비-standalone 이면 '홈화면 추가' 안내가 필요.
export function isStandalonePWA(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
  } catch { return false; }
}
export function isIOS(): boolean {
  return isIOSDevice(); // iPadOS 포함 — 판정은 utils/device 한 곳
}


// 구독 자동 신선도 유지 — web push 의 구조적 staleness 대응.
//   browser 의 endpoint 가 backend 와 일치해도(겉으론 정상) push service 가 silent drop 하는 stale 구독이 누적된다.
//   사용자에게 "껐다 켜기" 를 시키는 대신, 앱 사용 중 일정 주기(24h)마다 자동으로 구독을 재생성해 stale 을 청소.
//   박제: feedback_push_auto_resubscribe.md (운영 알림 미수신 미팅 누락 사고)
// ★ «이 기기에서는 알림 끔» (2026-12-21 · docs/MAC_APP_SWITCH_DESIGN.md E18) — 맥 앱을 쓰는 사람이 이 브라우저·PWA 의
//   알림만 끄면(카드 [이 웹앱 알림 끄기]) 자동 재구독(autoSubscribeIfPossible·syncPermissionOnFocus)이 되살리지 않는다.
//   사용자가 직접 알림 켜기(subscribe — 버튼)를 누르면 지운다. 기기(브라우저 프로필) 단위라 계정 접두 없이 localStorage.
const MUTED_HERE_KEY = 'planq_push_muted_here';
export function isPushMutedHere(): boolean {
  try { return localStorage.getItem(MUTED_HERE_KEY) === '1'; } catch { return false; }   // storage-ok: 브라우저 하나의 웹푸시 구독(출처당 1개 — 계정 공용)에 대한 값
}
/** 이 브라우저의 웹 푸시를 끄고 자동으로 다시 켜지지 않게 한다. 서버 구독 행도 지운다(unsubscribe 의 DELETE). */
export async function muteHere(): Promise<{ ok: boolean }> {
  try { localStorage.setItem(MUTED_HERE_KEY, '1'); } catch {   // storage-ok: 브라우저 하나의 구독 값(계정 공용)
    /* 저장 못 하면 다음 방문에 되살아날 수 있다 — 끄기는 한다 */ }
  const r = await unsubscribe().catch(() => ({ ok: false }));
  return { ok: !!r.ok };
}

const RESUB_KEY = 'planq:push:lastResub';
const RESUB_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24시간

function shouldForceResub(): boolean {
  try { return Date.now() - Number(localStorage.getItem(RESUB_KEY) || '0') > RESUB_INTERVAL_MS; }
  catch { return false; }
}
function markResubNow(): void {
  try { localStorage.setItem(RESUB_KEY, String(Date.now())); } catch { /* ignore */ }
}

// 최신 iOS/WebKit PWA push 불안정 대응 — 마지막 "수신" 시각 기록(SW 의 planq:push-received 메시지).
// 재부팅/업데이트 후 SW 가 push 를 못 받기 시작하는 보고된 케이스: 일정 기간 수신 0 + 구독 상태면
// stale 의심 → 앱 실행 시 자동 강제 재구독(사용자 재오픈/재설치 불필요).
const LAST_RECEIVE_KEY = 'planq:push:lastReceive';
const RECEIVE_STALE_MS = 3 * 24 * 60 * 60 * 1000; // 3일
export function markPushReceived(): void {
  try { localStorage.setItem(LAST_RECEIVE_KEY, String(Date.now())); } catch { /* ignore */ }
}
function receiveStale(): boolean {
  try {
    const last = Number(localStorage.getItem(LAST_RECEIVE_KEY) || '0');
    if (!last) return false; // 수신 기록 없음(신규) — 다른 경로(desync/24h)가 처리, 여기선 보류
    return Date.now() - last > RECEIVE_STALE_MS;
  } catch { return false; }
}

export async function getPushStatus(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (!await isPushSupported()) return 'unsupported';
  return Notification.permission;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js');
  } catch (e) {
    console.error('[push] SW register failed', e);
    return null;
  }
}

// 한 기기 여러 계정 — 브라우저 구독을 새로 받기 직전의 옛 기기 주소. 서버가 이 기기 다른 계정들의 구독을
//   새 주소로 옮긴다(안 옮기면 지금 계정만 새 주소로 가고, 다른 계정은 죽은 옛 주소에 남아 알림이 끊긴다 — 2026-11-12).
let carryFromEndpoint: string | null = null;
function rememberOldEndpoint(ep: string | null | undefined) { if (ep) carryFromEndpoint = ep; }

export async function subscribe(opts: { auto?: boolean } = {}): Promise<{ ok: boolean; reason?: string }> {
  // 자동 경로(재구독)는 «이 기기 알림 끔» 을 지키고, 사람이 누른 켜기만 표시를 지운다(E18)
  if (opts.auto && isPushMutedHere()) return { ok: false, reason: 'muted_here' };
  if (!opts.auto) { try { localStorage.removeItem(MUTED_HERE_KEY); } catch { /* ignore */ } }   // storage-ok: 브라우저 하나의 구독 값
  // 사이클 N+17 — logout 상태면 즉시 return. 로그인 페이지에서 401 무한 retry 회귀 차단.
  if (!getAccessToken()) return { ok: false, reason: 'not_authenticated' };
  // 네이티브 앱: 웹 push(SW/VAPID) 대신 APNs/FCM 등록. isPushSupported()는 SW 부재로 false 라 그 앞에 분기.
  if (isNativeApp()) return registerNative();
  if (isDesktopApp()) return { ...DESKTOP };
  if (!await isPushSupported()) return { ok: false, reason: 'unsupported' };

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: 'permission_denied' };

  // 최신 iOS 호환(점검 6) — pushManager.subscribe() 는 SW 가 ACTIVE 여야 안정 동작.
  // register() 직후 reg 는 아직 installing/waiting 일 수 있어, navigator.serviceWorker.ready
  // (활성화 완료된 registration)를 기다려 구독한다. register 는 idempotent (main.tsx 도 등록).
  await registerServiceWorker();
  const reg = await navigator.serviceWorker.ready.catch(() => null);
  if (!reg) return { ok: false, reason: 'sw_failed' };

  // VAPID 공개키
  const r = await apiFetch('/api/push/vapid-public-key');
  if (!r.ok) {
    const j = await r.json();
    return { ok: false, reason: j.message || 'vapid_unavailable' };
  }
  const { data } = await r.json();
  const applicationServerKey = urlBase64ToUint8Array(data.publicKey);

  // 기존 구독 정리 (있으면 server 갱신만)
  let sub = await reg.pushManager.getSubscription();
  // 기존 sub 가 invalid 한 경우 (p256dh 짧음 등 — SW 업데이트 사이 깨진 케이스) 강제 재구독.
  // backend 에서도 동일 검증하지만 client 측에서 미리 unsubscribe 해 endpoint 갱신 보장.
  if (sub) {
    const checkJson = sub.toJSON() as { keys?: { p256dh?: string; auth?: string } };
    const p = checkJson.keys?.p256dh || '';
    const a = checkJson.keys?.auth || '';
    if (p.length < 80 || a.length < 8) {
      console.warn('[push] invalid existing subscription detected — resubscribing');
      rememberOldEndpoint(sub.endpoint);
      await sub.unsubscribe().catch(() => null);
      sub = null;
    }
  }
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey as BufferSource,
      });
    } catch (e) {
      console.error('[push] subscribe failed', e);
      return { ok: false, reason: 'subscribe_failed' };
    }
  }

  const json = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  // 한 기기 여러 계정 — 이 기기 계정 묶음 증명(서버 서명). 없으면 서버가 종전처럼 다른 사람 구독을 만료한다.
  const deviceProof = await getDeviceProof().catch(() => null);
  const post = await apiFetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
      user_agent: navigator.userAgent,
      ...(deviceProof ? { device_proof: deviceProof } : {}),
      ...(carryFromEndpoint && carryFromEndpoint !== json.endpoint ? { previous_endpoint: carryFromEndpoint } : {}),
    }),
  });
  if (!post.ok) {
    const j = await post.json();
    return { ok: false, reason: j.message || 'register_failed' };
  }
  carryFromEndpoint = null;
  markResubNow();
  return { ok: true };
}

export async function unsubscribe(): Promise<{ ok: boolean; reason?: string }> {
  if (isNativeApp()) return unregisterNative();
  if (isDesktopApp()) return { ok: true }; // 구독이 애초에 없다
  if (!('serviceWorker' in navigator)) return { ok: true }; // already not supported
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return { ok: true };
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return { ok: true };
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  await apiFetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  return { ok: true };
}

export async function isSubscribed(): Promise<boolean> {
  if (isDesktopApp()) return false;
  if (!('serviceWorker' in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription();
  return !!sub;
}

// browser 의 PushSubscription.endpoint 가 backend 의 active row 에 존재하는지 검증.
// browser 에는 sub 가 있는데 backend 에 row 가 없는 desync (좀비 자동 expire, DB reset 등) 시 false.
// 박제: feedback_external_dispatch_validation.md (N+12 — push 무성공 회귀의 핵심 원인)
async function backendHasMatchingSub(): Promise<{ matched: boolean; browserEndpoint: string | null }> {
  if (!('serviceWorker' in navigator)) return { matched: false, browserEndpoint: null };
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return { matched: false, browserEndpoint: null };
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return { matched: false, browserEndpoint: null };
  try {
    const r = await apiFetch('/api/push/me');
    if (!r.ok) return { matched: false, browserEndpoint: sub.endpoint };
    const j = await r.json();
    const list: string[] = j?.data?.endpoints || [];
    return { matched: list.includes(sub.endpoint), browserEndpoint: sub.endpoint };
  } catch {
    // 네트워크 에러 — 보수적으로 matched=true 처리해 무한 재구독 루프 방지.
    return { matched: true, browserEndpoint: sub.endpoint };
  }
}

export async function sendTestPush(): Promise<{ sent: number; skipped?: string }> {
  const r = await apiFetch('/api/push/test', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
  const j = await r.json();
  return j.data || { sent: 0 };
}

// 자동 구독 시도 — 로그인 직후 한 번 호출.
//   granted  → 조용히 subscribe (이미 허락한 사용자)
//   default  → 7일에 1회 prompt (Slack 패턴, invasive 방지)
//   denied   → skip (NotificationSettings 에서 OS 권한 변경 안내)
const AUTO_PROMPT_KEY = 'planq:push:lastPrompt';
const PROMPT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 7일

export async function autoSubscribeIfPossible(): Promise<{ ok: boolean; reason?: string }> {
  // 사이클 N+17 — logout 상태 즉시 return (401 무한 retry 차단)
  if (!getAccessToken()) return { ok: false, reason: 'not_authenticated' };
  // 네이티브 앱: APNs/FCM 등록으로 위임 (아래 웹 SW/VAPID 경로 skip).
  if (isNativeApp()) return registerNative();
  if (isDesktopApp()) return { ...DESKTOP };
  if (!(await isPushSupported())) return { ok: false, reason: 'unsupported' };
  if (isPushMutedHere()) return { ok: false, reason: 'muted_here' };

  const perm = Notification.permission;
  if (perm === 'denied') return { ok: false, reason: 'permission_denied' };

  if (perm === 'granted') {
    // browser sub 존재만으로 'already_subscribed' 끝내면 backend desync 시 영영 재구독 안 됨.
    // backend 에 endpoint row 가 실제 있는지 비교 → 미스매치면 browser sub 해제 후 재구독.
    // 박제: N+12 dev PushLog total=17, sent=0, skipped=12("no_subs") 회귀.
    if (await isSubscribed()) {
      const check = await backendHasMatchingSub();
      // matched 여도 24h 경과(shouldForceResub) 또는 3일+ 수신 0(receiveStale) 이면 강제 재구독.
      //   receiveStale: 재부팅/업데이트 후 SW 가 push 못 받기 시작한 케이스 자동 복구 (보고된 iOS 버그).
      if (check.matched && !shouldForceResub() && !receiveStale()) return { ok: true, reason: 'already_subscribed' };
      // desync(미스매치)/신선도 만료/수신 stale — browser sub 해제 후 subscribe() 가 깨끗하게 재등록
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const s = reg ? await reg.pushManager.getSubscription() : null;
        if (s) { rememberOldEndpoint(s.endpoint); await s.unsubscribe(); }
        console.warn('[push] backend desync — resubscribing', { browserEndpoint: check.browserEndpoint });
      } catch { /* unsubscribe 실패 무시 — subscribe() 가 재시도 */ }
    }
    return await subscribe({ auto: true });
  }

  // default — 권한 미결정.
  // 최신 iOS 호환(점검 5): requestPermission() 은 사용자 제스처(클릭) 안에서만 동작.
  //   autoSubscribe 는 mount 시 자동 호출(비-제스처)이라 iOS 에서 requestPermission 하면 무시/실패.
  //   iOS 는 PushPromptBanner / InstallPromptBanner / NotificationSettings 의 '알림 받기' 버튼(클릭)이 처리.
  if (isIOS()) return { ok: false, reason: 'ios_needs_gesture' };
  // 비-iOS(데스크탑/안드로이드): 7일 1회 자동 prompt (Slack 패턴)
  try {
    const last = Number(localStorage.getItem(AUTO_PROMPT_KEY) || '0');
    if (Date.now() - last < PROMPT_INTERVAL_MS) {
      return { ok: false, reason: 'recently_prompted' };
    }
    localStorage.setItem(AUTO_PROMPT_KEY, String(Date.now()));
  } catch { /* localStorage 비활성 환경 무시 */ }

  return await subscribe({ auto: true });
}

// 권한 동기화 — 사용자가 OS/브라우저 설정에서 알림 권한 OFF 했을 때 backend 좀비 endpoint 정리.
// 페이지 focus 복귀 시 호출.
//   denied → backend 의 sub 도 자동 unsubscribe (좀비 차단)
//   granted → backend desync 검증 후 미스매치면 재구독 (N+12 회귀 자동 복구)
export async function syncPermissionOnFocus(): Promise<void> {
  if (!('serviceWorker' in navigator) || typeof Notification === 'undefined') return;
  // 사이클 N+17 — logout 상태 (accessToken null) 면 즉시 return.
  // 로그인 페이지에서 focus/visibility 시 push subscribe → 401 → refresh → 401 → 무한 retry 회귀 차단.
  if (!getAccessToken()) return;
  const perm = Notification.permission;
  if (perm === 'denied') {
    const subbed = await isSubscribed().catch(() => false);
    if (!subbed) return;
    await unsubscribe().catch(() => null);
    return;
  }
  if (perm === 'granted') {
    if (isPushMutedHere()) return;   // 이 기기 알림 끔 — 되살리지 않는다(E18)
    // browser 에 sub 가 있는데 backend 에 없거나(desync), 신선도 만료(24h) 면 자동 재구독. 사용자 액션 불필요.
    const check = await backendHasMatchingSub().catch(() => ({ matched: true, browserEndpoint: null }));
    if (!check.matched || shouldForceResub() || receiveStale()) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const s = reg ? await reg.pushManager.getSubscription() : null;
        if (s) { rememberOldEndpoint(s.endpoint); await s.unsubscribe(); }
      } catch { /* ignore */ }
      await subscribe({ auto: true }).catch(() => null);
    }
  }
}

// App 진입 1회 + focus/visibility 시 등록 — main.tsx 또는 App.tsx 에서 한 번만 호출
let permissionSyncBound = false;
export function bindPermissionSync(): void {
  if (permissionSyncBound) return;
  permissionSyncBound = true;
  const handler = () => { void syncPermissionOnFocus(); };
  window.addEventListener('focus', handler);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') handler();
  });
  // SW 가 구독 만료/교체 감지 시(pushsubscriptionchange) 재구독 요청 — 토큰 보유한 client 가 처리.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
      if (e.data && e.data.type === 'planq:resubscribe-needed') {
        rememberOldEndpoint(typeof e.data.old_endpoint === 'string' ? e.data.old_endpoint : null);
        void subscribe({ auto: true });
      }
      // SW 가 push 를 실제 수신할 때마다 시각 기록 → receiveStale 판정 기준 (수신 끊김 자동 감지).
      if (e.data && e.data.type === 'planq:push-received') markPushReceived();
    });
  }
  // 첫 1회 — 앱 진입 시점
  setTimeout(handler, 2000);
}

/** 로그아웃할 때 서버에 «이 기기» 를 알려 그 계정 × 이 기기 푸시 행만 지우게 한다(다른 계정 푸시는 그대로). */
export async function currentPushTarget(): Promise<{ endpoint?: string; native?: { kind: 'apns' | 'fcm'; token: string } }> {
  try {
    if (isNativeApp()) {
      const n = await import('./nativePush');
      const t = n.nativePushTarget();
      return t ? { native: t } : {};
    }
    if (!('serviceWorker' in navigator)) return {};
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? { endpoint: sub.endpoint } : {};
  } catch { return {}; }
}
