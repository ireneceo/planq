#!/usr/bin/env node
// 맥 앱 아이콘 build/icon-mac.png (1024×1024) — 애플 macOS 아이콘 격자 그대로 만든다(2026-12-07).
//   까닭: build/icon.png 는 투명 바탕의 Q 모양뿐이다. macOS 26(Tahoe)은 둥근 사각형 모양이 아닌 옛 아이콘을
//   회색 둥근 상자 안에 작게 넣어 보여 준다(Irene «맥에서 설치했더니 아이콘이 네모로 라운드박스 안으로 들어가»).
//   → 1024 캔버스 가운데 824×824 흰 둥근 사각형(모서리 ≈ 22.4%)을 꽉 채우고, 그 안에 iOS 앱 아이콘과 같은 비율로 Q 를 둔다.
//     바깥 100px 여백은 애플 격자 몫(독·런치패드에서 다른 앱과 같은 크기) — 그림자는 그 여백 안.
//   윈도우·트레이는 그대로 build/icon.png. 아이콘이 바뀐 때만 다시 돌린다(결과 파일은 저장소에 넣어 둔다 — 맥 빌드 기계가 쓴다).
//   사용: node desktop/scripts/make-mac-icon.js   (서버 메모리 자리표 안에서 크롬을 잠깐 띄운다)
require('../../scripts/e2e/lib/mem-slot');
const fs = require('fs');
const path = require('path');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'icon-mac.png');
// 정본 그림 = iOS 앱 아이콘(흰 바탕 꽉 찬 1024) — 폰 앱과 같은 비율의 Q 가 된다
const SRC = path.join(ROOT, '..', 'dev-frontend', 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png');

(async () => {
  const src = 'data:image/png;base64,' + fs.readFileSync(SRC).toString('base64');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setContent('<html><body></body></html>');
    const b64 = await page.evaluate(async (src) => {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
      const C = 1024, S = 824, O = (C - S) / 2, R = Math.round(S * 0.2237);
      const c = document.createElement('canvas');
      c.width = C; c.height = C;
      const g = c.getContext('2d');
      const shape = () => { g.beginPath(); g.roundRect(O, O, S, S, R); g.closePath(); };
      // 그림자(애플 템플릿과 비슷하게 아래로 살짝) — 바깥 여백 안에서만
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.28)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
      shape(); g.fillStyle = '#ffffff'; g.fill();
      g.restore();
      // 둥근 사각형 안에 iOS 아이콘을 꽉 채워 그린다(흰 바탕 + Q)
      g.save(); shape(); g.clip();
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, O, O, S, S);
      g.restore();
      return c.toDataURL('image/png').split(',')[1];
    }, src);
    fs.writeFileSync(OUT, Buffer.from(b64, 'base64'));
    console.log(`[make-mac-icon] ${path.relative(process.cwd(), OUT)} 1024×1024`);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
