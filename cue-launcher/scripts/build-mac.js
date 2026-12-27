#!/usr/bin/env node
// PlanQ Cue PC 프로그램 — 맥 설치본(dmg) 만들기: node scripts/build-mac.js [--origin https://planq.kr|https://dev.planq.kr] [--check]
//   맥 장비에서만 끝까지 간다(codemagic cue-launcher-mac). 서명·공증 값이 하나라도 없으면 무서명으로 «성공» 하지 않고 멈춘다.
//   출처는 빌드 때 origin.json 에 박는다(실행 중 바꾸지 못함). --check 는 어디서나 — 값·출처 판정만 하고 만들지 않는다.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const i = process.argv.indexOf('--origin');
const api = (i > 0 ? process.argv[i + 1] : 'https://planq.kr') || '';
if (!['https://planq.kr', 'https://dev.planq.kr'].includes(api)) { console.error(`[cue-build] 출처는 planq.kr / dev.planq.kr 만: ${api}`); process.exit(2); }
const dev = api.includes('dev.');
const miss = ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'].filter((k) => !String(process.env[k] || '').trim());
if (miss.length) { console.error(`[cue-build] 서명·공증 값이 없다: ${miss.join(', ')} (Codemagic 그룹 planq_desktop_mac)`); process.exit(2); }
if (process.argv.includes('--check')) { console.log(`[cue-build] 준비됨 — ${api}`); process.exit(0); }
if (process.platform !== 'darwin') { console.error('[cue-build] 맥 장비에서만 만든다'); process.exit(2); }

const file = path.join(ROOT, 'origin.json');
const before = fs.readFileSync(file, 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const out = path.join(ROOT, 'dist', dev ? 'dev' : 'prod');
const name = dev ? 'PlanQ Cue Dev' : 'PlanQ Cue';
const config = { ...pkg.build, appId: `${pkg.build.appId}${dev ? '.dev' : ''}`, productName: name, forceCodeSigning: true, directories: { output: out }, artifactName: `PlanQ-Cue-${dev ? 'dev-' : ''}\${version}-\${arch}.\${ext}` };
// 개발용은 맥 종류별로 나눈다 — 합본(236MB)은 상황판 파일 전달 한도(200MB)를 넘는다. 운영용은 고를 것 없게 합본 하나
if (dev) config.mac = { ...config.mac, target: [{ target: 'dmg', arch: ['arm64', 'x64'] }] };
fs.mkdirSync(out, { recursive: true });
const cfgFile = path.join(out, 'builder.json');
fs.writeFileSync(cfgFile, JSON.stringify(config));
const run = (label, cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: label ? 'pipe' : 'inherit' });
  if (label) console.log(`[cue-mac-verify] ${label}: ${r.status === 0 ? 'OK' : 'FAIL'}\n${`${r.stdout || ''}${r.stderr || ''}`.trim()}`);
  return r.status === 0;
};
let ok;
try {
  fs.writeFileSync(file, `${JSON.stringify({ api, mcp: `${api}/agent/mcp`, issuer: `${api}/agent`, channel: dev ? 'dev' : 'prod' })}\n`);
  ok = run('', path.join(ROOT, 'node_modules/.bin/electron-builder'), ['--mac', '--publish', 'never', '--config', cfgFile]);
} finally { fs.writeFileSync(file, before); }
if (!ok) process.exit(1);
const apps = fs.readdirSync(out).filter((d) => d.startsWith('mac')).map((d) => path.join(out, d, `${name}.app`)).filter((p) => fs.existsSync(p));
if (!apps.length) { console.error('[cue-build] 만든 앱을 못 찾음'); process.exit(1); }
for (const app of apps) {
  ok = run('서명', 'codesign', ['--verify', '--deep', '--strict', '--verbose=2', app])
    && run('공증 붙음', 'xcrun', ['stapler', 'validate', app])
    && run('Gatekeeper', 'spctl', ['--assess', '--type', 'execute', '--verbose=4', app]);
  if (!ok) process.exit(1);
}
console.log('[cue-mac-verify] PASS — 서명·공증·Gatekeeper 모두 통과');
