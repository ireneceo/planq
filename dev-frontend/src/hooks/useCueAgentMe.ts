/**
 * «나는 지금 Cue 에이전트를 쓸 수 있나» — 서버 GET /agent/me 한 벌(맡기기 창·Cue 방·일감 카드·설정이 같이 본다).
 * ★ Cue 조각 안에서만 쓴다. 일감이 움직이면(쓴 양이 바뀐다) cueAgentStore 의 tick 을 따라 다시 읽는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { cueAgentAdminApi, type CueAgentMe } from '../services/cueAgentAdmin';
import { useVisibilityRefresh } from './useVisibilityRefresh';

export function useCueAgentMe(businessId: number | null, tick = 0) {
  const [me, setMe] = useState<CueAgentMe | null>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!businessId) return;
    const my = (seq.current += 1);
    try {
      const r = await cueAgentAdminApi.me(businessId);
      if (my === seq.current) { setMe(r); setError(false); }
    } catch { if (my === seq.current) setError(true); }
  }, [businessId]);
  useEffect(() => { void reload(); }, [reload, tick]);
  useVisibilityRefresh(reload);
  return { me, error, reload };
}
