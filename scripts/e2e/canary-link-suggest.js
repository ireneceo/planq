// canary-link-suggest — «연결 제안» 화면 (2026-12-29 D137 · docs/LINK_SUGGEST_DESIGN.md §3)
//   시험 ws 6 · 폰 390(대표) · 태블릿 834(멤버) · 데스크탑 1440(멤버, 영어). 폭마다 자기 시험 자료를 만들어 **동시에** 돌고 지운다(발송·AI 0).
//   재는 것: 메일 옆 칸 묻는 줄·단추가 실제로 보이고 눌리는가 · 연결→되돌리기 · 아니요→되돌리기 · 주소 전부 확인창에 주소 전문
//            고객 상세 제안(메일·문서) · 문서 연결→칩 · 0건이면 안 그림 · 번역 빠짐 · 가로 넘침
//   서버 계약(권한·격리·오답 막이)은 dev-backend/scripts/check-link-suggest.js.  LS_SHOT=폴더 → 폭마다 화면을 남긴다.
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
const M = require('/opt/planq/dev-backend/models');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const x = (s, r) => sequelize.query(s, { replacements: r }).then(([v]) => v);
// 계정을 폭마다 나눈다 — 요청 한도가 사람당 분당 600 이라 한 계정으로 이어 돌리면 429 로 헛빨강이 난다(2026-12-29 실측)
const VPS = [
  { key: '폰 390', c: 'pa', who: 'owner', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 834', c: 'tb', who: 'member', vp: { width: 834, height: 1112, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440 영어', c: 'dk', who: 'member2', en: true, vp: { width: 1440, height: 900 } },
];
const T = (id) => `[data-testid="${id}"]`;
const seen = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return false;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); if (r.width < 12 || r.height < 12 || r.left < -1 || r.right > innerWidth + 1) return false;
  const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!h && (h === el || el.contains(h));
}, sel);
const until = async (fn, ms = 12000) => { const end = Date.now() + ms; let v = await fn(); while (!v && Date.now() < end) { await b.sleep(200); v = await fn(); } return v; };
const click = async (page, sel) => { if (!(await until(() => seen(page, sel)))) throw new Error(`안 보임: ${sel}`); await b.sleep(150);
  // 저장 뒤 다시 읽으며 줄이 새로 그려지면 손잡이가 사라진다 — 다시 찾아 누른다(누를 수 있는지는 위에서 쟀다)
  if (!(await until(async () => { const h = await page.$(sel); if (!h) return false; try { await h.click(); return true; } catch { return false; } }))) throw new Error(`못 누름: ${sel}`); };
const has = (page, sel) => page.evaluate((s) => !!document.querySelector(s), sel);
const text = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
const dbClient = async (id) => (await x('SELECT client_id c FROM email_threads WHERE id=:id', { id }))[0].c;

