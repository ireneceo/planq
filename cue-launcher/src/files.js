// 고른 폴더 하나 안의 파일 도구 — 목록·읽기·찾기·새 파일 (STAGE6_DESIGN §1-2 · 6-6)
//   ★ 폴더 밖은 읽지도 쓰지도 못한다: 절대 주소·..·숨은 이름·심볼릭 링크는 전부 거절(풀어서 따라가지 않는다).
//   ★ 있는 파일을 고치거나 지우는 길이 없다 — 같은 이름이면 «이름 (Cue).확장자» 로 새로 만든다.
'use strict';
const fs = require('fs');
const path = require('path');

const READ_CHARS = 12000; const READ_MAX = 5 * 1024 * 1024; const WRITE_MAX = 500 * 1024;
const LIST_MAX = 200; const WALK_MAX = 2000; const HITS_MAX = 50; const GREP_MAX = 1024 * 1024;
const WRITE_EXT = new Set(['.txt', '.md', '.csv', '.tsv', '.json', '.srt']);   // 누르면 실행되거나 바깥을 부르는 종류는 만들지 않는다
const O = fs.constants;

class FileDenied extends Error {}
const no = (m) => { throw new FileDenied(m); };

/** 상대 주소 → 폴더 안의 실제 자리. 길목에 링크가 하나라도 있으면 거절. mustExist=false 면 부모까지만 본다. */
function inside(root, rel, { mustExist = true } = {}) {
  const real = fs.realpathSync(root);
  const s = String(rel == null || rel === '' ? '.' : rel).normalize('NFC');
  if (s.includes('\0') || path.isAbsolute(s) || /^[a-z]:/i.test(s) || s.startsWith('~')) no('Use a path inside the folder.');
  const parts = s.split(/[\\/]+/).filter((x) => x && x !== '.');
  if (parts.some((x) => x === '..')) no('Use a path inside the folder.');
  if (parts.some((x) => x.startsWith('.'))) no('Hidden files are not available.');
  let cur = real;
  parts.forEach((name, i) => {
    cur = path.join(cur, name);
    let st; try { st = fs.lstatSync(cur); } catch { if (!mustExist && i === parts.length - 1) return; no('Not found.'); }
    if (st.isSymbolicLink()) no('Links are not followed.');
    if (i < parts.length - 1 && !st.isDirectory()) no('Not found.');
  });
  return { abs: cur, rel: parts.join('/') || '.', name: parts[parts.length - 1] || '' };
}

/** 링크를 따라가지 않고 열어 보통 파일만 읽는다(확인과 열기 사이에 바뀌어도 링크면 실패한다) */
function readText(abs, max) {
  const fd = fs.openSync(abs, O.O_RDONLY | O.O_NOFOLLOW | O.O_NONBLOCK);
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) no('Not a file.');
    if (st.size > max) return { tooBig: true, size: st.size };
    const buf = fs.readFileSync(fd);
    if (buf.subarray(0, 8000).includes(0)) return { binary: true, size: st.size };
    return { text: buf.toString('utf8').replace(/^\uFEFF/, ''), size: st.size };
  } finally { fs.closeSync(fd); }
}
const entries = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.') && (e.isFile() || e.isDirectory())).sort((a, b) => a.name.localeCompare(b.name));

function list(root, { path: rel }) {
  const at = inside(root, rel);
  if (!fs.lstatSync(at.abs).isDirectory()) no('Not a folder.');
  const all = entries(at.abs);
  const items = all.slice(0, LIST_MAX).map((e) => {
    if (e.isDirectory()) return { name: e.name, folder: true };
    const st = fs.lstatSync(path.join(at.abs, e.name));
    return { name: e.name, size: st.size, modified: st.mtime.toISOString().slice(0, 10) };
  });
  return { path: at.rel, items, ...(all.length > LIST_MAX ? { more: all.length - LIST_MAX } : {}) };
}

function read(root, { path: rel, offset = 0 }) {
  const at = inside(root, rel);
  const r = readText(at.abs, READ_MAX);
  if (r.tooBig) no('The file is too large to read (over 5 MB).');
  if (r.binary) no('This is not a text file. Only text files (txt, md, csv and similar) can be read.');
  const from = Math.max(0, Math.floor(Number(offset)) || 0);
  const text = r.text.slice(from, from + READ_CHARS);
  return { path: at.rel, text, ...(from + READ_CHARS < r.text.length ? { next_offset: from + READ_CHARS, total: r.text.length } : {}) };
}

