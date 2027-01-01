// 인박스 (확인 필요) 미처리 카운트 — 좌측 nav 배지용
// 정책: TodoPage 와 동일하게 fetchTodo + Socket.IO 'inbox:refresh' 이벤트 구독.
// MainLayout 이 모든 페이지 공통이라 불필요한 호출을 피하기 위해 마운트 시 1회 + 이벤트 기반 갱신.
import { useEffect, useState, useRef } from 'react';
import { fetchTodo } from '../services/dashboard';
import { useAuth } from '../contexts/AuthContext';
import { joinRoom, leaveRoom, onSocket } from '../services/socket';

export interface InboxCounts { total: number; task: number; bill: number; mail: number; sale: number; /** 안 읽은 **대화방** 수 (메시지 수가 아니다) */ talk: number; /** 받은 서명·확인 요청 */ signReceived: number; /** 내가 보낸 서명의 거절·의견(문서) */ docs: number; /** 참석 응답·상담 신청 */ calendar: number; /** 휴가 승인 */ attendance: number; /** 서버에서 실제로 받았는가 — 앱 배지가 0 의 뜻을 값으로 추측하지 않게 한다. */ loaded: boolean }
export function useInboxCount(businessId: number | null | undefined): InboxCounts {
  const [count, setCount] = useState<InboxCounts>({ total: 0, task: 0, bill: 0, mail: 0, sale: 0, talk: 0, signReceived: 0, docs: 0, calendar: 0, attendance: 0, loaded: false });
  const localCleanupRef = useRef<(() => void) | null>(null);
  const { user } = useAuth();

  useEffect(() => {
    if (!businessId || !user) { setCount({ total: 0, task: 0, bill: 0, mail: 0, sale: 0, talk: 0, signReceived: 0, docs: 0, calendar: 0, attendance: 0, loaded: false }); return; }
    let cancelled = false;

    // 조회가 겹치면 먼저 보낸 느린 답이 나중에 올 수 있다 — 더 새 조회의 답을 이미 썼으면 버린다(읽은 방 숫자 1 이 되살아나 남던 것)
    let sent = 0;
    let applied = 0;
    const refresh = async () => {
      const n = ++sent;
      try {
        // ★ 워크스페이스 범위를 **바꾸지 않는다.** 잠깐 전 워크스페이스 합계로 바꿨다가 되돌렸다 —
        //   푸시가 계산하는 배지(services/appBadge.js)는 이 기기가 보는 워크스페이스만 세므로, 여기만
        //   넓히면 두 숫자가 갈라지고 푸시가 도착할 때 배지를 덮어쓴다. 같은 범위를 유지한다.
        const r = await fetchTodo(businessId);
        if (cancelled || n < applied) return;
        applied = n;
        setCount({ total: r.total || 0, task: r.taskCount || 0, bill: r.billCount || 0, mail: r.mailReplyCount || 0, sale: r.saleCount || 0, talk: r.talkCount || 0, signReceived: r.signReceivedCount || 0, docs: r.docsCount || 0, calendar: r.calendarCount || 0, attendance: r.attendanceCount || 0, loaded: true });
      } catch { /* silent — 실패는 0 건이 아니다. loaded 를 세우지 않는다 */ }
    };

    refresh();

    let pending: ReturnType<typeof setTimeout> | null = null;
    const debounced = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(refresh, 300);
    };

    // N+63 — CLAUDE.md §16 (e) 안전망 박제 정합. TaskDetailDrawer 가 status 변경 시
    // window.dispatchEvent('inbox:refresh') 호출하지만 본 hook 이 못 받아 사이드바
    // 뱃지 안 줄어드는 회귀 fix. 같은 탭 안 즉시 sync — socket 없을 때도 작동.
    // visibility 복귀도 같이 — PWA background → foreground 후 missed event 회복.
    const onLocalRefresh = () => debounced();
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('inbox:refresh', onLocalRefresh);
    // 2026-09-15 — 대화방을 **읽으면** 확인필요에서도 빠져야 한다. QTalkPage 가 읽음 처리 후
    //   'planq:unread-changed' 를 쏜다(useUnreadTotal 이 듣던 것). 안 들으면 방을 다 읽었는데
    //   배지가 그대로 남아 "없어지지 않는 숫자" 가 된다.
    window.addEventListener('planq:unread-changed', onLocalRefresh);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', refresh);
    localCleanupRef.current = () => {
      window.removeEventListener('inbox:refresh', onLocalRefresh);
      window.removeEventListener('planq:unread-changed', onLocalRefresh);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', refresh);
    };

    // Socket.IO 'inbox:refresh' 구독 (공유 소켓 services/socket) — backend 가 task workflow 라우트에서 emit.
    // N+63 — workspace room join → backend 가 io.to('business:N').emit('inbox:refresh') 받음. join 은 멱등.
    joinRoom(`business:${businessId}`);
    const offInbox = onSocket('inbox:refresh', debounced);
    // 2026-09-15 — 안 읽은 **대화방**이 확인필요 항목이 되면서, 새 메시지는 곧 이 숫자를 바꾼다.
    //   이걸 안 걸면 채팅이 와도 배지가 그대로 있다가 탭을 옮겨야 늘어난다(§16 (c) 실시간 계약).
    //   읽음 처리(방을 열면)도 같은 이벤트로 줄어든다 — QTalkPage 가 markRead 후 emit 한다.
    const offMessage = onSocket('message:new', debounced);
    // 응대 상태·담당이 바뀌면 «내가 담당인 응대 중 문의» 가 들거나 빠진다(docs/QTALK_CARE_DESIGN.md)
    const offCare = onSocket('conversation:care', debounced);
    // 내 다른 기기(폰 등)에서 대화방을 읽으면 이 창의 Q talk·확인 필요·앱 아이콘 숫자도 바로(2026-11-18 Irene
    //   «모바일에서 확인했는데 데스크탑앱은 확인 안 된 걸로» · Fable 1차 FAIL — 이 숫자는 useUnreadTotal 이 아니라 여기서 온다).
    const offSelfRead = onSocket('conversation:self-read', debounced);

    return () => {
      cancelled = true;
      if (localCleanupRef.current) { localCleanupRef.current(); localCleanupRef.current = null; }
      leaveRoom(`business:${businessId}`);
      offInbox();
      offMessage();
      offCare();
      offSelfRead();
    };
  }, [businessId, user?.id]);

  return count;
}
