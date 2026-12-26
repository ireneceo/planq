// 껍데기가 실제 Electron 에서 켜지는가 — xvfb-run -a <electron> cue-launcher/test/smoke-electron.js --no-sandbox [사진 폴더]
//   실제 main.js 를 그대로 띄우고 메뉴·입력 창·폴더 판정만 본다. 키체인·서버는 쓰지 않는다(임시 폴더 · 짝 없음).
'use strict';
const fs = require('fs'); const os = require('os'); const path = require('path');
const { app, BrowserWindow, Menu, safeStorage } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'cue-smoke-')));
app.commandLine.appendSwitch('lang', 'ko');
const shots = process.argv.find((a) => a.startsWith('/') && fs.existsSync(a) && fs.statSync(a).isDirectory());
let menu = []; const real = Menu.buildFromTemplate; Menu.buildFromTemplate = (t) => { menu = t; return real.call(Menu, t); };
let pass = 0; let fail = 0; const ok = (n, c, x = '') => { if (c) { pass += 1; console.log(`✓ ${n}`); } else { fail += 1; console.log(`✗ ${n} ${x}`); } };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
process.on('uncaughtException', (e) => { console.log('✗ 예외', e.stack); app.exit(1); });
require('../main.js');
app.whenReady().then(async () => {
  await sleep(1200);
  const labels = () => menu.map((m) => m.label || '-').join(' | ');
  const { pick } = require('../src/strings'); const t = pick(app.getLocale());
  ok('메뉴 — 짝짓기·키 넣기·폴더 고르기', [t.pair, t.keyAdd, t.folderPick, t.quit].every((l) => menu.some((m) => m.label === l)), labels());
  ok('짝 없으면 «지금 시작»·«멈추기» 없음', !menu.some((m) => m.label === t.runNow || m.label === t.stop));
  for (const kind of ['pair', 'key']) {
    menu.find((m) => m.label === (kind === 'pair' ? t.pair : t.keyAdd)).click(); await sleep(1500);
    const w = BrowserWindow.getAllWindows()[0]; const js = (s) => w.webContents.executeJavaScript(s);
    ok(`${kind} 창 — 안내·입력칸(키는 가려짐)·Node 없음`, (await js('document.body.innerText')).trim().length > 5 && (await js('typeof require')) === 'undefined' && (kind === 'pair' || (await js('document.querySelector("input").type')) === 'password'), await js('document.body.innerText'));
    ok(`${kind} 창 — 넘치는 글 없음`, await js('document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1'), JSON.stringify(await js('[document.documentElement.scrollHeight, innerHeight]')));
    if (shots) fs.writeFileSync(path.join(shots, `pc-${kind}.png`), (await w.webContents.capturePage()).toPNG());
  }
  const w = BrowserWindow.getAllWindows()[0];
  if (!safeStorage.isEncryptionAvailable()) {
    await w.webContents.executeJavaScript('document.querySelector("input").value="sk-ant-x"; document.querySelector("form") ? document.querySelector("form").requestSubmit() : document.querySelector("button").click()'); await sleep(600);
    ok('키체인을 못 쓰면 저장하지 않고 알림', (await w.webContents.executeJavaScript('document.body.innerText')).includes(t.noVault) && !JSON.stringify(fs.readdirSync(app.getPath('userData'))).includes('key'));
  }
  w.close(); await sleep(500); ok('창을 닫아도 메뉴바 앱은 살아 있음', BrowserWindow.getAllWindows().length === 0 && menu.length > 0);
  console.log(`${pass} 통과 / ${fail} 실패`); app.exit(fail ? 1 : 0);
}).catch((e) => { console.log('✗', e.stack); app.exit(1); });
