// canary-mail-blocked — 메일 서버가 막혔을 때의 안내 (2027-01-02 · docs/MAIL_BLOCK_GUIDE_DESIGN.md)
//   막힌 서버 = example.com:993(실제로 아무 답이 없다). 고객 메일 서버에는 접속하지 않는다. 폭 셋(390·820·1440)을 같이 돈다.
//   ① 등록 폼: 저장 → 안내(문장·주소·포트) → 닫아도 «아직 연결하지 못한 메일» 에 남음 → [다시 등록하기] 가 값을 채워 연다 (1440)
//   ② 설정 카드: ?blocked= 로 열면 그 안내가 화면 안에 · [주소 복사] 값 = 서버 값 · 편지에 주소·서버·IP·포트
//   ③ 다른 메일이 있으면 임시저장(서버에 실제로 생김 → 열면 그 제목) · 없으면 복사 + 메일 앱
//   ④ Q mail 노란 줄 → [조치 방법 보기] 가 그 안내로 · 서버에 닿으면 새로고침 없이 사라짐
//   ⑤ 관리자 «막힌 메일 서버» 목록
//   ① 만: MBK_PART=register
//   대조군: MBK_CONTROL=1 — 노란 줄·안내를 가린다 → ②④ 가 빨강이어야 믿는다.  화면 그림: MBK_SHOTS=<폴더>
require('./lib/mem-slot'); // 메모리 자리표 — 맨 위
const path = require('path');
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
process.chdir(path.join(__dirname, '../../dev-backend'));
const M = require('/opt/planq/dev-backend/models');
const { encrypt } = require('/opt/planq/dev-backend/services/encryption');
const egress = require('/opt/planq/dev-backend/services/mailEgress').egressIps();
const CONTROL = process.env.MBK_CONTROL === '1'; const SHOTS = process.env.MBK_SHOTS;
const WS = 6; const DEAD = 'example.com'; const TAG = `mbk${Date.now().toString(36)}`;
const SIZES = [[390, 844], [820, 1180], [1440, 900]];
const sleep = b.sleep;
const T = (id) => `[data-testid="${id}"]`;

