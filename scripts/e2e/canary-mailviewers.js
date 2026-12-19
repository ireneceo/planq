// canary-mailviewers — 공용 메일함 «볼 수 있는 사람» 화면 (2026-12-19 · docs/MAIL_VIEWER_LIST_DESIGN.md §7 A4)
//
//   재는 것 (owner ws6 · 공용 메일함 help-check 647):
//     ① 폰 390 · 태블릿 820 · 데스크탑 1440 — 설정 › 메일 계정 카드에 «볼 수 있는 사람» 칸이 «보인다»(elementFromPoint · 스크롤해서)
//     ② (1440) 명단 [대표, member1, member2] 에서 member2 칩 × → 확인창이 뜨고 문구의 담당 건수 = 서버 미리보기 cleared.assigned
//        → 확인 → 서버 명단 = [대표, member1]
//     ③ 그동안 열어 둔 member2 의 Q mail 창(다른 브라우저 문맥)에서 그 메일함 주소가 새로고침 없이 사라진다(≤ 8초)
//     ④ ko 문구가 원천(locales)과 같다
//   대조군: MV_CONTROL=1 — 칸을 display:none 으로 가린다. ①이 빨강으로 뒤집혀야 믿는다.
//   끝나면 647 을 처음 상태(모든 멤버 · 책임자 member2)로 되돌린다.
require('./lib/mem-slot'); // 메모리 자리표(planq-chrome) — 맨 위
const fs = require('fs');
const path = require('path');
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTROL = process.env.MV_CONTROL === '1';
const OWNER = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const MEMBER2 = { email: 'member2@test.planq.kr', password: 'Test1234!' };
const WS = 6; const ACC = 647;
const SIZES = [[390, 844, true], [820, 1180, true], [1440, 900, false]];

