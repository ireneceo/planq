// 비용·고정비 목록 한 줄의 모양 — 두 목록이 같이 쓴다. 폰에서는 거래처와 금액이 한 줄, 나머지가 아랫줄.
import styled from 'styled-components';

export const ListBox = styled.div`background: #FFF; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;`;
export const Row = styled.button`
  width: 100%; display: flex; align-items: center; gap: 16px; padding: 12px 16px; min-height: 56px;
  background: #FFF; border: none; border-bottom: 1px solid #F1F5F9; text-align: left; cursor: pointer; font-family: inherit;
  &:last-child { border-bottom: none; }
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: -2px; }
`;
export const When = styled.span`
  flex: 0 0 84px; font-size: 0.75rem; color: #64748B; font-variant-numeric: tabular-nums;
  @media (max-width: 640px) { display: none; }
`;
export const Main = styled.span`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px;`;
export const Title = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`;
export const Meta = styled.span`display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; font-size: 0.75rem; color: #64748B;`;
export const PhoneOnly = styled.span`display: none; @media (max-width: 640px) { display: inline; }`;
export const Amount = styled.span`
  flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; font-variant-numeric: tabular-nums;
  b { font-size: 0.8125rem; font-weight: 700; color: #0F172A; }
  small { font-size: 0.6875rem; color: #64748B; }
`;
export const Summary = styled.div`font-size: 0.8125rem; font-weight: 600; color: #0F172A; margin: 10px 0; font-variant-numeric: tabular-nums; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px;`;
export const Note = styled.p`margin: 10px 0 0; font-size: 0.75rem; line-height: 1.6; color: #64748B;`;
export const Loading = styled.div`padding: 40px 16px; text-align: center; font-size: 0.8125rem; color: #64748B;`;
