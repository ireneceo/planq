// 검색엔진에 «무엇이 있고 무엇이 바뀌었나» 를 알리는 파일들 (2026-12-28 · docs/seo/naver-2026-12-28/01-NAVER-PLAN.md · [Fable] 설계).
//   ① 본문 지문(.seo-fingerprints.json) — IndexNow(scripts/indexnow-ping.js)가 **실제로 바뀐 주소만** 보내는 근거
//   ② sitemap-ko.xml — 네이버에 낼 한국어 전용 사이트맵(제품·비교·글 먼저)
//   ③ rss.xml — 본문 전체 + 업데이트 소식이 다 차지하지 않게
// 배경: 네이버 로봇(Yeti)이 15일 동안 한국어 주소 267개 중 3개만 다녀갔다. 사이트맵 절반이 영어, RSS 는 업데이트 소식뿐이었다.
// 전부 seoArtifacts.generateSeoArtifacts 가 부른다 — 따로 만들면 «사이트맵엔 있는데 페이지는 없는» 주소가 생긴다.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FINGERPRINTS = '.seo-fingerprints.json';
const RSS_MAX = 30;
const RSS_UPDATE_MAX = 5;
const SITEMAP_UPDATE_MAX = 10;

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kstDay = (t = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(t));

const isUpdatePost = (a) => /^update-/.test(a.slug);
const isVideoPost = (a) => !!a.marketing_video_id || /^video-/.test(a.slug);

