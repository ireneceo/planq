// canary-handoff — 맡기기 = 초대 (docs/FIRST_DAY_DESIGN.md §4 · 2026-12-30)
//   ① 대표: 업무 상세 «이메일로 맡기기» → 확인창에 받는 주소·할 일·멤버 수 → 취소하면 아무것도 안 남음 → 보내면 «수락하면» 꼬리
//   ② 초대 화면(로그인 전): 건수·마감은 보이고 제목·고객사는 없다
//   ③ 합류한 직원: 그 할 일이 열린 채 착지 · 출근 창이 덮지 않는다(폰·데스크탑)
//   ④ 멤버(대표 아님)에게는 «이메일로 맡기기» 가 없다(대조군)
//   받는 주소는 .example(발송 차단 주소)뿐 — 실제 메일이 나가지 않는다. 대조군 HO_CONTROL=1 — 대기를 지우고 합류 → ②③ 빨강.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const { purgeFixture } = require('./lib/purge-fixture');

const PASSWORD = 'FirstDay2026!';
const API = 'http://127.0.0.1:3003';
const CONTROL = process.env.HO_CONTROL === '1';
const SHOT = process.env.FD_SHOT || null;
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { key: '태블릿 820', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const seen = (page, sel) => page.evaluate((s) => {
  const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 16));
  return !!h && (el === h || el.contains(h));
}, sel);

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = [];
  let browser = null;
  try {
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const hash = await bcrypt.hash(PASSWORD, 12);
    const stamp = Date.now();
    const mail = (t) => `ho-${t}-${stamp}@handoff.example`;
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: mail(tag), username: `ho${tag}${stamp}`, password_hash: hash, name: `맡김 ${tag}`, language: 'ko', platform_role: 'user',
        email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version,
      });
      made.push(u.id); return u;
    };
    const owner = await mkUser('own'); const mem = await mkUser('mem');
    const token = (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: owner.email, password: PASSWORD }) })).json()).data.token;
    const biz = (await (await fetch(`${API}/api/businesses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ brand_name: `[확인용] 맡기기 ${stamp}`, industry: 'design', plan_code: 'pro', default_language: 'ko', timezone: 'Asia/Seoul' }) })).json()).data.id;
    await M.Business.update({ first_request: 'done' }, { where: { id: biz } });
    await M.BusinessMember.update({ nav_prefs: null }, { where: { business_id: biz } });   // 쓸 기능 고르기(/first/menus)도 끝낸 상태
    await M.BusinessMember.create({ business_id: biz, user_id: mem.id, role: 'member', joined_at: new Date(Date.now() - 5 * 864e5) });
    ({ browser } = await b.launch({}));
    const open = async (vp, user) => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('i18nextLng', 'ko'); } catch { /* */ } });
      if (user) { await page.goto(`${b.BASE}/login`, { waitUntil: 'domcontentloaded' }); await b.login(page, { email: user.email, password: PASSWORD }); }
      return page;
    };
    const mkTask = (title, by) => M.Task.create({ business_id: biz, title, created_by: by.id, assignee_id: by.id, due_date: '2027-03-05', status: 'not_started', source: 'manual' });
    const openTask = async (page, id) => {
      await page.goto(`${b.BASE}/tasks?task=${id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid=task-detail-grid]', { timeout: 20000 }); await b.sleep(800);
      await page.evaluate(() => { const g = document.querySelector('[data-testid=task-detail-grid]'); if (g && !g.getClientRects().length) document.querySelector('[data-testid=task-detail-meta-toggle]')?.click(); });
      await b.sleep(300);
    };

    await Promise.all(VPS.map(async ({ key, vp }, i) => {
      const to = mail(`new${'abc'[i]}`); const title = `비밀제목 ${'가나다'[i]}`;
      const task = await mkTask(title, owner);
      let page = await open(vp, owner);
      await openTask(page, task.id);
      const has = await page.waitForSelector('[data-testid=delegate-open]', { timeout: 10000 }).then(() => true, () => false);
      push(`${key} · ① 대표에게 «이메일로 맡기기» 가 보인다`, has && await seen(page, '[data-testid=delegate-open]'), '');
      if (!has) { if (SHOT) await page.screenshot({ path: `${SHOT}/ho-${vp.width}-none.png` }); await page.close(); return; }
      await page.$eval('[data-testid=delegate-open]', (e) => e.click());
      await page.waitForSelector('[data-testid=delegate-email]'); await page.type('[data-testid=delegate-email]', to);
      const vis = await seen(page, '[data-testid=delegate-go]');
      if (SHOT) await page.screenshot({ path: `${SHOT}/ho-${vp.width}-field.png` });
      const dialog = () => page.waitForFunction((x) => [...document.querySelectorAll('p')].some((e) => e.innerText.includes(x) && e.getClientRects().length), { timeout: 15000 }, to).then(() => page.evaluate((x) => [...document.querySelectorAll('p')].find((e) => e.innerText.includes(x)).innerText, to), () => '');
      const press = (label) => page.evaluate((l) => { const el = [...document.querySelectorAll('button')].filter((e) => e.getClientRects().length && e.innerText.trim() === l).pop(); el?.click(); return !!el; }, label);
      await page.$eval('[data-testid=delegate-go]', (e) => e.click());
      const text = await dialog();
      if (SHOT) await page.screenshot({ path: `${SHOT}/ho-${vp.width}-confirm.png` });
      push(`${key} · ① 확인창 = 받는 주소·할 일·멤버 수`, vis && text.includes(to) && text.includes(title) && /지금 \d+명/.test(text), text.replace(/\n/g, ' / '));
      await press('취소'); await b.sleep(400);
      push(`${key} · ① 취소하면 아무것도 안 남음`, await M.BusinessMember.count({ where: { business_id: biz, invite_email: to } }) === 0, '');
      await page.$eval('[data-testid=delegate-go]', (e) => e.click()); await dialog(); await press('보내기');
      const wait = await page.waitForSelector('[data-testid=delegate-pending]', { timeout: 15000 }).then(() => page.$eval('[data-testid=delegate-pending]', (e) => e.innerText), () => '');
      push(`${key} · ① 보낸 뒤 «수락하면 담당이 바뀝니다»`, wait.includes(to) && await seen(page, '[data-testid=delegate-pending]'), wait);
      await page.close();

      const inv = await M.BusinessMember.findOne({ where: { business_id: biz, invite_email: to } });
      if (!inv) { push(`${key} · 초대 행`, false, '없음'); return; }
      if (CONTROL) await M.TaskPendingAssign.destroy({ where: { member_id: inv.id } });
      page = await open(vp);
      await page.goto(`${b.BASE}/invite/${inv.invite_token}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid=invite-start]', { timeout: 15000 });
      const body = await page.evaluate(() => document.body.innerText);
      push(`${key} · ② 초대 화면 = 건수·마감, 제목 없음`, body.includes('할 일 1건을 맡겼습니다.') && body.includes('2027.03.05') && !body.includes('비밀제목'), '');
      if (SHOT) await page.screenshot({ path: `${SHOT}/ho-${vp.width}-invite.png` });
      await page.close();

      const nu = await mkUser(`new${'abc'[i]}`);
      page = await open(vp, nu);
      await page.goto(`${b.BASE}/invite/${inv.invite_token}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction((id) => location.pathname === '/tasks' && location.search.includes(`task=${id}`), { timeout: 20000 }, task.id).catch(() => null);
      await page.waitForSelector('[data-testid=task-detail-grid]', { timeout: 20000 }).catch(() => null); await b.sleep(3500);
      const st = await page.evaluate((t) => { const el = [...document.querySelectorAll('h1,h2,h3,input,textarea,div,span')].filter((e) => !e.children.length && (e.innerText || e.value || '').trim() === t && e.getClientRects().length)
        .find((e) => { const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2); return h && (h === e || e.contains(h) || h.contains(e)); });
      return { at: location.pathname + location.search, title: !!el, dialog: [...document.querySelectorAll('[role=dialog]')].filter((e) => e.getClientRects().length).map((e) => e.innerText.slice(0, 60)) }; }, title);
      if (SHOT) await page.screenshot({ path: `${SHOT}/ho-${vp.width}-landed.png` });
      await task.reload();
      push(`${key} · ③ 합류하면 그 할 일이 열려 있다`, st.at.includes(`task=${task.id}`) && st.title && !st.dialog.some((x) => /출근/.test(x)) && task.assignee_id === nu.id, JSON.stringify(st));
      await page.close();
    }));

    const mt = await mkTask('멤버 할 일', mem);
    const page = await open(VPS[2].vp, mem); await openTask(page, mt.id); await b.sleep(1500);
    push('④ 대조군 — 멤버에게는 «이메일로 맡기기» 가 없다', !(await page.$('[data-testid=delegate-open]')) && !!(await page.$('[data-testid=task-detail-grid]')), '');
    await page.close();
  } catch (e) {
    push('오류', false, (e.stack || e.message).slice(0, 400));
  } finally {
    if (browser) await browser.close().catch(() => {});
    try { const r = await purgeFixture(made); push('뒷정리', r.users === made.length, JSON.stringify(r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}

module.exports = { name: '맡기기 = 초대 — 확인창·초대 화면·합류 착지', run };
