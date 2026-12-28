// canary-desktop — 데스크탑 앱(Electron) 1단계를 **실제 앱을 띄워** 잰다 (docs/DESKTOP_APP_DESIGN.md §8).
//   개발 실행(desktop/ · PLANQ_DESKTOP_TEST=1 · 출처 dev.planq.kr)을 xvfb 위에 띄우고 puppeteer 를 CDP 로 붙인다.
//   시험 다리(window.planqDesktop.__test)는 개발 실행에서만 있다 — 패키지에는 없다(desktop/scripts/check.js 가 본다).
//
//   A 다중 고정: 팝아웃 2개를 각각 핀 → 둘 다 항상 위 · 홀더 0 · 해제하면 false
//     대조군 A′: 같은 팝아웃 핀을 **보통 크롬**에서 누르면 PiP(requestWindow) 길로 들어간다 — 분기가 앞에 있다는 증거
//   B 도구당 창 1개 · C 자리 기억 · D 외부 링크(OS 브라우저 1건·창·주소 불변)
//   E 알림 1회(메인 창 숨김 + 팝아웃 열린 채 → 정확히 1 · 같은 사건 두 번 → 1 · 보고 있으면 0)
//   F 로그인 복귀(planq://oauth/native-return?code=) → 세션 + refresh client_kind='desktop' · 같은 code 재사용 거절
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
require('./lib/gate-header');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
const jwt = require('/opt/planq/dev-backend/node_modules/jsonwebtoken');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const ORIGIN = 'https://dev.planq.kr';
const API = 'http://localhost:3003';
const DESKTOP = '/opt/planq/desktop';
const PORT = 9333 + Math.floor(Math.random() * 500);
const BIZ = 6;
const CONV = 1159;   // owner(15) · member2(17) 가 참여한 시험 대화방
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, ws = BIZ) {
  const p = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomUUID(), next: '/' }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}

async function waitFor(fn, ms = 15000, step = 300) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > until) return null;
    await sleep(step);
  }
}

