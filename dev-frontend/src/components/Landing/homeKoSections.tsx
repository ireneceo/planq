// 한국어 홈의 구역들 — 장면 → 하는 일 → 시작하는 방법 → 남는 장사 → 예시 → 만든 회사 → (고객 이야기) → 묻는 것 → 만든 사람.
//   순서·문구 원본 = docs/HOME_SCENE_DESIGN.md. ★ «예시» 카드에는 늘 «예시» 라고 적는다 — 실제 고객 이야기처럼 보이면 안 된다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { HOME_CASE_NUMBERS } from '../../config/homeCase';
import { PublicLink as Link } from './PublicLink';
import { Reveal } from './Reveal';
import { shotSrc } from './homeMotion';
import { Section, Container, SectionTitle, SectionDesc, FillCta } from './homeParts';
import { FaqList, FaqItem, FaqQ, FaqA } from './landingSections';

interface Qa { q: string; a: string }
interface Named { name: string; body: string }
interface Row { label: string; body: string }
interface Example { who: string; rows: Row[] }
interface Story { who: string; before: string; now: string; quote: string }

const useList = <T,>(key: string): T[] => {
  const { t } = useTranslation('landing');
  const v = t(key, { returnObjects: true }) as unknown;
  return Array.isArray(v) ? (v as T[]) : [];
};

const Head: React.FC<{ title: string; desc?: string; light?: boolean }> = ({ title, desc, light }) => (
  <>
    <Reveal as="h2"><Title as="span" $light={light}>{title}</Title></Reveal>
    {desc && <Reveal as="p"><Desc as="span" $teal={light}>{desc}</Desc></Reveal>}
  </>
);

export function KoScenes() {
  const { t } = useTranslation('landing');
  return (
    <Part $bg="white" data-testid="home-scenes">
      <Container>
        <Head title={t('homeKo.scenes.title')} />
        <Reveal>
          <SceneList>
            {useList<Qa>('homeKo.scenes.items').map((s) => (
              <Scene key={s.q}><SceneQ>"{s.q}"</SceneQ><SceneA>{s.a}</SceneA></Scene>
            ))}
          </SceneList>
          <Closing>{t('homeKo.scenes.closing')}</Closing>
        </Reveal>
      </Container>
    </Part>
  );
}

export function KoWhat() {
  const { t } = useTranslation('landing');
  return (
    <Part $bg="bg" data-testid="home-what">
      <Container>
        <Head title={t('homeKo.what.title')} />
        <Reveal>
          <Steps $cols={4}>
            {useList<Named>('homeKo.what.items').map((s, i) => (
              <Step key={s.name}><StepNum aria-hidden>{i + 1}</StepNum><div><StepName>{s.name}</StepName><Body>{s.body}</Body></div></Step>
            ))}
          </Steps>
          <LinkBox data-testid="home-linkbox">
            <StepName>{t('homeKo.what.linkBox.title')}</StepName>
            <Body>{t('homeKo.what.linkBox.body')}</Body>
          </LinkBox>
        </Reveal>
      </Container>
    </Part>
  );
}

export function KoStart() {
  const { t } = useTranslation('landing');
  return (
    <Part $bg="white" data-testid="home-steps">
      <Container>
        <Head title={t('homeKo.start.title')} desc={t('homeKo.start.desc')} />
        <Reveal>
          <Timeline>
            {useList<Named>('homeKo.start.items').map((s) => (
              <Moment key={s.name}><StepName>{s.name}</StepName><Body>{s.body}</Body></Moment>
            ))}
          </Timeline>
          <CtaLine><FillCta to="/register" data-testid="home-steps-start">{t('homeKo.start.cta')}</FillCta></CtaLine>
        </Reveal>
      </Container>
    </Part>
  );
}

export function KoProfit() {
  const { t } = useTranslation('landing');
  return (
    <Part $bg="engine" data-testid="home-profit">
      <Container><Head light title={t('homeKo.profit.title')} desc={t('homeKo.profit.desc')} /></Container>
    </Part>
  );
}

export function KoExamples() {
  const { t } = useTranslation('landing');
  return (
    <Part $bg="bg" data-testid="home-examples">
      <Container>
        <Head title={t('homeKo.examples.title')} />
        <Reveal>
          <Cards>
            {useList<Example>('homeKo.examples.items').map((e) => (
              <Card key={e.who} data-testid="home-example">
                <CardHead><Badge>{t('homeKo.examples.badge')}</Badge><CardWho>{e.who}</CardWho></CardHead>
                <Rows rows={e.rows} />
              </Card>
            ))}
          </Cards>
        </Reveal>
      </Container>
    </Part>
  );
}

const Rows: React.FC<{ rows: Row[] }> = ({ rows }) => (
  <Dl>{rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.body}</dd></div>)}</Dl>
);

