// «내가 정리할 업무 후보» 목록 + 실시간 — Q task 인박스가 쓴다 (2-C R10).
//   서버 GET /api/task-candidates?scope=mine = 확인 필요 todo 의 candidateCount 와 같은 함수(candidateAccess.mineFor).
//   누가 처리하면(candidate:updated) · 새로 뽑히면(candidate:new) · inbox:refresh · 화면 복귀 때 다시 읽는다(§16).
import { staffFetch } from '../../services/staffFetch';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onSocket } from '../../services/socket';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import type { InboxCandidate } from './CandidateInbox';

export function useMyCandidates(bizId: number | null, enabled: boolean) {
  const [items, setItems] = useState<InboxCandidate[]>([]);
  const seqRef = useRef(0);   // 마지막 요청의 답만 — 늦은 옛 목록이 되돌린 후보를 지우지 않게(2026-12-28)
  const reload = useCallback(async () => {
    if (!bizId || !enabled) return;
    const seq = ++seqRef.current;
    try {
      const r = await staffFetch(bizId, `/api/task-candidates?business_id=${bizId}&scope=mine`);
      const j = await r.json();
      if (seq === seqRef.current && r.ok && j.success) setItems(j.data.items || []);
    } catch { /* 실패는 직전 목록 유지 */ }
  }, [bizId, enabled]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (!enabled) return undefined;
    let pending: number | null = null;
    const debounced = () => { if (pending) return; pending = window.setTimeout(() => { pending = null; reload(); }, 250); };
    const offs = [onSocket('candidate:new', debounced), onSocket('candidate:updated', debounced), onSocket('inbox:refresh', debounced)];
    return () => { if (pending) window.clearTimeout(pending); offs.forEach((off) => off()); };
  }, [enabled, reload]);
  useVisibilityRefresh(reload);
  return { candidates: items, setCandidates: setItems, reloadCandidates: reload };
}
