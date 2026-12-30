// 보안·데이터 정책 — 공개 페이지 /security/ (2026-10-23, Fable 설계 docs/TRUST_SERVICES_DESIGN.md D2).
//
// ★ 코드·설정으로 확인되는 장치만 싣는다(설계 §1-4). 없는 것(2단계 인증·외부 인증)의 사실은 남기되 «알아 두실 점» 안에서 말한다 — 머리말에서 «없는 것도 적었다» 고 자랑하지 않는다(2026-12-29 Irene).
//   쉬운 말을 앞에, 기술 이름(bcrypt·AES-256·HTTPS)은 괄호로 뒤에 둔다.
// ★ 서버 위치는 처리방침 1.5(2026-11-03 시행, 제3조 IONOS 독일)와 같은 날 실었다 — 처리방침과 어긋나게 쓰지 않는다.
// ★ 금지 문구: 침입 탐지 · 정기 점검·직원 교육 · 외부 인증 «준비 중» · «100%».
// ★ «백업에 들어가는 것» 목록은 서버 manifest.coverage 와 같은 원천(services/exportSerializers INCLUDED_KEYS·EXCLUDED
//   ↔ i18n common.trust.backupAreas·backupExcluded). 영역을 더하면 서버 목록과 i18n 을 같이 고친다.
// ★ 껍데기는 기능 페이지와 공용(components/Landing/landingSections) — 새 디자인을 만들지 않는다.
// ★ 2026-12-15 구조 — docs/PLATFORM_SECURITY_DESIGN.md §7-2(Fable 설계): 약속 → 보관 기준 → 두 겹 → 장치 → AI·백업·결제 → 알아 두실 점.
//   «보관 기준» 문구는 그 단계가 운영에 반영된 만큼만 쓴다(§7-2 표 «사실이 되는 때»). 연락처 카드는 4단계(90일 삭제) 뒤에 더한다.
//   문구 키 ↔ 기준표(config/dataClassification) 대응은 가드 --category=dataclass 가 본다 — 문구가 실제보다 앞서 나가면 빨강.
//   상단 메뉴 «보안»(2026-12-15 Irene «아예 상단에 따로 메뉴 있어도 될 이슈»).
import { PublicLink as Link } from '../../components/Landing/PublicLink';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { START_CALL_URL } from '../../config/startCall';
import LandingLayout from '../../components/Landing/LandingLayout';
import { Container, SubHero, Eyebrow, Title, Sub, Anchors, Anchor, Group, GroupTitle, GroupDesc, SmallCard, SmallName, SmallLead, CtaBand, CtaTitle, CtaSub, CtaBtn } from '../../components/Landing/landingSections';
import { LT, alignRows } from '../../components/Landing/landingType';

const PROMISES = ['export', 'keep', 'delete'] as const;
const STANDARD = ['keys', 'secret', 'personal', 'content'] as const;
const LAYERS = ['ours', 'yours'] as const;
const LIMITS = ['body', 'server'] as const;
const ANCHORS = ['standard', 'layers', 'promises', 'measures', 'more', 'limits'] as const;
const MEASURES = ['transport', 'login', 'isolation', 'encryption', 'visibility', 'links', 'audit'] as const;
const MORE = ['hosting', 'ai', 'backup', 'payment'] as const;
// 서버 services/exportSerializers.js 의 INCLUDED_KEYS · EXCLUDED area 와 같은 순서
const BACKUP_AREAS = ['files', 'documents', 'tasks', 'projects', 'clients', 'conversations', 'calendar', 'invoices', 'knowledge', 'tables'] as const;
const BACKUP_EXCLUDED = ['private', 'drive_files', 'secret_fields', 'mail', 'qnote', 'attendance_payroll', 'audit_logs'] as const;

