// scripts/generate-og-default.js
//
// PlanQ 기본 OG 썸네일 (1200×630) 생성. puppeteer 로 HTML 렌더 → PNG screenshot.
// dev-frontend/public/og-default.png 로 저장. SNS 공유 표준 사이즈.
//
// 사용: node scripts/generate-og-default.js        → og-default.png (한국어 슬로건)
//       node scripts/generate-og-default.js --en   → og-default-en.png (영어 공개 페이지 /en/… 의 SNS 미리보기)
//   2026-12-08 — 영어 페이지가 «일이 일이 되지 않게, 플랜큐» 이미지를 내보내던 것. 영어판은 로고(글자 없는 SVG) + 영어 슬로건.

const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const EN = process.argv.includes('--en');
const PUB = path.join(__dirname, '..', '..', 'dev-frontend', 'public');
const OUT = path.join(PUB, EN ? 'og-default-en.png' : 'og-default.png');
const SLOGAN_SVG = path.join(PUB, EN ? 'planQ_color.svg' : 'planQ-slogan_color.svg');
// 영어 슬로건은 seo-pages.json 홈 h1.en(«PlanQ — Work that works»)과 같은 말
const EN_SLOGAN = 'Work that works.';

const slogan = fs.readFileSync(SLOGAN_SVG, 'utf8');

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body {
    display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    background: linear-gradient(135deg, #F0FDFA 0%, #FFFFFF 60%, #FEF3F4 100%);
    font-family: -apple-system, 'Pretendard', 'Apple SD Gothic Neo', system-ui, sans-serif;
  }
  /* #191 — 로고(슬로건 포함 SVG)만 중앙에. "수익성 엔진" 태그·하단 도메인 제거. */
  .logo { width: 820px; max-width: 84%; height: auto; }
  .logo svg { width: 100%; height: auto; display: block; }
  .slogan { margin-top: 56px; font-size: 76px; color: #919395; letter-spacing: -0.5px; }
</style></head><body>
  <div class="logo">${slogan}</div>${EN ? `\n  <div class="slogan">${EN_SLOGAN}</div>` : ''}
</body></html>`;

(async () => {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
    await page.setContent(HTML, { waitUntil: 'networkidle0' });
    await page.screenshot({ path: OUT, type: 'png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
    const stat = fs.statSync(OUT);
    console.log(`  wrote ${OUT} (${(stat.size/1024).toFixed(1)} KB)`);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
