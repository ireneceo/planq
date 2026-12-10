// 팝아웃 보기 밀도 — 카드 / 촘촘히(한 줄, 팝아웃 처음 기본 — Irene 2026-12-10 «처음 여는 사람은 바짝 붙은 보기»). 오늘·이번 주 **두 탭 공통**으로 기억한다
//   (Irene 2026-10-12: "다른 탭도 같이 보기방식 추가"). 보기 기준·정렬과는 다른 축이라 따로 둔다.
//   TaskPopoutView 가 god-file 임계(800줄) 근처라 절출(PopoutSortSelect 의 usePopoutSort 와 같은 방식).
import { useEffect, useState } from 'react';

const KEY = 'planq:taskPopout:density';

/** key — 기억할 자리. 기본은 팝아웃. Q task 폰 목록은 'planq:qtask:phoneDensity' 로 따로 기억한다
 *  (팝아웃은 데스크탑 곁창, 폰 목록은 하루 업무 처리 화면 — 한쪽을 바꿨다고 다른 쪽이 바뀌면 낯설다). */
/** 저장값이 없을 때(처음 여는 사람)만 기본값 — 팝아웃은 촘촘히, 폰 목록은 카드 그대로. 한 번 열면 그 값을 저장해 이후엔 바꾼 대로. */
export function usePopoutDensity(key: string = KEY, defaultCompact: boolean = key === KEY) {
  const [compact, setCompact] = useState<boolean>(() => {
    try { const v = localStorage.getItem(key); return v ? v === 'compact' : defaultCompact; } catch { return defaultCompact; }
  });
  useEffect(() => { try { localStorage.setItem(key, compact ? 'compact' : 'card'); } catch { /* ignore */ } }, [key, compact]);
  return { compact, toggleCompact: () => setCompact((v) => !v) };
}

/** 촘촘히 보기에서도 글자로 남기는 상태 — "내가 처리할 차례" 라 점 하나로는 놓친다. 나머지는 색 점. */
export const COMPACT_TEXT_CODES = new Set(['task_requested', 'revision_requested', 'reviewing', 'done_feedback']);
