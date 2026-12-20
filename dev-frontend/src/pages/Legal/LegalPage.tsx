// Privacy / Terms 공용 레이아웃 — 로그인 불필요, 공개 접근
import React, { useEffect, useState } from 'react';
import LangSwitch from '../../components/Common/LangSwitch';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { i18nArray } from '../../utils/i18nArray';
import { Link } from 'react-router-dom';
import { billingEntityVars } from '../../config/legalEntities';
import { CONSENT_OPEN_EVENT, hasAnyTag } from '../../services/marketingTags';

interface SectionDef {
  key: string;                    // 번역 키 prefix (예: 'privacy.s1')
  content?: string;               // 단일 문단 ('content' 키)
  intro?: boolean;                // 'intro' 하위 키 노출
  items?: boolean;                // 'items' 배열 노출
  contact?: boolean;              // 'contact.name' + 'contact.email'
}

interface Props {
  doc: 'privacy' | 'terms' | 'deletion';
  effectiveDate: string;           // '2026-04-22'
  lastUpdated?: string;            // 개정을 미리 고지할 때 — 시행일보다 앞선 실제 수정일(없으면 시행일). 미래 날짜를 «최종 수정» 으로 보이지 않게.
}

/** t(...,{returnObjects:true}) 는 리소스 미도착 시 키 문자열을 준다 — 배열일 때만 통과시킨다(공용 utils/i18nArray). */
const asItems = (v: unknown): string[] => i18nArray<string>(v);

