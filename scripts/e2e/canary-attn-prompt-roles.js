// canary-attn-prompt-roles — 출근 묻기 창의 역할별 끄기 (2026-12-07 Irene «플랫폼관리자에서 왜 출퇴근 물어보는게 나와? … 나만 끄기 … 역할별로»)
//
//   재는 것(폰 390 · 태블릿 834 · 데스크탑 1440):
//     ① 대표 — 창에 «워크스페이스 이름» 줄 · «나는 출퇴근 안 함»(나만 끄기) · «출퇴근 설정» 이 보이고 눌린다(elementFromPoint)
//     ② 멤버 — 이름 줄은 보이고 «나만 끄기»·«출퇴근 설정» 은 없다(자기 것은 대표만 — 서버 403 과 같은 규칙)
//     ③ 플랫폼 관리 화면(/admin/*) — 창이 없다 · 대조군: 같은 사람 워크스페이스 화면에서는 창이 뜬다
//     ④ (데스크탑 한 번) 대표가 «나만 끄기» → 확인창 → DB attendance_tracked=0 → 창 사라짐
//   창을 띄우는 조건(시간대·첫 진입)은 서버 몫이라 /today 응답에 prompt 를 얹어 띄운다 — 화면만 잰다. ④ 의 저장은 실서버.
//   ★ 끝나면 대표 값을 원래대로 되돌린다.
const b = require('./lib/browser');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (s, r) => sequelize.query(s, { replacements: r }).then(([x]) => x);
const OWNER = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const MEMBER = { email: 'member1@test.planq.kr', password: 'Test1234!' };
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, touch: true },
  { key: '태블릿 834', vp: { width: 834, height: 1112, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, touch: true },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 }, touch: false },
];

// /today 에 prompt 를 얹고, asAdmin 이면 /me 의 platform_role 을 platform_admin 으로 (화면 판정만 잰다)
async function patchFetch(page, { asAdmin }) {
  await page.evaluateOnNewDocument((admin) => {
    const orig = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const res = await orig(input, init);
      const isToday = url.includes('/api/attendance/today');
      const isMe = admin && /\/api\/auth\/(me|login|refresh)(\?|$)/.test(url);   // 역할은 로그인·갱신 응답(user)에서도 온다
      if (!isToday && !isMe) return res;
      try {
        const j = await res.clone().json();
        if (isToday && j && j.data) { j.data.prompt = { proposed_at: new Date(Date.now() - 20 * 60 * 1000).toISOString() }; j.data.state = null; }
        if (isMe && j && j.data) {
          if ('platform_role' in j.data) j.data.platform_role = 'platform_admin';
          if (j.data.user && typeof j.data.user === 'object') j.data.user.platform_role = 'platform_admin';
        }
        return new Response(JSON.stringify(j), { status: res.status, headers: { 'Content-Type': 'application/json' } });
      } catch { return res; }
    };
  }, asAdmin);
}

async function vis(page, testid) {
  return page.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return { found: false };
    const r = el.getBoundingClientRect();
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { found: true, w: Math.round(r.width), h: Math.round(r.height), hit: !!h && (h === el || el.contains(h)), inView: r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 };
  }, testid);
}
const ok = (v) => v.found && v.hit && v.inView && v.w > 0;
const hasPrompt = (page) => page.evaluate(() => !!document.querySelector('[data-testid="attn-prompt-later"]'));

async function open(browser, v, creds, { asAdmin = false, path = '/dashboard' } = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(v.vp);
  if (v.touch) await page.setUserAgent(UA);
  await patchFetch(page, { asAdmin });
  await b.login(page, creds);
  await b.goto(page, path);
  await page.waitForSelector('[data-testid="attn-prompt-later"]', { timeout: 6000 }).catch(() => null);
  return { ctx, page };
}

