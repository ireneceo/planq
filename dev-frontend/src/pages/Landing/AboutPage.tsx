// 소개 — PlanQ 가 무엇인지 → 하는 일 → 미션·가치 → 걸어온 길 → 창업자 이야기 → 컨설팅으로 잇는 한 줄.
// ★ 2026-10-12 «브랜드스토리» 를 «소개» 로 (Irene: "브랜드스토리가 [소개]로 바뀐 다음 플랜큐 소개페이지로 필요한 내용 보완" → Fable 판정).
//   첫 방문자가 창업자 에세이부터 읽고 제품을 못 읽던 순서를 바꿨다. **새 문장은 쓰지 않는다** —
//   정의·슬로건(hero.*)·기능 한 줄(features.q.*)·미션·가치·타임라인·에세이는 기존 문구 그대로 옮겼고,
//   새로 생긴 것은 섹션 소제목(라벨)뿐이다. 포지셔닝 문장은 Irene 만 정한다(memory feedback_positioning_needs_explicit_decision).
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { i18nArray } from '../../utils/i18nArray';
import LandingLayout from '../../components/Landing/LandingLayout';
import { useReveal } from '../../hooks/useReveal';
import YouTubeLite from '../../components/Common/YouTubeLite';
import { useMarketingVideos } from '../../hooks/useMarketingVideos';

/** 브랜드 스토리 문단 — `pull' 이면 강조 문장(원문의 작은따옴표 대사). */
type StoryBlock = { text: string; pull?: boolean };

const VALUES = ['simplicity', 'execution', 'evidence'] as const;
const MILESTONES = [0, 1, 2, 3] as const;
// 홈 «Features» 섹션과 같은 한 줄 설명(features.q.*)을 그대로 쓴다 — 소개가 기능 설명을 따로 갖지 않는다.
const MODULES = ['talk', 'task', 'note', 'mail', 'docs', 'calendar', 'file', 'project', 'bill', 'sale'] as const;

const Reveal: React.FC<{ children: React.ReactNode; as?: React.ElementType }> = ({ children, as = 'div' }) => {
  const ref = useReveal<HTMLElement>();
  const Tag = as as 'div';
  return <Tag ref={ref as React.RefObject<HTMLDivElement>} className="reveal">{children}</Tag>;
};

