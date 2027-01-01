#!/usr/bin/env node
// 안드로이드 에뮬레이터에서 «화면을 끄거나 앱을 내려도 음성 기록이 이어지나» 를 잰다 (2026-12-31 · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md)
//   dev 주소 디버그 APK 를 깔고, 마이크에 실제 말소리를 넣고(에뮬레이터 injectAudio), 화면을 끈 뒤 서버가 받은 소리(stream_summary)로 판정한다.
//   진짜 받아쓰기(Deepgram)를 부른다 — 잰 시간만큼 개발 비용이 든다. 우리 AVD(planq-*)만 쓴다.
//
//   준비: dev 주소로 `cap sync android` → `./gradlew assembleDebug` · grpc 는 저장소 의존성이 아니라 따로 깐다(@grpc/grpc-js @grpc/proto-loader ws).
//   사용: NODE_PATH=<grpc 깐 곳>/node_modules ~/dev-server/bin/mem-slot run planq-emu 2600 -- \
//          node scripts/native-rec-keep-emulator.js --apk new.apk [--avd planq-test] [--port 5580] --plan off:screen:60,on:screen:620,on:doze:620,on:home:60,stop,kill,fuse
//   종료 코드 0 = 기대와 같음(off 는 «실패해야» 통과 — 양성 대조군)
const fs = require('fs');
const { spawn, spawnSync, execFileSync } = require('child_process');
const WebSocket = require('ws');
const grpc = require('@grpc/grpc-js');
const loader = require('@grpc/proto-loader');
const { HEADER } = require('./e2e/lib/gate-header');

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const SDK = process.env.ANDROID_HOME || '/opt/android-sdk';
const PORT = Number(arg('port', '5580'));
const SERIAL = `emulator-${PORT}`;
const AVD = arg('avd', 'planq-test');
const BASE = 'https://dev.planq.kr';
const GRPC = PORT + 3000;
const LOGS = ['/opt/planq/logs/qnote-out.log', '/opt/planq/logs/qnote-error.log'];
const WAV = '/opt/planq/scripts/e2e/fixtures/voice/orion-b.wav';
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const adb = (...a) => { const r = spawnSync(`${SDK}/platform-tools/adb`, ['-s', SERIAL, ...a], { encoding: 'utf8', timeout: 120000 }); return `${r.stdout || ''}${r.stderr || ''}`.trim(); };
const sh = (c) => adb('shell', c);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
if (!/^planq-/.test(AVD)) { console.error('우리 AVD(planq-*)만 쓴다'); process.exit(2); }

async function until(fn, ms, what) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error(`시간 넘김: ${what}`); await sleep(500); }
}

