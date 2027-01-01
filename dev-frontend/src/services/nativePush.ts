// 네이티브 푸시 (APNs/FCM) 등록 — Capacitor 앱 전용 (MOBILE_APP_DESIGN §5.4).
//   웹 push(services/push.ts)의 네이티브 대응. isNativeApp() 일 때만 push.ts 가 이리로 위임.
//   @capacitor/push-notifications 는 dynamic import — 웹 번들에 eager 로드되지 않음.
import { apiFetch, getAccessToken } from '../contexts/AuthContext';
import { nativePlatform } from './native';
import { journalTap, journalArrived } from './navDiag';
import { getDeviceProof, getCurrentAccountId, switchAccount } from './accounts';

let bound = false;
// device token 을 localStorage 에 영속 — 세션 재시작 후에도 unregisterNative(알림 끄기) 가능.
const TOKEN_KEY = 'planq:native:pushToken';
function setLastToken(t: string) { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ } }
function getLastToken(): string | null { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
function clearLastToken() { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } }

const kindOf = (): 'apns' | 'fcm' => (nativePlatform() === 'ios' ? 'apns' : 'fcm');

/** 이 기기의 앱 푸시 토큰(로그아웃 때 그 계정 × 이 기기 행만 지우게) */
export function nativePushTarget(): { kind: 'apns' | 'fcm'; token: string } | null {
  const t = getLastToken();
  return t ? { kind: kindOf(), token: t } : null;
}

// 이 기기가 지금 보는 워크스페이스 — 서버가 앱 아이콘 숫자를 화면과 같은 식으로 세려면 알아야 한다
//   (기기마다 다르게 고를 수 있고 그 값은 이 기기에만 있다 · docs/BADGE_SYNC_PUSH_DESIGN.md §2).
//   아직 토큰이 없으면 값만 기억해 두고, 등록할 때(subscribe-native) 같이 싣는다.
let viewBusinessId: number | null | undefined;
export async function reportNativeScope(businessId: number | null): Promise<void> {
  viewBusinessId = businessId;
  const target = nativePushTarget();
  if (!target || !getAccessToken()) return;
  try {
    await apiFetch('/api/push/native-scope', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: target.kind, device_token: target.token, view_business_id: businessId }),
    });
  } catch { /* 다음 부팅·전환 때 다시 알린다 */ }
}

// 앱 실행 시 호출 — 권한 요청 → 토큰 등록 → backend subscribe-native.
//   register() 는 매 호출 안전(토큰 변동 시 registration 이벤트 재발화 → subscribe-native 가 upsert).
//   웹의 24h 재구독/stale 로직에 해당하는 별도 처리 불필요(APNs/FCM 토큰은 안정적).
export async function registerNative(): Promise<{ ok: boolean; reason?: string }> {
  if (!getAccessToken()) return { ok: false, reason: 'not_authenticated' };
  let PushNotifications;
  try {
    ({ PushNotifications } = await import('@capacitor/push-notifications'));
  } catch {
    return { ok: false, reason: 'plugin_unavailable' };
  }

  let perm = await PushNotifications.checkPermissions();
  // ★ 2026-09-10 — `granted` 여도 **한 번은 요청을 통과시킨다.**
  //   iOS 의 옵션 집합(alert/sound/badge)은 최초 인증 때 고정되고, `checkPermissions` 는
  //   `authorizationStatus` 만 돌려주므로 **소리 없이 granted 인 상태를 우리는 구별할 수 없다.**
  //   여태는 granted 면 건너뛰어서, 다른 플러그인이 세운 좁은 인증(배지만)을 넓힐 기회가 없었다.
  //   이미 인증된 기기에서는 프롬프트 없이 즉시 반환되므로(Apple 규정) 부작용이 없다.
  //   이 호출이 플러그인 구현 `requestAuthorization([.alert, .sound, .badge])` 하나뿐인 정본이다.
  if (perm.receive !== 'denied') {
    perm = await PushNotifications.requestPermissions().catch(() => perm);
  }
  if (perm.receive !== 'granted') return { ok: false, reason: 'permission_denied' };

  if (!bound) {
    bound = true;
    // 토큰 수신 → backend 등록 (토큰 변동 시 재발화 → upsert).
    await PushNotifications.addListener('registration', async (token) => {
      // 토큰이 바뀌었으면 옛 토큰을 같이 보낸다 — 서버가 이 기기 다른 계정들의 구독을 새 토큰으로 옮긴다(2026-11-12).
      const prevToken = getLastToken();
      setLastToken(token.value);
      try {
        const { Device } = await import('@capacitor/device');
        const info = await Device.getInfo().catch(() => null);
        const deviceProof = await getDeviceProof().catch(() => null);
        await apiFetch('/api/push/subscribe-native', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: kindOf(),
            device_token: token.value,
            device_name: info ? `${info.manufacturer ?? ''} ${info.model}`.trim() : undefined,
            // 한 기기 여러 계정 — 이 기기 계정 묶음 증명(서버 서명 60초, services/accounts)
            ...(deviceProof ? { device_proof: deviceProof } : {}),
            ...(viewBusinessId !== undefined ? { view_business_id: viewBusinessId } : {}),
            ...(prevToken && prevToken !== token.value ? { previous_device_token: prevToken } : {}),
          }),
        });
      } catch (e) {
        console.error('[nativePush] subscribe-native failed', e);
      }
    });
    await PushNotifications.addListener('registrationError', (e) => {
      console.error('[nativePush] registration error', e);
    });
    // 포그라운드 도착 — 포그라운드도 OS 배너로 표시한다(config presentationOptions: badge/sound/alert). 인앱 토스터는 네이티브에서 마운트 안 함 → no-op.
    await PushNotifications.addListener('pushNotificationReceived', () => { /* in-app toaster handles */ });
    // 알림 탭 — payload custom key 'link'(상대경로) 로 SPA 네비게이트 (NativeBridge 가 수신).
    await PushNotifications.addListener('pushNotificationActionPerformed', handleTap);
  }

  // Android: FCM notification 이 지정하는 채널(fcm_sender.js channel_id 'planq_default')을 생성.
  //   채널 미존재 시 Android 8+ 에서 알림이 표시되지 않음 (M-6). iOS 는 no-op.
  if (nativePlatform() === 'android') {
    try {
      await PushNotifications.createChannel({
        id: 'planq_default',
        name: 'PlanQ',
        description: 'PlanQ 알림',
        importance: 5, // HIGH — heads-up
        visibility: 1,
      });
    } catch { /* iOS/미지원 무시 */ }
  }

  await PushNotifications.register(); // → registration 이벤트로 토큰 수신
  return { ok: true };
}

