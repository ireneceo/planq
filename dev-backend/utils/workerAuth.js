// 서버끼리 부르는 문의 인증 한 벌 — 라우터의 첫 미들웨어. 쓰는 곳: /api/video-worker(시연 영상 작업자 · docs/DEMO_VIDEO_DESIGN.md §20.4
//   Fable 비차단 9) · /api/ai-usage-ingest(개발 서버 AI 비용 합계 · docs/AI_COST_UNIFIED_DESIGN.md §2). 문마다 토큰이 따로다(접두어).
//   Bearer 토큰(64 hex)의 sha256 = .env <접두어>_TOKEN_SHA256 ∧ req.ip ∈ <접두어>_ALLOW_IPS.
//   실패는 401 하나(이유를 흘리지 않음) + 경고 로그(req.ip 만 — 토큰은 남기지 않음).
const crypto = require('crypto');

const hashOf = (prefix) => process.env[`${prefix}_TOKEN_SHA256`] || '';
function configured(prefix = 'VIDEO_WORKER') {
  return /^[0-9a-f]{64}$/i.test(hashOf(prefix));
}

function allowIps(prefix) {
  return String(process.env[`${prefix}_ALLOW_IPS`] || '').split(',').map((s) => s.trim()).filter(Boolean);
}

// ::ffff:1.2.3.4 → 1.2.3.4
const normIp = (ip) => String(ip || '').replace(/^::ffff:/, '');

function makeWorkerAuth(prefix) {
  const tag = prefix.toLowerCase().replace(/_/g, '-');
  return function workerAuth(req, res, next) {
    const deny = (why) => {
      console.warn(`[${tag}] 401 ${why} ip=${normIp(req.ip)}`);
      return res.status(401).json({ success: false, message: 'unauthorized' });
    };
    if (!configured(prefix)) return deny('not_configured');
    if (!allowIps(prefix).includes(normIp(req.ip))) return deny('ip');
    const m = /^Bearer ([0-9a-f]{64})$/i.exec(req.get('authorization') || '');
    if (!m) return deny('format');
    const got = crypto.createHash('sha256').update(m[1].toLowerCase()).digest();
    const want = Buffer.from(hashOf(prefix).toLowerCase(), 'hex');
    if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return deny('token');
    return next();
  };
}

module.exports = { workerAuth: makeWorkerAuth('VIDEO_WORKER'), makeWorkerAuth, configured, normIp };