// ── 마이크에 말소리 ──
let micStop = false;
let micPid = 0;   // 0 = 소리 안 넣음. 녹음이 시작된 뒤에만 넣는다 — 아무도 안 듣는데 넣으면 에뮬레이터가 죽는다(36.6.11 실측)
const RUN = `${process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`}/avd/running`;
function runningPid() {
  const f = fs.readdirSync(RUN).find((x) => /^pid_\d+\.ini$/.test(x) && fs.readFileSync(`${RUN}/${x}`, 'utf8').includes(`port.serial=${PORT}`));
  if (!f) throw new Error('켜 둔 에뮬레이터가 없다');
  return Number(f.replace(/\D/g, ''));
}
async function feedMic(pid) {
  // 열쇠 있는 문만 연다(-grpc-use-token) — 에뮬레이터 문은 모든 주소에 열린다
  const ini = `${RUN}/pid_${pid}.ini`;
  const token = (/^grpc\.token=(.+)$/m.exec(fs.readFileSync(ini, 'utf8')) || [])[1];
  if (!token) throw new Error('에뮬레이터 열쇠를 못 읽음');
  const md = new grpc.Metadata(); md.set('authorization', `Bearer ${token}`);
  const def = loader.loadSync(`${SDK}/emulator/lib/emulator_controller.proto`, { includeDirs: [`${SDK}/emulator/lib`] });
  const C = grpc.loadPackageDefinition(def).android.emulation.control.EmulatorController;
  const pcm = fs.readFileSync(WAV).subarray(44);
  while (!micStop) {
    await new Promise((done) => {
      const c = new C(`127.0.0.1:${GRPC}`, grpc.credentials.createInsecure());
      const s = c.injectAudio(md, (e) => { if (e) log('mic:', e.code, e.details); clearInterval(iv); c.close(); done(); });
      let off = 0; let sent = 0; const t0 = Date.now();
      const N = 640;   // 20ms
      const iv = setInterval(() => {
        if (micStop) { s.end(); return; }
        while (sent * 20 < Date.now() - t0 + 100) {
          let b = pcm.subarray(off, off + N); off += N;
          if (b.length < N) { b = Buffer.alloc(N); off = 0; }
          s.write({ format: { samplingRate: 16000, channels: 'Mono', format: 'AUD_FMT_S16' }, timestamp: Date.now() * 1000, audio: b }); sent += 1;
        }
      }, 20);
    });
    await sleep(1000);
  }
}

// ── 웹 화면(CDP) ──
let fwd = PORT + 4000;
async function page() {
  const pid = await until(() => sh('pidof app.planq').split(/\s+/)[0], 30000, '앱 실행');
  fwd += 1;
  adb('forward', `tcp:${fwd}`, `localabstract:webview_devtools_remote_${pid}`);
  // 답 없는 요청만 남으면 node 가 말없이 끝난다 → 시계를 같이 둔다
  const t = await until(async () => { try { return await Promise.race([fetch(`http://127.0.0.1:${fwd}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')), sleep(5000)]); } catch { return null; } }, 40000, 'devtools');
  const ws = new WebSocket(t.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((ok, no) => { ws.on('open', ok); ws.on('error', no); ws.on('close', () => no(new Error('devtools 연결이 닫힘'))); setTimeout(() => no(new Error('devtools 연결 시간 넘김')), 20000); });
  let id = 0; const wait = new Map();
  ws.on('close', () => { for (const w of wait.values()) w.no(new Error('devtools 연결이 끊김')); wait.clear(); });
  const token = fs.readFileSync('/home/irene/dev-server/board/secrets/gate-test-token', 'utf8').trim();
  const send = (method, params = {}, limit = 60000) => new Promise((ok, no) => { id += 1; const n = id; wait.set(n, { ok, no }); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (wait.delete(n)) no(new Error(`CDP ${method} 무응답`)); }, limit); });
  ws.on('message', (m) => {
    const d = JSON.parse(m);
    if (d.id && wait.has(d.id)) { const w = wait.get(d.id); wait.delete(d.id); if (d.error) w.no(new Error(d.error.message)); else w.ok(d.result); return; }
    if (d.method === 'Fetch.requestPaused') {
      const h = Object.entries(d.params.request.headers).map(([name, value]) => ({ name, value: String(value) })).concat({ name: HEADER, value: token });
      send('Fetch.continueRequest', { requestId: d.params.requestId, headers: h }).catch(() => null);
    }
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: `${BASE}/*`, requestStage: 'Request' }] });
  await send('Page.enable');
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  // 에뮬레이터는 느리다 — 새 문서가 다 뜬 뒤에 만진다(바뀌는 중에 물으면 답이 영영 안 온다)
  const go = async (p) => {
    await send('Page.navigate', { url: BASE + p });
    await until(async () => { const r = await send('Runtime.evaluate', { expression: `document.readyState==='complete' && location.pathname + '|' + document.querySelectorAll('button').length`, returnByValue: true }, 4000).catch(() => null); const v = r?.result?.value; return typeof v === 'string' && Number(v.split('|')[1]) > 0; }, 90000, `화면 ${p}`);
    await sleep(4000);
  };
  return { ev, send, go, close: () => ws.close() };
}

const CLICK = `(() => { const b=[...document.querySelectorAll('button')].find((x)=>/^(기록 시작|기록 이어하기|Start transcribing|Resume transcribing)$/i.test((x.getAttribute('aria-label')||'').trim())&&x.getBoundingClientRect().width>0&&!x.disabled); if(!b) return false; b.click(); return true; })()`;
const STATE = `(() => { const s=window.__pqRecorder&&window.__pqRecorder.state(); return s?s.status:null; })()`;

// 막 켠 에뮬레이터는 느려 첫 화면에서 답을 놓친다 — 시작 준비만 한 번 더(측정은 다시 하지 않는다)
async function startNote(off) {
  try { return await openNote(off); } catch (e) { log('  준비 다시:', e.message); await sleep(15000); return openNote(off); }
}

