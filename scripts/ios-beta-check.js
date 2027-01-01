#!/usr/bin/env node
// iOS 빌드 직전 안전 점검 — **어느 서버를 가리키는 빌드인지** 를 사람이 눈으로 보게 한다.
//
// 왜 필요한가: capacitor.config.ts 의 기본값은 dev.planq.kr 이다(실수로 테스트 빌드가 운영을
//   건드리지 않게 한 의도적 dev-first). 그런데 **TestFlight 배포에서는 위험이 뒤집힌다** —
//   그냥 Xcode 를 열어 아카이브하면 테스터 전원이 개발 서버를 쓰게 된다.
//   생성물(ios/App/App/capacitor.config.json)은 gitignore 라 코드 리뷰로도 안 걸린다.
//   그래서 아카이브 전에 이 스크립트로 목표 서버를 확인한다.
//
// 사용:  node scripts/ios-beta-check.js            현재 목표 확인
//        node scripts/ios-beta-check.js --expect-prod   운영을 가리켜야 하는데 아니면 exit 1
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const GEN = path.join(ROOT, 'dev-frontend/ios/App/App/capacitor.config.json');
const AASA = path.join(ROOT, 'dev-frontend/public/.well-known/apple-app-site-association');

const fail = [];
const warn = [];

if (!fs.existsSync(GEN)) {
  console.log('✗ 생성된 iOS config 가 없습니다 — 먼저 `npm run cap:sync:prod` 를 실행하세요.');
  process.exit(1);
}
const cfg = JSON.parse(fs.readFileSync(GEN, 'utf8'));
const url = (cfg.server && cfg.server.url) || '(없음)';
const isProd = url === 'https://planq.kr';

console.log('━'.repeat(52));
console.log('  iOS 빌드 목표 서버:', url);
console.log('  appId:', cfg.appId, '/ appName:', cfg.appName);
console.log('━'.repeat(52));

if (process.argv.includes('--expect-prod') && !isProd) {
  fail.push(`목표가 운영이 아닙니다 (${url}). TestFlight 빌드 전에 \`npm run cap:sync:prod\` 를 실행하세요.`);
}

// Universal Links — Team ID 가 치환됐는지
if (fs.existsSync(AASA)) {
  const aasa = fs.readFileSync(AASA, 'utf8');
  if (aasa.includes('__APPLE_TEAM_ID__')) {
    warn.push('AASA 의 Team ID 가 아직 치환되지 않았습니다 — Universal Links(링크로 앱 열기)가 동작하지 않습니다. `node scripts/ios-set-team-id.js <TEAM_ID>`');
  }
}

// 아이콘이 Capacitor 기본 로고인지 (파일 크기로 판별 — 기본 로고는 110522 bytes)
const ICON = path.join(ROOT, 'dev-frontend/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
if (fs.existsSync(ICON) && fs.statSync(ICON).size === 110522) {
  fail.push('앱 아이콘이 Capacitor 기본 로고입니다 — 교체하지 않으면 남의 로고로 제출하게 됩니다.');
}

// 생성물이 **소스보다 오래됐는가** — `cap sync` 를 잊고 아카이브하면 옛 설정으로 나간다.
//   실제로 2026-09-14 실측 시 iOS 생성물(8/25)은 presentationOptions 가 빈 배열이었다 —
//   그 상태로 빌드하면 8/27 에 고친 "포그라운드도 OS 배너" 가 되돌아간다.
{
  const SRC = path.join(ROOT, 'dev-frontend/capacitor.config.ts');
  if (fs.existsSync(SRC) && fs.statSync(GEN).mtimeMs < fs.statSync(SRC).mtimeMs) {
    warn.push('생성된 config 가 capacitor.config.ts 보다 오래됐습니다 — 아카이브 전에 `npm run cap:beta`(또는 cap:beta:android) 를 실행하세요.');
  }
}

// 오프라인 폴백 화면이 **이 빌드의 서버**로 돌아갈 수 있는지 (2026-09-14).
//   errorPath 로 뜨는 화면은 앱 번들 안의 로컬 파일이라, 서버 URL 이 안 박혀 있으면
//   한 번 떨어진 사용자가 영영 못 나온다(알림을 눌러도 그 화면 그대로).
{
  const { execFileSync } = require('child_process');
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts/cap-offline-fallback.js'), '--check'], { stdio: 'pipe' });
    console.log('  오프라인 폴백: 서버 URL 일치');
  } catch (e) {
    fail.push('오프라인 폴백의 서버 URL 이 server.url 과 다릅니다 — `node scripts/cap-offline-fallback.js` 를 실행하세요.\n     ' + String(e.stdout || '').trim());
  }
}

