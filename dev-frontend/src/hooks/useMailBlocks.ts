// 지금 막혀 있는 메일 서버 — 설정 > 메일 계정 · Q mail 목록 위 안내줄이 같이 읽는다 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   막힘·풀림은 서버(services/mailBlocks)가 정하고 `mail:updated {blocked_changed}` 신호로 알린다 — 화면은 자기 권한으로 다시 읽는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { listMailBlocks, type MailBlockRow } from '../services/mail';
import { joinRoom, leaveRoom, onSocket } from '../services/socket';

export function useMailBlocks(businessId: number | null) {
  const [state, setState] = useState<{ biz: number | null; rows: MailBlockRow[]; ready: boolean }>({ biz: null, rows: [], ready: false });
  const bizRef = useRef(businessId); bizRef.current = businessId;
  const reload = useCallback(async () => {
    if (!businessId) return;
    try {
      const d = await listMailBlocks(businessId);
      if (bizRef.current === businessId) setState({ biz: businessId, rows: d.rows, ready: true });
    } catch { /* 안내는 부가 — 못 읽으면 종전 화면 그대로 */ }
  }, [businessId]);
  useEffect(() => {
    if (!businessId) return undefined;
    void reload();
    joinRoom(`business:${businessId}`);
    const off = onSocket<{ business_id?: number; blocked_changed?: boolean }>('mail:updated', (p) => {
      if (p?.blocked_changed && Number(p.business_id) === businessId) void reload();
    });
    const again = () => { void reload(); };
    window.addEventListener('socket:reconnected', again);
    return () => { off(); window.removeEventListener('socket:reconnected', again); leaveRoom(`business:${businessId}`); };
  }, [businessId, reload]);
  const mine = state.biz === businessId;   // 워크스페이스를 바꾼 직후 앞 회사의 안내가 보이지 않게
  return { rows: mine ? state.rows : [], ready: mine && state.ready, reload };
}
