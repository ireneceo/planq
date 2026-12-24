// cronalive-exempt: 플랫폼 소개자료 — 워크스페이스 데이터 아님
// 소개자료 PDF 만들기 — 바뀐 것이 있을 때만 (2026-12-24 · docs/BROCHURE_DESIGN.md)
//   부르는 곳: 서버 시작 뒤 · 매일 0시(server.js, 검색용 페이지 생성 다음). 손으로: node scripts/check-brochure.js --build
//   text_hash = 문구·요금·새 소식·틀 → 바뀌면 «기준일» 도 오늘로. image_hash = 화면 그림 → 파일만 새로(기준일 그대로).
//   실패하면 옛 파일·옛 기록을 그대로 두고 last_error 만 적는다(check-brochure 가 빨갛게 알린다).
//   ★ 내려받기 요청은 여기를 부르지 않는다 — 로그인 없는 요청이 크롬을 돌리게 하지 않는다(read.js 만 읽는다).
const fs = require('fs');
const path = require('path');
const { LANGS, collect, sha } = require('./content');
const { render, PAGES } = require('./template');
const { dir, fileOf, readManifest } = require('./read');

const MAX_BYTES = 5 * 1024 * 1024; const MIN_BYTES = 300 * 1024;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());   // YYYY-MM-DD
function dateText(iso, lang) {
  const [y, m, d] = iso.split('-').map(Number);
  return lang === 'ko' ? `${y}년 ${m}월 ${d}일` : new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
}
const textHash = (ctx) => sha(render(ctx, { date: 'DATE', imageSrc: (k) => `shot:${k}` }));

/** 만든 PDF 가 내보낼 만한가 — 아니면 던진다 */
function inspect(pdf) {
  if (pdf.subarray(0, 4).toString() !== '%PDF') throw new Error('PDF 가 아니다');
  const s = pdf.toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  if (pages !== PAGES) throw new Error(`쪽 수 ${pages} (있어야 할 수 ${PAGES}) — 글이 넘쳤거나 빈 쪽`);
  if (pdf.length > MAX_BYTES || pdf.length < MIN_BYTES) throw new Error(`크기 ${pdf.length}B 가 범위 밖`);
  if (!/NotoSansCJK/.test(s)) throw new Error('한글 글꼴(Noto Sans CJK)이 안 실렸다 — 서버에 fonts-noto-cjk 가 있는지');
  return pages;
}

function saveManifest(lang, patch) {
  const m = readManifest(); m[lang] = { ...(m[lang] || {}), ...patch };
  const f = path.join(dir(), 'manifest.json'); const tmp = `${f}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(m, null, 1)); fs.renameSync(tmp, f);
}

async function buildOne(lang, opts = {}) {
  const now = new Date().toISOString();
  try {
    const ctx = await collect(lang, opts);
    const th = textHash(ctx); const old = readManifest()[lang] || {};
    if (old.text_hash === th && old.image_hash === ctx.imageHash && fs.existsSync(fileOf(lang))) {
      if (old.last_error) saveManifest(lang, { last_error: null });
      return { lang, built: false };
    }
    const updated = old.text_hash === th && old.updated_at ? old.updated_at : today();
    const html = render(ctx, { date: dateText(updated, lang), imageSrc: (k) => `data:image/jpeg;base64,${ctx.shots[k].toString('base64')}` });
    const renderPdf = opts.renderPdf || require('../pdfService').renderPdfFromHtml;
    const pdf = await renderPdf(html, { landscape: true, preferCSSPageSize: true, skipInlineImages: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
    const pages = inspect(pdf);
    const tmp = `${fileOf(lang)}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, pdf); fs.renameSync(tmp, fileOf(lang));
    saveManifest(lang, { text_hash: th, image_hash: ctx.imageHash, version: sha(pdf).slice(0, 8), updated_at: updated, pages, bytes: pdf.length, built_at: now, last_error: null, last_attempt_at: now });
    return { lang, built: true, pages, bytes: pdf.length, updated_at: updated };
  } catch (e) {
    console.warn(`[brochure] build failed ${lang}: ${e.message}`);
    try { saveManifest(lang, { last_error: String(e.message).slice(0, 300), last_attempt_at: now }); } catch { /* 폴더에 못 쓰면 로그만 */ }
    return { lang, built: false, error: e.message };
  }
}

let running = null;
/** 두 언어를 차례로. 이미 도는 중이면 그것을 같이 기다린다. */
function buildAll(opts = {}) {
  if (running) return running;
  running = (async () => {
    fs.mkdirSync(dir(), { recursive: true });
    const out = [];
    for (const lang of LANGS) out.push(await buildOne(lang, opts));
    if (out.some((r) => r.built)) console.log('[brochure]', JSON.stringify(out));
    return out;
  })().finally(() => { running = null; });
  return running;
}
module.exports = { buildAll, textHash, inspect };
