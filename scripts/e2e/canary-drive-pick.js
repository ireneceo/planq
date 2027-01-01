#!/usr/bin/env node
// 카나리 — 첨부 «Drive 에서 찾아보기» 가 기기마다 열리는 방식 (2026-12-23 · Irene «모바일에서 … Google 계정에 액세스 할 수 없습니다»)
//   폰·태블릿·사파리·파이어폭스·앱·홈 화면 앱 = 구글 창을 통째로(제3자 쿠키와 무관) · 컴퓨터 크롬 = 화면 안 창 + «새 창에서 고르기»
//   ① 방식 판정 9가지 ② 새 창이 구글 로그인 화면(오류 화면 아님)에 닿음 ③ 취소·숫자 입력·완료가 원래 화면에 반영 ④ 카톡 안 안내
//   구글 로그인 뒤의 고르기는 여기서 못 잰다(실계정) — 서버 쪽은 dev-backend/scripts/check-drive-pick.js.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const path = require('path');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr'; const BIZ = 6; const SHOTS = process.env.SHOT_DIR || null;
const b64u = (x) => Buffer.from(x).toString('base64url');
function devCode(next, as = 'owner') {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const results = [];
const ok = (name, cond, extra = '') => { results.push({ name, fail: cond ? 0 : 1, details: [String(extra).slice(0, 300)] }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== '' ? ` — ${extra}` : ''}`); };
const tid = (x) => `[data-testid="${x}"]`;
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const TAB = { width: 820, height: 1180, isMobile: true, hasTouch: true };
const DESK = { width: 1366, height: 900 };
const SAF = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5';
const ENVS = [
  { k: '아이폰 사파리', want: 'window', vp: PHONE, plat: 'iPhone', ua: `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${SAF} Mobile/15E148 Safari/604.1`, full: true },
  { k: '아이폰 크롬', want: 'window', vp: PHONE, plat: 'iPhone', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1' },
  { k: '아이패드(맥으로 보임)', want: 'window', vp: TAB, plat: 'MacIntel', touch: 5, ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAF} Safari/605.1.15` },
  { k: '안드로이드 크롬', want: 'window', vp: PHONE, plat: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' },
  { k: '안드로이드 태블릿', want: 'window', vp: TAB, plat: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  { k: '맥 사파리', want: 'window', vp: DESK, plat: 'MacIntel', touch: 0, ua: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAF} Safari/605.1.15` },
  { k: '파이어폭스', want: 'window', vp: DESK, plat: 'Win32', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0' },
  { k: '홈 화면 앱(컴퓨터)', want: 'window', vp: DESK, plat: 'Win32', pwa: true, ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  { k: '컴퓨터 크롬(대조군)', want: 'embedded', vp: DESK, plat: 'Win32', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  // 일반 팀원 — 회사 Drive 토큰을 안 받는다(D159). 화면 안 창 대신 새 창 = 자기 구글 계정.
  { k: '팀원 컴퓨터 크롬', want: 'window', as: 'member', team: true, vp: DESK, plat: 'Win32', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  { k: '팀원 폰', want: 'window', as: 'member', team: true, vp: PHONE, plat: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' },
  { k: '팀원 태블릿 · 프로젝트 파일', want: 'window', as: 'member', team: true, project: true, vp: TAB, plat: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 15; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  { k: '컴퓨터 크롬 — 새 창·이름', want: 'embedded', names: true, vp: DESK, plat: 'Win32', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' },
  { k: '안드로이드 PlanQ 앱', want: 'window', app: 'android', vp: PHONE, plat: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36' },
  { k: '같은 UA 의 남의 앱 안(대조군)', want: 'window', kakao: true, vp: PHONE, plat: 'Linux armv8l', ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36' },
  { k: '아이폰 PlanQ 앱', want: 'window', app: 'ios', vp: PHONE, plat: 'iPhone', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' },
  { k: '카카오톡 안', want: 'window', vp: PHONE, plat: 'iPhone', kakao: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 11.0.0' },
];

// 앱 흉내 — 네이티브 다리만 있는 껍데기. 로그인 창(PlanqAuthSession·Browser)은 부른 주소를 적고, 답은 시험이 정한다.
function appStub(kind) {
  window.__native = []; window.__auth = null;
  const method = (n) => ({ name: n, rtype: 'promise' });
  const cb = { name: 'addListener' };
  const headers = [{ name: 'App', methods: [cb, method('removeAllListeners'), method('getInfo'), method('getLaunchUrl')] }, { name: 'Browser', methods: [cb, method('open'), method('close')] }];
  if (kind === 'ios') headers.push({ name: 'PlanqAuthSession', methods: [method('start')] });
  window.Capacitor = { PluginHeaders: headers,
    nativePromise: (pl, me, op) => { window.__native.push({ p: pl, m: me, o: op || null }); return pl === 'PlanqAuthSession' ? new Promise((r) => { window.__auth = r; }) : Promise.resolve({}); },
    nativeCallback: () => String(Math.random()) };
  const post = { postMessage() {} };
  if (kind === 'ios') window.webkit = { messageHandlers: { bridge: post } }; else window.androidBridge = post;
}
async function openDrive(env, cid) {
  const { browser, page } = await b.launch(); env.onPage?.(browser, page);   // 여는 도중 멈춰도 화면을 남기고 닫는다
  if (env.app) await page.evaluateOnNewDocument(appStub, env.app);
  await page.setUserAgent(env.ua); await page.setViewport(env.vp);
  await page.evaluateOnNewDocument((e) => {
    Object.defineProperty(navigator, 'platform', { get: () => e.plat });
    if (e.touch != null) Object.defineProperty(navigator, 'maxTouchPoints', { get: () => e.touch });
    if (e.pwa) { const o = window.matchMedia.bind(window); window.matchMedia = (q) => (/standalone/.test(q) ? { ...o('all'), matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : o(q)); }
  }, env);
  await page.goto(`${BASE}/dev-login#code=${devCode(env.path || `/talk?conv=${cid}`, env.as)}`, { waitUntil: 'domcontentloaded' });
  if (env.path) {   // 프로젝트 파일 — «Google Drive 에서 가져오기» 창
    await page.waitForSelector(tid('docs-drive-import'), { timeout: 40000 }); await b.sleep(1000);
    await page.click(tid('docs-drive-import')); await page.waitForSelector(tid('attach-drive-picker'), { timeout: 20000 });
    return { browser, page };
  }
  await page.waitForSelector(tid('chat-plus'), { timeout: 40000 });
  await b.sleep(1500);
  await page.click(tid('chat-plus')); await page.waitForSelector(tid('chat-plus-file')); await b.sleep(250);
  await page.click(tid('chat-plus-file'));
  await page.waitForSelector(tid('attach-drive-toggle'), { timeout: 15000 });
  await page.$eval(tid('attach-drive-toggle'), (e) => { e.scrollIntoView({ block: 'center' }); e.click(); });
  await page.waitForSelector(tid('attach-drive-picker'), { timeout: 20000 });
  await b.sleep(400);
  return { browser, page };
}
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };
async function pressPick(browser, page) {
  const seen = new Set((await browser.pages()));
  const started = page.waitForResponse((r) => r.url().includes('/api/drive/pick/start'), { timeout: 20000 });
  await page.$eval(tid('attach-drive-picker'), (e) => e.scrollIntoView({ block: 'center' }));
  await page.click(tid('attach-drive-picker'));
  const j = await (await started).json();
  let pop = null;
  for (let i = 0; i < 40 && !pop; i += 1) { await b.sleep(250); pop = (await browser.pages()).find((p) => !seen.has(p) && p.url().includes('google.com')); }
  if (pop) await b.sleep(1500);
  return { d: j.data, pop };
}

// 앱 — ① 카톡 안내로 안 막히고 app:true 로 시작 ② 시스템 로그인 창이 구글 주소로 열림 ③ 창을 그냥 닫으면 버튼이 돌아옴 ④ planq:// 로 돌아오면 claim → 그 번호로 가져옴
async function appCase(env, page) {
  const sent = []; let picked = false; let claims = 0; const imported = []; let fakeOn = false;
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url(); const json = (d) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: d }) });
    if (/pick\/start$/.test(u) && r.method() === 'POST') sent.push(JSON.parse(r.postData()));
    if (fakeOn && /\/claim$/.test(u)) { claims += 1; picked = true; return json({ status: 'picked', files: ['fileAAAAAAAAAA'], other_account: false }); }
    if (fakeOn && /\/api\/drive\/pick\/(?!start)[^/]+$/.test(u) && r.method() === 'GET') return json({ status: picked ? 'picked' : 'pending_claim', files: picked ? ['fileAAAAAAAAAA'] : [], other_account: false });
    if (/\/api\/drive\/import$/.test(u)) { imported.push(JSON.parse(r.postData())); return json({ file_id: 900001 }); }
    return r.continue();
  });
  const press = async (again = true) => { const w = page.waitForResponse((r) => r.url().includes('/pick/start'), { timeout: 15000 }); await page.$eval(tid('attach-drive-picker'), (e) => e.click()); const res = await w; if (res.status() === 429 && again) { await b.sleep(61000); return press(false); }   /* 1분 10번 한도 — 기기 여럿이 한 계정을 쓴다 */ const j = await res.json(); await b.sleep(900); return j.data; };
  const d1 = await press().catch(() => null);
  ok(`${env.k} — 앱으로 시작(app:true · 카톡 안내 없음)`, !!d1 && sent[0]?.app === true, JSON.stringify(sent[0] || 'start 없음'));
  if (!d1) return;
  const calls = await page.evaluate(() => window.__native.filter((x) => (x.p === 'PlanqAuthSession' && x.m === 'start') || (x.p === 'Browser' && x.m === 'open')));
  ok(`${env.k} — 시스템 창으로 구글을 엶(화면 안 창 0)`, calls.length === 1 && calls[0].p === (env.app === 'ios' ? 'PlanqAuthSession' : 'Browser') && /accounts\.google\.com.*trigger_onepick=true/.test(calls[0].o?.url || '') && !(await page.$('.picker-dialog')), calls.map((x) => x.p).join());
  // 그냥 닫음
  if (env.app === 'ios') await page.evaluate(() => window.__auth({ canceled: true })); else await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:oauth-dismissed')));
  const back = await page.waitForSelector(tid('attach-drive-picker'), { timeout: 9000 }).then(() => true).catch(() => false);
  ok(`${env.k} — 구글 창을 닫으면 버튼이 돌아옴 · 다른 길 안내`, back && !(await page.$(tid('drive-pick-waiting'))) && await page.evaluate(() => /Google Drive (를 골라|in the Files)/.test(document.body.innerText)));
  await shot(page, `app-${env.app}-closed`);
  // 고르고 돌아옴
  fakeOn = true;
  const d2 = await press();
  const ret = `planq://oauth/native-return?kind=drivepick&pick=${d2.pick_id}&claim=CLAIMX`;
  if (env.app === 'ios') await page.evaluate((u) => window.__auth({ url: u }), ret);
  else await page.evaluate((x) => window.dispatchEvent(new CustomEvent('planq:drivepick', { detail: { pick: x, claim: 'CLAIMX' } })), d2.pick_id);
  await b.sleep(1800);
  ok(`${env.k} — 돌아오면 확인 1번 → 그 고르기 번호로 가져옴`, claims === 1 && imported.length === 1 && imported[0].pick_id === d2.pick_id, `claim ${claims} · import ${imported.length}`);
}
// 컴퓨터 크롬 화면 안 창 — 구글이 무엇을 그리든 우리 쪽에서 닫힌다. 목록 크기 표기도 여기서 본다.
async function closeCase(env, page) {
  ok(`${env.k} — 목록에 «0KB» 없음`, !(await page.evaluate(() => /(^|\s)0 ?KB/m.test(document.body.innerText))));
  const n = () => page.evaluate(() => document.querySelectorAll('.picker-dialog, .picker-dialog-bg, .picker-escape').length);
  for (const how of ['버튼', 'Esc', '바깥', '뒤로']) {
    await page.click(tid('attach-drive-picker'));
    const up = await page.waitForFunction(() => document.querySelector('.picker-dialog') && document.querySelector('.picker-escape'), { timeout: 20000 }).then(() => true).catch(() => false);
    await b.sleep(1200);
    if (how === '버튼') {
      await shot(page, 'desk-picker');
      const hit = await page.$eval('.picker-escape', (e) => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === e; });
      ok(`${env.k} — 닫기 버튼이 맨 위에 보임`, up && hit); await page.click('.picker-escape');
    } else if (how === 'Esc') await page.keyboard.press('Escape');
    else if (how === '바깥') await page.mouse.click(8, 400);
    else await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
    await b.sleep(700);
    const re = await page.$eval(tid('attach-drive-picker'), (e) => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !e.disabled && (h === e || e.contains(h)); }).catch(() => false);
    ok(`${env.k} — ${how}로 닫힘 · 첨부 창은 그대로 · 다시 누를 수 있음`, up && (await n()) === 0 && re, `열림 ${up} 남음 ${await n()} 다시 ${re}`);
    if (!re) return;
  }
  // 끊긴 연결 — 못 여는 버튼을 두지 않고 «다시 연결» 을 말한다
  await page.setRequestInterception(true);
  page.on('request', (r) => (/\/api\/drive\/files/.test(r.url()) ? r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { connected: false, reason: 'workspace_drive_reconnect', files: [] } }) }) : r.continue()));
  await page.click(tid('attach-drive-toggle')); await b.sleep(300); await page.click(tid('attach-drive-toggle'));
  await page.waitForSelector(tid('attach-drive-off'), { timeout: 8000 }).catch(() => null);
  const txt = await page.$eval(tid('attach-drive-off'), (e) => e.innerText).catch(() => '');
  ok(`${env.k} — 끊긴 연결은 «다시 연결» 안내 · 버튼 없음`, /다시 연결|Reconnect/.test(txt) && !(await page.$(tid('attach-drive-picker'))), txt);
  await shot(page, 'desk-broken');
}

