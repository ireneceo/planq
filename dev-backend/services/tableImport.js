// 붙여 넣은 표·엑셀 읽기 — 통장 입금 대조(services/bankMatch)와 매입 가져오기(services/purchaseImport)가 같이 쓴다 (2026-12-28)
//   설계 docs/EXPENSE_BANK_MATCH_DESIGN.md §4. ★ 넣은 자료는 메모리에서만 읽는다 — 디스크·DB·로그에 남기지 않는다.
//   ★ 은행·홈택스 양식의 칸 이름은 실제 파일로 확인하지 못했다 → 사전으로 못 찾거나 헷갈리면 추측하지 않고
//     needs_mapping 으로 돌려 사람이 칸을 맞춘다.
const { extractXlsxRows, serialToDate } = require('./officeText');

const MAX_TEXT = 1024 * 1024;
const MAX_FILE = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
const HEADER_SCAN = 40;
const SAMPLE_ROWS = 15;
const MAX_COLS = 60;

class ImportError extends Error {
  constructor(code, status = 400, data = null) { super(code); this.code = code; this.status = status; this.data = data; }
}

/** 붙여 넣은 글 → 격자. 탭이 있으면 탭, 없고 쉼표가 있으면 쉼표. 따옴표 안의 줄바꿈·구분자는 글자다. */
function parseText(input) {
  const s = String(input || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const sep = s.includes('\t') ? '\t' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some((c) => c)) rows.push(row); row = []; };
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += ch;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (ch === sep) endCell();
    else if (ch === '\n') endRow();
    else cell += ch;
  }
  endRow();
  return rows;
}

function readRows({ text, file }) {
  let rows;
  if (file) {
    if (file.length > MAX_FILE) throw new ImportError('too_large');
    // .xlsx 는 zip 이다 — 옛 .xls·비밀번호 걸린 파일은 여기서 거른다
    if (file.length < 4 || file.readUInt32LE(0) !== 0x04034b50) throw new ImportError('unreadable_file');
    let sheets = [];
    try { sheets = extractXlsxRows(file); } catch { throw new ImportError('unreadable_file'); }
    rows = sheets[0] ? sheets[0].rows : [];
    if (!rows.length) throw new ImportError('unreadable_file');
  } else {
    if (Buffer.byteLength(String(text || '')) > MAX_TEXT) throw new ImportError('too_large');
    rows = parseText(text);
    if (!rows.length) throw new ImportError('empty_input');
  }
  if (rows.length > MAX_ROWS + HEADER_SCAN) throw new ImportError('too_large');
  return rows.map((r) => Array.from(r, (c) => (c == null ? '' : String(c))));
}

