// PlanQ 데스크탑 앱 — main 프로세스 (Electron). 설계 docs/DESKTOP_APP_DESIGN.md (Fable DESIGN-READY 2026-11-06)
//
// 원격 껍데기: 창은 APP_ORIGIN(운영 https://planq.kr · 개발 빌드 https://dev.planq.kr)을 띄운다 — 웹 배포로 화면도 같이 바뀐다.
// 이 파일이 지키는 계약(§5 보안):
//   · 모든 창 contextIsolation·sandbox·nodeIntegration:false · 탐색 잠금(같은 출처만 창 안, http(s) 바깥은 OS 브라우저)
//   · 렌더러에 주는 것은 preload 의 planqDesktop 표면뿐 · 모든 IPC 는 보낸 프레임의 출처를 본다
//   · main 은 토큰을 보지도 받지도 않는다(세션은 httpOnly 쿠키 그대로)
//   · planq:// 는 oauth/native-return 과 open(브라우저 «앱에서 열기» — 판정 openLink.js 한 곳, 화면 이동만)만 처리한다
'use strict';

const path = require('path');
const fs = require('fs');
const {
  app, BrowserWindow, WebContentsView, ipcMain, shell, Tray, Menu, Notification, nativeImage, session, screen, net, globalShortcut, dialog,
} = require('electron');
const { DEFAULT_ACCEL, validateAccel, displayAccel, ACTION_ARG, actionFromArgv } = require('./shortcut');
const { systemAudioSupported, judgeDisplayMedia, CONFIRM_TEXT } = require('./capture');
const { judgeOpenLink } = require('./openLink');
const { createNotifyState, judgeAutoProbe, judgeTest } = require('./notifyState');

// ── 출처 — 빌드 때 한 값으로 고정(scripts/build.js 가 src/origin.json 을 쓴다). 실행 중 바꿀 수 없다. ──
function readOrigin() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'origin.json'), 'utf8'));
    if (j && typeof j.origin === 'string') return new URL(j.origin).origin;
  } catch { /* 개발 실행 */ }
  // 패키지 빌드는 origin.json 이 없으면 운영. 환경변수는 개발 실행(electron .)에서만 받는다.
  if (!app.isPackaged && process.env.PLANQ_DESKTOP_ORIGIN) return new URL(process.env.PLANQ_DESKTOP_ORIGIN).origin;
  return 'https://planq.kr';
}
const APP_ORIGIN = readOrigin();
// 첫 화면 — 로그인 화면(로그인돼 있으면 웹이 대시보드로 넘긴다). 출처 뿌리(/)는 랜딩이라 앱에서 열지 않는다(2026-12-21 Irene
//   «맥 앱이 랜딩으로 열림» — 폰 앱과 같은 규칙). 창을 닫았다 다시 열면 숨김을 푸는 것뿐이라 보던 화면 그대로다.
const START_PATH = '/login';
const TEST_MODE = !app.isPackaged && process.env.PLANQ_DESKTOP_TEST === '1';
const START_HIDDEN = process.argv.includes('--hidden');   // 로그인 시 자동 실행은 트레이로만 뜬다
const SCHEME = 'planq';
// Microsoft Store(MSIX) 설치본 — 서명·업데이트는 Store 가 맡는다(electron-updater 끔). 자동 실행은 매니페스트 StartupTask 라
//   레지스트리(setLoginItemSettings)로 못 켠다 → 윈도우 «시작 앱» 설정을 연다. docs/DESKTOP_APP_PHASE2.md §6-2 · §7
const STORE = process.platform === 'win32' && !!process.windowsStore;
const SYSTEM_AUDIO = systemAudioSupported(process.platform);
const STARTUP_APPS = 'ms-settings:startupapps';

// ── 문구(트레이·메뉴) — 화면 문구는 웹(i18n)이 들고, 껍데기는 이 몇 줄뿐이다 ──
const KO = {
  open: 'PlanQ 열기', autoLaunch: '컴퓨터 켤 때 자동 실행', installUpdate: '새 버전 설치하고 다시 시작',
  quit: '종료', tooltip: 'PlanQ', tooltipCount: (n) => `PlanQ — 확인할 것 ${n}개`,
  quickAdd: (k) => (k ? `빠른 업무 추가 (${k})` : '빠른 업무 추가'), shortcutOn: '단축키로 빠른 업무 추가',
  openTask: 'Q task 열기', openTalk: 'Q talk 열기', openNote: 'Q note 열기', fileMenu: '파일',
  captureOn: '● 회의 소리 녹음 허용됨 — 눌러서 끄기',
  leaveTitle: '나가면 하던 일이 멈춥니다',
  leaveDetail: '녹음 중이거나 저장하지 않은 내용이 있어요. 지금 닫으면 녹음이 멈추거나 내용이 사라질 수 있습니다.',
  leaveStay: '계속 사용', leaveGo: '그래도 닫기',
  probeTitle: 'PlanQ 알림이 켜져 있어요', probeBody: '새 업무·멘션·메시지를 이 컴퓨터 알림으로 알려 드려요.',
};
const EN = {
  open: 'Open PlanQ', autoLaunch: 'Start when the computer starts', installUpdate: 'Install update and restart',
  quit: 'Quit', tooltip: 'PlanQ', tooltipCount: (n) => `PlanQ — ${n} to check`,
  quickAdd: (k) => (k ? `Quick add task (${k})` : 'Quick add task'), shortcutOn: 'Quick add with shortcut',
  openTask: 'Open Q task', openTalk: 'Open Q talk', openNote: 'Open Q note', fileMenu: 'File',
  captureOn: '● Meeting audio allowed — click to stop',
  leaveTitle: 'Leaving will stop what you are doing',
  leaveDetail: 'A recording is running or something is not saved yet. Closing now will pause the recording or lose the changes.',
  leaveStay: 'Keep using', leaveGo: 'Close anyway',
  probeTitle: 'PlanQ notifications are on', probeBody: 'New tasks, mentions and messages will show up as notifications on this computer.',
};
const L = () => (String(app.getLocale() || '').toLowerCase().startsWith('ko') ? KO : EN);

// ── 단일 인스턴스 — 두 번째 실행·planq:// 는 기존 창으로 ──
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    // 점프 목록·독 메뉴 — 고정 허용 목록 이름만(§4-5). 그 밖의 --pq-action 값은 버리고 평소처럼 메인 창
    const action = actionFromArgv(argv);
    if (action) { runAction(action); return; }
    const link = argv.find((a) => typeof a === 'string' && a.startsWith(`${SCHEME}://`));
    if (link) deliverDeepLink(link);
    showMain();
  });
}

