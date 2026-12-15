#!/usr/bin/env node
// PlanQ 데스크탑 앱 패키지 만들기 — node scripts/build.js <win|win-store|mac> [--origin https://planq.kr]
//   win-store = Microsoft Store 제출용 MSIX(.appx) — 윈도우 기계에서만 만들어진다(codemagic desktop-win-store).
//     Store 정체(파트너 센터 «제품 ID» 화면 값)는 환경변수 셋: PLANQ_STORE_IDENTITY_NAME · PLANQ_STORE_PUBLISHER(CN=…) ·
//     PLANQ_STORE_PUBLISHER_NAME. 서명은 Store 가 한다(우리는 무서명으로 올린다). 자동 업데이트 목록은 만들지 않는다.
//
// 하는 일 (docs/DESKTOP_APP_DESIGN.md §3-1·§3-8·§8-G):
//   1) .stage/ 에 실을 것만 옮긴다 — src/(preload 의 «@test-only» 구역은 잘라냄) · build/ 아이콘 · package.json(실행 의존성만)
//      test/ 폴더와 시험 훅은 **들어가지 않는다**.
//   2) src/origin.json 에 출처 한 값을 박는다(운영 https://planq.kr 기본 · 개발 빌드는 --origin https://dev.planq.kr).
//      앱은 실행 중 출처를 바꿀 수 없다 — 탐색 잠금의 기준이다.
//   3) electron-builder — 윈도우 NSIS(x64, 이 리눅스 서버에서 wine 으로) / 맥 dmg+zip(맥 장비 = codemagic desktop_mac).
//      자동 업데이트 목록(latest.yml · latest-mac.yml)은 <origin>/desktop/ 기준으로 같이 만든다.
//   4) 만든 뒤 scripts/check.js 로 «패키지에 시험 표면 0» 을 확인한다(실패하면 exit 1).
//
// 서명: 윈도우 코드서명·맥 Developer ID 는 Irene 할 일(인증서). 없으면 무서명으로 만든다(윈도우 SmartScreen 경고 ·
//   맥 Gatekeeper 경고 + 맥 자동 업데이트 불가). 서명 정보는 electron-builder 표준 환경변수(CSC_LINK 등)로만 받는다.
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const STAGE = path.join(ROOT, '.stage');
const target = process.argv[2];
if (!['win', 'win-store', 'mac'].includes(target)) { console.error('usage: node scripts/build.js <win|win-store|mac> [--origin URL]'); process.exit(2); }
const STORE = target === 'win-store';
const storeId = {
  identityName: process.env.PLANQ_STORE_IDENTITY_NAME,
  publisher: process.env.PLANQ_STORE_PUBLISHER,
  publisherDisplayName: process.env.PLANQ_STORE_PUBLISHER_NAME,
};
if (STORE && (!storeId.identityName || !/^CN=/.test(storeId.publisher || '') || !storeId.publisherDisplayName)) {
  console.error('[desktop-build] win-store 는 파트너 센터 값 셋이 필요하다: PLANQ_STORE_IDENTITY_NAME · PLANQ_STORE_PUBLISHER(CN=…) · PLANQ_STORE_PUBLISHER_NAME');
  process.exit(2);
}
// 맥 공개 빌드(codemagic desktop-mac 이 PLANQ_MAC_SIGN=1) — 서명·공증 값이 하나라도 빠지면 무서명으로 «성공» 하지 않고 멈춘다(2026-12-01)
const MAC_SIGN_KEYS = ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'];
if (target === 'mac' && process.env.PLANQ_MAC_SIGN === '1') {
  const miss = MAC_SIGN_KEYS.filter((k) => !String(process.env[k] || '').trim());
  if (miss.length) { console.error(`[desktop-build] PLANQ_MAC_SIGN=1 인데 맥 서명·공증 값이 없다: ${miss.join(', ')} (Codemagic 그룹 planq_desktop_mac)`); process.exit(2); }
  console.log(`[desktop-build] 맥 서명·공증 켬 — 팀 ${process.env.APPLE_TEAM_ID}`);
}
const oi = process.argv.indexOf('--origin');
const origin = new URL(oi > 0 ? process.argv[oi + 1] : (process.env.PLANQ_DESKTOP_ORIGIN || 'https://planq.kr')).origin;
if (!/^https:\/\/(dev\.)?planq\.kr$/.test(origin)) { console.error(`[desktop-build] 출처는 planq.kr / dev.planq.kr 만: ${origin}`); process.exit(2); }

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const electronVersion = String(pkg.devDependencies.electron).replace(/^[^\d]*/, '');