// 보이는 버튼만 — Q talk 팝아웃은 같은 핀 버튼이 숨은 목록 머리와 대화 머리 두 곳에 있다
const clickVisible = (page, sel) => page.evaluate((s) => {
  const b = [...document.querySelectorAll(s)].find((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0);
  if (b) b.click();
  return !!b;
}, sel);
const visibleAttr = (page, sel, attr) => page.evaluate((s, a) => {
  const b = [...document.querySelectorAll(s)].find((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0);
  return b ? b.getAttribute(a) : null;
}, sel, attr);

async function run() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ name, fail: ok ? 0 : 1, details: [msg] }); console.log(`${ok ? '✅' : '❌'} ${name} ${msg || ''}`); };
  const electronBin = path.join(DESKTOP, 'node_modules', 'electron', 'dist', 'electron');
  // 알림 허락 상태(N) — 처음 설치처럼 시작한다
  for (const d of ['PlanQ', 'planq-desktop']) { try { require('fs').unlinkSync(path.join(require('os').homedir(), '.config', d, 'notify-state.json')); } catch { /* 없음 */ } }
  const child = spawn('xvfb-run', ['-a', '-s', '-screen 0 1920x1080x24', electronBin, DESKTOP, `--remote-debugging-port=${PORT}`, '--no-sandbox'], {
    env: { ...process.env, PLANQ_DESKTOP_TEST: '1', PLANQ_DESKTOP_ORIGIN: ORIGIN, ELECTRON_ENABLE_LOGGING: '0' },
    stdio: ['ignore', 'ignore', 'pipe'],
    detached: true,   // 끝날 때 xvfb·electron 을 묶음째 정리
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 20000) stderr = stderr.slice(-10000); });
  let browser = null;
  let restoreFocus = null;
  try {
    browser = await waitFor(() => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }), 40000, 1000);
    if (!browser) { push('앱 실행·CDP 연결', false, stderr.slice(-400)); return results; }
    const mainPage = await waitFor(async () => (await browser.pages()).find((p) => p.url().startsWith(ORIGIN)), 20000);
    if (!mainPage) { push('메인 창이 출처를 띄움', false, (await browser.pages()).map((p) => p.url()).join(',')); return results; }
    push('메인 창이 출처를 띄움', true, mainPage.url());
    // 0 첫 화면은 랜딩이 아니다(2026-12-21 Irene «맥 앱이 랜딩으로 열림») — 껍데기 START_PATH=/login, 로그인돼 있으면 웹이 대시보드로 넘긴다
    await sleep(3000);
    const firstPath = new URL(mainPage.url()).pathname;
    // 로그인돼 있으면 «마지막 자리» 로 켜진다(0d) — 경로 목록이 아니라 앱 틀(사이드바)이 섰는가로 잰다. 목록이면 직전 실행이 끝난 화면에 따라 빨강이 된다(2026-12-27)
    const firstOk = await waitFor(() => mainPage.evaluate(() => location.pathname === '/login' || !!document.querySelector('[data-pq-sidebar]')), 12000);
    push('0 첫 화면 = 로그인(또는 로그인 뒤 앱 화면) · 랜딩(/) 아님', !!firstOk && !/^\/(en)?$/.test(firstPath), firstPath);
    const hasBridge = await mainPage.evaluate(() => !!(window.planqDesktop && window.planqDesktop.__test && window.planqDesktop.platform));
    push('preload 다리(planqDesktop) 노출 · Node 없음', hasBridge && !(await mainPage.evaluate(() => typeof require !== 'undefined' || typeof process !== 'undefined')), '');

    // 로그인 — dev-login(owner). 쿠키가 Electron 세션에 심긴다(client_kind = desktop)
    const login = await mainPage.evaluate(async (code) => {
      const r = await fetch('/api/auth/dev-login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Client-Kind': 'desktop' }, body: JSON.stringify({ code }) });
      return r.status;
    }, devCode('owner'));
    // ★ «오늘 시작»(DailyStartModal) 창을 오늘만 닫아 둔다 — 오늘 할 업무가 있는 시각(KST 자정 뒤)에는 창이 떠서
    //   아래 클릭·이동이 그 창의 업무를 눌러 메인 창이 /tasks?task=N 으로 가고 집중 세션까지 시작됐다
    //   (2026-11-30 밤 검사 H 2건 · 12-01 재현 — focus_sessions 에 시험 시각 세션). 끝에 원래 값으로 되돌린다.
    const ownTok = (await (await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode('owner') }) })).json()).data.token;
    // 출퇴근 묻는 창(«퇴근 시각 확인»)도 미룬다 — dev-login 은 b.login() 을 안 거쳐 창이 메뉴 판을 덮었다(2026-12-28 0c 빨강)
    await require('./lib/browser').snoozeAttendancePrompt(ownTok, 6);
    const focusApi = (p, o = {}) => fetch(`${API}/api/focus${p}`, { ...o, headers: { Authorization: `Bearer ${ownTok}`, 'Content-Type': 'application/json' } }).then((r) => r.json()).catch(() => ({}));
    const focusPrev = ((await focusApi('/settings')).data || {}).focus_prompt_last_dismissed_date || null;
    await focusApi('/settings', { method: 'PUT', body: JSON.stringify({ focus_prompt_last_dismissed_date: new Date().toISOString().slice(0, 10) }) });
    restoreFocus = () => focusApi('/settings', { method: 'PUT', body: JSON.stringify({ focus_prompt_last_dismissed_date: focusPrev ? String(focusPrev).slice(0, 10) : null }) });
    await mainPage.goto(`${ORIGIN}/inbox`, { waitUntil: 'domcontentloaded' });
    await sleep(4000);
    push('로그인(dev-login owner)', login === 200, `status ${login} · ${mainPage.url()}`);
    // 0b 앱 안에서 뿌리(/)로 가도(로고·«홈» 링크·모르는 주소) 랜딩이 아니라 앱 화면으로 돌린다 — 대조군 0b′ 는 보통 크롬에서 / = 랜딩
    await mainPage.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    const rootTo = await waitFor(async () => { const p = new URL(mainPage.url()).pathname; return p !== '/' ? p : null; }, 10000, 300);
    push('0b 앱 안 / → 앱 화면(랜딩 아님)', !!rootTo && !/^\/(en)?$/.test(rootTo), rootTo || mainPage.url());
    // 0c 껍데기와 똑같이 /login 에서 켜져도 하위 메뉴 판이 나온다(2026-12-27 Irene «설정·내 계정·통계 판이 없다»)
    //   ① 껍데기 시작 주소 그대로(탭 모드로 들어감) ② 로그인 화면이 받아서 넘기는 길(/login?…) = 앱·브라우저에서 막 로그인한 직후와 같은 단일 페이지(미러).
    //   둘 다 «복원된 대시보드 탭» 이 있어야 재현된다. planq_tabs_spike=0 으로 재면 복원이 꺼져 고치기 전에도 초록이다(거짓 초록 — 2026-12-27).
    //   0d 켤 때 마지막 자리로 돌아온다(#340) — /login 으로 시작하면서 같이 깨졌던 것
    const panelLabels = async (startUrl) => {
      await mainPage.goto(`${ORIGIN}/dashboard`, { waitUntil: 'domcontentloaded' });
      await waitFor(() => mainPage.$('a[href^="/business/settings"]'), 15000);
      await sleep(1500);
      await mainPage.goto(`${ORIGIN}${startUrl}`, { waitUntil: 'domcontentloaded' });
      await waitFor(() => mainPage.$('a[href^="/business/settings"]'), 15000);
      await sleep(1500);
      const out = {};
      for (const [k, href] of [['settings', '/business/settings'], ['account', '/profile'], ['stats', '/stats/overview']]) {
        await mainPage.evaluate((h) => { const l = [...document.querySelectorAll('[data-pq-sidebar] a[href]')].find((x) => x.getAttribute('href').startsWith(h)); if (l) l.click(); }, href);
        // «있다» 가 아니라 «보인다» — 판 한가운데 점의 주인이 그 판인가
        out[k] = await waitFor(() => mainPage.evaluate((h) => location.pathname.startsWith(h) && [...document.querySelectorAll('aside[aria-label]')].some((el) => {
          const r = el.getBoundingClientRect(); if (r.width < 150 || r.height < 200) return false;
          const t = document.elementFromPoint(r.left + r.width / 2, r.top + 90); return !!t && el.contains(t);
        }), href), 6000) || false;
      }
      return out;
    };
    for (const [name, startUrl] of [['0c 앱이 /login 에서 켜짐 → 설정·내 계정·통계 하위 메뉴 판 보임', '/login'], ['0c′ 막 로그인한 직후(단일 페이지 모드)에도 보임', '/login?src=canary']]) {
      const r = await panelLabels(startUrl);
      push(name, r.settings && r.account && r.stats, JSON.stringify(r));
    }
    //   고정 시간으로 기다리지 않는다 — 첫 응답이 3~6초 걸리는 때가 있어, 자리가 저장되기 전에 껐다 켜면 그 앞 자리로 켜진다(2026-12-27 헛빨강).
    const savedPath = () => mainPage.evaluate(() => { const v = JSON.parse(localStorage.getItem(`planq_tabs_v1_restore::${localStorage.getItem('planq_tabs_v1_lastscope')}`) || '{}'); const a = (v.tabs || []).find((x) => x.id === v.activeId); return a ? a.path : ''; });
    const visit = async (p) => { await mainPage.goto(`${ORIGIN}${p}`, { waitUntil: 'domcontentloaded' }); return waitFor(async () => (await savedPath()).split('?')[0] === p, 20000); };
    // 껍데기와 같은 주소로 켜고, 앱 틀(탭 막대)이 선 뒤의 주소를 돌려준다
    const relaunch = async () => {
      await mainPage.goto(`${ORIGIN}/login`, { waitUntil: 'domcontentloaded' });
      const up = await waitFor(() => mainPage.evaluate(() => !!document.querySelector('[data-testid="tabstrip"]')), 25000);
      await sleep(1000);
      return up ? new URL(mainPage.url()).pathname : '앱 틀이 안 섬';
    };
    const saved0d = await visit('/tasks');
    const back = await relaunch();
    push('0d 다시 켜면 마지막 자리(/tasks)로', !!saved0d && back === '/tasks', `저장 ${!!saved0d} → ${back}`);
    await mainPage.goto(`${ORIGIN}/login?add=1`, { waitUntil: 'domcontentloaded' });
    await sleep(4000);
    push('0d′ 대조군 — 계정 추가(/login?add=1)는 로그인 화면 그대로', new URL(mainPage.url()).pathname === '/login', mainPage.url());
    await mainPage.goto(`${ORIGIN}/inbox`, { waitUntil: 'domcontentloaded' });
    await sleep(2500);
    const state = () => mainPage.evaluate(() => window.planqDesktop.__test.state());

    // ── A 다중 고정 ──
    const openPop = (url, name) => mainPage.evaluate((u, n) => { window.open(u, n, 'width=520,height=780,left=200,top=120'); }, url, name);
    await openPop(`/talk-popout?conv=${CONV}`, 'pq-qtalk');
    await openPop('/task-popout', 'pq-qtask');
    const pops = await waitFor(async () => {
      const ps = (await browser.pages()).filter((p) => /-popout/.test(p.url()));
      return ps.length >= 2 ? ps : null;
    }, 20000);
    if (!pops) { push('A 팝아웃 2개 열림', false, ''); return results; }
    for (const p of pops) {
      await waitFor(() => clickVisible(p, '[data-testid="popout-pin-toggle"]'), 20000, 500);
    }
    await sleep(1200);
    let st = await state();
    const popWins = st.windows.filter((w) => /-popout/.test(w.url));
    const holders = (await Promise.all(pops.map((p) => p.evaluate(() => document.querySelectorAll('[data-testid="pin-holder"]').length + (window.documentPictureInPicture && window.documentPictureInPicture.window ? 1 : 0))))).reduce((a, b) => a + b, 0);
    push('A 팝아웃 2개 동시 «항상 위» · 홀더·PiP 0', popWins.length === 2 && popWins.every((w) => w.alwaysOnTop) && holders === 0,
      JSON.stringify({ wins: popWins.map((w) => [w.url.replace(ORIGIN, ''), w.alwaysOnTop]), holders }));
    const pressed = await Promise.all(pops.map((p) => visibleAttr(p, '[data-testid="pip-unpin"]', 'aria-pressed')));
    push('A 핀 버튼이 고정 상태를 보임', pressed.every((v) => v === 'true'), JSON.stringify(pressed));
    await clickVisible(pops[0], '[data-testid="pip-unpin"]');
    await sleep(800);
    st = await state();
    const after = st.windows.filter((w) => /-popout/.test(w.url)).map((w) => w.alwaysOnTop).sort();
    push('A 하나 해제 → 그 창만 false', JSON.stringify(after) === '[false,true]', JSON.stringify(after));

    // ── B 도구당 창 1개 ──
    const before = (await state()).windows.length;
    // 같은 이름으로 다시 열면 그 창이 새로 읽힌다 — 다 읽힌 뒤에 C 로 간다(응답이 3.5초면 고정 2초로는 C 의 명령이 중간에 끊겼다 2026-12-27)
    const reread = pops.find((p) => p.url().includes('/talk-popout')).waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
    await openPop(`/talk-popout?conv=${CONV}`, 'pq-qtalk');
    await reread;
    await sleep(1000);
    const afterB = (await state()).windows.length;
    push('B 같은 도구 다시 열기 → 창 수 그대로', afterB === before, `${before} → ${afterB}`);

    // ── C 자리 기억 ──
    const talkPop = pops.find((p) => p.url().includes('/talk-popout'));
    await talkPop.evaluate(() => { window.moveTo(140, 160); });
    await sleep(800);
    const moved = (await state()).windows.find((w) => w.url.includes('/talk-popout'));
    await talkPop.evaluate(() => window.close());
    await sleep(1000);
    await openPop(`/talk-popout?conv=${CONV}`, 'pq-qtalk');
    const reopened = await waitFor(async () => (await state()).windows.find((w) => w.url.includes('/talk-popout')), 20000);
    const near = moved && reopened && Math.abs(moved.bounds.x - reopened.bounds.x) <= 8 && Math.abs(moved.bounds.y - reopened.bounds.y) <= 8;
    push('C 닫았다 다시 열면 같은 자리(±8)', !!near, JSON.stringify({ moved: moved && moved.bounds, reopened: reopened && reopened.bounds }));

    // ── D 외부 링크 ──
    const winsD = (await state()).windows.length;
    const urlD = mainPage.url();
    await mainPage.evaluate(() => { const a = document.createElement('a'); a.href = 'https://example.com/x'; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); });
    await sleep(800);
    await mainPage.evaluate(() => { window.location.href = 'https://example.com/y'; }).catch(() => null);
    await sleep(1500);
    st = await state();
    const ext = st.openExternal.filter((u) => u.startsWith('https://example.com'));
    push('D 바깥 주소 → OS 브라우저(2건) · 창 수·메인 주소 그대로', ext.length === 2 && st.windows.length === winsD && mainPage.url() === urlD,
      JSON.stringify({ ext, wins: [winsD, st.windows.length], url: mainPage.url().replace(ORIGIN, '') }));

    // ── D2 전화·메일 링크 → OS 기본 앱 · 그 밖 스킴은 막힘(대조군) — 명함 «전화»·«메일» (2026-11-14) ──
    const urlD2 = mainPage.url();
    await mainPage.evaluate(() => {
      for (const h of ['mailto:a@example.com', 'tel:0101234', 'file:///etc/hosts']) { const a = document.createElement('a'); a.href = h; document.body.appendChild(a); a.click(); a.remove(); }
    });
    await sleep(1500);
    st = await state();
    const contact = st.openExternal.filter((u) => /^(mailto|tel):/.test(u));
    const leaked = st.openExternal.filter((u) => u.startsWith('file:'));
    push('D2 mailto·tel → OS 앱(2건) · file: 은 막힘 · 메인 주소 그대로', contact.length === 2 && leaked.length === 0 && mainPage.url() === urlD2,
      JSON.stringify({ contact, leaked, url: mainPage.url().replace(ORIGIN, '') }));

    // ── E 알림 1회 ──
    await mainPage.evaluate(() => window.planqDesktop.__test.hideMain());
    await sleep(800);
    const m2 = await (await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode('member2') }) })).json();
    const say = async (text) => fetch(`${API}/api/conversations/${BIZ}/${CONV}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${m2.data.token}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) },
      body: JSON.stringify({ content: text }),
    }).then((r) => r.status);
    const n0 = (await state()).notify.length;
    const t1 = `[확인용] 데스크탑 알림 ${Date.now()}`;
    const s1 = await say(t1);
    await waitFor(async () => (await state()).notify.length > n0, 8000);
    await sleep(2500);
    st = await state();
    const got = st.notify.slice(n0).filter((n) => (n.body || '').includes(t1.slice(0, 20)) || (n.title || '').length);
    push('E 창 숨김 + 팝아웃 열린 채 → OS 알림 정확히 1', s1 === 201 || s1 === 200 ? got.length === 1 : false, JSON.stringify({ send: s1, got: got.map((n) => [n.title, n.body]) }));
    push('E 알림 링크가 앱 안 상대경로', got[0] ? /^\/(talk|chat)/.test(got[0].link || '') : false, got[0] ? got[0].link : '');
    // 같은 사건 두 번 — main LRU(같은 id 60초) 대조: 렌더러가 같은 id 를 다시 보내면 무시
    const dupOk = await mainPage.evaluate(async () => {
      const a = await window.planqDesktop.notify({ id: 'dup-check', title: 't', body: 'b' });
      const b = await window.planqDesktop.notify({ id: 'dup-check', title: 't', body: 'b' });
      return [a, b];
    });
    push('E 같은 id 두 번 → 한 번만', dupOk[0] === true && dupOk[1] === false, JSON.stringify(dupOk));
    // 보고 있으면 0 + 카드
    await mainPage.evaluate(() => window.planqDesktop.__test.showMain());
    await mainPage.bringToFront();
    await sleep(1200);
    const looking = await mainPage.evaluate(() => document.visibilityState === 'visible' && document.hasFocus());
    const n1 = (await state()).notify.length;
    const t2 = `[확인용] 보고 있을 때 ${Date.now()}`;
    await say(t2);
    await sleep(3500);
    const n2 = (await state()).notify.length;
    const card = await mainPage.evaluate((t) => document.body.innerText.includes(t.slice(0, 12)), t2);
    push('E 창을 보고 있으면 OS 알림 0 + 앱 안 카드', looking ? (n2 === n1 && card) : false, JSON.stringify({ looking, os: n2 - n1, card }));
    // 팝아웃은 notify 를 못 쏜다(메인 창 단일 발신)
    const popNotify = await pops.find((p) => !p.isClosed()).evaluate(() => window.planqDesktop.notify({ id: `pop-${Date.now()}`, title: 'x' })).catch(() => 'err');
    push('E 팝아웃 창의 notify 는 거절', popNotify === false, String(popNotify));

    // ── G 회의 소리 녹음(2단계 B) — 판정 길이 실제 앱에 걸려 있는가 ──
    //   리눅스(xvfb)는 시스템 소리가 없다 → 메인 창의 정상 요청도 «unsupported_os» 로 거절되고, 다리는 systemAudio=false 를 알린다.
    //   허락 길(윈도우)·조건별 판정은 desktop/test/capture.test.js 가 node 로 양성 대조군과 함께 잰다.
    const capMain = await mainPage.evaluate(() => window.planqDesktop.capabilities || null);
    const gdmCall = (p) => p.evaluate(() => navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(() => 'granted', (e) => e.name)).catch(() => 'err');
    const lastDm = async () => { const d = (await state()).displayMedia || []; return d[d.length - 1] || null; };
    await mainPage.bringToFront();
    // 음성 대조 ① 제스처 없는 스크립트 호출(XSS 모양) — 윈도우였다면 no_gesture 로 거절돼야 한다.
    //   ★ puppeteer evaluate 는 CDP userGesture=true 라 그 자체가 «사용자 동작» 이다 → 일시 활성(약 5초)이 지난 뒤 타이머로 부른다
    await mainPage.evaluate(() => { window.__pqG0 = 'pending'; setTimeout(() => { navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(() => { window.__pqG0 = 'granted'; }, (e) => { window.__pqG0 = e.name; }); }, 6500); });
    await sleep(8000);
    const g0 = await mainPage.evaluate(() => window.__pqG0);
    const d0 = await lastDm();
    // 음성 대조 ② 팝아웃 창에서 실제 클릭 뒤 호출 — 메인 창이 아니므로 not_main_frame
    const popG = pops.find((p) => !p.isClosed());
    await popG.bringToFront(); await popG.click('body').catch(() => null);
    const g1 = await gdmCall(popG);
    const d1 = await lastDm();
    // 양성 ③ 메인 창 실제 클릭 뒤 — 윈도우였다면 통과(ok) · 리눅스는 unsupported_os 로 거절
    await mainPage.bringToFront(); await mainPage.click('body').catch(() => null);
    const gdm = await gdmCall(mainPage);
    const dm = await lastDm();
    push('G 회의 소리 — 리눅스는 거절 · 윈도우 판정: 메인 클릭 ok / 제스처 없음 no_gesture / 팝아웃 not_main_frame',
      [g0, g1, gdm].every((x) => x !== 'granted') && !!d0 && !!d1 && !!dm
        && dm.verdict === 'unsupported_os' && dm.asWindows === 'ok' && dm.isMainTopFrame && dm.userGesture
        && d0.asWindows === 'no_gesture' && d1.asWindows === 'not_main_frame',
      JSON.stringify({ g: [g0, g1, gdm], d0, d1, dm }));
    const capPop = await pops.find((p) => !p.isClosed()).evaluate(() => window.planqDesktop.capabilities || null).catch(() => 'err');
    push('G 능력 표시 — 리눅스 메인·팝아웃 모두 systemAudio false · Store 아님', !!capMain && capMain.systemAudio === false && capMain.autoLaunchViaOs === false
      && !!capPop && capPop.systemAudio === false, JSON.stringify({ capMain, capPop }));

    // ── H 브라우저 «데스크탑 앱에서 열기»(planq://open · 2026-11-25) — 판정 desktop/src/openLink.js · 웹 DesktopBridge ──
    {
      const [[ow]] = await sequelize.query("SELECT id FROM users WHERE email='owner@test.planq.kr'");
      const capH = await mainPage.evaluate(() => (window.planqDesktop.capabilities || {}).openLinks === true);
      const markRow = await waitFor(async () => {
        const [[r]] = await sequelize.query("SELECT id FROM refresh_tokens WHERE user_id=? AND client_kind='desktop' AND open_links=1 AND revoked_at IS NULL AND expires_at > NOW() ORDER BY id DESC LIMIT 1", { replacements: [ow.id] });
        return r || null;
      }, 15000, 1000);
      push('H 껍데기 openLinks 능력 + 세션 표시(open_links=1)', capH && !!markRow, JSON.stringify({ capH, row: markRow && markRow.id }));
      await mainPage.evaluate(() => { window.__pqNoReload = 1; });
      const openH = (url, u) => mainPage.evaluate((x) => window.planqDesktop.__test.deepLink(x), `planq://open?url=${encodeURIComponent(url)}${u ? `&u=${u}` : ''}`);
      await openH(`${ORIGIN}/docs?h=1`, ow.id);
      const moved = await waitFor(async () => (new URL(mainPage.url()).pathname === '/docs' ? mainPage.url() : null), 10000, 300);
      const kept = await mainPage.evaluate(() => window.__pqNoReload === 1).catch(() => false);
      push('H 같은 계정 링크 → 앱 안에서 그 화면으로(문서 다시 읽지 않음)', !!moved && kept, `${(moved || mainPage.url()).replace(ORIGIN, '')} · noReload ${kept}`);
      const before = mainPage.url();
      await openH('https://evil.example/docs?h=2', ow.id);
      await openH(`${ORIGIN}/public/doc/x`, ow.id);
      await openH(`${ORIGIN === 'https://planq.kr' ? 'https://dev.planq.kr' : 'https://planq.kr'}/inbox`, ow.id);
      await sleep(2000);
      push('H 다른 출처·공개 미리보기·다른 서버 링크는 버림', mainPage.url() === before, mainPage.url().replace(ORIGIN, ''));
      await openH(`${ORIGIN}/inbox?h=3`, ow.id + 99999);
      const band = await waitFor(() => mainPage.evaluate(() => !!document.querySelector('[data-testid="desktop-handoff-other"]')), 8000, 300);
      push('H 다른 계정 링크 → 이동 안 함 + 까닭 띠', !!band && mainPage.url() === before, mainPage.url().replace(ORIGIN, ''));
    }

    // ── F 로그인 복귀(planq://) ──
    const [[mem2]] = await sequelize.query("SELECT id FROM users WHERE email='member2@test.planq.kr'");
    const jti = `${mem2.id}-${Date.now()}-desk`;
    const code = jwt.sign({ uid: mem2.id, purpose: 'native_oauth', jti }, process.env.JWT_SECRET, { expiresIn: '10m' });
    const sinceF = new Date(Date.now() - 1000);
    await mainPage.evaluate((u) => window.planqDesktop.__test.deepLink(u), `planq://oauth/native-return?code=${encodeURIComponent(code)}`);
    await sleep(6000);
    const [[rowF]] = await sequelize.query('SELECT client_kind, TIMESTAMPDIFF(DAY, NOW(), expires_at) d FROM refresh_tokens WHERE user_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 1', { replacements: [mem2.id, sinceF] });
    push('F planq:// 복귀 → 세션 client_kind=desktop · 365일', !!rowF && rowF.client_kind === 'desktop' && rowF.d >= 364, JSON.stringify(rowF || null));
    const reuse = await fetch(`${API}/api/auth/google/native-exchange`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, client_kind: 'desktop' }) }).then((r) => r.status);
    push('F 같은 code 재사용 거절', reuse >= 400, `status ${reuse}`);
    // 다른 경로의 planq:// 는 버린다
    // 로그인 복귀의 화면 이동이 끝난 뒤에 «그대로인가» 를 잰다 — 앱 틀이 서고 주소가 3초 동안 안 바뀔 때까지
    const settled = await waitFor(async () => { const u = mainPage.url(); if (!(await mainPage.evaluate(() => !!document.querySelector('[data-testid="tabstrip"], [data-pq-sidebar]')))) return null; await sleep(3000); return mainPage.url() === u ? u : null; }, 30000);
    const urlBefore = mainPage.url();
    await mainPage.evaluate((u) => window.planqDesktop.__test.deepLink(u), 'planq://evil/path?x=1');
    await sleep(1500);
    push('F planq:// 다른 경로는 무시', !!settled && mainPage.url() === urlBefore, `${urlBefore.replace(ORIGIN, '')} → ${mainPage.url().replace(ORIGIN, '')}`);

    // ── N OS 알림 허락(2026-12-21 · docs/DESKTOP_NOTIFY_PERMISSION_DESIGN.md · Fable DESIGN-CHANGE) ──
    //   리눅스엔 OS 알림 결과가 없다 → 시험 다리로 show·failed 를 흉내 낸다(main 의 판정·상태·웹 띠는 진짜).
    {
      const ns = async () => (await state()).notifyStatus;
      await mainPage.bringToFront();
      await mainPage.evaluate(() => window.planqDesktop.__test.notifyOutcome('show'));
      // N1 첫 로그인 스스로 묻기 — 앱 화면에서 한 번 · 확인 알림 show → 켜짐
      const n1 = await waitFor(async () => { const v = await ns(); return v && v.asked && v.state === 'on' ? v : null; }, 15000, 500);
      const posted1 = (await state()).posted.length;
      push('N1 첫 로그인 뒤 스스로 묻기 → 확인 알림 → 켜짐', !!n1 && posted1 >= 1, JSON.stringify({ n1: await ns(), posted1 }));
      const askedAt = (await ns()).askedAt;
      // N2 켜짐에서 실패 1번은 아직 켜짐 · 2번이면 꺼짐(일시 오류에 띠 안 띄움 · Fable 5)
      await mainPage.evaluate(() => window.planqDesktop.__test.notifyOutcome('failed'));
      await mainPage.evaluate(() => window.planqDesktop.notify({ id: `nfail1-${Date.now()}`, title: '[확인용] 실패 1' }));
      await sleep(1500);
      const afterOne = (await ns()).state;
      await mainPage.evaluate(() => window.planqDesktop.notify({ id: `nfail2-${Date.now()}`, title: '[확인용] 실패 2' }));
      await sleep(1500);
      const afterTwo = (await ns()).state;
      push('N2 실패 1번 = 켜짐 유지 · 2번 = 꺼짐', afterOne === 'on' && afterTwo === 'off', `${afterOne} → ${afterTwo}`);
      // N3 show 뒤 2초 안 failed = 꺼짐(윈도우 모양 · Fable 3 양성 대조) — 시험 알림 결과도 off
      await mainPage.evaluate(() => window.planqDesktop.__test.notifyOutcome('show-then-failed'));
      await sleep(3200);
      const t3 = await mainPage.evaluate(() => window.planqDesktop.sendTestNotify({ title: '[확인용] 시험', body: 'x' }));
      push('N3 show 뒤 failed → 결과 off(«보냄» 으로 안 읽음)', !!t3 && t3.result === 'off', JSON.stringify(t3));
      // N4 팝아웃은 묻기·시험 알림 못 함(메인 창만)
      const popR = await pops.find((p) => !p.isClosed()).evaluate(() => Promise.all([window.planqDesktop.requestNotifyPermission(), window.planqDesktop.sendTestNotify({ title: 'x' })])).catch(() => 'err');
      push('N4 팝아웃 창의 묻기·시험 알림 거절', Array.isArray(popR) && popR[0] === false && popR[1] && popR[1].result === 'not_main', JSON.stringify(popR));
      // N5 꺼짐 띠 — 묻고 60초 뒤부터 보임(그 전엔 안 보임 = 음성 대조)
      const bandEarly = Date.now() - askedAt < 58000 ? await mainPage.evaluate(() => !!document.querySelector('[data-testid="desktop-notify-off"]')) : null;
      await sleep(Math.max(0, askedAt + 62000 - Date.now()));
      const band = await waitFor(() => mainPage.evaluate(() => !!document.querySelector('[data-testid="desktop-notify-off"]')), 8000, 400);
      push('N5 꺼짐 띠 — 60초 전 없음 · 뒤 보임', bandEarly !== true && !!band, JSON.stringify({ bandEarly, band }));
      // N6 켠 뒤 창이 앞으로 오면 확인 알림 → 켜짐 → 띠 사라짐
      await mainPage.evaluate(() => window.planqDesktop.__test.notifyOutcome('show'));
      await mainPage.evaluate(() => window.planqDesktop.__test.hideMain());
      await sleep(800);
      await mainPage.evaluate(() => window.planqDesktop.__test.showMain());
      const gone = await waitFor(async () => ((await ns()).state === 'on' && !(await mainPage.evaluate(() => !!document.querySelector('[data-testid="desktop-notify-off"]')))) || null, 50000, 500);   // 자동 확인은 45초에 한 번
      push('N6 창 복귀 확인 알림 → 켜짐 · 띠 사라짐', !!gone, JSON.stringify(await ns()));
      // N7 설정 › 알림 — 이 컴퓨터 알림 줄 + 시험 알림 결과
      await mainPage.goto(`${ORIGIN}/business/settings/notifications`, { waitUntil: 'domcontentloaded' });
      const row = await waitFor(() => mainPage.evaluate(() => { const e = document.querySelector('[data-testid="desktop-notify-state"]'); return e ? e.getAttribute('data-state') : null; }), 15000, 500);
      await sleep(3200);
      await clickVisible(mainPage, '[data-testid="desktop-notify-test"]');
      const res = await waitFor(() => mainPage.evaluate(() => { const e = document.querySelector('[data-testid="desktop-notify-test-result"]'); return e ? e.getAttribute('data-result') : null; }), 12000, 400);
      push('N7 설정 줄 상태 + [시험 알림 보내기] → 보냄', row === 'on' && res === 'sent', JSON.stringify({ row, res }));
    }

    // ── U 받아 둔 새 버전 안내(2026-12-27 — 맥 1.2.0 이 업데이트를 받아 놓고 6일 동안 옛 버전) ──
    {
      const bandU = () => mainPage.evaluate(() => { const e = document.querySelector('[data-testid="desktop-update"]'); return e ? { v: e.getAttribute('data-version'), shown: e.getBoundingClientRect().height > 0 } : null; });
      // 띠는 창(aria-modal)이 열려 있으면 비키는 것이 규칙이다 — 시험 계정에 «퇴근 시각 확인» 안내가 떠 있으면 먼저 닫는다
      for (let i = 0; i < 3 && await mainPage.$('[aria-modal="true"]'); i += 1) { await mainPage.bringToFront(); await mainPage.keyboard.press('Escape'); await sleep(700); }
      const before = await bandU();
      const popU = await pops.find((p) => !p.isClosed()).evaluate(() => window.planqDesktop.installUpdate()).catch(() => 'err');
      await mainPage.evaluate(() => window.planqDesktop.__test.updateReady('9.9.9'));
      const u1 = await waitFor(async () => { const b = await bandU(); return b && b.shown ? b : null; }, 8000, 300);
      push('U1 새 버전 받음 → 띠(받기 전엔 없음)', before === null && !!u1 && u1.v === '9.9.9', JSON.stringify({ before, u1 }));
      const n0 = (await state()).installUpdate;
      await clickVisible(mainPage, '[data-testid="desktop-update-restart"]');
      const n1u = await waitFor(async () => (await state()).installUpdate || null, 5000, 300);
      push('U2 [다시 시작] → 설치 1번 · 팝아웃은 거절', n0 === 0 && n1u === 1 && popU === false, JSON.stringify({ n0, n1u, popU }));
    }

    // ── R 같은 앱을 다른 계정으로 켜면 앞 계정의 마지막 주소로 안 간다(2026-12-27 · 워크스페이스 없는 플랫폼 관리자는 범위가 안 정해져 남았다) ──
    //   맨 끝에 둔다 — 여기서 앱의 로그인이 관리자로 바뀐다. 앞 계정은 0d 와 같은 길로 «같은 계정이면 돌아온다» 를 먼저 확인한다(대조군).
    {
      const savedR = await visit('/calendar');
      const same = await relaunch();
      const owner = await mainPage.evaluate(() => localStorage.getItem('planq_tabs_v1_lastscope'));
      const st2 = await mainPage.evaluate(async (code) => (await fetch('/api/auth/dev-login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Client-Kind': 'desktop' }, body: JSON.stringify({ code }) })).status, devCode('admin', null));
      const other = await relaunch();
      const kept = await mainPage.evaluate(() => localStorage.getItem('planq_tabs_v1_lastscope'));
      push('R 다른 계정(워크스페이스 없는 관리자)으로 켜면 앞 계정 마지막 주소 아님 · 같은 계정은 그 자리', !!savedR && same === '/calendar' && st2 === 200 && other === '/inbox', JSON.stringify({ same, st2, other, owner, kept }));
    }
  } catch (e) {
    push('desktop 카나리 실행', false, `${e && e.message} · ${stderr.slice(-300)}`);
  } finally {
    try { if (restoreFocus) await restoreFocus(); } catch { /* */ }
    try { if (browser) await browser.disconnect(); } catch { /* */ }
    try { child.kill('SIGTERM'); } catch { /* */ }
    await sleep(500);
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* */ }
  }
  return results;
}