// planq:// 등록 — 윈도우는 NSIS 가 레지스트리도 쓴다(electron-builder protocols). 개발 실행은 인자를 붙여 등록.
if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(SCHEME);
}

let mainWin = null;
let tray = null;
let quitting = false;
let updateReady = false;
let updateVersion = '';
let pendingDeepLink = null;
let pendingOpen = null;   // planq://open 판정 통과분 — 창이 다 읽힌 뒤 보낸다
let badgeCount = 0;
let pendingAction = actionFromArgv(process.argv);   // 점프 목록으로 콜드 스타트

// 맥: planq:// 는 open-url 로 온다(앱이 안 떠 있으면 ready 전에 올 수 있다 — 들고 있다가 보낸다)
app.on('open-url', (e, url) => { e.preventDefault(); deliverDeepLink(url); showMain(); });
// 윈도우 콜드 스타트: 첫 실행 인자에 planq:// 가 실려 온다
{
  const first = process.argv.find((a) => typeof a === 'string' && a.startsWith(`${SCHEME}://`));
  if (first) pendingDeepLink = first;
}

// ── 판정 도구 ──
function sameOrigin(u) {
  try { return new URL(u).origin === APP_ORIGIN; } catch { return false; }
}
function isHttp(u) {
  try { const p = new URL(u).protocol; return p === 'http:' || p === 'https:'; } catch { return false; }
}
// 전화·문자·메일 링크(명함 «전화»·«메일» 버튼, 본문 mailto 등) — 창 안에서는 갈 곳이 없어 잠금에 막혀 «아무 일 없음» 이었다(2026-11-14 점검).
//   OS 기본 앱(메일·전화)에 넘긴다. 이 세 스킴만 — 다른 스킴은 계속 막는다.
function isContactScheme(u) {
  try { const p = new URL(u).protocol; return p === 'mailto:' || p === 'tel:' || p === 'sms:'; } catch { return false; }
}
// OS 알림 설정 화면 두 곳만 예외로 연다(설정 › «컴퓨터 알림 설정 열기»)
const MAC_NOTIFY_LEGACY = 'x-apple.systempreferences:com.apple.preference.notifications';
const MAC_NOTIFY_13 = 'x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=kr.planq.desktop';   // macOS 13+ — PlanQ 칸이 바로 열린다(실기기 확인 전)
const OS_SETTINGS = new Set([
  MAC_NOTIFY_LEGACY,
  MAC_NOTIFY_13,
  'ms-settings:notifications',
  STARTUP_APPS,   // Store 설치본의 «컴퓨터 켤 때 자동 실행» 은 이 화면에서 켠다
]);
function fromAppFrame(event) {
  try { return sameOrigin(event.senderFrame && event.senderFrame.url); } catch { return false; }
}
function cap(s, n) { return typeof s === 'string' ? s.slice(0, n) : ''; }
/** 알림 링크 — 상대경로(/로 시작, //는 아님) 또는 같은 출처만. 그 외는 버린다 */
function safeLink(link) {
  if (typeof link !== 'string' || !link) return null;
  if (link.startsWith('/') && !link.startsWith('//')) return link.slice(0, 1000);
  if (sameOrigin(link)) { const u = new URL(link); return (u.pathname + u.search + u.hash).slice(0, 1000); }
  return null;
}

// ── 창 자리 기억 — 도구(팝아웃 경로)별 {x,y,w,h}. 화면 밖이면 버린다 ──
const BOUNDS_FILE = () => path.join(app.getPath('userData'), 'window-bounds.json');
let boundsCache = null;
function loadBounds() {
  if (boundsCache) return boundsCache;
  try { boundsCache = JSON.parse(fs.readFileSync(BOUNDS_FILE(), 'utf8')) || {}; } catch { boundsCache = {}; }
  return boundsCache;
}
function saveBounds(key, b) {
  const all = loadBounds();
  all[key] = { x: b.x, y: b.y, w: b.width, h: b.height };
  try { fs.writeFileSync(BOUNDS_FILE(), JSON.stringify(all)); } catch { /* 디스크 문제 — 다음에 */ }
}
function onSomeScreen(b) {
  try {
    return screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return b.x + 40 < a.x + a.width && b.x + b.w - 40 > a.x && b.y >= a.y - 10 && b.y + 40 < a.y + a.height;
    });
  } catch { return false; }
}
/** 팝아웃 열쇠 = 경로 첫 칸(/talk-popout 등) — 같은 도구의 창(대화방별 창 포함)은 같은 자리를 쓴다 */
/**
 * 창 자리를 들고 있다가 저장한다.
 * ★ 실측(2026-11-07, xvfb): 창 안에서 window.close() 로 닫으면 'close' 가 **오지 않고** 바로 'closed' 다(그땐 getBounds 불가).
 *   리눅스는 이동 끝('moved'·'resized')도 안 온다. 그래서 움직이는 동안('move'·'resize') 마지막 자리를 들고 있다가
 *   0.5초 조용하면 저장 + 닫힐 때 마지막 자리를 한 번 더 저장한다.
 */
function trackBounds(win, key) {
  let last = null; let timer = null;
  const grab = () => { try { if (!win.isDestroyed() && !win.isMinimized() && !win.isMaximized() && !win.isFullScreen()) last = win.getBounds(); } catch { /* */ } };
  const flush = () => { if (timer) { clearTimeout(timer); timer = null; } if (last) saveBounds(key, last); };
  const later = () => { grab(); if (timer) clearTimeout(timer); timer = setTimeout(flush, 500); };
  win.on('move', later);
  win.on('resize', later);
  win.on('close', () => { grab(); flush(); });
  win.on('closed', flush);
  return { grab, flush };
}
function popoutKey(url) {
  try { const p = new URL(url).pathname.split('/')[1] || ''; return /-popout$/.test(p) ? p : null; } catch { return null; }
}

// 렌더러에 주는 인자 — 시험 인자는 아래 «시험 전용» 구역에서만 붙는다(scripts/build.js 가 패키지에서 잘라낸다, check.js 가 확인)
const RENDERER_ARGS = [];
// @test-only-start
if (TEST_MODE) RENDERER_ARGS.push('--planq-desktop-test');
// @test-only-end

