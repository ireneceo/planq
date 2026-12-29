// scripts/e2e/canary-rec-start.js — Q note 녹음 켜기 (2026-12-23 Irene «바로 녹음하는거 안되서 마이크 누르려는데 작고 눌러도 바로 반응 안해서 또 눌렀더니 꺼졌어»)
//   가짜 마이크에 실제 말소리를 흘린다 — STT 과금 폭마다 30초 안팎.
//     Q1 «바로 받아쓰기» 한 번 → 더 누르지 않아도 녹음(잠금·소리 조각까지)      P1 [준비만 해두기] → 잠금·연결 0
//     R1 설정 창 [받아쓰기 시작] → 바로 녹음                                      T1 잠금 응답을 2초 늦추고 세 번 연타 → 잠금 요청 1 · 녹음 1개로 계속
//     T2 여는 중 버튼이 «시작하는 중» 으로 바뀌고 눌리지 않는다 · 켜진 직후 [중지]·[종료] 는 받아넘긴다
//     L1 여는 중 노트를 떠나면 마이크·연결 0                                   D1 마이크 거부 → 준비 상태 + 까닭 + 큰 버튼
//     S1 폰: 버튼 44px·글자·가려짐 없음 · 번역 글씨 > 원문 / 데스크탑: 번역 13px 그대로
//     V1 새 버전이 나온 직후 «바로 받아쓰기» → 여는 중에 화면이 새로고침되지 않는다(2026-12-28 Irene «버튼을 여러 번 눌러서 겨우 열렸어요»)
//   만든 노트는 끝에 지운다. RECSTART_CASE=V1 이면 그것만. RECSTART_ONLY=폰 처럼 폭을 고를 수 있다.
require('./lib/mem-slot');
require('./lib/quiet-banners');
require('./lib/gate-header');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
const { login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const WAV = '/opt/planq/scripts/e2e/fixtures/voice/orion-b.wav';
const CREDS = { email: process.env.E2E_EMAIL || 'health-check@planq.kr', password: process.env.E2E_PASSWORD || 'HealthCheck2026!' };
const VPS = [
  { name: '폰', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '태블릿', width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '데스크탑', width: 1440, height: 900 },
].filter((v) => !process.env.RECSTART_ONLY || process.env.RECSTART_ONLY === v.name);
const START = '^(받아쓰기 시작|받아쓰기 이어하기|Start transcribing|Resume transcribing)$';

async function run() {
  const results = [];
  for (const vp of VPS) {
    const push = (name, ok, detail) => results.push({ name: `recstart:${vp.name}/${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : [JSON.stringify(detail)] });
    const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`] });
    const made = new Set(); let api = null;
    try {
      await browser.defaultBrowserContext().overridePermissions(BASE, ['microphone']);
      const page = await browser.newPage();
      page.on('dialog', (d) => { d.accept().catch(() => {}); });   // 녹음 중 나가기 확인 창
      await page.setViewport(vp);
      await page.evaluateOnNewDocument(() => {
        window.__live = []; window.__locks = []; window.__mics = []; window.__lockDelay = 0; window.__denyMic = false;
        const W = window.WebSocket;
        window.WebSocket = class extends W {
          constructor(u, p) { super(u, p); if (String(u).includes('/ws/live')) { const r = { ws: this, bytes: 0 }; window.__live.push(r); this.__r = r; } }
          send(d) { if (this.__r && typeof d !== 'string') this.__r.bytes += d.byteLength || 0; return super.send(d); }
        };
        const F = window.fetch;
        window.fetch = async function (...a) {
          const u = String((a[0] && a[0].url) || a[0]);
          if (window.__newBuild && u.includes('/api/build-version')) return new Response(JSON.stringify({ success: true, data: { version: 'canary-new-build' } }), { headers: { 'Content-Type': 'application/json' } });
          if (/\/recorder\/acquire/.test(u)) { window.__locks.push(u); if (window.__lockDelay) await new Promise((r) => setTimeout(r, window.__lockDelay)); }
          return F.apply(this, a);
        };
        const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (c) => { if (window.__denyMic) throw new DOMException('Permission denied', 'NotAllowedError'); const s = await g(c); window.__mics.push(...s.getAudioTracks()); return s; };
      });
      await login(page);
      const tok = await page.evaluate(async (c) => (await (await fetch('/api/auth/login', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()).data.token, CREDS);
      api = (method, path, body) => page.evaluate(async (t, m, p, b) => {
        const r = await fetch(p, { method: m, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
        const j = await r.json().catch(() => null); return j && (j.data || j);
      }, tok, method, path, body || null);
      const biz = Number((await api('GET', '/api/auth/me')).business_id);
      const st = () => page.evaluate((re) => {
        const open = window.__live.filter((x) => x.ws.readyState <= 1);
        const btn = document.querySelector('[data-testid="qnote-record-start"]') || [...document.querySelectorAll('button')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()));
        const chip = document.querySelector('[data-testid="qnote-phase-chip"]');
        return { status: ((window.__pqRecorder && window.__pqRecorder.state()) || {}).status || null, open: open.length, total: window.__live.length, bytes: open.reduce((n, x) => n + x.bytes, 0),
          locks: window.__locks.length, mics: window.__mics.filter((x) => x.readyState === 'live').length, chip: chip ? chip.textContent : null,
          btn: btn ? btn.getAttribute('aria-label') : null, btnOff: !!(btn && btn.disabled), lockbar: !!document.querySelector('[data-testid="qnote-recorder-lockbar"]'),
          failed: !!document.querySelector('[data-testid="qnote-start-failed"]'), id: Number((location.pathname.match(/notes\/(\d+)/) || [])[1]) || null };
      }, START);
      const until = async (fn, ms) => { const t0 = Date.now(); let s = null; while (Date.now() - t0 < ms) { s = await st(); if (s.id) made.add(s.id); if (fn(s)) return s; await sleep(150); } return s; };
      const fresh = async (path) => { await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' }); await sleep(2500); };
      const box = async (sel) => page.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const h = document.elementFromPoint(x, y);
        const label = [...e.querySelectorAll('span')].find((n) => n.textContent.trim() && n.getBoundingClientRect().width > 4);
        return { x, y, w: Math.round(r.width), h: Math.round(r.height), seen: !!h && (h === e || e.contains(h)), label: label ? label.textContent : null, inside: r.left >= 0 && r.right <= innerWidth }; }, sel);
      const openMenuItem = async (id) => { await page.waitForSelector('[data-testid="qnote-new"]', { visible: true, timeout: 20000 }); await page.click('[data-testid="qnote-new"]'); await sleep(400); await page.click(`[data-testid="${id}"]`); };
      const newNote = async (extra) => { const s = await api('POST', '/qnote/api/sessions', { business_id: biz, title: '[확인용] 녹음 켜기', capture_mode: 'microphone', meeting_languages: ['ko'], ...extra }); made.add(s.id); return s.id; };

      // V1 — 새 버전 안내가 뜬 상태에서 켠다. 새로고침되면 창의 표식(__sameDoc)이 사라지고 옛 잠금이 남아 다시 눌러도 거절된다
      await fresh('/notes');
      await page.evaluate(() => { window.__sameDoc = true; window.__newBuild = true; window.dispatchEvent(new Event('focus')); });
      await sleep(2000);
      await openMenuItem('qnote-quick-record');
      const v = await until((x) => x.status === 'recording' && x.bytes > 0, 12000);
      const same = await page.evaluate(() => window.__sameDoc === true);
      push('V1 새 버전 직후에도 한 번에 녹음(새로고침 없음)', same && v.status === 'recording' && v.locks === 1, { same, ...v });
      if (process.env.RECSTART_CASE === 'V1') continue;

      // Q1
      await fresh('/notes');
      await openMenuItem('qnote-quick-record');
      let s = await until((x) => x.status === 'recording' && x.bytes > 20000, 12000);
      push('Q1 «바로 받아쓰기» 한 번으로 녹음 · 소리가 감', s.status === 'recording' && s.open === 1 && s.bytes > 20000 && s.locks === 1, s);
      if (vp.name === '폰') {
        const b = await box('[data-testid="qnote-record-pause"]'); const e = await box('[data-testid="qnote-end"]'); const c = await box('[data-testid="qnote-settings"]');
        push('S1 녹음 중 버튼 44px · 글자 · 안 가림', [b, e, c].every((x) => x && x.h >= 44 && x.w >= 44 && x.seen && x.inside) && !!b.label, { b, e, c });
        if (process.env.RECSTART_SHOT) await page.screenshot({ path: `${process.env.RECSTART_SHOT}/rec.png` });
      }

      // P1 · R1
      for (const [id, name] of [['qnote-start-prepare', 'P1'], ['qnote-start-record', 'R1']]) {
        await fresh('/notes');
        await openMenuItem('qnote-new-offline');
        await sleep(700);
        const f = await box(`[data-testid="${id}"]`); const hint = await box('[data-testid="qnote-start-hint"]');
        push(`${name} 창 바닥 버튼·안내가 보인다`, !!f && f.seen && f.inside && f.h >= 42 && !!hint && hint.seen, { f, hint });
        if (!f) continue;
        if (process.env.RECSTART_SHOT) await page.screenshot({ path: `${process.env.RECSTART_SHOT}/modal-${vp.name}.png` });
        await page.click(`[data-testid="${id}"]`);
        if (name === 'P1') {
          await until((x) => x.id && x.btn, 10000); await sleep(2500); s = await st();
          push('P1 [준비만 해두기] → 준비 상태, 잠금·연결 0', !!s.id && !s.status && s.total === 0 && s.locks === 0 && !!s.btn && !s.btnOff, s);
          if (vp.name === '폰') { const b = await box('[data-testid="qnote-record-start"]'); push('S1 [받아쓰기 시작] 44px · 글자 · 안 가림', !!b && b.h >= 44 && b.w >= 44 && b.seen && b.inside && !!b.label, b); }
        } else {
          s = await until((x) => x.status === 'recording' && x.bytes > 0, 12000);
          push('R1 [받아쓰기 시작] → 바로 녹음', s.status === 'recording' && s.open === 1 && s.locks === 1, s);
        }
      }

      // T1 · T2 — 느린 잠금 + 연타(늦은 누름은 같은 자리에 떨어진다)
      await fresh(`/notes/${await newNote()}`);
      await until((x) => !!x.btn, 15000);
      const at = await page.evaluate((re) => { window.__lockDelay = 2000; const e = [...document.querySelectorAll('button')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0); const r = e.getBoundingClientRect(); return { x: r.right - 12, y: r.top + r.height / 2 }; }, START);
      const tap = () => (vp.hasTouch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      await tap(); await sleep(250);
      const mid = await st();
      push('T2 누르는 즉시 «시작하는 중» · 눌리지 않음', /시작하는 중|Starting/.test(mid.btn || '') && mid.btnOff, mid);
      if (process.env.RECSTART_SHOT) await page.screenshot({ path: `${process.env.RECSTART_SHOT}/starting-${vp.name}.png` });
      await sleep(500); await tap(); await sleep(1000); await tap();
      s = await until((x) => x.status === 'recording', 12000);
      await tap();   // 켜진 직후 처음 자리 — 폭에 따라 [중지] 나 [종료] 가 와 있다
      const p = await box('[data-testid="qnote-record-pause"]');
      if (p) { if (vp.hasTouch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); }   // 켜진 직후의 늦은 누름
      await sleep(3000); s = await st();
      push('T1 연타해도 녹음 하나로 계속 · 잠금 요청 1 · «다른 기기» 0', s.status === 'recording' && s.open === 1 && s.total === 1 && s.locks === 1 && s.mics === 1 && !s.lockbar, s);
      if (p) { const q = await box('[data-testid="qnote-record-pause"]'); if (q) await page.mouse.click(q.x, q.y); s = await until((x) => !x.status, 4000);
        push('T1 그 뒤 [중지] 는 듣는다', !s.status && s.mics === 0, s); }

      // L1 — 여는 중 떠나기
      const other = await newNote({ title: '[확인용] 녹음 켜기 옆 노트' });
      const mine = await newNote();
      await fresh(`/notes/${mine}`); await until((x) => !!x.btn, 15000);
      await page.evaluate((re) => { window.__lockDelay = 1500; [...document.querySelectorAll('button')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0).click(); }, START);
      await sleep(300);
      const left = await page.evaluate((id) => { const e = document.querySelector(`[data-qnote-session="${id}"]`); if (e) { e.click(); return true; } return false; }, other);
      await sleep(5000); s = await st();
      push('L1 여는 중 노트를 떠나면 마이크·연결 0', left && !s.status && s.open === 0 && s.mics === 0, { left, ...s });
      const lock = (await api('GET', `/qnote/api/sessions/${mine}`)).recorder_lock;
      push('L1 잠금도 돌려줬다', !(lock && lock.active), lock);

      // D1 — 마이크 거부
      await fresh(`/notes/${mine}`); await until((x) => !!x.btn, 15000);
      await page.evaluate((re) => { window.__denyMic = true; [...document.querySelectorAll('button')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0).click(); }, START);
      s = await until((x) => x.failed, 8000);
      const rb = await box('[data-testid="qnote-start-retry"]');
      push('D1 마이크 거부 → 녹음 아님 + 까닭 + 큰 버튼', s.failed && !s.status && !!rb && rb.h >= 44 && rb.seen && rb.inside, { ...s, rb });
      if (rb) { await page.evaluate(() => { window.__denyMic = false; }); await page.click('[data-testid="qnote-start-retry"]'); s = await until((x) => x.status === 'recording', 10000); push('D1 그 버튼으로 다시 켜진다', s.status === 'recording' && !s.failed, s); }
    } catch (e) {
      push('실행', false, e.message);
    } finally {
      try { await sleep(500); for (const id of made) await api('DELETE', `/qnote/api/sessions/${id}`); } catch { /* 이미 닫힘 */ }
      await browser.close();
    }
  }
  return results;
}

module.exports = { name: 'recstart', run };
