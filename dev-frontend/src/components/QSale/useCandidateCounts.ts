// useCandidateCounts — Q sales 탭 «문의 후보 N» 의 숫자(2026-12-26).
//   원천은 GET candidates 하나다(limit=0 = 숫자만). 후보 탭을 보는 동안은 목록이 받은 숫자를 쓰므로 여기서 또 묻지 않는다(enabled=false).
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { joinRoom, onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import { listSaleCandidates, type CandidateCounts } from '../../services/sale';

/** 후보를 흔드는 신호 — 목록과 숫자가 같은 것을 듣는다. 읽음 표시(read)는 후보를 바꾸지 않는다 */
export function useCandidateSignals(businessId: number | null, enabled: boolean, reload: () => void) {
  const timer = useRef<number | null>(null);
  const kick = useCallback(() => {
    if (!enabled) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(reload, 300);
  }, [enabled, reload]);
  useEffect(() => {
    if (!businessId || !enabled) return undefined;
    joinRoom(`business:${businessId}`);
    const offs = ['mail:new', 'inbox:refresh', 'client:updated'].map((ev) => onSocket(ev, kick));
    offs.push(onSocket<{ read?: boolean }>('mail:updated', (o) => { if (!o?.read) kick(); }));
    return () => { offs.forEach((off) => off()); if (timer.current) window.clearTimeout(timer.current); };
  }, [businessId, enabled, kick]);
  useVisibilityRefresh(kick);
}

export function useCandidateCounts(businessId: number | null, enabled: boolean):
[CandidateCounts | null, Dispatch<SetStateAction<CandidateCounts | null>>] {
  const [counts, setCounts] = useState<CandidateCounts | null>(null);
  const reload = useCallback(() => {
    if (!businessId) return;
    // 숫자만 못 읽은 것 — 탭은 이름만 보인다(목록을 열면 오류와 «다시 시도» 가 나온다)
    listSaleCandidates(businessId, { limit: 0 }).then((r) => setCounts(r.counts)).catch(() => { /* 위 */ });
  }, [businessId]);
  useEffect(() => { if (enabled) reload(); }, [enabled, reload]);
  useCandidateSignals(businessId, enabled, reload);
  return [counts, setCounts];
}
