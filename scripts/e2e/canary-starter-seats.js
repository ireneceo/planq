// canary-starter-seats — Starter 멤버 추가 화면 (2026-12-28 · D115 · docs/STARTER_TEAM_DESIGN.md · 스위트 starterseats)
//   ① 추가 구매 카드: 6,900원 · AI 몫 · 남은 수 · 다 샀으면 버튼 없음  ② Basic → Starter 확인 창: 3명 23,700원 / 4명이면 막힘
//   ③ Starter → Basic 결제 창: 환불·이월 없음  ④ 멤버 한도 창  ⑤ 요금표  — PC·태블릿·폰 · ko/en · 1회용 워크스페이스 · SS_SHOTS=<폴더> · SS_LANG=ko|en 로 나눠 돌리기
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const { crushedText } = require('./lib/crushed-text');
const b = require('./lib/browser');
const fs = require('fs');
const LOC = '/opt/planq/dev-frontend-build/locales';
const VPS = [['PC', 1440, 1000, false], ['태블릿', 834, 1112, true], ['폰', 390, 844, true]];
const DAY = 864e5;
async function run() {
  const results = []; const push = (n, ok, m) => results.push({ name: `starterseats:${n}`, fail: ok ? 0 : 1, details: [typeof m === 'string' ? m : JSON.stringify(m)] });
  const M = require('/opt/planq/dev-backend/models');
  const { withTempBiz } = require('/opt/planq/dev-backend/scripts/lib/tempBiz');
  await withTempBiz(async (make, { owner }) => {
    const ownerId = owner.id;
    const users = await Promise.all(['member1@test.planq.kr', 'member2@test.planq.kr', 'client@test.planq.kr'].map((email) => M.User.findOne({ where: { email } })));
    const mk = async (plan, people, attrs = {}) => {
      const z = await make({ plan, ...attrs });
      for (const u of users.slice(0, people - 1)) await M.BusinessMember.create({ business_id: z.id, user_id: u.id, role: 'member' });
      await M.Subscription.create({ business_id: z.id, plan_code: plan, cycle: 'monthly', status: 'active', price: plan === 'basic' ? 39000 : 9900, currency: 'KRW', bonus_months: 0, started_at: new Date(Date.now() - 15 * DAY), current_period_start: new Date(Date.now() - 15 * DAY), current_period_end: new Date(Date.now() + 15 * DAY), next_billing_at: new Date(Date.now() + 15 * DAY) });
      return z.id;
    };
    const ids = { s1: await mk('starter', 1), s3: await mk('starter', 3, { addon_members: 2 }), b3: await mk('basic', 3), b4: await mk('basic', 4), p12: await mk('pro', 4, { addon_members: 2 }) };
    for (let i = 0; i < 8; i += 1) await M.BusinessMember.create({ business_id: ids.p12, user_id: null, role: 'member', invite_email: `ss-${ids.p12}-${i}@test.planq.kr`, invite_token: `ss${ids.p12}x${i}`, invited_at: new Date(), invite_expires_at: new Date(Date.now() + 5 * DAY) });
    const { browser, page } = await b.launch();
    let n429 = 0; page.on('response', (r) => { if (r.status() === 429) n429 += 1; });   // 같은 시험 계정을 동시에 쓰면 «로딩에 멈춤» 헛빨강
    const shot = async (n) => { if (process.env.SS_SHOTS) await page.screenshot({ path: `${process.env.SS_SHOTS}/${n}.png` }); };
    const text = (s) => page.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((x) => x.getClientRects().length); return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; }, s);
    const seen = (s) => page.evaluate((q) => { // 실제로 그려지고(가려지지 않고) 화면 안에 있는가
      const e = [...document.querySelectorAll(q)].find((x) => x.getClientRects().length); if (!e) return 'none';
      e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(12, r.height / 2));
      return h && (e.contains(h) || h.contains(e)) && r.left >= -1 && r.right <= innerWidth + 1 ? 'ok' : `가림/넘침 ${Math.round(r.left)}~${Math.round(r.right)}/${innerWidth}`; }, s);
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const cta = async (plan) => { await page.waitForSelector(`[data-plan="${plan}"] button`, { timeout: 40000 }); await page.evaluate((p) => { const c = document.querySelector(`[data-plan="${p}"]`); const x = [...c.querySelectorAll('button')].pop(); x.scrollIntoView({ block: 'center' }); x.click(); }, plan); };
    // 서버가 바쁘면 0.5~2초로는 모자라 «안 됨» 헛빨강이 났다(2027-01-01 부하 12 에서 10건) — 나타날 때까지 기다린다
    const until = (f, ...a) => page.waitForFunction(f, { timeout: 20000, polling: 200 }, ...a).catch(() => null);
    const filled = (id) => until((x) => /39,000/.test(document.querySelector(`[data-testid="${x}"]`)?.innerText || ''), id);   // 요금제 목록이 늦게 오면 짧은 문구가 먼저 보인다
    const open = async (id) => {
      await page.evaluate(async (bid) => { const j = await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json(); await fetch('/api/auth/switch-workspace', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${j.data.token || j.data.accessToken}` }, body: JSON.stringify({ business_id: bid }) }); }, id);
      await b.setDeviceWorkspace(page, ownerId, id);
      await page.goto(`${b.BASE}/business/settings/plan`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="plan-compare-grid"]', { timeout: 25000 }).catch(() => null);
      await b.sleep(1200); await b.dismissBlockers(page).catch(() => null);
    };
    try {
      await page.setViewport({ width: 1440, height: 1000 });
      if (!(await devLogin(page, 'owner', '/tasks'))) { push('로그인', false, `미측정 — ${page.url()}`); return; }
      let want = 'ko';   // 시험 계정의 저장된 언어는 안 바꾼다 — 문구 파일만 바꿔 준다
      await page.setRequestInterception(true);
      page.on('request', (r) => { const x = r.url().match(/\/locales\/(ko|en)\/([\w-]+)\.json/); if (!x || x[1] === want) return r.continue(); return r.respond({ status: 200, contentType: 'application/json', body: fs.readFileSync(`${LOC}/${want}/${x[2]}.json`, 'utf8') }); });
      for (const lng of (process.env.SS_LANG || 'ko,en').split(',')) {
        want = lng; const ko = lng === 'ko';
        for (const [nm, w, h, m] of ko ? VPS : [VPS[0], VPS[2]]) {
          const at = `${lng} ${nm}`; await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m });
          await open(ids.s1);
          await page.waitForSelector('[data-testid="addon-ai-member"]', { timeout: 15000 }).catch(() => null);
          const card = await page.evaluate(() => { const e = document.querySelector('[data-testid="addon-ai-member"]'); return e ? e.parentElement.innerText.replace(/\s+/g, ' ') : null; });
          push(`추가 카드 ${at}`, !!card && (ko ? /1명마다/ : /Each member/).test(card) && /6,900/.test(card) && /150/.test(card) && /60/.test(card) && (await seen('[data-testid="addon-limit-member"]')) === 'ok' && (await wide()) <= 1 && !(await crushedText(page)).length, card || '미측정');
          await shot(`card-${lng}-${w}`);
          const FULL = ko ? /3명까지.*4명부터는 Basic.*5명까지 월 39,000원 · Cue 월 1,500회 · 음성 기록 월 15시간/ : /up to 3 people.*From 4 people.*5 members for .*39,000.*1,500 Cue actions and 15h of transcription/;
          const setQty = async (n) => { await page.evaluate((v) => { const i = document.querySelector('[data-testid="addon-request-member"]').parentElement.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, String(v)); i.dispatchEvent(new Event('input', { bubbles: true })); }, n); await b.sleep(300); return page.evaluate(() => ({ off: document.querySelector('[data-testid="addon-request-member"]').disabled, t: document.querySelector('[data-testid="addon-over-member"]')?.innerText || null, btn: !!document.querySelector('[data-testid="addon-see-basic"]') })); };
          await setQty(3); await filled('addon-over-member'); const q3 = await setQty(3); const vis3 = await seen('[data-testid="addon-over-member"]'); await shot(`over-${lng}-${w}`); const q2 = await setQty(2);
          push(`3명 더 고르면 막음 ${at}`, q3.off && !!q3.t && FULL.test(q3.t.replace(/\s+/g, ' ')) && q3.btn && vis3 === 'ok' && !q2.off && !q2.t, { q3, vis3, q2 });
          await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:limit-reached', { detail: { code: 'members_quota_exceeded', limit: 1, current: 1 } })));
          await page.waitForSelector('[data-testid="limit-addon-hint"]', { timeout: 20000 }).catch(() => null); await b.sleep(600); const hint = await text('[data-testid="limit-addon-hint"]');
          push(`멤버 한도 창 ${at}`, !!hint && /6,900/.test(hint) && /150/.test(hint) && (await seen('[data-testid="limit-addon-hint"]')) === 'ok', hint || '미측정'); await shot(`limit-${lng}-${w}`);
          await open(ids.s3); await filled('addon-over-member');
          const full = await page.evaluate(() => { const e = document.querySelector('[data-testid="addon-over-member"]'); return e ? { t: e.innerText, inputs: e.parentElement.querySelectorAll('input,button').length } : null; });
          push(`2명 다 삼 ${at}`, !!full && FULL.test(full.t) && full.inputs === 1 && (await seen('[data-testid="addon-over-member"]')) === 'ok', full || '미측정'); await shot(`full-${lng}-${w}`);
          await page.evaluate(() => document.querySelector('[data-testid="addon-see-basic"]')?.click()); await b.sleep(1200);
          const went = await page.evaluate(() => { const c = document.querySelector('[data-plan="basic"]'); const r = document.activeElement.getBoundingClientRect(); return { onBasic: c.contains(document.activeElement), inView: r.top >= 0 && r.bottom <= innerHeight, bill: !!document.querySelector('#pay-due') }; });
          push(`Basic 보기 ${at}`, went.onBasic && went.inView && !went.bill, went);
          await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:limit-reached', { detail: { code: 'members_quota_exceeded', limit: 3, current: 3 } }))); await filled('limit-addon-hint'); await b.sleep(600);
          const dlg = await page.evaluate(() => { const h = document.querySelector('[data-testid="limit-addon-hint"]'); const d = h?.closest('[role="dialog"]'); return d ? { hint: h.innerText, all: d.innerText.replace(/\s+/g, ' ') } : null; });
          push(`한도 창 다 참 ${at}`, !!dlg && FULL.test(dlg.hint) && (ko ? /Basic 요금제 보기/ : /See the Basic plan/).test(dlg.all) && !/1명씩|one at a time/.test(dlg.all), dlg || '미측정'); await shot(`limitfull-${lng}-${w}`); await open(ids.s3);
          await cta('basic'); await page.waitForSelector('[data-testid="plan-change-note"]', { timeout: 10000 }).catch(() => null); await b.sleep(500);
          const upN = await text('[data-testid="plan-change-note"]');
          push(`올리기 안내 ${at}`, !!upN && (ko ? /환불되거나/ : /not refunded/).test(upN) && (await seen('[data-testid="plan-change-note"]')) === 'ok', upN || '미측정'); await shot(`up-${lng}-${w}`);
          await open(ids.s3); await page.waitForSelector('[data-testid="plan-change-cancel"]', { timeout: 10000 }).catch(() => null); const cs = await seen('[data-testid="plan-change-cancel"]');
          await shot(`cancel-${lng}-${w}`); await page.evaluate(() => document.querySelector('[data-testid="plan-change-cancel"]')?.click()); await until((x) => [...document.querySelectorAll('button')].some((e) => e.textContent.trim() === x && e.getClientRects().length), ko ? '청구서 취소하기' : 'Cancel the bill');
          await page.evaluate((x) => [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === x && e.getClientRects().length)?.click(), ko ? '청구서 취소하기' : 'Cancel the bill'); await until(() => !document.querySelector('#pay-due'));
          const left = await page.evaluate(() => !!document.querySelector('#pay-due')); push(`바꾸지 않기 ${at}`, cs === 'ok' && !left, `단추 ${cs} · 청구 남음 ${left} · 429 ${n429}`);
          for (const [k, re, dis] of [['b3', /23,700/, false], ['b4', ko ? /1명 줄인/ : /remove 1/, true], ['p12', /4,900.*73,300/, false]]) {
            await open(ids[k]); await cta(k === 'p12' ? 'basic' : 'starter'); await page.waitForSelector('[data-testid="plan-change-note"]', { timeout: 10000 }).catch(() => null); await b.sleep(500);
            const n = await text('[data-testid="plan-change-note"]'); const d = await page.evaluate(() => document.querySelector('[data-testid="plan-downgrade-confirm"]')?.disabled);
            push(`내리기 ${k} ${at}`, !!n && re.test(n) && d === dis && (await seen('[data-testid="plan-change-note"]')) === 'ok' && (await seen('[data-testid="plan-downgrade-confirm"]')) === 'ok', `${n} · 확인 막힘 ${d}`); await shot(`down-${k}-${lng}-${w}`);
          }
          await open(ids.s1);   // 앞 확인 창이 비교표를 덮는다 — 새로 연다
          for (const [c, re] of [['starter', ko ? /월 6,900원 2명까지/ : /6,900원?\/mo up to 2/], ['basic', /4,900/], ['pro', /3,900/]]) {   // 비교표 «멤버 추가 1명당» (D116)
            const s = `[data-testid="plan-extra-member-${c}"]`; const v = await text(s); const o = await seen(s); const h2 = await page.evaluate((q) => { const e = [...document.querySelectorAll(q)].find((x) => x.getClientRects().length); return e ? Math.round(e.querySelector('span > span').getBoundingClientRect().height) : 0; }, s);   // 금액 글자 자체의 높이 — 폰은 옆 칸(Starter 상한)이 두 줄이면 줄 전체가 늘어난다
            push(`비교표 ${c} ${at}`, !!v && re.test(v) && o === 'ok' && h2 > 0 && h2 < 30, `${v} · ${o} · 높이 ${h2}(한 줄 < 30)`);
          }
          await shot(`compare-${lng}-${w}`);
          await page.goto(`${b.BASE}${ko ? '' : '/en'}/pricing`, { waitUntil: 'domcontentloaded' }); await b.sleep(2500);
          const pr = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
          push(`요금표 ${at}`, (ko ? /멤버 1명 · 2명까지 추가 \(1명당 월 ₩6,900\).*월 300회.*6명째부터 1명당 월 ₩4,900.*11명째부터 1명당 월 ₩3,900/ : /add up to 2 more at \$7\/mo each.*300 actions.*\$5\/mo each from the 6th.*\$4\/mo each from the 11th/).test(pr) && (await wide()) <= 1 && !(await crushedText(page)).length, `가로 넘침 ${await wide()} · 눌림 ${JSON.stringify(await crushedText(page))}`);
          await shot(`pricing-${lng}-${w}`);
        }
      }
    } catch (e) { push('실행', false, e.message); } finally {
      await page.evaluate(async () => { const j = await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json(); await fetch('/api/auth/switch-workspace', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${j.data.token || j.data.accessToken}` }, body: JSON.stringify({ business_id: 6 }) }); }).catch(() => null);
      await b.setDeviceWorkspace(page, ownerId, 6).catch(() => null); await browser.close();
    }
  });
  return results;
}
module.exports = { name: 'Starter 멤버 추가 — 카드·확인 창·한도 창·요금표', run };