// 컴퓨터 크롬 «새 창에서 고르기» — ① 시간이 지나면 한 번 눌러 새 창이 바로 다시 열림 ② 여러 개를 골라도 다 남고 이름·Drive 그림으로 보임(번호 0)
//   ③ 이미 있던 파일을 검색으로 더한 것도 이름 ④ 채팅 입력칸에서도 이름. 서버 답만 바꾸고 화면은 진짜.
async function nameCase(env, browser, page) {
  let mode = 'expired'; let n = 0; const imported = [];
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url(); const json = (d, status = 200) => r.respond({ status, contentType: 'application/json', body: JSON.stringify(status === 200 ? { success: true, data: d } : { success: false, message: 'pick_expired' }) });
    if (/\/api\/drive\/pick\/(?!start)[^/]+$/.test(u) && r.method() === 'GET') return mode === 'expired' ? json(null, 404) : json({ status: 'picked', files: ['fileAAAAAAAAAA', 'fileBBBBBBBBBB'], other_account: false });
    if (/\/api\/drive\/import$/.test(u)) { n += 1; imported.push(n); return json({ file_id: 910000 + n, file_name: `시험 문서 ${n}.pdf`, file_size: 12345 }); }
    return r.continue();
  });
  const open = async (sel) => {
    const seen = new Set(await browser.pages());
    for (let i = 0; i < 2; i += 1) {
      const w = page.waitForResponse((r) => r.url().includes('/pick/start'), { timeout: 15000 });
      await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); }); await page.click(sel);
      if ((await w).status() !== 429) break;
      await b.sleep(61000);                       // 1분 10번 한도
    }
    await b.sleep(1200); const pop = (await browser.pages()).find((p) => !seen.has(p)); await page.bringToFront(); return pop;
  };
  const p1 = await open(tid('attach-drive-picker-window'));
  await page.waitForFunction((s) => document.querySelector(s)?.dataset.pickMode === 'window', { timeout: 10000 }, tid('attach-drive-picker')).catch(() => null);
  const again = await page.$eval(tid('attach-drive-picker'), (e) => `${e.innerText}|${e.dataset.pickMode}`).catch(() => '');
  ok(`${env.k} — 시간이 지나면 «다시 고르기» 한 버튼`, !!p1 && /^(다시 고르기|Choose again)\|window$/.test(again), again);
  await shot(page, 'desk-expired');
  mode = 'picked';
  const p2 = await open(tid('attach-drive-picker'));
  ok(`${env.k} — 한 번 누르면 구글 창이 바로 다시 열림`, !!p2 && /google\.com/.test(p2.url()), p2 ? p2.url().slice(0, 60) : '창 없음');
  await page.waitForFunction(() => document.body.innerText.includes('시험 문서 2.pdf'), { timeout: 12000 }).catch(() => null);
  await b.sleep(500);
  const field = () => page.evaluate(() => { const c = document.querySelector('#attach-search')?.closest('[class*="-control"]'); return { t: c?.innerText || '', icons: c?.querySelectorAll('[data-testid="gdrive-icon"]').length || 0 }; });
  let f = await field();
  ok(`${env.k} — 고른 2개가 다 이름 + Drive 그림으로 · 번호 없음`, f.t.includes('시험 문서 1.pdf') && f.t.includes('시험 문서 2.pdf') && f.icons === 2 && !/#\d/.test(f.t), JSON.stringify(f));
  // 기존 파일 검색으로 하나 더
  await page.click('#attach-search'); await page.waitForSelector('[role="option"]', { timeout: 10000 });
  const picked = await page.evaluate(() => { const o = [...document.querySelectorAll('[role="option"]')].find((x) => /^\[(파일|File)\]/.test(x.innerText)); if (!o) return ''; const t = o.innerText.split('\n')[0].replace(/^\[[^\]]+\] /, ''); o.click(); return t; });
  await b.sleep(400); f = await field();
  ok(`${env.k} — 기존 파일 검색도 이름 · Drive 것도 그대로`, !!picked && f.t.includes(picked) && f.t.includes('시험 문서 2.pdf') && !/#\d/.test(f.t), `${picked} / ${f.t}`);
  await shot(page, 'desk-names');
  const seenNumber = await page.evaluate(async () => {
    const btn = [...document.querySelectorAll('button')].find((x) => /^(첨부|Attach).*\(3\)/.test(x.innerText.trim())); if (!btn) return '버튼 없음';
    btn.click(); const until = Date.now() + 6000; let bad = ''; let good = false;
    while (Date.now() < until) { const t = document.body.innerText; const m = t.match(/#91000\d/); if (m) bad = m[0]; if (t.includes('시험 문서 1.pdf') && t.includes('시험 문서 2.pdf')) good = true; await new Promise((r) => setTimeout(r, 60)); }
    return bad || (good ? 'ok' : '이름 없음');
  });
  ok(`${env.k} — 채팅 입력칸에서도 번호가 한순간도 안 보임`, seenNumber === 'ok', seenNumber);
  await shot(page, 'desk-composer');
}

// 일반 팀원 — ① 토큰을 아예 안 부름 ② 누르기 전에 «내 구글 계정» 안내가 보임 ③ 누르면 구글 로그인 창 ④ 고른 파일이 그 고르기 번호로 들어옴
async function teamCase(env, browser, page) {
  await page.waitForSelector(tid('attach-drive-own'), { timeout: 20000 }).catch(() => null);
  const hint = await page.$eval(tid('attach-drive-own'), (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + 20, r.y + r.height / 2); return { t: e.innerText, seen: h === e || e.contains(h), in: r.left >= 0 && r.right <= innerWidth }; }).catch(() => ({ t: '' }));
  ok(`${env.k} — 누르기 전에 «내 구글 계정» 안내가 보임`, (env.project ? /프로젝트에 바로 넣을 수 없|can't go straight/ : /나만 보기|visible only to you/).test(hint.t) && hint.seen && hint.in, JSON.stringify(hint));
  await shot(page, `team-${env.vp.width}`);
  const tokens = []; const imported = []; let picked = false;
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url(); const json = (d) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: d }) });
    if (u.includes('picker-token')) tokens.push(u);
    if (picked && /\/api\/drive\/pick\/(?!start)[^/]+$/.test(u) && r.method() === 'GET') return json({ status: 'picked', reason: null, files: ['fileAAAAAAAAAA'], account_email: 'me@example.test', other_account: true });
    if (/\/api\/drive\/import$/.test(u)) { imported.push(JSON.parse(r.postData())); return json({ file_id: 920001, file_name: '내 문서.pdf', file_size: 2345 }); }
    return r.continue();
  });
  const { d, pop } = await pressPick(browser, page);
  ok(`${env.k} — 누르면 구글 로그인 창 · 회사 계정을 미리 고르지 않음 · 토큰 요청 0`, !!pop && /accounts\.google\.com/.test(pop.url()) && !/login_hint/.test(d.url) && tokens.length === 0 && !(await page.$('.picker-dialog')), `${pop ? pop.url().slice(0, 50) : '창 없음'} 토큰 ${tokens.length}`);
  picked = true; await page.bringToFront();
  for (let i = 0; i < 40 && !imported.length; i += 1) await b.sleep(250);
  await b.sleep(500);
  ok(`${env.k} — 고른 파일이 그 고르기 번호로 들어옴`, imported.length === 1 && imported[0].pick_id === d.pick_id && await page.evaluate(() => document.body.innerText.includes('me@example.test')), imported.length);
}

