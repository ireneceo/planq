// 공개 페이지끼리의 «이어서 보기» 링크 — 검색용 HTML 쪽 (2026-12-31 · docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md 2-5).
//   목록은 config/contentLinks.json, 글자는 landing.json `relatedLinks` — 화면(components/Landing/RelatedLinks.tsx)과 같은 두 곳에서 뽑는다.
//   사람과 봇에게 다른 링크를 주지 않으려고 한 벌로 둔다.
const cfg = require('../config/contentLinks.json');
const fill = (s, v) => String(s || '').replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? '');

/** 인사이트 목록 순서 — 의도형 글 → 그 밖의 글 → 제품 업데이트(각각 최신순). 업데이트 100여 개가 글을 가리지 않게. 화면 API 와 검색용 목록이 같이 쓴다. */
function sortInsights(rows) {
  const first = new Map(cfg.insightsFirst.map((s, i) => [s, i]));
  const rank = (a) => (first.has(a.slug) ? 0 : a.blog_category === 'updates' ? 2 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 0 ? first.get(a.slug) - first.get(b.slug) : new Date(b.blog_published_at) - new Date(a.blog_published_at)));
}

/** 비교 글의 짧은 이름 — 어느 문구인지는 seo-pages.json 의 그 페이지 sections 가 안다(`comparePages.<키>`) */
const compareKey = (pages, path) => String(((pages || []).find((p) => p.path === path) || {}).sections?.[0] || '').split('.')[1];

const make = (landing, pages, pre) => {
  const L = (landing && landing.relatedLinks) || {};
  const name = (f) => (L.names && L.names[f]) || '';
  return {
    feature: (f) => ({ href: f ? `${pre}/features/#${f}` : `${pre}/features/`, label: f ? fill(L.feature, { name: name(f) }) : L.features }),
    guide: (f, c) => ({ href: `${pre}/guide/?category=${c}`, label: fill(L.guide, { name: name(f) }) }),
    article: (s) => ({ href: `${pre}/insights/${s}/`, label: (L.articles && L.articles[s]) || '' }),
    compare: (s) => ({ href: `${pre}/compare/${s}/`, label: fill(L.compare, { name: landing.comparePages?.[compareKey(pages, `/compare/${s}/`)]?.short || '' }) }),
    start: () => ({ href: `${pre}/start/`, label: L.start }),
  };
};

/** 인사이트 글 끝 — 기능 1 · 비교 1 · 시작 1 (정해 둔 글만) */
function forArticle(slug, landing, pages, pre = '') {
  const a = cfg.articles[slug]; if (!a) return [];
  const m = make(landing, pages, pre);
  return [m.feature(a.feature), m.compare(a.compare), m.start()];
}
/** 도움말 글 끝 — 이 기능 소개(못 정하면 기능 페이지) */
const forGuide = (categorySlug, landing, pages, pre = '') => [make(landing, pages, pre).feature(cfg.guideCategory[categorySlug] || null)];
/** 기능 페이지 — 묶음마다 그 기능을 다룬 글 · 쓰는 법 */
function forFeatures(landing, pages, pre = '') {
  const m = make(landing, pages, pre);
  return Object.entries(cfg.features).flatMap(([f, v]) => [...(v.article ? [m.article(v.article)] : []), m.guide(f, v.guide)]);
}

/** 비교 모음(/compare/) 본문 — 화면(compareLinks.ts)과 같은 이름·한 줄·순서(한국어는 국내 먼저, 영어는 해외 먼저). 순서표에 없는 새 글은 맨 뒤 */
const compareList = (landing, pages, pre = '') => {
  const { kr, global } = cfg.compareOrder;
  const order = pre ? [...global, ...kr] : [...kr, ...global];
  const at = (p) => { const i = order.indexOf(p.path.split('/')[2]); return i < 0 ? order.length : i; };
  return (pages || []).filter((p) => /^\/compare\/[^/]+\/$/.test(p.path)).sort((a, b) => at(a) - at(b)).map((p) => {
    const key = compareKey(pages, p.path);
    return { tag: 'a', href: `${pre}${p.path}`, text: landing.comparePages?.[key]?.short || p.title.ko, sub: landing.compareHub?.leads?.[key] || '' };
  });
};

module.exports = { compareList, sortInsights, forArticle, forGuide, forFeatures };
