// canary-landing-type — 공개 페이지 글자가 «공개 페이지 글자 기준»(components/Landing/landingType.ts) 안에 있는가 (2026-12-30)
//
//   Irene 2026-12-29 «소제목이 너무 작은데 전체 기준이 잘못 된건가봐» — 앱 화면용 13·15px 를 홍보 페이지에 그대로 써서
//   36px 제목 바로 아래가 15px 였다. 코드 쪽은 가드 --category=landingtype 이 막고, 여기서는 «화면에 실제로 그려진 크기» 를 잰다.
//   ① 그려진 글자 크기가 전부 기준값(14·16·17·18·20·24·28·32·36·48)인가 ② 화면이 옆으로 넘치지 않는가
//   ③ 글자가 자기 칸 밖으로 나가거나 잘리지 않는가 ④ 같은 줄에 놓인 카드끼리 제목·본문 시작 높이가 같은가
//   대조군: LTYPE_CONTROL=1 — 카드 소제목을 15px 로 되돌린다. ①이 뒤집혀야 믿는다.
//   사진: LTYPE_SHOTS=<폴더> · 고르기: LTYPE_PATHS=/security/,/about/ · LTYPE_SIZE=390
const b = require('./lib/browser');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTROL = process.env.LTYPE_CONTROL === '1';
const SHOTS = process.env.LTYPE_SHOTS || '';
const SIZES = [['PC', 1440, 900], ['태블릿', 768, 1024], ['폰', 390, 844]].filter((s) => !process.env.LTYPE_SIZE || String(s[1]) === process.env.LTYPE_SIZE);
const ALLOWED = [14, 16, 17, 18, 20, 24, 28, 32, 36, 48];
// 다른 껍데기를 쓰는 공개 주소(도움말·처리방침·약관·앱 내려받기)는 이 기준의 대상이 아니다
const OTHER_SHELL = /^\/(guide|privacy|terms|app)\/?$/;
const PAGES = require('../../dev-frontend/public/seo-pages.json');
function paths() {
  if (process.env.LTYPE_PATHS) return process.env.LTYPE_PATHS.split(',');
  const s = new Set();
  JSON.stringify(PAGES, (k, v) => { if (k === 'path' && typeof v === 'string' && v.startsWith('/')) s.add(v); return v; });
  const ko = [...s].filter((p) => !OTHER_SHELL.test(p) && !p.startsWith('/en/'));
  ko.push('/directory/');
  return ko.flatMap((p) => [p, `/en${p}`]);
}

