// 한국어 홈 — 고객이 겪는 장면 중심 (2026-12-30 · 문구 원본 = Irene 최종본 2026-12-29 · docs/HOME_SCENE_DESIGN.md).
//   ★ 문구(landing.json homeKo)는 글자 그대로다 — 방에서 새로 짓거나 다듬지 않는다.
//   ★ 맨 아래 서비스 소개·Google Calendar 문장과 개인정보처리방침 링크는 Google 앱 심사가 홈에서 보는 것이다 — 지우지 않는다.
//   첫 화면 바로 아래는 «직접 눌러 보는 칸» 자리다(2단계 — 서버와 같이 들어온다).
import styled, { keyframes } from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import { HeroStage, darkRevealCss, useDarkReveal } from '../../components/Landing/homeMotion';
import { FillCta, CtaSecondary } from '../../components/Landing/homeParts';
import { KoScenes, KoWhat, KoStart, KoProfit, KoExamples, KoOwnCase, KoStories, KoFaq, KoMaker } from '../../components/Landing/homeKoSections';
import NotionMove from '../../components/Landing/NotionMove';
import { START_CALL_URL } from '../../config/startCall';

const HomeKoPage: React.FC = () => {
  const { t } = useTranslation('landing');
  const finalRef = useDarkReveal(true);
  return (
    <LandingLayout pill>
      <Hero data-testid="home-hero">
        <HeroInner>
          <HeroLogo src="/planQ_white_new.svg" alt="PlanQ" />
          <HeroSlogan>{t('hero.slogan')}</HeroSlogan>
          <HeroEyebrow>{t('homeKo.hero.eyebrow')}</HeroEyebrow>
          <HeroTitle data-testid="home-h1">{t('homeKo.hero.title1')} <br />{t('homeKo.hero.title2')}</HeroTitle>
          <HeroDesc>{t('homeKo.hero.desc')}</HeroDesc>
          <CtaRow>
            <FillCta to="/register" data-testid="home-hero-start">{t('homeKo.hero.primary')}</FillCta>
            <OutlineCta to={START_CALL_URL} data-testid="home-hero-call">{t('homeKo.hero.secondary')}</OutlineCta>
          </CtaRow>
          <HeroNote>{t('homeKo.hero.note')}</HeroNote>
          <NotionMove place="home" dark />
        </HeroInner>
        <HeroStage alt={t('homeKo.hero.shotAlt')}>
          <picture>
            <source media="(max-width: 767px)" srcSet="/screenshots/home/team-tasks-m.webp" width={780} height={SHOT_M_H} />
            <HeroShot src="/screenshots/home/team-tasks.webp" alt={t('homeKo.hero.shotAlt')} width={1600} height={411} loading="eager" decoding="async" />
          </picture>
        </HeroStage>
      </Hero>

      <KoScenes />
      <KoWhat />
      <KoStart />
      <KoProfit />
      <KoExamples />
      <KoOwnCase />
      <KoStories />
      <KoFaq />
      <KoMaker />

      <Final ref={finalRef} data-testid="home-final-cta">
        <FinalTitle>{t('homeKo.final.title')}</FinalTitle>
        <FinalDesc>{t('homeKo.final.desc')}</FinalDesc>
        <CtaRow>
          <FillCta to="/register" data-testid="home-final-start">{t('homeKo.final.primary')}</FillCta>
          <OutlineCta to={START_CALL_URL} data-testid="home-call-link">{t('homeKo.final.secondary')}</OutlineCta>
        </CtaRow>
      </Final>

      <Purpose data-testid="home-purpose">
        <p>{t('hero.purpose1')}</p>
        <p>{t('hero.purpose2')}</p>
        <Link to="/privacy" data-testid="home-privacy-link">{t('footer.privacy')}</Link>
      </Purpose>
    </LandingLayout>
  );
};

export default HomeKoPage;

// 폰 그림 원본 높이(scripts/home-shots.js 산출물) — 자리를 먼저 잡아 화면이 밀리지 않게
const SHOT_M_H = 862;

