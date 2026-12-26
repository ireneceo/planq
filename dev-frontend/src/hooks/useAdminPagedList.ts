// 플랫폼 관리자 목록 — 서버가 나눠 주는 목록을 «더 보기» 로 이어 받는다 (2026-12-26).
//
//   왜: 결제 이력·구독 관리가 앞 50건만 받고 더 볼 길이 없었다. 알림·확인 필요의 링크(?payment= · ?sub=)가
//   51번째 뒤의 행을 가리키면 그 행을 찾을 수 없었다. 사용자·메일 기록·푸시 기록도 앞 100건에서 끊겼다.
//   (useIncrementalList 는 다 받아 둔 것을 나눠 «그리는» 것이라 안 맞는다 — 여기는 받는 것 자체를 나눈다.)
//
//   · 조건(query)이 바뀌면 첫 쪽부터 · reload()(처리 뒤 새로고침)는 펼친 만큼 유지
//   · focusId 행이 받은 쪽에 없으면 같은 조건(탭·검색)으로 그 한 줄만 더 받아 맨 위에 둔다. 조건에 안 맞으면 안 보인다
//     (대기 탭에 환불 행이 섞이지 않게). 더 보기로 제자리에 나오면 맨 위 것은 빠진다.
//   · 늦게 온 옛 응답은 버린다(seq)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../contexts/AuthContext';

const MAX_CHUNK = 200;   // 서버 한 번 상한

interface PageBody<T> { rows: T[]; total: number; raw: Record<string, unknown> }

async function fetchRows<T>(path: string, query: string, extra: Record<string, number>): Promise<PageBody<T>> {
  const sp = new URLSearchParams(query);
  Object.entries(extra).forEach(([k, v]) => sp.set(k, String(v)));
  const r = await apiFetch(`${path}?${sp.toString()}`);
  const j = await r.json();
  if (!j.success) throw new Error(j.message || 'load_failed');
  const rows = (j.data || []) as T[];
  return { rows, total: Number(j.pagination?.total ?? rows.length), raw: j };
}

function merge<T extends { id: number | string }>(a: T[], b: T[]): T[] {
  const seen = new Set(a.map((x) => x.id));
  return a.concat(b.filter((x) => !seen.has(x.id)));
}

interface Options { path: string; query: string; pageSize?: number; focusId?: number | null }

export function useAdminPagedList<T extends { id: number | string }>({ path, query, pageSize = 50, focusId = null }: Options) {
  const [rows, setRows] = useState<T[]>([]);
  const [pinned, setPinned] = useState<T | null>(null);
  const [total, setTotal] = useState(0);
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);   // 첫 쪽 응답 — 목록 말고 같이 온 값(상태별 건수)
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const seqRef = useRef(0);
  const nextRef = useRef(0);   // 다음에 받을 자리 — 겹친 행을 빼도 자리는 서버 기준으로 센다

  const load = useCallback(async (depth: number) => {
    const seq = ++seqRef.current;
    setLoading(true); setLoadingMore(false);
    try {
      const limit = Math.min(MAX_CHUNK, depth);
      const first = await fetchRows<T>(path, query, { limit, offset: 0, page: 1 });
      let list = first.rows;
      let next = limit;
      while (next < depth && next < first.total) {
        const more = await fetchRows<T>(path, query, { limit, offset: next, page: next / limit + 1 });
        list = merge(list, more.rows);
        next += limit;
      }
      let pin: T | null = null;
      if (focusId && !list.some((x) => x.id === focusId)) {
        const one = await fetchRows<T>(path, query, { id: focusId, limit: 1 });
        pin = one.rows.find((x) => x.id === focusId) || null;
      }
      if (seq !== seqRef.current) return;
      nextRef.current = next;
      setRows(list); setTotal(first.total); setRaw(first.raw); setPinned(pin); setFailed(false);
    } catch {
      if (seq === seqRef.current) setFailed(true);
    } finally { if (seq === seqRef.current) setLoading(false); }
  }, [path, query, focusId]);

  useEffect(() => { nextRef.current = 0; void load(pageSize); }, [load, pageSize]);

  const reload = useCallback(() => load(Math.max(pageSize, nextRef.current)), [load, pageSize]);

  const loadMore = useCallback(async () => {
    const seq = seqRef.current;
    const offset = nextRef.current;
    setLoadingMore(true);
    try {
      const more = await fetchRows<T>(path, query, { limit: pageSize, offset, page: offset / pageSize + 1 });
      if (seq !== seqRef.current) return;
      nextRef.current = offset + pageSize;
      setRows((cur) => merge(cur, more.rows)); setTotal(more.total); setFailed(false);
    } catch {
      if (seq === seqRef.current) setFailed(true);
    } finally { if (seq === seqRef.current) setLoadingMore(false); }
  }, [path, query, pageSize]);

  const items = useMemo(() => (pinned && !rows.some((x) => x.id === pinned.id) ? [pinned, ...rows] : rows), [pinned, rows]);
  // 남은 수 — 받은 자리 기준. 다 받았으면 0(그 사이 새로 생긴 행 때문에 버튼이 헛돌지 않게)
  const remaining = nextRef.current >= total ? 0 : Math.max(0, total - items.length);
  return { items, total, raw, remaining, loading, loadingMore, failed, reload, loadMore };
}
