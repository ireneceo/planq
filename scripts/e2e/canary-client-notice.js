#!/usr/bin/env node
// canary-client-notice — 고객 안내 메일 화면 여정 · 폰 390 · 태블릿 834 · 데스크탑 1440 (docs/CLIENT_NOTICE_MAIL_DESIGN.md §12-25·26)
//   ① Q sales 고객 탭 [안내 메일] 이 대표에게 보이고 멤버에게는 없다
//   ② 받는 사람 → 내용 → 미리보기: 목록의 주소 수 = 고른 수 · 메일 본문이 그려짐 · 확인창에 주소 글자 → 보내기 → 기록 숫자 = DB
//   ③ /notice/stop/<열쇠> — 여는 것만으로 DB 0 · 단추 누른 뒤 1 · 다시 받기 0
//   서버 판정은 dev-backend/scripts/check-client-notice.js 가 잰다. 만든 고객·안내는 끝에 지운다. 개발서버라 메일은 나가지 않는다.
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const optout = require('/opt/planq/dev-backend/services/clientNoticeOptout');

const WS = 6;
const RUN = Date.now().toString(36);
const SHOTS = process.env.CN_SHOTS || '';
const VPS = [
  { key: 'phone', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: 'tablet', vp: { width: 834, height: 1112, isMobile: true, hasTouch: true } },
  { key: 'desktop', vp: { width: 1440, height: 900 } },
];
const sql = (s, r) => sequelize.query(s, { replacements: r }).then(([x]) => x);
const T = (id) => `[data-testid="${id}"]`;

/** 그려졌고 맨 위에 있는가 */
const vis = (page, sel, last) => page.evaluate((s, l) => {
  const all = [...document.querySelectorAll(s)]; const el = l ? all[all.length - 1] : all[0];
  if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!h && (h === el || el.contains(h) || h.contains(el));
}, sel, !!last);
async function until(fn, ms = 15000) { const end = Date.now() + ms; let v = await fn(); while (!v && Date.now() < end) { await b.sleep(250); v = await fn(); } return v; }
const click = async (page, sel) => { if (!await until(() => vis(page, sel))) throw new Error(`안 보임: ${sel}`); await page.evaluate((s) => document.querySelector(s).click(), sel); };
const type = async (page, sel, text) => { await page.focus(sel); await page.keyboard.type(text); };

