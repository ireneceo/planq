// 데스크탑 앱 OS 알림 허락 상태 — 띠(DesktopNotifyPermission)·설정 줄(DesktopAppNotifyBody)이 같이 읽는다.
//   정본은 껍데기 main(desktop/src/notifyState.js). 여기는 읽고 바뀜을 듣기만 한다. 옛 껍데기(함수 없음)면 null.
//   docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md
import { useEffect, useState } from 'react';
import { desktopBridge, type DesktopNotifyStatus } from '../services/native';

export function useDesktopNotifyStatus(): [DesktopNotifyStatus | null, (s: DesktopNotifyStatus) => void] {
  const [status, setStatus] = useState<DesktopNotifyStatus | null>(null);
  useEffect(() => {
    const b = desktopBridge();
    if (!b?.getNotifyStatus) return;
    let alive = true;
    const read = () => { b.getNotifyStatus!().then((s) => { if (alive && s) setStatus(s); }).catch(() => {}); };
    read();
    const off = b.onNotifyStatus ? b.onNotifyStatus((s) => { if (alive) setStatus(s); }) : () => {};
    // 창이 앞으로 오면 다시 읽는다(main 의 확인 알림이 끝난 뒤 바뀜 신호를 놓쳤을 때의 안전망)
    const onFocus = () => setTimeout(read, 3500);
    window.addEventListener('focus', onFocus);
    return () => { alive = false; off(); window.removeEventListener('focus', onFocus); };
  }, []);
  return [status, setStatus];
}