// 공유 확장(ShareExtension) — 본 앱과 버전·App Group 이 같은가 (#434 ② iOS, docs/NATIVE_SHARE_RECEIVE.md 결정 8).
//   버전이 다르면 App Store Connect 가 업로드를 거부한다(빌드 40분 뒤에야 안다).
//   App Group 이 빠지거나 다르면 확장이 넘긴 파일을 본 앱이 못 읽는다 — 공유가 조용히 사라진다.
//   cap-link-domains.js 가 App.entitlements 를 다시 쓰므로 그 회귀를 여기서 잡는다.
for (const f of checkShareExtension()) fail.push(f);
for (const f of checkMinIos()) fail.push(f);
// 뒤에서 하는 사무실 도착 확인 — 등록·예약·와이파이 조건·위치 안 읽음
for (const f of require('./native-presence-check').run().bad) fail.push(f);
// 화면이 꺼져도 음성 기록 유지 — 권한·등록·문구 짝. 스토어 제출 조건은 알림만(TestFlight·직접 설치 빌드는 막지 않는다)
for (const f of require('./native-rec-keep-check').run().bad) fail.push(f);
{ const miss = require('./native-rec-keep-check').store('ios'); if (miss.length) warn.push(`스토어 제출 금지 — 음성 기록 유지: ${miss.join(' · ')}`); }

// 최소 iOS — Codemagic 의 Xcode(27.x)는 15.0 미만 타깃을 거절한다(2026-12-13 아카이브 실패 65).
//   우리 타깃(App·공유 확장·위젯)과 Podfile(platform + Pods 강제 올림) 셋을 같이 본다.
function checkMinIos() {
  const MIN = 15.0;
  const out = [];
  const IOS = path.join(ROOT, 'dev-frontend/ios/App');
  const pbx = fs.readFileSync(path.join(IOS, 'App.xcodeproj/project.pbxproj'), 'utf8');
  const low = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map((m) => m[1]).filter((v) => parseFloat(v) < MIN);
  if (low.length) out.push(`project.pbxproj 최소 iOS 가 ${MIN} 미만인 설정 ${low.length}개 (${[...new Set(low)].join(', ')}) — 새 Xcode 가 아카이브를 거절한다`);
  const pod = fs.readFileSync(path.join(IOS, 'Podfile'), 'utf8');
  const plat = /platform :ios, '([\d.]+)'/.exec(pod);
  if (!plat || parseFloat(plat[1]) < MIN) out.push(`Podfile platform :ios 가 ${MIN} 미만이거나 없음 (${plat ? plat[1] : '없음'})`);
  if (!new RegExp(`IPHONEOS_DEPLOYMENT_TARGET'\\] = '${MIN.toFixed(1)}'`).test(pod)) out.push(`Podfile post_install 이 Pods 타깃을 ${MIN.toFixed(1)} 로 올리지 않음 — Capacitor 플러그인 podspec 은 14.0 이다`);
  if (!out.length) console.log(`  최소 iOS: ${MIN.toFixed(1)} 이상 (앱 타깃 · Podfile · Pods 강제)`);
  return out;
}

