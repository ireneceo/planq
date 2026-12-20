/**
 * Cue PC 연결 프로그램 목록(5단계) — 투명성 패널·Cue 방 머리가 같이 본다.
 * ★ Cue 조각 안에서만 쓴다(꺼지면 실리지 않는다).
 * 실시간: 소켓 `cue_agent:launcher_changed`(번호만) → 250ms 묶어 다시 읽기 · 창 복귀 · `socket:reconnected`.
 * «켜짐» 은 서버가 마지막 기다림 90초로 판정한다 — 화면이 열려 있는 동안 30초마다 다시 읽어 꺼짐을 반영한다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { cueAgentApi, type CueLauncher } from '../services/cueAgent';
import { onSocket } from '../services/socket';
import { useVisibilityRefresh } from './useVisibilityRefresh';

export function useCueLaunchers(businessId: number | null, enabled = true) {
  const [items, setItems] = useState<CueLauncher[] | null>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!businessId || !enabled) return;
    const my = (seq.current += 1);
    try {
      const r = await cueAgentApi.launchers(businessId);
      if (my === seq.current) { setItems(r.items); setError(false); }
    } catch { if (my === seq.current) setError(true); }
  }, [businessId, enabled]);

  useEffect(() => {
    if (!businessId || !enabled) return undefined;
    void load();
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(() => void load(), 250); };
    const off = onSocket('cue_agent:launcher_changed', (d: { business_id?: number } | undefined) => {
      if (d && d.business_id && Number(d.business_id) !== businessId) return;
      soon();
    });
    window.addEventListener('socket:reconnected', soon);
    const tick = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 30000);
    return () => { off(); window.removeEventListener('socket:reconnected', soon); clearInterval(tick); if (t) clearTimeout(t); };
  }, [businessId, enabled, load]);
  useVisibilityRefresh(load);

  return { items, error, reload: load, setItems };
}
