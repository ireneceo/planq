#!/usr/bin/env node
// canary-mail-sender.js — 고객에게 나가는 메일이 «누구 이름 · 답장은 어디로 · 정말 나갔나» 를 화면이 사실대로 말하는가 (2026-12-28)  run.js `--suite mailsender`
//   대조군: 회신 주소가 있는 ws 6 / 없는 ws 7. 못 나간 경우는 서명 요청 응답만 가로채 만든다(요청 행도 메일도 생기지 않는다).
//   서버 쪽 판정은 dev-backend/scripts/check-mail-result.js 가 잰다.
const b = require('./lib/browser');
const API = (process.env.E2E_BASE || 'https://dev.planq.kr') + '/api';
const VPS = [{ w: 1440, h: 900 }, { w: 820, h: 1100 }, { w: 390, h: 800, mobile: true }].filter((x) => !process.env.MS_VP || Number(process.env.MS_VP) === x.w);
const CRED = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const BAD = 'nobody@planq-check.kr';
const results = [];
const P = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg).slice(0, 400)], hasCanary: true });
const shot = async (page, n) => { if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/${n}.png` }); };

/** 그려졌는가 + 글자 — 가려진 것은 «없음» 으로 센다 */
const seen = (page, sel) => page.evaluate((s) => {
  const e = document.querySelector(s); if (!e) return { on: false, text: '' };
  e.scrollIntoView({ block: 'center' });
  const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 10));
  return { on: r.width > 1 && r.height > 1 && !!h && (h === e || e.contains(h) || h.contains(e)), text: e.innerText, over: Math.round(r.right - window.innerWidth) };
}, sel);

async function run() {
  const M = require('/opt/planq/dev-backend/models');
  const owner = await M.User.findOne({ where: { email: CRED.email } });
  const posts = {};
  const lr = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CRED) }).then((r) => r.json()).catch(() => null);
  const tok = lr?.data?.token || lr?.data?.accessToken;
  if (!owner || !tok) { P('준비 — 시험 대표 로그인 (판정 불가)', false, JSON.stringify(lr)); return results; }
  try {
    for (const ws of [6, 7]) posts[ws] = (await M.Post.create({ business_id: ws, title: `[canary] 메일 안내 ${Date.now()}`, author_id: owner.id, status: 'published', vlevel: 'L2', content_json: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '본문' }] }] }) })).id;
    for (const vp of VPS) {
      const { browser, page } = await b.launch({ mobile: !!vp.mobile });
      try {
        await page.setViewport({ width: vp.w, height: vp.h, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
        await b.login(page, CRED);
        for (const ws of [6, 7]) {
          const tag = `${vp.w} ws${ws}`;
          const real = (await fetch(`${API}/businesses/${ws}/mail`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.json())).data.sender;
          await b.setDeviceWorkspace(page, owner.id, ws);
          // ── 설정
          await b.goto(page, '/business/settings/email');
          await page.waitForSelector('[data-testid="mail-routes"]', { timeout: 20000 }).catch(() => null); await b.sleep(1500);
          const routes = await seen(page, '[data-testid="mail-routes"]'); await shot(page, `settings-${vp.w}-${ws}-top`);
          P(`${tag} 설정: 두 길 안내가 보이고 넘치지 않는다`, routes.on && /Q mail/.test(routes.text) && routes.over <= 0, routes.text.replace(/\n/g, ' | '));
          const pv = await seen(page, '[data-testid="mail-preview"]');
          P(`${tag} 설정: 미리보기 = 서버가 실제로 쓰는 이름·주소 · 제목에 [PlanQ] 없음`, pv.on && pv.text.includes(real.from_email) && pv.text.includes(real.from_name) && !pv.text.includes('[PlanQ]') && (!real.reply_to || pv.text.includes(real.reply_to)), pv.text.replace(/\n/g, ' | '));
          const nr = await seen(page, '[data-testid="mail-noreply"]'); await shot(page, `settings-${vp.w}-${ws}-reply`);
          P(`${tag} 설정: 회신 주소가 비었을 때만 경고`, nr.on === !real.reply_to, `경고 ${nr.on} · 회신 ${real.reply_to}`);
          // ── 서명 받기 창(확인 요청)
          await b.goto(page, `/docs?post=${posts[ws]}`); await b.sleep(2500); await b.dismissBlockers(page).catch(() => {});
          await page.evaluate(() => { const v = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); const x = v('[data-testid="post-sign"]'); if (x) x.click(); else { const more = v('[data-testid="post-more"],[data-testid="overflow-trigger"]'); if (more) more.click(); } });
          await b.sleep(700);
          if (!(await page.$('[role="radiogroup"]'))) {
            await page.evaluate(() => { const o = document.querySelector('[data-testid="post-sign-menu"]'); if (o) { o.click(); return; } [...document.querySelectorAll('button[aria-haspopup]')].filter((e) => e.getClientRects().length).pop()?.click(); });
            await b.sleep(500); await page.evaluate(() => document.querySelector('[data-testid="post-sign-menu"]')?.click()); await b.sleep(700);
          }
          await page.evaluate(() => document.querySelectorAll('[role="radiogroup"] [role="radio"]')[1]?.click());
          await b.sleep(1500);
          const ln = await seen(page, '[data-testid="mail-sender-line"]'); await shot(page, `sign-${vp.w}-${ws}`);
          P(`${tag} 서명 창: 보내는 이름 · ${real.reply_to ? '답장 받는 곳' : '답장 못 받음 경고'}`, ln.on && ln.text.includes(real.from_name) && (real.reply_to ? ln.text.includes(real.reply_to) : !!(await page.$('[data-testid="mail-sender-noreply"] button'))) && ln.over <= 0, ln.text.replace(/\n/g, ' | '));
          if (ws !== 6) continue;
          // ── 못 나갔을 때 / 나갔을 때(대조군) — 응답만 가로챈다
          let mail = null;
          const onReq = (r) => { if (r.method() === 'POST' && /\/api\/posts\/\d+\/signatures$/.test(r.url())) r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { signatures: [{ id: 0, party: 'them', status: 'sent', signer_email: BAD }], chat_message_id: null, mail } }) }); else r.continue(); };
          await page.setRequestInterception(true); page.on('request', onReq);
          for (const [label, m] of [['실패', { sent: 0, failed: [BAD], disabled: false }], ['성공', { sent: 1, failed: [], disabled: false }], ['옛 서버 응답', undefined]]) {
            mail = m;
            if (label !== '실패') { await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((x) => /추가 요청|Add another|Request more/.test(x.innerText))?.click()); await b.sleep(600); await page.evaluate(() => document.querySelectorAll('[role="radiogroup"] [role="radio"]')[1]?.click()); await b.sleep(400); }
            await page.type('[data-signer-email]', BAD); await b.sleep(300);
            await page.evaluate(() => document.querySelector('[data-testid="sign-submit"]')?.click()); await b.sleep(1200);
            const bad = await seen(page, '[data-testid="sign-done-problem"]'); const ok = await seen(page, '[data-testid="sign-done-sent"]');
            const tone = await page.$eval('[data-testid="sign-done-circle"]', (e) => e.dataset.tone).catch(() => null); await shot(page, `done-${vp.w}-${label}`);
            P(`${tag} 보낸 뒤(${label}): 사실대로 말한다`, label === '실패' ? bad.on && bad.text.includes(BAD) && !ok.on && tone === 'warn' : ok.on && !bad.on && tone === 'ok', `못 나감 «${bad.text}» · 나감 «${ok.text}» · ${tone}`);
          }
          page.off('request', onReq); await page.setRequestInterception(false);
        }
      } finally { await browser.close().catch(() => {}); }
    }
  } finally {
    for (const id of Object.values(posts)) await M.Post.destroy({ where: { id }, force: true }).catch((e) => P('뒷정리', false, e.message));
  }
  return results;
}
module.exports = { run, name: 'mailsender' };
if (require.main === module) {
  require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
  run().then((rs) => { let f = 0; for (const x of rs) { console.log(`${x.fail ? '❌' : '✅'} ${x.name} — ${x.details[0]}`); f += x.fail; } console.log(`\n검사 ${rs.length}개 · 실패 ${f}`); process.exit(f ? 1 : 0); })
    .catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(2); });
}
