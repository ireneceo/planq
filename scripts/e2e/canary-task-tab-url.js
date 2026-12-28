#!/usr/bin/env node
// canary-task-tab-url.js — Q task 주소 ↔ 탭 (2026-12-28, 방 213e72e6)  run.js `--suite tasktaburl`
//   /tasks?tab=workspace-weekly 가 조용히 «이번 주» 로 열리던 것. 판정 정본 dev-frontend/src/pages/QTask/useTaskTab.ts
//   재는 것: 실제로 칠해진 탭(밑줄 색)과 주소 — 역할 3 × 폭 2, 새로고침·뒤로 가기·떠 있는 화면에서 주소만 바뀔 때.
//   읽기만 한다(시험 데이터 안 만듦). TT_ONLY=desktop|phone 한 폭만 · TT_ROLE=owner|member|client 한 역할만(나눠 돌리기) · TT_SHOTS=<폴더> 사진.
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');

const ONLY = process.env.TT_ONLY || '';
const SHOTS = process.env.TT_SHOTS || '';
const VPS = [{ k: 'desktop', w: 1440, h: 900 }, { k: 'phone', w: 390, h: 844, mobile: true }].filter((v) => !ONLY || v.k === ONLY);
const TABS = {
  today: '오늘 나의 업무', week: '이번 주 나의 업무', all: '나의 전체업무', requested: '요청하기',
  'workspace-tasks': '전체 업무', 'workspace-weekly': '전체 주간보고', 'workspace-monthly': '전체 월간보고',
};
const results = [];
const P = (name, ok, msg) => { results.push({ name, fail: ok ? 0 : 1, details: [msg], hasCanary: true }); };

/** 화면에 그려진 탭 중 밑줄이 칠해진 것 + 주소 */
const read = (page) => page.evaluate((names) => {
  const on = [...document.querySelectorAll('button')].filter((e) => {
    if (!e.getClientRects().length) return false;
    const s = getComputedStyle(e);
    return s.borderBottomColor === 'rgb(20, 184, 166)' && s.borderBottomWidth === '2px' && s.borderTopWidth === '0px';
  }).map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter((t) => names.includes(t.replace(/ \d+\+?$/, '')));
  return { on, url: location.pathname + location.search, tabMode: !!document.querySelector('[data-pane-tab]') };
}, Object.values(TABS));
async function settle(page, want) {
  let r = null;
  for (let i = 0; i < 30; i++) {
    r = await read(page);
    if (r.on.length === 1 && r.on[0].startsWith(TABS[want])) break;
    await b.sleep(500);
  }
  await b.sleep(700);   // 뒤늦게 튕기는 것까지 본다
  return read(page);
}
/** 새로고침 없이 주소만 바꾼다(링크·뒤로 가기와 같은 길) */
const spa = (page, path) => page.evaluate((p) => {
  history.pushState(null, '', p); window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
}, path);
const check = (tag, r, tab, url) => {
  const okUrl = typeof url === 'string' ? r.url === url : url.test(r.url);
  P(tag, r.on.length === 1 && r.on[0].startsWith(TABS[tab]) && okUrl, `탭 ${JSON.stringify(r.on)} · ${r.url}`);
};

