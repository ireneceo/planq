// «왜 슬랙이나 노션이 아니라 PlanQ인가요?» 비교표 + 자세한 비교 글 링크 — 영어 홈과 한국어 /features 가 같이 쓴다 (2026-12-30 HomePage 에서 옮김).
//   ★ 비교 글(/compare/…) 링크는 검색·AI 가 따라가는 내부 링크다 — 지우지 않는다.
import styled, { css } from 'styled-components';
import { useTranslation } from 'react-i18next';
import { PublicLink as Link } from './PublicLink';
import NotionMove from './NotionMove';
import { Reveal } from './Reveal';
import { Section, Container, SectionTag, SectionTitle, SectionDesc } from './homeParts';
import { compareLinks } from '../../pages/Landing/compareLinks';

const COMPARE_ROWS = ['request', 'task', 'file', 'agreement', 'meeting', 'invoice', 'profitability'] as const;

export default function HomeCompare() {
  const { t, i18n } = useTranslation('landing');
  return (
    <Section $bg="white" id="compare" data-testid="landing-compare">
      <Container>
        <Reveal as="div"><SectionTag>{t('compare.tag')}</SectionTag></Reveal>
        <Reveal as="h2"><SectionTitle as="span">{t('compare.title1')}<br />{t('compare.title2')}</SectionTitle></Reveal>
        <Reveal as="p"><SectionDesc as="span">{t('compare.desc')}</SectionDesc></Reveal>
        <Reveal>
          <CompareTable>
            <CompareRow $head>
              <CompareCell />
              <CompareCell>{t('compare.headOld')}</CompareCell>
              <CompareCell>{t('compare.headPlanq')}</CompareCell>
            </CompareRow>
            {COMPARE_ROWS.map((k) => (
              <CompareRow key={k}>
                <CompareCell>{t(`compare.rows.${k}.label`)}</CompareCell>
                <CompareCell>{t(`compare.rows.${k}.old`)}</CompareCell>
                <CompareCell $accent>{t(`compare.rows.${k}.planq`)}</CompareCell>
              </CompareRow>
            ))}
          </CompareTable>
        </Reveal>
        <CompareMore data-testid="home-compare-more">
          <span>{t('compare.more')}</span>
          {compareLinks(!String(i18n.language || '').startsWith('ko')).map(([slug, key]) => (
            <CompareMoreLink key={slug} to={`/compare/${slug}`}>{t(`comparePages.${key}.short`)} →</CompareMoreLink>
          ))}
        </CompareMore>
        <NotionMove place="compare" />
      </Container>
    </Section>
  );
}

const CompareTable = styled.div`
  margin-top: 56px;
  border-radius: 16px; overflow: hidden;
  border: 1px solid rgba(0,0,0,0.06);
`;
const CompareRow = styled.div<{ $head?: boolean }>`
  display: grid; grid-template-columns: 1fr 1fr 1fr;
  border-bottom: 1px solid rgba(0,0,0,0.04);
  ${p => p.$head && css`background: #FAFBFC;`}
  &:last-child { border-bottom: none; }
  @media (max-width: 768px) {
    grid-template-columns: 1fr;
    ${p => p.$head && css`display: none;`}
  }
`;
const CompareCell = styled.div<{ $accent?: boolean }>`
  padding: 18px 24px; font-size: 0.875rem; font-weight: 300;
  color: ${p => p.$accent ? '#0F766E' : '#64748B'};
  ${p => p.$accent && css`font-weight: 500; color: #0F172A;`}
  &:first-child { font-weight: 500; color: #0F172A; background: #FAFBFC; }
  @media (max-width: 768px) {
    &:first-child { font-size: 0.8125rem; color: #0D9488; background: #F0FDFA; }
  }
`;

const CompareMore = styled.div`
  margin-top: 20px; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px 20px;
  font-size: 0.875rem; color: #64748B;
`;
const CompareMoreLink = styled(Link)`color: #0D9488; font-weight: 600; text-decoration: none; &:hover { text-decoration: underline; }`;
