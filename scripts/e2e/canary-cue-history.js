// canary-cue-history — Cue 대화 기록·모바일 머리줄 Cue·검색창/메뉴 층 (2026-12-14 · docs/CUE_HISTORY_SYNC_DESIGN.md §7-C·D)
//
//   Irene 12-14: «모바일 … 좌측 메뉴 옆에 아이콘 Cue 라고 나오게» · «cue는 왜 이전 내용 다 날리는 거야? 모바일이랑 … 동기화도 안되고»
//               · «모바일에서 검색팝업 열면 좌측 메뉴가 팝업 뒤로 열리는데»
//
// 재는 것
//   ① 머리줄 Cue — 미러 모드(폰 360·320)에서 햄버거 옆 [Cue] 가 실제로 그려지고(elementFromPoint) 메뉴 안 Cue 는 숨는다.
//      탭 모드(820·1440)에서는 머리줄 Cue 없음 · 메뉴 Cue 있음(같은 문이 두 곳에 서지 않는다)
//      · 누르면 Q helper 가 Cue 탭으로 열리고 · 다시 누르면 닫힌다(토글)
//   ② 검색창이 떠 있을 때 햄버거를 누르면 메뉴가 **검색창 위**에 그려진다(elementFromPoint) · 메뉴에서 검색을 열면 메뉴는 닫힌다
//      · 양성 대조군: 검색 막 z 를 옛 값 10070 으로 되돌리면 판정이 뒤집힌다
//   ③ 대화 기록 — 기기 A 에서 묻기 → 탭(도움말↔Cue)을 오가도 남음 → 새로고침 뒤 다시 열어도 남음
//      → 기기 B(다른 브라우저 문맥, 같은 계정)를 열면 같은 대화가 보임 → A 가 한 번 더 물으면 B 에 새로고침 없이 뜬다(≤10초)
require('./lib/mem-slot');
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const VPS = [
  { key: '폰 360', mirror: true, vp: { width: 360, height: 780, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '폰 320', mirror: true, vp: { width: 320, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 820', mirror: false, vp: { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440', mirror: false, vp: { width: 1440, height: 900 } },
];

// 보이는가 = 크기 + 그 점을 눌렀을 때 그 요소(또는 자식)가 받는가
const painted = (page, sel) => page.evaluate((s) => {
  const el = Array.from(document.querySelectorAll(s)).find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  if (!el) return { painted: false, why: 'none' };
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { painted: !!hit && (hit === el || el.contains(hit)), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], hit: hit ? (hit.getAttribute('data-testid') || hit.tagName) : null };
}, sel);
const drawerOpen = (page) => page.evaluate(() => !!document.querySelector('[data-testid="qhelper-drawer"]'));
const drawerText = (page) => page.evaluate(() => (document.querySelector('[data-testid="qhelper-drawer"]') || {}).innerText || '');
const HAMBURGER = '[data-pq-mobile-header] > div:first-child > button:first-child';

async function openCueDrawer(page, mirror) {
  if (mirror) await page.click('[data-testid="topbar-cue"]');
  else await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:open-tool', { detail: { tool: 'qhelper' } })));
  await sleep(1500);
  if (await page.$('[data-testid="qhelper-tab-cue"][aria-selected="false"]')) { await page.click('[data-testid="qhelper-tab-cue"]'); await sleep(1200); }
}
async function ask(page, q) {
  // 끝 = 서버 응답(흘려 받기 포함)이 **다 온 때**. «내 말이 보이고 입력칸이 비었다» 는 보낸 직후에도 참이라
  //   답이 늦으면 다음 단계(새로고침)가 받는 중인 답을 끊었다 — 서버는 끊긴 답을 저장하지 않는다(설계대로). 2026-12-14 실측.
  const done = page.waitForResponse((r) => r.request().method() === 'POST' && /\/api\/cue\/help$/.test(r.url()), { timeout: 120000 })
    .then((r) => r.text()).catch(() => '');
  const ta = await page.$('[data-testid="qhelper-drawer"] textarea');
  await ta.click(); await ta.type(q);
  await page.click('[data-testid="qhelper-drawer"] [data-testid="cue-send"]');
  const body = await done;
  await sleep(1200);   // 마지막 글을 그릴 시간
  return !!body && (await drawerText(page)).includes(q);
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  const { browser } = await b.launch();
  try {
    // ── ①·② 폭마다 ──
    for (const v of VPS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(v.vp);
      if (v.vp.isMobile) await page.setUserAgent(MOBILE_UA);
      page.setDefaultTimeout(30000);
      await b.login(page);
      await b.goto(page, '/dashboard');
      await b.dismissBlockers(page);
      const tabMode = await page.evaluate(() => document.documentElement.classList.contains('pq-tabmode'));
      if (v.mirror) await page.waitForSelector('[data-testid="topbar-cue"]', { timeout: 15000 }).catch(() => null);
      const top = await painted(page, '[data-testid="topbar-cue"]');
      if (v.mirror) {
        push(`${v.key} · ① 머리줄 [Cue] 가 그려진다`, top.painted && !tabMode, JSON.stringify(top));
        // 글자 «Cue» 는 339px 이하에서 접는다(아이콘만) — 320 에서 머리줄이 넘치지 않는지
        const overflow = await page.evaluate(() => { const h = document.querySelector('[data-pq-mobile-header]'); return h ? h.scrollWidth - h.clientWidth : -1; });
        push(`${v.key} · ① 머리줄이 넘치지 않는다`, overflow <= 0, `scrollWidth-clientWidth=${overflow}`);
        await page.click(HAMBURGER); await sleep(700);
        const navCue = await painted(page, '[data-testid="nav-cue"]');
        push(`${v.key} · ① 메뉴 안 Cue 는 숨는다(같은 문 한 곳)`, !navCue.painted, JSON.stringify(navCue));
        // ② 메뉴에서 검색 → 메뉴 닫힘
        await page.click('[data-testid="nav-search"]'); await sleep(900);
        const menuAfter = await page.evaluate(() => { const s = document.querySelector('[data-pq-sidebar]'); const r = s && s.getBoundingClientRect(); return r ? Math.round(r.right) : -1; });
        push(`${v.key} · ② 메뉴에서 검색을 열면 메뉴가 닫힌다`, menuAfter <= 0, `sidebar right=${menuAfter}`);
        // ② 검색이 떠 있는 채 햄버거 → 메뉴가 위
        const menuOnTop = async () => {
          await page.click(HAMBURGER); await sleep(800);
          return page.evaluate(() => {
            const s = document.querySelector('[data-pq-sidebar]'); if (!s) return { ok: false, why: 'no sidebar' };
            const r = s.getBoundingClientRect();
            const hit = document.elementFromPoint(Math.max(r.left, 0) + Math.min(r.width, 240) / 2, r.top + r.height / 2);
            return { ok: !!hit && s.contains(hit), hit: hit ? (hit.getAttribute('data-testid') || hit.tagName) : null };
          });
        };
        const m1 = await menuOnTop();
        push(`${v.key} · ② 검색창이 떠 있어도 메뉴가 위에 그려진다`, m1.ok, JSON.stringify(m1));
        // 양성 대조군 — 검색 막을 옛 z(10070)로
        await page.keyboard.press('Escape'); await sleep(400);
        await page.evaluate(() => { const s = document.querySelector('[data-pq-sidebar]'); if (s && s.getBoundingClientRect().right > 0) document.querySelector('[data-pq-mobile-header] > div:first-child > button:first-child').click(); });
        await sleep(500);
        const searchOpen = await page.evaluate(() => !!document.querySelector('[data-testid="search-ask-cue"], input[type="search"]'));
        if (!searchOpen) { await page.click(HAMBURGER); await sleep(600); await page.click('[data-testid="nav-search"]'); await sleep(900); }
        const forced = await page.evaluate(() => {
          const el = Array.from(document.querySelectorAll('body *')).find((e) => { const cs = getComputedStyle(e); return cs.position === 'fixed' && cs.zIndex === '10050'; });
          if (!el) return false; el.style.zIndex = '10070'; return true;
        });
        const m2 = forced ? await menuOnTop() : { ok: true, why: 'search backdrop not found' };
        push(`${v.key} · ② 대조군: 옛 z(10070)면 메뉴가 뒤로 깔린다`, forced && !m2.ok, JSON.stringify({ forced, ...m2 }));
        await page.goto(page.url()); await sleep(1500); await b.dismissBlockers(page);
        // ① 누르면 열림 · 다시 누르면 닫힘
        await page.waitForSelector('[data-testid="topbar-cue"]', { visible: true, timeout: 15000 });   // 새로 연 화면의 머리줄이 뜬 뒤
        await page.click('[data-testid="topbar-cue"]'); await sleep(1500);
        await page.waitForSelector('[data-testid="qhelper-tab-cue"][aria-selected="true"]', { timeout: 8000 }).catch(() => null);
        const opened = await drawerOpen(page);
        const cueSel = await page.evaluate(() => !!document.querySelector('[data-testid="qhelper-tab-cue"][aria-selected="true"]'));
        const topWhileOpen = await painted(page, '[data-testid="topbar-cue"]');
        if (topWhileOpen.painted) { await page.click('[data-testid="topbar-cue"]'); await sleep(900); }
        const closed = !(await drawerOpen(page));
        push(`${v.key} · ① [Cue] → Cue 탭으로 열림 · 다시 누르면 닫힘`, opened && cueSel && closed, JSON.stringify({ opened, cueSel, topPaintedWhileOpen: topWhileOpen.painted, closed }));
      } else {
        push(`${v.key} · ① 머리줄 Cue 없음(탭 모드·데스크탑)`, !top.painted, JSON.stringify({ tabMode, top }));
      }
      await ctx.close();
    }

    // ── ③ 대화 기록 — 폰 두 대 ──
    const v = VPS[0];
    const mk = async () => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(v.vp); await page.setUserAgent(MOBILE_UA); page.setDefaultTimeout(30000);
      await b.login(page); await b.goto(page, '/dashboard'); await b.dismissBlockers(page);
      if (process.env.CUEHIST_DEBUG) {
        page.on('request', (r) => { if (/\/api\/cue\/(help|threads)/.test(r.url())) console.log('  →', r.method(), r.url().replace(/^https?:\/\/[^/]+/, ''), (r.postData() || '').slice(0, 160)); });
        page.on('response', async (r) => { if (/\/api\/cue\/help$/.test(r.url())) { const t = await r.text().catch(() => ''); console.log('  ←', r.status(), (t.match(/"(thread_id|turn_id|saved)":[^,}]*/g) || []).join(' ')); } });
      }
      return { ctx, page };
    };
    const A = await mk();
    // 보낸 질문 본문을 모은다 — «기록 켬» 이 켠 화면에서만 실리는지(Fable 2026-12-14 FAIL: 지역 변수가 옵션을 가려 늘 실렸다)
    const sent = [];
    const grab = (pg) => pg.on('request', (r) => { if (r.method() === 'POST' && /\/api\/cue\/help$/.test(r.url())) { try { sent.push({ path: new URL(pg.url()).pathname, body: JSON.parse(r.postData() || '{}') }); } catch { /* */ } } });
    grab(A.page);
    const RUN = Date.now().toString(36);
    const q1 = `[확인용] ${RUN} 오늘 내 업무 알려줘`;
    const q2 = `[확인용] ${RUN} 그중 급한 건?`;
    await openCueDrawer(A.page, true);
    // 새 대화로 시작(지난 12시간 대화를 이어 붙이지 않게)
    if (await A.page.$('[data-testid="cue-history-new"]')) { await A.page.click('[data-testid="cue-history-new"]'); await sleep(600); }
    const asked = await ask(A.page, q1);
    push('③ A 에서 묻고 답을 받는다', asked, q1);
    await A.page.click('[data-testid="qhelper-tab-wiki"]'); await sleep(900);
    await A.page.click('[data-testid="qhelper-tab-cue"]'); await sleep(1200);
    push('③ 탭을 오가도 대화가 남는다', (await drawerText(A.page)).includes(q1), '도움말 → Cue');
    await A.page.reload(); await sleep(2500); await b.dismissBlockers(A.page);
    await openCueDrawer(A.page, true); await sleep(1500);
    push('③ 새로고침 뒤 다시 열어도 남는다(12시간 안 이어 보기)', (await drawerText(A.page)).includes(q1), '');
    const B = await mk();
    await openCueDrawer(B.page, true); await sleep(1500);
    push('③ 다른 기기(B)를 열면 같은 대화가 보인다', (await drawerText(B.page)).includes(q1), '');
    const asked2 = await ask(A.page, q2);
    let seen = false;
    for (let i = 0; i < 10 && asked2; i++) { await sleep(1000); if ((await drawerText(B.page)).includes(q2)) { seen = true; break; } }
    push('③ A 가 더 물으면 B 에 새로고침 없이 뜬다(≤10초)', seen, `asked2=${asked2}`);
    // 지난 대화 목록에 있다
    await B.page.click('[data-testid="cue-history-list"]'); await sleep(1500);
    const listed = await B.page.evaluate((qq) => Array.from(document.querySelectorAll('[data-testid="cue-past-row"]')).some((e) => e.innerText.includes(qq)), q1);
    push('③ «지난 대화» 목록에 있다', listed, '');
    const inApp = sent.filter((x) => !/^\/(features|guide)/.test(x.path));
    push('③ 대조군: 앱 안 드로어 질문에는 «기록 켬» 이 실린다', inApp.length >= 2 && inApp.every((x) => x.body.history_on === 1), JSON.stringify(inApp.map((x) => x.body.history_on)));
    // ④ 공개 화면(로그인 회원) — 게스트 모양이라 기록을 켜지 않는다(설계 §2-2)
    await b.goto(A.page, '/features'); await sleep(2000);
    await A.page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:open-tool', { detail: { tool: 'qhelper' } })));
    await sleep(1200);
    if (!(await drawerOpen(A.page))) {
      await A.page.evaluate(() => { const bt = Array.from(document.querySelectorAll('button[aria-label]')).find((e) => /Q helper/.test(e.getAttribute('aria-label') || '')); if (bt) bt.click(); });
      await sleep(1500);
    }
    const before = sent.length;
    const pubAsked = (await drawerOpen(A.page)) && await A.page.$('[data-testid="qhelper-drawer"] textarea') ? await ask(A.page, `[확인용] ${RUN} 업무 컨펌자는 어떻게 지정해?`) : false;
    const pub = sent.slice(before);
    push('④ 공개 화면(회원)의 질문에는 «기록 켬» 이 없다', pubAsked && pub.length >= 1 && pub.every((x) => !x.body.history_on), JSON.stringify({ pubAsked, bodies: pub.map((x) => ({ path: x.path, history_on: x.body.history_on })) }));
    await A.ctx.close(); await B.ctx.close();
  } finally {
    await browser.close();
  }
  return results;
}

module.exports = { name: 'Cue 대화 기록 · 모바일 머리줄 Cue · 검색창/메뉴 층 (2026-12-14)', run };
