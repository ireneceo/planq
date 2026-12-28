// 관리자 상세 드로어의 절·항목 한 벌 — AdminBusinessesPage 와 BusinessBillingSection 이 같이 쓴다
import styled from 'styled-components';

export const Dim = styled.span`color: #94A3B8; font-size: 0.75rem;`;
export const Section = styled.section`
  padding: 0 0 16px; border-bottom: 1px solid #E2E8F0;
  &:last-child { border-bottom: none; }
`;
export const SectionHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;
`;
export const SectionTitle = styled.h3`
  margin: 0; font-size: 0.8125rem; font-weight: 700; color: #0F172A; letter-spacing: -0.1px;
`;
export const KV = styled.div`
  display: flex; align-items: center; padding: 6px 0; gap: 8px;
`;
export const KLabel = styled.div`width: 110px; font-size: 0.75rem; color: #64748B; flex-shrink: 0;`;
export const KValue = styled.div`flex: 1; min-width: 0; overflow-wrap: anywhere; font-size: 0.8125rem; color: #0F172A; display: flex; align-items: center; gap: 6px;`;