let lateStart = false;
async function openNote(off) {
  sh('am force-stop app.planq'); sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard'); sh('logcat -c');
  sh('am start -n app.planq/.MainActivity'); await sleep(4000);
  const p = await page();
  log('  화면 붙음'); await p.go('/login');
  const made = await p.ev(`(async()=>{ const c={email:'health-check@planq.kr',password:'HealthCheck2026!'};
    const j=await (await fetch('/api/auth/login',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(c)})).json();
    const t=j.data.token, H={'Content-Type':'application/json',Authorization:'Bearer '+t};
    const me=(await (await fetch('/api/auth/me',{headers:H})).json()).data;
    localStorage.setItem('planq_reckeep_off','${off ? 1 : 0}');
    const s=await (await fetch('/qnote/api/sessions',{method:'POST',headers:H,body:JSON.stringify({business_id:Number(me.business_id),title:'[확인용] 화면 끄고 기록 (에뮬레이터)',capture_mode:'microphone',meeting_languages:['en']})})).json();
    return {sid:(s.data||s).id, plugin: !!(window.Capacitor&&window.Capacitor.isPluginAvailable&&window.Capacitor.isPluginAvailable('RecordingKeep'))}; })()`);
  log(`  로그인 · 노트 #${made.sid}`); await p.go(`/notes/${made.sid}`);
  // late: 앱이 «기록 중» 에 4초 늦게 답하는 느린 폰 — 늦어도 유지돼야 한다
  if (lateStart) log('  늦은 응답:', await p.ev(`(()=>{ const C=window.Capacitor; const o=C.nativePromise; if(!o) return 'nativePromise 없음'; window.__late=0; C.nativePromise=(pl,m,a)=>{ const r=o.call(C,pl,m,a); if(pl!=='RecordingKeep'||m!=='start') return r; return r.then((v)=>new Promise((ok)=>setTimeout(()=>{ window.__late+=1; ok(v); },4000))); }; return '걸음'; })()`));
  await until(() => p.ev(CLICK), 40000, '기록 시작 단추');
  await until(async () => (await p.ev(STATE)) === 'recording', 30000, '기록 중');
  log('  기록 중');
  if (micPid) { const pid = micPid; micPid = 0; feedMic(pid).catch((e) => log('mic', e.message)); }
  await sleep(8000);
  return { p, ...made };
}
const summaryOf = (sid) => LOGS.map((f) => { try { return execFileSync('grep', ['-h', `session=${sid} stream_summary`, f], { encoding: 'utf8' }); } catch { return ''; } }).join('').trim().split('\n').filter(Boolean);
const num = (l, k) => Number((new RegExp(` ${k}=([-0-9.]+)`).exec(l) || [])[1]);
const service = () => /RecordingKeepService/.test(sh('dumpsys activity services app.planq'));
const notes = () => { const d = sh('dumpsys notification --noredact'); return { keep: /channel=rec_keep/.test(d), alert: /channel=rec_alert/.test(d) }; };
const words = (sid) => Number(execFileSync('python3', ['-c', `import sqlite3;print(sqlite3.connect('file:/opt/planq/q-note/data/qnote.db?mode=ro',uri=True).execute('select count(*) from utterances where session_id=?',(${Number(sid)},)).fetchone()[0])`], { encoding: 'utf8' }));

