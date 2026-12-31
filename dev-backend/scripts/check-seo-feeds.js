// 네이버·IndexNow 용 파일 검사 (2026-12-28 · docs/seo/naver-2026-12-28). 개발 DB 로 임시 폴더에 만들고 본다 — 밖으로 보내지 않는다.
//   사용: node scripts/check-seo-feeds.js   (빌드가 한 번 있어야 한다)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sequelize } = require('../config/database');
const { generateSeoArtifacts } = require('../services/seoArtifacts');
const { channelUrls } = require('../services/seoFeeds');
const { run } = require('./indexnow-ping');
const { sourceOf, channelOf } = require('../services/adChannel');

const SRC = path.join(__dirname, '../../dev-frontend');
const BUILD = path.join(__dirname, '../../dev-frontend-build');
let fail = 0;
const ok = (name, cond, note = '') => { if (!cond) fail += 1; console.log(`${cond ? '✅' : '❌'} ${name}${note !== '' ? ` — ${note}` : ''}`); };
const ko = (s) => (s.match(/[가-힣]/g) || []).length;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-feeds-'));
  try {
    const pristine = path.join(BUILD, 'index.template.html');
    fs.copyFileSync(fs.existsSync(pristine) ? pristine : path.join(BUILD, 'index.html'), path.join(dir, 'index.html'));
    fs.copyFileSync(path.join(SRC, 'public/seo-pages.json'), path.join(dir, 'seo-pages.json'));
    for (const l of ['ko', 'en']) fs.cpSync(path.join(SRC, `public/locales/${l}`), path.join(dir, `locales/${l}`), { recursive: true });
    fs.readdirSync(path.join(SRC, 'public')).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f)).forEach((f) => fs.copyFileSync(path.join(SRC, 'public', f), path.join(dir, f)));
    const gen = () => generateSeoArtifacts({ dir, log: null });
    const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
    const r = await gen();
    ok('생성', r.ok, JSON.stringify(r));

    // 한국어 사이트맵
    const all = [...read('sitemap.xml').matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
    const kr = [...read('sitemap-ko.xml').matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
    ok('한국어 사이트맵 — 영어 0', kr.length > 50 && !kr.some((u) => /planq\.kr\/en\//.test(u)), kr.length);
    ok('한국어 사이트맵 — 전체 사이트맵 안의 주소만 · 겹침 0', kr.every((u) => all.includes(u)) && new Set(kr).size === kr.length);
    ok('한국어 사이트맵 — 홈이 처음 · 비교가 도움말보다 먼저', kr[0] === 'https://planq.kr/' && kr.findIndex((u) => u.includes('/compare/')) < kr.findIndex((u) => u.includes('/guide/a/')));
    ok('한국어 사이트맵 — 업데이트 10개 이하 · 영상 0', kr.filter((u) => u.includes('/insights/update-')).length <= 10 && !kr.some((u) => u.includes('/insights/video-')));

    // RSS
    const rss = read('rss.xml');
    const items = rss.split('<item>').slice(1);
    ok('RSS — 30개 이하 · 업데이트 5개 이하', items.length > 5 && items.length <= 30 && items.filter((i) => i.includes('/insights/update-')).length <= 5, items.length);
    ok('RSS — 모두 본문 있음', items.every((i) => ko((i.match(/<content:encoded>([\s\S]*)<\/content:encoded>/) || ['', ''])[1]) >= 50));

    // 빈 본문이던 두 페이지
    for (const p of ['service/diagnosis', 'service/check']) {
      const main = (read(`${p}/index.html`).match(/<main id="seo-prerender"[\s\S]*?<nav>/) || [''])[0];
      ok(`/${p}/ 본문 한글 300자 이상`, ko(main) >= 300, ko(main));
      const en = (read(`en/${p}/index.html`).match(/<main id="seo-prerender"[\s\S]*?<nav>/) || [''])[0];
      ok(`/en/${p}/ 한글 0`, ko(en) === 0 && en.length > 1000);
    }

    // PlanQ Lab 링크 — 화면과 검색용 본문이 같은 주소, 영어에는 없음
    const labSrc = fs.readFileSync(path.join(SRC, 'src/config/labLinks.ts'), 'utf8');
    const labUi = [...labSrc.matchAll(/\$\{LAB_URL\}([a-z0-9-]+\/)/g)].map((m) => `https://lab.planq.kr/${m[1]}`);
    ok('기능 3·업무체계 설계 2 Lab 글 — 화면 목록과 검색용 본문이 같다', labUi.length === 5 && labUi.every((u, i) => read(i < 3 ? 'features/index.html' : 'service/index.html').includes(`href="${u}"`)), labUi.length);
    ok('Lab 링크 — 한국어에만', read('index.html').includes('href="https://lab.planq.kr/"') && !read('en/features/index.html').includes('lab.planq.kr'));

    // IndexNow — 무엇을 보내나(보내는 함수를 가짜로)
    const sent = [];
    let naverStatus = 200;
    const post = async (t, urls) => { sent.push([t.includes('naver') ? 'naver' : 'indexnow', urls]); return t.includes('naver') ? naverStatus : 200; };
    const ping = async () => { sent.length = 0; await run({ dir, post }); return Object.fromEntries(sent); };
    const first = await ping();
    ok('IndexNow 첫 실행 — 제품·비교·글만', first.naver && first.naver.length >= 20 && first.naver.length <= 60 && !first.naver.some((u) => /\/en\/|\/guide\/a\/|update-/.test(u)), first.naver && first.naver.length);
    await gen();
    ok('IndexNow 안 바뀜 → 0번', Object.keys(await ping()).length === 0);
    // 새 빌드(청크 이름만 바뀜)
    fs.writeFileSync(path.join(dir, 'index.html'), read('index.template.html').replace(/\/assets\/index-[\w-]+\.js/g, '/assets/index-NEWHASH.js') + '<!-- new build -->');
    await gen();
    ok('IndexNow 새 빌드(글자 그대로) → 0번', Object.keys(await ping()).length === 0);
    // 글자 하나를 바꾸면 그 주소만(양성 대조군) + 네이버만 실패
    const fp0 = JSON.parse(read('.seo-fingerprints.json')); fp0.since = '2026-01-02'; fs.writeFileSync(path.join(dir, '.seo-fingerprints.json'), JSON.stringify(fp0));   // 기록 시작일 — 안 바뀐 페이지의 날짜
    const lp = path.join(dir, 'locales/ko/landing.json');
    const L = JSON.parse(fs.readFileSync(lp, 'utf8')); L.workCheckPage.stepsTitle += ' 시험'; fs.writeFileSync(lp, JSON.stringify(L));
    await gen(); naverStatus = 503;
    const one = await ping();
    ok('IndexNow 문구 하나 바꿈 → 그 주소 하나', JSON.stringify(one.naver) === '["https://planq.kr/service/check/"]', JSON.stringify(one));
    ok('바뀐 날이 사이트맵에 실림', /service\/check\/<\/loc><lastmod>(?!2026-01-02)/.test(read('sitemap-ko.xml')) && /service\/diagnosis\/<\/loc><lastmod>2026-01-02/.test(read('sitemap-ko.xml')));
    naverStatus = 200;
    const again = await ping();
    ok('네이버만 실패 → 네이버에만 다시', again.naver && again.naver.length === 1 && !again.indexnow);
    // 없어진 주소
    const fp = JSON.parse(read('.seo-fingerprints.json')); delete fp.pages['https://planq.kr/app/']; fs.writeFileSync(path.join(dir, '.seo-fingerprints.json'), JSON.stringify(fp));
    const gone = await ping();
    ok('없어진 주소도 알림', JSON.stringify(gone.naver) === '["https://planq.kr/app/"]');

    // 공식 채널
    const A = (provider, external_id, display_name, status = 'active', lang = 'ko') => ({ provider, external_id, display_name, status, lang });
    const ch = channelUrls([A('instagram', '1', '@planq.en', 'active', 'en'), A('youtube', 'UCTZOi140iEv1rX3YIe0B8zg', 'PlanQ'), A('instagram', '2', '@planq.kr', 'expired'), A('threads', '3', '@gone', 'revoked'), A('instagram', '4', 'PlanQ 한글')]);
    ok('공식 채널 — 끊은 것·모양 안 맞는 것 빼고 한국어 먼저', JSON.stringify(ch) === JSON.stringify(['https://www.youtube.com/channel/UCTZOi140iEv1rX3YIe0B8zg', 'https://www.instagram.com/planq.kr/', 'https://www.instagram.com/planq.en/']), ch.join(' '));
    const ld = JSON.parse(read('index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    ok('홈 구조화 데이터 — 운영사 하나 · 앱에는 채널 없음', ld['@graph'].filter((x) => x['@type'] === 'Organization').length === 1 && !/instagram|youtube/.test(JSON.stringify(ld['@graph'].find((x) => x['@type'] === 'SoftwareApplication'))));

    // 첫 실행 실패 → 다음에 핵심 + 그 사이 바뀐 것 모두
    fs.rmSync(path.join(dir, '.indexnow-sent.json')); naverStatus = 503;
    const f1 = await ping(); naverStatus = 200;
    const fp2 = JSON.parse(read('.seo-fingerprints.json')); const g = kr.find((u) => u.includes('/guide/a/')); fp2.pages[g].h = 'changed'; fs.writeFileSync(path.join(dir, '.seo-fingerprints.json'), JSON.stringify(fp2));
    const f2 = await ping();
    ok('첫 실행 실패 뒤 — 핵심과 그 사이 바뀐 도움말을 함께', f2.naver && f2.naver.length === f1.naver.length + 1 && f2.naver.includes(g) && f2.indexnow.length === 1, f2.naver && f2.naver.length);

    // 유입 이름
    const cases = { 'https://search.naver.com/x': 'naver', 'https://m.search.naver.com/': 'naver', 'https://www.naver.com/': 'naver', 'https://m.blog.naver.com/a/1': 'naver:blog', 'https://blog.naver.com/a': 'naver:blog',
      'https://cafe.naver.com/a': 'naver:cafe', 'https://mail.naver.com/': 'naver:etc', 'https://www.google.com/': 'google', 'https://lab.planq.kr/': 'lab', '': 'direct' };
    const bad = Object.entries(cases).filter(([u, w]) => sourceOf(u) !== w);
    ok('네이버 유입 갈래', !bad.length, bad.map(([u]) => `${u}→${sourceOf(u)}`).join(' '));
    const ch3 = (source, medium, referrer) => channelOf({ utm: { source, medium }, referrer });
    ok('블로그 표식 = 블로그에서 온 사람 한 줄 · 광고는 따로', ch3('naver_blog', 'referral', '') === 'naver:blog' && channelOf({ referrer: 'https://m.blog.naver.com/x' }) === 'naver:blog'
      && ch3('lab', 'referral', 'https://lab.planq.kr/a/') === 'lab' && ch3('naver', 'paid_search', '') === 'paid:naver' && ch3('threads', 'social', '') === 'utm:threads');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); await sequelize.close(); }
  console.log(fail ? `\n실패 ${fail}` : '\n모두 통과');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
