// 랜딩 공개 페이지의 제목·설명·대표 주소를 화면 이동에 맞춰 바꾼다 (2026-09-21).
//   정본은 public/seo-pages.json — 운영의 검색용 HTML(dev-backend/services/seoArtifacts.js)도 같은 파일로 만든다.
//   첫 로드는 그 HTML 이 이미 맞는 머리를 갖고 오고, 이 훅은 **사이트 안에서 옮겨 다닐 때**를 맞춘다
//   (안 그러면 /features 로 이동해도 제목이 홈 것으로 남는다 — Google 은 자바스크립트 실행 후의 값도 본다).
//   ★ 워크스페이스(그룹웨어) 화면은 대상이 아니다 — LandingLayout 안에서만 부른다.
//   목록에 없는 주소(인사이트 글 등)는 손대지 않는다 — 그 화면이 스스로 정한다(BlogPostPage).
import { useEffect } from 'react';

interface SeoPage { path: string; title: { ko: string; en: string }; description: { ko: string; en: string }; noindex?: boolean }
interface SeoConfig { origin: string; pages: SeoPage[] }

let cache: Promise<SeoConfig | null> | null = null;
const load = () => {
  if (!cache) cache = fetch('/seo-pages.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return cache;
};
const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);

function setMeta(sel: string, attr: 'name' | 'property', key: string, value: string) {
  let el = document.head.querySelector(sel) as HTMLMetaElement | null;
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.content = value;
}

/** 영어 공개 페이지 접두어 — /en + 한국어 경로(라우트는 App.tsx 의 /en/* 가 같은 화면을 en 으로 연다) */
const EN_PREFIX = '/en';

export function useSeoHead(pathname: string) {
  useEffect(() => {
    let alive = true;
    load().then((cfg) => {
      if (!alive || !cfg) return;
      // 영어 공개 페이지 /en/… 는 같은 항목의 영어판이다(2026-10-04) — 접두어를 벗겨 찾고, 대표 주소도 /en 쪽으로
      const isEn = /^\/en(\/|$)/.test(pathname);
      const base = isEn ? (pathname.replace(/^\/en/, '') || '/') : pathname;
      const page = cfg.pages.find((p) => norm(p.path) === norm(base));
      if (!page) return;
      const l = isEn ? 'en' : 'ko';   // 제목·설명의 언어는 주소가 정한다(화면 언어가 아니다 · 2026-12-28)
      const url = cfg.origin + (isEn ? EN_PREFIX + page.path : page.path);
      document.title = page.title[l];
      setMeta('meta[name="description"]', 'name', 'description', page.description[l]);
      setMeta('meta[property="og:title"]', 'property', 'og:title', page.title[l]);
      setMeta('meta[property="og:description"]', 'property', 'og:description', page.description[l]);
      setMeta('meta[property="og:url"]', 'property', 'og:url', url);
      let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link); }
      link.href = url;
      // 검색 노출을 끈 페이지(광고 전용 랜딩) — robots noindex. 다른 페이지로 옮기면 걷는다(이 훅이 단 것만).
      const robots = document.head.querySelector('meta[name="robots"][data-pq-seo]') as HTMLMetaElement | null;
      if (page.noindex) {
        if (robots) robots.content = 'noindex, follow';
        else {
          const m = document.createElement('meta');
          m.name = 'robots'; m.content = 'noindex, follow'; m.setAttribute('data-pq-seo', '1');
          document.head.appendChild(m);
        }
      } else if (robots) robots.remove();
    });
    return () => { alive = false; };
  }, [pathname]);
}
