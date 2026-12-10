// 스크롤 진행도 → CSS 변수 `--p`(0..1) — 랜딩 스크롤 모션 공용 부품 (2026-12-10 · joyce.global 식 모션 «A 묶음» · Fable 설계 DESIGN-FIX)
//   왜 라이브러리(GSAP·Lenis)를 안 쓰나: 랜딩 효과는 전부 «요소가 화면을 지나는 정도 → 스타일» 한 가지라
//     작은 훅 하나면 된다(번들 0KB · 첫 화면 속도 보호). 스크롤을 가로채지 않는다(부드러운 스크롤 없음).
//   계약:
//   - 스크롤 듣개는 **페이지에 하나**(구독자 묶음) · 화면 밖 요소는 IntersectionObserver 로 계산을 멈춘다.
//   - 쓰는 것은 CSS 변수 `--p` 뿐 — 받는 쪽은 transform·opacity·border-radius·clip-path 만 움직인다
//     (width·margin·padding 을 --p 로 움직이면 레이아웃을 다시 계산해 버벅이고 화면이 밀린다).
//   - start/end = «요소 윗변이 화면 높이의 몇 배 지점에 있을 때» 0·1 인지(1 = 화면 맨 아래, 0 = 맨 위).
//   - 기기에서 «동작 줄이기» 를 켰으면 --p: 1 로 두고 **듣개를 달지 않는다**.
//   - 시험 표식: 듣개가 붙어 있는 동안 <html data-pq-scroll-bound="1">.
import { useEffect, useRef } from 'react';

export function prefersReducedMotion(): boolean {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

type Sub = { measure: () => void; active: boolean };
const subs = new Set<Sub>();
let raf = 0;
let bound = false;
const tick = () => { raf = 0; subs.forEach((s) => { if (s.active) s.measure(); }); };
const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick); };
function bind() {
  if (bound) return;
  bound = true;
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  document.documentElement.dataset.pqScrollBound = '1';
}
function unbindIfIdle() {
  if (!bound || subs.size) return;
  bound = false;
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onScroll);
  if (raf) { cancelAnimationFrame(raf); raf = 0; }
  delete document.documentElement.dataset.pqScrollBound;
}

interface Opts {
  start?: number;   // 기본 1 — 윗변이 화면 맨 아래에 닿을 때 0
  end?: number;     // 기본 0.3 — 윗변이 화면 높이 30% 지점에 오면 1
  /** 이 폭 미만이면 계산하지 않고 --p: 1 (폰·태블릿에서 효과 끄기) */
  minWidth?: number;
  /** 문서 바닥 200px 안이면 1 — 페이지 끝 구역은 끝까지 내려도 end 에 못 닿을 수 있다 */
  bottomSnap?: boolean;
  onProgress?: (p: number) => void;
}

export function useScrollProgress<T extends HTMLElement>({ start = 1, end = 0.3, minWidth = 0, bottomSnap = false, onProgress }: Opts = {}) {
  const ref = useRef<T | null>(null);
  const cb = useRef(onProgress);
  cb.current = onProgress;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let last = -1;
    const apply = (p: number) => {
      if (Math.abs(p - last) < 0.001) return;
      last = p;
      el.style.setProperty('--p', p.toFixed(4));
      cb.current?.(p);
    };
    if (prefersReducedMotion()) { apply(1); return; }
    const measure = () => {
      if (window.innerWidth < minWidth) { apply(1); return; }
      const vh = window.innerHeight || 1;
      const top = el.getBoundingClientRect().top / vh;
      let p = Math.min(1, Math.max(0, (start - top) / (start - end)));
      if (bottomSnap) {
        const doc = document.documentElement;
        if (doc.scrollHeight - (window.scrollY + vh) < 200) p = 1;
      }
      apply(p);
    };
    const sub: Sub = { measure, active: true };
    measure();
    subs.add(sub);
    bind();
    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver((entries) => {
        entries.forEach((e) => {
          sub.active = e.isIntersecting;
          measure(); // 들어올 때·나갈 때 한 번 — 빨리 지나가도 끝값(0·1)에 맞춰 둔다
        });
      }, { rootMargin: '25% 0px 25% 0px' });
      io.observe(el);
    }
    return () => {
      io?.disconnect();
      subs.delete(sub);
      unbindIfIdle();
    };
  }, [start, end, minWidth, bottomSnap]);
  return ref;
}
