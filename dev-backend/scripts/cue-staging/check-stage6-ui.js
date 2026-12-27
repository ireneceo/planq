// Cue 에이전트 6-4 — 화면 시험(스테이징 빌드 :3017 → :3013) · 스테이징 DB 에서만 · 실제 Anthropic 호출·외부 발송 0 (가짜 모델 :3019)
//   준비: branch :3013 을 check-stage6-run 과 같은 플래그로 → node dev-backend/scripts/cue-staging/web.js
//   사용: DOTENV_CONFIG_PATH=<스테이징>/env.branch node -r dotenv/config scripts/cue-staging/check-stage6-ui.js <setup|member|work|widths> [사진 폴더]
'use strict';
require('../../../scripts/e2e/lib/mem-slot');   // 맨 위 — 자리를 잡으며 자신을 다시 띄운다(뒤에 두면 가짜 서버 포트가 겹친다)
const { sequelize } = require('../../config/database');
const API = 'http://127.0.0.1:3013'; const WEB = 'http://localhost:3017';
const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const PART = process.argv[2]; const SHOTS = process.argv[3] || null;
let pass = 0; let fail = 0; let limited = 0;
const ok = (n, c, x = '') => { if (c) { pass += 1; console.log(`✓ ${n}`); } else { fail += 1; console.log(`✗ ${n} — ${String(x).slice(0, 500)}`); } };
const q = async (s, r) => (await sequelize.query(s, { replacements: r }))[0];
const q1 = async (s, r) => (await q(s, r))[0] || {};
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const T = (k) => `[data-testid="${k}"]`;
const until = async (f, ms = 10000) => { const e = Date.now() + ms; let v; do { v = await f(); if (v) return v; await sleep(250); } while (Date.now() < e); return v; };
const A = '/api/cue-agent/6/agent'; const SET = '/business/settings/cue-agent';
async function call(tok, method, p, body) {
  const r = await fetch(API + p, { method, headers: { 'Content-Type': 'application/json', 'X-Workspace-Id': '6', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = {}; try { j = JSON.parse(text); } catch (_) { /* */ }
  return { s: r.status, d: j.data, c: j.code || j.message, text };
}
async function login(email) {
  const r = await call(null, 'POST', '/api/auth/login', { email, password: PASSWORD });
  if (r.s !== 200) throw new Error(`login ${email} ${r.s}`);
  return { tok: r.d.access_token || r.d.accessToken || r.d.token, id: r.d.user.id, email };
}
async function clean() {
  await require('./seed-agent')();
  for (const x of ['cue_agent_usage', 'cue_agent_members', 'cue_agent_settings', 'cue_agent_approvals', 'cue_agent_job_events', 'cue_agent_jobs', 'cue_agent_consents']) await q(`DELETE FROM ${x}`);
  await q("UPDATE payments SET status='canceled' WHERE business_id = 6 AND kind = 'topup' AND status = 'pending'").catch((e) => console.log('미결제 충전 못 지움', e.message));
  await q("DELETE FROM usage_topups WHERE kind = 'agent'"); await q("DELETE FROM usage_topup_months WHERE kind = 'agent'"); await q("DELETE FROM usage_limit_notices WHERE kind = 'agent'");
}
const setup = (o, ids, x = {}) => call(o.tok, 'PUT', `${A}/setup`, { members: ids.map((id) => ({ user_id: id })), member_daily_won_default: 3000, monthly_cap_won: null, key_mode: 'platform', on_exhaust: 'stop', consent: true, consent_version: 's6-1', ...x });

async function open(email, { w = 1440, lang = 'ko' } = {}) {
  await q('UPDATE users SET active_business_id=6, language=? WHERE email=?', [lang, email]);
  await q('UPDATE users SET attendance_prompt_on=0, attendance_auto_office=0, auto_clock_in_on_focus=0 WHERE email=?', [email]);   // 출근 안내 창이 시험 창을 덮지 않게
  await q("UPDATE attendance_events SET source='user' WHERE source <> 'user' AND user_id=(SELECT id FROM users WHERE email=?)", [email]);
  process.env.E2E_BASE = WEB;
  const lib = require('../../../scripts/e2e/lib/browser');
  const { browser, page } = await lib.launch();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 200)));
  page.on('response', (r) => { if (r.status() === 429) limited += 1; });
  const size = (n) => page.setViewport({ width: n, height: n < 500 ? 844 : 900, isMobile: n < 1000, hasTouch: n < 1000 });
  await size(w); await lib.login(page, { email, password: PASSWORD });
  await page.evaluate((l) => localStorage.setItem('i18nextLng', l), lang);
  const has = (s, ms = 12000) => page.waitForSelector(s, { timeout: ms, visible: true }).then(() => true).catch(() => false);
  const text = (s) => page.$eval(s, (e) => e.innerText).catch(() => '');
  const tap = (s) => page.evaluate((x) => { const e = document.querySelector(x); if (!e || e.disabled) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; }, s);
  const goto = (p) => page.goto(WEB + p, { waitUntil: 'domcontentloaded' });
  const type = async (s, v) => { await page.$eval(s, (e) => { e.focus(); e.select(); }); if (v === '') await page.keyboard.press('Backspace'); else await page.keyboard.type(v); };
  const confirm = async () => { await has('[aria-modal="true"]', 5000); await page.evaluate(() => { const m = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const b = m && [...m.querySelectorAll('button')].pop(); b && b.click(); }); };
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: false }); };
  // 보이나 — 넘침·가림·잘림
  const bad = (keys) => page.evaluate((ks) => ks.map((k) => {
    const e = document.querySelector(`[data-testid="${k}"]`); if (!e) return `${k} 없음`; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return `${k} 크기 ${r.width}x${r.height}`; if (r.left < -1 || r.right > innerWidth + 1) return `${k} 넘침 ${Math.round(r.left)}..${Math.round(r.right)}`;
    const h = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + Math.min(r.height / 2, 12)); return h && (e === h || e.contains(h) || h.contains(e)) ? null : `${k} 가려짐`;
  }).filter(Boolean).concat(document.documentElement.scrollWidth > innerWidth + 1 ? [`가로 넘침 ${document.documentElement.scrollWidth}`] : []), keys);
  return { browser, page, errs, size, has, text, tap, goto, type, confirm, shot, bad };
}
const end = async (b) => { ok('화면 오류 0', !b.errs.length, b.errs.join(' | ')); await b.browser.close(); };
const state = async (id) => (await q1('SELECT state FROM cue_agent_members WHERE business_id=6 AND user_id=?', [id])).state;
const turnOf = (b) => b.messages.filter((x) => x.role === 'assistant').length + 1;
const t = (name, input) => ({ name, input }); const submit = (s = '[확인용] 결과 한 줄') => ({ tools: [t('cue_submit_result', { summary: s })] });

