// 기능 페이지 — PlanQ 모든 모듈을 4 그룹으로 정리.
// 컨텐츠는 실제 구현된 기능 기준 (CLAUDE.md / 메모리 / 코드).
// 그룹 1: Q 시리즈 (핵심 5) / 그룹 2: 워크스페이스 (4) / 그룹 3: AI·분석 (3) / 그룹 4: 기반 (4)
import { useState } from 'react';
import styled from 'styled-components';
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import { Container, SubHero, Eyebrow, Title, Sub, Anchors, Anchor, Group, GroupTag, GroupTitle, GroupDesc, SmallCard, SmallName, SmallLead, CtaBand, CtaTitle, CtaSub, CtaBtn } from '../../components/Landing/landingSections';
import { FeatureMoreLinks } from '../../components/Landing/RelatedLinks';
import HomeCompare from '../../components/Landing/HomeCompare';
import { FEATURE_LAB_ARTICLES, labHref } from '../../config/labLinks';
import { useReveal } from '../../hooks/useReveal';
import YouTubeLite from '../../components/Common/YouTubeLite';
import { useMarketingVideos, pickFeatureVideo, type MarketingVideo } from '../../hooks/useMarketingVideos';
import { LT, alignRows } from '../../components/Landing/landingType';

const Reveal: React.FC<{ children: React.ReactNode; as?: React.ElementType }> = ({ children, as = 'div' }) => {
  const ref = useReveal<HTMLElement>();
  const Tag = as as 'div';
  return <Tag ref={ref as React.RefObject<HTMLDivElement>} className="reveal">{children}</Tag>;
};

const QSERIES = ['talk', 'task', 'note', 'file', 'bill'] as const;
type QKey = typeof QSERIES[number];

