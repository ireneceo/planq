// 오른쪽 위 띠 껍데기 — 데스크탑 앱에서 열기(DesktopHandoffBand)·데스크탑 알림 안내(DesktopNotifyPermission)가 같이 쓴다.
//   값은 DesktopHandoffBand 에서 옮겼다(ui-components «껍데기는 빼서 같이 쓴다»).
//   ★ 본문 위 띠(--pq-notice-h, Layout/TopNoticeStack) 아래에서 시작한다 — 띠의 닫기(×)·링크를 덮지 않게(2026-12-22).
import styled from 'styled-components';

export const BandWrap = styled.div`
  position: fixed; z-index: 8000;
  top: calc(var(--pq-chrome-bottom, 0px) + var(--pq-notice-h, 0px) + 16px); right: 16px;
  width: 380px; max-width: calc(100vw - 32px); box-sizing: border-box;
  display: flex; align-items: center; gap: 10px;
  padding: 12px 14px;
  background: linear-gradient(180deg, #115E59 0%, #134E4A 100%);
  color: #FFFFFF;
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.18);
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
