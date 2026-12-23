// canary-dashboard-upgrade — 대시보드 업그레이드 · 통계 PDF 버튼 화면 실측 (2026-12-15)
//
//   Irene: «대시보드 … 통계에서 의미있는 것 · 역할별 · 할일목록 잘 표시 · 좌우 빈공간 별로 없게» · «통계들 메뉴에 … pdf 도 다운로드»
//   잰다(폭 3개 1440·820·390, 역할 owner·member1):
//     ① 가로 스크롤 0 ② 숫자 띠 4칸이 보이고 손가락이 닿는다(elementFromPoint) · 띠 칸 높이 집합 하나
//     ③ 1440 에서 2칸(확인 필요 카드와 일정 카드가 같은 줄) · 820·390 은 1칸
//     ④ «확인 필요» 띠 숫자 == /api/dashboard/todo total (배지 계약)
//     ⑤ owner 는 «이번 달 회사 현황» 카드 있음 · member 는 카드 0 + dashboard-kpis 호출 0회
//     ⑥ /stats/overview 머리 «PDF 보고서» 가 보이고 닿는다 · 누르면 PDF 응답(200 application/pdf)
//     ⑦ 그래프(2026-12-22 docs/DASHBOARD_ROLE_CHARTS_DESIGN.md): 주간 완료 막대 8칸·이번 주 띠(남음+지연 = 머리 숫자) ·
//        수금 막대는 owner 만 · 회사 보기 사람별 업무량 → 누르면 그 사람 업무 · 관리자 수익 추이
//   양성 대조군: 2칸 그리드를 1칸으로 강제하면 ③ 판정이 뒤집히는가.
require('./lib/mem-slot');
const { launch, login, sleep, BASE } = require('./lib/browser');

const SHOTS = process.env.DASH_SHOTS || require('os').tmpdir();
const WIDTHS = [[1440, 900], [820, 1180], [390, 844]];
const ROLES = [
  { key: 'owner', email: 'owner@test.planq.kr' },
  { key: 'member', email: 'member1@test.planq.kr' },
];

async function measure(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const reach = (el) => {
      if (!el) return 'missing';
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return 'zero';
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return hit && (hit === el || el.contains(hit)) ? 'ok' : `covered:${hit ? hit.tagName : 'null'}`;
    };
    const band = q('[data-testid="dashboard-kpi-band"]');
    const cells = band ? [...band.children] : [];
    const todo = q('[data-testid="dashboard-todo"]');
    // 오른쪽 칸 맨 위 카드 — 대표는 회사 현황, 멤버는 일정
    const ev = q('[data-testid="dashboard-company"]') || q('[data-testid="dashboard-events"]');
    const tr = todo && todo.getBoundingClientRect(); const er = ev && ev.getBoundingClientRect();
    const scroller = document.scrollingElement;
    const overflowX = [...document.querySelectorAll('main, [data-page-scroll], body')].some((n) => n.scrollWidth > n.clientWidth + 1);
    return {
      overflowX: overflowX || scroller.scrollWidth > scroller.clientWidth + 1,
      bandCells: cells.length,
      bandReach: cells.map(reach),
      bandHeights: [...new Set(cells.map((c) => Math.round(c.getBoundingClientRect().height)))],
      inboxNum: (q('[data-testid="dashboard-inbox-card"]')?.querySelector('div:nth-child(2)')?.textContent || '').trim(),
      twoCol: !!(tr && er && Math.abs(tr.top - er.top) < 4 && er.left > tr.right),
      company: !!q('[data-testid="dashboard-company"]'),
      todoW: tr ? Math.round(tr.width) : 0,
      myweek: reach(q('[data-testid="dashboard-myweek"]')),
    };
  });
}