// 제품 스크린샷 — scripts/marketing-capture.js 가 데모 워크스페이스에서 캡처한 정적 asset.
// 파일이 아직 없거나 로드에 실패하면 기존 목업 힌트로 되돌아간다 (랜딩이 깨지지 않게).
const FeatureShot: React.FC<{ k: QKey; alt: string }> = ({ k, alt }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return <MockHint>Q {k}</MockHint>;
  return (
    <Shot
      src={`/screenshots/features/q-${k}.webp`}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
};
const WORKSPACE = ['project', 'calendar', 'docs', 'mail', 'sale'] as const;
const AI_GROUP = ['cue', 'insights', 'notifications'] as const;
// 2026-09-08 — 실제로 있는데 이 페이지에 없던 것 3가지를 채웠다(조직·권한 / 데이터 주권 / 모바일).
//   ★ 없는 기능을 적지 않는다 — 넷 다 코드로 실존을 확인하고 넣었다:
//     org      → routes/org.js · models/Department·Team · middleware/menu_permission (11메뉴×3레벨)
//     data     → routes/export.js (내 데이터·워크스페이스 내보내기) · routes/account_deletion.js
//     mobile   → public/manifest.json + sw.js + web-push (설치형 PWA·푸시)
//   앱스토어 배포는 아직이므로 "앱 다운로드" 가 아니라 **설치형 PWA** 로 적는다
//   (memory: feedback_dont_instruct_what_we_didnt_build — 없는 절차를 안내하지 않는다).
const FOUNDATION = ['security', 'i18n', 'gdrive', 'billing', 'org', 'data', 'mobile'] as const;
// #146 — 빠진 기능 추가: 통합 인박스·고객관리·전자서명·Q위키·개인 보관함·업무보고·포커스·회의록
// 2026-09-08 — 근태·휴가 / 게스트 링크 추가. 둘 다 운영에서 도는 기능인데 페이지에만 없었다:
//   attendance → routes/attendance.js(출근·휴게·퇴근·정정요청) + routes/leave.js(부여·신청·승인)
//   guest      → models/GuestLink(scope·expires_at·revoked_at·OTP) + routes/guest*.js
const MORE = ['inbox', 'clients', 'signature', 'wiki', 'vault', 'reports', 'focus', 'meeting',
  'attendance', 'guest'] as const;

// Q 카드 → 영상 기능 key(= 도움말 카테고리 slug, 서버 featureCatalog). 카드에 그 기능 쇼츠가 있으면 작게 붙인다(§10 features_<q> · §21.8 차단 1).
const CARD_FEATURE: Record<string, string> = {
  talk: 'qtalk', task: 'qtask', note: 'qnote', file: 'qfile', bill: 'qbill',
  project: 'qproject', calendar: 'qcalendar', docs: 'qdocs', mail: 'qmail', sale: 'qsale',
};
const CARD_FEATURE_KEYS = Object.values(CARD_FEATURE);

const FeatureShort: React.FC<{ videos: MarketingVideo[]; card: string }> = ({ videos, card }) => {
  const { t } = useTranslation('landing');
  const fk = CARD_FEATURE[card];
  const v = fk ? pickFeatureVideo(videos, fk, 'short') : null;
  if (!v || v.variant !== 'short') return null;
  return (
    <ShortWrap data-testid={`features-short-${fk}`}>
      <ShortLabel>{t('featuresPage.shortLabel', '영상으로 보기')}</ShortLabel>
      <YouTubeLite video={v} compact />
    </ShortWrap>
  );
};

const FeaturesPage: React.FC = () => {
  const { t, i18n } = useTranslation('landing');
  const isKo = !(i18n.language || '').startsWith('en');
  const { videos: shorts } = useMarketingVideos({ feature: CARD_FEATURE_KEYS, variant: 'short' });

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Eyebrow>{t('featuresPage.eyebrow', 'FEATURES')}</Eyebrow>
          <Title>{t('featuresPage.title', '필요한 건 전부 여기 있습니다.')}</Title>
          <Sub>{t('featuresPage.sub', 'PlanQ는 하나의 흐름으로 연결됩니다. 도구를 옮겨 다닐 일이 없습니다.')}</Sub>
          <Anchors>
            <Anchor href="#q-series">{t('featuresPage.anchors.qseries', 'Q 시리즈')}</Anchor>
            <Anchor href="#workspace">{t('featuresPage.anchors.workspace', '워크스페이스')}</Anchor>
            <Anchor href="#ai">{t('featuresPage.anchors.ai', 'AI · 분석')}</Anchor>
            <Anchor href="#foundation">{t('featuresPage.anchors.foundation', '기반')}</Anchor>
            <Anchor href="#more">{t('featuresPage.anchors.more', '더 많은 기능')}</Anchor>
          </Anchors>
        </Container>
      </SubHero>

      {/* Group 1 — Q Series (큰 카드) */}
      <Group id="q-series">
        <Container>
          <Reveal as="div"><GroupTag>{t('featuresPage.qseries.tag', 'Q SERIES')}</GroupTag></Reveal>
          <Reveal as="h2"><GroupTitle>{t('featuresPage.qseries.title', '핵심 다섯 모듈')}</GroupTitle></Reveal>
          <Reveal as="p"><GroupDesc>{t('featuresPage.qseries.desc', '각각의 Q는 독립된 기능이면서, 하나의 흐름으로 연결됩니다.')}</GroupDesc></Reveal>
          {QSERIES.map((k, idx) => (
            <FeatureBlock key={k} id={`q-${k}`} $alt={idx % 2 === 1}>
              <FeatureRow $reverse={idx % 2 === 1}>
                <Reveal>
                  <FeatureCopy>
                    <FeatureLabel>Q {k}</FeatureLabel>
                    <FeatureName>{t(`featuresPage.q.${k}.name`)}</FeatureName>
                    <FeatureLead>{t(`featuresPage.q.${k}.lead`)}</FeatureLead>
                    <FeatureList>
                      {[0, 1, 2, 3, 4].map(i => (
                        <FeatureItem key={i}>
                          <Bullet />
                          <span>{t(`featuresPage.q.${k}.bullets.${i}`)}</span>
                        </FeatureItem>
                      ))}
                    </FeatureList>
                    <FeatureMoreLinks feature={`q-${k}`} />
                    <FeatureShort videos={shorts} card={k} />
                  </FeatureCopy>
                </Reveal>
                <Reveal>
                  <FeatureMock>
                    <MockBar>
                      <Dot $c="#EF4444" /><Dot $c="#F59E0B" /><Dot $c="#22C55E" />
                      <MockUrl>app.planq.kr/{k === 'talk' ? 'qtalk' : k === 'task' ? 'tasks' : k === 'note' ? 'qnote' : k === 'file' ? 'files' : 'bills'}</MockUrl>
                    </MockBar>
                    <MockBody>
                      <FeatureShot k={k} alt={t(`featuresPage.q.${k}.shotAlt`)} />
                    </MockBody>
                  </FeatureMock>
                </Reveal>
              </FeatureRow>
            </FeatureBlock>
          ))}
        </Container>
      </Group>

      {/* Group 2 — Workspace */}
      <Group id="workspace" $bg="bg">
        <Container>
          <Reveal as="div"><GroupTag>{t('featuresPage.workspace.tag', 'WORKSPACE')}</GroupTag></Reveal>
          <Reveal as="h2"><GroupTitle>{t('featuresPage.workspace.title', '워크스페이스 통합')}</GroupTitle></Reveal>
          <Reveal as="p"><GroupDesc>{t('featuresPage.workspace.desc', '프로젝트·일정·문서·메일을 한 워크스페이스에서. Q시리즈와 자연스럽게 연결됩니다.')}</GroupDesc></Reveal>
          <CardGrid $cols={2} $rows={4}>
            {WORKSPACE.map((k, i) => (
              <Reveal key={k}>
                <ModuleCard style={{ transitionDelay: `${i * 60}ms` }}>
                  <ModuleHeader>
                    <ModuleLabel>Q {k === 'sale' ? 'sales' : k}</ModuleLabel>
                  </ModuleHeader>
                  <ModuleName>{t(`featuresPage.ws.${k}.name`)}</ModuleName>
                  <ModuleLead>{t(`featuresPage.ws.${k}.lead`)}</ModuleLead>
                  <ModuleList>
                    {[0, 1, 2, 3].map(idx => (
                      <ModuleItem key={idx}>
                        <Bullet />
                        <span>{t(`featuresPage.ws.${k}.bullets.${idx}`)}</span>
                      </ModuleItem>
                    ))}
                  </ModuleList>
                  <FeatureShort videos={shorts} card={k} />
                </ModuleCard>
              </Reveal>
            ))}
          </CardGrid>
          <FeatureMoreLinks feature="workspace" top />
        </Container>
      </Group>

      {/* Group 3 — AI · 분석 */}
      <Group id="ai" $bg="dark">
        <Container>
          <Reveal as="div"><GroupTag $light>{t('featuresPage.ai.tag', 'AI · ANALYTICS')}</GroupTag></Reveal>
          <Reveal as="h2"><GroupTitle $light>{t('featuresPage.ai.title', 'AI가 일하고, 데이터가 말합니다')}</GroupTitle></Reveal>
          <Reveal as="p"><GroupDesc $light>{t('featuresPage.ai.desc', 'Cue (AI 팀원) · Insights (수익성 분석) · Notification Matrix 가 PlanQ 의 일을 똑똑하게 만듭니다.')}</GroupDesc></Reveal>
          <CardGrid $cols={3} $rows={4}>
            {AI_GROUP.map((k, i) => (
              <Reveal key={k}>
                <DarkCard style={{ transitionDelay: `${i * 60}ms` }}>
                  <DarkLabel>{t(`featuresPage.ai.${k}.label`)}</DarkLabel>
                  <DarkName>{t(`featuresPage.ai.${k}.name`)}</DarkName>
                  <DarkLead>{t(`featuresPage.ai.${k}.lead`)}</DarkLead>
                  <DarkList>
                    {[0, 1, 2, 3].map(idx => (
                      <DarkItem key={idx}>
                        <BulletLight />
                        <span>{t(`featuresPage.ai.${k}.bullets.${idx}`)}</span>
                      </DarkItem>
                    ))}
                  </DarkList>
                </DarkCard>
              </Reveal>
            ))}
          </CardGrid>
          <FeatureMoreLinks feature="ai" light top />
        </Container>
      </Group>

      {/* Group 4 — Foundation */}
      <Group id="foundation">
        <Container>
          <Reveal as="div"><GroupTag>{t('featuresPage.foundation.tag', 'FOUNDATION')}</GroupTag></Reveal>
          <Reveal as="h2"><GroupTitle>{t('featuresPage.foundation.title', '신뢰할 수 있는 기반')}</GroupTitle></Reveal>
          <Reveal as="p"><GroupDesc>{t('featuresPage.foundation.desc', '한국 데이터센터, 멀티테넌트 격리, 다국어, 외부 연동까지. 처음부터 운영 환경 기준으로 만들었습니다.')}</GroupDesc></Reveal>
          <CardGrid $cols={4} $rows={2} $gap={10}>
            {FOUNDATION.map((k, i) => (
              <Reveal key={k}>
                <SmallCard style={{ transitionDelay: `${i * 50}ms` }}>
                  <SmallName>{t(`featuresPage.foundation.${k}.name`)}</SmallName>
                  <SmallLead>{t(`featuresPage.foundation.${k}.lead`)}</SmallLead>
                </SmallCard>
              </Reveal>
            ))}
          </CardGrid>
          <FeatureMoreLinks feature="foundation" top />
        </Container>
      </Group>

      {/* Group 5 — 더 많은 기능 (#146 빠진 기능 추가) */}
      <Group id="more" $bg="bg">
        <Container>
          <Reveal as="div"><GroupTag>{t('featuresPage.more.tag', 'MORE')}</GroupTag></Reveal>
          <Reveal as="h2"><GroupTitle>{t('featuresPage.more.title', '이것도 전부 들어 있습니다')}</GroupTitle></Reveal>
          <Reveal as="p"><GroupDesc>{t('featuresPage.more.desc', '통합 인박스부터 전자서명·업무보고까지 — 업무에 필요한 도구가 이미 안에 있습니다.')}</GroupDesc></Reveal>
          <CardGrid $cols={2} $rows={3}>
            {MORE.map((k, i) => (
              <Reveal key={k}>
                <ModuleCard style={{ transitionDelay: `${i * 50}ms` }}>
                  <ModuleName>{t(`featuresPage.more.${k}.name`)}</ModuleName>
                  <ModuleLead>{t(`featuresPage.more.${k}.lead`)}</ModuleLead>
                  <ModuleList>
                    {[0, 1, 2].map(idx => (
                      <ModuleItem key={idx}>
                        <Bullet />
                        <span>{t(`featuresPage.more.${k}.bullets.${idx}`)}</span>
                      </ModuleItem>
                    ))}
                  </ModuleList>
                </ModuleCard>
              </Reveal>
            ))}
          </CardGrid>
          <FeatureMoreLinks feature="more" top />
        </Container>
      </Group>

      {/* 비교표 — 한국어 홈에서 옮겨 왔다(2026-12-30). 영어는 아직 홈(/en/)에 있다 */}
      {isKo && <HomeCompare />}

      {/* PlanQ Lab — 기능이 푸는 문제를 다룬 업무 연구 글 (2026-12-29 · 글이 한국어뿐이라 한국어 화면에만) */}
      {isKo && (
        <Group id="lab" data-testid="features-lab">
          <Container>
            <Reveal as="div"><GroupTag>{t('labLinks.tag')}</GroupTag></Reveal>
            <Reveal as="h2"><GroupTitle>{t('labLinks.title')}</GroupTitle></Reveal>
            <Reveal as="p"><GroupDesc>{t('labLinks.desc')}</GroupDesc></Reveal>
            <CardGrid $cols={3} $rows={3} $gap={10}>
              {FEATURE_LAB_ARTICLES.map(a => (
                <Reveal key={a.key}>
                  <LabCard href={labHref(a.url, 'features')} target="_blank" rel="noopener">
                    <FeatureLabel>Q {a.key}</FeatureLabel>
                    <SmallName>{t(`labLinks.items.${a.key}.title`)}</SmallName>
                    <SmallLead>{t(`labLinks.items.${a.key}.lead`)}</SmallLead>
                  </LabCard>
                </Reveal>
              ))}
            </CardGrid>
          </Container>
        </Group>
      )}

      <CtaBand>
        <Container>
          <CtaTitle>{t('featuresPage.cta.title', '도구를 관리하지 말고 일을 하세요.')}</CtaTitle>
          <CtaSub>{t('featuresPage.cta.sub', '14일 무료 체험. 신용카드 필요 없습니다.')}</CtaSub>
          <CtaBtn to="/register">{t('featuresPage.cta.btn', '무료로 시작하기')}</CtaBtn>
          {/* 기능이 많다는 걱정에 답하는 문 — 팀 적응 5단계(/start, 2026-10-09) */}
          {isKo && <StartGuideLink to="/details" data-testid="features-details-link">{t('detailsPage.homeMore')} →</StartGuideLink>}
          <StartGuideLink to="/start" data-testid="features-start-guide">{t('featuresPage.cta.startGuide')} →</StartGuideLink>
          <StartGuideLink to="/brochure" data-testid="features-brochure-link">{t('brochurePage.link')}</StartGuideLink>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default FeaturesPage;

// ─── styled ───
const StartGuideLink = styled(Link)`
  ${LT.body} color: #5EEAD4; text-decoration: none;
  &:hover { text-decoration: underline; }
`;


const LabCard = styled(SmallCard).attrs({ as: 'a' })<{ href: string; target?: string; rel?: string }>`
  height: 100%; box-sizing: border-box; text-decoration: none;
`;

// Q Series block (큰)
const FeatureBlock = styled.div<{ $alt?: boolean }>`
  margin-top: 48px;
  padding: 56px 48px;
  background: ${p => p.$alt ? '#FAFBFC' : '#FFFFFF'};
  border: 1px solid #E2E8F0; border-radius: 20px;
  scroll-margin-top: 80px;
  @media (max-width: 768px) { padding: 32px 24px; }
`;
const FeatureRow = styled.div<{ $reverse?: boolean }>`
  display: grid; grid-template-columns: 1fr 1fr; gap: 56px;
  align-items: center;
  ${p => p.$reverse && `direction: rtl;`}
  & > * { direction: ltr; }
  @media (max-width: 900px) { grid-template-columns: 1fr; gap: 32px; direction: ltr; }
`;
const FeatureCopy = styled.div`display: flex; flex-direction: column; gap: 16px;`;
const FeatureLabel = styled.div`
  font-family: 'Outfit', sans-serif;
  ${LT.small} font-weight: 500; color: #0D9488;
  text-transform: lowercase; letter-spacing: 1px;
`;
const FeatureName = styled.h3`
  ${LT.cardLg} font-weight: 700; color: #0F172A;
  letter-spacing: -0.4px; margin: 0;
  word-break: keep-all;
`;
const FeatureLead = styled.p`
  ${LT.body} color: #475569; line-height: 1.7;
  font-weight: 400; margin: 0;
  word-break: keep-all;
`;
const FeatureList = styled.ul`
  list-style: none; padding: 0; margin: 4px 0 0;
  display: flex; flex-direction: column; gap: 10px;
`;
const FeatureItem = styled.li`
  display: flex; align-items: flex-start; gap: 10px;
  ${LT.body} color: #334155; line-height: 1.7;
  word-break: keep-all;
`;
const Bullet = styled.span`
  flex-shrink: 0; width: 6px; height: 6px;
  margin-top: 9px;
  border-radius: 50%; background: #14B8A6;
`;
const BulletLight = styled.span`
  flex-shrink: 0; width: 6px; height: 6px;
  margin-top: 9px;
  border-radius: 50%; background: #5EEAD4;
`;
const FeatureMock = styled.div`
  background: #FFFFFF;
  border: 1px solid #E2E8F0; border-radius: 14px;
  box-shadow: 0 24px 60px rgba(15,23,42,0.08);
  overflow: hidden;
  aspect-ratio: 16 / 11;
  display: flex; flex-direction: column;
`;
// 캡처 원본은 1440×900 (16:10) — 브라우저 바 높이를 뺀 본문에 맞춰 상단 기준으로 채운다
const Shot = styled.img`
  width: 100%; height: 100%;
  object-fit: cover; object-position: top left;
  display: block;
`;
const MockBar = styled.div`
  height: 36px; flex-shrink: 0;
  display: flex; align-items: center; gap: 6px;
  padding: 0 14px;
  background: #F8FAFC;
  border-bottom: 1px solid #E2E8F0;
`;
const Dot = styled.span<{ $c: string }>`
  width: 10px; height: 10px; border-radius: 50%; background: ${p => p.$c};
`;
const MockUrl = styled.div`margin-left: 14px; ${LT.small} color: #64748B;`;
const MockBody = styled.div`
  flex: 1;
  display: flex; align-items: center; justify-content: center;
  background:
    repeating-linear-gradient(45deg, #F1F5F9 0 8px, transparent 8px 16px),
    #FAFBFC;
`;
const MockHint = styled.div`
  padding: 12px 24px; background: #FFFFFF;
  border: 1px solid #E2E8F0; border-radius: 999px;
  font-family: 'Outfit', sans-serif;
  ${LT.small} font-weight: 500; color: #0D9488;
  text-transform: capitalize;
`;

// Workspace / Foundation grid
const CardGrid = styled.div<{ $cols: 2 | 3 | 4; $rows: number; $gap?: number }>`
  & > .reveal > * { height: 100%; box-sizing: border-box; }
  ${p => alignRows(p.$rows, p.$gap ?? 12)}
  display: grid;
  grid-template-columns: repeat(${p => p.$cols}, 1fr);
  gap: 16px;
  @media (max-width: 1024px) { grid-template-columns: repeat(${p => Math.min(p.$cols, 2)}, 1fr); }
  @media (max-width: 640px) { grid-template-columns: 1fr; }
`;

// Workspace card
const ModuleCard = styled.div`
  padding: 32px 28px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0; border-radius: 14px;
  display: flex; flex-direction: column; gap: 12px;
  transition: opacity 0.7s ease-out, transform 0.7s ease-out, border-color 0.2s, box-shadow 0.2s;
  &:hover { border-color: #99F6E4; box-shadow: 0 12px 32px rgba(20,184,166,0.08); }
`;
const ModuleHeader = styled.div`display: flex; align-items: center;`;
const ModuleLabel = styled.div`
  font-family: 'Outfit', sans-serif;
  ${LT.small} font-weight: 500; color: #0D9488;
  text-transform: lowercase; letter-spacing: 1px;
`;
const ModuleName = styled.h3`
  ${LT.card} font-weight: 700; color: #0F172A;
  letter-spacing: -0.3px; margin: 0;
`;
const ModuleLead = styled.p`
  ${LT.body} color: #475569; line-height: 1.7;
  margin: 0; word-break: keep-all;
`;
const ModuleList = styled.ul`
  list-style: none; padding: 0; margin: 4px 0 0;
  display: flex; flex-direction: column; gap: 8px;
`;
const ModuleItem = styled.li`
  display: flex; align-items: flex-start; gap: 10px;
  ${LT.body} color: #334155; line-height: 1.6;
  word-break: keep-all;
`;

// Dark (AI) card
const DarkCard = styled.div`
  padding: 32px 28px;
  background: #1E293B;
  border: 1px solid rgba(255,255,255,0.08);
  border-radius: 14px;
  display: flex; flex-direction: column; gap: 12px;
  transition: opacity 0.7s ease-out, transform 0.7s ease-out, background 0.2s, border-color 0.2s;
  &:hover { background: #334155; border-color: rgba(20,184,166,0.32); }
`;
const DarkLabel = styled.div`
  font-family: 'Outfit', sans-serif;
  ${LT.small} font-weight: 500; color: #5EEAD4;
  text-transform: uppercase; letter-spacing: 1.5px;
`;
const DarkName = styled.h3`
  ${LT.card} font-weight: 700; color: #FFFFFF;
  letter-spacing: -0.3px; margin: 0;
`;
const DarkLead = styled.p`
  ${LT.body} color: #94A3B8; line-height: 1.7;
  margin: 0; word-break: keep-all;
`;
const DarkList = styled.ul`
  list-style: none; padding: 0; margin: 4px 0 0;
  display: flex; flex-direction: column; gap: 8px;
`;
const DarkItem = styled.li`
  display: flex; align-items: flex-start; gap: 10px;
  ${LT.body} color: #CBD5E1; line-height: 1.6;
  word-break: keep-all;
`;

// Foundation small card
const ShortWrap = styled.div`
  margin-top: 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px;
  & > div { margin: 0; }
`;
const ShortLabel = styled.span`${LT.small} font-weight: 700; color: #0D9488; letter-spacing: 0.5px;`;
