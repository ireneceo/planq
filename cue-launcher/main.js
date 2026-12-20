// PlanQ Cue 연결 프로그램 — 메뉴바 껍데기 (STAGE5_DESIGN §3-1)
//   계약·실행·고리는 src/ (Electron 없이 시험한다). 이 파일은 메뉴·키체인·잠자기 복귀·코드 입력 창만.
//   ★ 열쇠는 safeStorage(맥 키체인)로만 저장 · 자식 프로세스 환경·로그에 남기지 않는다.
//   ★ 출처(origin.json)는 빌드 때 고정 — 실행 중에 다른 서버로 바꾸지 못한다.
'use strict';
const { app, Tray, Menu, BrowserWindow, ipcMain, safeStorage, powerMonitor, dialog, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const ORIGIN = require('./origin.json');
const { createContract } = require('./src/contract');
const runner = require('./src/runner');
const { Agent } = require('./src/agent');
const { findClaude } = require('./src/findClaude');
const { pick } = require('./src/strings');

if (!app.requestSingleInstanceLock()) app.quit();

const DATA = () => app.getPath('userData');
const F = {
  token: () => path.join(DATA(), 'launcher.key'),           // safeStorage 로 암호화한 바이트
  prefs: () => path.join(DATA(), 'prefs.json'),              // public_id · 고른 경로 · 로그인 때 켜기
  mcp: () => path.join(DATA(), 'cue.json'),
  work: () => path.join(DATA(), 'work'),                    // 빈 전용 작업 폴더
};
const readPrefs = () => { try { return JSON.parse(fs.readFileSync(F.prefs(), 'utf8')); } catch { return {}; } };
const writePrefs = (p) => { fs.mkdirSync(DATA(), { recursive: true }); fs.writeFileSync(F.prefs(), JSON.stringify(p, null, 2), { mode: 0o600 }); };
function saveToken(tok) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('keychain_unavailable');
  fs.mkdirSync(DATA(), { recursive: true });
  fs.writeFileSync(F.token(), safeStorage.encryptString(tok), { mode: 0o600 });
}
function loadToken() {
  try { return safeStorage.decryptString(fs.readFileSync(F.token())); } catch { return null; }
}
function forgetPairing() {
  try { fs.unlinkSync(F.token()); } catch { /* 없음 */ }
  try { fs.unlinkSync(F.mcp()); } catch { /* 없음 */ }
  const p = readPrefs(); delete p.public_id; writePrefs(p);
}

let tray = null; let agent = null; let localState = null; let pairWin = null;
const T = () => pick(app.getLocale());
const contract = createContract({ api: ORIGIN.api, getToken: async () => loadToken(), userAgent: `PlanQCue/${app.getVersion()}` });

async function runJob({ stopSignal }) {
  const prefs = readPrefs();
  const claude = findClaude({ chosen: prefs.claude_path });
  if (!claude) { localState = 'not_installed'; refreshMenu(); return { result: 'not_installed', durationS: 0 }; }
  const v = await runner.checkVersion(claude);
  if (!v.ok) { localState = v.result; refreshMenu(); return { result: v.result, durationS: 0 }; }
  runner.writeMcpConfig(F.mcp(), { mcpUrl: ORIGIN.mcp, publicId: prefs.public_id });
  const out = await runner.runOnce({ claudePath: claude, mcpConfigPath: F.mcp(), workDir: F.work(), stopSignal });
  localState = ['connection_required', 'login_required', 'unsupported_config', 'not_installed'].includes(out.result) ? out.result : null;
  refreshMenu();
  return out;
}

function startAgent() {
  if (agent) agent.stopLoop();
  agent = new Agent({ contract, runJob });
  agent.on('state', refreshMenu);
  agent.on('ran', refreshMenu);
  agent.on('unpaired', () => { forgetPairing(); refreshMenu(); });
  agent.start();
}

function stateText() {
  const t = T();
  if (!loadToken()) return t.state.unpaired;
  if (localState && t.state[localState]) return t.state[localState];
  const st = agent ? agent.state : 'offline';
  return t.state[st] || st;
}

