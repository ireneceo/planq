// KO · EN 글자 토글 — 로그인 전 화면(로그인·가입·약관)에서 언어를 바꾸는 한 벌.
//   2026-12-08 외국인 사용성 점검 P1 (docs/FOREIGN_USER_AUDIT_2026-12-08.md) — 로그인·가입 화면에 언어 바꾸기가 없어
//   브라우저가 한국어인 외국인(또는 그 반대)이 바꿀 길이 없었다. 약관(LegalPage)의 토글을 빼서 같이 쓴다.
//   고른 언어는 rememberLanguage(i18nextLng)로 기억한다 — 가입하면 그 언어가 계정 언어(default_language)로 간다.
//   랜딩 GNB 는 어두운 배경 뒤집기($light)·모바일 시트 보정이 있어 자기 것을 그대로 둔다(LandingLayout).
// autosave-exempt: 고른 즉시 화면 언어가 바뀌는 것이 곧 결과다(저장할 서버 값 없음 — 로그인 전).
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { rememberLanguage } from '../../utils/langPreference';

const LangSwitch: React.FC<{ className?: string }> = ({ className }) => {
  const { i18n } = useTranslation();
  const isKo = !(i18n.language || '').startsWith('en');
  const choose = (l: 'ko' | 'en') => { rememberLanguage(l); void i18n.changeLanguage(l); };
  return (
    <Lang className={className} data-testid="lang-switch">
      <LangBtn $active={isKo} type="button" aria-pressed={isKo} lang="ko" onClick={() => choose('ko')}>KO</LangBtn>
      <LangDiv aria-hidden="true">·</LangDiv>
      <LangBtn $active={!isKo} type="button" aria-pressed={!isKo} lang="en" onClick={() => choose('en')}>EN</LangBtn>
    </Lang>
  );
};

export default LangSwitch;

const Lang = styled.div`display:inline-flex;align-items:center;gap:4px;`;
const LangBtn = styled.button<{ $active: boolean }>`
  background:none;border:none;padding:4px 8px;min-height:32px;
  font-size:0.75rem;font-weight:${p => p.$active ? 700 : 500};
  color:${p => p.$active ? '#0F766E' : '#94A3B8'};
  cursor:pointer;
  &:hover{color:#0F172A;}
`;
const LangDiv = styled.span`color:#CBD5E1;`;
