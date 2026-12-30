// 증빙 탭을 보일지 — 답이 오기 전·읽지 못했을 때는 null(= 지금까지처럼 보인다). 회사·고객 나라가 바뀌면 다시 읽는다.
import { useCallback, useEffect, useState } from 'react';
import { getReceiptScope, type ReceiptScope } from '../../services/invoices';
import { onSocket } from '../../services/socket';

export function useReceiptScope(businessId: number | null): ReceiptScope | null {
  const [state, setState] = useState<{ businessId: number; scope: ReceiptScope } | null>(null);
  const load = useCallback(() => {
    if (!businessId) return;
    getReceiptScope(businessId).then((scope) => setState({ businessId, scope })).catch((e) => console.warn('[receipt-scope]', e));
  }, [businessId]);
  useEffect(() => {
    load();
    let timer: number | null = null;
    const off = onSocket('inbox:refresh', () => { if (timer) window.clearTimeout(timer); timer = window.setTimeout(load, 250); });
    return () => { if (timer) window.clearTimeout(timer); off(); };
  }, [load]);
  return state && state.businessId === businessId ? state.scope : null;
}
