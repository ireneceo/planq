// cronalive-exempt: 플랫폼 위키·블로그 공개 페이지 — 워크스페이스 데이터 아님
// 검색엔진용 공개 페이지 HTML + sitemap.xml 생성 (2026-09-21).
//
// 왜 필요한가 — PlanQ 는 SPA 라 모든 주소가 같은 index.html(제목 "PlanQ", 같은 설명, 빈 본문)을 받는다.
//   Google 은 자바스크립트를 돌려 뒤늦게 읽지만 네이버(Yeti)·AI 검색 봇은 사실상 빈 페이지로 본다.
//   사이트맵도 주소 5개(홈·가입·로그인·약관 2)뿐이었다.
//
// 방식 — **빌드 결과물 옆에 미리 만든 HTML** 을 둔다. nginx 는 그대로(`try_files $uri $uri/ /index.html`):
//   /features → /features/ (301) → features/index.html. 사람과 봇이 **같은 파일**을 받는다(클로킹 아님).
//   본문 요약은 <noscript> 자리에 넣는다 — 자바스크립트가 켜진 사람 화면에는 안 그려져 깜빡임이 없다.
//   공유 nginx 설정(PurpleHere 와 같은 서버)을 건드리지 않는다.
//
// ★ **운영 DB 기준으로 운영 서버에서** 만든다 — dev 빌드에서 만들면 dev 에만 있는 글이 운영에 샌다.
//   실행: 배포 직후(deploy-planq.sh) · 백엔드 시작 · 매일 0시(server.js).
// ★ 지운 글·비공개로 바뀐 글의 페이지를 남기지 않는다 — 지난번에 만든 목록(.seo-generated.json)과 비교해
//   **자기가 만든 파일만** 지운다.
const fs = require('fs');
const path = require('path');
const HelpArticle = require('../models/HelpArticle');
const { BLOG_WHERE, WIKI_PUBLIC_WHERE } = require('./publicContent');
const { insightOgImageUrl } = require('./ogSources');
const seoFeeds = require('./seoFeeds');
const links = require('./contentLinks');

const MANIFEST = '.seo-generated.json';

function frontendDir() {
  if (process.env.FRONTEND_BUILD_DIR) return process.env.FRONTEND_BUILD_DIR;
  return process.env.NODE_ENV === 'production' ? '/opt/planq/frontend-build' : '/opt/planq/dev-frontend-build';
}

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 위키 본문 블록 → 평문 문단들. ★ 2026-09-22 — 1,500자에서 자르던 것을 **본문 전체**로.
 *  AI 답변 엔진은 본문을 읽어야 인용한다. 자르면 뒤쪽의 답이 영영 안 읽힌다. */
function blocksToParagraphs(body, lang = 'ko', max = 20000) {
  let arr = body;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch { arr = []; } }
  if (!Array.isArray(arr)) return [];
  const out = []; let n = 0;
  for (const b of arr) {
    const t = b && (b[`text_${lang}`] || b.text);
    if (typeof t !== 'string' || !t.trim()) continue;
    const clean = t.replace(/\*\*/g, '').trim();
    out.push(clean); n += clean.length;
    if (n >= max) break;
  }
  return out;
}


// ── 랜딩 문구 → 검색용 본문 (2026-09-22) ─────────────────────────────
// 화면이 쓰는 **같은 문구**(빌드에 실린 locales/ko/landing.json)를 읽는다 — 봇과 사람에게 다른 내용을 주지 않는다.
// 화면 조작용 짧은 글자(버튼·자리표시·로딩)는 뺀다.
const SKIP_KEY = /^(shotAlt|alt|placeholder|searchPlaceholder|loading|error|empty|noResults|readMinutes|anchors|form|icon|href|url|img|image)$/i;
const HEAD_KEY = /^(title|title1|title2|titleTop|name|head|headline1|headline2)$/;

function pick(obj, dotted) {
  return String(dotted).split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}
const stripTags = (t) => String(t).replace(/<\/?\d+>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/** 섹션 → [{ tag: 'h2'|'h3'|'p'|'li', text }] (문서 순서 그대로, 중복 제거) */
// 홈 «직접 눌러 보는 칸» 은 여는 날부터만 — 화면에 없는 글을 검색 본문에 싣지 않는다
const tryBoxOpen = () => { const { openAt } = require('../config/homeTry.json'); return !!openAt && Date.now() >= Date.parse(openAt); };
function sectionBlocks(landing, sections) {
  const out = []; const seen = new Set();
  const walk = (v, key) => {
    if (key && SKIP_KEY.test(key)) return;
    if (typeof v === 'string') {
      if (v.includes('{{')) return;
      const t = stripTags(v);
      if (t.length < 2 || seen.has(t)) return;
      seen.add(t);
      out.push({ tag: HEAD_KEY.test(key || '') ? 'h2' : (key === 'q' || /^q\d+$/.test(key || '')) ? 'h3' : 'p', text: t });
    } else if (Array.isArray(v)) {
      for (const x of v) {
        if (typeof x === 'string') { const t = stripTags(x); if (t.length >= 2 && !seen.has(t) && !t.includes('{{')) { seen.add(t); out.push({ tag: 'li', text: t }); } }
        else walk(x, key);
      }
    } else if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, k);
    }
  };
  for (const sec of sections || []) walk(pick(landing, sec), String(sec).split('.').pop());
  return out;
}

/** FAQ 출처 → [{q,a}]. 두 모양을 읽는다: { key: {q,a} } 와 { q1, a1, q2, a2 } */
function faqPairs(landing, dotted) {
  const v = pick(landing, dotted);
  if (!v || typeof v !== 'object') return [];
  const out = [];
  for (const x of Object.values(v)) if (x && typeof x === 'object' && x.q && x.a) out.push({ q: stripTags(x.q), a: stripTags(x.a) });
  for (let i = 1; i < 50; i++) if (typeof v[`q${i}`] === 'string' && typeof v[`a${i}`] === 'string') out.push({ q: stripTags(v[`q${i}`]), a: stripTags(v[`a${i}`]) });
  return out;
}


