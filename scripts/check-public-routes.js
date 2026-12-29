#!/usr/bin/env node
// 로그인 없이 열리는 화면이 «앱 셸 밖» 으로 판정되는가 — 빠지면 로그인한 데스크탑에서 탭 셸이 가로채 빈 화면이 된다.
//   2026-12-29: 회사 공개 페이지 /w/ 가 빠져, 로그인한 고객·대표가 자기 회사 페이지를 열면 비어 보였다(비로그인 검사만 있어 초록).
//   App.tsx 의 Route 중 ProtectedRoute·MainLayout·옮김(Navigate) 이 아닌 것 전부 ↔ utils/publicSurface + utils/nonAppPath.
const fs = require('fs');
const path = require('path');
const ROOT = process.env.PLANQ_GUARD_ROOT || path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'dev-frontend/src', f), 'utf8');

function unjudged({ app = read('App.tsx'), surface = read('utils/publicSurface.ts'), nonApp = read('utils/nonAppPath.ts') } = {}) {
  const list = (n) => [...new RegExp(`const ${n} = \\[([^\\]]*)\\]`).exec(surface)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const EXACT = list('EXACT'); const PREFIX = list('PREFIX');
  const NON_APP = new RegExp(/NON_APP_PATH_RE = \/(.*)\/;/.exec(nonApp)[1]);
  const routes = app.split('<Route ').slice(1).map((s) => ({ p: (/^\s*path="([^"]+)"/.exec(s) || [])[1], s }))
    .filter((r) => r.p && r.p !== '*' && !/ProtectedRoute|MainLayout|<Navigate |Redirect \/>\} \/>/.test(r.s.split('/>} />')[0] + '/>} />'))
    .map((r) => r.p.replace(/:[A-Za-z]+\??/g, 'x'));
  const bad = routes.filter((p) => !(EXACT.includes(p) || p === '/guide' || p === '/wiki' || PREFIX.some((x) => p.startsWith(x)) || NON_APP.test(p)));
  return { total: routes.length, bad: [...new Set(bad)] };
}
module.exports = { unjudged };
if (require.main === module) {
  const r = unjudged();
  console.log(`공개 화면 ${r.total}개 중 앱 셸이 가로채는 것 ${r.bad.length}개${r.bad.length ? `: ${r.bad.join(', ')}` : ''}`);
  process.exit(r.bad.length || r.total < 40 ? 1 : 0);
}
