// 비교 페이지 — 공개 /compare/:slug · /en/compare/:slug (2026-12-09, Irene «권고대로» · docs/EN_POSITIONING_DRAFT_2026-12-09.md §5).
//
// ★ 상대 제품 사실(가격·기능·지역)은 **공식 페이지에서 확인한 것만** 싣고 확인한 날짜와 출처 주소를 같이 보인다.
//   확인 안 된 칸은 쓰지 않는다 — 틀린 비교는 신뢰를 잃고, 바뀌면 낡는다. 바꿀 때 `checkedOn` 날짜도 같이 고친다.
// ★ 문구는 landing.json `comparePages.<slug>` 한 곳 — 검색·AI 용 HTML(seo-pages.json sections·faq)이 같은 키를 읽는다.
// ★ 껍데기는 랜딩 공용(components/Landing/landingSections) — 새 디자인을 만들지 않는다.
import { Link, Navigate, useParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { Container, SubHero, Eyebrow, Title, Sub, Group, GroupTitle, SmallCard, SmallName, CtaBand, CtaTitle, CtaSub, CtaBtn } from '../../components/Landing/landingSections';

export const COMPARE_SLUGS = ['planq-vs-honeybook', 'planq-vs-dubsado', 'planq-vs-bonsai', 'honeybook-alternatives'] as const;
type Slug = typeof COMPARE_SLUGS[number];
// slug → landing.json 키
const KEY: Record<Slug, string> = {
  'planq-vs-honeybook': 'honeybook', 'planq-vs-dubsado': 'dubsado', 'planq-vs-bonsai': 'bonsai', 'honeybook-alternatives': 'alternatives',
};
const ROWS = ['clients', 'chat', 'tasks', 'docs', 'invoice', 'meeting', 'price', 'region'] as const;

const ComparePage: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation('landing');
  const isEn = !String(i18n.language || '').startsWith('ko');
  const pre = isEn ? '/en' : '';
  if (!(COMPARE_SLUGS as readonly string[]).includes(slug)) return <Navigate to={pre || '/'} replace />;
  const k = `comparePages.${KEY[slug as Slug]}`;
  const list = (key: string) => {
    const v = t(key, { returnObjects: true }) as unknown;
    return Array.isArray(v) ? (v as string[]) : [];
  };
  const sources = list(`${k}.sources`);
  const faqs = [1, 2, 3, 4].map((n) => ({ q: t(`${k}.faq.q${n}`, { defaultValue: '' }), a: t(`${k}.faq.a${n}`, { defaultValue: '' }) })).filter((f) => f.q && f.a);
  const rows = ROWS.filter((r) => t(`${k}.rows.${r}.label`, { defaultValue: '' }));

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Eyebrow>{t(`${k}.eyebrow`)}</Eyebrow>
          <Title>{t(`${k}.title`)}</Title>
          <Sub data-testid="compare-verdict">{t(`${k}.verdict`)}</Sub>
        </Container>
      </SubHero>

      <Group>
        <Container>
          <GroupTitle>{t(`${k}.tableTitle`)}</GroupTitle>
          <Table role="table" data-testid="compare-table">
            <Row role="row" $head>
              <Cell role="columnheader" />
              <Cell role="columnheader">PlanQ</Cell>
              <Cell role="columnheader">{t(`${k}.them`)}</Cell>
            </Row>
            {rows.map((r) => (
              <Row role="row" key={r}>
                <Label role="rowheader">{t(`${k}.rows.${r}.label`)}</Label>
                <Cell role="cell" data-col="planq"><ColName>PlanQ</ColName>{t(`${k}.rows.${r}.planq`)}</Cell>
                <Cell role="cell"><ColName>{t(`${k}.them`)}</ColName>{t(`${k}.rows.${r}.them`)}</Cell>
              </Row>
            ))}
          </Table>
          <Checked data-testid="compare-checked">
            {t('comparePages.checkedOn', { date: t(`${k}.checkedOn`) })}
            {sources.map((u) => (
              <SourceLink key={u} href={u} target="_blank" rel="noopener noreferrer nofollow">{u.replace(/^https?:\/\//, '').replace(/\/$/, '')}</SourceLink>
            ))}
          </Checked>
        </Container>
      </Group>

      <Group $bg="bg">
        <Container>
          <Grid2>
            <SmallCard>
              <SmallName>{t(`${k}.whenThemTitle`)}</SmallName>
              <Bullets>{list(`${k}.whenThem`).map((x) => <li key={x}>{x}</li>)}</Bullets>
            </SmallCard>
            <SmallCard>
              <SmallName>{t(`${k}.whenPlanqTitle`)}</SmallName>
              <Bullets>{list(`${k}.whenPlanq`).map((x) => <li key={x}>{x}</li>)}</Bullets>
            </SmallCard>
          </Grid2>
        </Container>
      </Group>

      {faqs.length > 0 && (
        <Group>
          <Container>
            <GroupTitle>{t('comparePages.faqTitle')}</GroupTitle>
            <Faq>
              {faqs.map((f) => (
                <FaqItem key={f.q}>
                  <FaqQ>{f.q}</FaqQ>
                  <FaqA>{f.a}</FaqA>
                </FaqItem>
              ))}
            </Faq>
            <Others>
              <span>{t('comparePages.othersTitle')}</span>
              {COMPARE_SLUGS.filter((s) => s !== slug).map((s) => (
                <OtherLink key={s} to={`${pre}/compare/${s}`}>{t(`comparePages.${KEY[s]}.short`)} →</OtherLink>
              ))}
            </Others>
          </Container>
        </Group>
      )}

      <CtaBand>
        <Container>
          <CtaTitle>{t('comparePages.cta.title')}</CtaTitle>
          <CtaSub>{t('comparePages.cta.sub')}</CtaSub>
          <CtaBtn to="/register" data-testid="compare-cta">{t('comparePages.cta.btn')}</CtaBtn>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default ComparePage;

// ─── styled (비교 표·FAQ — 나머지는 landingSections) ───
const Table = styled.div`
  margin-top: 24px; border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; background: #fff;
`;
const Row = styled.div<{ $head?: boolean }>`
  display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.1fr) minmax(0, 1.1fr);
  border-top: 1px solid #E2E8F0;
  &:first-child { border-top: none; }
  ${(p) => p.$head && 'background: #F8FAFC; font-weight: 700; color: #0F172A;'}
  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
    ${(p) => p.$head && 'display: none;'}
  }
`;
const Cell = styled.div`
  padding: 14px 16px; font-size: 0.875rem; line-height: 1.6; color: #334155; min-width: 0;
  &[data-col='planq'] { color: #0F766E; }
  @media (max-width: 640px) { padding: 4px 16px 10px; }
`;
const Label = styled(Cell)`
  font-weight: 700; color: #0F172A;
  @media (max-width: 640px) { padding-top: 14px; }
`;
const ColName = styled.span`
  display: none; font-size: 0.75rem; font-weight: 700; color: #64748B; margin-right: 6px;
  @media (max-width: 640px) { display: inline; }
`;
const Checked = styled.p`
  margin: 12px 0 0; font-size: 0.8125rem; color: #64748B; line-height: 1.7;
  display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline;
`;
const SourceLink = styled.a`color: #0D9488; text-decoration: none; word-break: break-all; &:hover { text-decoration: underline; }`;
const Grid2 = styled.div`
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
const Bullets = styled.ul`margin: 8px 0 0; padding-left: 18px; font-size: 0.875rem; color: #475569; line-height: 1.7;`;
const Faq = styled.div`margin-top: 20px; display: flex; flex-direction: column; gap: 12px;`;
const FaqItem = styled.div`border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px 20px; background: #fff;`;
const FaqQ = styled.h3`margin: 0 0 6px; font-size: 0.9375rem; font-weight: 700; color: #0F172A;`;
const FaqA = styled.p`margin: 0; font-size: 0.875rem; color: #475569; line-height: 1.7;`;
const Others = styled.div`
  margin-top: 24px; display: flex; flex-wrap: wrap; gap: 8px 20px; align-items: center;
  font-size: 0.8125rem; color: #475569; font-weight: 700;
`;
const OtherLink = styled(Link)`font-weight: 600; color: #0D9488; text-decoration: none; &:hover { text-decoration: underline; }`;