const SecurityPage: React.FC = () => {
  const { t } = useTranslation('landing');
  const { t: tc } = useTranslation('common');

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <Container>
          <Eyebrow>{t('securityPage.eyebrow')}</Eyebrow>
          <Title>{t('securityPage.title')}</Title>
          <Sub>{t('securityPage.sub')}</Sub>
          <Anchors data-testid="security-anchors">
            {ANCHORS.map((id) => <Anchor key={id} href={`#${id}`}>{t(`securityPage.anchors.${id}`)}</Anchor>)}
          </Anchors>
        </Container>
      </SubHero>

      <Group id="standard" data-testid="security-standard">
        <Container>
          <GroupTitle>{t('securityPage.standard.title')}</GroupTitle>
          <GroupDesc>{t('securityPage.standard.sub')}</GroupDesc>
          <Grid2>
            {STANDARD.map((k) => (
              <SmallCard key={k} data-testid={`security-standard-${k}`}>
                <SmallName>{t(`securityPage.standard.${k}.name`)}</SmallName>
                <SmallLead>{t(`securityPage.standard.${k}.lead`)}</SmallLead>
              </SmallCard>
            ))}
          </Grid2>
        </Container>
      </Group>

      <Group id="layers" $bg="bg" data-testid="security-layers">
        <Container>
          <GroupTitle>{t('securityPage.layers.title')}</GroupTitle>
          <Grid2>
            {LAYERS.map((k) => (
              <SmallCard key={k}>
                <SmallName>{t(`securityPage.layers.${k}.name`)}</SmallName>
                <SmallLead>{t(`securityPage.layers.${k}.lead`)}</SmallLead>
              </SmallCard>
            ))}
          </Grid2>
        </Container>
      </Group>

      <Group id="promises">
        <Container>
          <GroupTitle>{t('securityPage.promises.title')}</GroupTitle>
          <Grid3>
            {PROMISES.map((k) => (
              <SmallCard key={k} data-testid={`security-promise-${k}`}>
                <SmallName>{t(`securityPage.promises.${k}.name`)}</SmallName>
                <SmallLead>{t(`securityPage.promises.${k}.lead`)}</SmallLead>
              </SmallCard>
            ))}
          </Grid3>
          <Coverage id="backup" data-testid="security-coverage">
            <CovCol>
              <CovTitle>{t('securityPage.promises.coverageTitle')}</CovTitle>
              <Chips>
                {BACKUP_AREAS.map((k) => <Chip key={k}>{tc(`trust.backupAreas.${k}`)}</Chip>)}
              </Chips>
            </CovCol>
            <CovCol>
              <CovTitle>{t('securityPage.promises.excludedTitle')}</CovTitle>
              <ExList>
                {BACKUP_EXCLUDED.map((k) => <li key={k}>{tc(`trust.backupExcluded.${k}`)}</li>)}
              </ExList>
            </CovCol>
          </Coverage>
        </Container>
      </Group>

      <Group id="measures" $bg="bg">
        <Container>
          <GroupTitle>{t('securityPage.measures.title')}</GroupTitle>
          <Grid3>
            {MEASURES.map((k) => (
              <SmallCard key={k}>
                <SmallName>{t(`securityPage.measures.${k}.name`)}</SmallName>
                <SmallLead>{t(`securityPage.measures.${k}.lead`)}</SmallLead>
              </SmallCard>
            ))}
          </Grid3>
        </Container>
      </Group>

      <Group id="more">
        <Container>
          <Grid2>
            {MORE.map((k) => (
              <SmallCard key={k}>
                <SmallName>{t(`securityPage.${k}.name`)}</SmallName>
                <SmallLead>{t(`securityPage.${k}.lead`)}</SmallLead>
              </SmallCard>
            ))}
          </Grid2>
          <Limits id="limits" data-testid="security-limits">
            <LimitsTitle>{t('securityPage.limits.title')}</LimitsTitle>
            {LIMITS.map((k) => (
              <NotYet key={k}>
                <SmallName>{t(`securityPage.limits.${k}.name`)}</SmallName>
                <SmallLead>{t(`securityPage.limits.${k}.lead`)}</SmallLead>
              </NotYet>
            ))}
            <NotYet data-testid="security-not-yet">
              <SmallName>{t('securityPage.notYet.name')}</SmallName>
              <SmallLead>{t('securityPage.notYet.lead')}</SmallLead>
              <DocLink to="/enterprise" data-testid="security-enterprise-link">{t('enterprisePage.securityLink')}</DocLink>
            </NotYet>
          </Limits>
          <Docs>
            <DocsTitle>{t('securityPage.docs.title')}</DocsTitle>
            <DocLink to="/privacy">{t('securityPage.docs.privacy')} →</DocLink>
            <DocLink to="/terms">{t('securityPage.docs.terms')} →</DocLink>
            <DocLink to="/contact">{t('securityPage.docs.contact')} →</DocLink>
          </Docs>
        </Container>
      </Group>

      <CtaBand>
        <Container>
          <CtaTitle>{t('securityPage.cta.title')}</CtaTitle>
          <CtaSub>{t('securityPage.cta.sub')}</CtaSub>
          <CtaBtn to={START_CALL_URL}>{t('securityPage.cta.btn')}</CtaBtn>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default SecurityPage;

// ─── styled (이 페이지에만 있는 것 — 포함 목록·알아 두실 점·문서 링크. 나머지는 landingSections) ───
const Grid3 = styled.div`
  ${alignRows(2)}
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-top: 24px;
  @media (max-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
// 서버 위치·AI·백업·결제 네 장은 2×2(3열이면 한 장이 홀로 남는다)
const Grid2 = styled.div`
  ${alignRows(2)}
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 24px;
  @media (max-width: 640px) { grid-template-columns: minmax(0, 1fr); }
`;
const Coverage = styled.div`
  margin-top: 24px; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 16px; padding: 24px;
  scroll-margin-top: 80px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); padding: 20px 16px; }
`;
const CovCol = styled.div`min-width: 0;`;
const CovTitle = styled.h3`${LT.card} font-weight: 700; color: #0F172A; margin: 0 0 12px;`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 8px;`;
const Chip = styled.span`
  ${LT.small} color: #0F766E; background: #F0FDFA; border: 1px solid #CCFBF1;
  border-radius: 999px; padding: 4px 12px;
`;
const ExList = styled.ul`margin: 0; padding-left: 18px; ${LT.body} color: #475569; line-height: 1.7;`;
const Limits = styled.div`margin-top: 40px; scroll-margin-top: 80px; display: flex; flex-direction: column; gap: 12px;`;
const LimitsTitle = styled.h3`${LT.cardLg} font-weight: 700; color: #0F172A; margin: 0 0 4px;`;
const NotYet = styled.div` border: 1px dashed #CBD5E1; border-radius: 16px; padding: 20px 24px;
  display: flex; flex-direction: column; gap: 6px;
  @media (max-width: 640px) { padding: 18px 16px; }
`;
const Docs = styled.div`margin-top: 24px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px;`;
const DocsTitle = styled.span`${LT.body} font-weight: 700; color: #475569;`;
const DocLink = styled(Link)`
  ${LT.body} font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;
