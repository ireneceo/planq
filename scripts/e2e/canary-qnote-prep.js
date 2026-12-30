// scripts/e2e/canary-qnote-prep.js — Q note 미팅 준비(사전 메모·자료) 화면 회귀 (2026-12-14 · docs/QNOTE_MEETING_PREP_DESIGN.md)
//   ① 준비 노트 — 가운데에 준비 패널이 보인다(elementFromPoint) · 화면에서 «물어볼 것» 을 넣으면 서버 목록 +1 · «나만 보여요»
//   ② 멈춘 노트(발화 1) — 데스크탑: 옆 패널 360 + 머리줄 «준비 n/m» 토글 · 태블릿/폰: «다음 물어볼 것» 줄 → 체크 = 서버 checked,
//      ▸ 를 누르면 드로어 안 패널 · 토글은 숨김(밴드 버튼을 늘리지 않는다)
//   ③ 끝난 노트 — «준비한 것 점검» 칸이 보이고 판정 칩(서버 값) · 모르는 판정은 칩 없음
//   대조군: 준비 항목 0 인 멈춘 노트(데스크탑) — 옆 패널 기본 닫힘 · 토글은 보임
//   폭: 폰 390 · 태블릿 820 · 데스크탑 1440. 노트는 API + dev SQLite(발화·상태)로 만들고 끝에 지운다(STT 과금 0).
const { execFileSync } = require('child_process');
const { launch, login, goto, sleep, CREDS } = require('./lib/browser');

const QN = 'http://localhost:8000';
const PY = '/opt/planq/q-note/venv/bin/python';
const DB = '/opt/planq/q-note/data/qnote.db';
const VPS = [
  { name: '폰', width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '태블릿', width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '데스크탑', width: 1440, height: 900 },
];
async function api(tok, method, p, body) {
  const r = await fetch(QN + p, { method, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  return { status: r.status, data: j && j.data };
}
function sql(stmt, args) {
  execFileSync(PY, ['-c', `import sqlite3,json,sys;c=sqlite3.connect('${DB}');c.execute(sys.argv[1],json.loads(sys.argv[2]));c.commit()`, stmt, JSON.stringify(args)]);
}
async function note(tok, biz, title, status, items) {
  const c = await api(tok, 'POST', '/api/sessions', { business_id: biz, title: `[확인용] ${title}`, capture_mode: 'microphone', meeting_languages: ['ko'] });
  const sid = c.data.id;
  for (const it of items) await api(tok, 'POST', `/api/sessions/${sid}/prep`, it);
  if (status !== 'prepared') {
    sql('INSERT INTO utterances(session_id,original_text,is_final,start_time,end_time) VALUES(?,?,1,1.0,3.0)', [sid, '예산은 삼천만 원이 상한입니다']);
    sql('UPDATE sessions SET status=? WHERE id=?', [status, sid]);
  }
  return sid;
}
function seen(sel) {
  const e = document.querySelector(sel);
  if (!e) return false;
  const r = e.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + Math.min(r.height / 2, 20)));
  return !!el && (el === e || e.contains(el));
}

