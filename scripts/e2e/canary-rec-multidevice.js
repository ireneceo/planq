// scripts/e2e/canary-rec-multidevice.js — Q note 여러 기기 녹음 (2026-12-08 · Fable 설계 U2·U3·U5 · docs/QNOTE_MULTIDEVICE_RECORDING_DESIGN.md)
//
//   Irene: «데스크탑에서도 모바일에서 녹음중이 뜨고 텍스트 저장되는 건 실시간 보여줄 수 없어?» ·
//          «모바일에서 녹음하다 다시 키면 자꾸 다른 디바이스에서 하고 있대. 안내도 두번씩 보이고»
//
//   같은 계정, 서로 다른 두 브라우저(기기 표지가 다름). 가짜 마이크에 실제 말소리(wav)를 흘린다 — STT 과금 몇 분.
//   A = 데스크탑(1440)에서 녹음 → B = 폰(390)에서 같은 노트를 연다
//     W1 B 에 «…에서 녹음 중» 배너 + 실시간 보는 중 (3폭에서 보이는가 — elementFromPoint)
//     W2 B 화면에 A 가 받아쓴 문장이 녹음 중에 늘어난다(보는 연결)
//     T1 B [이 기기로 옮겨 녹음] → 확인창 → A 는 3초 안에 멈춤 + «다른 기기에서 이어받아» 안내 1번 · B 는 5초 안에 녹음 중
//     T2 옮긴 뒤 A 는 다시 잇지 않는다(10초 뒤에도 녹음 아님)
//     R1 B 연결이 끊기면(보이는 화면) 10초 안에 스스로 다시 잇는다 · 잠금은 B
//     R2 숨은 화면에서 끊기면 15초 동안 다시 잇지 않는다(과금 연결을 안 보이는 곳에서 열지 않음) — 대조: 보이면 잇는다
//     H1 «반쯤 죽은» 연결(서버는 끊긴 줄 모름) → 같은 기기가 스스로 다시 잇고 거짓 «옮겨짐» 0 (Fable B1)
//     D1 «녹음 이어하기» 뒤 «다른 기기에서 녹음 중» 이 뜨지 않는다(옛 결함 D1 — 자기 잠금에 막힘)
require('./lib/mem-slot');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
require('./lib/gate-header');
const { login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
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
async function lockOf(page, tok, sid) {
  return page.evaluate(async (t, id) => {
    const r = await fetch(`/qnote/api/sessions/${id}`, { headers: { Authorization: `Bearer ${t}` } });
    const j = await r.json().catch(() => null);
    return ((j && (j.data || j)) || {}).recorder_lock || null;
  }, tok, sid);
}
const recState = (p) => p.evaluate(() => { const r = window.__pqRecorder; const s = r && r.state(); return s ? s.status : null; });
async function ui(page) {
  return page.evaluate(() => {
    const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const t = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + r.height / 2); return !!t && (e === t || e.contains(t)); };
    const bar = document.querySelector('[data-testid="qnote-recorder-lockbar"]');
    const stopBtn = [...document.querySelectorAll('button')].some((b) => /^(중지|Pause)$/.test((b.getAttribute('aria-label') || '').trim()) && b.getBoundingClientRect().width > 0);
    const text = document.body.innerText || '';
    return {
      bar: bar ? (bar.innerText || '').replace(/\s+/g, ' ').slice(0, 120) : null,
      barVisible: vis(bar),
      takeoverVisible: vis(document.querySelector('[data-testid="qnote-recorder-takeover"]')),
      recording: stopBtn,
      flag: document.body.dataset.recordingActive === '1',
      movedCount: (text.match(/다른 기기·창에서 기록을 이어받아|Transcription moved to another device/g) || []).length,
      lockedMsg: (text.match(/다른 탭\/기기에서 이미 기록 중|already being transcribed/g) || []).length,
      blocks: document.querySelectorAll('[data-utterance-id], [data-block-id]').length,
      // 다른 기기 녹음 중일 때 머리줄 시작·이어하기·종료 단추 · 상태 칩 · 빈 화면 «준비 완료» 글 (2026-12-10 방 3bdbede9 발견)
      micBtn: [...document.querySelectorAll('button')].some((b) => /^(기록 시작|기록 이어하기|Start Transcribing|Resume Transcribing)$/i.test((b.getAttribute('aria-label') || '').trim()) && vis(b)),
      endBtn: vis(document.querySelector('[data-testid="qnote-end"]')),
      chip: (() => { const c = document.querySelector('[data-testid="qnote-phase-chip"]'); return c ? (c.innerText || '').trim() : null; })(),
      readyText: /준비가 완료되었습니다|Ready to (start|record|transcribe)/i.test((document.querySelector('[data-testid="qnote-transcript"]') || {}).innerText || ''),
      words: (() => { const t = document.querySelector('[data-testid="qnote-transcript"]'); return t ? (t.innerText || '').replace(/\s+/g, '').length : -1; })(),
    };
  });
}
async function startRec(page, sid) {
  await page.waitForSelector(`[data-qnote-session="${sid}"]`, { timeout: 20000 }).catch(() => null);
  const ok = await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /^(기록 시작|기록 이어하기|Start transcribing|Resume transcribing)$/i.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0 && !x.disabled);
    if (!b) return false; b.click(); return true;
  });
  if (!ok) return false;
  for (let i = 0; i < 30; i++) { await sleep(500); if ((await ui(page)).recording) return true; }
  return false;
}
async function waitUntil(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(250); } return -1; }

