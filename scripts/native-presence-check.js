#!/usr/bin/env node
// 뒤에서 하는 사무실 도착 확인(docs/ATTENDANCE_ARRIVAL_DESIGN.md §9) — 앱 소스의 약속을 정적으로 본다. {ios,android}-beta-check.js 가 부른다.
//   아이폰은 이 서버에서 컴파일할 수 없다 — 여기서 못 잡는 것은 Codemagic 첫 빌드가 잡는다.
//   사용: node scripts/native-presence-check.js
const fs = require('fs');
const path = require('path');

const FE = path.join(process.env.PLANQ_GUARD_ROOT || path.resolve(__dirname, '..'), 'dev-frontend');
const read = (p) => fs.readFileSync(path.join(FE, p), 'utf8');
const code = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1');   // 주석은 보지 않는다
const count = (s, re) => (s.match(re) || []).length;

function run() {
  const bad = [];
  const need = (ok, msg) => { if (!ok) bad.push(msg); };
  const swift = code(read('ios/App/App/PresenceCheck.swift'));
  const app = code(read('ios/App/App/AppDelegate.swift'));
  const plist = code(read('ios/App/App/Info.plist'));
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj');
  const arr = (key) => { const m = new RegExp(`<key>${key}</key>\\s*<array>([\\s\\S]*?)</array>`).exec(plist); return m ? [...m[1].matchAll(/<string>([^<]*)<\/string>/g)].map((x) => x[1]) : []; };

  const id = (/static let taskId = "([^"]+)"/.exec(swift) || [])[1];
  need(id && arr('BGTaskSchedulerPermittedIdentifiers').includes(id), `Info.plist BGTaskSchedulerPermittedIdentifiers 에 ${id} 가 없다 — 등록이 실패해 뒤에서 돌지 않는다`);
  need(arr('UIBackgroundModes').includes('fetch'), 'Info.plist UIBackgroundModes 에 fetch 가 없다');
  need(count(swift, /register\(forTaskWithIdentifier/g) === 1 && count(app, /PresenceCheck\.register\(/g) === 1, '작업 등록이 정확히 한 번이 아니다 — 두 번이면 iOS 가 앱을 죽인다');
  const launch = (/didFinishLaunchingWithOptions[\s\S]*?\n    \}/.exec(app) || [''])[0];
  need(launch.includes('PresenceCheck.register('), '작업 등록이 didFinishLaunching 안에 없다');
  need(/applicationDidEnterBackground[\s\S]*?PresenceCheck\.schedule\(\)[\s\S]*?\n    \}/.test(app), '앱이 뒤로 갈 때 예약(PresenceCheck.schedule)이 없다');
  need(count(app, /registerPluginInstance\(PresenceCheckPlugin\(\)\)/g) === 1, 'PresenceCheckPlugin 등록 줄이 없다');
  need(count(swift, /setTaskCompleted\(/g) === 1, 'setTaskCompleted 는 PresenceOnce 한 곳에서만');
  need(pbx.split('\n').filter((l) => l.includes('PresenceCheck.swift')).length === 4, 'project.pbxproj 의 PresenceCheck.swift 참조가 4줄이 아니다 — 컴파일에서 빠진다');

  const J = 'android/app/src/main/java/app/planq/';
  const java = ['PresenceStore', 'PresenceWorker', 'PresenceCheckPlugin'].map((n) => code(read(`${J}${n}.java`))).join('\n');
  need(/registerPlugin\(PresenceCheckPlugin\.class\)/.test(code(read(`${J}MainActivity.java`))), '안드로이드 MainActivity 에 PresenceCheckPlugin 등록이 없다');
  need(/NetworkType\.UNMETERED/.test(java), '안드로이드 주기 작업이 와이파이 조건(UNMETERED)이 아니다');
  need(/setInstanceFollowRedirects\(false\)/.test(java) && /willPerformHTTPRedirection/.test(swift), '열쇠를 보내는 요청이 리다이렉트를 따라간다');

  // D79 — 위치·와이파이 이름은 읽지 않는다(앱 전체)
  const walk = (d) => fs.readdirSync(path.join(FE, d), { withFileTypes: true }).flatMap((e) => (
    ['build', 'Pods', 'public', 'assets', 'node_modules'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = [...walk('ios/App'), ...walk('android/app/src/main')].filter((f) => /\.(swift|m|h|plist|entitlements|java|kt|xml)$/.test(f));
  for (const f of files) {
    const m = /CoreLocation|CLLocation|NSLocation\w*|CNCopyCurrentNetworkInfo|NEHotspotNetwork|wifi-info|ACCESS_(?:FINE|COARSE|BACKGROUND)_LOCATION|getSSID|getBSSID|WifiInfo|LocationManager|SCHEDULE_EXACT_ALARM|REQUEST_IGNORE_BATTERY/.exec(code(read(f)));
    if (m) bad.push(`${f} — ${m[0]}: 위치·와이파이 이름·정확 알람은 쓰지 않는다(DECISIONS D79)`);
  }
  // 두 플랫폼이 같은 약속인가
  for (const s of ['planq_prs_', 'https://planq.kr', 'https://dev.planq.kr', '/api/widget/presence']) need(swift.includes(s) && java.includes(s), `두 플랫폼 중 한쪽에 ${s} 가 없다`);
  return { bad, files: files.length };
}

module.exports = { run };
if (require.main === module) {
  const { bad, files } = run();
  bad.forEach((b) => console.log(`✗ ${b}`));
  console.log(bad.length ? `실패 ${bad.length}` : `✓ 도착 확인 약속 통과 (앱 소스 ${files}개)`);
  process.exit(bad.length ? 1 : 0);
}
