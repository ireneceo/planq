// canary-task-two-col — 업무 등록·상세의 속성 칸이 «2열씩, 빈 자리 없이» 서는가 (2026-12-29 · 스위트 tasktwocol)
//
//   Irene: «여기 2열씩 잡아. 제대로 좀 정리되게. 고정들은 불필요한 영역 만들지 말라니까... 업무등록/수정/상세 다»
//   옛 모양: 추진과제 혼자 한 줄 · 태그 2개면 진행 옆이 빔 · 공개/보안은 점선 묶음으로 따로 · 등록 폼은 줄마다 칸 수·폭이 다름 · 폰 상세는 1열.
//   재는 것: 칸 왼쪽 선이 정확히 2개 · 뒤에 메울 반 칸이 더 있는데 반쪽이 빈 줄 0 · 칸 밖으로 넘친 것 0 · 격자 1개.
//   만든 [확인용] 업무는 지운다(TC_KEEP=1 이면 남김). TC_SHOTS=<폴더> 사진.
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const PART = process.env.TC_PART || '';   // ws|plain|form|steady — 나눠 돌릴 때(비우면 전부)
const PROJECT = Number(process.env.TC_PROJECT) || 1873;   // 추진과제가 있는 ws 6 시험 프로젝트

const VPS = [['PC', 1440, 1000], ['PC 서랍 430', 1440, 1000, 430], ['PC 서랍 360', 1440, 1000, 360], ['태블릿', 834, 1112], ['폰', 390, 844], ['작은 폰', 360, 740]];

const FIND = 'input[placeholder="업무 검색..."],input[placeholder="Search tasks..."]';

/** 격자 하나를 잰다 — cells 는 보이는 직계 칸 */
const measureGrid = (sel) => {
  const grids = [...document.querySelectorAll(sel)].filter((g) => g.getClientRects().length);
  if (!grids.length) return null;
  return grids.map((g) => {
    const gr = g.getBoundingClientRect();
    const cells = [...g.children].filter((e) => e.getClientRects().length).map((e) => ({ e, r: e.getBoundingClientRect() }));
    const half = (c) => c.r.width < gr.width * 0.7;
    const name = (c) => c.e.dataset.testid || c.e.dataset.field || c.e.dataset.optKey || c.e.innerText.split('\n')[0];
    const tops = [...new Set(cells.map((c) => Math.round(c.r.top)))].sort((x, y) => x - y);
    const rows = tops.map((t) => cells.filter((c) => Math.round(c.r.top) === t));
    const holes = rows.filter((r, i) => r.length === 1 && half(r[0]) && rows.slice(i + 1).some((q) => q.some(half))).map((r) => name(r[0]));
    const over = [];
    for (const c of cells) for (const x of c.e.querySelectorAll('input,button,label,select')) {
      if (x.closest('[aria-hidden="true"]') || !x.getClientRects().length) continue;
      const k = x.getBoundingClientRect(); if (k.width > 2 && k.right > c.r.right + 1) over.push(`${name(c)} +${Math.round(k.right - c.r.right)}`);
    }
    return { lefts: [...new Set(cells.map((c) => Math.round(c.r.left)))].length, halves: cells.filter(half).length, holes, over, rows: rows.map((r) => r.map(name).join(' | ')) };
  });
};
// holes = 옆이 비었는데 **뒤에 그 자리를 메울 반 칸이 더 있는** 줄 — 하나도 없어야 한다
const good = (m) => !!m && m.length >= 1 && m.every((g) => g.lefts === 2 && !g.over.length && !g.holes.length);

