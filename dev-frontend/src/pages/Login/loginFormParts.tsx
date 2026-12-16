// 로그인 화면 입력 부품 — 비밀번호 로그인과 이메일 코드 로그인(EmailCodeLogin)이 같은 모양을 쓴다.
//   LoginPage 에서 값 그대로 옮겼다(2026-12-16). 고치면 두 모드가 같이 바뀐다.
import styled from 'styled-components';

export const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 20px;
`;

export const InputGroup = styled.div`
  display: flex;
  flex-direction: column;
`;

export const Input = styled.input`
  padding: 14px 16px;
  border: 1px solid #E2E8F0;
  border-radius: 50px;
  font-size: 1rem;
  transition: all 0.2s;
  width: 100%;
  box-sizing: border-box;
  background: #F8FAFC;
  color: #0F172A;

  &::placeholder {
    color: #94A3B8;
  }

  &:hover {
    border-color: #CBD5E1;
  }

  &:focus {
    outline: none;
    border-color: #14B8A6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.1);
    background: #FFFFFF;
  }
`;

export const Button = styled.button`
  padding: 14px 24px;
  background: #0D9488;
  color: white;
  border: none;
  border-radius: 50px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
  margin-top: 8px;

  &:hover {
    background: #0F766E;
    transform: translateY(-2px);
    box-shadow: 0 10px 20px rgba(13, 148, 136, 0.3);
  }

  &:active {
    transform: translateY(0);
    background: #115E59;
  }

  &:disabled {
    background: #99F6E4;
    cursor: not-allowed;
    transform: none;
    box-shadow: none;
  }
`;

export const ErrorMessage = styled.div`
  background: #FEF2F2;
  color: #DC2626;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 0.875rem;
  border: 1px solid #FEE2E2;
`;

// 모드 바꾸기 줄(«이메일로 코드 받아 로그인» ↔ «비밀번호로 로그인») — 아래 링크들과 같은 청록 글자 버튼
export const ModeSwitch = styled.button`
  align-self: center;
  background: none;
  border: none;
  padding: 6px 8px;
  margin-top: 4px;
  color: #0D9488;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  border-radius: 6px;
  &:hover { text-decoration: underline; color: #0F766E; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  &:disabled { color: #94A3B8; cursor: not-allowed; text-decoration: none; }
`;

export const CodeHint = styled.p`
  margin: 0;
  font-size: 0.8125rem;
  color: #475569;
  line-height: 1.6;
  strong { color: #0F172A; word-break: break-all; }
`;

export const LinkRow = styled.div`
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-top: -8px;
`;
