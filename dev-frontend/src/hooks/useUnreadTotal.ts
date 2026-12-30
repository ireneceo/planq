// 사이드바 Q Talk 뱃지 + OS app icon — **전 워크스페이스 합산** unread.
//
// 사이클 N+72-6 (2026-05-26) — 사용자 호소 박제:
//   "알림 표시들이 시시간으로 다 통일된 숫자로 바로 바로 반영이 안되는 불안정한 상황"
//   "실시간 반영 필수"
//   "데스크탑/모바일 앱 아이콘에 표시되는 숫자 = 모든 워크스페이스 합산"
//
// 단일 source of truth:
//   - GET /api/conversations/me/unread-total-all → { total, by_business }
//   - 모든 표시 위치 (사이드바·OS icon·워크스페이스 selector) 가 같은 endpoint
//
// 갱신 트리거 (어디서든 즉시 반영):
//   - 마운트 1회 + window 'focus' + 'visibilitychange' (모바일 PWA 보강)
//   - Socket.IO 'message:new' (옵티미스틱 +1 + 50ms debounce refetch)
//   - Socket.IO 'inbox:refresh'
//   - Socket.IO 'conversation:self-read' (같은 사람의 다른 기기에서 읽음 — 서버가 user:<id> 방으로)
//   - custom event 'planq:unread-changed' (legacy)
//
// businessId 인자는 호환성 유지용 (옛 호출처) — 실제 fetch 는 전 워크스페이스.
import { useCallback, useEffect, useState, useRef } from 'react';
import { useAuth, apiFetch } from '../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../services/socket';
import { ensureMutedLoaded, isConversationMuted } from './useMutedConversations';
import { createOnceById } from '../utils/onceById';
import { isAutoNotice } from '../utils/autoNotice';

export type UnreadByBusiness = Record<number, number>;
type AllResponse = { total: number; by_business: UnreadByBusiness };

// 모듈 단위 캐시 — 같은 데이터를 여러 hook 인스턴스가 공유.
//   사이드바 뱃지(useUnreadTotal) + 워크스페이스 selector(useUnreadByBusiness) 가
//   같은 socket·같은 fetch 사용. duplicate API 호출/socket connection 방지.
type Listener = (s: AllResponse) => void;
const listeners = new Set<Listener>();
let currentState: AllResponse = { total: 0, by_business: {} };
let offMessage: (() => void) | null = null;   // 공유 소켓 message:new 구독 해제
let offInbox: (() => void) | null = null;      // 공유 소켓 inbox:refresh 구독 해제
let offSelfRead: (() => void) | null = null;   // 내 다른 기기에서 읽음(conversation:self-read)
// 같은 메시지가 conv:<id> + user:<id> 두 방으로 와서 미리 +1 을 두 번 하던 것(2026-11-18) — 처음 한 번만
const firstArrival = createOnceById();
const joinedRooms = new Set<string>();         // joinRoom 중복 호출 방지 (refCount 누수 차단)
let refCount = 0;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;

async function fetchAll(): Promise<AllResponse> {
  try {
    const r = await apiFetch('/api/conversations/me/unread-total-all');
    const j = await r.json();
    if (j?.success && j.data) return j.data;
  } catch { /* silent */ }
  return { total: 0, by_business: {} };
}

function broadcast(state: AllResponse) {
  currentState = state;
  listeners.forEach((fn) => fn(state));
}

// 알려진 모든 워크스페이스 business room join (client 측 defense).
//   서버가 connection 시 자동 join 하지만(근본 fix), 세션 중 새 워크스페이스가 추가되거나
//   서버 auto-join 이 누락돼도 message:new 를 받도록 이중 보장. join:business 는 멱등.
function joinKnownBusinesses() {
  Object.keys(currentState.by_business).forEach((bizId) => {
    const room = `business:${bizId}`;
    if (!joinedRooms.has(room)) { joinRoom(room); joinedRooms.add(room); }
  });
}

let sent = 0;
let applied = 0;
async function refreshAll() {
  const n = ++sent;
  const next = await fetchAll();
  if (n < applied) return;   // 겹친 조회 — 먼저 보낸 느린 답이 새 숫자를 덮지 않게(useInboxCount 와 같은 규칙)
  applied = n;
  broadcast(next);
  joinKnownBusinesses();
}

function scheduleRefresh() {
  if (pendingTimer) clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => { refreshAll(); }, 50);
}

