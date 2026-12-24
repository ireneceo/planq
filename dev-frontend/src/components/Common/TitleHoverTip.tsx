// 잘린 제목에 마우스를 올리면 전체 제목 — 화면 전체에 하나(MainLayout). 제목은 `data-full-title` 표식만 단다.
//   2026-12-22 Irene «리스트에 업무이름 위에 마우스대면 전체 제목 나오게 … 제목을 제대로 보려면 우측패널을 열어야 해서 너무 불편»
//   «Cue N회» 말풍선(data-cue-tip — hooks/useCueCost.useCueButton)도 같은 상자를 쓴다: 잘림과 무관하게 뜬다(2026-12-24).
//   브라우저 기본 말풍선(title)이 이미 있었지만 늦고 작아 안 보였다. 둘 다 달면 겹치므로 data-full-title 을 단 곳은 title 을 뺀다.
// - **잘렸을 때만** 뜬다(다 보이는 제목엔 안 뜬다). 클릭을 막지 않는다(pointer-events: none). 자리는 공용 useFloatingPanel.
import { createPortal } from 'react-dom';
import styled from 'styled-components';
import { useFloatingPanel } from './popoverAnchor';
import { useHoverTip } from './useHoverTip';

const shouldOpen = (el: HTMLElement) => !!el.dataset.cueTip || el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;

export default function TitleHoverTip() {
  const { el, hide } = useHoverTip('[data-full-title],[data-cue-tip]', 250, shouldOpen);
  const { ref, style } = useFloatingPanel(el, { align: 'start', prefer: 'down', zIndex: 10050, onDismiss: hide, contentKey: el?.dataset.fullTitle || el?.dataset.cueTip });
  if (!el) return null;
  return createPortal(
    <TitleBox ref={ref} role="tooltip" data-testid="title-hover-tip" style={style}>
      {el.dataset.fullTitle || el.dataset.cueTip}
      {(el.dataset.fullTitleHint || el.dataset.cueTipHint) && <Hint>{el.dataset.fullTitleHint || el.dataset.cueTipHint}</Hint>}
    </TitleBox>,
    document.body,
  );
}

/** 어두운 말풍선 상자 — 사이드바 메뉴 설명과 같은 모양 */
export const TipBox = styled.div`
  pointer-events: none;
  padding: 8px 12px;
  background: #0f172a; color: #f8fafc; border-radius: 8px;
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.25);
  font-size: 0.8125rem; line-height: 1.45;
`;
const TitleBox = styled(TipBox)`
  max-width: min(480px, calc(100vw - 16px)); box-sizing: border-box;
  font-size: 0.875rem; font-weight: 500; overflow-wrap: anywhere;
`;
const Hint = styled.div`margin-top: 2px; font-size: 0.75rem; color: #cbd5e1; font-weight: 400;`;
