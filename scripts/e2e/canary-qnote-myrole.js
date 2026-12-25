// scripts/e2e/canary-qnote-myrole.js — Q note «내 역할»(답하는 쪽 / 듣는 쪽) 화면 회귀 (2026-12-08 · Fable 설계 DESIGN-FIX)
//
//   Irene: «노트의 역할에 따라 대면미팅도 질문 답변을 내가 하거나 아니면 내가 듣기만 하다 궁금해서 질문할 수도 있잖아.
//          이걸 혼란없게 할 정리할 방법이 있을까? Ui나 표시로?»
//
//   ① 대면 회의 설정 창 — «내 역할» 칩 2개가 보인다(elementFromPoint) · 기본 «답하는 쪽» · 도움말 한 줄
//   ② 목적 «강의» → 역할이 «듣는 쪽» 으로 따라감 · 역할을 직접 누른 뒤에는 목적을 바꿔도 안 따라감
//   ③ 녹음 멈춘 노트(실제 말소리로 질문 1개) — «듣는 쪽»: 카드 배지 «들린 질문» · 회색 카드 · 자동 답 없음 ·
//      [답 찾기] 가 흰 외곽선(빨강 아님) · 상단 «내 역할» 토글이 보이고 «듣는 쪽» 이 눌려 있음 · 입력칸 기본 «노트에게 묻기» ·
//      «말할 답» 탭 이름이 «설명»(2026-12-24 D92 — 옛 «AI 설명»)
//   ④ 토글로 «답하는 쪽» → 서버 값이 answer · 배지 «답할 질문» · 강조색(양성 대조군: ③ 과 다른 판정) · «다음 질문부터» 안내 줄 ·
//      [내 질문이에요] → 확인창에 사라질 카드 수(취소)
//   ⑤ 녹음이 끝난 노트 — 역할은 토글이 아니라 글씨(바꿔도 달라지는 동작이 없다)
//   ⑥ 듣는 쪽 카드는 답을 찾는 중·찾은 뒤에도 회색(2026-12-10 — 답이 오면 흰색으로 바뀌던 것)
//   (2026-12-08 Fable 완성 화면 점검 FAIL 지적 1~9 반영 — 시작 창 목소리 안내 겹침 0 도 잰다)
//   폭: 폰 390 · 태블릿 820 · 데스크탑 1440. 노트는 dev q-note 에 실제 녹음(말소리 wav ≈ 4초 · STT 과금 1분 미만)으로 만들고 끝에 지운다.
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
const Q1 = fs.readFileSync(path.join(__dirname, 'fixtures/voice/question-pricing.wav')).subarray(44);