// 여는 순간부터 칸이 안 움직이나 — 격자가 처음 그려진 화면부터 매 프레임 칸 자리를 적는다(격자 기준 좌표).
//   «다 뜬 뒤» 만 재면 추진과제가 늦게 와 칸이 끼어드는 것을 못 본다(2027-01-01 qid mybogokx).
const recorder = () => {
  window.__gridLog = []; window.__wsAsked = 0;
  const of = window.fetch; window.fetch = function (u, ...a) { if (/\/projects\/\d+\/workstreams/.test(String(u?.url || u))) window.__wsAsked++; return of.call(this, u, ...a); };
  const tick = () => {
    document.querySelector('[data-testid="task-detail-meta-toggle"][aria-expanded="false"]')?.click();   // 폰은 접혀 있다 — 뜨자마자 편다
    const g = [...document.querySelectorAll('[data-testid="task-detail-grid"]')].find((e) => e.getClientRects().length);
    if (g) {
      const o = g.getBoundingClientRect();
      const now = [...g.children].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.testid || e.dataset.optKey || e.innerText.split('\n')[0], Math.round(r.left - o.left), Math.round(r.top - o.top), Math.round(r.width), Math.round(r.height)]; });
      const last = window.__gridLog[window.__gridLog.length - 1]?.cells;
      const same = last && last.length === now.length && now.every((c, i) => c[0] === last[i][0] && c.slice(1).every((v, k) => Math.abs(v - last[i][k + 1]) <= 2));
      if (now.length && !same) window.__gridLog.push({ t: Math.round(performance.now()), cells: now });
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const { browser, page } = await b.launch();
  const made = [];
  let api;
  try {
    await page.setViewport({ width: 1440, height: 1000 });
    if (!(await devLogin(page, 'owner', '/tasks'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    const auth = await page.evaluate(async () => { const j = await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json(); return { token: j?.data?.token || j?.data?.accessToken, id: j?.data?.user?.id }; });
    api = (method, path, body) => page.evaluate(async (m, p, d, tk) => {
      const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: d ? JSON.stringify(d) : undefined });
      return { s: r.status, d: (await r.json().catch(() => ({}))).data };
    }, method, path, body, auth.token);
    const me = await api('GET', '/api/auth/me'); const myId = me.d?.id || me.d?.user?.id || auth.id;
    const dict = (await api('GET', '/api/tasks/tags?business_id=6')).d || [];
    for (const [nm, extra] of [['추진과제 있음', { project_id: PROJECT }], ['프로젝트 없음', {}]]) {
      const c = await api('POST', '/api/tasks', { business_id: 6, title: `[확인용] 업무 칸 2열 — ${nm}`, assignee_id: myId, due_date: '2027-01-15', ...extra });
      if (!c.d?.id) { push(`시험 업무(${nm})`, false, `미측정 — ${c.s}`); return results; }
      made.push([nm, c.d.id]);
    }
    const GRID = '[data-testid="task-detail-grid"]';
    const open = async (id, w, h, dw) => {
      await page.setViewport({ width: w, height: h });
      await page.evaluate((v) => (v ? localStorage.setItem('qtask_drawer_width', String(v)) : localStorage.removeItem('qtask_drawer_width')), dw || 0);
      await b.goto(page, `/tasks?task=${id}`).catch(() => null);   // 요청 한도(429)면 기다렸다 다시 연다
      await page.waitForSelector('[data-testid="task-detail-progress"]', { timeout: 25000 }).catch(() => null);
      if (id === made[0][1]) await page.waitForSelector('[data-testid="task-detail-workstream"]', { timeout: 15000 }).catch(() => null);
      await b.sleep(1200); await b.dismissBlockers(page).catch(() => null);
      await page.evaluate(() => document.querySelector('[data-testid="task-detail-meta-toggle"][aria-expanded="false"]')?.click());
      await b.sleep(400);
    };
    const shot = async (n) => { if (process.env.TC_SHOTS) await page.screenshot({ path: `${process.env.TC_SHOTS}/${n}.png` }); };
    if (PART !== 'form' && PART !== 'steady') for (const [nm, id] of made.filter((x, i) => !PART || (PART === 'ws') === (i === 0))) {
      for (const [vn, w, h, dw] of VPS) {
        await open(id, w, h, dw);
        const m0 = await page.evaluate(measureGrid, GRID);
        push(`${nm} ${vn} 기본`, good(m0) && (nm !== '추진과제 있음' || m0[0].rows.includes('task-detail-workstream | task-detail-progress')), m0 || '미측정');
        await shot(`d-${id}-${w}-${dw || 0}-a`);
        // 드문 칸을 하나씩 더하며 매번 잰다(홀수·짝수 모두)
        const keys = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="task-detail-chip-"]')].map((e) => e.dataset.testid));
        const bad = []; let last = null;
        for (const k of keys) {
          const on = await page.evaluate((s) => { const x = document.querySelector(`[data-testid="${s}"] button`); if (x.getAttribute('aria-pressed') === 'true') return false; x.click(); return true; }, k);
          if (!on) continue;
          await b.sleep(250);
          await page.evaluate(() => document.activeElement?.blur?.()); await b.sleep(100);
          last = await page.evaluate(measureGrid, GRID);
          if (!good(last)) bad.push({ k, last });
        }
        push(`${nm} ${vn} 드문 칸 ${keys.length}개 차례로`, keys.length >= 5 && !bad.length && !!last, bad.length ? bad[0] : last || '미측정');
        await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'start' }), GRID); await b.sleep(150);
        await shot(`d-${id}-${w}-${dw || 0}-b`);
        if (vn === 'PC' && nm === '추진과제 있음') {
          const s = await page.addStyleTag({ content: '[data-testid="task-detail-workstream"]{grid-column:1 / -1 !important}[data-testid="task-detail-grid"]{grid-auto-flow:row !important}[data-testid="task-detail-tags"]{grid-column:1 / -1 !important}' });
          await b.sleep(150); const y = await page.evaluate(measureGrid, GRID); await s.evaluate((e) => e.remove());
          push('대조군: 옛 배치(추진과제·태그 한 줄)는 빨강', !!y && !good(y), y);
        }
      }
    }
    await page.evaluate(() => localStorage.removeItem('qtask_drawer_width'));
    // 태그 3개를 붙여도 구멍이 없나
    if (dict.length >= 3 && (!PART || PART === 'ws')) {
      await api('PUT', `/api/tasks/${made[0][1]}/tags`, { tag_ids: dict.slice(0, 3).map((x) => x.id) });
      for (const [vn, w, h] of [VPS[0], VPS[4]]) { await open(made[0][1], w, h); const m = await page.evaluate(measureGrid, GRID); push(`태그 3개 ${vn}`, good(m), m || '미측정'); await shot(`tag-${w}`); }
    }
    // 여는 순간부터 안 움직임 — 주소로 열기 · 목록에서 눌러 열기
    if (!PART || PART === 'steady') {
      const ps = (await api('GET', '/api/projects?business_id=6')).d || [];
      let zero = null;
      for (const p of (Array.isArray(ps) ? ps : []).filter((x) => x.id !== PROJECT).slice(0, 15)) { const w = await api('GET', `/api/projects/${p.id}/workstreams`); if (w.s === 200 && !w.d.length) { zero = p.id; break; } }
      if (zero) { const c = await api('POST', '/api/tasks', { business_id: 6, title: '[확인용] 업무 칸 2열 — 추진과제 0개', assignee_id: myId, due_date: '2027-01-15', project_id: zero }); if (c.d?.id) made.push(['추진과제 0개 프로젝트', c.d.id]); }
      push('추진과제 0개 프로젝트 준비', !!zero && made.length === 3, `프로젝트 ${zero}`);
      const rec = await page.evaluateOnNewDocument(recorder);
      const settled = async () => { await page.waitForFunction(() => window.__gridLog?.length, { timeout: 25000 }).catch(() => null); await b.sleep(3500); return page.evaluate(() => ({ log: window.__gridLog, asked: window.__wsAsked })); };
      const cut = () => page.evaluate(() => { const g = document.querySelector('[data-testid="task-detail-tags"]'); if (!g) return null; const r = g.getBoundingClientRect(); return [...g.querySelectorAll('*')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > r.right + 1).length; });
      const judge = (name, x, tags, ws) => push(name, x?.log?.length === 1 && x.asked === 0 && tags === 0 && x.log[0].cells.some((c) => c[0] === 'task-detail-workstream') === ws, { 모양수: x?.log?.length, 따로물음: x?.asked, 태그넘침: tags, 기록: x?.log });
      for (const [vn, w, h] of [VPS[0], VPS[3], VPS[4]]) for (const [nm, id] of made) {
        await page.setViewport({ width: w, height: h });
        await b.goto(page, `/tasks?task=${id}`).catch(() => null);
        const x = await settled();
        judge(`여는 순간 고정 — ${nm} ${vn} 주소로`, x, await cut(), nm === '추진과제 있음'); await shot(`steady-${id}-${w}`);
        // 목록에서
        await b.goto(page, '/tasks?tab=all').catch(() => null);
        await page.waitForSelector(FIND, { timeout: 30000, visible: true }).catch(() => null);
        await b.sleep(1000); await b.dismissBlockers(page).catch(() => null);
        // 목록이 길어 나눠 그린다 — 검색으로 그 줄을 불러낸다
        for (const i of await page.$$(FIND)) if (await i.boundingBox()) { await i.click(); break; }
        await page.keyboard.type(`[확인용] 업무 칸 2열 — ${nm.replace('0개 프로젝트', '0개')}`);
        await page.waitForSelector(`[data-qtask-row="${id}"]`, { timeout: 20000 }).catch(() => null); await b.sleep(600);
        const hit = await page.evaluate((i) => { window.__gridLog = []; window.__wsAsked = 0; const r = document.querySelector(`[data-qtask-row="${i}"]`); (r?.querySelector('[data-row-title]') || r?.querySelector('[data-col="title"]') || r)?.click(); return !!r; }, id);
        if (!hit) { push(`여는 순간 고정 — ${nm} ${vn} 목록에서`, false, '미측정 — 줄 없음'); continue; }
        const y = await settled();
        judge(`여는 순간 고정 — ${nm} ${vn} 목록에서`, y, await cut(), nm === '추진과제 있음');
      }
      // 대조군 — 상세에 목록이 안 실려 오고 따로 물은 답이 2초 늦으면(옛 모양) 빨강이어야 한다
      const old = await page.evaluateOnNewDocument(() => {
        const f = window.fetch;
        window.fetch = async function (u, ...a) {
          const url = String(u?.url || u); const r = await f.call(this, u, ...a);
          if (/\/projects\/\d+\/workstreams/.test(url)) await new Promise((k) => setTimeout(k, 2000));
          if (!/\/tasks\/\d+\/detail/.test(url)) return r;
          const j = await r.json(); if (j.data) delete j.data.project_workstreams;
          return new Response(JSON.stringify(j), { status: r.status, headers: { 'Content-Type': 'application/json' } });
        };
      });
      await page.setViewport({ width: 1440, height: 1000 });
      await b.goto(page, `/tasks?task=${made[0][1]}`).catch(() => null);
      const z = await settled();
      push('대조군: 추진과제가 늦게 오면 빨강', (z.log || []).length > 1 && z.asked > 0, { 모양수: z.log?.length, 따로물음: z.asked });
      await page.removeScriptToEvaluateOnNewDocument(old.identifier); await page.removeScriptToEvaluateOnNewDocument(rec.identifier);
    }
    // 등록 폼
    if (!PART || PART === 'form') for (const [vn, w, h] of [VPS[0], VPS[3], VPS[4], VPS[5]]) {
      await page.setViewport({ width: w, height: h });
      await b.goto(page, `/tasks`).catch(() => null);   // 요청 한도(429)면 기다렸다 다시 연다
      await page.waitForSelector('[data-testid="task-add-btn"]', { timeout: 25000 }).catch(() => null);
      await b.sleep(1500); await b.dismissBlockers(page).catch(() => null);
      await page.evaluate(() => [...document.querySelectorAll('[data-testid="task-add-btn"]')].find((e) => e.getClientRects().length)?.click());
      await page.waitForSelector('[data-testid="task-create-grid"]', { timeout: 8000 }).catch(() => null);
      await b.sleep(1200);
      const m = await page.evaluate(measureGrid, '[data-testid="task-create-form"] [data-testid="task-create-grid"]');
      const tall = await page.evaluate(() => [...document.querySelectorAll('[data-testid="task-create-grid"] [data-field="dates"] button,[data-testid="task-create-grid"] [data-field="est"] input')].map((e) => Math.round(e.getBoundingClientRect().height)));
      // 드문 칸을 하나씩 꺼내며 매번 잰다 — 다 꺼내면 격자 둘(칸 · 공개·보안)
      const bad = []; let all = null; let n = 0;
      for (const k of ['collaborators', 'reviewers', 'watchers', 'reminder', 'security', 'recur']) {
        const on = await page.evaluate((x) => { const e = document.querySelector(`[data-testid="task-create-form"] [data-testid="task-detail-chip-${x}"] button[aria-pressed="false"]`); e?.click(); return !!e; }, k);
        if (!on) continue;
        n++; await b.sleep(250); await page.evaluate(() => document.activeElement?.blur?.()); await b.sleep(100);
        all = await page.evaluate(measureGrid, '[data-testid="task-create-form"] [data-testid="task-create-grid"]');
        if (!good(all)) bad.push({ k, all });
      }
      push(`등록 폼 ${vn} ${w} 드문 칸 ${n}개 차례로`, n >= 4 && !bad.length && !!all && all.length === 2, bad[0] || all || '미측정');
      push(`등록 폼 ${vn} ${w}`, good(m) && m.length === 1 && tall.length === 2 && tall.every((x) => x === 36), m || '미측정 — 폼 없음'); await shot(`form-${w}`);
      if (vn === 'PC' && m) {
        const s = await page.addStyleTag({ content: '[data-testid="task-create-grid"]{display:flex !important;flex-wrap:wrap}[data-testid="task-create-grid"]>*{flex:1 1 140px}' });
        await b.sleep(150); const y = await page.evaluate(measureGrid, '[data-testid="task-create-grid"]'); await s.evaluate((e) => e.remove());
        push('대조군: 줄바꿈 배치는 빨강', !!y && !good(y), y);
      }
    }
  } finally {
    if (api && !process.env.TC_KEEP) for (const [, id] of made) await api('DELETE', `/api/tasks/by-business/6/${id}`).catch(() => null);
    if (process.env.TC_KEEP) console.log('남긴 업무', JSON.stringify(made));
    await browser.close();
  }
  return results;
}
module.exports = { name: '업무 등록·상세 칸 2열·빈 자리 없음', run };
