#!/usr/bin/env node
// 맥 앱 아이콘 build/PlanQ.icon — Icon Composer(애플 macOS 26 정식 아이콘) 묶음을 만든다(2026-12-15).
//   까닭: macOS 26(Tahoe)은 옛 .icns 만 든 앱을 «규격 밖 아이콘» 으로 보고 회색 둥근 판(아이콘 감옥) 안에 줄여 넣는다.
//     12-07 에는 투명 Q → 흰 둥근 사각형 PNG(그림자 포함)로 바꿨지만 그것도 .icns 라 회색 판이 한 겹 남았다
//     (Irene 12-15 «우리 아이콘봐. 왜 이래? 끝에 회색으로 나오잖아»).
//   → 바탕(흰색)은 icon.json 이 칠하고, 둥근 모양·그림자·유리 효과는 시스템이 그린다. 우리는 Q 한 장(투명 바탕)만 준다.
//     electron-builder 26.17 이 mac.icon 이 .icon 이면 actool(Xcode 26+)로 Assets.car(+ CFBundleIconName) 와
//     옛 맥용 icon.icns 를 둘 다 만든다(app-builder-lib/out/util/macosIconComposer.js).
//   Q 원본 = iOS 앱 아이콘(흰 바탕 꽉 찬 1024) — 흰색을 투명으로 빼서(color-to-alpha) 폰 앱과 같은 비율·위치의 Q 를 얻는다.
//   윈도우·트레이는 그대로 build/icon.png. 아이콘이 바뀐 때만 다시 돌린다(결과는 저장소에 넣어 둔다 — 맥 빌드 기계가 쓴다).
//   사용: node desktop/scripts/make-mac-icon.js   (서버 메모리 자리표 안에서 크롬을 잠깐 띄운다)
require('../../scripts/e2e/lib/mem-slot');
const fs = require('fs');
const path = require('path');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');

const ROOT = path.resolve(__dirname, '..');
const BUNDLE = path.join(ROOT, 'build', 'PlanQ.icon');
const SRC = path.join(ROOT, '..', 'dev-frontend', 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png');

// Icon Composer 형식 — 바탕 흰색 · 레이어 하나(Q) · 모든 플랫폼 같은 모양
const ICON_JSON = {
  fill: { solid: 'srgb:1.00000,1.00000,1.00000,1.00000' },
  groups: [
    {
      layers: [{ 'image-name': 'q.png', name: 'q' }],
      shadow: { kind: 'neutral', opacity: 0.5 },
      translucency: { enabled: false, value: 0.5 },
    },
  ],
  'supported-platforms': { circles: ['watchOS'], squares: 'shared' },
};

(async () => {
  const src = 'data:image/png;base64,' + fs.readFileSync(SRC).toString('base64');
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setContent('<html><body></body></html>');
    const out = await page.evaluate(async (src) => {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
      const C = 1024;
      const c = document.createElement('canvas');
      c.width = C; c.height = C;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, C, C);
      const d = g.getImageData(0, 0, C, C);
      const p = d.data;
      let opaque = 0;
      // 흰색 → 투명 (GIMP color-to-alpha 와 같은 식: 흰 바탕 위에 섞였던 색을 되돌린다 — 테두리 계단 없음)
      for (let i = 0; i < p.length; i += 4) {
        const a = Math.max(255 - p[i], 255 - p[i + 1], 255 - p[i + 2]) / 255;
        if (a <= 0) { p[i] = p[i + 1] = p[i + 2] = p[i + 3] = 0; continue; }
        for (let k = 0; k < 3; k++) p[i + k] = Math.round((p[i + k] - 255 * (1 - a)) / a);
        p[i + 3] = Math.round(a * 255 * (p[i + 3] / 255));
        if (p[i + 3] > 128) opaque++;
      }
      g.putImageData(d, 0, 0);
      // 가장자리 네 귀퉁이는 비어 있어야 한다(흰 바탕이 남으면 시스템 흰 바탕과 겹쳐 티가 안 나지만 어두운 모드에서 드러난다)
      const corner = [0, C - 1].flatMap((x) => [0, C - 1].map((y) => p[(y * C + x) * 4 + 3]));
      return { b64: c.toDataURL('image/png').split(',')[1], opaque, corner };
    }, src);
    if (out.corner.some((a) => a !== 0)) throw new Error(`귀퉁이가 투명이 아니다 ${out.corner}`);
    if (out.opaque < 10000) throw new Error(`Q 픽셀이 너무 적다 ${out.opaque}`);
    fs.rmSync(BUNDLE, { recursive: true, force: true });
    fs.mkdirSync(path.join(BUNDLE, 'Assets'), { recursive: true });
    fs.writeFileSync(path.join(BUNDLE, 'Assets', 'q.png'), Buffer.from(out.b64, 'base64'));
    fs.writeFileSync(path.join(BUNDLE, 'icon.json'), JSON.stringify(ICON_JSON, null, 2) + '\n');
    console.log(`[make-mac-icon] ${path.relative(process.cwd(), BUNDLE)} — Q 픽셀 ${out.opaque}`);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