async function login(u) {
  const r = await fetch(`${b.BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(u) });
  const j = await r.json(); return { tok: j.data.token || j.data.access_token, id: Number((j.data.user || {}).id) };
}
async function api(tok, method, url, body) {
  const r = await fetch(b.BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, 'X-Workspace-Id': String(WS) }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
}
function vis() {
  window.__pqVis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
    const h = document.elementFromPoint(Math.min(innerWidth - 1, r.left + Math.min(r.width / 2, 60)), Math.min(innerHeight - 1, r.top + Math.min(r.height / 2, 12))); return !!h && el.contains(h); };
}
async function openAs(browser, user, w, h, touch) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: touch });
  await b.login(page, user);
  return { ctx, page };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const ko = JSON.parse(fs.readFileSync(path.join(__dirname, '../../dev-frontend/public/locales/ko/qmail.json'), 'utf8')).viewers;
  const owner = await login(OWNER); const m2 = await login(MEMBER2);
  const accRows = await api(owner.tok, 'GET', `/api/businesses/${WS}/email-accounts`);
  const acc0 = ((accRows && accRows.data) || []).find((a) => a.id === ACC);
  if (!acc0) throw new Error('647 없음');
  let browser = null;
  try {
    // 준비: 명단 [대표, member1, member2] — member2 를 빼는 장면을 만든다
    await api(owner.tok, 'PUT', `/api/businesses/${WS}/email-accounts/${ACC}/viewers`, { mode: 'list', user_ids: [owner.id, 16, m2.id] });
    browser = await require('/opt/planq/dev-backend/node_modules/puppeteer').launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'], protocolTimeout: 300000 });
    for (const [w, h, touch] of SIZES) {
      const { ctx, page } = await openAs(browser, OWNER, w, h, touch);
      await b.goto(page, '/business/settings/mail-accounts');
      await sleep(2000);
      try { await b.dismissBlockers(page); } catch { /* 없음 */ }
      if (CONTROL) await page.addStyleTag({ content: `[data-testid="mail-viewers-${ACC}"]{display:none!important}` });
      await page.evaluate(vis);
      const seen = await page.evaluate((id) => { const el = document.querySelector(`[data-testid="mail-viewers-${id}"]`); if (!el) return { found: false };
        el.scrollIntoView({ block: 'center' }); return null; }, ACC);
      await sleep(500);
      const st = seen || await page.evaluate((id) => { const el = document.querySelector(`[data-testid="mail-viewers-${id}"]`); const pick = document.querySelector(`[data-testid="mail-viewers-pick-${id}"]`);
        const r = el.getBoundingClientRect(); return { found: true, vis: window.__pqVis(el), pickVis: window.__pqVis(pick), right: Math.round(r.right), w: innerWidth, text: el.innerText.slice(0, 400) }; }, ACC);
      push(`① ${w} «볼 수 있는 사람» 칸이 보인다(고르기 칸 포함 · 화면 밖으로 안 넘침)`, st.found && st.vis && st.pickVis && st.right <= st.w, JSON.stringify(st));
      if (w === 1440 && !CONTROL) {
        push('④ ko 문구 = 원천', st.text.includes(ko.title) && st.text.includes(ko.modeList), st.text);
        // member2 의 Q mail 창을 먼저 열어 둔다
        const other = await openAs(browser, MEMBER2, 1440, 900, false);
        // 그 창이 스스로 다시 읽은 메일함 목록(/mail-accounts 응답)을 잰다 — 목록은 닫힌 고르기 칸 안이라 글자로는 안 보인다.
        //   새로고침(문서 다시 받기)이 없었는지도 같이 센다.
        let lastHas = null; let docLoads = 0;
        other.page.on('response', async (res) => {
          try {
            if (res.request().resourceType() === 'document') docLoads += 1;
            if (/\/mail-accounts(\?|$)/.test(res.url()) && res.request().method() === 'GET') {
              const j = await res.json(); const list = (j && j.data && (j.data.accounts || j.data)) || [];
              lastHas = list.some((a) => a.id === ACC);
            }
          } catch { /* 본문 없음 */ }
        });
        await b.goto(other.page, '/mail');
        await sleep(2500);
        const before = lastHas; const docsBefore = docLoads;
        // 서버가 셀 숫자
        const pv = await api(owner.tok, 'POST', `/api/businesses/${WS}/email-accounts/${ACC}/viewers/preview`, { mode: 'list', user_ids: [owner.id, 16] });
        const expect = pv && pv.data ? pv.data.cleared.assigned : null;
        // member2 칩 × (react-select 의 «Remove …» 단추 — 마지막 칩이 member2)
        const clicked = await page.evaluate((id) => { const box = document.querySelector(`[data-testid="mail-viewers-pick-${id}"]`);
          const xs = [...box.querySelectorAll('[role="button"],[aria-label^="Remove"]')]; const x = xs[xs.length - 1]; if (!x) return false;
          x.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); x.click(); return true; }, ACC);
        let dlg = null;
        for (let i = 0; i < 20 && !dlg; i++) { await sleep(300); dlg = await page.evaluate(() => { const d = document.querySelector('[aria-modal="true"]'); return d ? d.innerText : null; }); }
        const num = dlg ? (dlg.match(/(\d+)건/) || [])[1] : null;
        push('② 빼기 확인창 — 담당 건수 = 서버 미리보기 수', clicked && !!dlg && String(expect) === String(num), JSON.stringify({ clicked, expect, num, dlg: dlg && dlg.slice(0, 120) }));
        await page.evaluate(() => { const d = document.querySelector('[aria-modal="true"]'); const btns = [...d.querySelectorAll('button')]; btns[btns.length - 1].click(); });
        await sleep(1500);
        const now = await api(owner.tok, 'GET', `/api/businesses/${WS}/email-accounts/${ACC}/viewers`);
        const ids = ((now && now.data && now.data.viewers) || []).map((v) => v.user_id).sort();
        push('② 확인 → 서버 명단 = [대표, member1]', now && now.data.mode === 'list' && JSON.stringify(ids) === JSON.stringify([owner.id, 16].sort()), JSON.stringify(ids));
        let gone = false;
        for (let i = 0; i < 16 && !gone; i++) { await sleep(500); gone = lastHas === false; }
        push('③ member2 Q mail 창 — 새로고침 없이 그 메일함이 목록에서 빠짐(≤8초)', before === true && gone && docLoads === docsBefore, JSON.stringify({ before, gone, reloads: docLoads - docsBefore }));
        await other.ctx.close();
      }
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await api(owner.tok, 'PUT', `/api/businesses/${WS}/email-accounts/${ACC}/viewers`, { mode: 'all' }).catch(() => null);
    await api(owner.tok, 'PUT', `/api/businesses/${WS}/email-accounts/${ACC}`, { responsible_user_id: acc0.responsible_user_id ?? null }).catch(() => null);
  }
  return results;
}

module.exports = { name: '공용 메일함 «볼 수 있는 사람» (3폭 · 확인창 수 · 실시간)', run };