/** 대조군 A′ — 보통 크롬(앱 아님)에서 핀을 누르면 PiP 경로(requestWindow)로 간다. 분기가 «데스크탑일 때만» 갈린다는 증거 */
async function runControl() {
  const results = [];
  const push = (name, ok, msg) => { results.push({ name, fail: ok ? 0 : 1, details: [msg] }); console.log(`${ok ? '✅' : '❌'} ${name} ${msg || ''}`); };
  const { launch } = require('./lib/browser');
  const { browser, page } = await launch();
  try {
    await page.evaluateOnNewDocument(() => {
      window.__pipCalls = 0;
      // documentPictureInPicture 를 흉내 — requestWindow 가 불리는지만 센다
      // ★ 크롬의 진짜 documentPictureInPicture 는 읽기 전용 접근자라 그냥 대입하면 조용히 무시된다 — defineProperty 로 덮는다
      Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: { window: null, requestWindow: async () => { window.__pipCalls += 1; throw new Error('blocked-in-test'); }, addEventListener() {}, removeEventListener() {} } });
      // 창 관리 권한 묻기는 헤드리스에서 답이 안 와 영영 기다린다 — 바로 답한다(분기와 무관)
      window.getScreenDetails = async () => ({ screens: [] });
      // 헤드리스 크롬은 «마우스 없음(hover:none)» 으로 잡혀 핀 버튼을 안 그린다 — 입력 방식만 데스크탑 마우스로(분기와 무관)
      const mm = window.matchMedia.bind(window);
      window.matchMedia = (q) => (q === '(hover: none), (pointer: coarse)' ? { matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false } : mm(q));
    });
    await page.goto(`${ORIGIN}/login`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(async (code) => { await fetch('/api/auth/dev-login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }); }, devCode('owner'));
    // 0b′ 대조군 — 보통 크롬은 로그인돼 있어도 / 가 랜딩 그대로(돌리기가 «앱일 때만» 갈린다는 증거)
    await page.goto(`${ORIGIN}/`, { waitUntil: 'domcontentloaded' });
    await sleep(4000);
    const webRoot = new URL(page.url()).pathname;
    push('0b′ 대조군 — 보통 크롬 / 는 랜딩 그대로', webRoot === '/', webRoot);
    await page.goto(`${ORIGIN}/task-popout`, { waitUntil: 'domcontentloaded' });
    const shown = await waitFor(() => clickVisible(page, '[data-testid="popout-pin-toggle"]'), 20000, 500);
    if (!shown) {
      // 이 크롬이 핀 자체를 안 그리면(입력 방식 판정) 대조군을 잴 수 없다 — 통과로 세지 않고 실패로 남긴다
      push('A′ 대조군 — 보통 크롬에 핀 버튼', false, await page.evaluate(() => JSON.stringify({ hoverNone: matchMedia('(hover: none)').matches, coarse: matchMedia('(pointer: coarse)').matches, pip: !!window.documentPictureInPicture })));
      return results;
    }
    await sleep(2500);
    const calls = await page.evaluate(() => window.__pipCalls);
    push('A′ 대조군 — 보통 크롬은 PiP(requestWindow) 길', calls >= 1, `requestWindow ${calls}회`);
  } catch (e) {
    push('A′ 대조군 실행', false, e && e.message);
  } finally { await browser.close(); }
  return results;
}

module.exports = { run: async () => [...(await run()), ...(await runControl())], name: 'desktop' };

if (require.main === module) {
  module.exports.run().then((r) => {
    const fail = r.filter((x) => x.fail).length;
    console.log(fail ? `FAIL ${fail}` : 'PASS');
    process.exit(fail ? 1 : 0);
  });
}