async function run() {
  for (const v of VPS) {
    for (const role of ['owner', 'member', 'client'].filter((r) => !process.env.TT_ROLE || r === process.env.TT_ROLE)) {
      const mgr = role === 'owner';
      TABS['workspace-tasks'] = role === 'client' ? '프로젝트 업무' : '전체 업무';   // 고객에게는 자기 프로젝트의 업무라 이름이 다르다(D131)
      const home = role === 'client' ? 'requested' : 'week';
      const { browser, page } = await b.launch({ mobile: !!v.mobile });
      const T = (s) => `[${v.k}·${role}] ${s}`;
      try {
        await page.setViewport({ width: v.w, height: v.h, isMobile: !!v.mobile, hasTouch: !!v.mobile });
        if (!await devLogin(page, role, '/tasks')) { P(T('들어가기 (판정 불가)'), false, page.url()); continue; }
        const cases = [
          ['/tasks', home, '/tasks'],
          ['/tasks?tab=today', 'today', '/tasks?tab=today'],
          ['/tasks/workspace?tab=workspace-weekly', mgr ? 'workspace-weekly' : 'workspace-tasks', `/tasks/workspace?tab=${mgr ? 'workspace-weekly' : 'workspace-tasks'}`],
          ['/tasks?tab=workspace-tasks', 'workspace-tasks', '/tasks/workspace?tab=workspace-tasks'],
          ['/tasks?tab=workspace-monthly&view=list', mgr ? 'workspace-monthly' : 'workspace-tasks', `/tasks/workspace?tab=${mgr ? 'workspace-monthly' : 'workspace-tasks'}&view=list`],
          ['/tasks?tab=workspace-weekly', mgr ? 'workspace-weekly' : 'workspace-tasks', `/tasks/workspace?tab=${mgr ? 'workspace-weekly' : 'workspace-tasks'}`],
        ];
        // 업무보고는 직원 것 — 맨 앞에서 연다(아래 «새로고침» 은 cases 의 마지막 화면을 다시 연다)
        const lead = role === 'client' ? [['/tasks?tab=weekly-review', 'requested', '/tasks?tab=weekly-review']] : [];
        for (const [from, tab, url] of [...lead, ...cases]) {
          await b.goto(page, from); await b.dismissBlockers(page).catch(() => null);
          check(T(from), await settle(page, tab), tab, url);
        }
        const [, wTab, wUrl] = cases[5];
        const btn = await page.evaluate(() => [...document.querySelectorAll('[data-testid="report-cue-summary"]')].filter((e) => e.getClientRects().length).length);
        P(T('주간보고 «Cue 요약» 은 대표만'), mgr ? btn > 0 : btn === 0, `버튼 ${btn}`);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${v.k}-${role}.png` });
        await page.reload({ waitUntil: 'domcontentloaded' });
        check(T('바로잡힌 뒤 새로고침'), await settle(page, wTab), wTab, wUrl);

        // 떠 있는 화면에서 주소만 바뀔 때 → 바로잡고, 뒤로 가면 앞 화면(틀린 주소에 갇히지 않는다)
        await b.goto(page, '/tasks?tab=all'); await settle(page, 'all');
        await spa(page, '/tasks?tab=workspace-weekly');
        const r1 = await settle(page, wTab);
        check(T(`떠 있는 채 주소만 바뀜${r1.tabMode ? '(앱 탭)' : ''}`), r1, wTab, wUrl);
        await page.evaluate(() => history.back());
        check(T('뒤로 가기 → 앞 탭'), await settle(page, 'all'), 'all', '/tasks?tab=all');
        await page.evaluate(() => history.forward());
        check(T('앞으로 가기 → 다시 그 탭'), await settle(page, wTab), wTab, wUrl);

        // 업무 열기 주소는 그대로
        await b.goto(page, '/tasks?task=99999901');
        check(T('/tasks?task=번호'), await settle(page, home), home, /^\/tasks(\?task=99999901)?$/);
      } catch (e) { P(T('하니스 (판정 불가)'), false, e.message.slice(0, 200)); } finally { await browser.close().catch(() => {}); }
    }
  }
  return { name: 'tasktaburl', results };
}
module.exports = { run: async () => (await run()).results, name: 'tasktaburl' };
if (require.main === module) {
  run().then(({ results: rs }) => {
    let fail = 0;
    for (const x of rs) { console.log(`${x.fail ? '❌' : '✅'} ${x.name} — ${x.details[0]}`); fail += x.fail; }
    console.log(`\n검사 ${rs.length}개 · 실패 ${fail}`);
    process.exit(fail ? 1 : 0);
  }).catch((e) => { console.error('FATAL', e.stack || e.message); process.exit(2); });
}
