// 스크롤 따라 낱말이 회색 → 진하게 채워지는 제목 (2026-12-10 · 랜딩 모션 A 묶음 ③)
//   글은 그대로 DOM 에 있다(검색은 문장 전체를 읽는다) — 낱말마다 span 으로 나눠 색만 바꾼다.
//   화면 읽기: 낱말 묶음은 aria-hidden, 감싸는 제목(h2)에 aria-label 로 문장 전체를 준다(쓰는 쪽 몫).
//   시작색 #94A3B8 — #CBD5E1 은 흰 바탕 대비 1.5:1 이라 중간 상태가 안 읽힌다(Fable 2026-12-10).
//   진행도는 useScrollProgress 한 곳. «동작 줄이기» 면 처음부터 다 진하다.
//   줄바꿈은 lines 배열로 받는다(제목이 두 키로 나뉘어 있어 <br /> 자리가 정해져 있다).
import { Fragment, useCallback, useRef } from 'react';
import styled from 'styled-components';
import { useScrollProgress } from '../../hooks/useScrollProgress';

interface Props {
  lines: string[];
  /** 채워지기 전 색 · 채워진 색 */
  from?: string;
  to?: string;
  className?: string;
}

const ScrollFillText: React.FC<Props> = ({ lines, from = '#94A3B8', to = '#0F172A', className }) => {
  const words = useRef<HTMLSpanElement[]>([]);
  words.current = [];
  const total = lines.reduce((n, l) => n + l.split(/\s+/).filter(Boolean).length, 0);
  const onProgress = useCallback((p: number) => {
    const n = words.current.length;
    const a = hexRgb(from); const b = hexRgb(to);
    // 앞 낱말부터 차례로 — 낱말 하나가 차는 데 진행도 1/n 의 1.5배를 쓴다(앞뒤가 살짝 겹쳐 부드럽게)
    words.current.forEach((el, i) => {
      const local = Math.min(1, Math.max(0, p * (n + 0.5) - i));
      // color-mix 는 옛 앱 브라우저(Chrome 90)에 없어 직접 섞는다
      el.style.color = `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * local)).join(',')})`;
    });
  }, [from, to]);
  const ref = useScrollProgress<HTMLSpanElement>({ start: 0.85, end: 0.45, onProgress });
  let k = 0;
  return (
    <Wrap ref={ref} className={className} data-scroll-fill={total} aria-hidden="true">
      {lines.map((line, li) => (
        <Fragment key={li}>
          {li > 0 && <br />}
          {line.split(/(\s+)/).map((part, pi) => (
            /\s+/.test(part) || !part
              ? <Fragment key={pi}>{part}</Fragment>
              : <Word key={pi} ref={(el) => { if (el) words.current[k++] = el; }} style={{ color: to }}>{part}</Word>
          ))}
        </Fragment>
      ))}
    </Wrap>
  );
};

export default ScrollFillText;

function hexRgb(hex: string): number[] {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0);
}

const Wrap = styled.span`display: inline;`;
const Word = styled.span`transition: color 0.2s linear;
  @media (prefers-reduced-motion: reduce) { transition: none; }`;
