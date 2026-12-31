// 공개 페이지 연결·구조화 데이터·사이트맵 검사 (2026-12-31 · docs/seo/multisite-2026-12-28/02-PLANQ-FIX-PLAN.md 4절 2단계).
//   개발 DB 로 임시 폴더에 만들고 본다. 사용: node scripts/check-seo-links.js   (빌드가 한 번 있어야 한다)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sequelize } = require('../config/database');
const { generateSeoArtifacts } = require('../services/seoArtifacts');
const links = require('../services/contentLinks');
const cfg = require('../config/contentLinks.json');

const SRC = path.join(__dirname, '../../dev-frontend');
const BUILD = path.join(__dirname, '../../dev-frontend-build');
let fail = 0;
const ok = (name, cond, note = '') => { if (!cond) fail += 1; console.log(`${cond ? '✅' : '❌'} ${name}${note !== '' ? ` — ${note}` : ''}`); };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-links-'));
  try {
    const pristine = path.join(BUILD, 'index.template.html');
    fs.copyFileSync(fs.existsSync(pristine) ? pristine : path.join(BUILD, 'index.html'), path.join(dir, 'index.html'));
    fs.copyFileSync(path.join(SRC, 'public/seo-pages.json'), path.join(dir, 'seo-pages.json'));
    for (const l of ['ko', 'en']) fs.cpSync(path.join(SRC, `public/locales/${l}`), path.join(dir, `locales/${l}`), { recursive: true });
    const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
    const file = (p) => path.join(p.replace(/^\/|\/$/g, ''), 'index.html');
    const has = (p) => fs.existsSync(path.join(dir, file(p)));
    const hrefs = (html, re = /<main id="seo-prerender"[\s\S]*?<\/main>/) => [...((html.match(re) || [''])[0]).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    const related = (html) => hrefs(html, /<main id="seo-prerender"[\s\S]*?<nav aria-label="related">[\s\S]*?<\/nav>/).filter((h) => (html.match(/<nav aria-label="related">[\s\S]*?<\/nav>/) || [''])[0].includes(h));
    const graph = (html) => { const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/); return m ? JSON.parse(m[1])['@graph'] : null; };

    const r = await generateSeoArtifacts({ dir, log: null });
    ok('생성', r.ok, JSON.stringify(r));
    const files = JSON.parse(read('.seo-generated.json')).files;

    // 사이트맵 lastmod
    const rows = [...read('sitemap.xml').matchAll(/<url>[\s\S]*?<\/url>/g)].map((m) => m[0]);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    ok('사이트맵 — lastmod 없는 줄 0', rows.length > 100 && rows.every((x) => /<lastmod>\d{4}-\d\d-\d\d</.test(x)), rows.filter((x) => !x.includes('<lastmod>')).slice(0, 3).join(''));
    // 기록 시작일이 옛날이면 안 바뀐 페이지는 그날 그대로 · 바뀐 페이지만 오늘 (배포할 때마다 움직이지 않는다)
    const fpf = path.join(dir, '.seo-fingerprints.json'); const fp = JSON.parse(fs.readFileSync(fpf, 'utf8')); fp.since = '2026-01-02'; fs.writeFileSync(fpf, JSON.stringify(fp));
    const lp = path.join(dir, 'locales/ko/landing.json'); const keep = fs.readFileSync(lp, 'utf8'); const L = JSON.parse(keep); L.compareHub.sub += ' 시험'; fs.writeFileSync(lp, JSON.stringify(L));
    await generateSeoArtifacts({ dir, log: null });
    const mod = (p) => (read('sitemap.xml').match(new RegExp(`<loc>https://planq\\.kr${p}</loc><lastmod>([^<]+)`)) || [])[1];
    ok('사이트맵 — 글자가 바뀐 페이지만 오늘 · 나머지는 그대로', mod('/compare/') === today && mod('/pricing/') === '2026-01-02' && mod('/') === '2026-01-02', [mod('/compare/'), mod('/pricing/'), mod('/')].join(' '));
    fs.writeFileSync(lp, keep); await generateSeoArtifacts({ dir, log: null });

    // 비교 모음
    const ko = JSON.parse(keep); const pages = JSON.parse(read('seo-pages.json')).pages;
    const slugs = [...fs.readFileSync(path.join(SRC, 'src/pages/Landing/compareLinks.ts'), 'utf8').matchAll(/\['([a-z0-9-]+)', '(\w+)'\]/g)].map((m) => [m[1], m[2]]);
    for (const [pre, l] of [['', 'ko'], ['/en', 'en']]) {
      const h = read(file(`${pre}/compare/`)); const own = hrefs(h.replace(/<nav[\s\S]*?<\/nav>/g, ''));
      ok(`${pre}/compare/ — 낱장 ${slugs.length}개 링크(화면 목록과 같다)`, slugs.length === 7 && own.length === 7 && slugs.every(([s]) => own.includes(`${pre}/compare/${s}/`)), own.length);
      const g = graph(h); const c = g.find((x) => x['@type'] === 'CollectionPage'); const T = JSON.parse(read(`locales/${l}/landing.json`));
      ok(`${pre}/compare/ — 목록 구조화 데이터 7 · 경로`, c && c.mainEntity.itemListElement.length === 7 && g.some((x) => x['@type'] === 'BreadcrumbList'));
      const want = (pre ? [...slugs.slice(3), ...slugs.slice(0, 3)] : slugs).map(([s]) => `${pre}/compare/${s}/`);   // 화면 순서(compareLinks.ts: 국내 3 → 해외 4)
      ok(`${pre}/compare/ — 화면과 같은 순서(${pre ? '해외' : '국내'} 먼저)`, own.join() === want.join(), own[0]);
      ok(`${pre}/compare/ — 이름·한 줄 빈칸 0`, slugs.every(([, k]) => T.comparePages[k].short && T.compareHub.leads[k]));
      ok(`${pre} 비교 낱장 — 경로가 모음을 거친다`, slugs.every(([s]) => { const b = graph(read(file(`${pre}/compare/${s}/`))).find((x) => x['@type'] === 'BreadcrumbList'); return b.itemListElement.length === 3 && b.itemListElement[1].item === `https://planq.kr${pre}/compare/`; }));
    }

    // 이어서 보기 — 글자 빈칸 0 · 가리키는 페이지가 실제로 만들어졌나 · 기능 자리(#)가 화면에 있나
    const fsrc = fs.readFileSync(path.join(SRC, 'src/pages/Landing/FeaturesPage.tsx'), 'utf8'); const q = [...fsrc.match(/const QSERIES = \[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => `q-${m[1]}`);
    const anchors = new Set([...q, ...[...fsrc.matchAll(/<Group id="([\w-]+)"/g)].map((m) => m[1])]);
    let n = 0; const bad = [];
    for (const f of files) {
      const h = read(f); const nav = (h.match(/<nav aria-label="related">[\s\S]*?<\/nav>/) || [''])[0]; if (!nav) continue;
      for (const m of nav.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)) {
        n += 1; const u = m[1].replace(/&amp;/g, '&'); const [p, hash] = u.split('#'); const base = p.split('?')[0];
        if (!m[2].trim() || m[2].includes('{{') || /undefined/.test(m[2]) || !has(base) || (hash && !anchors.has(hash)) || f.startsWith('en/') !== u.startsWith('/en/')) bad.push(`${f} → ${u} «${m[2]}»`);
      }
    }
    ok('이어서 보기 — 빈 글자·없는 주소·없는 자리·언어 어긋남 0', n > 300 && !bad.length, `${n}개 ${bad.slice(0, 5).join(' | ')}`);
    ok('의도형 글 8개 — 기능·비교·시작 3개씩', cfg.insightsFirst.every((s) => related(read(file(`/insights/${s}/`))).length === 3));
    const guides = files.filter((f) => /^guide\/a\//.test(f));
    ok('도움말 글 전부 — 기능으로 가는 길 1개', guides.length > 80 && guides.every((f) => /<nav aria-label="related"><a href="\/features\//.test(read(f))), guides.length);
    ok('기능 페이지 — 글·쓰는 법 링크', related(read('features/index.html')).length === Object.values(cfg.features).reduce((a, v) => a + (v.article ? 2 : 1), 0));
    const list = hrefs(read('insights/index.html').replace(/<nav[\s\S]*?<\/nav>/g, '')).filter((h) => h.startsWith('/insights/'));
    const firstUpdate = list.findIndex((h) => h.includes('/update-')); const lastOther = list.reduce((a, h, i) => (h.includes('/update-') ? a : i), -1);
    ok('인사이트 목록 — 의도형 8개가 맨 앞 · 업데이트가 맨 뒤(지워지지 않음)', cfg.insightsFirst.every((s, i) => list[i] === `/insights/${s}/`) && firstUpdate > 8, `첫 업데이트 ${firstUpdate} · 마지막 다른 글 ${lastOther} · 전체 ${list.length}`);
    ok('정렬 — 입력을 바꾸지 않는다', (() => { const a = [{ slug: 'x', blog_category: 'updates', blog_published_at: 2 }, { slug: 'agency-workflow', blog_published_at: 1 }]; const b = links.sortInsights(a); return a[0].slug === 'x' && b[0].slug === 'agency-workflow'; })());

    // 구조화 데이터 — 전부 읽히고, 같은 이름 구분·기능 목록이 있다
    let broken = 0; let noDis = 0; let orgs = 0;
    for (const f of files) { let g; try { g = graph(read(f)); } catch { broken += 1; continue; } if (!g) continue; const o = g.filter((x) => x['@id'] === 'https://planq.kr/#org' && x['@type'] === 'Organization'); if (o.length) { orgs += 1; if (o.length > 1 || !o[0].disambiguatingDescription || /[가-힣]/.test(o[0].disambiguatingDescription) === f.startsWith('en/')) noDis += 1; } }
    ok('구조화 데이터 — 오류 0 · 운영사마다 «다른 Planq 아님»(페이지 언어로)', !broken && orgs > 100 && !noDis, `운영사 ${orgs} · 빠짐 ${noDis} · 오류 ${broken}`);
    const app = graph(read('index.html')).find((x) => x['@type'] === 'SoftwareApplication'); const appEn = graph(read('en/index.html')).find((x) => x['@type'] === 'SoftwareApplication');
    ok('앱 기능 목록 — ko/en 같은 수 · 없는 기능 0', app.featureList.length === appEn.featureList.length && app.featureList.length >= 8 && !/전자결재|메일 발급|ERP|그룹웨어/.test(app.featureList.join()), app.featureList.length);
    ok('lab·entry 를 같은 회사로 적지 않는다', !/"sameAs":\[[^\]]*(lab|entry)\.planq\.kr/.test(files.map(read).join('')));

    // 우리를 그룹웨어라 부르지 않는다(D128) · 서비스 페이지 lab 글
    ok('«PlanQ 그룹웨어» 0', !files.some((f) => /PlanQ (그룹웨어 ·|그룹웨어·|groupware)/.test(read(f).replace(/Is PlanQ groupware\?/g, ''))));
    ok('업무체계 설계 — lab 글 2개(한국어만)', ['what-is-operating-system', 'flow-before-tools'].every((s) => read('service/index.html').includes(`https://lab.planq.kr/${s}/`)) && !read('en/service/index.html').includes('lab.planq.kr') && ko.labLinks.items.os.title);
    ok('비교 낱장 문구 키 — seo-pages 와 화면이 같다', slugs.every(([s, k]) => pages.find((p) => p.path === `/compare/${s}/`)?.sections[0] === `comparePages.${k}`));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); await sequelize.close(); }
  console.log(fail ? `\n실패 ${fail}` : '\n모두 통과');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