function baseWebPreferences() {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    webviewTag: false,
    spellcheck: false,
    devTools: !app.isPackaged,
    // --planq-unload-prompt: 이 껍데기는 페이지가 «떠나기 전에 묻기»(beforeunload)를 걸면 네이티브 대화창을 띄운다(아래 guardUnload).
    //   옛 껍데기엔 없다 → 웹은 데스크탑에서 이 표식이 있을 때만 묻는다(없으면 Electron 이 대화창 없이 조용히 닫기를 취소한다).
    additionalArguments: [`--planq-version=${app.getVersion()}`, '--planq-unload-prompt', '--planq-open-links', ...(STORE ? ['--planq-store'] : []), ...RENDERER_ARGS],
  };
}

// ── 탐색 잠금 — 모든 webContents(메인·팝아웃·같은 출처 보통 창)에 건다 ──
app.on('web-contents-created', (_e, contents) => {
  const guard = (event, url) => {
    if (sameOrigin(url)) return;
    event.preventDefault();
    if (isHttp(url) || isContactScheme(url)) openExternalLogged(url);
  };
  contents.on('will-navigate', guard);
  contents.on('will-redirect', guard);
  guardUnload(contents);
  contents.setWindowOpenHandler(({ url, frameName, features }) => {
    if (sameOrigin(url)) {
      const key = popoutKey(url);
      const o = { autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: baseWebPreferences() };
      if (key) {
        const saved = loadBounds()[key];
        if (saved && onSomeScreen(saved)) Object.assign(o, { x: saved.x, y: saved.y, width: saved.w, height: saved.h });
        else {
          // features 의 width/height/left/top(웹이 계산한 계단 자리)을 그대로 쓴다
          const f = Object.fromEntries(String(features || '').split(',').map((kv) => kv.split('=').map((s) => s.trim())));
          const n = (k) => (Number.isFinite(Number(f[k])) ? Number(f[k]) : undefined);
          if (n('width')) o.width = n('width');
          if (n('height')) o.height = n('height');
          if (n('left') !== undefined) o.x = n('left');
          if (n('top') !== undefined) o.y = n('top');
        }
        o.alwaysOnTop = false;          // 핀은 사용자가 창에서 켠다(재시작 때 복원 안 함 — 설계 §3-3)
      }
      return { action: 'allow', overrideBrowserWindowOptions: o };
    }
    if (isHttp(url) || isContactScheme(url)) openExternalLogged(url);
    return { action: 'deny' };
  });
  contents.on('did-create-window', (win, { url }) => {
    const key = popoutKey(url);
    win.setMenuBarVisibility(false);
    if (!key) return;
    trackBounds(win, key);
  });
});

// ── 바깥 열기 기록(시험용) ──
const testLog = { notify: [], posted: [], openExternal: [], displayMedia: [], notifyOutcome: 'show', installUpdate: 0 };
function openExternalLogged(url) {
  if (TEST_MODE) { testLog.openExternal.push(url); return; }
  shell.openExternal(url).catch(() => {});
}

// ── 떠나기 전에 묻기 (2026-11-19 · docs/QNOTE_RECORDING_LEAVE_GUARD_DESIGN.md G) ──
//   페이지가 beforeunload 로 막으면(Q note 녹음 중 · 저장 안 된 문서) Electron 은 대화창 없이 조용히 취소한다 —
//   트레이 «종료»·Ctrl+R 이 «아무 일 없음» 이 됐다. 여기서 네이티브 대화창으로 묻는다.
//   [계속 사용] = 종료/새로고침 취소(quitting 되돌림) · [그래도 닫기] = preventDefault 로 막힘을 무시하고 진행.
//   모든 창(메인·팝아웃)에 건다 — 아래 web-contents-created.
function guardUnload(contents) {
  contents.on('will-prevent-unload', (event) => {
    const s = L();
    const win = BrowserWindow.fromWebContents(contents);
    const opts = {
      type: 'warning',
      buttons: [s.leaveStay, s.leaveGo],
      defaultId: 0,
      cancelId: 0,
      title: 'PlanQ',
      message: s.leaveTitle,
      detail: s.leaveDetail,
      noLink: true,
    };
    const choice = win ? dialog.showMessageBoxSync(win, opts) : dialog.showMessageBoxSync(opts);
    if (choice === 1) { event.preventDefault(); return; }
    quitting = false;   // 종료가 취소됐다 — 다음 X 는 다시 «숨김» 이어야 한다
    try { if (win && !win.isVisible()) win.show(); } catch { /* noop */ }
  });
}

// ── 메인 창 ──
function createMain() {
  mainWin = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 500,
    show: false,
    title: 'PlanQ',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: (() => {
      const w = { ...baseWebPreferences(), backgroundThrottling: false };   // 트레이로 숨은 동안에도 소켓·알림이 늦춰지지 않게
      // 회의 소리 녹음은 메인 창만 받는다(main 이 판정) — 웹이 «지원» 으로 그릴지도 메인 창에만 알린다
      if (SYSTEM_AUDIO) w.additionalArguments = [...w.additionalArguments, '--planq-system-audio'];
      return w;
    })(),
  });
  const saved = loadBounds().__main;
  if (saved && onSomeScreen(saved)) mainWin.setBounds({ x: saved.x, y: saved.y, width: saved.w, height: saved.h });
  const mainTrack = trackBounds(mainWin, '__main');
  const rememberMain = () => { mainTrack.grab(); mainTrack.flush(); };

  mainWin.webContents.setUserAgent(`${mainWin.webContents.getUserAgent()} PlanQDesktop/${app.getVersion()}`);
  watchMainLoad(mainWin.webContents);
  // 메인 프레임이 새 문서로 **바뀐 뒤**(새로고침·다른 주소) 허락받은 녹음 스트림도 같이 끝난다 → 표시를 내린다.
  //   did-start-navigation 은 막힌 탐색·내려받기·204 에도 와서 녹음 중에 표시가 꺼졌다(Fable 재검증 실측) — 완료(did-navigate)만 본다.
  //   같은 문서 안 이동(pushState)은 did-navigate-in-page 로 따로 와서 여기 안 걸린다.
  mainWin.webContents.on('did-navigate', () => setCaptureGranted(false));
  mainWin.loadURL(`${APP_ORIGIN}${START_PATH}`);
  mainWin.once('ready-to-show', () => { if (!START_HIDDEN) mainWin.show(); });
  mainWin.on('focus', autoProbe);   // 꺼짐·확인 전이면 창이 앞으로 올 때 확인(45초에 한 번)
  mainWin.webContents.on('did-finish-load', () => {
    if (pendingDeepLink) { const l = pendingDeepLink; pendingDeepLink = null; deliverDeepLink(l); }
    if (pendingOpen && mainWin && !mainWin.isDestroyed()) { const o = pendingOpen; pendingOpen = null; mainWin.webContents.send('planq:open-link', o); }
    if (pendingAction) { const a = pendingAction; pendingAction = null; runAction(a); }
  });
  // 닫기(X) = 숨김 — 트레이에 남아 알림을 받는다. 진짜 종료는 트레이 «종료»·맥 Cmd+Q.
  mainWin.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    rememberMain();
    mainWin.hide();
  });
}

