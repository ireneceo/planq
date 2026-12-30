// 노션이 가진 파일만 내려받는다 — 호스트 목록 ∧ 공인 IP(검사한 IP 로만 연결) ∧ https ∧ 넘어가기 금지 ∧ 크기 상한 (설계 §11)
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { assertOutboundHostAllowed } = require('../../utils/netGuard');
const { IMPORT_EXT } = require('../uploadPolicy');
const { extOf } = require('../driveImport');

const HOSTS = [/^prod-files-secure\.s3(\.[a-z0-9-]+)?\.amazonaws\.com$/, /^s3(\.|-)[a-z0-9-]+\.amazonaws\.com$/, /(^|\.)notion\.so$/, /(^|\.)notion-static\.com$/, /(^|\.)notionusercontent\.com$/];
const IMAGE_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
// csv-exempt: 받는 파일의 형식 표일 뿐 CSV 를 만들지 않는다
const MIME = { ...IMAGE_MIME, pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint', html: 'text/html', json: 'application/json', heic: 'image/heic' };
const TIMEOUT_MS = 60000;

function testHost() {
  if (process.env.NODE_ENV === 'production' || !process.env.NOTION_API_BASE) return null;
  try { return new URL(process.env.NOTION_API_BASE).host; } catch { return null; }
}

/** { mod, url, opts } | null — 받아도 되는 주소인가 */
async function target(raw) {
  let u; try { u = new URL(raw); } catch { return null; }
  if (testHost() && u.host === testHost()) return { mod: http, url: u, opts: {} };
  if (u.protocol !== 'https:' || u.port || u.username) return null;
  const h = u.hostname.toLowerCase();
  if (!HOSTS.some((re) => re.test(h))) return null;
  // 옛 노션 저장소는 공용 S3 주소 아래 폴더다 — 남의 버킷을 열지 않는다
  if (/^s3[.-]/.test(h) && !u.pathname.startsWith('/secure.notion-static.com/')) return null;
  const ok = await assertOutboundHostAllowed(h, 443, { ports: new Set([443]) });
  if (!ok.ok) return null;
  const a = ok.addresses[0];
  return { mod: https, url: u, opts: { lookup: (_h, o, cb) => (o && o.all ? cb(null, [a]) : cb(null, a.address, a.family)) } };
}

function request(t, headers) {
  return new Promise((resolve, reject) => {
    const req = t.mod.get(t.url, { ...t.opts, headers, timeout: TIMEOUT_MS }, resolve);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

/** 첫 1바이트만 받아 전체 크기를 읽는다(노션은 크기를 알려 주지 않는다). 모르면 null. */
async function probeSize(url) {
  const t = await target(url);
  if (!t) return null;
  try {
    const r = await request(t, { Range: 'bytes=0-0' });
    const m = /\/(\d+)$/.exec(r.headers['content-range'] || '');
    const len = r.statusCode === 200 ? Number(r.headers['content-length']) : null;
    r.destroy();
    return m ? Number(m[1]) : (len || null);
  } catch { return null; }
}

/** 디스크로 흘려 받는다. @returns { ok } | { ok:false, reason } */
async function download(url, dest, maxBytes) {
  const t = await target(url);
  if (!t) return { ok: false, reason: 'file_gone' };
  let r;
  try { r = await request(t, {}); } catch { return { ok: false, reason: 'download_failed' }; }
  if (r.statusCode !== 200) { r.destroy(); return { ok: false, reason: r.statusCode >= 500 ? 'download_failed' : 'file_gone' }; }
  if (Number(r.headers['content-length']) > maxBytes) { r.destroy(); return { ok: false, reason: 'file_too_large' }; }
  return new Promise((resolve) => {
    const out = fs.createWriteStream(dest);
    let n = 0; let over = false; let ended = false;
    const finish = (res) => { if (ended) return; ended = true; if (!res.ok) { try { fs.unlinkSync(dest); } catch { /* 없으면 그만 */ } } resolve(res); };
    r.on('data', (c) => { n += c.length; if (n > maxBytes) { over = true; r.destroy(); } });
    r.on('aborted', () => { out.destroy(); });
    r.on('close', () => { if (over || !r.complete) out.destroy(); });
    r.pipe(out);
    out.on('finish', () => finish(r.complete && !over ? { ok: true } : { ok: false, reason: over ? 'file_too_large' : 'download_failed' }));
    out.on('close', () => finish({ ok: false, reason: over ? 'file_too_large' : 'download_failed' }));
    out.on('error', () => finish({ ok: false, reason: 'download_failed' }));
  });
}

const extName = (name) => String(extOf(name) || '').replace(/^\./, '').toLowerCase();
/** 'image'(본문 그림) | 'file' | null(실행되는 형식 등 받지 않는 것) */
function kindOf(name, blockType) {
  const e = extName(name);
  if (blockType === 'image' && IMAGE_MIME[e]) return 'image';
  return IMPORT_EXT.has(e) ? 'file' : null;
}
const mimeOf = (name) => MIME[extName(name)] || 'application/octet-stream';

module.exports = { probeSize, download, kindOf, mimeOf, extName, target };
