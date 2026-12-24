import styled from 'styled-components';

// #354 — 모드 선택 (일회성 분해 / 루틴 설계). 상태색을 버튼 배경에 칠하지 않는다(3톤 규칙) —
//   선택 표시는 테두리와 옅은 바탕으로만 한다.
export const ModeRow = styled.div`
  display: flex; gap: 8px; width: 100%;
  @media (max-width: 640px) { flex-direction: column; }
`;
export const ModeBtn = styled.button<{ $active: boolean }>`
  flex: 1; min-width: 0; text-align: left;
  padding: 10px 12px;
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#e2e8f0')};
  background: ${(p) => (p.$active ? '#f0fdfa' : '#ffffff')};
  border-radius: 10px; cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
  &:hover:not(:disabled) { border-color: ${(p) => (p.$active ? '#14B8A6' : '#cbd5e1')}; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 1px; }
`;
export const ModeName = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0f172a; margin-bottom: 2px;
`;
export const ModeDesc = styled.div`
  font-size: 0.75rem; color: #64748b; line-height: 1.4;
`;
