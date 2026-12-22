// canary-task-row-quick — 업무 목록 앞자리 «요청 확인» 체크 · «확인 요청 보내기» 바로 보냄 (2026-12-19 · 12-22 D74 로 확인창 없앰)
//   Irene: «요청확인이 오면 업무리스트에 앞에 체크버튼 대신 확인했다는 체크하게 하고, 다시 확인요청을 보내는 아이콘 …
//           우측패널을 매번 안눌러도 처리되게 … 팝아웃에서 불편해서» → «권고대로» · docs/TASK_ROW_QUICK_REVIEW_DESIGN.md · D63
//
// 시험 데이터(ws 6 · 남겨 둠 «[확인용]»): owner → member1 요청 두 건
//   A «[확인용] 목록 요청 확인» — 미확인(폭마다 DB 로 미확인 상태로 되돌림)
//   B «[확인용] 목록 확인요청 보내기» — 확인함·진행대기(컨펌자 = owner)
// 재는 것 (member1 · Q task 목록: 폰 390 · 태블릿 768 · 데스크탑 1440 · 팝아웃 창 520):
//   ① A 앞자리에 요청 확인 체크(task-row-ack)가 있고 눌리는 자리에 보인다(elementFromPoint) · 완료 체크는 없다
//   ② B 앞자리에 보내기 아이콘(task-popout-submit-review) — 진행 전(진행대기)인데도
//   ③ B 아이콘 연타 2번 → 확인창 없음 · 상태 reviewing · 새 review_submit 이력 정확히 1건 · 상세 안 열림 · 아래 «보냈습니다» 줄이 화면 안 · 앞자리 «확인 중»
//   ⑥ 고객 컨펌자(is_client)로 바꾸면 → 확인창(받는 사람 1명 이상 · 남길 말 칸 없음) · [취소] 면 상태 그대로
//   ⑦ [남길 말 쓰기] → 상세가 열리고 댓글 칸에 포커스 · 댓글 자리에 «확인 요청을 보냈습니다» 줄
//   ⑧ 같은 업무 상세가 열린 채 아이콘 → 창 없이 상세가 보냄(reviewing)
//   ④ A 체크 → 상세 안 열림 · DB request_ack_at 찍힘(대조: 누르기 전 null) · 앞자리가 보내기 아이콘으로 바뀜
//   ⑤ (데스크탑 표) A·B·보통 행의 제목 왼쪽 x 가 같다(앞자리 폭 계약)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = 'http://127.0.0.1:3003';
const WS = 6;
const TA = '[확인용] 목록 요청 확인';
const TB = '[확인용] 목록 확인요청 보내기';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function api(tok, m, p, body) {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return [r.status, await r.json().catch(() => null)];
}
async function apiLogin(as) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s}`);
  return { tok: j.data.access_token || j.data.token, id: Number(j.data.user.id) };
}
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r }))[0];

async function ensureTasks(owner, m1) {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const ids = {};
  for (const title of [TA, TB]) {
    const [row] = await q('SELECT id FROM tasks WHERE business_id=? AND title=? AND assignee_id=? ORDER BY id DESC LIMIT 1', [WS, title, m1.id]);
    if (row) { ids[title] = row.id; continue; }
    const [s, j] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title, assignee_id: m1.id, due_date: today, as_request: true });
    if (s !== 200 && s !== 201) throw new Error(`create ${s} ${JSON.stringify(j)}`);
    ids[title] = j.data.id;
  }
  // 상태를 매번 정해 둔다 — A 미확인·시작 전 / B 확인함·진행대기. 컨펌자(요청자 자동) 없으면 owner 를 넣는다.
  for (const id of Object.values(ids)) {
    const [rv] = await q('SELECT COUNT(*) n FROM task_reviewers WHERE task_id=?', [id]);
    if (!Number(rv.n)) await api(owner.tok, 'POST', `/api/tasks/${id}/reviewers`, { user_id: owner.id });
  }
  await q("UPDATE tasks SET status='not_started', request_ack_at=NULL, due_date=? WHERE id=?", [today, ids[TA]]);
  await q("UPDATE tasks SET status='waiting', request_ack_at=NOW(), due_date=? WHERE id=?", [today, ids[TB]]);
  await q("UPDATE task_reviewers SET state='pending', is_client=0 WHERE task_id IN (?,?)", [ids[TA], ids[TB]]);
  return { A: ids[TA], B: ids[TB] };
}

// 제목 글자로 행을 찾아 앞자리 상태를 읽는다(표·폰 행·팝아웃 행 공통)
async function rowInfo(page, title) {
  return page.evaluate((title) => {
    const rows = [...document.querySelectorAll('[data-task-row],[data-testid=qtask-phone-row],[data-testid=task-popout-row]')]
      .filter((r) => r.getBoundingClientRect().height > 0 && r.textContent.includes(title));
    const r = rows[0];
    if (!r) return null;
    const hitOk = (el) => {
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      const q = el.getBoundingClientRect();
      const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return !!hit && (hit === el || el.contains(hit));
    };
    const ack = r.querySelector('[data-testid=task-row-ack]');
    const submit = r.querySelector('[data-testid=task-popout-submit-review]');
    const check = r.querySelector('[data-testid=task-row-check],[data-testid=task-popout-check]');
    const tt = r.querySelector('[data-testid=task-row-title],[data-row-title]');
    return { ack: !!ack, ackVisible: hitOk(ack), submit: !!submit, submitVisible: hitOk(submit), check: !!check, titleX: tt ? Math.round(tt.getBoundingClientRect().left) : null };
  }, title);
}
async function clickIn(page, title, testid) {
  return page.evaluate((title, testid) => {
    const r = [...document.querySelectorAll('[data-task-row],[data-testid=qtask-phone-row],[data-testid=task-popout-row]')]
      .find((x) => x.getBoundingClientRect().height > 0 && x.textContent.includes(title));
    const el = r && r.querySelector(`[data-testid=${testid}]`);
    if (!el) return false; el.click(); return true;
  }, title, testid);
}
const drawerOpen = (page) => page.evaluate(() => /[?&]task=\d/.test(location.search) || !!document.querySelector('[data-testid=task-action-section]'));

const SHOTS = process.env.SHOT_DIR || null;

async function run() {
  const results = [];
  let browser;
  try {
    const owner = await apiLogin('owner');
    const m1 = await apiLogin('member');
    ({ browser } = await b.launch());
    const VPS = [
      { name: 'phone', path: '/tasks', vp: { width: 390, height: 844, isMobile: true, hasTouch: true } },
      { name: 'tablet', path: '/tasks', vp: { width: 768, height: 1024 } },
      { name: 'desktop', path: '/tasks', vp: { width: 1440, height: 900 } },
      { name: 'popout', path: '/task-popout', vp: { width: 520, height: 820 } },
    ];
    const pick = process.env.ROWQUICK_VP;   // 한 폭만 다시 볼 때
    for (const v of VPS.filter((x) => !pick || x.name === pick)) {
      const ids = await ensureTasks(owner, m1);
      const page = await browser.newPage();
      await page.setViewport(v.vp);
      const fails = []; const notes = [];
      await page.goto(`${BASE}/dev-login#code=${devCode('member', v.path)}`, { waitUntil: 'domcontentloaded' });
      for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
      await b.sleep(3500);
      await b.dismissBlockers(page).catch(() => null);
      let A = null; let B = null;
      for (let i = 0; i < 30; i++) { A = await rowInfo(page, TA); B = await rowInfo(page, TB); if (A && B) break; await b.sleep(500); }
      if (!A || !B) { fails.push(`행 없음 A=${!!A} B=${!!B}`); results.push({ v: v.name, fails, notes }); await page.close(); continue; }
      // ①
      if (!A.ack || !A.ackVisible) fails.push(`① A 요청 확인 체크 ${A.ack}/${A.ackVisible}`);
      if (A.check) fails.push('① A 에 완료 체크가 있다');
      // ②
      if (!B.submit || !B.submitVisible) fails.push(`② B 보내기 아이콘 ${B.submit}/${B.submitVisible}`);
      // ⑤ 제목 좌측선 (데스크탑 표)
      if (v.name === 'desktop') {
        const xs = await page.evaluate(() => [...document.querySelectorAll('[data-task-row] [data-testid=task-row-title]')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => Math.round(e.getBoundingClientRect().left)));
        const set = [...new Set(xs)];
        notes.push(`제목 x ${set.join(',')} (A ${A.titleX} · B ${B.titleX})`);
        if (A.titleX !== B.titleX || !xs.includes(A.titleX) || set.length > 1) fails.push(`⑤ 제목 좌측선 어긋남 ${set.join(',')}`);
      }
      // ③ 바로 보내기 — 연타해도 한 번
      const submits = async () => Number((await q("SELECT COUNT(*) n FROM task_status_history WHERE task_id=? AND event_type='review_submit'", [ids.B]))[0].n);
      const statusB = async () => (await q('SELECT status FROM tasks WHERE id=?', [ids.B]))[0].status;
      const dialogUp = () => page.$('[data-testid=task-row-submit-dialog]').then((x) => !!x);
      const waitFor = async (f, n = 60) => { for (let i = 0; i < n; i++) { const x = await f(); if (x) return x; await b.sleep(200); } return null; };
      const n0 = await submits();
      await clickIn(page, TB, 'task-popout-submit-review');
      await clickIn(page, TB, 'task-popout-submit-review');
      const bar = await waitFor(() => page.evaluate(() => {
        const e = document.querySelector('[data-testid=task-row-submit-note-bar][data-kind=sent]');
        if (!e) return null; const q = e.getBoundingClientRect();
        const w = e.querySelector('[data-testid=task-row-submit-write]').getBoundingClientRect();
        const hit = document.elementFromPoint(w.left + w.width / 2, w.top + w.height / 2);
        return { text: e.textContent, ok: q.left >= 0 && q.right <= innerWidth + 1 && q.bottom <= innerHeight + 1 && !!hit && !!hit.closest('[data-testid=task-row-submit-write]') };
      }));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-quick-${v.name}-sent.png` });
      if (!bar || !bar.ok) fails.push(`③ «보냈습니다» 줄 ${JSON.stringify(bar)}`);
      if (await dialogUp()) fails.push('③ 확인창이 떴다');
      if (await drawerOpen(page)) fails.push('③ 상세 패널이 열렸다');
      await b.sleep(1200);
      if (await statusB() !== 'reviewing') fails.push(`③ 상태 ${await statusB()}`);
      const n1 = await submits();
      if (n1 - n0 !== 1) fails.push(`③ 확인요청 이력 ${n1 - n0}건(기대 1)`);
      const B2 = await waitFor(async () => { const x = await rowInfo(page, TB); return x && !x.submit ? x : null; });
      if (!B2) fails.push('③ 앞자리가 «확인 중» 으로 안 바뀜');
      // ④ 요청 확인
      const [before] = await q('SELECT request_ack_at FROM tasks WHERE id=?', [ids.A]);
      if (before.request_ack_at) fails.push('④ 대조 — 누르기 전 이미 확인됨');
      await clickIn(page, TA, 'task-row-ack');
      let after = null; let A2 = null;
      for (let i = 0; i < 20; i++) {
        [after] = await q('SELECT request_ack_at, status FROM tasks WHERE id=?', [ids.A]);
        A2 = await rowInfo(page, TA);
        if (after.request_ack_at && A2 && A2.submit) break; await b.sleep(300);
      }
      if (!after.request_ack_at) fails.push('④ 확인 시각 안 찍힘');
      if (!A2 || A2.ack || !A2.submit) fails.push(`④ 앞자리가 보내기로 안 바뀜 ${JSON.stringify(A2)}`);
      if (await drawerOpen(page)) fails.push('④ 상세 패널이 열렸다');
      // ⑥ 고객 컨펌자 — 확인창
      const reopen = async (client) => {
        await q("UPDATE tasks SET status='waiting' WHERE id=?", [ids.B]);
        await q('UPDATE task_reviewers SET is_client=? WHERE task_id=?', [client, ids.B]);
        await page.goto(`${BASE}${v.path}`, { waitUntil: 'domcontentloaded' }); await b.sleep(2500);
        await b.dismissBlockers(page).catch(() => null);
        if (!await waitFor(async () => { const x = await rowInfo(page, TB); return x && x.submit; }, 60)) fails.push('다시 연 목록에 보내기 아이콘 없음');
      };
      await reopen(1);
      await clickIn(page, TB, 'task-popout-submit-review');
      const dlg = await waitFor(() => page.evaluate(() => {
        const d = document.querySelector('[data-testid=task-row-submit-dialog]'); if (!d) return null;
        const n = d.querySelectorAll('[data-testid=task-row-submit-reviewers] li').length; if (!n) return null;
        return { n, area: !!d.querySelector('textarea') };
      }));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-quick-${v.name}-client.png` });
      if (!dlg || dlg.area) fails.push(`⑥ 고객 확인창 ${JSON.stringify(dlg)}`);
      await page.evaluate(() => { const btn = [...document.querySelectorAll('[aria-modal=true] button')].find((x) => /취소|Cancel/.test(x.textContent)); btn && btn.click(); });
      await b.sleep(500);
      if (await dialogUp()) fails.push('⑥ [취소] 로 안 닫힘');
      if (await statusB() !== 'waiting') fails.push(`⑥ 취소했는데 ${await statusB()}`);
      // ⑦ 남길 말 쓰기
      await reopen(0);
      await clickIn(page, TB, 'task-popout-submit-review');
      if (!await waitFor(() => page.$('[data-testid=task-row-submit-write]'))) fails.push('⑦ [남길 말 쓰기] 없음');
      await page.evaluate(() => { const e = document.querySelector('[data-testid=task-row-submit-write]'); if (e) e.click(); });
      const wrote = await waitFor(() => page.evaluate(() => document.activeElement?.dataset?.testid === 'task-comment-input'
        && [...document.querySelectorAll('[data-thread-event]')].some((e) => /확인 요청을 보냈습니다|sent this for review/.test(e.textContent))), 40);
      await b.sleep(400);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-quick-${v.name}-after.png` });
      if (!wrote) fails.push(`⑦ 댓글 칸 포커스·행동 줄 ${await page.evaluate(() => `${document.activeElement?.dataset?.testid} / ${[...document.querySelectorAll('[data-thread-event]')].map((e) => e.textContent).join(' | ')}`)}`);
      // ⑧ 상세가 열린 채 — 표와 상세가 같이 보이는 폭에서만
      if (v.name === 'desktop') {
        await q("UPDATE tasks SET status='waiting' WHERE id=?", [ids.B]);
        await page.goto(`${BASE}/tasks?task=${ids.B}`, { waitUntil: 'domcontentloaded' }); await b.sleep(3500);
        await waitFor(async () => { const x = await rowInfo(page, TB); return x && x.submit; }, 40);
        if (!await waitFor(() => page.$('[data-testid=task-footer-submit]'), 40)) fails.push('⑧ 상세가 안 읽힘');
        const n2 = await submits();
        if (!await clickIn(page, TB, 'task-popout-submit-review')) fails.push('⑧ 아이콘 없음');
        await b.sleep(2500);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/row-quick-open.png` });
        if (await statusB() !== 'reviewing' || await submits() - n2 !== 1 || await dialogUp()) fails.push(`⑧ 상세가 안 보냄 ${await statusB()} +${await submits() - n2}`);
      }
      results.push({ v: v.name, fails, notes });
      await page.close();
    }
  } catch (e) {
    results.push({ v: '실행', fails: [String(e && e.stack || e).slice(0, 400)], notes: [] });
  } finally {
    if (browser) await browser.close().catch(() => null);
  }
  return results.map((r) => ({ name: r.v, fail: r.fails.length ? 1 : 0, details: [...r.notes, ...r.fails.map((f) => 'FAIL ' + f)] }));
}

module.exports = { run, name: 'canary-task-row-quick' };

if (require.main === module) {
  run().then(async (results) => {
    await sequelize.close().catch(() => null);
    let fail = 0;
    for (const r of results) { fail += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' · ')}`); }
    console.log(`\n${results.length - fail}/${results.length} 통과`);
    process.exit(fail ? 1 : 0);
  }).catch((e) => { console.error(e); process.exit(2); });
}
