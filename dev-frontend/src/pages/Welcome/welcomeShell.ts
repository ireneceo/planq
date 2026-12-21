// 앱 셸 밖 전체 화면(«시작하기» /welcome · 세팅 초안 /setup)의 틀 — 한 벌 (2026-12-21).
//   두 화면이 각자 TopBar 를 그리면 갈라진다. 값은 옛 WelcomePage 그대로(TopBar 에 gap 12 만 더함).
import styled from 'styled-components';

export const Page = styled.div`
  min-height: 100vh; background: #F8FAFC;
  padding-top: var(--pq-safe-top, 0px);
`;
export const TopBar = styled.div`
  height: 60px; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 0 20px; background: #FFFFFF; border-bottom: 1px solid #E2E8F0;
`;
export const Brand = styled.div`
  font-size: 1.25rem; font-weight: 800; color: #0F172A; letter-spacing: -0.3px;
  span { color: #14B8A6; }
`;
export const TopBtn = styled.button`
  font-size: 0.8125rem; font-weight: 600; color: #475569; background: #FFFFFF;
  border: 1px solid #E2E8F0; border-radius: 8px; padding: 0 12px; min-height: 36px; cursor: pointer;
  &:hover { background: #F8FAFC; }
`;
