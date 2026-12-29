// 템플릿 창의 카드·목록 껍데기 — «템플릿» 목록과 «다른 프로젝트» 목록이 같이 쓴다(TemplateSelectModal 에서 값 그대로 옮김, 2026-12-29).
import styled from 'styled-components';

export const ListToolbar = styled.div`
  display: flex; align-items: center; gap: 12px;
  padding-bottom: 4px;
`;
export const ResultCount = styled.div`
  font-size: 0.6875rem; color: #94A3B8; white-space: nowrap;
`;
export const Loading = styled.div`padding: 40px 20px; text-align: center; color: #64748B; font-size: 0.8125rem;`;
export const Empty = styled.div`padding: 40px 20px; text-align: center; color: #94A3B8; font-size: 0.8125rem;`;
export const Grid = styled.div`
  display: grid; gap: 10px;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  align-items: stretch;
`;
export const Card = styled.button`
  flex: 1;
  text-align: left; padding: 14px;
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 10px;
  cursor: pointer; font-family: inherit;
  display: flex; flex-direction: column; gap: 6px;
  min-height: 96px;
  transition: border-color 0.15s, background 0.15s;
  &:hover { border-color: #14B8A6; background: #F0FDFA; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.3); outline-offset: 2px; }
`;
export const CardName = styled.div`
  font-size: 0.8125rem; font-weight: 700; color: #0F172A;
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;
export const CardDesc = styled.div`
  font-size: 0.75rem; color: #64748B; line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
`;
export const CardMeta = styled.div`
  display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
  font-size: 0.6875rem; color: #94A3B8;
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px solid #F1F5F9;
`;
export const SystemBadge = styled.span`
  margin-left: auto;
  background: #F0FDFA; color: #0F766E;
  font-size: 0.625rem; font-weight: 700;
  padding: 2px 6px; border-radius: 4px;
`;
export const ErrorMsg = styled.div`font-size: 0.75rem; color: #DC2626; background: #FEF2F2; padding: 8px 10px; border-radius: 6px;`;
