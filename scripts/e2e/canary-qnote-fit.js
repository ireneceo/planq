// canary-qnote-fit — 폰 녹음 화면이 넘치지 않는가 + 녹음 중 «뒤로» (2026-12-25)
//
//   Irene: «녹음 중 [중지]·[종료]가 안 보이는 것 우선» · «녹음 중 «뒤로»를 눌렀을 때 녹음이 유지되는지»
//   ① 안내 띠 있음/없음 × 내 질문 0·1·5 × 녹음 중/멈춤 × 390x844·375x667:
//      상자 넘침 0 · [중지]/[녹음 이어하기]·[종료]·입력칸·«내 질문» 제목줄(왼·가운데·오른)이 실제로 눌리는 자리
//   ② 제목줄 왼쪽을 누르면 접힌다
//   ③ 녹음 중 «뒤로» = 목록이 보임 · 녹음 계속(깃발·서버 잠금) · 그 노트를 누르면 묻지 않고 돌아와 [중지] 가 보임
//   ④ 태블릿 820·컴퓨터 1440 넘침 0
//   질문 목록은 가로채 채운다(AI 비용 0). 녹음은 가짜 마이크 — 음성 기록 1분 안팎. 노트는 끝에 지운다.
require('./lib/mem-slot');
const { launch, login, sleep, BASE, CREDS } = require('./lib/browser');
const { policyIds } = require('./lib/quiet-banners');

const ARGS = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
const mkAsk = (i) => ({ id: i + 1, question: `지금까지 정해진 일정이 뭐야? ${i + 1}`, answer: '오픈은 3월 15일로 맞추기로 했고, 사진 촬영은 1월 안에 끝내야 합니다. 첫 화면 시안은 다음 회의에서 보여 주기로 했으며, 다음 회의는 다음 주 같은 시간입니다.', found: true,
  citations: [1, 2, 3, 4].map((k) => ({ kind: 'utterance', utterance_id: 900000 + k, speaker: '박대표', time: `0${k}:10`, quote: '오픈은 3월 15일로 맞춰 주시면 좋겠습니다' })), flags: {}, during_recording: true, until_time: '02:00', created_at: new Date().toISOString() });

