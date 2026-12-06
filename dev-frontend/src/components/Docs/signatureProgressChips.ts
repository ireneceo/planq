// SignatureProgressSection 의 작은 칩·버튼 — 그 파일이 800줄을 넘어 떼어 냈다(2026-12-06). 값은 그대로 옮겼다.
import styled from 'styled-components';

// 서명란 — 칸 번호 · 구분 (2026-09-22)
export const PartyChip = styled.span<{ $us?: boolean }>`
  margin-left:6px;padding:1px 6px;border-radius:999px;font-size:0.625rem;font-weight:700;
  background:${p => (p.$us ? '#F0FDFA' : '#F1F5F9')};color:${p => (p.$us ? '#0F766E' : '#475569')};
`;
export const SlotChip = styled.span`
  margin-left:4px;display:inline-flex;align-items:center;justify-content:center;
  min-width:16px;padding:1px 4px;border-radius:5px;background:#F1F5F9;color:#64748B;
  font-size:0.5625rem;font-weight:700;line-height:1.2;
`;
export const SignNowBtn = styled.button`
  border:1px solid #14B8A6;background:#14B8A6;color:#fff;border-radius:8px;
  padding:5px 10px;font-size:0.75rem;font-weight:700;cursor:pointer;white-space:nowrap;
  &:hover { background:#0F9488;border-color:#0F9488; }
`;
