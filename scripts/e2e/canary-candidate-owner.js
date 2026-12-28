require('./lib/mem-slot');
// 업무 후보 — «왜 내 것인가» 한 줄 · 한 번에 버리기 · 되돌리기 · 남의 것은 개수만 (2026-12-28 · docs/CANDIDATE_OWNER_DESIGN.md)
//   폭 3개(1440·1024·390) × 대표: 확인 필요 › 업무 후보(카드 휴지통 1번·되돌리기·여러 개 삭제 1번) + Q talk 패널 · 데스크탑만 Q task 패널
//   멤버(390·1440): 같은 방에서 카드 0 · «다른 사람이 정리할 후보 N건» 한 줄, 제목은 안 보임.
//   한 폭만: OWNER_VP=390   심은 것(방·후보)은 끝에 지운다. 서버 규칙 전수는 dev-backend/scripts/check-candidate-owner.js.
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const { launch, login, goto, sleep, setDeviceWorkspace } = require('./lib/browser');
const fs = require('fs');

const WS = 6, OWNER = 15, MEMBER = 16;
const SHOT = process.env.OWNER_SHOTS || '';
const VPS = [{ name: '데스크탑', w: 1440, h: 900 }, { name: '태블릿', w: 1024, h: 768 }, { name: '폰', w: 390, h: 844, mobile: true }]
  .filter((v) => !process.env.OWNER_VP || String(v.w) === process.env.OWNER_VP);
const q = async (sql, r) => (await sequelize.query(sql, { replacements: r, logging: false }))[0];

// 시험 워크스페이스로 고정 + «오늘 시작하기» 창이 클릭을 먹지 않게 사용자처럼 닫는다
const enter = async (page, email, uid) => { await login(page, { email, password: 'Test1234!' }); await setDeviceWorkspace(page, uid, WS); await goto(page, '/inbox?seg=candidates'); await closeStart(page); };
const closeStart = async (page) => { await sleep(1200); await page.evaluate(() => { const d = [...document.querySelectorAll('[role="dialog"]')].find((e) => /오늘 시작하기/.test(e.textContent || '')); if (!d) return; const c = d.querySelector('input[type=checkbox]'); if (c && !c.checked) c.click(); const b = [...d.querySelectorAll('button')].find((x) => x.textContent.trim() === '닫기'); if (b) b.click(); }); await sleep(400); };