/** 글 본문 블록 → 검색용 HTML 블록(소제목은 h2, 단계는 li) + FAQ 쌍.
 *  «?» 로 끝나는 소제목과 그 아래 문단을 질문·답으로 읽는다 — 글쓴이가 따로 표시하지 않아도
 *  업무 가이드의 «자주 묻는 질문» 이 FAQPage 로 나간다(AI 답변 엔진이 가장 잘 가져가는 형식). */
function articleStructure(body, lang = 'ko') {
  let arr = body;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch { arr = []; } }
  if (!Array.isArray(arr)) return { blocks: [], faq: [] };
  const blocks = []; const faq = []; let q = null;
  for (const b of arr) {
    const raw = b && (b[`text_${lang}`] || b.text);
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const text = stripTags(raw.replace(/\*\*/g, ''));
    if (b.type === 'heading') {
      blocks.push({ tag: 'h2', text });
      q = /[?？]$/.test(text) ? { q: text, a: [] } : null;
      if (q) faq.push(q);
    } else {
      blocks.push({ tag: b.type === 'step' ? 'li' : 'p', text });
      if (q) q.a.push(text);
    }
  }
  return { blocks, faq: faq.filter((f) => f.a.length).map((f) => ({ q: f.q, a: f.a.join(' ') })) };
}
const faqLd = (faq) => ({ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });

const breadcrumb = (origin, trail) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: origin + t.path })),
});