// 그래프 자리 — 막대가 정말 그려졌고(높이>0) 화면에서 닿는가. 전부 0 이면 안내 문구가 있어야 한다.
async function chartOf(page, sel) {
  return page.evaluate((q) => {
    const box = document.querySelector(q);
    if (!box) return { here: false };
    box.scrollIntoView({ block: 'center' });
    const bars = [...box.querySelectorAll('.recharts-bar-rectangle path')].map((b) => b.getBoundingClientRect()).filter((b) => b.height > 0 && b.width > 0);
    const b = bars[bars.length - 1];
    const hit = b && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    const ticks = [...box.querySelectorAll('svg text')].filter((x) => /^\d\d\/\d\d$|^이번 주$|월$/.test(x.textContent)).map((x) => x.getBoundingClientRect());
    let overlap = 0; for (let i = 1; i < ticks.length; i++) if (ticks[i].left < ticks[i - 1].right - 0.5) overlap++;
    return { here: true, bars: bars.length, ticks: ticks.length, overlap, reach: !!(hit && box.contains(hit)), text: box.innerText.slice(0, 80) };
  }, sel);
}
const chartGood = (c, ticks) => c.here && (c.bars > 0 ? c.reach && c.ticks === ticks && c.overlap === 0 : /없습니다|No /.test(c.text));

