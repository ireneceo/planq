// MainLayout 에서 나눔(2026-12-05 — god-file 래칫, 동작 그대로).
import React from 'react';
import styled from 'styled-components';

// 페이지 로딩 중 본문 자리 — 껍데기(사이드바·헤더)는 그대로 두고 여기만 뛴다.
//   하얀 화면보다 낫다. 레이아웃이 남아 있으면 사용자는 "느리다" 고 느끼지 "멈췄다" 고 느끼지 않는다.
const ContentSkeleton: React.FC = () => (
  <SkelWrap aria-busy="true" aria-live="polite">
    <SkelHeader />
    <SkelRow $w="70%" />
    <SkelRow $w="92%" />
    <SkelRow $w="84%" />
    <SkelRow $w="60%" />
  </SkelWrap>
);
const SkelWrap = styled.div`
  display: flex; flex-direction: column; gap: 12px;
  padding: 20px;
`;
const SkelHeader = styled.div`
  height: 36px; width: 220px; border-radius: 10px;
  background: linear-gradient(90deg, #F1F5F9 25%, #F8FAFC 50%, #F1F5F9 75%);
  background-size: 200% 100%;
  animation: planqSkel 1.2s ease-in-out infinite;
  @keyframes planqSkel { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;
const SkelRow = styled.div<{ $w: string }>`
  height: 56px; width: ${(p) => p.$w}; border-radius: 12px;
  background: linear-gradient(90deg, #F1F5F9 25%, #F8FAFC 50%, #F1F5F9 75%);
  background-size: 200% 100%;
  animation: planqSkel 1.2s ease-in-out infinite;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;

export default ContentSkeleton;
