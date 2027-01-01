#!/usr/bin/env node
// 화면이 꺼져도 음성 기록 유지(docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md) — 앱 소스의 약속을 정적으로 본다. {ios,android}-beta-check.js 가 부른다.
//   사용: node scripts/native-rec-keep-check.js                       소스 약속
//         node scripts/native-rec-keep-check.js --store ios|android   스토어에 내도 되는가(실기기 측정·신고가 끝났는가) — 아니면 exit 3
const fs = require('fs');
const path = require('path');

const FE = path.join(process.env.PLANQ_GUARD_ROOT || path.resolve(__dirname, '..'), 'dev-frontend');
const read = (p) => fs.readFileSync(path.join(FE, p), 'utf8');
const code = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1');
const count = (s, re) => (s.match(re) || []).length;
const J = 'android/app/src/main/java/app/planq/';

function run() {
  const bad = [];
  const need = (ok, msg) => { if (!ok) bad.push(msg); };
  const plist = code(read('ios/App/App/Info.plist'));
  const swift = code(read('ios/App/App/RecordingKeep.swift'));
  const app = code(read('ios/App/App/AppDelegate.swift'));
  const pbx = read('ios/App/App.xcodeproj/project.pbxproj').split('\n');
  const modes = (/<key>UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(plist) || [])[1] || '';
  need(/<string>audio<\/string>/.test(modes), 'Info.plist UIBackgroundModes 에 audio 가 없다 — 화면이 꺼지면 WebKit 이 마이크를 음소거한다');
  need(count(app, /registerPluginInstance\(RecordingKeepPlugin\(\)\)/g) === 1, 'AppDelegate 에 RecordingKeepPlugin 등록이 한 번이 아니다');
  need(pbx.filter((l) => l.includes('RecordingKeep.swift')).length === 4, 'project.pbxproj 의 RecordingKeep.swift 참조가 4줄이 아니다 — 컴파일에서 빠진다');
  need(pbx.filter((l) => l.includes('InfoPlist.strings')).length >= 4 && /NSMicrophoneUsageDescription/.test(read('ios/App/App/en.lproj/InfoPlist.strings')), '영어 권한 문구(en.lproj/InfoPlist.strings)가 빠졌다');
  need(!/AVAudioSession|AVAudioPlayer|setMicrophoneCaptureState/.test(swift + app), '앱이 소리 세션을 만지거나 소리를 튼다 — WebKit 이 관리한다(심사 2.5.4)');

  const mani = code(read('android/app/src/main/AndroidManifest.xml'));
  for (const p of ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MICROPHONE', 'WAKE_LOCK']) need(mani.includes(`"android.permission.${p}"`), `AndroidManifest 에 ${p} 가 없다`);
  const svc = (/<service[^>]*RecordingKeepService[^>]*>/.exec(mani) || [''])[0];
  need(/foregroundServiceType="microphone"/.test(svc) && /exported="false"/.test(svc) && /stopWithTask="true"/.test(svc), 'RecordingKeepService 선언(microphone · exported=false · stopWithTask=true)이 다르다');
  need(/registerPlugin\(RecordingKeepPlugin\.class\)/.test(code(read(`${J}MainActivity.java`))), 'MainActivity 에 RecordingKeepPlugin 등록이 없다');

  // 5분 얼림 — 레이아웃이 KeepWebView 를 쓰고, 페이지가 숨음을 따로 듣는다(한쪽만 있으면 기록이 멎거나 «보고 있다» 로 거짓말한다)
  need(/<app\.planq\.KeepWebView[\s\S]*@\+id\/webview/.test(code(read('android/app/src/main/res/layout/capacitor_bridge_layout_main.xml'))), '레이아웃이 KeepWebView 를 안 쓴다 — 숨은 지 5분 뒤 페이지가 얼어 기록이 멎는다');
  need(code(read(`${J}RecordingKeepPlugin.java`)).includes('"screenHidden"') && /'screenHidden'/.test(code(read('src/services/nativeRecKeep.ts'))) && /holdPage: true/.test(read('src/services/nativeRecKeep.ts')), 'screenHidden·holdPage 짝이 한쪽에 없다');

  // 두 플랫폼·화면이 같은 약속인가 — 메서드·사건·문구 열쇠
  const plug = code(read(`${J}RecordingKeepPlugin.java`)); const serv = code(read(`${J}RecordingKeepService.java`));
  const ts = code(read('src/services/nativeRecKeep.ts'));
  for (const m of ['getInfo', 'start', 'beat', 'stop']) need(new RegExp(`void ${m}\\(PluginCall`).test(plug) && swift.includes(`name: "${m}"`) && ts.includes(`${m}(`), `RecordingKeep.${m} 이 한쪽에 없다`);
  need(plug.includes('"openPath"') && swift.includes('"openPath"') && ts.includes("'openPath'"), '사건 openPath 가 한쪽에 없다');
  const keys = [...new Set([...serv.matchAll(/text\("(\w+)"\)/g)].map((m) => m[1]).concat([...swift.matchAll(/(?:title|body): (?:[^"\n]*\? )?"(\w+)"/g)].map((m) => m[1])))].filter((k) => k !== 'path');
  for (const l of ['ko', 'en']) {
    const d = JSON.parse(read(`public/locales/${l}/qnote.json`)).keep || {};
    for (const k of keys) need(d[k] && ts.includes(`'${k}'`), `알림 문구 keep.${k} 가 ${l} 또는 nativeRecKeep.ts 에 없다`);
  }
  need(keys.length >= 9, `알림 문구 열쇠를 ${keys.length}개만 읽었다 — 검사가 헛돌고 있다`);
  return { bad };
}

function store(os) {
  const g = JSON.parse(read('native-release-gates.json')).recKeep[os];
  const miss = [];
  if (g.measured !== 'pass') miss.push('실기기 «화면 끈 10분» 측정 합격(measured)');
  if (os === 'ios' && !g.reviewNote) miss.push('App Store 심사 메모(reviewNote)');
  if (os === 'android' && !g.playDeclared) miss.push('Play 전경 서비스 신고(playDeclared)');
  if (os === 'android' && !g.videoUrl) miss.push('시연 영상 링크(videoUrl)');
  return miss;
}

module.exports = { run, store };
if (require.main === module) {
  const i = process.argv.indexOf('--store');
  if (i > 0) {
    const os = process.argv[i + 1];
    if (os !== 'ios' && os !== 'android') { console.log('--store ios|android'); process.exit(2); }
    const miss = store(os);
    console.log(miss.length ? `✗ ${os} 스토어에 아직 내지 않는다 — 음성 기록 유지: ${miss.join(' · ')}` : `✓ ${os} 스토어 제출 조건 충족(음성 기록 유지)`);
    process.exit(miss.length ? 3 : 0);
  }
  const { bad } = run();
  bad.forEach((b) => console.log(`✗ ${b}`));
  console.log(bad.length ? `실패 ${bad.length}` : '✓ 음성 기록 유지 약속 통과');
  process.exit(bad.length ? 1 : 0);
}
