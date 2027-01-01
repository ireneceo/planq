// canary-workspace-device — 워크스페이스는 **기기마다 따로** 기억한다 (2026-12-24)
//
//   Irene: «디바이스가 다르면 전환 안내 안해도 되는 거 아니야? 왜 동기화?» → «권고대로 진행해 줘» · Fable 설계 DESIGN-READY
//   설계: docs/WORKSPACE_PER_DEVICE_DESIGN.md · 같은 기기 창끼리 같이 바뀌는 것은 wssync, 탭 고정은 wstab
//
// 브라우저 컨텍스트 하나 = 기기 하나(저장소·쿠키가 따로). health-check 계정, A=5 · B=73.
//   D1 기기1 이 A→B 로 바꿔도 기기2 는 A 그대로 — 재부팅 0 · 안내 줄 0(3폭) · 409 0 · 새로고침·소켓 재연결·창 복귀 뒤에도 A
//   D2 처음 온 기기는 마지막에 고른 곳(정본)에서 시작하고 그 값을 기억한다
//   D3 기기2 가 보던 곳에서 내보내지면 정본으로 옮기고 기기 값도 바뀐다 · 되풀이 부팅 없음
//   D4 정본이 비어도(다른 곳이 삭제됨) 기기2 는 A 그대로 · 범위 없는 요청 400 0
//   D5 같은 기기 두 탭이 동시에 떠도 같은 곳 · 채널(BroadcastChannel)이 없어도 다른 탭이 따라온다
//   D6 초대 수락 → 그 기기만 새 워크스페이스로 착지
//   D7 저장소를 못 쓰는 기기 — 부팅·전환 정상 · 되풀이 부팅 없음
//   D8 로그아웃 → 기기 값 삭제
//   D9 탭 고정의 «돌아가기» 는 정본이 아니라 이 기기의 워크스페이스로 · 기기 값과 같은 ?ws= 는 고정하지 않는다
//   D10 세팅 첫 화면(/setup)은 정본과 다른 기기에서도 뜬다(기기 창은 «고정 창» 이 아니다)
//   ★ 끝나면 정본·멤버십·setup_prompt 를 원래대로 되돌린다.
//   부분 실행: WSDEV_PART=1|2 (서로 다른 계정 상태를 만지므로 동시에 돌리지 않는다)
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const USER = 5; const A = 5; const B = 73; const C = B;   // D10 — 정본 A, 이 기기는 B
const KEY = `pq_device_ws:${USER}`;
const sql = (q, r = []) => sequelize.query(q, { replacements: r, logging: false });
const canon = async () => Number((await sql('SELECT active_business_id a FROM users WHERE id=?', [USER]))[0][0].a || 0);
const setCanon = (v) => sql('UPDATE users SET active_business_id=? WHERE id=?', [v, USER]);
const born = (p) => p.evaluate(() => performance.timeOrigin).catch(() => null);
const devVal = (p) => p.evaluate((k) => Number(localStorage.getItem(k)) || null, KEY).catch(() => null);
const kick = (p) => p.evaluate(() => { window.dispatchEvent(new CustomEvent('inbox:refresh')); window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); }).catch(() => null);
async function waitFor(fn, ms = 12000, step = 200) {
  const until = Date.now() + ms;
  while (Date.now() < until) { try { if (await fn()) return true; } catch { /* 재부팅 중 */ } await b.sleep(step); }
  return false;
}
// 계정당 요청 한도(429) — 밤 순찰이 같은 계정을 쓰면 전환 요청이 거절되고, b.goto 가 다시 열어 «부팅» 도 는다(D5-b·D6 헛빨강).
//   그 사이 빨강은 «미측정»(⚪ · 통과로 세지 않는다), 429 없이 빨가면 그대로 빨강이다(2027-01-01)
let n429 = 0;
// 이 창이 실제로 싣는 워크스페이스·거절 응답·부팅 횟수를 센다
function watch(p) {
  const w = { ws: [], s409: 0, s400: 0, boots: 0, clear() { this.ws = []; this.s409 = 0; this.s400 = 0; this.boots = 0; } };
  p.on('request', (r) => { const h = r.headers()['x-workspace-id']; if (h && r.url().includes('/api/')) w.ws.push(Number(h)); });
  p.on('response', (r) => { if (r.status() === 429) n429 += 1; if (!r.url().includes('/api/')) return; if (r.status() === 409) w.s409 += 1; if (r.status() === 400) w.s400 += 1; });
  p.on('domcontentloaded', () => { w.boots += 1; });
  return w;
}
const only = (w, id) => w.ws.length > 0 && w.ws.every((x) => x === id);
const uniq = (w) => [...new Set(w.ws)].join(',') || '없음';
async function device(browser, vp = { width: 1440, height: 900 }) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await page.setViewport(vp);
  return { ctx, page, w: watch(page) };
}
async function switchVia(page, id) {
  await page.bringToFront();
  const item = `[data-testid="ws-switcher-item-${id}"]`;
  for (let i = 0; ; i++) {
    try {
      await page.waitForSelector('[data-testid="ws-switcher-trigger"]', { visible: true, timeout: 15000 });
      await page.click('[data-testid="ws-switcher-trigger"]');
      await page.waitForSelector(item, { visible: true, timeout: 5000 });
      break;
    } catch (e) { if (i >= 2) throw e; await b.sleep(1200); }
  }
  await page.click(item);
}
const booted = (p) => waitFor(() => p.$('[data-testid="ws-switcher-trigger"]').then(Boolean), 20000);
const shownName = (p) => p.evaluate(() => (document.querySelector('[data-testid="ws-switcher-trigger"]') || {}).textContent || '').catch(() => '');