const parts = {
  async setup() {   // 멤버 요청 → 대표 마법사 → 켜짐 → 쓸 사람 → 끄기
    await clean(); const o = await login('owner@test.planq.kr'); const m = await login('member1@test.planq.kr');
    let b = await open(m.email); await b.goto(SET);
    ok('설정 전 멤버 — 안내와 요청 단추 하나', await b.has(T('cue-ask-access')) && (await b.text(T('cue-ask-access'))).includes('아직 회사에서') && !(await b.page.$(T('cue-wizard'))));
    await b.shot('ask-access'); await b.tap(T('cue-ask-access-btn'));
    ok('[관리자에게 사용 요청] → 서버에 요청됨', await until(async () => (await state(m.id)) === 'requested') && await until(async () => (await b.text(T('cue-ask-access'))).includes('요청을 보냈어요'), 4000), await b.text(T('cue-ask-access')));
    await end(b);
    b = await open(o.email); await b.goto('/business/settings/cue');
    ok('설정 › Cue 에 가는 문', await b.has(T('cue-agent-link')) && (await b.text(T('cue-agent-link'))).includes('설정하기'), await b.text(T('cue-agent-link')));
    await b.tap(T('cue-agent-link-open'));
    ok('대표 — 마법사 1단계', await b.has(T('cue-wizard')) && b.page.url().includes(SET), b.page.url());
    const picks = await b.page.$$eval('[data-testid^="cue-pick-"]', (a) => a.map((e) => ({ id: Number(e.dataset.testid.slice(9)), on: e.checked })));
    ok('요청한 사람이 맨 위 · 나만 미리 체크', picks[0]?.id === m.id && picks.filter((p) => p.on).map((p) => p.id).join() === String(o.id), JSON.stringify(picks));
    await b.shot('wizard-1'); await b.tap(T(`cue-pick-${o.id}`)); await sleep(200);
    ok('아무도 안 고르면 다음으로 못 감', await b.page.$eval(T('cue-wizard-next'), (e) => e.disabled));
    await b.tap(T(`cue-pick-${o.id}`)); await b.tap(T(`cue-pick-${m.id}`)); await sleep(150); await b.tap(T('cue-wizard-next')); await b.has(T('cue-w-daily'));
    ok('2단계 — 쓸 수 있는 양 ₩4,000 · 하루 상한 3,000', (await b.text(T('cue-wizard-pool'))).includes('₩4,000') && (await b.page.$eval(T('cue-w-daily'), (e) => e.value)) === '3000', await b.text(T('cue-wizard-pool')));
    await b.shot('wizard-2'); await b.type(T('cue-w-daily'), ''); await sleep(150);
    ok('하루 상한을 비우면 다음으로 못 감', await b.page.$eval(T('cue-wizard-next'), (e) => e.disabled));
    await b.type(T('cue-w-daily'), '2500'); await sleep(150); await b.tap(T('cue-wizard-next')); await b.has(T('cue-exhaust-stop'));
    ok('3단계 — 회사 키 없으면 키 선택지 못 고름 · 동의 전엔 못 켬', await b.page.evaluate((a, c, d) => [a, c, d].every((s) => document.querySelector(s).disabled), T('cue-exhaust-key'), T('cue-exhaust-only'), T('cue-wizard-finish')));
    ok('전송 안내 글 그대로', (await b.text(T('cue-wizard'))).includes('Anthropic(미국)에 전송되며 AI 학습에 사용되지 않습니다'));
    await b.shot('wizard-3'); ok('여기까지 서버는 안 켜짐', !(await q1('SELECT setup_completed_at c FROM cue_agent_settings WHERE business_id=6')).c);
    await b.tap(T('cue-wizard-agree')); await sleep(150); await b.tap(T('cue-wizard-finish'));
    ok('[켜기] → 사용량 화면 · 서버에 켜짐', await b.has(T('cue-usage')) && !!(await q1('SELECT setup_completed_at c FROM cue_agent_settings WHERE business_id=6')).c && (await state(m.id)) === 'enabled' && (await state(o.id)) === 'enabled', await b.text(T('cue-wizard')));
    ok('사용량 ₩0 / ₩4,000 · 메뉴 «충전»', (await b.text(T('cue-usage-pool'))).replace(/\s/g, '') === '₩0/₩4,000' && !!(await b.page.$(T('cue-usage-topup'))), await b.text(T('cue-usage')));
    await b.shot('usage-empty'); await b.tap(T('cue-usage-topup'));
    ok('충전 창 — Cue 에이전트 · 금액', await b.has(T('topup-used')) && /Cue 에이전트/.test(await b.text('[aria-modal="true"]')) && /10,000/.test(await b.text('[aria-modal="true"]')), await b.text('[aria-modal="true"]'));
    await b.shot('topup'); await b.page.keyboard.press('Escape'); await sleep(300);
    // 쓸 사람·한도
    await b.tap(T('cue-tab-members')); await b.has(T('cue-members'));
    ok('주소에 탭이 남음', b.page.url().includes('tab=members')); await b.shot('members');
    await b.type(T(`cue-member-daily-${m.id}`), '1200'); await b.page.keyboard.press('Tab');
    ok('사람별 하루 상한 자동 저장', await until(async () => Number((await q1('SELECT daily_won d FROM cue_agent_members WHERE business_id=6 AND user_id=?', [m.id])).d) === 1200), JSON.stringify(await q1('SELECT * FROM cue_agent_members WHERE user_id=?', [m.id])));
    await b.type(T('cue-cap'), '9000'); await b.page.keyboard.press('Tab');
    ok('회사 월 상한 자동 저장', await until(async () => Number((await q1('SELECT monthly_cap_won d FROM cue_agent_settings WHERE business_id=6')).d) === 9000));
    await b.tap(T(`cue-member-switch-${m.id}`)); const asks = await b.has('[aria-modal="true"]', 5000); await b.shot('member-off');
    ok('끄기는 묻고 나서 — 아직 켜짐', asks && (await state(m.id)) === 'enabled'); await b.confirm();
    ok('확인 → 꺼짐', await until(async () => (await state(m.id)) === 'disabled') && await until(async () => (await b.page.$eval(T(`cue-member-switch-${m.id}`), (e) => e.getAttribute('aria-checked'))) === 'false'));
    await b.tap(T(`cue-member-switch-${m.id}`));
    ok('다시 켜기는 한 번에', await until(async () => (await state(m.id)) === 'enabled'), await state(m.id));
    // 회사 키 — 가짜 Anthropic 이 확인한다
    await b.type(T('cue-key-input'), 'sk-ant-test-company-00000000000000001'); await sleep(200); await b.tap(T('cue-key-save'));
    ok('키 저장 전 안내 창(누가 청구하나)', !!(await until(async () => (await b.text('[aria-modal="true"]')).includes('귀사에 직접 청구'), 5000))); await b.shot('key-ask'); await b.confirm();
    ok('키 저장 — 끝 4자리만 보임 · 입력칸 비움', await until(async () => (await b.text(T('cue-key-state'))).includes('0001')) && (await b.page.$eval(T('cue-key-input'), (e) => e.value)) === '' && !(await b.page.content()).includes('test-company'), await b.text(T('cue-key-card')));
    await b.tap(T('cue-exhaust-key'));
    ok('회사 키로 바꾸기는 묻고 나서(누가 청구하나) — 아직 안 바뀜', !!(await until(async () => (await b.text('[aria-modal="true"]')).includes('Anthropic 이 회사에 직접 청구'), 5000)) && (await q1('SELECT on_exhaust x FROM cue_agent_settings WHERE business_id=6')).x === 'stop'); await b.confirm();
    ok('다 쓰면 → 회사 키로', await until(async () => (await q1('SELECT on_exhaust x FROM cue_agent_settings WHERE business_id=6')).x === 'workspace_key'));
    await b.shot('key-ok'); await b.tap(T('cue-key-delete')); await b.confirm();
    ok('키 지우기 → 없음 · 멈추기로 돌아감', await until(async () => (await q1('SELECT api_key_status s FROM cue_agent_settings WHERE business_id=6')).s === 'none') && (await q1('SELECT on_exhaust x, api_key_enc e FROM cue_agent_settings WHERE business_id=6').catch(() => q1('SELECT on_exhaust x FROM cue_agent_settings WHERE business_id=6'))).x === 'stop');
    await end(b);
  },
  async member() {   // 꺼진 멤버의 맡기기 창 · 기록 화면에 못 들어감
    await clean(); const o = await login('owner@test.planq.kr'); const m = await login('member1@test.planq.kr');
    ok('준비', (await setup(o, [o.id])).s === 200);
    const tk = (await call(o.tok, 'POST', '/api/tasks', { business_id: 6, title: '[확인용] 6ui 멤버 업무', assignee_id: m.id })).d.id;
    const b = await open(m.email); await handoff(b, tk);
    const row = T('cue-handoff-who-agent');
    ok('못 쓰는 멤버 — 흐리게 + 까닭 + 요청 단추', (await b.page.$eval(`${row} input`, (e) => e.disabled)) && /관리자가 켠 사람만/.test(await b.text(row)) && /관리자에게 사용 요청/.test(await b.text(row)), await b.text(row));
    await b.shot('handoff-ask'); await b.tap(T('cue-handoff-connect'));
    ok('요청 → 창은 그대로 · «요청을 보냈어요»', await until(async () => /요청을 보냈어요/.test(await b.text(row))) && (await state(m.id)) === 'requested', await b.text(row));
    await b.goto(`${SET}?tab=members`);
    ok('멤버가 쓸 사람 주소를 쳐도 안내만', await b.has(T('cue-ask-access')) && !(await b.page.$(T('cue-members'))));
    await call(o.tok, 'PUT', `${A}/members/${m.id}`, { state: 'enabled' }); await b.goto(`${SET}?tab=log`);
    ok('켜진 멤버 — 자기 사용량만(기록·쓸 사람 탭 없음)', await b.has(T('cue-usage')) && !(await b.page.$(T('cue-tab-log'))) && !(await b.page.$(T('cue-usage-topup'))) && (await b.page.$$(`${T('cue-usage-members')} tbody tr`)).length === 1, await b.text(T('cue-usage-members')));
    ok('설정에 «PC 프로그램» 칸 — PC 프로그램이 안내하는 자리', /PC 프로그램/.test(await b.text(T('cue-launcher-section'))) && !!(await b.page.$(T('cue-launcher-pair-open'))));
    await b.shot('usage-member'); await end(b);
  },
  async work() {   // 맡기기(첫 동의) → 결과 → 승인(처음 보내는 주소) → 한도 → 사용량·기록
    const fake = await require('../fake-anthropic').start(3019);
    await clean(); const o = await login('owner@test.planq.kr'); const m = await login('member1@test.planq.kr');
    await setup(o, [o.id, m.id]);
    await q('DELETE FROM cue_agent_consents');
    const mk = async (u, title) => (await call(u.tok, 'POST', '/api/tasks', { business_id: 6, title, assignee_id: u.id })).d.id;
    const t1 = await mk(o, '[확인용] 6ui 맡길 업무');
    let b = await open(o.email); fake.script = () => submit('[확인용] 정리했습니다. 확인해 주세요.');
    await handoff(b, t1); const row = T('cue-handoff-who-agent'); await b.tap(`${row} input`); await sleep(250);
    ok('무엇이 줄어드나 — 회사 사용량 · 오늘 남은 양', /회사 사용량에서 줄어요 · 오늘 ₩3,000 남음/.test(await b.text(row)), await b.text(row));
    ok('처음 — 전송 동의 칸 · 체크 전엔 못 맡김', !!(await b.page.$(T('cue-handoff-check-consent'))) && await b.page.$eval(T('cue-handoff-submit'), (e) => e.disabled));
    await b.shot('handoff-consent'); await b.tap(`${T('cue-handoff-check-consent')} input`); await sleep(150); await b.tap(T('cue-handoff-submit'));
    ok('맡김 — «곧 시작해요»', await b.has(T('cue-handoff-done')) && /곧 시작해요/.test(await b.text(T('cue-handoff-done'))), await b.text(T('cue-handoff-dialog')));
    const j1 = await until(async () => { const j = await q1('SELECT id, status, exec_place p FROM cue_agent_jobs WHERE task_id=?', [t1]); return j.status === 'review' ? j : null; }, 20000);
    ok('서버가 처리 → 확인 기다림', j1?.p === 'server', JSON.stringify(j1));
    await b.tap(T('cue-handoff-open-room'));
    ok('Cue 방 — 결과 카드 · 서버 줄 · 남은 양 · PC 줄 없음', await b.has(T(`cue-result-${j1?.id}`)) && !/PC/.test(await b.text(T('cue-room-device'))) && !!(await until(async () => /PlanQ 서버에서 처리해요 · 오늘 ₩[\d,]+ 남음/.test(await b.text(T('cue-room-device'))), 5000)) && !(await b.page.$(T('cue-room-start-pc'))), await b.text(T('cue-room-device')));
    await b.shot('room-result');
    await handoff(b, await mk(o, '[확인용] 6ui 두 번째')); await b.tap(`${row} input`); await sleep(200);
    ok('두 번째부터 동의 칸 없음', !(await b.page.$(T('cue-handoff-check-consent')))); await b.page.keyboard.press('Escape');
    // 승인 — 처음 보내는 주소 (보내기 도구는 시험 메일함이 실제로 못 보낸다 · 여기서는 거절까지만)
    await q('DELETE FROM email_drafts WHERE business_id = 6 AND user_id = ?', [o.id]);
    fake.script = (x) => (/PROGRESS SO FAR/.test(x.messages[0].content) ? submit() : [null, { tools: [t('create_mail_draft', { to: ['first-time@example.com'], subject: '[확인용] 6ui 새 메일', body_text: '본문입니다' })] }, { tools: [t('send_mail_draft', {})] }][turnOf(x)] || submit());
    const t2 = await mk(o, '[확인용] 6ui 승인'); const j2 = (await call(o.tok, 'POST', '/api/cue-agent/6/jobs', { task_id: t2, instruction: '[확인용] 메일' })).d.id;
    await q('UPDATE cue_agent_jobs SET tainted = 1 WHERE id = ?', [j2]);
    const ap = await until(async () => (await q1('SELECT id FROM cue_agent_approvals WHERE job_id=?', [j2])).id, 20000);
    await b.goto('/talk?cue=1'); await b.has(T(`cue-approval-${ap}`)); await sleep(800);
    const card = await b.text(T(`cue-approval-${ap}`));
    ok('승인 카드 — 전문·바깥 글 띠·처음 보내는 주소', /본문입니다/.test(card) && /바깥에서 온 글/.test(card) && /처음 보내는 주소예요: first-time@example.com/.test(card), card);
    ok('확인 칸을 눌러야 승인 가능', await b.page.$eval(T(`cue-approve-${ap}`), (e) => e.disabled)); await b.page.$eval(T(`cue-approval-${ap}`), (e) => e.scrollIntoView({ block: 'center' })); await b.shot('approval');
    await b.tap(`${T(`cue-approval-new-${ap}`)} input`); await sleep(200);
    ok('확인하면 승인 단추 풀림', !(await b.page.$eval(T(`cue-approve-${ap}`), (e) => e.disabled)));
    await call(o.tok, 'POST', `/api/cue-agent/6/approvals/${ap}/decide`, { decision: 'rejected' });
    ok('거절 문구 — 멈추지 않음', await until(async () => /거절됨 — 하지 않아요/.test(await b.text(T(`cue-approval-${ap}`)))), await b.text(T(`cue-approval-${ap}`)));
    await until(async () => (await q1('SELECT status s FROM cue_agent_jobs WHERE id=?', [j2])).s === 'review', 15000);
    // 사용량·기록
    await b.goto(`${SET}?tab=usage`); await b.has(T('cue-usage-members'));
    const used = Math.round(Number((await q1('SELECT SUM(charged_won) s FROM cue_agent_usage')).s));
    ok(`사용량 = 장부 ₩${used}`, used > 0 && (await b.text(T('cue-usage-pool'))).includes(`₩${used.toLocaleString()} /`), await b.text(T('cue-usage-pool'))); await b.shot('usage');
    await b.tap(T('cue-tab-log')); await b.has(T(`cue-log-${j2}`)); const lg = await b.text(T(`cue-log-${j2}`));
    ok('기록 — 읽은 자료가 종류·이름으로', /읽은 자료\s*업무 — \[확인용\] 6ui 승인/.test(lg), lg);
    ok('기록 — 누가·업무·바깥 글·승인자·얼마', /김오너/.test(lg) && /6ui 승인/.test(lg) && /바깥에서 온 글 포함/.test(lg) && /거절/.test(lg) && /PlanQ 사용량 ₩\d/.test(lg) && /김오너 · 20\d\d-\d\d-\d\d \d\d:\d\d ·/.test(lg), lg); await b.shot('log');
    await end(b);
    // 멤버 한도 — 멈춘 카드 + [관리자에게 더 요청]
    await call(m.tok, 'POST', `${A}/consent`, { version: 's6-1' });
    fake.script = (x) => (turnOf(x) === 1 ? { tools: [t('get_context', {})] } : submit());
    const t3 = await mk(m, '[확인용] 6ui 한도'); fake.delayMs = 0;
    await call(o.tok, 'PUT', `${A}/members/${m.id}`, { daily_won: 400 });
    const j3 = (await call(m.tok, 'POST', '/api/cue-agent/6/jobs', { task_id: t3, instruction: '[확인용] 한도' })).d?.id;
    await until(async () => ['review', 'stopped'].includes((await q1('SELECT status s FROM cue_agent_jobs WHERE id=?', [j3])).s), 20000);
    await q("INSERT INTO cue_agent_usage (business_id,job_id,user_id,year_month_key,usage_day,key_source,model,cost_usd,metered_won,charged_won,created_at) SELECT 6,job_id,user_id,year_month_key,usage_day,'platform','test',0.1,400,400,NOW() FROM cue_agent_usage WHERE job_id=? LIMIT 1", [j3]);
    await q("UPDATE cue_agent_jobs SET status='stopped', stop_reason='limit_member', active_slot=NULL WHERE id=?", [j3]).catch(() => q("UPDATE cue_agent_jobs SET status='stopped', stop_reason='limit_member' WHERE id=?", [j3]));
    b = await open(m.email, { w: 390 }); await b.goto(`/talk?cue=1&job=${j3}`); await b.goto(`/tasks?task=${t3}`);
    ok('한도에 닿은 카드 — 까닭과 [관리자에게 더 요청]', await b.has(T('cue-limit-note')) && /내 사용량 한도에 닿았어요/.test(await b.text(T("cue-limit-note"))), await b.text(T('task-detail-cue')));
    await b.has(T('cue-limit-ask')); await b.shot('limit-390'); await b.tap(T('cue-limit-ask'));
    ok('누르면 «요청을 보냈어요»', await until(async () => /요청을 보냈어요/.test(await b.text(T('cue-limit-note')))), await b.text(T('cue-limit-note')));
    await handoff(b, await mk(m, '[확인용] 6ui 한도 뒤')); ok('한도 뒤 맡기기 창 — 흐리게 + 까닭', /다 썼어요/.test(await b.text(row)) && await b.page.$eval(`${row} input`, (e) => e.disabled), await b.text(row));
    await end(b); if (fake.stop) await fake.stop();
  },
  async widths() {
    const o = await login('owner@test.planq.kr');
    for (const lang of ['ko', 'en']) {
      await clean(); let b = await open(o.email, { lang });
      const noKo = async (n, sel) => { if (lang === 'en') { const x = (await b.text(sel)).replace(/\[확인용\][^\n]*/g, ''); const names = await q('SELECT name FROM users WHERE id IN (SELECT user_id FROM business_members WHERE business_id=6)'); const y = names.reduce((s, u) => s.split(u.name).join(''), x); ok(`en ${n} 한글 0`, y.length > 20 && !/[가-힣]/.test(y), (y.match(/[^\n]*[가-힣][^\n]*/g) || [y]).join(' | ')); } };
      for (const w of [390, 768, 1440]) {
        await b.size(w); await b.goto(SET); await b.has(T('cue-wizard'));
        for (let s = 1; s <= 3; s += 1) {
          const v = await b.bad(s < 3 ? ['cue-wizard-next'] : ['cue-wizard-finish', 'cue-exhaust-stop', 'cue-key-input', 'cue-wizard-agree']);
          ok(`${lang} ${w} 마법사 ${s} — 보임·안 넘침`, !v.length, v.join()); if (w === 1440) await noKo(`마법사 ${s}`, T('cue-wizard'));
          await b.shot(`w-${lang}-${w}-wizard${s}`); if (s < 3) { await b.tap(T('cue-wizard-next')); await sleep(300); }
        }
      }
      await setup(o, [o.id]); await sleep(300);
      for (const w of [390, 768, 1440]) {
        await b.size(w);
        for (const [tab, keys] of [['usage', ['cue-usage-pool', 'cue-usage-topup', 'cue-usage-members']], ['members', ['cue-members', `cue-member-switch-${o.id}`, 'cue-daily', 'cue-key-save']], ['log', ['cue-log']]]) {
          await b.goto(`${SET}?tab=${tab}`); await b.has(T(keys[0])); await sleep(500); const v = await b.bad(keys);
          ok(`${lang} ${w} ${tab} — 보임·안 넘침`, !v.length, v.join()); if (w === 1440) await noKo(tab, T('cue-agent-settings')); await b.shot(`w-${lang}-${w}-${tab}`);
        }
        await sleep(15000);   // 분당 요청 한도
      }
      await end(b); b = null;
    }
  },
};
async function handoff(b, id) {
  await b.goto(`/tasks?task=${id}`); await b.has(`${T('task-detail-meta-toggle')},${T('detail-cue-handoff')}`); await sleep(300);
  if (!(await b.has(T('detail-cue-handoff'), 1500))) await b.tap(T('task-detail-meta-toggle'));
  await b.has(T('detail-cue-handoff')); await sleep(400); await b.tap(T('detail-cue-handoff')); await b.has(T('cue-handoff-who-agent')); await sleep(300);
}
(async () => {
  if ((await q1('SELECT DATABASE() d')).d !== 'planq_cue_staging_db') throw new Error('스테이징에서만');
  if (!parts[PART]) throw new Error(`갈래: ${Object.keys(parts).join('|')}`);
  if (PART === 'setup') await require('../fake-anthropic').start(3019);
  await parts[PART]();
  await q("UPDATE users SET active_business_id=6, language='ko' WHERE email IN ('owner@test.planq.kr','member1@test.planq.kr')");
  console.log(`\n[${PART}] ${pass} 통과 · ${fail} 실패${limited ? ` · 요청 한도(429) ${limited}번` : ''}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
