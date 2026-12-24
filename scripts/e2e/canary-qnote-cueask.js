// canary-qnote-cueask — 노트에서 Cue 로 이어 묻기 (2026-12-24 · Fable DESIGN-READY · docs/QNOTE_NOTE_ASK_DESIGN.md «Cue 로 이어 묻기»)
//   Irene: «다른 궁금증으로 Cue에게 묻기로 통합질문도 되어야 할 것 같아.»
//
//   서버(LLM 0) — 심은 표지 글자로 «누구에게 무엇이 실리나»:
//     ⓪ 대조군: 본인 노트는 녹취·적은 글이 실린다(이것이 없으면 아래 «0» 은 헛초록)
//     ① 남의 개인 노트 = 없는 번호와 **글자까지 같은 문장** ② 다른 워크스페이스의 내 노트 = 같음 ③ 고객 = 빈 글
//     ④ 녹음 중인 남의 공개 노트 = 안 실림 ⑤ 공개 노트 열람자 = 녹취만(적은 글 0) ⑥ 대화방 경로는 이 파일을 부르지 않는다
//     ⑦ «내 질문» 글자 0 ⑧ q-note 가 죽으면 «지금 못 읽었다» 한 줄 ⑨ 주소의 쿼리에 숨긴 번호는 무시
//   화면(LLM 0 — /help 는 가로채 시험 답) — 폰·태블릿·데스크탑 + 노트 새 창:
//     프로젝트 안 노트(주소가 안 바뀐다) — 우하단 채팅 버튼이 [Cue] 를 덮지 않고(≤1024 숨김), 목록·데스크탑에서는 버튼이 남는다 (2026-12-24)
//     단추가 보인다 · 누르면 Cue 창이 열리고 글이 옮겨진다(노트 칸은 빈다) · «보고 있는 것» · 서버로 가는 주소가 /notes/N · × 로 빠진다
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const { launch, sleep } = require('./lib/browser');
const N = require('/opt/planq/dev-backend/services/cueNoteContext');
const { getUserScope } = require('/opt/planq/dev-backend/middleware/access_scope');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const PROJ = 36, BIZ = 6, OWNER = 15, MEMBER = 16, CLIENT = 18;
const DB = '/opt/planq/q-note/data/qnote.db';
function sql(q, params = []) {
  return JSON.parse(execFileSync('python3', ['-c', `
import sqlite3,json,sys
c=sqlite3.connect(${JSON.stringify(DB)},timeout=20)
cur=c.execute(sys.argv[1],json.loads(sys.argv[2])); r=cur.fetchall(); c.commit()
print(json.dumps({'rows':r,'id':cur.lastrowid}))`, q, JSON.stringify(params)], { encoding: 'utf8' }));
}
const TAG = `표지${Date.now().toString(36)}`;
const made = [];
function mkNote({ biz = BIZ, user = OWNER, vis = 'L1', status = 'completed' } = {}) {
  const { id } = sql("INSERT INTO sessions (business_id,user_id,title,status,visibility,input_type,capture_mode,brief,created_at,updated_at) VALUES (?,?,?,?,?,'voice','microphone',?,datetime('now'),datetime('now'))",
    [biz, user, `[확인용] ${TAG} 묻기`, status, vis, `${TAG}-적은글`]);
  made.push(id);
  sql('INSERT INTO utterances (session_id,original_text,start_time) VALUES (?,?,1)', [id, `${TAG}-녹취 견적은 700만 원입니다`]);
  sql("INSERT INTO note_asks (session_id,user_id,question,answer,found) VALUES (?,?,?,?,0)", [id, user, `${TAG}-내질문`, '']);
  return id;
}
function devCode(as) {
  const b = (x) => Buffer.from(x).toString('base64url');
  const p = b(JSON.stringify({ as, scope: { ws: BIZ }, exp: Date.now() + 90000, n: crypto.randomUUID(), next: '/' }));
  return `v1.${p}.${b(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}

/** 화면에서 한 번에 읽는다 — 보이는가는 elementFromPoint 로 */
function probe() {
  const vis = (e) => {
    if (!e) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const el = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
    return !!el && (el === e || e.contains(el));
  };
  const q = (s) => document.querySelector(s);
  const btn = q('[data-testid="qnote-ask-cue"]'); const inp = q('[data-testid="qnote-manual-question"] input');
  const about = q('[data-testid="cue-about"]');
  return {
    btn: vis(btn), btnH: Math.round(btn?.getBoundingClientRect().height || 0), input: Math.round(inp?.getBoundingClientRect().width || 0),
    noteText: inp?.value, open: !!q('[data-testid="qhelper-drawer"]'), aboutSeen: vis(about), about: about?.innerText || '',
    cueText: q('[data-testid="qhelper-drawer"] textarea')?.value, overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
}

/** 시험 대표에게 «퇴근 시각 확인» 창이 떠 있으면 사람처럼 [아직이에요] 로 닫고 잰다 — 창이 화면을 덮어 단추가 없는 것으로 읽혔다(2026-12-24) */
async function closeAttn(page) {
  const later = await page.$('[data-testid="attn-prompt-later"]');
  if (later) { await later.click(); await sleep(800); }
}

async function run() {
  const out = [];
  const push = (n, ok, m) => out.push({ name: `qnotecueask:${n}`, fail: ok ? 0 : 1, details: [m] });
  try {
    // ── 서버
    const block = async (user, id, path) => N.noteBlock({ businessId: BIZ, userId: user, scope: await getUserScope(user, BIZ), pageContext: { path: path || `/notes/${id}` }, question: '견적 얼마' });
    const mine = mkNote(); const shared = mkNote({ vis: 'L3' }); const live = mkNote({ vis: 'L3', status: 'recording' }); const cross = mkNote({ biz: 3 });
    const own = await block(OWNER, mine);
    push('⓪ 본인 노트는 실린다(대조군)', own.includes(`${TAG}-녹취`) && own.includes(`${TAG}-적은글`), `글자 ${own.length}`);
    const none = await block(MEMBER, 999999999);
    push('① 남의 개인 노트 = 없는 번호와 같은 문장', (await block(MEMBER, mine)) === none && none === N.HIDDEN, none.slice(0, 60));
    push('② 다른 워크스페이스의 내 노트', (await block(OWNER, cross)) === N.HIDDEN, '같은 문장');
    push('③ 고객', (await block(CLIENT, shared)) === '', '빈 글');
    push('④ 녹음 중인 남의 공개 노트', (await block(MEMBER, live)) === N.HIDDEN, '안 실림');
    const viewer = await block(MEMBER, shared);
    push('⑤ 공개 노트 열람자 — 녹취만', viewer.includes(`${TAG}-녹취`) && !viewer.includes(`${TAG}-적은글`), `글자 ${viewer.length}`);
    const callers = execFileSync('grep', ['-rl', '--include=*.js', '--exclude-dir=node_modules', 'cueNoteContext', '/opt/planq/dev-backend'], { encoding: 'utf8' }).trim().split('\n').filter((f) => !f.endsWith('cueNoteContext.js'));
    push('⑥ 부르는 곳은 /help 하나', callers.length === 1 && callers[0].endsWith('routes/cue.js'), callers.join(','));
    push('⑦ «내 질문» 은 안 실린다', ![own, viewer].some((x) => x.includes(`${TAG}-내질문`)), '0');
    const keep = process.env.QNOTE_INTERNAL_URL;
    process.env.QNOTE_INTERNAL_URL = 'http://127.0.0.1:9';
    const down = await block(OWNER, mine);
    if (keep === undefined) delete process.env.QNOTE_INTERNAL_URL; else process.env.QNOTE_INTERNAL_URL = keep;
    push('⑧ q-note 가 죽으면 한 줄만', down === N.UNAVAILABLE, down.slice(0, 50));
    push('⑨ 쿼리에 숨긴 번호는 무시', (await block(OWNER, 0, `/tasks?x=/notes/${mine}`)) === '', '빈 글');

    // ── 화면
    const Q = '이 견적 다른 고객이랑 비교해줘';
    for (const [vp, w, h, mobile, path] of [['폰', 390, 844, true, 'notes'], ['태블릿', 820, 1180, true, 'notes'], ['데스크탑', 1440, 900, false, 'notes'], ['노트 새 창', 900, 760, false, 'note-popout']]) {
      const { browser, page } = await launch({ mobile });
      try {
        await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
        await page.goto(`${BASE}/dev-login#code=${encodeURIComponent(devCode('owner'))}`, { waitUntil: 'domcontentloaded' });
        await sleep(4000);
        let sent = null;
        await page.setRequestInterception(true);
        page.on('request', (r) => {
          if (r.method() === 'POST' && r.url().endsWith('/api/cue/help')) {
            sent = JSON.parse(r.postData());
            r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: { answer: '시험 답' } }) });
          } else r.continue();
        });
        await page.goto(`${BASE}/${path}/${mine}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="qnote-ask-cue"]', { timeout: 25000 }); await sleep(1500); await closeAttn(page);
        const a = await page.evaluate(probe);
        push(`${vp}/단추가 보인다`, a.btn && a.input >= 120 && !a.overflowX && (w > 640 || a.btnH >= 44), JSON.stringify({ btnH: a.btnH, input: a.input, overflowX: a.overflowX }));
        await page.type('[data-testid="qnote-manual-question"] input', Q);
        if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/cueask-${w}-a.png` });
        await page.click('[data-testid="qnote-ask-cue"]'); await sleep(1500);
        const b = await page.evaluate(probe);
        if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/cueask-${w}-b.png` });
        push(`${vp}/Cue 창으로 질문이 옮겨지고 «보고 있는 것» 이 보인다`, b.open && b.aboutSeen && b.about.includes(TAG) && b.cueText === Q && b.noteText === '' && !b.overflowX && !sent,
          JSON.stringify({ open: b.open, about: b.about, cue: b.cueText, note: b.noteText, 저절로보냄: !!sent }));
        await page.focus('[data-testid="qhelper-drawer"] textarea'); await page.keyboard.press('Enter'); await sleep(1200);
        push(`${vp}/서버로 가는 주소가 이 노트`, sent?.page_context?.path === `/notes/${mine}` && sent?.question === Q, JSON.stringify(sent?.page_context || null));
        await page.click('[data-testid="cue-about-clear"]'); await sleep(400);
        push(`${vp}/× 로 빠진다`, !(await page.evaluate(probe)).about, '');
        // «내 질문» 카드 — 질문 글자만 넘긴다(답 X)
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="qnote-ask-toggle"]', { timeout: 25000 }); await sleep(1500);
        if (!(await page.$('[data-testid="qnote-ask-to-cue"]'))) { await page.click('[data-testid="qnote-ask-toggle"]'); await sleep(600); }
        if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/cueask-${w}-c.png` });
        sent = null;
        await page.click('[data-testid="qnote-ask-to-cue"]'); await sleep(1500);
        const c = await page.evaluate(probe);
        push(`${vp}/카드 단추 — 질문만 옮겨지고 저절로 보내지 않는다`, c.open && c.cueText === `${TAG}-내질문` && c.about.includes(TAG) && !sent, JSON.stringify({ cue: c.cueText, about: c.about }));
      } catch (e) { push(`${vp}/실행`, false, String(e && e.message).slice(0, 200)); } finally { await browser.close(); }
    }

    // ── 프로젝트 안 노트
    const inProj = mkNote(); sql('UPDATE sessions SET project_id = ? WHERE id = ?', [PROJ, inProj]);
    const title = `[확인용] ${TAG} 묻기`;
    const see = () => {
      const f = [...document.querySelectorAll('[data-testid="right-dock-fab"]')][0]; const c = document.querySelector('[data-testid="qnote-ask-cue"]');
      const top = (e) => { if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 4) return false; const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && (x === e || e.contains(x)); };
      return { fab: top(f), cue: top(c), cueThere: !!c && c.getBoundingClientRect().width > 4 };
    };
    for (const [vp, w, h, mobile] of [['폰', 390, 844, true], ['태블릿', 820, 1180, true], ['데스크탑', 1440, 900, false]]) {
      const { browser, page } = await launch({ mobile });
      try {
        await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
        await page.goto(`${BASE}/dev-login#code=${encodeURIComponent(devCode('owner'))}`, { waitUntil: 'domcontentloaded' }); await sleep(4000);
        await page.goto(`${BASE}/projects/p/${PROJ}?tab=notes`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction((t) => [...document.querySelectorAll('*')].some((e) => !e.children.length && e.textContent.trim() === t && e.getBoundingClientRect().width), { timeout: 25000 }, title); await sleep(1500); await closeAttn(page);
        const list = await page.evaluate(see);
        await page.evaluate((t) => [...document.querySelectorAll('*')].filter((e) => !e.children.length && e.textContent.trim() === t && e.getBoundingClientRect().width).pop().click(), title);
        await page.waitForSelector('[data-testid="qnote-ask-cue"]', { timeout: 25000 }); await sleep(2000);
        const folded = await page.evaluate(see);
        if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/projnote-${w}.png` });
        await page.click('[data-testid="project-head-expand"]').catch(() => null); await sleep(600);
        const open = await page.evaluate(see);
        const narrow = w <= 1024;
        if (narrow) push(`프로젝트 노트 ${vp}/목록엔 채팅 버튼 있음`, list.fab && !list.cueThere, JSON.stringify(list));
        push(`프로젝트 노트 ${vp}/[Cue] 가 눌린다(머리 접힘·펼침)`, folded.cue && open.cue && folded.fab === !narrow && open.fab === !narrow, JSON.stringify({ folded, open }));
        if (narrow) {
          await page.evaluate(() => { delete document.body.dataset.bottomInput; }); await sleep(400);
          const bad = await page.evaluate(see);
          push(`프로젝트 노트 ${vp}/대조군: 표식을 지우면 채팅 버튼이 돌아온다`, bad.fab && (w > 640 || !bad.cue), JSON.stringify(bad));
          await page.goto(`${BASE}/projects/p/${PROJ}?tab=tasks`, { waitUntil: 'domcontentloaded' }); await sleep(3000);
          push(`프로젝트 노트 ${vp}/다른 탭에는 버튼 있음`, (await page.evaluate(see)).fab, '');
        }
      } catch (e) { push(`프로젝트 노트 ${vp}/실행`, false, `${String(e && e.message).slice(0, 200)} · ${page.url()} · ${await page.evaluate(() => document.body.innerText.slice(0, 200)).catch(() => '')}`); } finally { await browser.close(); }
    }
  } catch (e) { push('실행', false, String((e && e.stack) || e).slice(0, 300)); } finally {
    for (const id of made) {
      sql('DELETE FROM note_asks WHERE session_id = ?', [id]); sql('DELETE FROM utterances WHERE session_id = ?', [id]); sql('DELETE FROM sessions WHERE id = ?', [id]);
    }
  }
  return out;
}

module.exports = { run };
