// PlanQ Cue PC 프로그램 — 메뉴바 껍데기 (STAGE6_DESIGN §1-2 · 6-6)
//   계약·연결·파일 도구·실행 고리는 src/ (Electron 없이 시험한다). 이 파일은 메뉴·키체인·잠자기 복귀·입력 창·폴더 고르기만.
//   ★ 짝 열쇠·PlanQ 토큰·본인 API 키는 safeStorage(맥 키체인)로만 저장한다. 우리 회사 키는 이 프로그램에 없다.
//   ★ 출처(origin.json)는 빌드 때 고정 — 실행 중에 다른 서버로 바꾸지 못한다.
'use strict';
const { app, Tray, Menu, BrowserWindow, ipcMain, safeStorage, powerMonitor, dialog, nativeImage, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ORIGIN = require('./origin.json');
const { createContract } = require('./src/contract');
const { createPlanq } = require('./src/planq');
const { createStore } = require('./src/store');
const { makeClient, checkKey } = require('./src/anthropic');
const { folderOk } = require('./src/files');
const engine = require('./src/engine');
const { Agent } = require('./src/agent');
const { pick } = require('./src/strings');

if (!app.requestSingleInstanceLock()) app.quit();

const DATA = () => app.getPath('userData');
const T = () => pick(app.getLocale());
const PREFS = () => path.join(DATA(), 'prefs.json');              // public_id · 고른 폴더(비밀 아님)
const readPrefs = () => { try { return JSON.parse(fs.readFileSync(PREFS(), 'utf8')); } catch { return {}; } };
const writePrefs = (p) => { fs.mkdirSync(DATA(), { recursive: true }); fs.writeFileSync(PREFS(), JSON.stringify(p, null, 2), { mode: 0o600 }); };
const vaultOk = () => safeStorage.isEncryptionAvailable();
const lazy = () => createStore({
  dir: DATA(),
  seal: (s) => { if (!vaultOk()) throw new Error('keychain_unavailable'); return safeStorage.encryptString(s); },
  unseal: (b) => safeStorage.decryptString(b),
});
const store = { get: (n) => lazy().get(n), set: (n, v) => lazy().set(n, v), has: (n) => lazy().has(n) };

let tray = null; let agent = null; let win = null; let winKind = null; let localState = null; let connecting = false;
const platform = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : 'linux';
const contract = createContract({ api: ORIGIN.api, getToken: async () => store.get('launcher'), userAgent: `PlanQCue/${app.getVersion()}` });
const planq = createPlanq({ origin: ORIGIN, store, publicId: () => readPrefs().public_id });
const folderNow = () => { const f = readPrefs().folder; return f && folderOk(f, os.homedir(), { pinned: true }) ? f : null; };

async function runJob({ stopSignal }) {
  const out = await engine.runOnce({
    apiKey: store.get('key'), makeClient, planq, folder: folderNow(), store, stopSignal,
    report: (row) => contract.usage(row), device: { platform, label: os.hostname().slice(0, 80), appVersion: app.getVersion() },
    log: (s) => console.log(`[cue] ${s}`),
  });
  localState = ['connection_required', 'key_required', 'key_error', 'workspace_mismatch'].includes(out.result) ? out.result : null;
  refreshMenu();
  return out;
}

function forgetPairing() {
  for (const n of ['launcher', 'planq', 'held']) store.set(n, null);   // 본인 API 키와 고른 폴더는 남긴다(PlanQ 와 상관없는 본인 것)
  const p = readPrefs(); delete p.public_id; writePrefs(p); localState = null;
}
function startAgent() {
  if (agent) agent.stopLoop();
  agent = new Agent({ contract, runJob });
  for (const e of ['state', 'ran']) agent.on(e, refreshMenu);
  agent.on('unpaired', () => { forgetPairing(); refreshMenu(); });
  agent.on('error', (e) => console.log(`[cue] ${(e && e.name) || 'error'}`));
  agent.start();
}

function stateText() {
  const t = T();
  if (!store.has('launcher')) return t.state.unpaired;
  const st = agent ? agent.state : 'offline';
  if (st === 'running' || st === 'awaiting_confirm') return t.state[st];
  if (!store.has('planq')) return t.state.connection_required;
  if (!store.has('key')) return t.state.key_required;
  return t.state[localState] || t.state[st] || st;
}

function refreshMenu() {
  if (!tray) return;
  const t = T(); const paired = store.has('launcher'); const key = store.has('key'); const folder = folderNow();
  const recent = (agent ? agent.history : []).slice(0, 5).map((h) => ({ label: `${new Date(h.at).toLocaleTimeString()} · ${t.result[h.result] || h.result}`, enabled: false }));
  tray.setToolTip(`${t.title} — ${stateText()}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: stateText(), enabled: false },
    { type: 'separator' },
    ...(paired ? [
      { label: store.has('planq') ? t.reconnect : t.connect, enabled: !connecting, click: connectPlanq },
      { label: t.runNow, enabled: !!agent && !agent.running, click: () => agent && agent.runNow() },
      { label: t.stop, enabled: !!agent, click: () => agent && agent.stopAll().catch(() => null) },
      { label: t.recent, submenu: recent.length ? recent : [{ label: t.none, enabled: false }] },
    ] : [{ label: t.pair, click: () => openEntry('pair') }]),
    { type: 'separator' },
    { label: key ? t.keyChange : t.keyAdd, click: () => openEntry('key') },
    ...(key ? [{ label: t.keyDelete, click: () => { store.set('key', null); refreshMenu(); } }] : []),
    ...(folder ? [{ label: t.folderNow(path.basename(folder)), enabled: false }] : []),
    { label: t.folderPick, click: pickFolder },
    ...(folder ? [{ label: t.folderClear, click: () => { const p = readPrefs(); delete p.folder; writePrefs(p); refreshMenu(); } }] : []),
    { type: 'separator' },
    { label: t.openAtLogin, type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    ...(paired ? [{ label: t.unpair, click: async () => { if (agent) agent.stopLoop(); await contract.unpair().catch(() => null); forgetPairing(); agent = null; refreshMenu(); } }] : []),
    { label: t.quit, click: () => app.quit() },
  ]));
}

async function connectPlanq() {
  if (connecting) return;
  connecting = true; refreshMenu();
  let ok = false;
  try { ok = (await planq.connect({ open: (url) => shell.openExternal(url) })).ok; } catch (e) { console.log(`[cue] connect ${(e && e.message) || ''}`); }
  connecting = false; if (ok) localState = null;
  refreshMenu();
  dialog.showMessageBox({ message: ok ? T().connectDone : T().connectFail, buttons: [T().ok] });
  if (ok && agent) agent.runNow();
}

async function pickFolder() {
  const t = T();
  const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'], message: t.folderNote });
  if (r.canceled || !r.filePaths[0]) return;
  if (!folderOk(r.filePaths[0], os.homedir())) { dialog.showMessageBox({ type: 'warning', message: t.folderBad, buttons: [t.ok] }); return; }
  const p = readPrefs(); p.folder = fs.realpathSync(r.filePaths[0]); writePrefs(p); refreshMenu();
}

function openEntry(kind) {
  if (win) win.close();
  winKind = kind;
  const w = new BrowserWindow({
    width: 400, height: 290, resizable: false, minimizable: false, maximizable: false, title: T().title,
    webPreferences: { preload: path.join(__dirname, 'src/entryPreload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win = w;
  w.loadFile(path.join(__dirname, 'src/entry.html'));
  w.on('closed', () => { if (win === w) win = null; });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
}
const closeSoon = () => { const w = win; setTimeout(() => { if (w && !w.isDestroyed()) w.close(); }, 1200); };

ipcMain.handle('cue:strings', () => ({ kind: winKind, title: T().title, ok: T().ok, prompt: winKind === 'key' ? T().keyPrompt : T().pairPrompt }));
ipcMain.handle('cue:submit', async (e, text) => {
  const t = T();
  if (!win || e.sender !== win.webContents) return { ok: false, message: '' };
  if (!vaultOk()) return { ok: false, message: t.noVault };
  if (winKind === 'key') {
    const k = String(text || '').trim().slice(0, 400);
    const v = await checkKey(k);
    if (v !== 'ok') return { ok: false, message: v === 'invalid' ? t.keyBad : t.keyNet };
    store.set('key', k); localState = null; refreshMenu(); closeSoon();
    if (agent && !agent.running && store.has('planq')) agent.runNow();
    return { ok: true, message: t.keyDone };
  }
  const r = await contract.pair(String(text || '').slice(0, 20), { platform, appVersion: app.getVersion(), label: os.hostname().slice(0, 80) });
  if (r.kind !== 'ok' || !r.data || !r.data.token) return { ok: false, message: t.pairFail };
  forgetPairing();
  store.set('launcher', r.data.token);
  const p = readPrefs(); p.public_id = r.data.public_id; writePrefs(p);
  startAgent(); refreshMenu(); closeSoon();
  return { ok: true, message: t.pairDone };
});

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  const icon = nativeImage.createFromPath(path.join(__dirname, 'src/trayTemplate.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  if (icon.isEmpty()) tray.setTitle('Cue');
  if (store.has('launcher')) startAgent();
  refreshMenu();
  // 잠자기 복귀·화면 잠금 해제 — 기다림을 바로 다시 붙인다
  for (const e of ['resume', 'unlock-screen']) powerMonitor.on(e, () => agent && agent.kick());
});
app.on('window-all-closed', () => {});   // 메뉴바 앱 — 창이 없어도 산다
app.on('web-contents-created', (_e, wc) => wc.on('will-attach-webview', (ev) => ev.preventDefault()));
