// canary-firstday-d — 첫날 앱 안 화면 (docs/FIRST_DAY_DESIGN.md §4~§7·§9 D · 2026-12-31)
//   ① 붙여 넣기 카드: 폰 대시보드 맨 위 · 부탁 둘 = 할 일 둘 · 고객·원문 저장 · 태블릿·PC 에는 없다(Cue 업무 추가 창의 탭으로)
//   ② 줄인 메뉴: 안내 줄이 보이고 숨긴 메뉴(/bills)가 주소로는 열린다 · «전체 메뉴 보기» 한 번에 되돌아온다(다시 열어도)
//   ③ 합류한 직원: «맡은 일» 이 «팀 적응 단계» 보다 위
//   ④ «여기서 막히셨나요?» — 대시보드·업무·초대로 들어온 업무
//   ⑤ 고객 링크: 확정 문장 + 주소 · 그 주소가 그 고객 방만 연다 · 동시에 두 번 = 방 하나 · 고객 403 · 남의 고객 404 · 다른 고객이 있는 방은 안 쓴다
//   ⑥ 대조군 — 옛 워크스페이스(first_request 없음)에는 ①~⑤ 화면이 하나도 없다
//   영어 화면은 태블릿에서 본다(한글이 남으면 빨강). 진짜 AI 3회. 만든 계정은 끝까지 지운다. 외부 발송 없음.
//   대조군 FDD_CONTROL=1 — 새 워크스페이스의 first_request 를 비우고 돌린다 → ①③④⑤ 화면이 빨강이어야 한다.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const { purgeFixture } = require('./lib/purge-fixture');

