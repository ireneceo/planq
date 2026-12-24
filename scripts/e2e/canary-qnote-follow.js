// scripts/e2e/canary-qnote-follow.js — 녹음 중 녹취 «맨 끝 따라가기» + «맨 아래로» 단추 (2026-12-24 · Fable 설계)
//   Irene: «녹음하는 텍스트가 쳐지는게 내가 뭘 하면 그냥 가려지잖아. 맨 끝에 고정 안되고 … 다시 맨 끝을 보게 도와주는 임시 버튼»
//   가짜 마이크에 실제 말소리를 흘려 실제로 녹음한다(STT 과금 폭마다 40초 안팎). 만든 노트는 끝에 지운다.
//     0 녹음하며 글이 쌓이는 동안 바닥에 붙어 있다          a 입력줄 위 묶음이 커져 상자가 줄어도 붙어 있다
//     b 화면 높이가 줄어도(폰 키보드 자리) 붙어 있다          d 위로 올리면 단추가 보이고(가려지지 않음) 새 말이 와도 안 끌려간다 · 빨간 점
//     e 단추 → 바닥 · 단추 사라짐 · 다음 글도 따라간다        h 끝난 노트에는 단추가 없다
//     N(대조군) 크기 감시를 끄면 a 가 빨강이 된다
//   FOLLOW_ONLY=폰 처럼 폭을 고를 수 있다.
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
].filter((v) => !process.env.FOLLOW_ONLY || process.env.FOLLOW_ONLY === v.name);

/** 녹취 상자·단추 상태. 길이를 채우려고 화면 안에 빈 높이를 더한다(말소리만으로는 상자를 못 넘긴다) */
function look() {
  const el = document.querySelector('[data-testid="qnote-transcript"]');
  const b = document.querySelector('[data-testid="qnote-jump-bottom"]');
  let seen = false; let h = 0;
  if (b) { const r = b.getBoundingClientRect(); h = Math.round(r.height); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); seen = !!x && (x === b || b.contains(x)); }
  return { dist: el ? Math.round(el.scrollHeight - el.scrollTop - el.clientHeight) : null, top: el ? Math.round(el.scrollTop) : null, box: el ? el.clientHeight : null, over: el ? el.scrollHeight - el.clientHeight : null,
    btn: !!b, seen, h, isNew: b ? b.getAttribute('data-new') : null, text: b ? b.innerText.trim() : '', blocks: document.querySelectorAll('[data-block-id]').length,
    chars: el ? el.innerText.length : 0, status: ((window.__pqRecorder && window.__pqRecorder.state()) || {}).status || null };
}

