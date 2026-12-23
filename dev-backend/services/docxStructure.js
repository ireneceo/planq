// services/docxStructure.js — docx 의 문단·표·자동번호를 **구조 그대로** 읽는다 (2026-12-23, docs/CUE_SIGN_DOC_AND_CHAT_DESIGN.md).
//
//   officeText.docxText 는 검색·질문용 «글자» 다 — 표가 줄로 풀리고 자동번호(제1조·①)는 아예 안 나온다(번호는 XML 에 글자로 없다).
//   계약서를 옮기는 데 번호가 빠지면 다른 계약서다. 그래서 numbering.xml 을 풀어 글자로 붙이고, 못 푸는 번호면 **거절**한다.
//
//   돌려주는 것: { blocks, source, notes } — source 는 원문 글자(번호·각주표시처럼 만들어 붙인 것 제외)를 읽은 순서대로 이은 것(대조용).
const { zipIndex, zipRead } = require('./officeText');
const { scanXml } = require('../utils/xmlScan');

class DocxError extends Error { constructor(reason) { super(reason); this.reason = reason; } }

// ── 아주 작은 XML 트리(속성·글자·순서만) ──
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s) => s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (m, g) => {
  if (g[0] !== '#') return ENT[g];
  const c = /^#x/i.test(g) ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
  return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : m;
});
const local = (n) => n.slice(n.indexOf(':') + 1);
// 파일 하나의 상한 — 30쪽·5만 자 계약서는 여기에 한참 못 미친다. 넘으면 too_long(서버를 붙잡지 않는다).
const MAX_XML = 30 * 1024 * 1024; const MAX_NODES = 600_000; const MAX_STEPS = 2_000_000; const MAX_SRC = 200_000;
function parseXml(xml, budget) {
  const root = { n: '#root', a: {}, c: [] }; const stack = [root];
  try {
    scanXml(xml, {
      open: (name, attrs, self) => {
        if ((budget.nodes -= 1) < 0) throw new DocxError('too_long');
        const node = { n: local(name), a: {}, c: [] }; for (const [k, v] of attrs) node.a[local(k)] = unesc(v);
        stack[stack.length - 1].c.push(node); if (!self) stack.push(node);
      },
      close: () => stack.pop(),
      text: (t, raw) => stack[stack.length - 1].c.push(raw ? t : unesc(t)),
    });
  } catch (e) { throw e instanceof DocxError ? e : new DocxError('unreadable'); }
  return root;
}
/** 구조를 거치지 않고 원문에서 바로 뽑은 글자(<…:t> 안) — 구조 읽기가 말없이 건너뛴 것을 잡는 **독립 대조**(Fable 차단 B2).
 *  지운 글(moveFrom·delText)과 Fallback(같은 글상자의 옛 판본)만 뺀다. */
function rawText(xml) {
  let out = ''; let skip = 0; let inT = 0;
  const SKIP = /(^|:)(Fallback|moveFrom)$/; const T = /(^|:)t$/;
  scanXml(xml, {
    open: (n, a, self) => { if (self) return; if (SKIP.test(n)) skip += 1; else if (T.test(n)) inT += 1; },
    close: (n) => { if (SKIP.test(n)) skip -= 1; else if (T.test(n)) inT -= 1; },
    text: (t, raw) => { if (inT && !skip) out += raw ? t : unesc(t); },
  });
  return out;
}
const squash = (s) => s.replace(/[\s\u00a0\u200b\ufeff]+/g, '');
const kid = (node, name) => (node ? node.c.find((x) => x.n === name) : undefined);
const kids = (node, name) => (node ? node.c.filter((x) => x.n === name) : []);
const find = (node, name) => { for (const x of node.c) { if (x.n === name) return x; if (x.c) { const r = find(x, name); if (r) return r; } } return undefined; };
const textOf = (node) => node.c.map((x) => (typeof x === 'string' ? x : '')).join('');
const isOn = (el) => !!el && !/^(0|false|off|none)$/i.test(el.a.val ?? '1');

