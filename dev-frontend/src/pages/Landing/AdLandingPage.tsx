// 광고 그룹 전용 랜딩 — 공개 /for/:slug · /en/for/:slug (2026-12-14 · docs/marketing/AD_MEASUREMENT_DESIGN.md Q2 · Fable UX 설계 DESIGN-FIX 9건 반영).
//
// ★ 광고 주소로만 들어온다 — 검색 노출 끔(seo-pages.json noindex → 사이트맵·검색용 HTML 제외 · useSeoHead 가 robots noindex).
// ★ 문구는 landing.json `adLanding.pages.<key>` 한 곳. **기존 공개 문구에 근거가 있는 사실만** 쓴다(Fable 판정 — 새 제품 사실 금지).
// ★ 껍데기는 랜딩 공용(landingSections) — 새 디자인을 만들지 않는다. 다섯 칸: 첫 화면 → 문제 → 흐름(+사실 칩) → FAQ → 마지막 CTA.
// ★ 폰 첫 화면(360×640)에 눈썹·H1·서브·[무료 업무 진단 30분 신청]·가입 링크·«신용카드 없이» 가 스크롤 없이 보여야 한다 — 이 페이지만 위 여백을 줄인다.
// ★ 주 단추 = 무료 업무 진단 30분(2026-12-29 Irene) · 가입은 보조. 폰에서는 채운 단추를 하나만 두고 가입은 글자 링크다(Fable).
// ★ CTA 클릭은 MarketingTags 가 링크 주소로 잡는다 — 위치는 data-pq-cta 로 가른다(top·mid·bottom).
import { Navigate, useParams } from 'react-router-dom';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { START_CALL_URL } from '../../config/startCall';
import LandingLayout from '../../components/Landing/LandingLayout';
import { Container, SubHero, Eyebrow, Title, Sub, Group, GroupTitle, SmallCard, SmallName, SmallLead, CtaBand, CtaTitle, CtaSub, CtaBtn } from '../../components/Landing/landingSections';
import { LT, alignRows } from '../../components/Landing/landingType';

export const AD_LANDING_SLUGS = ['client-requests', 'project-management', 'quotes-invoices'] as const;
type Slug = typeof AD_LANDING_SLUGS[number];
const KEY: Record<Slug, string> = { 'client-requests': 'clientRequests', 'project-management': 'projectManagement', 'quotes-invoices': 'quotesInvoices' };

interface Step { name: string; body: string }
interface Qa { q: string; a: string }

