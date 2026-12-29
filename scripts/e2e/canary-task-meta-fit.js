// canary-task-meta-fit — 업무 상세 «예측·실제·진행» 칸 배치 (2026-12-28 · 스위트 taskmeta)
//
//   12-26: 반 칸에 표지·글자 단추를 다 넣어 «다시 만들기» 가 «실제» 를 덮었다 → 한 줄 전체로 늘려 겹침만 없앴다.
//   12-28 Irene: «한 줄로 들어가고 진행 % 가 괜히 1열이야» — 두 칸이면 예측|실제 가 나란히, 진행도 반 칸, 그리고 안 겹쳐야 한다.
//   둘을 같이 잰다: 칸 배치 + 칸 밖으로 넘친 것 0 + 숫자 칸 폭 + 실제로 그려지고 눌리는가. 값은 Cue 가 채운 업무(표지까지 다 나오는 최악 조건).
//   TM_TASK=<업무 번호>(있는 업무로, 안 지움) · TM_KEEP=1(만든 업무 남김) · TM_SHOTS=<폴더>
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const fs = require('fs');
const LOCALES = '/opt/planq/dev-frontend/public/locales';

// [이름, 폭, 높이]
const VPS = [['PC', 1440, 1000], ['노트북', 1100, 900], ['태블릿', 834, 1112], ['폰', 390, 844], ['작은 폰', 360, 740]];

const measure = () => {
  const vis = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.getClientRects().length);
  const est = vis('task-detail-est'); const act = vis('task-detail-act'); const prog = vis('task-detail-progress');
  if (!est || !act || !prog) return null;
  est.scrollIntoView({ block: 'center' });
  const r = (e) => e.getBoundingClientRect();
  const cols = getComputedStyle(est.parentElement).gridTemplateColumns.split(' ').length;
  const narrow = r(est.children[1]).top >= r(est.children[0]).bottom - 1;   // 좁은 칸은 이름이 값 위(2026-12-29) — 그래도 2열
  const over = [];
  for (const [n, c] of [['예측', est], ['실제', act], ['진행', prog]]) {
    for (const e of [...c.querySelectorAll('input,button,span,label')].filter((x) => x.getClientRects().length)) {
      const k = r(e);
      if (k.right > r(c).right + 0.5 || k.left < r(c).left - 0.5) over.push(`${n}: ${e.tagName} ${Math.round(k.right - r(c).right)}px`);
    }
    // 이름 칸의 글자가 값 칸을 덮나
    for (const e of [...c.firstElementChild.querySelectorAll('*')].filter((x) => x.getClientRects().length)) {
      if (!narrow && r(e).right > r(c.children[1]).left + 0.5) over.push(`${n} 이름이 값을 ${Math.round(r(e).right - r(c.children[1]).left)}px 덮음`);
    }
  }
  const hidden = [est.querySelector('input'), est.querySelector('[data-testid="detail-cue-estimate"]'), act.querySelector('input'), prog.querySelector('input')].filter((e) => {
    if (!e) return true;
    const k = r(e); const at = document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2);
    return !(at && (e === at || e.contains(at)));
  }).length;
  const mark = est.querySelector('[data-testid="cue-estimate-mark"]');
  return {
    cols, narrow, sameRow: Math.abs(r(est).top - r(act).top) < 2, progHalf: r(prog).width <= r(est).width + 1, w: Math.round(r(est).width),
    h: [est, act, prog].map((e) => Math.round(r(e).height)), num: [est, act].map((e) => Math.round(r(e.querySelector('input')).width)),
    over, hidden, mark: mark ? mark.innerText : null,
  };
};
// 진행 칸은 반 칸일 때만 옆 칸과 폭이 같다 — 예측까지 한 줄 전체로 늘어난 경우는 sameRow 가 잡는다
const good = (m) => !!m && !m.over.length && m.hidden === 0 && m.num.every((n) => n >= 56) && !!m.mark && m.h.every((h) => h <= (m.narrow ? 58 : 34)) && m.cols === 2 && m.sameRow && m.progHalf;

