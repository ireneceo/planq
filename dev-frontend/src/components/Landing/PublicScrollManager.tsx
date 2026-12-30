// 공개 페이지 이동 때의 스크롤 — 여기 한 곳 (2026-12-25 · 요금제 맨 아래에서 누른 소개자료가 바닥글부터 열렸다)
//   새로 연 화면 = 맨 위 · 뒤로/앞으로 = 보던 자리 · 주소의 #항목 = 그 항목 · 같은 화면의 거르기(?q=) = 그대로.
//   페이지마다 window.scrollTo(0,0) 을 넣지 않는다 — 뒤로 왔을 때도 맨 위로 튄다.
//   ★ 로그인 뒤 앱 화면은 손대지 않는다(목록은 안쪽 상자가 스크롤하고 탭이 자리를 기억한다) — isDocumentScrollPath.
//   ★ 자리는 브라우저도 되돌리지만(history.scrollRestoration='auto', 새로고침은 그대로 브라우저 몫) 본문이 늦게 오는 화면
//     (글·글 목록)에서는 짧은 문서에 맞춰 놓고 끝나 엉뚱한 자리가 된다(실측 900 → 4988) — 그래서 본문이 다 올 때까지 다시 맞춘다.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType, type Location } from 'react-router-dom';
import { isDocumentScrollPath } from '../../utils/publicSurface';

const LIMIT_MS = 4000;    // 본문을 기다리는 한도
const BUSY_LIMIT_MS = 10000;   // 화면이 «아직 받는 중»(aria-busy)이라고 말하는 동안의 한도
const SETTLED_MS = 600;   // 문서 높이가 이만큼 그대로면 다 온 것
const USER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

// 화면 안 #링크로 생긴 기록은 router key 가 모두 'default' 라 주소까지 같이 쓴다
const entryKey = (l: Location) => `${l.key}|${l.pathname}${l.search}${l.hash}`;
// 언어(/en)와 끝 슬래시만 다르면 같은 화면
const pageOf = (p: string) => p.replace(/^\/en(?=\/|$)/, '').replace(/\/+$/, '') || '/';

const findAnchor = (hash: string): HTMLElement | null => {
  let id = hash.slice(1);
  try { id = decodeURIComponent(id); } catch { /* 깨진 주소는 글자 그대로 찾는다 */ }
  return id ? document.getElementById(id) : null;
};

const PublicScrollManager: React.FC = () => {
  const location = useLocation();
  const navType = useNavigationType();
  const prev = useRef<Location | null>(null);
  const positions = useRef(new Map<string, number>());
  const currentKey = useRef('');
  const paused = useRef(false);                       // 뒤로 가기를 누른 뒤 새 화면이 그려질 때까지 · 자리를 맞추는 동안
  const stopHold = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onScroll = () => { if (!paused.current && currentKey.current) positions.current.set(currentKey.current, window.scrollY); };
    // 브라우저가 옛 화면이 아직 있을 때 스크롤을 먼저 옮긴다 — 그 값을 옛 화면의 자리로 적지 않는다
    const onPop = () => { paused.current = true; };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('popstate', onPop);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('popstate', onPop); stopHold.current?.(); };
  }, []);

  useLayoutEffect(() => {
    const from = prev.current;
    if (from === location) return;
    prev.current = location;
    stopHold.current?.();
    paused.current = false;
    currentKey.current = '';
    if (!isDocumentScrollPath(location.pathname)) return;
    const key = entryKey(location);
    currentKey.current = key;

    // place 를 문서 높이가 멈출 때까지 다시 부른다. 사람이 움직이면 바로 그만둔다.
    const hold = (place: () => boolean) => {
      const start = performance.now();
      let since = start;
      let from = start;   // 받는 중이 끝난 때
      let height = -1;
      let raf = 0;
      const stop = () => {
        cancelAnimationFrame(raf);
        USER_EVENTS.forEach((e) => window.removeEventListener(e, stop, true));
        stopHold.current = null;
        paused.current = false;
        if (currentKey.current === key) positions.current.set(key, window.scrollY);
      };
      const tick = () => {
        const now = performance.now();
        const h = document.documentElement.scrollHeight;
        const moved = h !== height;
        height = h;
        // 목록이 4초 넘게 늦으면 짧은 문서에서 멈추고, 뒤늦게 온 목록이 자리를 밀었다(실측 900 → 7265) — 받는 중이면 끝난 것으로 치지 않는다
        const busy = !!document.querySelector('[aria-busy="true"]');
        if (busy) from = now;
        if (!place() || moved || busy) since = now;
        if (now - since > SETTLED_MS || now - from > LIMIT_MS || now - start > BUSY_LIMIT_MS) { stop(); return; }
        raf = requestAnimationFrame(tick);
      };
      paused.current = true;
      stopHold.current = stop;
      USER_EVENTS.forEach((e) => window.addEventListener(e, stop, { capture: true, passive: true }));
      tick();
    };
    const holdAnchor = () => {
      let height = -1;
      hold(() => {
        const el = findAnchor(location.hash);
        const h = document.documentElement.scrollHeight;
        if (el && h !== height) { height = h; el.scrollIntoView({ block: 'start' }); }
        return !!el;
      });
    };

    if (!from) {   // 주소로 바로 연 화면 — 새로고침·바깥에서 뒤로 온 것은 브라우저가 자리를 안다
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      if (location.hash && nav?.type === 'navigate') holdAnchor();
      return;
    }
    const samePage = pageOf(from.pathname) === pageOf(location.pathname);
    if (navType === 'POP') {
      const y = positions.current.get(key);
      if (samePage || y === undefined) return;       // 화면 안 #링크는 브라우저가 한다
      hold(() => {
        if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
        return Math.abs(window.scrollY - y) <= 1;
      });
      return;
    }
    // 언어만 바꾼 것(KO·EN 은 짝 주소로 간다) — 보던 자리. 글은 본문을 다시 받아 문서가 잠깐 짧아지므로 붙잡아 둔다.
    if (samePage && from.pathname !== location.pathname && location.search === from.search && location.hash === from.hash) {
      const y = positions.current.get(entryKey(from)) ?? window.scrollY;
      if (y > 0) hold(() => { if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y); return Math.abs(window.scrollY - y) <= 1; });
      return;
    }
    if (samePage && (!location.hash || location.hash === from.hash)) return;
    if (!samePage && (location.state as { keepScroll?: boolean } | null)?.keepScroll) return;
    if (!samePage) { window.scrollTo(0, 0); positions.current.set(key, 0); }
    if (location.hash) holdAnchor();
  }, [location, navType]);

  return null;
};

export default PublicScrollManager;
