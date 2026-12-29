#!/usr/bin/env node
// 카나리 — 채팅 «+» 메뉴가 저절로 닫히지 않는다 (2026-12-29 · AI 테스트 방 fa1a01a2 발견)
//   대화가 스스로 맨 아래로 내려갈 때(방을 연 직후 · 새 메시지) 메뉴가 닫혔다 — 공용 popoverAnchor 의 «밖 스크롤이면 닫기» 가 누가 굴렸는지 안 봤다.
//   ① 방이 뜨자마자 «+» → 3초 뒤에도 열려 있음(3번) ② 연 채 코드가 대화를 굴림 → 열려 있음 ③ 연 채 새 메시지 → 열려 있고 대화는 맨 아래
//   ④ 대조: 사람이 휠·손가락으로 굴리면 닫힘 ⑤ Esc·바깥 누르기로 닫힘
//   ⑥ 대조(목록 행 메뉴): 여는 단추가 스크롤로 움직이면 손짓 없이도 닫힘(메뉴가 다른 행 위에 떠 있지 않게)
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const path = require('path');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = 'http://127.0.0.1:3003';
const BIZ = 6, M1 = 16;
const SHOTS = process.env.SHOT_DIR || null;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, next) {
  const p = b64u(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const PLUS = '[data-testid="chat-plus"]'; const ITEM = '[data-testid="chat-plus-file"]'; const BOX = '[data-testid="qtalk-messages"]';
const VPS = [['폰', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['태블릿', { width: 820, height: 1180, isMobile: true, hasTouch: true }], ['데스크탑', { width: 1280, height: 800 }]];

async function run() {
  const results = [];
  const ok = (name, cond, extra = '') => { results.push({ name: `chatplusstay:${name}`, fail: cond ? 0 : 1, details: [String(extra).slice(0, 300)] }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra !== '' ? ' — ' + extra : ''}`); };
  const lj = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@test.planq.kr', password: 'Test1234!' }) })).json();
  const H = { Authorization: `Bearer ${lj.data?.token || lj.data?.access_token}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(BIZ) };
  const post = async (p, body) => (await fetch(API + p, { method: 'POST', headers: H, body: JSON.stringify(body) })).json();
  const cid = (await post(`/api/conversations/${BIZ}`, { title: `[확인용] + 메뉴 ${Date.now().toString(36)}`, participant_user_ids: [M1] })).data?.id;
  const say = (text) => post(`/api/conversations/${BIZ}/${cid}/messages`, { content: text });
  let sent = 0;
  for (let i = 0; i < 22; i++) { const r = await say(`[확인용] ${i + 1}번째 줄\n둘째 줄\n셋째 줄`); if (r.success) sent += 1; }
  ok('시험 방·메시지 준비', !!cid && sent === 22, `방 ${cid} · ${sent}개`);

  for (const [label, vp] of VPS.filter((v) => !process.env.CP_VP || process.env.CP_VP === v[0])) {
    const { browser, page } = await b.launch();
    try {
      await page.setViewport(vp);
      await page.goto(`${BASE}/dev-login#code=${devCode('member', `/talk?conv=${cid}`)}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector(PLUS);
      const isOpen = () => page.evaluate((s) => !!document.querySelector(s), ITEM);
      const close = async () => { if (await isOpen()) { await page.keyboard.press('Escape'); await b.sleep(200); } };
      const open = async () => { await close(); await page.click(PLUS); await page.waitForSelector(ITEM, { timeout: 4000 }); await b.sleep(600); };
      const tail = () => page.evaluate((s) => { const e = document.querySelector(s); return { over: e.scrollHeight - e.clientHeight, gap: Math.round(e.scrollHeight - e.scrollTop - e.clientHeight), top: Math.round(e.scrollTop) }; }, BOX);

      // ① 뜨자마자
      const kept = [];
      for (let i = 0; i < 3; i++) {
        await page.goto(`${BASE}/talk?conv=${cid}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector(PLUS); await page.click(PLUS);
        const opened = await page.waitForSelector(ITEM, { timeout: 2000 }).then(() => true, () => false);
        let left = null; for (let t = 0; t < 30 && left === null; t++) { await b.sleep(100); if (!(await isOpen())) left = t * 100; }
        kept.push(opened && left === null ? '유지' : `열림 ${opened} · ${left}ms 에 닫힘`);
      }
      ok(`① [${label}] 방이 뜨자마자 눌러도 3초 유지 ×3`, kept.every((k) => k === '유지'), kept.join(' / '));
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `plus-${vp.width}.png`) });
      await b.sleep(2500);
      // ② 코드가 굴림
      await open(); const t0 = await tail();
      await page.evaluate((s) => { document.querySelector(s).scrollTop -= 200; }, BOX); await b.sleep(400);
      const t1 = await tail();
      ok(`② [${label}] 코드로 굴려도 열려 있음(실제로 굴렀음)`, (await isOpen()) && t0.top - t1.top > 50, `${t0.top}→${t1.top}`);
      await page.evaluate((s) => { const e = document.querySelector(s); e.scrollTop = e.scrollHeight; }, BOX); await b.sleep(600);
      // ③ 새 메시지
      await open(); const h0 = await tail(); await say(`[확인용] 메뉴를 연 동안 온 글 ${label}`); await b.sleep(2500);
      const h1 = await tail();
      ok(`③ [${label}] 새 메시지가 와도 열려 있고 대화는 맨 아래`, (await isOpen()) && h1.over > h0.over && h1.gap <= 4, `높이 ${h0.over}→${h1.over} · 바닥까지 ${h1.gap}px`);
      // ④ 사람이 굴림
      await open();
      const r = await page.evaluate((s) => { const q = document.querySelector(s).getBoundingClientRect(); return { x: q.left + q.width * 0.8, y: q.top + q.height * 0.35 }; }, BOX);
      if (vp.hasTouch) {
        const c = await page.createCDPSession(); const pt = (y) => [{ x: r.x, y }];
        await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(r.y) });
        for (let i = 1; i <= 8; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(r.y + i * 20) }); await b.sleep(20); }
        await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else { await page.mouse.move(r.x, r.y); await page.mouse.wheel({ deltaY: -300 }); }
      await b.sleep(500); const t2 = await tail();
      ok(`④ [${label}] 대조 — 사람이 굴리면 닫힘`, !(await isOpen()) && t2.gap > 20, `바닥까지 ${t2.gap}px`);
      // ⑤ Esc · 바깥 누르기
      await open(); await page.keyboard.press('Escape'); await b.sleep(250); const esc = !(await isOpen());
      await open(); await page.mouse.click(r.x, r.y); await b.sleep(250);
      ok(`⑤ [${label}] Esc·바깥 누르기로 닫힘`, esc && !(await isOpen()), `Esc ${esc}`);
      // ⑥ 목록 행 메뉴 — 단추가 움직이면 닫힘
      if (label === '데스크탑') {
        await page.goto(`${BASE}/tasks`, { waitUntil: 'domcontentloaded' }); await b.sleep(5000);
        const row = await page.evaluate(async () => {
          const sc = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { if (p.scrollHeight > p.clientHeight + 80 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; } return null; };
          for (const x of document.querySelectorAll('[data-testid="task-row-status"][aria-haspopup]')) {
            const q = x.getBoundingClientRect(); const s = sc(x); if (!s || q.width < 2 || q.top < 250 || q.bottom > innerHeight - 200) continue;
            const menu = () => document.querySelector('[data-dropdown="status"]');
            if (menu()) break; x.click(); await new Promise((f) => setTimeout(f, 700));
            if (!menu()) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((f) => setTimeout(f, 200)); continue; }
            const a = x.getBoundingClientRect().top; s.scrollTop += 60; await new Promise((f) => setTimeout(f, 500));
            return { moved: Math.round(a - x.getBoundingClientRect().top), closed: !menu(), which: x.getAttribute('aria-label') || x.textContent.trim().slice(0, 20) };
          }
          return null;
        });
        ok('⑥ [데스크탑] 대조 — 행이 움직이면 행 메뉴는 닫힘', !!row && Math.abs(row.moved) > 2 && row.closed, JSON.stringify(row) + (row ? '' : ' 미측정'));
      }
    } catch (e) { ok(`[${label}] 실행`, false, e.message); } finally { await browser.close(); }
  }
  return results;
}
module.exports = { run, name: 'canary-chat-plus-stay' };
if (require.main === module) run().then((r) => process.exit(r.some((x) => x.fail) ? 1 : 0)).catch((e) => { console.error(e); process.exit(2); });
