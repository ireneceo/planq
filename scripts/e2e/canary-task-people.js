// canary-task-people — 업무 상세 사람·태그 칸이 한눈에 읽히는가 (2026-12-28 · D114 · 스위트 taskpeople)
//   Irene: «컨펌자 아래에 대기중 이거 뭐야? 멀리 아래에 있어서» · «2줄 되는 거 이상해» · «태그 … 가려둬도 되는 거 맞아?»
//   ① 확인 요청 전 — 컨펌자 칸에 이름만(상태 글자 0)  ② 요청 뒤 — 상태가 그 사람 이름표 **안에** 있고 잘리지 않는다
//   ③ 태그 칸이 처음부터 보인다 · 칩에는 태그 없음  ④ PC 칩은 한 줄  · CP_SHOTS=<폴더>
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const VPS = [['PC', 1440, 1000, false], ['태블릿', 834, 1112, true], ['폰', 390, 844, true]];
const measure = () => {
  const vis = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length);
  const rev = vis('[data-testid="task-detail-reviewers"]')[0]; const tag = vis('[data-testid="task-detail-tags"]')[0];
  const chips = vis('[data-testid^="task-detail-chip-"]');
  if (!rev || !chips.length) return null;
  const label = [...rev.querySelectorAll('div')].filter((e) => !e.children.length && /이디자/.test(e.textContent)).pop();
  return { rev: rev.innerText.replace(/\s+/g, ' '), chip: label ? label.textContent : null, cut: label ? label.scrollWidth - label.clientWidth : null,
    tag: !!tag && tag.getBoundingClientRect().height > 20, tagChip: !!document.querySelector('[data-testid="task-detail-chip-tags"]'),
    rows: new Set(chips.map((e) => Math.round(e.getBoundingClientRect().top))).size, names: chips.map((e) => e.innerText.trim()).join('|') };
};
async function run() {
  const results = []; const push = (n, ok, m) => results.push({ name: `taskpeople:${n}`, fail: ok ? 0 : 1, details: [typeof m === 'string' ? m : JSON.stringify(m)] });
  const { browser, page } = await b.launch(); let api; let id = null;
  try {
    await page.setViewport({ width: 1440, height: 1000 });
    if (!(await devLogin(page, 'owner', '/tasks'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    const auth = await page.evaluate(async () => { const j = await (await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })).json(); return { token: j?.data?.token || j?.data?.accessToken }; });
    api = (method, path, body) => page.evaluate(async (m, p, d, tk) => {
      const r = await fetch(p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tk}` }, body: d ? JSON.stringify(d) : undefined });
      const j = await r.json().catch(() => ({})); return { s: r.status, d: j.data, m: j.message };
    }, method, path, body, auth.token);
    id = (await api('POST', '/api/tasks', { business_id: 6, title: `[확인용] 사람 칸 ${Date.now() % 1e6}`, assignee_id: 15 })).d?.id;
    const rv = await api('POST', `/api/tasks/${id}/reviewers`, { user_id: 16 });
    if (!id || rv.s >= 300) { push('시험 업무', false, `미측정 — ${id} ${rv.s} ${rv.m}`); return results; }
    for (const [stage, list] of [['요청 전', VPS.slice(0, 1)], ['요청 뒤', VPS]]) {
      if (stage === '요청 뒤') {
        await api('PUT', `/api/tasks/by-business/6/${id}`, { status: 'in_progress' });
        const s = await api('POST', `/api/tasks/${id}/submit-review`, {});
        push('확인 요청 보냄', s.s < 300, `${s.s} ${s.m || ''}`);
      }
      for (const [nm, w, h, m] of list) {
        await page.setViewport({ width: w, height: h, isMobile: m, hasTouch: m });
        await page.goto(`${b.BASE}/tasks?task=${id}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="task-detail-field-chips"], [data-testid="task-detail-meta-toggle"]', { timeout: 25000 }).catch(() => null);
        await b.sleep(900); await b.dismissBlockers(page).catch(() => null);
        await page.evaluate(() => document.querySelector('[data-testid="task-detail-meta-toggle"][aria-expanded="false"]')?.click());
        await b.sleep(1000);
        const x = await page.evaluate(measure);
        const state = x && (stage === '요청 전' ? !/대기중|확인 전|열어봄/.test(x.rev) : / · (확인 전|아직 안 열어봄|열어봄 )/.test(x.chip || '') && x.cut <= 0);
        push(`${stage} ${nm}`, !!state && x.tag && !x.tagChip && /추가 담당자/.test(x.names) && (nm !== 'PC' || x.rows === 1), x || '미측정');
        if (process.env.CP_SHOTS) await page.screenshot({ path: `${process.env.CP_SHOTS}/cp-${stage === '요청 전' ? 'a' : 'b'}-${w}.png` });
      }
    }
  } catch (e) { push('실행', false, e.message);
  } finally { if (id) { const d = await api('DELETE', `/api/tasks/by-business/6/${id}`).catch((e) => ({ s: e.message })); push('시험 업무 치움', d.s === 200, `${id} · ${d.s}`); } await browser.close(); }
  return results;
}
module.exports = { name: '업무 상세 컨펌자 상태·태그·추가 담당자', run };