// ─── styled ───
const fadeInUp = keyframes`
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: none; }
`;
const Hero = styled.section`
  display: flex; flex-direction: column; align-items: center;
  background: linear-gradient(160deg, #134E4A 0%, #0F172A 55%, #1E293B 100%);
  position: relative; overflow: hidden; text-align: center;
  margin-top: -64px; /* 머리줄(64) 뒤까지 채운다 */
  padding: calc(64px + 56px) 24px 80px;
  @media (max-height: 800px) { padding-top: calc(64px + 32px); }
  @media (max-width: 768px) { padding: calc(56px + 28px) 20px 56px; }
`;
const HeroInner = styled.div`
  position: relative; z-index: 1; width: 100%; max-width: 820px;
  animation: ${fadeInUp} 0.6s ease-out both;
  @media (prefers-reduced-motion: reduce) { animation: none; }
`;
const HeroLogo = styled.img`
  height: 52px; width: auto; display: block; margin: 0 auto 8px;
  @media (max-width: 768px) { height: 32px; margin-bottom: 4px; }
`;
const HeroSlogan = styled.div`
  font-size: 1rem; font-weight: 300; color: #94A3B8; letter-spacing: 5px; margin-bottom: 36px;
  @media (max-width: 768px) { font-size: 0.75rem; letter-spacing: 3px; margin-bottom: 24px; }
`;
const HeroEyebrow = styled.p`
  margin: 0 0 14px; font-size: 1.0625rem; font-weight: 500; color: #5EEAD4; word-break: keep-all;
  @media (max-width: 768px) { font-size: 0.875rem; margin-bottom: 10px; }
`;
const HeroTitle = styled.h1`
  margin: 0; font-size: 3rem; font-weight: 700; line-height: 1.3; color: #FFFFFF; word-break: keep-all;
  @media (max-width: 768px) { font-size: 1.75rem; }
`;
const HeroDesc = styled.p`
  margin: 20px auto 0; max-width: 600px; font-size: 1.125rem; line-height: 1.7; color: #CBD5E1; word-break: keep-all; text-wrap: balance;
  @media (max-width: 768px) { margin-top: 14px; font-size: 0.9375rem; line-height: 1.6; }
`;
const CtaRow = styled.div`
  margin-top: 32px; display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap;
  @media (max-width: 640px) { margin-top: 22px; flex-direction: column; gap: 10px; & > a { width: min(100%, 320px); box-sizing: border-box; padding: 14px 20px; } }
`;
const OutlineCta = styled(CtaSecondary)`color: rgba(255,255,255,0.92); border-color: rgba(255,255,255,0.3);`;
const HeroNote = styled.p`
  margin: 18px 0 0; font-size: 0.875rem; color: #94A3B8; word-break: keep-all;
  @media (max-width: 640px) { margin-top: 14px; font-size: 0.8125rem; }
`;
const HeroShot = styled.img`display: block; width: 100%; height: auto;`;
const Final = styled.section`
  ${darkRevealCss}
  padding: 112px 24px; text-align: center; color: #FFFFFF;
  background: linear-gradient(160deg, #0F172A 0%, #134E4A 100%);
  @media (max-width: 768px) { padding: 72px 20px; }
`;
const FinalTitle = styled.h2`
  margin: 0; font-size: 2.25rem; font-weight: 700; line-height: 1.35; word-break: keep-all;
  @media (max-width: 768px) { font-size: 1.75rem; }
`;
const FinalDesc = styled.p`margin: 14px 0 0; font-size: 1.0625rem; color: #CBD5E1; word-break: keep-all;`;
const Purpose = styled.section`
  padding: 28px 24px; background: #FAFBFC; text-align: center;
  font-size: 0.8125rem; line-height: 1.7; color: #64748B; word-break: keep-all;
  p { margin: 0 auto; max-width: 1080px; }
  a { display: inline-block; margin-top: 8px; color: #0F766E; text-decoration: underline; text-underline-offset: 3px; }
`;