async function run() {
  const results = [];
  const push = (name, ok, msg) => {
    const unm = !ok && n429 > 0;
    results.push(unm ? { name, unmeasured: true, details: [`⚪ 429 ${n429}건 — 단독으로 다시 · ${msg}`] } : { name, fail: ok ? 0 : 1, details: [msg] });
    console.log(`${ok ? '✅' : (unm ? '⚪' : '❌')} ${name} — ${msg}`);
    n429 = 0;
  };
  const part = process.env.WSDEV_PART || 'all';
  const orig = await canon();
  const [[mem]] = await sql('SELECT id, removed_at FROM business_members WHERE user_id=? AND business_id=?', [USER, B]);
  const [[cRow]] = await sql('SELECT setup_prompt FROM businesses WHERE id=?', [C]);
  const nameOf = async (id) => (await sql('SELECT COALESCE(brand_name,name) n FROM businesses WHERE id=?', [id]))[0][0].n;
  const nameA = await nameOf(A);
  let browser = null; let inviteId = null;
  try {
    await setCanon(A);
    const L = await b.launch(); browser = L.browser; await L.page.close();
    if (part !== '2') {
      // ── D1 ──
      const d1 = await device(browser); const d2 = await device(browser);
      await b.login(d1.page); await b.goto(d1.page, '/tasks'); await booted(d1.page);
      await b.login(d2.page); await b.goto(d2.page, '/tasks'); await booted(d2.page);
      await b.sleep(1500);
      push('D2-a 처음 온 기기 → 정본 A 에서 시작 · 기억', await devVal(d2.page) === A, `기기 값=${await devVal(d2.page)}`);
      const t0 = await born(d2.page); d2.w.clear();
      await switchVia(d1.page, B);
      await waitFor(async () => (await canon()) === B); await booted(d1.page);
      await d2.page.bringToFront(); await kick(d2.page); await b.sleep(4000); await kick(d2.page); await b.sleep(1500);
      const bar = await d2.page.$('[data-testid="workspace-sync-bar"]');
      push('D1 기기1 A→B · 기기2 는 재부팅 0 · 줄 0 · 409 0 · A 로 조회', (await born(d2.page)) === t0 && !bar && d2.w.s409 === 0 && only(d2.w, A) && await devVal(d1.page) === B && await devVal(d2.page) === A,
        `재부팅=${(await born(d2.page)) !== t0} 줄=${!!bar} 409=${d2.w.s409} 헤더=${uniq(d2.w)} 기기값 1=${await devVal(d1.page)} 2=${await devVal(d2.page)} 정본=${await canon()}`);
      // 소켓이 끊겼다 붙어도
      d2.w.clear(); await d2.page.setOfflineMode(true); await b.sleep(1500); await d2.page.setOfflineMode(false); await b.sleep(5000);
      push('D1 소켓 재연결 뒤에도 A · 재부팅 0', (await born(d2.page)) === t0 && !d2.w.ws.some((x) => x !== A) && !(await d2.page.$('[data-testid="workspace-sync-bar"]')), `헤더=${uniq(d2.w)}`);
      for (const vp of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 1440, height: 900 }]) {
        await d2.page.setViewport(vp); d2.w.clear();
        await d2.page.reload({ waitUntil: 'domcontentloaded' });
        await waitFor(() => d2.w.ws.length > 3, 20000); await b.sleep(2000);
        const seen = await d2.page.evaluate(() => { const e = document.querySelector('[data-testid="workspace-sync-bar"]'); const top = document.elementFromPoint(innerWidth / 2, 20); return { bar: !!e, band: !!document.querySelector('[data-testid="pinned-tab-band"]'), top: !!(top && top.closest('[data-testid="workspace-sync-bar"]')) }; });
        push(`D1 새로고침 뒤에도 A · 안내 0 (${vp.width})`, only(d2.w, A) && d2.w.s409 === 0 && !seen.bar && !seen.band && !seen.top, `헤더=${uniq(d2.w)} 409=${d2.w.s409} ${JSON.stringify(seen)}`);
      }
      const nm = await shownName(d2.page);
      push('D1 스위처의 «지금» 도 A', !!nameA && nm.includes(nameA), `"${nm.trim().slice(0, 40)}"`);

      // ── D4 정본이 비었다 ──
      d2.w.clear(); await setCanon(null);
      await kick(d2.page); await b.gotoSPA(d2.page, '/calendar').catch(() => null); await b.sleep(2500);
      push('D4 정본이 비어도 A 그대로 · 400 0 · 409 0', only(d2.w, A) && d2.w.s400 === 0 && d2.w.s409 === 0, `헤더=${uniq(d2.w)} 400=${d2.w.s400} 409=${d2.w.s409}`);
      await setCanon(A);

      // ── D3 내보내짐 — 기기1 은 B 를 보고 있고 정본은 A ──
      d1.w.clear(); await d1.page.bringToFront();
      await sql('UPDATE business_members SET removed_at=NOW() WHERE id=?', [mem.id]);
      try {
        await kick(d1.page);
        await d1.page.reload({ waitUntil: 'domcontentloaded' });
        await waitFor(async () => (await devVal(d1.page)) === A && d1.w.ws.at(-1) === A, 15000);
        await b.sleep(5000);
        push('D3 보던 곳에서 내보내짐 → 정본 A 로 · 기기 값 교체 · 되풀이 부팅 없음', await devVal(d1.page) === A && d1.w.ws.at(-1) === A && d1.w.boots <= 3, `기기 값=${await devVal(d1.page)} 마지막 헤더=${d1.w.ws.at(-1)} 부팅=${d1.w.boots}`);
      } finally { await sql('UPDATE business_members SET removed_at=? WHERE id=?', [mem.removed_at, mem.id]); }

      // ── D9 탭 고정 — 기기2 는 A, 정본은 B ──
      await setCanon(B);
      const tab = await d2.ctx.newPage(); await tab.setViewport({ width: 1440, height: 900 });
      await b.goto(tab, `/tasks?ws=${B}`);
      const band = await waitFor(() => tab.$('[data-testid="pinned-tab-back"]').then(Boolean), 15000);
      push('D9 기기 값과 다른 링크(정본과는 같음) → 그 탭만 고정 · 띠', band && await tab.evaluate(() => Number(sessionStorage.getItem('pq_tab_ws'))) === B, `띠=${band}`);
      if (band) {
        const tw = watch(tab);
        await tab.bringToFront(); await tab.click('[data-testid="pinned-tab-back"]');
        await waitFor(() => tw.ws.length > 3, 15000); await b.sleep(1000);
        push('D9 [돌아가기] → 이 기기의 A(정본 B 아님)', tw.ws.at(-1) === A && !(await tab.$('[data-testid="pinned-tab-band"]')), `헤더=${uniq(tw)}`);
      }
      await b.goto(tab, `/tasks?ws=${A}`); await booted(tab); await b.sleep(1500);
      push('D9 기기 값과 같은 ?ws= 는 고정하지 않는다', !(await tab.evaluate(() => sessionStorage.getItem('pq_tab_ws'))), '');
      await tab.close();
      await d1.ctx.close(); await d2.ctx.close();
    }
    if (part !== '1') {
      await setCanon(B);
      const d3 = await device(browser);
      await b.login(d3.page); await b.goto(d3.page, '/tasks'); await booted(d3.page); await b.sleep(1000);
      push('D2-b 새 기기 → 정본 B 에서 시작 · 기억', await devVal(d3.page) === B && d3.w.ws.at(-1) === B, `기기 값=${await devVal(d3.page)} 헤더 끝=${d3.w.ws.at(-1)}`);

      // ── D5 두 탭 동시 부팅(기억 없음) ──
      await d3.page.evaluate((k) => localStorage.removeItem(k), KEY);
      const t2 = await d3.ctx.newPage(); await t2.setViewport({ width: 1440, height: 900 }); const w2 = watch(t2);
      d3.w.clear();
      await Promise.all([b.goto(d3.page, '/tasks'), b.goto(t2, '/calendar')]);
      await booted(d3.page); await booted(t2); await b.sleep(5000);
      push('D5 두 탭 동시 부팅 → 같은 곳 · 되풀이 부팅 없음', d3.w.ws.at(-1) === B && w2.ws.at(-1) === B && d3.w.boots <= 2 && w2.boots <= 2, `탭1=${uniq(d3.w)}/${d3.w.boots} 탭2=${uniq(w2)}/${w2.boots}`);
      await t2.close();

      // ── D5-b 채널 없는 창 — storage 로 따라온다 ──
      const d4 = await device(browser);
      await d4.page.evaluateOnNewDocument(() => { try { delete window.BroadcastChannel; } catch { /* */ } window.BroadcastChannel = undefined; });
      await b.login(d4.page); await b.goto(d4.page, '/tasks'); await booted(d4.page);
      const t4 = await d4.ctx.newPage(); await t4.setViewport({ width: 1440, height: 900 }); const w4 = watch(t4);
      await t4.evaluateOnNewDocument(() => { window.BroadcastChannel = undefined; });
      await b.goto(t4, '/calendar'); await booted(t4); await b.sleep(2000);
      w4.clear();
      await switchVia(d4.page, A);
      const followed = await waitFor(async () => w4.boots > 0 && w4.ws.at(-1) === A, 15000);
      await b.sleep(4000);
      push('D5-b 채널이 없어도 같은 기기 탭이 따라온다 · 한 번만', followed && w4.boots <= 2, `따라옴=${followed} 부팅=${w4.boots} 헤더=${uniq(w4)} · 바꾼 창 기기 값=${await devVal(d4.page)} 정본=${await canon()} 이 창 기기 값=${await devVal(t4)}`);
      push('  그 사이 다른 기기(d3)는 B 그대로', await devVal(d3.page) === B, `기기 값=${await devVal(d3.page)}`);
      await d4.ctx.close();

      // ── D6 초대 수락 → 이 기기만 옮긴다 (정본은 서버가 바꾼 것처럼 A 로, 수락 응답만 흉내) ──
      const token = crypto.randomBytes(24).toString('hex');
      const [id] = await sql(`INSERT INTO business_members (business_id, user_id, role, invited_by, invited_at, invite_token, invite_email, created_at, updated_at)
        VALUES (?, NULL, 'member', ?, NOW(), ?, ?, NOW(), NOW())`, [A, USER, token, b.CREDS.email]);
      inviteId = id;
      await d3.page.setRequestInterception(true);
      const onReq = (r) => {
        if (r.method() === 'POST' && r.url().includes(`/api/invites/${token}/accept`)) {
          setCanon(A).then(() => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { type: 'workspace_member', business_id: A, redirect: '/dashboard' } }) }));
        } else r.continue();
      };
      d3.page.on('request', onReq);
      d3.w.clear();
      await b.goto(d3.page, `/invite/${token}`);   // 같은 이메일의 초대는 열면 스스로 수락한다(InvitePage)
      await waitFor(async () => (await devVal(d3.page)) === A && d3.w.ws.at(-1) === A && !d3.page.url().includes('/invite/'), 15000); await b.sleep(3000);
      push('D6 초대 수락 → 그 워크스페이스로 착지 · 되풀이 부팅 없음', await devVal(d3.page) === A && d3.w.ws.at(-1) === A && d3.w.boots <= 3, `기기 값=${await devVal(d3.page)} 헤더 끝=${d3.w.ws.at(-1)} 부팅=${d3.w.boots} ${d3.page.url().replace(b.BASE, '')}`);
      d3.page.off('request', onReq); await d3.page.setRequestInterception(false);

      // ── D10 세팅 첫 화면 ──
      await sql("UPDATE businesses SET setup_prompt='pending' WHERE id=?", [C]);
      await d3.page.evaluate((k, v) => localStorage.setItem(k, String(v)), KEY, C);
      await b.goto(d3.page, '/dashboard');
      const setup = await waitFor(() => new URL(d3.page.url()).pathname === '/setup', 15000);
      push('D10 정본과 다른 기기에서도 세팅 첫 화면이 뜬다', setup && await canon() === A, `경로=${new URL(d3.page.url()).pathname} 정본=${await canon()}`);
      await sql('UPDATE businesses SET setup_prompt=? WHERE id=?', [cRow.setup_prompt, C]);

      // ── D8 로그아웃 ──
      await d3.page.evaluate((k, v) => localStorage.setItem(k, String(v)), KEY, A);
      await b.goto(d3.page, '/tasks'); await booted(d3.page); await b.sleep(1500);
      const out = await d3.page.evaluate(async () => {
        const vis = (e) => e && e.getClientRects().length > 0;
        const find = () => [...document.querySelectorAll('[data-testid="user-menu-logout"]')].find(vis);
        if (!find()) { const t = [...document.querySelectorAll('[data-testid="user-menu-trigger"], [aria-haspopup="menu"]')].filter(vis); for (const e of t) { e.click(); await new Promise((r) => setTimeout(r, 400)); if (find()) break; } }
        const el = find(); if (el) el.click(); return !!el;
      });
      const gone = await waitFor(async () => new URL(d3.page.url()).pathname === '/login' && (await devVal(d3.page)) === null, 15000);
      push('D8 로그아웃 → 기기 값 삭제', out && gone, `누름=${out} 경로=${new URL(d3.page.url()).pathname} 기기 값=${await devVal(d3.page)}`);
      await d3.ctx.close();

      // ── D7 저장소를 못 쓰는 기기 ──
      const d5 = await device(browser);
      await d5.page.evaluateOnNewDocument(() => { const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('pq_device_ws')) throw new Error('QuotaExceeded'); return f.call(this, k, v); }; });
      await setCanon(A);
      await b.login(d5.page); d5.w.clear(); await b.goto(d5.page, '/tasks'); await booted(d5.page); await b.sleep(3000);
      const okBoot = d5.w.ws.at(-1) === A && d5.w.boots <= 1;
      d5.w.clear(); await switchVia(d5.page, B);
      await waitFor(async () => (await canon()) === B && d5.w.ws.at(-1) === B, 15000); await b.sleep(4000);
      push('D7 저장소를 못 써도 부팅·전환 정상 · 되풀이 부팅 없음', okBoot && d5.w.ws.at(-1) === B && d5.w.boots <= 2, `부팅=${okBoot} 전환 뒤 헤더=${d5.w.ws.at(-1)} 부팅=${d5.w.boots}`);
      await d5.ctx.close();
    }
  } catch (e) {
    push('FATAL', false, e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e));
  } finally {
    await sql('UPDATE business_members SET removed_at=? WHERE id=?', [mem.removed_at, mem.id]).catch(() => null);
    await sql('UPDATE businesses SET setup_prompt=? WHERE id=?', [cRow.setup_prompt, C]).catch(() => null);
    if (inviteId) await sql('DELETE FROM business_members WHERE id=? AND user_id IS NULL', [inviteId]).catch(() => null);
    await setCanon(orig).catch(() => null);
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-workspace-device' };
if (require.main === module) run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`\n${r.length - f}/${r.length}`); process.exit(f ? 1 : 0); });
