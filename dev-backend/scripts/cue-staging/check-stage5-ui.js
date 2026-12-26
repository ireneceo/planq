// Cue 에이전트 5단계 — PC 연결 프로그램 화면 시험(스테이징 빌드 :3017 → :3013) · 스테이징 DB 에서만 · 외부 발송·AI 호출 없음
//   restore 직후 · branch :3013 (CUE_AGENT_ENABLED=1 CUE_AGENT_WORKSPACE_IDS=6) · 시험용 웹 :3017
//   흐름: 패널 [이 PC 에서 버튼으로 시작하기] → 코드 창 → (가짜 프로그램이 그 코드로 짝짓기) → 같은 창이 «맞나요?» 로 바뀜(새로고침 없이)
//         → [맞아요] → DB confirmed → 줄(켜짐) → Cue 방 [지금 PC 에서 시작] → 짝 해제(확인창) → DB revoked · 3폭 · 영어 문구 · 상표 이름 없음
'use strict';
const { sequelize } = require('../../config/database');

const PASSWORD = process.env.TEST_PASSWORD || 'Test1234!';
const API = 'http://127.0.0.1:3013';
const WEB = 'http://localhost:3017';
let pass = 0; let fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass += 1; console.log(`✓ ${name}`); } else { fail += 1; console.log(`✗ ${name} ${extra}`); } };
const q1 = async (sql, rep) => (await sequelize.query(sql, { replacements: rep }))[0][0] || {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launcherCall = async (method, path, { token, body } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(`${API}/api/cue-agent${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch { /* 없음 */ }
  return { s: r.status, j };
};
// 가짜 프로그램이 기다림 한 번(1초 뒤 끊음) — 화면 «켜짐» 을 만들려고
const touchWait = async (token) => {
  const ac = new AbortController(); setTimeout(() => ac.abort(), 1200);
  await fetch(`${API}/api/cue-agent/launcher/wait?state=idle&ack=0&stop_ack=0`, { headers: { Authorization: `Bearer ${token}` }, signal: ac.signal }).catch(() => null);
};

(async () => {
  const [[db]] = await sequelize.query('SELECT DATABASE() d');
  if (db.d !== 'planq_cue_staging_db') throw new Error(`DB ${db.d} — 스테이징에서만`);
  const [[own]] = await sequelize.query("SELECT id FROM users WHERE email='owner@test.planq.kr'");
  process.env.E2E_BASE = WEB;
  const lib = require('../../../scripts/e2e/lib/browser');
  const { browser, page } = await lib.launch();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 160)));
  await require('./seed-agent')();
  await lib.login(page, { email: 'owner@test.planq.kr', password: PASSWORD });
  const waitSel = (sel, ms = 15000) => page.waitForSelector(sel, { timeout: ms }).then(() => true).catch(() => false);
  const shown = (sel) => page.evaluate((s) => {
    const el = document.querySelector(s); if (!el) return 'none';
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return `size ${r.width}x${r.height}`;
    if (r.right > window.innerWidth + 1 || r.left < -1) return `off-x ${Math.round(r.left)}..${Math.round(r.right)}`;
    const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 40), r.top + Math.min(r.height / 2, 12));
    return hit && (el === hit || el.contains(hit)) ? 'ok' : `covered by ${hit && (hit.getAttribute('data-testid') || hit.tagName)}`;
  }, sel);
  const text = (sel) => page.$eval(sel, (el) => el.innerText).catch(() => '');

  // ── 3폭: 패널의 연결 칸 · 코드 창 · 짝짓기 → «맞나요?» → [맞아요] ──
  let lastToken = null; let lastPublic = null;
  for (const w of [390, 768, 1440]) {
    await page.setViewport({ width: w, height: w === 390 ? 844 : 900, isMobile: w === 390, hasTouch: w === 390 });
    await page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' });
    ok(`${w} 패널 «PC 에서 버튼으로 시작» 칸`, await waitSel('[data-testid="cue-launcher-section"]'));
    ok(`${w} [시작하기] 버튼 보임`, (await shown('[data-testid="cue-launcher-pair-open"]')) === 'ok', await shown('[data-testid="cue-launcher-pair-open"]'));
    await page.click('[data-testid="cue-launcher-pair-open"]');
    const gotCode = await waitSel('[data-testid="cue-launcher-code"]', 8000);
    const code = gotCode ? (await text('[data-testid="cue-launcher-code"]')).trim() : '';
    ok(`${w} 코드 창 — 8자 코드`, /^[23456789A-HJ-NP-Z]{4}-?[23456789A-HJ-NP-Z]{4}$/.test(code), code);
    ok(`${w} 코드 창 보임(덮이지 않음)`, (await shown('[data-testid="cue-launcher-code"]')) === 'ok', await shown('[data-testid="cue-launcher-code"]'));
    const dlgText = await text('[data-testid="cue-launcher-code-dialog"]');
    ok(`${w} 남은 시간 표시`, /\d+:\d\d/.test(dlgText), dlgText.slice(0, 120));
    // 가짜 프로그램이 짝짓기 — 화면은 새로고침 없이 «맞나요?» 로 바뀌어야 한다
    const p = await launcherCall('POST', '/launcher/pair', { body: { code, platform: 'mac', app_version: '0.1.0', label: '[확인용] Mac' } });
    ok(`${w} 가짜 프로그램 짝짓기 200`, p.s === 200 && /^pqcl_/.test(p.j.data?.token || ''), JSON.stringify(p.j).slice(0, 120));
    lastToken = p.j.data?.token; lastPublic = p.j.data?.public_id;
    const asked = await waitSel('[data-testid="cue-launcher-code-dialog"] [data-testid="cue-launcher-ask"]', 6000);
    const askText = asked ? await text('[data-testid="cue-launcher-code-dialog"] [data-testid="cue-launcher-ask"]') : '';
    ok(`${w} 같은 창이 «Mac · 앱 0.1.0 — 맞나요?» 로 바뀜(실시간)`, asked && askText.includes('Mac') && askText.includes('0.1.0'), askText.slice(0, 100));
    // 확인 전 열쇠는 기다리기를 못 한다
    const pend = await launcherCall('GET', '/launcher/wait?state=idle', { token: lastToken });
    ok(`${w} 확인 전 기다리기 403 launcher_pending`, pend.s === 403 && pend.j.code === 'launcher_pending', String(pend.s));
    await page.click('[data-testid="cue-launcher-code-dialog"] [data-testid="cue-launcher-yes"]');
    const done = await waitSel('[data-testid="cue-launcher-done"]', 6000);
    let st = null; for (let i = 0; i < 10 && st !== 'confirmed'; i++) { await sleep(300); st = (await q1('SELECT state FROM cue_agent_launchers WHERE public_id=?', [lastPublic])).state; }
    ok(`${w} [맞아요] → «연결됐어요» + DB confirmed`, done && st === 'confirmed', `${done} ${st}`);
    await page.keyboard.press('Escape');
    await sleep(400);
    const dlgGone = !(await page.$('[data-testid="cue-launcher-code-dialog"]'));
    const panelStays = !!(await page.$('[data-testid="cue-launcher-section"]'));
    ok(`${w} Esc 한 번 = 코드 창만 닫힘(패널은 그대로)`, dlgGone && panelStays, `창 닫힘 ${dlgGone} · 패널 ${panelStays}`);
  }
  const nConfirmed = Number((await q1("SELECT COUNT(*) n FROM cue_agent_launchers WHERE user_id=? AND business_id=6 AND state='confirmed'", [own.id])).n);
  ok('PC 3대 짝 — 목록 줄 3', nConfirmed === 3 && (await page.$$('[data-testid="cue-launcher-row"]')).length === 3, `${nConfirmed} / ${(await page.$$('[data-testid="cue-launcher-row"]')).length}`);

  // [아니요] → revoked · 그 열쇠는 바로 401
  await page.click('[data-testid="cue-launcher-pair-open"]');
  await waitSel('[data-testid="cue-launcher-code"]', 8000);
  const code2 = (await text('[data-testid="cue-launcher-code"]')).trim();
  const p2 = await launcherCall('POST', '/launcher/pair', { body: { code: code2, platform: 'windows', app_version: '0.1.0' } });
  await waitSel('[data-testid="cue-launcher-code-dialog"] [data-testid="cue-launcher-no"]', 6000);
  await page.click('[data-testid="cue-launcher-code-dialog"] [data-testid="cue-launcher-no"]');
  let st2 = null; for (let i = 0; i < 10 && st2 !== 'revoked'; i++) { await sleep(300); st2 = (await q1('SELECT state FROM cue_agent_launchers WHERE public_id=?', [p2.j.data?.public_id])).state; }
  const after = await launcherCall('POST', '/launcher/unpair', { token: p2.j.data?.token });
  ok('[아니요] → DB revoked · 그 열쇠 401', st2 === 'revoked' && after.s === 401, `${st2} ${after.s}`);
  await page.keyboard.press('Escape'); await sleep(300);

  // 켜짐 표시 — 가짜 프로그램이 기다리면 줄이 «켜짐» (새로고침 없이 30초 안 — 여기서는 다시 열어 바로 잰다)
  await touchWait(lastToken);
  await page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' });
  await waitSel('[data-testid="cue-launcher-row"]');
  const rowsTxt = await page.$$eval('[data-testid="cue-launcher-status"]', (els) => els.map((e) => e.innerText));
  ok('기다리는 PC 줄 = «켜짐», 나머지 = «꺼져 있어요»', rowsTxt.filter((t) => t.includes('켜짐')).length === 1 && rowsTxt.filter((t) => t.includes('꺼져')).length === 2, JSON.stringify(rowsTxt));

  // Cue 방 [지금 PC 에서 시작] — 짝지은 PC 가 있을 때만 · 일감 없으면 «할 일이 없어요»
  await page.goto(`${WEB}/talk?cue=1`, { waitUntil: 'domcontentloaded' });
  ok('Cue 방 [지금 PC 에서 시작] 보임', await waitSel('[data-testid="cue-room-start-pc"]', 10000) && (await shown('[data-testid="cue-room-start-pc"]')) === 'ok', await shown('[data-testid="cue-room-start-pc"]'));
  const wake0 = Number((await q1('SELECT COALESCE(SUM(wake_seq),0) s FROM cue_agent_launchers WHERE user_id=?', [own.id])).s);
  await page.click('[data-testid="cue-room-start-pc"]');
  await sleep(1200);
  const devLine = await text('[data-testid="cue-room-device"]');
  const wake1 = Number((await q1('SELECT COALESCE(SUM(wake_seq),0) s FROM cue_agent_launchers WHERE user_id=?', [own.id])).s);
  const pendingJobs = Number((await q1("SELECT COUNT(*) n FROM cue_agent_jobs WHERE business_id=6 AND run_as_user_id=? AND status IN ('queued','waiting_device')", [own.id])).n);
  ok(`[지금 시작] 결과 문구 (기다리는 일감 ${pendingJobs})`, pendingJobs ? (devLine.includes('PC 에 알렸어요') && wake1 > wake0) : (devLine.includes('할 일이 없어요') && wake1 === wake0), `${devLine} ${wake0}→${wake1}`);

  // 짝 해제 — 확인창 → revoked · 열쇠 401
  await page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' });
  await waitSel('[data-testid="cue-launcher-unpair"]');
  const firstId = await page.$eval('[data-testid="cue-launcher-row"]', (el) => el.getAttribute('data-launcher-id'));
  await page.click('[data-testid="cue-launcher-unpair"]');
  const conf = await waitSel('[aria-modal="true"]', 5000);
  const nBefore = Number((await q1("SELECT COUNT(*) n FROM cue_agent_launchers WHERE id=? AND state='confirmed'", [firstId])).n);
  ok('[짝 해제] → 확인창 먼저(아직 그대로)', conf && nBefore === 1);
  await page.evaluate(() => { const m = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const b = m && [...m.querySelectorAll('button')].pop(); b && b.click(); });
  let st3 = null; for (let i = 0; i < 10 && st3 !== 'revoked'; i++) { await sleep(300); st3 = (await q1('SELECT state FROM cue_agent_launchers WHERE id=?', [firstId])).state; }
  ok('확인 → DB revoked · 줄 2', st3 === 'revoked' && (await page.$$('[data-testid="cue-launcher-row"]')).length === 2, String(st3));

  // 영어 화면 — 문구가 영어 · 상표 이름(Claude) 없음
  const lang0 = (await q1('SELECT language FROM users WHERE id=?', [own.id])).language;
  await sequelize.query("UPDATE users SET language='en' WHERE id=?", { replacements: [own.id] });   // 화면 언어 정본 = 계정 설정
  await page.evaluate(() => localStorage.setItem('i18nextLng', 'en'));
  await page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' });
  await waitSel('[data-testid="cue-launcher-section"]');
  await sleep(1500);
  const en = await text('[data-testid="cue-launcher-section"]');
  const enUi = en.replace(/\[확인용\][^\n]*/g, '');   // 줄 이름은 시험 데이터(사람이 붙인 이름) — 화면 문구만 잰다
  ok('영어 화면 — 연결 칸 영어 · 화면 문구에 한글 0', /Start from a button/.test(en) && !/[가-힣]/.test(enUi), (enUi.match(/[^\n]*[가-힣][^\n]*/g) || []).join(' | '));
  await sequelize.query('UPDATE users SET language=? WHERE id=?', { replacements: [lang0, own.id] });
  await page.evaluate(() => localStorage.setItem('i18nextLng', 'ko'));
  await page.goto(`${WEB}/talk?cue=1&cuepanel=1`, { waitUntil: 'domcontentloaded' });
  await waitSel('[data-testid="cue-launcher-section"]');
  const ko = await text('[data-testid="cue-launcher-section"]');
  ok('상표 이름 없음(Claude)', !/claude/i.test(en + ko));
  ok('화면 오류 0', errs.length === 0, errs.join(' | '));

  await browser.close();
  console.log(`\n${pass} 통과 / ${fail} 실패`);
  await sequelize.close();
  process.exit(fail ? 1 : 0);
})().catch(async (e) => { console.error('중단', e); process.exit(2); });