function refreshMenu() {
  if (!tray) return;
  const t = T();
  const paired = !!loadToken();
  const recent = (agent ? agent.history : []).slice(0, 5).map((h) => ({ label: `${new Date(h.at).toLocaleTimeString()} · ${t.result[h.result] || h.result}`, enabled: false }));
  tray.setToolTip(`${t.title} — ${stateText()}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: stateText(), enabled: false },
    { type: 'separator' },
    ...(paired ? [
      { label: t.runNow, enabled: !!agent && !agent.running, click: () => agent && agent.runNow() },
      { label: t.stop, enabled: !!agent, click: () => agent && agent.stopAll() },
      { label: t.connectAi, click: openConnectTerminal },
      { label: t.recent, submenu: recent.length ? recent : [{ label: t.none, enabled: false }] },
      { type: 'separator' },
      { label: t.unpair, click: async () => { if (agent) agent.stopLoop(); await contract.unpair().catch(() => null); forgetPairing(); agent = null; refreshMenu(); } },
    ] : [
      { label: t.pair, click: openPairWindow },
    ]),
    { label: t.chooseClaude, click: chooseClaude },
    { label: t.openAtLogin, type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: t.quit, click: () => app.quit() },
  ]));
}

// 처음 AI 연결 — 대화형 한 번(§3-3). `claude mcp add` 는 쓰지 않는다(평소 세션에 Cue 연결이 실린다).
function openConnectTerminal() {
  const prefs = readPrefs();
  const claude = findClaude({ chosen: prefs.claude_path });
  if (!claude) { localState = 'not_installed'; refreshMenu(); return; }
  runner.writeMcpConfig(F.mcp(), { mcpUrl: ORIGIN.mcp, publicId: prefs.public_id });
  fs.mkdirSync(F.work(), { recursive: true });
  const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
  const cmd = `cd ${q(F.work())} && ${q(claude)} --strict-mcp-config --mcp-config ${q(F.mcp())}`;
  if (process.platform === 'darwin') {
    spawn('osascript', ['-e', `tell application "Terminal" to do script ${JSON.stringify(cmd)}`, '-e', 'tell application "Terminal" to activate'], { detached: true, stdio: 'ignore' }).unref();
  }
  dialog.showMessageBox({ message: T().connectHint, buttons: ['OK'] });
}

async function chooseClaude() {
  const r = await dialog.showOpenDialog({ properties: ['openFile', 'showHiddenFiles'], defaultPath: path.join(os.homedir(), '.local/bin') });
  if (r.canceled || !r.filePaths[0]) return;
  const p = readPrefs(); p.claude_path = r.filePaths[0]; writePrefs(p); localState = null; refreshMenu();
}

function openPairWindow() {
  if (pairWin) { pairWin.focus(); return; }
  pairWin = new BrowserWindow({
    width: 380, height: 230, resizable: false, minimizable: false, maximizable: false, title: T().title,
    webPreferences: { preload: path.join(__dirname, 'src/pairPreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  pairWin.loadFile(path.join(__dirname, 'src/pair.html'), { query: { lang: app.getLocale().startsWith('ko') ? 'ko' : 'en' } });
  pairWin.on('closed', () => { pairWin = null; });
  pairWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  pairWin.webContents.on('will-navigate', (e) => e.preventDefault());
}
ipcMain.handle('cue:pair', async (_e, code) => {
  const r = await contract.pair(String(code || '').slice(0, 20), { platform: process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux', appVersion: app.getVersion(), label: os.hostname().slice(0, 80) });
  if (r.kind !== 'ok' || !r.data || !r.data.token) return { ok: false, message: T().pairFail };
  saveToken(r.data.token);
  const p = readPrefs(); p.public_id = r.data.public_id; writePrefs(p);
  startAgent(); refreshMenu();
  setTimeout(() => { if (pairWin) pairWin.close(); }, 1200);
  return { ok: true, message: T().state.awaiting_confirm };
});
ipcMain.handle('cue:strings', () => ({ prompt: T().pairPrompt, title: T().title }));

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  const icon = nativeImage.createFromPath(path.join(__dirname, 'src/trayTemplate.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  if (icon.isEmpty()) tray.setTitle('Cue');
  if (loadToken()) startAgent();
  refreshMenu();
  // 잠자기 복귀·화면 잠금 해제 — 기다림을 바로 다시 붙인다
  powerMonitor.on('resume', () => agent && agent.kick());
  powerMonitor.on('unlock-screen', () => agent && agent.kick());
});
app.on('window-all-closed', (e) => e.preventDefault());   // 메뉴바 앱 — 창이 없어도 산다
app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', (ev) => ev.preventDefault()));
