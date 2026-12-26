// canary-cue-tasks — Cue 대화의 업무 목록 카드 (2026-12-26 · P1-A · docs/CUSTOMER_AI_OUTCOME_PLAN.md 6장)
//   저장된 대화를 DB 에 만들어 연다(AI 호출 0). 재는 것: ① 폰 375×667 첫 화면에 «7개 전부 추가» 가 실제로 눌리는 자리에 있다
//   ② 줄이 한 줄로 들어간다 · 모자란 목록은 «N개 중 k개» ③ 누르면 그 자리가 «지금 상태» · 맨 위 한 줄 ④ 업무 하나 카드도 접혀 추가 단추가 첫 화면
//   ⑤ 다른 곳에서 완료하면 새로고침 없이 바뀐다 ⑥ 줄을 누르면 업무가 열린다
//   ⑦ 채팅·메일 오른쪽 패널의 Cue 탭이 대화를 한두 번만 읽는다(끝없이 다시 읽어 429 로 추가까지 막혔던 자리 · 2026-12-26). 만든 것은 지운다. KEEP=1 이면 마지막 폭 것을 남긴다.
require('./lib/mem-slot');
const path = require('path');
const BE = path.join(__dirname, '../../dev-backend');
const nm = (m) => require(path.join(BE, 'node_modules', m));
nm('dotenv').config({ path: path.join(BE, '.env'), quiet: true });
const b = require('./lib/browser');
const jwt = nm('jsonwebtoken');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const BIZ = 6; const OWNER = { email: 'owner@test.planq.kr', password: process.env.E2E_OWNER_PASSWORD || 'Test1234!' };
const VPS = [
  { key: '폰 375×667', phone: true, vp: { width: 375, height: 667, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 820', vp: { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const TITLES = ['목표와 대상 회사 정하기', '제휴 조건 초안 쓰기', '수수료 구조 정하기', '소개 자료 만들기', '후보 회사 10곳 찾기', '첫 연락 메일 쓰기', '첫 미팅 잡기'];
const hit = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return { ok: false, why: '없음' };
  const r = el.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { ok: r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && !!at && (at === el || el.contains(at)), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: window.innerHeight, at: at && (at.getAttribute('data-testid') || at.tagName) };
}, sel);

async function run() {
  const results = []; const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  const M = require(path.join(BE, 'models')); const tools = require(path.join(BE, 'services/cue_tools'));
  const user = await M.User.findOne({ where: { email: OWNER.email } }); const p = await tools.principalOf(user.id, BIZ, null);
  const mem = await M.User.findOne({ where: { email: 'member1@test.planq.kr' } });
  const call = (name, a) => ({ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(a) } });
  const propose = async (q, c) => (await tools.converse({ p, messages: [{ role: 'user', content: q }], callLLM: async () => ({ content: '정리했어요.', tool_calls: [c], model: 'fake' }), llmOpts: { purpose: 'kb_answer' } })).proposals;
  const threads = []; const tasks = new Set(); const { browser } = await b.launch();
  const seed = async (q, a, proposals) => {
    const th = await M.CueThread.create({ user_id: user.id, kind: 'workspace', business_id: BIZ, surface: 'drawer', title: `[확인용] ${q}`.slice(0, 60), turn_count: 1, last_turn_at: new Date(Date.now() + 1000) }); threads.push(th.id);
    const t = await M.CueTurn.create({ thread_id: th.id, user_id: user.id, business_id: BIZ, q, a, actions: proposals.map((x) => ({ proposal: x, status: 'pending' })) }); return { th, t };
  };
  const openDrawer = async (page) => {
    await b.goto(page, '/dashboard'); await b.dismissBlockers(page);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:open-tool', { detail: { tool: 'qhelper' } }))); await sleep(1500);
    if (await page.$('[data-testid="qhelper-tab-cue"][aria-selected="false"]')) { await page.click('[data-testid="qhelper-tab-cue"]'); }
    await sleep(1800);
  };
  try {
    // ⑦ 오른쪽 패널 — 가만히 둔 5초 동안 같은 대화를 다시 읽지 않는다
    if (!process.env.SKIP_PANEL) {
      const cp = await M.ConversationParticipant.findOne({ where: { user_id: user.id }, include: [{ model: M.Conversation, required: true, where: { business_id: BIZ, status: 'active' } }], order: [['id', 'DESC']] });
      const mt = await M.EmailThread.findOne({ where: { business_id: BIZ, status: 'open' }, order: [['id', 'DESC']] });
      for (const [key, url, tab] of [['채팅', cp && `/talk?conv=${cp.conversation_id}`, 'qtalk-panel-tab-cue'], ['메일', mt && `/mail?thread=${mt.id}`, 'qmail-panel-tab-cue']]) {
        const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(VPS[2].vp);
        let n = 0; page.on('request', (r) => { if (r.url().includes('/api/cue/threads/by-subject')) n += 1; });
        await b.login(page, OWNER); await b.goto(page, url || '/talk'); await b.dismissBlockers(page); await sleep(3500);
        const tabOn = await page.evaluate((id) => { const e = document.querySelector(`[data-testid="${id}"]`); if (e) e.click(); return !!e; }, tab); await sleep(2500);
        const first = n; await sleep(5000);
        push(`${key} 패널 Cue 탭 — 처음 1~3번 읽고 가만히 둔 5초 동안 0번`, tabOn && first >= 1 && first <= 3 && n === first, JSON.stringify({ url, tabOn, first, after: n - first }));
        await ctx.close();
      }
    }
    for (const v of VPS) {
      const stamp = Date.now().toString(36).slice(-4);
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); await page.setViewport(v.vp); page.setDefaultTimeout(30000);
      await b.login(page, OWNER);
      const shot = (n) => (process.env.SHOT_DIR ? page.screenshot({ path: path.join(process.env.SHOT_DIR, `cue-tasks-${v.vp.width}-${n}.png`) }) : null);
      // 하나짜리 카드
      const one = await propose('소개 자료 업무 만들어 줘', call('create_task', { title: `[확인용] 소개 자료 만들기 ${stamp}`, description: '10쪽 안팎으로 정리', due_date: '2027-01-12' }));
      await seed('소개 자료 업무 만들어 줘', '업무 카드를 만들었어요.', one); await openDrawer(page);
      const btn1 = await page.evaluate(() => { const s = document.querySelector('[data-testid="cue-action-slot"]'); const el = s && [...s.querySelectorAll('button')].find((x) => /추가|만들기/.test(x.innerText) && !/더 보기/.test(x.innerText)); if (el) el.setAttribute('data-pq-one', '1'); return !!el; });
      const h1 = await hit(page, '[data-pq-one]'); await shot('one');
      if (v.phone) { push(`${v.key} · 업무 하나 카드 — 추가 단추가 첫 화면`, btn1 && h1.ok, JSON.stringify(h1)); push(`${v.key} · 나머지 칸은 «더 보기» 로 접힌다`, !!(await page.$('[data-testid="cue-action-more"]')), ''); } else push(`${v.key} · 넓은 화면은 접지 않는다`, !(await page.$('[data-testid="cue-action-more"]')), '');
      // 목록 카드(부탁 9 · 담김 7)
      const list = await propose('업무 9개 만들어 줘', call('create_task_list', { requested_count: 9, goal: '파트너십 준비', tasks: TITLES.map((t, i) => ({ title: `[확인용] ${t} ${stamp}`, ...(i === 3 ? { assignee_user_id: mem.id } : {}), ...(i % 2 ? {} : { due_date: `2027-01-${String(5 + i).padStart(2, '0')}`, due_suggested: true }), ...(i === 0 ? { done_criteria: '대상 회사 10곳 표' } : {}) })) }));
      const { th, t } = await seed('파트너십 준비를 업무 9개로 만들어 줘', '업무 목록으로 정리했어요.', list); await openDrawer(page);
      const h2 = await hit(page, '[data-testid="cue-task-batch-add"]'); await shot('list');
      push(`${v.key} · «전부 추가» 단추가 첫 화면에 눌리는 자리로`, h2.ok, JSON.stringify(h2));
      const m = await page.evaluate(() => { const rows = [...document.querySelectorAll('[data-testid="ai-candidate-row"]')].map((r) => r.getBoundingClientRect()); const d = document.querySelector('[data-testid="qhelper-drawer"]'); return { n: rows.length, max: Math.round(Math.max(...rows.map((r) => r.height))), over: d.scrollWidth - d.clientWidth, miss: (document.querySelector('[data-testid="cue-task-batch-missing"]') || {}).innerText || '', titleW: Math.round(document.querySelector('[data-testid="ai-candidate-row"] input:not([type=checkbox])').getBoundingClientRect().width), sug: document.querySelectorAll('[data-testid="ai-due-suggested"]').length }; });
      push(`${v.key} · 줄 7개가 한 줄씩 · 옆으로 안 넘친다`, m.n === 7 && m.max <= 48 && m.over <= 0 && m.titleW >= 90, JSON.stringify(m));
      push(`${v.key} · «9개 중 7개만 담겼어요 [나머지 담기]» · 제안 날짜 표시`, /9개 중 7개만/.test(m.miss) && /나머지 담기/.test(m.miss) && m.sug === 4, JSON.stringify(m));
      await page.click('[data-testid="ai-row-more"]'); await sleep(400); await shot('open');
      push(`${v.key} · 펼치면 «담당자에게 보이는 글» 과 완료 기준`, await page.evaluate(() => { const s = document.querySelector('[data-testid="ai-candidate-row"]'); return /담당자에게 보이는 글/.test(s.innerText) && [...s.querySelectorAll('textarea')].some((x) => x.value.includes('10곳 표')); }), '');
      await page.click('[data-testid="cue-task-batch-goal"]'); await page.type('[data-testid="cue-task-batch-goal"]', '!'); await sleep(1200);
      push(`${v.key} · 고친 목표가 저장된다`, (await M.CueTurn.findByPk(t.id)).actions[0].proposal.goal.includes('!'), '');
      await page.click('[data-testid="cue-task-batch-add"]'); await page.waitForSelector('[data-testid="cue-task-state-row"]', { timeout: 25000 }).catch(() => null); await sleep(500);
      const act = (await M.CueTurn.findByPk(t.id)).actions[0]; (act.created_ids || []).forEach((x) => tasks.add(x));
      const st = () => page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-testid="cue-task-state-row"]')].map((r) => ({ id: Number(r.dataset.taskId), s: r.dataset.status, t: r.innerText.replace(/\n/g, ' ') })), top: (document.querySelector('[data-testid="cue-tasks-summary"]') || {}).innerText || '' }));
      let s = await st(); push(`${v.key} · 만든 뒤 그 자리가 지금 상태 · 번호 7개 저장`, s.rows.length === 7 && act.created_ids?.length === 7 && /7개 중/.test(s.top), JSON.stringify({ n: s.rows.length, top: s.top }));
      const doneId = act.created_ids?.[0];
      const r = await fetch(`http://127.0.0.1:3003/api/tasks/${doneId}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '5m' })}`, 'X-Workspace-Id': String(BIZ), 'Content-Type': 'application/json' }, body: '{}' }); await sleep(3000);
      s = await st(); await shot('state'); const db = await M.Task.findAll({ where: { id: act.created_ids || [] } });
      push(`${v.key} · 다른 곳에서 완료 → 새로고침 없이 «완료 1»`, r.ok && /완료 1/.test(s.top), JSON.stringify({ http: r.status, top: s.top }));
      push(`${v.key} · 화면 상태 = DB ${db.length}건 일치`, db.length === 7 && db.every((x) => s.rows.find((y) => y.id === x.id)?.s === x.status), JSON.stringify(s.rows.slice(0, 2)));
      // 첫 줄은 폰에서 위로 밀려 있다 — 가운데로 올려 실제로 눌리는 자리인지 보고 누른다(안 그러면 다른 것을 누르고 «안 간다» 로 읽힌다)
      const rowSel = `[data-testid="cue-task-state-row"][data-task-id="${doneId}"]`; await page.$eval(rowSel, (e) => e.scrollIntoView({ block: 'center' })); await sleep(300);
      const h3 = await hit(page, rowSel); push(`${v.key} · 상태 줄이 눌리는 자리에 있다`, h3.ok, JSON.stringify(h3)); await page.click(rowSel); await sleep(2500);
      push(`${v.key} · 줄을 누르면 그 업무로 간다`, await page.evaluate((id) => (window.location.href.includes(`task=${id}`) || !!document.querySelector('[data-testid="task-detail-header"]')) && !document.querySelector('[data-testid="cue-task-state-row"]')?.checkVisibility?.({ checkVisibilityCSS: true }) , doneId), await page.evaluate(() => window.location.pathname + window.location.search));
      if (process.env.KEEP && v === VPS[VPS.length - 1]) { threads.splice(threads.indexOf(th.id), 1); (act.created_ids || []).forEach((x) => tasks.delete(x)); }
      await ctx.close();
    }
  } finally {
    await browser.close().catch(() => {});
    if (tasks.size) { const ids = [...tasks]; for (const m of ['TaskReviewer', 'TaskStatusHistory', 'TaskComment', 'TaskWatcher']) if (M[m]) await M[m].destroy({ where: { task_id: ids } }).catch(() => {}); await M.Task.destroy({ where: { id: ids } }); }
    if (threads.length) { await M.CueTurn.destroy({ where: { thread_id: threads } }); await M.CueThread.destroy({ where: { id: threads } }); }
  }
  return results;
}
module.exports = { name: 'Cue 업무 목록 · 지금 상태 (2026-12-26 P1-A)', run };