const AdLandingPage: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation('landing');
  const isEn = !String(i18n.language || '').startsWith('ko');
  const pre = isEn ? '/en' : '';
  if (!(AD_LANDING_SLUGS as readonly string[]).includes(slug)) return <Navigate to={pre || '/'} replace />;
  const k = `adLanding.pages.${KEY[slug as Slug]}`;
  const arr = <T,>(key: string): T[] => {
    const v = t(key, { returnObjects: true }) as unknown;
    return Array.isArray(v) ? (v as T[]) : [];
  };
  const problems = arr<string>(`${k}.problems`);
  const flow = arr<Step>(`${k}.flow`);
  const chips = arr<string>(`${k}.chips`);
  const faq = arr<Qa>(`${k}.faq`);

  return (
    <LandingLayout transparentTop={false}>
      <Hero data-testid="adlp-hero">
        <Container>
          <Eyebrow>{t(`${k}.eyebrow`)}</Eyebrow>
          <Title>{t(`${k}.title`)}</Title>
          <Sub>{t(`${k}.sub`)}</Sub>
          <TopCta data-pq-cta="adlp_top">
            <CtaPair>
              <CallBtn to={START_CALL_URL} data-testid="adlp-cta-top">{t('adLanding.diagnosis')}</CallBtn>
              <StartLink to="/register" data-testid="adlp-start-top">{t('adLanding.startFree')}</StartLink>
            </CtaPair>
            <SmallPrint data-testid="adlp-smallprint">{t('adLanding.smallPrint')}</SmallPrint>
          </TopCta>
        </Container>
      </Hero>

      <Group $bg="bg">
        <Container>
          <GroupTitle>{t('adLanding.problemsTitle')}</GroupTitle>
          <Grid3>
            {problems.map((p) => <SmallCard key={p}><SmallName>{p}</SmallName></SmallCard>)}
          </Grid3>
        </Container>
      </Group>

      <Group>
        <Container>
          <GroupTitle>{t('adLanding.flowTitle')}</GroupTitle>
          <StepGrid>
            {flow.map((s, i) => (
              <SmallCard key={s.name}>
                <StepNo>{i + 1}</StepNo>
                <SmallName>{s.name}</SmallName>
                <SmallLead>{s.body}</SmallLead>
              </SmallCard>
            ))}
          </StepGrid>
          <Chips data-testid="adlp-chips">{chips.map((c) => <Chip key={c}>{c}</Chip>)}</Chips>
          <Mid data-pq-cta="adlp_mid"><MidLink to={START_CALL_URL} data-testid="adlp-cta-mid">{t('adLanding.diagnosisMid')}</MidLink></Mid>
        </Container>
      </Group>

      <Group $bg="bg">
        <Container>
          <GroupTitle>{t('adLanding.faqTitle')}</GroupTitle>
          <Faq>
            {faq.map((f) => (
              <FaqItem key={f.q}>
                <FaqQ>{f.q}</FaqQ>
                <FaqA>{f.a}</FaqA>
              </FaqItem>
            ))}
          </Faq>
        </Container>
      </Group>

      <CtaBand>
        <Container>
          <CtaTitle>{t('adLanding.ctaTitle')}</CtaTitle>
          <CtaSub>{t('adLanding.ctaSub')}</CtaSub>
          <BottomCta data-pq-cta="adlp_bottom">
            <CallBtn to={START_CALL_URL} data-testid="adlp-cta-bottom">{t('adLanding.diagnosis')}</CallBtn>
            <DarkLink to="/register" data-testid="adlp-start-bottom">{t('adLanding.startFree')}</DarkLink>
            <PriceLink to="/pricing">{t('adLanding.pricing')}</PriceLink>
          </BottomCta>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default AdLandingPage;

// ─── styled (나머지는 landingSections) ───
// 공용 SubHero 값은 그대로 두고 이 페이지만 폰 위 여백을 줄인다(첫 화면에 CTA 가 들어오게 — Fable 2).
const Hero = styled(SubHero)`
  /* 글자가 커진 만큼(2026-12-30) 사이 여백도 줄인다 — 영어 360×640 에서 상담 단추가 동의 띠 위 말풍선에 가렸다 */
  @media (max-width: 640px) { padding: 12px 0 36px; ${Eyebrow} { margin-bottom: 10px; } ${Title} { margin-bottom: 10px; } }
`;
const TopCta = styled.div`margin-top: 20px; display: flex; flex-direction: column; align-items: center; gap: 10px;
  @media (max-width: 640px) { margin-top: 14px; }
`;
const CtaPair = styled.div`display: flex; align-items: center; justify-content: center; gap: 12px; flex-wrap: wrap; width: 100%; margin-top: 20px;
  @media (max-width: 640px) { flex-direction: column; gap: 4px; margin-top: 12px; }
`;
const CallBtn = styled(CtaBtn)`margin-top: 0; padding: 16px 32px; text-align: center; box-sizing: border-box; word-break: keep-all;
  @media (max-width: 640px) { width: 100%; padding: 15px 16px; }
`;
const StartLink = styled(Link)`
  padding: 15px 24px; border-radius: 999px; border: 1px solid #14B8A6; color: #0F766E; font-weight: 600; text-decoration: none; word-break: keep-all;
  &:hover { background: #F0FDFA; }
  @media (max-width: 640px) { border: 0; padding: 11px 12px; &:hover { background: none; text-decoration: underline; } }
`;
const SmallPrint = styled.p`margin: 0; ${LT.small} color: #475569; word-break: keep-all;`;
const Grid3 = styled.div`
  margin-top: 20px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); gap: 10px; }
`;
const StepGrid = styled(Grid3)`${alignRows(3, 10, 769)}`;
const StepNo = styled.div`
  width: 32px; height: 32px; border-radius: 999px; background: #CCFBF1; color: #0F766E;
  display: inline-flex; align-items: center; justify-content: center; font-weight: 700; ${LT.small} margin-bottom: 8px;
`;
const Chips = styled.div`margin-top: 18px; display: flex; flex-wrap: wrap; gap: 8px; justify-content: center;`;
const Chip = styled.span`padding: 6px 12px; border-radius: 999px; background: #F0FDFA; border: 1px solid #99F6E4; color: #0F766E; ${LT.small} font-weight: 600;`;
const Mid = styled.div`margin-top: 20px; text-align: center;`;
const MidLink = styled(Link)`${LT.body} font-weight: 700; color: #0D9488; text-decoration: none; &:hover { text-decoration: underline; }`;
const Faq = styled.div`margin-top: 20px; display: flex; flex-direction: column; gap: 12px;`;
const FaqItem = styled.div`border: 1px solid #E2E8F0; border-radius: 12px; padding: 16px 20px; background: #fff;`;
const FaqQ = styled.h3`margin: 0 0 6px; ${LT.card} font-weight: 700; color: #0F172A;`;
const FaqA = styled.p`margin: 0; ${LT.body} color: #475569; line-height: 1.7;`;
const BottomCta = styled.div`display: flex; flex-direction: column; align-items: center; gap: 14px;`;
const DarkLink = styled(Link)`${LT.body} font-weight: 600; color: #E2E8F0; text-decoration: none; &:hover { text-decoration: underline; }`;
const PriceLink = styled(Link)`${LT.body} color: #94A3B8; text-decoration: none; &:hover { color: #E2E8F0; }`;