export function KoOwnCase() {
  const { t } = useTranslation('landing');
  const n = HOME_CASE_NUMBERS;
  return (
    <Part $bg="white" data-testid="home-own-case">
      <Container>
        <Head title={t('homeKo.ownCase.title')} />
        <Reveal>
          <CaseGrid>
            <div>
              <CardWho as="p">{t('homeKo.ownCase.name')}</CardWho>
              <Rows rows={useList<Row>('homeKo.ownCase.rows')} />
              {n && <Numbers data-testid="home-case-numbers">{t('homeKo.ownCase.numbers', { tasks: n.tasks.toLocaleString('ko-KR'), docs: n.docs.toLocaleString('ko-KR') })}</Numbers>}
            </div>
            <CaseShot src={shotSrc('talk')} alt={t('homeKo.ownCase.shotAlt')} width={1440} height={900} loading="lazy" decoding="async" />
          </CaseGrid>
        </Reveal>
      </Container>
    </Part>
  );
}

/** 먼저 써 본 고객사 이야기 — 인터뷰 기록과 공개 동의가 있는 것만 homeKo.stories.items 에 넣는다. 비어 있으면 구역이 없다. */
export function KoStories() {
  const { t } = useTranslation('landing');
  const items = useList<Story>('homeKo.stories.items').filter((s) => s.who && s.before && s.now && s.quote);
  if (!items.length) return null;
  return (
    <Part $bg="bg" data-testid="home-stories">
      <Container>
        <Head title={t('homeKo.stories.title')} />
        <Cards>
          {items.map((s) => (
            <Card key={s.who}>
              <CardWho>{s.who}</CardWho>
              <Rows rows={[{ label: t('homeKo.stories.before'), body: s.before }, { label: t('homeKo.stories.now'), body: s.now }]} />
              <Closing as="blockquote">"{s.quote}"</Closing>
            </Card>
          ))}
        </Cards>
      </Container>
    </Part>
  );
}

export function KoFaq() {
  const { t } = useTranslation('landing');
  const items = useList<Qa>('homeKo.faq.items');
  return (
    <Part $bg="bg" data-testid="home-faq">
      <Container>
        <Head title={t('homeKo.faq.title')} />
        <Reveal>
          <FaqBox>
            {items.map((f, i) => (
              <Fold key={f.q} as="details">
                <summary><FaqQ>{f.q}</FaqQ></summary>
                <FaqA>{f.a}{i === items.length - 1 && <> <TextLink to="/pricing" data-testid="home-pricing-link">{t('homeKo.faq.pricing')}</TextLink></>}</FaqA>
              </Fold>
            ))}
          </FaqBox>
        </Reveal>
      </Container>
    </Part>
  );
}

export function KoMaker() {
  const { t } = useTranslation('landing');
  return (
    <Part $bg="white" data-testid="home-maker">
      <Container>
        <Head title={t('homeKo.maker.title')} />
        <Reveal>
          <MakerBody>{t('homeKo.maker.body')}</MakerBody>
          <TextLink to="/about" data-testid="home-about-link">{t('homeKo.maker.link')}</TextLink>
        </Reveal>
      </Container>
    </Part>
  );
}

// ─── styled ───
const Part = styled(Section)`
  padding: 104px 24px;
  @media (max-width: 768px) { padding: 64px 20px; }
`;
const Title = styled(SectionTitle)`display: block; margin: 0; text-wrap: balance; @media (max-width: 768px) { font-size: 1.625rem; }`;
const Desc = styled(SectionDesc)`display: block; margin-top: 16px; font-weight: 400;`;
const Body = styled.p`margin: 8px 0 0; font-size: 0.9375rem; line-height: 1.7; color: #475569; word-break: keep-all;`;

const SceneList = styled.ul`margin: 40px 0 0; padding: 0; list-style: none; border-top: 1px solid #E2E8F0; @media (max-width: 768px) { margin-top: 24px; }`;
const Scene = styled.li`
  display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 8px 32px; align-items: baseline;
  padding: 28px 0; border-bottom: 1px solid #E2E8F0;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); padding: 20px 0; }
`;
const SceneQ = styled.p`margin: 0; font-size: 1.375rem; font-weight: 700; line-height: 1.45; color: #0F172A; word-break: keep-all; @media (max-width: 768px) { font-size: 1.1875rem; }`;
const SceneA = styled.p`margin: 0; font-size: 1.0625rem; line-height: 1.7; color: #475569; word-break: keep-all; @media (max-width: 768px) { font-size: 0.9375rem; }`;
const Closing = styled.p`margin: 36px 0 0; font-size: 1.1875rem; font-weight: 600; line-height: 1.6; color: #0F766E; word-break: keep-all; @media (max-width: 768px) { margin-top: 24px; font-size: 1.0625rem; }`;