async function run() {
  const out = []; const ok = (name, pass, d) => { out.push({ name, fail: pass ? 0 : 1, details: pass || d === undefined ? [] : [JSON.stringify(d).slice(0, 300)] }); console.log(`  ${pass ? '✓' : '✗'} ${name}${pass || d === undefined ? '' : ` — ${JSON.stringify(d).slice(0, 400)}`}`); };
  const member = await M.User.findOne({ where: { email: 'member1@test.planq.kr' } });
  const made = []; const limited = []; const { browser } = await b.launch();
  const open = async (as, w, h, next) => {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
    page.on('response', (r) => { if (r.status() === 429 || r.status() >= 500) limited.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await page.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: w < 1000 });
    await page.evaluateOnNewDocument((ctl) => {
      window.__copied = []; try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied.push(x); }, write: async (i) => { window.__copied.push(await (await i[0].getType('text/plain')).text()); } }, configurable: true }); } catch { /* */ }
      if (ctl) document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '[data-testid="mail-blocked-bar"],[data-testid^="mail-allowlist-request"]{display:none!important}'; document.head.appendChild(s); });
    }, CONTROL);
    if (!(await devLogin(page, as, next))) throw new Error(`login ${as}`);
    return page;
  };
  // 화면 안에서 실제로 눌리는 자리에 있나(가려짐·잘림 포함)
  const seen = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) return false; const h = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), Math.max(1, Math.min(innerHeight - 2, r.top + Math.min(r.height / 2, 16)))); return !!h && el.contains(h); }, sel);
  const until = async (fn, ms = 12000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn().catch(() => false)) return true; await sleep(250); } return false; };
  const click = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; }, sel);
  const text = (page, sel) => page.evaluate((s) => { const el = document.querySelector(s); return el ? (el.value || el.innerText || '') : null; }, sel);
  const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };

  const one = async ([w, h]) => {
    const email = `${TAG}-${w}@example.com`;
    const acc = await M.EmailAccount.create({ business_id: WS, email, owner_user_id: member.id, imap_host: DEAD, imap_port: 993, imap_username: email, imap_password_encrypted: encrypt('x'), is_active: true, last_sync_at: new Date(Date.now() - 3600000), imap_last_uid: 5, last_sync_error: 'Timed out while connecting to server', fail_count: 3 });
    made.push(acc);
    const blk = await M.MailServerBlock.create({ slot: `a:${acc.id}`, business_id: WS, email_account_id: acc.id, scope: 'personal', email, imap_host: DEAD, imap_port: 993, smtp_host: DEAD, smtp_port: 587, imap_blocked: true, first_detected_at: new Date(), last_tried_at: new Date(), notice_open: false });
    const page = await open('member', w, h, `/mail?account=${acc.id}`);
    const box = T(`mail-allowlist-request-${acc.id}`);

    ok(`④ ${w} Q mail 노란 줄이 보인다`, await until(() => seen(page, T('mail-blocked-bar'))));
    await shot(page, `bar-${w}`);
    ok(`④ ${w} 줄 가로 넘침 0`, (await wide(page)) <= 0);
    await click(page, T('mail-blocked-open'));
    ok(`② ${w} [조치 방법 보기] → 그 안내가 화면 안에`, await until(() => seen(page, box)), page.url());
    await sleep(700); await shot(page, `guide-${w}`);
    const txt = await text(page, box);
    ok(`② ${w} 문장·주소·서버·포트`, txt && txt.includes('해외에서 오는 접속을 막고 있어요') && egress.every((i) => txt.includes(i)) && txt.includes(DEAD) && /993, 143/.test(txt) && /587, 465/.test(txt), txt);
    ok(`② ${w} 오류 원문(영어)은 안 보인다`, !(await page.evaluate((id) => document.querySelector(id).innerText, T(`mail-account-card-${acc.id}`))).includes('Timed out'));
    await click(page, T('mail-allowlist-copy-ip')); await sleep(200);
    ok(`② ${w} [주소 복사] = 서버 값`, (await page.evaluate(() => window.__copied.at(-1))) === egress.join(', '), await page.evaluate(() => window.__copied));

    await click(page, `${box} ${T('mail-allowlist-write')}`);
    await until(() => seen(page, T('mail-allowlist-to')));
    await page.type(T('mail-allowlist-to'), 'host-support@example.com');
    const letter = await text(page, T('mail-allowlist-letter'));
    ok(`③ ${w} 편지에 주소·서버·IP·포트·이유`, [email, DEAD, ...egress, '993', '143', '465', '587', '업무 메일 연동'].every((x) => letter.includes(x)), letter);
    await page.evaluate(() => document.querySelector('[data-testid="mail-allowlist-write-box"]').scrollIntoView({ block: 'end' })); await sleep(300);
    await shot(page, `letter-${w}`);
    ok(`③ ${w} 편지 칸 가로 넘침 0`, (await wide(page)) <= 0);
    if (w === 820) {
      await click(page, T('mail-allowlist-lang-en')); await sleep(200);
      ok('③ English 편지', (await text(page, T('mail-allowlist-letter'))).startsWith('[Request] Allow mail server access'));
    }
    await click(page, T('mail-allowlist-draft'));
    ok(`③ ${w} 임시저장 안내`, await until(() => seen(page, T('mail-allowlist-draft-saved'))));
    const d = await M.EmailDraft.findOne({ where: { business_id: WS, user_id: member.id, subject: { [require('/opt/planq/dev-backend/node_modules/sequelize').Op.like]: `%${email}%` } } });
    const sent = await M.EmailMessage.count({ where: { business_id: WS, direction: 'outbound', subject: { [require('/opt/planq/dev-backend/node_modules/sequelize').Op.like]: `%${email}%` } } });
    ok(`③ ${w} 초안이 서버에 · 막힌 그 메일함이 아닌 다른 메일함 · 발송 0`, d && d.account_id && d.account_id !== acc.id && JSON.stringify(d.to_emails).includes('host-support@') && sent === 0, d && d.toJSON());
    await click(page, T('mail-allowlist-draft-open'));
    ok(`③ ${w} [열어서 보내기] → 그 초안이 열린다`, await until(() => page.evaluate((e) => [...document.querySelectorAll('input')].some((i) => i.value.includes(e) && /요청|Request/.test(i.value)), email)), page.url());
    await shot(page, `draft-${w}`);

    // 서버에 닿으면(호스트만 바꿔 진짜 연결) 새로고침 없이 안내줄이 사라진다
    await page.goto(`${b.BASE}/mail?account=${acc.id}`, { waitUntil: 'domcontentloaded' });
    const before = await until(() => seen(page, T('mail-blocked-bar')));
    await acc.update({ imap_host: 'imap.gmail.com', smtp_host: 'smtp.gmail.com' });
    const status = await page.evaluate(async (u) => { const tk = (await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json()).data; const r = await fetch(u, { method: 'POST', headers: { Authorization: `Bearer ${tk.access_token || tk.token || tk.accessToken}` } }); return r.status; }, `/api/businesses/${WS}/email-accounts/${acc.id}/test`);
    ok(`④ ${w} 풀리면 새로고침 없이 줄이 사라진다`, before && status === 200 && await until(async () => !(await page.$(T('mail-blocked-bar'))), 8000), { before, status });
    await page.goto(`${b.BASE}/business/settings/mail-accounts?scope=personal&blocked=${blk.id}`, { waitUntil: 'domcontentloaded' });
    ok(`② ${w} 풀린 뒤 알림을 눌러도 «안내가 끝났어요»`, await until(() => seen(page, T('mail-block-cleared'))));
    await page.browserContext().close();
  };

  const register = async () => {
    const email = `${TAG}-reg@example.com`;
    const page = await open('member2', 1440, 900, '/business/settings/mail-accounts?scope=personal');
    // 다른 메일이 하나도 없는 사람 — 목록 응답만 이 창에서 비운다
    await page.setRequestInterception(true);
    page.on('request', (r) => (/\/mail-accounts$/.test(new URL(r.url()).pathname) && r.method() === 'GET' && /\/api\//.test(r.url())
      ? r.respond({ status: 200, contentType: 'application/json', body: '{"success":true,"data":[]}' }) : r.continue()));
    await until(() => page.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => /계정 추가|첫 계정 등록/.test(e.innerText)); if (x) x.click(); return !!x; }));
    await until(() => seen(page, T('mail-account-email')));
    await page.type(T('mail-account-email'), email);
    await until(() => page.$(T('mail-account-imap-host')));
    await page.click(T('mail-account-imap-host'), { clickCount: 3 }); await page.type(T('mail-account-imap-host'), DEAD);
    await page.type(T('mail-account-imap-pw'), 'x');
    await click(page, T('mail-account-submit'));
    ok('① 등록 폼에 안내가 뜬다', await until(() => seen(page, T('mail-allowlist-request')), 20000));
    await shot(page, 'register');
    await click(page, `${T('mail-allowlist-request')} ${T('mail-allowlist-write')}`);
    ok('③ 다른 메일이 없으면 복사 + 메일 앱, 임시저장 없음', await until(() => page.$(T('mail-allowlist-mailto'))) && !(await page.$(T('mail-allowlist-draft'))) && !!(await page.$(T('mail-allowlist-copy'))));
    const href = await page.evaluate((s) => document.querySelector(s).href, T('mail-allowlist-mailto'));
    ok('③ 메일 앱 주소에 제목·본문·IP', decodeURIComponent(href).includes(email) && egress.every((i) => href.includes(i)), href.slice(0, 200));
    await page.keyboard.press('Escape'); await sleep(600);
    const pend = T('mail-blocked-registrations');
    await page.reload({ waitUntil: 'domcontentloaded' });
    ok('① 닫고 새로고침해도 «아직 연결하지 못한 메일» 에 남는다', await until(async () => (await text(page, pend) || '').includes(email)));
    await shot(page, 'pending');
    await until(() => page.$(`${pend} ${T('mail-allowlist-recheck')}`));
    await click(page, `${pend} ${T('mail-allowlist-recheck')}`);
    ok('① [다시 등록하기] 가 주소·서버를 채워 연다', await until(async () => (await text(page, T('mail-account-email'))) === email && (await text(page, T('mail-account-imap-host'))) === DEAD), [await text(page, T('mail-account-email')), await text(page, T('mail-account-imap-host'))]);
    await shot(page, 'retry');
    await page.keyboard.press('Escape'); await sleep(500);
    await click(page, `${pend} ${T('mail-allowlist-dismiss')}`);
    ok('① [목록에서 지우기] → 사라진다', await until(async () => !(await page.$(pend))));
    await page.browserContext().close();
  };
  const adminView = async () => {
    const row = await M.MailServerBlock.create({ slot: `r:${WS}:${member.id}:${TAG}-adm`, business_id: WS, user_id: member.id, scope: 'personal', email: `${TAG}-adm@example.com`, imap_host: DEAD, imap_port: 993, imap_blocked: true, first_detected_at: new Date(), last_tried_at: new Date() });
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      const page = await open('admin', w, h, '/admin/email-logs');
      await until(() => page.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => e.innerText.trim() === '막힌 메일 서버'); if (x) x.click(); return !!x; }));
      const ok1 = await until(() => page.$(T(`admin-mail-block-${row.id}`)));
      const line = await text(page, T(`admin-mail-block-${row.id}`));
      await shot(page, `admin-${w}`);
      ok(`⑤ ${w} 관리자 목록 — 주소·서버·상태 · 가로 넘침 0`, ok1 && line.includes(DEAD) && line.includes('등록하다 막힘') && (await wide(page)) <= 0, line);
      await page.browserContext().close();
    }
  };
  try {
    const rs = await Promise.allSettled(process.env.MBK_PART === 'register' ? [register()] : [...SIZES.map(one), register(), adminView()]);
    rs.forEach((r, i) => { if (r.status === 'rejected') ok(`흐름 ${i} 끝까지`, false, String(r.reason && r.reason.stack)); });
    if (limited.length) console.log(`  (요청 한도·서버 오류 ${limited.length}건 — ${[...new Set(limited)].slice(0, 8).join(' · ')})`);
  } finally {
    const { Op } = require('/opt/planq/dev-backend/node_modules/sequelize'); const like = { [Op.like]: `%${TAG}%` };
    await M.EmailDraft.destroy({ where: { business_id: WS, subject: like } });
    await M.Notification.destroy({ where: { title: like } });
    await M.MailServerBlock.destroy({ where: { email: like } });
    for (const a of made) await a.destroy();
    await browser.close();
  }
  return out;
}
module.exports = { name: '메일 서버가 막혔을 때의 안내 (3폭 · 초안 · 노란 줄 · 관리자)', run };
if (require.main === module) run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`\n${f ? '✗' : '✓'} ${r.length - f}/${r.length}`); process.exit(f ? 1 : 0); }).catch((e) => { console.error(e); process.exit(2); });
