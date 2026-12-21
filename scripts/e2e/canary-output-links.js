#!/usr/bin/env node
// canary-output-links — 업무 상세 «산출물» 링크 넣기·고치기·지우기·열기 (docs/TASK_DELIVERABLES_DESIGN.md §12.6 L15~L18)
//
//   Irene 2026-12-21: «업무상세에 산출물에 링크값을 넣을 수도 있게 해줘.»
// 재는 것 (폰 390 · 태블릿 834 · 데스크탑 1440):
//   L16 owner: 링크 줄이 보임(elementFromPoint) · «링크 추가» → 스킴 없이 입력 → Enter → 저장(https:// 붙음) · /link PUT 1회·목록 PUT 0회
//       · 틀린 값 → 빨간 안내 · 지우기 → null · 가로 넘침 0
//   L17 읽기: 링크 칩 a[target=_blank][rel~=noopener][rel~=noreferrer] · «만들 산출물» 줄도 링크 · 고객은 입력칸·«링크 추가»·«목록 관리» 0 · /output-kinds 사전 호출 0
//   L15 DB 에 javascript: 값을 직접 넣어도 a[href^=javascript:] 0개. 대조군 OL_CONTROL=1 — 화면 판정 함수 대신 원값을 href 로 쓰는 식을 페이지에서 흉내 → 1개로 뒤집혀야 한다.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
require('./lib/mem-slot');
const crypto = require('crypto');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = 'http://127.0.0.1:3003';
const WS = 6;
const CONTROL = process.env.OL_CONTROL === '1';
const KEEP = process.argv.includes('--keep');
const MARK = `olcanary${Date.now().toString(36)}`;
const VIEWPORTS_ALL = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 834', vp: { width: 834, height: 1112, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const VIEWPORTS = process.env.OL_VP ? VIEWPORTS_ALL.filter((v) => v.key.includes(process.env.OL_VP)) : VIEWPORTS_ALL;
const b64u = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const results = [];
// 고정 대기 대신 조건이 될 때까지(최대 ms) — 저장 왕복이 느린 순간에 흔들리지 않게
async function until(fn, ms = 6000) { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await fn(); if (v) return v; await b.sleep(250); } return v; }
const ok = (name, cond, extra = '') => { results.push({ name, fail: cond ? 0 : 1, details: [extra ? String(extra).slice(0, 300) : ''] }); console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };

async function api(tok, m, p, body) {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, 'X-Workspace-Id': String(WS) }, body: body ? JSON.stringify(body) : undefined });
  return [r.status, await r.json().catch(() => null)];
}
async function apiLogin(as) {
  const r = await fetch(`${API}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode(as) }) });
  const j = await r.json(); return j.data.access_token || j.data.token;
}
async function openAs(as, taskId, vp) {
  const { browser, page } = await b.launch();
  await page.setViewport(vp);
  const reqs = [];
  page.on('request', (r) => { if (/\/api\/tasks\//.test(r.url())) reqs.push(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '')}`); });
  await page.goto(`${BASE}/dev-login#code=${devCode(as, `/tasks?task=${taskId}`)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 30 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  if (!/task=/.test(page.url())) await page.goto(`${BASE}/tasks?task=${taskId}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="task-output-kinds"]', { timeout: 25000 }).catch(() => null);
  await b.sleep(1500);
  return { browser, page, reqs };
}
// 요소가 정말 보이나 — 화면 안 · 조상에 안 잘림 · elementFromPoint
const VISIBLE = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return { found: false };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  let clipped = false;
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (/(hidden|auto|scroll|clip)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
      const ar = a.getBoundingClientRect();
      if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1 || r.left < ar.left - 1 || r.right > ar.right + 1) { clipped = true; break; }
    }
  }
  const h = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
  const panel = el.closest('[data-pq-drawer-panel]') || document.documentElement;
  return { found: true, visible: r.width > 0 && r.height > 0 && !clipped && !!h && (el.contains(h) || h.contains(el)), clipped, w: Math.round(r.width), overflowX: panel.scrollWidth - panel.clientWidth };
};

