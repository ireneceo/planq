// 없는 페이지 — 로그인 안 한 사람이 없는 주소를 열었을 때 (2026-12-31 · App.tsx UnknownRoute · 없는 비교 글).
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import { Container, SubHero, Eyebrow, Title, Sub, Anchors } from '../../components/Landing/landingSections';
import { LT } from '../../components/Landing/landingType';
import { useNoindex } from '../../hooks/useNoindex';

const NotFoundPage: React.FC = () => {
  const { t } = useTranslation('landing');
  useNoindex(true, `${t('notFoundPage.title')} | PlanQ`);
  return (
    <LandingLayout transparentTop={false}>
      <Hero data-testid="not-found">
        <Container>
          <Eyebrow>404</Eyebrow>
          <Title>{t('notFoundPage.title')}</Title>
          <Sub>{t('notFoundPage.desc')}</Sub>
          <Anchors>
            <Go to="/">{t('notFoundPage.home')}</Go>
            <Go to="/features">{t('notFoundPage.features')}</Go>
            <Go to="/guide">{t('notFoundPage.guide')}</Go>
            <Go to="/login">{t('notFoundPage.login')}</Go>
          </Anchors>
        </Container>
      </Hero>
    </LandingLayout>
  );
};

export default NotFoundPage;

const Hero = styled(SubHero)`min-height: 60vh; padding-top: 140px;`;
const Go = styled(Link)`
  min-height: 44px; padding: 0 18px; display: inline-flex; align-items: center;
  background: #FFFFFF; color: #0D9488; border: 1px solid #99F6E4; border-radius: 999px;
  ${LT.body} font-weight: 500; text-decoration: none;
  &:hover { background: #F0FDFA; }
`;