// 보이는가 — 크기 + 그 좌표에 실제로 그려졌나 + 화면 안
const seen = (page, sel, text) => page.evaluate((s, tx) => {
  const el = [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').find((e) => !tx || (e.textContent || '').includes(tx) || e.value === tx);
  if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.top + r.height / 2);
  return { text: (el.textContent || '').trim(), w: Math.round(r.width), h: Math.round(r.height), cut: el.scrollWidth > el.clientWidth + 1,
    ok: r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= innerWidth + 1 && !!hit && (el === hit || el.contains(hit)) };
}, sel, text || '');
// 알림이 다른 화면의 입력·단추를 덮나 — 같은 패널의 후보 카드는 뺀다(그 칸 안에 붙는 것이 뜻이다)
const covers = (page) => page.evaluate(() => {
  const vis = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const box = [...document.querySelectorAll('[data-testid="candidate-trash-toast"]')].find(vis); if (!box) return ['알림 없음'];
  const b = box.getBoundingClientRect();
  return [...document.querySelectorAll('textarea, [contenteditable="true"], input, button, select')].filter((e) => { if (!vis(e) || box.contains(e)) return false; for (let k = e, n = 0; k && n < 12; k = k.parentElement, n++) if (k.querySelectorAll('[data-testid="candidate-title"]').length === 1) return false; return true; }).filter((e) => {
    const r = e.getBoundingClientRect(); const x = Math.min(r.right, b.right) - Math.max(r.left, b.left), y = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
    if (x <= 1 || y <= 1) return false;
    // 알림이 없었으면 눌렸을 것만 — 폰 전체 화면 패널 뒤에 이미 가려진 단추는 알림 탓이 아니다
    const at = () => document.elementFromPoint((Math.max(r.left, b.left) + Math.min(r.right, b.right)) / 2, (Math.max(r.top, b.top) + Math.min(r.bottom, b.bottom)) / 2);
    if (!box.contains(at())) return false;
    box.style.visibility = 'hidden'; box.querySelectorAll('*').forEach((k) => { k.style.visibility = 'hidden'; });
    const under = at();
    box.style.visibility = ''; box.querySelectorAll('*').forEach((k) => { k.style.visibility = ''; });
    return !!under && (e === under || e.contains(under));
  }).map((e) => e.getAttribute('aria-label') || e.placeholder || e.textContent.trim().slice(0, 20) || `${e.tagName}#${e.id}`);
});
// «되돌리기» 를 스크롤하지 않고 지금 그 자리에서 — 다른 것이 위에 있으면 hit=false
const undoAt = (page) => page.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="candidate-trash-undo"]')].find((b) => b.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); const pts = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5]].map(([a, b]) => [r.left + r.width * a, r.top + r.height * b]); return { x: pts[0][0], y: pts[0][1], hit: pts.every(([x, y]) => { const h = document.elementFromPoint(x, y); return !!h && (h === e || e.contains(h)); }) }; });
// 제목으로 카드를 찾아 그 안의 단추를 좌표로 누른다(가려져 있으면 안 눌린다)
const inCard = (page, title, sel) => page.evaluate((tt, s) => {
  const inp = [...document.querySelectorAll('[data-testid="candidate-title"]')].find((e) => e.value === tt && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');
  let box = inp; while (box && !box.querySelector(s)) box = box.parentElement;
  const el = box && box.querySelector(s); if (!el) return null;
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y);
  return { x, y, w: Math.round(r.width), h: Math.round(r.height), ok: !!hit && el.contains(hit) };
}, title, sel);
const has = (page, title) => page.evaluate((tt) => [...document.querySelectorAll('[data-testid="candidate-title"]')].some((e) => e.value === tt && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'), title);
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150); } return false; };

async function openTalk(page, conv, readySel) {
  // 접힌 작업대는 DOM 에 있지만 화면 밖이다 — «있다» 가 아니라 «화면 안» 으로 본다
  const ready = () => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1; }, readySel);
  await page.evaluate(() => { try { localStorage.setItem('qtalk_right_collapsed', '0'); } catch { /* */ } });
  await goto(page, `/talk?conv=${conv}`);
  if (await until(ready, 2500)) return;
  const op = await page.$('button[aria-label^="작업대 열기"], button[aria-label="프로젝트 작업대"]');
  if (op) { await op.click(); await sleep(900); }
  if (await until(ready, 2500)) return;
  await page.evaluate(() => { const h = [...document.querySelectorAll('button, [role="button"]')].find((b) => /^\s*업무 후보/.test(b.textContent || '')); if (h) h.click(); });
  await until(ready, 4000);
}

