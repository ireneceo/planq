// 앱에서 읽은 알림을 휴대폰 알림창에서도 지우는 때 — 앱을 열거나 돌아올 때 · 여기서 읽을 때 · 다른 기기(PC)에서 읽을 때.
//   새 알림이 막 도착한 순간에는 부르지 않는다. 규칙 `.claude/rules/badges.md` «휴대폰 알림창».
import { useEffect } from 'react';
import { isNativeApp } from '../services/native';
import { onSocket } from '../services/socket';
import { syncTray } from '../services/nativePush';

export function useTraySync(userId: number | string | null | undefined): void {
  useEffect(() => {
    if (!userId || !isNativeApp()) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void syncTray(); }, 800);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') run(); };
    run();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('notification:refresh', run);
    const offRead = onSocket('notification:read', run);
    const offReadAll = onSocket('notification:read-all', run);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('notification:refresh', run);
      offRead(); offReadAll();
    };
  }, [userId]);
}