async function measure(off, mode, sec, late) {
  lateStart = !!late;
  const { p, sid, plugin } = await startNote(off);
  const svc0 = service(); const w0 = words(sid);
  // 탐침 — 멈췄을 때 «화면이 얼었나 · 어느 순간인가» 를 남긴다
  await p.ev(`(()=>{ const P=window.__probe={t0:Date.now(),tick:0,ev:[]}; const n=(k)=>P.ev.push(k+'@'+Math.round((Date.now()-P.t0)/1000)); document.addEventListener('freeze',()=>n('freeze')); document.addEventListener('resume',()=>n('resume')); document.addEventListener('visibilitychange',()=>n(document.visibilityState)); P.gap=0; let last=Date.now(); setInterval(()=>{ const g=Date.now()-last; last=Date.now(); if(g>5000) n('tickgap'+Math.round(g/1000)); },1000); return true; })()`);
  p.close();   // 개발 도구가 붙어 있으면 화면이 깨어 있는 것처럼 굴 수 있다
  sh(mode === 'home' ? 'input keyevent KEYCODE_HOME' : 'input keyevent KEYCODE_SLEEP');
  await sleep(2000);
  if (mode === 'doze') { sh('dumpsys battery unplug'); sh('dumpsys deviceidle enable'); const d = sh('dumpsys deviceidle force-idle'); log('doze:', d); if (!/forced in to deep idle/i.test(d)) throw new Error('절전에 못 들어감 — 잰 것이 아니다'); }
  log(`#${sid} off=${off} ${mode} ${sec}s · 앱 문=${plugin} 서비스=${svc0} · 화면 ${/mWakefulness=(\w+)/.exec(sh('dumpsys power'))?.[1]}`);
  await sleep(sec * 1000);
  const n = notes(); const w1 = words(sid);
  if (mode === 'doze') { sh('dumpsys deviceidle unforce'); sh('dumpsys battery reset'); }
  sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard');
  if (mode === 'home') sh('am start -n app.planq/.MainActivity');
  await sleep(4000);
  const p2 = await page();
  const st = await p2.ev(STATE); const shown = await p2.ev('document.body.dataset.recordingActive === "1"');
  log('   탐침', await p2.ev('JSON.stringify(window.__probe ? window.__probe.ev : "새로 뜬 화면") + (window.__late === undefined ? "" : " late=" + window.__late)').catch((e) => e.message));
  p2.close(); sh('am force-stop app.planq');   // 연결을 닫아 서버가 측정 줄을 쓰게
  await until(() => summaryOf(sid).length > 0, 20000, '서버 측정 줄').catch(() => null);
  const L = summaryOf(sid); const l = L[0] || '';
  const ok = L.length === 1 && num(l, 'hidden_wall') >= sec - 5 && num(l, 'hidden_audio') / num(l, 'hidden_wall') >= 0.98
    && num(l, 'hidden_max_gap') <= 2 && num(l, 'hidden_gaps_gt2') === 0 && num(l, 'hidden_max_silence') <= 10 && num(l, 'hidden_zero') <= 2 && w1 > w0;   // 막힌 마이크는 «0 만 담긴 소리» 를 계속 보낸다
  L.forEach((x) => log('  ', x.replace(/^.*?(session=)/, '$1')));
  log(`   숨은 동안 받아쓴 문장 ${w0}→${w1} · 돌아온 뒤 ${st}/${shown} · 알림 ${JSON.stringify(n)} → ${ok ? '이어짐' : '안 이어짐'}`);
  return off ? !ok : ok && svc0 && n.keep;
}

