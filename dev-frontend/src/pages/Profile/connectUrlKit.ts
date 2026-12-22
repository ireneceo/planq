// 연결 주소를 보여 주고 복사하는 모양 — «연결된 AI 앱»·«다른 프로그램에 연결» 두 칸이 같이 쓴다.
import styled from 'styled-components';

/** AI 앱·다른 프로그램이 넣는 서버 URL — 지금 보고 있는 도메인 기준(개발·운영이 스스로 맞는다) */
export const agentServerUrl = () => `${window.location.origin}/agent/mcp`;

export const UrlRow = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 6px;`;
export const HelpLink = styled.a`
  align-self: flex-start; font-size: 0.75rem; font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
export const Url = styled.code`
  flex: 1 1 220px; min-width: 0; overflow-wrap: anywhere;
  padding: 6px 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem; color: #0F172A;
`;
export const CopyBtn = styled.button`
  height: 32px; padding: 0 12px; border-radius: 6px; cursor: pointer;
  background: #FFFFFF; border: 1px solid #CBD5E1; color: #334155; font-size: 0.75rem; font-weight: 600;
  &:hover { background: #F8FAFC; }
  &:focus-visible { outline: 2px solid #5EEAD4; outline-offset: 2px; }
`;