// 공유 소켓(services/socket) 구독. 재연결 시 room 재join 은 공유 소켓이 자동 처리.
function ensureSocket(userId: string | number) {
  if (offMessage) return; // 이미 구독됨
  ensureMutedLoaded();
  offMessage = onSocket('message:new', (msg: { id?: number; sender_id?: number; conversation_id?: number; is_ai?: unknown; meta?: unknown }) => {
    if (!firstArrival(msg?.id)) return;
    // 옵티미스틱 +1 — 본인 발신 제외 (backend SQL 도 본인 제외).
    //   알림 끈 방은 서버 합계에서 빠지므로 미리 올리지 않는다(올렸다 내려가는 깜빡임 · docs/QTALK_MUTE_DESIGN.md §4).
    //   안내방 자동 글(환영·안내·기능 팁)도 서버가 세지 않으므로 올리지 않는다(utils/autoNotice).
    if (msg?.sender_id && Number(msg.sender_id) !== Number(userId) && !isConversationMuted(msg.conversation_id) && !isAutoNotice(msg)) {
      const next = { ...currentState, total: currentState.total + 1 };
      broadcast(next);
    }
    scheduleRefresh();
  });
  offInbox = onSocket('inbox:refresh', scheduleRefresh);
  // 폰에서 읽으면 데스크탑 숫자도 바로(2026-11-18 Irene «모바일에서 확인했는데 데스크탑앱은 확인 안 된 걸로»).
  offSelfRead = onSocket('conversation:self-read', scheduleRefresh);
}

function teardownSocket() {
  if (offMessage) { offMessage(); offMessage = null; }
  if (offInbox) { offInbox(); offInbox = null; }
  if (offSelfRead) { offSelfRead(); offSelfRead = null; }
  joinedRooms.forEach((r) => leaveRoom(r));
  joinedRooms.clear();
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
}

function subscribe(userId: string | number, fn: Listener): () => void {
  listeners.add(fn);
  refCount += 1;
  if (refCount === 1) {
    ensureSocket(userId);
    refreshAll();
  } else {
    // 신규 listener 에 즉시 latest 전달
    fn(currentState);
  }
  return () => {
    listeners.delete(fn);
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0) teardownSocket();
  };
}

function setupGlobalEvents(userId: string | number): () => void {
  const onChanged = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && typeof detail.optimisticDelta === 'number') {
      const next = { ...currentState, total: Math.max(0, currentState.total + detail.optimisticDelta) };
      broadcast(next);
    }
    refreshAll();
  };
  const onFocus = () => refreshAll();
  const onVisible = () => { if (document.visibilityState === 'visible') refreshAll(); };
  window.addEventListener('planq:unread-changed', onChanged);
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisible);
  ensureSocket(userId);
  return () => {
    window.removeEventListener('planq:unread-changed', onChanged);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

// businessId 를 주면 그 워크스페이스의 안 읽음만, 안 주면 전 워크스페이스 합계.
//   사이드바의 Q talk 배지는 반드시 businessId 를 준다 — 지금 보고 있는 워크스페이스의 채팅 리스트에
//   표시가 하나도 없는데 배지만 39 이면 "어느 방을 봐야 하는지" 알 수 없다 (숫자와 화면이 어긋남).
//   다른 워크스페이스의 안 읽음은 **어디에도 숫자로 보이지 않는다** — 2026-09-11 Irene:
//   "워크스페이스 선택하는 곳에는 알림숫자 필요없어" 로 전환기 숫자를 걷었다(useUnreadByBusiness 사용처 0).
export function useUnreadTotal(businessId?: number | null): number {
  const pick = useCallback(
    (s: AllResponse) => (businessId ? (s.by_business[businessId] ?? 0) : s.total),
    [businessId],
  );
  const [count, setCount] = useState(() => pick(currentState));
  const { user } = useAuth();
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!user) { setCount(0); return; }
    const unsubscribe = subscribe(user.id, (s) => setCount(pick(s)));
    const cleanupEvents = setupGlobalEvents(user.id);
    cleanupRef.current = () => { unsubscribe(); cleanupEvents(); };
    return () => { cleanupRef.current?.(); cleanupRef.current = null; };
  }, [user?.id, pick]);

  return count;
}

// 워크스페이스 selector / 워크스페이스 전환 UI 용 — biz id → unread 맵.
export function useUnreadByBusiness(): UnreadByBusiness {
  const [byBiz, setByBiz] = useState<UnreadByBusiness>(currentState.by_business);
  const { user } = useAuth();

  useEffect(() => {
    if (!user) { setByBiz({}); return; }
    const unsubscribe = subscribe(user.id, (s) => setByBiz(s.by_business));
    const cleanupEvents = setupGlobalEvents(user.id);
    return () => { unsubscribe(); cleanupEvents(); };
  }, [user?.id]);

  return byBiz;
}
