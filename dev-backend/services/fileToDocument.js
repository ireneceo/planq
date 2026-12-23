// services/fileToDocument.js — 파일(docx·글자 있는 PDF)을 **글자 그대로** PlanQ 문서(TipTap JSON)로 옮긴다.
//   (2026-12-23 · Irene «이 메일에 들어온 계약서를 서명하게 문서로 다시 만들어줘» · Fable 설계 docs/CUE_SIGN_DOC_AND_CHAT_DESIGN.md)
//
//   ★ AI 를 부르지 않는다. AI 가 계약서를 «다시 타이핑» 하면 ①→1. 처럼 문구가 조용히 바뀐다(실측). 구조도 규칙으로만 정한다.
//   ★ 못 옮기면 거절한다 — 스캔본·한글(hwp)·글자가 깨진 PDF 를 그럴듯하게 만들지 않는다. 이유는 REASONS 하나.
//   ★ 대조(sameText)가 증명하는 것은 «조립이 글자를 바꾸거나 빠뜨리지 않았다» 뿐이다. PDF 의 읽기 순서·띄어쓰기는 증명하지 못한다 —
//     그래서 결과에 «원본과 대조해 주세요» 를 늘 붙인다.
const path = require('path');
const { readDocx, blockText, DocxError } = require('./docxStructure');
const { defaultSignatureSpots } = require('../utils/signatureSpots');

const MAX_BYTES = 20 * 1024 * 1024; const MAX_PAGES = 30; const MAX_CHARS = 50_000; const MAX_MS = 20_000;
const REASONS = ['unsupported', 'unreadable', 'not_text', 'low_quality', 'too_long', 'numbering_unsupported', 'text_mismatch'];
class ConvertError extends Error { constructor(reason) { super(reason); this.reason = REASONS.includes(reason) ? reason : 'unreadable'; } }

const squash = (s) => String(s).replace(/[\s\u00a0\u200b\ufeff]+/g, '');
const ARTICLE = /^\s*(?:제\s*\d+\s*조(?:\s*의\s*\d+)?|Article\s+\d+\.?)/i;
const ARTICLE_TITLED = /^(\s*(?:제\s*\d+\s*조(?:\s*의\s*\d+)?|Article\s+\d+\.?)\s*[([【〔<][^)\]】〕>]{1,60}[)\]】〕>])\s*/i;
const ITEM = /^\s*(?:제\s*\d+\s*[조장절관항]|Article\s+\d+|[①-⑳⑴-⒇]|\d{1,3}\s*[.)]|\(\d{1,3}\)|[-•·▪◦※*]\s)/i;
// «가. 나. 다.» 항목 — «…한다» 가 줄 끝에서 갈려 다음 줄이 «다. 을은…» 으로 시작하는 일이 흔하다. 차례가 맞을 때만 항목으로 본다.
const GANADA = [...'가나다라마바사아자차카타파하'];
const ganadaAt = (t) => { const m = /^\s*([가-하])\s*[.)]\s*\S/.exec(t); return m ? GANADA.indexOf(m[1]) : -1; };
const PAGE_NO = /^\s*(?:[-–—]\s*)?\d{1,4}(?:\s*\/\s*\d{1,4})?(?:\s*[-–—])?\s*$/;
const HANGUL = /[가-힣]/;

/** 이 파일을 옮길 수 있는 형식인가 — 'docx' | 'pdf' | null */
function kindOf(file) {
  const can = require('./fileText').extractability(file);
  return can.ok && (can.kind === 'docx' || can.kind === 'pdf') ? can.kind : null;
}