async function one(vp, control) {
  const results = [];
  const push = (name, ok, d) => results.push({ name: `qnotefollow:${vp.name}/${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : [JSON.stringify(d)] });
  const browser = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${WAV}`] });
  let api = null; let sid = null;
  try {
    await browser.defaultBrowserContext().overridePermissions(BASE, ['microphone']);
    const page = await browser.newPage();
    page.on('dialog', (d) => { d.accept().catch(() => {}); });
    await page.setViewport(vp);
    if (control) await page.evaluateOnNewDocument(() => { const R = window.ResizeObserver; window.ResizeObserver = class extends R { observe(e, o) { if (e.getAttribute && (e.getAttribute('data-testid') === 'qnote-transcript' || (e.parentElement && e.parentElement.getAttribute('data-testid') === 'qnote-transcript'))) return; super.observe(e, o); } }; });
    await login(page);
    api = await page.evaluateHandle(async (c) => (await (await fetch('/api/auth/login', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()).data.token, CREDS);
    const call = (m, p, b) => page.evaluate(async (t, mm, pp, bb) => { const r = await fetch(pp, { method: mm, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: bb ? JSON.stringify(bb) : undefined }); const j = await r.json().catch(() => null); return j && (j.data || j); }, api, m, p, b || null);
    api.call = call;
    const biz = Number((await call('GET', '/api/auth/me')).business_id);
    sid = (await call('POST', '/qnote/api/sessions', { business_id: biz, title: '[확인용] 맨 끝 따라가기', capture_mode: 'microphone', meeting_languages: ['en'], my_role: 'answer' })).id;
    await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="qnote-record-start"]', { visible: true, timeout: 20000 });
    await page.click('[data-testid="qnote-record-start"]');
    const until = async (fn, ms) => { const t0 = Date.now(); let s = null; while (Date.now() - t0 < ms) { s = await page.evaluate(look); if (fn(s)) return s; await sleep(200); } return s; };
    await until((s) => s.status === 'recording' && s.blocks >= 1, 25000);
    // 상자를 넘기도록 앞에 빈 높이를 더한다 — 내용이 커지는 것이므로 따라가기가 붙어야 한다
    await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'flex:none;height:1600px'; d.id = '__pad'; document.querySelector('[data-testid="qnote-transcript"]').firstElementChild.prepend(d); });
    await sleep(500);
    let s = await page.evaluate(look);
    if (!control) push('0 글이 상자를 넘어도 맨 끝에 붙어 있다 · 단추 없음', s.over > 300 && s.dist <= 4 && !s.btn, s);
    // a. 입력줄 위에 무언가 커짐(내 질문 묶음 자리) → 상자가 작아진다
    const box0 = s.box;
    await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'height:180px;flex:none'; d.id = '__panel'; document.querySelector('[data-testid="qnote-ask-dock"]').prepend(d); });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    s = await page.evaluate(look);
    if (control) {
      push('N 대조군 — 크기 감시를 끄면 맨 끝이 가려진다', box0 - s.box > 100 && s.dist > 100, s);
      return results;
    }
    push('a 아래 묶음이 커져 상자가 줄어도 맨 끝', box0 - s.box > 100 && s.dist <= 4, { box0, ...s });
    await page.evaluate(() => document.getElementById('__panel').remove());
    // b. 폰 키보드 자리만큼 화면이 줄어듦
    await page.setViewport({ ...vp, height: vp.height - 300 }); await sleep(500);
    s = await page.evaluate(look);
    push('b 화면 높이가 300 줄어도 맨 끝', s.dist <= 4, s);
    await page.setViewport(vp); await sleep(400);
    // d. 사용자가 위로 올림
    await page.evaluate(() => { document.querySelector('[data-testid="qnote-transcript"]').scrollTop -= 300; }); await sleep(300);
    s = await page.evaluate(look);
    push(`d 위로 올리면 «맨 아래로» 단추 · 가려지지 않음${vp.width <= 640 ? ' · 44px' : ''}`, s.btn && s.seen && s.dist > 200 && s.h >= (vp.width <= 640 ? 44 : 36), s);
    const top0 = s.top;
    const s2 = await until((x) => x.isNew === '1', 25000);
    push('d 새 말이 와도 보던 자리 그대로 · «새 내용 보기»', s2.isNew === '1' && Math.abs(s2.top - top0) <= 2 && s2.text === '새 내용 보기', { top0, ...s2 });
    await page.screenshot({ path: `/tmp/qnote-follow-${vp.width}.png` }).catch(() => null);
    // e. 단추
    await page.click('[data-testid="qnote-jump-bottom"]'); await sleep(300);
    s = await page.evaluate(look);
    push('e 단추 → 맨 끝 · 단추 사라짐', s.dist <= 4 && !s.btn, s);
    const c0 = s.chars;
    const s3 = await until((x) => x.chars > c0 + 15, 25000);
    push('e 다음 글도 따라간다', s3.chars > c0 + 15 && s3.dist <= 4, { c0, ...s3 });
    // h. 끝난 노트
    await call('PUT', `/qnote/api/sessions/${sid}`, { status: 'completed' });
    await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' }); await sleep(3000);
    s = await page.evaluate(look);
    push('h 끝난 노트에는 단추 없음', !s.btn, s);
  } catch (e) { push('실행', false, String((e && e.stack) || e)); } finally {
    if (sid && api && api.call) await api.call('DELETE', `/qnote/api/sessions/${sid}`).catch(() => null);
    await browser.close().catch(() => {});
  }
  return results;
}

async function run() {
  const out = [];
  for (const vp of VPS) out.push(...await one(vp, false));
  out.push(...await one(VPS[VPS.length - 1], true));
  return out;
}

module.exports = { name: 'qnotefollow', run };
