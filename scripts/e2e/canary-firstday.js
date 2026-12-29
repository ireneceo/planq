// canary-firstday — 가입 직후 화면(/welcome) 과 «여기서 막히셨나요?» (docs/FIRST_DAY_DESIGN.md §2·§7·§8 · 2026-12-29)
//   ① 초대 없음(웹): 만들기가 맨 위 · 빈 초대 카드 없음 · 참여 카드는 접힘 · 접힌 것을 펴면 «다른 메일로 로그인» 도 있다
//   ② 체험 안내 문장이 만들기 단추 바로 위에 **보인다**(elementFromPoint — 가림·잘림 포함)
//   ③ 초대 있음: 초대가 맨 위, 만들기는 그 아래
//   ④ 앱: 만들기·체험·요금 낱말 0 · «같이 해 주세요» 없음 (대조군: 웹에는 있다)
//   ⑤ 막힘 한 줄 → 문의 원장(source stuck:welcome) · «같이 해 주세요» → /start-call 에 미리 채움
//   ⑥ 접힌 그대로 만들기 → 워크스페이스가 생긴다 · 기록(welcome_view·welcome_choice)이 남는다
//   3폭. ★ 만든 계정·워크스페이스·문의는 create() 가 돌려준 id 로만 지운다.
//   대조군 FD_CONTROL=1 — 체험 문장을 가리고 앱 판정을 끈다 → ②·④ 가 빨강이어야 한다.
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');