// ── PDF: 글자 조각의 좌표 → 줄 → 칸 → 문단 ──
let pdfjsP = null;
const pdfjs = () => (pdfjsP = pdfjsP || import('pdfjs-dist/legacy/build/pdf.mjs'));   // pdf-parse 가 쓰는 그 패키지(같은 판)
async function pdfLines(buf, deadline) {
  const lib = await pdfjs(); const base = path.dirname(require.resolve('pdfjs-dist/package.json'));
  const task = lib.getDocument({ data: new Uint8Array(buf), verbosity: 0, isEvalSupported: false, cMapUrl: `${base}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}/standard_fonts/` });
  let doc;
  try { doc = await task.promise; } catch { throw new ConvertError('unreadable'); }
  try {
    if (doc.numPages > MAX_PAGES) throw new ConvertError('too_long');
    const pages = []; let raw = '';
    for (let n = 1; n <= doc.numPages; n += 1) {
      if (Date.now() > deadline) throw new ConvertError('too_long');
      const tc = await (await doc.getPage(n)).getTextContent();
      const items = tc.items.filter((x) => typeof x.str === 'string' && x.str.trim())
        .map((x) => ({ x: x.transform[4], y: x.transform[5], h: Math.hypot(x.transform[2], x.transform[3]) || x.height || 10, w: x.width, s: x.str }));
      raw += items.map((i) => i.s).join('');
      items.sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      for (const it of items) {
        const l = lines[lines.length - 1];
        if (l && Math.abs(l.y - it.y) <= Math.min(l.h, it.h) * 0.5) { l.items.push(it); l.h = Math.max(l.h, it.h); } else lines.push({ y: it.y, h: it.h, items: [it] });
      }
      for (const l of lines) {
        l.items.sort((a, b) => a.x - b.x);
        l.cells = ['']; let end = null;
        for (const it of l.items) {
          if (end !== null) {
            const gap = it.x - end;
            if (gap > it.h * 2.5) l.cells.push('');
            else if (gap > it.h * 0.2 && !/\s$/.test(l.cells[l.cells.length - 1])) l.cells[l.cells.length - 1] += ' ';
          }
          l.cells[l.cells.length - 1] += it.s; end = it.x + it.w;
        }
        l.right = end; l.left = l.items[0].x;
        l.endsSpace = /\s$/.test(l.cells[l.cells.length - 1]);
        l.cells = l.cells.map((c) => c.replace(/\s+/g, ' ').trim());
        l.text = l.cells.join(' ');
      }
      pages.push(lines);
    }
    return { pages, raw };
  } finally { await task.destroy().catch(() => null); }
}
const letters = (s) => [...squash(s)].sort().join('');

async function readPdf(buf, deadline) {
  const { pages, raw } = await pdfLines(buf, deadline);
  const n = squash(raw).length;
  if (n < 200 || n / Math.max(1, pages.length) < 100) throw new ConvertError('not_text');
  if (n > MAX_CHARS) throw new ConvertError('too_long');
  // 쪽번호(그 쪽의 맨 위·맨 아래 줄만)·모든 쪽 같은 자리에 되풀이되는 머리글·바닥글은 뺀다 — 뺀 줄은 결과에 보인다
  const dropped = [];
  const keyOf = (l) => `${squash(l.text).replace(/\d+/g, '#')}@${Math.round(l.y / 6)}`;
  const seen = new Map(); pages.forEach((ls) => new Set(ls.map(keyOf)).forEach((k) => seen.set(k, (seen.get(k) || 0) + 1)));
  const kept = pages.map((ls) => ls.filter((l, i) => {
    const edge = i === 0 || i === ls.length - 1;
    const drop = (edge && PAGE_NO.test(l.text)) || (pages.length >= 3 && seen.get(keyOf(l)) === pages.length);
    if (drop) dropped.push(l.text);
    return !drop;
  }));
  const all = kept.flat();
  const joined = all.map((l) => l.text).join(' ');
  const hangul = (joined.match(/[가-힣]/g) || []).length;
  const bad = (joined.match(/[\ufffd\ue000-\uf8ff\u0000-\u0008]/g) || []).length;
  const spaces = (joined.match(/ /g) || []).length;
  if (bad / joined.length > 0.01) throw new ConvertError('low_quality');
  if (hangul / squash(joined).length > 0.3 && spaces / joined.length < 0.08) throw new ConvertError('low_quality');
  if (all.length > 10 && all.filter((l) => squash(l.text).length <= 1).length / all.length > 0.3) throw new ConvertError('low_quality');
  // 두 번째 추출기와 글자 묶음이 같은가 — 좌표로 줄을 세우며 글자를 잃지 않았는지
  const { PDFParse } = require('pdf-parse'); const parser = new PDFParse({ data: new Uint8Array(buf) });
  try { const t = await parser.getText({ pageJoiner: '' }); if (letters(t.text) !== letters(raw)) throw new ConvertError('low_quality'); } finally { await parser.destroy().catch(() => null); }

  const sizes = all.map((l) => l.h).sort((a, b) => a - b); const median = sizes[Math.floor(sizes.length / 2)] || 10;
  const blocks = []; let para = null; let prev = null; let ganada = -1;
  const closePara = () => { if (para) blocks.push(para); para = null; };
  kept.forEach((ls, pi) => {
    const right = Math.max(...ls.map((l) => l.right), 0); const left = Math.min(...ls.map((l) => l.left), right);
    for (let i = 0; i < ls.length;) {
      let j = i; while (j < ls.length && ls[j].cells.length > 1) j += 1;
      if (j - i >= 2) {   // 칸이 벌어진 줄이 2줄 이상 이어짐 → 표(줄 = 행, 칸 = 순서). 열 맞춤은 추측하지 않는다
        closePara(); prev = null;
        const rows = ls.slice(i, j); const cols = Math.max(...rows.map((r) => r.cells.length));
        blocks.push({ kind: 'table', rows: rows.map((r) => r.cells.map((t, k) => ({ colspan: k === r.cells.length - 1 ? cols - k : 1, rowspan: 1, blocks: [{ kind: 'p', level: 0, segs: [{ t }] }] }))) });
        i = j; continue;
      }
      const l = ls[i]; i += 1;
      const isTitle = pi === 0 && !blocks.length && !para && l.h >= median * 1.25;
      const g = ganadaAt(l.text); const isGanada = g === 0 || (g > 0 && g === ganada + 1);
      if (isGanada) ganada = g; else if (ITEM.test(l.text)) ganada = -1;
      const cont = para && prev && !para.level && !isGanada && !ITEM.test(l.text) && l.cells.length === 1 && prev.full
        && (prev.page !== pi || (prev.y - l.y) <= Math.max(prev.h, l.h) * 2.4);
      if (cont) {
        const glue = !prev.endsSpace && HANGUL.test(para.segs[0].t.slice(-1)) && HANGUL.test(l.text[0]) ? '' : ' ';
        para.segs[0].t += glue + l.text;
      } else { closePara(); para = { kind: 'p', level: isTitle ? 1 : 0, segs: [{ t: l.text }] }; }
      if (isTitle) closePara();
      prev = isTitle ? null : { full: (l.right - left) >= (right - left) * 0.92, endsSpace: l.endsSpace, y: l.y, h: l.h, page: pi };
    }
  });
  closePara();
  return { blocks, tail: [], source: all.map((l) => l.text).join(''), dropped, notes: { from: 'pdf' } };
}

