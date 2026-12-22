// 오른쪽 위 띠 껍데기 — 데스크탑 앱에서 열기(DesktopHandoffBand)·데스크탑 알림 안내(DesktopNotifyPermission)가 같이 쓴다.
//   값은 DesktopHandoffBand 에서 옮겼다(ui-components «껍데기는 빼서 같이 쓴다»).
//   ★ 본문 위 띠(--pq-notice-h, Layout/TopNoticeStack) 아래에서 시작한다 — 띠의 닫기(×)·링크를 덮지 않게(2026-12-22).
//   ★ 창(서랍·모달)이 열려 있는 동안은 비킨다 — [업무 추가] 창의 [템플릿으로 추가] 를 통째로 덮었다(2026-12-22 AI 테스트).
//     숨김은 CSS 만이라 창을 닫으면 저절로 다시 보인다.
//   ★ $beside — 처음부터 상세가 열리는 링크(/tasks?task=12)는 숨기면 카드를 영영 못 본다(닫으면 주소가 바뀌어 카드가 내려간다).
//     그때만 넓은 화면에서 왼쪽 아래로 비킨다. 층 129 = 서랍 막(125) 위라 눌리고 서랍(130) 아래라 넓힌 서랍(D77)을 덮지 않는다.
import styled, { css } from 'styled-components';

// 보이는 탭의 창만 센다 — 탭 모드는 안 보는 탭의 화면(열어 둔 창 포함)이 DOM 에 남는다.
const OPEN_MODAL = '[aria-modal="true"]:not([data-pane-tab][aria-hidden="true"] *)';
const yieldCss = css<{ $beside?: boolean }>`
  display: none;
  ${(p) => p.$beside && css`
    @media (min-width: 1200px) {
      display: flex; z-index: 129;
      top: auto; right: auto; bottom: 16px; left: calc(var(--pq-nav-w, 0px) + 16px);
    }
  `}
`;

export const BandWrap = styled.div<{ $beside?: boolean }>`
  position: fixed; z-index: 8000;
  top: calc(var(--pq-chrome-bottom, 0px) + var(--pq-notice-h, 0px) + 16px); right: 16px;
  width: 380px; max-width: calc(100vw - 32px); box-sizing: border-box;
  display: flex; align-items: center; gap: 10px;
  padding: 12px 14px;
  background: linear-gradient(180deg, #115E59 0%, #134E4A 100%);
  color: #FFFFFF;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.18);
  /* 표식이 둘이다 — 스크롤 잠금(도움말·좁은 폭 패널)과 aria-modal(DetailDrawer·모달). 한 목록에 묶지 않는다:
     :has 를 모르는 브라우저가 앞 규칙까지 버린다. */
  body[data-overlay-open="true"] & { ${yieldCss} }
  body:has(${OPEN_MODAL}) & { ${yieldCss} }
`;
export const BandBody = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px;`;
export const BandTitle = styled.div`font-size: 0.8125rem; font-weight: 700;`;
export const BandSub = styled.div`font-size: 0.6875rem; color: #CCFBF1; line-height: 1.4;`;
export const BandPrimary = styled.button`
  height: 32px; padding: 0 12px; white-space: nowrap;
  background: #FFFFFF; color: #115E59;
  border: none; border-radius: 8px;
  font-size: 0.75rem; font-weight: 700; cursor: pointer;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
export const BandGhost = styled.button`
  height: 32px; padding: 0 10px; white-space: nowrap;
  background: transparent; color: #CCFBF1;
  border: 1px solid rgba(204,251,241,0.4); border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { background: rgba(255,255,255,0.10); color: #FFFFFF; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
