// components/Layout/DetailHead.tsx — 넓은 폭(≥641) 상세 머리 «왼쪽 2줄 + 오른쪽 버튼» 한 덩어리 (2026-12-21)
//
// Irene: "문서 상단 이 부분이 좌우 2영역으로 나눠서 왼쪽에 2줄로 하는게 높이값이 더 짧아지지 않아? … 실 내용이 좁아져서 불편해"
//        → Fable 설계 판정(docs/HEADER_FOCUS_DESIGN.md) · Irene «권고대로»(① 제목 한 줄 말줄임 ② 보기 때도 프로젝트 머리 접기).
// 옛 계약(ui-layout.md 3절 «두 밴드» = 제목 60 + 메타·액션 57, 좁으면 액션이 둘째 줄로 감겨 93)을 넓은 폭에서 대신한다.
// 폰(≤640)은 D32 그대로(밴드1 제목 감김 + 밴드2 한 줄) — 이 머리를 폰에 쓰지 않는다.
//
//   ‹ (선택) | 1줄 제목(한 줄 말줄임 + title) / 2줄 메타 칩(한 줄, 감지 않고 가로로 흘림) | 액션 묶음(36px) + ⤢ + ⋯
//
// ★ 높이 60 고정 — PanelHeaderBar 를 상속한다. 왼쪽 목록 머리(60) 밑줄과 같은 y 에서 이어진다.
// ★ 감기 금지. 버튼이 다 안 들어가면 **머리 칸 폭**(화면 폭이 아니다 — 목록 옆이면 좁다)으로 몇 개를 보일지 정하고
//   나머지는 ⋯ 맨 위로(fitHeadActions). 같은 문이 머리와 ⋯ 두 곳에 서지 않는다 — 판정은 부르는 쪽 술어 하나.
// ★ 자식은 셋까지(‹ · 글 칸 · 액션 칸). 장식을 넷째로 넣지 않는다(PanelHeaderBar 자식 계약).
import { useEffect, useState } from 'react';
import styled from 'styled-components';
import { PanelHeaderBar } from './PanelHeader';

export const DetailHeadBar = styled(PanelHeaderBar)`
  padding: 8px 20px;
  gap: 12px;
`;

/** 왼쪽 글 칸 — 제목 줄 + 메타 줄. 남는 폭을 다 쓴다(제목 보호는 액션 개수로 한다). */
export const DetailHeadMain = styled.div`
  flex: 1 1 0; min-width: 0;
  display: flex; flex-direction: column; justify-content: center; gap: 3px;
`;

export const DetailHeadTitle = styled.h2`
  margin: 0; min-width: 0;
  font-size: 0.9375rem; font-weight: 700; line-height: 1.45; letter-spacing: -0.2px; color: #0f172a;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  display: flex; align-items: center; gap: 6px;
  > span.pq-head-title-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  > *:not(.pq-head-title-text) { flex-shrink: 0; }
`;

/** 메타 줄 — 한 줄. 넘치면 가로로 흘리고 끝을 흐린다(«잘림» 이 아니라 «더 있음» 으로 읽히게 · 폰 밴드2 와 같은 처리). */
export const DetailHeadMeta = styled.div`
  display: flex; align-items: center; gap: 6px;
  min-width: 0; line-height: 1.6; /* 칩(20) 한 줄 높이 — 숫자로 고정하지 않는다(UI 규격 래칫) */
  font-size: 0.75rem; color: #94A3B8;
  white-space: nowrap;
  overflow-x: auto; overflow-y: hidden; scrollbar-width: none;
  &::-webkit-scrollbar { display: none; }
  padding-right: 16px;
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
  overscroll-behavior-x: contain;
  > * { flex-shrink: 0; white-space: nowrap; }
  /* 값 칩(ChipPopover)은 기본 28px — 이 줄에서는 옆 칩(20~23)과 같은 높이로. 혼자 높으면 제목과 메타 줄 사이가 벌어진다 */
  [data-pq-chip] { height: auto; padding: 2px 8px 2px 10px; line-height: 1.45; font-size: 0.6875rem; }
`;

/** 편집 머리의 글 칸 — 1줄 제목 입력(24px) + 2줄 «분류·연결» 요약 버튼. 높이 60 안에 든다. */
export const DetailHeadEditMain = styled(DetailHeadMain)`
  gap: 2px;
  /* 제목 입력은 글자 높이 + 위아래 3px(≈26) — 머리 60 안에 2줄이 들도록 */
  > input { height: auto; flex: 0 0 auto; padding: 3px 8px; line-height: 1.3; }
`;

/** 편집 머리 2줄 — «분류·연결: 값 ▾». 누르면 아래 분류 줄이 펴진다(숨김만 — 부르는 쪽 MetaRow). */
export const DetailHeadSummaryBtn = styled.button`
  display: flex; align-items: center; gap: 6px; min-width: 0; max-width: 100%;
  padding: 1px 8px; line-height: 1.35; margin: 0; border: none; background: none; border-radius: 4px;
  font: inherit; font-size: 0.75rem; color: #94A3B8; text-align: left; cursor: pointer;
  position: relative;
  /* 겉 18px · 누르는 영역은 위아래로 넓힌다(FocusBtn 방식) */
  &::after { content: ''; position: absolute; inset: -4px 0; }
  > b { flex-shrink: 0; font-weight: 700; color: #475569; }
  > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  > span:last-child { flex-shrink: 0; display: inline-flex; color: #64748B; }
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: 2px solid rgba(15,118,110,0.5); outline-offset: 1px; }
`;

/** 오른쪽 액션 묶음 — 줄어들지 않는다. 버튼 높이 36. */
export const DetailHeadActions = styled.div`
  display: flex; align-items: center; gap: 8px; flex-shrink: 0;
`;

/** 머리 칸 폭 → 머리에 둘 액션(우선순위 순서로 받은 keys 의 앞에서부터). 제목 칸이 240px 와 머리 폭의 40% 중 큰 값 아래로
 *  줄지 않을 만큼만 남긴다(Fable 설계 2절 «제목 보호» — 표 대신 실제 폭으로 센다: 1440 목록 옆(머리 ≈870)에서도 서명 받기까지 선다).
 *  widths = 버튼 겉폭 어림(글자 버튼 76~104 · 아이콘 36), reserved = ‹·⤢·⋯·여백 등 늘 있는 것. 폭을 아직 못 쟀으면(0) 하나도 두지 않는다. */
export function fitHeadActions<K extends string>(headWidth: number, keys: K[], widths: Partial<Record<K, number>>, reserved = 184): K[] {
  if (!headWidth) return [];
  const room = headWidth - reserved - Math.max(240, headWidth * 0.4);
  const out: K[] = [];
  let used = 0;
  for (const k of keys) {
    const w = (widths[k] ?? 90) + 8;
    if (used + w > room) break;
    used += w; out.push(k);
  }
  return out;
}

/** 요소 폭을 따라간다(ResizeObserver). callback ref 와 쓴다 — 요소가 바뀌어도(보기↔편집) 다시 잰다. */
export function useElementWidth(el: HTMLElement | null): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el) return;
    setW(Math.round(el.getBoundingClientRect().width));
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (cr) setW(Math.round(el.getBoundingClientRect().width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return w;
}