// ── 블록 → TipTap ──
function inline(segs) {
  const out = [];
  for (const s of segs) {
    if (s.br) { out.push({ type: 'hardBreak' }); continue; }
    if (!s.t) continue;
    const last = out[out.length - 1];
    if (last && last.type === 'text' && !!last.marks === !!s.bold) last.text += s.t;
    else out.push({ type: 'text', text: s.t, ...(s.bold ? { marks: [{ type: 'bold' }] } : {}) });
  }
  while (out.length && out[out.length - 1].type === 'hardBreak') out.pop();
  return out;
}
const para = (segs) => { const c = inline(segs); return { type: 'paragraph', ...(c.length ? { content: c } : {}) }; };
const heading = (level, segs) => ({ type: 'heading', attrs: { level }, content: inline(segs.map((s) => ({ ...s, bold: false }))) });
/** 앞 n 글자에서 나눈다 — «제1조 (목적) 본 계약은…» 이 한 문단이면 제목과 본문으로 */
function splitSegs(segs, n) {
  const a = []; const b = []; let left = n;
  for (const s of segs) {
    if (left <= 0) { b.push(s); continue; }
    if (s.t.length <= left) { a.push(s); left -= s.t.length; } else { a.push({ ...s, t: s.t.slice(0, left) }); b.push({ ...s, t: s.t.slice(left) }); left = 0; }
  }
  if (b.length) b[0] = { ...b[0], t: b[0].t.replace(/^\s+/, '') };
  while (b.length && (b[0].br || !b[0].t)) b.shift();
  return [a, b];
}
function nodesOf(b, stat, inCell) {
  if (b.kind === 'table') {
    if (inCell) return b.rows.flatMap((r) => r.flatMap((c) => c.blocks.flatMap((x) => nodesOf(x, stat, true))));   // 표 안의 표는 문단으로 푼다
    stat.tables += 1;
    return [{ type: 'table', content: b.rows.map((r) => ({ type: 'tableRow', content: r.map((c) => {
      const inner = c.blocks.flatMap((x) => nodesOf(x, stat, true));
      return { type: 'tableCell', attrs: { colspan: c.colspan, rowspan: c.rowspan, colwidth: null }, content: inner.length ? inner : [{ type: 'paragraph' }] };
    }) })) }];
  }
  const text = b.segs.map((s) => s.t).join('');
  if (!inCell && ARTICLE.test(text)) {
    const m = ARTICLE_TITLED.exec(text);
    if (m) { stat.articles += 1; const [h, rest] = splitSegs(b.segs, m[1].length); return [heading(3, h), ...(rest.length ? [para(rest)] : [])]; }
    if (b.level || (text.trim().length <= 40 && !/[.。,]\s*$/.test(text) && /^\s*(제\s*\d+\s*조(\s*의\s*\d+)?|Article\s+\d+\.?)(\s|$)/i.test(text))) { stat.articles += 1; return [heading(3, b.segs)]; }
  }
  return [!inCell && b.level && text.trim() ? heading(b.level, b.segs) : para(b.segs)];
}
/** 문서 JSON 의 글자(공백 뺌) — 저장된 것에서 다시 뽑아 원문과 견준다 */
function docLetters(doc) {
  let s = ''; const walk = (n) => { if (n.type === 'text') s += n.text; (n.content || []).forEach(walk); }; walk(doc); return squash(s);
}
const expectedOf = (blocks) => { let s = ''; const w = (b) => { if (b.kind === 'p') b.segs.forEach((x) => { s += x.t; }); else b.rows.forEach((r) => r.forEach((c) => c.blocks.forEach(w))); }; blocks.forEach(w); return squash(s); };
const originalOf = (blocks) => { let s = ''; const w = (b) => { if (b.kind === 'p') b.segs.forEach((x) => { if (!x.gen) s += x.t; }); else b.rows.forEach((r) => r.forEach((c) => c.blocks.forEach(w))); }; blocks.forEach(w); return squash(s); };

