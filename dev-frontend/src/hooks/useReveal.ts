// IntersectionObserver 기반 스크롤 reveal — 화면에 들어올 때 한 번만 보이게.
// 사용:
//   const ref = useReveal<HTMLDivElement>();
//   <div ref={ref} className="reveal">...</div>
// ★ 조건은 «구역의 몇 %» 가 아니라 «화면 아래 10% 선을 넘었나» 하나다(threshold 0, 2026-12-22).
//   전에는 구역의 15% 가 보여야 했다 — 글이 쌓여 구역이 화면의 몇 배로 길어지면 15% 가 화면에 들어올 수 없어
//   운영 /insights 가 통째로 빈 화면이었다. 비율 조건을 되살리지 말 것(검사: e2e landingreveal).
// CSS 의 .reveal { opacity: 0; transform: translateY(...); } 와
// .reveal.in { opacity: 1; transform: none; transition: ...; } 를 styled 로 같이 정의.
import { useEffect, useRef } from 'react';

export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      el?.classList.add('in'); // SSR / 미지원 환경 — 그냥 보임
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            obs.unobserve(e.target);
          }
        });
      },
      { threshold: 0, rootMargin: '0px 0px -10% 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return ref;
}
