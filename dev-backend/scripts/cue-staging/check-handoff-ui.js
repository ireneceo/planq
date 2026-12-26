// «Cue 에게 맡기기» 창 하나 — 둘째 선택지 «Cue 에이전트» (docs/CUE_UNIFY_DESIGN.md 5-3 · 6절 5단계) · 스테이징 DB 에서만 · 외부 발송·AI 호출 없음
//   준비: cue-staging.sh restore → start branch CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6 → node dev-backend/scripts/cue-staging/web.js
//   사용: DOTENV_CONFIG_PATH=<스테이징>/env.branch node -r dotenv/config scripts/cue-staging/check-handoff-ui.js <flow|member|candidate|widths|off> [사진 폴더] [widths 언어 ko|en]
//     (갈래마다 제 업무·브라우저를 쓴다. flow·member·candidate·off 는 1분 안쪽)
'use strict';
const { sequelize } = require('../../config/database');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const API = 'http://127.0.0.1:3013';
const WEB = 'http://localhost:3017';
const PART = process.argv[2]; const SHOTS = process.argv[3] || null;
let pass = 0; let fail = 0; let limited = 0;   // 요청 한도(429)에 걸리면 빨강이 화면 탓인지 못 가른다 — 끝에 같이 적는다
const ok = (n, c, x = '') => { if (c) { pass += 1; console.log(`✓ ${n}`); } else { fail += 1; console.log(`✗ ${n} — ${x}`); } };
const q1 = async (s, r) => (await sequelize.query(s, { replacements: r }))[0][0] || {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T = (k) => `[data-testid="${k}"]`;
const until = async (f, ms = 8000) => { const e = Date.now() + ms; let v; do { v = await f(); if (v) return v; await sleep(250); } while (Date.now() < e); return v; };

async function call(tok, method, path, body, ws = 6) {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': String(ws), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return { tok: r.j.data.access_token || r.j.data.accessToken || r.j.data.token, id: r.j.data.user.id, email };
}
const mkTask = async (u, title, assignee, ws = 6) => {
  const r = await call(u.tok, 'POST', '/api/tasks', { business_id: ws, title, assignee_id: assignee }, ws);
  if (!r.j?.data?.id) throw new Error(`task ${r.s} ${JSON.stringify(r.j).slice(0, 160)}`);
  return r.j.data.id;
};
// 연결된 PC 한 대 — 화면이 보는 것은 «회수 안 된 기기 있음» 뿐이라 줄로 심는다(연결 절차는 check-stage4-ui 가 잰다)
async function setDevice(userId, on) {
  const Device = require('../../models/CueAgentDevice'); const { AgentGrant } = require('../../models');
  await Device.update({ revoked_at: new Date() }, { where: { user_id: userId, business_id: 6, revoked_at: null } });
  if (!on) return;
  const g = await AgentGrant.create({ user_id: userId, business_id: 6, client_id: 'check-handoff-ui', provider: 'local', scopes: ['tasks:read', 'cue_agent:write'] });
  await Device.create({ business_id: 6, user_id: userId, grant_id: g.id, label: '[확인용] PC', platform: 'mac', last_seen_at: new Date() });
}

async function open(email, { w = 1440, lang = 'ko', ws = 6 } = {}) {
  // 앞 갈래가 남긴 워크스페이스·언어를 믿지 않는다 — 열 때마다 스스로 맞춘다
  await sequelize.query('UPDATE users SET active_business_id=?, language=? WHERE email=?', { replacements: [ws, lang, email] });
  process.env.E2E_BASE = WEB;
  const lib = require('../../../scripts/e2e/lib/browser');
  const { browser, page } = await lib.launch();
  const errs = []; const cue = [];
  page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 160)));
  page.on('response', (r) => { if (r.status() === 429) limited += 1; });
  page.on('request', (r) => { const u = r.url(); if (u.includes('/api/cue-agent/') || u.includes('cueagent.json') || /CueHandoffWithAgent/.test(u)) cue.push(u); });
  const size = (n) => page.setViewport({ width: n, height: n < 500 ? 844 : 900, isMobile: n < 1000, hasTouch: n < 1000 });
  await size(w);
  await lib.login(page, { email, password: PASSWORD });
  await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang);
  const has = (s, ms = 12000) => page.waitForSelector(s, { timeout: ms, visible: true }).then(() => true).catch(() => false);
  const text = (s) => page.$eval(s, (e) => e.innerText).catch(() => '');
  const tap = (s) => page.evaluate((x) => { const e = document.querySelector(x); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, s);
  const state = () => page.evaluate(() => {
    const g = (k) => document.querySelector(`[data-testid="${k}"]`); const d = g('cue-handoff-dialog'); if (!d) return null;
    const row = (k) => { const e = g(k); if (!e) return null; const i = e.querySelector('input'); return { on: i.checked, off: i.disabled, text: e.innerText }; };
    return { cue: row('cue-handoff-who-cue'), agent: row('cue-handoff-who-agent'), submitOff: g('cue-handoff-submit')?.disabled,
      kinds: [...d.querySelectorAll('input[name="cue-handoff-kind"]')].map((i) => ({ k: i.dataset.testid.replace('cue-handoff-', ''), on: i.checked, off: i.disabled })) };
  });
  const detail = async (id) => {
    await page.goto(`${WEB}/tasks?task=${id}`, { waitUntil: 'domcontentloaded' });
    await has(T('task-detail-meta-toggle') + ',' + T('detail-cue-handoff')); await sleep(300);
    if (!(await has(T('detail-cue-handoff'), 1500))) await tap(T('task-detail-meta-toggle'));   // 폰은 «상세 정보» 가 접혀 있다
    if (!(await has(T('detail-cue-handoff')))) return null;
    await sleep(400); await tap(T('detail-cue-handoff'));
    await has(T('cue-handoff-dialog')); await sleep(200);
    return state();
  };
  return { browser, page, errs, cue, size, has, text, tap, state, detail };
}
const jobOf = (id) => q1('SELECT id, status, instruction, instruction_template t, candidate_id c, run_as_user_id u FROM cue_agent_jobs WHERE task_id=? ORDER BY id DESC LIMIT 1', [id]);
const cueIdOf = async () => Number((await q1('SELECT cue_user_id c FROM businesses WHERE id=6')).c);

