// «다른 언어로 보기» 띠 — 주소의 언어와 보는 사람의 언어가 다를 때 맨 위 한 줄 (2026-12-28).
//   자동으로 옮기지 않는다: 구글봇도 영어 브라우저라 같이 옮겨져 한국어 주소가 색인에서 빠진다.
//   문구는 «권하는 언어» 로 쓴다(한국어 화면이면 영어 문장) — landing.json langBand. 닫으면 다시 안 뜬다.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguagePair } from '../../hooks/useLanguagePair';
import { preferredLanguage } from '../../utils/langPreference';
import { LT } from './landingType';

const KEY = 'planq:lang-band-closed';
const isClosed = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };   // storage-ok: 로그인 전 방문자의 기기 단위 닫기

const LanguageBand: React.FC = () => {
  const { t } = useTranslation('landing');
  const { user } = useAuth();
  const { pathLang, hrefFor, choose, missingEn } = useLanguagePair();
  const [closed, setClosed] = useState(isClosed);
  const other = pathLang === 'ko' ? 'en' : 'ko';
  if (!pathLang || closed || preferredLanguage(user?.language) === pathLang || (other === 'en' && missingEn)) return null;
  const close = () => { setClosed(true); try { localStorage.setItem(KEY, '1'); } catch { /* 이번 화면에서만 닫힘 */ } };   // storage-ok: 로그인 전 방문자의 기기 단위 닫기
  return (
    <Band lang={other} data-testid="lang-band">
      <Go href={hrefFor(other)} hrefLang={other} data-testid="lang-band-go"
        onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); choose(other); }}>
        {t('langBand.go')} →
      </Go>
      <Close type="button" onClick={close} aria-label={t('langBand.close') as string} data-testid="lang-band-close">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
      </Close>
    </Band>
  );
};

export default LanguageBand;

const Band = styled.div`
  position: relative; display: flex; align-items: center; justify-content: center;
  min-height: 44px; padding: 0 48px; box-sizing: border-box;
  background: #F0FDFA; border-bottom: 1px solid #CCFBF1;
`;
const Go = styled.a`
  display: inline-flex; align-items: center; min-height: 44px;
  ${LT.small} font-weight: 600; color: #0F766E; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
const Close = styled.button`
  position: absolute; right: 4px; top: 0; width: 44px; height: 44px;
  display: inline-flex; align-items: center; justify-content: center;
  background: none; border: none; color: #475569; cursor: pointer;
  &:hover { color: #0F172A; }
`;
