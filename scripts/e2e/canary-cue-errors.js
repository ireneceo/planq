// canary-cue-errors — Cue 가 답하지 못할 때 «까닭» 이 사람 말로 나오는가 (2026-12-24 · AI 테스트에서 «처리 중 오류가 발생했습니다 (llm_error)»)
//   /api/cue/help 응답만 가로챈다(LLM 0 · 서버 기록 0). Cue 창 — 폰·태블릿·데스크탑 × ko·en. 메일·채팅 Cue 탭·통합 검색은 같은 훅(useCueChat).
//   판정: 그 까닭의 글(errors.json)이 보인다 + 코드·영어 원문·«처리 중 오류» 가 안 보인다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const fs = require('fs');
const { launch, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const PATH = process.env.CUE_ERR_PATH || '/dashboard';   // 메일 Cue 탭을 재려면 /mail?thread=N
const sse = (code) => ({ status: 200, contentType: 'text/event-stream', body: `event: error\ndata: ${JSON.stringify({ message: code })}\n\n` });
const json = (status, b) => ({ status, contentType: 'application/json', body: JSON.stringify({ success: false, ...b }) });
const CASES = [
  ['하루 한도(흘려 받기)', sse('ai_budget_blocked'), 'ai_budget_blocked'],
  ['못 씀(흘려 받기)', sse('ai_unavailable'), 'ai_unavailable'],
  ['옛 서버 코드', sse('llm_error'), 'ai_unavailable'],
  ['중간에 끊김', { status: 200, contentType: 'text/event-stream', body: 'event: delta\ndata: {"t":"앞부분"}\n\n' }, 'network_error'],
  ['하루 한도(JSON 429)', json(429, { message: 'ai_budget_blocked' }), 'ai_budget_blocked'],
  ['요청 과다(영어 원문)', json(429, { message: 'Too many requests, please try again later' }), 'rate_limit_generic'],
  ['요청 과다(한국어 문장)', json(429, { message: '도움말 요청이 너무 잦습니다. 잠시 후 다시 시도해주세요.' }), 'rate_limit_generic'],
  ['월 한도(422)', json(422, { code: 'cue_quota_exceeded', message: 'Cue AI 월 사용 한도 초과' }), 'cue_quota_exceeded'],
  ['앞단 502 HTML', { status: 502, contentType: 'text/html', body: '<html>Bad Gateway</html>' }, 'server_error'],
];
const LEAK = /처리 중 오류|Something went wrong|llm_error|ai_budget_blocked|ai_unavailable|stream_interrupted|Too many requests, please|HTTP \d|JSON|도움말 요청이 너무/;
function devCode() {
  const b = (x) => Buffer.from(x).toString('base64url');
  const p = b(JSON.stringify({ as: 'owner', scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next: '/' }));
  return `v1.${p}.${b(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}

async function run() {
  const out = [];
  const push = (n, ok, m) => out.push({ name: `cueerr:${n}`, fail: ok ? 0 : 1, details: [m] });
  for (const [vp, w, h, mobile, lng] of [['폰', 390, 844, true, 'ko'], ['태블릿', 820, 1180, true, 'en'], ['데스크탑', 1440, 900, false, 'ko'], ['데스크탑', 1440, 900, false, 'en']]) {
    const T = JSON.parse(fs.readFileSync(`/opt/planq/dev-frontend/public/locales/${lng}/errors.json`, 'utf8'));
    const key = `${vp} ${lng}`;
    const { browser, page } = await launch({ mobile });
    try {
      await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
      await page.goto(`${BASE}/dev-login#code=${encodeURIComponent(devCode())}`, { waitUntil: 'domcontentloaded' }); await sleep(4000);
      let reply = null;
      await page.setRequestInterception(true);
      page.on('request', (r) => {
        if (r.method() === 'POST' && r.url().endsWith('/api/cue/help')) r.respond(reply);
        // 화면 언어는 계정 값을 따른다 — 계정을 바꾸지 않고 받는 문구 파일만 그 언어로 준다
        else if (/\/locales\/(ko|en)\//.test(r.url()) && !r.url().includes(`/locales/${lng}/`)) {
          const f = `/opt/planq/dev-frontend/public/locales/${lng}/${r.url().match(/\/locales\/\w+\/([\w-]+)\.json/)[1]}.json`;
          r.respond({ status: 200, contentType: 'application/json', body: fs.readFileSync(f, 'utf8') });
        } else r.continue();
      });
      await page.goto(`${BASE}${PATH}`, { waitUntil: 'domcontentloaded' }); await sleep(4000);
      const root = PATH.startsWith('/mail') ? 'body' : '[data-testid="qhelper-drawer"]';
      if (root === 'body') await page.evaluate(() => (document.querySelector('[data-testid="qmail-panel-tab-cue"]') || [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.textContent.trim() === 'Cue').pop())?.click());
      else { await page.keyboard.down('Control'); await page.keyboard.press('/'); await page.keyboard.up('Control'); }
      await sleep(1500);
      for (const [name, res, k] of CASES) {
        reply = res;
        const box = root === 'body' ? '[data-testid="cue-composer"] textarea, textarea' : `${root} textarea`;
        const el = (await Promise.all((await page.$$(box)).map(async (e) => ((await e.boundingBox()) ? e : null)))).filter(Boolean).pop();
        await el.focus(); await page.keyboard.type(`시험 ${name}`); await page.keyboard.press('Enter'); await sleep(1300);
        const tail = await page.evaluate((r, q) => { const t = document.querySelector(r).innerText; const i = t.lastIndexOf(q); return i < 0 ? '(질문 없음)' : t.slice(i + q.length, i + q.length + 300); }, root, `시험 ${name}`);
        push(`${key}/${name}`, tail.includes(T[k]) && !LEAK.test(tail), tail.replace(/\s+/g, ' ').slice(0, 120));
      }
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/cueerr-${w}-${lng}.png` });
    } catch (e) { push(`${key}/실행`, false, String(e && e.message).slice(0, 200)); } finally { await browser.close(); }
  }
  return out;
}

module.exports = { run };
