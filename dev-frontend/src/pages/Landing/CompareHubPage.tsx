// 비교 모음 — 공개 /compare/ · /en/compare/ (2026-12-31 · docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md 2-1). 전에는 이 주소가 403 이었다.
//   낱장 목록은 compareLinks.ts, 이름은 comparePages.<key>.short, 한 줄은 compareHub.leads.<key> — 검색용 HTML(services/contentLinks.compareList)도 같은 글자를 읽는다.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import { Container, SubHero, Eyebrow, Title, Sub, Group, GroupTitle, GroupDesc, SmallCard, SmallName, SmallLead, CtaBand, CtaTitle, CtaSub, CtaBtn } from '../../components/Landing/landingSections';
import NotionMove from '../../components/Landing/NotionMove';
import { LT, alignRows } from '../../components/Landing/landingType';
import { COMPARE_GROUPS } from './compareLinks';

const CompareHubPage: React.FC = () => {
  const { t, i18n } = useTranslation('landing');
  const order = String(i18n.language || '').startsWith('ko') ? (['kr', 'global'] as const) : (['global', 'kr'] as const);
  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Eyebrow>{t('compareHub.eyebrow')}</Eyebrow>
          <Title>{t('compareHub.title')}</Title>
          <Sub>{t('compareHub.sub')}</Sub>
        </Container>
      </SubHero>
      {order.map((g, i) => (
        <Group key={g} $bg={i % 2 ? 'bg' : undefined} data-testid={`compare-hub-${g}`}>
          <Container>
            <GroupTitle>{t(`compareHub.${g}Title`)}</GroupTitle>
            <GroupDesc>{t(`compareHub.${g}Desc`)}</GroupDesc>
            <Grid>
              {COMPARE_GROUPS[g].map(([slug, key]) => (
                <Card key={slug} to={`/compare/${slug}`} data-testid="compare-hub-card">
                  <SmallName>{t(`comparePages.${key}.short`)}</SmallName>
                  <SmallLead>{t(`compareHub.leads.${key}`)}</SmallLead>
                  <Open>{t('compareHub.open')} →</Open>
                </Card>
              ))}
            </Grid>
          </Container>
        </Group>
      ))}
      <CtaBand>
        <Container>
          <CtaTitle>{t('comparePages.cta.title')}</CtaTitle>
          <CtaSub>{t('comparePages.cta.sub')}</CtaSub>
          <CtaBtn to="/register" data-testid="compare-hub-cta">{t('comparePages.cta.btn')}</CtaBtn>
          <NotionMove place="compare" dark />
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default CompareHubPage;

const Grid = styled.div`
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
  ${alignRows(3)}
`;
const Card = styled(SmallCard).attrs({ as: Link })<{ to: string }>`text-decoration: none;`;
const Open = styled.span`${LT.small} font-weight: 700; color: #0D9488;`;