/** «1,100,000원» · «₩5,000» · «(5,000)» · «−5,000» → 수. 빈 칸 null, 숫자가 아니면 undefined. */
function parseAmount(v) {
  let s = String(v == null ? '' : v).normalize('NFKC').replace(/[\s,원₩]/g, '').replace(/^KRW/i, '');
  if (!s || s === '-') return null;
  let sign = 1;
  const paren = /^\((.+)\)$/.exec(s);
  if (paren) { sign = -1; s = paren[1]; }
  s = s.replace(/^[−–△▲-]/, () => { sign *= -1; return ''; }).replace(/^\+/, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  return sign * Number(s) || 0;
}

/** 날짜(시각 가능) → { date:'YYYY-MM-DD', time:'HH:MM:SS'|'' }. 두 자리 연도·없는 날은 null. */
function parseDate(v) {
  let s = String(v == null ? '' : v).normalize('NFKC').trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) s = serialToDate(Number(s)) || s;                       // 엑셀이 날짜 서식 없이 준 날짜 숫자
  s = s.replace(/^(\d{8})(\d{2})(\d{2})(\d{2})?$/, (_, d, h, mi, se) => `${d} ${h}:${mi}:${se || '00'}`);
  const m = /^(\d{4})(?:\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?|(\d{2})(\d{2}))(?:[\sT(].*?)?(?:(\d{1,2}):(\d{2})(?::(\d{2}))?.*)?$/.exec(s);
  if (!m) return null;
  const date = `${m[1]}-${String(m[2] || m[4]).padStart(2, '0')}-${String(m[3] || m[5]).padStart(2, '0')}`;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number(m[1]) < 1990 || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return null;
  return { date, time: m[6] ? parseTime(`${m[6]}:${m[7]}:${m[8] || '00'}`) : '' };
}
function parseTime(v) {
  const m = /(\d{1,2}):?(\d{2})(?::?(\d{2}))?/.exec(String(v || ''));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}:${m[3] || '00'}`;
}

const headKey = (v) => String(v || '').normalize('NFKC').replace(/[\s()[\]{}·._/:*-]/g, '').toLowerCase();

/** 사전으로 칸 찾기. roles: [{ key, words, not?, multi? }] — 똑같은 이름이 먼저, 그다음 들어 있는 이름. 한 칸은 한 역할에만. */
function matchColumns(cells, roles) {
  const heads = cells.slice(0, MAX_COLS).map(headKey);
  const taken = new Set();
  const mapping = {};
  const take = (role, i) => {
    taken.add(i);
    if (role.multi) (mapping[role.key] = mapping[role.key] || []).push(i); else mapping[role.key] = i;
  };
  for (const exact of [true, false]) {
    for (const role of roles) {
      for (const w of role.words) {
        if (!role.multi && mapping[role.key] !== undefined) break;
        heads.forEach((h, i) => {
          if (!h || taken.has(i) || (!role.multi && mapping[role.key] !== undefined) || (role.not && role.not.test(h))) return;
          if (exact ? h === w : h.includes(w)) take(role, i);
        });
      }
    }
  }
  return mapping;
}

/** 사람이 고른 칸 맞춤을 거른다 — 모르는 역할·범위 밖 번호는 버린다 */
function cleanMapping(raw, roles) {
  const out = {};
  const col = (n) => Number.isInteger(n) && n >= 0 && n < MAX_COLS;
  for (const r of roles) {
    const v = raw && raw[r.key];
    if (r.multi) { const a = (Array.isArray(v) ? v : [v]).filter(col); if (a.length) out[r.key] = a; } else if (col(v)) out[r.key] = v;
  }
  return out;
}

/**
 * 표 하나를 읽는다. spec = { roles, complete(mapping) → bool, refine?(mapping, headKeys) → { mapping, unsure } }
 * @returns {{ rows: string[][], mapping }} 또는 {{ needs_mapping:true, sample, header_row, mapping, roles }}
 */
function readTable(input, spec) {
  const rows = readRows(input);
  if (input.mapping) {
    const h = Number(input.header_row);
    const mapping = cleanMapping(input.mapping, spec.roles);
    if (Number.isInteger(h) && h >= -1 && h < rows.length && spec.complete(mapping)) return { rows: rows.slice(h + 1), mapping };
  }
  let best = { row: -1, mapping: {}, size: 0 };
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN); i += 1) {
    let mapping = matchColumns(rows[i], spec.roles);
    let unsure = false;
    if (spec.refine) ({ mapping, unsure } = spec.refine(mapping, rows[i].map(headKey)));
    if (!input.mapping && !unsure && spec.complete(mapping)) return { rows: rows.slice(i + 1), mapping };
    const size = Object.keys(mapping).length;
    if (size > best.size) best = { row: i, mapping, size };
  }
  return {
    needs_mapping: true,
    sample: rows.slice(0, SAMPLE_ROWS).map((r) => r.slice(0, MAX_COLS).map((c) => c.slice(0, 40))),
    header_row: best.row, mapping: best.mapping,
    roles: spec.roles.map((r) => ({ key: r.key, required: !!r.required, multi: !!r.multi })),
  };
}

const cellAt = (row, i) => (i === undefined ? '' : String(row[i] == null ? '' : row[i]).trim());

// ── 요청 받기 — multipart 한 길(글도 파일도). 글을 JSON 본문에 실으면 보안 미들웨어의 글자 검사가
//   통장 글을 오해해 막거나 앞 50자를 로그에 남길 수 있다. multer 는 그 뒤에 돌아 본문이 로그에 닿지 않는다.
const multer = require('multer');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE, fieldSize: MAX_TEXT, files: 1, fields: 5 } }).single('file');
const receiveTable = (req, res, next) => upload(req, res, (err) => {
  if (!err) return next();
  const code = err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FIELD_VALUE' ? 'too_large' : 'unreadable_file';
  return res.status(400).json({ success: false, code, message: code });
});
function tableInput(req) {
  const b = req.body || {};
  let mapping = null;
  if (b.mapping) { try { mapping = JSON.parse(b.mapping); } catch { mapping = null; } }
  return { text: b.text, file: req.file ? req.file.buffer : null, header_row: b.header_row === undefined ? undefined : Number(b.header_row), mapping };
}

module.exports = { ImportError, parseText, parseAmount, parseDate, parseTime, matchColumns, headKey, readTable, cellAt, receiveTable, tableInput, MAX_ROWS };
