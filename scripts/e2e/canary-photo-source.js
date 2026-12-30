#!/usr/bin/env node
// 카나리 — 첨부 사진 마무리 (2026-12-30)
//   ① 문의·피드백: 폰 사진(4MB+)을 넣으면 거절하지 않고 1MB 아래 JPEG 로 줄여 담고 그대로 보낸다 · 줄이는 동안 [보내기] 꺼짐
//   ② 안드로이드 앱: 명함 사진·Cue 질문에서 [사진 찍기] 를 고를 수 있고 카메라 칸이 열린다
//   ③ 대조군: 폰 브라우저·옛 안드로이드 앱(PresenceCheck 없음)은 고르는 창 없이 종전대로 바로 연다
//   보내기·명함 읽기 요청은 가로챈다(피드백 접수·AI 호출 0).
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('/opt/planq/dev-backend/node_modules/sharp');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const SHOTS = process.env.SHOT_DIR || null;
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const code = (next) => { const p = b64u(JSON.stringify({ as: 'owner', scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next })); return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`; };
const results = [];
const ok = (name, cond, extra = '') => { results.push({ name, fail: cond ? 0 : 1, details: [String(extra).slice(0, 300)] }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };
const tid = (x) => `[data-testid="${x}"]`;

function appStub(hasNew) {
  const m = (n) => ({ name: n, rtype: 'promise' });
  const headers = [{ name: 'App', methods: [{ name: 'addListener' }, m('removeAllListeners'), m('getInfo'), m('getLaunchUrl')] }];
  if (hasNew) headers.push({ name: 'PresenceCheck', methods: [m('getInfo'), m('configure'), m('clear')] });
  window.Capacitor = { PluginHeaders: headers, nativePromise: () => Promise.resolve({}), nativeCallback: () => String(Math.random()) };
  window.androidBridge = { postMessage() {} };
}
async function open(next, stub) {
  const { browser, page } = await b.launch();
  await page.setViewport(PHONE);
  if (stub !== undefined) await page.evaluateOnNewDocument(appStub, stub);
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('planq:card-read-consent:15', '1'); } catch { /* */ } });
  const sent = []; const card = [];
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    const u = r.url(); const reply = (d) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
    if (r.method() === 'POST' && /\/api\/feedback$/.test(u)) { sent.push(r.postData() || ''); return reply({ success: true, data: { id: 0 } }); }
    if (/\/card-read$/.test(u)) { card.push(1); return reply({ success: false, message: 'image_unreadable' }); }
    return r.continue();
  });
  await page.goto(`${BASE}/dev-login#code=${code(next)}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction((n) => location.pathname === n, { timeout: 30000 }, next);
  await b.sleep(3500);
  return { browser, page, sent, card };
}
const visible = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return null;
  const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { hit: !!hit && (hit === el || el.contains(hit)), h: Math.round(r.height), inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
}, sel);
const tap = (page, sel) => page.$eval(sel, (e) => e.click());
const chooser = async (page, fn) => { const [fc] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }).catch(() => null), fn()]); return fc; };
const openForm = (page, kind) => page.evaluate((k) => window.dispatchEvent(new CustomEvent('planq:feedback-open', { detail: { kind: k } })), kind);
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); };