async function run() {
  const fails = []; let checked = 0; let limited = 0;   // 429 — 제품이 아니라 시험 계정 요청 한도(한 폭씩 돌린다)
  const check = (c, l) => { checked += 1; if (!c) fails.push(l); console.log(`  ${c ? '✓' : '✗'} ${l}`); };
  if (SHOT) fs.mkdirSync(SHOT, { recursive: true });
  const [conv] = await sequelize.query("INSERT INTO conversations (business_id, title, channel_type, status, created_at, updated_at) VALUES (?, '[canary] 후보 방', 'internal', 'active', NOW(), NOW())", { replacements: [WS], logging: false });
  const made = [];
  const mailId = (await q("SELECT id FROM email_threads WHERE business_id = ? AND status = 'open' AND subject LIKE '[확인용]%' ORDER BY id DESC LIMIT 1", [WS]))[0]?.id;
  const noteId = await (async () => {   // 끝난 음성 노트 하나(대표 것) — q-note 에 묻는다
    const post = (u, b) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
    const tk = (await post('http://127.0.0.1:3003/api/auth/login', { email: 'owner@test.planq.kr', password: 'Test1234!' })).data.token;
    const j = await (await fetch(`http://127.0.0.1:8000/api/sessions?business_id=${WS}`, { headers: { Authorization: `Bearer ${tk}` } })).json();
    const l = Array.isArray(j) ? j : (Array.isArray(j.data) ? j.data : (j.data || j).items) || [];
    return (l.find((x) => x.status === 'completed' && /^\[확인용\]/.test(x.title || '')) || {}).id;
  })();
  const mk = async (title) => { const [id] = await sequelize.query("INSERT INTO task_candidates (conversation_id, business_id, extracted_at, title, status, source_message_ids) VALUES (?, ?, NOW(), ?, 'pending', JSON_ARRAY())", { replacements: [conv, WS, title], logging: false }); made.push(id); return id; };
  const st = async (id) => (await q('SELECT status FROM task_candidates WHERE id = ?', [id]))[0].status;
  try {
    for (const u of [OWNER, MEMBER]) await q("INSERT INTO conversation_participants (conversation_id, user_id, role, created_at) VALUES (?, ?, 'member', NOW())", [conv, u]);
    for (const vp of VPS) {
      console.log(`[대표 ${vp.name} ${vp.w}]`);
      const tag = `${vp.w}-${Date.now().toString(36)}`; const T = (n) => `[canary] ${n} ${tag}`;
      const a = await mk(T('하나')), b = await mk(T('둘')), c = await mk(T('셋'));
      for (let i = 0; i < 14; i++) await mk(`[canary] 채움 ${i}`);   // 패널보다 긴 목록 — 짧으면 알림이 바닥까지 안 내려가 대화 단추에 깔리는 것을 못 본다(Fable 12-28 둘째 FAIL)
      const { browser, page } = await launch({ mobile: !!vp.mobile });
      try {
        await page.setViewport({ width: vp.w, height: vp.h, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
        page.on('response', (r) => { if (r.status() === 429) limited += 1; });
        await enter(page, 'owner@test.planq.kr', OWNER);
        await until(() => has(page, T('하나')), 8000);
        const line = await seen(page, '[data-testid="candidate-basis"]', '관리자라 내가 정리');
        check(line && line.ok && !line.cut, `«왜 내 것» 줄이 보이고 안 잘림 (${line && line.text} ${line && `${line.w}×${line.h}`})`);
        check(!(await page.$('[data-testid="candidate-reject"], [data-testid="candidate-bulk-reject"]')), '사유 메뉴 단추 없음');
        const bt = await inCard(page, T('하나'), '[data-testid="candidate-quick-delete"]');
        check(bt && bt.ok && (!vp.mobile || (bt.w >= 44 && bt.h >= 44)), `휴지통이 눌린다 (${bt && `${bt.w}×${bt.h}`})`);
        if (SHOT) await page.screenshot({ path: `${SHOT}/inbox-${vp.w}.png` });
        await page.mouse.click(bt.x, bt.y);
        check(await until(async () => !(await has(page, T('하나'))) && (await st(a)) === 'rejected'), '한 번 눌러 바로 지워진다(화면·DB)');
        await until(() => page.$('[data-testid="candidate-trash-undo"]'));
        const un = await seen(page, '[data-testid="candidate-trash-undo"]');
        check(un && un.ok && (!vp.mobile || un.h >= 44), `«되돌리기» 가 보인다 (${un && `${un.w}×${un.h}`})`);
        if (SHOT) await page.screenshot({ path: `${SHOT}/inbox-undo-${vp.w}.png` });
        // 경합 — 지금부터 첫 목록 응답 하나를 2.5초 늦춘다. 늦게 온 옛 목록이 되돌린 카드를 지우면 안 된다
        await page.evaluate(() => { const f = window.fetch; let one = true; window.fetch = async (...a) => { const r = await f(...a); if (one && /task-candidates\?.*scope=mine/.test(String(a[0] && a[0].url || a[0]))) { one = false; await new Promise((k) => setTimeout(k, 2500)); window.__late = 1; } return r; }; });
        const b2 = await inCard(page, T('둘'), '[data-testid="candidate-quick-delete"]');
        await page.mouse.click(b2.x, b2.y);
        check(await until(() => page.evaluate(() => /2개를 지웠어요/.test((document.querySelector('[data-testid="candidate-trash-toast"]') || {}).textContent || ''))), '이어 지우면 한 알림에 합쳐진다');
        await page.click('[data-testid="candidate-trash-undo"]');
        check(await until(async () => (await st(a)) === 'pending' && (await st(b)) === 'pending' && (await has(page, T('하나'))) && (await has(page, T('둘')))), '되돌리기 한 번에 둘 다 목록으로 돌아온다');
        check(await until(() => page.evaluate(() => window.__late === 1), 5000), '늦은 옛 목록 응답을 실제로 만들었다(대조)');
        await sleep(400);
        check((await has(page, T('하나'))) && (await has(page, T('둘'))), '늦게 온 옛 목록이 되돌린 카드를 지우지 않는다');
        for (const n of ['하나', '둘']) { const x = await inCard(page, T(n), '[data-testid="candidate-select"]'); await page.mouse.click(x.x, x.y); check(await until(() => page.evaluate((tt) => { let b = [...document.querySelectorAll('[data-testid="candidate-title"]')].find((e) => e.value === tt && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'); while (b && !b.querySelector('[data-testid="candidate-select"]')) b = b.parentElement; const c = b && b.querySelector('[data-testid="candidate-select"]'); return !!c && (c.checked || c.getAttribute('aria-checked') === 'true' || !!c.querySelector('input:checked')); }, T(n)), 3000), `«${n}» 고르기`); await sleep(400); }
        const bd = await seen(page, '[data-testid="candidate-bulk-delete"]');
        check(bd && bd.ok && /2/.test(bd.text) && (!vp.mobile || bd.h >= 44), `여러 개 «${bd && bd.text}» 보임 (${bd && `${bd.w}×${bd.h}`})`);
        if (SHOT) await page.screenshot({ path: `${SHOT}/inbox-bulk-${vp.w}.png` });
        await page.click('[data-testid="candidate-bulk-delete"]');
        check(await until(async () => (await st(a)) === 'rejected' && (await st(b)) === 'rejected'), '여러 개도 한 번에(확인창 없음)');
        check((await st(c)) === 'pending', '안 고른 후보는 그대로 (음성 대조)');
        check(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), '가로 넘침 없음');

        await openTalk(page, conv, '[data-testid="candidate-title"]');
        const tl = await seen(page, '[data-testid="candidate-basis"]');
        check(tl && tl.ok, `Q talk 패널에도 «왜 내 것» (${tl && tl.text})`);
        if (SHOT) await page.screenshot({ path: `${SHOT}/talk-${vp.w}.png` });
        const tb = await inCard(page, T('셋'), '[data-testid="candidate-quick-delete"]');
        check(tb && tb.ok, 'Q talk 휴지통 보임');
        await page.mouse.click(tb.x, tb.y);
        check(await until(async () => (await st(c)) === 'rejected' && !(await has(page, T('셋')))), 'Q talk 도 한 번에 지워진다');
        await until(() => page.$('[data-testid="candidate-trash-undo"]'));
                { const cov = await covers(page); check(cov.length === 0, `Q talk 알림이 입력창·단추를 덮지 않는다 (${cov.join(', ') || '없음'})`); }
        if (vp.w === 1440) {   // 양성 대조 — 옛 자리(화면 아래 가운데)로 옮기면 판정기가 잡아야 한다
          const move = (css) => page.evaluate((c) => { const e = [...document.querySelectorAll('[data-testid="candidate-trash-toast"]')].find((x) => x.getClientRects().length); if (e) e.style.cssText = c; }, css);
          await move('position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:9000;margin:0');
          const old = await covers(page); await move('');
          await page.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="candidate-trash-toast"]')].find((x) => x.getClientRects().length); if (e) e.style.bottom = '8px'; });
          const low = await undoAt(page); await move('');
          check(low && !low.hit, '대조군: 바닥 8px 이면 대화 단추에 깔린 것을 잡는다');
          check(old.length > 0, `대조군: 옛 자리면 덮임을 잡는다 (${old.join(', ')})`);
        }
        { const u = await undoAt(page); check(u && u.hit, `Q talk 긴 목록 — «되돌리기» 가 그 자리에서 눌린다 (${u && Math.round(u.x)},${u && Math.round(u.y)})`); if (SHOT) await page.screenshot({ path: `${SHOT}/talk-undo-${vp.w}.png` }); if (u) await page.mouse.click(u.x, u.y); }
        check(await until(async () => (await st(c)) === 'pending' && has(page, T('셋'))), 'Q talk 되돌리기');

        // Q mail · Q note — 같은 줄·같은 휴지통, 알림이 답장·입력 줄을 덮지 않는다(Fable 12-28 FAIL 두 건)
        for (const [name, pre, sql, path] of [
          ['Q mail', mailId, 'INSERT INTO task_candidates (email_thread_id, business_id, extracted_at, title, status, source_message_ids) VALUES (?, ?, NOW(), ?, \'pending\', JSON_ARRAY())', `/mail?folder=all&thread=${mailId}`],
          ['Q note', noteId, `INSERT INTO task_candidates (qnote_session_id, business_id, extracted_at, title, status, source_message_ids, extracted_by_user_id) VALUES (?, ?, NOW(), ?, 'pending', JSON_ARRAY(), ${OWNER})`, `/notes/${noteId}`],
        ]) {
          if (!pre) { check(false, `${name} — 시험할 메일·노트가 없다(미측정)`); continue; }
          const [cid] = await sequelize.query(sql, { replacements: [pre, WS, T(name)], logging: false }); made.push(cid);
          await goto(page, path);
          const vis = () => page.evaluate((tt) => [...document.querySelectorAll('[data-testid="candidate-title"]')].some((e) => { const r = e.getBoundingClientRect(); return e.value === tt && r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1; }), T(name));
          if (!(await until(vis, 5000))) {
            const op = await page.$('button[aria-label^="작업대 열기"], button[aria-label="작업대"], button[aria-label*="맥락"]');
            if (op) await op.click().catch(() => {});
            await until(vis, 4000);
          }
          const bl = await seen(page, '[data-testid="candidate-basis"]');
          check(bl && bl.ok, `${name} «왜 내 것» (${bl && bl.text})`);
          const x = await inCard(page, T(name), '[data-testid="candidate-quick-delete"]');
          if (SHOT) await page.screenshot({ path: `${SHOT}/${name.slice(2)}-${vp.w}.png` });
          if (!x) { check(false, `${name} 휴지통 없음`); continue; }
          await page.mouse.click(x.x, x.y);
          check(await until(async () => (await st(cid)) === 'rejected'), `${name} 한 번에 지워진다`);
          await sleep(500);
          const cov = await covers(page); check(cov.length === 0, `${name} 알림이 입력창·단추를 덮지 않는다 (${cov.join(', ') || '없음'})`);
          const vu = await page.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="candidate-trash-undo"]')].find((b) => b.getClientRects().length); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
          check(vu, `${name} «되돌리기» 가 화면 안에 보인다`);
          if (SHOT) await page.screenshot({ path: `${SHOT}/${name.slice(2)}-undo-${vp.w}.png` });
          await page.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="candidate-trash-undo"]')].find((b) => b.getClientRects().length); if (e) e.click(); });
          check(await until(async () => (await st(cid)) === 'pending'), `${name} 되돌리기`);
        }
        if (vp.w === 1440) {
          await page.evaluate(() => { try { localStorage.setItem('qtask_right_collapsed', '0'); } catch { /* */ } });
          await goto(page, '/tasks?scope=mine&tab=all');
          await until(() => has(page, T('셋')), 8000);
          const kb = await inCard(page, T('셋'), '[data-testid="candidate-quick-delete"]');
          check(kb && kb.ok, 'Q task 패널 휴지통 보임');
          if (kb) { await page.mouse.click(kb.x, kb.y); check(await until(async () => (await st(c)) === 'rejected'), 'Q task 에서도 실제로 지워진다(옛 결함: 늘 400)');
            await sleep(500); const u = await undoAt(page); check(u && u.hit, 'Q task 긴 목록 — «되돌리기» 가 그 자리에서 눌린다');
            const cov = await covers(page); check(cov.length === 0, `Q task 알림이 단추를 덮지 않는다 (${cov.join(', ') || '없음'})`);
            if (SHOT) await page.screenshot({ path: `${SHOT}/task-undo-${vp.w}.png` });
            if (u) await page.mouse.click(u.x, u.y); check(await until(async () => (await st(c)) === 'pending'), 'Q task 되돌리기'); }
          if (SHOT) await page.screenshot({ path: `${SHOT}/task-${vp.w}.png` });
        }
      } catch (e) { if (SHOT) await page.screenshot({ path: `${SHOT}/fail-${vp.w}.png` }).catch(() => {}); fails.push(`${vp.name}: ${e.message}`); console.log('  ✗', e.message); } finally { await browser.close(); }
    }
    for (const vp of VPS.filter((v) => v.w !== 1024)) {
      console.log(`[멤버 ${vp.name} ${vp.w}]`);
      const title = `[canary] 남의 것 ${vp.w}`; await mk(title);
      const n = (await q("SELECT COUNT(*) n FROM task_candidates WHERE conversation_id = ? AND status = 'pending'", [conv]))[0].n;
      const { browser, page } = await launch({ mobile: !!vp.mobile });
      try {
        await page.setViewport({ width: vp.w, height: vp.h, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
        await enter(page, 'member1@test.planq.kr', MEMBER);
        await openTalk(page, conv, '[data-testid="candidate-others"]');
        const o = await seen(page, '[data-testid="candidate-others"]');
        if (!o && SHOT) await page.screenshot({ path: `${SHOT}/member-fail.png` });
        check(o && o.ok && o.text.includes(`${n}건`), `«다른 사람이 정리할 후보» 한 줄 (${o && o.text})`);
        check(!(await has(page, title)) && !(await page.evaluate((t) => document.body.innerText.includes(t), title)), '남의 후보 제목·단추는 안 보인다');
        if (SHOT) await page.screenshot({ path: `${SHOT}/member-talk-${vp.w}.png` });
      } catch (e) { fails.push(`멤버 ${vp.name}: ${e.message}`); console.log('  ✗', e.message); } finally { await browser.close(); }
    }
  } finally {
    if (made.length) { await q("DELETE FROM work_events WHERE source_type = 'candidate' AND source_id IN (?)", [made]); await q('DELETE FROM task_candidates WHERE id IN (?)', [made]); }
    await q('DELETE FROM conversation_participants WHERE conversation_id = ?', [conv]); await q('DELETE FROM conversations WHERE id = ?', [conv]);
  }
  if (limited) console.log(`  [429] ${limited}번 — 요청 한도에 걸린 측정이다. 혼자 다시 돌린다`);
  console.log(`\n검사 ${checked}개 · 실패 ${fails.length}개`); fails.forEach((f) => console.log('  - ' + f));
  return [{ name: `업무 후보 책임자·버리기 (검사 ${checked}개)`, fail: fails.length + (checked ? 0 : 1), details: fails }];
}
module.exports = { name: '업무 후보 — 왜 내 것 · 한 번에 버리기 · 되돌리기 · 남의 것은 개수만', run };
if (require.main === module) {
  run().then(async (r) => { await sequelize.close(); process.exit(r[0].fail ? 1 : 0); }).catch(async (e) => { console.error(e); await sequelize.close(); process.exit(1); });
}
