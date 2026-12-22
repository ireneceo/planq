// canary-attn-switch-label — /attendance 스위치 3줄: 스위치 옆 **글자**를 눌러도 화면 값 = DB 값인가 (2026-12-22 Fable FAIL 지적)
//   글자가 자동저장 래퍼 밖이라 화면만 바뀌고 저장이 안 됐다 — 껐다고 믿는데 다음 날 자동 출근이 찍힌다.
//   폰 390 · 데스크탑 1440 × 3줄 × 글자 2번(양방향) + 스위치 자체 2번(대조군). 끝나면 값을 되돌린다.
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (s, r) => sequelize.query(s, { replacements: r }).then(([x]) => x);
const MEMBER = { email: 'member1@test.planq.kr', password: 'Test1234!' };
const WS = 6;
const ROWS = [['attn-auto-clockin-label', 'auto_clock_in_on_focus'], ['attn-auto-office-label', 'attendance_auto_office'], ['attn-prompt-on-label', 'attendance_prompt_on']];
const COLS = ROWS.map(([, c]) => c).join(', ');

async function run() {
  const results = [];
  const push = (name, pass, msg) => results.push({ name, fail: pass ? 0 : 1, details: [String(msg ?? '')] });
  const [u] = await sql(`SELECT id, active_business_id ab, ${COLS} FROM users WHERE email=?`, [MEMBER.email]);
  const [biz] = await sql('SELECT attendance_office_mode m, attendance_office_arrival a FROM businesses WHERE id=?', [WS]);
  if (!u || !biz) { push('픽스처', false, 'member1 또는 ws 6 없음'); return results; }
  let browser = null;
  try {
    await sql("UPDATE businesses SET attendance_office_mode='mark', attendance_office_arrival=1 WHERE id=?", [WS]);   // 자동 출근 스위치가 양방향으로 눌리게
    await sql('UPDATE users SET active_business_id=? WHERE id=?', [WS, u.id]);
    ({ browser } = await b.launch());
    for (const [key, vp] of [['폰 390', { width: 390, height: 844, isMobile: true, hasTouch: true }], ['데스크탑 1440', { width: 1440, height: 900 }]]) {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(vp);
      await b.login(page, MEMBER); await b.goto(page, '/attendance');
      await page.waitForSelector('#attn-auto-office-label', { timeout: 15000 });
      await page.evaluate(() => { const n = document.querySelector('[data-testid="attn-office-notice-ok"]') || document.querySelector('[data-testid="attn-prompt-later"]'); if (n) n.click(); }); await sleep(500);
      for (const [label, col] of ROWS) {
        for (const how of ['글자', '글자', '스위치', '스위치']) {
          const before = !!(await sql(`SELECT ${col} v FROM users WHERE id=?`, [u.id]))[0].v;
          const hit = await page.evaluate((id, h) => {
            const el = h === '글자' ? document.querySelector(`#${id} b`) : document.querySelector(`[aria-labelledby="${id}"]`);
            if (!el) return null; el.scrollIntoView({ block: 'center' });
            const r = el.getBoundingClientRect(); const x = r.x + r.width / 2; const y = r.y + r.height / 2; const t = document.elementFromPoint(x, y);
            return { x, y, own: !!t && (t === el || el.contains(t) || t.contains(el)) };
          }, label, how);
          if (!hit || !hit.own) { push(`${key} ${col} ${how}`, false, `못 누름 ${JSON.stringify(hit)}`); continue; }
          await page.mouse.click(hit.x, hit.y);
          // 고정 대기로 읽으면 서버가 바쁠 때 헛빨강이 난다(응답 1.4초 실측) — 저장이 닿을 때까지 최대 6초 되풀이해 읽는다
          let db = before;
          for (let k = 0; k < 20 && db === before; k++) { await sleep(300); db = !!(await sql(`SELECT ${col} v FROM users WHERE id=?`, [u.id]))[0].v; }
          await sleep(400);
          const aria = await page.evaluate((id) => document.querySelector(`[aria-labelledby="${id}"]`).getAttribute('aria-checked') === 'true', label);
          push(`${key} ${col} ${how}`, aria === db && db === !before, `전 ${before} → 화면 ${aria} · DB ${db}`);
        }
      }
      await ctx.close();
    }
  } catch (e) { push('중단', false, e.message); } finally {
    await sql('UPDATE businesses SET attendance_office_mode=?, attendance_office_arrival=? WHERE id=?', [biz.m, biz.a, WS]);
    await sql(`UPDATE users SET active_business_id=?, ${ROWS.map(([, c]) => `${c}=?`).join(', ')} WHERE id=?`, [u.ab, ...ROWS.map(([, c]) => u[c]), u.id]);
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}
module.exports = { name: '내 근태 스위치 — 글자 눌러도 저장', run };