const PASSWORD = 'FirstDay2026!';
const CONTROL = process.env.FD_CONTROL === '1';
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
  { key: '태블릿 820', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const SHOT = process.env.FD_SHOT || null;
const APP_BANNED = /체험|무료|요금|플랜|만들기|trial|free|plan\b|create|planq\.kr/i;

/** 화면에 실제로 보이는가 — 가운데로 굴린 뒤 그 점에 그 글이 있나 */
const visible = (page, sel) => page.$eval(sel, (el) => {
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return r.width > 0 && r.height > 0 && !!h && (el === h || el.contains(h)) && getComputedStyle(el).opacity !== '0';
}).catch(() => false);
const topOf = (page, sel) => page.$eval(sel, (el) => Math.round(el.getBoundingClientRect().top + window.scrollY)).catch(() => null);

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = { users: [], biz: [], members: [], inq: [] };
  let browser = null;
  const ctxs = [];
  try {
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const hash = await bcrypt.hash(PASSWORD, 12);
    const stamp = Date.now();
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: `fd-${tag}-${stamp}@test.planq.kr`, username: `fd${tag}${stamp}`, password_hash: hash, name: '첫날 시험', language: 'ko', platform_role: 'user',
        email_verified_at: new Date(), terms_accepted_at: new Date(), terms_version: ps[0].terms_version, privacy_accepted_at: new Date(), privacy_version: ps[0].privacy_version,
      });
      made.users.push(u.id); return u;
    };
    const plain = await mkUser('plain'); const invited = await mkUser('inv');
    const host = await mkUser('host');
    const hb = await M.Business.create({ name: `[확인용] 첫날 ${stamp}`, brand_name: `[확인용] 첫날 ${stamp}`, slug: `fd-${stamp}`, owner_id: host.id });
    made.biz.push(hb.id);
    const inv = await M.BusinessMember.create({ business_id: hb.id, user_id: null, role: 'member', invited_role: 'member', invited_by: host.id, invited_at: new Date(), invite_token: `fd${stamp}`, invite_email: invited.email });
    made.members.push(inv.id);

    ({ browser } = await b.launch({}));
    const open = async (user, vp, { app = false } = {}) => {
      const ctx = await browser.createBrowserContext(); ctxs.push(ctx);
      const page = await ctx.newPage(); await page.setViewport(vp);
      await page.evaluateOnNewDocument((native) => {
        try { localStorage.setItem('i18nextLng', 'ko'); } catch { /* */ }
        if (native) window.androidBridge = { postMessage() {} };
      }, app && !CONTROL);
      await page.goto(b.BASE + '/login', { waitUntil: 'domcontentloaded' });
      await b.login(page, { email: user.email, password: PASSWORD });
      await page.goto(b.BASE + '/welcome', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid=stuck-open]', { timeout: 20000 });
      return page;
    };

    for (const { key, vp } of VPS) {
      const page = await open(plain, vp);
      if (SHOT) await page.screenshot({ path: `${SHOT}/fd-${vp.width}-plain.png`, fullPage: true });
      const st = await page.evaluate(() => {
        const q = (s) => !!document.querySelector(`[data-testid=${s}]`);
        const title = document.querySelector('h1').getBoundingClientRect().bottom; const c = document.querySelector('[data-testid=welcome-create]').getBoundingClientRect();
        return { invites: q('welcome-invites'), join: q('welcome-join'), fold: q('welcome-join-open'), gap: Math.round(c.top - title), inFirst: c.top < innerHeight / 2, over: document.documentElement.scrollWidth - innerWidth, tax: q('welcome-create-taxid') };
      });
      push(`${key} · ① 초대 없음 — 만들기가 맨 위`, !st.invites && !st.join && st.fold && !st.tax && st.inFirst && st.over <= 0, JSON.stringify(st));
      if (CONTROL) await page.addStyleTag({ content: '[data-testid=welcome-trial-notice]{height:0;overflow:hidden;padding:0!important}' });
      const n = await visible(page, '[data-testid=welcome-trial-notice]'); const s = await visible(page, '[data-testid=welcome-create-submit]');
      const nt = await topOf(page, '[data-testid=welcome-trial-notice]'); const sb = await topOf(page, '[data-testid=welcome-create-submit]');
      push(`${key} · ② 체험 문장이 단추 바로 위에 보인다`, n && s && nt < sb && sb - nt < 200, `문장 ${n} 단추 ${s} 간격 ${sb - nt}`);
      await page.click('[data-testid=welcome-join-open]');
      push(`${key} · ① 접힌 것을 펴면 코드 칸·다른 메일`, !!(await page.waitForSelector('[data-testid=welcome-other-email-login]', { timeout: 5000 }).catch(() => null)) && !!(await page.$('[data-testid=welcome-join-code]')), '');

      const p2 = await open(invited, vp);
      const it = await topOf(p2, '[data-testid=welcome-invite-row]'); const ct = await topOf(p2, '[data-testid=welcome-create]');
      push(`${key} · ③ 초대 있음 — 초대가 맨 위`, it !== null && ct !== null && it < ct, `초대 ${it} 만들기 ${ct}`);
      if (SHOT) await p2.screenshot({ path: `${SHOT}/fd-${vp.width}-invited.png`, fullPage: true });
      await p2.close();
      if (vp.width !== 1440) {
        const p3 = await open(plain, vp, { app: true });
        await p3.click('[data-testid=stuck-open]');
        const txt = await p3.$eval('[data-testid=welcome-page]', (e) => e.innerText);
        const bad = (txt.match(new RegExp(APP_BANNED, 'gi')) || []);
        push(`${key} · ④ 앱 — 만들기·체험·요금 낱말 0`, bad.length === 0 && !(await p3.$('[data-testid=stuck-together]')) && !!(await p3.$('[data-testid=welcome-join-code]')), bad.join(',') || '없음');
        if (SHOT) await p3.screenshot({ path: `${SHOT}/fd-${vp.width}-app.png`, fullPage: true });
        await p3.close();
      }
      await page.close();
    }

    // ⑤⑥ 폰 한 번
    const page = await open(plain, VPS[0].vp);
    await page.click('[data-testid=stuck-open]');
    const webTxt = await page.$eval('[data-testid=welcome-page]', (e) => e.innerText);
    push('④ 대조군 — 웹에는 만들기·체험이 있다', APP_BANNED.test(webTxt), '');
    const line = `[확인용] 막힘 ${stamp}`;
    await page.type('[data-testid=stuck-line]', line);
    await page.click('[data-testid=stuck-send]');
    await page.waitForSelector('[data-testid=stuck-note]', { timeout: 8000 });
    let rows = await M.ContactInquiry.findAll({ where: { from_user_id: plain.id } }); made.inq.push(...rows.map((r) => r.id));
    push('⑤ 막힘 한 줄 → 문의 원장', rows.length === 1 && rows[0].source === 'stuck:welcome' && rows[0].message === line, rows.map((r) => r.source).join());
    await page.type('[data-testid=stuck-line]', line);
    await Promise.all([page.waitForNavigation({ timeout: 15000 }).catch(() => null), page.click('[data-testid=stuck-together]')]);
    await page.waitForSelector('#start-call-name', { timeout: 15000 });
    const pre = await page.evaluate((l) => ({ name: document.querySelector('#start-call-name').value, mail: document.querySelector('#start-call-contact').value, line: [...document.querySelectorAll('input,textarea')].some((x) => x.value === l) }), line);
    push('⑤ 같이 해 주세요 → 신청 칸이 채워짐', pre.name === '첫날 시험' && pre.mail === plain.email && pre.line, JSON.stringify(pre));
    rows = await M.ContactInquiry.findAll({ where: { from_user_id: plain.id } }); made.inq = rows.map((r) => r.id);

    await page.goto(b.BASE + '/welcome', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid=welcome-create-name]');
    await page.type('[data-testid=welcome-create-name]', `[확인용] 첫날 만들기 ${stamp}`);
    await page.click('[data-testid=welcome-create-industry] input'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.click('[data-testid=welcome-create-submit]');
    await page.waitForFunction(() => !location.pathname.startsWith('/welcome'), { timeout: 20000 }).catch(() => null);
    const own = await M.Business.findOne({ where: { owner_id: plain.id } }); if (own) made.biz.push(own.id);
    push('⑥ 접힌 그대로 만들기', !!own && own.plan === 'basic', own ? `${own.plan} ${await page.evaluate(() => location.pathname)}` : '안 생김');
    const ev = await M.OnboardingEvent.findAll({ where: { user_id: plain.id }, raw: true });
    const has = (k, f = () => true) => ev.some((e) => e.kind === k && f(typeof e.meta === 'string' ? JSON.parse(e.meta) : e.meta || {}));
    push('⑥ 기록이 남는다', has('welcome_view') && has('stuck_sent') && has('welcome_choice', (m) => m.step === 'start') && has('welcome_choice', (m) => m.step === 'submit'), ev.map((e) => e.kind).join());
  } catch (e) {
    push('오류', false, e.message.slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    const w = (n) => (e) => console.warn('cleanup', n, e.message);
    if (made.inq.length) await M.ContactInquiry.destroy({ where: { id: made.inq } }).catch(w('inq'));
    if (made.users.length) {
      await M.RefreshToken.destroy({ where: { user_id: made.users } }).catch(w('rt'));
      await sequelize.query('UPDATE users SET active_business_id = NULL WHERE id IN (?)', { replacements: [made.users] }).catch(w('active'));
    }
    for (const id of made.biz) {
      const cue = await M.BusinessMember.unscoped().findAll({ where: { business_id: id, role: 'ai' }, attributes: ['user_id'], raw: true });
      await M.BusinessMember.unscoped().destroy({ where: { business_id: id } }).catch(w('bm'));
      await sequelize.query('DELETE FROM audit_logs WHERE business_id = ?', { replacements: [id] }).catch(w('audit'));
      await M.Business.destroy({ where: { id }, force: true }).catch(w('biz'));
      made.users.push(...cue.map((c) => c.user_id).filter(Boolean));
    }
    if (made.users.length) await M.User.destroy({ where: { id: made.users }, force: true }).catch(w('users'));
  }
  return results;
}

module.exports = { name: '가입 직후 화면 · 여기서 막히셨나요 — 순서·체험 문장·앱 낱말·문의·기록 3폭', run };