async function run() {
  const results = [];
  const push = (name, pass, msg) => results.push({ name, fail: pass ? 0 : 1, details: [String(msg ?? '')] });
  // 대표 시험 계정은 워크스페이스가 여럿이고 로그인 때 어느 곳에 앉을지는 그 계정의 마지막 값이다 — 전부 기록해 두고 전부 되돌린다
  const rows = await sql('SELECT bm.id, bm.user_id, bm.business_id, bm.attendance_tracked t, bm.attendance_tracked_since s FROM users u JOIN business_members bm ON bm.user_id=u.id WHERE u.email=? AND bm.removed_at IS NULL', [OWNER.email]);
  if (!rows.length) { push('픽스처', false, 'owner 없음'); return results; }
  const untracked = async () => (await sql('SELECT bm.business_id FROM business_members bm WHERE bm.user_id=? AND bm.removed_at IS NULL AND bm.attendance_tracked=0', [rows[0].user_id])).map((r) => r.business_id);
  const before0 = await untracked();
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    for (const v of VPS) {
      // ① 대표
      let s = await open(browser, v, OWNER);
      try {
        const ws = await vis(s.page, 'attn-prompt-ws');
        const wsText = await s.page.evaluate(() => document.querySelector('[data-testid="attn-prompt-ws"]')?.textContent || '');
        const self = await vis(s.page, 'attn-prompt-self-off');
        const set = await vis(s.page, 'attn-prompt-settings');
        push(`${v.key} · 대표: 워크스페이스 이름 줄`, ok(ws) && wsText.length > 3, `${JSON.stringify(ws)} «${wsText}»`);
        push(`${v.key} · 대표: «나만 끄기» 보이고 눌린다`, ok(self), JSON.stringify(self));
        push(`${v.key} · 대표: «출퇴근 설정» 보이고 눌린다`, ok(set), JSON.stringify(set));
      } catch (e) { push(`${v.key} · 대표 오류`, false, e.message.slice(0, 160)); } finally { await s.ctx.close().catch(() => {}); }

      // ② 멤버
      s = await open(browser, v, MEMBER);
      try {
        const shown = await hasPrompt(s.page);
        const st = await s.page.evaluate(() => ({
          ws: !!document.querySelector('[data-testid="attn-prompt-ws"]'),
          self: !!document.querySelector('[data-testid="attn-prompt-self-off"]'),
          set: !!document.querySelector('[data-testid="attn-prompt-settings"]'),
        }));
        push(`${v.key} · 멤버: 창은 뜨고(이름 줄) · 나만 끄기·설정 없음`, shown && st.ws && !st.self && !st.set, JSON.stringify({ shown, ...st }));
      } catch (e) { push(`${v.key} · 멤버 오류`, false, e.message.slice(0, 160)); } finally { await s.ctx.close().catch(() => {}); }

      // ③ 플랫폼 관리 화면 — 창 없음 / 대조군: 같은 사람 워크스페이스 화면은 창 뜸
      s = await open(browser, v, OWNER, { asAdmin: true, path: '/admin/dashboard' });
      try {
        await sleep(1500);
        const onAdmin = await hasPrompt(s.page);
        const adminNav = await s.page.evaluate(() => !!document.querySelector('[data-testid="nav-admin-inbox"]'));   // 관리자 모드가 실제로 켜졌나(안 켜졌으면 판정 무효)
        const path1 = await s.page.evaluate(() => location.pathname);
        await b.gotoSPA(s.page, '/dashboard');
        await s.page.waitForSelector('[data-testid="attn-prompt-later"]', { timeout: 6000 }).catch(() => null);
        const onWs = await hasPrompt(s.page);
        push(`${v.key} · 플랫폼 관리(/admin) 창 없음 · 대조군 워크스페이스 화면 창 있음`, path1.startsWith('/admin') && adminNav && !onAdmin && onWs, JSON.stringify({ path1, adminNav, onAdmin, onWs }));
      } catch (e) { push(`${v.key} · 관리 화면 오류`, false, e.message.slice(0, 160)); } finally { await s.ctx.close().catch(() => {}); }
    }

    // ④ 실제 «나만 끄기» (데스크탑)
    const s = await open(browser, VPS[2], OWNER);
    try {
      await s.page.click('[data-testid="attn-prompt-self-off"]');
      await sleep(600);
      const before = (await untracked()).length - before0.length;
      const confirmTitle = await s.page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"]')].map((d) => d.textContent || '').find((x) => /출퇴근 기록을 끌까요|Turn off your clock/.test(x)) || '');
      push('④ 나만 끄기: 확인창 먼저(아직 저장 안 함)', !!confirmTitle && before === 0, `새로 꺼진 곳 ${before} · «${confirmTitle.slice(0, 50)}»`);
      await s.page.evaluate(() => {
        const d = [...document.querySelectorAll('[aria-modal="true"]')].find((x) => /출퇴근 기록을 끌까요|Turn off your clock/.test(x.textContent || ''));
        const btns = d ? [...d.querySelectorAll('button')].filter((x) => /^(끄기|Turn off)$/.test((x.textContent || '').trim())) : [];
        if (btns.length) btns[btns.length - 1].click();
      });
      let after = [];
      for (let k = 0; k < 15 && !after.length; k++) { await sleep(400); after = (await untracked()).filter((x) => !before0.includes(x)); }
      await sleep(1200);
      const still = await hasPrompt(s.page);
      push('④ 나만 끄기: 확인 뒤 지금 워크스페이스 한 곳만 꺼짐 · 창 사라짐', after.length === 1 && !still, JSON.stringify({ after, still }));
    } catch (e) { push('④ 오류', false, e.message.slice(0, 160)); } finally { await s.ctx.close().catch(() => {}); }
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const r of rows) await sql('UPDATE business_members SET attendance_tracked=?, attendance_tracked_since=? WHERE id=?', [r.t, r.s, r.id]).catch(() => null);
    const back = await untracked().catch(() => null);
    results.push({ name: 'cleanup: 대표 원래 값', fail: back && back.length === before0.length ? 0 : 1, details: [JSON.stringify(back)] });
  }
  return results;
}

module.exports = { name: '출근 묻기 창 — 역할별(대표 나만 끄기·설정 / 멤버 없음 / 플랫폼 관리 화면 없음) 3폭', run };
