// scripts/e2e/canary-qnote-noteask.js — Q note «노트에게 묻기» 화면 회귀 (2026-12-08 · Fable DESIGN-READY · docs/QNOTE_NOTE_ASK_DESIGN.md)
//
//   Irene: «녹음하면서 노트에 저장하다가 내가 개인질문 해서 지금까지 녹음한 것중에서 ai가 답하게 못할까?» · «다 저장한 후에도 물어보고 싶어.»
//
//   ① 기본 모드 3조합 — 답하는 쪽 + 녹음 중(일시정지) = «말할 답» · 듣는 쪽 + 녹음 중 = «노트에게 묻기» · 저장 후 = «노트에게 묻기»
//      (양성 대조군: 같은 판정 함수가 조합마다 뒤집힌다)
//   ② 저장 후 노트에서 묻기 → «내 질문» 묶음·답·근거 칩이 실제로 보인다(elementFromPoint) · 가로 넘침 없음 · 입력칸 안 잠김
//   ③ 근거 칩을 누르면 그 발화 블록이 화면 안으로 들어온다
//   ④ 새로고침 뒤에도 묶음에 남는다
//   ⑤ «내 질문» 을 펼친 채 «말할 답» → 목록이 접히고 답 첫 줄이 보인다(2026-12-28 — 답이 위로 지나가 안 보였다).
//      일시정지 노트는 기다리는 동안 목록을 다시 펼쳐도 보인다 · 끝난 노트도 그 답으로 간다. 대조군: 옛 동작(맨 바닥)으로 굴리면 안 보임.
//   폭: 폰 390 · 태블릿 820 · 데스크탑 1440. 노트는 실제 말소리(≈4초)로 만들고 끝에 지운다(묻기 LLM 3~4회).
const fs = require('fs');
const path = require('path');
const { launch, login, goto, sleep, CREDS } = require('./lib/browser');
const WebSocket = require('/opt/planq/dev-backend/node_modules/ws');

const QN = 'http://localhost:8000';
const VPS = [
  { name: '폰', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '태블릿', width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '데스크탑', width: 1440, height: 900 },
];
const WAV = fs.readFileSync(path.join(__dirname, 'fixtures/voice/question-pricing.wav')).subarray(44);

