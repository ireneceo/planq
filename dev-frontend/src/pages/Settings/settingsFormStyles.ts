// 설정 화면 입력 칸 — WorkspaceSettingsPage 에서 옮김(값 그대로, 2026-12-30). LegalTaxFields 와 같이 쓴다.
import styled from 'styled-components';

export const Field = styled.div<{ $full?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 6px;
  ${(p) => p.$full && 'grid-column: 1 / -1;'}
`;
export const Label = styled.label`
  font-size: 0.75rem;
  font-weight: 600;
  color: #475569;
`;
export const TextInput = styled.input`
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  font-size: 0.875rem;
  color: #0f172a;
  background: #ffffff;
  outline: none;
  transition: border-color 120ms;
  &:focus { border-color: #14b8a6; box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.15); }
  &::placeholder { color: #cbd5e1; }
`;
