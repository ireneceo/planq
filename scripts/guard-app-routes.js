#!/usr/bin/env node
// ⑥ 멀티탭 — shell(App.tsx) 의 MainLayout 래핑 인증 라우트 == pane config(routes/appRoutes.tsx) drift 가드.
// 두 벌이 어긋나 데스크탑/모바일 한쪽만 404 나는 사고를 기계로 차단(Fable 지적).
// 신규 인증 페이지 추가 시 양쪽에 넣어야 통과. 실행: node scripts/guard-app-routes.js
const fs = require('fs');
const path = require('path');
const FE = path.resolve(__dirname, '..', 'dev-frontend');

const app = fs.readFileSync(path.join(FE, 'src/App.tsx'), 'utf8');
const cfg = fs.readFileSync(path.join(FE, 'src/routes/appRoutes.tsx'), 'utf8');

// App.tsx: <Route ...> 블록별로, path 있고 element 가 <MainLayout> 포함, wildcard(*) 제외
const appPaths = [];
for (const b of app.split(/<Route\s/).slice(1)) {
  const pm = b.match(/^path="([^"]+)"/);
  if (!pm) continue;
  const p = pm[1];
  if (p.endsWith('*')) continue;              // wildcard 는 config 밖(App 전용)
  if (/<MainLayout>/.test(b)) appPaths.push(p);
}

// appRoutes.tsx: { path: '...' }
const cfgPaths = [...cfg.matchAll(/\{\s*path:\s*'([^']+)'/g)].map((m) => m[1]);

const A = new Set(appPaths), C = new Set(cfgPaths);
const missingInCfg = [...A].filter((p) => !C.has(p));  // App 엔 있는데 config 누락 → pane 에서 404
const extraInCfg = [...C].filter((p) => !A.has(p));    // config 엔 있는데 App 누락 → shell 에서 404

// ② 넘기기(<Navigate>) — App.tsx 에만 쓰면 탭 pane(데스크탑·아이패드)에서 빈 탭이 된다(2026-12-14 /admin 실측).
//   로그인 앱 안의 넘기기는 routes/appRedirects.ts 표에 두고 두 라우터가 같이 읽는다. 아래는 로그인 밖 공개 화면 넘기기만.
const PUBLIC_REDIRECTS = new Set(['/beta', '/wiki', '/blog', '/knowledge']);
const strayRedirects = [];
for (const b of app.split(/<Route\s/).slice(1)) {
  const pm = b.match(/^path="([^"]+)"\s+element=\{<Navigate\b/);
  if (pm && !PUBLIC_REDIRECTS.has(pm[1])) strayRedirects.push(pm[1]);
}
const pane = fs.readFileSync(path.join(FE, 'src/components/Tab/TabPane.tsx'), 'utf8');
const redirectsWired = /APP_REDIRECTS\.map/.test(app) && /APP_REDIRECTS\.map/.test(pane);
if (strayRedirects.length || !redirectsWired) {
  console.error('✗ REDIRECT DRIFT — 넘기기가 한쪽 라우터에만 있다:');
  if (strayRedirects.length) console.error('  App.tsx 에 직접 쓴 넘기기(routes/appRedirects.ts 로 옮길 것):', strayRedirects.join(', '));
  if (!redirectsWired) console.error('  APP_REDIRECTS 를 App.tsx·TabPane.tsx 둘 다 읽어야 한다');
  process.exit(1);
}

if (missingInCfg.length || extraInCfg.length) {
  console.error('✗ ROUTE DRIFT — shell(App.tsx) 과 pane(appRoutes.tsx) 라우트 불일치:');
  if (missingInCfg.length) console.error('  config 누락(App 에만):', missingInCfg.join(', '));
  if (extraInCfg.length) console.error('  App 누락(config 에만):', extraInCfg.join(', '));
  process.exit(1);
}
// ③ 고객에게 여는 주소 — roles 를 안 적으면 고객에게도 열린다. 직원 전용이면 roles, 고객에게도 열면 clientAccess.CLIENT_OPEN_PATHS 에 적는다.
//   (2026-12-28 실측: 직원용 화면 13곳이 roles 가 빠진 채 고객에게 주소로 열렸다 · docs/CLIENT_SCREEN_FIT_DESIGN.md)
const access = fs.readFileSync(path.join(FE, 'src/routes/clientAccess.ts'), 'utf8');
const openBlock = (access.match(/CLIENT_OPEN_PATHS = \[([\s\S]*?)\n\];/) || [])[1] || '';
const clientOpen = new Set([...openBlock.replace(/\/\/[^\n]*/g, '').matchAll(/'(\/[^']*)'/g)].map((m) => m[1]));
const cfgRows = [...cfg.matchAll(/\{\s*path:\s*'([^']+)',\s*(roles:\s*(\[[^\]]*\]|\w+))?/g)].map((m) => ({ path: m[1], roles: m[3] || '' }));
const opensToClient = (r) => !r.roles || /'client'/.test(r.roles);
const undeclared = cfgRows.filter((r) => opensToClient(r) && !clientOpen.has(r.path)).map((r) => r.path);
const stale = [...clientOpen].filter((p) => !cfgRows.some((r) => r.path === p && opensToClient(r)));
// App.tsx 쪽도 같은 판정이어야 한다 — 한쪽만 막으면 폰(껍데기)이나 앱 탭 한쪽에서 그대로 열린다
const appOpen = new Set();
for (const b of app.split(/<Route\s/).slice(1)) {
  const pm = b.match(/^path="([^"]+)"/);
  if (!pm || pm[1].endsWith('*') || !/<MainLayout>/.test(b)) continue;
  const role = (b.match(/requiredRole=\{([^}]*)\}/) || [])[1] || '';
  if (!role || /'client'/.test(role)) appOpen.add(pm[1]);
}
const roleDrift = cfgRows.filter((r) => opensToClient(r) !== appOpen.has(r.path)).map((r) => r.path);
if (!clientOpen.size || undeclared.length || stale.length || roleDrift.length) {
  console.error('✗ CLIENT ACCESS — 고객에게 여는 주소가 정해지지 않았다(routes/clientAccess.ts):');
  if (undeclared.length) console.error('  roles 도 없고 고객 목록에도 없음:', undeclared.join(', '));
  if (stale.length) console.error('  고객 목록에 있지만 열려 있지 않음:', stale.join(', '));
  if (roleDrift.length) console.error('  App.tsx 와 appRoutes.tsx 의 고객 허용이 다름:', roleDrift.join(', '));
  process.exit(1);
}
console.log(`✓ app/pane 인증 라우트 일치 (${A.size}개) · 고객에게 여는 주소 ${clientOpen.size}개`);
