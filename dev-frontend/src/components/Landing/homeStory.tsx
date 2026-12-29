// 홈 «내 얘기» 세 구역 — 겪는 말 6장 · 시작 절차 3단계 · 자주 묻는 것 5개 (2026-12-29 · 설계 docs/HOME_STORY_DESIGN.md).
//   ★ 고른 말은 저장·전송하지 않는다(이 화면에서 세기만). 상담 신청 칸도 여기 두지 않는다 — /start-call 한 곳(D144).
//   ★ 없는 후기·팀 수·손실 금액을 넣지 않는다. 카드의 a 는 제품이 지금 실제로 하는 것만.
import { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { START_CALL_URL } from '../../config/startCall';
import { PublicLink as Link } from './PublicLink';
import ScrollFillText from './ScrollFillText';
import { FaqList, FaqItem, FaqQ, FaqA } from './landingSections';
import { Reveal } from './Reveal';
import { Section, Container, SectionTag, SectionTitle, SectionDesc, ValueCards, ValueCard, ValueNum, ValueH3, ValueP, FillCta } from './homeParts';

interface Qa { q: string; a: string }
interface Step { name: string; body: string }

const useList = <T,>(key: string): T[] => {
  const { t } = useTranslation('landing');
  const v = t(key, { returnObjects: true }) as unknown;
  return Array.isArray(v) ? (v as T[]) : [];
};

export function HomeScenes() {
  const { t } = useTranslation('landing');
  const items = useList<Qa>('homeScenes.items');
  const [picked, setPicked] = useState<number[]>([]);
  const title = [t('homeScenes.title1'), t('homeScenes.title2')];
  const n = picked.length;
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  return (
    <Part $bg="white" data-testid="home-scenes">
      <Container>
        <Reveal as="div"><SectionTag>{t('homeScenes.tag')}</SectionTag></Reveal>
        <SectionTitle aria-label={title.join(' ')} data-testid="home-problem-title"><ScrollFillText lines={title} /></SectionTitle>
        <Reveal as="p"><SectionDesc as="span">{t('homeScenes.desc')}</SectionDesc></Reveal>
        <Reveal>
          <SceneGrid>
            {items.map((it, i) => {
              const on = picked.includes(i);
              return (
                <Scene key={it.q} type="button" aria-pressed={on} $on={on} onClick={() => toggle(i)} data-testid={`home-scene-${i}`}>
                  <SceneTop>
                    <SceneQ>“{it.q}”</SceneQ>
                    <Tick $on={on} aria-hidden>
                      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                    </Tick>
                  </SceneTop>
                  <SceneA><SceneAfter>{t('homeScenes.afterLabel')}</SceneAfter> {it.a}</SceneA>
                </Scene>
              );
            })}
          </SceneGrid>
        </Reveal>
        <Result aria-live="polite" $on={n > 0} data-testid="home-scenes-result">
          {n === 0 ? t('homeScenes.result0') : t(n < 3 ? 'homeScenes.resultFew' : 'homeScenes.resultMany', { n })}
        </Result>
        <Reveal>
          <Promise_>{t('homeScenes.promise')}</Promise_>
          <CtaBox>
            <FillCta to={START_CALL_URL} data-testid="home-scenes-call">{t('homeScenes.cta')}</FillCta>
            <CtaSmall>{t('homeScenes.ctaSub')}</CtaSmall>
          </CtaBox>
        </Reveal>
      </Container>
    </Part>
  );
}

export function HomeSteps() {
  const { t } = useTranslation('landing');
  const steps = useList<Step>('homeSteps.steps');
  return (
    <Part $bg="white" data-testid="home-steps">
      <Container>
        <Reveal as="div"><SectionTag>{t('homeSteps.tag')}</SectionTag></Reveal>
        <Reveal as="h2"><SectionTitle as="span">{t('homeSteps.title1')}<br />{t('homeSteps.title2')}</SectionTitle></Reveal>
        <Reveal>
          <StepCards>
            {steps.map((s, i) => (
              <StepCard key={s.name}>
                <ValueNum>{String(i + 1).padStart(2, '0')}</ValueNum>
                <ValueH3>{s.name}</ValueH3>
                <ValueP>{s.body}</ValueP>
              </StepCard>
            ))}
          </StepCards>
          <CtaBox>
            <FillCta to={START_CALL_URL} data-testid="home-steps-call">{t('homeSteps.cta')}</FillCta>
            <TextLink to="/register">{t('homeSteps.alt')}</TextLink>
          </CtaBox>
        </Reveal>
      </Container>
    </Part>
  );
}

export function HomeFaq() {
  const { t } = useTranslation('landing');
  const items = useList<Qa>('homeFaq.items');
  return (
    <Part $bg="bg" data-testid="home-faq">
      <Container>
        <Reveal as="div"><SectionTag>{t('homeFaq.tag')}</SectionTag></Reveal>
        <Reveal as="h2"><SectionTitle as="span">{t('homeFaq.title')}</SectionTitle></Reveal>
        <Reveal>
          <FaqBox>
            {items.map((f) => (
              <Fold key={f.q} as="details">
                <summary><FaqQ>{f.q}</FaqQ></summary>
                <FaqA>{f.a}</FaqA>
              </Fold>
            ))}
          </FaqBox>
          <Links>
            <TextLink to="/pricing">{t('adLanding.pricing')}</TextLink>
            <TextLink to="/start">{t('hero.startGuide')}</TextLink>
          </Links>
        </Reveal>
      </Container>
    </Part>
  );
}

// ─── styled ───
// 폰은 새 구역 셋만 위아래를 조금 줄인다 — 홈 전체 길이를 예전만큼으로(docs/HOME_STORY_DESIGN.md)
const Part = styled(Section)`@media (max-width: 640px) { padding: 60px 20px; }`;
const SceneGrid = styled.div`
  margin-top: 48px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px;
  @media (max-width: 1024px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (max-width: 640px) { margin-top: 28px; grid-template-columns: minmax(0, 1fr); gap: 10px; }
`;
const Scene = styled.button<{ $on: boolean }>`
  display: flex; flex-direction: column; align-items: stretch; min-width: 0; padding: 24px; text-align: left;
  font-family: inherit; cursor: pointer; border-radius: 16px;
  background: ${(p) => (p.$on ? '#F0FDFA' : '#FAFBFC')}; border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#E2E8F0')};
  transition: background 0.2s, border-color 0.2s;
  &:hover { border-color: #14B8A6; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  @media (max-width: 640px) { padding: 12px 16px; }
`;
const SceneTop = styled.span`display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;`;
const SceneQ = styled.span`font-size: 1rem; font-weight: 600; line-height: 1.5; color: #0F172A; word-break: keep-all;`;
const Tick = styled.span<{ $on: boolean }>`
  flex: 0 0 auto; align-self: flex-start; padding: 3px; margin-top: 2px; border-radius: 999px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid ${(p) => (p.$on ? '#14B8A6' : '#CBD5E1')}; background: ${(p) => (p.$on ? '#14B8A6' : '#FFFFFF')}; color: ${(p) => (p.$on ? '#FFFFFF' : 'transparent')};
`;
const SceneAfter = styled.span`display: block; font-size: 0.75rem; font-weight: 600; color: #0D9488; @media (max-width: 640px) { display: inline; }`;
const SceneA = styled.span`margin-top: 8px; font-size: 0.875rem; line-height: 1.6; color: #64748B; word-break: keep-all;`;
const Result = styled.p<{ $on: boolean }>`
  margin: 20px 0 0; text-align: center; font-size: 0.9375rem; line-height: 1.6; word-break: keep-all;
  color: ${(p) => (p.$on ? '#0F766E' : '#64748B')}; font-weight: ${(p) => (p.$on ? 600 : 400)};
`;
const Promise_ = styled.p`
  margin: 40px 0 0; text-align: center; font-size: 1.125rem; font-weight: 600; line-height: 1.6; color: #0F172A; word-break: keep-all; text-wrap: balance;
  @media (max-width: 640px) { margin-top: 24px; }
`;
const CtaBox = styled.div`
  margin-top: 28px; display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center;
  & > a { max-width: 100%; box-sizing: border-box; word-break: keep-all; }
  @media (max-width: 640px) { & > a:first-child { padding: 16px 24px; width: min(100%, 320px); } }
`;
const CtaSmall = styled.span`font-size: 0.8125rem; color: #64748B;`;
const TextLink = styled(Link)`font-size: 0.9375rem; font-weight: 600; color: #0D9488; text-decoration: none; &:hover { text-decoration: underline; }`;
const StepCards = styled(ValueCards)`@media (max-width: 768px) { margin-top: 24px; gap: 10px; }`;
const StepCard = styled(ValueCard)`
  background: #FAFBFC;
  @media (max-width: 768px) {
    display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 12px; align-items: baseline; padding: 16px 18px;
    ${ValueNum} { font-size: 1.375rem; font-weight: 400; color: #0D9488; margin: 0; }
    ${ValueH3} { font-size: 1.0625rem; margin: 0; }
    ${ValueP} { grid-column: 2; font-size: 0.875rem; margin: 0; }
  }
`;
const FaqBox = styled(FaqList)`margin-top: 20px; max-width: 760px;`;
const Fold = styled(FaqItem)`
  padding: 0 20px; background: #FFFFFF;
  summary {
    padding: 14px 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; list-style: none;
    ${FaqQ} { margin: 0; word-break: keep-all; }
    &::-webkit-details-marker { display: none; }
    &::after { content: '+'; font-size: 1.25rem; font-weight: 300; color: #0D9488; }
    &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; border-radius: 8px; }
  }
  &[open] summary::after { content: '−'; }
  ${FaqA} { padding-bottom: 18px; word-break: keep-all; }
`;
const Links = styled.div`margin-top: 24px; display: flex; flex-wrap: wrap; gap: 10px 24px;`;