/**
 * @returns {{ contentJson, stats: { chars, articles, tables, dropped:string[], footnotes, headers, images, symbols, tracked, from } }}
 * @throws ConvertError(reason)
 */
async function convertBuffer(buf, kind, { forSignature = true } = {}) {
  const deadline = Date.now() + MAX_MS;
  if (!buf || !buf.length) throw new ConvertError('unreadable');
  if (buf.length > MAX_BYTES) throw new ConvertError('too_long');
  let r;
  try { r = kind === 'docx' ? readDocx(buf) : await readPdf(buf, deadline); } catch (e) {
    if (e instanceof ConvertError) throw e;
    if (e instanceof DocxError) throw new ConvertError(e.reason);
    console.warn('[fileToDocument]', kind, e.message); throw new ConvertError('unreadable');
  }
  const chars = squash(r.source).length;
  if (chars > MAX_CHARS) throw new ConvertError('too_long');
  if (chars < 20) throw new ConvertError('not_text');
  const stat = { articles: 0, tables: 0 };
  const content = r.blocks.flatMap((b) => nodesOf(b, stat, false));
  if (r.tail.length) content.push({ type: 'horizontalRule' }, ...r.tail.flatMap((b) => nodesOf(b, stat, false)));
  const doc = { type: 'doc', content };
  // 대조 — ① 원문 글자 = 블록(만들어 붙인 번호 제외) ② 블록 = 만든 문서. 순서까지 같아야 한다.
  if (originalOf(r.blocks) !== squash(r.source) || docLetters(doc) !== expectedOf([...r.blocks, ...r.tail])) throw new ConvertError('text_mismatch');
  if (forSignature) content.push(...defaultSignatureSpots());
  return { contentJson: doc, stats: { chars, ...stat, dropped: r.dropped || [], ...{ footnotes: 0, headers: 0, images: 0, symbols: 0, tracked: 0, hidden: 0 }, ...r.notes } };
}
async function convertFile(file, opts) {
  const kind = kindOf(file);
  if (!kind) throw new ConvertError('unsupported');
  if (Number(file.file_size || 0) > MAX_BYTES) throw new ConvertError('too_long');
  return convertBuffer(await require('./fileText').readFileBuffer(file), kind, opts);
}
module.exports = { convertFile, convertBuffer, kindOf, docLetters, ConvertError, REASONS, blockText };