/** 템플릿(index.html)의 머리·noscript 를 페이지 것으로 바꾼다. 템플릿에 없는 태그는 </head> 앞에 더한다. */
function renderPage(template, p) {
  let h = template;
  const set = (re, tag) => { h = re.test(h) ? h.replace(re, tag) : h.replace('</head>', `    ${tag}\n  </head>`); };
  const lang = p.lang === 'en' ? 'en' : 'ko';
  h = h.replace(/<html lang="[^"]*">/, `<html lang="${lang}">`);
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`);
  set(/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(p.description)}" />`);
  set(/<meta property="og:type" content="[^"]*"\s*\/?>/, `<meta property="og:type" content="${esc(p.ogType || 'website')}" />`);
  set(/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${esc(p.title)}" />`);
  set(/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${esc(p.description)}" />`);
  set(/<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${esc(p.url)}" />`);
  set(/<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${esc(p.title)}" />`);
  set(/<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${esc(p.description)}" />`);
  set(/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${esc(p.canonical)}" />`);
  // 글별 링크 미리보기 이미지(SNS 발송 단계 1) — 없으면 템플릿 기본 이미지 그대로
  if (p.image) {
    set(/<meta property="og:image" content="[^"]*"\s*\/?>/, `<meta property="og:image" content="${esc(p.image)}" />`);
    set(/<meta name="twitter:image" content="[^"]*"\s*\/?>/, `<meta name="twitter:image" content="${esc(p.image)}" />`);
  }
  set(/<meta property="og:locale" content="[^"]*"\s*\/?>/, `<meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'ko_KR'}" />`);
  // 한국어 ↔ 영어 짝 페이지 (2026-10-04 GEO §7-⑤). x-default = 영어 짝(있으면) — 언어가 안 맞는 해외 검색 방문자를 영어로(2026-12-09 Irene «권고대로»).
  //   한국어 검색은 hreflang ko 가 우선이라 그대로다. 영어 짝이 없는 페이지는 한국어.
  if (p.alternates) {
    h = h.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*"\s*\/?>/g, '');
    const alt = [['ko', p.alternates.ko], ['en', p.alternates.en], ['x-default', p.alternates.en || p.alternates.ko]]
      .filter(([, u]) => u).map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${esc(u)}" />`).join('\n    ');
    h = h.replace('</head>', `    ${alt}\n  </head>`);
  }
  if (p.jsonld) {
    // 템플릿(index.html)의 얇은 JSON-LD 는 빼고 이 페이지 그래프만 둔다 — 남기면 같은 이름의 Organization 이 두 개가 된다(2026-10-04)
    h = h.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '');
    // JSON-LD 안의 </script> 를 끊는다(본문에 그 문자열이 있어도 스크립트가 닫히지 않게)
    const ld = JSON.stringify(p.jsonld).replace(/</g, '\\u003c');
    h = h.replace('</head>', `    <script type="application/ld+json">${ld}</script>\n  </head>`);
  }
  const navHtml = `<nav>${(p.nav || []).map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join(' · ')}</nav>`;
  // 이어서 보기 — 화면의 RelatedLinks 와 같은 링크. <nav> 라 본문 지문(IndexNow·lastmod)에는 안 들어간다
  const relHtml = p.related && p.related.length ? `<nav aria-label="related">${p.related.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join(' · ')}</nav>` : null;
  const body = [
    `<h1>${esc(p.h1 || p.title)}</h1>`,
    ...(p.paragraphs || []).map((t) => `<p>${esc(t)}</p>`),
    ...(relHtml ? [relHtml] : []), navHtml,
  ].join('\n      ');
  // ★ 2026-12-08 — <body> 안의 noscript 만 바꾼다. 머리(<head>)에 글꼴용 <noscript><link…> 가 먼저 있어
  //   종전 정규식(첫 noscript)이 그것을 페이지 요약으로 덮고, 본문의 «홈 한국어 요약»은 모든 페이지(/en/ 포함)에 남았다.
  const bodyAt = h.indexOf('<body>');
  if (bodyAt >= 0) {
    h = h.slice(0, bodyAt) + h.slice(bodyAt).replace(/<noscript>[\s\S]*?<\/noscript>/, `<noscript>\n      ${body}\n    </noscript>`);
  }
  // ★ 2026-09-22 — 본문을 <div id="root"> **안에도** 넣는다. <noscript> 는 구글이 가볍게 보고 AI 크롤러의
  //   본문 추출기는 버린다(네이버·GPTBot·Perplexity 는 JS 를 대개 돌리지 않는다 → 그동안 제목 한 줄만 봤다).
  //   화면에는 안 보이고(시각 숨김), 앱이 뜨면 React(createRoot)가 root 를 통째로 갈아끼워 사라진다 —
  //   렌더된 DOM 에는 남지 않으므로 사람과 봇이 보는 내용이 다르지 않다(같은 문구에서 뽑았다).
  const blocks = (p.blocks && p.blocks.length) ? p.blocks : (p.paragraphs || []).map((t) => ({ tag: 'p', text: t }));
  const rich = [
    `<h1>${esc(p.h1 || p.title)}</h1>`,
    ...blocks.map((b) => (b.tag === 'a' ? `<p><a href="${esc(b.href)}">${esc(b.text)}</a>${b.sub ? ` — ${esc(b.sub)}` : ''}</p>`
      : b.tag === 'li' ? `<ul><li>${esc(b.text)}</li></ul>` : `<${b.tag}>${esc(b.text)}</${b.tag}>`)),
    ...(relHtml ? [relHtml] : []), navHtml,
  ].join('\n        ');
  const SR = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';
  h = h.replace(/<div id="root"><\/div>/, `<div id="root"><main id="seo-prerender" style="${SR}">\n        ${rich}\n      </main></div>`);
  return h;
}

function writeAtomic(file, content, { gz = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
  // ★ 2026-09-22 — nginx 가 gzip_static 이다. 빌드가 만든 옛 `index.html.gz` 가 옆에 있으면 압축을 받는 쪽
  //   (브라우저·구글봇 등 대부분의 크롤러)은 **새로 쓴 파일이 아니라 옛 압축본**을 받는다 — curl 로 재면 멀쩡해 보인다.
  //   그래서 생성물은 압축본도 같이 쓴다(원본과 늘 짝).
  if (gz) {
    const tz = `${file}.gz.tmp-${process.pid}`;
    fs.writeFileSync(tz, require('zlib').gzipSync(Buffer.from(content), { level: 9 }));
    fs.renameSync(tz, `${file}.gz`);
  }
}

const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : undefined);

/**
 * 사이트의 정체(Organization·SoftwareApplication) — 모든 공개 페이지가 같은 @id 로 가리킨다(2026-10-04 GEO §7-②).
 *   같은 이름의 다른 «PlanQ»(노션 템플릿·크몽 기획 구독·암호화폐)와 기계가 구분할 근거: 법인명·다른 표기·연락처·앱스토어(sameAs).
 *   ★ 운영사 값은 `platform_settings` 가 정본이다(푸터·약관과 같은 곳) — 여기 글자로 적지 않는다. 운영 DB 로 운영에서 만든다.
 *   ★ 정의 한 문장은 seo-pages.json `definition` 한 곳 — llms.txt 첫 문단도 같은 문장이어야 한다.
 */
/** 요금 Offer 목록 — 요금표와 같은 숫자(config/plans.js 한 곳 · 2026-12-09 Fable B). USD = 영어 페이지 · KRW = 한국어 페이지. */
function planOffers(currency) {
  const P = require('../config/plans');
  const { getPlanPrice } = require('./billing');
  const ko = currency === 'KRW';
  return ['free', 'starter', 'basic', 'pro'].map((code) => {
    const pl = P.getPlan(code) || {};
    const days = P.TRIAL_DAYS_BY_PLAN[code];
    const description = code === 'free'
      ? (ko ? '1명 무료 플랜' : 'Free plan for one person')
      : ko ? `월 요금${days ? ` · ${days}일 무료 체험` : ''}` : `Per month${days ? ` · ${days}-day free trial` : ''}`;
    return {
      '@type': 'Offer', name: pl.name || code,   // 한국어 화면 요금표도 «Starter» 등 영어 이름을 쓴다
      price: String(Number(getPlanPrice(code, 'monthly', currency) || 0)), priceCurrency: currency, description,
    };
  });
}

async function entityGraph(origin, cfg) {
  let ps = null;
  try {
    const { PlatformSetting } = require('../models');
    ps = await PlatformSetting.findOne({ order: [['id', 'ASC']], attributes: ['legal_entity', 'company_email', 'company_phone', 'company_address', 'app_ios_url', 'app_android_url'] });
  } catch { ps = null; }
  const v = (k) => (ps && ps[k] ? String(ps[k]) : null);
  // TestFlight(베타 초대) 주소는 «정체» 근거가 아니다 — 공개 스토어 주소만(2026-12-09 해외 전수검사 A6).
  const sameAs = [v('app_ios_url'), v('app_android_url')].filter((u) => u && !/testflight\.apple\.com/i.test(u));
  let channels = [];
  try {
    const { SocialAccount } = require('../models');
    channels = seoFeeds.channelUrls(await SocialAccount.findAll({ attributes: ['provider', 'external_id', 'display_name', 'status', 'lang'], order: [['id', 'ASC']], raw: true }));
  } catch (e) { console.warn('[seo-artifacts] channels', e.message); }
  const orgSameAs = [...sameAs, ...channels];   // 채널은 운영사(Organization)에만 — 앱(SoftwareApplication)은 앱스토어 주소만
  const def = (cfg.definition && cfg.definition.ko) || null;
  const dis = (l) => (cfg.disambiguation && cfg.disambiguation[l] ? { disambiguatingDescription: cfg.disambiguation[l] } : {});
  const feats = (l) => (cfg.featureList && cfg.featureList[l] ? { featureList: cfg.featureList[l] } : {});
  const org = {
    '@type': 'Organization', '@id': `${origin}/#org`, name: 'PlanQ', alternateName: ['플랜큐', 'PlanQ 업무관리'],
    url: origin, logo: `${origin}/icon-512.png`,
    ...(v('legal_entity') ? { legalName: v('legal_entity') } : {}),
    ...(def ? { description: def } : {}), ...dis('ko'),
    ...(v('company_email') ? { email: v('company_email') } : {}),
    ...(v('company_phone') ? { telephone: v('company_phone') } : {}),
    // 나라는 주소가 한글(한국 주소)일 때만 KR 을 붙인다. 무조건 박지 않는다 — 운영사(법인) 주소가 정본(platform_settings). 'KR' 고정이 해외 법인 표기와 어긋났다(A6).
    ...(v('company_address') ? { address: { '@type': 'PostalAddress', streetAddress: v('company_address'), ...(/[가-힣]/.test(v('company_address')) ? { addressCountry: 'KR' } : {}) } } : {}),
    ...(orgSameAs.length ? { sameAs: orgSameAs } : {}),
  };
  const app = {
    '@type': 'SoftwareApplication', '@id': `${origin}/#app`, name: 'PlanQ', alternateName: '플랜큐',
    applicationCategory: 'BusinessApplication', operatingSystem: 'Web, iOS, Android', url: origin,
    ...(def ? { description: def } : {}), ...dis('ko'), ...feats('ko'),
    publisher: { '@id': `${origin}/#org` }, inLanguage: ['ko', 'en'],
    // 한국어 페이지 요금 — 영어판(USD)과 같은 방식으로 config/plans.js KRW 한 곳에서 만든다(2026-12-21 SEO 점검 —
    //   전에는 «무료 체험 0원» 한 줄뿐이라 AI 답·검색이 한국 요금을 구조로 읽을 근거가 없었다).
    offers: planOffers('KRW'),
    ...(sameAs.length ? { sameAs } : {}),
  };
  const site = { '@type': 'WebSite', '@id': `${origin}/#site`, name: 'PlanQ', url: origin, inLanguage: ['ko', 'en'], publisher: { '@id': `${origin}/#org` } };
  // 영어 공개 페이지(/en/…)용 — 영어 방문자는 달러로 낸다(config/plans.js USD · 2026-12-08 영어권 먼저).
  //   같은 @id 의 같은 앱이라 통화·설명 문구만 영어판으로 바꾼다.
  const defEn = (cfg.definition && cfg.definition.en) || null;
  const appEn = {
    ...app,
    ...(defEn ? { description: defEn } : {}), ...dis('en'), ...feats('en'),
    // 요금표와 같은 숫자 — config/plans.js USD 한 곳에서 만든다(글자로 적으면 요금표와 갈라진다 · 2026-12-09 Fable B).
    offers: planOffers('USD'),
  };
  // 영어 페이지의 운영사 설명은 영어로 — 같은 @id, 설명만 바꾼다(141 영어 페이지가 한국어 설명을 싣던 것 · A6).
  const orgEn = { ...org, ...(defEn ? { description: defEn } : {}), ...dis('en') };
  return { org, orgEn, app, appEn, site };
}

/** 영어 페이지를 만드는 공개 페이지 — 문구가 영어로 다 있는 것만(약관은 한국어 글이라 제외).
 *  2026-12-08 — 인사이트·도움말 목록도 영어로 연다(글마다 title_en·body_en 이 있다 · 영어 글은 seoArtifactsEn). */
/** 비교 모음(/compare/) — 목록 페이지 + 낱장 목록 */
const compareLd = (origin, landing, pages, pre, page) => ({
  ...page, '@type': 'CollectionPage',
  mainEntity: { '@type': 'ItemList', itemListElement: links.compareList(landing, pages, pre).map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.text, url: origin + c.href })) },
});
/** 정적 페이지의 경로 — 비교 낱장은 모음을 거친다 */
const trailOf = (cfg, p, lang) => {
  const pre = lang === 'en' ? '/en' : '';
  const name = (x) => (lang === 'en' ? (x.h1 && x.h1.en) || x.title.en : x.label || x.title.ko);
  const hub = /^\/compare\/[^/]+\/$/.test(p.path) ? cfg.pages.find((x) => x.path === '/compare/') : null;
  return [{ name: 'PlanQ', path: `${pre}/` }, ...(hub ? [{ name: name(hub), path: pre + hub.path }] : []), { name: name(p), path: pre + p.path }];
};