// ── 자동번호 ──
const roman = (n) => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  .reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
const alpha = (n) => String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
const pick = (list) => (n) => { if (n < 1 || n > list.length) throw new DocxError('numbering_unsupported'); return list[n - 1]; };
const inRange = (n, min) => { if (!Number.isInteger(n) || n < min || n > 9999) throw new DocxError('numbering_unsupported'); return n; };
const FORMATS = {
  decimal: String, none: () => '', decimalZero: (n) => String(n).padStart(2, '0'),
  upperRoman: (n) => roman(inRange(n, 1)), lowerRoman: (n) => roman(inRange(n, 1)).toLowerCase(), upperLetter: (n) => alpha(inRange(n, 1)).toUpperCase(), lowerLetter: (n) => alpha(inRange(n, 1)),
  ganada: pick([...'가나다라마바사아자차카타파하']), chosung: pick([...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ']),
  decimalEnclosedCircle: pick([...'①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳']), decimalEnclosedCircleChinese: pick([...'①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳']),
  decimalEnclosedParen: pick([...'⑴⑵⑶⑷⑸⑹⑺⑻⑼⑽⑾⑿⒀⒁⒂⒃⒄⒅⒆⒇']),
};
function numbering(root) {
  const abs = new Map(); const nums = new Map(); const counters = new Map();
  const top = root && kid(root, 'numbering');
  const readLvl = (l) => ({ start: Number(kid(l, 'start')?.a.val ?? 1), fmt: kid(l, 'numFmt')?.a.val || 'decimal', text: kid(l, 'lvlText')?.a.val ?? '' });
  for (const a of kids(top, 'abstractNum')) abs.set(a.a.abstractNumId, new Map(kids(a, 'lvl').slice(0, 9).map((l) => [Number(l.a.ilvl), readLvl(l)])));   // 단계는 0~8
  for (const n of kids(top, 'num')) {
    const absId = kid(n, 'abstractNumId')?.a.val; const lv = new Map(abs.get(absId) || []); let own = false;
    for (const o of kids(n, 'lvlOverride')) {
      const i = Number(o.a.ilvl); const so = kid(o, 'startOverride')?.a.val; const l = kid(o, 'lvl');
      if (l) lv.set(i, readLvl(l));
      if (so !== undefined && lv.has(i)) { lv.set(i, { ...lv.get(i), start: Number(so) }); own = true; }
    }
    nums.set(n.a.numId, { lv, key: own ? `n${n.a.numId}` : `a${absId}` });   // 같은 abstractNum 은 번호가 이어진다(다시 시작 지정만 따로)
  }
  return (numId, ilvl) => {
    if (!numId || numId === '0') return '';
    const num = nums.get(numId); const def = num && num.lv.get(ilvl);
    if (!def || !(ilvl >= 0 && ilvl <= 8) || def.text.length > 60) throw new DocxError('numbering_unsupported');
    if (def.fmt === 'bullet') return '•';
    const cnt = counters.get(num.key) || []; counters.set(num.key, cnt);
    cnt[ilvl] = cnt[ilvl] === undefined ? def.start : cnt[ilvl] + 1; cnt.length = ilvl + 1;
    return def.text.replace(/%([1-9])/g, (_, d) => {
      const i = Number(d) - 1; const l = num.lv.get(i); const f = l && FORMATS[l.fmt];
      if (!f) throw new DocxError('numbering_unsupported');
      if (cnt[i] === undefined) cnt[i] = l.start;
      return f(inRange(cnt[i], 0));
    });
  };
}
function styleMap(root) {
  const m = new Map();
  for (const s of kids(root && kid(root, 'styles'), 'style')) {
    const pPr = kid(s, 'pPr'); const np = kid(pPr, 'numPr');
    m.set(s.a.styleId, { name: kid(s, 'name')?.a.val || '', based: kid(s, 'basedOn')?.a.val, numId: kid(np, 'numId')?.a.val, ilvl: kid(np, 'ilvl')?.a.val, bold: isOn(kid(kid(s, 'rPr'), 'b')) });
  }
  const memo = new Map();
  return (id) => { if (!memo.has(id)) memo.set(id, resolve(id)); return memo.get(id); };
  function resolve(id) {
    const out = { level: 0, numId: undefined, ilvl: undefined, bold: false }; const seen = new Set();
    for (let cur = id; cur && m.has(cur) && !seen.has(cur) && seen.size < 50; cur = m.get(cur).based) {
      seen.add(cur); const s = m.get(cur);
      const h = /^(?:heading|제목)\s*(\d)/i.exec(s.name) || /^Heading(\d)$/i.exec(cur);
      if (!out.level) out.level = h ? Math.min(3, Number(h[1])) : (/^title$/i.test(s.name) ? 1 : 0);
      if (out.numId === undefined) out.numId = s.numId;
      if (out.ilvl === undefined) out.ilvl = s.ilvl;
      out.bold = out.bold || s.bold;
    }
    if (!out.level && !m.has(id)) { const h = /^Heading(\d)$/i.exec(id || ''); if (h) out.level = Math.min(3, Number(h[1])); }
    return out;
  }
}

function readDocx(buf) {
  const zip = zipIndex(buf);
  if (!zip || !zip.get('word/document.xml')) throw new DocxError('unreadable');
  const budget = { nodes: MAX_NODES, steps: MAX_STEPS }; const raws = {};
  const part = (name) => {
    const e = zip.get(name); if (!e) return null;
    const raw = zipRead(buf, e, { check: false, max: MAX_XML }); if (!raw) throw new DocxError('unreadable');   // 있는데 못 읽으면 조용히 빼지 않는다
    raws[name] = raw.toString('utf-8'); return parseXml(raws[name], budget);
  };
  const step = () => { if ((budget.steps -= 1) < 0) throw new DocxError('too_long'); };
  // 구조로 읽은 글자 = 원문에서 바로 뽑은 글자(순서까지). 다르면 어딘가를 건너뛴 것이다 → 만들지 않는다
  const same = (name, from) => { if (squash(rawText(raws[name])) !== squash(srcParts.slice(from).join(''))) throw new DocxError('text_mismatch'); };
  const root = part('word/document.xml'); const body = root && find(root, 'body');
  if (!body) throw new DocxError('unreadable');
  const styleOf = styleMap(part('word/styles.xml')); const nextNumber = numbering(part('word/numbering.xml'));
  const notes = { footnotes: 0, headers: 0, images: 0, symbols: 0, tracked: 0, hidden: 0 };
  const srcParts = []; const footOrder = []; let srcLen = 0;

  // 문단 하나 → 문단 여러 개(글상자가 끼면 그 자리에서 끊고 글상자 문단을 읽은 순서대로 넣는다)
  const paragraph = (p, out) => {
    const pPr = kid(p, 'pPr'); const st = styleOf(kid(pPr, 'pStyle')?.a.val); const np = kid(pPr, 'numPr');
    const num = nextNumber(kid(np, 'numId')?.a.val ?? st.numId, Number(kid(np, 'ilvl')?.a.val ?? st.ilvl ?? 0));
    let segs = num ? [{ t: `${num} `, gen: true }] : [];
    const flush = () => { if (segs.some((s) => s.br || s.t.trim())) out.push({ kind: 'p', level: st.level, segs }); segs = []; };
    const walk = (node, bold) => {
      for (const x of node.c) {
        if (typeof x === 'string') continue;
        step();
        if (x.n === 'r') { if (isOn(kid(kid(x, 'rPr'), 'vanish')) && kid(x, 't')) notes.hidden += 1; const b = kid(kid(x, 'rPr'), 'b'); walk(x, b ? isOn(b) : st.bold); } else if (x.n === 't') { const t = textOf(x); if (t) { srcParts.push(t); if ((srcLen += t.length) > MAX_SRC) throw new DocxError('too_long'); segs.push({ t, bold }); } } else if (x.n === 'tab' || x.n === 'ptab') segs.push({ t: ' ' });
        else if (x.n === 'br' || x.n === 'cr') segs.push({ t: '', br: true });
        else if (x.n === 'noBreakHyphen') segs.push({ t: '-', gen: true });
        else if (x.n === 'sym') notes.symbols += 1;
        else if (x.n === 'footnoteReference' || x.n === 'endnoteReference') {
          footOrder.push([x.n === 'footnoteReference' ? 'footnotes' : 'endnotes', x.a.id]); segs.push({ t: `[${footOrder.length}]`, gen: true });
        } else if (x.n === 'txbxContent') { flush(); blocks(x, out); } else if (x.n === 'p' || x.n === 'tbl') { flush(); blocks({ c: [x] }, out); } else if (x.n === 'AlternateContent') walk({ c: choiceOf(x) }, bold); 
        else if (x.n === 'blip' || x.n === 'imagedata') notes.images += 1;
        else if (x.n === 'del' || x.n === 'moveFrom') notes.tracked += 1;
        else if (x.n === 'Fallback' || x.n === 'pPr' || x.n === 'rPr' || x.n === 'instrText' || x.n === 'delText') continue;
        else { if (x.n === 'ins' || x.n === 'moveTo') notes.tracked += 1; walk(x, bold); }
      }
    };
    walk(p, st.bold); flush();
  };
  // 같은 내용의 판본 여럿 중 하나만. 나머지에 다른 글자가 있으면 위 same 이 걸러 거절한다
  const choiceOf = (x) => x.c.filter((k) => k.n === 'Choice').slice(0, 1);
  const span1 = (v) => { const n = Number(v || 1); if (!(n >= 1 && n <= 63)) throw new DocxError('unreadable'); return Math.floor(n); };
  // 행·칸은 어떤 껍데기(내용 컨트롤·변경 추적·customXml) 안에 있어도 찾는다
  const dig = (n, want, got) => { n.c.forEach((x) => { if (typeof x === 'string') return; step(); if (x.n === want) got.push(x); else if (x.n !== 'Fallback' && x.n !== 'moveFrom' && x.n !== 'del') dig(x.n === 'AlternateContent' ? { c: choiceOf(x) } : x, want, got); }); return got; };
  const table = (t, out) => {
    const open = new Map(); const rows = [];
    const allRows = dig(t, 'tr', []);
    for (const tr of allRows) {
      const cells = []; let col = 0; const live = new Set();
      const tcs = dig(tr, 'tc', []);
      col += Number(kid(kid(tr, 'trPr'), 'gridBefore')?.a.val || 0);
      for (const tc of tcs) {
        const pr = kid(tc, 'tcPr'); const span = span1(kid(pr, 'gridSpan')?.a.val); const vm = kid(pr, 'vMerge');
        const inner = []; blocks(tc, inner);
        const from = open.get(col);
        if (vm && vm.a.val !== 'restart' && from && !inner.length) { from.rowspan += 1; live.add(col); } else {
          const cell = { blocks: inner, colspan: span, rowspan: 1 }; cells.push(cell);
          if (vm) { open.set(col, cell); live.add(col); }
        }
        col += span;
      }
      for (const k of [...open.keys()]) if (!live.has(k)) open.delete(k);
      rows.push(cells);
    }
    if (rows.some((r) => r.length)) out.push({ kind: 'table', rows: rows.filter((r) => r.length) });
  };
  function blocks(node, out) {
    for (const x of node.c) {
      if (typeof x === 'string') continue;
      step();
      if (x.n === 'p') paragraph(x, out);
      else if (x.n === 'tbl') table(x, out);
      else if (x.n === 'del' || x.n === 'moveFrom') notes.tracked += 1;
      else if (x.n === 'AlternateContent') blocks({ c: choiceOf(x) }, out);
      else if (x.n !== 'Fallback') blocks(x, out);   // 모르는 껍데기는 내려가 읽는다 — 말없이 건너뛰면 조항이 통째로 빠진다
    }
  }
  const out = []; blocks(body, out); same('word/document.xml', 0);
  const source = srcParts.join('');   // 본문만 — 아래 각주·머리말은 본문 뒤에 따로 붙는다
  // 머리말·꼬리말(글자 있는 것만, 같은 글은 한 번)·각주 — 본문 뒤로
  const tail = []; const seen = new Set();
  for (const name of [...zip.keys()].filter((n) => /^word\/(header|footer)\d*\.xml$/.test(n)).sort()) {
    const from = srcParts.length; const r = part(name); const got = []; if (r) blocks(r.c.find((x) => x.n === 'hdr' || x.n === 'ftr') || { c: [] }, got); same(name, from);
    const plain = JSON.stringify(got); const letters = got.map(blockText).join('').replace(/[\s\d/\-–—|]/g, '');
    if (!letters || seen.has(plain)) continue;
    seen.add(plain); notes.headers += 1; tail.push(...got);
  }
  const feet = {}; let footLetters = 0;
  footOrder.slice().forEach(([file, id], i) => {
    if (!feet[file]) { const r = part(`word/${file}.xml`); feet[file] = new Map(((r && kid(r, file)) || { c: [] }).c.filter((x) => x.a).map((x) => [x.a.id, x])); }
    const from = srcParts.length; const got = []; const node = feet[file].get(id); if (!node) throw new DocxError('text_mismatch');
    blocks(node, got); footLetters += squash(srcParts.slice(from).join('')).length;
    if (!got.length) return;
    const firstP = got.find((b) => b.kind === 'p'); if (firstP) firstP.segs.unshift({ t: `[${i + 1}] `, gen: true });
    notes.footnotes += 1; tail.push(...got);
  });
  // 각주는 본문에 나온 순서라 자리로는 못 견준다 — 글자 수로(빠진 각주·두 번 쓴 각주를 잡는다)
  if (Object.keys(feet).reduce((n, f) => n + (raws[`word/${f}.xml`] ? squash(rawText(raws[`word/${f}.xml`])).length : 0), 0) !== footLetters) throw new DocxError('text_mismatch');
  return { blocks: out, tail, source, notes };
}
function blockText(b) {
  if (b.kind === 'p') return b.segs.map((s) => s.t).join('');
  return b.rows.map((r) => r.map((c) => c.blocks.map(blockText).join('')).join('')).join('');
}
module.exports = { readDocx, blockText, DocxError };