async function run() {
  results.length = 0;
  const [[c]] = await sequelize.query("SELECT c.id FROM conversations c JOIN conversation_participants p ON p.conversation_id=c.id JOIN users u ON u.id=p.user_id WHERE c.business_id=? AND u.email='owner@test.planq.kr' AND EXISTS (SELECT 1 FROM conversation_participants q JOIN users v ON v.id=q.user_id WHERE q.conversation_id=c.id AND v.email='member1@test.planq.kr') AND c.status='active' ORDER BY c.id DESC LIMIT 1", { replacements: [BIZ] });
  // 팀원이 들어 있는 프로젝트 — 업로드 자리(파일 탭) 창에서 안내를 본다
  const [[proj]] = await sequelize.query("SELECT p.id FROM projects p JOIN project_members m ON m.project_id=p.id JOIN users u ON u.id=m.user_id WHERE p.business_id=? AND u.email='member1@test.planq.kr' AND p.status='active' ORDER BY p.id LIMIT 1", { replacements: [BIZ] });
  const one = async (env0) => {
    const env = env0.project ? { ...env0, path: `/projects/p/${proj.id}?tab=files` } : env0;
    let browser; let pg = null;
    try {
      const o = await openDrive({ ...env, onPage: (x, y) => { browser = x; pg = y; } }, c.id); browser = o.browser; const page = o.page;
      const mode = await page.$eval(tid('attach-drive-picker'), (e) => e.dataset.pickMode);
      ok(`${env.k} — 방식 ${env.want}`, mode === env.want, mode);
      if (env.team) { await teamCase(env, browser, page); return; }
      if (env.want === 'embedded') { ok(`${env.k} — «새 창에서 고르기» 있음`, !!(await page.$(tid('attach-drive-picker-window')))); await shot(page, 'desk'); if (env.names) await nameCase(env, browser, page); else await closeCase(env, page); return; }
      if (env.kakao) {
        await page.click(tid('attach-drive-picker')); await b.sleep(600);
        ok(`${env.k} — 바깥 브라우저 안내`, await page.evaluate(() => /사파리나 크롬|Safari or Chrome/.test(document.body.innerText))); return;
      }
      if (env.app) { await appCase(env, page); return; }
      const { d, pop } = await pressPick(browser, page);
      const url = pop ? pop.url() : '(창 없음)';
      ok(`${env.k} — 구글 로그인 화면에 닿음(오류 아님)`, !!pop && /accounts\.google\.com/.test(url) && !/\/error/.test(url), url.slice(0, 90));
      ok(`${env.k} — 원래 화면에 기다림 안내`, !!(await page.$(tid('drive-pick-waiting'))));
      if (!env.full) return;
      await page.bringToFront(); await shot(page, 'phone-waiting');
      // 취소 — 구글에서 취소하고 돌아온 것과 같은 요청(같은 브라우저 = 쿠키 있음)
      const st = new URL(d.url).searchParams.get('state');
      await pop.goto(`${BASE}/api/cloud/callback/gdrive?error=access_denied&state=${encodeURIComponent(st)}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.bringToFront(); await page.waitForSelector(tid('attach-drive-picker'), { timeout: 10000 });
      ok(`${env.k} — 취소하면 원래대로`, !(await page.$(tid('drive-pick-waiting'))));
      // 숫자 입력 → 완료 → 가져오기: 서버 답을 바꿔 화면만 본다
      let status = 'pending_claim'; const imported = [];
      await page.setRequestInterception(true);
      page.on('request', (r) => {
        const u = r.url(); const json = (o2) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: o2 }) });
        const v = { status, reason: null, files: status === 'picked' ? ['fileAAAAAAAAAA', 'fileBBBBBBBBBB'] : [], account_email: 'x@example.test', other_account: status === 'picked' };
        if (/\/api\/drive\/pick\/[^/]+\/claim$/.test(u)) { status = 'picked'; return json({ ...v, status, files: ['fileAAAAAAAAAA', 'fileBBBBBBBBBB'], other_account: true }); }
        if (/\/api\/drive\/pick\/(?!start)[^/]+$/.test(u) && r.method() === 'GET') return json(v);
        if (/\/api\/drive\/import$/.test(u)) { imported.push(JSON.parse(r.postData())); return json({ file_id: 900000 + imported.length, file_name: `폰 문서 ${imported.length}.pdf`, file_size: 2345 }); }
        return r.continue();
      });
      const again = await pressPick(browser, page); await page.bringToFront();
      await page.waitForSelector(tid('drive-pick-code'), { timeout: 10000 });
      await page.$eval(tid('drive-pick-code'), (e) => e.scrollIntoView({ block: 'center' })); await b.sleep(200);
      const box = await page.$eval(tid('drive-pick-code'), (e) => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { hit: h === e, in: r.left >= 0 && r.right <= innerWidth, fs: parseFloat(getComputedStyle(e).fontSize) }; });
      ok(`${env.k} — 숫자 칸이 보이고 눌림 · 16px 이상`, box.hit && box.in && box.fs >= 16, JSON.stringify(box));
      await shot(page, 'phone-code');
      await page.type(tid('drive-pick-code'), '123 456'); await page.keyboard.press('Enter'); await b.sleep(1500);
      ok(`${env.k} — 고른 파일 2개를 그 고르기 번호로 가져옴`, imported.length === 2 && imported.every((x) => x.pick_id === again.d.pick_id), imported.length);
      ok(`${env.k} — 다른 계정 안내`, await page.evaluate(() => document.body.innerText.includes('x@example.test')));
      const chips = await page.evaluate(() => document.querySelector('#attach-search')?.closest('[class*="-control"]')?.innerText || '');
      ok(`${env.k} — 2개 다 이름으로 보임 · 번호 없음`, chips.includes('폰 문서 1.pdf') && chips.includes('폰 문서 2.pdf') && !/#\d/.test(chips), chips);
      await shot(page, 'phone-done');
    } catch (e) { ok(`${env.k} — 실행`, false, e.message); if (pg) await shot(pg, `fail-${env.k}`).catch(() => {}); } finally { if (browser) await browser.close().catch(() => {}); }
  };
  // 둘씩 같이 — 셋이면 크롬 몫(1500MB)을 꽉 채워 시간 초과가 난다
  const only = process.env.DRIVEPICK_PART || '';   // 이름 일부 — 고친 곳만 먼저 볼 때
  const queue = ENVS.filter((e) => e.k.includes(only));
  await Promise.all([0, 1].map(async () => { while (queue.length) await one(queue.shift()); }));
  return results;
}
module.exports = { run };
if (require.main === module) run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`\n${r.length - f}/${r.length}`); process.exit(f ? 1 : 0); });
