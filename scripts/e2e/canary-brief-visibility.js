// canary-brief-visibility — 자료 정리 화면에서 «누가 보나» 가 보이고 거기서 넓혀지는가 (3폭 · 2027-01-02)
//   나만 보기로 저장된 정리 → 까닭 한 줄 · 칩 → 창 → 적용 → DB·칩이 바뀌고 까닭 줄은 사라진다. 명단 정리·못 바꾸는 사람(표시만)·문서 상세(같은 창)도 본다. AI 호출 0.
const b = require('./lib/browser');
const { fixture } = require('./lib/fixture-api');
const SHOT = process.env.BV_SHOT || null;
const VPS = [
  { key: '폰 390', lang: 'ko', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { key: '태블릿 820(영어)', lang: 'en', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', lang: 'ko', vp: { width: 1440, height: 900 } },
];
const CHIP = '[data-testid=post-vis-chip]'; const WHY = '[data-testid=brief-narrowed]';
const seen = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((el) => {
  const r0 = el.getClientRects()[0]; if (!r0) return false; el.scrollIntoView({ block: 'center' }); const r = el.getClientRects()[0];
  const h = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + Math.min(r.height / 2, 10)); return !!h && (el === h || el.contains(h));
}), sel);
const text = (page, sel) => page.$eval(sel, (e) => e.innerText).catch(() => '');
const wait = (page, sel, ms = 20000) => page.waitForSelector(sel, { timeout: ms }).then(() => true, () => false);
const over = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

