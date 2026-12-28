// canary-brochure — 소개자료 PDF 내려받기 (2026-12-24, docs/BROCHURE_DESIGN.md)
//   재는 것: 공개 주소(비로그인 200·열기·404·머리말) · PDF 구조(12쪽·5MB 이하·자리표시 0·요금 = plans.js) ·
//            /brochure 3폭 × ko·en(보이나·넘침·단추·언어 바꾸기) · 들어가는 길(홈·기능·요금제·바닥글).
//   대조군: BROCHURE_CONTROL=1 — 11쪽짜리 PDF 와 숨긴 단추로 판정이 뒤집히는지.
const fs = require('fs'); const os = require('os'); const path = require('path');
const { execFileSync } = require('child_process');
const b = require('./lib/browser');
const CONTROL = process.env.BROCHURE_CONTROL === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { PLANS } = require('../../dev-backend/config/plans');

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brochure-')); let browser = null;
  try {
    const meta = (await (await fetch(`${b.BASE}/api/platform/brochure`)).json()).data;
    for (const lang of ['ko', 'en']) {
      const r = await fetch(`${b.BASE}/api/platform/brochure/${lang}`); const buf = Buffer.from(await r.arrayBuffer());
      const h = (k) => r.headers.get(k) || '';
      push(`${lang} · 비로그인 내려받기`, r.status === 200 && h('content-type').includes('application/pdf') && h('content-disposition').startsWith('attachment') && h('x-robots-tag') === 'noindex' && buf.length === meta[lang].bytes, `${r.status} ${buf.length}B ${h('content-disposition').slice(0, 60)}`);
      const v = await fetch(`${b.BASE}/api/platform/brochure/${lang}?view=1`); await v.arrayBuffer();
      push(`${lang} · 열어 보기`, (v.headers.get('content-disposition') || '').startsWith('inline'), v.headers.get('content-disposition'));
      const f = path.join(tmp, `${lang}.pdf`); fs.writeFileSync(f, buf);
      if (CONTROL) { execFileSync('pdfseparate', ['-l', '11', f, path.join(tmp, `${lang}-%02d.pdf`)]); execFileSync('pdfunite', [...fs.readdirSync(tmp).filter((x) => x.startsWith(`${lang}-`)).sort().map((x) => path.join(tmp, x)), f]); }
      const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f]).toString())[1]);
      const text = execFileSync('pdftotext', ['-layout', f, '-']).toString();
      const price = ['basic', 'pro'].map((c) => (lang === 'ko' ? `${PLANS[c].price_monthly.KRW.toLocaleString('en-US')}원` : `$${PLANS[c].price_monthly.USD}`));
      push(`${lang} · PDF 12쪽 · 5MB 이하 · 자리표시 0 · 요금 = plans.js`, pages === 12 && buf.length < 5 * 1024 * 1024 && !text.includes('{{') && price.every((p) => text.includes(p)), `${pages}쪽 ${price.join(' ')} ${price.map((p) => text.includes(p))}`);
    }
    for (const bad of ['jp', '__proto__', '..%2Fmanifest.json', 'KO']) { const r = await fetch(`${b.BASE}/api/platform/brochure/${bad}`); push(`없는 언어 ${bad} → 404`, r.status === 404, r.status); }

    browser = (await b.launch()).browser;
    for (const [w, base] of [[390, ''], [820, ''], [1440, ''], [390, '/en'], [1440, '/en']]) {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
      await page.setViewport({ width: w, height: w < 700 ? 844 : 1000 });
      if (!base) await page.evaluateOnNewDocument(() => { try { localStorage.setItem('i18nextLng', 'ko'); } catch { /* */ } });   // 시험 크롬은 영어다
      await page.goto(`${b.BASE}${base}/brochure`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="brochure-download"]', { timeout: 15000 }).catch(() => {}); await sleep(500);
      if (CONTROL) await page.addStyleTag({ content: '[data-testid="brochure-download"]{visibility:hidden!important}' });
      const s = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="brochure-download"]'); if (!el) return { vis: false };
        el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { vis: !!hit && el.contains(hit), href: el.getAttribute('href'), over: document.documentElement.scrollWidth - innerWidth, toc: document.querySelectorAll('[data-testid="brochure-toc"] li').length,
          raw: /brochurePage\.|brochure\.pages|\{\{/.test(document.body.innerText), info: document.querySelector('[data-testid="brochure-info"]').innerText };
      });
      const lang = base ? 'en' : 'ko';
      push(`${w}px ${lang} · 단추 보임 · 파일 언어 · 넘침 0 · 목록 12`, s.vis && s.href?.includes(`/brochure/${lang}?`) && s.over <= 0 && s.toc === 12 && !s.raw, JSON.stringify(s));
      const other = base ? 'ko' : 'en'; await page.click(`[data-testid="brochure-lang-${other}"]`); await sleep(200);
      const href = await page.$eval('[data-testid="brochure-download"]', (e) => e.getAttribute('href'));
      push(`${w}px ${lang} · 파일 언어 바꾸기`, href.includes(`/brochure/${other}?`), href);
      if (process.env.BROCHURE_SHOT) { await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(process.env.BROCHURE_SHOT, `page-${lang}-${w}.png`), fullPage: true }); }
      await ctx.close();
    }
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport({ width: 390, height: 844 });
    for (const [p, sel] of [['/', '[data-testid="home-brochure-link"]'], ['/features', '[data-testid="features-brochure-link"]'], ['/pricing', '[data-testid="pricing-brochure-link"]'], ['/about', 'footer a[href="/brochure/"]']]) {
      await page.goto(`${b.BASE}${p}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector(sel, { timeout: 15000 }).catch(() => {}); await sleep(600);
      const at = await page.evaluate(async (q) => { const e = document.querySelector(q); if (!e) return 'no link'; e.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 900)); const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); if (!h || !e.contains(h)) return 'covered'; e.click(); await new Promise((r2) => setTimeout(r2, 900)); return location.pathname; }, sel);
      push(`들어가는 길 ${p}`, at === '/brochure/', at);
    }
    await ctx.close();
  } catch (e) { push('실행', false, e.stack || e.message); } finally { if (browser) await browser.close().catch(() => {}); fs.rmSync(tmp, { recursive: true, force: true }); }
  return results;
}
module.exports = { name: 'brochure', run };
