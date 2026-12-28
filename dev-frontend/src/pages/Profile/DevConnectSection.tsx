// 다른 프로그램·개발에 연결 — 서버 URL 안내 (2026-12-22, Irene: «다른 개발에 우리 플랫폼 연동하고 싶으면 사용하게 서버url 제공 …
//   외부연동에 이런 것도 넣자. 가능하다고»).
//   주소는 AI 앱과 같은 하나(/agent/mcp). 되는 범위는 서버 허용목록(services/agent_oauth/config.js PROVIDERS)이 정한다 —
//   지금은 로그인 뒤 내 컴퓨터(localhost·127.0.0.1)로 돌아오는 프로그램만. 허용목록을 넓히면 이 문구와 도움말 «connect-your-own-app» 을 같이 고친다.
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { uiPublicPath } from '../../utils/uiPublicPath';
import { Section, SectionTitle, SectionSub } from './integrationStyles';
import { HowTo, Steps, StepHint } from '../../components/Common/setupSteps';
import { UrlRow, HelpLink, Url, CopyBtn, agentServerUrl } from './connectUrlKit';

const DevConnectSection: React.FC = () => {
  const { t } = useTranslation('profile');
  const [copied, setCopied] = useState<'url' | 'cli' | null>(null);
  const serverUrl = agentServerUrl();
  const cli = `claude mcp add --transport http planq ${serverUrl}`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  // 설정 › 외부 연동의 «서버 URL 보기» 에서 오면(?focus=dev) 이 칸으로 내려 준다
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('focus') !== 'dev') return undefined;
    const id = window.setTimeout(() => rootRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
    return () => window.clearTimeout(id);
  }, []);
  const copy = async (which: 'url' | 'cli') => {
    try {
      await navigator.clipboard.writeText(which === 'url' ? serverUrl : cli);
      setCopied(which); window.setTimeout(() => setCopied(null), 2000);
    } catch { /* 복사 불가 환경 — 글은 화면에 보인다 */ }
  };

  return (
    <Section data-testid="dev-connect" id="dev" ref={rootRef}>
      <SectionTitle>{t('devConnect.title')}</SectionTitle>
      <SectionSub>{t('devConnect.sub')}</SectionSub>
      <HowTo>
        <Steps>
          <li>
            <span>{t('devConnect.step1')}</span>
            <UrlRow>
              <Url data-testid="dev-connect-url">{serverUrl}</Url>
              <CopyBtn type="button" data-testid="dev-connect-copy" onClick={() => copy('url')}>{copied === 'url' ? t('aiApps.copied') : t('aiApps.copy')}</CopyBtn>
            </UrlRow>
            <StepHint>{t('devConnect.step1Hint')}</StepHint>
          </li>
          <li>
            <span>{t('devConnect.step2')}</span>
            <UrlRow>
              <Url data-testid="dev-connect-cli">{cli}</Url>
              <CopyBtn type="button" data-testid="dev-connect-cli-copy" onClick={() => copy('cli')}>{copied === 'cli' ? t('aiApps.copied') : t('aiApps.copy')}</CopyBtn>
            </UrlRow>
          </li>
          <li><span>{t('devConnect.step3')}</span></li>
        </Steps>
        <StepHint>{t('devConnect.works')}</StepHint>
        <StepHint>{t('devConnect.notYet')}</StepHint>
        <HelpLink href={uiPublicPath('/guide/a/connect-your-own-app')} target="_blank" rel="noopener noreferrer">{t('aiApps.helpLink')} ↗</HelpLink>
      </HowTo>
    </Section>
  );
};

export default DevConnectSection;
