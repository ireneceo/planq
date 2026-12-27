// canary-mail-drafts — 새 메일 임시저장 여러 개 (2026-12-27 · docs/MAIL_MULTI_DRAFT_DESIGN.md §7)
//   ws 6 · member2(박개발). 만든 초안·메일은 끝에 지운다. dev 는 실제 발송이 꺼져 있다.
//   사용: node scripts/e2e/run.js --suite maildrafts  ·  화면 사진: SHOT_DIR=<폴더>
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');
const D = require('/opt/planq/dev-backend/services/mailDrafts');
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');

const WS = 6; const TAG = `mdc${Date.now().toString(36)}`; const TO = `${TAG}@multi-draft-check.co.kr`;
const S = (id) => `[data-testid="${id}"]`;
const q = async (sql, rep = []) => (await sequelize.query(sql, { replacements: rep, logging: false }))[0];

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg ?? '')] });
  if (String(process.env.EMAIL_SENDING_ENABLED).toLowerCase() !== 'false') { push('개발 서버 확인', false, '발송이 켜져 있다 — 멈춘다'); return results; }
  const [{ id: uid }] = await q("SELECT id FROM users WHERE email = 'member2@test.planq.kr'");
  const o = { businessId: WS, userId: uid };
  if ((await D.listComposeDrafts(o)).length) { push('준비', false, 'member2 에 이미 새 메일 초안이 있다 — 비우고 다시'); return results; }
  const acc = await M.EmailAccount.findOne({ where: { business_id: WS, is_active: true, owner_user_id: null }, order: [['id', 'ASC']] });
  const mk = (n, via) => D.createComposeDraft(o, { fields: { to_emails: [TO], subject: `[확인용] ${TAG} ${n}`, body_html: `<p>본문 ${n}</p>`, account_id: acc.id }, createdVia: via });
  const row = async (id) => (await q('SELECT * FROM email_drafts WHERE id = ?', [id]))[0];
  const rows = () => q('SELECT id, subject, to_emails FROM email_drafts WHERE business_id = ? AND user_id = ? AND thread_id IS NULL', [WS, uid]);
  const sent = () => q('SELECT id, thread_id FROM email_messages WHERE business_id = ? AND direction = ? AND subject LIKE ?', [WS, 'outbound', `%${TAG}%`]);
  const idOf = (x) => Number(x?.id ?? x?.draft?.id ?? x?.row?.id);
  let browser = null;
  try {
    const A = idOf(await mk('AI 초안', 'agent:anthropic')); const H = idOf(await mk('내 초안', null));
    const l = await b.launch(); browser = l.browser; const page = l.page;
    await page.setViewport({ width: 1440, height: 900 });
    const errs = []; page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
    const reqs = [];
    page.on('request', (r) => { const u = r.url().replace(/^https?:\/\/[^/]+/, ''); if (/\/(compose-drafts|email-drafts|email-compose)/.test(u) && r.method() !== 'GET') reqs.push({ m: r.method(), u, b: r.postData() || '' }); });
    const has = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length), sel).catch(() => false);
    const until = async (fn, ms = 9000) => { const t = Date.now() + ms; while (Date.now() < t) { try { if (await fn()) return true; } catch { /* */ } await b.sleep(150); } return false; };
    const click = async (sel) => {
      if (!(await until(() => has(sel)))) return false;
      const h = (await page.evaluateHandle((s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length), sel)).asElement();
      await h.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center' })); await h.click(); return true;
    };
    const val = (sel) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); return e ? (e.value ?? e.textContent) : null; }, sel);
    const status = () => page.evaluate((s) => document.querySelector(s)?.getAttribute('data-status') || 'idle', S('mail-compose-status'));
    const SUBJ = S('mail-compose-subject'); const BODY = `${S('mail-compose-panel')} .ProseMirror`;
    const typeEnd = async (sel, text) => { await click(sel); await page.keyboard.press('End'); await page.keyboard.type(text); };
    const open = (id) => click(`${S('mail-draft-row')}[data-draft-id="${id}"]`);
    const confirm = () => page.evaluate(() => { const x = [...document.querySelectorAll('button')].filter((e) => e.getClientRects().length && /^(지우기|Discard|Delete)$/.test(e.textContent.trim())); const e = x[x.length - 1]; if (e) e.click(); return !!e; });
    const shot = (n) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${n}.png` }).catch(() => null) : null);

    if (!(await devLogin(page, 'member2', '/mail?folder=drafts'))) { push('로그인', false, page.url()); return results; }
    push('① «임시저장» 탭에 둘 다 · AI 초안에만 표시', (await until(async () => (await page.$$(S('mail-draft-row'))).length === 2))
      && (await page.evaluate((r, t) => [...document.querySelectorAll(r)].map((e) => !!e.querySelector(t)).filter(Boolean).length, S('mail-draft-row'), S('mail-draft-ai'))) === 1, await val(S('mail-folder-drafts')));
    const tabSeen = () => page.evaluate((s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(s); }, S('mail-folder-drafts')).catch(() => false);
    push('① 열린 «임시저장» 탭이 탭 줄에서 보인다', await until(tabSeen, 3000));
    await shot('d-list');

    const a0 = JSON.stringify(await row(A)); let mark = reqs.length;
    await open(A);
    const got = await until(async () => /AI 초안/.test(await val(SUBJ)));
    await b.sleep(3000); await shot('d-ai-draft');
    push('② 열기만 하면 저장하지 않는다 · «Claude 작성» 표시', got && (await has(S('mail-compose-ai'))) && reqs.length === mark && JSON.stringify(await row(A)) === a0, reqs.slice(mark).map((r) => `${r.m} ${r.u}`));

    await typeEnd(SUBJ, ' 고침'); const h0 = JSON.stringify(await row(H));
    await open(H);   // 1.5초를 안 기다리고 다른 초안으로
    const sw = await until(async () => /내 초안/.test(await val(SUBJ)));
    push('③ 쓰다가 바로 다른 초안을 열어도 앞 글은 저장 · 새로 연 초안은 그대로', sw && /AI 초안 고침$/.test((await row(A)).subject) && JSON.stringify(await row(H)) === h0, [(await row(A)).subject, await val(SUBJ), await status()]);

    await click(S('mail-compose-close')); await b.sleep(400);
    await click(S('mail-compose-open')); await until(() => has(SUBJ));
    push('④ [+ 새 메일] = 빈 글 + «다른 임시저장 2개 · 보기»', (await val(SUBJ)) === '' && (await until(() => has(S('mail-compose-others')))) && /2/.test(await val(S('mail-compose-others'))), await val(S('mail-compose-others')));
    await shot('d-new');
    mark = reqs.length;
    await typeEnd(SUBJ, `${TAG} 새글`); await until(async () => (await status()) === 'saved'); await typeEnd(SUBJ, ' 둘'); await b.sleep(300);
    await until(async () => reqs.slice(mark).length >= 2 && (await status()) === 'saved');
    const urls = reqs.slice(mark).map((r) => r.u.split('/').pop());
    push('⑤ 첫 저장은 k-…, 그 뒤는 번호 · 한 행', /^k-/.test(urls[0]) && urls.slice(1).every((x) => /^\d+$/.test(x)) && urls.length >= 2 && (await rows()).length === 3, urls);

    const N = Number(urls[urls.length - 1]);
    await q('DELETE FROM email_drafts WHERE id = ?', [N]);   // AI 앱이 보낸 것과 같은 상태
    await typeEnd(SUBJ, ' 늦은글');
    const gone = await until(async () => (await status()) === 'gone'); await b.sleep(2000);
    push('⑥ 사라진 초안에 더 써도 되살아나지 않는다', gone && (await rows()).length === 2, [await status(), (await rows()).length]); await shot('d-gone');
    await click(S('mail-compose-continue')); await until(async () => (await rows()).length === 3);
    push('⑥ [새 임시저장으로 계속] 을 누르면 새 초안', (await rows()).some((x) => /늦은글$/.test(x.subject)), await rows());

    // ⑦ AI 앱이 보낸 뒤 화면에서 [보내기] — 두 통 막기
    await click(`${S('mail-compose-panel')} input[type="text"], ${S('compose-to')} input`);
    await page.keyboard.type(TO); await page.keyboard.press('Enter');
    await click(BODY); await page.keyboard.type('본문입니다'); await until(async () => (await status()) === 'saved'); await b.sleep(1800);
    await q('DELETE FROM email_drafts WHERE business_id = ? AND user_id = ? AND thread_id IS NULL AND subject LIKE ?', [WS, uid, '%늦은글']);
    mark = reqs.length; await click(S('mail-compose-send'));
    await until(() => page.evaluate(() => /이미 보냈거나|already sent/.test(document.body.innerText)), 8000);
    const panel = await val(S('mail-compose-panel'));
    push('⑦ 이미 나간 초안을 화면에서 보내면 막고 까닭을 말한다 · 0통', (await sent()).length === 0 && /이미 보냈거나|already sent/.test(panel), [reqs.slice(mark).map((r) => `${r.m} ${r.u}`), panel.slice(-160)]);

    // ⑧ 고치자마자 보내기 — 1통 · 초안 0 · 화면이 DELETE 하지 않음 · 되살아나지 않음
    await b.sleep(2500); await typeEnd(SUBJ, ' 발송'); mark = reqs.length;
    await click(S('mail-compose-send')); await until(async () => (await sent()).length > 0, 15000); await b.sleep(3500);
    const after = reqs.slice(mark);
    push('⑧ 쓰자마자 [보내기] — 1통 · 그 초안만 사라짐 · 되살아남 0', (await sent()).length === 1 && (await rows()).length === 2 && !after.some((r) => r.m === 'DELETE') && !(await has(S('mail-compose-panel'))), [after.map((r) => `${r.m} ${r.u}`), await rows()]);

    // ⑨ 링크
    await b.goto(page, `/mail?compose=1&draft=${A}&ws=${WS}`);
    push('⑨ AI 가 준 링크 → 그 초안이 열리고 주소에서 신호를 지운다', (await until(async () => /AI 초안 고침/.test(await val(SUBJ)))) && !/draft=|compose=/.test(page.url()), [await val(SUBJ), page.url()]);
    await b.goto(page, `/mail?compose=1&draft=999999999&ws=${WS}`);
    push('⑨ 없어진 초안 링크 → 빈 메일 + 까닭', (await until(async () => (await status()) === 'openedGone')) && (await val(SUBJ)) === '', await status());
    mark = reqs.length; await b.goto(page, `/mail?compose=1&to=${encodeURIComponent(TO)}&ws=${WS}`); await until(() => has(SUBJ)); await b.sleep(3000);
    push('⑨ «이 주소로 새 메일» — 주소만으로는 저장하지 않는다', reqs.length === mark && (await rows()).length === 2, reqs.slice(mark));

    // ⑩ 지우기
    await b.goto(page, `/mail?folder=drafts&ws=${WS}`);
    await until(async () => (await page.$$(S('mail-draft-row'))).length === 2);
    await page.evaluate((r, d, id) => { const e = [...document.querySelectorAll(r)].find((x) => x.getAttribute('data-draft-id') === String(id)); e.parentElement.querySelector(d).click(); }, S('mail-draft-row'), S('mail-draft-delete'), H);
    await b.sleep(500); const still = !!(await row(H)); await shot('d-delete'); await confirm();
    push('⑩ 지우기는 물어본 뒤에 · 그것만', still && (await until(async () => !(await row(H)))) && !!(await row(A)), [still]);

    // ⑩-2 방금 쓰던 새 글을 목록에서 지우면 폼도 닫힌다 — 저장 안 되는 폼을 남기지 않는다
    await click(S('mail-compose-open')); await typeEnd(SUBJ, `${TAG} 지울글`); await until(async () => (await status()) === 'saved');
    await page.evaluate((r, d, t) => { const e = [...document.querySelectorAll(r)].find((x) => x.textContent.includes(t)); e.parentElement.querySelector(d).click(); }, S('mail-draft-row'), S('mail-draft-delete'), '지울글');
    await b.sleep(500); await confirm(); await until(async () => !(await has(S('mail-compose-panel')))); await b.sleep(2000);
    push('⑩ 쓰던 새 글을 목록에서 지우면 폼도 닫히고 되살아나지 않는다', !(await has(S('mail-compose-panel'))) && (await rows()).length === 1, await rows());

    // ⑪ 태블릿·폰
    for (const [n, w, h] of [['태블릿', 820, 1180], ['폰', 390, 844]]) {
      await page.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: true });
      await b.goto(page, `/mail?folder=drafts&ws=${WS}`);
      const rowSel = S('mail-draft-row'); await until(() => has(rowSel)); await b.sleep(600);
      const m = await page.evaluate((r, d) => { const x = document.querySelector(r).getBoundingClientRect(); const y = document.querySelector(d).getBoundingClientRect(); const hit = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
        return { seen: !!hit?.closest(r), delW: Math.round(y.width), delRight: Math.round(y.right), vw: window.innerWidth, over: document.documentElement.scrollWidth - window.innerWidth }; }, rowSel, S('mail-draft-delete'));
      const tab = await until(tabSeen, 3000); await shot(`${w}-list`); await open(A);
      const op = await until(async () => /AI 초안 고침/.test(await val(SUBJ))); await b.sleep(500);
      const seen = await page.evaluate((s) => { const e = document.querySelector(s).getBoundingClientRect(); return !!document.elementFromPoint(e.left + 20, e.top + e.height / 2)?.closest(s); }, SUBJ);
      await shot(`${w}-compose`);
      push(`⑪ ${n} ${w}px — 목록이 보이고 눌러 열린다`, m.seen && tab && m.over <= 0 && m.delRight <= m.vw && (w > 500 || m.delW >= 44) && op && seen, { ...m, tab, op, seen });
    }
    push('화면 오류 0', errs.length === 0, errs);
  } catch (e) { push('끝까지 돌았다', false, e.stack); } finally {
    if (browser) await browser.close().catch(() => null);
    await q('DELETE FROM email_drafts WHERE business_id = ? AND user_id = ? AND thread_id IS NULL', [WS, uid]);
    for (const m of await sent()) { await q('DELETE FROM email_messages WHERE id = ?', [m.id]); await q('DELETE FROM email_threads WHERE id = ?', [m.thread_id]); }
  }
  return results;
}
module.exports = { run, name: 'maildrafts' };
if (require.main === module) run().then((r) => { for (const x of r) console.log(x.fail ? 'FAIL' : 'PASS', x.name, x.fail ? x.details[0].slice(0, 700) : ''); process.exit(r.some((x) => x.fail) ? 1 : 0); });