const Steps = styled.ol<{ $cols: number }>`
  margin: 44px 0 0; padding: 0; list-style: none; display: grid; gap: 32px 28px; grid-template-columns: repeat(${(p) => p.$cols}, minmax(0, 1fr));
  @media (max-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 640px) { margin-top: 28px; grid-template-columns: minmax(0, 1fr); gap: 22px; }
`;
const Step = styled.li`display: flex; flex-direction: column; gap: 14px; min-width: 0; @media (max-width: 640px) { flex-direction: row; }`;
const StepNum = styled.span`
  flex: 0 0 auto; width: 36px; height: 36px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
  background: #0F766E; color: #FFFFFF; font-size: 1rem; font-weight: 700;
`;
const StepName = styled.h3`margin: 0; font-size: 1.1875rem; font-weight: 700; line-height: 1.45; color: #0F172A; word-break: keep-all;`;
const LinkBox = styled.div`
  margin-top: 48px; padding: 28px 32px; border-radius: 16px; background: #F0FDFA; border: 1px solid #99F6E4;
  @media (max-width: 640px) { margin-top: 32px; padding: 22px 20px; }
`;

const Timeline = styled.ol`
  margin: 44px 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 28px;
  @media (max-width: 768px) { margin-top: 28px; grid-template-columns: minmax(0, 1fr); gap: 22px; }
`;
const Moment = styled.li`padding-top: 20px; border-top: 3px solid #14B8A6; min-width: 0; @media (max-width: 768px) { padding-top: 14px; }`;
const CtaLine = styled.div`margin-top: 40px; @media (max-width: 640px) { margin-top: 28px; text-align: center; & > a { width: min(100%, 320px); box-sizing: border-box; padding: 14px 20px; } }`;

const Cards = styled.div`
  margin-top: 40px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px;
  @media (max-width: 1024px) { grid-template-columns: minmax(0, 1fr); }
  @media (max-width: 640px) { margin-top: 24px; gap: 14px; }
`;
const Card = styled.article`min-width: 0; padding: 26px 24px; border-radius: 16px; background: #FFFFFF; border: 1px solid #E2E8F0; @media (max-width: 640px) { padding: 20px; }`;
const CardHead = styled.div`display: flex; align-items: center; gap: 10px; flex-wrap: wrap;`;
const Badge = styled.span`flex: 0 0 auto; padding: 3px 10px; border-radius: 999px; background: #F1F5F9; color: #475569; font-size: 0.75rem; font-weight: 700;`;
const CardWho = styled.h3`margin: 0; font-size: 1.0625rem; font-weight: 700; line-height: 1.45; color: #0F172A; word-break: keep-all;`;
const Dl = styled.dl`
  margin: 18px 0 0; display: flex; flex-direction: column; gap: 14px;
  dt { font-size: 0.8125rem; font-weight: 700; color: #0F766E; }
  dd { margin: 4px 0 0; font-size: 0.9375rem; line-height: 1.7; color: #334155; word-break: keep-all; }
`;
const CaseGrid = styled.div`
  margin-top: 36px; display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 48px; align-items: center;
  @media (max-width: 1024px) { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  @media (max-width: 640px) { margin-top: 22px; }
`;
const CaseShot = styled.img`display: block; width: 100%; height: auto; aspect-ratio: 16 / 10; border-radius: 12px; border: 1px solid #E2E8F0; box-shadow: 0 12px 40px rgba(15,23,42,0.08);`;
const Numbers = styled.p`margin: 22px 0 0; font-size: 1.0625rem; font-weight: 700; color: #0F172A; word-break: keep-all;`;

const FaqBox = styled(FaqList)`margin-top: 32px; max-width: 820px;`;
const Fold = styled(FaqItem)`
  padding: 0 20px; background: #FFFFFF;
  summary {
    padding: 16px 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; list-style: none;
    ${FaqQ} { margin: 0; word-break: keep-all; }
    &::-webkit-details-marker { display: none; }
    &::after { content: '+'; font-size: 1.25rem; font-weight: 300; color: #0F766E; }
    &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 8px; }
  }
  &[open] summary::after { content: '−'; }
  ${FaqA} { padding-bottom: 18px; word-break: keep-all; }
`;
const TextLink = styled(Link)`white-space: nowrap; font-size: 0.9375rem; font-weight: 600; color: #0F766E; text-decoration: underline; text-underline-offset: 3px;`;
const MakerBody = styled.p`margin: 24px 0 20px; max-width: 760px; font-size: 1.125rem; line-height: 1.85; color: #334155; word-break: keep-all; @media (max-width: 768px) { font-size: 1rem; }`;
