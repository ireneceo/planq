// 구축형 안내 — 공개 페이지 /enterprise/ (2026-12-25 · docs/ENTERPRISE_BUILD_PLAN.md 3장 A7).
//
// Irene: "구축형 개발은 나중에 한다고 해도 서비스 안내는 있어야 고객을 확보하지" · "꼭 있어야 하는데 아직 없는 건 없다고 할 필요 있어?
//   어차피 커스텀이라 구축기간 들어가는데 구축할 때 넣어야지"
// ★ 없는 기능을 «있다» 고도 «없다» 고도 쓰지 않는다 — «구축할 때 조건에 맞춰 넣는다» 가 이 상품의 사실이다.
// ★ 가격·납기 숫자, 가동률·24시간, 외부 보안 인증은 쓰지 않는다(설치로 만들어 줄 수 있는 것이 아니다).
// ★ 제목에 «구축형» 만 쓰지 않는다 — /service 의 «시스템 구축» 컨설팅과 헷갈린다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import {
  Container, SubHero, Eyebrow, Title, Sub, Group, GroupTitle, GroupDesc, SmallCard, SmallName, SmallLead,
  CtaBand, CtaTitle, CtaSub, CtaBtn,
} from '../../components/Landing/landingSections';
import { PrimaryCta, SecondaryCta } from '../../components/Landing/landingShell';

const ASK_URL = '/contact?type=enterprise';
const FIT = ['data', 'own', 'size'] as const;
const CHOICES = ['manage', 'internet'] as const;
const BUILD = ['login', 'app', 'mail', 'storage', 'ai', 'brand'] as const;
const BASE = ['work', 'device', 'backup', 'audit', 'update', 'training'] as const;
const STEPS = ['talk', 'scope', 'quote', 'build', 'run'] as const;

