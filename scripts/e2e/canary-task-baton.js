// 이어지는 업무(바통) 화면 카나리 — docs/TASK_BATON_DESIGN.md §6
//   [확인용] 사슬(①끝남 → ②지금 → ③잠김)과 어긋남 쌍을 3폭에서 연다:
//   ① 알림 주소(?baton_from=)로 열면 띠 «…님이 …를 끝냈습니다» + [결과 보기]가 «보인다»(elementFromPoint)
//   ② 흐름 줄에 ①②③ 세 칸 · 지금 칸 표시 · 모든 폭에서 세로 목록(칸 x 같음) · 긴 이름 4개도 잘림·가로 스크롤 0 · 기호 0
//   ③ 목록 칩: ② «시작 가능» · ③ «잠김» · 뒤 업무 «순서 어긋남»
//   ⑤ (2026-12-22) 딱지 글자(잠김 · 앞 업무 이름 / 순서 어긋남 · 까닭) · 상세 어긋남 카드와 단추 · 프로젝트 «순서 어긋남 n건» 띠 ·
//      끝낸 직후 한 줄(task:baton_handoff) · 확인할 일에 «시작 가능» 줄 — 업무는 그때 만들고 끝나면 지운다
//   ④ 고객은 흐름 줄이 없다(음성 대조군 — 같은 업무를 고객으로 연다)
//   사용: node scripts/e2e/run.js --suite baton  (또는 직접: node canary-task-baton.js [B id] [E id])
//   확인 데이터가 없으면(7일 정리로 지워짐) 실 API 로 다시 만든다 — 지우지 않는다([확인용]).
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const b = require('./lib/browser');
const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const API = 'http://127.0.0.1:3003';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next) {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 820, height: 1180, hasTouch: true },
  { name: 'desktop', width: 1440, height: 900 },
];
let fail = 0; const details = [];
const out = (ok, msg) => { if (process.env.BATON_VERBOSE || !ok) console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) { fail += 1; details.push(msg.slice(0, 160)); } };

async function api(tok, m, p, body) {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': '6', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return [r.status, await r.json().catch(() => null)];
}
async function apiLogin(as) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, '/') });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return { tok: j.data.access_token || j.data.token, id: Number(j.data.user.id) };
}
const T = { A: '[확인용] 이어지는 업무 ① 시안 만들기', B: '[확인용] 이어지는 업무 ② 화면 개발', C: '[확인용] 이어지는 업무 ③ 검수',
  D: '[확인용] 순서 어긋남 예시 — 앞 업무(자료 정리)', E: '[확인용] 순서 어긋남 예시 — 뒤 업무(보고서 쓰기)' };
/** 확인 데이터 — 있으면 그대로(②=시작 가능 · 뒤 업무=어긋남이 살아 있을 때), 없으면 실 API 로 만든다 */
async function ensureFixture() {
  const [[b]] = await sequelize.query(`SELECT t.id FROM tasks t JOIN task_baton_links l ON l.next_task_id=t.id WHERE t.business_id=6 AND t.title=? AND t.status='not_started' ORDER BY t.id DESC LIMIT 1`, { replacements: [T.B] });
  const [[e]] = await sequelize.query(`SELECT t.id FROM tasks t JOIN task_baton_links l ON l.next_task_id=t.id WHERE t.business_id=6 AND t.title=? AND t.status='in_progress' ORDER BY t.id DESC LIMIT 1`, { replacements: [T.E] });
  if (b && e) {
    const [[a]] = await sequelize.query('SELECT prev_task_id AS id FROM task_baton_links WHERE next_task_id=? LIMIT 1', { replacements: [b.id] });
    const [[c]] = await sequelize.query('SELECT next_task_id AS id FROM task_baton_links WHERE prev_task_id=? LIMIT 1', { replacements: [b.id] });
    if (a && c) return { A: a.id, B: b.id, C: c.id, E: e.id };
  }
  const o = await apiLogin('owner'); const m1 = await apiLogin('member'); const m2 = await apiLogin('member2');
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const mk = async (title, who, s0, s1) => { const [s, j] = await api(o.tok, 'POST', '/api/tasks', { business_id: 6, title, assignee_id: who, start_date: day(s0), due_date: day(s1) }); if (s > 201) throw new Error(`create ${s}`); return j.data.id || j.data.task.id; };
  const ids = { A: await mk(T.A, m1.id, -3, -1), B: await mk(T.B, o.id, 0, 3), C: await mk(T.C, m2.id, 4, 5), D: await mk(T.D, m1.id, -2, 2), E: await mk(T.E, o.id, -1, 4) };
  for (const [p, n] of [[ids.A, ids.B], [ids.B, ids.C], [ids.D, ids.E]]) await api(o.tok, 'POST', `/api/tasks/${p}/baton`, { next_task_id: n });
  await api(m1.tok, 'PUT', `/api/tasks/by-business/6/${ids.A}`, { status: 'completed' });
  await api(o.tok, 'PUT', `/api/tasks/by-business/6/${ids.E}`, { status: 'in_progress' });
  await b.sleep(1500);
  return ids;
}

