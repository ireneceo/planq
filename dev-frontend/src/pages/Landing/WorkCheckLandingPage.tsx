// 무료 «내 업무 점검» 소개 — /service/check · /en/service/check (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §1·§10)
//
// 로그인 없이 보는 소개 화면이다. 메일 연결은 여기서 하지 않는다(가입 뒤 /work-check 에서) — §9.
// 버튼: 로그인 상태면 /work-check, 아니면 /register?redirect=/work-check
//   (redirect 는 «시작 목적지» 라 보통 가입으로 세고 «시작하기» 를 거쳐 돌아온다 — utils/welcomeGate SIGNUP_START_PATHS).
// SEO 정본 문구는 public/seo-pages.json `/service/check/` 한 줄.
import React from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { Container, Eyebrow, PrimaryCta, SecondaryCta } from '../../components/Landing/landingShell';
import { useAuth } from '../../contexts/AuthContext';
import { i18nArray } from '../../utils/i18nArray';
import { track } from '../../services/marketingTags';

const WorkCheckLandingPage: React.FC = () => {
  const { t } = useTranslation('landing');
  const { isAuthenticated } = useAuth();
  const W = (k: string) => t(`workCheckPage.${k}`) as string;
  const list = (k: string) => i18nArray<string>(t(`workCheckPage.${k}`, { returnObjects: true }));
  const startTo = isAuthenticated ? '/work-check' : '/register?redirect=%2Fwork-check';

  return (
    <LandingLayout transparentTop={false}>
      <Wrap>
        <Container>
          <Inner data-testid="workcheck-landing">
            <Eyebrow>{W('eyebrow')}</Eyebrow>
            <H1>{W('title')}</H1>
            <Lead>{W('sub')}</Lead>
            <Actions>
              <PrimaryCta to={startTo} onClick={() => track('pq_workcheck_start')} data-testid="workcheck-landing-start">
                {isAuthenticated ? W('ctaApp') : W('cta')}
              </PrimaryCta>
            </Actions>

            <Card>
              <CardTitle>{W('stepsTitle')}</CardTitle>
              <Steps>{list('steps').map((s, i) => <li key={i}><Num>{i + 1}</Num><span>{s}</span></li>)}</Steps>
            </Card>
            <Card>
              <CardTitle>{W('showsTitle')}</CardTitle>
              <Bullets>{list('shows').map((s, i) => <li key={i}>{s}</li>)}</Bullets>
            </Card>
            <Card>
              <CardTitle>{W('mailTitle')}</CardTitle>
              <Body>{W('mailBody')}</Body>
            </Card>
            <Card>
              <CardTitle>{W('trustTitle')}</CardTitle>
              <Bullets>{list('trust').map((s, i) => <li key={i}>{s}</li>)}</Bullets>
            </Card>
            <Card>
              <CardTitle>{W('afterTitle')}</CardTitle>
              <Body>{W('afterBody')}</Body>
            </Card>

            <Actions>
              <PrimaryCta to={startTo} onClick={() => track('pq_workcheck_start')}>{isAuthenticated ? W('ctaApp') : W('cta')}</PrimaryCta>
            </Actions>
            <Expert>
              <span>{W('expertTitle')}</span>
              <SecondaryCta to="/contact?type=quote&scope=audit">{W('expertBtn')}</SecondaryCta>
            </Expert>
          </Inner>
        </Container>
      </Wrap>
    </LandingLayout>
  );
};

export default WorkCheckLandingPage;

const Wrap = styled.section`padding: 72px 0 96px; background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 40%); @media (max-width: 640px) { padding: 40px 0 64px; }`;
const Inner = styled.div`max-width: 680px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px;`;
const H1 = styled.h1`margin: 0; font-size: 2rem; font-weight: 700; color: #0F172A; line-height: 1.35; word-break: keep-all; @media (max-width: 640px) { font-size: 1.5rem; }`;
const Lead = styled.p`margin: 0; font-size: 1rem; color: #475569; line-height: 1.7; word-break: keep-all;`;
const Actions = styled.div`display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px;`;
const Card = styled.div`background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; padding: 22px 24px; display: flex; flex-direction: column; gap: 12px; @media (max-width: 640px) { padding: 18px; }`;
const CardTitle = styled.h2`margin: 0; font-size: 1.0625rem; font-weight: 700; color: #0F172A;`;
const Body = styled.p`margin: 0; font-size: 0.9375rem; color: #334155; line-height: 1.7; word-break: keep-all;`;
const Steps = styled.ol`
  margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px;
  li { display: flex; align-items: center; gap: 12px; font-size: 0.9375rem; color: #334155; line-height: 1.5; word-break: keep-all; }
`;
const Num = styled.span`
  flex-shrink: 0; width: 32px; height: 32px; border-radius: 8px; background: #CCFBF1; color: #0F766E;
  display: inline-flex; align-items: center; justify-content: center; font-size: 0.8125rem; font-weight: 700;
`;
const Bullets = styled.ul`
  margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px;
  li { font-size: 0.9375rem; color: #334155; line-height: 1.6; word-break: keep-all; }
`;
const Expert = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  margin-top: 8px; padding: 16px 20px; border-radius: 12px; background: #F8FAFC; border: 1px solid #E2E8F0;
  font-size: 0.9375rem; color: #334155;
`;
