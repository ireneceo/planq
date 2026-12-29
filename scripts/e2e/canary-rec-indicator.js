// scripts/e2e/canary-rec-indicator.js — Q note «녹음 중» 상시 표시 + 노트 새 창 (2026-12-11)
//
//   Irene: «위에 녹음중 표시가 명확히 나와야 할 것 같아. 자꾸 까먹어. 우측 상단에 … 아니면 좌측 메뉴 쪽 큐노트 옆에나.
//          그리고 새창으로 열기 기능이 있으면 좋겠어. 열어두고 다른 곳 가는 건 본체 앱을 쓰게.»
//
//   한 브라우저(같은 기기), 가짜 마이크에 실제 말소리(wav) — STT 과금 1~2분.
//     N0 녹음 전 — 탭바 알약·메뉴 «녹음» 없음(음성 대조군)
//     I1 데스크탑(1440) 녹음 → 탭바 오른쪽 «녹음 중 m:ss» · 좌측 메뉴 Q note 옆 «녹음» (elementFromPoint 로 보이는가)
//     I2 다른 메뉴로 가도(녹음 탭은 새 탭으로 비킴) 알약 그대로 · 누르면 녹음 탭으로 돌아온다
//     W1 [새 창으로 열기] → (이 창 녹음 중이라) 확인창 → 새 창 /note-popout/:id · 사이드바·탭바 없음 · «이 창으로 옮겨 녹음»
//     W2 새 창에서 옮겨 녹음 → 새 창 녹음 중 · 본 창 녹음 멈춤 · 본 창 탭바 «새 창에서 녹음 중» + 메뉴 «녹음»
//     W3 새 창에서 멈추면 본 창 표시가 사라진다(양방향 — 표시가 남아 거짓말하지 않는다)
//     P1 폰(390) 녹음 → 머리줄 알약(종전 그대로)
require('./lib/mem-slot');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
require('./lib/gate-header');
const { login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
// 본 창 폭 — 기본 데스크탑 1440 · 태블릿 가로는 RECIND_W=1024
const MAIN_W = Number(process.env.RECIND_W || 1440);
// 태블릿 폭은 사이드바가 서랍으로 접혀 있다 — 메뉴 «녹음» 은 있기만(서랍을 열면 보인다), 데스크탑은 보여야 한다
const navOk = (u) => (MAIN_W > 1024 ? u.navVis : u.nav);
const WAV = '/opt/planq/scripts/e2e/fixtures/voice/orion-b.wav';
const ARGS = ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-audio-capture=${WAV}`, '--autoplay-policy=no-user-gesture-required'];

async function token(page) {
  return page.evaluate(async (c) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    return (j && j.data && j.data.token) || null;
  }, { email: process.env.E2E_EMAIL || 'health-check@planq.kr', password: process.env.E2E_PASSWORD || 'HealthCheck2026!' });
}
async function ui(page) {
  return page.evaluate(() => {
    // pointer-events:none 인 표시(메뉴 «녹음»)는 elementFromPoint 가 건너뛴다 — 재는 동안만 켠다
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const pe = e.style.pointerEvents; e.style.pointerEvents = 'auto'; const t = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2); e.style.pointerEvents = pe; return !!t && (e === t || e.contains(t)); };
    const q = (s) => document.querySelector(s);
    const txt = (e) => (e ? (e.innerText || '').replace(/\s+/g, ' ').trim() : null);
    const stopBtn = [...document.querySelectorAll('button')].some((b) => /^(중지|Pause)$/.test((b.getAttribute('aria-label') || '').trim()) && b.getBoundingClientRect().width > 0);
    return {
      path: location.pathname,
      strip: !!q('[data-testid="tabstrip"]'),
      sidebar: !!q('[data-pq-sidebar]'),
      pill: txt(q('[data-testid="tabstrip-recording"]')), pillVis: vis(q('[data-testid="tabstrip-recording"]')),
      nav: !!q('[data-testid="nav-note-recording"]'), navVis: vis(q('[data-testid="nav-note-recording"]')),
      mobilePill: vis(q('[data-testid="recording-pill"]')),
      lockbar: txt(q('[data-testid="qnote-recorder-lockbar"]')),
      takeover: txt(q('[data-testid="qnote-recorder-takeover"]')),
      openWin: vis(q('[data-testid="qnote-open-window"]')),
      recording: stopBtn,
    };
  });
}
async function startRec(page, sid) {
  await page.waitForSelector(`[data-qnote-session="${sid}"]`, { timeout: 20000 }).catch(() => null);
  // 화면이 노트를 다 열기 전 누름은 삼켜질 수 있다 — 두 번까지 누른다
  for (let attempt = 0; attempt < 2; attempt++) {
    const ok = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /^(받아쓰기 시작|받아쓰기 이어하기|Start transcribing|Resume transcribing)$/i.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0 && !x.disabled);
      if (!b) return false; b.click(); return true;
    });
    if (!ok) return false;
    for (let i = 0; i < 24; i++) { await sleep(500); if ((await ui(page)).recording) return true; }
  }
  return false;
}
const pause = async (page) => { await sleep(1000); return page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(중지|Pause)$/.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); return !!b; }); };   // 1초: 켜진 직후 0.8초의 [중지] 는 늦은 누름으로 받아넘긴다(RecordControls)
async function waitUntil(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(250); } return -1; }
async function clickConfirm(page, re, btnRe) {
  return page.evaluate((r, b) => {
    const d = [...document.querySelectorAll('[aria-modal="true"]')].find((e) => new RegExp(r).test(e.innerText || ''));
    const x = d && [...d.querySelectorAll('button')].find((y) => new RegExp(b).test((y.innerText || '').trim()));
    if (!x) return false; x.click(); return true;
  }, re, btnRe);
}

async function run() {
  const results = [];
  const push = (name, ok, details = []) => results.push({ name: `recindicator:${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : details });
  const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000, args: ARGS });
  let sid = null; let tok = null; let A = null; let W = null;
  try {
    const ctx = await browser.createBrowserContext();
    await ctx.overridePermissions(BASE, ['microphone']);
    A = await ctx.newPage();
    A.on('dialog', (d) => d.dismiss().catch(() => null)); A.setDefaultTimeout(30000);
    await A.setViewport({ width: MAIN_W, height: 900 });
    await login(A);
    tok = await token(A);
    const me = await A.evaluate(async (t) => (await (await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${t}` } })).json()).data, tok);
    sid = await A.evaluate(async (t, biz) => {
      const r = await fetch('/qnote/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ business_id: biz, title: '[확인용] 녹음 표시·새 창', capture_mode: 'microphone', meeting_languages: ['en'] }) });
      const j = await r.json(); return (j.data || j).id;
    }, tok, Number(me.business_id));
    if (!sid) { push('setup', false, ['세션 생성 실패']); return results; }

    await A.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await sleep(5000);
    const u0 = await ui(A);
    push('N0 녹음 전 — 탭바 알약·메뉴 «녹음» 없음 · [새 창으로 열기] 보임', u0.strip && !u0.pill && !u0.nav && u0.openWin, [JSON.stringify(u0)]);

    const started = await startRec(A, sid);
    push('I1 녹음 시작', started, [JSON.stringify(await ui(A))]);
    if (!started) return results;
    await waitUntil(async () => (await ui(A)).pillVis, 5000);
    const u1 = await ui(A);
    push('I1 탭바 «녹음 중 m:ss» 보임', u1.pillVis && /받아쓰는 중\s*\d+:\d\d/.test(u1.pill || ''), [JSON.stringify(u1)]);
    push('I1 좌측 메뉴 Q note 옆 «녹음» 보임', navOk(u1), [JSON.stringify(u1)]);
    const pillBox = await A.evaluate(() => { const r = document.querySelector('[data-testid="tabstrip-recording"]').getBoundingClientRect(); return { right: Math.round(r.right), top: Math.round(r.top), h: Math.round(r.height) }; });
    await A.screenshot({ path: `${process.env.RECIND_SHOT_DIR || '/tmp'}/recind-${MAIN_W}.png` }).catch(() => null);
    push('I1 알약은 우측 상단(오른쪽 끝 60px 안 · 탭바 안)', pillBox.right > MAIN_W - 80 && pillBox.top >= 0 && pillBox.top < 40, [JSON.stringify(pillBox)]);

    // I2 — 다른 메뉴로 간다(녹음 탭은 새 탭으로 비킨다) → 알약 그대로 → 누르면 녹음 탭으로
    await A.evaluate(() => { const a = [...document.querySelectorAll('[data-pq-sidebar] a')].find((x) => /\/tasks$/.test(x.getAttribute('href') || '')); if (a) a.click(); });
    await waitUntil(async () => (await ui(A)).path === '/tasks', 8000);
    const u2 = await ui(A);
    push('I2 다른 메뉴(/tasks)에서도 알약·메뉴 표시', u2.path === '/tasks' && u2.pillVis && navOk(u2) && u2.recording === false, [JSON.stringify(u2)]);
    await A.click('[data-testid="tabstrip-recording"]');
    const tBack = await waitUntil(async () => (await ui(A)).path === `/notes/${sid}`, 5000);
    push('I2 알약 누르면 녹음 중인 노트 탭으로', tBack >= 0 && (await ui(A)).recording, [JSON.stringify(await ui(A))]);

    // W1 — 새 창으로 열기(이 창 녹음 중 → 확인창)
    await A.click('[data-testid="qnote-open-window"]');
    await sleep(500);
    const asked = await clickConfirm(A, '새 창으로 열까요|Open in a new window', '^(새 창으로 열기|Open in new window)$');
    push('W1 이 창 녹음 중이면 확인창(녹음은 이 창에서 계속)', asked, []);
    const tgt = await browser.waitForTarget((t) => t.url().includes(`/note-popout/${sid}`), { timeout: 15000 }).catch(() => null);
    W = tgt ? await tgt.page() : null;
    push('W1 새 창 /note-popout/:id 열림', !!W, []);
    if (!W) return results;
    W.on('dialog', (d) => d.dismiss().catch(() => null));
    await W.setViewport({ width: 760, height: 860 });
    await waitUntil(async () => !!(await ui(W)).takeover, 20000);
    const w1 = await ui(W);
    push('W1 새 창 — 사이드바·탭바 없음', !w1.sidebar && !w1.strip, [JSON.stringify(w1)]);
    push('W1 새 창 — «…에서 녹음 중» + [이 창으로 옮겨 녹음]', /받아쓰는 중/.test(w1.lockbar || '') && /이 창으로 옮겨 받아쓰기/.test(w1.takeover || ''), [JSON.stringify(w1)]);
    push('W1 본 창은 계속 녹음 중', (await ui(A)).recording, [JSON.stringify(await ui(A))]);

    // W2 — 새 창으로 옮겨 녹음
    await W.click('[data-testid="qnote-recorder-takeover"]');
    await sleep(600);
    push('W2 옮겨 녹음 확인창', await clickConfirm(W, '옮겨 받아쓸까요|Move transcription', '^(옮겨서 받아쓰기|Move and transcribe)$'), []);
    const tW = await waitUntil(async () => (await ui(W)).recording, 10000);
    push('W2 새 창 녹음 중', tW >= 0, [JSON.stringify(await ui(W))]);
    const tA = await waitUntil(async () => !(await ui(A)).recording, 6000);
    push('W2 본 창 녹음 멈춤', tA >= 0, [JSON.stringify(await ui(A))]);
    const tPill = await waitUntil(async () => /새 창에서 받아쓰는 중/.test((await ui(A)).pill || ''), 8000);
    const a2 = await ui(A);
    await A.screenshot({ path: `${process.env.RECIND_SHOT_DIR || '/tmp'}/recind-main-window.png` }).catch(() => null);
    await W.screenshot({ path: `${process.env.RECIND_SHOT_DIR || '/tmp'}/recind-popout.png` }).catch(() => null);
    push('W2 본 창 탭바 «새 창에서 녹음 중» + 메뉴 «녹음»', tPill >= 0 && a2.pillVis && navOk(a2), [JSON.stringify(a2)]);

    // W3 — 새 창에서 멈추면 본 창 표시가 사라진다
    await pause(W);
    const tGone = await waitUntil(async () => { const u = await ui(A); return !u.pill && !u.nav; }, 8000);
    push('W3 새 창 멈춤 → 본 창 표시 사라짐(8초 안)', tGone >= 0, [JSON.stringify(await ui(A))]);
    await W.close().catch(() => null); W = null;

    // P1 — 폰(390): 머리줄 알약 종전대로
    const P = await ctx.newPage();
    P.on('dialog', (d) => d.dismiss().catch(() => null));
    await P.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await P.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36');
    await A.close().catch(() => null); A = P;
    await P.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await sleep(3000);
    const p0 = await ui(P);
    push('P1 폰 — [새 창으로 열기] 없음', !p0.openWin, [JSON.stringify(p0)]);
    if (await startRec(P, sid)) {
      await P.evaluate(() => { const a = [...document.querySelectorAll('a')].find((x) => /\/tasks$/.test(x.getAttribute('href') || '')); if (a) a.click(); });
      await sleep(2500);
      const p1 = await ui(P);
      push('P1 폰 — 다른 메뉴에서 머리줄 «녹음 중» 알약', p1.mobilePill, [JSON.stringify(p1)]);
      await P.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' }).catch(() => null);
      await sleep(2500); await pause(P); await sleep(1000);
    } else push('P1 폰 녹음 시작', false, [JSON.stringify(await ui(P))]);
  } catch (e) {
    results.push({ name: 'recindicator:error', fail: 1, fatal: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    if (sid && tok && A && !A.isClosed()) {
      await A.evaluate(async (t, id) => { await fetch(`/qnote/api/sessions/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } }).catch(() => null); }, tok, sid).catch(() => null);
    }
    await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { name: 'recindicator', run };

if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}${x.details && x.details.length ? '\n     ' + x.details.join('\n     ') : ''}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[recindicator] ${r.length - f}/${r.length} 통과`);
    process.exit(f ? 1 : 0);
  });
}
