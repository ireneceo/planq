// services/imageInline.js — 그림을 **화면에 그리라고** 내보낼 때의 한 벌 (2027-01-01 · DECISIONS D169).
//
// 왜: 미리보기 문들이 저장된 형식값과 확장자만 믿었다. 둘 다 올리는 쪽이 정하는 값이라
//   이름만 .png 인 HTML·SVG 가 `image/png` · inline 으로 나갔고, 반대로 형식값이 비어 온 진짜 PNG 는
//   문마다 판정이 달라 안 그려졌다. 정본은 **파일 앞부분(시그니처)** 이다 — 여기 한 곳에서 본다.
// 규칙
//   · 진짜 그림(png·jpg·gif·webp·avif·bmp·ico) → 바이트에서 읽은 형식 + inline
//   · SVG(형식값·확장자가 SVG) → 종전대로 attachment + sandbox (본문·로고의 <img> 는 그대로 그려진다)
//   · 그 밖(그림이라고 우기는 것) → application/octet-stream + attachment
// 권한 판정은 하지 않는다 — 부르는 라우트가 **먼저** 끝낸다.
const fs = require('fs');
const { applyFileResponseHeaders } = require('./fileServing');

const HEAD_BYTES = 32;

/** 파일 앞부분으로 본 그림 형식. 그림이 아니면 null. */
function sniffImageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  const ascii = buf.toString('latin1', 0, 12);
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image/gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8) === 'WEBP') return 'image/webp';
  if (ascii.slice(4, 8) === 'ftyp' && /^avi[fs]$/.test(ascii.slice(8))) return 'image/avif';
  if (ascii.startsWith('BM') && buf.readUInt32LE(6) === 0) return 'image/bmp';
  if (buf.readUInt32BE(0) === 0x00000100) return 'image/x-icon';
  return null;
}

/** 본문 앞부분만 읽는다. 스트림(Drive 첫 열람)은 읽은 만큼 되돌려 놓아 뒤에서 처음부터 다시 읽힌다. */
async function peekHead(body) {
  if (body.buffer) return body.buffer.subarray(0, HEAD_BYTES);
  if (body.abs) {
    const fh = await fs.promises.open(body.abs, 'r');
    try {
      const b = Buffer.alloc(HEAD_BYTES);
      const { bytesRead } = await fh.read(b, 0, HEAD_BYTES, 0);
      return b.subarray(0, bytesRead);
    } finally { await fh.close(); }
  }
  const s = body.stream;
  const parts = []; let n = 0;
  while (n < HEAD_BYTES) {
    const chunk = s.read();
    if (chunk) { parts.push(chunk); n += chunk.length; continue; }
    if (s.readableEnded || s.destroyed) break;
    const more = await new Promise((resolve, reject) => {
      const off = () => { s.off('readable', onR); s.off('end', onE); s.off('close', onE); s.off('error', onX); };
      const onR = () => { off(); resolve(true); };
      const onE = () => { off(); resolve(false); };
      const onX = (e) => { off(); reject(e); };
      s.on('readable', onR); s.on('end', onE); s.on('close', onE); s.on('error', onX);
    });
    if (!more) break;
  }
  const head = Buffer.concat(parts);
  if (s.destroyed && !s.readableEnded) throw new Error('stream_closed');
  // 아주 작은 파일은 앞부분을 읽는 사이에 끝난다 — 되돌려 놓을 수 없어 읽은 것으로 새 스트림을 만든다(안 그러면 빈 파일이 나간다).
  if (s.readableEnded) body.stream = require('stream').Readable.from(n ? [head] : [], { objectMode: false });
  else if (n) s.unshift(head);
  // 'readable' 을 뗀 뒤 흐름 상태는 다음 틱에 풀린다 — 바로 on('data') 하면 안 흐른다.
  await new Promise(setImmediate);
  return head.subarray(0, HEAD_BYTES);
}

/**
 * inline 으로 보여 달라는 응답의 머리글. 그림이라고 적힌 것만 바이트를 보고, 그 밖(PDF·영상 등)은 fileServing 그대로.
 * @param file { mime_type, file_name }
 * @returns {Promise<string|null>} 진짜 그림이면 그 형식
 */
async function applyInlineHeaders(res, file, body, opts = {}) {
  const { isServableImage, isSvg } = require('./filePreview');
  const name = file.file_name || file.original_name || '';
  if (!isServableImage(file.mime_type, name) || isSvg(file.mime_type, name)) {
    applyFileResponseHeaders(res, file, { ...opts, inline: true });
    return null;
  }
  const real = await peekHead(body).then(sniffImageMime);
  applyFileResponseHeaders(res, { ...plain(file), file_name: name }, { ...opts, inline: !!real, mime: real || 'application/octet-stream' });
  return real;
}
const plain = (f) => ({ mime_type: f.mime_type });

/**
 * 그림 미리보기 응답 한 벌 — 바이트 확인 → `?w=` 줄인 것 → 원본 inline(그림 아니면 attachment).
 * ★ 권한 판정 **뒤에만** 부른다. cacheId 는 Drive 저장분의 줄인 그림 키(`drive:<id>`).
 */
async function sendImagePreview(req, res, body, file, { cacheId = null, cacheControl = 'private, max-age=3600', resizeOpts, disposition, tag = 'image' } = {}) {
  let real;
  try { real = await applyInlineHeaders(res, file, body, { disposition }); } catch (e) {
    console.error(`[${tag}] 앞부분 읽기 실패:`, e.message);
    for (const h of ['Content-Disposition', 'Content-Security-Policy']) res.removeHeader(h);
    return res.status(502).json({ success: false, message: 'stream_failed' });
  }
  if (real) {
    const resize = require('./imageResize');
    if (body.abs && await resize.maybeServeResized(req, res, body.abs, real, resizeOpts)) return undefined;
    if (!body.abs && body.stream && cacheId && await resize.resizeStreamAndServe(req, res, body.stream, real, cacheId, resizeOpts)) return undefined;
  }
  if (cacheControl) res.setHeader('Cache-Control', cacheControl);
  return require('./attachmentStorage').sendAttachmentBody(res, body, tag);
}

/** 링크(토큰) 화면의 그림 — 링크를 닫으면 오래 남지 않게 브라우저에 10분만 둔다(폴더 링크 썸네일과 같은 값). */
const LINK_PREVIEW = { cacheControl: 'private, max-age=600', resizeOpts: { cacheControl: 'private, max-age=600' } };

/** 링크(토큰) 첨부가 미리보기를 달라고 했는가 — 받기 주소 + `inline=1`. 그림일 때만. */
const wantsPreview = (req, mime, name) => String(req.query.inline || '') === '1' && require('./filePreview').isRenderableImage(mime, name);
/** 링크 첨부의 미리보기 주소 — 받기와 **같은 주소·같은 판정**에 inline=1 만 더한다. 그림이 아니면 undefined. */
const previewOfDownload = (url, mime, name) => (url && require('./filePreview').isRenderableImage(mime, name) ? `${url}${url.includes('?') ? '&' : '?'}inline=1` : undefined);

module.exports = { sniffImageMime, peekHead, applyInlineHeaders, sendImagePreview, LINK_PREVIEW, wantsPreview, previewOfDownload };