// ── 연결 끊김 화면 (2단계 D · docs/DESKTOP_APP_PHASE2.md · Fable DESIGN-FIX 4) ──
//   메인 프레임을 못 불러오면(네트워크 오류 · 5xx 응답) 흰 화면 대신 껍데기 안 offline.html 을 덮는다.
//   ★ 그 화면은 **preload 없는 전용 보기**(WebContentsView)다 — file:// 출처에 다리를 붙이지 않는다.
//   ★ 다시 시도는 main 타이머(10초) — 출처가 응답하면(5xx 아님) 덮개를 걷고 메인 창을 다시 읽는다.
//   ★ ERR_ABORTED(-3)는 오류가 아니다(이동 도중 취소·탐색 잠금이 막은 것) — 넘긴다.
let offlineView = null;
let offlineTimer = null;
let offlineChecking = false;
function fitOffline() {
  if (!offlineView || !mainWin || mainWin.isDestroyed()) return;
  const [w, h] = mainWin.getContentSize();
  offlineView.setBounds({ x: 0, y: 0, width: w, height: h });
}
async function originAlive() {
  try {
    const r = await net.fetch(`${APP_ORIGIN}/`, { method: 'GET', cache: 'no-store' });
    return r.status < 500;
  } catch { return false; }
}
async function retryOnline() {
  if (offlineChecking || !offlineView) return;
  offlineChecking = true;
  try {
    if (await originAlive()) { hideOffline(); if (mainWin && !mainWin.isDestroyed()) mainWin.loadURL(`${APP_ORIGIN}${START_PATH}`); }
  } finally { offlineChecking = false; }
}
function showOffline() {
  if (!mainWin || mainWin.isDestroyed() || offlineView) return;
  offlineView = new WebContentsView({
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, javascript: true, devTools: !app.isPackaged },
  });
  const wc = offlineView.webContents;
  wc.on('will-navigate', (e) => e.preventDefault());                 // 이 화면은 어디로도 가지 않는다
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('page-title-updated', (_e, title) => { if (/^retry-/.test(title)) retryOnline(); });
  wc.loadFile(path.join(__dirname, 'offline.html'));
  mainWin.contentView.addChildView(offlineView);
  fitOffline();
  mainWin.on('resize', fitOffline);
  offlineTimer = setInterval(retryOnline, 10000);
  if (!START_HIDDEN && !mainWin.isVisible()) mainWin.show();   // 첫 화면부터 실패하면 ready-to-show 를 기다리지 않는다
}
function hideOffline() {
  if (offlineTimer) { clearInterval(offlineTimer); offlineTimer = null; }
  if (!offlineView) return;
  try { if (mainWin && !mainWin.isDestroyed()) { mainWin.removeListener('resize', fitOffline); mainWin.contentView.removeChildView(offlineView); } } catch { /* */ }
  try { offlineView.webContents.close(); } catch { /* */ }
  offlineView = null;
}
function watchMainLoad(wc) {
  wc.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    if (url && !sameOrigin(url)) return;
    showOffline();
  });
  wc.on('did-navigate', (_e, url, httpCode) => {
    if (!sameOrigin(url)) return;
    if (httpCode >= 500) showOffline();
    else if (httpCode > 0) hideOffline();
  });
}

function showMain() {
  if (!mainWin || mainWin.isDestroyed()) { createMain(); return; }
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

// planq://open — 브라우저 «데스크탑 앱에서 열기»(2026-11-25). 판정은 openLink.js · 같은 링크 1초 안 두 번은 한 번만.
//   창이 아직 없거나 읽는 중이면 다 읽힌 뒤 보낸다. 웹이 아직 안 듣고 있으면 preload 가 15초 들고 있다가 건넨다.
let lastOpen = { raw: '', at: 0 };
function deliverOpenLink(url) {
  const j = judgeOpenLink(url, APP_ORIGIN);
  if (!j) return;
  const now = Date.now();
  if (lastOpen.raw === url && now - lastOpen.at < 1000) return;
  lastOpen = { raw: url, at: now };
  if (!mainWin || mainWin.isDestroyed() || mainWin.webContents.isLoading()) { pendingOpen = j; return; }
  mainWin.webContents.send('planq:open-link', j);
}

function deliverDeepLink(url) {
  if (typeof url === 'string' && url.startsWith(`${SCHEME}://open`)) { deliverOpenLink(url); return; }
  // planq://oauth/native-return 만 받는다(설계 §5)
  try {
    const u = new URL(url);
    if (u.protocol !== `${SCHEME}:` || `${u.hostname}${u.pathname}`.replace(/\/+$/, '') !== 'oauth/native-return') return;
  } catch { return; }
  if (!mainWin || mainWin.isDestroyed() || mainWin.webContents.isLoading()) { pendingDeepLink = url; return; }
  mainWin.webContents.send('planq:deep-link', url);
}

// ── 빠른 업무 추가 (2단계 C · docs/DESKTOP_APP_PHASE2.md §4-3) ──
//   전역 단축키 → 작은 창(기존 /task-popout?quick=1 — 새 화면을 그리지 않는다). 저장 키는 그 화면의 입력 규칙 그대로.
//   ★ 창은 baseWebPreferences() 그대로(같은 preload·탐색 잠금) · Esc = 숨김(다음 단축키에 바로 뜬다)
//   ★ 로그아웃이면(창이 /task-popout 을 벗어나 로그인으로 가면) 이 창을 닫고 메인 창을 보인다
//   ★ 단축키 바꾸기는 메인 창만 · 형식 검증은 main(shortcut.js — 수식키 필수)
const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'desktop-settings.json');
function loadSettings() {
  try { return JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf8')) || {}; } catch { return {}; }
}
function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  try { fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(next)); } catch { /* 디스크 문제 — 이번 실행만 */ }
  return next;
}
const shortcut = { enabled: true, accel: DEFAULT_ACCEL, registered: false, error: null };
function loadShortcutSetting() {
  const q = loadSettings().quickAdd || {};
  shortcut.enabled = q.enabled !== false;
  const v = validateAccel(q.accel || DEFAULT_ACCEL);
  shortcut.accel = v.ok ? v.accel : DEFAULT_ACCEL;
}
/** 지금 설정대로 등록. 실패(다른 프로그램이 이미 씀)는 registered:false + error:'in_use' — 설정 화면에 보인다 */
function applyShortcut() {
  try { globalShortcut.unregisterAll(); } catch { /* */ }
  shortcut.registered = false; shortcut.error = null;
  if (shortcut.enabled) {
    let ok = false;
    try { ok = globalShortcut.register(shortcut.accel, openQuickAdd); } catch { ok = false; }
    shortcut.registered = !!ok;
    if (!ok) shortcut.error = 'in_use';
  }
  rebuildTrayMenu();
  setupMenu();   // 맥 파일 메뉴의 단축키 표기를 같이 맞춘다
  return shortcut.registered;
}
function shortcutState() {
  return { enabled: shortcut.enabled, accel: shortcut.accel, display: displayAccel(shortcut.accel, process.platform),
    registered: shortcut.registered, error: shortcut.error, defaultAccel: DEFAULT_ACCEL };
}
/** 설정 바꾸기 — 형식 거절이면 아무것도 안 바뀐다. 새 키가 이미 쓰이고 있으면 옛 키로 되돌리고 'in_use' */
function setShortcut(req) {
  const enabled = req && typeof req.enabled === 'boolean' ? req.enabled : shortcut.enabled;
  let accel = shortcut.accel;
  if (req && req.accel !== undefined) {
    const v = validateAccel(req.accel);
    if (!v.ok) return { ok: false, error: v.error, state: shortcutState() };
    accel = v.accel;
  }
  const prev = { enabled: shortcut.enabled, accel: shortcut.accel };
  shortcut.enabled = enabled; shortcut.accel = accel;
  applyShortcut();
  if (shortcut.enabled && !shortcut.registered) {
    shortcut.enabled = prev.enabled; shortcut.accel = prev.accel;
    applyShortcut();
    return { ok: false, error: 'in_use', state: shortcutState() };
  }
  saveSettings({ quickAdd: { enabled: shortcut.enabled, accel: shortcut.accel } });
  return { ok: true, state: shortcutState() };
}