const LegalPage: React.FC<Props> = ({ doc, effectiveDate, lastUpdated }) => {
  const [hasTags, setHasTags] = useState(false);
  useEffect(() => { let alive = true; void hasAnyTag().then((any) => { if (alive) setHasTags(any); }); return () => { alive = false; }; }, []);
  const { t, ready } = useTranslation('legal');

  // ★ 법인명·등록번호는 **문구에 박지 않는다** — `config/legalEntities.ts` 한 곳에서 보간한다.
  //   약관·개인정보처리방침·결제 화면·푸터가 같은 값을 쓰게 하려면 원천이 하나여야 한다.
  //   `returnObjects: true` 로 받는 배열 항목에도 보간이 걸려야 하므로 값을 **여기서** 넘긴다
  //   (넘기지 않으면 화면에 `{{billingEntity}}` 가 그대로 노출된다 — 실제로 열어서 확인했다).
  // ★ 운영사(한국 법인)는 `platform_settings` 가 정본이다 — 푸터와 같은 `GET /api/platform/info` 를 읽는다(2026-10-04).
  //   여태 약관·방침 본문은 «회사» 가 누구인지 정의하지 않았고, 문의처·개인정보보호책임자는 4월 초안의 임시값
  //   («이수민 (Irene)»·irene@irenecompany.com)이 남아 운영 설정(대표 김미정·help@planq.kr)과 달랐다.
  //   문구에 이름을 박으면 다시 갈라진다 — 값은 여기서 보간한다. 못 읽으면 브랜드명으로 떨어진다(빈칸 금지).
  const [operator, setOperator] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/platform/info').then((r) => r.json()).then((j) => { if (alive && j && j.data) setOperator(j.data); }).catch(() => null);
    return () => { alive = false; };
  }, []);
  const vars = {
    ...billingEntityVars(),
    operator: operator?.legal_entity || 'PlanQ',
    operatorCeo: operator?.representative_name || '-',
    operatorEmail: operator?.company_email || 'help@planq.kr',
    operatorRegNo: operator?.biz_registration_no || '-',
    operatorAddress: operator?.company_address || '-',
    // ChatGPT 광고 측정 픽셀 시행일 — 공지 시작 + 7일(서버 services/openaiPixel). 배포가 공지를 시작하기 전이면 «공지 예정».
    openaiPixelFrom: operator?.openai_pixel_effective || t('common.openaiPixelTbd'),
  };

  // 문서별 섹션 목록
  // ★ deletion(계정 삭제 안내)은 **구글플레이가 요구하는 공개 페이지**다 —
  //   계정을 만들 수 있는 앱은 앱을 설치하지 않고도 삭제를 요청할 수 있는 주소를 제공해야 한다.
  //   그래서 로그인 없이 열려야 하고, 지우는 것/남기는 것/보관기간을 다 적어야 한다.
  const sections: SectionDef[] = doc === 'deletion'
    ? [
        { key: 'deletion.s1', items: true },
        { key: 'deletion.s2', items: true },
        { key: 'deletion.s3', items: true },
        { key: 'deletion.s4', intro: true, items: true },
        { key: 'deletion.s5', items: true },
        { key: 'deletion.s6', items: true },
        { key: 'deletion.s7', content: 'content' },
      ]
    : doc === 'privacy'
    ? [
        { key: 'privacy.s1', items: true },
        { key: 'privacy.s2', items: true },
        { key: 'privacy.s3', intro: true, items: true },
        { key: 'privacy.s4', items: true },
        { key: 'privacy.s5', intro: true, items: true },
        { key: 'privacy.s6', content: 'content' },
        { key: 'privacy.s7', items: true },
        { key: 'privacy.s8', intro: true, items: true },
        { key: 'privacy.s9', content: 'content' },
        { key: 'privacy.s10', content: 'content' },
        { key: 'privacy.s11', content: 'content', contact: true },
      ]
    : [
        { key: 'terms.s1', items: true },
        { key: 'terms.s2', items: true },
        { key: 'terms.s3', items: true },
        { key: 'terms.s4', items: true },
        { key: 'terms.s5', items: true },
        { key: 'terms.s6', items: true },
        { key: 'terms.s7', items: true },
        { key: 'terms.s8', items: true },
        { key: 'terms.s9', items: true },
        { key: 'terms.s10', items: true },
        { key: 'terms.s11', items: true },
        { key: 'terms.s12', items: true },
        { key: 'terms.s13', items: true },
        { key: 'terms.s14', items: true },
      ];

  const rootKey = doc;  // 'privacy' | 'terms' | 'deletion'

  // ★ 번역 리소스가 도착하기 전에는 그리지 않는다.
  //   i18n.ts 가 `useSuspense: false` 라 첫 렌더에서 t() 가 **키 문자열**을 돌려준다.
  //   그 상태에서 `returnObjects: true` 의 결과에 .map 을 걸면 TypeError 로 페이지 전체가
  //   ErrorBoundary("Something went wrong")에 덮인다. 캐시가 없는 첫 방문이 100% 이랬다 —
  //   /privacy·/terms 는 2026-04-22 부터 그 상태였고, 아무도 새 방문자로 열어보지 않았다.
  //   스토어 심사관이 여는 것이 정확히 그 첫 방문이다.
  if (!ready) return null;

  return (
    <Wrap>
      <Container>
        <TopBar>
          <Brand to="/"><img src="/planQ-slogan_color.svg" alt="PlanQ" style={{ display: 'block', width: 130, height: 'auto' }} /></Brand>
          <LangSwitch />
        </TopBar>

        <Title>{t(`${rootKey}.title`)}</Title>
        <Meta>
          {t('common.effective')}: {effectiveDate} · {t('common.lastUpdated')}: {lastUpdated || effectiveDate}
        </Meta>

        <Intro>{t(`${rootKey}.intro`, vars)}</Intro>

        {sections.map(s => (
          <Section key={s.key}>
            <SectionTitle>{t(`${s.key}.title`)}</SectionTitle>
            {s.intro && <SectionIntro>{t(`${s.key}.intro`, vars)}</SectionIntro>}
            {s.content && <SectionP>{t(`${s.key}.${s.content}`, vars)}</SectionP>}
            {s.items && (
              <List>
                {asItems(t(`${s.key}.items`, { returnObjects: true, ...vars })).map((item, i) => (
                  <ListItem key={i}>{item}</ListItem>
                ))}
              </List>
            )}
            {s.contact && (
              <ContactBox>
                <ContactRow><ContactKey>{t(`${rootKey}.s11.contact.officer`)}</ContactKey><ContactVal>{t(`${rootKey}.s11.contact.name`, vars)}</ContactVal></ContactRow>
                <ContactRow><ContactKey>Email</ContactKey><ContactVal><a href={`mailto:${t(`${rootKey}.s11.contact.email`, vars)}`}>{t(`${rootKey}.s11.contact.email`, vars)}</a></ContactVal></ContactRow>
              </ContactBox>
            )}
          </Section>
        ))}

        {/* 계정 삭제 안내의 연락처 */}
        {doc === 'deletion' && (
          <ContactBox>
            {/* ★ 책임자 표기는 /privacy 와 **같은 키**를 읽는다. 따로 적어 두었더니 두 법적
                페이지가 서로 다른 사람을 책임자로 적고 있었다(김미정 vs 이수민). 원천이 하나면
                갈라질 수 없다. 이메일만 요청 창구(help@)로 따로 둔다. */}
            <ContactRow><ContactKey>{t('privacy.s11.contact.officer')}</ContactKey><ContactVal>{t('privacy.s11.contact.name', vars)}</ContactVal></ContactRow>
            <ContactRow><ContactKey>Email</ContactKey><ContactVal><a href={`mailto:${t('deletion.s7.contact.email')}`}>{t('deletion.s7.contact.email')}</a></ContactVal></ContactRow>
          </ContactBox>
        )}

        {/* Terms 의 문의 섹션 */}
        {doc === 'terms' && (
          <Section>
            <SectionTitle>{t('terms.contact.title')}</SectionTitle>
            <SectionP>{t('terms.contact.content')}</SectionP>
            <ContactBox>
              <ContactRow><ContactKey>{t('terms.contact.company')}</ContactKey><ContactVal>{t('terms.contact.name', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>{t('terms.contact.officer')}</ContactKey><ContactVal>{t('terms.contact.ceo', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>{t('terms.contact.regNoLabel')}</ContactKey><ContactVal>{t('terms.contact.regNo', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>{t('terms.contact.addressLabel')}</ContactKey><ContactVal>{t('terms.contact.address', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>Email</ContactKey><ContactVal><a href={`mailto:${t('terms.contact.email', vars)}`}>{t('terms.contact.email', vars)}</a></ContactVal></ContactRow>
            </ContactBox>
            {/* 두 번째 법인 — 해외 달러 결제를 판매·수취하는 말레이시아 법인. 둘 다 표시한다(Irene 2026-12-08 «법인 둘다 표시해야지»).
                값은 config/legalEntities 한 곳에서(vars) — 문구에 박지 않는다. */}
            <SectionP data-testid="terms-billing-entity-title">{t('terms.contact.billingTitle')}</SectionP>
            <ContactBox>
              <ContactRow><ContactKey>{t('terms.contact.company')}</ContactKey><ContactVal>{t('terms.contact.billingName', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>{t('terms.contact.billingRegNoLabel')}</ContactKey><ContactVal>{t('terms.contact.billingRegNo', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>{t('terms.contact.addressLabel')}</ContactKey><ContactVal>{t('terms.contact.billingAddress', vars)}</ContactVal></ContactRow>
              <ContactRow><ContactKey>Email</ContactKey><ContactVal><a href={`mailto:${t('terms.contact.billingEmail', vars)}`}>{t('terms.contact.billingEmail', vars)}</a></ContactVal></ContactRow>
            </ContactBox>
          </Section>
        )}

        <Footer>
          <Link to="/">{t('common.backToHome')}</Link>
          <FooterLinks>
            <Link to="/privacy">{t('privacy.title')}</Link>
            <span>·</span>
            <Link to="/terms">{t('terms.title')}</Link>
            {/* 쿠키 설정 — 처리방침을 읽는 바로 이 화면에서도 끌 수 있어야 한다(측정 태그가 켜진 서버에서만, services/marketingTags) */}
            {hasTags && (
              <>
                <span>·</span>
                <FooterButton type="button" data-testid="legal-cookie-settings"
                  onClick={() => window.dispatchEvent(new CustomEvent(CONSENT_OPEN_EVENT))}>
                  {t('common.cookieSettings')}
                </FooterButton>
              </>
            )}
          </FooterLinks>
        </Footer>
      </Container>
    </Wrap>
  );
};

export default LegalPage;

const Wrap = styled.div`
  min-height:100vh;background:#F8FAFC;
  padding:40px 20px;
  @media (max-width: 640px){ padding:20px 16px; }
`;
const Container = styled.article`
  max-width:820px;margin:0 auto;background:#fff;
  border:1px solid #E2E8F0;border-radius:16px;
  padding:40px 48px;
  @media (max-width: 640px){ padding:24px 20px; }
`;
const TopBar = styled.div`
  display:flex;justify-content:space-between;align-items:center;
  padding-bottom:20px;border-bottom:1px solid #F1F5F9;margin-bottom:24px;
`;
const Brand = styled(Link)`
  display:inline-block;text-decoration:none;
  &:hover{opacity:0.85;}
`;
const Title = styled.h1`
  margin:0 0 8px;font-size:1.75rem;font-weight:800;color:#0F172A;letter-spacing:-0.4px;
  @media (max-width: 640px){ font-size:1.375rem; }
`;
const Meta = styled.div`font-size:0.75rem;color:#64748B;margin-bottom:20px;`;
const Intro = styled.p`
  font-size:0.875rem;line-height:1.7;color:#475569;
  background:#F8FAFC;padding:16px 20px;border-radius:10px;border-left:3px solid #14B8A6;
  margin:0 0 32px;
`;
const Section = styled.section`margin-bottom:28px;`;
const SectionTitle = styled.h2`
  margin:0 0 10px;font-size:1rem;font-weight:700;color:#0F172A;
`;
const SectionIntro = styled.p`
  font-size:0.875rem;line-height:1.7;color:#475569;margin:0 0 10px;
`;
const SectionP = styled.p`
  font-size:0.875rem;line-height:1.7;color:#334155;margin:0 0 8px;
`;
const List = styled.ul`
  margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;
`;
const ListItem = styled.li`
  font-size:0.875rem;line-height:1.7;color:#334155;padding-left:16px;position:relative;
  &::before{content:'·';position:absolute;left:4px;color:#94A3B8;font-weight:700;}
`;
const ContactBox = styled.div`
  margin-top:12px;padding:14px 16px;background:#F0FDFA;border:1px solid #99F6E4;border-radius:10px;
  display:flex;flex-direction:column;gap:6px;
`;
const ContactRow = styled.div`display:flex;gap:12px;font-size:0.8125rem;`;
const ContactKey = styled.div`flex:0 0 120px;color:#64748B;font-weight:600;`;
const ContactVal = styled.div`color:#0F172A;
  a{color:#0F766E;text-decoration:none;&:hover{text-decoration:underline;}}
`;
const Footer = styled.footer`
  margin-top:40px;padding-top:20px;border-top:1px solid #F1F5F9;
  display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;
  font-size:0.75rem;
  a{color:#64748B;text-decoration:none;&:hover{color:#0F172A;}}
`;
const FooterButton = styled.button`
  padding:0;border:none;background:none;cursor:pointer;font:inherit;color:inherit;text-decoration:underline;
`;
const FooterLinks = styled.div`display:inline-flex;gap:8px;align-items:center;
  span{color:#CBD5E1;}
`;