const scan = (allowed) => {
  const root = document.getElementById('root');
  const off = {}; const spill = []; const uneven = [];
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden'; };
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim(); const el = n.parentElement;
    if (!text || !el || !seen(el) || el.closest('[id="seo-prerender"], svg, script, style, [aria-hidden="true"]')) continue;
    const px = Math.round(parseFloat(getComputedStyle(el).fontSize) * 100) / 100;
    if (!allowed.includes(px)) (off[px] = off[px] || []).push(text.slice(0, 24));
    const rg = document.createRange(); rg.selectNodeContents(n);
    const r = rg.getBoundingClientRect(); const box = el.closest('button, a, li, p, h1, h2, h3, div, span'); const c = box.getBoundingClientRect();
    if (r.right > innerWidth + 1 && !el.closest('[data-scroll-x]')) {
      let p = el, scroll = false; while (p && p !== root) { if (/(auto|scroll)/.test(getComputedStyle(p).overflowX)) scroll = true; p = p.parentElement; }
      if (!scroll) spill.push(`화면 밖 «${text.slice(0, 24)}»`);
    } else if (r.right > c.right + 2 && c.width > 20) spill.push(`칸 밖 ${Math.round(r.right - c.right)}px «${text.slice(0, 24)}»`);
    else if (box.scrollHeight > box.clientHeight + 4 && getComputedStyle(box).overflowY === 'hidden' && !/-webkit-box/.test(getComputedStyle(box).display) && box.clientHeight > 0) spill.push(`잘림 «${text.slice(0, 24)}»`);
  }
  // 같은 줄 카드: 격자의 자식 가운데 h3 를 가진 것 — 제목 시작 · 바로 아래 글 시작
  document.querySelectorAll('#root *').forEach((g) => {
    if (getComputedStyle(g).display !== 'grid') return;
    const rows = {};
    [...g.children].forEach((c) => { const h = c.querySelector('h3'); if (!h || !seen(h) || c.querySelectorAll('h3').length > 1) return; const t = Math.round(c.getBoundingClientRect().top); (rows[t] = rows[t] || []).push([c, h]); });
    Object.values(rows).filter((v) => v.length > 1).forEach((v) => {
      const hs = v.map(([, h]) => Math.round(h.getBoundingClientRect().top));
      if (Math.max(...hs) - Math.min(...hs) > 2) uneven.push(`제목 시작 ${Math.max(...hs) - Math.min(...hs)}px «${v[0][1].textContent.slice(0, 16)}»`);
      const ps = v.map(([, h]) => { const s = h.nextElementSibling; return s ? Math.round(s.getBoundingClientRect().top) : null; }).filter((x) => x !== null);
      if (ps.length > 1 && Math.max(...ps) - Math.min(...ps) > 2) uneven.push(`본문 시작 ${Math.max(...ps) - Math.min(...ps)}px «${v[0][1].textContent.slice(0, 16)}»`);
    });
  });
  return { off, spill: [...new Set(spill)], uneven, wide: document.documentElement.scrollWidth - innerWidth, chars: root.innerText.length };
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  let browser = null;
  const t0 = Date.now();
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  try {
    for (const [tag, w, h] of SIZES) {
      const order = paths(); const done = {};
      // 메모리 자리표 상자(1,950MB) 안에서 — 창은 둘씩, 한 장 재면 닫고, 12장마다 브라우저를 새로 연다(3창·한 브라우저로는 상자에 닿아 죽었다)
      const one = async (p) => {
        const page = await browser.newPage();
        await page.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 700 });
        await page.goto(b.BASE + p, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
        await page.waitForSelector('#root main h1, #root h1:not(#seo-prerender h1)', { timeout: 20000 }).catch(() => null);
        // 스크롤로 나타나는 구역을 다 펼친 모양으로 잰다(나타나는지 자체는 --suite landingreveal 몫)
        await page.addStyleTag({ content: '#root *{transition:none!important}.reveal{opacity:1!important;transform:none!important;transition:none!important}' + (CONTROL ? '#root h3{font-size:15px!important}' : '') }).catch(() => null);
        await page.waitForNetworkIdle({ idleTime: 300, timeout: 6000 }).catch(() => null);
        await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => null);
        await sleep(200);
        const r = await page.evaluate(scan, ALLOWED);
        const off = Object.entries(r.off).map(([k, v]) => `${k}px×${v.length}(${v[0]})`);
        const bad = [off.length && `기준 밖 ${off.join(' · ')}`, r.wide > 1 && `옆으로 ${r.wide}px`, r.spill.length && r.spill.slice(0, 6).join(' · '), r.uneven.length && r.uneven.slice(0, 6).join(' · '), r.chars < 200 && `본문 ${r.chars}자`].filter(Boolean);
        done[p] = [bad.length === 0, bad.join(' | ') || `${r.chars}자`];
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${w}${p.replace(/\//g, '_')}.png`, fullPage: true }).catch(() => null);
        await page.close().catch(() => null);
      };
      for (let i = 0; i < order.length; i += 12) {
        browser = (await b.launch()).browser;
        const todo = order.slice(i, i + 12);
        const worker = async () => { for (let p = todo.shift(); p; p = todo.shift()) await one(p); };
        await Promise.all([worker(), worker()]);
        await browser.close().catch(() => null); browser = null;
      }
      console.error(`  ${tag} ${order.length}쪽 ${Math.round((Date.now() - t0) / 1000)}초`);
      order.forEach((p) => push(`${tag} ${p}`, ...(done[p] || [false, '재지 못함'])));
    }
  } catch (e) { push('실행', false, e.message); } finally { if (browser) await browser.close().catch(() => null); }
  return results;
}
module.exports = { run };
if (require.main === module) run().then((rs) => { rs.forEach((r) => console.log(r.fail ? '✗' : '✓', r.name, '—', r.details.join(' '))); const f = rs.filter((r) => r.fail).length; console.log(`검사 ${rs.length} · 실패 ${f}`); process.exit(f ? 1 : 0); });
