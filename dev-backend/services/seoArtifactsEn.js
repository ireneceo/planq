// 영어 인사이트·도움말 글의 검색용 HTML (/en/insights/<slug>/ · /en/guide/a/<slug>/) — 2026-12-08.
//
// 배경: Irene «권고대로» — 해외는 영어권 먼저(docs/FOREIGN_USER_AUDIT_2026-12-08.md «영어 홍보 점검» 3번).
//   글은 이미 title_en·summary_en·body_en 이 다 있는데, 영어 주소가 없어 /en/insights 가 한국어 홈으로 떨어졌다.
//   한국어 글(seoArtifacts ②·③)과 같은 모양으로, 영어 본문이 있는 글만 만든다. 서로 hreflang 짝.
// 대표 주소 규칙은 한국어와 같다 — 인사이트에도 있는 도움말 글은 /en/insights/<slug>/ 가 대표.
// OG 이미지는 쓰지 않는다(인사이트 카드 이미지는 한국어 제목을 그린 것) → 템플릿 기본 이미지.
const path = require('path');

const hasEnArticle = (a, blocksToParagraphs) => !!(a && a.title_en && a.body_en && blocksToParagraphs(a.body_en, 'en').length);

function buildEnglishArticles({ origin, enOgImage, template, renderPage, breadcrumb, faqLd, articleStructure, blocksToParagraphs,
  isoDate, blog, wiki, blogSlugSet, navEn, ent, org, MV, videoById, relatedArticle, relatedGuide }) {
  const out = []; const urls = [];
  const enc = encodeURIComponent;
  const enBlog = blog.filter((a) => hasEnArticle(a, blocksToParagraphs));
  const enBlogSlugs = new Set(enBlog.map((a) => a.slug));

  for (const a of enBlog) {
    const loc = `${origin}/en/insights/${enc(a.slug)}/`;
    const desc = a.summary_en || blocksToParagraphs(a.body_en, 'en', 160)[0] || '';
    const st = articleStructure(a.body_en, 'en');
    urls.push({ loc, lastmod: isoDate(a.updatedAt || a.blog_published_at), changefreq: 'monthly', priority: '0.6' });
    out.push({
      rel: path.join('en', 'insights', a.slug, 'index.html'),
      html: renderPage(template, {
        lang: 'en', title: `${a.title_en} | PlanQ`, description: desc, url: loc, canonical: loc, ogType: 'article', related: relatedArticle(a), image: enOgImage || null,
        h1: a.title_en, paragraphs: [a.summary_en, ...blocksToParagraphs(a.body_en, 'en')].filter(Boolean), nav: navEn,
        blocks: [...(a.summary_en ? [{ tag: 'p', text: a.summary_en }] : []), ...st.blocks],
        alternates: { ko: `${origin}/insights/${enc(a.slug)}/`, en: loc },
        jsonld: { '@context': 'https://schema.org', '@graph': [
          ent.orgEn || ent.org,
          ...(st.faq.length ? [faqLd(st.faq)] : []),
          { '@type': 'Article', headline: a.title_en, description: desc, url: loc, inLanguage: 'en', datePublished: a.blog_published_at, dateModified: a.updatedAt, author: org, publisher: org },
          ...(a.marketing_video_id && videoById.has(a.marketing_video_id) ? [(() => { const v = MV.videoJsonLd(videoById.get(a.marketing_video_id), 'en'); delete v['@context']; /* 영상에 영어 제목이 없으면 이 영어 글의 제목·요약으로(운영 영어 영상 글 10개가 한국어 이름이었다 · 2026-12-21) */ if (/[가-힣]/.test(v.name)) { v.name = a.title_en; v.description = a.summary_en || a.title_en; } return v; })()] : []),
          breadcrumb(origin, [{ name: 'PlanQ', path: '/en/' }, { name: 'Insights', path: '/en/insights/' }, { name: a.title_en, path: `/en/insights/${enc(a.slug)}/` }]),
        ] },
      }).replace('<html lang="en">', '<html lang="en" data-seo-generated="1">'),
    });
  }

  const enWiki = wiki.filter((a) => hasEnArticle(a, blocksToParagraphs));
  for (const a of enWiki) {
    const own = `${origin}/en/guide/a/${enc(a.slug)}/`;
    // 한국어 규칙과 같다: 인사이트에도 있는 글이면 대표는 인사이트(영어판이 있을 때만 영어 인사이트, 없으면 자기)
    const canonical = blogSlugSet.has(a.slug) && enBlogSlugs.has(a.slug) ? `${origin}/en/insights/${enc(a.slug)}/` : own;
    const desc = a.summary_en || blocksToParagraphs(a.body_en, 'en', 160)[0] || '';
    const st = articleStructure(a.body_en, 'en');
    if (canonical === own) urls.push({ loc: own, lastmod: isoDate(a.updatedAt), changefreq: 'monthly', priority: '0.5' });
    out.push({
      rel: path.join('en', 'guide', 'a', a.slug, 'index.html'),
      html: renderPage(template, {
        lang: 'en', title: `${a.title_en} | Guide — PlanQ`, description: desc, url: own, canonical, ogType: 'article', related: relatedGuide(a), image: enOgImage || null,
        h1: a.title_en, paragraphs: [a.summary_en, ...blocksToParagraphs(a.body_en, 'en')].filter(Boolean), nav: navEn,
        blocks: [...(a.summary_en ? [{ tag: 'p', text: a.summary_en }] : []), ...st.blocks],
        alternates: { ko: `${origin}/guide/a/${enc(a.slug)}/`, en: own },
        jsonld: { '@context': 'https://schema.org', '@graph': [
          ...(st.faq.length && canonical === own ? [faqLd(st.faq)] : []),
          ent.orgEn || ent.org,
          { '@type': 'TechArticle', headline: a.title_en, description: desc, url: canonical, inLanguage: 'en', dateModified: a.updatedAt, publisher: org },
          breadcrumb(origin, [{ name: 'PlanQ', path: '/en/' }, { name: 'Guide', path: '/en/guide/' }, { name: a.title_en, path: `/en/guide/a/${enc(a.slug)}/` }]),
        ] },
      }).replace('<html lang="en">', '<html lang="en" data-seo-generated="1">'),
    });
  }
  return { out, urls };
}

module.exports = { buildEnglishArticles, hasEnArticle };
