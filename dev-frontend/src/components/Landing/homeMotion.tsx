// 랜딩 홈 스크롤 모션 조각 (2026-12-10 · Irene «권고대로» A 묶음 · Fable 설계 DESIGN-FIX 9항)
//   ① HeroStage — 첫 화면 제품 화면이 스크롤 따라 0.86 → 1 로 커진다(폭은 처음부터 최종 · transform 만).
//   ④ QShowcase — 데스크탑(≥1024)에서 왼쪽 5항목이 흐르고 오른쪽 화면 틀이 붙어 있다가 가운데 온 항목의 화면으로 바뀐다.
//      화면 사진이 있는 5개(talk·task·note·file·bill)만 — 없는 항목에 다른 화면을 보여 주지 않는다(Fable (b) 기각).
//   ⑤ darkRevealCss — 어두운 구역이 들어올 때 양옆을 clip-path 로 열어 «카드 → 화면 가득» 처럼 보이게(레이아웃 불변).
//   공통: 진행도는 hooks/useScrollProgress 한 곳 · «동작 줄이기» 면 최종 상태 · 폰은 가볍게(정적).
import { useEffect, useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import { useScrollProgress, prefersReducedMotion } from '../../hooks/useScrollProgress';
import { LT } from './landingType';

export const SHOT_KEYS = ['talk', 'task', 'note', 'file', 'bill'] as const;
export type ShotKey = typeof SHOT_KEYS[number];
export const shotSrc = (k: ShotKey) => `/screenshots/features/q-${k}.webp`;
// 캡처 원본 크기(scripts/marketing-capture.js · 1440×900) — 자리를 먼저 잡아 화면이 밀리지 않게
const SHOT_W = 1440;
const SHOT_H = 900;

// ─── ① 히어로 제품 화면 ───
//   children 을 주면 그 그림을 틀에 넣는다(한국어 홈 — 폰과 PC 그림이 다르다). 없으면 Q talk 화면.
export const HeroStage: React.FC<{ alt: string; children?: React.ReactNode }> = ({ alt, children }) => {
  const ref = useScrollProgress<HTMLDivElement>({ start: 1, end: 0.35, minWidth: 768 });
  return (
    <Stage ref={ref} data-testid="home-hero-stage">
      <StageFrame data-testid="home-hero-frame">
        <StageBar aria-hidden="true"><i /><i /><i /></StageBar>
        {children || <StageImg src={shotSrc('talk')} alt={alt} width={SHOT_W} height={SHOT_H} loading="eager" decoding="async" />}
      </StageFrame>
    </Stage>
  );
};

const Stage = styled.div`
  --p: 0;
  position: relative; z-index: 1;
  width: min(1280px, calc(100vw - 48px));
  margin: 56px auto 0;
  @media (max-width: 767px) { width: calc(100vw - 40px); margin-top: 40px; }
`;
const StageFrame = styled.div`
  transform-origin: top center;
  transform: scale(calc(0.86 + 0.14 * var(--p)));
  border-radius: calc(24px - 12px * var(--p));
  overflow: hidden;
  background: #0F172A;
  border: 1px solid rgba(255,255,255,0.08);
  box-shadow: 0 40px 120px rgba(0,0,0,0.45);
  will-change: transform;
  @media (max-width: 767px) { transform: none; border-radius: 12px; will-change: auto; }
`;
const StageBar = styled.div`
  display: flex; align-items: center; gap: 6px; padding: 10px 14px; /* 장식 줄 — 높이는 점(9)+위아래 10 */
  background: #1E293B;
  i { width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,0.18); }
  @media (max-width: 767px) { display: none; }
`;
const StageImg = styled.img`
  display: block; width: 100%; height: auto; aspect-ratio: 16 / 10;
`;

// ─── ④ Q 시리즈 쇼케이스 (데스크탑 전용 — 부르는 쪽이 폭을 가른다) ───
export const QShowcase: React.FC<{
  name: (k: ShotKey) => string;
  desc: (k: ShotKey) => string;
  alt: (k: ShotKey) => string;
}> = ({ name, desc, alt }) => {
  const [active, setActive] = useState<ShotKey>('talk');
  const [near, setNear] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Partial<Record<ShotKey, HTMLButtonElement | null>>>({});

  // 사진은 구역 200px 앞에서부터 그린다 — 첫 화면은 히어로 사진 1장만 받는다
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); }
    }, { rootMargin: '200px 0px 200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 활성 = 화면 가운데 선(50%)에 걸린 항목
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => {
        if (e.isIntersecting) setActive((e.target as HTMLElement).dataset.k as ShotKey);
      });
    }, { rootMargin: '-45% 0px -45% 0px' });
    SHOT_KEYS.forEach((k) => { const el = itemRefs.current[k]; if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);

  const go = (k: ShotKey) => {
    itemRefs.current[k]?.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  return (
    <Show ref={rootRef} data-testid="home-q-showcase">
      <ShowList>
        {SHOT_KEYS.map((k) => (
          <ShowItem
            key={k}
            type="button"
            data-k={k}
            data-testid={`home-q-item-${k}`}
            data-active={active === k ? '1' : '0'}
            ref={(el) => { itemRefs.current[k] = el; }}
            $active={active === k}
            onClick={() => go(k)}
          >
            <ShowName>{name(k)}</ShowName>
            <ShowDesc>{desc(k)}</ShowDesc>
          </ShowItem>
        ))}
      </ShowList>
      <ShowStickyCol>
        <ShowFrame data-testid="home-q-frame">
          <StageBar aria-hidden="true"><i /><i /><i /></StageBar>
          <ShowShots>
            {near && SHOT_KEYS.map((k) => (
              <ShowImg
                key={k}
                src={shotSrc(k)}
                alt={active === k ? alt(k) : ''}
                aria-hidden={active === k ? undefined : true}
                width={SHOT_W}
                height={SHOT_H}
                loading="lazy"
                decoding="async"
                data-k={k}
                $on={active === k}
              />
            ))}
          </ShowShots>
        </ShowFrame>
      </ShowStickyCol>
    </Show>
  );
};

const Show = styled.div`
  margin-top: 48px;
  display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px;
  align-items: start;
`;
const ShowList = styled.div`display: flex; flex-direction: column;`;
const ShowItem = styled.button<{ $active: boolean }>`
  min-height: 56vh;
  display: flex; flex-direction: column; justify-content: center; gap: 12px;
  padding: 0; border: 0; background: none; text-align: left; cursor: pointer;
  font-family: inherit; color: inherit;
  opacity: ${(p) => (p.$active ? 1 : 0.35)};
  transition: opacity 0.3s ease-out;
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 6px; border-radius: 8px; }
  @media (prefers-reduced-motion: reduce) { transition: none; }
`;
const ShowName = styled.div`
  font-family: 'Outfit', sans-serif; ${LT.cardLg} font-weight: 500; color: #2DD4BF; white-space: nowrap;
`;
const ShowDesc = styled.div`
  ${LT.lead} color: #CBD5E1; line-height: 1.75; font-weight: 400; word-break: keep-all; max-width: 420px;
`;
const ShowStickyCol = styled.div`
  /* 틀이 화면 가운데쯤 붙게 — 머리줄(64) 아래 최소 96px. sticky 는 이 격자 안에서 끝나 다음 구역을 덮지 않는다 */
  position: sticky; top: max(96px, calc(50vh - 200px));
`;
const ShowFrame = styled.div`
  border-radius: 14px; overflow: hidden;
  background: #0F172A;
  border: 1px solid rgba(255,255,255,0.08);
  box-shadow: 0 30px 90px rgba(0,0,0,0.45);
`;
const ShowShots = styled.div`position: relative; aspect-ratio: 16 / 10; background: #1E293B;`;
const ShowImg = styled.img<{ $on: boolean }>`
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block;
  opacity: ${(p) => (p.$on ? 1 : 0)};
  transition: opacity 0.3s ease-out;
  @media (prefers-reduced-motion: reduce) { transition: none; }
`;

// 폰·태블릿 목록 안 사진(정적 · lazy)
export const InlineShot = styled.img`
  grid-column: 1 / -1;
  display: block; width: calc(100% - 40px); height: auto; aspect-ratio: 16 / 10;
  margin: 0 20px 20px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08);
`;
export const inlineShotProps = (k: ShotKey) => ({ src: shotSrc(k), width: SHOT_W, height: SHOT_H, loading: 'lazy' as const, decoding: 'async' as const });

// ─── ⑤ 어두운 구역 열림 ───
//   구역은 풀폭 그대로 두고 clip-path 로 양옆 24px·모서리 32px 에서 0 으로 연다(레이아웃 불변 → 화면 밀림 0).
//   기본 --p: 1 — 훅이 못 붙어도 다 열린 채로 읽힌다. 데스크탑(≥1024)만.
export const darkRevealCss = css`
  --p: 1;
  @media (min-width: 1024px) and (prefers-reduced-motion: no-preference) {
    clip-path: inset(0 calc((1 - var(--p)) * 24px) round calc((1 - var(--p)) * 32px));
  }
`;
export const useDarkReveal = (bottomSnap = false) =>
  useScrollProgress<HTMLElement>({ start: 1, end: 0.6, minWidth: 1024, bottomSnap });