async function run() {
  const results = []; const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const fx = await fixture('bvis'); const { M } = fx; let browser = null;
  try {
    const own = await fx.mkUser('own'); const biz = await fx.mkBiz(await fx.tokenOf(own), 'bvis', { first_request: null });
    const mem = await fx.mkUser('mem'); await M.BusinessMember.create({ business_id: biz, user_id: mem.id, role: 'member' });
    await M.BusinessMember.update({ nav_prefs: null }, { where: { business_id: biz } });   // 첫날 메뉴 고르기 화면으로 안 보내게
    await M.User.update({ active_business_id: biz }, { where: { id: [own.id, mem.id] } });
    const meta = (narrowed) => ({ view_kind: 'file', sources: [{ source: '원본.txt', file_id: null }], timeline_count: 0, by_file_count: 1, recommended_next_kind: 'custom', recommended_next_reason: '', summary: '요약 한 줄', timeline: [], by_file: [{ source: '원본.txt', summary: '내용', key_points: ['하나'] }], generated_at: new Date().toISOString(), narrowed });
    const mk = (o, n) => M.Post.create({ business_id: biz, title: '자료 정리', category: 'brief', author_id: own.id, status: 'published', content_text: '요약', content_json: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '요약' }] }] }), brief_meta: meta(n), ...o });
    ({ browser } = await b.launch({}));
    const open = async (vp, u, lang) => {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument((l) => { try { localStorage.setItem('i18nextLng', l); } catch { /* */ } }, lang);
      await b.goto(page, '/login'); await b.login(page, { email: u.email, password: fx.PASSWORD }); return page;
    };
    const shot = async (page, n) => { if (SHOT) await page.screenshot({ path: `${SHOT}/bv-${n}.png` }); };
    const pick = (page, re) => page.evaluate((src) => { const el = [...document.querySelectorAll('[role=dialog] [role=radio]')].find((e) => new RegExp(src).test(e.innerText)); if (el) el.click(); return !!el; }, re);
    const apply = (page) => page.evaluate(() => { const x = [...document.querySelectorAll('[role=dialog] button')].find((e) => /^(적용|Apply|Save)$/.test(e.innerText.trim())); if (x) x.click(); return !!x && !x.disabled; });
    for (const { key, lang, vp } of VPS) {
      await M.User.update({ language: lang }, { where: { id: [own.id, mem.id] } });
      const p1 = await mk({ vlevel: 'L1' }, 'self'); const p2 = await mk({ vlevel: 'L2', target_member_ids: [own.id, mem.id] }, 'listed'); const p3 = await mk({ vlevel: 'L3' }, null);
      const page = await open(vp, own, lang); const en = lang === 'en';
      await b.goto(page, `/docs/brief/${p1.id}`); await wait(page, CHIP); await b.sleep(1200); if (!(await page.$(CHIP))) { await shot(page, `${vp.width}-0`); push('화면', false, `${page.url()} ${(await page.evaluate(() => document.body.innerText)).slice(0, 300)}`); break; } await b.dismissBlockers(page).catch(() => null);
      const why = await text(page, WHY); const c0 = await text(page, CHIP); await shot(page, `${vp.width}-1`);
      push(`${key} · 나만 보기 정리 — 칩과 까닭이 보인다`, await seen(page, CHIP) && await seen(page, WHY) && (en ? /Only me/.test(c0) && /only one/.test(why) : /나만/.test(c0) && /나뿐/.test(why)) && !(en && /[가-힣]/.test(why + c0)) && (await over(page)) <= 0, `${c0} · ${why} · 넘침 ${await over(page)}`);
      await page.click(CHIP); await wait(page, '[role=dialog] [role=radio]', 5000); await b.sleep(400);
      const note = await text(page, '[data-testid=vis-change-notice]'); const picked = await pick(page, en ? 'workspace' : '워크스페이스'); await b.sleep(200); await shot(page, `${vp.width}-2`);
      const applied = await apply(page); await b.sleep(1500); const v1 = (await M.Post.findByPk(p1.id)).vlevel; const c1 = await text(page, CHIP); await shot(page, `${vp.width}-3`);
      push(`${key} · 창에서 팀 전체로 넓히면 저장되고 까닭 줄이 사라진다`, !!note && picked && applied && v1 === 'L3' && (en ? /Workspace/ : /워크스페이스/).test(c1) && !(await page.$(WHY)) && !(await page.$('[role=dialog] [role=radio]')), `안내 ${note} · DB ${v1} · ${c1}`);
      await b.goto(page, `/docs/brief/${p2.id}`); await wait(page, WHY); const w2 = await text(page, WHY);
      push(`${key} · 명단 정리 — 몇 명인지 말한다`, /2/.test(w2), w2);
      await b.goto(page, `/docs/brief/${p3.id}`); await wait(page, CHIP); push(`${key} · 대조 — 좁히지 않은 정리에는 까닭 줄 없음`, await seen(page, CHIP) && !(await page.$(WHY)), await text(page, CHIP));
      // 문서 상세 — 같은 창이 그대로 뜨고 저장된다
      await b.goto(page, `/docs?post=${p3.id}`); await wait(page, CHIP); await b.sleep(1000); await page.evaluate((s) => document.querySelector(s)?.click(), CHIP); const dlg = await wait(page, '[role=dialog] [role=radio]', 5000); await b.sleep(300);
      await pick(page, en ? 'Only me|Private' : '나만'); await b.sleep(200); await apply(page); await b.sleep(1500);
      push(`${key} · 문서 상세의 공개 범위 창도 그대로 저장된다`, dlg && (await M.Post.findByPk(p3.id)).vlevel === 'L1', (await M.Post.findByPk(p3.id)).vlevel);
      await page.close();
      const mp = await open(vp, mem, lang); await b.goto(mp, `/docs/brief/${p2.id}`); await wait(mp, CHIP);
      push(`${key} · 못 바꾸는 사람에게는 표시만(단추 아님)`, await mp.$eval(CHIP, (e) => e.tagName === 'SPAN').catch(() => false) && !(await mp.$(`${WHY} button`)), await text(mp, WHY)); await mp.close();
    }
  } catch (e) { push('오류', false, (e.stack || e.message).slice(0, 500)); } finally {
    if (browser) await browser.close().catch(() => null);
    const made = fx.made.length ? fx.made : [0];
    for (const t of ['audit_logs', 'usage_daily']) await fx.sequelize.query(`DELETE FROM ${t} WHERE user_id IN (:m)`, { replacements: { m: made } });
    try { const r = await fx.purge(); push('뒷정리', r.ok, JSON.stringify(r.r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}
module.exports = { run, name: '자료 정리 — 누가 보나 표시·바꾸기 (3폭)' };
