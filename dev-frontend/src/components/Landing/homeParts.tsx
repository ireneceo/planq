// 홈 구역 공용 껍데기 — HomePage 와 homeStory(장면·시작 절차·자주 묻는 것)가 같이 쓴다. 값은 HomePage 에서 옮기면서 바꾸지 않았다 (2026-12-29).
import styled, { css } from 'styled-components';
import { PublicLink as Link } from './PublicLink';
import { darkRevealCss } from './homeMotion';

export const revealBase = css`
  /* base reveal — useReveal 의 .in 클래스 적용 시 보이게 */
  .reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.7s ease-out, transform 0.7s ease-out; }
  .reveal.in { opacity: 1; transform: none; }
`;

export const Section = styled.section<{ $bg: 'white' | 'bg' | 'dark' | 'engine'; $reveal?: boolean }>`
  ${revealBase}
  ${p => p.$reveal && darkRevealCss}
  padding: 120px 24px;
  position: relative;
  ${p => p.$bg === 'white' && css`background: #FFFFFF;`}
  ${p => p.$bg === 'bg' && css`background: #FAFBFC;`}
  ${p => p.$bg === 'dark' && css`background: #0F172A; color: #FFFFFF;`}
  ${p => p.$bg === 'engine' && css`
    background: linear-gradient(160deg, #134E4A 0%, #115E59 100%);
    color: #FFFFFF;
    overflow: hidden;
  `}
  @media (max-width: 768px) { padding: 80px 20px; }
`;
export const Container = styled.div`max-width: 1080px; margin: 0 auto;`;
export const SectionTag = styled.div<{ $light?: boolean; $teal?: boolean }>`
  font-family: 'Outfit', sans-serif;
  font-size: 0.8125rem; font-weight: 500;
  color: ${p => p.$teal ? '#5EEAD4' : p.$light ? '#5EEAD4' : '#0D9488'};
  letter-spacing: 3px; text-transform: uppercase;
  margin-bottom: 16px;
`;
export const SectionTitle = styled.h2<{ $light?: boolean }>`
  font-size: 2.25rem; font-weight: 700; line-height: 1.35;
  margin-bottom: 20px;
  word-break: keep-all;
  color: ${p => p.$light ? '#FFFFFF' : '#0F172A'};
  @media (max-width: 768px) { font-size: 1.75rem; }
`;
export const SectionDesc = styled.p<{ $light?: boolean; $teal?: boolean }>`
  font-size: 1.0625rem; font-weight: 300;
  color: ${p => p.$teal ? '#99F6E4' : p.$light ? '#94A3B8' : '#64748B'};
  line-height: 1.8; max-width: 640px; word-break: keep-all;
`;

export const ValueCards = styled.div<{ $narrow?: boolean }>`
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px;
  margin-top: ${(p) => (p.$narrow ? '0' : '56px')};
  @media (max-width: 768px) { grid-template-columns: 1fr; }
`;
export const ValueCard = styled.div`
  background: #FFFFFF; border-radius: 16px;
  padding: 40px 32px;
  border: 1px solid rgba(0,0,0,0.04);
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  transition: opacity 0.7s ease-out, transform 0.7s ease-out, box-shadow 0.3s;
  &:hover { transform: translateY(-4px); box-shadow: 0 12px 40px rgba(0,0,0,0.08); }
`;
export const ValueNum = styled.div`
  font-family: 'Outfit', sans-serif;
  font-size: 3rem; font-weight: 200; color: #5EEAD4;
  margin-bottom: 20px;
`;
export const ValueH3 = styled.h3`font-size: 1.25rem; font-weight: 600; line-height: 1.4; margin-bottom: 16px; word-break: keep-all;`;
export const ValueP = styled.p`font-size: 0.9375rem; color: #64748B; line-height: 1.7; font-weight: 300; word-break: keep-all;`;

// 채운 단추(가입·상담) · 어두운 바탕의 테두리 단추
export const FillCta = styled(Link)`
  display: inline-block; padding: 16px 48px;
  border-radius: 999px;
  background: #14B8A6; color: #FFFFFF;
  font-size: 1rem; font-weight: 500;
  text-decoration: none;
  transition: all 0.3s;
  box-shadow: 0 0 40px rgba(20,184,166,0.3);
  &:hover { background: #0D9488; transform: translateY(-2px); box-shadow: 0 0 60px rgba(20,184,166,0.4); }
`;

export const CtaSecondary = styled(Link)`
  padding: 16px 48px; border-radius: 999px;
  background: transparent; color: #94A3B8;
  font-size: 1rem; font-weight: 400;
  text-decoration: none;
  border: 1px solid rgba(255,255,255,0.15);
  transition: all 0.3s;
  &:hover { border-color: rgba(255,255,255,0.3); color: #FFFFFF; }
`;