async function run() {
  const results = []; const made = { t: [], p: [], c: [] };
  const push = (name, ok, d = '') => results.push({ name, fail: ok ? 0 : 1, details: [typeof d === 'string' ? d : JSON.stringify(d)] });
  const [acc] = await x("SELECT id FROM email_accounts WHERE business_id=6 AND email='help-check@test.planq.kr'");
  const [own] = await x("SELECT id FROM users WHERE email='owner@test.planq.kr'");
  const S = Date.now().toString(36).replace(/\d/g, (d) => 'abcdefghij'[d]);

  const one = async (browser, v) => {
    const co = `가람물산${v.c}${S}`; const dom = `${v.c}${S}.example`;
    const c = await M.Client.create({ business_id: 6, status: 'managed', display_name: `[연결화면] ${co}`, company_name: co, invite_email: `kim@${dom}` }); made.c.push(c.id);
    const mk = async (who, name) => {
      const t = await M.EmailThread.create({ business_id: 6, account_id: acc.id, subject: `[연결화면] ${name} 문의`, triage: 'human', status: 'open', message_count: 1, last_message_at: new Date(), last_message_direction: 'inbound', participants: [{ email: `${who}@${dom}`, name, is_internal: false }] });
      made.t.push(t.id);
      await M.EmailMessage.create({ thread_id: t.id, business_id: 6, direction: 'inbound', message_id: `<lsv-${t.id}@test.planq.kr>`, from_email: `${who}@${dom}`, from_name: name, to_emails: ['help-check@test.planq.kr'], subject: t.subject, body_text: '본문입니다', sent_at: new Date() });
      return t.id;
    };
    const t1 = await mk('lee', '이나래'); const t2 = await mk('park', '박다온'); const t3 = await mk('choi', '최라온');
    const doc = await M.Post.create({ business_id: 6, author_id: own.id, kind: 'doc', status: 'published', vlevel: 'L3', title: `[연결화면] 임대계약서 ${v.c}`, content_text: `임대인(${co}) … ${co} 는` }); made.p.push(doc.id);

    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    const shot = async (n) => { if (process.env.LS_SHOT) await page.screenshot({ path: `${process.env.LS_SHOT}/${n}-${v.vp.width}.png` }).catch(() => {}); };
    const api = []; let calls = 0; page.on('request', (q) => { if (q.url().includes('/api/link-suggest/')) calls += 1; }); page.on('response', (r) => { if (/\/api\/(link-suggest|clients|sale)\//.test(r.url()) && (r.status() >= 400 || /link-suggest/.test(r.url()))) api.push(`${r.status()} ${r.url().split('/api/')[1].slice(0, 60)}`); });
    try {
      await page.setViewport(v.vp);
      // 화면 언어는 계정 언어가 이긴다 — 공용 시험 계정의 값을 바꾸지 않고, 이 창이 받는 응답에서만 영어로 읽힌다
      if (v.en) await page.evaluateOnNewDocument(() => {
        try { localStorage.setItem('i18nextLng', 'en'); localStorage.setItem('planq_language', 'en'); } catch { /* 저장 불가 */ }
        const f = window.fetch;
        window.fetch = async (...a) => {
          const res = await f(...a);
          if (!/\/api\/auth\//.test(String((a[0] && a[0].url) || a[0]))) return res;
          const body = (await res.clone().text()).replace(/"language":"ko"/g, '"language":"en"');
          return new Response(body, { status: res.status, headers: res.headers });
        };
      });
      if (!(await devLogin(page, v.who, `/mail?thread=${t1}`))) throw new Error('시험 로그인 실패');
      const openPanel = async () => {
        await until(() => page.evaluate(() => /연결화면/.test(document.body.textContent)), 20000);
        await b.dismissBlockers(page).catch(() => null);
        if (await until(() => has(page, T('mail-link-suggest')), 4000)) return;
        const h = await page.evaluateHandle(() => [...document.querySelectorAll('button[aria-label]')].find((e) => /맥락|Context/i.test(e.getAttribute('aria-label')) && e.getBoundingClientRect().width > 0));
        if (h.asElement()) await h.asElement().click();
        if (!(await until(() => has(page, T('mail-link-suggest'))))) throw new Error('메일 옆 칸에 묻는 줄이 없음');
      };
      await openPanel();
      const bar = await text(page, T('mail-link-suggest'));
      push(`${v.key} · 메일 옆 칸 — 고객 이름·까닭·보낸 주소가 있다`, bar.includes(co) && bar.includes(`lee@${dom}`) && !/linkSuggest\./.test(bar) && (v.en ? /Same company address/ : /같은 회사 주소/).test(bar), bar);
      const btn = []; for (const k of ['yes', 'no', 'all']) btn.push(await until(() => seen(page, T(`mail-link-suggest-${k}`)), 4000));
      push(`${v.key} · 단추 셋이 보인다`, btn.every(Boolean), btn);
      await shot('mail');

      await click(page, T('mail-link-suggest-no'));
      const d1 = await until(() => has(page, T('mail-link-suggest-done')));
      await click(page, T('mail-link-suggest-undo'));
      push(`${v.key} · [아니요] → [되돌리기] → 다시 묻는다`, !!d1 && !!(await until(() => has(page, T('mail-link-suggest-yes')))));
      await click(page, T('mail-link-suggest-yes'));
      const l1 = await until(async () => (await dbClient(t1)) === c.id && has(page, T('mail-link-suggest-undo')));
      await b.sleep(800);
      await click(page, T('mail-link-suggest-undo'));
      const l2 = await until(async () => (await dbClient(t1)) === null && has(page, T('mail-link-suggest-yes')));
      push(`${v.key} · [연결] → 이 메일만 붙음 → [되돌리기] → 풀림`, !!l1 && !!l2 && (await dbClient(t2)) === null, { l1: !!l1, l2: !!l2 });
      await click(page, T('mail-link-suggest-all'));
      const dlg = await until(() => page.evaluate((a) => [...document.querySelectorAll('[aria-modal="true"]')].map((e) => e.textContent).find((s) => s.includes(a)), `lee@${dom}`));
      push(`${v.key} · «주소 모두» 확인창에 주소 전문·고객 이름`, !!dlg && dlg.includes(co), String(dlg).slice(0, 160));
      await page.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const bs = [...d.querySelectorAll('button')]; bs[bs.length - 1].click(); });
      push(`${v.key} · 확인 → 주소로 붙고 묻는 줄이 사라진다`, !!(await until(async () => (await dbClient(t1)) === c.id && !(await has(page, T('mail-link-suggest'))))));

      await page.goto(`https://dev.planq.kr/sale/${c.id}`, { waitUntil: 'domcontentloaded' });
      const box = await until(() => seen(page, T(`client-suggest-post-${doc.id}`)), 20000);
      await b.dismissBlockers(page).catch(() => null);
      const row = await text(page, T('client-link-suggestions'));
      push(`${v.key} · 고객 상세 — 계약서와 메일 두 줄, 주소가 보인다`, !!box && row.includes(`park@${dom}`) && row.includes(`choi@${dom}`) && !row.includes(`lee@${dom}`) && !/linkSuggest\./.test(row), row.slice(0, 200));
      if (!box) throw new Error('고객 상세에 제안이 없음');
      const over = await page.evaluate(() => { const w = document.querySelector('[data-testid="client-link-suggestions"]'); return { doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, bad: [w, ...w.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).length }; });
      push(`${v.key} · 가로 넘침 0`, over.doc <= 0 && over.bad === 0, over);
      await shot('client');
      await b.sleep(1500); const c0 = calls; await b.sleep(3000);
      push(`${v.key} · 가만히 두면 제안을 다시 읽지 않는다(헛도는 요청 0)`, calls === c0, { before: c0, after: calls });
      await click(page, T(`client-suggest-yes-post-${doc.id}`));
      push(`${v.key} · 문서 [연결] → 문서 칩이 생기고 제안에서 빠진다`, !!(await until(async () => (await has(page, T(`client-link-remove-post-${doc.id}`))) && !(await has(page, T(`client-suggest-post-${doc.id}`))))));
      await click(page, T(`client-suggest-no-mail-${t2}`));
      const n1 = await until(async () => !(await has(page, T(`client-suggest-mail-${t2}`))) && has(page, T('client-suggest-undo')));
      await click(page, T('client-suggest-undo'));
      push(`${v.key} · 메일 [아니요] → 빠짐 → [되돌리기] → 돌아옴`, !!n1 && !!(await until(() => has(page, T(`client-suggest-mail-${t2}`)))));
      for (const [t, who] of [[t2, 'park'], [t3, 'choi']]) {
        await click(page, T(`client-suggest-yes-mail-${t}`));
        await until(() => page.evaluate((a) => [...document.querySelectorAll('[aria-modal="true"]')].some((e) => e.textContent.includes(a)), `${who}@${dom}`));
        await page.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const bs = [...d.querySelectorAll('button')]; bs[bs.length - 1].click(); });
        await until(async () => (await dbClient(t)) === c.id && !(await has(page, T(`client-suggest-mail-${t}`))));
      }
      push(`${v.key} · 다 처리하면 제안 칸이 사라진다`, (await dbClient(t2)) === c.id && (await dbClient(t3)) === c.id && !!(await until(async () => !(await has(page, T('client-link-suggestions'))))));
      // 손으로 풀고 찾아서 다시 걸기
      await click(page, T(`client-link-remove-post-${doc.id}`));
      await until(async () => !(await has(page, T(`client-link-remove-post-${doc.id}`))));
      await click(page, T('client-link-add-post'));
      await click(page, T(`client-link-pick-post-${doc.id}`));
      push(`${v.key} · 문서 칸에서 풀고 찾아서 다시 건다`, !!(await until(() => has(page, T(`client-link-remove-post-${doc.id}`)))));
    } catch (e) { push(`${v.key} · 오류`, false, `${e.message.slice(0, 200)} | 응답 ${api.slice(-8).join(' · ')}`); await shot('err'); } finally { await ctx.close().catch(() => {}); }
  };

  let browser = null;
  try {
    browser = (await b.launch()).browser;
    // 두 폭씩 — 셋을 한꺼번에 열면 크롬 몫 1500MB 를 넘는다(1532MB 실측)
    await Promise.all(VPS.slice(0, 2).map((v) => one(browser, v))); await one(browser, VPS[2]);
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (made.t.length) {
      await x("DELETE FROM link_suggest_dismissals WHERE source_type='email_thread' AND source_id IN (:i)", { i: made.t });
      await x("DELETE FROM audit_logs WHERE business_id=6 AND target_type='email_thread' AND target_id IN (:i)", { i: made.t });
      await x('DELETE FROM email_messages WHERE thread_id IN (:i)', { i: made.t }); await x('DELETE FROM email_threads WHERE business_id=6 AND id IN (:i)', { i: made.t });
    }
    if (made.p.length) await x('DELETE FROM posts WHERE business_id=6 AND id IN (:i)', { i: made.p });
    if (made.c.length) { await x("DELETE FROM audit_logs WHERE business_id=6 AND target_type='client' AND target_id IN (:i)", { i: made.c }); await x('DELETE FROM clients WHERE business_id=6 AND id IN (:i)', { i: made.c }); }
    results.push({ name: `cleanup: 메일 ${made.t.length} · 문서 ${made.p.length} · 고객 ${made.c.length} 지움`, fail: 0, details: [] });
  }
  return results;
}
module.exports = { name: '연결 제안 — 3폭 메일 옆 칸·고객 상세·되돌리기·확인창·문서 연결', run };
