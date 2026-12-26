// 구축형 안내 — 공개 페이지 /enterprise/ (2026-12-25 · docs/ENTERPRISE_BUILD_PLAN.md 3장 A7).
//
// Irene: "구축형 개발은 나중에 한다고 해도 서비스 안내는 있어야 고객을 확보하지" · "꼭 있어야 하는데 아직 없는 건 없다고 할 필요 있어?
//   어차피 커스텀이라 구축기간 들어가는데 구축할 때 넣어야지"
// ★ 없는 기능을 «있다» 고도 «없다» 고도 쓰지 않는다 — «구축할 때 조건에 맞춰 넣는다» 가 이 상품의 사실이다.
// ★ 가격 금액·가동률 수치·외부 보안 인증 보유는 쓰지 않는다. 기간 숫자와 «24시간 접수·1시간 첫 응답» 은 조건 문장과 함께만 쓴다
//   (정본 docs/ENTERPRISE_SALES_KIT.md A장 — 숫자·기능표를 바꾸면 소개서 dev-backend/services/enterpriseKit/template.js 도 같이).
// ★ 제목에 «구축형» 만 쓰지 않는다 — /service 의 «시스템 구축» 컨설팅과 헷갈린다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import {
  Container, SubHero, Eyebrow, Title, Sub, Group, GroupTitle, GroupDesc, SmallCard, SmallName, SmallLead,
  CtaBand, CtaTitle, CtaSub, CtaBtn, FaqList, FaqItem, FaqQ, FaqA,
} from '../../components/Landing/landingSections';
import { PrimaryCta, SecondaryCta } from '../../components/Landing/landingShell';

const ASK_URL = '/contact?type=enterprise';
const FIT = ['data', 'own', 'size'] as const;
const CHOICES = ['manage', 'internet'] as const;
const BUILD = ['login', 'app', 'mail', 'storage', 'ai', 'brand'] as const;
const BASE = ['work', 'device', 'backup', 'audit', 'update', 'training'] as const;
const STEPS = ['talk', 'scope', 'quote', 'build', 'run'] as const;

const TIMES = ['base', 'sso', 'closed', 'app'] as const;
const PREPARE = ['server', 'person', 'values', 'none'] as const;
const FAQ_KEYS = ['period', 'price', 'cert', 'sso', 'closed', 'app', 'support', 'access', 'trial'] as const;
// 기능표 상태 — on 됩니다 · off 꺼집니다 · build 구축할 때 넣습니다(지금 제품에 없는 것은 build 로만)
type State = 'on' | 'off' | 'build';
const TABLE_ROWS: ReadonlyArray<readonly [string, State, State]> = [
  ['work', 'on', 'on'], ['docs', 'on', 'on'], ['crm', 'on', 'on'], ['hr', 'on', 'on'], ['mail', 'on', 'on'], ['inapp', 'on', 'on'],
  ['push', 'on', 'off'], ['extmail', 'on', 'off'], ['ai', 'on', 'off'], ['stt', 'on', 'off'],
  ['google', 'build', 'off'], ['sso', 'build', 'build'], ['apps', 'build', 'build'], ['update', 'on', 'on'],
];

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

      <Group $bg="bg" id="compare">
        <Container>
          <GroupTitle>{S('table.title')}</GroupTitle>
          <GroupDesc>{S('table.sub')}</GroupDesc>
          <Table data-testid="enterprise-table">
            <thead>
              <tr>
                <th scope="col">{S('table.colFeature')}</th>
                <th scope="col">{S('table.colOnline')}<small>{S('table.onlineHint')}</small></th>
                <th scope="col">{S('table.colClosed')}<small>{S('table.closedHint')}</small></th>
              </tr>
            </thead>
            <tbody>
              {TABLE_ROWS.map(([k, online, closed]) => (
                <tr key={k}>
                  <th scope="row">{S(`table.rows.${k}.name`)}<small>{S(`table.rows.${k}.note`)}</small></th>
                  <td><Label>{S('table.colOnline')}</Label><StateText $s={online}>{S(`table.state.${online}`)}</StateText></td>
                  <td><Label>{S('table.colClosed')}</Label><StateText $s={closed}>{S(`table.state.${closed}`)}</StateText></td>
                </tr>
              ))}
            </tbody>
          </Table>
          <TableFoot>{S('table.foot')}</TableFoot>
        </Container>
      </Group>

      <Group>
        <Container>
          <GroupTitle>{S('steps.title')}</GroupTitle>
          <StepList>
            {STEPS.map((k, i) => (
              <Step key={k}><StepNo>{i + 1}</StepNo><SmallName>{S(`steps.${k}.name`)}</SmallName><SmallLead>{S(`steps.${k}.lead`)}</SmallLead></Step>
            ))}
          </StepList>
          <PlanGrid>
            <PlanCard data-testid="enterprise-timeline">
              <PlanTitle>{S('timeline.title')}</PlanTitle>
              <TimeList>
                {TIMES.map((k) => <div key={k}><dt>{S(`timeline.${k}.name`)}</dt><dd>{S(`timeline.${k}.value`)}</dd></div>)}
              </TimeList>
              <PlanNote>{S('timeline.note')}</PlanNote>
            </PlanCard>
            <PlanCard>
              <PlanTitle>{S('prepare.title')}</PlanTitle>
              <PrepareList>{PREPARE.map((k) => <li key={k}>{S(`prepare.${k}`)}</li>)}</PrepareList>
            </PlanCard>
          </PlanGrid>
        </Container>
      </Group>

      <Group $bg="bg" id="faq">
        <Container>
          <GroupTitle>{S('faq.title')}</GroupTitle>
          <FaqWrap>
            <FaqList data-testid="enterprise-faq">
              {FAQ_KEYS.map((k) => (
                <FaqItem key={k}><FaqQ as="h3">{S(`faq.items.${k}.q`)}</FaqQ><FaqA>{S(`faq.items.${k}.a`)}</FaqA></FaqItem>
              ))}
            </FaqList>
          </FaqWrap>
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

