// oauthCardShell — 외부 로그인 사이 화면(연결 확인 /oauth/connect-confirm · 새 계정 확인 /oauth/new-account)이
//   같이 쓰는 카드 껍데기. 두 화면이 각자 그리면 규격이 갈라진다(.claude/rules/ui-components.md «껍데기는 빼서 같이 쓴다»).
//   값은 연결 확인 화면에서 그대로 옮겼다(2026-12-15).
import styled from 'styled-components';

export const Wrap = styled.div`
  min-height: 100vh; display: flex; align-items: center; justify-content: center;
  background: #F8FAFC; padding: 40px 20px;
`;
export const Card = styled.div`
  background: #FFFFFF; padding: 32px 28px; border-radius: 14px;
  max-width: 520px; width: 100%; text-align: center;
  box-shadow: 0 8px 32px rgba(15,23,42,0.08);
  display: flex; flex-direction: column; gap: 16px;
`;
export const Title = styled.h2`margin: 0; font-size: 1.125rem; font-weight: 700; color: #0F172A;`;
export const Desc = styled.p`margin: 0; font-size: 0.8125rem; color: #475569; line-height: 1.6;`;
export const Hint = styled.p`margin: 0; font-size: 0.75rem; color: #64748B; line-height: 1.6; padding: 10px 12px; background: #F8FAFC; border-radius: 8px;`;
export const Avatar = styled.img`width: 40px; height: 40px; border-radius: 11px; object-fit: cover;`;   /* 라운드 박스로 통일(LetterAvatar 규칙 = 크기×0.28) */
export const Spinner = styled.div`
  width: 32px; height: 32px; margin: 0 auto;
  border: 3px solid #E2E8F0; border-top-color: #14B8A6;
  border-radius: 50%; animation: spin 0.8s linear infinite;
  @keyframes spin { to { transform: rotate(360deg); } }
`;
export const ErrorMsg = styled.div`color: #B91C1C; font-size: 0.8125rem; padding: 10px; background: #FEF2F2; border-radius: 6px;`;
export const Actions = styled.div`display: flex; gap: 8px; justify-content: flex-end; margin-top: 8px;`;
export const PrimaryBtn = styled.button`
  padding: 10px 18px; background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 8px; font-size: 0.8125rem; font-weight: 600;
  cursor: pointer;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;
export const SecondaryBtn = styled.button`
  padding: 10px 16px; background: transparent; color: #475569;
  border: 1px solid #CBD5E1; border-radius: 8px; font-size: 0.8125rem; font-weight: 600;
  cursor: pointer;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.55; cursor: not-allowed; }
`;
export const AccountCard = styled.div`
  flex: 1; padding: 16px 12px; background: #F8FAFC; border-radius: 10px;
  display: flex; flex-direction: column; align-items: center; gap: 6px;
`;
export const AccountBadge = styled.div<{ $google?: boolean }>`
  font-size: 0.625rem; font-weight: 700; padding: 3px 8px; border-radius: 10px;
  background: ${p => p.$google ? '#FEF3C7' : '#CCFBF1'};
  color: ${p => p.$google ? '#92400E' : '#0F766E'};
  text-transform: uppercase; letter-spacing: 0.4px;
`;
export const AccountName = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
export const AccountEmail = styled.div`font-size: 0.6875rem; color: #64748B;`;