async function run() {
  const ownerTok = await apiLogin('owner');
  const clientTok = await apiLogin('client');
  // 고객이 볼 수 있는 업무 — 고객 프로젝트 안
  const [[pc]] = await sequelize.query(
    `SELECT pc.project_id FROM project_clients pc JOIN projects p ON p.id = pc.project_id JOIN users u ON u.id = pc.contact_user_id
      WHERE p.business_id = ? AND u.email = 'client@test.planq.kr' LIMIT 1`, { replacements: [WS] });
  const prop = (await api(ownerTok, 'POST', '/api/tasks/output-kinds', { business_id: WS, preset_key: 'proposal' }))[1].data;
  const design = (await api(ownerTok, 'POST', '/api/tasks/output-kinds', { business_id: WS, preset_key: 'design_draft' }))[1].data;
  const [, tj] = await api(ownerTok, 'POST', '/api/tasks', { business_id: WS, project_id: pc ? pc.project_id : null, title: `[확인용] 산출물 링크 화면 ${MARK}`, output_kind_ids: [prop.id, design.id] });
  const taskId = tj.data.id;
  const GOOD = `https://docs.google.com/document/d/${MARK}/edit`;
  await api(ownerTok, 'PUT', `/api/tasks/${taskId}/output-kinds/${prop.id}/link`, { url: GOOD });
  const linkOf = async (kid) => { const [, d] = await api(ownerTok, 'GET', `/api/tasks/${taskId}/detail`); return (d.data.output_kinds.find((k) => k.id === kid) || {}).url; };
  try {
    for (const { key, vp } of VIEWPORTS) {
      // ── owner 편집 ──
      const { browser, page, reqs } = await openAs('owner', taskId, vp);
      try {
        const rowSel = `[data-testid="task-output-kind-link-${prop.id}"]`;
        const v = await page.evaluate(VISIBLE, rowSel);
        ok(`${key} · L16 링크 줄이 보임(잘림·가림 없음)`, v.found && v.visible, JSON.stringify(v));
        const a = await page.evaluate((s) => { const x = document.querySelector(`${s} a`); return x ? { href: x.getAttribute('href'), target: x.target, rel: x.rel } : null; }, rowSel);
        ok(`${key} · L17 링크 열기 = 새 탭·noopener noreferrer`, a && a.href === GOOD && a.target === '_blank' && /noopener/.test(a.rel) && /noreferrer/.test(a.rel), JSON.stringify(a));
        // 링크 추가 → 스킴 없이 입력 → Enter
        reqs.length = 0;
        await page.click(`[data-testid="task-output-kind-link-add-${design.id}"]`);
        await page.waitForSelector(`[data-testid="task-output-kind-link-input-${design.id}"]`, { timeout: 5000 });
        const iv = await page.evaluate(VISIBLE, `[data-testid="task-output-kind-link-input-${design.id}"]`);
        ok(`${key} · L16 입력칸이 보임 · 가로 넘침 0`, iv.visible && iv.overflowX <= 0, JSON.stringify(iv));
        await page.type(`[data-testid="task-output-kind-link-input-${design.id}"]`, `drive.google.com/${MARK}`);
        await page.keyboard.press('Enter');
        const saved = (await until(async () => { const u = await linkOf(design.id); return u ? u : null; })) || null;
        await b.sleep(300);
        const linkPuts = reqs.filter((r) => /^PUT .*\/output-kinds\/\d+\/link/.test(r)).length;
        const listPuts = reqs.filter((r) => /^PUT .*\/output-kinds$/.test(r.split('?')[0])).length;
        ok(`${key} · L16 Enter 저장(https:// 붙음) · /link PUT 1 · 목록 PUT 0`, saved === `https://drive.google.com/${MARK}` && linkPuts === 1 && listPuts === 0, `${saved} link=${linkPuts} list=${listPuts}`);
        const shown = await page.evaluate((id) => !!document.querySelector(`[data-testid="task-output-kind-link-${id}"] a[href*="drive.google.com"]`), design.id);
        ok(`${key} · L16 저장 뒤 링크로 보임`, shown);
        // 틀린 값 → 안내
        await page.click(`[data-testid="task-output-kind-link-${design.id}"] button[aria-label]`);   // 고치기(첫 아이콘 단추)
        await page.waitForSelector(`[data-testid="task-output-kind-link-input-${design.id}"]`, { timeout: 5000 });
        await page.click(`[data-testid="task-output-kind-link-input-${design.id}"]`, { clickCount: 3 });
        await page.keyboard.press('Backspace');
        await page.type(`[data-testid="task-output-kind-link-input-${design.id}"]`, 'javascript:alert(1)');
        await page.keyboard.press('Enter');
        const errShown = await until(() => page.evaluate((id) => { const r = document.querySelector(`[data-testid="task-output-kind-link-${id}"] [role="alert"]`); return r ? r.innerText : null; }, design.id));
        const afterBad = await linkOf(design.id);
        const inputVal = await page.evaluate((id) => { const i = document.querySelector(`[data-testid="task-output-kind-link-input-${id}"]`); return i ? i.value : null; }, design.id);
        ok(`${key} · L16 틀린 값 → 빨간 안내 · 값 그대로`, !!errShown && afterBad === `https://drive.google.com/${MARK}`, `${errShown} · 저장값 ${afterBad} · 칸 ${inputVal}`);
        await page.keyboard.press('Escape');
        await b.sleep(400);
        const afterEsc = await page.evaluate((id) => ({ drawer: !!document.querySelector('[data-testid="task-output-kinds"]'), input: !!document.querySelector(`[data-testid="task-output-kind-link-input-${id}"]`) }), design.id);
        ok(`${key} · L16 Esc = 입력만 취소(상세는 그대로)`, afterEsc.drawer && !afterEsc.input, JSON.stringify(afterEsc));
        // 지우기
        await page.waitForSelector(`[data-testid="task-output-kind-link-remove-${design.id}"]`, { timeout: 5000 }).catch(() => null);
        const rmClicked = await page.click(`[data-testid="task-output-kind-link-remove-${design.id}"]`).then(() => true, (e) => e.message);
        const cleared = await until(async () => (await linkOf(design.id)) === null);
        ok(`${key} · L16 지우기 → null`, cleared, `클릭 ${rmClicked}`);
        // 결과물 머리 «만들 산출물» 줄도 링크
        const tp = await page.evaluate(() => { const x = document.querySelector('[data-testid="task-output-kinds-to-produce"] a[data-testid="output-kind-chip-link"]'); return x ? x.getAttribute('href') : null; });
        ok(`${key} · L17 «만들 산출물» 줄 링크 칩`, tp === GOOD, tp);
      } finally { await browser.close(); }

      // ── L15 나쁜 값이 DB 에 있어도 href 로 안 그린다 ──
      await sequelize.query('UPDATE task_output_kind_links SET url = ? WHERE task_id = ? AND output_kind_id = ?', { replacements: ['javascript:alert(1)', taskId, design.id] });
      // ── 고객 읽기 ──
      const c = await openAs('client', taskId, vp);
      try {
        if (CONTROL) {
          // 대조군 — 판정 함수 없이 원값을 href 로 쓰는 화면을 흉내(칩 하나를 그 식으로 다시 그림)
          await c.page.evaluate(() => { const w = document.querySelector('[data-testid="task-output-kinds"]'); if (w) { const a = document.createElement('a'); a.setAttribute('href', 'javascript:alert(1)'); w.appendChild(a); } });
        }
        const st = await c.page.evaluate((mark) => ({
          field: !!document.querySelector('[data-testid="task-output-kinds"]'),
          link: [...document.querySelectorAll('[data-testid="task-output-kinds"] a[data-testid="output-kind-chip-link"]')].map((x) => ({ href: x.getAttribute('href'), t: x.target, rel: x.rel })),
          js: document.querySelectorAll('a[href^="javascript:"]').length,
          inputs: document.querySelectorAll('[data-testid^="task-output-kind-link-input"], [data-testid^="task-output-kind-link-add"], [data-testid="task-output-kinds-manage"], [data-testid="task-output-kinds-picker"]').length,
          hasMark: document.body.innerHTML.includes(mark),
        }), MARK);
        const dictCalls = c.reqs.filter((r) => /\/api\/tasks\/output-kinds/.test(r)).length;
        ok(`${key} · L17 고객: 링크 칩 보임(새 탭·noopener) · 편집 0 · 사전 호출 0`, st.field && st.link.length === 1 && st.link[0].href === GOOD && st.link[0].t === '_blank' && /noreferrer/.test(st.link[0].rel) && st.inputs === 0 && dictCalls === 0,
          JSON.stringify({ ...st, dictCalls }));
        ok(`${key} · L15 javascript: 값은 앵커로 안 그림${CONTROL ? ' (대조군)' : ''}`, st.js === 0, `a[href^=javascript:] ${st.js}개`);
      } finally { await c.browser.close(); }
      await sequelize.query('UPDATE task_output_kind_links SET url = NULL WHERE task_id = ? AND output_kind_id = ?', { replacements: [taskId, design.id] });
    }
  } finally {
    if (!KEEP) await sequelize.query('DELETE FROM tasks WHERE id = ?', { replacements: [taskId] }).catch((e) => console.warn('cleanup', e.message));
    else console.log(`남긴 확인용 업무 ${taskId}`);
  }
  return results;
}

module.exports = { run };
if (require.main === module) {
  run().then((r) => { const f = r.filter((x) => x.fail).length; console.log(`\n${r.length - f} PASS / ${f} FAIL`); return sequelize.close().then(() => process.exit(f ? 1 : 0)); })
    .catch((e) => { console.error(e); sequelize.close().finally(() => process.exit(2)); });
}