async function journey(browser, v, names, results) {
  const P = (name, ok, msg) => results.push({ name: `${v.key} ${name}`, fail: ok ? 0 : 1, details: [String(msg ?? '')], hasCanary: true });
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  const shot = (n) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${v.key}-${n}.png` }) : null);
  try {
    await page.setViewport(v.vp); page.setDefaultTimeout(30000);
    if (!await devLogin(page, 'owner', '/sale?tab=clients')) throw new Error('로그인 실패');
    await until(() => page.$(T('sale-notice-mail'))); await b.sleep(1200);
    // 스크롤·밀기 없이 처음 화면에서 보여야 한다(vis 는 스스로 굴려서 가려진 자리를 못 잡는다)
    const at = await page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); if (!r) return null; const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { ok: r.width >= 30 && r.height >= 30 && r.left >= 0 && r.right <= innerWidth && !!h?.closest(s), x: [Math.round(r.left), Math.round(r.right)], h: Math.round(r.height) }; }, T('sale-notice-mail'));
    P('① 대표에게 [안내 메일] 이 밀지 않아도 보임', !!at?.ok, JSON.stringify(at));
    // 계정 언어(한국어)가 적용된 뒤 잰다 — 영어 머리줄은 탭 글자가 길어 이 단추와 상관없이 폰에서 넘친다(옆으로 미는 줄)
    await until(() => page.evaluate((q) => /고객/.test(document.querySelector(q)?.textContent || ''), T('sale-tab-clients')));
    // 단추를 더하면서 [고객 추가] 를 화면 밖으로 밀지 않는가(2026-12-28 폰 실측 x=410/390)
    const add = await page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [Math.round(r.left), Math.round(r.right), innerWidth] : null; }, T('sale-add-client'));
    P('① [고객 추가] 가 화면 안에 남음', !!add && (add[0] + add[1]) / 2 < add[2], JSON.stringify(add));
    await shot('0-head');
    await click(page, T('sale-notice-mail'));
    if (!await until(() => vis(page, T('notice-clients')))) throw new Error('받는 사람 목록이 안 뜸');
    for (const n of names) {
      const ok = await page.evaluate((nm, s) => { const x = [...document.querySelectorAll(`${s} input`)].find((i) => i.getAttribute('aria-label') === nm); if (x && !x.disabled) { x.click(); return true; } return false; }, n, T('notice-clients'));
      if (!ok) throw new Error(`목록에 없음: ${n}`);
    }
    await shot('1-to');
    await click(page, T('notice-next-write'));
    await until(() => vis(page, T('notice-subject')));
    // 초안이 남아 있으면 비우고 시작
    if (await page.$(T('notice-draft-discard'))) await click(page, T('notice-draft-discard'));
    await type(page, T('notice-subject'), `[확인용] 휴무 안내 ${RUN}`);
    await type(page, T('notice-body'), '12월 31일은 쉽니다.');
    await click(page, T('notice-add-url'));
    await until(() => vis(page, `${T('notice-button-0')} input[type="url"]`));
    await type(page, `${T('notice-button-0')} input[type="url"]`, 'https://example.com/a');
    await shot('2-write');
    await click(page, T('notice-next-check'));
    if (!await until(() => vis(page, T('notice-addresses')))) throw new Error(`미리보기 안 뜸: ${await page.$eval(T('notice-error'), (e) => e.textContent).catch(() => '')}`);
    const addrs = await page.$$eval(`${T('notice-addresses')} li`, (x) => x.map((i) => i.textContent));
    P('② 미리보기 주소 수 = 고른 수', addrs.length === 2 && addrs.every((a) => a.includes(RUN)), addrs.join(' / '));
    P('② 마지막 주소까지 보임', await vis(page, `${T('notice-addresses')} li`, true));
    const mail = await until(async () => { for (const f of page.frames()) { if (f === page.mainFrame()) continue; const h = await f.content().catch(() => ''); if (h.includes('12월 31일은 쉽니다.')) return h; } return null; });
    P('② 메일 본문·버튼·거부 줄이 그려짐', !!mail && !mail.includes('cid:') && mail.includes('example.com') && mail.includes('/notice/stop/') && await vis(page, T('notice-preview')));
    await shot('3-check');
    await click(page, T('notice-send'));
    const dlg = await until(() => page.evaluate((r) => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); return d && d.textContent.includes(r) && d.textContent.includes('@test.planq.kr') ? d.textContent : null; }, RUN));
    P('② 확인창에 받는 주소', !!dlg, (dlg || '').slice(0, 160));
    await shot('4-confirm');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    P('가로 넘침 없음', over <= 0, over);
    if (v.key === 'tablet') return;   // 실제 보내기는 두 폭만(분당 3번 한도)
    await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].pop(); const x = [...d.querySelectorAll('button')].filter((i) => /보내기|Send/.test(i.textContent)).pop(); x.click(); });
    if (!await until(() => vis(page, T('notice-history')))) throw new Error('기록 화면이 안 뜸');
    const done = await until(() => page.evaluate((r) => { const row = [...document.querySelectorAll('[data-testid^="notice-row-"]')].find((x) => x.textContent.includes(r)); const m = row && row.querySelector('em').textContent; return m && /2명 중 2명|2 of 2/.test(m) ? { id: Number(row.dataset.testid.slice(11)), m } : null; }, RUN), 40000);
    const db = done ? await sql("SELECT SUM(status='sent') n FROM client_notice_recipients WHERE notice_id=?", [done.id]) : [{ n: 0 }];
    P('② 보낸 기록 숫자 = DB', !!done && Number(db[0].n) === 2, done && done.m);
    await b.sleep(400); await shot('5-history');
  } catch (e) { P('여정', false, e.message); await shot('x-error'); } finally {
    P('화면 오류 0', !errors.length, errors.join(' | '));
    await ctx.close();
  }
}

async function stopPage(browser, v, recipient, results) {
  const P = (name, ok, msg) => results.push({ name: `${v.key} ${name}`, fail: ok ? 0 : 1, details: [String(msg ?? '')], hasCanary: true });
  const live = async () => (await sql('SELECT COUNT(*) n FROM client_notice_optouts WHERE business_id=? AND email_norm=? AND cleared_at IS NULL', [WS, recipient.email_norm]))[0].n;
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  try {
    await page.setViewport(v.vp);
    await page.goto(`${b.BASE}/notice/stop/${optout.tokenFor(recipient)}`, { waitUntil: 'domcontentloaded' });
    const shown = await until(() => vis(page, T('notice-stop')));
    const text = await page.evaluate(() => document.body.innerText.slice(0, 140).replace(/\n+/g, ' / '));
    P('③ 거부 화면 · 문구가 그려짐 · 열기만으로는 0줄', shown && !/stop\.\w+/.test(text) && /안내 메일|notice emails/.test(text) && Number(await live()) === 0, text);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${v.key}-6-stop.png` });
    await click(page, T('notice-stop'));
    const after = await until(() => vis(page, T('notice-resume'))); const one = Number(await live());
    await click(page, T('notice-resume')); await until(() => vis(page, T('notice-stop')));
    P('③ 누르면 1줄 · 다시 받기 0줄', after && one === 1 && Number(await live()) === 0, `누른 뒤 ${one}`);
  } catch (e) { P('③ 거부 화면', false, e.message); } finally { await ctx.close(); }
}

