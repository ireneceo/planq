// 요금제 화면의 알약 단추 묶음(월/연 · 결제 국가) — PlanSettings 에서 옮김(값 그대로, 2026-12-08 god-file 나눔).
import styled from 'styled-components';

export const Seg = styled.div`display:inline-flex;background:#F1F5F9;border:1px solid #E2E8F0;border-radius:8px;padding:2px;gap:2px;`;
export const SegBtn = styled.button<{ $active: boolean }>`
  height:28px;padding:0 12px;font-size:0.75rem;font-weight:600;border:none;border-radius:6px;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;
  background:${p => p.$active ? '#fff' : 'transparent'};
  color:${p => p.$active ? '#0F766E' : '#64748B'};
  box-shadow:${p => p.$active ? '0 1px 2px rgba(15,23,42,0.06)' : 'none'};
  &:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;}
`;
