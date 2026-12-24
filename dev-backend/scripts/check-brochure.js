// 소개자료 PDF 가 지금 문구·요금과 같은 판인가 (2026-12-24) — node dev-backend/scripts/check-brochure.js [--build]
//   크롬을 안 쓴다: 지금 정본으로 해시를 다시 계산해 만든 기록과 견준다. --build 는 먼저 만들고 잰다.
//   exit 1 = 파일 없음 · 만들기 실패 · 낡음 · 2 = 재지 못함
const path = require('path');
process.chdir(path.join(__dirname, '..'));
require('dotenv').config({ quiet: true });
const fs = require('fs');
(async () => {
  const { LANGS, collect } = require('../services/brochure/content');
  const { buildAll, textHash, inspect } = require('../services/brochure/build');
  const { readManifest, fileOf } = require('../services/brochure/read');
  if (process.argv.includes('--build')) { console.log(JSON.stringify(await buildAll())); await require('../services/pdfService').closeBrowser(); }
  let bad = 0; const m = readManifest();
  for (const lang of LANGS) {
    const why = []; const r = m[lang] || {};
    if (!fs.existsSync(fileOf(lang))) why.push('파일 없음');
    else { try { inspect(fs.readFileSync(fileOf(lang))); } catch (e) { why.push(e.message); } }
    if (r.last_error) why.push(`만들기 실패: ${r.last_error}`);
    try { if (textHash(await collect(lang)) !== r.text_hash) why.push('지금 문구·요금과 다른 판 — 서버를 다시 켜거나 --build'); } catch (e) { why.push(`정본을 못 읽음: ${e.message}`); }
    if (why.length) bad++;
    console.log(`${why.length ? '⛔' : '✅'} ${lang} · ${r.pages || 0}쪽 · ${Math.round((r.bytes || 0) / 1024)}KB · 기준일 ${r.updated_at || '-'}${why.length ? ` — ${why.join(' · ')}` : ''}`);
  }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('재지 못함:', e.message); process.exit(2); });
