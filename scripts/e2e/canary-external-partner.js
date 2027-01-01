// canary-external-partner — «외부 파트너» 가 화면마다 고객과 나뉘어 보이고 추가할 수 있는가 (2026-12-29 D140)
//   3폭: 프로젝트 설정 두 칸 · 캔버스 두 묶음 · 목록 카드 숫자 · Q sales 유형 고르기 · 멤버 초대 안내 · 추가 창(유형·계정 없음 안내) ·
//   새 프로젝트 창 [+ 새 외부 파트너] → 줄에 붙음 · 고객 화면에는 «외부 파트너» 글자 0(대조: 대표 화면에는 있음).
//   서버 규칙은 dev-backend/scripts/check-external-partner.js 가 잰다.
require('./lib/mem-slot');
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
const jwt = require('/opt/planq/dev-backend/node_modules/jsonwebtoken');
const BIZ = 6; const API = 'http://127.0.0.1:3003'; const T0 = Date.now();
const SHOT = process.env.EP_SHOT || '';
const VPS = [{ n: 'phone', w: 390, h: 844 }, { n: 'tablet', w: 820, h: 1180 }, { n: 'desktop', w: 1440, h: 900 }].filter((v) => !process.env.EP_VP || process.env.EP_VP === v.n);

async function run() {
  const M = require('/opt/planq/dev-backend/models');
  const results = [];
  const push = (name, ok, msg = '') => results.push({ name, fail: ok ? 0 : 1, details: [String(msg)] });
  let browser = null; let pid = null; const cids = [];
  try {
    const owner = await M.User.findOne({ where: { email: 'owner@test.planq.kr' } });
    const cu = await M.User.findOne({ where: { email: 'client@test.planq.kr' } });
    const tok = jwt.sign({ userId: owner.id, email: owner.email }, process.env.JWT_SECRET, { expiresIn: '20m' });
    const api = async (m, p, body) => (await (await fetch(API + p, { method: m, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json()).data;
    pid = (await api('POST', '/api/projects', { business_id: BIZ, name: `EP카나리 ${T0}` })).id;
    const cl = await M.Client.findOne({ where: { business_id: BIZ, user_id: cu.id, status: 'active' } });
    await api('POST', `/api/projects/${pid}/clients`, { client_id: cl.id });
    cids.push((await api('POST', `/api/projects/${pid}/clients`, { name: 'EP 프리', kind: 'freelancer' })).client_id);

    ({ browser } = await b.launch());
    for (const v of VPS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: v.w, height: v.h, isMobile: v.n === 'phone', hasTouch: v.n === 'phone' });
      let n429 = 0; page.on('response', (r) => { if (r.status() === 429) n429 += 1; });
      const shot = async (n) => { if (SHOT) await page.screenshot({ path: `${SHOT}/${v.n}-${n}.png` }); };
      const see = (sel) => page.evaluate((s) => {
        const el = document.querySelector(s); if (!el) return { ok: false, why: '없음' };
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + Math.min(r.height / 2, 14));
        return { ok: r.width > 1 && r.height > 1 && r.right <= window.innerWidth + 1 && !!hit && (el === hit || el.contains(hit)), text: el.innerText, w: Math.round(r.width) };
      }, sel);
      const open = async (url, sel) => { await page.goto(b.BASE + url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector(sel, { timeout: 20000 }).catch(() => null); await b.sleep(1200); };
      // 늦게 오는 칸이 버튼을 밀면 빈 곳을 누른다 — 자리가 0.6초 그대로일 때까지 기다린다
      const settle = async (sel) => { let prev = ''; let same = 0; for (let i = 0; i < 40 && same < 3; i++) { const y = await page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? `${r.x},${r.y}` : ''; }, sel); same = y && y === prev ? same + 1 : 0; prev = y; await b.sleep(200); } };
      const click = async (sel) => { await page.waitForSelector(sel, { timeout: 10000 }); await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await settle(sel); await page.click(sel); await b.sleep(700); };

      if (!await devLogin(page, 'owner', `/projects/p/${pid}?tab=settings`)) { push(`login:${v.n}`, false, '로그인 실패'); continue; }
      // 칸보다 목록이 늦게 온다 — 재려는 글자·줄이 나올 때까지 기다린 뒤 잰다. 끝내 안 나오면 그대로 빨강(2027-01-01 — 밤마다 다른 폭이 빨갰다)
      const until = (fn, ...a) => page.waitForFunction(fn, { timeout: 15000 }, ...a).catch(() => null);
      await page.waitForSelector('[data-testid="project-partners-card"]', { timeout: 20000 }).catch(() => null);
      await until(() => { const t = document.querySelector('[data-testid="project-partners-card"]')?.innerText || ''; return /EP 프리/.test(t) && /프리랜서/.test(t); });   // 새 브라우저(영어)는 계정 언어(한국어) 번역을 받을 때까지 잠깐 영어다
      const pc = await see('[data-testid="project-partners-card"]'); await shot('settings');
      const cc = await see('[data-testid="project-clients-card"]');
      push(`settings:${v.n}`, pc.ok && cc.ok && /EP 프리/.test(pc.text) && /프리랜서/.test(pc.text) && !/EP 프리/.test(cc.text), `파트너 ${pc.w}px 보임 ${pc.ok} «${(pc.text || pc.why || '').replace(/\s+/g, ' ').slice(0, 80)}» · 고객 ${cc.w}px 보임 ${cc.ok}`);

      await click('[data-testid="project-partner-add"]');
      const kindBox = await see('[data-testid="clients-add-kind"]'); const na = await see('[data-testid="clients-add-partner-noaccount"]'); await shot('drawer');
      await click('[data-testid="clients-add-partner-to-invite"]');
      const inv = await page.evaluate(() => document.querySelector('[data-testid="clients-add-mode-invite"]')?.getAttribute('aria-selected'));
      push(`drawer:${v.n}`, kindBox.ok && /프리랜서/.test(kindBox.text) && na.ok && inv === 'true', `유형 ${kindBox.ok} 안내 ${na.ok} 초대로 바뀜 ${inv}`);

      await open(`/projects/p/${pid}`, 'body'); await until(() => /외부 파트너/.test(document.body.innerText) && /EP 프리/.test(document.body.innerText));
      const canvas = await page.evaluate(() => document.body.innerText); await page.evaluate(() => { const e = [...document.querySelectorAll('*')].find((x) => x.children.length === 0 && x.textContent.trim() === '외부 파트너'); e?.scrollIntoView({ block: 'center' }); }); await shot('canvas');
      push(`canvas:${v.n}`, /외부 파트너/.test(canvas) && /EP 프리/.test(canvas), `묶음 ${/외부 파트너/.test(canvas)} · 이름 ${/EP 프리/.test(canvas)} · ${page.url()} · «${canvas.replace(/\s+/g, ' ').slice(0, 120)}»`);

      await open('/sale?tab=clients&kind=partner', '[data-testid="sale-filter-row"]');
      if (v.n === 'phone') { const t = await page.$('[data-testid="sale-kind-filter"]'); if (!t || !(await see('[data-testid="sale-kind-filter"]')).ok) await click('[data-testid="sale-filter-toggle"]'); }
      await until(() => document.querySelector('[data-testid^="sale-row-"]') && /외부 파트너 \d+/.test(document.querySelector('[data-testid="sale-kind-filter"]')?.innerText || ''));
      const kf = await see('[data-testid="sale-kind-filter"]'); await shot('sale');
      const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="sale-row-"]')].map((r) => r.innerText));
      push(`sale:${v.n}`, kf.ok && /외부 파트너 \d+/.test(kf.text) && rows.length > 0 && rows.every((r) => /프리랜서|협력사|기타/.test(r)), `${kf.text} · ${rows.length}줄`);

      await open('/business/members', 'body');
      await page.waitForFunction(() => document.body.innerText.includes('owner@test.planq.kr') && [...document.querySelectorAll('button')].some((x) => x.textContent.trim() === '멤버 초대'), { timeout: 20000 }).catch(() => null);
      await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '멤버 초대')?.click()); await b.sleep(700);
      const hint = await see('[data-testid="invite-partner-hint"]'); await shot('members');
      push(`members:${v.n}`, hint.ok, hint.text || hint.why);
      if (hint.ok) { await page.click('[data-testid="invite-partner-hint"] a'); await b.sleep(2500); const k = await see('[data-testid="clients-add-kind"]'); push(`members-link:${v.n}`, k.ok && /프리랜서/.test(k.text), page.url()); }

      // 새 프로젝트 창 — 추가 창이 위에 뜨고, 만든 사람이 줄에 붙는다
      await open('/projects', 'body');
      await page.evaluate((nm) => { const c = [...document.querySelectorAll('*')].filter((x) => x.textContent.includes(nm)).pop(); c?.scrollIntoView({ block: 'center' }); }, `EP카나리 ${T0}`);
      await page.waitForFunction((nm) => !document.body.innerText.includes('불러오는 중') && document.body.innerText.split(nm).length > (window.innerWidth > 600 ? 2 : 1), { timeout: 20000 }, `EP카나리 ${T0}`).catch(() => null);
      const card = await page.evaluate((nm) => { const n = [...document.querySelectorAll('*')].filter((x) => x.children.length === 0 && x.textContent.trim() === nm).pop(); let e = n; for (let i = 0; e && i < 8; i++, e = e.parentElement) if (/1명 · 파트너 1/.test(e.innerText)) return e.innerText.split('EP카나리').length === 2; return false; }, `EP카나리 ${T0}`); await shot('list');
      push(`card:${v.n}`, card);
      await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => /새 프로젝트/.test(x.textContent + (x.getAttribute('aria-label') || '')))?.click()); await b.sleep(1500);
      await click('[data-testid="newproject-partner-add"]');
      const over = await see('[data-testid="clients-add-kind"]'); await shot('newproject-drawer');
      const nm = `EP 새 ${v.n}`;
      if (over.ok) {
        await page.evaluate(() => { const i = document.querySelector('[data-testid="clients-add-kind"]').previousElementSibling.querySelector('input'); i.focus(); });
        await page.keyboard.type(nm); await click('[data-testid="clients-add-submit"]'); await b.sleep(2000);
      }
      const row = await page.evaluate(() => [...document.querySelectorAll('[data-testid="newproject-client-row"]')].map((r) => r.innerText).join('|')); await shot('newproject');
      const made = await M.Client.findOne({ where: { business_id: BIZ, display_name: nm }, order: [['id', 'DESC']] }); if (made) cids.push(made.id);
      push(`newproject:${v.n}`, over.ok && row.includes(nm) && /프리랜서/.test(row) && made?.kind === 'freelancer' && made?.status === 'managed', `창 위 ${over.ok} · 줄 ${row}`);
      // 요청 한도에 걸렸으면 위 빨강은 화면 탓이 아니다 — 따로 다시 잰다
      if (n429) results.push({ name: `ratelimit:${v.n}`, unmeasured: true, details: [`⚪ 429 ${n429}건 — 단독으로 다시`] });
      await ctx.close();

      const cctx = await browser.createBrowserContext(); const cp = await cctx.newPage(); await cp.setViewport({ width: v.w, height: v.h });
      const inn = await devLogin(cp, 'client', `/projects/p/${pid}`); await b.sleep(2000);
      const txt = await cp.evaluate(() => document.body.innerText); if (SHOT) await cp.screenshot({ path: `${SHOT}/${v.n}-client.png` });
      push(`client:${v.n}`, inn && txt.includes(`EP카나리 ${T0}`) && !/외부 파트너|프리랜서/.test(txt), '고객 화면에 파트너 글자 0');
      await cctx.close();
    }
  } catch (e) { push('externalpartner', false, e.stack); } finally {
    if (browser) await browser.close().catch(() => null);
    if (pid) for (const T of ['ProjectClient', 'ProjectMember', 'ProjectStatusOption']) await M[T].destroy({ where: { project_id: pid } });
    if (pid) await M.Project.destroy({ where: { id: pid } });
    if (cids.length) await M.Client.destroy({ where: { id: cids, business_id: BIZ } });
  }
  return results;
}
module.exports = { run };
