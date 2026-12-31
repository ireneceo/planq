// 없는 페이지 — 검색에 싣지 말라는 표시를 단다(active 인 동안만). 2026-12-31 · 02-PLANQ-FIX-PLAN 2-6.
//   서버는 어떤 주소에도 홈 HTML(대표 주소 = 홈)을 주므로 대표 주소 표시도 같이 뗀다 — noindex 와 «대표는 홈» 이 같이 있으면 홈까지 의심받는다.
//   ★ 연결 실패에는 쓰지 않는다. 멀쩡한 글이 검색에서 빠진다.
import { useEffect } from 'react';

export function useNoindex(active: boolean, title?: string): void {
  useEffect(() => {
    if (!active) return undefined;
    const m = document.createElement('meta');
    m.name = 'robots'; m.content = 'noindex'; m.setAttribute('data-pq-gone', '1');
    document.head.appendChild(m);
    const canon = document.head.querySelector('link[rel="canonical"]');
    canon?.remove();
    const prev = document.title;
    if (title) document.title = title;
    return () => {
      m.remove();
      if (canon && !document.head.querySelector('link[rel="canonical"]')) document.head.appendChild(canon);
      if (title && document.title === title) document.title = prev;
    };
  }, [active, title]);
}
