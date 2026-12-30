// canary-startcall — 무료 시작 상담 30분 신청 화면 /start-call (docs/START_CALL_DESIGN.md)
//   칸 6개·옛 주소 이동(utm 유지)·들어가는 길·빈 칸/전화번호 안내·숨긴 사례 자리. 폰·태블릿·PC, 한국어·영어.
//   두 갈래를 다 본다 — 시간이 열려 있을 때(실제 시각 고르기 · «시간 잡았습니다» 세 가지 · 방금 찬 시간)와 희망 시간으로 받을 때(«시간 잡았습니다» 라고 안 함).
//   보내기는 가로채 본문만 본다 — 실제 접수(메일·알림)는 하지 않는다.
const { launch, BASE } = require('./lib/browser');
const J = (status, o) => ({ status, contentType: 'application/json', body: JSON.stringify(o) });
// 내일부터 이틀 · 한국 10:00·13:00 (고를 수 있는 시각 — 화면은 서버가 준 것만 그린다)
const kstAt = (add, h) => { const d = new Date(Date.now() + 9 * 3600000 + add * 86400000).toISOString().slice(0, 10); return new Date(`${d}T${String(h).padStart(2, '0')}:00:00+09:00`).toISOString(); };
const SLOTS = [kstAt(2, 10), kstAt(2, 13), kstAt(3, 10)];

