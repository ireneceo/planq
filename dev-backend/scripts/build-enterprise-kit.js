// 구축형 소개서(고객·파트너 공용 10쪽)와 파트너 제안서(13쪽) PDF 만들기 — 손으로만 돌린다 (2026-12-26 · docs/ENTERPRISE_SALES_KIT.md)
//   node dev-backend/scripts/build-enterprise-kit.js [내놓을 폴더=/opt/planq/logs/enterprise-kit]
//   연락처는 planq.kr 이 공개하는 회사 정보에서 읽는다. 하나라도 어긋나면 종료 1(그 파일은 «실패-…» 이름으로만 남는다).
const path = require('path');
const fs = require('fs');
process.chdir(path.join(__dirname, '..'));
require('dotenv').config({ quiet: true });
const { execFileSync } = require('child_process');
const sharp = require('sharp');
const QRCode = require('../../dev-frontend/node_modules/qrcode');
const { render, PAGES, PARTNER_PAGES } = require('../services/enterpriseKit/template');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'logs', 'enterprise-kit'));
const FRONT = path.join(__dirname, '..', '..', 'dev-frontend', 'public');
const SHOTS = { dashboard: { left: 0, top: 0, width: 1440, height: 900 }, talk: { left: 222, top: 42, width: 1218, height: 770 }, tasks: { left: 222, top: 42, width: 800, height: 600 } };
const svg = (f) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(FRONT, f)).toString('base64')}`;
const PARTNER_ONLY = /파트너 제안|표준안|파트너 몫|30%|20%|40%|2차 지원/;      // 고객용에 있으면 안 되는 말
const INTERNAL = /문턱|Fable|worktree|작업방|김미정|Irene(?!&)|\bB\d{1,2}\b|\bA\d\b|\{\{|undefined|\bnull\b/;   // 어느 쪽에도 있으면 안 되는 말

(async () => {
  const info = (await (await fetch('https://planq.kr/api/platform/info')).json()).data;
  const contact = { email: info.company_email, phone: info.company_phone };
  const shots = {};
  for (const [k, box] of Object.entries(SHOTS)) shots[k] = `data:image/jpeg;base64,${(await sharp(path.join(FRONT, 'wiki-img', `shot-${k}-ko.webp`)).extract(box).jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer()).toString('base64')}`;
  const qr = `data:image/svg+xml;base64,${Buffer.from(await QRCode.toString('https://planq.kr/enterprise', { type: 'svg', margin: 0 })).toString('base64')}`;
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const [y, m] = now.split('-').map(Number);
  const { renderPdfFromHtml, closeBrowser } = require('../services/pdfService');
  fs.mkdirSync(OUT, { recursive: true });
  let bad = 0;
  for (const partner of [false, true]) {
    const html = render({ imageSrc: (k) => shots[k], qr, logos: { color: svg('planQ_color.svg'), white: svg('planQ_white_new.svg') }, contact, partner, dateText: `${y}년 ${m}월` });
    const pdf = await renderPdfFromHtml(html, { landscape: true, preferCSSPageSize: true, skipInlineImages: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    const file = path.join(OUT, `PlanQ-${partner ? '파트너제안서' : '회사전용설치-소개서'}-${now.slice(0, 7)}.pdf`);
    fs.writeFileSync(file, pdf);
    const text = execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' });
    const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [file], { encoding: 'utf8' }))[1]);
    const want = PAGES + (partner ? PARTNER_PAGES : 0); const why = [];
    if (pages !== want) why.push(`쪽 수 ${pages}(있어야 할 수 ${want}) — 글이 넘쳤다`);
    if (!partner && PARTNER_ONLY.test(text)) why.push(`고객용에 파트너 이야기: ${PARTNER_ONLY.exec(text)[0]}`);
    if (INTERNAL.test(text)) why.push(`내부 말: ${INTERNAL.exec(text)[0]}`);
    if (!text.includes(contact.email) || !text.includes(contact.phone.replace(/^\+82-?/, '0'))) why.push('연락처가 없다');
    if (why.length) { bad++; fs.renameSync(file, path.join(OUT, `실패-${partner ? 'partner' : 'intro'}.pdf`)); }
    console.log(`${why.length ? '❌' : '✅'} ${path.basename(file)} · ${pages}쪽 · ${Math.round(pdf.length / 1024)}KB ${why.join(' · ')}`);
  }
  await closeBrowser(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('❌', e.message); process.exit(1); });