const EnterprisePage: React.FC = () => {
  const { t } = useTranslation('landing');
  const S = (k: string) => t(`enterprisePage.${k}`) as string;
  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <HeroGrid>
          <HeroText>
            <Eyebrow>{S('eyebrow')}</Eyebrow>
            <Title>{S('title')}</Title>
            <Sub style={{ margin: 0 }}>{S('sub')}</Sub>
            <Btns>
              <PrimaryCta to={ASK_URL} data-testid="enterprise-ask">{S('ask')}</PrimaryCta>
              <SecondaryCta to="/pricing">{S('cloud')}</SecondaryCta>
            </Btns>
          </HeroText>
          <Server data-testid="enterprise-picture">
            <ServerHead>{S('pic.server')}</ServerHead>
            <ServerBody>
              <Slab $wide>{S('pic.a')}</Slab>
              <Slab>{S('pic.b')}</Slab>
              <Slab>{S('pic.c')}</Slab>
              <Store>{S('pic.data')}</Store>
            </ServerBody>
          </Server>
        </HeroGrid>
      </SubHero>

      <Group>
        <Container>
          <GroupTitle>{S('fit.title')}</GroupTitle>
          <Grid3>
            {FIT.map((k) => (
              <SmallCard key={k}><SmallName>{S(`fit.${k}.name`)}</SmallName><SmallLead>{S(`fit.${k}.lead`)}</SmallLead></SmallCard>
            ))}
          </Grid3>
        </Container>
      </Group>

      <Group $bg="bg">
        <Container>
          <GroupTitle>{S('choice.title')}</GroupTitle>
          <GroupDesc>{S('choice.sub')}</GroupDesc>
          <Grid2>
            {CHOICES.map((k) => (
              <Choice key={k}>
                <ChoiceQ>{S(`choice.${k}.q`)}</ChoiceQ>
                <Answer><b>{S('choice.yes')}</b><span>{S(`choice.${k}.yes`)}</span></Answer>
                <Answer><b>{S('choice.no')}</b><span>{S(`choice.${k}.no`)}</span></Answer>
              </Choice>
            ))}
          </Grid2>
        </Container>
      </Group>

      <Group id="build" data-testid="enterprise-build">
        <Container>
          <GroupTitle>{S('build.title')}</GroupTitle>
          <GroupDesc>{S('build.sub')}</GroupDesc>
          <Grid3>
            {BUILD.map((k) => (
              <SmallCard key={k}><SmallName>{S(`build.${k}.name`)}</SmallName><SmallLead>{S(`build.${k}.lead`)}</SmallLead></SmallCard>
            ))}
          </Grid3>
          <BaseTitle>{S('base.title')}</BaseTitle>
          <BaseList>{BASE.map((k) => <li key={k}>{S(`base.${k}`)}</li>)}</BaseList>
        </Container>
      </Group>

      <Group $bg="bg">
        <Container>
          <GroupTitle>{S('steps.title')}</GroupTitle>
          <StepList>
            {STEPS.map((k, i) => (
              <Step key={k}><StepNo>{i + 1}</StepNo><SmallName>{S(`steps.${k}.name`)}</SmallName><SmallLead>{S(`steps.${k}.lead`)}</SmallLead></Step>
            ))}
          </StepList>
        </Container>
      </Group>

      <CtaBand>
        <Container>
          <CtaTitle>{S('cta.title')}</CtaTitle>
          <CtaSub>{S('cta.sub')}</CtaSub>
          <CtaBtn to={ASK_URL}>{S('ask')}</CtaBtn>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default EnterprisePage;

// ─── styled (이 페이지에만 있는 것) ───
const HeroGrid = styled.div`
  max-width: 1080px; margin: 0 auto; padding: 0 24px; text-align: left;
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 440px); gap: 56px; align-items: center;
  @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); gap: 40px; }
  @media (max-width: 640px) { padding: 0 16px; }
`;
const HeroText = styled.div`min-width: 0;`;
const Btns = styled.div`
  margin-top: 28px; display: flex; gap: 10px; flex-wrap: wrap;
  @media (max-width: 640px) { & > a { flex: 1 1 100%; } }
`;
const Server = styled.div`
  border-radius: 12px; overflow: hidden; background: #0F766E; box-shadow: 0 20px 48px rgba(15, 23, 42, 0.18);
`;
const ServerHead = styled.div`padding: 14px 20px; background: #134E4A; color: #FFFFFF; font-weight: 700; font-size: 1rem;`;
const ServerBody = styled.div`padding: 20px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;`;
const Slab = styled.div<{ $wide?: boolean }>`
  ${(p) => p.$wide && 'grid-column: 1 / -1;'}
  padding: 20px 16px; border-radius: 8px; background: ${(p) => (p.$wide ? '#F0FDFA' : '#CCFBF1')}; color: #115E59;
  font-weight: 600; font-size: 0.9375rem; line-height: 1.5; word-break: keep-all;
`;
const Store = styled.div`
  grid-column: 1 / -1; padding: 22px 16px; border-radius: 8px; background: #115E59; border-top: 6px solid #5EEAD4;
  color: #FFFFFF; font-weight: 600; font-size: 0.9375rem; text-align: center; word-break: keep-all;
`;
const Grid3 = styled.div`
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 24px;
  @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
const Grid2 = styled.div`
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); }
`;
const Choice = styled.div`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 24px;
  @media (max-width: 640px) { padding: 20px 16px; }
`;
const ChoiceQ = styled.h3`margin: 0 0 8px; font-size: 1.125rem; font-weight: 700; color: #0F172A; line-height: 1.5; word-break: keep-all;`;
const Answer = styled.div`
  display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 12px; padding: 14px 0; border-top: 1px solid #E2E8F0;
  font-size: 0.9375rem; color: #475569; line-height: 1.7; word-break: keep-all;
  b { color: #0F766E; }
`;
const BaseTitle = styled.h3`margin: 48px 0 12px; font-size: 1.25rem; font-weight: 700; color: #0F172A;`;
const BaseList = styled.ul`
  margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 32px;
  li { padding: 14px 0; border-bottom: 1px solid #E2E8F0; font-size: 0.9375rem; color: #334155; line-height: 1.6; word-break: keep-all; }
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); }
`;
const StepList = styled.ol`
  margin: 24px 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 24px;
  @media (max-width: 1024px) { grid-template-columns: minmax(0, 1fr); gap: 20px; }
`;
const Step = styled.li`
  display: flex; flex-direction: column; gap: 8px; border-top: 3px solid #14B8A6; padding-top: 16px;
`;
const StepNo = styled.span`font-family: 'Outfit', sans-serif; font-size: 1.25rem; font-weight: 600; color: #0D9488;`;
