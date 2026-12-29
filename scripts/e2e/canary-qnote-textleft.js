#!/usr/bin/env node
// 카나리 — Q note 녹취 글의 왼쪽 시작 자리는 늘 같다 (2026-12-29 · Irene «글이 좌측 정렬에서 계속 뒤로 이동하는데 보기 너무 어려워. 좌측 위치는 변함없어야 해»)
//   ① 녹음 중(실제 말소리): 말하는 중 줄 · 확정된 문장 · 질문 카드 글의 왼쪽 x 가 1px 안에서 같다
//   ② 이름을 붙여도(짧은 이름·긴 이름) 글 x 는 그대로 — 화자 줄은 글 위에 있다 · ▾ 를 누르면 고르는 창이 화면 안에 뜬다
//   ③ 폰·태블릿·데스크탑 · 가로 넘침 0
//   노트는 스스로 만들고 끝에 지운다(STT 과금 1분 안팎). 글이 없으면 통과가 아니라 «미측정» 실패.
require('./lib/mem-slot');
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('/opt/planq/dev-backend/node_modules/puppeteer');
require('./lib/quiet-banners');
require('./lib/gate-header');
const { login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const SHOTS = process.env.SHOT_DIR || null;
// 질문 카드까지 나오게 질문 말소리 + 일반 말소리를 이어 붙인다(둘 다 같은 형식 · 머리 44바이트)
const pcm = (f) => fs.readFileSync(path.join(__dirname, 'fixtures/voice', f)).subarray(44);
function voiceFile() {
  const head = Buffer.from(fs.readFileSync(path.join(__dirname, 'fixtures/voice/orion-b.wav')).subarray(0, 44));
  const gap = Buffer.alloc(16000 * 2 * 2);
  const body = Buffer.concat([pcm('question-pricing.wav'), gap, pcm('orion-b.wav'), gap]);
  head.writeUInt32LE(36 + body.length, 4); head.writeUInt32LE(body.length, 40);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pq-left-')), 'v.wav'); fs.writeFileSync(f, Buffer.concat([head, body])); return f;
}
const VPS = [['폰', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['태블릿', { width: 820, height: 1180, isMobile: true, hasTouch: true }], ['데스크탑', { width: 1440, height: 900 }]];

// 보이는 글의 첫 줄 왼쪽 x — 상자가 아니라 글자를 잰다(상자는 여백·테두리를 숨긴다)
function probe() {
  const box = document.querySelector('[data-testid="qnote-transcript"]') || document.querySelector('[data-block-id]')?.parentElement;
  if (!box) return null;
  const left = (el) => { const r = document.createRange(); r.selectNodeContents(el); const c = [...r.getClientRects()].find((x) => x.width > 1); return c ? Math.round(c.left * 10) / 10 : null; };
  // 글 = 가장 긴 직접 글자를 가진 요소(이름·시각·배지가 아니라 본문)
  const body = (root) => {
    const q = root.querySelector('[data-q-text]') || root.querySelector('[data-speech-text]'); if (q) return q;
    return [...root.querySelectorAll('div')].map((d) => [d, [...d.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim().length]).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  };
  const blocks = [...document.querySelectorAll('[data-block-id]')].map((b) => { const t = body(b); return { id: b.dataset.blockId, q: !!b.querySelector('[data-q-text]') || b.hasAttribute('data-role-badge'), x: t ? left(t) : null, n: t ? t.textContent.trim().length : 0 }; }).filter((b) => b.n > 0);
  const lv = document.querySelector('[data-testid="qnote-live-typing"]'); const lt = lv && body(lv);
  return { blocks, live: lt && lt.textContent.trim() ? left(lt) : null, box: Math.round(box.getBoundingClientRect().left), overflow: document.documentElement.scrollWidth > innerWidth + 1 || box.scrollWidth > box.clientWidth + 1 };
}
const spread = (xs) => (xs.length ? Math.round((Math.max(...xs) - Math.min(...xs)) * 10) / 10 : null);

async function run() {
  const results = [];
  const push = (name, ok, extra = '') => { results.push({ name: `qnoteleft:${name}`, fail: ok ? 0 : 1, details: [String(extra).slice(0, 400)] }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${extra}`); };
  const WAV = voiceFile();
  const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000, args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`] });
  let page; let call; let sid;
  try {
    page = await browser.newPage(); page.setDefaultTimeout(30000);
    await page.setViewport(VPS[2][1]);
    await login(page);
    const tok = await page.evaluate(async (c) => (await (await fetch('/api/auth/login', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()).data.token,
      { email: process.env.E2E_EMAIL || 'health-check@planq.kr', password: process.env.E2E_PASSWORD || 'HealthCheck2026!' });
    call = (method, p, body) => page.evaluate(async (t, m, u, b) => { const r = await fetch(u, { method: m, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => null); return { status: r.status, data: j && j.data }; }, tok, method, p, body);
    const me = (await call('GET', '/api/auth/me')).data;
    const made = await call('POST', '/qnote/api/sessions', { business_id: Number(me.business_id || me.active_business_id), title: '[확인용] 글 시작 자리', meeting_languages: ['en'], capture_mode: 'microphone', participants: [{ name: '김' }, { name: 'Alexandra Montgomery' }] });
    sid = made.data?.id;
    if (!sid) { push('노트 만들기', false, JSON.stringify(made)); return results; }

    // ① 실제 녹음 — 0.2초마다 말하는 중 줄과 확정 글의 x 를 모은다
    await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(`[data-qnote-session="${sid}"]`); await sleep(1500);
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^(기록 시작|Start transcribing)$/i.test((b.getAttribute('aria-label') || '').trim()) && b.getBoundingClientRect().width > 0)?.click());
    const live = []; const fixed = []; let shot = false; let over = false; let cards = 0;
    for (let i = 0; i < 150; i++) {
      await sleep(200);
      const p = await page.evaluate(probe); if (!p) continue;
      if (p.live != null) live.push(p.live);
      if (p.live != null && p.blocks.length && !shot && SHOTS) { shot = true; await page.screenshot({ path: path.join(SHOTS, 'note-live-1440.png') }); }
      over = over || p.overflow; cards += p.blocks.filter((b) => b.q).length; fixed.push(...p.blocks.map((b) => b.x));
    }
    push('① 녹음 중 — 말하는 중 줄과 확정 문장의 글 x 가 같음', live.length > 0 && fixed.length > 0 && spread([...live, ...fixed]) <= 1, `말하는 중 ${live.length}번 ${[...new Set(live)]} · 확정 ${[...new Set(fixed)]} · 차이 ${spread([...live, ...fixed])}px${live.length && fixed.length ? '' : ' · 미측정'}`);
    push('① 질문 카드도 쟀다(0 이면 미측정)', cards > 0, `카드 표본 ${cards}`);
    push('① 녹음 중 가로 넘침 없음', !over);
    await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /^(중지|Pause)$/.test((b.getAttribute('aria-label') || '').trim()) && b.getBoundingClientRect().width > 0)?.click());
    await sleep(3000);

    // ② 이름 붙이기 — 문장마다 다른 이름
    const det = (await call('GET', `/qnote/api/sessions/${sid}`)).data;
    const utts = det?.utterances || [];
    const named = [];
    for (const [i, name] of [[0, '김'], [1, 'Alexandra Montgomery']]) if (utts[i]) named.push((await call('POST', `/qnote/api/sessions/${sid}/utterances/${utts[i].id}/reassign-speaker`, { participant_name: name })).status);
    // ③ 세 폭
    for (const [label, vp] of VPS) {
      await page.setViewport(vp);
      await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-block-id]').catch(() => null); await sleep(1500);
      const p = await page.evaluate(probe);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `note-${vp.width}.png`) });
      const xs = (p?.blocks || []).map((b) => b.x); const text = await page.evaluate(() => document.querySelector('[data-testid="qnote-transcript"]')?.innerText || '');
      const seenNames = /김/.test(text) && /Alexandra Montgomery/.test(text);
      push(`②③ [${label}] 이름이 달라도 글 x 가 같음 · 넘침 없음`, xs.length >= 2 && seenNames && spread(xs) <= 1 && !p.overflow, `글 ${xs.length}개(카드 ${(p?.blocks || []).filter((b) => b.q).length}) x ${[...new Set(xs)]} · 이름 보임 ${seenNames}(${named}) · 넘침 ${p?.overflow}`);
      const pop = await page.evaluate(async () => {
        const b = [...document.querySelectorAll('[data-block-id] button')].find((x) => x.textContent.trim() === '▾'); if (!b) return null;
        b.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 600));
        const before = document.querySelectorAll('body *').length; b.click(); await new Promise((r) => setTimeout(r, 700));
        const el = [...document.querySelectorAll('body > div')].reverse().find((d) => getComputedStyle(d).position === 'fixed' && d.getBoundingClientRect().height > 40 && /김|Alexandra/.test(d.innerText));
        const r = el?.getBoundingClientRect(); return { grew: document.querySelectorAll('body *').length > before, inside: !!r && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
      });
      push(`② [${label}] ▾ → 고르는 창이 화면 안에`, !!pop && pop.grew && pop.inside, JSON.stringify(pop));
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `note-${vp.width}-pop.png`) });
    }
  } catch (e) { push('실행', false, e.stack || e.message); } finally {
    if (sid && call) { const d = await call('DELETE', `/qnote/api/sessions/${sid}`).catch(() => null); push('시험 노트 지움', d?.status === 200, d?.status); }
    await browser.close(); fs.rmSync(path.dirname(WAV), { recursive: true, force: true });
  }
  return results;
}
module.exports = { run, name: 'canary-qnote-textleft' };
if (require.main === module) run().then((r) => process.exit(r.some((x) => x.fail) ? 1 : 0)).catch((e) => { console.error(e); process.exit(2); });