const parts = {
  async flow() {
    await require('./seed-agent')(); const o = await login('owner@test.planq.kr'); const m = await q1("SELECT id FROM users WHERE email='member1@test.planq.kr'");
    const tag = `hf${Date.now() % 1e6}`;
    const mine = await mkTask(o, `[확인용] ${tag} 내 업무`, o.id); const theirs = await mkTask(o, `[확인용] ${tag} 남의 업무`, m.id); const toCue = await mkTask(o, `[확인용] ${tag} Cue 로`, o.id);
    await call(o.tok, 'PUT', `/api/tasks/by-business/6/${toCue}`, { description: '[확인용] 요약할 내용 한 줄' });
    await setDevice(o.id, false);
    const b = await open(o.email);
    let s = await b.detail(mine);
    ok('PC 없음 — 선택지 둘 · Cue 가 골라져 있음', s?.cue?.on && s?.agent && !s.agent.on, JSON.stringify(s));
    ok('PC 없음 — 에이전트 흐리게 + 까닭·[연결하기]', s?.agent?.off && s.agent.text.includes('PC 연결이 필요해요') && s.agent.text.includes('연결하기'), s?.agent?.text);
    ok('Cue 종류 넷 · 대화 없는 답장은 못 고름', s?.kinds.length === 4 && s.kinds.find((k) => k.k === 'draft_reply').off, JSON.stringify(s?.kinds));
    await b.tap(T('cue-handoff-connect'));
    ok('[연결하기] → 연결된 AI 앱', await until(() => b.page.url().includes('/profile/integrations?focus=ai')) && await b.has(T('connected-ai-apps')), b.page.url());
    await setDevice(o.id, true);
    // 업무 목록 줄 메뉴에서
    await b.page.goto(`${WEB}/tasks?tab=all`, { waitUntil: 'domcontentloaded' });
    await b.has('input[placeholder="업무 검색..."]');
    for (const i of await b.page.$$('input[placeholder="업무 검색..."]')) if (await i.boundingBox()) { await i.click(); await i.type(`${tag} 내`); break; }
    await sleep(1200);
    const menu = await b.page.evaluate(() => { const h = [...document.querySelectorAll('button[aria-label="업무 액션 메뉴"]')]; if (h[0]) { h[0].scrollIntoView({ block: 'center' }); h[0].click(); } return h.length; });
    const inMenu = await b.has(T('row-cue-delegate'), 4000);
    if (inMenu) { await b.tap(T('row-cue-delegate')); await b.has(T('cue-handoff-dialog')); await sleep(200); s = await b.state(); } else s = null;
    ok('목록 줄 메뉴 → 같은 창 · 둘 다 고를 수 있음', s?.cue && !s.cue.off && s?.agent && !s.agent.off, `메뉴 ${menu} ${JSON.stringify(s)}`);
    ok('설명 — 담당자 그대로·승인한 것만·무엇이 줄어드나', /내가 승인한 것만/.test(s?.agent?.text) && /담당자는 그대로 나/.test(s.agent.text) && /내 PC 의 API 키로 처리해요 · PlanQ 사용량 0/.test(s.agent.text), s?.agent?.text);
    await b.tap(`${T('cue-handoff-who-agent')} input`); await sleep(150); s = await b.state();
    ok('에이전트를 고르면 종류가 그쪽 것으로', s?.agent.on && !s.cue.on && s.kinds.map((k) => k.k).join() === 'do_task,summarize,draft_reply' && s.kinds[0].on, JSON.stringify(s?.kinds));
    await b.page.type('#cue-handoff-text', '[확인용] 짧게'); await b.tap(T('cue-handoff-submit'));
    ok('맡김 안내', await b.has(T('cue-handoff-done')) && (await b.text(T('cue-handoff-done'))).includes('Cue 에게 맡겼어요'), await b.text(T('cue-handoff-done')));
    const j = await jobOf(mine);
    ok('일감 1 · 틀·지시 그대로 · 담당자 그대로 나', j.t === 'do_task' && j.instruction === '[확인용] 짧게' && Number(j.u) === o.id && Number((await q1('SELECT assignee_id a FROM tasks WHERE id=?', [mine])).a) === o.id, JSON.stringify(j));
    await b.tap(T('cue-handoff-open-room'));
    ok('[Cue 방에서 보기] → 그 카드', await until(() => b.page.url().includes(`job=${j.id}`)) && await b.has(T('cue-room')), b.page.url());
    s = await b.detail(mine);
    ok('이미 맡긴 업무 — 에이전트 흐리게 + 까닭', s?.agent?.off && s.agent.text.includes('이미 맡긴 일'), s?.agent?.text);
    ok('상세 맡긴 일 칸 · 단추 하나만 문', (await b.text(T('task-detail-cue'))).includes('Cue 에게 맡긴 일') && !(await b.page.$(T('task-detail-cue-delegate'))), await b.text(T('task-detail-cue')));
    s = await b.detail(theirs);
    ok('남의 업무 — 에이전트 흐리게 + 까닭 · Cue 는 됨', s?.agent?.off && s.agent.text.includes('내가 담당인 업무만') && s.cue.on && !s.submitOff, JSON.stringify(s));
    s = await b.detail(toCue); await b.tap(T('cue-handoff-submit'));
    ok('Cue 로 맡기면 담당이 Cue · 일감 0', await until(async () => Number((await q1('SELECT assignee_id a FROM tasks WHERE id=?', [toCue])).a) === await cueIdOf()) && !(await jobOf(toCue)).id, await b.text(T('cue-handoff-error')));
    ok('화면 오류 0', !b.errs.length, b.errs.join()); ok('대조군 — 켜진 곳은 Cue 요청 있음', b.cue.length > 0);
    await b.browser.close();
  },
  async member() {
    await require('./seed-agent')(); const o = await login('owner@test.planq.kr'); const m = await login('member1@test.planq.kr');
    const t = await mkTask(o, `[확인용] hf 멤버 담당 ${Date.now() % 1e6}`, m.id);
    await setDevice(m.id, true);
    const b = await open(m.email);
    let s = await b.detail(t);
    ok('담당자를 못 바꾸는 멤버 — Cue 흐리게 + 까닭 · 에이전트가 골라져 있음', s?.cue?.off && s.cue.text.includes('담당자를 바꿀 수 있는 사람') && s.agent?.on && !s.submitOff, JSON.stringify(s));
    await b.tap(T('cue-handoff-submit')); await b.has(T('cue-handoff-done'));
    const j = await jobOf(t); ok('일감이 그 멤버로', Number(j.u) === m.id && j.t === 'do_task' && j.instruction === null, JSON.stringify(j));
    // 화면을 연 뒤 서버 조건이 바뀌면 — 서버 답을 그대로 옮긴다
    const t2 = await mkTask(o, `[확인용] hf 기밀 ${Date.now() % 1e6}`, m.id); s = await b.detail(t2);
    await sequelize.query("UPDATE tasks SET security_level='confidential' WHERE id=?", { replacements: [t2] });
    await b.tap(T('cue-handoff-submit')); await b.has(T('cue-handoff-error'), 6000);
    ok('서버 거절 → 까닭 그대로 · 일감 0', (await b.text(T('cue-handoff-error'))).includes('지금은 맡길 수 없는 업무') && !(await jobOf(t2)).id, await b.text(T('cue-handoff-error')));
    ok('화면 오류 0', !b.errs.length, b.errs.join());
    await b.browser.close();
  },
  async candidate() {
    await require('./seed-agent')(); const o = await login('owner@test.planq.kr'); await setDevice(o.id, true);
    const b = await open(o.email); const n = async () => Number((await q1('SELECT COUNT(*) n FROM tasks WHERE business_id=6')).n);
    await b.page.goto(`${WEB}/inbox?seg=candidates`, { waitUntil: 'domcontentloaded' });
    ok('후보 카드 [Cue 에게 맡기기] 한 개씩', await b.has(T('candidate-cue-handoff'), 15000) && !(await b.page.$(T('candidate-cue-delegate'))));
    await sleep(800); const t0 = await n(); await b.tap(T('candidate-cue-handoff')); await b.has(T('cue-handoff-dialog')); let s = await b.state();
    const title = (await b.text(T('cue-handoff-dialog'))).split('\n')[0].replace(/[«»]/g, '');
    ok('후보 창 — 제목·선택지 둘·담당 나로 둔다', title.length > 1 && s?.cue && s?.agent && !s.agent.off && s.agent.text.includes('업무로 만들고 담당자는 나로'), JSON.stringify(s));
    await b.page.keyboard.press('Escape'); await sleep(800); ok('닫으면 업무 0', (await n()) === t0, `${t0}→${await n()}`);
    await b.tap(T('candidate-cue-handoff')); await b.has(T('cue-handoff-dialog')); await b.tap(`${T('cue-handoff-who-agent')} input`); await sleep(150); s = await b.state();
    ok('후보 종류 첫 줄 = 후보에서 처리하기', s?.kinds[0]?.k === 'from_candidate' && s.kinds[0].on, JSON.stringify(s?.kinds));
    await b.tap(T('cue-handoff-submit')); const done = await b.has(T('cue-handoff-done'));
    const j = await q1('SELECT j.id, j.instruction_template t, j.candidate_id c, k.assignee_id a, d.registered_task_id r, j.task_id k FROM cue_agent_jobs j JOIN tasks k ON k.id=j.task_id JOIN task_candidates d ON d.id=j.candidate_id ORDER BY j.id DESC LIMIT 1');
    ok('업무 +1 · 후보에 이어진 일감 · 담당 나', done && (await n()) === t0 + 1 && j.t === 'from_candidate' && Number(j.a) === o.id && Number(j.r) === Number(j.k), JSON.stringify(j));
    ok('화면 오류 0', !b.errs.length, b.errs.join());
    await b.browser.close();
  },
  async widths() {
    await require('./seed-agent')(); const o = await login('owner@test.planq.kr'); await setDevice(o.id, true); const t = await mkTask(o, `[확인용] hf 폭 ${Date.now() % 1e6}`, o.id);
    for (const lang of (process.argv[4] ? [process.argv[4]] : ['ko', 'en'])) {
      const b = await open(o.email, { lang });
      for (const w of [390, 768, 1440]) {
        await b.size(w); const s = await b.detail(t);
        if (s) { await b.tap(`${T('cue-handoff-who-agent')} input`); await sleep(200); }
        const v = await b.page.evaluate(() => ['cue-handoff-who-cue', 'cue-handoff-who-agent', 'cue-handoff-submit'].map((k) => {
          const e = document.querySelector(`[data-testid="${k}"]`); if (!e) return `${k} 없음`; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
          const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.left < 0 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1) return `${k} 넘침`; return h && (e === h || e.contains(h)) ? null : `${k} 가려짐`;
        }).filter(Boolean));
        const body = await b.text(T('cue-handoff-dialog'));
        ok(`${lang} ${w} 창 — 보임·안 넘침`, !!s && !v.length, `${!!s} ${v.join()}`);
        ok(`${lang} ${w} 문구 언어`, lang === 'ko' ? body.includes('Cue 에이전트') : body.includes('Cue agent') && !/[가-힣]/.test(body.replace(/«[^»]*»/g, '')), body.slice(0, 200));
        if (SHOTS) await b.page.screenshot({ path: `${SHOTS}/handoff-${lang}-${w}.png` });
        await b.page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' }); await b.has(T('cue-panel')); await sleep(700);
        const all = await b.text('body');
        ok(`${lang} ${w} 방·패널 — 이름 Cue · 옛 이름 0`, all.includes(lang === 'ko' ? 'Cue 에이전트' : 'Cue agent') && !/(^|[^가-힣])내 AI(?! ?(앱|비서))|[Mm]y AI(?! apps)|Cue · (내 PC|My PC)|Cue 작업 중|Cue working/.test(all), (all.match(/Cue[^\n]{0,20}/g) || []).join(' | '));
        if (SHOTS) await b.page.screenshot({ path: `${SHOTS}/room-${lang}-${w}.png` });
      }
      ok(`${lang} 화면 오류 0`, !b.errs.length, b.errs.join());
      await b.browser.close();
    }
  },
  async off() {
    // 꺼진 워크스페이스(ws7)의 대표 — 창은 Cue 하나, «Cue 에이전트» 문구·요청·조각 0 / 고객 — 문 자체가 없다
    await require('./seed-agent')(); const o = await login('owner@test.planq.kr');
    const t = await mkTask(o, '[확인용] hf 꺼진 곳', o.id, 7);
    let b = await open(o.email, { ws: 7 }); let s = await b.detail(t);
    ok('꺼진 곳 — 선택지 Cue 하나', s?.cue?.on && !s.agent, JSON.stringify(s));
    const seen = [];
    if (/Cue 에이전트/.test(await b.text('body'))) seen.push('창');
    for (const p of ['/tasks', '/talk?cue=1', '/inbox', '/profile/integrations', '/dashboard']) { await b.page.goto(WEB + p, { waitUntil: 'domcontentloaded' }); await sleep(2000); const x = await b.text('body'); if (x.length < 80) seen.push(`${p} 빈 화면`); if (/Cue 에이전트/.test(x)) seen.push(`${p}: ${x.match(/.{0,15}Cue 에이전트.{0,20}/)[0]}`); }
    ok('꺼진 곳 — «Cue 에이전트» 문구 0', !seen.length, seen.join(' / ')); ok('꺼진 곳 — 요청·번역·조각 0', !b.cue.length, b.cue.slice(0, 3).join());
    await b.browser.close();
    b = await open('client@test.planq.kr'); const c = [];
    for (const p of ['/tasks', '/talk?cue=1', '/dashboard']) { await b.page.goto(WEB + p, { waitUntil: 'domcontentloaded' }); await sleep(2000); const x = await b.text('body'); if (x.length < 80) c.push(`${p} 빈 화면`); if (/Cue 에이전트|에게 맡기기/.test(x) || await b.page.$('[data-testid*="cue-handoff"],[data-testid^="cue-"]')) c.push(p); }
    ok('고객 — «Cue 에이전트»·맡기기 문 0', !c.length, c.join(' / ')); ok('고객 — 요청·번역 0', !b.cue.length, b.cue.slice(0, 3).join());
    await b.browser.close();
  },
};

(async () => {
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== 'planq_cue_staging_db') throw new Error(`DB ${db.d} — 스테이징에서만`);
  if (!parts[PART]) throw new Error(`갈래: ${Object.keys(parts).join('|')}`);
  await parts[PART]();
  await sequelize.query("UPDATE users SET active_business_id=6, language='ko' WHERE email IN ('owner@test.planq.kr','member1@test.planq.kr')");
  console.log(`\n[${PART}] ${pass} 통과 · ${fail} 실패${limited ? ` · 요청 한도(429) ${limited}번 — 빨강이면 1분 뒤 다시` : ''}`);
  await sequelize.close(); process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error(e); await sequelize.close().catch(() => {}); process.exit(2); });