// 구독 해지 — 저장된 토큰으로 backend DELETE (앱에서 알림 끄기).
export async function unregisterNative(): Promise<{ ok: boolean }> {
  const token = getLastToken();
  if (!token) return { ok: true };
  try {
    await apiFetch('/api/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: kindOf(), device_token: token }),
    });
  } catch { /* ignore */ }
  clearLastToken();
  return { ok: true };
}

// 네이티브 푸시 권한/등록 상태 (NotificationSettings 용).
export async function nativePushStatus(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const p = await PushNotifications.checkPermissions();
    if (p.receive === 'granted') return 'granted';
    if (p.receive === 'denied') return 'denied';
    return 'prompt';
  } catch { return 'unknown'; }
}

/**
 * 한 기기 여러 계정 — 다른 계정에 온 알림(링크에 pq_as=<계정>)이면 그 계정으로 바꾼 뒤 같은 자리로 다시 부팅한다.
 *   지금 계정을 아직 모르면(콜드 스타트) false — 보관해 두었다가 takeDeepLinkTarget 이 다시 본다.
 *   웹 알림은 SW 가 주소로 새로 열어 AccountSyncGuard 가 받는다(같은 pq_as 계약).
 */
function hopAccountFor(link: string): boolean {
  const m = /[?&]pq_as=(\d+)/.exec(link);
  if (!m) return false;
  const want = Number(m[1]);
  const now = getCurrentAccountId();
  if (!now || want === now) return false;
  const clean = link.replace(/([?&])pq_as=\d+&?/, '$1').replace(/[?&]$/, '');
  void switchAccount(want, { next: clean });
  return true;
}

/** 알림 탭 처리 — 앱이 아직 라우팅할 준비가 안 됐으면 링크를 보관해 두고, NativeBridge 가 mount 때 소비한다. */
export const PENDING_PUSH_LINK_KEY = 'planq_pending_push_link';
function handleTap(action: { notification?: { data?: unknown } }) {
  const data = action.notification?.data as Record<string, unknown> | undefined;
  const link = (typeof data?.link === 'string' ? data.link : '') || '';
  if (!link) return;
  journalTap(link);   // «연결 안 됨» 추적 — 다음 문서가 도착 못 한 탭을 보고한다(services/navDiag)
  if (hopAccountFor(link)) return;
  // ★ 콜드 스타트 — 앱이 꺼진 상태에서 알림을 누르면 이 이벤트가 라우터보다 먼저 온다.
  //   여태는 그대로 dispatch 해서 아무도 못 듣고 링크가 사라졌고, 앱은 기본 화면(확인필요)으로
  //   떨어졌다(Irene: "Q mail 알림 눌렀더니 확인필요로 가버려", 2026-08-25).
  //   보관해 두면 NativeBridge 가 mount 직후 꺼내 이동한다.
  try { sessionStorage.setItem(PENDING_PUSH_LINK_KEY, link); } catch { /* 무시 */ }
  window.dispatchEvent(new CustomEvent('planq:navigate', { detail: { path: link } }));
}