const SPECIAL = {
  // 알림 [기록 멈추기] → 기록 멈춤 · 서비스·알림 0
  async stop() {
    const { p } = await startNote(false); const before = service();
    // 알림의 시계가 1초마다 움직여 uiautomator 는 못 읽는다 → 화면을 찍어 두고 단추 자리(540×1080 AVD 기준)를 누른다. 사람이 stop.png 를 본다
    sh('cmd statusbar expand-notifications'); await sleep(5000);
    fs.writeFileSync(`${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp/stop-${PORT}.png`, spawnSync(`${SDK}/platform-tools/adb`, ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { maxBuffer: 3e7 }).stdout);
    sh(`input tap ${arg('stop-at', '132,523').replace(',', ' ')}`); const t0 = Date.now(); let tState = null; let tSvc = null;
    while (Date.now() - t0 < 15000 && (tState === null || tSvc === null)) { if (tState === null && (await p.ev(STATE)) === null) tState = Date.now() - t0; if (tSvc === null && !service()) tSvc = Date.now() - t0; await sleep(200); }
    log(`stop: 기록 멈춤 ${tState}ms · 서비스 내려감 ${tSvc}ms`); sh('cmd statusbar collapse'); await sleep(1000);
    const st = await p.ev(STATE); const n = notes(); p.close();
    log(`stop: 전 서비스=${before} → 상태=${st} 서비스=${service()} 알림=${JSON.stringify(n)}`);
    return before && st === null && !service() && !n.keep && !n.alert;
  },
  // 앱을 밀어 종료 → 서비스·알림 0, 서버 연결 닫힘
  async kill() {
    const { p, sid } = await startNote(false); p.close(); const before = service();
    sh('input keyevent KEYCODE_HOME'); await sleep(1500);
    const id = (/taskId=(\d+): app\.planq/.exec(sh('am stack list')) || [])[1];
    if (!id) throw new Error('앱 작업 번호를 못 찾음');
    sh(`am stack remove ${id}`); await sleep(6000);
    const n = notes(); const L = summaryOf(sid);
    log(`kill: 전 서비스=${before} task=${id} → 서비스=${service()} 알림=${JSON.stringify(n)} 서버 닫힘=${L.length}`);
    return before && !service() && !n.keep && L.length === 1;
  },
  // 연결이 숨은 채 끊김 → 다시 잇지 않고 «멈췄습니다» 알림
  async lost() {
    const { p, sid } = await startNote(false);
    sh('input keyevent KEYCODE_SLEEP'); await sleep(3000);
    await p.ev('window.__pqRecorder.simulateDrop()'); await sleep(12000);
    const n = notes(); const svc = service(); const L = summaryOf(sid).length;
    sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard');
    const back = await until(async () => (await p.ev(STATE)) === 'recording', 20000, '돌아와 다시 잇기').catch(() => false);
    await sleep(3000); const svc2 = service(); p.close();
    log(`lost: 알림=${JSON.stringify(n)} 서비스=${svc} 연결 끝=${L} · 돌아오면 이어짐=${back} 서비스=${svc2}`);
    return n.alert && !n.keep && !svc && L === 1 && back && svc2;
  },
  // 화면이 굳어 맥박이 끊김 → 60초 뒤 앱이 스스로 «멈췄습니다»
  async fuse() {
    const { p } = await startNote(false);
    sh('input keyevent KEYCODE_HOME');
    p.send('Runtime.evaluate', { expression: 'const e=Date.now()+85000; while(Date.now()<e){}' }).catch(() => null);
    await sleep(80000);
    const n = notes(); const svc = service(); p.close();
    log(`fuse: 알림=${JSON.stringify(n)} 서비스=${svc}`);
    return n.alert && !n.keep && !svc;
  },
};

process.on('exit', (c) => console.log(`끝 EXIT ${c}`));
(async () => {
  // --boot: 에뮬레이터만 켜 둔다 · --attach: 켜 둔 것에 붙는다(계획을 나눠 돌릴 때)
  const attach = process.argv.includes('--attach');
  const emu = attach ? { pid: runningPid(), on() {}, kill() {} } : spawn(`${SDK}/emulator/emulator`, ['-avd', AVD, '-port', String(PORT), '-grpc', String(GRPC), '-grpc-use-token', '-no-window', '-no-boot-anim', '-no-snapshot', '-gpu', arg('gpu', 'swangle_indirect'), '-memory', '2048', '-cores', '3', '-allow-host-audio', ...(arg('emu', '') ? arg('emu').split(' ') : [])], { stdio: ['ignore', fs.openSync(`${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp/emu-${PORT}.log`, 'w'), 'inherit'] });
  emu.on('exit', (c, sig) => { if (!micStop) { console.error(`에뮬레이터가 죽었다 code=${c} sig=${sig}`); process.exit(3); } });
  let bad = 0; const booted = Date.now();
  try {
    await until(() => sh('getprop sys.boot_completed') === '1', 240000, '부팅'); await sleep(5000);
    log(`부팅 ${Math.round((Date.now() - booted) / 1000)}초 — 안드로이드 ${sh('getprop ro.build.version.release')}`);
    sh('settings put global hide_error_dialogs 1'); sh('settings put system screen_off_timeout 1800000');
    if (process.argv.includes('--boot')) { await new Promise((ok) => { emu.on('exit', ok); }); return; }
    log('설치:', adb('install', '-r', '-g', arg('apk')).split('\n').pop());
    micPid = arg('mic', '1') === '0' ? 0 : emu.pid;
    for (const step of arg('plan', 'off:screen:60,on:screen:620').split(',')) {
      const [a, mode, sec] = step.split(':');
      let ok = false;
      try { ok = SPECIAL[a] ? await SPECIAL[a]() : await measure(a === 'off', mode, Number(sec), a === 'late'); } catch (e) { log('오류', e.message); }
      if (!ok) bad += 1;
      log(`${ok ? '✓' : '✗'} ${step}`);
    }
  } finally {
    micStop = true; await sleep(500); if (!attach) { adb('emu', 'kill'); await sleep(3000); emu.kill(); }
  }
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