/** 시간이 열려 있을 때 — 고르기 → 방금 찬 시간 → 다시 고르기 → 완료 글 세 가지 */
async function slotFlow(browser, ok, [w, h, lang]) {
  const tag = `${w}px ${lang} 시간 고르기`; const pre = lang === 'en' ? '/en' : ''; const ko = lang === 'ko';
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  const LINK = 'https://meet.google.com/zzz-test-zzz'; const sent = [];
  const cases = [{ meet: true, mail: true }, { meet: false, mail: true }, { meet: true, mail: false, meeting_url: LINK }];
  let step = 'taken'; let k = 0;
  try {
    await page.emulateTimezone(w === 820 ? 'America/New_York' : 'Asia/Seoul');
    await page.setViewport({ width: w, height: h, isMobile: w < 900, hasTouch: w < 900 });
    await page.evaluateOnNewDocument((l) => { Object.defineProperty(navigator, 'language', { get: () => l }); Object.defineProperty(navigator, 'languages', { get: () => [l] }); }, ko ? 'ko-KR' : 'en-US');
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (/start-call\/slots/.test(r.url())) return r.respond(J(200, { success: true, data: { mode: 'slots', slots: SLOTS, duration: 30, timezone: 'Asia/Seoul' } }));
      if (/\/api\/inquiries$/.test(r.url()) && r.method() === 'POST') {
        const b = JSON.parse(r.postData()); sent.push(b);
        if (step === 'taken') { step = 'ok'; return r.respond(J(409, { success: false, message: 'slot_taken', data: { mode: 'slots', slots: SLOTS.slice(1) } })); }
        return r.respond(J(201, { success: true, data: { id: 0, mode: 'slot', start_at: b.details.start_at, ...cases[k] } }));
      }
      if (/landing-visits/.test(r.url())) return r.abort();
      return r.continue();
    });
    const click = (sel) => page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); e.click(); });
    const fill = async () => {
      await page.goto(`${BASE}${pre}/start-call/`, { waitUntil: 'networkidle2' }); await page.waitForSelector('[data-testid="start-call-time"]');
      await page.type('#start-call-name', '[확인용] 이름'); await page.type('#start-call-company', '[확인용] 회사'); await page.type('#start-call-contact', 'zz-startcall@example.com');
      await page.evaluate(() => document.querySelector('[data-testid="start-call-form"]').querySelectorAll('[role="radiogroup"]')[0].querySelectorAll('button')[2].click());
      await click('[data-testid="start-call-time"]');
    };
    const doneText = async () => { await page.waitForSelector('[data-testid="start-call-done"]', { timeout: 9000 }); return page.$eval('[data-testid="start-call-done"]', (e) => e.innerText); };
    await fill();
    const s = await page.evaluate(() => {
      const f = document.querySelector('[data-testid="start-call-form"]'); const box = (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.height >= 36 && (x === e || e.contains(x)); };
      return { btn: f.querySelector('[data-testid="start-call-submit"]').innerText, days: f.querySelectorAll('[data-testid="start-call-day"]').length, times: [...f.querySelectorAll('[data-testid="start-call-time"]')].map((e) => e.innerText), seen: [...f.querySelectorAll('[data-testid="start-call-time"],[data-testid="start-call-day"]')].every(box),
        want: !!f.querySelector('[data-testid="start-call-slot-0"]'), over: document.documentElement.scrollWidth - innerWidth, trap: (() => { const i = document.querySelector('input[name="pq_note2"]'); const r = i && i.closest('[aria-hidden="true"]').getBoundingClientRect(); return !!i && i.tabIndex === -1 && r.width <= 1; })(), raw: /onboardingCall\.|startCall\./.test(document.body.innerText) };
    });
    const t0 = ko ? /오전 10:00/ : /10:00 AM/; const t1 = ko ? /오후 1:00/ : /1:00 PM/;
    ok(`${tag} — 버튼·날짜 2·시각 2·희망 시간 칸 없음·숨긴 칸·넘침 0`, s.btn === (ko ? '상담 시간 잡기' : 'Book a time') && s.days === 2 && s.times.length === 2 && t0.test(s.times[0]) && t1.test(s.times[1]) && s.seen && !s.want && s.over <= 0 && s.trap && !s.raw && (w === 820) === /현지|Your time/.test(s.times[0]), s);
    if (process.env.SC_SHOT) { await page.$eval('[data-testid="start-call-time"]', (e) => e.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env.SC_SHOT}/sc-slot-${w}-${lang}.png` }); }
    await click('[data-testid="start-call-submit"]'); await page.waitForSelector('[data-testid="start-call-error"]', { timeout: 9000 });
    const e1 = await page.$eval('[data-testid="start-call-error"]', (e) => e.innerText); const left = await page.$$eval('[data-testid="start-call-time"]', (x) => x.map((e) => `${e.dataset.start}|${e.getAttribute('aria-checked')}`));
    ok(`${tag} — 방금 찬 시간: 안내 · 그 시각이 빠지고 선택 풀림`, (ko ? /방금 다른 분이 먼저 잡은/ : /just taken/).test(e1) && left.length === 1 && left[0] === `${SLOTS[1]}|false`, { e1, left });
    ok(`${tag} — 보낸 값: 시각 · 희망 시간 빈 목록 · 3초 넘김 · 숨긴 칸 빈 값`, sent[0].details.start_at === SLOTS[0] && sent[0].details.slots.length === 0 && sent[0].form_ms >= 3000 && sent[0].pq_note2 === '', sent[0]);
    await click('[data-testid="start-call-time"]'); await click('[data-testid="start-call-submit"]');
    const d0 = await doneText();
    ok(`${tag} — 완료: 시간·링크를 메일로`, (ko ? /시간 잡았습니다/ : /You're booked/).test(d0) && t1.test(d0) && (ko ? /만나요\. 회의 링크를 메일로 보냈습니다\. 준비하실 건 없습니다\. 최근에 놓친 부탁 하나만 떠올려 주세요\./ : /We've emailed your meeting link\./).test(d0), d0);
    if (process.env.SC_SHOT) await page.screenshot({ path: `${process.env.SC_SHOT}/sc-booked-${w}-${lang}.png` });
    k = 1; await fill(); await click('[data-testid="start-call-submit"]'); const d1 = await doneText();
    ok(`${tag} — 완료: 링크를 못 만들면 «하루 안에 따로»`, (ko ? /하루 안에 메일로 따로 보내 드립니다/ : /within a day/).test(d1) && !/보냈습니다|We've emailed/.test(d1), d1);
    k = 2; await fill(); await click('[data-testid="start-call-submit"]'); const d2 = await doneText();
    ok(`${tag} — 완료: 메일이 못 나가면 링크를 화면에`, d2.includes(LINK) && !/보냈습니다|We've emailed/.test(d2), d2);
  } catch (e) { ok(`${tag} 오류`, false, `${e.message} @ ${page.url()}`); } finally { await ctx.close().catch(() => {}); }
}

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
          if (/start-call\/slots/.test(r.url())) return r.respond(J(200, { success: true, data: { mode: 'request', slots: [], duration: 30, timezone: 'Asia/Seoul' } }));
          if (/\/api\/inquiries$/.test(r.url()) && r.method() === 'POST') { sent = JSON.parse(r.postData()); return r.respond({ status: 201, contentType: 'application/json', body: '{"success":true,"data":{"id":0,"mode":"request"}}' }); }
          if (/landing-visits/.test(r.url())) return r.abort();
          return r.continue();
        });
        for (const old of ['onboarding', 'diagnosis-call']) {
          await page.goto(`${BASE}${pre}/contact/?type=${old}&utm_source=threads`, { waitUntil: 'networkidle2' });
          const u = page.url(); ok(`${tag} 옛 주소 ${old} → /start-call · utm 유지`, u.includes(`${pre}/start-call/`) && u.includes('utm_source=threads') && !u.includes('type='), u);
        }
        await page.waitForSelector('[data-testid="start-call-slot-0"]');
        const s = await page.evaluate(() => {
          const f = document.querySelector('[data-testid="start-call-form"]');
          const box = (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return r.width > 40 && r.height >= 36 && (x === e || e.contains(x)); };
          return { h1: document.querySelector('h1').innerText, labels: [...f.querySelectorAll('label')].map((x) => x.innerText), seen: [...f.querySelectorAll('input[id]:not([name="pq_note2"]),[data-testid="start-call-submit"]')].map(box), side: document.querySelectorAll('aside li').length,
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
        ok(`${tag} 보냄 — source start_call · 칸 값 · 완료 글이 보이고 «시간 잡았습니다» 라고 안 함`, sent && sent.source === 'start_call' && sent.kind === 'onboarding_call' && sent.details.team_size === '6_20' && sent.details.slots.length === 1 && !sent.details.start_at && sent.form_ms >= 3000 && sent.details.focus === '견적 답장' && d.vis && !/시간 잡았|You're booked/.test(d.t), { sent, d });
        if (process.env.SC_SHOT) await page.screenshot({ path: `${process.env.SC_SHOT}/sc-done-${w}-${lang}.png` });
        // 들어가는 길
        for (const [p, sel] of [['/', '[data-testid="home-call-link"]'], ['/pricing/', '[data-testid="pricing-call-link"]'], ['/contact/', '[data-testid="contact-call-link"]']]) {
          await page.goto(`${BASE}${pre}${p}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector(sel);
          const g = await page.$eval(sel, (a) => ({ href: a.getAttribute('href'), t: a.innerText }));
          ok(`${tag} ${p} → 시작 상담`, g.href === `${pre}/start-call/` && /무료 시작 상담 30분|30-minute kickoff call/.test(g.t), g);
        }
      } catch (e) { ok(`${tag} 오류`, false, `${e.message} @ ${page.url()}`); } finally { await ctx.close().catch(() => {}); }
    }));
    await Promise.all([[375, 812, 'ko'], [820, 1180, 'ko'], [1440, 900, 'ko'], [375, 812, 'en']].map((v) => slotFlow(browser, ok, v)));
  } finally { await browser.close(); }
  return out;
}
module.exports = { name: '무료 시작 상담 30분 신청 화면 — 칸 6·옛 주소·들어가는 길·완료 글', run };
