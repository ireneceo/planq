// «연결 제안» 모양 한 벌 — 메일 옆 칸(MailLinkSuggestBar)과 고객 상세(ClientLinkSuggestions)가 같이 쓴다.
import styled from 'styled-components';

export const SuggestBox = styled.div`
  display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; min-width: 0;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
`;
export const SuggestText = styled.div`font-size: 0.8125rem; line-height: 1.45; color: #0F172A; overflow-wrap: anywhere;`;
export const SuggestMeta = styled.div`font-size: 0.75rem; line-height: 1.4; color: #64748B; overflow-wrap: anywhere;`;
export const SuggestActions = styled.div`display: flex; flex-wrap: wrap; align-items: center; gap: 6px;`;
export const SuggestLink = styled.button`
  align-self: flex-start; min-height: 36px; padding: 0; font-size: 0.75rem; font-weight: 600; color: #0F766E;
  background: none; border: none; cursor: pointer; text-align: left;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #99F6E4; border-radius: 6px; }
  &:disabled { color: #94A3B8; cursor: default; text-decoration: none; }
`;
export const SuggestError = styled.div`font-size: 0.75rem; color: #B91C1C;`;