let quickWin = null;
const QUICK_PATH = '/task-popout';
function quickBounds() {
  const saved = loadBounds().__quick;
  if (saved && onSomeScreen(saved)) return { x: saved.x, y: saved.y, width: saved.w, height: saved.h };
  const w = 520; const h = 640;
  try {
    const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    return { x: Math.round(a.x + (a.width - w) / 2), y: Math.round(a.y + Math.max(40, (a.height - h) / 3)), width: w, height: h };
  } catch { return { width: w, height: h }; }
}
function openQuickAdd() {
  if (quickWin && !quickWin.isDestroyed()) {
    if (quickWin.isMinimized()) quickWin.restore();
    quickWin.show(); quickWin.focus();
    if (!quickWin.webContents.isLoading()) quickWin.webContents.send('planq:quick-add');
    return quickWin;
  }
  quickWin = new BrowserWindow({
    ...quickBounds(),
    minWidth: 360, minHeight: 300,
    show: false,
    title: 'PlanQ',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: baseWebPreferences(),
  });
  const win = quickWin;
  win.setMenuBarVisibility(false);
  trackBounds(win, '__quick');
  const leftQuick = (url) => {
    if (!sameOrigin(url)) return false;
    try { return new URL(url).pathname !== QUICK_PATH; } catch { return false; }
  };
  // 로그아웃·세션 만료 — 이 창은 로그인 화면을 그리지 않는다. 메인 창에서 로그인하게
  const onNav = (_e, url) => {
    if (!leftQuick(url)) return;
    try { win.destroy(); } catch { /* */ }
    showMain();
  };
  win.webContents.on('did-navigate', onNav);
  win.webContents.on('did-navigate-in-page', onNav);
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape' && !input.alt && !input.control && !input.meta && !input.shift) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('close', (e) => { if (quitting) return; e.preventDefault(); win.hide(); });   // 닫기 = 숨김(다음 단축키에 바로)
  win.on('closed', () => { if (quickWin === win) quickWin = null; });
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  win.loadURL(`${APP_ORIGIN}${QUICK_PATH}?quick=1`);
  return win;
}

// ── 점프 목록(윈도우)·파일 메뉴/독 메뉴(맥) — 고정 허용 목록 동작만 (2단계 E · §4-5) ──
//   팝아웃은 웹의 단일 진입점(launchDockTool)이 연다 — 같은 pq-* 창을 다시 쓴다(창 자리·계단 규칙 그대로).
function runAction(action) {
  if (action === 'quick-task') { openQuickAdd(); return; }
  if (!['qtask', 'qtalk', 'qnote'].includes(action)) return;
  if (!mainWin || mainWin.isDestroyed()) { pendingAction = action; createMain(); return; }
  if (mainWin.webContents.isLoading() || !sameOrigin(mainWin.webContents.getURL())) { pendingAction = action; showMain(); return; }
  mainWin.webContents.send('planq:action', action);
}
function actionMenuItems(withAccel) {
  const s = L();
  return [
    { label: s.quickAdd(''), accelerator: withAccel && shortcut.enabled && shortcut.registered ? shortcut.accel : undefined, registerAccelerator: false, click: () => runAction('quick-task') },
    { type: 'separator' },
    { label: s.openTask, click: () => runAction('qtask') },
    { label: s.openTalk, click: () => runAction('qtalk') },
    { label: s.openNote, click: () => runAction('qnote') },
  ];
}
function setupJumpList() {
  if (process.platform === 'darwin') {
    try { app.dock.setMenu(Menu.buildFromTemplate(actionMenuItems(false))); } catch { /* */ }
    return;
  }
  if (process.platform !== 'win32') return;
  const s = L();
  const pre = process.defaultApp && process.argv.length >= 2 ? `"${path.resolve(process.argv[1])}" ` : '';
  const task = (action, title) => ({
    program: process.execPath, arguments: `${pre}${ACTION_ARG}${action}`,
    iconPath: process.execPath, iconIndex: 0, title, description: title,
  });
  try {
    app.setUserTasks([
      task('quick-task', s.quickAdd('')), task('qtask', s.openTask), task('qtalk', s.openTalk), task('qnote', s.openNote),
    ]);
  } catch { /* */ }
}

