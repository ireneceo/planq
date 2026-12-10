// 명함 링크 중 SNS 주소를 알아보고 아이콘으로 그린다 — 명함 앞면(CardFace) 의 «전화·문자·메일·웹» 줄 아래 한 줄.
//   (Irene 2026-12-10: «명함에 이 아이콘들 링크들 아래에 SNS 아이콘들도 나와서 링크 걸리면 좋겠어»)
//   ★ 판정은 주소의 호스트만 본다 — 명함 주인이 따로 고를 칸이 없다(옛 명함 링크도 그대로 아이콘이 된다).
//   ★ SNS 로 못 알아본 주소는 종전대로 글자 칩(라벨 · 호스트)으로 남는다.
//   ★ 브랜드 링크는 «어느 브랜드의 것인지» 가 글자로 보여야 해서 칩 그대로 둔다 — 여기는 개인 링크만.
import React from 'react';
import type { CardLink } from '../../services/nameCards';

export type SocialKind = 'instagram' | 'facebook' | 'x' | 'youtube' | 'linkedin' | 'threads' | 'tiktok' | 'kakao' | 'blog' | 'github' | 'whatsapp';

// 호스트(www. 뺀 것) → 종류. 하위 도메인은 끝이 맞으면 같다(m.youtube.com · kr.linkedin.com).
const HOSTS: Array<[string, SocialKind]> = [
  ['instagram.com', 'instagram'], ['instagr.am', 'instagram'],
  ['facebook.com', 'facebook'], ['fb.com', 'facebook'], ['fb.me', 'facebook'],
  ['x.com', 'x'], ['twitter.com', 'x'],
  ['youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ['linkedin.com', 'linkedin'], ['lnkd.in', 'linkedin'],
  ['threads.net', 'threads'], ['threads.com', 'threads'],
  ['tiktok.com', 'tiktok'],
  ['pf.kakao.com', 'kakao'], ['open.kakao.com', 'kakao'], ['qr.kakao.com', 'kakao'],
  ['blog.naver.com', 'blog'], ['m.blog.naver.com', 'blog'], ['brunch.co.kr', 'blog'], ['tistory.com', 'blog'], ['medium.com', 'blog'],
  ['github.com', 'github'],
  ['wa.me', 'whatsapp'], ['whatsapp.com', 'whatsapp'],
];

export function socialKindOf(url: string): SocialKind | null {
  let host: string;
  try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
  for (const [h, k] of HOSTS) {
    if (host === h || host.endsWith(`.${h}`)) return k;
  }
  return null;
}

export const SOCIAL_NAME: Record<SocialKind, string> = {
  instagram: 'Instagram', facebook: 'Facebook', x: 'X', youtube: 'YouTube', linkedin: 'LinkedIn',
  threads: 'Threads', tiktok: 'TikTok', kakao: 'KakaoTalk', blog: 'Blog', github: 'GitHub', whatsapp: 'WhatsApp',
};

// 알아보기 쉽게 각 서비스의 대표 색(선 아이콘 색). 카카오는 노란 바탕 위 진한 갈색.
export const SOCIAL_COLOR: Record<SocialKind, { fg: string; bg?: string }> = {
  instagram: { fg: '#E1306C' }, facebook: { fg: '#1877F2' }, x: { fg: '#0F172A' }, youtube: { fg: '#FF0000' },
  linkedin: { fg: '#0A66C2' }, threads: { fg: '#0F172A' }, tiktok: { fg: '#0F172A' },
  kakao: { fg: '#3C1E1E', bg: '#FEE500' }, blog: { fg: '#03C75A' }, github: { fg: '#0F172A' }, whatsapp: { fg: '#25D366' },
};

/** 개인 링크를 SNS(아이콘) / 나머지(칩) 로 나눈다 — 순서는 명함 주인이 넣은 순서 그대로 */
export function splitSocialLinks(links: CardLink[]): { social: Array<CardLink & { kind: SocialKind }>; rest: CardLink[] } {
  const social: Array<CardLink & { kind: SocialKind }> = [];
  const rest: CardLink[] = [];
  for (const l of links) {
    const kind = socialKindOf(l.url);
    if (kind) social.push({ ...l, kind }); else rest.push(l);
  }
  return { social, rest };
}

const S = (p: { children: React.ReactNode; size?: number }) => (
  <svg width={p.size || 20} height={p.size || 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{p.children}</svg>
);

export const SocialIcon: React.FC<{ kind: SocialKind; size?: number }> = ({ kind, size }) => {
  const S2 = (p: { children: React.ReactNode }) => <S size={size}>{p.children}</S>;
  switch (kind) {
    case 'instagram': return <S2><rect x="2" y="2" width="20" height="20" rx="5" ry="5" /><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" /><line x1="17.5" y1="6.5" x2="17.51" y2="6.5" /></S2>;
    case 'facebook': return <S2><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" /></S2>;
    case 'x': return <S2><path d="M4 4l11.733 16h4.267l-11.733 -16z" /><path d="M4 20l6.768 -6.768m2.46 -2.46l6.772 -6.772" /></S2>;
    case 'youtube': return <S2><path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" /><polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" /></S2>;
    case 'linkedin': return <S2><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" /><rect x="2" y="9" width="4" height="12" /><circle cx="4" cy="4" r="2" /></S2>;
    case 'threads': return <S2><path d="M19 7.5c-1.333 -3 -3.667 -4.5 -7 -4.5c-5 0 -8 2.5 -8 9s3.5 9 8 9s7 -3 7 -5s-1 -5 -7 -5c-2.5 0 -3 1.25 -3 2.5c0 1.5 1 2.5 2.5 2.5c2.5 0 3.5 -1.5 3.5 -5s-2 -4 -3 -4s-1.833 .333 -2.5 1" /></S2>;
    case 'tiktok': return <S2><path d="M21 7.917v4.034a9.948 9.948 0 0 1 -5 -1.951v4.5a6.5 6.5 0 1 1 -8 -6.326v4.326a2.5 2.5 0 1 0 4 2v-11.5h4.083a6.005 6.005 0 0 0 4.917 4.917z" /></S2>;
    case 'kakao': return <S2><path d="M12 4c-4.97 0-9 3.13-9 7 0 2.4 1.56 4.52 3.93 5.78L6 20.5l4.04-2.66c.64.1 1.29.16 1.96.16 4.97 0 9-3.13 9-7s-4.03-7-9-7z" /></S2>;
    case 'blog': return <S2><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></S2>;
    case 'github': return <S2><path d="M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5" /></S2>;
    case 'whatsapp': return <S2><path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" /><path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" /></S2>;
    default: return null;
  }
};