async function api(tok, method, p, body) {
  const r = await fetch(QN + p, { method, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  return { status: r.status, data: j && j.data };
}

async function makeNote(tok, biz) {
  const c = await api(tok, 'POST', '/api/sessions', { business_id: biz, title: '[확인용] 노트에게 묻기', meeting_languages: ['en'], capture_mode: 'microphone', my_role: 'answer' });
  const sid = c.data.id;
  const lt = 'noteask-' + Date.now();
  await api(tok, 'POST', `/api/sessions/${sid}/recorder/acquire`, { token: lt, device_id: 'canary', device_kind: 'desktop', platform: 'web' });
  const ws = new WebSocket(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${lt}`);
  const ev = [];
  ws.on('message', (m) => { try { ev.push(JSON.parse(m.toString())); } catch { /* */ } });
  await new Promise((r) => { ws.on('open', r); ws.on('error', r); });
  for (let i = 0; i < 80 && !ev.some((e) => e.type === 'ready'); i++) await sleep(100);
  for (let o = 0; o < WAV.length; o += 3200) { ws.send(WAV.subarray(o, o + 3200)); await sleep(100); }
  for (let i = 0; i < 60; i++) { ws.send(Buffer.alloc(3200)); await sleep(100); }
  ws.close(); await sleep(800);
  return { sid, finals: ev.filter((e) => e.type === 'finalized').length };
}

function probe() {
  const vis = (e) => {
    if (!e) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
    return !!el && (el === e || e.contains(el));
  };
  const bar = document.querySelector('[data-testid="qnote-manual-question"]');
  const inp = bar?.querySelector('input');
  return {
    mode: bar?.getAttribute('data-mode') || '',
    toggleSeen: [vis(document.querySelector('[data-testid="qnote-mode-say"]')), vis(document.querySelector('[data-testid="qnote-mode-ask"]'))],
    inputSeen: vis(inp), inputDisabled: !!inp?.disabled,
    placeholder: inp?.placeholder || '',
    panelSeen: vis(document.querySelector('[data-testid="qnote-ask-toggle"]')),
    items: document.querySelectorAll('[data-testid="qnote-ask-item"]').length,
    answer: ([...document.querySelectorAll('[data-testid="qnote-ask-answer"]')].pop()?.innerText || '').trim(),
    answerSeen: vis([...document.querySelectorAll('[data-testid="qnote-ask-answer"]')].pop()),
    citeSeen: vis(document.querySelector('[data-testid="qnote-ask-cite"]')),
    citeIsButton: document.querySelector('[data-testid="qnote-ask-cite"]')?.tagName === 'BUTTON',
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
}

/** 마지막 질문 카드의 답 첫 줄이 녹취 상자 안에 실제로 그려져 있는가 */
function sayProbe(toBottom) {
  const box = document.querySelector('[data-testid="qnote-transcript"]') || document.querySelector('[data-testid="qnote-review-scroll"]');
  const a = [...document.querySelectorAll('[data-testid="qnote-question-card"]')].pop()?.querySelector('[data-say-answer-text]');
  if (!box || !a) return { seen: false, msg: `상자 ${!!box} · 답 ${!!a}` };
  if (toBottom) box.scrollTop = box.scrollHeight;
  const b = box.getBoundingClientRect();
  const rg = document.createRange(); rg.selectNodeContents(a);
  const l = rg.getClientRects()[0];
  const el = document.elementFromPoint(l.left + 10, l.top + l.height / 2);
  const seen = l.top >= b.top - 1 && l.bottom <= b.bottom + 1 && !!el && a.contains(el);
  return { seen, open: document.querySelector('[data-testid="qnote-ask-toggle"]')?.getAttribute('aria-expanded'),
    msg: `상자 ${Math.round(b.top)}~${Math.round(b.bottom)} · 답 첫 줄 ${Math.round(l.top)}~${Math.round(l.bottom)} · «${a.innerText.slice(0, 30)}»` };
}

/** 목록을 펼친 채 «말할 답» 으로 묻고 답을 기다린다. reopen = 기다리는 동안 목록을 다시 펼친다 */
async function saySubmit(page, reopen) {
  const openList = () => page.evaluate(() => { const b = document.querySelector('[data-testid="qnote-ask-toggle"]'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); });
  const n0 = await page.evaluate(() => document.querySelectorAll('[data-testid="qnote-question-card"]').length);
  await openList();
  await page.evaluate(() => document.querySelector('[data-testid="qnote-mode-say"]').click());
  await page.type('[data-testid="qnote-manual-question"] input', '유지보수 비용은 얼마인가요?');
  await page.click('[data-testid="qnote-manual-submit"]');
  await page.waitForFunction((n) => document.querySelectorAll('[data-testid="qnote-question-card"]').length > n, { timeout: 40000 }, n0);
  if (reopen) await openList();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="qnote-question-card"]')].pop()?.dataset.answered === '1', { timeout: 60000 });
  await sleep(2000);
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  let note = null; let tok = null;
  for (const vp of VPS.filter((v) => !process.env.NOTEASK_ONLY || v.name === process.env.NOTEASK_ONLY)) {   // 예: NOTEASK_ONLY=데스크탑
    const { browser, page } = await launch({ mobile: !!vp.isMobile });
    try {
      await page.setViewport({ width: vp.width, height: vp.height, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
      await login(page);
      if (!tok) {
        const lj = await (await fetch('http://localhost:3003/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CREDS) })).json();
        tok = lj.data.token || lj.data.accessToken;
      }
      await goto(page, '/notes'); await sleep(1500);
      if (!note) {
        const me = await page.evaluate(async (t) => (await (await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${t}` } })).json()).data, tok);
        note = await makeNote(tok, Number(me.business_id || me.active_business_id));
        push('준비/실제 말소리 → 확정 문장', note.finals >= 1, `확정 ${note.finals} · 노트 ${note.sid}`);
      }
      // ① 기본 모드 3조합 — 일시정지(녹음 중) + 답하는 쪽 / 듣는 쪽, 저장 후
      await api(tok, 'PUT', `/api/sessions/${note.sid}`, { status: 'paused', my_role: 'answer' });
      await goto(page, `/notes/${note.sid}`); await sleep(2500);
      let p = await page.evaluate(probe);
      push(`${vp.name}/① 답하는 쪽 + 녹음 중 = «말할 답» · 알약 2칸 보임`, p.mode === 'say' && p.toggleSeen.every(Boolean), `모드 ${p.mode} · 알약 [${p.toggleSeen}]`);
      await api(tok, 'PUT', `/api/sessions/${note.sid}`, { my_role: 'listen' });
      await goto(page, `/notes/${note.sid}`); await sleep(2500);
      p = await page.evaluate(probe);
      push(`${vp.name}/① 듣는 쪽 + 녹음 중 = «노트에게 묻기» · «지금까지» 안내`, p.mode === 'ask' && /지금까지/.test(p.placeholder), `모드 ${p.mode} · «${p.placeholder}»`);
      await api(tok, 'PUT', `/api/sessions/${note.sid}`, { status: 'completed', my_role: 'answer' });
      await goto(page, `/notes/${note.sid}`); await sleep(2500);
      p = await page.evaluate(probe);
      push(`${vp.name}/① 저장 후(답하는 쪽이어도) = «노트에게 묻기»`, p.mode === 'ask' && /녹취와 자료에서 찾아/.test(p.placeholder), `모드 ${p.mode} · «${p.placeholder}»`);

      // ② 묻기 — 앞 폭에서 물은 것이 남아 있으므로 묶음을 펼쳐 센 뒤 비교한다(찾는 중 카드가 끝날 때까지)
      await page.evaluate(() => { const b = document.querySelector('[data-testid="qnote-ask-toggle"]'); if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); });
      await sleep(300);
      const before = (await page.evaluate(probe)).items;
      await page.click('[data-testid="qnote-manual-question"] input');
      await page.type('[data-testid="qnote-manual-question"] input', '상대가 무엇의 가격을 물었어?');
      const btnSeen = await page.evaluate(() => { const e = document.querySelector('[data-testid="qnote-manual-submit"]'); const r = e.getBoundingClientRect(); const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)); return !!el && (el === e || e.contains(el)); });
      push(`${vp.name}/② «묻기» 단추를 덮는 것 없음(우하단 대화 버튼 등)`, btnSeen, `보임 ${btnSeen}`);
      await page.click('[data-testid="qnote-manual-submit"]');
      await sleep(300);
      const mid = await page.evaluate(probe);
      for (let i = 0; i < 60; i++) { const q = await page.evaluate(probe); const busy = await page.evaluate(() => !!document.querySelector('[data-testid="qnote-ask-pending"]')); if (q.items > before && !busy) break; await sleep(500); }
      await sleep(400);
      p = await page.evaluate(probe);
      push(`${vp.name}/② 묻는 동안 입력칸 안 잠김`, mid.inputSeen && !mid.inputDisabled, `보임 ${mid.inputSeen} · 잠김 ${mid.inputDisabled}`);
      push(`${vp.name}/② 묶음·답·근거 칩이 보인다 · 가로 넘침 없음`, p.panelSeen && p.items === before + 1 && p.answerSeen && /pric|가격|요금|enterprise/i.test(p.answer) && p.citeSeen && !p.overflowX,
        `묶음 ${p.panelSeen} · 건수 ${before}→${p.items} · 답 «${p.answer.slice(0, 60)}» 보임 ${p.answerSeen} · 칩 ${p.citeSeen} · 넘침 ${p.overflowX}`);
      await page.screenshot({ path: `/tmp/qnote-noteask-${vp.width}.png` }).catch(() => null);
      // ③ 칩 → 블록
      if (p.citeIsButton) {
        await page.evaluate(() => document.querySelector('[data-testid="qnote-ask-cite"]').click());
        await sleep(900);
        const inView = await page.evaluate(() => {
          const el = document.querySelector('[data-block-id]');
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.bottom > 0 && r.top < window.innerHeight && r.height > 0;
        });
        push(`${vp.name}/③ 근거 칩 → 그 발화 블록이 화면 안`, inView, `화면 안 ${inView}`);
      } else push(`${vp.name}/③ 근거 칩이 단추(그 블록이 화면에 있음)`, false, '칩이 글로만 — 블록을 못 찾음');
      // ④ 새로고침
      const t4 = Date.now();
      await page.reload({ waitUntil: 'domcontentloaded' });
      // 고정 3초는 서버가 바쁠 때 헛빨강(2026-12-24) — 뜰 때까지 기다리되 걸린 시간을 적는다
      await page.waitForSelector('[data-testid="qnote-ask-toggle"]', { visible: true, timeout: 20000 }).catch(() => null);
      const waited = Date.now() - t4;
      await page.evaluate(() => document.querySelector('[data-testid="qnote-ask-toggle"]')?.click()); await sleep(400);
      p = await page.evaluate(probe);
      push(`${vp.name}/④ 새로고침 뒤에도 묶음에 남음`, p.items >= 1 && p.panelSeen, `건수 ${p.items} · 묶음 ${p.panelSeen} · ${waited}ms · ${page.url()}`);
      // ⑤ «말할 답» — 끝난 노트 → 일시정지 노트(목록 다시 펼침 포함) · 데스크탑은 낮은 창(550 — 녹취 칸이 답+아래 여백보다 작아야 옛 버그가 재현된다)도
      await saySubmit(page, false);
      let s = await page.evaluate(sayProbe, false);
      push(`${vp.name}/⑤ 끝난 노트 · 말할 답 첫 줄 보임 · 목록 접힘`, s.seen && s.open === 'false', `${s.msg} · 펼침 ${s.open}`);
      await api(tok, 'PUT', `/api/sessions/${note.sid}`, { status: 'paused', my_role: 'answer' });
      for (const [w, h] of (vp.isMobile ? [[vp.width, vp.height]] : [[vp.width, vp.height], [1280, 550]])) {
        await page.setViewport({ width: w, height: h, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
        await goto(page, `/notes/${note.sid}`); await sleep(2500);
        await saySubmit(page, false);
        s = await page.evaluate(sayProbe, false);
        push(`${vp.name} ${w}×${h}/⑤ 멈춘 노트 · 말할 답 첫 줄 보임 · 목록 접힘`, s.seen && s.open === 'false', `${s.msg} · 펼침 ${s.open}`);
        await saySubmit(page, true);
        s = await page.evaluate(sayProbe, false);
        push(`${vp.name} ${w}×${h}/⑤ 기다리는 동안 목록을 다시 펼쳐도 보임`, s.seen && s.open === 'true', `${s.msg} · 펼침 ${s.open}`);
        if (h === 550) {
          s = await page.evaluate(sayProbe, true);
          push('⑤ 대조군 — 옛 동작(맨 바닥)이면 안 보임', !s.seen, s.msg);
        }
      }
    } catch (e) {
      push(`${vp.name}/실행`, false, String(e && e.stack || e));
    } finally {
      await browser.close();
    }
  }
  if (note && tok) await api(tok, 'DELETE', `/api/sessions/${note.sid}`);
  return results;
}

module.exports = { name: 'qnotenoteask', run };