/**
 * 지금 가려는 알림 목적지 — 보관(콜드 스타트) 중이거나 NativeBridge 가 이동 중인 것.
 *   ★ 앱 루트(/)의 네이티브 리다이렉트는 로그인 사용자를 /inbox(확인필요)로 보낸다. 알림으로 켜진
 *     순간에도 그렇게 하면 «확인필요 → … → 메일» 이 차례로 보인다(#431). 리다이렉트가 이 값을 먼저 본다.
 *   이동 중 표시는 15초만 믿는다(도착 확인이 안 와도 영영 붙들지 않게).
 */
let inflightDeepLink: { path: string; at: number } | null = null;
export function markDeepLinkInflight(path: string | null): void {
  inflightDeepLink = path ? { path, at: Date.now() } : null;
}
/** 도착했으면 같은 목적지의 보관값도 지운다 — 앱이 켜진 상태의 알림 탭은 보관과 이동을 둘 다 해서
 *  보관값이 남았다가, 나중에 `/` 로 들어오는 순간 지난 알림 자리로 끌려갔다(Fable 2026-09-26 관찰). */
export function markDeepLinkArrived(path: string): void {
  inflightDeepLink = null;
  journalArrived(path);
  try { if (sessionStorage.getItem(PENDING_PUSH_LINK_KEY) === path) sessionStorage.removeItem(PENDING_PUSH_LINK_KEY); } catch { /* 무시 */ }
}
// 루트(/)는 목적지가 아니다 — 서버는 링크 없는 알림에 '/' 를 넣어 보낸다(apns/fcm sender·notification_link).
//   그 값을 루트 리다이렉트가 받으면 `/` → `/` 로 제자리에 멈춰 **빈 화면**이 된다(Fable 2026-09-27 재현).
//   `/?…`·`/#…` 도 pathname 이 `/` 면 같은 것으로 본다.
function isRootLink(path: string): boolean {
  return path.split(/[?#]/)[0] === '/';
}
export function takeDeepLinkTarget(): string | null {
  try {
    const pending = sessionStorage.getItem(PENDING_PUSH_LINK_KEY);
    if (pending && pending.startsWith('/') && !pending.startsWith('/api/')) {
      sessionStorage.removeItem(PENDING_PUSH_LINK_KEY);
      if (hopAccountFor(pending)) return null;   // 다른 계정 알림(콜드 스타트) — 전환 후 다시 부팅
      if (!isRootLink(pending)) return pending;
    }
  } catch { /* 무시 */ }
  if (inflightDeepLink && Date.now() - inflightDeepLink.at < 15000 && !isRootLink(inflightDeepLink.path)) return inflightDeepLink.path;
  return null;
}

/**
 * 알림 탭 리스너를 **부팅 즉시** 건다 (권한·등록과 무관).
 * 등록(registerNative)은 로그인 후에야 불리므로, 그때까지 온 탭 이벤트를 놓치지 않으려면 별도로 필요하다.
 */
export async function bindNativePushTapEarly(): Promise<void> {
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    await PushNotifications.addListener('pushNotificationActionPerformed', handleTap);
  } catch { /* 플러그인 미가용(웹) — 무시 */ }
}

/**
 * 앱에서 이미 읽은 알림을 휴대폰 알림창에서도 지운다(fb#484).
 *   안드로이드(삼성)는 아이콘 숫자를 «알림창에 남은 알림 수» 로 그린다 — 안 지우면 앱은 0 인데 아이콘만 1 이다.
 *   무엇이 읽힌 것인지는 서버가 가른다(services/notificationTray). 안 읽은 알림은 건드리지 않는다.
 */
export async function syncTray(): Promise<void> {
  if (!getAccessToken()) return;
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const { notifications } = await PushNotifications.getDeliveredNotifications();
    const shown = notifications.filter((n) => n.title);
    if (!shown.length) return;
    const r = await apiFetch('/api/notifications/tray-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titles: shown.map((n) => String(n.title)) }),
    });
    const j = await r.json();
    if (!j.success) return;
    const clear = new Set<string>(j.data?.clear || []);
    // 안드로이드는 id + tag 로 지운다. tag 가 없으면 칸을 빼야 한다(빈 값이면 다른 알림으로 본다).
    const gone = shown.filter((n) => clear.has(String(n.title)))
      .map((n) => ({ id: n.id, ...(n.tag ? { tag: n.tag } : {}) } as typeof n));
    if (gone.length) await PushNotifications.removeDeliveredNotifications({ notifications: gone });
  } catch { /* 플러그인 미가용·네트워크 — 다음에 앱을 열 때 다시 */ }
}
