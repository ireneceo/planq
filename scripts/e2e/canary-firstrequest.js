// canary-firstrequest — 첫날 3단계 /first (docs/FIRST_DAY_DESIGN.md §3·§5 · 2026-12-30)
//   ① 새 워크스페이스의 대표만 /first 로 간다 (대조군: 옛 워크스페이스 대표 · 새 워크스페이스의 멤버는 안 간다)
//   ② 고객사 이름 → 붙여 넣기 → 담당·마감 → 할 일 1건: 고객·마감·출처가 저장되고 누름 수·시간을 잰다. 기기 시간대는 LA(마감이 하루 어긋나지 않나)
//   ③ 끝나면 다시 안 뜬다 · 업무 상세에 «받은 원문» 이 있고 폈을 때 그 글이 보인다
//   ④ «나중에» → 대시보드에 머문다 · «첫 부탁 넣기» 줄로 다시 들어온다 · /setup 은 저절로 안 뜬다
//   ⑤ AI 를 못 불러도(응답 500) 첫 줄이 제목이 되어 그대로 등록된다
//   진짜 AI 3회(폭마다 1회). ★ 만든 계정은 lib/purge-fixture 로 끝까지 지운다(못 지우면 빨강). 외부 발송 없음.
//   대조군 FR_CONTROL=1 — first_request 를 비워 두고 돌린다 → ①② 가 빨강이어야 한다.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const { purgeFixture } = require('./lib/purge-fixture');

