// 소개자료 내려받기 — 공개 페이지 /brochure/ (2026-12-24 · docs/BROCHURE_DESIGN.md).
//
// Irene: "플랜큐 소개자료 다운로드 기능도 넣어줘. 여기 저기서 다운받아서 참고하고 공유하고 …"
// ★ 파일은 서버가 미리 만들어 둔 것(문구·요금·화면 그림이 바뀌면 다시 만든다). 이 화면은 메타만 묻고 링크를 건다.
// ★ 가입·이메일을 묻지 않는다. 내려받기는 <a href download> — blob 으로 받지 않는다(폰·인앱 브라우저에서 죽는다).
// ★ 껍데기는 시작 가이드·기능 페이지와 공용(components/Landing/landingSections).
import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import LandingLayout from '../../components/Landing/LandingLayout';
import {
  Container, SubHero, Eyebrow, Title, Sub, Group, GroupTitle, SmallCard, SmallName, SmallLead,
  CtaBand, CtaTitle, CtaSub, CtaBtn,
} from '../../components/Landing/landingSections';
import { useAuth } from '../../contexts/AuthContext';
import { formatPublicDate } from '../../utils/dateFormat';
import { copyRichContent } from '../../utils/copyRich';

type Lang = 'ko' | 'en';
interface FileInfo { available: boolean; updated_at?: string; pages?: number; bytes?: number; version?: string }
const LANGS: Lang[] = ['ko', 'en'];
const PAGES = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12'] as const;
const USES = ['owner', 'team', 'fresh'] as const;

const BrochurePage: React.FC = () => {
  const { t, i18n } = useTranslation('landing');
  const { user } = useAuth();
  const S = (k: string, o?: Record<string, unknown>) => t(`brochurePage.${k}`, o) as string;
  const screenLang: Lang = (i18n.language || '').startsWith('en') ? 'en' : 'ko';
  const [picked, setPicked] = useState<Lang | null>(null);
  const lang = picked ?? screenLang;
  const [files, setFiles] = useState<Record<Lang, FileInfo> | null>(null);
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<'idle' | 'ok' | 'fail'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/platform/brochure')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => { if (alive) setFiles(j.data); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; if (timer.current) window.clearTimeout(timer.current); };
  }, []);

  const f = files?.[lang];
  const ready = !!f?.available;
  const href = `/api/platform/brochure/${lang}?v=${f?.version ?? ''}`;
  const date = formatPublicDate(f?.updated_at);
  const pageUrl = `${window.location.origin}${window.location.pathname}`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const onCopy = async () => {
    const ok = await copyRichContent({ text: pageUrl });
    setCopy(ok ? 'ok' : 'fail');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopy('idle'), ok ? 2000 : 6000);
  };
  const onShare = async () => {
    try { await navigator.share({ title: S('title'), url: pageUrl }); } catch { /* 사용자가 공유 창을 닫음 */ }
  };

  return (
    <LandingLayout transparentTop={false}>
      <SubHero>
        <HeroGrid>
          <HeroText>
            <Eyebrow>{S('eyebrow')}</Eyebrow>
            <Title>{S('title')}</Title>
            <Sub style={{ margin: 0 }}>{S('sub')}</Sub>
            <LangRow role="group" aria-label={S('langLabel')}>
              <LangLabel>{S('langLabel')}</LangLabel>
              {LANGS.map((l) => (
                <LangChip key={l} type="button" $on={lang === l} aria-pressed={lang === l} onClick={() => setPicked(l)} data-testid={`brochure-lang-${l}`}>{S(`lang.${l}`)}</LangChip>
              ))}
            </LangRow>
            <Btns>
              {ready ? (
                <>
                  <Primary href={href} download data-testid="brochure-download"><DownIcon />{S('download')}</Primary>
                  <Ghost href={`${href}&view=1`} target="_blank" rel="noopener" data-testid="brochure-open">{S('open')}</Ghost>
                </>
              ) : (
                <Primary as="span" aria-disabled="true" $off data-testid="brochure-download-off"><DownIcon />{S('download')}</Primary>
              )}
            </Btns>
            <Info data-testid="brochure-info" aria-live="polite">
              {ready ? S('info', { pages: f?.pages, size: `${((f?.bytes ?? 0) / 1024 / 1024).toFixed(1)}MB`, date }) : (files || failed) ? S('preparing') : '\u00A0'}
            </Info>
            <ShareRow>
              <TextBtn type="button" onClick={onCopy} data-testid="brochure-copy">{copy === 'ok' ? S('copied') : S('copy')}</TextBtn>
              {canShare && <TextBtn type="button" onClick={onShare} data-testid="brochure-share">{S('share')}</TextBtn>}
              {copy === 'fail' && <CopyFail role="alert">{S('copyFailed')}</CopyFail>}
            </ShareRow>
          </HeroText>
          {/* 표지 모양 — 파일 첫 쪽과 같은 문구·색(그림을 따로 만들지 않아 문구가 바뀌면 같이 바뀐다) */}
          <Cover aria-hidden="true">
            <CoverLogo src="/planQ_white_new.svg" alt="" />
            <CoverTag>{t('brochure.pages.p1.tag')}</CoverTag>
            <CoverTitle>{t('brochure.pages.p1.title')}</CoverTitle>
            <CoverLead>{t('brochure.pages.p1.lead')}</CoverLead>
          </Cover>
        </HeroGrid>
      </SubHero>

      <Group $bg="bg">
        <Container>
          <GroupTitle>{S('insideTitle')}</GroupTitle>
          <TocList data-testid="brochure-toc">
            {PAGES.map((p, i) => (
              <TocItem key={p}><TocNo>{i + 1}</TocNo><span>{t(`brochure.pages.${p}.title`)}</span></TocItem>
            ))}
          </TocList>
        </Container>
      </Group>

      <Group>
        <Container>
          <GroupTitle>{S('useTitle')}</GroupTitle>
          <Grid3>
            {USES.map((k) => (
              <SmallCard key={k}>
                <SmallName>{S(`use.${k}.name`)}</SmallName>
                <SmallLead>{S(`use.${k}.body`)}</SmallLead>
              </SmallCard>
            ))}
          </Grid3>
        </Container>
      </Group>

      <CtaBand>
        <Container>
          <CtaTitle>{t('finalCta.head')}</CtaTitle>
          <CtaSub>{t('finalCta.sub')}</CtaSub>
          <CtaBtn to={user ? '/dashboard' : '/register'}>{user ? t('nav.toApp') : t('finalCta.primary')}</CtaBtn>
        </Container>
      </CtaBand>
    </LandingLayout>
  );
};

