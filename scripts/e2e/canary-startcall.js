// canary-startcall — 무료 시작 상담 30분 신청 화면 /start-call (docs/START_CALL_DESIGN.md)
//   칸 6개·옛 주소 이동(utm 유지)·들어가는 길·빈 칸/전화번호 안내·숨긴 사례 자리. 폰·태블릿·PC, 한국어·영어.
//   보내기는 가로채 본문만 본다 — 실제 접수(메일·알림)는 하지 않는다.
const { launch, BASE } = require('./lib/browser');
async function run() {
  const out = []; const ok = (n, pass, d) => out.push({ name: n, fail: pass ? 0 : 1, details: [d === undefined ? '' : JSON.stringify(d).slice(0, 600)] });
  const { browser } = await launch();
  try {
    await Promise.all([[375, 812, 'ko'], [820, 1180, 'ko'], [1440, 900, 'ko'], [375, 812, 'en']].map(async ([w, h, lang]) => {
      const tag = `${w}px ${lang}`; const pre = lang === 'en' ? '/en' : '';
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
      try {
        await page.setViewport({ width: w, height: h, isMobile: w < 900, hasTouch: w < 900 });
        await page.evaluateOnNewDocument((l) => { Object.defineProperty(navigator, 'language', { get: () => l }); Object.defineProperty(navigator, 'languages', { get: () => [l] }); }, lang === 'en' ? 'en-US' : 'ko-KR');
        let sent = null; await page.setRequestInterception(true);
        page.on('request', (r) => {
          if (/\/api\/inquiries$/.test(r.url()) && r.method() === 'POST') { sent = JSON.parse(r.postData()); return r.respond({ status: 201, contentType: 'application/json', body: '{"success":true,"data":{"id":0}}' }); }
          if (/landing-visits/.test(r.url())) return r.abort();
          return r.continue();
        });
        for (const old of ['onboarding', 'diagnosis-call']) {
          await page.goto(`${BASE}${pre}/contact/?type=${old}&utm_source=threads`, { waitUntil: 'networkidle2' });
          const u = page.url(); ok(`${tag} 옛 주소 ${old} → /start-call · utm 유지`, u.includes(`${pre}/start-call/`) && u.includes('utm_source=threads') && !u.includes('type='), u);
        }
        await page.waitForSelector('[data-testid="start-call-form"]');
        const s = await page.evaluate(() => {
          const f = document.querySelector('[data-testid="start-call-form"]');
          const box = (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.width > 40 && r.height >= 36 && (x === e || e.contains(x)); };
          return { h1: document.querySelector('h1').innerText, labels: [...f.querySelectorAll('label')].map((x) => x.innerText), seen: [...f.querySelectorAll('input[id],[data-testid="start-call-submit"]')].map(box), side: document.querySelectorAll('aside li').length,
            cases: !!document.querySelector('[data-testid="start-call-cases"]'), over: document.documentElement.scrollWidth - innerWidth, raw: /startCall\.|onboardingCall\./.test(document.body.innerText), old: /진단|시작 안내|work review/.test(document.querySelector('main').innerText) };
        });
        ok(`${tag} 칸 6개 · 다 보임 · 남는 것 3줄 · 사례 자리 숨김 · 넘침 0 · 옛 이름 0`, s.labels.length === 6 && s.seen.every(Boolean) && s.side === 3 && !s.cases && s.over <= 0 && !s.raw && !s.old, s);
        const err = () => page.$eval('[data-testid="start-call-error"]', (e) => e.innerText).catch(() => null);
        await page.click('[data-testid="start-call-submit"]'); const e1 = await err();
        ok(`${tag} 빈 칸이면 안내 · 안 보냄`, !!e1 && !sent, e1);
        await page.type('#start-call-name', '[확인용] 이름'); await page.type('#start-call-company', '[확인용] 회사'); await page.type('#start-call-contact', '010-1234-5678');
        await page.evaluate(() => { const f = document.querySelector('[data-testid="start-call-form"]'); f.querySelectorAll('[role="radiogroup"]')[0].querySelectorAll('button')[2].click(); });
        await page.evaluate(() => document.querySelector('[data-testid="start-call-slot-0"] [role="radio"]').click());
        await page.click('[data-testid="start-call-slot-0"] button'); await new Promise((r) => { setTimeout(r, 400); });
        // 달력에서 다음 달 → 15일
        const picked = await page.evaluate(async () => {
          const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
          const next = document.querySelector('polyline[points="9 6 15 12 9 18"]')?.closest('button'); if (next) { next.click(); await wait(250); }
          const grid = next && [...document.querySelectorAll('div')].filter((d) => d.children.length >= 28 && d.children.length <= 49).pop();
          const day = grid && [...grid.children].find((c) => c.textContent.trim() === '15'); if (day) day.click(); await wait(250); return { next: !!next, day: !!day };
        });
        await page.click('[data-testid="start-call-submit"]'); const e2 = await err();
        ok(`${tag} 연락처에 전화번호 → 메일 주소 안내`, /이메일|email/i.test(e2 || '') && !sent, { e2, picked });
        // 가운데로 올려 누른다 — 맨 위에 걸친 칸은 떠 있는 상단 메뉴가 클릭을 먹는다(하니스 쪽 문제)
        await page.$eval('#start-call-contact', (e) => e.scrollIntoView({ block: 'center' }));
        await page.click('#start-call-contact', { clickCount: 3 }); await page.type('#start-call-contact', 'zz-startcall@example.com');
        await page.type('#start-call-focus', '견적 답장');
        await page.click('[data-testid="start-call-submit"]'); await page.waitForSelector('[data-testid="start-call-done"]', { timeout: 8000 });
        const d = await page.evaluate(() => { const r = document.querySelector('[data-testid="start-call-done"]').getBoundingClientRect(); return { t: document.querySelector('[data-testid="start-call-done"]').innerText, vis: r.top >= 0 && r.bottom <= innerHeight }; });
        ok(`${tag} 보냄 — source start_call · 칸 값 · 완료 글이 보이고 «시간 잡았습니다» 라고 안 함`, sent && sent.source === 'start_call' && sent.kind === 'onboarding_call' && sent.details.team_size === '6_20' && sent.details.slots.length === 1 && sent.details.focus === '견적 답장' && d.vis && !/시간 잡았|You're booked/.test(d.t), { sent, d });
        if (process.env.SC_SHOT) await page.screenshot({ path: `${process.env.SC_SHOT}/sc-done-${w}-${lang}.png` });
        // 들어가는 길
        for (const [p, sel] of [['/', '[data-testid="home-call-link"]'], ['/pricing/', '[data-testid="pricing-call-link"]'], ['/contact/', '[data-testid="contact-call-link"]']]) {
          await page.goto(`${BASE}${pre}${p}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector(sel);
          const g = await page.$eval(sel, (a) => ({ href: a.getAttribute('href'), t: a.innerText }));
          ok(`${tag} ${p} → 시작 상담`, g.href === `${pre}/start-call/` && /무료 시작 상담 30분|30-minute kickoff call/.test(g.t), g);
        }
      } catch (e) { ok(`${tag} 오류`, false, `${e.message} @ ${page.url()}`); } finally { await ctx.close().catch(() => {}); }
    }));
  } finally { await browser.close(); }
  return out;
}
module.exports = { name: '무료 시작 상담 30분 신청 화면 — 칸 6·옛 주소·들어가는 길·완료 글', run };