async function run() {
  results.length = 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pq-src-'));
  const big = path.join(dir, 'IMG_1.jpg'); const small = path.join(dir, 'small.png');
  const W = 2400, H = 1800;
  await sharp(crypto.randomBytes(W * H * 3), { raw: { width: W, height: H, channels: 3 } }).blur(0.6).jpeg({ quality: 92 }).toFile(big);
  await sharp({ create: { width: 40, height: 40, channels: 3, background: '#14B8A6' } }).png().toFile(small);
  const mb = fs.statSync(big).size;
  try {
    // ①
    if (!process.env.PHOTO_ONLY_APP) {
      const o = await open('/me/feedback'); const { page } = o;
      try {
        ok('시험 사진이 1MB 를 넘음(대조)', mb > 1024 * 1024, `${mb}`);
        for (const kind of ['feedback', 'inquiry']) {
          o.sent.length = 0;
          await openForm(page, kind); await page.waitForSelector(tid('attach-pick'), { timeout: 10000 }); await b.sleep(600);
          await page.evaluate(() => { const ta = [...document.querySelectorAll('[data-testid="qhelper-drawer"] textarea')].pop(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, '[확인용] 사진 줄이기 시험'); ta.dispatchEvent(new Event('input', { bubbles: true })); });
          ok(`[${kind}] [사진 찍기] 도 있음`, !!(await page.$(tid('attach-camera'))));
          await (await chooser(page, () => tap(page, tid('attach-pick')))).accept([big, small]);
          await page.waitForFunction(() => /IMG_1\.jpg/.test(document.querySelector('[data-testid="qhelper-drawer"]')?.innerText || ''), { timeout: 20000 });
          await shot(page, `feedback-${kind}`);
          await page.evaluate(() => { const btn = [...document.querySelectorAll('[data-testid="qhelper-drawer"] button')].filter((x) => /보내기|제출|Send|Submit/.test(x.textContent)).pop(); btn.click(); });
          for (let i = 0; i < 20 && !o.sent.length; i++) await b.sleep(300);
          const at = o.sent.length ? JSON.parse(o.sent[0]).attachments || [] : [];
          const bufs = at.map((a) => Buffer.from(a.dataUrl.split(',')[1], 'base64'));
          const meta = await Promise.all(bufs.map((x) => sharp(x).metadata()));
          const i = at.findIndex((a) => a.name === 'IMG_1.jpg');
          ok(`[${kind}] 보낸 사진 2장 · 큰 것은 1MB 아래 JPEG`, at.length === 2 && i >= 0 && bufs[i].length <= 1024 * 1024 && meta[i].format === 'jpeg' && meta[i].width >= 900, JSON.stringify(at.map((a, k) => [a.name, bufs[k].length, meta[k].width])));
          await b.sleep(800);
        }
      } finally { await o.browser.close(); }
    }
    // ② ③
    for (const [label, stub, ask] of [['안드로이드 새 앱', true, true], ['안드로이드 옛 앱(대조)', false, false], ['폰 브라우저(대조)', undefined, false]]) {
      const o = await open('/sale', stub); const { page } = o;
      try {
        await page.waitForSelector(tid('sale-tab-clients'), { timeout: 20000 }); await tap(page, tid('sale-tab-clients'));
        await page.waitForSelector(tid('sale-card-photo'), { timeout: 20000 });
        const first = await chooser(page, async () => { await tap(page, tid('sale-card-photo')); if (ask) await page.waitForSelector(tid('photo-source-camera')); if (ask) { await b.sleep(400); const v = await visible(page, tid('photo-source-camera')); ok(`[${label}] 명함: [사진 찍기] 가 보임`, !!v && v.hit && v.inside && v.h >= 44, JSON.stringify(v)); await shot(page, 'card-choice'); await tap(page, tid('photo-source-camera')); } });
        ok(`[${label}] 명함: ${ask ? '카메라 칸' : '종전대로 바로'} 열림`, !!first && (ask || !(await page.$(tid('photo-source-camera')))));
        if (first) { await first.accept([small]); await b.sleep(1200); ok(`[${label}] 명함: 고른 사진이 읽기로 감`, o.card.length === 1, `요청 ${o.card.length}`); }
        await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' }); await b.sleep(3000);
        await page.waitForSelector(tid('topbar-cue'), { timeout: 15000 }); await tap(page, tid('topbar-cue')); await page.waitForSelector(tid('qhelper-tab-cue'), { timeout: 10000 });
        await tap(page, tid('qhelper-tab-cue')); await page.waitForSelector(tid('cue-attach'), { timeout: 10000 }); await b.sleep(500);
        const fc = await chooser(page, async () => { await tap(page, tid('cue-attach')); if (ask) { await page.waitForSelector(tid('photo-source-camera')); await b.sleep(400); const v = await visible(page, tid('photo-source-camera')); ok(`[${label}] Cue: [사진 찍기] 가 보임(패널에 안 가림)`, !!v && v.hit, JSON.stringify(v)); await shot(page, 'cue-choice'); await tap(page, tid('photo-source-camera')); } });
        ok(`[${label}] Cue: ${ask ? '카메라 칸' : '종전대로 바로'} 열림`, !!fc && (ask || !(await page.$(tid('photo-source-camera')))));
        if (fc && ask) { await fc.accept([small]); await page.waitForSelector(tid('cue-attach-tray'), { timeout: 8000 }).catch(() => null); await b.sleep(2000); const s = await page.$eval(tid('cue-attach-tray'), (e) => e.innerText).catch(() => ''); ok(`[${label}] Cue: 찍은 사진이 붙음`, /photo-\d{8}/.test(s), s); }
      } catch (e) { await shot(page, `${label}-error`); ok(`[${label}] 실행`, false, e.message); } finally { await o.browser.close(); }
    }
  } catch (e) { ok('실행', false, e.message); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return results;
}
module.exports = { run, name: 'canary-photo-source' };
if (require.main === module) run().then((rs) => { const f = rs.filter((r) => r.fail).length; console.log(`\n${rs.length - f}/${rs.length} 통과`); process.exit(f ? 1 : 0); }).catch((e) => { console.error('ERR', e); process.exit(2); });
