// «근무 시간에만 알림» — 지금 쉬는 시간인가 (2026-12-11 · docs/WORK_HOURS_NOTIFY_DESIGN.md §5-3)
//   서버 GET /api/notifications/work-hours 의 now.off 를 들고 있는다. 판정은 서버 한 곳(services/notifyWorkHours) — 화면이 시간표를 다시 계산하지 않는다.
//   켜 둔 사람만 5분마다·창 복귀 때 다시 읽는다. 꺼짐·설정 없음은 처음 한 번 + 변경 신호(work-hours:changed·재연결) 때만.
//   ★ 크롬(토스터)에서 쓰므로 react-router 훅을 쓰지 않는다. 반환은 ref — 소켓 리스너 클로저가 낡지 않게.
import { useEffect, useRef } from 'react';
import { apiFetch } from '../contexts/AuthContext';
import { onSocket } from '../services/socket';

const POLL_MS = 5 * 60 * 1000;

export function useQuietNow(businessId: number | null) {
  const offRef = useRef(false);
  useEffect(() => {
    offRef.current = false;
    if (!businessId) return undefined;
    let alive = true;
    let enabled = false;
    const load = async () => {
      try {
        const j = await apiFetch(`/api/notifications/work-hours?business_id=${businessId}`).then((r) => r.json());
        if (!alive || !j?.success) return;
        enabled = !!j.data?.setting?.enabled;
        offRef.current = enabled && !!j.data?.now?.off;
      } catch { /* 모르면 띄운다(보내는 쪽) */ }
    };
    void load();
    const timer = window.setInterval(() => { if (enabled && document.visibilityState === 'visible') void load(); }, POLL_MS);
    const onVis = () => { if (enabled && document.visibilityState === 'visible') void load(); };
    const onRe = () => { void load(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('socket:reconnected', onRe);
    const off = onSocket('work-hours:changed', () => { void load(); });
    return () => {
      alive = false; window.clearInterval(timer); off();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('socket:reconnected', onRe);
    };
  }, [businessId]);
  return offRef;
}