const AboutPage: React.FC = () => {
  const { t } = useTranslation('landing');
  // 브랜드 영상(placement about_brand · DEMO_VIDEO_DESIGN §10) — 없으면 아무것도 안 그린다.
  const { videos: brandVideos } = useMarketingVideos({ placement: 'about_brand' });
  const brandVideo = brandVideos[0] || null;

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Eyebrow>{t('aboutPage.introEyebrow', 'ABOUT PLANQ')}</Eyebrow>
          <Title>{t('hero.slogan', '일이 일이 되지 않게')}</Title>
          <Sub>{t('hero.purpose1')}</Sub>
          {brandVideo && <BrandVideo data-testid="about-brand-video"><YouTubeLite video={brandVideo} /></BrandVideo>}
        </Container>
      </SubHero>

      <ModulesSection>
        <Container>
          <Reveal as="div"><Eyebrow>{t('aboutPage.what.eyebrow', 'WHAT PLANQ DOES')}</Eyebrow></Reveal>
          <Reveal as="h2"><ValuesTitle>{t('aboutPage.what.title', 'PlanQ 로 하는 일')}</ValuesTitle></Reveal>
          <ModulesGrid>
            {MODULES.map(k => (
              <Reveal key={k}>
                <ModuleCard>
                  <ModuleName>{t(`features.q.${k}.name`)}</ModuleName>
                  <ModuleDesc>{t(`features.q.${k}.desc`)}</ModuleDesc>
                </ModuleCard>
              </Reveal>
            ))}
          </ModulesGrid>
          <ModulesMore to="/features" data-testid="about-features-link">{t('aboutPage.what.more', '기능 자세히 보기 →')}</ModulesMore>
        </Container>
      </ModulesSection>

      <MissionSection>
        <Container>
          <Reveal as="div"><Eyebrow $light>{t('aboutPage.mission.eyebrow', 'MISSION')}</Eyebrow></Reveal>
          <Reveal as="h2"><MissionTitle>{t('aboutPage.mission.title', '일을 일답게 하다.')}</MissionTitle></Reveal>
          <Reveal as="p"><MissionDesc>{t('aboutPage.mission.desc', '사람은 일에 집중해야 합니다. 도구를 관리하는 데 시간을 쓰면 안 됩니다. PlanQ는 흩어진 업무를 하나로 모아, 도구가 사라지고 일만 남는 경험을 만듭니다.')}</MissionDesc></Reveal>
        </Container>
      </MissionSection>

      <ValuesSection>
        <Container>
          <Reveal as="div"><Eyebrow>{t('aboutPage.values.eyebrow', 'VALUES')}</Eyebrow></Reveal>
          <Reveal as="h2"><ValuesTitle>{t('aboutPage.values.title', '우리가 믿는 세 가지')}</ValuesTitle></Reveal>
          <ValuesGrid>
            {VALUES.map((k, i) => (
              <Reveal key={k}>
                <ValueCard style={{ transitionDelay: `${i * 80}ms` }}>
                  <ValueNum>{String(i + 1).padStart(2, '0')}</ValueNum>
                  <ValueName>{t(`aboutPage.values.items.${k}.name`)}</ValueName>
                  <ValueDesc>{t(`aboutPage.values.items.${k}.desc`)}</ValueDesc>
                </ValueCard>
              </Reveal>
            ))}
          </ValuesGrid>
        </Container>
      </ValuesSection>

      <TimelineSection>
        <Container>
          <Reveal as="div"><Eyebrow>{t('aboutPage.timeline.eyebrow', 'TIMELINE')}</Eyebrow></Reveal>
          <Reveal as="h2"><TimelineTitle>{t('aboutPage.timeline.title', '여기까지 왔습니다')}</TimelineTitle></Reveal>
          <TimelineList>
            {MILESTONES.map(i => (
              <Reveal key={i}>
                <TimelineItem>
                  <TimelineYear>{t(`aboutPage.timeline.items.${i}.year`)}</TimelineYear>
                  <TimelineDivider />
                  <TimelineContent>
                    <TimelineLabel>{t(`aboutPage.timeline.items.${i}.label`)}</TimelineLabel>
                    <TimelineDesc>{t(`aboutPage.timeline.items.${i}.desc`)}</TimelineDesc>
                  </TimelineContent>
                </TimelineItem>
              </Reveal>
            ))}
          </TimelineList>
        </Container>
      </TimelineSection>

      {/* ★ 2026-09-07 — 여기는 **실제 브랜드 스토리**다 (운영 Q docs "PlanQ 브랜드 스토리").
          여태 "15년 넘게 글로벌 클라이언트와 원격으로…" 같은 지어낸 문장이 실존 인물의
          말인 것처럼 인용문으로 걸려 있었다. 사람 이야기를 지어내지 않는다 —
          정본은 문서 한 곳이고, 화면은 그것을 옮긴다.
          본문은 i18n JSON 의 배열(aboutPage.story.paras)로 두어 문단이 늘어도 코드가 안 바뀐다.
          pull 은 문단 사이에 끼우는 강조 문장(원문의 작은따옴표 대사). */}
      <StorySection data-testid="about-founder-story">
        <Container>
          <StoryBody>
            <Reveal as="div"><Eyebrow>{t('aboutPage.eyebrow', 'BRAND STORY')}</Eyebrow></Reveal>
            <Reveal as="h2"><StoryTitle>{t('aboutPage.title1')}</StoryTitle></Reveal>
            <Reveal as="p"><StorySub>{t('aboutPage.sub')}</StorySub></Reveal>
            {i18nArray<StoryBlock>(t('aboutPage.story.blocks', { returnObjects: true })).map((blk, i) => (
              <Reveal key={i}>
                {blk.pull
                  ? <StoryPull>{blk.text}</StoryPull>
                  : <StoryPara>{blk.text}</StoryPara>}
              </Reveal>
            ))}
            <Reveal>
              <StoryQuote>
                <QuoteText>{t('aboutPage.story.closing')}</QuoteText>
                <QuoteCite>— {t('aboutPage.cite')}</QuoteCite>
              </StoryQuote>
            </Reveal>
          </StoryBody>
        </Container>
      </StorySection>

      {/* 컨설팅(워프로랩 스튜디오)과는 한 줄로만 잇는다 — 요금제 하단과 같은 문구(끼워팔기 금지, 2026-06-23). */}
      <ConsultRow>
        <Container>
          <ConsultInner>
            <ConsultText>{t('pricingPage.consulting.text')}</ConsultText>
            <ConsultLink to="/service">{t('pricingPage.consulting.link')}</ConsultLink>
          </ConsultInner>
        </Container>
      </ConsultRow>

      <CtaBand>
        <Container>
          <CtaTitle>{t('aboutPage.cta.title', '같이 일을 일답게 만들어요.')}</CtaTitle>
          <CtaSub>{t('aboutPage.cta.sub', '14일 무료 체험으로 PlanQ를 직접 경험해보세요.')}</CtaSub>
          <CtaButtons>
            <CtaPrimary to="/register">{t('aboutPage.cta.primary', '무료로 시작하기')}</CtaPrimary>
            <CtaSecondary to="/contact">{t('aboutPage.cta.secondary', '문의하기')}</CtaSecondary>
          </CtaButtons>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default AboutPage;

// ─── styled ───
const Container = styled.div`max-width: 1080px; margin: 0 auto; padding: 0 24px; @media (max-width: 640px) { padding: 0 16px; }`;
const SubHero = styled.section`
  padding: 96px 0 64px;
  background: linear-gradient(180deg, #F0FDFA 0%, #FFFFFF 100%);
  text-align: center;
`;
const Eyebrow = styled.div<{ $light?: boolean }>`
  font-family: 'Outfit', sans-serif;
  font-size: 0.8125rem; font-weight: 500;
  color: ${p => p.$light ? '#5EEAD4' : '#0D9488'};
  letter-spacing: 3px; margin-bottom: 16px;
`;
const Title = styled.h1`
  font-size: 2.75rem; font-weight: 700; color: #0F172A;
  line-height: 1.3; word-break: keep-all; margin-bottom: 20px;
  @media (max-width: 768px) { font-size: 2rem; }
`;
const Sub = styled.p`
  font-size: 1.0625rem; font-weight: 300; color: #64748B;
  line-height: 1.7; max-width: 640px; margin: 0 auto;
`;

const StorySection = styled.section`
  padding: 64px 0 96px; background: #FFFFFF;
  .reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.7s ease-out, transform 0.7s ease-out; }
  .reveal.in { opacity: 1; transform: none; }
`;
const StoryBody = styled.div`
  max-width: 720px; margin: 0 auto;
`;
const StoryPara = styled.p`
  margin: 0 0 20px; font-size: 1.0625rem; line-height: 1.9; color: #334155;
  word-break: keep-all;
  @media (max-width: 640px) { font-size: 1rem; line-height: 1.8; margin-bottom: 16px; }
`;
/** 원문에서 작은따옴표로 떠 있던 문장 — 읽는 흐름의 쉼표 역할이라 크게 띄운다. */
const StoryPull = styled.p`
  margin: 32px 0; padding: 0 0 0 18px;
  border-left: 3px solid #14B8A6;
  font-size: 1.25rem; font-weight: 700; line-height: 1.7; color: #0F172A;
  word-break: keep-all;
  @media (max-width: 640px) { font-size: 1.0625rem; margin: 24px 0; }
`;
const StoryQuote = styled.div`
  padding: 56px 64px;
  border-left: 4px solid #14B8A6;
  background: #FAFBFC;
  border-radius: 0 16px 16px 0;
  max-width: 800px; margin: 0 auto;
  @media (max-width: 768px) { padding: 32px 28px; }
`;
const QuoteText = styled.p`
  font-size: 1.1875rem; font-weight: 300; color: #334155;
  line-height: 1.85; font-style: italic; word-break: keep-all;
`;
const QuoteCite = styled.cite`
  display: block; margin-top: 24px;
  font-size: 0.875rem; color: #64748B;
  font-style: normal; font-weight: 500;
`;

const StoryTitle = styled.h2`
  font-size: 2rem; font-weight: 700; color: #0F172A; margin: 0 0 12px; letter-spacing: -0.5px; word-break: keep-all;
  @media (max-width: 768px) { font-size: 1.5rem; }
`;
const StorySub = styled.p`
  font-size: 1rem; font-weight: 300; color: #64748B; line-height: 1.7; margin: 0 0 40px;
`;

const ModulesSection = styled.section`
  padding: 72px 0 96px; background: #FFFFFF;
  .reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.7s ease-out, transform 0.7s ease-out; }
  .reveal.in { opacity: 1; transform: none; }
`;
const ModulesGrid = styled.div`
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 768px) { grid-template-columns: 1fr; }
`;
const ModuleCard = styled.div`
  height: 100%; box-sizing: border-box;
  padding: 24px 28px; background: #FAFBFC;
  border: 1px solid #E2E8F0; border-radius: 12px;
  @media (max-width: 640px) { padding: 20px; }
`;
const ModuleName = styled.div`
  font-family: 'Outfit', sans-serif;
  font-size: 1.125rem; font-weight: 600; color: #0D9488; margin-bottom: 8px;
`;
const ModuleDesc = styled.p`font-size: 0.875rem; color: #475569; line-height: 1.7; margin: 0; word-break: keep-all;`;
const ModulesMore = styled(Link)`
  display: inline-block; margin-top: 28px;
  font-size: 0.9375rem; font-weight: 600; color: #0F766E; text-decoration: none;
  &:hover { color: #115E59; text-decoration: underline; }
`;

const ConsultRow = styled.section`padding: 0 0 72px; background: #FFFFFF;`;
const ConsultInner = styled.div`
  max-width: 720px; margin: 0 auto; padding: 20px 24px;
  display: flex; align-items: center; justify-content: space-between; gap: 12px 24px; flex-wrap: wrap;
  border: 1px dashed #CBD5E1; border-radius: 12px;
`;
const ConsultText = styled.div`font-size: 0.875rem; color: #475569; line-height: 1.6; word-break: keep-all;`;
const ConsultLink = styled(Link)`
  font-size: 0.875rem; font-weight: 600; color: #0F766E; text-decoration: none; white-space: nowrap;
  &:hover { color: #115E59; text-decoration: underline; }
`;

const MissionSection = styled.section`
  padding: 96px 0;
  background: linear-gradient(160deg, #134E4A 0%, #0F172A 100%);
  color: #FFFFFF;
  text-align: center;
  .reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.7s ease-out, transform 0.7s ease-out; }
  .reveal.in { opacity: 1; transform: none; }
`;
const MissionTitle = styled.h2`
  font-size: 3.5rem; font-weight: 800; letter-spacing: -1.2px;
  line-height: 1.2; margin: 0 0 24px;
  @media (max-width: 768px) { font-size: 2.25rem; }
`;
const MissionDesc = styled.p`
  font-size: 1.0625rem; color: #99F6E4; font-weight: 300;
  line-height: 1.8; max-width: 720px; margin: 0 auto;
  word-break: keep-all;
`;

const ValuesSection = styled.section`
  padding: 96px 0; background: #FFFFFF;
  .reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.7s ease-out, transform 0.7s ease-out; }
  .reveal.in { opacity: 1; transform: none; }
`;
const ValuesTitle = styled.h2`
  font-size: 2rem; font-weight: 700; color: #0F172A; margin: 0 0 48px;
  letter-spacing: -0.5px;
  @media (max-width: 768px) { font-size: 1.5rem; }
`;
const ValuesGrid = styled.div`
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px;
  @media (max-width: 900px) { grid-template-columns: 1fr; }
`;
const ValueCard = styled.div`
  padding: 40px 32px; background: #FAFBFC;
  border: 1px solid #E2E8F0; border-radius: 16px;
`;
const ValueNum = styled.div`
  font-family: 'Outfit', sans-serif;
  font-size: 3rem; font-weight: 200; color: #5EEAD4;
  margin-bottom: 16px;
`;
const ValueName = styled.div`font-size: 1.25rem; font-weight: 700; color: #0F172A; margin-bottom: 12px;`;
const ValueDesc = styled.p`font-size: 0.875rem; color: #64748B; line-height: 1.7; font-weight: 400; word-break: keep-all;`;

const TimelineSection = styled.section`
  padding: 96px 0; background: #FAFBFC;
  .reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.7s ease-out, transform 0.7s ease-out; }
  .reveal.in { opacity: 1; transform: none; }
`;
const TimelineTitle = styled.h2`
  font-size: 2rem; font-weight: 700; color: #0F172A; margin: 0 0 48px;
  letter-spacing: -0.5px;
  @media (max-width: 768px) { font-size: 1.5rem; }
`;
const TimelineList = styled.div`display: flex; flex-direction: column; gap: 16px;`;
const TimelineItem = styled.div`
  display: grid; grid-template-columns: 100px 24px 1fr; gap: 24px;
  align-items: stretch;
  padding: 24px 28px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 12px;
  @media (max-width: 640px) { grid-template-columns: 80px 16px 1fr; gap: 14px; padding: 20px; }
`;
const TimelineYear = styled.div`
  font-family: 'Outfit', sans-serif;
  font-size: 1.375rem; font-weight: 600; color: #0D9488;
  display: flex; align-items: center;
`;
const TimelineDivider = styled.div`
  width: 2px; background: #99F6E4; height: 100%;
  justify-self: center; align-self: stretch;
`;
const TimelineContent = styled.div`display: flex; flex-direction: column; gap: 6px; padding: 4px 0;`;
const TimelineLabel = styled.div`font-size: 1rem; font-weight: 700; color: #0F172A;`;
const TimelineDesc = styled.div`font-size: 0.875rem; color: #64748B; line-height: 1.6; word-break: keep-all;`;

const CtaBand = styled.section`
  padding: 96px 0;
  background: linear-gradient(160deg, #0F172A 0%, #134E4A 100%);
  color: #FFFFFF; text-align: center;
  ${Container} { display: flex; flex-direction: column; align-items: center; gap: 16px; }
`;
const CtaTitle = styled.h2`font-size: 2rem; font-weight: 700; line-height: 1.4; margin: 0; word-break: keep-all; @media (max-width: 768px) { font-size: 1.5rem; }`;
const CtaSub = styled.p`font-size: 0.9375rem; color: #94A3B8; font-weight: 300; margin: 0;`;
const CtaButtons = styled.div`display: flex; gap: 12px; margin-top: 12px; flex-wrap: wrap; justify-content: center;`;
const CtaPrimary = styled(Link)`
  padding: 16px 36px; border-radius: 999px;
  background: #14B8A6; color: #FFFFFF;
  font-size: 0.9375rem; font-weight: 500; text-decoration: none;
  transition: all 0.3s; box-shadow: 0 0 40px rgba(20,184,166,0.3);
  &:hover { background: #0D9488; transform: translateY(-2px); }
`;
const CtaSecondary = styled(Link)`
  padding: 16px 36px; border-radius: 999px;
  background: transparent; color: #94A3B8;
  border: 1px solid rgba(255,255,255,0.18);
  font-size: 0.9375rem; font-weight: 400; text-decoration: none;
  transition: all 0.3s;
  &:hover { color: #FFFFFF; border-color: rgba(255,255,255,0.32); }
`;
const BrandVideo = styled.div`max-width: 760px; margin: 32px auto 0; text-align: left;`;
