// 결제 카드 껍데기 — 요금제 화면의 «결제가 필요한 청구» 와 «추가 구매 청구» 가 같은 모양을 쓴다(베끼면 갈라진다).
import styled from 'styled-components';

// $upcoming — 기간 안에 미리 나온 갱신 청구(연체 아님 · renewalEarly) → 빨강 대신 중립(흰 바탕·회색 테두리·Primary 버튼)
export const PayDueCard = styled.div<{ $notified?: boolean; $upcoming?: boolean }>`
  background:${p => p.$notified ? '#F0FDFA' : p.$upcoming ? '#FFFFFF' : '#FEF2F2'};
  border:1px solid ${p => p.$notified ? '#5EEAD4' : p.$upcoming ? '#CBD5E1' : '#FCA5A5'};
  border-radius:14px;padding:20px 24px;
  display:flex;flex-direction:column;gap:10px;
`;
export const PayDueHead = styled.div`display:flex;align-items:center;gap:10px;`;
export const PayDueLabel = styled.div<{ $notified?: boolean; $upcoming?: boolean }>`font-size:0.8125rem;font-weight:700;color:${p => p.$notified ? '#0F766E' : p.$upcoming ? '#0F172A' : '#B91C1C'};letter-spacing:-0.1px;`;
export const PayDueRow = styled.div`
  display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;
`;
export const PayDueInfo = styled.div`flex:1 1 280px;display:flex;flex-direction:column;gap:4px;min-width:0;`;
export const PayDuePlan = styled.div`font-size:0.875rem;font-weight:600;color:#0F172A;`;
export const PayDueAmount = styled.div`font-size:1.5rem;font-weight:800;color:#0F172A;letter-spacing:-0.5px;font-variant-numeric:tabular-nums;`;
export const PayDueLines = styled.ul`
  list-style:none;margin:2px 0 4px;padding:0;display:flex;flex-direction:column;gap:2px;max-width:320px;
  li{display:flex;justify-content:space-between;gap:12px;font-size:0.8125rem;color:#334155;font-variant-numeric:tabular-nums;}
  li span:first-child{min-width:0;overflow-wrap:anywhere;}
  li span:last-child{flex-shrink:0;}
`;
export const PayDueHint = styled.div`font-size:0.75rem;color:#64748B;line-height:1.45;`;
export const PayDueActions = styled.div`display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;`;
export const PayDueBtn = styled.button<{ $notified?: boolean; $upcoming?: boolean }>`
  flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;min-height:44px;
  padding:0 24px;border-radius:10px;
  font-size:0.875rem;font-weight:700;cursor:pointer;transition:background 0.15s;
  ${p => p.$notified
    ? 'background:#fff;color:#0F766E;border:1px solid #5EEAD4;'
    : p.$upcoming ? 'background:#14B8A6;color:#fff;border:none;'
    : 'background:#DC2626;color:#fff;border:none;'}
  &:hover{background:${p => p.$notified ? '#F0FDFA' : p.$upcoming ? '#0D9488' : '#B91C1C'};}
  &:active{transform:scale(0.98);}
`;
export const StateBadge = styled.span<{ $kind: 'active' | 'trial' | 'grace' }>`
  padding:3px 10px;border-radius:999px;font-size:0.6875rem;font-weight:600;
  ${p => p.$kind === 'active' ? 'background:#F0FDFA;color:#0F766E;'
    : p.$kind === 'trial' ? 'background:#DBEAFE;color:#1D4ED8;'
    : 'background:#FEF3C7;color:#92400E;'}
`;