async function run() {
  const rows = [];
  const ok = (name, cond, msg) => { rows.push({ name, hasCanary: true, ok: !!cond, fail: cond ? 0 : 1, detail: String(msg) }); console.log(`${cond ? '✓' : '✗'} ${name} — ${msg}`); };
  for (const role of ROLES) {
    for (const [w, h] of WIDTHS) {
      const { browser, page } = await launch();
      try {
        await page.setViewport({ width: w, height: h });
        const kpiCalls = [];
        page.on('request', (r) => { if (r.url().includes('/dashboard-kpis')) kpiCalls.push(r.url()); });
        await login(page, { email: role.email, password: 'Test1234!' });
        await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' });
        await page.waitForSelector('[data-testid="dashboard-kpi-band"]', { timeout: 20000 });
        await sleep(1500);
        // 확인 필요 숫자가 다 읽힐 때까지(로딩 중 «—») 최대 15초
        await page.waitForFunction(() => { const t = (document.querySelector('[data-testid="dashboard-inbox-card"] div:nth-child(2)')?.textContent || '').trim(); return t && t !== '—'; }, { timeout: 15000 }).catch(() => null);
        const m = await measure(page);
        const total = await page.evaluate(async (email) => {
          try {
            const l = await (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ email, password: 'Test1234!' }) })).json();
            // 다른 시험(밤 검사)이 이 계정의 워크스페이스를 옮겨 둘 수 있다 — 화면이 연 곳과 같은 곳을 센다
            const ws = String(l.data.user.active_business_id || l.data.user.business_id);
            const r = await fetch('/api/dashboard/todo?business_id=' + ws, { headers: { Authorization: 'Bearer ' + l.data.token, 'X-Workspace-Id': ws } });
            return (await r.json()).data?.total;
          } catch { return null; }
        }, role.email);
        const tag = `${role.key} ${w}`;
        ok(`${tag} 가로 스크롤`, !m.overflowX, m.overflowX ? '있음' : '0');
        ok(`${tag} 띠 4칸 닿음`, m.bandCells === 4 && m.bandReach.every((x) => x === 'ok'), JSON.stringify(m.bandReach));
        ok(`${tag} 띠 칸 높이 집합`, m.bandHeights.length === 1, JSON.stringify(m.bandHeights));
        ok(`${tag} 2칸 배치`, w >= 1200 ? m.twoCol : !m.twoCol, `twoCol=${m.twoCol} todoW=${m.todoW}`);
        ok(`${tag} 이번 주 내 업무 카드`, m.myweek === 'ok', m.myweek);
        if (total != null) ok(`${tag} 확인 필요 숫자 == todo total`, String(total) === m.inboxNum, `${m.inboxNum} vs ${total}`);
        else console.log(`· ${tag} todo total 직접 조회 생략(토큰 없음) — 띠 숫자 ${m.inboxNum}`);
        if (role.key === 'owner') ok(`${tag} 회사 현황 카드`, m.company, String(m.company));
        else ok(`${tag} 회사 현황 없음 + 호출 0`, !m.company && kpiCalls.length === 0, `card=${m.company} calls=${kpiCalls.length}`);

        await page.waitForSelector('[data-testid="dashboard-weekly-done"] .recharts-bar-rectangle', { timeout: 10000 }).catch(() => null);
        const wk = await chartOf(page, '[data-testid="dashboard-weekly-done"]');
        ok(`${tag} 주간 완료 그래프`, chartGood(wk, 8), JSON.stringify(wk));
        const rev = await chartOf(page, '[data-testid="chart-revenue-trend"]');
        if (role.key === 'owner') ok(`${tag} 수금 그래프`, chartGood(rev, 6), JSON.stringify(rev));
        else ok(`${tag} 수금 그래프 없음`, !rev.here, String(rev.here));
        const band = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="dashboard-myweek-band"]');
          const head = Number(document.querySelector('[data-testid="dashboard-myweek"] h2 span')?.textContent || 0);
          if (!el) return { here: false, head };
          const n = (k) => Number(el.querySelector(`[data-band="${k}"]`).dataset.n);
          return { here: true, head, done: n('done'), open: n('remaining') + n('late'), h: Math.round(el.firstElementChild.getBoundingClientRect().height) };
        });
        ok(`${tag} 이번 주 띠 남음+지연 == 머리 숫자`, band.here ? band.open === band.head && band.h === 8 : band.head === 0, JSON.stringify(band));

        if (role.key === 'owner') {
          await page.screenshot({ path: `${SHOTS}/dash-charts-${w}.png` });
          await page.evaluate(() => { document.querySelector('[data-testid="dashboard-scope"] [role="tab"]').click(); });
          await page.waitForSelector('[data-testid="org-workload-row"]', { timeout: 15000 });
          await sleep(1200);
          const cw = await chartOf(page, '[data-testid="org-weekly-done"]');
          ok(`${tag} 회사 보기 주간 완료`, chartGood(cw, 8), JSON.stringify(cw));
          const wl = await page.evaluate(() => {
            const rows = [...document.querySelectorAll('[data-testid="org-workload-row"]')];
            const dept = [...document.querySelectorAll('[data-testid="org-dept-row"]')].map((r) => Math.round(r.getBoundingClientRect().height));
            return { dept, rows: rows.length, over: document.scrollingElement.scrollWidth > innerWidth + 1, cut: rows.filter((r) => r.scrollWidth > r.clientWidth + 1).length };
          });
          ok(`${tag} 사람별 업무량`, wl.rows > 0 && wl.dept.every((x) => x < 60) && !wl.over && wl.cut === 0, JSON.stringify(wl));
          await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('[data-testid="dashboard-scope"]').scrollIntoView({ block: 'start' }); });
          await page.screenshot({ path: `${SHOTS}/dash-company-${w}.png` });
          if (w === 1440) {
            await page.evaluate(() => document.querySelector('[data-testid="org-workload-row"]').click());
            await page.waitForFunction(() => location.pathname.endsWith('/tasks/workspace') && /assignee=\d+/.test(location.search), { timeout: 10000 }).catch(() => null);
            ok(`${tag} 줄 → 그 사람 업무`, /\/tasks\/workspace\?.*assignee=\d+/.test(page.url()), page.url());
            await sleep(3000); await page.screenshot({ path: `${SHOTS}/dash-drill.png` });
          }
          await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' });
          await page.waitForSelector('[data-testid="dashboard-kpi-band"]', { timeout: 20000 });
          await sleep(1500);
        }

        if (w === 1440 && role.key === 'owner') {
          // 양성 대조군 — 2칸 그리드를 1칸으로 강제하면 판정이 뒤집혀야 한다
          await page.evaluate(() => {
            const todo = document.querySelector('[data-testid="dashboard-todo"]');
            const grid = todo.parentElement.parentElement; grid.style.gridTemplateColumns = 'minmax(0,1fr)';
          });
          const m2 = await measure(page);
          ok('대조군: 1칸 강제 시 2칸 판정 뒤집힘', m2.twoCol === false, `twoCol=${m2.twoCol}`);
        }

        // ⑥ 통계 PDF 버튼 (owner 만 — 멤버도 insights read 지만 한 번이면 된다)
        if (role.key === 'owner') {
          await page.goto(BASE + '/stats/overview?range=30d', { waitUntil: 'networkidle2' });
          await page.waitForSelector('[data-testid="stats-pdf-report"]', { timeout: 20000 });
          const reach = await page.evaluate(() => {
            const el = document.querySelector('[data-testid="stats-pdf-report"]');
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { ok: !!hit && (hit === el || el.contains(hit)), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), vw: innerWidth };
          });
          ok(`${tag} PDF 버튼 닿음`, reach.ok && reach.right <= reach.vw, JSON.stringify(reach));
          const respP = page.waitForResponse((r) => r.url().includes('/overview/pdf'), { timeout: 30000 });
          await page.click('[data-testid="stats-pdf-report"]');
          const resp = await respP;
          ok(`${tag} PDF 응답`, resp.status() === 200 && (resp.headers()['content-type'] || '').includes('application/pdf'), `${resp.status()} ${resp.headers()['content-type']}`);
          await sleep(500);
          const errText = await page.evaluate(() => document.querySelector('[data-testid="stats-pdf-report"]')?.parentElement?.querySelector('[role="alert"]')?.textContent || '');
          ok(`${tag} 실패 문구 없음`, !errText, errText || 'none');
          await page.screenshot({ path: `${SHOTS}/stats-${w}.png` });
        }
        await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle2' });
        await page.waitForSelector('[data-testid="dashboard-kpi-band"]');
        await sleep(1200);
        await page.screenshot({ path: `${SHOTS}/dash-${role.key}-${w}.png`, fullPage: false });
      } catch (e) {
        ok(`${role.key} ${w} 실행`, false, `오류 — ${e.message}`);
      } finally {
        await browser.close();
      }
    }
  }
  for (const [w, h] of WIDTHS) {
    const { browser, page } = await launch();
    try {
      await page.setViewport({ width: w, height: h });
      await login(page, { email: 'admin@test.planq.kr', password: 'Test1234!' });
      await page.goto(BASE + '/admin/dashboard', { waitUntil: 'networkidle2' });
      await page.waitForSelector('[data-testid="admin-revenue-trend"]', { timeout: 20000 });
      const m = await page.evaluate(() => {
        const p = document.querySelector('[data-testid="admin-revenue-trend"]');
        p.scrollIntoView({ block: 'center' });
        const labels = [...p.querySelectorAll('div')].filter((d) => !d.children.length && /원$|₩/.test(d.textContent)).map((d) => { const g = document.createRange(); g.selectNodeContents(d); return g.getBoundingClientRect(); });
        let overlap = 0; for (let i = 1; i < labels.length; i++) if (labels[i].left < labels[i - 1].right - 0.5) overlap++;
        return { labels: labels.length, overlap, over: document.scrollingElement.scrollWidth > innerWidth + 1 };
      });
      ok(`admin ${w} 수익 추이`, (m.labels === 6 && m.overlap === 0 && !m.over), JSON.stringify(m));
      await page.screenshot({ path: `${SHOTS}/dash-admin-${w}.png` });
    } catch (e) { ok(`admin ${w} 실행`, false, e.message); } finally { await browser.close(); }
  }
  return rows;
}

module.exports = { name: '대시보드 업그레이드 · 통계 PDF 버튼 (3폭 × owner/member)', run };

if (require.main === module) {
  run().then((rows) => {
    const fails = rows.filter((r) => !r.ok).length;
    console.log(fails ? `\n✗ ${fails}건 실패` : '\n✓ 전부 통과');
    process.exit(fails ? 1 : 0);
  }).catch((e) => { console.error(e); process.exit(2); });
}