// ── 트레이 ──
function trayImage() {
  const img = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'));
  const size = process.platform === 'darwin' ? 18 : 16;
  return img.isEmpty() ? img : img.resize({ width: size, height: size });
}
function rebuildTrayMenu() {
  if (!tray) return;
  const s = L();
  const items = [
    ...(captureGranted ? [{ label: s.captureOn, click: stopCaptureByReload }, { type: 'separator' }] : []),
    { label: s.open, click: showMain },
    { label: s.quickAdd(shortcut.enabled && shortcut.registered ? displayAccel(shortcut.accel, process.platform) : ''), click: openQuickAdd },
    { label: s.shortcutOn, type: 'checkbox', checked: shortcut.enabled, click: (mi) => setShortcut({ enabled: mi.checked }) },
    { type: 'separator' },
    STORE
      ? { label: s.autoLaunch, click: () => { shell.openExternal(STARTUP_APPS).catch(() => {}); } }
      : { label: s.autoLaunch, type: 'checkbox', checked: getAutoLaunch(), click: (mi) => setAutoLaunch(mi.checked) },
  ];
  if (updateReady) items.push({ type: 'separator' }, { label: s.installUpdate, click: installUpdate });
  items.push({ type: 'separator' }, { label: s.quit, click: () => { quitting = true; app.quit(); } });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(captureGranted ? s.captureOn : (badgeCount > 0 ? s.tooltipCount(badgeCount) : s.tooltip));
}
function createTray() {
  tray = new Tray(trayImage());
  tray.on('click', showMain);
  rebuildTrayMenu();
}

// ── 자동 실행 — 기본 끔. 켜면 트레이로만 뜬다(--hidden) ──
function getAutoLaunch() {
  if (STORE) return false;   // StartupTask 상태는 레지스트리로 못 읽는다 — 웹은 capabilities.autoLaunchViaOs 로 버튼을 그린다
  try { return !!app.getLoginItemSettings().openAtLogin; } catch { return false; }
}
function setAutoLaunch(on) {
  if (STORE) return false;
  try {
    app.setLoginItemSettings({ openAtLogin: !!on, openAsHidden: !!on, args: on ? ['--hidden'] : [] });
    rebuildTrayMenu();
    return getAutoLaunch() === !!on;
  } catch { return false; }
}

// ── 배지 — 맥 독 숫자 · 윈도우 작업 표시줄 겹침 점 + 트레이 툴팁 ──
let dotImage = null;
function redDot() {
  if (dotImage) return dotImage;
  const S = 16; const buf = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4; const d = Math.hypot(x - 7.5, y - 7.5);
    if (d <= 7) { buf[i] = 0x44; buf[i + 1] = 0x44; buf[i + 2] = 0xEF; buf[i + 3] = 0xFF; }   // BGRA #EF4444
  }
  dotImage = nativeImage.createFromBitmap(buf, { width: S, height: S });
  return dotImage;
}
function applyBadge(n) {
  badgeCount = Math.max(0, Math.min(9999, Math.floor(Number(n) || 0)));
  try {
    if (process.platform === 'darwin' || process.platform === 'linux') app.setBadgeCount(badgeCount);
    if (process.platform === 'win32' && mainWin && !mainWin.isDestroyed()) {
      mainWin.setOverlayIcon(badgeCount > 0 ? redDot() : null, badgeCount > 0 ? String(badgeCount) : '');
    }
  } catch { /* 지원 안 하는 환경 */ }
  rebuildTrayMenu();
  return true;
}

// ── 알림 — 메인 창만 보낸다 + id 60초 중복 차단(설계 §3-5) ──
// ── 알림 허락 상태 — docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md (Fable DESIGN-CHANGE 반영) ──
//   Electron 은 맥 허락 상태를 묻는 API 가 없다 → 보낸 알림마다 show·failed 를 notifyState 에 적는다.
//   show 뒤 2초 안에 failed 가 오면 실패(윈도우는 show 뒤에 failed 가 올 수 있다 · Fable 3). 8초 동안 둘 다 없으면 모름.
const NOTIFY_GRACE_MS = 2000;
const NOTIFY_WAIT_MS = 8000;
let notifyStore = null;
function notifyState() {
  if (!notifyStore) {
    notifyStore = createNotifyState({
      file: path.join(app.getPath('userData'), 'notify-state.json'), fs,
      onChange: (v) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('planq:notify-status', publicNotifyStatus(v)); },
    });
  }
  return notifyStore;
}
function publicNotifyStatus(v) {
  const s = v || notifyState().get();
  return { state: s.state, asked: s.asked, askedAt: s.askedAt, platform: process.platform === 'darwin' ? 'darwin' : process.platform === 'win32' ? 'win32' : 'linux' };
}
/** OS 알림 한 건 — 결과('on'|'off'|'unknown')를 상태에 적고 돌려준다 */
function postNotification({ title, body, urgent, silent, onClick }) {
  return new Promise((resolve) => {
    let settled = false;
    let graceTimer = null;
    const done = (r, why) => {
      if (settled) return;
      settled = true;
      clearTimeout(graceTimer); clearTimeout(waitTimer);
      if (r !== 'unknown') notifyState().record(r, why);
      resolve(r);
    };
    const waitTimer = setTimeout(() => done('unknown'), NOTIFY_WAIT_MS);
    const onShow = () => { if (!graceTimer) graceTimer = setTimeout(() => done('on'), NOTIFY_GRACE_MS); };
    const onFailed = (why) => done('off', why);
    // @test-only-start — 리눅스(xvfb)엔 OS 알림 결과가 없다. 시험이 고른 결과를 흉내 낸다(show · failed · show 뒤 failed)
    if (TEST_MODE) {
      testLog.posted.push({ title, body, silent: !!silent });
      const o = testLog.notifyOutcome || 'show';
      if (o === 'show' || o === 'show-then-failed') setTimeout(onShow, 50);
      if (o === 'failed') setTimeout(() => onFailed('Notifications are not allowed for this application'), 50);
      if (o === 'show-then-failed') setTimeout(() => onFailed('toast failed'), 600);
      return;
    }
    // @test-only-end
    if (!Notification.isSupported()) { done('off', 'not_supported'); return; }
    const n = new Notification({ title, body, silent: !!silent, urgency: urgent ? 'critical' : 'normal' });
    n.on('show', onShow);
    n.on('failed', (_e, err) => onFailed(err));
    if (onClick) n.on('click', onClick);
    n.show();
  });
}

const recentNotif = new Map();
function notify(payload) {
  const id = cap(payload && payload.id, 200);
  if (!id) return false;
  const now = Date.now();
  for (const [k, t] of recentNotif) if (now - t > 60000) recentNotif.delete(k);
  if (recentNotif.has(id)) return false;
  recentNotif.set(id, now);
  const title = cap(payload.title, 120) || 'PlanQ';
  const body = cap(payload.body, 500);
  const link = safeLink(payload.link);
  if (TEST_MODE) testLog.notify.push({ id, title, body, link });
  void postNotification({
    title, body, urgent: !!payload.urgent,
    onClick: () => {
      showMain();
      if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('planq:notification-click', link);
    },
  });
  return true;
}