function probe() {
  const panel = document.querySelector('[data-panel-main]');
  const hit = (e, fx = 0.5) => {
    if (!e) return null;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const h = document.elementFromPoint(r.left + Math.min(r.width - 2, Math.max(2, r.width * fx)), r.top + r.height / 2);
    return !!h && (h === e || e.contains(h));
  };
  const q = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((x) => x.getBoundingClientRect().width > 0) || null;
  const head = q('qnote-ask-toggle');
  return {
    over: panel ? panel.scrollHeight - panel.clientHeight : null, top: panel ? panel.scrollTop : null,
    pauseOrStart: hit(q('qnote-record-pause') || q('qnote-record-start')), end: hit(q('qnote-end')),
    input: hit(document.querySelector('[data-testid="qnote-manual-question"] input')),
    head: head ? [0.02, 0.5, 0.98].map((f) => hit(head, f)) : null,
    open: head ? head.getAttribute('aria-expanded') === 'true' : null,
    transcript: Math.round(document.querySelector('[data-testid="qnote-transcript"]')?.getBoundingClientRect().height || 0),
    rec: document.body.dataset.recordingActive === '1',
  };
}
const good = (p, n) => p.over <= 1 && p.top === 0 && p.pauseOrStart && p.end && p.input && (n === 0 ? p.head === null : p.head && p.head.every(Boolean));

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  const { browser, page } = await launch({ mobile: true, args: ARGS });
  let sid = null; let tok = null; let count = 5; let extra = [];
  const api = (m, p, body) => fetch(`http://localhost:8000${p}`, { method: m, headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then((r) => r.json()).catch(() => null);
  try {
    await browser.defaultBrowserContext().overridePermissions(BASE, ['microphone']);
    await login(page);
    const lj = await (await fetch('http://localhost:3003/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(CREDS) })).json();
    tok = lj.data.token || lj.data.accessToken;
    const me = (await (await fetch('http://localhost:3003/api/auth/me', { headers: { Authorization: `Bearer ${tok}` } })).json()).data;
    const c = await api('POST', '/api/sessions', { business_id: Number(me.business_id), title: '[확인용] 폰 녹음 화면', meeting_languages: ['ko'], capture_mode: 'microphone', my_role: 'answer' });
    sid = (c.data || c).id;
    await api('PUT', `/api/sessions/${sid}`, { status: 'paused' });
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      if (/\/asks(\?|$)/.test(r.url())) {
        const ok = (d) => r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: d }) });
        if (r.method() === 'GET') { ok([...Array(count)].map((_, i) => mkAsk(i)).concat(extra)); return; }
        if (r.method() === 'POST') { const a = mkAsk(50 + extra.length); extra.push(a); setTimeout(() => ok(a), 600); return; }
      }
      r.continue();
    });
    const openPanel = () => page.evaluate(() => { const h = document.querySelector('[data-testid="qnote-ask-toggle"]'); if (h && h.getAttribute('aria-expanded') !== 'true') h.click(); });
    // 띠는 quiet-banners 가 문서마다 닫아 둔다 — 이 뒤에 도는 심기로 되살린다
    await page.evaluateOnNewDocument((keys) => {
      if (sessionStorage.getItem('__bandOn') === '1') for (const k of keys) localStorage.removeItem(k);
    }, policyIds().map((id) => `planq_announce_dismissed:policy:${id}`));
    const load = async (vp, withBand, n) => {
      count = n; extra = [];
      await page.setViewport(vp);
      await page.evaluate((o) => sessionStorage.setItem('__bandOn', o ? '1' : '0'), withBand);
      await page.goto(`${BASE}/notes/${sid}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="qnote-manual-question"]', { visible: true, timeout: 25000 }).catch(() => null);
      await sleep(1500); await openPanel(); await sleep(400);
    };
    const PH = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
    for (const [w, h] of [[390, 844], [375, 667]]) {
      const tag = `${w}x${h}`;
      for (const withBand of [true, false]) {
        for (const n of [0, 1, 5]) {
          await load({ width: w, height: h, ...PH }, withBand, n);
          const p = await page.evaluate(probe);
          const seen = await page.evaluate(() => /개인정보처리방침이/.test(document.body.innerText));
          push(`${tag} 멈춤 · 띠 ${withBand ? '있음' : '없음'}(${seen ? '보임' : '안 보임'}) · 질문 ${n}`, good(p, n) && seen === withBand, JSON.stringify(p));
        }
      }
      if (process.env.QF_SHOTS) await page.screenshot({ path: `${process.env.QF_SHOTS}/paused-${tag}.png` });
      // ② 접기
      const hd = await page.$('[data-testid="qnote-ask-toggle"]'); const bx = await hd.boundingBox();
      await page.touchscreen.tap(bx.x + 14, bx.y + bx.height / 2); await sleep(300);
      const cl = await page.evaluate(probe);
      push(`${tag} ② 제목줄 왼쪽을 누르면 접힌다`, cl.open === false, `펼침 ${cl.open}`);
      // 녹음 중
      await load({ width: w, height: h, ...PH }, true, h > 700 ? 5 : 0);
      const sb = await page.$('[data-testid="qnote-record-start"]');
      if (!sb) { push(`${tag} 녹음 시작`, false, '미측정 — 단추 없음'); continue; }
      await sb.tap();
      for (let i = 0; i < 40; i++) { await sleep(500); if ((await page.evaluate(probe)).rec) break; }
      await sleep(1500); await openPanel(); await sleep(400);
      let p = await page.evaluate(probe); const n0 = h > 700 ? 5 : 0;
      push(`${tag} 녹음 중 · 띠 있음 · 질문 ${n0}`, p.rec && good(p, n0), JSON.stringify(p));
      await page.evaluate(() => document.querySelector('[data-testid="qnote-mode-ask"]').click());
      await page.tap('[data-testid="qnote-manual-question"] input'); await page.keyboard.type('일정이 뭐야?'); await page.keyboard.press('Enter');
      await sleep(1800);
      p = await page.evaluate(probe);
      const fresh = await page.evaluate(() => { const a = [...document.querySelectorAll('[data-testid="qnote-ask-panel"] > div')].pop(); return a ? a.scrollHeight - a.scrollTop - a.clientHeight : null; });
      push(`${tag} 녹음 중 · 답 받은 직후(입력칸 포커스)`, p.rec && good(p, n0 + 1) && p.open && fresh <= 2, `${JSON.stringify(p)} · 최신까지 ${fresh}px`);
      if (process.env.QF_SHOTS) await page.screenshot({ path: `${process.env.QF_SHOTS}/rec-${tag}.png` });
      // ③ 뒤로
      const back = await page.evaluateHandle(() => [...document.querySelectorAll('[data-testid="panel-header"] button')].find((x) => /목록으로|Back/.test(x.getAttribute('aria-label') || '') && x.getBoundingClientRect().width > 0) || null);
      if (!back.asElement()) push(`${tag} ③ 뒤로`, false, '미측정 — 뒤로 단추 없음');
      else {
        await back.asElement().tap(); await sleep(1500);
        const l = await page.evaluate((id) => { const row = document.querySelector(`[data-qnote-session="${id}"]`); if (row) row.scrollIntoView({ block: 'center' }); const r = row && row.getBoundingClientRect(); const e = r && document.elementFromPoint(r.left + 40, r.top + r.height / 2); return { path: location.pathname, row: !!e && row.contains(e), w: r ? Math.round(r.width) : 0, rec: document.body.dataset.recordingActive === '1', pill: !!document.querySelector('[data-testid="recording-pill"]') }; }, sid);
        await sleep(14000);
        const lock = await api('GET', `/api/sessions/${sid}`); const lk = !!((lock.data || lock).recorder_lock || {}).active;
        push(`${tag} ③ 뒤로 = 목록이 보이고 녹음은 계속(15초 뒤 서버 잠금)`, l.path === '/notes' && l.row && l.w > w * 0.8 && l.rec && l.pill && lk, `${JSON.stringify(l)} · 잠금 ${lk}`);
        if (process.env.QF_SHOTS) await page.screenshot({ path: `${process.env.QF_SHOTS}/back-${tag}.png` });
        const row = await page.$(`[data-qnote-session="${sid}"]`);
        if (l.row && row) {
          await row.tap(); await sleep(1500);
          const r = await page.evaluate(probe);
          const dlg = await page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"]')].some((e) => /음성 기록이 진행 중|중단/.test(e.innerText)));
          push(`${tag} ③ 그 노트를 누르면 묻지 않고 돌아온다`, !dlg && r.rec && r.pauseOrStart && page.url().endsWith(`/notes/${sid}`), `확인창 ${dlg} · ${JSON.stringify(r)}`);
        } else push(`${tag} ③ 그 노트로 돌아오기`, false, '목록이 안 보여 못 누름');
      }
      await page.evaluate(() => document.querySelector('[data-testid="qnote-record-pause"]')?.click()); await sleep(3000);
      await api('PUT', `/api/sessions/${sid}`, { status: 'paused' });
    }
    for (const vp of [{ width: 820, height: 1180, ...PH }, { width: 1440, height: 900 }]) {
      await load(vp, true, 5);
      const p = await page.evaluate(probe);
      push(`④ ${vp.width} 멈춤 · 띠 있음 · 질문 5`, good(p, 5), JSON.stringify(p));
    }
  } catch (e) { push('실행', false, String((e && e.stack) || e).slice(0, 500)); } finally {
    if (sid && tok) await api('DELETE', `/api/sessions/${sid}`);
    await browser.close();
  }
  return results;
}
module.exports = { name: '폰 녹음 화면 넘침 · 녹음 중 뒤로', run };
if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name} — ${x.details.join(' ')}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[qnotefit] ${r.length - f}/${r.length} 통과`);
    process.exit(f ? 1 : 0);
  });
}