const STATE_COLOR: Record<State, string> = { on: '#0F766E', off: '#64748B', build: '#0F172A' };
const Table = styled.table`
  width: 100%; border-collapse: separate; border-spacing: 0; background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; overflow: hidden;
  th, td { padding: 16px 20px; text-align: left; vertical-align: middle; border-top: 1px solid #E2E8F0; word-break: keep-all; }
  small { display: block; margin-top: 4px; font-size: 0.8125rem; font-weight: 400; color: #64748B; line-height: 1.6; }
  thead th { border-top: 0; background: #F0FDFA; font-size: 0.9375rem; font-weight: 700; color: #115E59; }
  thead th:not(:first-child), td { width: 200px; }
  tbody th { font-size: 0.9375rem; font-weight: 700; color: #0F172A; line-height: 1.5; }
  @media (max-width: 640px) {
    &, tbody, tr, tbody th, td { display: block; width: auto; }
    thead { display: none; }
    tr { padding: 16px; border-top: 1px solid #E2E8F0; }
    tr:first-child { border-top: 0; }
    tbody th { padding: 0 0 8px; border-top: 0; }
    td { padding: 6px 0; border-top: 0; display: flex; justify-content: space-between; gap: 12px; }
  }
`;
const Label = styled.span`display: none; font-size: 0.875rem; color: #64748B; @media (max-width: 640px) { display: inline; }`;
const StateText = styled.span<{ $s: State }>`font-size: 0.9375rem; font-weight: ${(p) => (p.$s === 'off' ? 400 : 700)}; color: ${(p) => STATE_COLOR[p.$s]};`;
const TableFoot = styled.p`margin: 16px 0 0; font-size: 0.875rem; color: #64748B; line-height: 1.7; word-break: keep-all;`;
const PlanGrid = styled.div`
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 48px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); }
`;
const PlanCard = styled.div`
  background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 24px;
  @media (max-width: 640px) { padding: 20px 16px; }
`;
const PlanTitle = styled.h3`margin: 0 0 12px; font-size: 1.125rem; font-weight: 700; color: #0F172A;`;
const TimeList = styled.dl`
  margin: 0;
  & > div { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; border-top: 1px solid #E2E8F0; font-size: 0.9375rem; line-height: 1.5; }
  dt { color: #334155; word-break: keep-all; }
  dd { margin: 0; font-weight: 700; color: #0F766E; text-align: right; word-break: keep-all; }
`;
const PlanNote = styled.p`margin: 12px 0 0; font-size: 0.8125rem; color: #64748B; line-height: 1.7; word-break: keep-all;`;
const PrepareList = styled.ul`
  margin: 0; padding: 0; list-style: none;
  li { padding: 12px 0; border-top: 1px solid #E2E8F0; font-size: 0.9375rem; color: #334155; line-height: 1.6; word-break: keep-all; }
`;
const FaqWrap = styled.div`margin-top: 24px;`;
