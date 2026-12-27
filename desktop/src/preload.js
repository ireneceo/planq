// PlanQ 데스크탑 앱 — preload. 창에 window.planqDesktop 하나만 붙인다(설계 §5 «preload 표면» — 이 목록이 전부).
//   웹 쪽 타입·판정: dev-frontend/src/services/native.ts (PlanqDesktopBridge · isDesktopApp).
//   ipcRenderer 원본·fs·클립보드 쓰기 등은 절대 내보내지 않는다.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a).then((v) => v, () => false);

function listen(channel, cb) {
  if (typeof cb !== 'function') return () => {};
  const h = (_e, v) => { try { cb(v); } catch { /* 화면 쪽 오류는 화면 몫 */ } };
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
}

// planq://open 으로 온 이동 — 창이 막 뜬 때는 웹이 아직 듣지 않는다. 마지막 한 건을 15초 들고 있다가 onOpenLink 가 붙을 때 건넨다.
let openCb = null;
let openHeld = null;
const cleanOpen = (v) => (v && typeof v === 'object' && typeof v.path === 'string' && v.path.startsWith('/') && !v.path.startsWith('//')
  ? { path: v.path.slice(0, 1000), u: typeof v.u === 'number' && Number.isInteger(v.u) ? v.u : null } : null);
ipcRenderer.on('planq:open-link', (_e, v) => {
  const o = cleanOpen(v);
  if (!o) return;
  if (openCb) { try { openCb(o); } catch { /* 화면 몫 */ } } else openHeld = { o, at: Date.now() };
});

const bridge = {
  version: (process.argv.find((a) => a.startsWith('--planq-version=')) || '').slice('--planq-version='.length),
  platform: process.platform === 'darwin' ? 'darwin' : process.platform === 'win32' ? 'win32' : 'linux',
  // 2단계 B·Store — main 이 정해 인자로 준다(렌더러가 바꿀 수 없다). 옛 껍데기엔 없다 → 웹은 undefined 를 false 로 읽는다
  capabilities: Object.freeze({
    systemAudio: process.argv.includes('--planq-system-audio'),   // 메인 창 + 윈도우만 — 실제 허락은 main 이 요청마다 판정·확인창
    autoLaunchViaOs: process.argv.includes('--planq-store'),      // Microsoft Store 설치본 — 자동 실행은 윈도우 «시작 앱» 설정에서
    unloadPrompt: process.argv.includes('--planq-unload-prompt'),  // 떠나기 전에 묻기를 main 이 대화창으로 받는다 — 웹이 데스크탑에서 beforeunload 를 걸어도 되는가
    openLinks: process.argv.includes('--planq-open-links'),        // 브라우저 «데스크탑 앱에서 열기»(planq://open)를 받는다 — 웹이 자기 세션에 표시(서버 open_links)
  }),
  setAlwaysOnTop: (on) => invoke('planq:set-always-on-top', !!on),
  notify: (n) => invoke('planq:notify', n && typeof n === 'object' ? {
    id: String(n.id || ''), title: String(n.title || ''), body: n.body == null ? '' : String(n.body),
    link: n.link == null ? null : String(n.link), urgent: !!n.urgent, tag: n.tag == null ? '' : String(n.tag),
  } : {}),
  // OS 알림 허락(2026-12-21 · docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md) — 상태는 main 이 보낸 알림의 show·failed 로만 안다
  getNotifyStatus: () => invoke('planq:get-notify-status'),
  requestNotifyPermission: () => invoke('planq:request-notify-permission'),
  sendTestNotify: (n) => invoke('planq:send-test-notify', n && typeof n === 'object' ? { title: String(n.title || '').slice(0, 120), body: String(n.body || '').slice(0, 300) } : {}),
  openNotifySettings: () => invoke('planq:open-notify-settings'),
  onNotifyStatus: (cb) => listen('planq:notify-status', (v) => { if (v && typeof v === 'object' && typeof v.state === 'string') cb(v); }),
  // 받아 둔 새 버전(2026-12-27) — 완전히 종료해야 깔리는데 X 는 숨기기뿐이라 화면에서 알리고 [다시 시작]을 준다
  getUpdateStatus: () => invoke('planq:get-update-status'),
  installUpdate: () => invoke('planq:install-update'),
  onUpdateStatus: (cb) => listen('planq:update-status', (v) => { if (v && typeof v === 'object' && typeof v.ready === 'boolean') cb(v); }),
  setBadge: (n) => invoke('planq:set-badge', Number(n) || 0),
  openExternal: (url) => invoke('planq:open-external', String(url || '')),
  getAutoLaunch: () => invoke('planq:get-auto-launch'),
  setAutoLaunch: (on) => invoke('planq:set-auto-launch', !!on),
  onNotificationClick: (cb) => listen('planq:notification-click', (link) => cb(typeof link === 'string' ? link : null)),
  onDeepLink: (cb) => listen('planq:deep-link', (url) => { if (typeof url === 'string') cb(url); }),
  onOpenLink: (cb) => {
    if (typeof cb !== 'function') return () => {};
    openCb = cb;
    const held = openHeld;
    openHeld = null;
    if (held && Date.now() - held.at < 15000) { try { cb(held.o); } catch { /* 화면 몫 */ } }
    return () => { if (openCb === cb) openCb = null; };
  },
  // 2단계 C — 전역 단축키 «빠른 업무 추가». 바꾸기는 메인 창만(main 이 거절) · 형식 검증은 main
  getShortcut: () => invoke('planq:get-shortcut'),
  setShortcut: (req) => invoke('planq:set-shortcut', req && typeof req === 'object' ? {
    enabled: typeof req.enabled === 'boolean' ? req.enabled : undefined,
    accel: typeof req.accel === 'string' ? req.accel.slice(0, 64) : undefined,
  } : {}),
  onQuickAdd: (cb) => listen('planq:quick-add', () => cb()),
  // 2단계 E — 점프 목록·맥 메뉴 «Q task·Q talk·Q note 열기»(허용 목록 이름만 온다)
  onAction: (cb) => listen('planq:action', (a) => { if (a === 'qtask' || a === 'qtalk' || a === 'qnote') cb(a); }),
};

// @test-only-start — 시험 다리. 개발 실행 + PLANQ_DESKTOP_TEST=1 일 때만 main 이 --planq-desktop-test 를 준다.
//   scripts/build.js 가 패키지를 만들 때 이 구역을 **잘라낸다**(패키지 asar 에 시험 표면 0 — 검증 G).
if (process.argv.includes('--planq-desktop-test')) {
  bridge.__test = {
    state: () => ipcRenderer.invoke('planq:test:state'),
    hideMain: () => ipcRenderer.invoke('planq:test:hide-main'),
    showMain: () => ipcRenderer.invoke('planq:test:show-main'),
    deepLink: (url) => ipcRenderer.invoke('planq:test:deep-link', String(url)),
    quickAdd: () => ipcRenderer.invoke('planq:test:quick-add'),
    quickKey: (k) => ipcRenderer.invoke('planq:test:quick-key', String(k)),
    updateReady: (v) => ipcRenderer.invoke('planq:test:update-ready', String(v)),
    notifyOutcome: (o) => ipcRenderer.invoke('planq:test:notify-outcome', String(o)),
  };
}
// @test-only-end

contextBridge.exposeInMainWorld('planqDesktop', Object.freeze(bridge));
