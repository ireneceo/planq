// canary-talk-badge — 채팅을 읽으면 좌측 Q talk 배지가 **새로고침 없이** 줄어드는가 (2026-12-09)
//
//   Irene: «채팅에서 확인해서 미확인 없어졌는데도 좌측에 실시간으로 적용이 안되고 1이 남아있어.»
//   원인: 실시간 경로(읽음 → planq:unread-changed / conversation:self-read → /api/dashboard/todo 재조회)는 멀쩡했다.
//     남은 1 은 «내가 담당인 응대 중 문의»(chat_open_inquiry — 읽었어도 남는 것)가 Q talk 배지에 섞인 것이었다.
//     설계(docs/QTALK_CARE_DESIGN.md «사이드바 Q talk 배지 그대로»)는 확인필요에만 넣으라고 했다.
//   그래서 ① 응대 중 문의가 배지에 안 섞이는지(서버) ② 다른 방을 보다 메시지 → 배지 1 → 그 방을 열면 3초 안에 사라지는지(화면)
//   ③ 보고 있는 방에 새 메시지가 와도 배지가 안 생기는지 ④ 팝아웃 창에서 읽어도 본 창 배지가 사라지는지 를 잰다.
//   시험 계정 member1(ws 6) — dev 에 담당 «응대 중» 문의방(2372)이 있어 ① 의 양성 조건이 된다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const { launch, login } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = process.env.E2E_API || 'http://localhost:3003';
const BIZ = 6;
const OWNER = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const MEMBER = { email: 'member1@test.planq.kr', password: 'Test1234!' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tok(c) {
  const j = await (await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json();
  if (!j?.data?.token) throw new Error('login failed ' + c.email);
  return { H: { Authorization: 'Bearer ' + j.data.token, 'Content-Type': 'application/json' }, user: j.data.user };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  const msgIds = [];
  let browser = null;
  try {
    const o = await tok(OWNER), m = await tok(MEMBER);
    const todo = async () => (await (await fetch(`${API}/api/dashboard/todo?business_id=${BIZ}`, { headers: m.H })).json()).data;
    const mine = (await (await fetch(`${API}/api/conversations/${BIZ}`, { headers: m.H })).json()).data || [];
    const ownerIds = new Set(((await (await fetch(`${API}/api/conversations/${BIZ}`, { headers: o.H })).json()).data || []).map((c) => c.id));
    const both = mine.filter((c) => ownerIds.has(c.id) && !c.my_muted_at);
    if (both.length < 2) throw new Error('owner·member1 이 같이 보는 방이 2개 미만 — 잴 수 없다');
    const [A, B] = both;
    const send = async (conv, text) => {
      const j = await (await fetch(`${API}/api/conversations/${BIZ}/${conv}/messages`, { method: 'POST', headers: o.H, body: JSON.stringify({ content: text }) })).json();
      if (j?.data?.id) msgIds.push(j.data.id);
    };
    for (const c of mine) await fetch(`${API}/api/conversations/${BIZ}/${c.id}/read`, { method: 'PUT', headers: m.H });

    // ① 서버 — 다 읽은 뒤 talkCount 0 · 응대 중 문의는 확인필요 목록에만
    const t0 = await todo();
    const inquiries = (t0.items || []).filter((it) => it.verb === 'chat_open_inquiry').length;
    push('다 읽으면 talkCount 0 (응대 중 문의는 배지에 안 섞임)', t0.talkCount === 0,
      `talkCount ${t0.talkCount} · 확인필요의 응대 중 문의 ${inquiries}건` + (inquiries ? '' : ' — ⚠ 양성 조건 없음(문의 0건): 섞임 회귀는 이번에 못 잰다'));

    const { browser: br, page } = await launch();
    browser = br;
    await page.setViewport({ width: 1440, height: 900 });
    await login(page, MEMBER);
    const badge = () => page.evaluate(() => {
      const el = [...document.querySelectorAll('[aria-label^="Q talk "]')].find((e) => e.offsetParent);
      return el ? Number((el.getAttribute('aria-label') || '').replace(/\D+/g, '')) || 0 : 0;
    });
    const waitBadge = async (want, ms) => { const end = Date.now() + ms; let v; do { v = await badge(); if (v === want) return { v, at: ms - (end - Date.now()) }; await sleep(150); } while (Date.now() < end); return { v, at: null }; };

    // ② 다른 방(A)을 보는 중 B 에 메시지 → 1 → B 를 열면 사라짐
    await page.goto(`${BASE}/talk?conv=${A.id}`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    push('시작 배지 0', (await badge()) === 0, `배지 ${await badge()}`);
    await send(B.id, '[확인용] Q talk 배지 시험 — 다른 방');
    const up = await waitBadge(1, 4000);
    push('다른 방 메시지 → 배지 1 (4초 안)', up.v === 1, `배지 ${up.v} · ${up.at ?? '-'}ms`);
    // 좌측 목록의 그 방 줄(data-qtalk-chat)을 누른다 — 2026-12-11 밤: 제목 글자로 찾으니 같은 글자의 다른 요소(알림 등)를 눌러
    // «클릭 true · 서버 1» 로 거짓 빨강이 났다(다시 돌리면 통과).
    const clicked = await page.evaluate((id) => {
      const el = [...document.querySelectorAll(`[data-qtalk-chat="${id}"]`)].find((e) => e.offsetParent);
      if (!el) return false; el.click(); return true;
    }, B.id);
    const down = await waitBadge(0, 3000);
    push('그 방을 열면 배지가 3초 안에 사라진다', clicked && down.v === 0, `클릭 ${clicked} · 배지 ${down.v} · ${down.at ?? '-'}ms · 서버 ${(await todo()).talkCount}`);

    // ③ 보고 있는 방에 새 메시지 → 배지 안 생김
    await send(B.id, '[확인용] Q talk 배지 시험 — 보는 중');
    await sleep(3000);
    push('보고 있는 방의 새 메시지는 배지를 안 올린다', (await badge()) === 0, `배지 ${await badge()} · 서버 ${(await todo()).talkCount}`);

    // ③-2 읽기 전에 보낸 느린 조회가 나중에 와도 배지가 되살아나지 않는다 (2026-12-31 — 순서를 안 봐서 «1» 이 남았다)
    await page.goto(`${BASE}/talk?conv=${A.id}`, { waitUntil: 'networkidle2' });
    await sleep(2500);
    await send(B.id, '[확인용] Q talk 배지 시험 — 늦은 답');
    const up3 = await waitBadge(1, 4000);
    await sleep(1500);
    await page.evaluate(() => {
      const f = window.fetch.bind(window); window.__held = 0;
      window.fetch = async (...x) => {
        const r = await f(...x);
        if (!window.__held && String((x[0] && x[0].url) || x[0]).includes('/api/dashboard/todo')) { window.__held = 1; await new Promise((z) => setTimeout(z, 3500)); window.__held = 2; }
        return r;
      };
      window.dispatchEvent(new Event('inbox:refresh'));
    });
    for (let i = 0; i < 40 && !(await page.evaluate(() => window.__held)); i++) await sleep(100);
    await page.evaluate((id) => [...document.querySelectorAll(`[data-qtalk-chat="${id}"]`)].find((e) => e.offsetParent)?.click(), B.id);
    const down3 = await waitBadge(0, 3000);
    for (let i = 0; i < 50 && (await page.evaluate(() => window.__held)) !== 2; i++) await sleep(100);
    await sleep(500);
    const held = await page.evaluate(() => window.__held); const end3 = await badge();
    push('읽기 전에 보낸 늦은 답이 배지를 되살리지 않는다', up3.v === 1 && down3.v === 0 && held === 2 && end3 === 0, `전 ${up3.v} → 읽음 ${down3.v} → 늦은 답 뒤 ${end3} · 늦춤 ${held === 2 ? '됨' : '안 됨'}`);

    // ④ 팝아웃 창에서 읽기 → 본 창 배지
    await page.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle2' });
    await sleep(2000);
    await send(B.id, '[확인용] Q talk 배지 시험 — 팝아웃');
    const up2 = await waitBadge(1, 4000);
    const pop = await browser.newPage();
    await pop.setViewport({ width: 900, height: 800 });
    await pop.goto(`${BASE}/talk-popout?conv=${B.id}`, { waitUntil: 'networkidle2' });
    const down2 = await waitBadge(0, 4000);
    push('팝아웃에서 읽으면 본 창 배지도 사라진다', up2.v === 1 && down2.v === 0, `전 ${up2.v} → 후 ${down2.v} · ${down2.at ?? '-'}ms`);
  } catch (e) {
    push('카나리 실행', false, String((e && e.message) || e));
  } finally {
    if (browser) { try { await browser.close(); } catch { /* */ } }
    for (const id of msgIds) await sequelize.query('DELETE FROM messages WHERE id = ?', { replacements: [id] }).catch(() => {});
  }
  return results;
}

module.exports = { run, name: 'talkbadge' };
