// 통합 검색 창의 결과 줄 모양 — GlobalSearchModal 과 그 안의 도움말 칸(GlobalSearchHelp)이 같은 것을 쓴다.
import styled from 'styled-components';

export const GroupTitle = styled.div`
  padding: 8px 12px 4px;
  font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.4px;
  color: #94A3B8; text-transform: uppercase;
`;
export const Hit = styled.button`
  display: flex; align-items: center; gap: 10px;
  padding: 10px 12px;
  background: transparent; border: none; border-radius: 8px;
  text-align: left; cursor: pointer;
  &:hover { background: #F0FDFA; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 2px; }
`;
export const TypeBadge = styled.span<{ $color: string }>`
  flex-shrink: 0;
  padding: 2px 8px;
  background: ${p => p.$color}1A;
  color: ${p => p.$color};
  border-radius: 4px;
  font-size: 0.625rem; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.3px;
`;
export const HitMain = styled.div`flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px;`;
export const HitTitle = styled.div`
  font-size: 0.8125rem; color: #0F172A; font-weight: 500;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
export const HitSub = styled.div`
  font-size: 0.6875rem; color: #94A3B8;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
`;
