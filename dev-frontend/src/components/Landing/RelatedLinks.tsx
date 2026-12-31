// 공개 페이지끼리의 «이어서 보기» — 글 → 기능 → 시작 (2026-12-31 · docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md 2-5).
//   목록 정본은 dev-backend/config/contentLinks.json, 글자는 landing.json `relatedLinks`. 검색용 HTML(services/contentLinks.js)이 같은 두 곳을 읽는다 —
//   여기서 링크를 따로 더하면 사람과 봇이 다른 링크를 본다. 검사 `node dev-backend/scripts/check-seo-links.js`.
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { PublicLink as Link } from './PublicLink';
import { LT } from './landingType';
import cfg from '../../../../dev-backend/config/contentLinks.json';
import { compareKey } from '../../pages/Landing/compareLinks';

type Pair = { feature: string; compare: string };
const ARTICLES = cfg.articles as Record<string, Pair | undefined>;
const FEATURES = cfg.features as Record<string, { article: string | null; guide: string } | undefined>;
const GUIDE = cfg.guideCategory as Record<string, string | undefined>;

/** 인사이트 글 끝 — 기능 1 · 비교 1 · 시작 1 (정해 둔 글만) */
export const ArticleRelated: React.FC<{ slug: string }> = ({ slug }) => {
  const { t } = useTranslation('landing');
  const a = ARTICLES[slug];
  if (!a) return null;
  return (
    <Box data-testid="related-links" aria-label={t('relatedLinks.title') as string}>
      <Head>{t('relatedLinks.title')}</Head>
      <Item to={`/features#${a.feature}`}>{t('relatedLinks.feature', { name: t(`relatedLinks.names.${a.feature}`) })} →</Item>
      <Item to={`/compare/${a.compare}`}>{t('relatedLinks.compare', { name: t(`comparePages.${compareKey(a.compare)}.short`) })} →</Item>
      <Item to="/start">{t('relatedLinks.start')} →</Item>
    </Box>
  );
};

/** 도움말 글 끝 — 이 기능 소개. 분류로 정하고, 못 정하면 기능 페이지 */
export const GuideRelated: React.FC<{ category: string }> = ({ category }) => {
  const { t } = useTranslation('landing');
  const f = GUIDE[category];
  return (
    <Box data-testid="related-links" aria-label={t('relatedLinks.title') as string}>
      <Item to={f ? `/features#${f}` : '/features'}>{f ? t('relatedLinks.feature', { name: t(`relatedLinks.names.${f}`) }) : t('relatedLinks.features')} →</Item>
    </Box>
  );
};

/** 기능 페이지 묶음 — 그 기능을 다룬 글 · 쓰는 법 */
export const FeatureMoreLinks: React.FC<{ feature: string; light?: boolean; top?: boolean }> = ({ feature, light, top }) => {
  const { t } = useTranslation('landing');
  const v = FEATURES[feature];
  if (!v) return null;
  return (
    <Row $top={!!top} data-testid={`feature-more-${feature}`}>
      {v.article && <RowLink $light={!!light} to={`/insights/${v.article}`}>{t(`relatedLinks.articles.${v.article}`)} →</RowLink>}
      <RowLink $light={!!light} to={`/guide?category=${v.guide}`}>{t('relatedLinks.guide', { name: t(`relatedLinks.names.${feature}`) })} →</RowLink>
    </Row>
  );
};

const Box = styled.nav`
  margin-top: 40px; padding: 20px; border: 1px solid #E2E8F0; border-radius: 16px; background: #F8FAFC;
  display: flex; flex-direction: column; gap: 4px;
`;
const Head = styled.h2`margin: 0 0 4px; ${LT.small} font-weight: 700; color: #475569;`;
const Item = styled(Link)`
  display: flex; align-items: center; min-height: 44px;
  ${LT.body} font-weight: 600; color: #0D9488; text-decoration: none; word-break: keep-all;
  &:hover { text-decoration: underline; }
`;
const Row = styled.div<{ $top: boolean }>`
  margin-top: ${(p) => (p.$top ? '32px' : '4px')};
  display: flex; flex-wrap: wrap; gap: 4px 24px;
`;
const RowLink = styled(Link)<{ $light: boolean }>`
  display: inline-flex; align-items: center; min-height: 44px;
  ${LT.body} font-weight: 600; color: ${(p) => (p.$light ? '#5EEAD4' : '#0D9488')}; text-decoration: none; word-break: keep-all;
  &:hover { text-decoration: underline; }
`;
