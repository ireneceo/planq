// Cue 스테이징 화면 서버 — 작업 폴더의 빌드본(dev-frontend-build)을 :3017 에 띄우고 /api·소켓은 :3013 으로 넘긴다 (check-stage4-ui·5-ui·handoff-ui 가 쓴다)
//   사용: node dev-backend/scripts/cue-staging/web.js [포트=3017] [백엔드=3013]   · 이 컴퓨터 안에서만(127.0.0.1) · 2시간 뒤 스스로 꺼짐
'use strict';
const http = require('http');
const net = require('net');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2] || 3017);
const BACK = Number(process.argv[3] || 3013);
const DIR = path.resolve(__dirname, '../../../dev-frontend-build');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
// 백엔드는 허용한 주소에서 온 요청만 받는다(CORS) — 이 시험 서버는 개발 주소인 척 넘긴다(허용 목록에 localhost 를 더하지 않는다)
const headersOf = (req) => (req.headers.origin ? { ...req.headers, origin: 'https://dev.planq.kr' } : req.headers);
const proxied = (u) => /^\/(api|socket\.io|uploads)(\/|\?|$)/.test(u);

const server = http.createServer((req, res) => {
  if (proxied(req.url)) {
    const up = http.request({ host: '127.0.0.1', port: BACK, path: req.url, method: req.method, headers: headersOf(req) }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(up);
    return;
  }
  const p = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(DIR, p);
  if (!f.startsWith(DIR) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    if (path.extname(p)) { res.writeHead(404); res.end(); return; }   // 없는 조각을 index.html 로 답하면 깨진 빌드가 초록으로 보인다
    f = path.join(DIR, 'index.html');
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(f).pipe(res);
});
server.on('upgrade', (req, sock, head) => {
  const up = net.connect(BACK, '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(headersOf(req)).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    up.write(head); up.pipe(sock); sock.pipe(up);
  });
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
});
server.listen(PORT, '127.0.0.1', () => console.log(`web :${PORT} → :${BACK} (${DIR})`));
setTimeout(() => process.exit(0), 2 * 3600 * 1000).unref();
