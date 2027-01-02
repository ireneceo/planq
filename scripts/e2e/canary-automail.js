// --suite automail — Q bill 설정 «자동 메일» · 청구서별 자동 독촉 · 예정 창 (3폭 · docs/PAYMENT_AUTO_MAIL_DESIGN.md)
//   시험 워크스페이스 6 에 고객 1·청구서 1 을 만들고 끝에 지운다. 개발서버는 메일을 보내지 않는다.
require('./lib/mem-slot');
const { launch, BASE } = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');   // .env 도 여기서 읽는다
const M = require('/opt/planq/dev-backend/models');
const fs = require('fs');
const WS = 6;
const SHOT = process.env.AM_SHOTS || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VPS = [['phone', 375, 667], ['tablet', 820, 1180], ['desktop', 1440, 900]];

async function run() {
  const res = []; const ok = (name, pass, info) => { res.push({ name: `automail:${name}`, fail: pass ? 0 : 1, details: pass ? [] : [JSON.stringify(info)], hasCanary: true }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${pass ? '' : ` — ${JSON.stringify(info)}`}`); };
  const saved = await M.AutoMailSetting.findByPk(WS, { raw: true });
  const owner = (await M.Business.findByPk(WS)).owner_id;
  const reset = () => M.AutoMailSetting.upsert({ business_id: WS, holiday_pause: true, dunning_enabled: false, dunning_enabled_at: null, dunning_steps: [1, 7, 14], dunning_max: 3 });
  const c = await M.Client.create({ business_id: WS, display_name: '[시험] 자동메일 화면', invite_email: 'ui@auto-dunning.planq-check.dev', status: 'active' });
  const due = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  const inv = await M.Invoice.create({ business_id: WS, client_id: c.id, invoice_number: `T-AMUI-${Date.now()}`, title: '[시험] 자동메일 청구', status: 'sent', due_date: due, grand_total: 110000, total_amount: 110000, subtotal: 100000, tax_amount: 10000, currency: 'KRW', created_by: owner });
  const errors = [];
  let browser;
  // 보이는가 — 크기 + 화면 안 + 그 자리에 정말 그려졌나
  const seen = (page, id) => page.evaluate((t) => {
    document.querySelectorAll('[data-am-hit]').forEach((e) => e.removeAttribute('data-am-hit'));
    const all = [...document.querySelectorAll(`[data-testid="${t}"]`)]; const el = all.find((e) => e.getClientRects().length) || all[0]; if (!el) return { seen: false, why: 'none' };
    el.setAttribute('data-am-hit', '1'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
    return { seen: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth + 1 && !!hit && (el.contains(hit) || hit.contains(el)), r: [r.left, r.top, r.width, r.height].map(Math.round), hit: hit && hit.tagName };
  }, id);
  const tap = async (page, id) => { const s = await seen(page, id); if (!s.seen) throw new Error(`안 보임 ${id} ${JSON.stringify(s)}`); await sleep(120); await page.click('[data-am-hit]'); await sleep(700); };
  const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const shot = async (page, n) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await page.screenshot({ path: `${SHOT}/${n}.png` }); } };
  try {
    const x = await launch(); browser = x.browser; const page = x.page;
    page.on('pageerror', (e) => errors.push(e.message));
    if (!(await devLogin(page, 'owner', '/bills'))) throw new Error('로그인 못 함');
    for (const [vp, width, height] of VPS) {
      await page.setViewport({ width, height, isMobile: vp === 'phone', hasTouch: vp !== 'desktop' });
      await reset();
      await page.goto(`${BASE}/business/settings/billing`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="auto-mail-item-dunning_1"]', { timeout: 30000 });
      await sleep(800);
      for (const id of ['auto-mail-holiday', 'auto-mail-dunning', 'auto-mail-step-1', 'auto-mail-item-invoice', 'auto-mail-edit-dunning_1']) { const s = await seen(page, id); ok(`${vp} 보임 ${id}`, s.seen, s); }
      await shot(page, `${vp}-settings`);
      ok(`${vp} 가로 넘침 없음`, (await wide(page)) <= 1, await wide(page));
      const raw = await page.$eval('[data-testid="auto-mail-section"]', (e) => e.innerText);
      ok(`${vp} 번역 안 된 키 없음`, !/autoMail\.|\{\{/.test(raw), raw.match(/autoMail\.\S+|\{\{\S+/));
      // 켜기 = 확인 창 → 켜짐 / 끄기 = 바로
      await tap(page, 'auto-mail-dunning'); await page.waitForSelector('[data-testid="auto-dunning-confirm"]');
      const conf = await page.$eval('[data-testid="auto-dunning-confirm"]', (e) => e.innerText);
      ok(`${vp} 확인 창 — 받는 주소·글 전문`, /@/.test(conf) && /결제 확인 부탁드려요/.test(conf), conf.slice(0, 300));
      ok(`${vp} 확인 전에는 안 켜짐`, !(await M.AutoMailSetting.findByPk(WS, { raw: true })).dunning_enabled);
      await shot(page, `${vp}-confirm`);
      await tap(page, 'auto-dunning-confirm-on'); await sleep(900);
      ok(`${vp} 켜짐 저장`, !!(await M.AutoMailSetting.findByPk(WS, { raw: true })).dunning_enabled);
      // 일정 바꾸기 — 자동 저장
      await page.$eval('[data-testid="auto-mail-step-1"]', (e) => { e.focus(); e.select(); }); await page.keyboard.type('2'); await page.keyboard.press('Tab');
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));   // 저장 전에 다시 읽기가 끼어들어도 고친 값이 남는다
      await sleep(4000);
      let st = (await M.AutoMailSetting.findByPk(WS, { raw: true })).dunning_steps; st = typeof st === 'string' ? JSON.parse(st) : st;
      ok(`${vp} 1차 2일 뒤로 저장`, st[0] === 2, st);
      await tap(page, 'auto-mail-dunning'); await sleep(700);
      ok(`${vp} 끄기는 한 번에`, !(await M.AutoMailSetting.findByPk(WS, { raw: true })).dunning_enabled);
      // 휴일 스위치
      await tap(page, 'auto-mail-holiday'); await sleep(1800);
      ok(`${vp} 휴일 쉬기 끔 저장`, !(await M.AutoMailSetting.findByPk(WS, { raw: true })).holiday_pause);
      // 글 고치기
      await tap(page, 'auto-mail-edit-dunning_1'); await page.waitForSelector('[data-testid="auto-mail-subject"]'); await sleep(1500);
      const frame = await (await page.$('[data-testid="auto-mail-preview"]')).evaluate((f) => f.srcdoc);
      const intro = await page.$eval('[data-testid="auto-mail-intro"]', (e) => e.value);
      ok(`${vp} 칸 이름이 한글`, /\{회사\}/.test(intro) && !/\{company\}/.test(intro), intro);
      ok(`${vp} 미리보기 로고`, frame.includes('data:image/') && !frame.includes('cid:'));
      ok(`${vp} 미리보기가 실제 메일`, /청구서 확인하기/.test(frame) && !/연체|경과/.test(frame), frame.slice(0, 120));
      await page.click('[data-testid="auto-mail-subject"]', { clickCount: 3 }); await page.keyboard.type(`고친 제목 ${vp}`); await sleep(1500);
      ok(`${vp} 쓰는 글이 미리보기에`, (await page.$eval('[data-testid="auto-mail-preview-subject"]', (e) => e.textContent)) === `고친 제목 ${vp}`);
      for (const id of ['auto-mail-save', 'auto-mail-test', 'auto-mail-preview']) { const s = await seen(page, id); ok(`${vp} 보임 ${id}`, s.seen, s); }
      await shot(page, `${vp}-template`);
      await tap(page, 'auto-mail-save'); await sleep(700);
      ok(`${vp} 글 저장`, (await M.AutoMailTemplate.count({ where: { business_id: WS, kind: 'dunning_1', lang: 'ko' } })) === 1);
      await M.AutoMailTemplate.destroy({ where: { business_id: WS } });
      // 청구서 상세 — 이 청구서만 켜기 · 예정 창에서 빼기
      await M.AutoDunningOverride.create({ business_id: WS, scope: 'invoice', ref_id: inv.id, mode: 'on', enabled_at: new Date(), updated_by: owner });
      await require('/opt/planq/dev-backend/services/autoDunning').planBusiness(WS);
      await page.goto(`${BASE}/bills?tab=invoices&invoice=${inv.id}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="auto-dunning-invoice"]', { timeout: 20000 }).catch(() => null); await sleep(900);
      const a = await seen(page, 'auto-dunning-next'); const at = await page.$eval('[data-am-hit]', (e) => e.textContent).catch(() => ''); ok(`${vp} 청구서 상세 «다음 발송: … 오전 9시»`, a.seen && /다음 발송: .*오전 9시/.test(at), [a, at]); await shot(page, `${vp}-invoice`);
      await page.goto(`${BASE}/bills?tab=invoices&reminders=1`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="auto-mail-upcoming"]', { timeout: 20000 }); await sleep(600);
      const row = await M.DunningSend.findOne({ where: { invoice_id: inv.id, status: 'planned' } });
      await shot(page, `${vp}-upcoming`);
      await tap(page, `auto-dunning-exclude-${row.id}`); await sleep(600);
      ok(`${vp} 예정 창에서 «이번만 빼기»`, (await M.DunningSend.findByPk(row.id)).status !== 'planned');
      await M.DunningSend.destroy({ where: { invoice_id: inv.id } }); await M.AutoDunningOverride.destroy({ where: { business_id: WS, ref_id: inv.id } });
    }
    // 관리자 — «자동 메일» 칸만 보이고 계좌·카드 칸은 없다 / 멤버 — 칸이 없다
    const mem = await M.User.findOne({ where: { email: 'member1@test.planq.kr' } });
    const bm = await M.BusinessMember.findOne({ where: { business_id: WS, user_id: mem.id } });
    for (const role of ['admin', 'member']) {
      await bm.update({ role });
      try {
        const ctx = await browser.createBrowserContext(); const p2 = await ctx.newPage(); await p2.setViewport({ width: 1440, height: 900 });
        if (!(await devLogin(p2, 'member', '/business/settings/billing'))) throw new Error('멤버 로그인 못 함');
        await p2.waitForSelector('[data-testid="auto-mail-item-dunning_1"]', { timeout: role === 'admin' ? 25000 : 6000 }).catch(() => null);
        const n = await p2.evaluate(() => ({ am: document.querySelectorAll('[data-testid="auto-mail-section"]').length, pw: document.querySelectorAll('input[placeholder^="pk_live"]').length, lock: document.body.innerText.includes('관리자만 수정할 수 있습니다') }));
        ok(`${role} 화면 — ${role === 'admin' ? '자동 메일만' : '없음'}`, role === 'admin' ? n.am === 1 && n.pw === 0 && !n.lock : n.am === 0, n);
        if (SHOT) await p2.screenshot({ path: `${SHOT}/role-${role}.png` });
        await ctx.close();
      } finally { await bm.update({ role: 'member' }); }
    }
    ok('끝까지 돎', true); ok('화면 오류 0', errors.length === 0, errors.slice(0, 3));
  } catch (e) { ok('끝까지 돎', false, e.message); } finally {
    if (browser) await browser.close().catch(() => null);
    await M.DunningSend.destroy({ where: { invoice_id: inv.id } }); await M.AutoDunningOverride.destroy({ where: { business_id: WS, ref_id: [inv.id, c.id] } });
    await M.AutoMailTemplate.destroy({ where: { business_id: WS } }); await M.AutoMailTemplateLog.destroy({ where: { business_id: WS } });
    await M.Invoice.destroy({ where: { id: inv.id }, force: true }); await M.Client.destroy({ where: { id: c.id }, force: true });
    if (saved) await M.AutoMailSetting.upsert(saved); else await M.AutoMailSetting.destroy({ where: { business_id: WS } });
  }
  return res;
}
module.exports = { run };
if (require.main === module) run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`PASS ${r.length - f} FAIL ${f}`); process.exit(f ? 1 : 0); });