async function run() {
  const results = [];
  const push = (name, ok, details = []) => results.push({ name: `recmulti:${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : details });
  const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000, args: ARGS });
  let sid = null; let tok = null; let A = null; let B = null;
  try {
    const ctxA = await browser.createBrowserContext();
    const ctxB = await browser.createBrowserContext();
    await ctxA.overridePermissions(BASE, ['microphone']);
    await ctxB.overridePermissions(BASE, ['microphone']);
    A = await ctxA.newPage(); B = await ctxB.newPage();
    for (const p of [A, B]) { p.on('dialog', (d) => d.dismiss().catch(() => null)); p.setDefaultTimeout(30000); }
    await A.setViewport({ width: 1440, height: 900 });
    await B.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await B.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36');
    await login(A); await login(B);
    tok = await token(A);
    const me = await A.evaluate(async (t) => (await (await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${t}` } })).json()).data, tok);
    sid = await A.evaluate(async (t, biz) => {
      const r = await fetch('/qnote/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify({ business_id: biz, title: '[확인용] 여러 기기 녹음', capture_mode: 'microphone', meeting_languages: ['en'] }) });
      const j = await r.json(); return (j.data || j).id;
    }, tok, Number(me.business_id));
    if (!sid) { push('setup', false, ['세션 생성 실패']); return results; }

    await A.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await sleep(3000);
    const aStarted = await startRec(A, sid);
    push('A(데스크탑) 녹음 시작', aStarted, [JSON.stringify(await ui(A))]);
    if (!aStarted) return results;
    const l0 = await lockOf(A, tok, sid);
    push('잠금 = A 의 기기(데스크탑·브라우저)', !!l0 && l0.active && l0.device_kind === 'browser', [JSON.stringify(l0)]);

    // W1 — B 가 같은 노트를 연다
    await B.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    const tBar = await waitUntil(async () => (await ui(B)).barVisible, 45000);   // 여는 시간은 서버 부하를 탄다(아래 폭 고리와 같은 까닭)
    const b1 = await ui(B);
    push('W1 B(폰) 배너 «…에서 녹음 중» 보임', tBar >= 0 && /기록 중|Transcribing on/.test(b1.bar || ''), [JSON.stringify(b1)]);
    // 뜬 뒤 깜빡이지 않는다 — 3초 동안 0.1초마다 봐서 한 번도 안 사라짐(노트 전환이 배너를 지웠다가 다시 세우던 것)
    let gaps = 0;
    for (let i = 0; i < 30; i++) { if (!(await ui(B)).barVisible) gaps++; await sleep(100); }
    push('W1 배너가 뜬 뒤 3초 동안 한 번도 안 사라짐', gaps === 0, [`사라진 표본 ${gaps}/30`]);
    const tWatch = await waitUntil(async () => /실시간|live too/.test((await ui(B)).bar || ''), 8000);
    push('W1 B 가 실시간으로 받는 중(보는 연결)', tWatch >= 0, [JSON.stringify(await ui(B))]);
    push('W1 B 안내는 배너 한 곳(옛 오류 줄 0)', (await ui(B)).lockedMsg === 0, [JSON.stringify(await ui(B))]);
    for (const [w, h, mob] of [[768, 1024, true], [1440, 900, false], [390, 844, true]]) {
      // 폭이 바뀌면 셸 모드(탭/미러)가 바뀌어 다시 부팅한다 — 폭마다 새로 연다
      //   빈 화면에서 바꾼다 — setViewport 는 폰↔데스크탑이 바뀌면 스스로 새로고침해 앱을 두 번 부팅한다
      await B.goto('about:blank');
      await B.setViewport({ width: w, height: h, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1 });
      await B.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
      // 45초 — 서버 부하 14~17 에서 부팅이 19.7초 걸려 15초로는 «안 열림» 으로 잘못 봤다(2027-01-01). 걸린 시간은 늘 찍는다.
      const tW = await waitUntil(async () => { const x = await ui(B); return x.barVisible && x.takeoverVisible; }, 45000);
      console.log(`  [recmulti] ${w}px 배너까지 ${tW}ms`);
      const u = await ui(B);
      const why = [`배너까지 ${tW}ms`, `A=${await recState(A)}`, JSON.stringify(u)];
      if (tW < 0) await B.screenshot({ path: `${process.env.CLAUDE_JOB_DIR ? `${process.env.CLAUDE_JOB_DIR}/tmp` : '/tmp'}/recmulti-${w}.png` }).catch(() => null);
      push(`W1 배너·[옮겨 녹음] 보임 ${w}px`, u.barVisible && u.takeoverVisible, why);
      push(`W1 머리줄 마이크·종료 숨김 · 칩 «다른 기기에서 녹음 중» · 준비 글 없음 ${w}px`,
        !u.micBtn && !u.endBtn && /다른 기기에서 기록 중|Transcribing on another device/.test(u.chip || '') && !u.readyText, why);
    }
    // W2 — A 의 음성 기록이 B 화면에 늘어난다
    await waitUntil(async () => /실시간|live too/.test((await ui(B)).bar || ''), 8000);
    const w0 = (await ui(B)).words;
    const tText = await waitUntil(async () => (await ui(B)).words > w0 + 20, 30000);
    const nUtt = await A.evaluate(async (t, id) => { const j = await (await fetch(`/qnote/api/sessions/${id}`, { headers: { Authorization: `Bearer ${t}` } })).json(); const d = j.data || j; return (d.utterances || []).length; }, tok, sid);
    push('W2 B 화면에 음성 기록이 실시간으로 늘어남', tText >= 0, [`before=${w0} after=${(await ui(B)).words} 서버 발화=${nUtt}`]);

    // T1 — B 로 옮겨 녹음
    await B.click('[data-testid="qnote-recorder-takeover"]');
    await sleep(600);
    const confirmed = await B.evaluate(() => {
      const d = [...document.querySelectorAll('[aria-modal="true"]')].find((e) => /옮겨 기록할까요|Move transcription to this device/.test(e.innerText || ''));
      const b = d && [...d.querySelectorAll('button')].find((x) => /^(옮겨서 기록|Move and transcribe)$/.test((x.innerText || '').trim()));
      if (!b) return false; b.click(); return true;
    });
    push('T1 확인창(어디서 녹음 중인지 적힘)', confirmed, []);
    const t0 = Date.now();
    const tA = await waitUntil(async () => !(await ui(A)).recording, 5000);
    const tB = await waitUntil(async () => (await ui(B)).recording, 8000);
    const ua = await ui(A);
    push('T1 A 는 3초 안에 멈춤', tA >= 0 && tA <= 3000, [`tA=${tA} ${JSON.stringify(ua)}`]);
    push('T1 B 는 5초 안에 녹음 중', tB >= 0 && Date.now() - t0 <= 8000 && tB <= 5000, [`tB=${tB}`]);
    push('T1 A 에 «다른 기기에서 이어받아» 안내 정확히 1번', ua.movedCount === 1, [JSON.stringify(ua)]);
    const l1 = await lockOf(B, tok, sid);
    push('T1 잠금 = B(폰)', !!l1 && l1.active && l1.device_kind === 'phone', [JSON.stringify(l1)]);
    // T2 — A 는 다시 잇지 않는다
    await sleep(10000);
    const ua2 = await ui(A);
    push('T2 A 는 10초 뒤에도 다시 잇지 않음', !ua2.recording && (await recState(A)) === null, [JSON.stringify(ua2)]);
    // A 화면에는 이제 B 가 녹음 중이라는 배너가 뜬다
    const tAbar = await waitUntil(async () => (await ui(A)).barVisible, 8000);
    push('T2 A 에 «휴대폰에서 녹음 중» 배너', tAbar >= 0 && /휴대폰|phone/.test((await ui(A)).bar || ''), [JSON.stringify(await ui(A))]);

    // R1 — B 가 끊기면(보이는 화면) 스스로 다시 잇는다
    await B.evaluate(() => window.__pqRecorder.simulateDrop());
    const tR = await waitUntil(async () => (await recState(B)) === 'recording', 12000);
    const l2 = await lockOf(B, tok, sid);
    push('R1 보이는 화면 끊김 → 10초 안에 다시 이음', tR >= 0 && tR <= 10000, [`tR=${tR}`]);
    push('R1 다시 이은 뒤 잠금 = B', !!l2 && l2.active && l2.mine === false && l2.device_kind === 'phone', [JSON.stringify(l2)]);

    // R2 — 숨은 화면에서 끊기면 다시 잇지 않는다 · 대조: 보이게 하면 잇는다
    await B.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.__pqRecorder.simulateDrop();
    });
    await sleep(15000);
    const hidState = await recState(B);
    const l3 = await lockOf(B, tok, sid);
    push('R2 숨은 화면 끊김 → 15초 동안 다시 잇지 않음(연결 0)', hidState === 'reconnecting' && !(l3 && l3.active), [`state=${hidState} lock=${JSON.stringify(l3)}`]);
    await B.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const tR2 = await waitUntil(async () => (await recState(B)) === 'recording', 12000);
    push('R2 대조: 다시 보이면 이음', tR2 >= 0, [`tR2=${tR2}`]);

    // H1 — «반쯤 죽은» 연결(Fable 완료 검증 B1): 화면은 끊긴 줄 알고 서버는 모른다(와이파이↔LTE 전환 같은 것)
    //   옛 연결의 close·send 를 막은 채 끊김을 흉내 낸다 → 서버 잠금은 옛 연결이 쥐고 있다
    await B.evaluate(() => {
      const P = WebSocket.prototype; const c = P.close; const s = P.send;
      P.close = function () {}; P.send = function () {};
      try { window.__pqRecorder.simulateDrop(); } finally { P.close = c; P.send = s; }
    });
    const tH = await waitUntil(async () => (await recState(B)) === 'recording', 15000);
    const uh = await ui(B);
    const l5 = await lockOf(B, tok, sid);
    push('H1 반쯤 죽은 연결 → 스스로 다시 이음(10초 안)', tH >= 0 && tH <= 10000, [`tH=${tH}`]);
    push('H1 거짓 «옮겨짐» 안내 0 · 배너 0', uh.movedCount === 0 && !uh.barVisible, [JSON.stringify(uh)]);
    push('H1 잠금 = B(폰) 살아 있음', !!l5 && l5.active && l5.device_kind === 'phone', [JSON.stringify(l5)]);
    await sleep(6000);
    push('H1 6초 뒤에도 녹음 중(옛 연결 정리가 새 녹음을 안 끊음)', (await recState(B)) === 'recording' && (await ui(B)).movedCount === 0, [JSON.stringify(await ui(B))]);

    // D1 — 멈춤 → 녹음 이어하기 → «다른 기기에서 녹음 중» 이 뜨지 않는다
    await B.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(중지|Pause)$/.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); });
    await sleep(1500);
    const resumed = await startRec(B, sid);
    const ub = await ui(B);
    push('D1 멈춤 → 이어하기 즉시 녹음 · 배너·안내 0', resumed && !ub.barVisible && ub.lockedMsg === 0, [JSON.stringify(ub)]);
    await sleep(1000);   // 켜진 직후 0.8초의 [중지] 는 «늦은 두 번째 누름» 으로 받아넘긴다(RecordControls.notLateTap · 2026-12-23)
    await B.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(중지|Pause)$/.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); });
    await sleep(2000);
    const l4 = await lockOf(B, tok, sid);
    push('멈춘 뒤 잠금 풀림', !(l4 && l4.active), [JSON.stringify(l4)]);

    // S1 — Irene 2026-12-09 «데스크탑앱에서 녹음을 시작했는데 마음대로 모바일에서 하면 어떻게 해?»
    //   폰이 녹음하다 화면이 꺼져 끊김(다시 잇기 대기) → 그 사이 데스크탑이 녹음 시작 → 폰 화면이 다시 켜짐
    //   = 폰은 묻지 않고 녹음을 가져가면 안 된다(보는 기기가 된다). 옛 운영 코드는 심박 «되찾기» 로 여기서 가져갔다.
    const reStarted = await startRec(B, sid);
    await B.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.__pqRecorder.simulateDrop();
    });
    await sleep(2000);
    const bHid = await recState(B);
    await waitUntil(async () => !(await ui(A)).barVisible, 10000);
    const aStarted2 = await startRec(A, sid);
    push('S1 준비: 폰 끊김 대기 중 데스크탑 녹음 시작', reStarted && bHid === 'reconnecting' && aStarted2, [`re=${reStarted} b=${bHid} a=${aStarted2}`]);
    await B.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await sleep(12000);
    const ls1 = await lockOf(A, tok, sid);
    const ua3 = await ui(A);
    push('S1 폰을 다시 켜도 폰은 녹음하지 않음', (await recState(B)) === null && !(await ui(B)).recording, [JSON.stringify(await ui(B))]);
    push('S1 데스크탑은 12초 뒤에도 계속 녹음 · «이어받아» 안내 0', ua3.recording && (await recState(A)) === 'recording' && ua3.movedCount === 0, [JSON.stringify(ua3)]);
    push('S1 잠금 = 데스크탑(브라우저)', !!ls1 && ls1.active && ls1.device_kind === 'browser', [JSON.stringify(ls1)]);
    const tBbar = await waitUntil(async () => (await ui(B)).barVisible, 8000);
    push('S1 폰에는 «…에서 녹음 중» 배너 + [이 기기로 옮겨 녹음](누를 때만 옮김)', tBbar >= 0 && (await ui(B)).takeoverVisible, [JSON.stringify(await ui(B))]);
    await A.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(중지|Pause)$/.test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); if (b) b.click(); });
    await sleep(1500);
  } catch (e) {
    results.push({ name: 'recmulti:error', fail: 1, fatal: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    if (sid && tok && A && !A.isClosed()) {
      await A.evaluate(async (t, id) => { await fetch(`/qnote/api/sessions/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } }).catch(() => null); }, tok, sid).catch(() => null);
    }
    await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { name: 'recmulti', run };

if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}${x.details && x.details.length ? '\n     ' + x.details.join('\n     ') : ''}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[recmulti] ${r.length - f}/${r.length} 통과`);
    process.exit(f ? 1 : 0);
  });
}
