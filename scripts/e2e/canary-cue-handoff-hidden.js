// canary-cue-handoff-hidden — «Cue 에게 맡기기» 가 시험 워크스페이스 밖에서 안 보이는가 (2026-12-28 · D113 · 스위트 cuehidden)
//   Irene: «지금 기능이 완전하지 않으면 가려 · 테스트가 필요하면 별도 운용».
//   ① 보통 워크스페이스(ws6) 업무 상세 — 담당자 칸은 있고 맡기기 단추 0 (PC·태블릿·폰)
//   ② 보통 워크스페이스 목록 줄 ⋮ — 메뉴는 열리고 맡기기 0
//   ③ 대조군: 로그인 응답에 cue_agent:true 를 끼우면(시험 워크스페이스와 같은 조건) 같은 메뉴에 나타나고 창이 열린다 · 상세에는 그때도 0
//   글자는 누를 수 있는 것만 센다 — 같은 글자가 든 업무 제목은 입구가 아니다.
//   실제로 맡기지 않는다(AI 호출 0). CH_SHOTS=<폴더>
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const openHandoff = require('../../dev-backend/scripts/cue-staging/open-handoff');
const VPS = [['PC', 1440, 1000, false], ['태블릿', 834, 1112, true], ['폰', 390, 844, true]];

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: `cuehidden:${name}`, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const { browser, page } = await b.launch();
  let api; let id = null;
  try {
    await page.setViewport({ width: 1440, height: 1000 });
    if (!(await devLogin(page, 'owner', '/tasks'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    const auth = await page.evaluate(async () => { const j = await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json(); return { token: j?.data?.token || j?.data?.accessToken, id: j?.data?.user?.id }; });
    api = (method, path, body) => page.evaluate(async (m, p, d, tk) => {
      const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: d ? JSON.stringify(d) : undefined });
      return { s: r.status, d: (await r.json().catch(() => ({}))).data };
    }, method, path, body, auth.token);
    const title = `[확인용] 맡기기 숨김 ${Date.now() % 1e6}`;
    const me = await api('GET', '/api/auth/me');
    const c = await api('POST', '/api/tasks', { business_id: 6, title, assignee_id: me.d?.id || me.d?.user?.id || auth.id });
    id = c.d?.id;
    if (!id) { push('시험 업무 만들기', false, `미측정 — ${c.s}`); return results; }
    const goto = (u) => page.goto(b.BASE + u, { waitUntil: 'domcontentloaded' });
    const detail = async (tag, vps) => {
      for (const [nm, w, h, m] of vps) {
        await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m });
        await goto(`/tasks?task=${id}`);
        await page.waitForSelector('[data-testid="task-detail-est"], [data-testid="task-detail-meta-toggle"]', { timeout: 25000 }).catch(() => null);
        await b.sleep(900); await b.dismissBlockers(page).catch(() => null);
        await page.evaluate(() => document.querySelector('[data-testid="task-detail-meta-toggle"][aria-expanded="false"]')?.click());
        await b.sleep(1200);
        const x = await page.evaluate(() => {
          const est = [...document.querySelectorAll('[data-testid="task-detail-est"]')].find((e) => e.getClientRects().length);
          const cell = est && est.parentElement.firstElementChild;
          return { drawn: !!est, cellH: cell ? Math.round(cell.getBoundingClientRect().height) : null, cell: cell ? cell.innerText.replace(/\s+/g, ' ') : null,
            btn: document.querySelectorAll('[data-testid="detail-cue-handoff"]').length, text: [...document.querySelectorAll('button,[role="menuitem"],a')].filter((e) => e.getClientRects().length && /^\W*(Cue 에게 맡기기|Hand off to Cue)\W*$/.test(e.innerText || '')).length };
        });
        push(`${tag} 상세 ${nm} — 단추 0`, x.drawn && !!x.cell && x.btn === 0 && x.text === 0, x);
        if (process.env.CH_SHOTS) await page.screenshot({ path: `${process.env.CH_SHOTS}/ch-${tag}-${w}.png` });
      }
      await page.setViewport({ width: 1440, height: 1000 });
    };
    await detail('보통', VPS);
    const off = await openHandoff(page, goto, title);
    push('보통 목록 ⋮ — 메뉴는 열리고 맡기기 0', off.menu && !off.item, off);

    await page.evaluateOnNewDocument(() => {
      const real = window.fetch.bind(window);
      window.fetch = async (...a) => {
        const r = await real(...a); const u = String(a[0]?.url || a[0]);
        if (!u.includes('/api/auth/') || !r.ok) return r;
        const j = await r.clone().json().catch(() => null); const usr = j?.data?.user || (j?.data?.email ? j.data : null);
        if (!usr) return r;
        usr.cue_agent = true;
        return new Response(JSON.stringify(j), { status: r.status, headers: { 'Content-Type': 'application/json' } });
      };
    });
    const on = await openHandoff(page, goto, title);
    push('대조군: 시험 워크스페이스 조건이면 같은 메뉴에 나타나고 창이 열린다', on.menu && on.item && !!(await page.$('[data-testid="cue-handoff-dialog"]')), on);
    await detail('시험', VPS.slice(0, 1));
  } catch (e) { push('실행', false, e.message);
  } finally {
    if (id) { const d = await api('DELETE', `/api/tasks/by-business/6/${id}`).catch((e) => ({ s: e.message })); push('시험 업무 치움', d.s === 200, `${id} · ${d.s}`); }
    await browser.close();
  }
  return results;
}
module.exports = { name: 'Cue 에게 맡기기 — 시험 워크스페이스 밖에서 안 보임', run };
if (require.main === module) run().then((r) => { r.forEach((x) => console.log(x.fail ? '✗' : '✓', x.name, x.details.join())); process.exit(r.some((x) => x.fail) ? 1 : 0); });