async function api(tok, method, p, body) {
  const r = await fetch(QN + p, { method, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  return { status: r.status, data: j && j.data };
}

// 실제 말소리로 질문 1개를 받은 노트 — «듣는 쪽» 이라 자동 답은 없다(서버가 막는다)
async function makeNote(tok, biz) {
  const c = await api(tok, 'POST', '/api/sessions', { business_id: biz, title: '[확인용] 내 역할 — 듣는 쪽', meeting_languages: ['en'], capture_mode: 'microphone', my_role: 'listen' });
  const sid = c.data.id;
  const lt = 'myrole-' + Date.now();
  await api(tok, 'POST', `/api/sessions/${sid}/recorder/acquire`, { token: lt, device_id: 'canary', device_kind: 'desktop', platform: 'web' });
  const ws = new WebSocket(`ws://localhost:8000/ws/live?session_id=${sid}&token=${tok}&lock_token=${lt}`);
  const ev = [];
  ws.on('message', (m) => { try { ev.push(JSON.parse(m.toString())); } catch { /* */ } });
  await new Promise((r) => { ws.on('open', r); ws.on('error', r); });
  for (let i = 0; i < 80 && !ev.some((e) => e.type === 'ready'); i++) await sleep(100);
  for (let o = 0; o < Q1.length; o += 3200) { ws.send(Q1.subarray(o, o + 3200)); await sleep(100); }
  for (let i = 0; i < 100; i++) { ws.send(Buffer.alloc(3200)); await sleep(100); }
  ws.close(); await sleep(800);
  return { sid, questions: ev.filter((e) => e.type === 'enrichment' && e.is_question).length, answers: ev.filter((e) => e.type === 'answer_ready').length };
}

function seen(sel) {
  const e = document.querySelector(sel);
  if (!e) return false;
  const r = e.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
  return !!el && (el === e || e.contains(el));
}
function probeStart() {
  const d = [...document.querySelectorAll('[aria-modal="true"]')].find((e) => e.querySelector('[data-testid="qnote-start-mode"]'));
  if (!d) return { open: false };
  const a = d.querySelector('[data-testid="qnote-start-role-answer"]');
  const l = d.querySelector('[data-testid="qnote-start-role-listen"]');
  const vis = (e) => {
    if (!e) return false;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
    return r.width > 4 && !!el && (el === e || e.contains(el));
  };
  return {
    open: true,
    visible: [vis(a), vis(l)],
    checked: a?.getAttribute('aria-checked') === 'true' ? 'answer' : l?.getAttribute('aria-checked') === 'true' ? 'listen' : '',
    hint: (d.querySelector('[data-testid="qnote-start-role-hint"]')?.innerText || '').trim(),
    voiceOverlap: (() => {
      const v = d.querySelector('[data-testid="qnote-start-role-voice"]');
      if (!v) return null;
      const a1 = v.querySelector('span')?.getBoundingClientRect(); const b1 = v.querySelector('a')?.getBoundingClientRect();
      if (!a1 || !b1) return null;
      return !(a1.right <= b1.left || b1.right <= a1.left || a1.bottom <= b1.top || b1.bottom <= a1.top);
    })(),
  };
}
async function clickInModal(page, sel) {
  await page.evaluate((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center' }); e.click(); }, sel);
  await sleep(250);
}
async function clickPurpose(page, word) {
  await page.evaluate((w) => {
    const d = [...document.querySelectorAll('[aria-modal="true"]')].find((e) => e.querySelector('[data-testid="qnote-start-mode"]'));
    const b = [...d.querySelectorAll('button')].find((x) => (x.innerText || '').trim() === w);
    b.scrollIntoView({ block: 'center' }); b.click();
  }, word);
  await sleep(250);
}
function probeNote() {
  const card = document.querySelector('[data-testid="qnote-question-card"]');
  const badge = card?.querySelector('[data-testid="qnote-question-role-badge"]');
  const bar = document.querySelector('[data-testid="qnote-my-role"]');
  const btns = bar ? [...bar.querySelectorAll('button')] : [];
  const vis = (e) => {
    if (!e) return false;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
    return r.width > 4 && !!el && (el === e || e.contains(el));
  };
  const find = card && card.querySelector('[data-testid="qnote-question-find"]');
  const inp = document.querySelector('[data-testid="qnote-manual-question"] input');
  const mine = card && card.querySelector('[data-testid="qnote-question-mark-mine"]');
  return {
    card: !!card,
    badge: (badge?.innerText || '').trim(),
    badgeSeen: vis(badge),
    border: card ? getComputedStyle(card).borderLeftColor : '',
    answerPanel: !!card && /AI|답변|Answer/.test([...card.querySelectorAll('div')].map((x) => x.dataset?.tier || '').join('')),
    findSeen: vis(find),
    findText: (find?.innerText || '').trim(),
    findBg: find ? getComputedStyle(find).backgroundColor : '',
    mineSeen: vis(mine),
    sayTab: (document.querySelector('[data-testid="qnote-mode-say"]')?.innerText || '').trim(),
    askOn: document.querySelector('[data-testid="qnote-mode-ask"]')?.getAttribute('aria-selected') === 'true',
    notice: (document.querySelector('[data-testid="qnote-my-role-notice"]')?.innerText || '').trim(),
    readonly: (document.querySelector('[data-testid="qnote-my-role-readonly"]')?.innerText || '').trim(),
    toggleSeen: btns.map(vis),
    toggleChecked: btns.find((b) => b.getAttribute('aria-checked') === 'true')?.dataset.testid || '',
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    placeholder: inp?.placeholder || '',
  };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  let note = null; let tok = null;
  for (const vp of VPS) {
    const { browser, page } = await launch({ mobile: !!vp.isMobile });
    try {
      await page.setViewport({ width: vp.width, height: vp.height, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
      await login(page);
      if (!tok) {
        const lj = await (await fetch('http://localhost:3003/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CREDS) })).json();
        tok = lj.data.token || lj.data.accessToken;
      }
      await goto(page, '/notes');
      await sleep(2000);
      await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('qnote-meeting-start')) localStorage.removeItem(k); });

      // ① 설정 창
      await page.waitForSelector('[data-testid="qnote-new"]', { visible: true, timeout: 15000 });
      await page.click('[data-testid="qnote-new"]');
      await page.waitForSelector('[data-testid="qnote-new-offline"]', { visible: true, timeout: 10000 });
      await page.click('[data-testid="qnote-new-offline"]'); await sleep(700);
      let s = await page.evaluate(probeStart);
      if (s.voiceOverlap !== null) push(`${vp.name}/① 목소리 안내 문장과 [목소리 등록] 이 겹치지 않음`, s.voiceOverlap === false, `겹침 ${s.voiceOverlap}`);
      push(`${vp.name}/① 역할 칩 2개가 보인다 · 기본 답하는 쪽`, s.open && s.visible.every(Boolean) && s.checked === 'answer' && /AI|답/.test(s.hint),
        `열림 ${s.open} · 보임 [${s.visible}] · 선택 ${s.checked} · 도움말 «${s.hint}»`);
      // ② 목적 강의 → 듣는 쪽
      await clickPurpose(page, '강의');
      s = await page.evaluate(probeStart);
      push(`${vp.name}/② 목적 «강의» → 역할 듣는 쪽`, s.checked === 'listen', `선택 ${s.checked} · 도움말 «${s.hint}»`);
      await clickInModal(page, '[data-testid="qnote-start-role-answer"]');
      await clickPurpose(page, '회의');
      await clickPurpose(page, '강의');
      s = await page.evaluate(probeStart);
      push(`${vp.name}/② 직접 고른 역할은 목적을 바꿔도 그대로`, s.checked === 'answer', `선택 ${s.checked}`);
      await page.evaluate(() => {
        const d = [...document.querySelectorAll('[aria-modal="true"]')].find((e) => e.querySelector('[data-testid="qnote-start-mode"]'));
        const b = d && [...d.querySelectorAll('button')].find((x) => /^(취소|Cancel)$/.test((x.innerText || '').trim()));
        if (b) b.click();
        for (const k of Object.keys(localStorage)) if (k.includes('qnote-meeting-start')) localStorage.removeItem(k);
      });
      await sleep(400);

      // ③ 노트 화면 (듣는 쪽)
      if (!note) {
        const me = await page.evaluate(async (t) => (await (await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${t}` } })).json()).data, tok);
        const biz = Number(me.business_id || me.active_business_id);
        note = await makeNote(tok, biz);
        const d = await api(tok, 'POST', '/api/sessions', { business_id: biz, title: '[확인용] 내 역할 — 끝난 노트', meeting_languages: ['en'], capture_mode: 'microphone', my_role: 'listen' });
        note.doneSid = d.data.id;
        await api(tok, 'PUT', `/api/sessions/${note.doneSid}`, { status: 'completed' });
        push('준비/실제 말소리 → 질문 감지 · 듣는 쪽이라 자동 답 0', note.questions >= 1 && note.answers === 0, `질문 ${note.questions} · 자동 답 ${note.answers} · 노트 ${note.sid}`);
      } else {
        await api(tok, 'PUT', `/api/sessions/${note.sid}`, { my_role: 'listen' });
      }
      await goto(page, `/notes/${note.sid}`);
      await sleep(3000);
      let n = await page.evaluate(probeNote);
      push(`${vp.name}/③ 듣는 쪽 — 배지 «들린 질문» · 회색 · [답 찾기] 흰 외곽선`, n.card && n.badge === '들린 질문' && n.badgeSeen && /148, 163, 184/.test(n.border) && n.findSeen && n.findText === '답 찾기' && /255, 255, 255/.test(n.findBg),
        `카드 ${n.card} · 배지 «${n.badge}» 보임 ${n.badgeSeen} · 왼선 ${n.border} · 버튼 «${n.findText}» ${n.findBg} 보임 ${n.findSeen}`);
      push(`${vp.name}/③ 듣는 쪽 — 기본 탭 «노트에게 묻기» · 다른 탭 이름 «설명» · [내 질문이에요] 없음`, n.askOn && n.sayTab === '설명' && !n.mineSeen,
        `묻기 선택 ${n.askOn} · 탭 «${n.sayTab}» · 내 질문이에요 ${n.mineSeen}`);
      push(`${vp.name}/③ 상단 «내 역할» 토글이 보임 · 듣는 쪽 눌림 · 가로 넘침 없음`, n.toggleSeen.length === 2 && n.toggleSeen.every(Boolean) && n.toggleChecked === 'qnote-my-role-listen' && !n.overflowX,
        `보임 [${n.toggleSeen}] · 눌림 ${n.toggleChecked} · 넘침 ${n.overflowX}`);
      // 2026-12-08 «노트에게 묻기» — 듣는 쪽·저장된 노트는 질문 줄 기본이 «노트에게 묻기»(녹취에서 찾아 답) 로 바뀌었다(Fable)
      push(`${vp.name}/③ 입력칸 «…녹취와 자료에서 찾아 답해요»(노트에게 묻기 기본)`, /녹취와 자료에서 찾아/.test(n.placeholder), `«${n.placeholder}»`);
      await page.screenshot({ path: `/tmp/qnote-myrole-${vp.width}-listen.png` }).catch(() => null);

      // ④ 토글 → 답하는 쪽 (양성 대조군 — 같은 판정이 뒤집혀야 한다)
      await page.evaluate(() => document.querySelector('[data-testid="qnote-my-role-answer"]').click());
      await sleep(1500);
      const srv = await api(tok, 'GET', `/api/sessions/${note.sid}`);
      n = await page.evaluate(probeNote);
      push(`${vp.name}/④ 토글 → 서버 answer · 배지 «답할 질문» · 강조색`, srv.data?.my_role === 'answer' && n.badge === '답할 질문' && /244, 63, 94/.test(n.border) && n.toggleChecked === 'qnote-my-role-answer',
        `서버 ${srv.data?.my_role} · 배지 «${n.badge}» · 왼선 ${n.border} · 눌림 ${n.toggleChecked}`);
      push(`${vp.name}/④ 녹음 중 전환 안내 «다음 질문부터…» · 버튼 «답변 생성»(빨강)`, /다음 질문부터/.test(n.notice) && n.findText !== '답 찾기' && !/255, 255, 255/.test(n.findBg),
        `안내 «${n.notice}» · 버튼 «${n.findText}» ${n.findBg}`);
      if (n.mineSeen) {
        await page.evaluate(() => document.querySelector('[data-testid="qnote-question-mark-mine"]').click());
        await sleep(500);
        const dlg = await page.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"]')].pop(); return d ? d.innerText : ''; });
        push(`${vp.name}/④ [내 질문이에요] → 확인창에 사라질 카드 수`, /카드 \d+개가 사라/.test(dlg), `«${dlg.replace(/\s+/g, ' ').slice(0, 120)}»`);
        await page.keyboard.press('Escape'); await sleep(300);
        const still = await page.evaluate(() => document.querySelectorAll('[data-testid="qnote-question-card"]').length);
        push(`${vp.name}/④ 확인창 취소 → 카드 그대로`, still >= 1, `카드 ${still}`);
      } else {
        push(`${vp.name}/④ [내 질문이에요] 버튼이 보임(대면·답하는 쪽·남의 화자)`, false, '안 보임');
      }
      await api(tok, 'PUT', `/api/sessions/${note.doneSid}`, { my_role: 'listen' });
      await goto(page, `/notes/${note.doneSid}`);
      await sleep(2500);
      n = await page.evaluate(probeNote);
      push(`${vp.name}/⑤ 끝난 노트 — 역할 토글 없음 · 글씨 «듣는 쪽»`, n.readonly === '듣는 쪽' && n.toggleSeen.length === 0,
        `글씨 «${n.readonly}» · 토글 ${n.toggleSeen.length}`);
      await page.screenshot({ path: `/tmp/qnote-myrole-${vp.width}-answer.png` }).catch(() => null);
    } catch (e) {
      push(`${vp.name}/실행`, false, String(e && e.stack || e));
    } finally {
      await browser.close();
    }
  }
  // ⑥ 듣는 쪽 카드가 답을 찾은 뒤에도 회색(2026-12-10 — 옛 식 `$heard && !$answered` 가 답이 오면 흰색으로 바꿨다).
  //    첫 폭에서 [답 찾기] 를 실제로 눌러 답을 받고(누르는 중·받은 뒤 둘 다 잰다), 다른 폭은 저장된 답으로 다시 연다.
  //    양성 대조군: 옛 식 빌드(12-10 고치기 전 dev)에서 이 줄이 빨강이었다.
  const cardState = () => {
    const c = document.querySelector('[data-testid="qnote-question-card"]');
    return { bg: c ? getComputedStyle(c).backgroundColor : '', answered: c?.dataset.answered || '', badge: c?.dataset.roleBadge || '',
      loading: !!c && !!c.querySelector('[data-testid="qnote-question-find"]:disabled') };
  };
  if (note && tok) {
    await api(tok, 'PUT', `/api/sessions/${note.sid}`, { my_role: 'listen' });
    for (const vp of VPS) {
      const { browser, page } = await launch({ mobile: !!vp.isMobile });
      try {
        await page.setViewport({ width: vp.width, height: vp.height, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
        await login(page);
        await goto(page, `/notes/${note.sid}`);
        await sleep(3000);
        let c = await page.evaluate(cardState);
        const clicked = c.answered !== '1' && await page.evaluate(() => {
          const b = document.querySelector('[data-testid="qnote-question-card"] [data-testid="qnote-question-find"]');
          if (!b) return false;
          b.scrollIntoView({ block: 'center' }); b.click(); return true;
        });
        if (clicked) {
          await sleep(200);
          const during = await page.evaluate(cardState);
          push(`${vp.name}/⑥ [답 찾기] 누르는 중에도 듣는 쪽 카드 회색`, /248, 250, 252/.test(during.bg), `배경 ${during.bg} · 찾는 중 ${during.loading}`);
          for (let i = 0; i < 90 && c.answered !== '1'; i++) { await sleep(500); c = await page.evaluate(cardState); }
        }
        push(`${vp.name}/⑥ 답 있는 듣는 쪽 카드 배경 = 회색(248,250,252)`, c.answered === '1' && c.badge === 'heard' && /248, 250, 252/.test(c.bg),
          `답 ${c.answered} · 배지 ${c.badge} · 배경 ${c.bg}`);
        await page.screenshot({ path: `/tmp/qnote-myrole-${vp.width}-heard-answered.png` }).catch(() => null);
      } catch (e) {
        push(`${vp.name}/⑥ 실행`, false, String(e && e.stack || e));
      } finally {
        await browser.close();
      }
    }
  }
  if (note && tok) { await api(tok, 'DELETE', `/api/sessions/${note.sid}`); if (note.doneSid) await api(tok, 'DELETE', `/api/sessions/${note.doneSid}`); }
  return results;
}

module.exports = { name: 'qnotemyrole', run };
