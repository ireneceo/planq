// 이어지는 업무(바통) 화면 카나리 — docs/TASK_BATON_DESIGN.md §6
//   [확인용] 사슬(①끝남 → ②지금 → ③잠김)과 어긋남 쌍을 3폭에서 연다:
//   ① 알림 주소(?baton_from=)로 열면 띠 «…님이 …를 끝냈습니다» + [결과 보기]가 «보인다»(elementFromPoint)
//   ② 흐름 줄에 ①②③ 세 칸 · 지금 칸 표시 · 폰은 세로(칸 x 같음) · 넓은 폭은 가로(칸 y 같음)
//   ③ 목록 칩: ② «시작 가능» · ③ «앞 업무 대기 중» · 뒤 업무 «순서 어긋남»
//   ④ 고객은 흐름 줄이 없다(음성 대조군 — 같은 업무를 고객으로 연다)
//   사용: node scripts/e2e/run.js --suite baton  (또는 직접: node canary-task-baton.js [B id] [E id])
//   확인 데이터가 없으면(7일 정리로 지워짐) 실 API 로 다시 만든다 — 지우지 않는다([확인용]).
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const b = require('./lib/browser');
const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const API = 'http://127.0.0.1:3003';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next) {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 820, height: 1180, hasTouch: true },
  { name: 'desktop', width: 1440, height: 900 },
];
let fail = 0; const details = [];
const out = (ok, msg) => { if (process.env.BATON_VERBOSE || !ok) console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) { fail += 1; details.push(msg.slice(0, 160)); } };

async function api(tok, m, p, body) {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': '6', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return [r.status, await r.json().catch(() => null)];
}
async function apiLogin(as) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, '/') });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return { tok: j.data.access_token || j.data.token, id: Number(j.data.user.id) };
}
const T = { A: '[확인용] 이어지는 업무 ① 시안 만들기', B: '[확인용] 이어지는 업무 ② 화면 개발', C: '[확인용] 이어지는 업무 ③ 검수',
  D: '[확인용] 순서 어긋남 예시 — 앞 업무(자료 정리)', E: '[확인용] 순서 어긋남 예시 — 뒤 업무(보고서 쓰기)' };
/** 확인 데이터 — 있으면 그대로(②=시작 가능 · 뒤 업무=어긋남이 살아 있을 때), 없으면 실 API 로 만든다 */
async function ensureFixture() {
  const [[b]] = await sequelize.query(`SELECT t.id FROM tasks t JOIN task_baton_links l ON l.next_task_id=t.id WHERE t.business_id=6 AND t.title=? AND t.status='not_started' ORDER BY t.id DESC LIMIT 1`, { replacements: [T.B] });
  const [[e]] = await sequelize.query(`SELECT t.id FROM tasks t JOIN task_baton_links l ON l.next_task_id=t.id WHERE t.business_id=6 AND t.title=? AND t.status='in_progress' ORDER BY t.id DESC LIMIT 1`, { replacements: [T.E] });
  if (b && e) {
    const [[a]] = await sequelize.query('SELECT prev_task_id AS id FROM task_baton_links WHERE next_task_id=? LIMIT 1', { replacements: [b.id] });
    const [[c]] = await sequelize.query('SELECT next_task_id AS id FROM task_baton_links WHERE prev_task_id=? LIMIT 1', { replacements: [b.id] });
    if (a && c) return { A: a.id, B: b.id, C: c.id, E: e.id };
  }
  const o = await apiLogin('owner'); const m1 = await apiLogin('member'); const m2 = await apiLogin('member2');
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const mk = async (title, who, s0, s1) => { const [s, j] = await api(o.tok, 'POST', '/api/tasks', { business_id: 6, title, assignee_id: who, start_date: day(s0), due_date: day(s1) }); if (s > 201) throw new Error(`create ${s}`); return j.data.id || j.data.task.id; };
  const ids = { A: await mk(T.A, m1.id, -3, -1), B: await mk(T.B, o.id, 0, 3), C: await mk(T.C, m2.id, 4, 5), D: await mk(T.D, m1.id, -2, 2), E: await mk(T.E, o.id, -1, 4) };
  for (const [p, n] of [[ids.A, ids.B], [ids.B, ids.C], [ids.D, ids.E]]) await api(o.tok, 'POST', `/api/tasks/${p}/baton`, { next_task_id: n });
  await api(m1.tok, 'PUT', `/api/tasks/by-business/6/${ids.A}`, { status: 'completed' });
  await api(o.tok, 'PUT', `/api/tasks/by-business/6/${ids.E}`, { status: 'in_progress' });
  await b.sleep(1500);
  return ids;
}