function checkShareExtension() {
  const out = [];
  const IOS = path.join(ROOT, 'dev-frontend/ios/App');
  const pbx = fs.readFileSync(path.join(IOS, 'App.xcodeproj/project.pbxproj'), 'utf8');
  // 번들 ID 별 설정값 (Debug·Release 모두)
  const byBundle = {};
  for (const m of pbx.matchAll(/isa = XCBuildConfiguration;[\s\S]*?buildSettings = \{([\s\S]*?)\n\t\t\t\};/g)) {
    const body = m[1];
    const get = (k) => { const r = new RegExp(`\\n\\s*${k} = "?([^";\\n]+)"?;`).exec(body); return r ? r[1] : null; };
    const id = get('PRODUCT_BUNDLE_IDENTIFIER');
    if (!id) continue;
    (byBundle[id] = byBundle[id] || []).push({ build: get('CURRENT_PROJECT_VERSION'), ver: get('MARKETING_VERSION') });
  }
  const app = byBundle['app.planq'];
  if (!app) { out.push('project.pbxproj 에 app.planq 설정이 없습니다'); return out; }
  // 확장 목록 — 공유 확장(#434 ②) · 아이폰 위젯(2026-12-08 docs/IOS_WIDGET_DESIGN.md). 새 확장도 여기에 한 줄.
  const EXTS = [
    { id: 'app.planq.ShareExtension', label: '공유 확장', dir: 'ShareExtension', ent: 'ShareExtension.entitlements' },
    { id: 'app.planq.Widget', label: '위젯', dir: 'PlanQWidget', ent: 'PlanQWidget.entitlements' },
  ];
  const plistVal = (rel, key) => {
    const t = fs.readFileSync(path.join(IOS, rel), 'utf8');
    const r = new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(t);
    return r ? r[1] : null;
  };
  const groups = (rel) => {
    const t = fs.readFileSync(path.join(IOS, rel), 'utf8');
    const r = /<key>com\.apple\.security\.application-groups<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(t);
    return r ? [...r[1].matchAll(/<string>([^<]+)<\/string>/g)].map((x) => x[1]).sort().join(',') : '';
  };
  const ga = groups('App/App.entitlements');
  const okLines = [];
  for (const X of EXTS) {
    const ext = byBundle[X.id];
    if (!ext) { console.log(`  ${X.label}: 타깃 없음 (건너뜀)`); continue; }
    const before = out.length;
    const vals = (k) => new Set([...app, ...ext].map((c) => c[k]));
    for (const [k, label] of [['build', 'CURRENT_PROJECT_VERSION'], ['ver', 'MARKETING_VERSION']]) {
      const s2 = vals(k);
      if (s2.size !== 1 || s2.has(null)) out.push(`${X.label}과 본 앱의 ${label} 가 다릅니다 (${[...s2].join(' / ')}) — 같은 값으로 맞추세요(다르면 업로드 거부).`);
    }
    // Info.plist — agvtool 이 숫자를 직접 써 넣었을 수도 있으니 두 파일 값도 맞춰 본다
    for (const key of ['CFBundleVersion', 'CFBundleShortVersionString']) {
      const a = plistVal('App/Info.plist', key);
      const e = plistVal(`${X.dir}/Info.plist`, key);
      if (a !== e) out.push(`Info.plist ${key} 가 다릅니다 — 본 앱 ${a} / ${X.label} ${e}`);
    }
    const ge = groups(`${X.dir}/${X.ent}`);
    if (!ga || ga !== ge) out.push(`App Group 이 다르거나 없습니다 — 본 앱 [${ga}] / ${X.label} [${ge}] (둘 다 group.app.planq)`);
    if (out.length === before) okLines.push(`${X.label} ${[...vals('ver')][0]} (${[...vals('build')][0]})`);
  }
  // 위젯 문구 ko/en 키 짝 — 한쪽만 있으면 그 언어에서 키 이름이 그대로 보인다
  const keysOf = (rel) => {
    const f = path.join(IOS, rel);
    if (!fs.existsSync(f)) return null;
    return new Set([...fs.readFileSync(f, 'utf8').matchAll(/^"([^"]+)"\s*=/gm)].map((m) => m[1]));
  };
  const ko = keysOf('PlanQWidget/ko.lproj/Localizable.strings');
  const en = keysOf('PlanQWidget/en.lproj/Localizable.strings');
  if (ko || en) {
    const miss = [...(ko || [])].filter((k) => !en || !en.has(k)).map((k) => `en 에 없음 ${k}`)
      .concat([...(en || [])].filter((k) => !ko || !ko.has(k)).map((k) => `ko 에 없음 ${k}`));
    if (miss.length) out.push(`위젯 문구 ko/en 키가 다릅니다 — ${miss.join(', ')}`);
    // Swift 가 쓰는 키가 문구 파일에 있는가
    const src = ['PlanQWidget.swift', 'WidgetStore.swift', 'TaskCheckIntent.swift'].map((n) => fs.readFileSync(path.join(IOS, 'PlanQWidget', n), 'utf8')).join('\n');
    const used = [...src.matchAll(/"(widget\.[A-Za-z.]+)"/g)].map((m) => m[1]);   // L("…")·App Intents 제목·삼항 안의 키까지
    const absent = [...new Set(used)].filter((k) => !ko || !ko.has(k));
    if (absent.length) out.push(`위젯 코드가 쓰는 문구 키가 문구 파일에 없습니다 — ${absent.join(', ')}`);
  }
  if (!out.length && okLines.length) console.log(`  확장: 버전·App Group 일치 (${okLines.join(' · ')} · ${ga})`);
  return out;
}

for (const w of warn) console.log('⚠  ' + w);
for (const f of fail) console.log('✗  ' + f);
if (!fail.length && !warn.length) console.log('✓ 점검 통과');
process.exit(fail.length ? 1 : 0);
