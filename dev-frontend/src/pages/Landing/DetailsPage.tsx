// «매일 겪는 이런 순간» — 공개 페이지 /details/ (2026-10-04 «써 보면 놀라는 디테일» 37장 → 2026-12-30 장면 18장·다섯 묶음, D156).
//
// ★ 코드로 확인된 것만 싣는다 — 근거·조건은 docs/marketing/DETAIL_FEATURES_2026-12-30.md, 목록·묶음은 components/Landing/details.
//   문구는 locales landing.json `detailsPage.items.<id>` 한 곳(검색·AI 가 읽는 프리렌더도 같은 키를 읽는다 — seo-pages.json).
// ★ 자랑과 안내를 한 장에 — 카드마다 [사용법](도움말) · 로그인했으면 [바로 써 보기] — 카드가 말한 자리가 바로 열리는 것만(details.ts app).
//   [사용법] 은 **지금 보는 사람이 열 수 있는 글일 때만** 단다(`GET /api/wiki/articles` 가 보는 사람 기준으로 준다).
//   로그인해야 열리는 글을 처음 온 사람에게 걸면 로그인 화면에 막힌다 — 없는 문을 안내하지 않는다.
// ★ 껍데기는 기능 페이지와 공용(components/Landing/landingSections) — 새 디자인을 만들지 않는다.
import { useEffect, useState } from 'react';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { Container, SubHero, Title, Sub, Group, GroupTitle, SmallCard, SmallName, SmallLead, CtaBand, CtaTitle, CtaSub, CtaBtn } from '../../components/Landing/landingSections';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { DETAILS, DETAIL_AREAS, type DetailArea as Area } from '../../components/Landing/details';
import { START_CALL_URL } from '../../config/startCall';
import { LT, alignRows } from '../../components/Landing/landingType';

const TABS: Array<'all' | Area> = ['all', ...DETAIL_AREAS];

const DetailsPage: React.FC = () => {
  const { t } = useTranslation('landing');
  const { user } = useAuth();
  const [tab, setTab] = useState<'all' | Area>('all');
  const [openable, setOpenable] = useState<Set<string>>(new Set());

  // 보는 사람이 열 수 있는 도움말 slug — 로그인 여부에 따라 서버가 거른다
  useEffect(() => {
    let alive = true;
    apiFetch('/api/wiki/articles?limit=500')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j || !Array.isArray(j.data)) return;
        setOpenable(new Set(j.data.map((a: { slug: string }) => a.slug)));
      })
      .catch(() => null);
    return () => { alive = false; };
  }, [user?.id]);

  const areas = DETAIL_AREAS.filter((a) => tab === 'all' || a === tab);

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Title>{t('detailsPage.title')}</Title>
          <Sub>{t('detailsPage.sub')}</Sub>
          <HeroCtas>
            <PrimaryLink to={user ? '/dashboard' : '/register'}>{t('detailsPage.ctaStart')}</PrimaryLink>
            <GhostLink to={START_CALL_URL} data-testid="details-call-link">{t('detailsPage.ctaCall')}</GhostLink>
          </HeroCtas>
        </Container>
      </SubHero>

      <Group>
        <Container>
          <Tabs role="tablist" aria-label={t('detailsPage.title') as string}>
            {TABS.map((k) => (
              <TabChip key={k} type="button" role="tab" aria-selected={tab === k} $active={tab === k}
                data-testid={`details-tab-${k}`} onClick={() => setTab(k)}>
                {t(`detailsPage.tabs.${k}`)}
              </TabChip>
            ))}
          </Tabs>
          {areas.map((area) => {
            const cards = DETAILS.filter((d) => d.area === area);
            return (
              <AreaBlock key={area} data-testid={`details-area-${area}`}>
                <GroupTitle>{t(`detailsPage.tabs.${area}`)}</GroupTitle>
                <Grid $cols={cards.length % 3 === 0 ? 3 : 2}>
                  {cards.map((d) => {
                    const cond = t(`detailsPage.items.${d.id}.cond`, { defaultValue: '' }) as string;
                    const canHelp = !!d.help && openable.has(d.help);
                    const canTry = !!user && !!d.app;
                    return (
                      <Card key={d.id} data-testid={`details-card-${d.id}`}>
                        <SmallName>{t(`detailsPage.items.${d.id}.title`)}</SmallName>
                        <SmallLead>{t(`detailsPage.items.${d.id}.body`)}</SmallLead>
                        {(cond || canHelp || canTry) && (
                          <CardLinks>
                            {cond && <Cond>{cond}</Cond>}
                            {canHelp && <CardLink to={`/guide/a/${d.help}`}>{t('detailsPage.howTo')} →</CardLink>}
                            {canTry && <CardLink to={d.app as string}>{t('detailsPage.tryIt')} →</CardLink>}
                          </CardLinks>
                        )}
                      </Card>
                    );
                  })}
                </Grid>
              </AreaBlock>
            );
          })}
        </Container>
      </Group>

      <CtaBand>
        <Container>
          <CtaTitle>{t('detailsPage.closingTitle')}</CtaTitle>
          <CtaSub>{t('detailsPage.closingSub')}</CtaSub>
          <CtaBtn to={user ? '/dashboard' : '/register'}>{t('detailsPage.ctaStart')}</CtaBtn>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default DetailsPage;

