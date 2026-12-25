// 요금제 «기능별 | 멤버별» 내역 + 한도 창 «이번 달 내가 쓴 양» — 1회용 워크스페이스·계정, ko/en × 폰·태블릿·컴퓨터.
// 실행: node scripts/e2e/member-usage-canary.js   (docs/AI_USAGE_CONTROL_DESIGN.md B)
require('./lib/mem-slot');
const path = require('path'); const b = require('./lib/browser');
const B = path.resolve(__dirname, '../../dev-backend') + '/';
require(B + 'node_modules/dotenv').config({ path: B + '.env', quiet: true }); process.chdir(B);
const { sequelize } = require(B + 'config/database'); const M = require(B + 'models'); const bcrypt = require(B + 'node_modules/bcryptjs');
const { withTempBiz } = require(B + 'scripts/lib/tempBiz'); const { record } = require(B + 'services/memberUsage');
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad += 1; console.log(c ? '✅' : '❌', n, x); };
const q = (s, r = []) => sequelize.query(s, { replacements: r });
const T = (s) => `[data-testid="${s}"]`; const SHOT = process.env.SHOT_DIR;
const uids = []; let br;
(async () => {
  const [[ps]] = await q('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
  const user = async (name, i) => {
    const cred = { email: `mu${i}-${Date.now()}@test.planq.kr`, password: `Mu!${Math.random().toString(36).slice(2)}9A` };
    const [id] = await q("INSERT INTO users (email,password_hash,name,username,platform_role,language,terms_version,terms_accepted_at,privacy_version,privacy_accepted_at,created_at,updated_at) VALUES (?,?,?,?,'user','ko',?,NOW(),?,NOW(),NOW(),NOW())", [cred.email, await bcrypt.hash(cred.password, 12), name, `mu${i}${Date.now()}`, ps.t, ps.p]);
    uids.push(id); return { id, cred };
  };
  await withTempBiz(async (make) => {
    const boss = await user('MU Owner', 1); const staff = await user('MU Staff', 2); const gone = await user('MU Gone', 3);
    const z = await make({ plan: 'basic' });
    await q('UPDATE business_members SET user_id=? WHERE business_id=?', [boss.id, z.id]); await q('UPDATE businesses SET owner_id=? WHERE id=?', [boss.id, z.id]);
    await M.BusinessMember.create({ business_id: z.id, user_id: staff.id, role: 'member', name: '아주아주긴이름의디자인팀담당자김직원' });
    await M.BusinessMember.create({ business_id: z.id, user_id: gone.id, role: 'member', removed_at: new Date() });
    const use = async (type, n, uid) => {
      await q("INSERT INTO cue_usage (business_id,`year_month`,action_type,action_count,token_input,token_output,cost_usd,created_at,updated_at) VALUES (?,DATE_FORMAT(NOW(),'%Y-%m'),?,?,0,0,0,NOW(),NOW()) ON DUPLICATE KEY UPDATE action_count=action_count+VALUES(action_count)", [z.id, type, n]);
      if (uid !== undefined) await record(z.id, type, n, uid);
    };
    await use('help', 30, staff.id); await use('docs_edit', 4, staff.id); await use('email_reply', 5, boss.id); await use('translation', 2, gone.id); await use('answer', 9, boss.id); await use('brief', 7);
    await q('INSERT INTO qnote_usage_events (stream_id,segment_seq,session_id,business_id,user_id,seconds,is_stereo,stream_count,stt_seconds,created_at) VALUES (?,1,9100001,?,?,5400,0,1,5400,NOW())', [`mu-${z.id}`, z.id, staff.id]);
    const L = await b.launch(); br = L.browser; const page = L.page; const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const vis = (s) => page.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const p = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { on: r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1 && (e.contains(p) || !!p?.contains(e)), h: Math.round(r.height), t: e.innerText.replace(/\n+/g, ' '), over: document.documentElement.scrollWidth - innerWidth }; }, T(s));
    const click = (s) => page.evaluate((x) => document.querySelector(x).click(), s);
    const open = async (lang) => { await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang); await b.goto(page, '/business/settings/plan'); await page.waitForSelector(T('usage-breakdown'), { timeout: 20000 }); };
    const toMembers = async () => { await click(T('usage-tab-member')); await page.waitForSelector(T('usage-members'), { timeout: 10000 }); await b.sleep(250); };
    await page.setViewport({ width: 1440, height: 900 }); await b.login(page, boss.cred); await b.setDeviceWorkspace(page, boss.id, z.id);
    for (const lang of ['ko', 'en']) {
      await q('UPDATE users SET language=? WHERE id=?', [lang, boss.id]);
      for (const [nm, w, h, m] of [['폰', 375, 740, true], ['태블릿', 820, 1180, true], ['컴퓨터', 1440, 900, false]]) {
        const tag = `${lang} ${nm}`; await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m }); await open(lang); await toMembers();
        const rows = []; for (const id of [boss.id, staff.id, gone.id, 0]) rows.push(await vis(`usage-member-${id}`));
        const before = await vis('usage-before');
        ok(`${tag} 네 줄 + 나눌 수 없음이 보인다`, rows.every((r) => r && r.on && r.h >= 44 && r.over <= 0) && before?.on && /7/.test(before.t), rows.map((r) => r?.t).join(' / '));
        ok(`${tag} 숫자`, /34/.test(rows[1]?.t) && /30|1h/.test(rows[1]?.t) && /5/.test(rows[0]?.t) && /9/.test(rows[3]?.t));
        await click(`${T(`usage-member-${staff.id}`)} button`); await b.sleep(150); const o = await vis(`usage-member-${staff.id}`);
        ok(`${tag} 펼치면 기능 묶음`, o.on && /30/.test(o.t) && /4/.test(o.t) && o.over <= 0);
        const txt = await page.evaluate((x) => document.querySelector(x).innerText, T('usage-breakdown'));
        ok(`${tag} 문구 언어·깨진 열쇠 없음`, !/usage\.|\{\{|undefined|NaN/.test(txt) && (lang === 'ko' ? /나간 멤버/ : /Former member/).test(txt));
        if (SHOT) await page.screenshot({ path: `${SHOT}/mu-${lang}-${w}.png` });
      }
    }
    await click(T('usage-last-month')); await b.sleep(900);
    ok('지난달 — 나간 멤버 줄 없음', !(await page.$(T(`usage-member-${gone.id}`))) && !!(await page.$(T(`usage-member-${staff.id}`))));
    // 멤버 본인 — 새 브라우저 문맥
    await br.close(); const L2 = await b.launch(); br = L2.browser; const p2 = L2.page; p2.on('pageerror', (e) => errs.push(e.message));
    await p2.setViewport({ width: 375, height: 740, isMobile: true, hasTouch: true }); await b.login(p2, staff.cred); await b.setDeviceWorkspace(p2, staff.id, z.id);
    await b.goto(p2, '/dashboard'); await b.sleep(1200);
    const mine = await p2.evaluate(async (x) => { window.dispatchEvent(new CustomEvent('planq:limit-reached', { detail: { code: 'cue_quota_exceeded' } })); for (let i = 0; i < 40; i += 1) { const e = document.querySelector(x); if (e) return e.innerText; await new Promise((r) => setTimeout(r, 200)); } return null; }, T('limit-mine'));
    ok('한도 창 — 멤버 본인 숫자', /34/.test(mine || ''), mine);
    ok('화면 오류 0', !errs.length, errs.join(' | '));
  });
})().catch((e) => { bad += 1; console.error(e); }).finally(async () => {
  if (br) await br.close().catch(() => {});
  for (const id of uids) await q('DELETE FROM users WHERE id=?', [id]).catch((e) => console.warn('정리 실패', id, e.message));
  console.log(bad ? `FAIL ${bad}` : 'PASS'); process.exit(bad ? 1 : 0);
});