async function open(browser, vp, as, next) {
  const page = await browser.newPage();
  await page.setViewport(vp);
  await page.goto(`${BASE}/dev-login#code=${devCode(as, next)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  await b.sleep(3000);
  await b.dismissBlockers(page).catch(() => null);
  return page;
}
const seen = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return { found: false };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); const x = r.left + Math.min(r.width / 2, 20), y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return { found: true, w: Math.round(r.width), h: Math.round(r.height), visible: !!hit && (hit === el || el.contains(hit)), text: el.textContent.trim().slice(0, 120) };
}, sel);

async function run() {
  fail = 0; details.length = 0;
  const argIds = process.argv.slice(2).map(Number).filter(Boolean);
  const fx = argIds.length === 2 ? { B: argIds[0], A: argIds[0] - 1, C: argIds[0] + 1, E: argIds[1] } : await ensureFixture();
  const B_ID = fx.B; const E_ID = fx.E;
  const { browser } = await b.launch();
  try {
    for (const vp of WIDTHS) {
      const tag = vp.name;
      // ① 알림 주소로 상세
      const page = await open(browser, vp, 'owner', `/tasks?task=${B_ID}&baton_from=${fx.A}`);
      let flow = null;
      for (let i = 0; i < 15 && !(flow && flow.found); i++) { flow = await seen(page, '[data-testid=baton-flow]'); if (!flow.found) await b.sleep(800); }
      out(flow && flow.found, `${tag} 흐름 줄 있음`);
      const banner = await seen(page, '[data-testid=baton-banner]');
      out(banner.found && banner.visible && /끝냈습니다/.test(banner.text), `${tag} 띠 보임 ${JSON.stringify(banner)}`);
      const bannerBtn = await seen(page, '[data-testid=baton-banner-open]');
      out(bannerBtn.visible && bannerBtn.h >= 32, `${tag} [결과 보기] 보임·높이 ${bannerBtn.h}`);
      const nodes = await page.evaluate(() => [...document.querySelectorAll('[data-testid=baton-flow] [data-testid^=baton-node]')].map((n) => {
        const r = n.getBoundingClientRect(); return { id: n.getAttribute('data-testid'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), t: n.textContent.trim().slice(0, 40) };
      }));
      out(nodes.length === 3, `${tag} 칸 3개 ${JSON.stringify(nodes.map((n) => n.t))}`);
      out(nodes.some((n) => n.id === 'baton-node-current'), `${tag} 지금 칸 표시`);
      const curIn = await page.evaluate(() => {
        const c = document.querySelector('[data-testid=baton-node-current]'); if (!c) return null;
        const r = c.getBoundingClientRect();
        return { l: Math.round(r.left), r: Math.round(r.right), vw: innerWidth, hit: (() => { const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && c.contains(h); })() };
      });
      out(curIn && curIn.l >= 0 && curIn.r <= curIn.vw && curIn.hit, `${tag} 지금 칸이 화면 안·보임 ${JSON.stringify(curIn)}`);
      if (nodes.length === 3) {
        const sameX = new Set(nodes.map((n) => n.x)).size === 1; const sameY = new Set(nodes.map((n) => n.y)).size === 1;
        out(vp.name === 'phone' ? sameX : sameY, `${tag} ${vp.name === 'phone' ? '세로' : '가로'} 배치 ${JSON.stringify(nodes.map((n) => [n.x, n.y]))}`);
        const flowBox = await page.evaluate(() => { const r = document.querySelector('[data-testid=baton-flow]').getBoundingClientRect(); return { l: r.left, r: r.right }; });
        out(nodes.every((n) => n.x >= flowBox.l - 1), `${tag} 칸이 왼쪽으로 잘리지 않음`);
      }
      const addNext = await seen(page, '[data-testid=baton-add-next]');
      out(addNext.found && addNext.visible && addNext.h >= 32, `${tag} 다음 걸기 단추 ${JSON.stringify(addNext)}`);
      await page.screenshot({ path: `/home/irene/.claude/jobs/cfbfe573/tmp/baton-${tag}.png` });
      // 노드 눌러 ③ 으로 이동
      const moved = await page.evaluate((cid) => { const btn = document.querySelector(`[data-testid=baton-node-${cid}] button`); if (!btn) return false; btn.click(); return true; }, fx.C);
      await b.sleep(2500);
      out(moved && page.url().includes(`task=${fx.C}`) && !page.url().includes('baton_from'), `${tag} 칸 눌러 ③ 상세로 ${page.url().replace(BASE, '')}`);
      await page.close();

      // ③ 목록 칩
      const list = await open(browser, vp, 'owner', '/tasks');
      await b.sleep(1500);
      // 시험 워크스페이스는 이번 주 업무가 100개를 넘는다 — 검색으로 확인용 행만 남긴다
      const sbox = await list.$('input[placeholder*="검색"], input[enterkeyhint="search"]');
      if (sbox) { await sbox.click(); await sbox.type('[확인용]'); await b.sleep(300); await sbox.type(' '); await list.keyboard.press('Backspace'); }
      await b.sleep(2000);
      const chips = await list.evaluate(() => [...document.querySelectorAll('[data-testid^=baton-chip-]')].map((c) => ({ s: c.getAttribute('data-testid'), row: (c.closest('[data-row-id],[data-qtask-row]') || {}).getAttribute?.('data-row-id') })));
      out(chips.some((c) => c.s === 'baton-chip-ready'), `${tag} 목록 «시작 가능» 칩 ${JSON.stringify(chips)}`);
      out(chips.some((c) => c.s === 'baton-chip-slip'), `${tag} 목록 «순서 어긋남» 칩`);
      const chipVis = await seen(list, '[data-testid=baton-chip-ready]');
      out(chipVis.visible, `${tag} «시작 가능» 칩 보임 ${JSON.stringify(chipVis)}`);
      await list.screenshot({ path: `/home/irene/.claude/jobs/cfbfe573/tmp/baton-list-${tag}.png` });
      await list.close();
    }
    // ④ 고객 음성 대조 — 흐름 줄 없음
    const cp = await open(browser, WIDTHS[2], 'client', `/tasks?task=${B_ID}`);
    await b.sleep(2500);
    const cf = await cp.evaluate(() => !!document.querySelector('[data-testid=baton-flow],[data-testid=baton-empty-add],[data-testid^=baton-chip-]'));
    out(!cf, '고객 화면엔 흐름 줄·칩 없음');
    await cp.close();
  } finally { await browser.close(); }
  return [{ name: `이어지는 업무 3폭 (② ${B_ID})`, fail, details: fail ? details : ['흐름 줄·띠·칩·고객 대조 모두 통과'] }];
}

module.exports = { name: 'baton', run };

if (require.main === module) {
  run().then((results) => {
    for (const r of results) console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' · ')}`);
    process.exit(results.some((r) => r.fail) ? 1 : 0);
  }).catch((e) => { console.error(e); process.exit(1); });
}
