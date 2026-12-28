// 폰 안내 띠 한 줄의 속 — 앱 받기·알림 받기(InstallPromptBanner)와 «앱으로 보기»(MobileAppOpenBand)가 같이 쓴다 (2026-12-28 InstallPromptBanner 에서 값 그대로 옮김).
import styled from 'styled-components';

export const BannerRow = styled.div`
  display: flex; align-items: center; gap: 12px;
`;
export const BannerIcon = styled.div<{ $bell?: boolean }>`
  width: 40px; height: 40px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center;
  background: ${(p) => (p.$bell ? '#F0FDFA' : 'transparent')};
  color: #0F766E; flex-shrink: 0;
`;
export const BannerBody = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
export const BannerTitle = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
export const BannerDesc = styled.div`font-size: 0.6875rem; color: #64748B; line-height: 1.4;`;
export const BannerActions = styled.div`display: flex; align-items: center; gap: 6px; flex-shrink: 0;`;
export const PrimaryBtn = styled.button`
  padding: 8px 14px; background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 8px; font-size: 0.75rem; font-weight: 700; cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
export const DismissBtn = styled.button`
  width: 28px; height: 28px; padding: 0;
  background: transparent; border: none; border-radius: 6px;
  font-size: 1.125rem; color: #94A3B8; cursor: pointer;
  &:hover { background: #F1F5F9; color: #475569; }
`;
