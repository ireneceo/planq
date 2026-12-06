// SNS 공개 미디어 주소 — 무인증 (SNS 설계 §4 · DEMO_VIDEO_DESIGN §21.8 차단 3). server.js 에서 인증 라우터보다 앞 마운트.
//   GET /api/social-media/:token 하나. 판정은 services/social/socialMedia.resolve 한 함수 — 어떤 이유로 안 되든 같은 404(존재 여부를 흘리지 않음).
//   video/mp4 는 Range(206) 를 받는다(공급자가 나눠 받는다) · X-Robots-Tag noindex · 토큰당 요청 한도.
const express = require('express');
const fs = require('fs');
const rateLimit = require('express-rate-limit');
const { resolve } = require('../services/social/socialMedia');

const router = express.Router();

// 토큰당 시간 600회(영상 Range 조각 포함) · IP 분당 120
const perToken = rateLimit({ windowMs: 60 * 60_000, max: 600, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => `social-media-${String(req.params.token || '').slice(0, 64)}` });
const perIp = rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false });

function notFound(res) {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  return res.status(404).json({ success: false, message: 'not_found' });
}

router.get('/:token', perIp, perToken, async (req, res, next) => {
  try {
    const r = await resolve(req.params.token);
    if (!r) return notFound(res);
    const size = fs.statSync(r.abs).size;
    res.set({ 'Content-Type': r.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex, nofollow' });
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.get('range') || '');
    if (m && (m[1] || m[2])) {
      const start = m[1] ? +m[1] : Math.max(0, size - +m[2]);
      const end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
      if (!(start <= end && start < size)) return res.status(416).set('Content-Range', `bytes */${size}`).end();
      res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(r.abs, { start, end }).pipe(res);
    }
    res.set('Content-Length', size);
    return fs.createReadStream(r.abs).pipe(res);
  } catch (e) { next(e); }
});

module.exports = router;