async function run() {
  const results = []; const clientIds = [];
  const [biz] = await sql('SELECT mail_reply_to r FROM businesses WHERE id=?', [WS]);
  if (!biz.r) return [{ name: '준비', fail: 1, details: ['시험 워크스페이스(6)에 회신 주소가 없다'] }];
  const { browser, page: first } = await b.launch();
  try {
    await first.close().catch(() => null);
    const M = require('/opt/planq/dev-backend/models');
    const people = {};
    for (const v of VPS) {
      people[v.key] = [];
      for (const i of [1, 2]) {
        const c = await M.Client.create({ business_id: WS, display_name: `[확인용] 안내 ${v.key}${i} ${RUN}`, invite_email: `cn-${RUN}-${v.key}${i}@test.planq.kr`, status: 'managed' });
        clientIds.push(c.id); people[v.key].push(c.display_name);
      }
    }
    // 거부 화면용 — 세 폭이 서로 다른 줄을 쓴다
    const [own] = await sql("SELECT id FROM users WHERE email='owner@test.planq.kr'");
    const seed = await M.ClientNotice.create({ business_id: WS, created_by: own.id, idempotency_key: `cn-e2e-${RUN}`, subject: `[확인용] ${RUN}`, body: 'x', buttons: [], status: 'done', recipient_count: 3 });
    const rows = await Promise.all(VPS.map((v) => M.ClientNoticeRecipient.create({ notice_id: seed.id, business_id: WS, email: `cn-${RUN}-stop-${v.key}@test.planq.kr`, email_norm: `cn-${RUN}-stop-${v.key}@test.planq.kr`, status: 'sent', attempt: 1, queued_at: new Date() })));
    // 서로 다른 창(따로 로그인)이라 함께 돌린다
    await Promise.all(VPS.map((v) => journey(browser, v, people[v.key], results)));
    await Promise.all(VPS.map((v, i) => stopPage(browser, v, rows[i], results)));
    const ctx = await browser.createBrowserContext(); const mp = await ctx.newPage(); await mp.setViewport(VPS[2].vp);
    const inn = await devLogin(mp, 'member', '/sale?tab=clients');
    const tabs = inn && await until(() => vis(mp, T('sale-tab-clients')));
    results.push({ name: '① 멤버에게는 없음', fail: tabs && !(await mp.$(T('sale-notice-mail'))) ? 0 : 1, details: [`고객 탭 보임 ${!!tabs}`], hasCanary: true });
    await ctx.close();
  } catch (e) { results.push({ name: '실행', fail: 1, details: [e.message] }); } finally {
    await browser.close().catch(() => null);
    const like = `%${RUN}%`;
    const ids = (await sql('SELECT id FROM client_notices WHERE business_id=? AND subject LIKE ?', [WS, like])).map((x) => x.id);
    if (ids.length) {
      await sql("DELETE FROM email_logs WHERE related_entity_type='client_notice_recipient' AND related_entity_id IN (SELECT id FROM client_notice_recipients WHERE notice_id IN (:ids))", { ids });
      await sql("DELETE FROM audit_logs WHERE target_type='client_notice' AND target_id IN (:ids)", { ids });
      await sql('DELETE FROM client_notice_recipients WHERE notice_id IN (:ids)', { ids });
      await sql('DELETE FROM client_notices WHERE id IN (:ids)', { ids });
    }
    await sql('DELETE FROM client_notice_optouts WHERE business_id=? AND email_norm LIKE ?', [WS, `cn-${RUN}-%`]);
    if (clientIds.length) await sql('DELETE FROM clients WHERE id IN (:c)', { c: clientIds });
  }
  return results;
}

module.exports = { run };
if (require.main === module) {
  run().then((r) => { r.forEach((x) => console.log(`${x.fail ? 'FAIL' : 'PASS'} ${x.name} — ${x.details.join(' ')}`)); process.exit(r.some((x) => x.fail) ? 1 : 0); });
}