// ─── styled (이 페이지에만 있는 것 — 탭 칩·카드 링크. 나머지는 landingSections) ───
const HeroCtas = styled.div`
  margin-top: 32px; display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;
`;
const PrimaryLink = styled(Link)`
  height: 44px; padding: 0 24px; display: inline-flex; align-items: center;
  border-radius: 999px; background: #14B8A6; color: #FFFFFF; font-weight: 600; ${LT.body}
  text-decoration: none; &:hover { background: #0D9488; }
`;
const GhostLink = styled(Link)`
  height: 44px; padding: 0 24px; display: inline-flex; align-items: center;
  border-radius: 999px; background: #FFFFFF; color: #0D9488; border: 1px solid #99F6E4;
  font-weight: 600; ${LT.body} text-decoration: none; &:hover { background: #F0FDFA; }
`;
const Tabs = styled.div`
  display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; margin-bottom: 28px;
  scrollbar-width: none; &::-webkit-scrollbar { display: none; }
`;
const TabChip = styled.button<{ $active: boolean }>`
  flex-shrink: 0; height: 36px; padding: 0 16px; border-radius: 999px; cursor: pointer;
  ${LT.small} font-weight: 600;
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  background: ${(p) => (p.$active ? '#F0FDFA' : '#FFFFFF')};
  color: ${(p) => (p.$active ? '#0F766E' : '#475569')};
  &:hover { border-color: #99F6E4; }
`;
const AreaBlock = styled.div`
  & + & { margin-top: 64px; }
  @media (max-width: 768px) { & + & { margin-top: 48px; } }
`;
// 묶음이 4장이면 2열(2×2) · 3장이면 3열 — 한 장만 홀로 남는 줄을 만들지 않는다
const Grid = styled.div<{ $cols: 2 | 3 }>`
  ${alignRows(3)}
  display: grid; grid-template-columns: repeat(${(p) => p.$cols}, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 1024px) { grid-template-columns: repeat(${(p) => (p.$cols === 3 ? 1 : 2)}, minmax(0, 1fr)); }
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
const Card = styled(SmallCard)`
  height: 100%;
`;
const Cond = styled.span`
  ${LT.small} color: #475569;
  border: 1px solid #E2E8F0; border-radius: 6px; padding: 2px 7px;
`;
const CardLinks = styled.div`
  margin-top: auto; padding-top: 8px; display: flex; align-items: center; align-self: end; gap: 8px 14px; flex-wrap: wrap;
  @media (max-width: 640px) { align-self: stretch; }
`;
const CardLink = styled(Link)`
  ${LT.small} font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