const PASSWORD = 'FirstDay2026!';
const API = 'http://127.0.0.1:3003';
const CONTROL = process.env.FR_CONTROL === '1';
const SHOT = process.env.FD_SHOT || null;
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { key: '태블릿 820', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const LINE = '안녕하세요 배너 문구 이걸로 바꿔 주세요, 금요일까지요';
const pathOf = (page) => page.evaluate(() => location.pathname);
const waitPath = (page, p, ms = 20000) => page.waitForFunction((x) => location.pathname === x, { timeout: ms }, p).then(() => true, () => false);
const seen = (page, sel) => page.$eval(sel, (el) => {
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
  return r.width > 0 && r.height > 0 && !!h && (el === h || el.contains(h));
}).catch(() => false);

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = [];
  let browser = null;
  try {
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const hash = await bcrypt.hash(PASSWORD, 12);
    const stamp = Date.now();
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: `fr-${tag}-${stamp}@test.planq.kr`, username: `fr${tag}${stamp}`, password_hash: hash, name: '첫날 시험', language: 'ko', platform_role: 'user',
        email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version,
      });
      made.push(u.id); return u;
    };
    const mkBiz = async (u, n) => {
      const l = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASSWORD }) })).json();
      const r = await (await fetch(`${API}/api/businesses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l.data.token}` }, body: JSON.stringify({ brand_name: `[확인용] 첫날 ${n}`, industry: 'design', default_language: 'ko', timezone: 'Asia/Seoul' }) })).json();
      await M.BusinessMember.update({ nav_prefs: null }, { where: { business_id: r.data.id, user_id: u.id } });   // 쓸 기능 고르기는 끝낸 상태 — 그 화면은 --suite firstmenus
      if (CONTROL) await M.Business.update({ first_request: null }, { where: { id: r.data.id } });
      return r.data.id;
    };
    ({ browser } = await b.launch({}));
    const open = async (user, vp, prep) => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await page.emulateTimezone('America/Los_Angeles');
      await page.evaluateOnNewDocument(() => { try { localStorage.setItem('i18nextLng', 'ko'); } catch { /* */ } });
      if (prep) await prep(page);
      await page.goto(`${b.BASE}/login`, { waitUntil: 'domcontentloaded' });
      await b.login(page, { email: user.email, password: PASSWORD });
      await page.goto(`${b.BASE}/dashboard`, { waitUntil: 'domcontentloaded' });
      return page;
    };
    const walk = async (page, name, text) => {
      await page.waitForSelector('[data-testid=first-client]', { timeout: 20000 });
      await page.type('[data-testid=first-client]', name); await page.click('[data-testid=first-next]');
      await page.waitForSelector('[data-testid=first-text]'); await page.type('[data-testid=first-text]', text); await page.click('[data-testid=first-next]');
      await page.waitForSelector('[data-testid=first-title]', { timeout: 60000 });
    };

    let doneOwner = null; let doneTask = null;
    for (const [i, { key, vp }] of VPS.entries()) {
      const owner = await mkUser(['a', 'b', 'c'][i]); const biz = await mkBiz(owner, `${stamp}-${i}`);
      const page = await open(owner, vp);
      const went = await waitPath(page, '/first', 15000);
      push(`${key} · ① 새 워크스페이스 대표 → /first`, went, await pathOf(page));
      if (!went) { await page.close(); continue; }
      const t0 = Date.now();
      await walk(page, '한빛카페', LINE);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const vis = [await seen(page, '[data-testid=first-title]'), await seen(page, '[data-testid=first-assignee]'), await seen(page, '[data-testid=first-due]'), await seen(page, '[data-testid=first-save]')];
      if (SHOT) await page.screenshot({ path: `${SHOT}/fr-${vp.width}-s3.png`, fullPage: true });
      const items = (await page.$$('[data-testid=first-item]')).length;
      await page.click('[data-testid=first-save]');
      await page.waitForSelector('[data-testid=first-done]', { timeout: 20000 });
      const sec = Math.round((Date.now() - t0) / 100) / 10;
      if (SHOT) await page.screenshot({ path: `${SHOT}/fr-${vp.width}-done.png`, fullPage: true });
      const rows = await M.Task.findAll({ where: { business_id: biz } });
      const row = rows[0]; const c = row && await M.Client.findByPk(row.client_id); const src = row && await M.TaskSource.findOne({ where: { task_id: row.id } });
      const due = row?.due_date ? new Date(row.due_date).toISOString().slice(0, 10) : null;
      const kst = new Date(Date.now() + 9 * 3600e3); const add = (5 - kst.getUTCDay() + 7) % 7; const want = new Date(kst.getTime() + add * 864e5).toISOString().slice(0, 10);
      push(`${key} · ② 부탁 한 줄 = 할 일 1건 · 고객·마감·원문 저장`, rows.length === 1 && items === 1 && c?.company_name === '한빛카페' && due === want && row.created_via === 'paste' && LINE.includes(src?.text || '없음'), `${sec}초 · 누름 5 · «${row?.title}» 마감 ${due}(기대 ${want}) 고객 ${c?.company_name}`);
      push(`${key} · ② 네 칸이 다 보이고 가로 넘침 없음`, vis.every(Boolean) && over <= 0, `${vis} ${over}`);
      if (i === 0) { doneOwner = owner; doneTask = row; }
      if (i === 0 && row) {
        await page.goto(`${b.BASE}/dashboard`, { waitUntil: 'domcontentloaded' }); await b.sleep(4000);
        push('③ 끝나면 다시 안 뜬다', (await pathOf(page)) === '/dashboard' && (await M.Business.findByPk(biz)).first_request === 'done', await pathOf(page));
        await page.goto(`${b.BASE}/tasks?task=${row.id}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid=received-source-toggle]', { timeout: 20000 });
        await page.$eval('[data-testid=received-source-toggle]', (e) => { e.scrollIntoView({ block: 'center' }); e.click(); });
        await page.waitForSelector('[data-testid=received-source-text]', { timeout: 5000 });
        push('③ 업무 상세 «받은 원문»', await seen(page, '[data-testid=received-source-text]') && (await page.$eval('[data-testid=received-source-text]', (e) => e.innerText)) === src.text, src.text);
        if (SHOT) await page.screenshot({ path: `${SHOT}/fr-task.png` });
      }
      await page.close();
    }
    void doneOwner; void doneTask;

    // ① 대조군 — 옛 워크스페이스 대표 · 새 워크스페이스 멤버
    const old = await mkUser('old'); const ob = await mkBiz(old, `${stamp}-old`);
    await M.Business.update({ first_request: null, setup_prompt: null }, { where: { id: ob } });
    let page = await open(old, VPS[2].vp); await b.sleep(5000);
    push('① 대조군 — 옛 워크스페이스 대표는 안 간다', (await pathOf(page)) === '/dashboard', await pathOf(page)); await page.close();

    // ④ 나중에 → 대시보드 → 다시 들어오기
    const later = await mkUser('later'); const lb = await mkBiz(later, `${stamp}-later`);
    const mem = await mkUser('mem'); await M.BusinessMember.create({ business_id: lb, user_id: mem.id, role: 'member', joined_at: new Date() });
    page = await open(mem, VPS[0].vp); await b.sleep(5000);
    push('① 대조군 — 새 워크스페이스의 멤버는 안 간다', (await pathOf(page)) === '/dashboard', await pathOf(page)); await page.close();
    // «나중에» 를 서버가 못 받아도 갇히지 않는다
    page = await open(later, VPS[0].vp, async (p) => {
      await p.setRequestInterception(true);
      p.on('request', (r) => (r.url().endsWith('/first-request') && r.method() === 'PUT' ? r.respond({ status: 500, contentType: 'application/json', body: '{"success":false}' }) : r.continue()));
    });
    await waitPath(page, '/first'); await page.waitForSelector('[data-testid=first-later]'); await page.click('[data-testid=first-later]');
    { const out = await waitPath(page, '/dashboard'); await b.sleep(4000); push('④ «나중에» 저장이 실패해도 대시보드에 머문다', out && (await pathOf(page)) === '/dashboard', await pathOf(page)); }
    await page.close();
    page = await open(later, VPS[2].vp, async (p) => {
      await p.setRequestInterception(true);
      p.on('request', (r) => (r.url().endsWith('/api/tasks/ai-create') && r.method() === 'POST' ? r.respond({ status: 500, contentType: 'application/json', body: '{"success":false}' }) : r.continue()));
    });
    if (await waitPath(page, '/first', 15000)) {
      await page.waitForSelector('[data-testid=first-later]'); await page.click('[data-testid=first-later]');
      const at = await waitPath(page, '/dashboard'); await b.sleep(4000);
      push('④ 나중에 → 대시보드에 머문다(/setup 도 안 뜬다)', at && (await pathOf(page)) === '/dashboard', await pathOf(page));
      const go = await page.waitForSelector('[data-testid=onboarding-go-first_request]', { timeout: 15000 }).catch(() => null);
      push('④ «첫 부탁 넣기»·«세팅 초안» 줄이 있다', !!go && !!(await page.$('[data-testid=onboarding-go-setup_draft]')), '');
      if (go) {
        await page.$eval('[data-testid=onboarding-go-first_request]', (e) => e.click()); await waitPath(page, '/first');
        await walk(page, '서울공방', '간판 시안 보내 주세요\n감사합니다');
        const title = await page.$eval('[data-testid=first-title]', (e) => e.value);
        await page.click('[data-testid=first-save]'); await page.waitForSelector('[data-testid=first-done]', { timeout: 20000 });
        push('⑤ AI 가 안 돼도 첫 줄이 제목으로 등록', title === '간판 시안 보내 주세요' && await M.Task.count({ where: { business_id: lb } }) === 1, title);
      }
    } else push('④ 나중에', false, `/first 로 안 감 ${await pathOf(page)}`);
    await page.close();
  } catch (e) {
    push('오류', false, e.message.slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    try { const r = await purgeFixture(made); push('뒷정리', r.users === made.length, JSON.stringify(r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}

module.exports = { name: '첫날 3단계 /first — 누가 가나·붙여 넣기 → 할 일·나중에·원문', run };
