// scripts/e2e/canary-rec-settings.js — Q note 녹음 중 설정 변경이 녹음에 먹는가 (2026-12-23 Irene «녹음할때 중간에 설정 바꾸면 적용이 안되는데»)
//   가짜 마이크에 실제 말소리를 흘린다 — STT 과금 1분 안팎.
//     L1 설정 창에서 받아쓰기 언어를 바꿔 저장 → 누르지 않아도 녹음이 이어지고, 저장한 값·새 연결이 새 언어
//     E1 회의 안내를 비우고 저장 → 다시 읽어도 비어 있다(전엔 되살아났다)
//     K1 다른 창(API)에서 어휘를 3번 잇따라 저장 → 연결 교체는 **1번**
//     T1 다른 창에서 번역만 켬 → 연결 교체 0 · 서버는 새 설정을 읽음
//     N1 대조: 제목만 바꾸면 아무 일도 없다
require('./lib/mem-slot');
require('./lib/quiet-banners');
require('./lib/gate-header');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
const { login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const WAV = '/opt/planq/scripts/e2e/fixtures/voice/orion-b.wav';
const CREDS = { email: process.env.E2E_EMAIL || 'health-check@planq.kr', password: process.env.E2E_PASSWORD || 'HealthCheck2026!' };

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
            const rec = { lang: null }; window.__ws.push(rec);
            this.addEventListener('message', (m) => { try { const d = JSON.parse(m.data); if (d.type === 'ready') rec.lang = d.language; if (d.type === 'settings_reloaded') window.__reloads.push(d.needs_restart); } catch { /* */ } });
          }
        }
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
    const words = async () => { const d = await api('GET', `/qnote/api/sessions/${sid}`); return (d.utterances || []).length; };

    await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    const START = /^(녹음 시작|녹음 이어하기|Start recording|Resume recording)$/i.source;
    await page.waitForFunction((re) => [...document.querySelectorAll('button')].some((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0 && !x.disabled), { timeout: 20000 }, START);
    await page.evaluate((re) => [...document.querySelectorAll('button')].find((x) => new RegExp(re, 'i').test((x.getAttribute('aria-label') || '').trim()) && x.getBoundingClientRect().width > 0 && !x.disabled).click(), START);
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
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    console.log(`  (언어 저장 → 새 연결 준비 ${took}ms)`);
  } catch (e) {
    results.push({ name: 'recsettings:error', fail: 1, fatal: 1, details: [String((e && e.stack) || e).slice(0, 400)] });
  } finally {
    if (sid && api) await api('DELETE', `/qnote/api/sessions/${sid}`).catch(() => null);
    await browser.close().catch(() => null);
  }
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
