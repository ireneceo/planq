import { staffFetch } from '../services/staffFetch';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch, useAuth } from '../contexts/AuthContext';

/**
 * 권유 카드 닫기 — 계정 단위(서버 user_dismissals) · 2026-12-17 docs/NOTICE_FATIGUE_DESIGN.md §2.4 (Fable 설계 · Irene «권고대로»).
 *   옛: 가입 설문 카드는 세션마다(탭을 새로 열면 다시) · 화상 안내 카드는 기기마다 — 다른 기기·탭에서 닫은 카드가 또 떴다.
 *   규칙(같은 권유는 14일 뒤 한 번만 더 · 두 번 닫으면 끝)은 여기 한 곳 — `rule:'snooze'`.
 *   `rule:'fold'` = 접기처럼 사람이 되돌릴 수 있는 상태(한 번 접으면 접힘 · undo 로 펼침).
 * 서버 답을 받기 전에는 `loaded=false` — 카드는 그동안 그리지 않는다(닫은 카드가 잠깐 번쩍이지 않게).
 * 서버가 실패하면 카드를 보인다(닫기만 안 남는다 — 권유가 사라지는 쪽보다 종전 동작이 안전).
 */
export type DismissKey = 'signup_survey' | 'onboarding_call' | 'support_app_qr' | 'ios_widget_guide' | 'arrival_bg_notice' | 'trial_band';
type Entry = { count: number; last_at: string | null };
type Rule = 'snooze' | 'fold';

const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
const STOP_AFTER = 2;

// 같은 워크스페이스의 카드 여럿이 한 번만 묻게(대시보드에 카드 둘 · 설정 화면에 하나)
const cache = new Map<string, Promise<Record<string, Entry>>>();   // 키 = 사람:워크스페이스(한 기기 여러 계정)
function load(ck: string, bizId: number): Promise<Record<string, Entry>> {
  let p = cache.get(ck);
  if (!p) {
    p = staffFetch(bizId, `/api/me/dismissals?business_id=${bizId}`)
      .then((r) => r.json())
      .then((j) => (j?.success && j.data && typeof j.data === 'object' ? j.data as Record<string, Entry> : {}))
      .catch(() => ({}));
    cache.set(ck, p);
  }
  return p;
}
function patch(ck: string, key: DismissKey, next: Entry | null) {
  const p = cache.get(ck);
  if (!p) return;
  cache.set(ck, p.then((m) => {
    const copy = { ...m };
    if (next) copy[key] = next; else delete copy[key];
    return copy;
  }));
}

export function isHidden(e: Entry | undefined, rule: Rule, now = Date.now()): boolean {
  if (!e || !e.count) return false;
  if (rule === 'fold') return true;
  if (e.count >= STOP_AFTER) return true;
  const at = e.last_at ? new Date(e.last_at).getTime() : 0;
  return now - at < SNOOZE_MS;
}

export function useAccountDismiss(key: DismissKey, bizId: number | null | undefined, rule: Rule = 'snooze') {
  const { user } = useAuth();
  const ck = `${user?.id || 0}:${bizId || 0}`;
  const [loaded, setLoaded] = useState(false);
  const [entry, setEntry] = useState<Entry | undefined>(undefined);

  useEffect(() => {
    if (!bizId) { setLoaded(false); setEntry(undefined); return; }
    let alive = true;
    setLoaded(false);
    load(ck, bizId).then((m) => { if (alive) { setEntry(m[key]); setLoaded(true); } });
    return () => { alive = false; };
  }, [bizId, key, ck]);

  const dismiss = useCallback(() => {
    if (!bizId) return;
    const next = { count: (entry?.count || 0) + 1, last_at: new Date().toISOString() };
    setEntry(next);
    patch(ck, key, next);
    apiFetch('/api/me/dismissals', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: bizId, key }),
    }).catch(() => null);
  }, [bizId, key, entry, ck]);

  const undo = useCallback(() => {
    if (!bizId) return;
    setEntry(undefined);
    patch(ck, key, null);
    apiFetch('/api/me/dismissals', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ business_id: bizId, key }),
    }).catch(() => null);
  }, [bizId, key, ck]);

  return { loaded, hidden: loaded && isHidden(entry, rule), dismiss, undo };
}