const EN_SKIP = new Set(['/privacy', '/terms']);
const EN_PREFIX = '/en';
const enPath = (p) => EN_PREFIX + p;   // '/' → '/en/' · '/features/' → '/en/features/'

async function generateSeoArtifacts({ dir = frontendDir(), log = console } = {}) {
  const templatePath = path.join(dir, 'index.html');
  const pagesPath = path.join(dir, 'seo-pages.json');
  if (!fs.existsSync(templatePath) || !fs.existsSync(pagesPath)) {
    return { ok: false, reason: 'build_missing', dir };
  }
  // ★ 2026-09-22 — 홈(루트 index.html)도 생성한다. 그러려면 빌드 원본을 **따로 보관**해야 한다:
  //   생성본을 다시 틀로 쓰면 태그가 겹친다. 새 빌드(생성 표시 없음)가 오면 그것을 원본으로 저장하고,
  //   생성본만 남아 있으면(서버 재시작·자정) 보관한 원본을 쓴다.
  const pristinePath = path.join(dir, 'index.template.html');
  let template = fs.readFileSync(templatePath, 'utf8');
  if (!template.includes('data-seo-generated')) {
    writeAtomic(pristinePath, template);
  } else if (fs.existsSync(pristinePath)) {
    template = fs.readFileSync(pristinePath, 'utf8');
    if (template.includes('data-seo-generated')) return { ok: false, reason: 'template_is_generated', dir };
  } else {
    return { ok: false, reason: 'template_is_generated', dir };
  }
  let landing = {};
  try { landing = JSON.parse(fs.readFileSync(path.join(dir, 'locales', 'ko', 'landing.json'), 'utf8')); } catch { landing = {}; }
  let landingEn = {};
  try { landingEn = JSON.parse(fs.readFileSync(path.join(dir, 'locales', 'en', 'landing.json'), 'utf8')); } catch { landingEn = {}; }
  const cfg = JSON.parse(fs.readFileSync(pagesPath, 'utf8'));
  const origin = cfg.origin || 'https://planq.kr';
  const ent = await entityGraph(origin, cfg);
  // 영어 페이지의 SNS 미리보기 기본 이미지 — 기본(og-default.png)은 한국어 슬로건이 박혀 있다.
  //   만들기: node dev-backend/scripts/generate-og-default.js --en (2026-12-08)
  const enOgImage = `${origin}/og-default-en.png`;
  const hasEn = (p) => !p.noPrerender && !p.noindex && !EN_SKIP.has(p.path) && p.title && p.title.en && p.description && p.description.en;

  const nav = cfg.pages.filter((p) => !p.noPrerender && !p.noindex).map((p) => ({ href: p.path, label: p.label || (p.h1 && p.h1.ko) || p.title.ko }));
  if (cfg.lab) nav.push({ href: cfg.lab, label: 'PlanQ Lab' });   // 화면 바닥글과 같은 링크(한국어 화면에만 있다)
  const org = { '@id': `${origin}/#org` };

  const out = [];      // { rel: 'features/index.html', html }
  const urls = [];     // sitemap 항목

  // 글 목록은 목록 페이지(/insights/ · /guide/)의 본문 링크로도 쓴다 — 크롤러가 글로 따라 들어가게
  const blog = await HelpArticle.findAll({ where: BLOG_WHERE, attributes: ['slug', 'title_ko', 'summary_ko', 'body_ko', 'title_en', 'summary_en', 'body_en', 'blog_published_at', 'blog_category', 'updatedAt', 'og_image_path', 'marketing_video_id'] });
  // 영상 자동 글의 머리 영상 — 공개 술어 한 함수(marketingVideo.publishedWhere) · VideoObject JSON-LD (DEMO_VIDEO_DESIGN §10·§21.8)
  const MV = require('./video/marketingVideo');
  const videoIds = blog.map((a) => a.marketing_video_id).filter(Boolean);
  const videoById = new Map(videoIds.length ? (await require('../models').MarketingVideo.findAll({ where: MV.publishedWhere({ id: videoIds }) })).map((m) => [m.id, m]) : []);
  const wiki = await HelpArticle.findAll({ where: WIKI_PUBLIC_WHERE, attributes: ['slug', 'title_ko', 'summary_ko', 'body_ko', 'title_en', 'summary_en', 'body_en', 'updatedAt', 'category_id'] });
  const HelpCategory = require('../models/HelpCategory');
  const catSlug = new Map((await HelpCategory.findAll({ attributes: ['id', 'slug'], raw: true })).map((c) => [c.id, c.slug]));
  const blogSlugSet = new Set(blog.map((a) => a.slug));
  const { buildEnglishArticles, hasEnArticle } = require('./seoArtifactsEn');
  const enOk = (a) => hasEnArticle(a, blocksToParagraphs);
  const listBlocks = (kind, lang = 'ko') => {
    const en = lang === 'en';
    const pre = en ? '/en' : '';
    const pickT = (a) => (en ? a.title_en : a.title_ko);
    const pickS = (a) => (en ? a.summary_en : a.summary_ko) || '';
    if (kind === 'compare') return links.compareList(en ? landingEn : landing, cfg.pages, pre);
    return kind === 'insights'
      ? links.sortInsights(blog.filter((a) => !en || enOk(a)))
        .map((a) => ({ tag: 'a', href: `${pre}/insights/${encodeURIComponent(a.slug)}/`, text: pickT(a), sub: pickS(a) }))
      : wiki.filter((a) => !blogSlugSet.has(a.slug) && (!en || enOk(a)))
        .map((a) => ({ tag: 'a', href: `${pre}/guide/a/${encodeURIComponent(a.slug)}/`, text: pickT(a), sub: pickS(a) }));
  };
  // PlanQ Lab 관련 글 — 화면(config/labLinks.ts)과 같은 주소·같은 문구, 한국어 페이지에만
  const labBlocks = (items, head) => (items ? [
    { tag: 'h2', text: landing.labLinks[head ? `${head}Title` : 'title'] }, { tag: 'p', text: landing.labLinks[head ? `${head}Desc` : 'desc'] },
    ...Object.entries(items).map(([k, href]) => ({ tag: 'a', href, text: landing.labLinks.items[k].title, sub: landing.labLinks.items[k].lead })),
  ] : []);
  const navEn = cfg.pages.filter(hasEn).map((x) => ({ href: enPath(x.path), label: (x.h1 && x.h1.en) || x.title.en }));

  // ① 공개 정적 페이지 (홈 포함)
  for (const p of cfg.pages) {
    // noindex(광고 전용 랜딩 등 — 2026-12-14 AD_MEASUREMENT_DESIGN Q2): 사이트맵·검색용 HTML·내비에 넣지 않는다.
    //   주소는 SPA 로 열리고, 화면 머리(useSeoHead)가 robots noindex 를 단다. 방문 집계 허용 목록(landing_visits)에는 그대로 들어간다.
    if (p.noindex) continue;
    const loc = origin + p.path;
    // noPrerender(약관 — 주소를 바꾸면 안 되는 페이지)는 사이트맵에 넣지 않는다(2026-12-21 SEO 점검):
    //   미리 만든 HTML 이 없어 그 주소는 홈 HTML(canonical=/ · 홈 제목·설명)로 나간다. 사이트맵에 두면
    //   «사이트맵은 /privacy 가 대표라는데 페이지는 / 가 대표라 한다» 로 검색엔진에 엇갈린 신호를 준다.
    if (p.noPrerender) continue;
    urls.push({ loc, changefreq: p.changefreq, priority: p.priority, page: true });
    const intro = ((p.intro && p.intro.ko) || []).map((t) => ({ tag: 'p', text: t }));
    // sectionsKo — 한국어 화면의 구역이 영어와 다를 때만(홈 · 기능, 2026-12-30). 없으면 두 언어가 같은 구역이다
    const blocks = [...intro, ...sectionBlocks(landing, (p.sectionsKo || p.sections || []).filter((s) => !s.startsWith('homeKo.try') || tryBoxOpen())), ...labBlocks(p.labArticles, p.labHead), ...(p.list ? listBlocks(p.list) : [])];
    const faq = p.faq ? faqPairs(landing, p.faq) : [];
    const graph = [
      (p.list === 'compare' ? (x) => compareLd(origin, landing, cfg.pages, '', x) : (x) => x)({ '@type': 'WebPage', name: p.title.ko, description: p.description.ko, url: loc, inLanguage: 'ko', isPartOf: { '@id': `${origin}/#site` }, publisher: org }),
      ent.org, ent.app, ent.site,
      ...(p.path === '/' ? [] : [breadcrumb(origin, trailOf(cfg, p, 'ko'))]),
      ...(faq.length ? [{ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : []),
    ];
    let html = renderPage(template, {
      title: p.title.ko, description: p.description.ko, url: loc, canonical: loc,
      h1: p.h1 && p.h1.ko, paragraphs: (p.intro && p.intro.ko) || [], blocks, nav, related: p.path === '/features/' ? links.forFeatures(landing, cfg.pages) : null,
      jsonld: { '@context': 'https://schema.org', '@graph': graph },
      alternates: hasEn(p) ? { ko: loc, en: origin + enPath(p.path) } : null,
    });
    if (p.path === '/') {
      // 홈의 머리(설명·기존 JSON-LD)는 index.html 원본이 정본이다 — 본문과 제목만 채운다
      // ★ 2026-10-02 — 시작을 `<main id="seo-prerender"` 까지 묶는다. `<div id="root">` 만으로 찾으면
      //   index.html 주석 안의 같은 글자에서 시작해 주석 꼬리(« 가 그린다. -->»)와 noscript 를 통째로 복제했다 —
      //   JS 가 뜨기 전(느린 망·앱 콜드 스타트·청크 실패) 흰 화면에 그 꼬리 글자가 보였다.
      html = template.replace(/<div id="root"><\/div>/, (html.match(/<div id="root"><main id="seo-prerender"[\s\S]*?<\/main><\/div>/) || ['<div id="root"></div>'])[0]);
      // index.html 원본의 얇은 JSON-LD(이름·주소·로고뿐)는 빼고 정체 그래프로 바꾼다 — 둘이 있으면 같은 이름의 Organization 이 두 개다
      html = html.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '');
      // 제목은 홈 것으로 — 이 파일은 앱 화면(/tasks …)의 껍데기도 겸하므로 원래 제목을 data-app-title 에 두고 boot-splash.js 가 홈이 아닌 주소에서 되돌린다 (2026-12-30)
      html = html.replace(/<title>([\s\S]*?)<\/title>/, (_, t) => `<title data-app-title="${esc(t)}">${esc(p.title.ko)}</title>`);
      html = html.replace(/<\/head>/, `    <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>\n  </head>`);
      if (hasEn(p)) {
        html = html.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*"\s*\/?>/g, '');
        html = html.replace('</head>', `    <link rel="alternate" hreflang="ko" href="${esc(loc)}" />\n    <link rel="alternate" hreflang="en" href="${esc(origin + '/en/')}" />\n    <link rel="alternate" hreflang="x-default" href="${esc(origin + '/en/')}" />\n  </head>`);
      }
    }
    out.push({
      rel: p.path === '/' ? 'index.html' : path.join(p.path.replace(/^\/|\/$/g, ''), 'index.html'),
      html: html.replace('<html lang="ko">', '<html lang="ko" data-seo-generated="1">'),
    });
  }

  // ①-en 영어 공개 페이지 /en/… (2026-10-04 GEO §7-⑤) — 같은 화면을 영어로(SPA 의 /en 경로가 언어를 en 으로 연다).
  //   문구는 seo-pages.json 의 en 값과 locales/en/landing.json — 한국어 페이지와 같은 키에서 뽑는다(봇·사람 같은 내용).
  for (const p of cfg.pages) {
    if (!hasEn(p)) continue;
    const loc = origin + enPath(p.path);
    urls.push({ loc, changefreq: p.changefreq, priority: p.priority, page: true });
    const intro = ((p.intro && p.intro.en) || []).map((t) => ({ tag: 'p', text: t }));
    const blocks = [...intro, ...sectionBlocks(landingEn, p.sections), ...(p.list ? listBlocks(p.list, 'en') : [])];
    const faq = p.faq ? faqPairs(landingEn, p.faq) : [];
    const graph = [
      (p.list === 'compare' ? (x) => compareLd(origin, landingEn, cfg.pages, EN_PREFIX, x) : (x) => x)({ '@type': 'WebPage', name: p.title.en, description: p.description.en, url: loc, inLanguage: 'en', isPartOf: { '@id': `${origin}/#site` }, publisher: org }),
      ent.orgEn, ent.appEn, ent.site,
      ...(p.path === '/' ? [] : [breadcrumb(origin, trailOf(cfg, p, 'en'))]),
      ...(faq.length ? [{ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : []),
    ];
    const html = renderPage(template, {
      lang: 'en', title: p.title.en, description: p.description.en, url: loc, canonical: loc, image: enOgImage,
      h1: p.h1 && p.h1.en, paragraphs: (p.intro && p.intro.en) || [], blocks, nav: navEn, related: p.path === '/features/' ? links.forFeatures(landingEn, cfg.pages, EN_PREFIX) : null,
      jsonld: { '@context': 'https://schema.org', '@graph': graph },
      alternates: { ko: origin + p.path, en: loc },
    });
    out.push({
      rel: path.join('en', p.path.replace(/^\/|\/$/g, ''), 'index.html').replace(/\/index\.html$/, '/index.html'),
      html: html.replace('<html lang="en">', '<html lang="en" data-seo-generated="1">'),
    });
  }

  // ② 인사이트 글 — 위키와 같은 글이면 **대표 주소는 여기** (중복 페이지 방지)
  const blogSlugs = new Set();
  for (const a of blog) {
    blogSlugs.add(a.slug);
    const loc = `${origin}/insights/${encodeURIComponent(a.slug)}/`;
    const desc = a.summary_ko || blocksToParagraphs(a.body_ko, 'ko', 160)[0] || '';
    const st = articleStructure(a.body_ko);
    urls.push({ loc, lastmod: isoDate(a.updatedAt || a.blog_published_at), changefreq: 'monthly', priority: '0.6' });
    out.push({
      rel: path.join('insights', a.slug, 'index.html'),
      html: renderPage(template, {
        title: `${a.title_ko} | PlanQ`, description: desc, url: loc, canonical: loc, ogType: 'article',
        image: insightOgImageUrl(a), related: links.forArticle(a.slug, landing, cfg.pages),
        alternates: enOk(a) ? { ko: loc, en: `${origin}/en/insights/${encodeURIComponent(a.slug)}/` } : null,
        h1: a.title_ko, paragraphs: [a.summary_ko, ...blocksToParagraphs(a.body_ko)].filter(Boolean), nav,
        blocks: [...(a.summary_ko ? [{ tag: 'p', text: a.summary_ko }] : []), ...st.blocks],
        jsonld: { '@context': 'https://schema.org', '@graph': [
          ent.org,
          ...(st.faq.length ? [faqLd(st.faq)] : []),
          { '@type': 'Article', headline: a.title_ko, description: desc, url: loc, inLanguage: 'ko', datePublished: a.blog_published_at, dateModified: a.updatedAt, author: org, publisher: org },
          ...(a.marketing_video_id && videoById.has(a.marketing_video_id) ? [(() => { const v = MV.videoJsonLd(videoById.get(a.marketing_video_id)); delete v['@context']; return v; })()] : []),
          breadcrumb(origin, [{ name: 'PlanQ', path: '/' }, { name: '인사이트', path: '/insights/' }, { name: a.title_ko, path: `/insights/${encodeURIComponent(a.slug)}/` }]),
        ] },
      }).replace('<html lang="ko">', '<html lang="ko" data-seo-generated="1">'),
    });
  }

  // ③ 위키 글 (게스트 공개분만)
  for (const a of wiki) {
    const own = `${origin}/guide/a/${encodeURIComponent(a.slug)}/`;
    const canonical = blogSlugs.has(a.slug) ? `${origin}/insights/${encodeURIComponent(a.slug)}/` : own;
    const desc = a.summary_ko || blocksToParagraphs(a.body_ko, 'ko', 160)[0] || '';
    const st = articleStructure(a.body_ko);
    if (canonical === own) urls.push({ loc: own, lastmod: isoDate(a.updatedAt), changefreq: 'monthly', priority: '0.5' });
    out.push({
      rel: path.join('guide', 'a', a.slug, 'index.html'),
      html: renderPage(template, {
        title: `${a.title_ko} | 도움말 — PlanQ`, description: desc, url: own, canonical, ogType: 'article', related: links.forGuide(catSlug.get(a.category_id), landing, cfg.pages),
        alternates: enOk(a) ? { ko: own, en: `${origin}/en/guide/a/${encodeURIComponent(a.slug)}/` } : null,
        h1: a.title_ko, paragraphs: [a.summary_ko, ...blocksToParagraphs(a.body_ko)].filter(Boolean), nav,
        blocks: [...(a.summary_ko ? [{ tag: 'p', text: a.summary_ko }] : []), ...st.blocks],
        jsonld: { '@context': 'https://schema.org', '@graph': [
          // 같은 글이 인사이트에 있으면 FAQ 는 대표 주소(인사이트) 한 곳에만 — 중복 FAQ 는 검색엔진이 싫어한다
          ...(st.faq.length && canonical === own ? [faqLd(st.faq)] : []),
          ent.org,
          { '@type': 'TechArticle', headline: a.title_ko, description: desc, url: canonical, inLanguage: 'ko', dateModified: a.updatedAt, publisher: org },
          breadcrumb(origin, [{ name: 'PlanQ', path: '/' }, { name: '도움말', path: '/guide/' }, { name: a.title_ko, path: `/guide/a/${encodeURIComponent(a.slug)}/` }]),
        ] },
      }).replace('<html lang="ko">', '<html lang="ko" data-seo-generated="1">'),
    });
  }

  // ②-en·③-en 영어 인사이트·도움말 글 (2026-12-08) — 영어 본문이 있는 글만, 한국어 글과 hreflang 짝
  const enArts = buildEnglishArticles({ origin, enOgImage, template, renderPage, breadcrumb, faqLd, articleStructure, blocksToParagraphs,
    isoDate, blog, wiki, blogSlugSet, navEn, ent, org, MV, videoById,
    relatedArticle: (a) => links.forArticle(a.slug, landingEn, cfg.pages, EN_PREFIX), relatedGuide: (a) => links.forGuide(catSlug.get(a.category_id), landingEn, cfg.pages, EN_PREFIX) });
  out.push(...enArts.out); urls.push(...enArts.urls);

  // 공개 회사 페이지·회사 찾기(2026-11-20 · docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §8) — 공개를 켜고 승인된 워크스페이스만.
  //   같은 목록 파일에 실리므로 공개를 끄면 다음 생성에서 «자기가 만든 파일» 로 지워진다(끄는 요청은 즉시 지운다).
  try {
    const ws = await require('./seoWorkspacePages').buildWorkspacePages({ origin, template, renderPage, breadcrumb });
    out.push(...ws.out); urls.push(...ws.urls);
  } catch (e) { if (log && log.warn) log.warn('[seo-artifacts] workspace pages failed', e.message); }

  // 슬러그에 경로 문자가 섞이면 쓰지 않는다(빌드 폴더 밖으로 나가지 않게)
  const safe = out.filter((o) => {
    const abs = path.resolve(dir, o.rel);
    return abs.startsWith(path.resolve(dir) + path.sep) && !o.rel.split(path.sep).includes('..');
  });
  for (const o of safe) writeAtomic(path.join(dir, o.rel), o.html, { gz: true });

  // 본문 지문(IndexNow 가 바뀐 주소만 보내는 근거) · 한국어 전용 사이트맵 · RSS — services/seoFeeds.js
  //   사이트맵과 같은 목록·같은 대표 주소를 쓴다 — 서로 다른 주소를 가리키면 중복 색인이 된다.
  const htmlByLoc = new Map(safe.map((o) => [`${origin}/${o.rel.split(path.sep).map(encodeURIComponent).join('/').replace(/index\.html$/, '')}`, o.html]));
  const listed = urls.filter((u) => htmlByLoc.has(u.loc)).map((u) => ({ loc: u.loc, html: htmlByLoc.get(u.loc) }));
  const prints = seoFeeds.updateFingerprints(dir, listed, writeAtomic);
  // sitemap.xml — 글은 고친 날, 정적 페이지는 글자가 실제로 바뀐 날(지문). 배포한 날을 쓰지 않는다
  const lastmodOf = (u) => u.lastmod || (u.page ? seoFeeds.pageLastmod(prints, u.loc) : undefined);
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${esc(u.loc)}</loc>${lastmodOf(u) ? `<lastmod>${lastmodOf(u)}</lastmod>` : ''}${u.changefreq ? `<changefreq>${u.changefreq}</changefreq>` : ''}${u.priority ? `<priority>${u.priority}</priority>` : ''}</url>`),
    '</urlset>', ''].join('\n');
  writeAtomic(path.join(dir, 'sitemap.xml'), xml, { gz: true });

  const koEntries = seoFeeds.koreanEntries({ origin, staticPaths: cfg.pages.filter((p) => !p.noPrerender && !p.noindex).map((p) => p.path), blog, wiki, blogSlugSet })
    .filter((e) => htmlByLoc.has(e.loc));
  writeAtomic(path.join(dir, 'sitemap-ko.xml'), seoFeeds.buildKoreanSitemap(koEntries, prints), { gz: true });
  const rss = seoFeeds.buildRss({ origin, blog, wiki, blogSlugSet, articleStructure });
  writeAtomic(path.join(dir, 'rss.xml'), rss.xml, { gz: true });

  // 지난번에 만들었는데 이번엔 없는 페이지 — 비공개로 바뀌었거나 지운 글. **자기가 만든 파일만** 지운다.
  let removed = 0;
  const manifestPath = path.join(dir, MANIFEST);
  let prev = [];
  try { prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8')).files || []; } catch { prev = []; }
  const now = new Set(safe.map((o) => o.rel));
  for (const rel of prev) {
    if (now.has(rel)) continue;
    const abs = path.resolve(dir, rel);
    if (!abs.startsWith(path.resolve(dir) + path.sep) || path.basename(abs) !== 'index.html') continue;
    try {
      const txt = fs.readFileSync(abs, 'utf8');
      if (!txt.includes('data-seo-generated')) continue;   // 우리가 만든 것이 아니면 손대지 않는다
      fs.unlinkSync(abs); removed++;
      try { fs.unlinkSync(`${abs}.gz`); } catch { /* 압축본 없음 */ }
      // ★ 빈 상위 폴더를 `dir` 까지 거슬러 지운다 (2026-09-25).
      //   잎만 지우면 `wiki/`·`wiki/a/` 같은 **빈 폴더가 남고 nginx 는 빈 디렉터리에 403** 을 낸다
      //   (운영 실측: 빈 `/sounds/` → 403). 개명으로 경로가 바뀔 때 옛 주소가 «없음» 이 아니라
      //   «금지» 로 보이는 것이 그 때문이다. 프런트 rsync 는 `--delete` 가 없어(2026-08-24 사고)
      //   우리가 지우지 않으면 영영 남는다.
      let up = path.dirname(abs);
      const root = path.resolve(dir);
      while (up.startsWith(root + path.sep)) {          // 생성물 경로 안에서만
        try { fs.rmdirSync(up); } catch { break; }      // 비어 있지 않으면 여기서 멈춘다
        up = path.dirname(up);
      }
    } catch { /* 이미 없음 */ }
  }
  writeAtomic(manifestPath, JSON.stringify({ generated_at: new Date().toISOString(), files: [...now] }, null, 2));

  const r = { ok: true, dir, pages: safe.length, sitemap_urls: urls.length, sitemap_ko_urls: koEntries.length, rss_items: rss.count, removed };
  if (log && log.log) log.log('[seo-artifacts]', JSON.stringify(r));
  return r;
}

module.exports = { generateSeoArtifacts, renderPage, blocksToParagraphs, frontendDir, _test: { sectionBlocks, faqPairs, articleStructure } };