async function open(browser, vp, as, next) {
  const page = await browser.newPage();
  await page.setViewport(vp);
  await page.goto(`${BASE}/dev-login#code=${devCode(as, next)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  await b.sleep(3000);
  await b.dismissBlockers(page).catch(() => null);
  return page;
}
const seen = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return { found: false };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); const x = r.left + Math.min(r.width / 2, 20), y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return { found: true, w: Math.round(r.width), h: Math.round(r.height), visible: !!hit && (hit === el || el.contains(hit)), text: el.textContent.trim().slice(0, 120) };
}, sel);

/** 서버가 바쁘면 목록이 12초 넘게 «불러오는 중» 이다(2027-01-01 헛빨강) — 고정 시간 대신 나타날 때까지(최대 30초), 안 나오면 그대로 빨강 */
const seenSoon = async (page, sel) => { let r = null; for (let i = 0; i < 60; i++) { r = await seen(page, sel); if (r.found && r.visible) break; await b.sleep(500); } return r; };

const SHOT_DIR = process.env.E2E_SHOT_DIR || null;
const shot = (page, name) => (SHOT_DIR ? page.screenshot({ path: `${SHOT_DIR}/${name}.png` }) : null);

/** ⑥ (2026-12-28) 프로젝트 업무 목록 딱지의 까닭·앞 업무 이름이 «글자로» 읽힌다 — textContent 만 보면 1px 로 잘려도 초록이다.
 *   폭마다: 까닭은 끝까지 · 앞 업무 이름은 40px 넘게(긴 이름은 말줄임) · 제목 110px 이상 또는 두 줄 · › 단추가 칸 안 */
const CHIPS_ONLY = process.env.BATON_ONLY === 'chips';   // 딱지 글자만 빨리 — 목록 모양을 고칠 때
const CHIP_WIDTHS = [820, 1024, 1280, 1366, 1440, 1536, 1680, 1920];
const chipRead = (page, key, words) => page.evaluate(({ key, words }) => {
  const title = [...document.querySelectorAll('[data-testid=project-task-row-title]')].find((e) => words.every((w) => e.textContent.includes(w)));
  const cell = title && title.closest('[data-col=title]'); const chip = cell && cell.querySelector(`[data-testid=baton-chip-${key}]`); const more = chip && (chip.querySelector('[data-testid=baton-chip-more]') || chip.children[1]);
  if (!more) return { found: false };
  title.scrollIntoView({ block: 'center' });
  const m = more.getBoundingClientRect(); const c = cell.getBoundingClientRect(); const tr = title.getBoundingClientRect(); const last = cell.lastElementChild.getBoundingClientRect();
  const h = document.elementFromPoint(m.right - 3, m.top + m.height / 2);
  return { found: true, cell: Math.round(c.width), more: `${more.clientWidth}/${more.scrollWidth}`, full: more.scrollWidth <= more.clientWidth + 1, moreW: more.clientWidth, seen: !!h && chip.contains(h),
    title: Math.round(tr.width), lines: Math.round(tr.height / 20), btnIn: last.right <= c.right + 1 && last.left >= c.left };
}, { key, words });
async function checkChips(page, tag) {
  for (const [key, name] of [['slip', '뒤 업무'], ['locked', '끝나면 시작할']]) {
    let r = null;
    for (let i = 0; i < 12 && !(r && r.found); i++) { r = await chipRead(page, key, [`카나리 ${tag.split(' ')[0]}`, name]); if (!r.found) await b.sleep(500); }
    const ok = r.found && r.seen && r.btnIn && (key === 'slip' ? r.full : r.full || r.moreW > 40) && (r.title >= 110 || r.lines >= 2);
    out(ok, `${tag} 딱지 ${key} 글자 읽힘 ${JSON.stringify(r)}`);
  }
}

/** ⑤ 어긋남 카드 · 프로젝트 띠 · 끝낸 직후 한 줄 · 확인할 일 — 한 폭 */
async function runFix(browser, vp, ctx) {
  const tag = vp.name; const { o, m2, projectId } = ctx;
  const day = (n) => new Date(Date.now() + 9 * 3600000 + n * 86400000).toISOString().slice(0, 10);
  const made = [];
  const mk = async (title, who, s0, s1) => { const [s, j] = await api(o.tok, 'POST', '/api/tasks', { business_id: 6, project_id: projectId, title: `[확인용] 카나리 ${tag} ${title}`, assignee_id: who, start_date: day(s0), due_date: day(s1) }); if (s > 201) throw new Error(`create ${s} ${JSON.stringify(j)}`); const id = j.data.id || j.data.task.id; made.push(id); return id; };
  const link = (p, n) => api(o.tok, 'POST', `/api/tasks/${p}/baton`, { next_task_id: n });
  try {
    const P = await mk('앞 업무(자료 모으기)', m2.id, -1, 4); const N = await mk('뒤 업무(정리해서 보내기)', o.id, -1, 6);
    const X = await mk('내가 끝낼 앞', o.id, 0, 1); const Y = await mk('끝나면 시작할 다음', m2.id, 5, 6);
    await link(P, N); await link(X, Y);
    // 상세 카드 — 시작일 지남 → [시작일 미루기]
    const page = await open(browser, vp, 'owner', `/projects/p/${projectId}?tab=tasks`);
    let band = null;
    for (let i = 0; i < 50 && !(band && band.found); i++) { band = await seen(page, '[data-testid=baton-slip-band] button'); if (!band.found) await b.sleep(700); }
    out(band.found && band.visible && /순서 어긋남 \d+건/.test(band.text), `${tag} 프로젝트 띠 ${JSON.stringify(band)}`);
    await page.evaluate(() => document.querySelector('[data-testid=baton-slip-band] button')?.click());
    await b.sleep(400);
    // 딱지 글자 — 어긋남이 살아 있을 때(미루기 전) 잰다. 데스크탑 창은 노트북 폭들로 줄여 가며
    if (vp.name === 'desktop') {
      for (const w of CHIP_WIDTHS) { await page.setViewport({ ...vp, width: w }); await b.sleep(500); await checkChips(page, `desktop ${w}`); await shot(page, `chip-${w}`); }
      await page.setViewport(vp); await b.sleep(400);
    } else { await checkChips(page, vp.name); await shot(page, `chip-${vp.name}`); }
    if (CHIPS_ONLY) { await page.close(); return; }
    const card = `[data-testid=baton-slip-${N}]`;
    const reason = await seen(page, `${card} [data-testid=baton-slip-reason]`);
    out(reason.visible && /안 끝났는데 시작일/.test(reason.text), `${tag} 띠를 펴면 까닭 ${JSON.stringify(reason)}`);
    const nudge = await seen(page, `${card} [data-testid=baton-fix-nudge]`);
    out(nudge.visible, `${tag} [완료 부탁 보내기] 보임 ${JSON.stringify(nudge)}`);
    const pp = await seen(page, `${card} [data-testid=baton-fix-postpone]`);
    out(pp.visible, `${tag} [시작일 미루기] 보임 ${JSON.stringify(pp)}`);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    out(wide <= 1, `${tag} 가로 넘침 없음 ${wide}`);
    await page.evaluate((c) => document.querySelector(`${c} [data-testid=baton-fix-postpone]`)?.click(), card);
    await b.sleep(300);
    await shot(page, `fix-${tag}`);
    await page.evaluate((c) => document.querySelector(`${c} [data-testid=baton-fix-postpone-ok]`)?.click(), card);
    for (let i = 0; i < 16 && (await page.$(card)); i++) await b.sleep(500);
    out(!(await page.$(card)), `${tag} 미루면 목록에서 사라짐`);
    const [[row]] = await sequelize.query('SELECT DATE_FORMAT(start_date, "%Y-%m-%d") s, DATE_FORMAT(due_date, "%Y-%m-%d") d FROM tasks WHERE id=?', { replacements: [N] });
    out(row.s === day(5) && row.d === day(12), `${tag} 시작 = 앞 마감 다음 날 · 마감 같은 폭 ${JSON.stringify(row)}`);
    // 끝낸 직후 한 줄 — 이 창을 연 사람이 앞을 끝냈다
    await api(o.tok, 'POST', `/api/tasks/${X}/complete`, {});
    let bar = null;
    for (let i = 0; i < 12 && !(bar && bar.found); i++) { bar = await seen(page, '[data-testid=baton-handoff]'); if (!bar.found) await b.sleep(250); }
    out(bar.found && bar.visible && /다음 차례: .+ 님 «.*끝나면 시작할 다음»에 알렸어요/.test(bar.text), `${tag} 끝낸 직후 한 줄 ${JSON.stringify(bar)}`);
    const fit = await page.evaluate(() => { const r = document.querySelector('[data-testid=baton-handoff]')?.getBoundingClientRect(); return r ? { l: Math.round(r.left), r: Math.round(innerWidth - r.right) } : null; });
    out(fit && fit.l >= 0 && fit.r >= 0, `${tag} 한 줄이 화면 안 ${JSON.stringify(fit)}`);
    // 딱지가 제목을 짓누르지 않는다(12-22 폰에서 제목이 «[확 인…» 으로 눌렸다) — 좁은 칸에선 칩이 상태 글자만(80px 이하) 남아야 한다
    const rows = await page.evaluate(() => [...document.querySelectorAll('[data-testid=project-task-row-title]')].map((x) => { const c = x.parentElement.querySelector('[data-testid^=baton-chip-]'); const r = x.getBoundingClientRect(); return c ? { t: Math.round(r.width), c: Math.round(c.getBoundingClientRect().width), same: Math.abs(c.getBoundingClientRect().top - r.top) < 14 } : null; }).filter(Boolean));
    out(rows.length > 0 && rows.every((r) => !r.same || r.t >= 110 || r.c <= 80), `${tag} 딱지가 제목을 짓누르지 않음 ${JSON.stringify(rows)}`);
    await shot(page, `handoff-${tag}`);
    await page.close();
    // 다음 담당자의 확인할 일
    const inbox = await open(browser, vp, 'member2', '/inbox');
    for (let i = 0; i < 60 && !(await inbox.evaluate((t) => !!document.body?.innerText.includes(t), `카나리 ${tag} 끝나면`)); i++) await b.sleep(700);
    const hit = await inbox.evaluate((t) => { const el = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.includes(t)).pop(); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + 5, r.top + r.height / 2); return { vis: !!h && (h === el || el.contains(h) || h.contains(el)), body: document.body.innerText.includes('시작 가능 — 앞 업무 끝남') }; }, `카나리 ${tag} 끝나면`);
    out(hit && hit.vis && hit.body, `${tag} 다음 담당 확인할 일에 «시작 가능» ${JSON.stringify(hit)}`);
    // 안내가 잘리지 않는다(12-22 폰에서 «누가 · 업무 · 시작일» 과 마감 딱지 끝이 잘렸다)
    const cut = await inbox.evaluate((t) => {
      const title = [...document.querySelectorAll('[data-testid=todo-card-title]')].find((e) => e.textContent.includes(t)); if (!title) return null;
      const line = title.parentElement.querySelector('[data-testid=todo-card-context-line]'); const meta = title.parentElement.querySelector('[data-testid=todo-card-meta]');
      if (!line || !meta) return { line: !!line };
      const rg = document.createRange(); rg.selectNodeContents(line); const last = [...rg.getClientRects()].pop();
      const h = document.elementFromPoint(last.right - 3, last.top + last.height / 2); const mr = meta.getBoundingClientRect();
      return { line: true, end: !!h && line.contains(h), chips: [...meta.children].every((c) => { const r = c.getBoundingClientRect(); return r.right <= mr.right + 1 && r.bottom <= mr.bottom + 1; }), text: line.textContent };
    }, `카나리 ${tag} 끝나면`);
    out(cut && cut.line && cut.end && cut.chips, `${tag} 안내 끝·칩이 잘리지 않음 ${JSON.stringify(cut)}`);
    await shot(inbox, `inbox-${tag}`);
    await inbox.close();
  } finally {
    for (const id of made) await api(o.tok, 'DELETE', `/api/tasks/by-business/6/${id}`).catch(() => null);
  }
}

/** ⑦ (2026-12-28) 긴 이름 4개 사슬 — 이름이 끝까지 보이고 가로 스크롤·기호가 없다. 화면이 받는 응답만 바꾼다(DB 에 쓰지 않는다).
 *   패널은 폭을 끌어 바꾸는 것이라 흐름 상자의 폭을 직접 좁혀 가며 잰다. 빨리: BATON_ONLY=flow */
const LONG = [['리뉴얼 개발 완료', '아이린', 'in_progress'], ['최종 디렉팅', '윤도연', 'not_started'], ['고도화·연동 반영', '홍진호', 'not_started'], ['테스트 결과·수정 요청서 전달', '안혜숙', 'not_started']];
const longFlow = (id) => ({ current: `t${id}`, truncated: false, can_edit: true, from: null,
  // 순서 어긋남 상자(2026-12-29) — 긴 이름·담당·마감·단추가 다 있는 줄 + 볼 수 없는 줄
  slip: { task: { id, title: '지금 업무', status: 'in_progress', start_date: null, due_date: null, assignee: { id: 1, name: '아이린' } }, reason: 'started_early', can_revert: true, can_postpone: false, suggest_start: null,
    blockers: [{ id: id + 9, title: '[마이페이지] 테스트 결과·수정 요청서 전달과 자료 정리', status: 'in_progress', due_date: '2026-12-29', assignee: { id: 2, name: '이디자/Renamed' }, is_mine: false, can_nudge: true, nudged_at: null }, { hidden: true }] },
  nodes: LONG.map(([title, name, status], i) => ({ key: `t${id + i}`, id: id + i, hidden: false, title: `[마이페이지] ${title}`, status, done: false, canceled: false, assignee: { id: i + 1, name }, baton_state: i === 1 ? 'slip' : null })),
  edges: [0, 1, 2].map((i) => ({ from: `t${id + i}`, to: `t${id + i + 1}` })) });
const flowRead = (page, w) => page.evaluate((w) => {
  const f = document.querySelector('[data-testid=baton-flow]'); f.style.width = w ? `${w}px` : '';
  f.scrollIntoView({ block: 'center' });
  const rows = [...f.querySelectorAll('[data-testid^=baton-node-]')];
  const hitIn = (el, x, y) => { const h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h)); };
  const titles = rows.map((n) => n.querySelector('[data-testid=baton-flow-title]'));
  const ends = titles.map((t) => { const g = document.createRange(); g.selectNodeContents(t); const l = [...g.getClientRects()].pop(); return hitIn(t, l.right - 3, l.top + l.height / 2); });
  const nodeLeft = Math.round(titles[0]?.getBoundingClientRect().left);
  // 어긋남 상자 — «앞» 이 이름과 같은 줄 · 이름·담당 줄의 왼쪽이 위 목록 이름과 같음 · 끝까지 보임 · 단추가 상자 안
  const box = f.querySelector('[data-testid^=baton-slip-][data-reason]') || document.querySelector('[data-testid^=baton-slip-][data-reason]');
  const bad = [];
  const blockers = box ? [...box.querySelectorAll('[data-testid=baton-slip-blocker]')] : [];
  if (blockers.length !== 2) bad.push(`줄 ${blockers.length}`);
  const lines = (el) => { const g = document.createRange(); g.selectNodeContents(el); return [...g.getClientRects()]; };
  for (const k of blockers) {
    const [s, t, m] = ['side', 'title', 'meta'].map((n) => k.querySelector(`[data-testid=baton-slip-${n}]`));
    const L = lines(t);
    if (Math.abs(lines(s)[0].bottom - L[0].bottom) > 4) bad.push(`앞이 다른 줄 ${Math.round(L[0].bottom - lines(s)[0].bottom)}`);
    for (const e of [t, m].filter(Boolean)) {
      if (Math.abs(e.getBoundingClientRect().left - nodeLeft) > 1) bad.push(`왼쪽 선 ${Math.round(e.getBoundingClientRect().left - nodeLeft)}`);
      const l = lines(e).pop(); e.scrollIntoView({ block: 'center' }); const l2 = lines(e).pop() || l;
      if (!hitIn(e, l2.right - 3, l2.top + l2.height / 2)) bad.push('글 끝 안 보임');
    }
    const n = k.querySelector('button[data-testid=baton-fix-nudge]');
    if (n) { const r = n.getBoundingClientRect(); const c = box.getBoundingClientRect(); const tr = t.getBoundingClientRect(); if (r.right > c.right || (r.left < tr.right && r.top < tr.bottom)) bad.push('단추 자리'); }
  }
  if (blockers.length && !box.querySelector('[data-testid=baton-fix-nudge]')) bad.push('단추 없음');
  f.scrollIntoView({ block: 'center' });
  const x = f.querySelector('[data-testid^=baton-unlink-]'); const xr = x && x.getBoundingClientRect();
  return { bad, w: Math.round(f.getBoundingClientRect().width), rows: rows.length, ends, left: new Set(titles.map((t) => Math.round(t.getBoundingClientRect().left))).size,
    over: Math.max(...[f, ...f.querySelectorAll('*')].map((e) => (getComputedStyle(e).display === 'inline' ? 0 : e.scrollWidth - e.clientWidth - (e.offsetWidth - e.clientWidth)))),
    marks: /[○●✔✕→↓!]/.test(f.textContent), slip: (rows[1]?.textContent || '').match(/순서 어긋남|Out of order/)?.[0],
    x: x ? { op: getComputedStyle(x).opacity, w: Math.round(xr.width), h: Math.round(xr.height), hit: hitIn(x, xr.left + xr.width / 2, xr.top + xr.height / 2) } : null, h: Math.round(f.getBoundingClientRect().height) };
}, w);
async function checkLongFlow(browser, id) {
  const only = process.env.BATON_VP;   // 한 폭만: BATON_VP=desktop
  for (const vp of [{ name: 'phone360', width: 360, height: 780, isMobile: true, hasTouch: true }, ...WIDTHS, { name: 'laptop', width: 1280, height: 800 }].filter((v) => !only || v.name === only)) {
    const page = await open(browser, vp, 'owner', '/tasks');
    let limited = 0; page.on('response', (r) => { if (r.status() === 429) limited += 1; });
    await page.setRequestInterception(true);
    page.on('request', (q) => (q.method() === 'GET' && new RegExp(`/api/tasks/${id}/baton(\\?|$)`).test(q.url())
      ? q.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: longFlow(id) }) }) : q.continue()));
    for (const lang of ['ko', 'en']) {
      // 화면 언어는 계정의 language 가 이긴다(localStorage 만 바꾸면 한국어 그대로) — 계정은 안 고치고 받은 응답의 값만 바꾼다
      await page.evaluateOnNewDocument((l) => {
        const orig = Response.prototype.json;
        Response.prototype.json = async function json() {
          const j = await orig.call(this);
          for (const u of [j && j.data, j && j.data && j.data.user]) if (u && typeof u === 'object' && 'language' in u && 'email' in u) u.language = l;
          return j;
        };
        localStorage.setItem('i18nextLng', l);
      }, lang);
      await page.goto(`${BASE}/tasks?task=${id}`, { waitUntil: 'domcontentloaded' });
      const wait4 = async () => { for (let i = 0; i < 90 && (await page.$$('[data-testid=baton-flow-title]')).length !== 4; i++) await b.sleep(500); };
      await wait4();
      // 시험 계정 하나로 연달아 열어 요청 한도(분당)에 걸렸을 때만 한 번 더 — 다른 까닭이면 그대로 빨강
      if (limited && !(await page.$('[data-testid=baton-flow]'))) { console.log(`${vp.name} 429 ${limited}번 — 1분 뒤 다시`); await b.sleep(61000); await page.reload({ waitUntil: 'domcontentloaded' }); await wait4(); }
      await b.sleep(800);
      if (!(await page.$('[data-testid=baton-flow]'))) { out(false, `${vp.name} ${lang} 긴 사슬 못 띄움(429 ${limited}번) ${page.url().replace(BASE, '')} ${await page.evaluate(() => (document.body?.innerText || '(빈 화면)').slice(0, 100))}`); await shot(page, `flow-${vp.name}-${lang}-none`); continue; }
      const own = (await flowRead(page, 0)).w;
      for (const w of [0, 300, 419, 460, 520].filter((n) => n < own)) {
        const r = await flowRead(page, w);
        const ok = !r.bad.length && r.rows === 4 && r.ends.every(Boolean) && r.left === 1 && r.over <= 1 && !r.marks && r.slip === (lang === 'en' ? 'Out of order' : '순서 어긋남') && r.x && r.x.op === '1' && r.x.hit && r.x.w >= 32 && r.x.h >= 40;
        out(ok, `${vp.name} ${lang} 긴 이름 목록 ${JSON.stringify(r)}`);
        await shot(page, `flow-${vp.name}-${lang}-${r.w}`);
      }
    }
    await page.evaluate(() => localStorage.setItem('i18nextLng', 'ko'));   // 뒤 검사는 한국어 글자로 잰다
    await page.close();
  }
}

async function run() {
  fail = 0; details.length = 0;
  const argIds = process.argv.slice(2).map(Number).filter(Boolean);
  const fx = argIds.length === 2 ? { B: argIds[0], A: argIds[0] - 1, C: argIds[0] + 1, E: argIds[1] } : await ensureFixture();
  const B_ID = fx.B; const E_ID = fx.E;
  const { browser } = await b.launch();
  try {
    if (!CHIPS_ONLY) await checkLongFlow(browser, B_ID);
    if (process.env.BATON_ONLY === 'flow') return [{ name: '이어지는 업무 긴 이름 목록', fail, details: fail ? details : ['폭 × ko/en 모두 통과'] }];
    for (const vp of CHIPS_ONLY ? [] : WIDTHS) {
      const tag = vp.name;
      // ① 알림 주소로 상세
      const page = await open(browser, vp, 'owner', `/tasks?task=${B_ID}&baton_from=${fx.A}`);
      let flow = null;
      for (let i = 0; i < 50 && !(flow && flow.found); i++) { flow = await seen(page, '[data-testid=baton-flow]'); if (!flow.found) await b.sleep(800); }
      out(flow && flow.found, `${tag} 흐름 줄 있음`);
      const banner = await seen(page, '[data-testid=baton-banner]');
      out(banner.found && banner.visible && /끝냈습니다/.test(banner.text), `${tag} 띠 보임 ${JSON.stringify(banner)}`);
      const bannerBtn = await seen(page, '[data-testid=baton-banner-open]');
      out(bannerBtn.visible && bannerBtn.h >= 32, `${tag} [결과 보기] 보임·높이 ${bannerBtn.h}`);
      const nodes = await page.evaluate(() => [...document.querySelectorAll('[data-testid=baton-flow] [data-testid^=baton-node]')].map((n) => {
        const r = n.getBoundingClientRect(); return { id: n.getAttribute('data-testid'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), t: n.textContent.trim().slice(0, 90) };
      }));
      out(nodes.length === 3, `${tag} 칸 3개 ${JSON.stringify(nodes.map((n) => n.t))}`);
      out(nodes.some((n) => n.id === 'baton-node-current'), `${tag} 지금 칸 표시`);
      const curIn = await page.evaluate(() => {
        const c = document.querySelector('[data-testid=baton-node-current]'); if (!c) return null;
        const r = c.getBoundingClientRect();
        return { l: Math.round(r.left), r: Math.round(r.right), vw: innerWidth, hit: (() => { const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && c.contains(h); })() };
      });
      out(curIn && curIn.l >= 0 && curIn.r <= curIn.vw && curIn.hit, `${tag} 지금 칸이 화면 안·보임 ${JSON.stringify(curIn)}`);
      if (nodes.length === 3) {
        const sameX = new Set(nodes.map((n) => n.x)).size === 1 && new Set(nodes.map((n) => n.y)).size === nodes.length;
        out(sameX, `${tag} 세로 목록 ${JSON.stringify(nodes.map((n) => [n.x, n.y]))}`);
        const flowBox = await page.evaluate(() => { const r = document.querySelector('[data-testid=baton-flow]').getBoundingClientRect(); return { l: r.left, r: r.right }; });
        out(nodes.every((n) => n.x >= flowBox.l - 1), `${tag} 칸이 왼쪽으로 잘리지 않음`);
      }
      const addNext = await seen(page, '[data-testid=baton-add-next]');
      out(addNext.found && addNext.visible && addNext.h >= 32, `${tag} 다음 걸기 단추 ${JSON.stringify(addNext)}`);
      out(nodes.some((n) => /^앞/.test(n.t) && /완료/.test(n.t)) && nodes.some((n) => /^다음/.test(n.t) && /미진행/.test(n.t)), `${tag} 앞·다음 글자와 상태 ${JSON.stringify(nodes.map((n) => n.t))}`);
      await shot(page, `baton-${tag}`);
      // 노드 눌러 ③ 으로 이동
      const moved = await page.evaluate((cid) => { const btn = document.querySelector(`[data-testid=baton-node-${cid}] button`); if (!btn) return false; btn.click(); return true; }, fx.C);
      await b.sleep(2500);
      out(moved && page.url().includes(`task=${fx.C}`) && !page.url().includes('baton_from'), `${tag} 칸 눌러 ③ 상세로 ${page.url().replace(BASE, '')}`);
      await page.close();

      // ③ 목록 칩
      const list = await open(browser, vp, 'owner', '/tasks');
      await b.sleep(1500);
      // 시험 워크스페이스는 이번 주 업무가 100개를 넘는다 — 검색으로 확인용 행만 남긴다
      const search = async (word) => {
        const sbox = await list.$('input[placeholder*="검색"], input[enterkeyhint="search"]');
        if (sbox) { await sbox.click({ clickCount: 3 }); await sbox.type(word); await b.sleep(1500); }
      };
      await search('이어지는 업무 ②');
      const chipVis = await seenSoon(list, '[data-testid=baton-chip-ready]');
      out(chipVis.visible, `${tag} 목록 «시작 가능» 칩 보임 ${JSON.stringify(chipVis)}`);
      await search('순서 어긋남 예시');
      const slipChip = await seenSoon(list, '[data-testid=baton-chip-slip]');
      out(slipChip.visible && /순서 어긋남· .+/.test(slipChip.text), `${tag} 어긋남 칩에 까닭 ${JSON.stringify(slipChip)}`);
      await shot(list, `baton-list-${tag}`);
      await list.close();
    }
    // ⑤ 어긋남 풀기 · 끝낸 직후 한 줄 · 확인할 일
    const ctx = { o: await apiLogin('owner'), m2: await apiLogin('member2') };
    const [[pj]] = await sequelize.query("SELECT p.id FROM projects p JOIN project_members pm ON pm.project_id=p.id AND pm.user_id=? WHERE p.business_id=6 AND p.status='active' ORDER BY p.id DESC LIMIT 1", { replacements: [ctx.o.id] });
    ctx.projectId = pj.id;
    if (CHIPS_ONLY) {
      await Promise.all(WIDTHS.map((vp) => runFix(browser, vp, ctx)));
      return [{ name: '이어지는 업무 딱지 글자', fail, details: fail ? details : ['폰·태블릿·데스크탑 8폭 통과'] }];
    }
    for (const vp of WIDTHS) await runFix(browser, vp, ctx);
    // ④ 고객 음성 대조 — 흐름 줄 없음
    const cp = await open(browser, WIDTHS[2], 'client', `/tasks?task=${B_ID}`);
    await b.sleep(2500);
    const cf = await cp.evaluate(() => !!document.querySelector('[data-testid=baton-flow],[data-testid=baton-empty-add],[data-testid^=baton-chip-]'));
    out(!cf, '고객 화면엔 흐름 줄·칩 없음');
    await cp.close();
  } finally { await browser.close(); }
  return [{ name: `이어지는 업무 3폭 (② ${B_ID})`, fail, details: fail ? details : ['흐름 줄·띠·칩·고객 대조 모두 통과'] }];
}

module.exports = { name: 'baton', run };

if (require.main === module) {
  run().then((results) => {
    for (const r of results) console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' · ')}`);
    process.exit(results.some((r) => r.fail) ? 1 : 0);
  }).catch((e) => { console.error(e); process.exit(1); });
}