// 확인 알림 — 꺼짐·확인 전인 동안 창이 앞으로 올 때·앱 시작 때·묻고 10분 동안 15초마다(45초에 한 번까지). 첫 «켜짐» 에서 멈춘다(Fable 2).
//   성공하면 보이는 알림 한 건 «PlanQ 알림이 켜져 있어요» — 꺼짐→켜짐 한 번에 한 건뿐이다. 실패는 사용자에게 안 보인다.
let lastAutoProbe = 0;
let probing = false;
function autoProbe() {
  const now = Date.now();
  if (probing || !judgeAutoProbe({ needs: notifyState().needsProbe(), lastAt: lastAutoProbe, now })) return;
  lastAutoProbe = now;
  probing = true;
  postNotification({ title: L().probeTitle, body: L().probeBody, silent: true, onClick: showMain }).finally(() => { probing = false; });
}
let firstRunTimer = null;
function watchFirstRun() {
  clearInterval(firstRunTimer);
  const s = notifyState().get();
  if (!s.asked || Date.now() - s.askedAt > 10 * 60 * 1000) return;
  firstRunTimer = setInterval(() => {
    const st = notifyState().get();
    if (st.state === 'on' && !notifyState().needsProbe()) { clearInterval(firstRunTimer); return; }
    if (Date.now() - st.askedAt > 10 * 60 * 1000) { clearInterval(firstRunTimer); return; }
    autoProbe();
  }, 15000);
}
// 첫 로그인 «스스로 묻기» — 맥은 알림 발신기를 처음 만들 때 허락 창을 띄운다. 먼저 글 없이 발신기만 깨우고(isSupported),
//   4초 뒤 첫 확인 알림(발신기가 그때야 생기는 Electron 이면 이것이 허락 창을 띄운다). 한 설치에 한 번.
function requestNotifyPermission() {
  const s = notifyState().get();
  if (s.asked) return publicNotifyStatus();
  notifyState().markAsked();
  if (!TEST_MODE) { try { Notification.isSupported(); } catch { /* */ } }
  setTimeout(() => { lastAutoProbe = 0; autoProbe(); }, TEST_MODE ? 200 : 4000);
  watchFirstRun();
  return publicNotifyStatus();
}
function notifySettingsUrl() {
  if (process.platform === 'win32') return 'ms-settings:notifications';
  if (process.platform !== 'darwin') return null;
  const major = Number(String(process.getSystemVersion ? process.getSystemVersion() : '0').split('.')[0]) || 0;
  return major >= 13 ? MAC_NOTIFY_13 : MAC_NOTIFY_LEGACY;
}

// ── IPC — preload 표면과 1:1. 모든 핸들러가 보낸 프레임 출처를 본다 ──
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!fromAppFrame(event)) { console.warn('[planq-desktop] 출처 밖 IPC 무시:', channel); return false; }
    try { return await fn(event, ...args); } catch (e) { console.warn('[planq-desktop]', channel, e && e.message); return false; }
  });
}
handle('planq:set-always-on-top', (event, on) => {
  const win = BrowserWindow.fromWebContents(event.sender);   // 보낸 창 자신에만
  if (!win) return false;
  win.setAlwaysOnTop(!!on, 'floating');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(!!on, { visibleOnFullScreen: true });
  return win.isAlwaysOnTop() === !!on;
});
handle('planq:notify', (event, payload) => {
  if (!mainWin || event.sender !== mainWin.webContents) return false;   // 메인 창만(팝아웃도 같은 소켓 이벤트를 받는다)
  return notify(payload || {});
});
handle('planq:get-notify-status', () => publicNotifyStatus());
handle('planq:request-notify-permission', (event) => {
  if (!mainWin || event.sender !== mainWin.webContents) return false;
  return requestNotifyPermission();
});
let lastTest = 0;
handle('planq:send-test-notify', async (event, req) => {
  const now = Date.now();
  const j = judgeTest({ fromMain: !!mainWin && event.sender === mainWin.webContents, lastAt: lastTest, now });
  if (!j.ok) return { result: j.reason };
  lastTest = now;
  const result = await postNotification({ title: cap(req && req.title, 120) || 'PlanQ', body: cap(req && req.body, 300), onClick: showMain });
  return { result, status: publicNotifyStatus() };
});
handle('planq:open-notify-settings', () => {
  const url = notifySettingsUrl();
  if (!url) return false;
  if (TEST_MODE) { testLog.openExternal.push(url); return true; }
  shell.openExternal(url).catch(() => { if (url === MAC_NOTIFY_13) shell.openExternal(MAC_NOTIFY_LEGACY).catch(() => {}); });
  return true;
});
handle('planq:get-update-status', () => publicUpdateStatus());
handle('planq:install-update', (event) => {
  if (!mainWin || event.sender !== mainWin.webContents) return false;   // 메인 창만 — 앱 전체가 다시 시작된다
  return installUpdate();
});
handle('planq:set-badge', (event, n) => {
  if (!mainWin || event.sender !== mainWin.webContents) return false;
  return applyBadge(n);
});
handle('planq:open-external', (_event, url) => {
  if (typeof url !== 'string') return false;
  if (OS_SETTINGS.has(url)) { if (!TEST_MODE) shell.openExternal(url).catch(() => {}); else testLog.openExternal.push(url); return true; }
  if (!isHttp(url)) return false;
  openExternalLogged(url);
  return true;
});
handle('planq:get-auto-launch', () => getAutoLaunch());
handle('planq:get-shortcut', () => shortcutState());
handle('planq:set-shortcut', (event, req) => {
  if (!mainWin || event.sender !== mainWin.webContents) return { ok: false, error: 'not_main', state: shortcutState() };   // 메인 창만(§4-3)
  return setShortcut(req && typeof req === 'object' ? { enabled: req.enabled, accel: req.accel } : {});
});
handle('planq:set-auto-launch', (_event, on) => setAutoLaunch(!!on));

// @test-only-start — 시험 전용 IPC(test/ 폴더는 패키지에 들어가지 않고, 이 구역도 build.js 가 잘라낸다)
if (TEST_MODE) {
  require('../test/test-hooks')({ ipcMain, BrowserWindow, getMain: () => mainWin, testLog, getBadge: () => badgeCount, getNotifyStatus: () => notifyState().get(), showMain, deliverDeepLink,
    openQuickAdd, getQuick: () => quickWin, shortcutState, markUpdateReady });
}
// @test-only-end