const PASSWORD = 'FirstDay2026!';
const API = 'http://127.0.0.1:3003';
const CONTROL = process.env.FDD_CONTROL === '1';
const SHOT = process.env.FD_SHOT || null;
const VPS = [
  { key: '폰 390', lang: 'ko', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { key: '태블릿 820(영어)', lang: 'en', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', lang: 'ko', vp: { width: 1440, height: 900 } },
];
const TWO = '한빛카페입니다. 배너 문구 이걸로 바꿔 주세요, 금요일까지요.\n그리고 명함 시안도 하나 보내 주세요.';
const T = (id) => `[data-testid=${id}]`;
const seenNow = (page, sel) => page.evaluate((s) => {
  // 상세 패널에 가린 뒤쪽 줄이 같이 있을 수 있다 — 하나라도 실제로 눌리는 자리에 있으면 보이는 것이다
  return [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).some((el) => {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 16));
    return !!h && (el === h || el.contains(h));
  });
}, sel);
// 서버가 바쁘면 화면이 늦게 찬다 — 정해진 시간 대신 나올 때까지 본다
const seen = async (page, sel, ms = 20000) => { const end = Date.now() + ms; for (;;) { if (await seenNow(page, sel)) return true; if (Date.now() > end) return false; await b.sleep(400); } };
const wait = (page, sel, ms = 15000) => page.waitForSelector(sel, { timeout: ms }).then(() => true, () => false);
const click = (page, sel) => page.$eval(sel, (e) => e.click());
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const topOf = (page, sel) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); return e ? Math.round(e.getBoundingClientRect().top) : null; }, sel);

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = [];
  let browser = null;
  try {
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const hash = await bcrypt.hash(PASSWORD, 12);
    const stamp = Date.now();
    const mkUser = async (tag, language = 'ko') => {
      const u = await M.User.create({
        email: `fdd-${tag}-${stamp}@handoff.example`, username: `fdd${tag}${stamp}`, password_hash: hash, name: language === 'en' ? 'Dana Tester' : '첫날 시험', language, platform_role: 'user',
        email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version,
      });
      made.push(u.id); return u;
    };
    const tokenOf = async (u) => (await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASSWORD }) })).json()).data.token;
    const call = async (tok, method, path, body) => { const r = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
    const mkBiz = async (tok, n, first = 'done', lang = 'ko') => {
      const id = (await call(tok, 'POST', '/api/businesses', { brand_name: `[확인용] FDD ${n}`, industry: 'design', plan_code: 'pro', default_language: lang, timezone: 'Asia/Seoul' })).body.data.id;
      await M.Business.update({ first_request: CONTROL ? null : first, setup_prompt: null }, { where: { id } });
      return id;
    };
    const mkClient = (biz, name, user) => M.Client.create({ business_id: biz, display_name: name, company_name: name, status: 'active', user_id: user?.id || null });
    ({ browser } = await b.launch({}));
    const open = async (vp, user, lang = 'ko') => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument((l) => { try { localStorage.setItem('i18nextLng', l); } catch { /* */ } }, lang);
      await page.goto(`${b.BASE}/login`, { waitUntil: 'domcontentloaded' }); await b.login(page, { email: user.email, password: PASSWORD });
      return page;
    };
    const go = async (page, p) => { await page.goto(`${b.BASE}${p}`, { waitUntil: 'domcontentloaded' }); await b.sleep(2500); };
    const shot = async (page, n) => { if (SHOT) await page.screenshot({ path: `${SHOT}/fdd-${n}.png` }); };
    const linked = [];

    await Promise.all(VPS.map(async ({ key, vp, lang }, i) => {
      const phone = vp.width <= 768;
      const owner = await mkUser(`o${'abc'[i]}`, lang); const tok = await tokenOf(owner);
      const biz = await mkBiz(tok, `${stamp}-${i}`, 'done', lang);
      const client = await mkClient(biz, '한빛카페');
      const page = await open(vp, owner, lang);
      await go(page, '/dashboard');

      // ②
      await wait(page, T('nav-starter'), 20000);   // 접힌 메뉴는 화면 밖에 있을 뿐 자리는 있다 — 좁은 폭은 늘 연다
      if (vp.width <= 1024) { await page.evaluate(() => [...document.querySelectorAll('button')].find((x) => x.getClientRects().length && /펼치기|expand sidebar/i.test(x.getAttribute('aria-label') || ''))?.click()); await b.sleep(900); }
      const links = () => page.evaluate(() => [...document.querySelectorAll('nav a[href], aside a[href]')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('href')));
      const n0 = (await links()).length; const see = await seen(page, T('nav-starter-all'));
      await shot(page, `${vp.width}-nav`);
      let n1 = 0;
      if (see) { await click(page, T('nav-starter-all')); await b.sleep(1500); n1 = (await links()).length; }
      const gone = !(await page.$(T('nav-starter')));
      const read = () => sequelize.query('SELECT nav_prefs FROM business_members WHERE business_id=? AND user_id=?', { replacements: [biz, owner.id] }).then((x) => x[0]);
      let row = await read(); for (let k = 0; k < 30 && row[0].nav_prefs !== null; k += 1) { await b.sleep(300); row = await read(); }
      push(`${key} · ② 줄인 메뉴 안내 → 한 번에 전체 메뉴`, see && gone && n1 > n0 && row[0].nav_prefs === null, `메뉴 ${n0} → ${n1} · 저장 ${JSON.stringify(row[0].nav_prefs)}`);

      // ① · ④ 대시보드
      await go(page, '/dashboard');
      const card = await wait(page, T('dashboard-paste'), phone ? 10000 : 2500);
      if (phone) {
        const vis = card && await seen(page, T('paste-text')) && await seen(page, T('paste-read'));
        await page.evaluate(() => { [...document.querySelectorAll('*')].forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }); }); await shot(page, `${vp.width}-dash`);
        push(`${key} · ① 붙여 넣기 카드가 맨 위에 보인다`, vis && (await overflow(page)) <= 0, `top ${await topOf(page, T('dashboard-paste'))}`);
      } else push(`${key} · ① 대시보드에 붙여 넣기 카드 없음(폰 전용)`, !card, '');
      push(`${key} · ④ 대시보드 «여기서 막히셨나요?»`, await seen(page, T('stuck-open')), '');

      if (!phone) {
        await go(page, '/tasks'); await wait(page, T('stuck-open'), 20000);
        push(`${key} · ④ 업무 화면 «여기서 막히셨나요?»`, await seen(page, T('stuck-open')), '');
        await shot(page, `${vp.width}-tasks`);
        await click(page, T('qtask-ai-open')).catch(() => null);
        const tab = await wait(page, T('ai-tab-paste'), 15000);
        push(`${key} · ① Cue 업무 추가 창에 «붙여 넣기» 탭`, tab && await seen(page, T('ai-tab-paste')), '');
        if (tab) { await click(page, T('ai-tab-paste')); await wait(page, T('paste-text'), 5000); }
      }
      if (await page.$(T('paste-text'))) {
        const t0 = Date.now();
        await page.type(T('paste-text'), TWO, { delay: 0 }); await click(page, T('paste-read'));
        const got = await wait(page, T('paste-item'), 60000); await b.sleep(1500);
        const items = (await page.$$(T('paste-item'))).length;
        const vis = got && await seen(page, T('paste-title')) && await seen(page, T('paste-due')) && await seen(page, T('paste-who')) && await seen(page, T('paste-client')) && await seen(page, T('paste-save'));
        const over = await overflow(page); const ko = lang === 'en' ? await page.$eval(T('paste-result'), (e) => { const c = e.cloneNode(true); return (c.innerText.match(/[가-힣]+/g) || []).filter((x) => !/한빛카페/.test(x)).join(','); }) : '';
        await shot(page, `${vp.width}-result`);
        await click(page, T('paste-save'));
        for (let k = 0; k < 40 && (await M.Task.count({ where: { business_id: biz } })) < items; k += 1) await b.sleep(250);
        const sec = Math.round((Date.now() - t0) / 100) / 10; await b.sleep(1200);
        const rows = await M.Task.findAll({ where: { business_id: biz }, order: [['id', 'ASC']] });
        const src = await M.TaskSource.findAll({ where: { task_id: rows.map((r) => r.id) } });
        const ev = await sequelize.query("SELECT kind, meta FROM onboarding_events WHERE business_id=? AND kind LIKE 'paste%'", { replacements: [biz] }).then((r) => r[0], () => null);
        push(`${key} · ① 부탁 둘 = 할 일 둘 · 고객·담당·원문 저장`, rows.length === 2 && items === 2 && rows.every((r) => r.created_via === 'paste' && r.client_id === client.id && r.assignee_id === owner.id) && src.length === 2 && src.every((s) => TWO.includes(s.text)), `${sec}초 · ${rows.map((r) => `${r.title}/${r.client_id === client.id ? '고객○' : '고객×'}`).join(' · ')}`);
        push(`${key} · ① 칸이 다 보이고 넘침·남은 한글 없음`, vis && over <= 0 && !ko, `넘침 ${over} ${ko}`);
        push(`${key} · 기록 paste_open·paste_done`, !!ev && ev.some((e) => e.kind === 'paste_open') && ev.some((e) => e.kind === 'paste_done'), JSON.stringify(ev));
      } else push(`${key} · ① 붙여 넣기 칸`, false, '없음');
      await go(page, '/bills');
      push(`${key} · ② 메뉴에 없던 화면도 주소로 열린다`, (await page.evaluate(() => location.pathname)) === '/bills', '');

      // ⑤ 화면
      const task = await M.Task.create({ business_id: biz, title: lang === 'en' ? 'Fix banner' : '배너 고치기', created_by: owner.id, assignee_id: owner.id, client_id: client.id, status: 'not_started', source: 'manual' });
      await go(page, `/tasks?task=${task.id}`);
      if (await wait(page, T('client-link-open'))) {
        const vis = await seen(page, T('client-link-open'));
        await click(page, T('client-link-open')); await wait(page, T('client-link-text'));
        const text = await page.$eval(T('client-link-text'), (e) => e.innerText).catch(() => '');
        const url = (text.match(/https?:\/\/\S+$/) || [''])[0];
        const wantKo = `한빛카페님, 문의하실 일이 있으면 이 페이지에 남겨 주세요. 가입하지 않아도 열리고, 저희 팀이 바로 확인합니다. ${url}`;
        const vis2 = await seen(page, T('client-link-copy')); await shot(page, `${vp.width}-link`);
        push(`${key} · ⑤ 고객 링크 문장`, vis && vis2 && !!url && (lang === 'ko' ? text === wantKo : text.startsWith('Hi 한빛카페')) && (await overflow(page)) <= 0, text);
        linked[i] = ({ url, biz, tok, client, owner });
      } else push(`${key} · ⑤ 고객 링크 단추`, false, '없음');
      await page.close();

      // ③ · ④ 초대로 들어온 직원
      const mem = await mkUser(`m${'abc'[i]}`, lang); await M.BusinessMember.create({ business_id: biz, user_id: mem.id, role: 'member', joined_at: new Date() });
      const mt = await M.Task.create({ business_id: biz, title: lang === 'en' ? 'Assigned one' : '맡은 할 일', created_by: owner.id, assignee_id: mem.id, due_date: '2027-03-05', status: 'not_started', source: 'manual' });
      const mp = await open(vp, mem, lang); await go(mp, '/dashboard'); await wait(mp, T('dashboard-handed'), 10000);
      const a = await topOf(mp, T('dashboard-handed')); await wait(mp, T('onboarding-checklist'), 4000); const c = await topOf(mp, T('onboarding-checklist'));
      await shot(mp, `${vp.width}-member`);
      push(`${key} · ③ «맡은 일» 이 적응 단계보다 위`, a !== null && (c === null || a < c) && await seen(mp, T('dashboard-handed')), `맡은 일 ${a} · 적응 단계 ${c}`);
      await go(mp, `/tasks?task=${mt.id}&from=invite`); await wait(mp, T('stuck-open'), 10000);
      push(`${key} · ④ 초대로 들어온 업무 «여기서 막히셨나요?»`, await seen(mp, T('stuck-open')), ''); await shot(mp, `${vp.width}-invited`);
      await mp.close();
    }));

    // ⑤ 서버 규칙
    if (linked[0]) {
      const { url, biz, tok, client } = linked[0];
      const P = (c, z = biz) => `/api/conversations/${z}/client-link/${c}`;
      const again = await call(tok, 'POST', P(client.id));
      push('⑤ 다시 누르면 같은 주소', again.status === 200 && again.body.data.url === url && again.body.data.room_created === false, `${again.status}`);
      // 참여하지 않은 직원 — 못 읽는 방의 주소를 받지 못한다(2026-12-31 Fable FAIL 재현)
      const out = await mkUser('out'); await M.BusinessMember.create({ business_id: biz, user_id: out.id, role: 'member', joined_at: new Date() }); const xt = await tokenOf(out);
      const room0 = await M.Conversation.findOne({ where: { business_id: biz, client_id: client.id } }); const R = `/api/conversations/${biz}/${room0.id}`;
      const x = [await call(xt, 'GET', R), await call(xt, 'POST', `${R}/guest-links`, {}), await call(xt, 'GET', `${R}/guest-links`)];
      const mine = await call(xt, 'POST', P(client.id)); const owns = await call(tok, 'GET', `${R}/guest-links`);
      push('⑤ 참여 안 한 직원 — 그 방 주소 0 · 자기 방을 새로 연다', x.every((r) => r.status === 403) && mine.status === 201 && mine.body.data.room_created === true && mine.body.data.url !== url && owns.status === 200, `${x.map((r) => r.status)} · ${mine.status} · 대표 ${owns.status}`);
      const c2 = await mkClient(biz, '서울공방');
      const two = await Promise.all([call(tok, 'POST', P(c2.id)), call(tok, 'POST', P(c2.id))]);
      const rooms = await M.Conversation.count({ where: { business_id: biz, client_id: c2.id } });
      push('⑤ 동시에 두 번 = 방 하나 · 주소 하나', rooms === 1 && two.every((r) => r.status < 300) && two[0].body.data.url === two[1].body.data.url, `방 ${rooms} · ${two.map((r) => r.status)} · 주소 ${two[0].body?.data?.url === two[1].body?.data?.url ? '같음' : '다름'}`);
      const cu = await mkUser('cli'); const c3 = await mkClient(biz, '손님고객', cu); const ct = await tokenOf(cu);
      const bad = await call(ct, 'POST', P(c3.id));
      push('⑤ 고객은 못 만든다', bad.status === 403, bad.status);
      const other = linked[1] ? await call(tok, 'POST', P(linked[1].client.id)) : { status: 0 };
      const cross = linked[1] ? await call(tok, 'POST', P(linked[1].client.id, linked[1].biz)) : { status: 0 };
      push('⑤ 다른 워크스페이스 고객 404 · 다른 워크스페이스 403', other.status === 404 && cross.status === 403, `${other.status} ${cross.status}`);
      await c2.update({ status: 'archived' }); const arc = await call(tok, 'POST', P(c2.id)); push('⑤ 보관한 고객 404', arc.status === 404, arc.status);
      // 다른 고객이 있는 방은 쓰지 않는다
      const c4 = await mkClient(biz, '섞인고객');
      const mixed = await M.Conversation.create({ business_id: biz, client_id: c4.id, channel_type: 'customer', title: '섞인 방', cue_enabled: false });
      await M.ConversationParticipant.create({ conversation_id: mixed.id, user_id: cu.id, role: 'client' });
      const mix = await call(tok, 'POST', P(c4.id));
      const mixRoom = await M.Conversation.findOne({ where: { business_id: biz, client_id: c4.id }, order: [['id', 'DESC']] });
      push('⑤ 다른 고객이 있는 방은 안 쓰고 새로 만든다', mix.status === 201 && mix.body.data.room_created === true && mixRoom.id !== mixed.id, `${mix.status} 방 ${mixed.id} → ${mixRoom.id}`);
      const ctx = await browser.createBrowserContext(); const gp = await ctx.newPage(); await gp.setViewport(VPS[0].vp);
      await gp.goto(url.replace(/^https?:\/\/[^/]+/, b.BASE), { waitUntil: 'domcontentloaded' }); await b.sleep(4000);
      const body = await gp.evaluate(() => document.body.innerText); await shot(gp, 'guest');
      push('⑤ 가입 없이 열리고 업무 제목은 안 보인다', /한빛카페|FDD/.test(body) && !body.includes('배너 고치기') && !body.includes('서울공방'), body.replace(/\s+/g, ' ').slice(0, 160));
      await gp.close();
    } else push('⑤ 서버 규칙', false, '링크를 못 만들어 재지 못함');

    // ⑥ 옛 워크스페이스
    const old = await mkUser('old'); const ot = await tokenOf(old); const ob = await mkBiz(ot, `${stamp}-old`);
    await M.Business.update({ first_request: null, setup_prompt: null }, { where: { id: ob } }); await M.BusinessMember.update({ nav_prefs: null }, { where: { business_id: ob } });
    const om = await mkUser('oldm'); await M.BusinessMember.create({ business_id: ob, user_id: om.id, role: 'member', joined_at: new Date() });
    const oc = await mkClient(ob, '옛고객'); const task = await M.Task.create({ business_id: ob, title: '옛 할 일', created_by: old.id, assignee_id: om.id, client_id: oc.id, status: 'not_started', source: 'manual' });
    const { seedStarterNav } = require('/opt/planq/dev-backend/services/navPrefs');
    const obm = await M.BusinessMember.findOne({ where: { business_id: ob, user_id: om.id } }); await seedStarterNav(obm); await obm.reload();
    for (const [who, u] of [['대표', old], ['직원', om]]) {
      const page = await open(VPS[0].vp, u); await go(page, '/dashboard'); await b.sleep(2500);
      const ids = ['dashboard-paste', 'dashboard-handed', 'stuck-open', 'nav-starter', 'client-link-open']; const hit = [];
      for (const x of ids) if (await page.$(T(x))) hit.push(x);
      await go(page, `/tasks?task=${task.id}&from=invite`); const detail = await wait(page, T('task-detail-grid'), 15000); await b.sleep(1500);
      for (const x of ids) if (await page.$(T(x))) hit.push(`업무:${x}`);
      push(`⑥ 대조군 — 옛 워크스페이스 ${who}에게는 새 화면 0`, detail && !hit.length && !obm.nav_prefs, hit.join(',') || '없음'); await page.close();
    }
  } catch (e) {
    push('오류', false, (e.stack || e.message).slice(0, 400));
  } finally {
    if (browser) await browser.close().catch(() => {});
    try { const r = await purgeFixture(made); push('뒷정리', r.users === made.length, JSON.stringify(r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}

module.exports = { name: '첫날 앱 안 화면 — 붙여 넣기 카드·줄인 메뉴·맡은 일·막힘·고객 링크', run };
