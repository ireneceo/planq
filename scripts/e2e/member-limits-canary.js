// 멤버별 AI 월 한도(D90 ⑥) — 대표가 정하기(3폭×ko/en) · 멤버가 실제로 막혀 «내 한도» 창 · 녹음 거절 안내 · 요청.
//   1회용 워크스페이스·계정. AI·음성 기록은 부르기 전에 막혀 비용 0. 실행: node scripts/e2e/member-limits-canary.js
require('./lib/mem-slot');
const path = require('path'); const b = require('./lib/browser');
const B = path.resolve(__dirname, '../../dev-backend') + '/';
require(B + 'node_modules/dotenv').config({ path: B + '.env', quiet: true }); process.chdir(B);
const puppeteer = require(B + 'node_modules/puppeteer');
const { sequelize } = require(B + 'config/database'); const M = require(B + 'models'); const bcrypt = require(B + 'node_modules/bcryptjs');
const { withTempBiz } = require(B + 'scripts/lib/tempBiz'); const { record } = require(B + 'services/memberUsage'); const { generateAccessToken } = require(B + 'services/authTokens');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad += 1; console.log(c ? '✅' : '❌', n, x); };
const q = (s, r = []) => sequelize.query(s, { replacements: r });
const T = (s) => `[data-testid="${s}"]`; const SHOT = process.env.SHOT_DIR;
const uids = []; const brs = [];
const VP = [['폰', 375, 740, true], ['태블릿', 820, 1180, true], ['컴퓨터', 1440, 900, false]];
(async () => {
  const [[ps]] = await q('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
  const user = async (name, i) => {
    const cred = { email: `ml${i}-${Date.now()}@test.planq.kr`, password: `Ml!${Math.random().toString(36).slice(2)}9A` };
    const [id] = await q("INSERT INTO users (email,password_hash,name,username,platform_role,language,terms_version,terms_accepted_at,privacy_version,privacy_accepted_at,created_at,updated_at) VALUES (?,?,?,?,'user','ko',?,NOW(),?,NOW(),NOW(),NOW())", [cred.email, await bcrypt.hash(cred.password, 12), name, `ml${i}${Date.now()}`, ps.t, ps.p]);
    uids.push(id); return { id, cred };
  };
  await withTempBiz(async (make) => {
    const boss = await user('ML Owner', 1); const staff = await user('ML Staff', 2);
    const z = await make({ plan: 'basic' });
    await q('UPDATE business_members SET user_id=? WHERE business_id=?', [boss.id, z.id]); await q('UPDATE businesses SET owner_id=? WHERE id=?', [boss.id, z.id]);
    await M.BusinessMember.create({ business_id: z.id, user_id: staff.id, role: 'member', name: '아주아주긴이름의디자인팀담당자김직원' });
    await record(z.id, 'help', 30, staff.id);
    const cap = async (kind) => { const [[r]] = await q('SELECT monthly_cap c FROM ai_member_limits WHERE business_id=? AND user_id=? AND kind=?', [z.id, staff.id, kind]); return r ? r.c : undefined; };
    const errs = [];
    const see = (page, s) => page.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { on: r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && (e.contains(p) || !!p?.contains(e)), h: Math.round(r.height), t: (e.innerText || e.value || '').replace(/\n+/g, ' '), over: document.documentElement.scrollWidth - innerWidth }; }, T(s));
    const broken = (t) => /(usage|limit|page)\.[a-z]|\{\{|undefined|NaN/.test(t);

    const owner = async () => {
      const L = await b.launch(); brs.push(L.browser); const page = L.page; page.on('pageerror', (e) => errs.push(e.message));
      let puts = 0; page.on('request', (r) => { if (r.method() === 'PUT' && /member-limits/.test(r.url())) puts += 1; });
      await b.login(page, boss.cred); await b.setDeviceWorkspace(page, boss.id, z.id);
      const type = async (kind, v) => { const s = T(`member-cap-${kind}-${staff.id}`); await page.click(s, { clickCount: 3 }); await page.keyboard.press('Backspace'); if (v) await page.type(s, v); await b.sleep(3000); };
      for (const lang of ['ko', 'en']) {
        await q('UPDATE users SET language=? WHERE id=?', [lang, boss.id]);
        for (const [nm, w, h, m] of VP) {
          const tag = `${lang} ${nm}`; await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m });
          await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang); await b.goto(page, '/business/settings/plan?usage=members#usage');
          await page.reload({ waitUntil: 'domcontentloaded' });   // 주소가 같으면 새로 안 열린다 — 펼친 줄이 남아 한 번 더 누르면 접힌다
          await page.waitForSelector(T('usage-members'), { timeout: 20000 });
          await page.evaluate((x) => document.querySelector(x).click(), `${T(`usage-member-${staff.id}`)} button`); await b.sleep(250);
          const [c, r, box, bossCaps] = [await see(page, `member-cap-cue-${staff.id}`), await see(page, `member-cap-qnote-${staff.id}`), await see(page, `usage-caps-${staff.id}`), await page.$(T(`usage-caps-${boss.id}`))];
          ok(`${tag} 한도 칸 둘이 보인다 · 가로 넘침 없음`, c?.on && r?.on && c.h >= (m && w < 641 ? 44 : 40) && box.over <= 0 && !broken(box.t) && !bossCaps, box?.t);
          if (lang === 'ko' && nm === '폰') {
            puts = 0; await type('cue', '30'); ok('Cue 30 저장 — 요청 1번', puts === 1 && (await cap('cue')) === 30, `PUT ${puts}`);
            await type('qnote', '1.5'); ok('녹음 1.5시간 = 90분', (await cap('qnote')) === 90, await cap('qnote'));
            const l = await see(page, `usage-member-${staff.id}`); ok('줄에 한도가 같이 보인다', /한도 30회/.test(l.t) && /한도 1시간 30분/.test(l.t), l.t);
            await type('cue', ''); ok('비우면 제한 없음', (await cap('cue')) === null, await cap('cue'));
            await type('cue', '0'); ok('0 이면 꺼짐', (await cap('cue')) === 0 && /꺼짐/.test((await see(page, `usage-member-${staff.id}`)).t));
            await type('cue', '30');
          } else ok(`${tag} 저장된 한도가 보인다`, (await see(page, `usage-cap-cue-${staff.id}`))?.on);
          if (SHOT) await page.screenshot({ path: `${SHOT}/ml-${lang}-${w}.png` });
        }
      }
    };
    await owner();
    await q('UPDATE ai_member_limits SET monthly_cap = 0 WHERE business_id=? AND kind=?', [z.id, 'qnote']);

    const member = async ([nm, w, h, m], lang) => {
      const br = await puppeteer.launch({ headless: 'new', protocolTimeout: 60000, args: ['--no-sandbox', '--disable-setuid-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); brs.push(br);
      await br.defaultBrowserContext().overridePermissions(b.BASE, ['microphone']);
      const page = await br.newPage(); page.on('pageerror', (e) => errs.push(e.message)); await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m });
      await q('UPDATE users SET language=? WHERE id=?', [lang, staff.id]);
      await b.login(page, staff.cred); await b.setDeviceWorkspace(page, staff.id, z.id); await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang);
      const tag = `멤버 ${lang} ${nm}`;
      await b.goto(page, '/business/settings/plan?usage=members#usage'); await page.waitForSelector(T('usage-members'), { timeout: 20000 });
      ok(`${tag} 본인은 한도를 볼 뿐 고칠 수 없다`, (await see(page, `usage-cap-cue-${staff.id}`))?.on && !(await page.$(T(`member-cap-cue-${staff.id}`))));
      // 실제 Cue 창에서 묻는다 → 서버가 거절 → 공용 fetch 가 표지를 읽어 창을 띄운다
      await b.goto(page, '/dashboard'); await b.sleep(1500);
      await page.evaluate(() => { window.dispatchEvent(new CustomEvent('planq:open-tool', { detail: { tool: 'qhelper' } })); });
      await b.sleep(1500); if (await page.$('[data-testid="qhelper-tab-cue"][aria-selected="false"]')) { await page.click('[data-testid="qhelper-tab-cue"]'); await b.sleep(1000); }
      await page.waitForSelector('[data-testid="qhelper-drawer"] textarea', { timeout: 10000 }); await b.sleep(400);
      await page.type('[data-testid="qhelper-drawer"] textarea', '검사'); await page.click('[data-testid="qhelper-drawer"] [data-testid="cue-send"]');
      await page.waitForSelector(T('member-cap-action'), { timeout: 8000 });
      const d = await page.evaluate((x) => document.querySelector(x).closest('[role="dialog"]').innerText, T('member-cap-action')); const btn = await see(page, 'member-cap-request');
      ok(`${tag} «내 한도» 창 — 결제·플랜을 말하지 않는다`, (lang === 'ko' ? /내 Cue 한도를 다 썼어요/ : /used your Cue limit/).test(d) && !/충전|플랜|Add-on|Top up|₩|\$/.test(d) && !broken(d) && btn.on, d.replace(/\n+/g, ' | ').slice(0, 260));
      if (SHOT) await page.screenshot({ path: `${SHOT}/ml-dlg-${lang}-${w}.png` });
      await page.click(T('member-cap-request')); await page.waitForSelector(T('member-cap-note'), { timeout: 8000 });
      ok(`${tag} 요청 — 알렸다고 말한다`, (lang === 'ko' ? /알렸어요/ : /let your owner|Already sent/).test((await see(page, 'member-cap-note')).t));
      // 녹음 — 서버가 실제로 거절
      const tok = generateAccessToken(await M.User.findByPk(staff.id));
      const s = await page.evaluate(async (t, body) => (await (await fetch('/qnote/api/sessions', { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()), tok, { business_id: z.id, title: '[check] 한도', capture_mode: 'microphone', meeting_languages: ['ko'] });
      const sid = s.data?.id;
      try {
        await b.goto(page, `/notes/${sid}`); await b.sleep(2500);
        await page.evaluate(() => { const e = document.querySelector('[data-testid="qnote-record-start"]') || [...document.querySelectorAll('button')].find((x) => /^(기록 시작|Start transcribing)$/i.test((x.getAttribute('aria-label') || '').trim())); if (e) e.click(); });
        await page.waitForSelector(T('qnote-quota-bar'), { timeout: 12000 }).catch(() => {});
        await b.sleep(1500); const bar = await see(page, 'qnote-quota-bar');
        ok(`${tag} 녹음 거절 — «관리자가 정한 내 한도», 충전 단추 없음`, bar?.on && (lang === 'ko' ? /관리자가 정한 내 음성 기록 한도/ : /limit your admin set/).test(bar.t) && !(await page.$(T('limit-approve'))) && !!(await page.$(T('member-cap-request'))) && bar.over <= 0, bar?.t);
        if (SHOT) await page.screenshot({ path: `${SHOT}/ml-rec-${lang}-${w}.png` });
      } finally { if (sid) await page.evaluate(async (t, i) => { await fetch(`/qnote/api/sessions/${i}`, { method: 'DELETE', headers: { Authorization: `Bearer ${t}` } }); }, tok, sid); }
      await br.close();
    };
    await member(VP[0], 'ko'); await member(VP[2], 'en');
    ok('화면 오류 0', !errs.length, errs.join(' | '));
  });
})().catch((e) => { bad += 1; console.error(e); }).finally(async () => {
  for (const x of brs) await x.close().catch(() => {});
  for (const id of uids) await q('DELETE FROM conversation_participants WHERE user_id=?', [id]).catch(() => {});
  for (const id of uids) await q('DELETE FROM users WHERE id=?', [id]).catch((e) => console.warn('정리 실패', id, e.message));
  console.log(bad ? `FAIL ${bad}` : 'PASS'); process.exit(bad ? 1 : 0);
});
