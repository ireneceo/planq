// 깔때기 카드 모양 — 상담·가입 깔때기와 노션 이사 카드가 같이 쓴다
import styled from 'styled-components';

export const Card = styled.section`background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 14px 16px; margin-bottom: 14px; min-width: 0;`;
export const CardTitle = styled.h3`margin: 0 0 8px; font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
export const Note = styled.p`margin: 0 0 14px; font-size: 0.75rem; color: #64748B; line-height: 1.6;`;
export const Scroll = styled.div`overflow-x: auto; margin-bottom: 8px;`;
export const Grid = styled.table`
  width: 100%; border-collapse: collapse; font-size: 0.8125rem; color: #0F172A; font-variant-numeric: tabular-nums;
  th, td { padding: 7px 10px; text-align: right; white-space: nowrap; border-bottom: 1px solid #F1F5F9; }
  thead th { font-size: 0.75rem; font-weight: 600; color: #64748B; }
  th:first-child { text-align: left; position: sticky; left: 0; background: #FFFFFF; font-weight: 500; color: #334155; }
  td { font-weight: 600; }
`;
