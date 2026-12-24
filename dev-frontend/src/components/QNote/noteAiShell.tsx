// Q note AI 칸의 단추·상태 줄 껍데기 — 요약 칸(NoteSummaryPanel)과 AI 추가 요청(NoteAiRequest)이 같이 쓴다. (2026-12-24)
import styled from 'styled-components';
import { CORAL } from '../Common/cueBarShell';

export const Btn = styled.button`
  border: 1px solid #E2E8F0;
  background: #FFFFFF;
  color: #475569;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 6px 12px;
  min-height: 32px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
  &:hover:not(:disabled) { border-color: #CBD5E1; background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: default; }
`;
export const SavedRow = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 8px;
`;
export const SavedText = styled.span`
  font-size: 0.75rem;
  font-weight: 600;
  color: #0F766E;
`;
export const LinkBtn = styled.button`
  border: none;
  background: transparent;
  color: #0D9488;
  font-size: 0.75rem;
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
  padding: 0;
`;
export const Working = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.75rem;
  color: #64748B;
`;
export const Dot = styled.span`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${CORAL};
  animation: qnAiPulse 1s ease-in-out infinite;
  @keyframes qnAiPulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }
`;
export const Err = styled.div`
  font-size: 0.75rem;
  color: #B91C1C;
`;