// ── 권한 — 앱 출처의 알림·마이크(Q Note)·클립보드 읽기만 ──
const ALLOWED_PERMS = new Set(['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
function setupPermissions() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const origin = (details && (details.requestingUrl || details.securityOrigin)) || (wc && wc.getURL());
    if (permission === 'media' && details && Array.isArray(details.mediaTypes) && details.mediaTypes.includes('video')) return cb(false);
    cb(sameOrigin(origin) && ALLOWED_PERMS.has(permission));
  });
  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin) => sameOrigin(requestingOrigin) && ALLOWED_PERMS.has(permission));
  setupDisplayMedia(ses);
}

// ── Q note «온라인 회의» 녹음 — 시스템 소리 + 자기 창 영상(웹이 바로 끈다). 2단계 B · 판정은 capture.js 한 곳 ──
// 허락 표시(Fable 비차단 a): main 은 트랙이 끝난 것을 못 본다 → 허락한 순간부터 메인 창이 다시 불러지거나 다른 곳으로 갈 때까지
//   트레이에 «회의 소리 허용됨» 을 띄운다(실제보다 길게 보이는 쪽 — 안전). 누르면 메인 창을 다시 불러 녹음을 끊는다.
let captureGranted = false;
function setCaptureGranted(on) {
  if (captureGranted === !!on) return;
  captureGranted = !!on;
  rebuildTrayMenu();
}
function stopCaptureByReload() {
  setCaptureGranted(false);
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.reload();
}
function setupDisplayMedia(ses) {
  ses.setDisplayMediaRequestHandler((request, callback) => {
    const frame = request && request.frame;
    const input = {
      platform: process.platform,
      sameOrigin: sameOrigin(request && request.securityOrigin) && !!frame && sameOrigin(frame.url),
      isMainTopFrame: !!(frame && mainWin && !mainWin.isDestroyed() && frame === mainWin.webContents.mainFrame),
      userGesture: !!(request && request.userGesture),
      audioRequested: !!(request && request.audioRequested),
    };
    const verdict = judgeDisplayMedia(input);
    // 시험: 플랫폼을 뺀 판정(윈도우였다면)도 남긴다 — 리눅스는 unsupported_os 가 먼저 걸려 배선이 틀려도 초록이 되기 때문(Fable 비차단 b)
    if (TEST_MODE) testLog.displayMedia.push({ verdict: verdict.ok ? 'ok' : verdict.reason, asWindows: (judgeDisplayMedia({ ...input, platform: 'win32' }).reason || 'ok'), ...input });
    if (!verdict.ok) { callback(null); return; }
    if (TEST_MODE) { callback(null); return; }   // xvfb(리눅스)엔 오지 않는 길 — 판정 기록만
    const txt = String(app.getLocale() || '').toLowerCase().startsWith('ko') ? CONFIRM_TEXT.ko : CONFIRM_TEXT.en;
    dialog.showMessageBox(mainWin, {
      // ★ 기본 버튼 = 취소(Fable 완료 검증 FAIL 1, 2026-11-18) — 채팅 중 Enter·Space 한 번에 시스템 소리가 넘어가지 않게
      type: 'question', buttons: txt.buttons, defaultId: 1, cancelId: 1, noLink: true, message: txt.message, detail: txt.detail,
    }).then(({ response }) => {
      if (response !== 0) { callback(null); return; }
      // 답을 기다리는 동안 창이 다른 곳으로 갔으면 거절(콜백은 죽은 프레임에 던진다)
      if (!mainWin || mainWin.isDestroyed() || frame !== mainWin.webContents.mainFrame || !sameOrigin(frame.url)) { callback(null); return; }
      try { callback({ video: frame, audio: 'loopback' }); } catch { callback(null); return; }
      setCaptureGranted(true);
    }).catch(() => callback(null));
  });
}

// ── 자동 업데이트 — planq.kr/desktop/ (generic). 조용히 받아 종료 때 설치(설계 §3-8) ──
let autoUpdater = null;
function setupUpdater() {
  if (!app.isPackaged || STORE) return;   // Store 설치본은 Store 가 업데이트를 배달한다
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  autoUpdater.setFeedURL({ provider: 'generic', url: `${APP_ORIGIN}/desktop/` });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', (info) => markUpdateReady(info && info.version));
  autoUpdater.on('error', (e) => console.warn('[planq-desktop] update', e && e.message));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 6 * 60 * 60 * 1000);
}
// 받아 둔 새 버전은 «완전히 종료» 해야 깔린다. X 는 숨기기뿐이라 며칠씩 옛 버전으로 남는다(2026-12-27 맥 1.2.0 이 6일 — 받기는 12-21 에 끝나 있었다)
//   → 트레이 메뉴만이 아니라 앱 화면에도 알린다(웹 DesktopUpdateBand · [다시 시작]).
function publicUpdateStatus() { return { ready: updateReady, version: updateVersion }; }
function markUpdateReady(version) {
  updateReady = true;
  updateVersion = typeof version === 'string' ? version.slice(0, 32) : '';
  rebuildTrayMenu();
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('planq:update-status', publicUpdateStatus());
}
function installUpdate() {
  if (!updateReady) return false;
  if (TEST_MODE) { testLog.installUpdate += 1; return true; }
  if (!autoUpdater) return false;
  quitting = true;
  autoUpdater.quitAndInstall(false, true);
  return true;
}

// ── 앱 메뉴 — 맥은 편집 메뉴가 있어야 Cmd+C/V 가 된다. 윈도우는 메뉴 막대를 숨긴다 ──
function setupMenu() {
  if (process.platform !== 'darwin') { Menu.setApplicationMenu(null); return; }
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' }, { label: L().fileMenu, submenu: actionMenuItems(true) },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  ]));
}

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('kr.planq.desktop');   // 윈도우 알림에 앱 이름이 붙게
  setupPermissions();
  loadShortcutSetting();
  setupMenu();
  createMain();
  createTray();
  applyShortcut();
  setupJumpList();
  setupUpdater();
  if (pendingAction === 'quick-task') { pendingAction = null; openQuickAdd(); }
  setTimeout(autoProbe, TEST_MODE ? 1000 : 8000);   // 앱 시작 때 한 번(꺼짐·확인 전일 때만)
  watchFirstRun();
});
app.on('will-quit', () => { try { globalShortcut.unregisterAll(); } catch { /* */ } });
app.on('activate', showMain);             // 맥 독 아이콘 누름
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* 트레이에 남는다 — 종료하지 않는다 */ });