function search(root, { query, path: rel }) {
  const q = String(query || '').normalize('NFC').toLowerCase().trim();
  if (!q) no('query is required.');
  const at = inside(root, rel);
  const todo = [[at.abs, at.rel === '.' ? '' : `${at.rel}/`]]; const hits = []; let seen = 0;
  while (todo.length && hits.length < HITS_MAX && seen < WALK_MAX) {
    const [dir, pre] = todo.shift();
    let es; try { es = entries(dir); } catch { continue; }
    for (const e of es) {
      if (hits.length >= HITS_MAX || (seen += 1) > WALK_MAX) break;
      const p = `${pre}${e.name}`;
      if (e.isDirectory()) { todo.push([path.join(dir, e.name), `${p}/`]); continue; }
      if (e.name.normalize('NFC').toLowerCase().includes(q)) { hits.push({ path: p }); continue; }
      let r; try { r = readText(path.join(dir, e.name), GREP_MAX); } catch { continue; }
      if (!r.text) continue;
      const i = r.text.normalize('NFC').toLowerCase().indexOf(q);
      if (i >= 0) hits.push({ path: p, around: r.text.normalize('NFC').slice(Math.max(0, i - 80), i + 160).replace(/\s+/g, ' ') });
    }
  }
  return { query: String(query), hits, ...(hits.length >= HITS_MAX || seen >= WALK_MAX ? { cut: true } : {}) };
}

function write(root, { path: rel, content }) {
  const body = String(content == null ? '' : content);
  if (Buffer.byteLength(body) > WRITE_MAX) no('Too large (over 500 KB).');
  const at = inside(root, rel, { mustExist: false });
  const ext = path.extname(at.name);
  if (!at.name || !WRITE_EXT.has(ext.toLowerCase())) no(`Only these file types can be made: ${[...WRITE_EXT].join(' ')}`);
  if (/[:*?"<>|\u0000-\u001f]/.test(at.name)) no('The file name has characters that cannot be used.');
  const dir = path.dirname(at.abs); const stem = path.basename(at.name, ext);
  for (let n = 0; n < 100; n += 1) {
    const name = n === 0 ? at.name : `${stem} (Cue${n > 1 ? ` ${n}` : ''})${ext}`;
    try {
      fs.writeFileSync(path.join(dir, name), body, { flag: 'wx', mode: 0o644 });   // 있으면 실패 — 덮어쓰지 않는다(링크도 «있음»)
      const made = [...at.rel.split('/').slice(0, -1), name].join('/');
      return { made, ...(n ? { note: 'A file with that name already existed, so a new one was made.' } : {}) };
    } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  return no('Too many files with that name.');
}

/**
 * 고를 수 있는 폴더인가 — 내 홈 안의 폴더 또는 꽂은 디스크 안의 폴더만. 홈 전체·숨은 폴더·프로그램 자료 폴더·시스템 폴더는 안 된다.
 * pinned: 고를 때 적어 둔 실제 주소 그대로인지까지 본다 — 나중에 그 자리가 링크로 바뀌었으면 쓰지 않는다.
 */
function folderOk(dir, home, { pinned = false } = {}) {
  let real; let h;
  try { real = fs.realpathSync(dir); h = fs.realpathSync(home); if (!fs.statSync(real).isDirectory()) return false; } catch { return false; }
  if (pinned && real !== dir) return false;
  const disk = /^\/Volumes\/[^/]+\/./.test(real) && !h.startsWith(`${real}/`);
  if (!real.startsWith(h + path.sep) && !disk) return false;
  return !real.split(path.sep).some((x) => x.startsWith('.')) && !real.startsWith(path.join(h, 'Library'));
}

const str = (description) => ({ type: 'string', description });
const TOOLS = [
  { name: 'fs_list', run: list, description: 'List files and folders in the folder the member chose on this computer.', input_schema: { type: 'object', properties: { path: str('Folder path inside the chosen folder. Omit for the top.') }, additionalProperties: false } },
  { name: 'fs_read', run: read, description: 'Read a text file in the chosen folder (12,000 characters at a time).', input_schema: { type: 'object', properties: { path: str('File path inside the chosen folder'), offset: { type: 'integer', minimum: 0, description: 'Start here to read the next part' } }, required: ['path'], additionalProperties: false } },
  { name: 'fs_search', run: search, description: 'Find files in the chosen folder by name or text.', input_schema: { type: 'object', properties: { query: str('Words to find'), path: str('Folder to search in. Omit for all.') }, required: ['query'], additionalProperties: false } },
  { name: 'fs_write', run: write, description: 'Make a new text file (txt, md, csv, tsv, json, srt) in the chosen folder. Existing files are never changed: if the name is taken, a new name is used.', input_schema: { type: 'object', properties: { path: str('File path inside the chosen folder'), content: str('Whole content') }, required: ['path', 'content'], additionalProperties: false } },
];
const byName = new Map(TOOLS.map((t) => [t.name, t]));

/** 폴더 도구 한 번 — { ok, data | error }. 이 PC 의 실제 주소는 어떤 답에도 넣지 않는다. */
function run(root, name, args) {
  try {
    if (!root) no('No folder was chosen on this computer.');
    return { ok: true, data: byName.get(name).run(root, args || {}) };
  } catch (e) { return { ok: false, error: e instanceof FileDenied ? e.message : 'Could not do that with this file.' }; }
}
const definitions = () => TOOLS.map(({ run: _r, ...d }) => d);

module.exports = { run, definitions, folderOk, has: (n) => byName.has(n), WRITE_EXT };
