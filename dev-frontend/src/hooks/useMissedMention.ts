// 멘션을 놓친 순간 — 푸시가 꺼진 사람에게만, 앱 안에서 «알림 켜기» 를 권할 근거 (2026-12-31 · docs/NOTICE_FATIGUE_DESIGN.md §2.4 맥락 권유)
//   놓침 = 나를 부른 알림(mention·comment_mention)이 10분 넘게 안 읽힌 채로 있음. 들어왔을 때·화면으로 돌아왔을 때만 본다(폴링 없음 · 5분에 한 번).
//   돌려주는 값 = 가장 최근에 놓친 멘션 시각(ms) — 띠(PushPromptBanner)가 «지난번 닫은 뒤의 새 일인가» 를 가른다.
import { useEffect, useState } from 'react';
import { apiFetch, useAuth } from '../contexts/AuthContext';

const MISSED_AFTER_MS = 10 * 60 * 1000;
const RECHECK_MS = 5 * 60 * 1000;

export function useMissedMention(enabled: boolean): number | null {
  const { user } = useAuth();
  const bizId = user?.business_id ? Number(user.business_id) : null;
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled || !bizId) { setAt(null); return undefined; }
    let alive = true;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < RECHECK_MS) return;
      last = Date.now();
      try {
        const r = await apiFetch(`/api/notifications?business_id=${bizId}&unread_only=true&limit=50`);
        const j = await r.json() as { success?: boolean; data?: Array<{ event_kind?: string; created_at?: string }> };
        if (!alive || !j?.success) return;
        const times = (j.data || [])
          .filter((n) => n.event_kind === 'mention' || n.event_kind === 'comment_mention')
          .map((n) => new Date(n.created_at || 0).getTime())
          .filter((ms) => ms > 0 && Date.now() - ms >= MISSED_AFTER_MS);
        setAt(times.length ? Math.max(...times) : null);
      } catch { /* 못 물었으면 권하지 않는다 */ }
    };
    void check();
    const onVis = () => { void check(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; document.removeEventListener('visibilitychange', onVis); };
  }, [enabled, bizId]);
  return at;
}