/** 페이지의 글자만 뽑은 지문 — 제목·설명·본문. 청크 이름·메뉴·구조화 데이터는 뺀다(넣으면 배포마다 전부 «바뀜» 이 된다). */
function fingerprintOf(html) {
  const one = (re) => (html.match(re) || ['', ''])[1];
  const main = one(/<main id="seo-prerender"[^>]*>([\s\S]*?)<\/main>/).replace(/<nav>[\s\S]*?<\/nav>/g, '');
  const text = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha256')
    .update([one(/<title>([^<]*)<\/title>/), one(/<meta name="description" content="([^"]*)"/), text].join('\n'))
    .digest('hex').slice(0, 16);
}

/**
 * 이번에 만든 페이지들의 지문을 지난번과 견줘 저장한다.
 * @param {{loc:string, html:string}[]} pages — 사이트맵에 싣는 대표 주소만
 * @returns {{pages:Object<string,{h:string, changed:string|null}>, since:string}} changed = 글자가 바뀐 날(처음 본 주소는 모르므로 null — 날짜를 꾸미지 않는다)
 *   since = 지문을 기록하기 시작한 날. changed 가 없는 페이지는 «그날부터 지금까지 안 바뀌었다» 가 사실이라 사이트맵 lastmod 로 쓴다
 *   (한 번 정해지면 안 움직인다 — 배포 날짜를 쓰면 매번 전부 바뀐 것으로 보인다 · 2026-12-31).
 */
function updateFingerprints(dir, pages, writeAtomic, today = kstDay()) {
  let file = {};
  try { file = JSON.parse(fs.readFileSync(path.join(dir, FINGERPRINTS), 'utf8')) || {}; } catch { file = {}; }
  const prev = file.pages || null;
  const since = file.since || today;
  const next = {};
  for (const p of pages) {
    const h = fingerprintOf(p.html);
    const old = prev && prev[p.loc];
    next[p.loc] = { h, changed: old ? (old.h === h ? old.changed || null : today) : (prev ? today : null) };
  }
  writeAtomic(path.join(dir, FINGERPRINTS), JSON.stringify({ since, pages: next }));
  return { pages: next, since };
}

/** 한국어 전용 사이트맵의 순서 — 홈 → 제품·도입 → 비교 → 글 → 도움말 → 최근 업데이트. 영상 글(본문 200자 안팎)은 뺀다. */
function koreanEntries({ origin, staticPaths, blog, wiki, blogSlugSet }) {
  const byNewest = (a, b) => new Date(b.blog_published_at) - new Date(a.blog_published_at);
  const insight = (a) => ({ loc: `${origin}/insights/${encodeURIComponent(a.slug)}/`, updated: a.updatedAt });
  const isCompare = (p) => p.startsWith('/compare/');
  const page = (p) => ({ loc: origin + p, core: true });
  return [
    ...staticPaths.filter((p) => !isCompare(p)).map(page),
    ...staticPaths.filter(isCompare).map(page),
    ...blog.filter((a) => !isUpdatePost(a) && !isVideoPost(a)).sort(byNewest).map((a) => ({ ...insight(a), core: true })),
    ...wiki.filter((a) => !blogSlugSet.has(a.slug)).map((a) => ({ loc: `${origin}/guide/a/${encodeURIComponent(a.slug)}/`, updated: a.updatedAt })),
    ...blog.filter(isUpdatePost).sort(byNewest).slice(0, SITEMAP_UPDATE_MAX).map(insight),
  ];
}

/** 글이 아닌 페이지(홈·기능·비교 …)의 마지막 바뀐 날 */
const pageLastmod = (prints, loc) => (prints.pages[loc] ? prints.pages[loc].changed || prints.since : undefined);

function buildKoreanSitemap(entries, prints) {
  const line = (e) => {
    const fp = prints.pages[e.loc];
    const lastmod = (fp && fp.changed) || (e.updated ? kstDay(e.updated) : pageLastmod(prints, e.loc));
    return `  <url><loc>${esc(e.loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  };
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(line), '</urlset>', ''].join('\n');
}

const cdata = (s) => `<![CDATA[${String(s).replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;

/** rss.xml — 네이버 «RSS 제출» 용. 최신 글 **본문 전체**. 업데이트 소식은 최대 5개, 영상 글은 뺀다. */
function buildRss({ origin, blog, wiki, blogSlugSet, articleStructure }) {
  const items = [
    ...blog.filter((a) => !isVideoPost(a)).map((a) => ({ a, path: 'insights', at: a.blog_published_at, update: isUpdatePost(a) })),
    ...wiki.filter((a) => !blogSlugSet.has(a.slug)).map((a) => ({ a, path: 'guide/a', at: a.updatedAt, update: false })),
  ].sort((x, y) => new Date(y.at) - new Date(x.at));
  // 글(인사이트)은 도움말에 밀리지 않게 먼저 자리를 잡고, 남은 자리를 도움말로 채운다 — 도움말은 한꺼번에 고쳐져 날짜가 늘 새것이다
  const updates = items.filter((i) => i.update).slice(0, RSS_UPDATE_MAX);
  const posts = items.filter((i) => !i.update && i.path === 'insights').slice(0, RSS_MAX - updates.length);
  const guides = items.filter((i) => i.path === 'guide/a').slice(0, RSS_MAX - updates.length - posts.length);
  const feed = [...updates, ...posts, ...guides].sort((x, y) => new Date(y.at) - new Date(x.at));
  const rfc822 = (d) => new Date(d).toUTCString();
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">',
    '  <channel>',
    '    <title>PlanQ 인사이트</title>',
    `    <link>${esc(origin)}/insights/</link>`,
    `    <atom:link href="${esc(origin)}/rss.xml" rel="self" type="application/rss+xml" />`,
    '    <description>업무 자동화 인사이트와 PlanQ 사용법·제품 소식</description>',
    '    <language>ko</language>',
    ...(feed.length ? [`    <lastBuildDate>${rfc822(feed[0].at)}</lastBuildDate>`] : []),
    ...feed.map(({ a, path: base, at }) => {
      const loc = `${origin}/${base}/${encodeURIComponent(a.slug)}/`;
      const { blocks } = articleStructure(a.body_ko);
      const summary = a.summary_ko || blocks.map((b) => b.text).join(' ').slice(0, 300);
      const body = [...(a.summary_ko ? [{ tag: 'p', text: a.summary_ko }] : []), ...blocks]
        .map((b) => (b.tag === 'li' ? `<ul><li>${esc(b.text)}</li></ul>` : `<${b.tag}>${esc(b.text)}</${b.tag}>`)).join('');
      return `    <item><title>${esc(a.title_ko)}</title><link>${esc(loc)}</link><guid isPermaLink="true">${esc(loc)}</guid><pubDate>${rfc822(at)}</pubDate><description>${esc(summary)}</description><content:encoded>${cdata(body)}</content:encoded></item>`;
    }),
    '  </channel>', '</rss>', ''].join('\n');
  return { xml, count: feed.length };
}

/**
 * 우리 공식 채널 주소(구조화 데이터 sameAs) — 네이버 «연관 채널»·동명 회사 구분의 근거.
 *   정본은 플랫폼 관리자가 연결한 SNS 계정(social_accounts). 글자로 적어 두면 계정을 바꿔도 옛 주소가 남는다.
 *   토큰이 만료된 계정도 채널은 있으므로 싣고, 연결을 끊은 것(revoked)만 뺀다. 주소를 만들 수 없는 모양이면 싣지 않는다.
 */
function channelUrls(accounts) {
  const url = ({ provider, external_id: id, display_name: name }) => {
    const handle = (String(name || '').match(/^@([a-z0-9._]{1,40})$/i) || [])[1];
    if (provider === 'youtube' && /^UC[\w-]{22}$/.test(id)) return `https://www.youtube.com/channel/${id}`;
    if (provider === 'instagram' && handle) return `https://www.instagram.com/${handle}/`;
    if (provider === 'threads' && handle) return `https://www.threads.com/@${handle}`;
    if (provider === 'facebook' && /^\d+$/.test(id)) return `https://www.facebook.com/${id}`;
    if (provider === 'linkedin' && /^\d+$/.test(id)) return `https://www.linkedin.com/company/${id}/`;
    return null;
  };
  const ordered = accounts.filter((a) => a.status !== 'revoked').sort((a, b) => Number(a.lang === 'en') - Number(b.lang === 'en'));
  return [...new Set(ordered.map(url).filter(Boolean))];
}

module.exports = { channelUrls, FINGERPRINTS, fingerprintOf, updateFingerprints, pageLastmod, koreanEntries, buildKoreanSitemap, buildRss };