/** 공개 범위 단추(2026-12-29) — 서랍 폭이 창을 따라가 1280 에서만 글자가 두 줄로 넘쳤다. 폭마다 **다시 열어** 잰다. */
const measureVis = () => {
  const c = [...document.querySelectorAll('[data-testid="task-visibility-chip"]')].find((e) => e.getClientRects().length);
  if (!c) return null;
  c.scrollIntoView({ block: 'center' });
  const cell = c.closest('[data-testid="task-visibility"]').getBoundingClientRect(); const r = c.getBoundingClientRect();
  const g = document.createRange(); g.selectNodeContents(c); const rects = [...g.getClientRects()].filter((k) => k.width > 1);
  const t = c.querySelector('span'); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { text: c.innerText, w: Math.round(r.width), h: Math.round(r.height), out: Math.round(Math.max(r.right - cell.right, ...rects.map((k) => Math.max(k.bottom - r.bottom, r.top - k.top, k.right - r.right)))),
    cut: t ? t.scrollWidth - t.clientWidth : 0, seen: !!at && (at === c || c.contains(at)) };
};
const goodVis = (m) => !!m && m.h <= 30 && m.out <= 0 && m.cut <= 0 && m.seen;
// [이름, 폭, 높이, 저장된 서랍 폭(없으면 창을 따름)] — 430 은 두 칸 배치에서 값 칸이 가장 좁은 자리
const VIS_VPS = [['PC', 1440, 1000], ['PC 서랍 430', 1440, 1000, 430], ['작은 노트북', 1280, 800], ['태블릿', 834, 1112], ['폰', 390, 844]];

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const { browser, page } = await b.launch();
  try {
    await page.setViewport({ width: 1440, height: 1000 });
    if (!(await devLogin(page, 'owner', '/tasks'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    let auth = null;
    const api = async (method, path, body) => {
      if (!auth) auth = await page.evaluate(async () => { const j = await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json(); return { token: j?.data?.token || j?.data?.accessToken, id: j?.data?.user?.id }; });
      return page.evaluate(async (m, p, d, tk) => {
        const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: d ? JSON.stringify(d) : undefined });
        return { s: r.status, d: (await r.json().catch(() => ({}))).data };
      }, method, path, body, auth.token);
    };
    let id = Number(process.env.TM_TASK) || 0; const mine = !id;
    if (!id) {   // 업무를 만들면 Cue 가 뒤에서 예측을 채운다
      const me = await api('GET', '/api/auth/me');
      const c = await api('POST', '/api/tasks', { business_id: 6, title: '[확인용] 예측·실제·진행 칸 확인', assignee_id: me.d?.id || me.d?.user?.id || auth.id });
      id = c.d?.id;
      if (!id) { push('시험 업무 만들기', false, `미측정 — ${c.s}`); return results; }
    }
    let src = null;
    for (let i = 0; i < 40 && !src; i += 1) { src = (await api('GET', `/api/tasks/${id}/detail`)).d?.latest_estimation_source; if (!src) await b.sleep(1000); }
    push('Cue 가 예측을 채운 업무', src === 'ai', `업무 ${id} · 출처 ${src}`);
    if (mine) { const st = await api('PUT', `/api/tasks/by-business/6/${id}`, { status: 'in_progress' }); push('진행 중으로 바꿈(빨간 점까지 나오는 조건)', st.s < 300, String(st.s)); }
    // 화면 언어는 계정 값을 따른다 — 계정을 바꾸지 않고 문구 파일만 그 언어로 준다. 폭은 다시 열지 않고 줄이기만 한다(요청 한도)
    let want = 'ko';
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const m = r.url().match(/\/locales\/(ko|en)\/([\w-]+)\.json/);
      if (!m || m[1] === want) return r.continue();
      return r.respond({ status: 200, contentType: 'application/json', body: fs.readFileSync(`${LOCALES}/${want}/${m[2]}.json`, 'utf8') });
    });
    for (const lang of ['ko', 'en']) {
      want = lang;
      await page.setViewport({ width: 1440, height: 1000 });
      await b.goto(page, `/tasks?task=${id}`).catch(() => null);   // 요청 한도(429)면 기다렸다 다시 연다
      await page.waitForSelector('[data-testid="task-detail-est"]', { timeout: 25000 }).catch(() => null);
      await b.sleep(900);
      await b.dismissBlockers(page).catch(() => null);
      for (const [nm, w, h] of VPS) {
        await page.setViewport({ width: w, height: h });
        await b.sleep(500);
        await page.evaluate(() => document.querySelector('[data-testid="task-detail-meta-toggle"][aria-expanded="false"]')?.click());
        await b.sleep(400);
        const x = await page.evaluate(measure);
        const langOk = x && (lang === 'ko' ? /[가-힣]/.test(x.mark || '') : /estimate/i.test(x.mark || ''));
        push(`${lang} ${nm} ${w}`, good(x) && langOk, x || `미측정 — ${page.url()}`);
        if (process.env.TM_SHOTS) await page.screenshot({ path: `${process.env.TM_SHOTS}/tm-${lang}-${w}.png` });
        if (nm === 'PC' && lang === 'ko' && x) {   // 대조군 — 두 옛 모양을 되살리면 빨강이어야 한다
          const ctl = async (css) => { const s = await page.addStyleTag({ content: css }); await b.sleep(150); const y = await page.evaluate(measure); await s.evaluate((e) => e.remove()); return !good(y); };
          const c1 = await ctl('[data-testid="task-detail-est"],[data-testid="task-detail-act"],[data-testid="task-detail-progress"]{grid-column:1 / -1 !important}');
          const c2 = await ctl('[data-testid="detail-cue-estimate"]{width:92px !important}');
          push('대조군: 한 줄 전체·글자 단추 넘침을 잡는다', c1 && c2, `한 줄 전체 ${c1} · 넘침 ${c2}`);
        }
      }
    }
    // 단추를 못 찾으면 까닭(거절된 요청·패널 상태)을 같이 남긴다 — «단추 없음» 만으로는 화면 탓인지 요청 한도 탓인지 못 가른다(2026-12-29)
    const refused = [];
    page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/api/')) refused.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    page.on('requestfailed', (r) => { if (r.url().includes('/api/')) refused.push(`${r.failure()?.errorText} ${new URL(r.url()).pathname}`); });
    for (const lang of ['ko', 'en']) {
      want = lang;
      for (const [nm, w, h, dw] of VIS_VPS) {
        refused.length = 0;
        await page.setViewport({ width: w, height: h });
        await page.evaluate((v) => (v ? localStorage.setItem('qtask_drawer_width', String(v)) : localStorage.removeItem('qtask_drawer_width')), dw || 0);
        await b.goto(page, `/tasks?task=${id}`).catch(() => null);   // 요청 한도(429)면 기다렸다 다시 연다
        await page.waitForSelector('[data-testid="task-detail-est"]', { timeout: 25000 }).catch(() => null);
        await b.sleep(900);
        await b.dismissBlockers(page).catch(() => null);
        await page.evaluate(() => document.querySelector('[data-testid="task-detail-meta-toggle"][aria-expanded="false"]')?.click());
        await b.sleep(300);
        if (!(await page.evaluate(measureVis))) { await page.evaluate(() => { const p = document.querySelector('[data-testid="task-detail-chip-security"]'); (p?.querySelector('button') || p)?.click(); }); await b.sleep(400); }
        const v = await page.evaluate(measureVis);
        push(`${lang} ${nm} ${w} 공개 범위 단추`, goodVis(v), v || `미측정 — 단추 없음 · ${JSON.stringify({ ...(await page.evaluate(() => ({ est: !!document.querySelector('[data-testid="task-detail-est"]'), chips: document.querySelectorAll('[data-testid^="task-detail-chip-"]').length, cell: !!document.querySelector('[data-testid="task-visibility"]'), at: window.location.pathname + window.location.search }))), refused: refused.slice(0, 8) })}`);
        if (process.env.TM_SHOTS) await page.screenshot({ path: `${process.env.TM_SHOTS}/vis-${lang}-${w}-${dw || 'auto'}.png` });
        if (v && lang === 'ko' && w === 1280) {   // 대조군 — 옛 모양(줄바꿈 허용 + 좁은 칸)이면 빨강
          const s = await page.addStyleTag({ content: '[data-testid="task-visibility-chip"]{white-space:normal !important;width:70px !important}' }); await b.sleep(150);
          const y = await page.evaluate(measureVis); await s.evaluate((e) => e.remove());
          push('대조군: 두 줄로 꺾인 단추를 잡는다', !goodVis(y), y);
        }
      }
    }
    await page.evaluate(() => localStorage.removeItem('qtask_drawer_width'));
    if (mine && !process.env.TM_KEEP) { const d = await api('DELETE', `/api/tasks/by-business/6/${id}`); push('시험 업무 치움', d.s < 300, `${id} · ${d.s}`); }
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '업무 상세 예측·실제·진행 칸 배치', run };