export default BrochurePage;

const DownIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></svg>
);

// ─── styled (이 페이지에만 있는 것) ───
const HeroGrid = styled.div`
  max-width: 1080px; margin: 0 auto; padding: 0 24px; text-align: left;
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 440px); gap: 56px; align-items: center;
  @media (max-width: 900px) { grid-template-columns: minmax(0, 1fr); gap: 40px; }
  @media (max-width: 640px) { padding: 0 16px; }
`;
const HeroText = styled.div`min-width: 0;`;
const LangRow = styled.div`margin-top: 28px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;`;
const LangLabel = styled.span`font-size: 0.8125rem; color: #64748B; margin-right: 4px;`;
const LangChip = styled.button<{ $on: boolean }>`
  height: 36px; padding: 0 14px; border-radius: 999px; font-family: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')}; background: ${(p) => (p.$on ? '#F0FDFA' : '#FFFFFF')}; color: ${(p) => (p.$on ? '#0F766E' : '#64748B')};
  @media (max-width: 640px) { height: 44px; }
`;
const Btns = styled.div`margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap;`;
const Primary = styled.a<{ $off?: boolean }>`
  height: 48px; padding: 0 26px; display: inline-flex; align-items: center; gap: 8px; border-radius: 999px;
  background: ${(p) => (p.$off ? '#CBD5E1' : '#14B8A6')}; color: #FFFFFF; font-weight: 600; font-size: 1rem; text-decoration: none;
  cursor: ${(p) => (p.$off ? 'not-allowed' : 'pointer')};
  &:hover { background: ${(p) => (p.$off ? '#CBD5E1' : '#0D9488')}; }
  @media (max-width: 640px) { flex: 1 1 100%; justify-content: center; }
`;
const Ghost = styled.a`
  height: 48px; padding: 0 24px; display: inline-flex; align-items: center; border-radius: 999px;
  background: #FFFFFF; color: #0D9488; border: 1px solid #99F6E4; font-weight: 600; font-size: 0.9375rem; text-decoration: none;
  &:hover { background: #F0FDFA; }
  @media (max-width: 640px) { flex: 1 1 100%; justify-content: center; }
`;
const Info = styled.div`margin-top: 14px; font-size: 0.875rem; color: #64748B; line-height: 1.6;`;
const ShareRow = styled.div`margin-top: 6px; display: flex; align-items: center; gap: 16px; flex-wrap: wrap;`;
const TextBtn = styled.button`
  min-height: 44px; padding: 0; border: 0; background: none; color: #0D9488; font-family: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer;
  &:hover { text-decoration: underline; }
`;
const CopyFail = styled.span`font-size: 0.8125rem; color: #B91C1C;`;
const Cover = styled.div`
  aspect-ratio: 297 / 210; border-radius: 12px; padding: 28px 30px; display: flex; flex-direction: column; min-width: 0;
  background: linear-gradient(135deg, #134E4A 0%, #115E59 45%, #0D9488 100%); color: #FFFFFF;
  box-shadow: 0 20px 48px rgba(15, 23, 42, 0.22), 10px 10px 0 -2px #CCFBF1;
  @media (max-width: 900px) { max-width: 440px; width: 100%; }
  @media (max-width: 640px) { padding: 20px 22px; max-width: calc(100% - 10px); }
`;
const CoverLogo = styled.img`height: 30px; align-self: flex-start; margin-left: -4px;`;
const CoverTag = styled.div`margin-top: auto; font-size: 0.75rem; font-weight: 600; color: #99F6E4;`;
const CoverTitle = styled.div`margin-top: 8px; font-size: 1.75rem; font-weight: 700; line-height: 1.25; word-break: keep-all; @media (max-width: 640px) { font-size: 1.375rem; }`;
const CoverLead = styled.div`margin-top: 10px; font-size: 0.8125rem; line-height: 1.6; color: #CCFBF1; word-break: keep-all;`;
const TocList = styled.ol`
  list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 32px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); }
`;
const TocItem = styled.li`
  display: flex; gap: 14px; align-items: baseline; padding: 14px 0; border-bottom: 1px solid #E2E8F0;
  font-size: 0.9375rem; color: #0F172A; line-height: 1.6; word-break: keep-all;
`;
const TocNo = styled.span`flex: none; width: 24px; font-family: 'Outfit', sans-serif; font-size: 0.8125rem; font-weight: 600; color: #0D9488;`;
const Grid3 = styled.div`
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 768px) { grid-template-columns: minmax(0, 1fr); }
`;