async function run() {
  const results = [];
  const check = (c, m) => results.push({ name: m, fail: c ? 0 : 1, details: [m] });
  const lj = await (await fetch('http://localhost:3003/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CREDS) })).json();
  const tok = lj.data.token || lj.data.accessToken;
  const me = (await (await fetch('http://localhost:3003/api/auth/me', { headers: { Authorization: `Bearer ${tok}` } })).json()).data || {};
  const biz = Number(me.business_id || me.active_business_id);
  const made = [];
  try {
    for (const vp of VPS) {
      const desk = vp.width > 1024;
      const prepSid = await note(tok, biz, '미팅 준비 — 준비', 'prepared', [{ kind: 'note', text: '지난번 견적 13% 할인 언급' }]);
      const liveSid = await note(tok, biz, '미팅 준비 — 녹음 중', 'paused', [{ kind: 'ask', text: '예산 상한이 얼마인지' }, { kind: 'ask', text: '납품 일정' }]);
      const doneSid = await note(tok, biz, '미팅 준비 — 끝남', 'completed', [{ kind: 'ask', text: '예산 상한이 얼마인지' }, { kind: 'ask', text: '이상한 판정' }]);
      const ctlSid = await note(tok, biz, '미팅 준비 — 대조군', 'paused', []);
      made.push(prepSid, liveSid, doneSid, ctlSid);
      const doneItems = (await api(tok, 'GET', `/api/sessions/${doneSid}/prep`)).data.items;
      await api(tok, 'PUT', `/api/sessions/${doneSid}/prep/${doneItems[0].id}`, { ai_status: 'covered' });
      sql('UPDATE prep_notes SET ai_status=? WHERE id=?', ['weird_value', doneItems[1].id]);

      const { browser, page } = await launch({ mobile: !!vp.isMobile });
      try {
        await page.setViewport({ width: vp.width, height: vp.height, isMobile: !!vp.isMobile, hasTouch: !!vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor || 1 });
        await login(page);
        const P = `[${vp.name}]`;
        // ①
        await goto(page, `/notes/${prepSid}`); await sleep(2500);
        await page.addStyleTag({ content: '[role="complementary"][aria-label]{display:none!important}' });
        check(await page.evaluate(seen, '[data-testid="qnote-prep-text"]'), `${P} ① 준비 패널 입력칸 보임`);
        check(await page.evaluate(seen, '[data-testid="qnote-prep-item"]'), `${P} ① 준비 메모 보임`);
        await page.click('[data-testid="qnote-prep-kind-ask"]');
        await page.type('[data-testid="qnote-prep-text"]', '[확인용] 계약 기간');
        // [넣기] 가 우하단 대화 버튼(FAB)에 덮이지 않는가 — Enter 만 쓰면 못 잡는다(2026-12-14 데스크탑 1280 실측). 사람처럼 단추를 누른다
        check(await page.evaluate(seen, '[data-testid="qnote-prep-send"]'), `${P} ① [넣기] 가려지지 않음`);
        await page.click('[data-testid="qnote-prep-send"]'); await sleep(1200);
        const l1 = (await api(tok, 'GET', `/api/sessions/${prepSid}/prep`)).data;
        check(l1.items.length === 2 && l1.items[1].kind === 'ask', `${P} ① 화면에서 넣은 물어볼 것 → 서버 ${l1.items.length}개`);
        // ①b 목록 줄 «준비 메모 n» (2026-12-30 2단계) — 넓은 폭에서만 목록과 노트가 함께 보인다.
        //   연 노트는 패널 값(방금 넣어 2) · 안 연 노트는 서버 prep_count(2) · 대조군(0)은 표시 없음.
        if (desk) {
          const rowBadge = (sid) => page.evaluate((id) => {
            const el = document.querySelector(`[data-qnote-session="${id}"] [data-testid="qnote-row-prep"]`);
            return el ? (el.textContent || '').trim() : null;
          }, sid);
          const a = await rowBadge(prepSid), b = await rowBadge(liveSid), c = await rowBadge(ctlSid);
          check(!!a && /2/.test(a), `${P} ①b 연 노트 목록 줄 준비 메모 2 (${a})`);
          check(!!b && /2/.test(b), `${P} ①b 다른 노트 목록 줄 준비 메모 2 (${b})`);
          check(c === null, `${P} ①b 준비 메모 0 노트는 표시 없음 (${c})`);
        }
        // ②
        await goto(page, `/notes/${liveSid}`); await sleep(2500);
        if (desk) {
          check(await page.evaluate(seen, '[data-testid="qnote-prep-toggle"]'), `${P} ② 머리줄 «준비» 토글 보임`);
          const w = await page.evaluate(() => document.querySelector('[data-testid="qnote-prep-side"]')?.getBoundingClientRect().width || 0);
          check(Math.round(w) === 360, `${P} ② 옆 패널 폭 ${Math.round(w)}`);
          check(await page.evaluate(seen, '[data-testid="qnote-transcript"]'), `${P} ② 녹취가 가려지지 않음`);
          await page.type('[data-testid="qnote-prep-side"] [data-testid="qnote-prep-text"]', 'x');
          check(await page.evaluate(seen, '[data-testid="qnote-prep-side"] [data-testid="qnote-prep-send"]'), `${P} ② 옆 패널 [넣기] 가려지지 않음`);
          await page.click('[data-testid="qnote-prep-check"]'); await sleep(1000);
        } else {
          check(!(await page.evaluate(seen, '[data-testid="qnote-prep-toggle"]')), `${P} ② 밴드 토글 숨김`);
          check(await page.evaluate(seen, '[data-testid="qnote-prep-next"]'), `${P} ② «다음 물어볼 것» 줄 보임`);
          await page.click('[data-testid="qnote-prep-next-check"]'); await sleep(1000);
        }
        // 저장이 1초를 넘길 때가 있다(2026-12-30 한 번 0 으로 읽음 → 다시 돌리면 통과) — 4초까지 다시 읽는다
        let l2 = (await api(tok, 'GET', `/api/sessions/${liveSid}/prep`)).data;
        for (let i = 0; i < 6 && l2.asks_checked !== 1; i++) { await sleep(500); l2 = (await api(tok, 'GET', `/api/sessions/${liveSid}/prep`)).data; }
        check(l2.asks_checked === 1, `${P} ② 체크 → 서버 checked ${l2.asks_checked}`);
        if (!desk) {
          // 아이패드 폭의 «PlanQ 앱으로 설치» 바닥 안내(닫으면 7일 안 보임)가 ▸ 위에 떠 있으면 사람처럼 닫는다
          // 아이패드 폭의 «앱으로 설치» 바닥 안내(role=complementary, 앱 공통 — 이 기능 밖)가 ▸ 를 덮을 수 있어 재기 전에 감춘다
          await page.addStyleTag({ content: '[role="complementary"][aria-label]{display:none!important}' });
          await sleep(200);
          await page.click('[data-testid="qnote-prep-next-open"]'); await sleep(900);
          const dr = await page.evaluate(() => {
            const d = document.querySelector('[aria-modal="true"] [data-testid="qnote-prep-panel"]');
            const b = document.querySelector('[data-testid="qnote-prep-next-open"]'); const r = b && b.getBoundingClientRect();
            const top = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return { ok: !!d && d.getBoundingClientRect().width > 200, top: top ? (top.closest('[role]')?.getAttribute('role') || '') + ':' + (top.textContent || '').slice(0, 40) : '' };
          });
          check(dr.ok, `${P} ② ▸ → 드로어 안 패널${dr.ok ? '' : ` (위에 있던 것 ${dr.top})`}`);
        }
        // ③
        await goto(page, `/notes/${doneSid}`); await sleep(3000);
        await page.evaluate(() => document.querySelector('[data-testid="qnote-prep-review"]')?.scrollIntoView({ block: 'center' }));
        await sleep(300);
        check(await page.evaluate(seen, '[data-testid="qnote-prep-review"]'), `${P} ③ «준비한 것 점검» 보임`);
        const chips = await page.evaluate(() => [...document.querySelectorAll('[data-testid="qnote-prep-review-item"]')].map((r) => r.querySelector('[data-testid="qnote-prep-status"]')?.textContent || ''));
        check(chips.length === 2 && chips[0] !== '' && chips[1] === '', `${P} ③ 판정 칩 ${JSON.stringify(chips)} (모르는 값 = 칩 없음)`);
        // 대조군
        if (desk) {
          await goto(page, `/notes/${ctlSid}`); await sleep(2500);
          check(await page.evaluate(() => !document.querySelector('[data-testid="qnote-prep-side"]')), `${P} 대조군 빈 준비 = 옆 패널 닫힘`);
          check(await page.evaluate(seen, '[data-testid="qnote-prep-toggle"]'), `${P} 대조군 토글은 보임`);
        }
      } catch (e) { check(false, `[${vp.name}] 실행 ${String(e && e.message || e).slice(0, 200)}`); } finally { await browser.close(); }
    }
  } finally {
    for (const sid of made) await api(tok, 'DELETE', `/api/sessions/${sid}`);
  }
  return results;
}

module.exports = { name: 'qnoteprep', run };
