// scripts/e2e/canary-qnote-summary.js — 노트 요약 두 방식(간략요약/총정리) + AI로 수정·되돌리기 화면 (2026-12-24 · Fable 설계 D88)
//   Irene: «노트를 요약할 때 간략요약이랑 총정리 방식 둘 다 가능하게 할 수 있어? 그리고 ai로 요청해서 수정 가능하지?»
//   서버 규칙(권한·가드·동시 요청)은 q-note/scripts/check_note_summary.py. 여기는 «보이는가·눌리는가» 만 — 3폭.
//     a 알약 전환 → 본문이 바뀐다 · 새로고침 뒤 유지   b «칸|칸» 줄이 진짜 표 · 가로로 안 넘침   c 접으면 본문·수정 줄이 사라짐, 접힌 채 [AI로 수정] → 펼쳐짐
//     d (데스크탑 · 진짜 AI) 수정 → «AI로 고침» 줄 → 되돌리기 → 처음 글   e 열람자 — 수정·되돌리기 없음(대조군 = 생성자는 있음)
//     f 공유 링크 — 간략요약이 총정리 위   g 글 메모 — 같은 칸   h 옛 노트(간략 없음) — «간략요약 만들기»
require('./lib/mem-slot');
const { execFileSync } = require('child_process');
const { launch, login, goto, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const DB = '/opt/planq/q-note/data/qnote.db';
const OWNER = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const READER = { email: 'member1@test.planq.kr', password: 'Test1234!' };
const VPS = [
  { name: '폰', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '태블릿', width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '데스크탑', width: 1440, height: 900 },
];
const SHOT = process.env.SHOT_DIR || '/tmp';
const FULL = ['■ 결정 사항', '- 견적 1,200만 원 확정', '', '■ 할 일', '', '할 일 | 담당 | 기한', '시안 전달 | 박팀장 | 2월 10일', '서버 이전 | 김대표 | 2월 28일', '',
  '■ 논의 내용', '- 지난 업체는 응답이 느렸다'].join('\n');
const BRIEF = ['견적 1,200만 원으로 확정했다.', '', '■ 결정', '- 견적 1,200만 원 확정', '', '■ 할 일', '- 시안 전달 — 담당: 박팀장 · 기한: 2월 10일'].join('\n');
const LINES = ['견적은 1,200만 원으로 확정하시죠.', '시안은 박팀장이 2월 10일까지 보내 주세요.', '서버 이전은 제가 2월 28일까지 하겠습니다.', '지난 업체는 응답이 느려서 힘들었어요.'];

function sql(ops) {
  const script = 'import sqlite3,json,sys\nc=sqlite3.connect(sys.argv[1],timeout=20)\nout=[]\nfor s,p in json.loads(sys.argv[2]):\n  k=c.execute(s,p); out.append([k.lastrowid,k.fetchall()])\nc.commit()\nprint(json.dumps(out))';
  return JSON.parse(execFileSync('python3', ['-c', script, DB, JSON.stringify(ops)], { encoding: 'utf-8' }));
}

function seed(uid, { brief = true, text = false, token = null } = {}) {
  const [[sid]] = sql([["INSERT INTO sessions (business_id,user_id,title,status,input_type,visibility,meeting_languages,summary_full,summary_key_points,summary_brief,summary_rev,summary_brief_rev,share_token,body,brief,pasted_context) VALUES (6,?,?,'completed',?,?,'[\"ko\"]',?,?,?,1,?,?,?,'ZQ적은글','ZQ붙인글')",
    [uid, '카나리 요약 두 방식', text ? 'text' : 'voice', token ? 'L4' : 'L3', FULL, '["견적 1,200만 원"]', brief ? BRIEF : null, brief ? 1 : null, token,
      text ? JSON.stringify({ type: 'doc', content: LINES.map((l) => ({ type: 'paragraph', content: [{ type: 'text', text: l }] })) }) : null]]]);
  if (!text) sql(LINES.map((l, i) => ['INSERT INTO utterances (session_id,original_text,start_time,end_time,is_final) VALUES (?,?,?,?,1)', [sid, l, i * 5, i * 5 + 4]]));
  return sid;
}

function look() {
  const seen = (sel) => {
    const e = document.querySelector(sel); if (!e) return false;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
    const x = document.elementFromPoint(Math.round(r.left + Math.min(r.width / 2, 60)), Math.round(r.top + Math.min(r.height / 2, 20)));
    return !!x && (x === e || e.contains(x));
  };
  const t = (id) => `[data-testid="${id}"]`;
  const body = document.querySelector(t('note-summary-body')); const acts = document.querySelector(t('note-summary-actions'));
  const tbl = body && body.querySelector('table');
  return {
    pillB: seen(t('note-summary-mode-brief')), pillF: seen(t('note-summary-mode-full')), full: seen(t('note-summary-full')), brief: seen(t('note-summary-brief')),
    edit: seen(t('note-summary-edit')), copy: seen(t('note-summary-copy')), bar: seen(t('note-summary-edit-bar')), undo: seen(t('note-summary-undo')), make: seen(t('note-summary-make-brief')),
    body: !!body, table: !!tbl, rawPipe: !!body && body.innerText.includes(' | '),
    over: Math.max(body ? body.scrollWidth - body.clientWidth : 0, acts ? acts.scrollWidth - acts.clientWidth : 0, document.documentElement.scrollWidth - window.innerWidth),
    btnH: [...(acts ? acts.querySelectorAll('button') : [])].map((b) => Math.round(b.getBoundingClientRect().height)),
    text: body ? body.innerText : '', change: (document.querySelector(t('note-summary-change')) || {}).innerText || '', err: (document.querySelector(t('note-summary-error')) || {}).innerText || '',
  };
}
const tap = (page, id) => page.evaluate((x) => { const e = document.querySelector(`[data-testid="${x}"]`); if (e) e.click(); return !!e; }, id);

async function run() {
  const results = []; const made = [];
  const push = (n, ok, d) => results.push({ name: `qnotesummary:${n}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : [JSON.stringify(d).slice(0, 700)] });
  const uidOf = async (c) => (await (await fetch('http://localhost:3003/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json()).data.user.id;
  const token = `canary-sum-${Date.now()}`;
  try {
    const uid = await uidOf(OWNER);
    const sid = seed(uid); made.push(sid);
    const old = seed(uid, { brief: false }); made.push(old);
    const memo = seed(uid, { text: true }); made.push(memo);
    const pub = seed(uid, { token }); made.push(pub);
    const open = async (page, id) => { await goto(page, `/notes/${id}`); for (let i = 0; i < 40; i++) { if ((await page.evaluate(look)).body) break; await sleep(300); } await sleep(400); };

    for (const vp of VPS) {
      const { browser, page } = await launch({ mobile: !!vp.isMobile });
      try {
        await page.setViewport(vp);
        await login(page, OWNER);
        await page.evaluate(() => { Object.keys(localStorage).filter((k) => /qnote_summary_(mode|collapsed)/.test(k)).forEach((k) => localStorage.removeItem(k)); });
        await open(page, sid);
        let s = await page.evaluate(look);
        push(`${vp.name}/a 기본은 총정리 · 알약·단추 보임`, s.pillB && s.pillF && s.full && !s.brief && s.edit && s.copy, s);
        push(`${vp.name}/b 표로 그려짐 · 가로 안 넘침 · 단추 32px`, s.table && !s.rawPipe && s.over <= 1 && s.btnH.every((h) => h >= 24 && h <= 36), s);
        await page.screenshot({ path: `${SHOT}/qnsum-full-${vp.width}.png` });
        await tap(page, 'note-summary-mode-brief'); await sleep(300); s = await page.evaluate(look);
        push(`${vp.name}/a 간략요약으로 바뀜`, s.brief && !s.full && s.text.includes('확정했다'), s);
        await open(page, sid); s = await page.evaluate(look);
        push(`${vp.name}/a 새로고침 뒤에도 간략요약`, s.brief && !s.full, s);
        await tap(page, 'note-summary-edit'); await sleep(300); s = await page.evaluate(look);
        push(`${vp.name}/c [AI로 수정] → 입력 줄 · 고칠 대상 이름`, s.bar && s.text.includes('간략요약') && s.over <= 1, s);
        await page.screenshot({ path: `${SHOT}/qnsum-edit-${vp.width}.png` });
        await tap(page, 'note-summary-edit');
        await page.evaluate(() => document.querySelector('[data-testid="note-summary-actions"]').parentElement.querySelector('button[aria-expanded]').click()); await sleep(200);
        s = await page.evaluate(look); push(`${vp.name}/c 접으면 본문 없음`, !s.body, s);
        await tap(page, 'note-summary-edit'); await sleep(300); s = await page.evaluate(look);
        push(`${vp.name}/c 접힌 채 [AI로 수정] → 펼쳐짐`, s.body && s.bar, s);
        await open(page, old); s = await page.evaluate(look);
        push(`${vp.name}/h 옛 노트 — 간략요약 만들기`, s.pillB && s.make && !s.brief, s);
        await goto(page, `/notes/${memo}`); await sleep(2500);
        if (!(await tap(page, 'memo-ai-summary'))) { await page.evaluate(() => { const b = [...document.querySelectorAll('button[aria-haspopup="menu"]')].pop(); if (b) b.click(); }); await sleep(300); await tap(page, 'memo-ai-summary-menu'); }
        await sleep(500); s = await page.evaluate(look);
        const head = await page.evaluate(() => { const h = document.querySelector('[data-testid="memo-ai-panel"] h3'); const x = [...h.parentElement.children].find((e) => e.tagName === 'BUTTON'); const a = h.getBoundingClientRect(); const b = x.getBoundingClientRect();
          return { h: Math.round(a.height), dy: Math.round(Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2)), right: Math.round(h.parentElement.getBoundingClientRect().right - b.right) }; });
        push(`${vp.name}/g 메모 머리 — 제목 한 줄 · 닫기가 같은 줄 오른쪽 끝`, head.h <= 28 && head.dy <= 6 && head.right <= 2, head);
        push(`${vp.name}/g 메모도 같은 칸`, s.pillB && s.brief && s.edit && s.over <= 1, s);
        await page.screenshot({ path: `${SHOT}/qnsum-memo-${vp.width}.png` });

        if (vp.name === '데스크탑') {
          await open(page, sid);
          await tap(page, 'note-summary-mode-full'); await sleep(200);
          const first = (await page.evaluate(look)).text;
          await tap(page, 'note-summary-edit'); await sleep(200);
          await page.type('[data-testid="note-summary-edit-bar"] textarea', '논의 내용은 빼 줘'); await page.keyboard.press('Enter');
          for (let i = 0; i < 120; i++) { await sleep(500); s = await page.evaluate(look); if (s.undo || s.err) break; }
          push('d AI로 수정(진짜 AI) — 논의 내용이 빠지고 «AI로 고침» 줄', s.undo && s.change.includes('논의 내용은 빼 줘') && !/■ 논의/.test(s.text) && s.text.includes('1,200') && !s.bar, s);
          await page.screenshot({ path: `${SHOT}/qnsum-revised.png` });
          await tap(page, 'note-summary-undo'); await sleep(1500); s = await page.evaluate(look);
          push('d 되돌리기 → 처음 글', !s.undo && s.text.includes('지난 업체는 응답이 느렸다'), { first, now: s.text });
          await open(page, sid); s = await page.evaluate(look);
          push('d 다시 열어도 처음 글', s.text === first, { first, now: s.text });
        }
      } finally { await browser.close().catch(() => {}); }
    }

    // g 만든 사람만 보는 것(D101) — 만든 사람에게는 설정·질문 단추와 적은 글, 열람자에게는 단추도 글도 없다(3폭)
    const priv = () => { const vis = (re) => [...document.querySelectorAll('button')].some((b) => re.test(b.getAttribute('aria-label') || '') && b.getClientRects().length);
      return { settings: vis(/설정 보기|View settings/), questions: vis(/질문 보기|질문 목록|questions/i), leak: document.body.innerText.includes('ZQ') }; };
    for (const who of ['만든 사람', '열람자']) {
      const { browser, page } = await launch();
      try {
        await (who === '만든 사람' ? login(page, OWNER) : login(page, READER));
        for (const vp of VPS) {
          // 노트를 정말 받았나(200) — 브라우저의 resource 목록은 250개에서 멈춰, 첫 화면 파일이 많으면 노트 응답이 빠져 헛빨강이 났다(2026-12-26)
          let net = false; const onRes = (r) => { if (r.status() === 200 && new RegExp(`/sessions/${sid}(\\?|$)`).test(r.url())) net = true; }; page.on('response', onRes);
          await page.setViewport(vp); await open(page, sid); page.off('response', onRes);
          let v = await page.evaluate(priv);
          if (who === '만든 사람') {
            await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /설정 보기|View settings/.test(b.getAttribute('aria-label') || ''))?.click()); await sleep(400);
            v = { ...v, leak: await page.evaluate(() => ['ZQ적은글', 'ZQ붙인글'].every((x) => document.body.innerText.includes(x))) };
            push(`${vp.name}/g 만든 사람 — 설정·질문 단추 · 설정 창에 적은 글`, v.settings && v.questions && v.leak, v);
          } else {
            push(`${vp.name}/g 열람자 — 단추도 적은 글도 없음`, net && !v.settings && !v.questions && !v.leak, { ...v, net });
          }
        }
      } finally { await browser.close().catch(() => {}); }
    }

    const { browser, page } = await launch();
    try {
      await page.setViewport(VPS[2]);
      await login(page, READER); await open(page, sid);
      let s = await page.evaluate(look);
      push('e 열람자 — 알약·복사는 있고 수정·되돌리기는 없음', s.pillB && s.copy && !s.edit && !s.undo && s.full, s);
      await open(page, old); s = await page.evaluate(look);
      push('e 열람자·옛 노트 — 알약·만들기 없음', s.full && !s.pillB && !s.make, s);
      const anon = await (await browser.createBrowserContext()).newPage(); await anon.setViewport(VPS[0]);
      await anon.goto(`${BASE}/public/qnote-sessions/${token}`, { waitUntil: 'networkidle2' }); await sleep(800);
      const p = await anon.evaluate(() => { const b = document.querySelector('[data-testid="public-qnote-brief"]'); const t = document.querySelector('table');
        return { brief: b ? b.innerText : '', order: !!b && !!t && b.getBoundingClientRect().top < t.getBoundingClientRect().top, over: document.documentElement.scrollWidth - window.innerWidth, raw: document.body.innerText.includes(' | '), leak: document.body.innerText.includes('ZQ') }; });
      push('f 공유 링크 — 간략요약이 위 · 표 · 안 넘침', p.brief.includes('확정했다') && p.order && p.over <= 1 && !p.raw, p);
      push('g 공유 링크 — 적은 글 없음', !p.leak, p.leak);
      await anon.screenshot({ path: `${SHOT}/qnsum-public.png`, fullPage: true });
    } finally { await browser.close().catch(() => {}); }
  } catch (e) { push('실행', false, String((e && e.stack) || e)); } finally {
    if (made.length) sql(made.flatMap((id) => [['DELETE FROM utterances WHERE session_id=?', [id]], ['DELETE FROM sessions WHERE id=?', [id]]]));
  }
  return results;
}

module.exports = { name: 'qnotesummary', run };