// planq://open 앱 경로 — 정본(scripts/native-link-paths.js)과 다르면 만들지 않는다(2026-11-25)
{
  const want = require(path.join(ROOT, '..', 'scripts', 'native-link-paths.js')).prefixes;
  const have = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'link-paths.json'), 'utf8')).prefixes;
  if (JSON.stringify(want) !== JSON.stringify(have)) { console.error('[desktop-build] src/link-paths.json 이 정본과 다르다 — node scripts/cap-link-domains.js'); process.exit(2); }
}

// ── 1) .stage ──
fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(path.join(STAGE, 'src'), { recursive: true });
fs.mkdirSync(path.join(STAGE, 'build'), { recursive: true });
const stripTestOnly = (code) => code.replace(/\/\/ @test-only-start[\s\S]*?\/\/ @test-only-end\n?/g, '');
for (const f of fs.readdirSync(path.join(ROOT, 'src'))) {
  if (f === 'origin.json') continue;
  let code = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
  if (f.endsWith('.js')) code = stripTestOnly(code);
  fs.writeFileSync(path.join(STAGE, 'src', f), code);
}
fs.copyFileSync(path.join(ROOT, 'build', 'icon.png'), path.join(STAGE, 'build', 'icon.png'));
// 맥 독·런치패드 아이콘 — Icon Composer 묶음(scripts/make-mac-icon.js). 옛 .icns 만 넣으면 macOS 26 이 회색 판(아이콘 감옥) 안에 줄여 넣는다
fs.cpSync(path.join(ROOT, 'build', 'PlanQ.icon'), path.join(STAGE, 'build', 'PlanQ.icon'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'build', 'entitlements.mac.plist'), path.join(STAGE, 'build', 'entitlements.mac.plist'));   // 맥 서명 권한(마이크)
if (STORE) {
  // Store 타일 그림(build/appx — scripts/make-appx-assets.js) · 자동 실행 StartupTask
  fs.cpSync(path.join(ROOT, 'build', 'appx'), path.join(STAGE, 'build', 'appx'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'build', 'appx-extensions.xml'), path.join(STAGE, 'build', 'appx-extensions.xml'));
}
fs.writeFileSync(path.join(STAGE, 'src', 'origin.json'), JSON.stringify({ origin }) + '\n');
fs.writeFileSync(path.join(STAGE, 'package.json'), JSON.stringify({
  name: pkg.name, productName: pkg.productName, version: pkg.version, description: pkg.description,
  main: pkg.main, author: pkg.author, homepage: pkg.homepage, private: true,
  dependencies: pkg.dependencies,
}, null, 2) + '\n');
console.log(`[desktop-build] stage 준비 — 출처 ${origin} · electron ${electronVersion} · v${pkg.version}`);
execFileSync('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: STAGE, stdio: 'inherit' });

// ── 2) electron-builder 설정 ──
const config = {
  appId: 'kr.planq.desktop',
  productName: 'PlanQ',
  electronVersion,
  directories: { output: path.join(ROOT, 'dist', `${origin.includes('dev.') ? 'dev' : 'prod'}${STORE ? '-store' : ''}`), buildResources: 'build' },
  files: ['src/**', 'package.json', 'node_modules/**'],
  icon: 'build/icon.png',
  protocols: [{ name: 'PlanQ', schemes: ['planq'] }],
  publish: [{ provider: 'generic', url: `${origin}/desktop/` }],
  artifactName: 'PlanQ-${version}-${os}-${arch}.${ext}',
  win: { target: [{ target: 'nsis', arch: ['x64'] }], artifactName: 'PlanQ-Setup-${version}.${ext}' },
  nsis: { oneClick: true, perMachine: false, createDesktopShortcut: true, createStartMenuShortcut: true, shortcutName: 'PlanQ' },
  mac: {
    target: [{ target: 'dmg', arch: ['universal'] }, { target: 'zip', arch: ['universal'] }],   // zip 은 자동 업데이트용
    category: 'public.app-category.productivity',
    // Icon Composer(.icon) — electron-builder 가 actool(Xcode 26+)로 Assets.car(macOS 26 새 아이콘) + icon.icns(옛 macOS) 를 둘 다 넣는다.
    //   Xcode 26 미만 맥에서는 «Is Xcode 26 or higher installed?» 로 멈춘다(codemagic.yaml desktop-mac 은 xcode: latest). 윈도우·트레이는 build/icon.png 그대로
    icon: 'build/PlanQ.icon',
    hardenedRuntime: true,
    // 서명·공증 때만 의미가 있다 — 마이크 권한(audio-input)이 없으면 서명한 앱에서 Q note 녹음이 막힌다.
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    extendInfo: { NSMicrophoneUsageDescription: 'PlanQ uses the microphone for Q Note meeting notes.' },
  },
};
if (STORE) {
  config.win = { target: [{ target: 'appx', arch: ['x64'] }], artifactName: 'PlanQ-Store-${version}.${ext}' };
  config.appx = {
    ...storeId,
    applicationId: 'PlanQ',
    displayName: 'PlanQ',
    backgroundColor: 'transparent',
    languages: ['ko-KR', 'en-US'],
    addAutoLaunchExtension: false,
    customExtensionsPath: 'build/appx-extensions.xml',
    // runFullTrust 는 electron-builder 가 늘 넣는다. 마이크(Q note) — MSIX 는 선언이 없으면 윈도우가 막는다
    capabilities: ['internetClient', 'microphone'],
  };
  delete config.publish;   // Store 가 업데이트를 배달한다 — latest.yml 을 만들지 않는다(main.js 도 STORE 면 electron-updater 끔)
}
// ── 윈도우 코드 서명 (docs/DESKTOP_APP_PHASE2.md §6-3 · 2026-11-26 Irene «권고대로» ② 인증서 + 사이트 직접 내려받기) ──
// 값은 env 또는 secrets/win-sign.env(저장소 밖으로 안 나감 · .gitignore) — 다 있으면 서명, 없으면 예전처럼 무서명.
// PLANQ_WIN_SIGN=1 이면 값이 빠졌을 때 무서명으로 넘어가지 않고 멈춘다(공개용 빌드).
if (target === 'win') {
  const signEnvFile = process.env.PLANQ_WIN_SIGN_ENV || path.join(ROOT, '..', 'secrets', 'win-sign.env');
  if (fs.existsSync(signEnvFile)) {
    for (const line of fs.readFileSync(signEnvFile, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  const { missingKeys } = require('./sign-win');
  const miss = missingKeys();
  const publisher = String(process.env.PLANQ_WIN_PUBLISHER || '').trim();
  if (miss.length === 0 && publisher) {
    // publisherName = 인증서 CN 그대로. 갱신 때 표기가 바뀌면 자동 업데이트가 조용히 거절된다 — 새 이름은 배열에 «더해» 한 버전 내보낸다
    config.win.signtoolOptions = { sign: path.join(__dirname, 'sign-win.js'), publisherName: publisher.split('|').map((s) => s.trim()).filter(Boolean) };
    console.log(`[desktop-build] 윈도우 서명 켬 — 게시자 ${publisher}`);
  } else if (process.env.PLANQ_WIN_SIGN === '1') {
    console.error(`[desktop-build] PLANQ_WIN_SIGN=1 인데 서명 값이 없다: ${[...miss, ...(publisher ? [] : ['PLANQ_WIN_PUBLISHER'])].join(', ')}`);
    process.exit(2);
  } else {
    console.log('[desktop-build] 윈도우 서명 값 없음 — 무서명 빌드(비공개 파일럿 전용 · 공개 버튼 주소에 올리지 않는다)');
  }
}
// 맥 공개 빌드는 인증서를 못 찾으면 무서명으로 넘어가지 않고 실패한다(electron-builder 기본은 경고만)
if (target === 'mac' && process.env.PLANQ_MAC_SIGN === '1') config.forceCodeSigning = true;
fs.writeFileSync(path.join(STAGE, 'electron-builder.json'), JSON.stringify(config, null, 2));

// ── 3) 만들기 ──
const bin = path.join(ROOT, 'node_modules', '.bin', 'electron-builder');
const env = { ...process.env };
if (!env.CSC_LINK) env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';   // 인증서가 없으면 무서명(설계 §6 Irene 할 일 ①③)
execFileSync(bin, [`--${STORE ? 'win' : target}`, '--projectDir', STAGE, '--config', 'electron-builder.json', '--publish', 'never'], { cwd: ROOT, stdio: 'inherit', env });

// ── 4) 시험 표면 0 확인 ──
execFileSync(process.execPath, [path.join(__dirname, 'check.js'), STORE ? 'win-store' : target, config.directories.output], { stdio: 'inherit' });
// ── 4-1) 맥 아이콘 확인 — macOS 26 새 아이콘(Assets.car + CFBundleIconName)이 실제로 들어갔는가(서명 여부와 상관없이) ──
if (target === 'mac' && process.platform === 'darwin') {
  const out = config.directories.output;
  const apps = fs.readdirSync(out).filter((d) => d.startsWith('mac')).map((d) => path.join(out, d, 'PlanQ.app')).filter((p) => fs.existsSync(p));
  for (const app of apps) {
    const plist = require('child_process').spawnSync('plutil', ['-extract', 'CFBundleIconName', 'raw', path.join(app, 'Contents', 'Info.plist')], { encoding: 'utf8' });
    const car = fs.existsSync(path.join(app, 'Contents', 'Resources', 'Assets.car'));
    const icns = fs.existsSync(path.join(app, 'Contents', 'Resources', 'icon.icns'));
    const ok = plist.status === 0 && plist.stdout.trim() === 'Icon' && car && icns;
    console.log(`[desktop-mac-icon] ${path.basename(path.dirname(app))}: CFBundleIconName=${(plist.stdout || '').trim() || '없음'} · Assets.car ${car ? '있음' : '없음'} · icon.icns ${icns ? '있음' : '없음'} → ${ok ? 'OK' : 'FAIL'}`);
    if (!ok) process.exit(1);
  }
}
// ── 5) 맥 서명·공증 확인 — 로그에 «서명됨·공증 붙음·Gatekeeper 통과» 를 남긴다(맥 장비에서만) ──
if (target === 'mac' && process.platform === 'darwin' && env.CSC_LINK) {
  const out = config.directories.output;
  const apps = fs.readdirSync(out).filter((d) => d.startsWith('mac')).map((d) => path.join(out, d, 'PlanQ.app')).filter((p) => fs.existsSync(p));
  if (!apps.length) { console.error('[desktop-build] 맥 확인: PlanQ.app 을 못 찾음'); process.exit(1); }
  for (const app of apps) {
    for (const [label, cmd, args] of [
      ['서명', 'codesign', ['--verify', '--deep', '--strict', '--verbose=2', app]],
      ['서명 주체', 'codesign', ['-dv', app]],
      ['공증 붙음(staple)', 'xcrun', ['stapler', 'validate', app]],
      ['Gatekeeper', 'spctl', ['--assess', '--type', 'execute', '--verbose=4', app]],
    ]) {
      try {
        const r = require('child_process').spawnSync(cmd, args, { encoding: 'utf8' });
        const text = `${r.stdout || ''}${r.stderr || ''}`.trim();
        console.log(`[desktop-mac-verify] ${label}: ${r.status === 0 ? 'OK' : 'FAIL'}\n${text}`);
        if (r.status !== 0) process.exit(1);
      } catch (e) { console.error(`[desktop-mac-verify] ${label}: 실행 못 함 ${e.message}`); process.exit(1); }
    }
  }
  console.log('[desktop-mac-verify] PASS — 서명·공증·Gatekeeper 모두 통과');
}
console.log(`[desktop-build] 완료 → ${config.directories.output}`);
