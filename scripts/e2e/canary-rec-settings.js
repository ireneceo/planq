// scripts/e2e/canary-rec-settings.js — Q note 녹음 중 설정 변경이 녹음에 먹는가 (2026-12-23 Irene «녹음할때 중간에 설정 바꾸면 적용이 안되는데»)
//   가짜 마이크에 실제 말소리를 흘린다 — STT 과금 1분 안팎.
//     L1 설정 창에서 받아쓰기 언어를 바꿔 저장 → 누르지 않아도 녹음이 이어지고, 저장한 값·새 연결이 새 언어
//     E1 회의 안내를 비우고 저장 → 다시 읽어도 비어 있다(전엔 되살아났다)
//     K1 다른 창(API)에서 어휘를 3번 잇따라 저장 → 연결 교체는 **1번**
//     T1 다른 창에서 번역만 켬 → 연결 교체 0 · 서버는 새 설정을 읽음
//     N1 대조: 제목만 바꾸면 아무 일도 없다
//     C1·C2·R1 녹음 연결을 새로 열어도(언어 저장·어휘 저장·멈췄다 이어하기) 문장 시각이 00:00 으로 되감기지 않는다 (2026-12-24)
//     G1 문장이 0개일 때 언어를 저장해도 왼쪽 목록 줄은 «녹음 중» 그대로 (2026-12-24 · 말소리 없는 마이크)
require('./lib/mem-slot');
require('./lib/quiet-banners');
require('./lib/gate-header');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
const { login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const WAV = '/opt/planq/scripts/e2e/fixtures/voice/orion-b.wav';
const CREDS = { email: process.env.E2E_EMAIL || 'health-check@planq.kr', password: process.env.E2E_PASSWORD || 'HealthCheck2026!' };

const START = /^(받아쓰기 시작|받아쓰기 이어하기|Start transcribing|Resume transcribing)$/i.source;
async function clickStart(page) {
  await page.waitForFunction((re) => [...document.querySelectorAll('button')].some((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0 && !x.disabled), { timeout: 20000 }, START);
  await page.evaluate((re) => [...document.querySelectorAll('button')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0 && !x.disabled).click(), START);
}

/** G1 — 말소리 없는 마이크(크롬 기본 삑 소리)로 «문장 0개» 를 확실히 만든다. 목록 줄 글자를 읽는다. */
async function runBadge(push) {
  const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  let api = null; let sid = null;
  try {
    await browser.defaultBrowserContext().overridePermissions(BASE, ['microphone']);
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await login(page);
    const tok = await page.evaluate(async (c) => (await (await fetch('/api/auth/login', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()).data.token, CREDS);
    api = (method, path, body) => page.evaluate(async (t, m, p, b) => {
      const r = await fetch(p, { method: m, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
      const j = await r.json().catch(() => null); return j && (j.data || j);
    }, tok, method, path, body || null);
    const me = await api('GET', '/api/auth/me');
    const TITLE = `[확인용] 목록 배지 ${Date.now() % 100000}`;
    sid = (await api('POST', '/qnote/api/sessions', { business_id: Number(me.business_id), title: TITLE, capture_mode: 'microphone', meeting_languages: ['ko'] })).id;
    // 제목이 든 목록 줄(제목·상태가 같이 든 가장 작은 상자)의 상태 글자
    const badge = () => page.evaluate((title) => {
      const list = document.querySelector('[data-testid="qnote-list"]');
      const re = /(받아쓰는 중|일시 중지|준비됨|Transcribing|Paused|Ready|Prepared)/;
      let el = list && [...list.querySelectorAll('*')].find((x) => !x.children.length && x.textContent.trim() === title);
      while (el && el !== list) { const m = el.innerText.replace(title, '').match(re); if (m) return m[1]; el = el.parentElement; }
      return null;
    }, TITLE);
    const LIVE = /^(받아쓰는 중|Transcribing)$/;
    await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await clickStart(page);
    await page.waitForFunction(() => window.__pqRecorder && (window.__pqRecorder.state() || {}).status === 'recording', { timeout: 15000 });
    await sleep(2500);
    const b0 = await badge();
    const n0 = ((await api('GET', `/qnote/api/sessions/${sid}`)).utterances || []).length;
    push('G1 저장 전 — 녹음 중 · 문장 0개', LIVE.test(b0 || '') && n0 === 0, { badge: b0, utterances: n0 });
    await page.click('[data-testid="qnote-settings"]');
    const box = await page.waitForSelector('[data-testid="qnote-start-langs-single"] input[role="combobox"]');
    await sleep(1200);
    await box.click(); await page.keyboard.type('English'); await sleep(300); await page.keyboard.press('Enter');
    await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => /^(저장|Save)$/.test(b.innerText.trim())).click());
    const seen = [];
    for (let i = 0; i < 14; i++) { await sleep(1000); seen.push(await badge()); }
    const d = await api('GET', `/qnote/api/sessions/${sid}`);
    push('G1 문장 0개에서 언어 저장 뒤 14초 — 목록 줄이 줄곧 «녹음 중»', seen.every((x) => LIVE.test(x || '')) && JSON.stringify(d.meeting_languages) === '["en"]' && (d.utterances || []).length === 0,
      { seen, langs: d.meeting_languages, utterances: (d.utterances || []).length });
    if (process.env.SHOT_BADGE) await page.screenshot({ path: process.env.SHOT_BADGE });
    await page.click('[data-testid="qnote-record-pause"]');
    await sleep(4000);
    const b2 = await badge();
    push('G1 멈추면 «녹음 중» 이 남지 않는다', !!b2 && !LIVE.test(b2), { badge: b2 });
  } catch (e) {
    push('G1 오류', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    if (sid && api) await api('DELETE', `/qnote/api/sessions/${sid}`).catch(() => null);
    await browser.close().catch(() => null);
  }
}

async function run() {
  const results = [];
  const push = (name, ok, detail) => results.push({ name: `recsettings:${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : [JSON.stringify(detail)] });
  const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${WAV}`, '--autoplay-policy=no-user-gesture-required'] });
  let api = null; let sid = null;
  try {
    await browser.defaultBrowserContext().overridePermissions(BASE, ['microphone']);
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    // 녹음 연결을 센다 — 몇 번 새로 열렸나 · 서버가 보낸 settings_reloaded
    await page.evaluateOnNewDocument(() => {
      window.__ws = []; window.__reloads = [];
      const W = window.WebSocket;
      window.WebSocket = class extends W {
        constructor(u, p) {
          super(u, p);
          if (String(u).includes('/ws/live')) {
            const rec = { lang: null, fin: [], bytes: 0 }; this.__rec = rec; window.__ws.push(rec);
            this.addEventListener('message', (m) => { try { const d = JSON.parse(m.data); if (d.type === 'ready') rec.lang = d.language; if (d.type === 'finalized') rec.fin.push({ id: d.utterance_id, start: d.start, end: d.end }); if (d.type === 'settings_reloaded') window.__reloads.push(d.needs_restart); } catch { /* */ } });
          }
        }
        send(d) { if (this.__rec && d && d.byteLength) this.__rec.bytes += d.byteLength; return super.send(d); }
      };
    });
    await login(page);
    const tok = await page.evaluate(async (c) => (await (await fetch('/api/auth/login', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()).data.token, CREDS);
    api = (method, path, body) => page.evaluate(async (t, m, p, b) => {
      const r = await fetch(p, { method: m, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
      const j = await r.json().catch(() => null); return j && (j.data || j);
    }, tok, method, path, body || null);
    const me = await api('GET', '/api/auth/me');
    sid = (await api('POST', '/qnote/api/sessions', { business_id: Number(me.business_id), title: '[확인용] 녹음 중 설정', capture_mode: 'microphone', meeting_languages: ['ko'], brief: '지울 안내' })).id;
    const st = () => page.evaluate(() => ({ status: (window.__pqRecorder && window.__pqRecorder.state() || {}).status || null, conns: window.__ws.map((x) => x.lang), reloads: window.__reloads.slice(),
      paused: !!document.querySelector('[data-testid="qnote-settings-restart"]') }));
    const until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await st(); if (fn(s)) return s; await sleep(200); } return st(); };
    const utts = async () => ((await api('GET', `/qnote/api/sessions/${sid}`)).utterances || []).slice().sort((a, b) => a.id - b.id);
    const words = async () => (await utts()).length;
    // 새 연결의 첫 문장이 «앞 연결들로 보낸 소리 길이» 보다 뒤인가(앞 연결에 문장이 0개여도 잰다) — 어느 연결이 보낸 문장인지는 finalized 를 받은 연결로 가른다(늦게 저장된 앞 문장에 속지 않게)
    const seam = async (to) => {
      const conns = await page.evaluate(() => window.__ws.map((x) => ({ fin: x.fin, sec: x.bytes / 32000 })));
      const b = (conns[to] || { fin: [] }).fin;
      const sentBefore = conns.slice(0, to).reduce((n, x) => n + x.sec, 0); const first = b.length ? b[0].start : null;
      const lastEnd = Math.max(0, ...conns.slice(0, to).flatMap((x) => x.fin.map((f) => f.end)));
      const saved = new Map((await utts()).map((u) => [u.id, u.start_time]));
      const same = b.every((x) => Math.abs((saved.get(x.id) ?? -1) - x.start) < 0.01);
      return { ok: sentBefore > 2 && first != null && first >= sentBefore - 1 && first >= lastEnd - 0.5 && same, sentBefore, lastEnd, first, same, n: b.length };
    };
    const waitFin = async (idx, n, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await page.evaluate((i) => (window.__ws[i] ? window.__ws[i].fin.length : 0), idx)) >= n) return; await sleep(500); } };

    await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await clickStart(page);
    let s = await until((x) => x.status === 'recording' && x.conns[0], 15000);
    push('녹음 시작(ko)', s.status === 'recording' && s.conns.length === 1 && s.conns[0] === 'ko', s);
    await sleep(3000);

    // L1 · E1 — 설정 창에서 언어 바꾸고 안내 비워 저장
    await page.click('[data-testid="qnote-settings"]');
    await page.waitForSelector('[data-testid="qnote-start-langs-single"], [data-testid="qnote-start-langs"]');
    await sleep(1200);
    const single = await page.$('[data-testid="qnote-start-langs-single"] input[role="combobox"]');
    push('설정 창 언어 칸', !!single, 'single 칸 없음');
    await single.click(); await page.keyboard.type('English'); await sleep(300); await page.keyboard.press('Enter');
    // 안내 칸은 접힌 카드 안 — 접힌 카드를 다 펼친다
    await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button[aria-expanded="false"]')].forEach((b) => b.click()));
    await sleep(400);
    const cleared = await page.evaluate(() => {
      const ta = [...document.querySelectorAll('[role="dialog"] textarea')].find((x) => x.value === '지울 안내');
      if (!ta) return false;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ''); ta.dispatchEvent(new Event('input', { bubbles: true })); return true;
    });
    const t0 = Date.now();
    await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => /^(저장|Save)$/.test(b.innerText.trim())).click());
    s = await until((x) => x.conns.length >= 2 && x.conns[1] && x.status === 'recording', 15000);
    const took = Date.now() - t0;
    push('L1 누르지 않아도 새 언어로 이어 녹음', s.status === 'recording' && s.conns.length === 2 && s.conns[1] === 'en' && !s.paused, { ...s, took });
    push('L1 창이 닫혔다', !(await page.$('[data-testid="qnote-edit-recording-hint"]')), '창이 남음');
    let d = await api('GET', `/qnote/api/sessions/${sid}`);
    push('L1 저장값 = en', JSON.stringify(d.meeting_languages) === '["en"]', d.meeting_languages);
    push('E1 비운 안내가 빈 채로 남는다', !cleared ? false : !d.brief, { cleared, brief: d.brief });
    const w0 = await words(); await sleep(9000);
    push('L1 이어진 녹음이 실제로 받아 적는다', (await words()) > w0, { before: w0, after: await words() });
    const c1 = await seam(1);
    push('C1 언어를 바꾼 뒤 문장 시각이 앞 문장보다 뒤', c1.ok, c1);
    s = await st();
    push('L1 연결 교체 1번뿐', s.conns.length === 2, s);

    // K1 — 다른 창에서 어휘 3번
    for (const k of [['Orion'], ['Orion', 'Vega'], ['Orion', 'Vega', 'Lyra']]) { await api('PUT', `/qnote/api/sessions/${sid}`, { keywords: k }); await sleep(500); }
    s = await until((x) => x.conns.length >= 3 && x.conns[2] && x.status === 'recording', 12000);
    await sleep(3500); s = await st();
    push('K1 다른 창에서 넣은 어휘 — 연결 교체 1번', s.conns.length === 3 && s.status === 'recording', s);

    // T1 · N1
    const r0 = s.reloads.length;
    await api('PUT', `/qnote/api/sessions/${sid}`, { title: '[확인용] 녹음 중 설정 2' }); await sleep(1500);
    push('N1 제목만 바꾸면 신호 0', (await st()).reloads.length === r0, await st());
    await api('PUT', `/qnote/api/sessions/${sid}`, { translate_enabled: true, translation_language: 'ko' });
    s = await until((x) => x.reloads.length > r0, 5000);
    push('T1 다른 창에서 켠 번역 — 바로 읽고 연결은 그대로', s.reloads.length === r0 + 1 && s.reloads[r0] === false && s.conns.length === 3 && s.status === 'recording', s);
    // C2 · R1 — 어휘로 갈아 끼운 연결 · 멈췄다 «녹음 이어하기»
    await waitFin(2, 1, 20000);
    const c2 = await seam(2);
    push('C2 어휘 때문에 갈아 끼운 뒤에도 시각이 이어진다', c2.ok, c2);
    await page.click('[data-testid="qnote-record-pause"]');
    await sleep(3000);
    await clickStart(page);
    s = await until((x) => x.conns.length >= 4 && x.conns[3] && x.status === 'recording', 15000);
    await waitFin(3, 1, 25000);
    const r1 = await seam(3);
    push('R1 멈췄다 이어 녹음해도 시각이 이어진다', r1.ok, r1);
    // 화면 — 문장 블록의 시각이 뒤로 가지 않는다
    const shown = await page.evaluate(() => {
      const g = {};
      for (const x of document.querySelectorAll('span,div,time')) {
        if (x.children.length || !/^\d{1,2}:\d{2}$/.test(x.textContent.trim()) || !x.getBoundingClientRect().width || x.closest('[data-testid="qnote-list"]')) continue;
        const [m, z] = x.textContent.trim().split(':').map(Number); (g[x.className] = g[x.className] || []).push(m * 60 + z);
      }
      return Object.values(g).sort((a, b) => b.length - a.length)[0] || [];   // 문장 시각 = 같은 모양이 가장 많은 묶음
    });
    push('R1 화면의 문장 시각이 되감기지 않는다', shown.length >= 3 && shown.every((x, i) => !i || x >= shown[i - 1]), shown);
    if (process.env.DBG) console.log('  shown', JSON.stringify(shown), JSON.stringify(await page.evaluate(() => window.__ws)));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    console.log(`  (언어 저장 → 새 연결 준비 ${took}ms)`);
  } catch (e) {
    results.push({ name: 'recsettings:error', fail: 1, fatal: 1, details: [String((e && e.stack) || e).slice(0, 400)] });
  } finally {
    if (sid && api) await api('DELETE', `/qnote/api/sessions/${sid}`).catch(() => null);
    await browser.close().catch(() => null);
  }
  await runBadge(push);
  return results;
}

module.exports = { name: 'recsettings', run };
if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}${x.details.length ? '\n     ' + x.details.join('\n     ') : ''}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[recsettings] ${r.length - f}/${r.length} 통과`); process.exit(f ? 1 : 0);
  });
}
