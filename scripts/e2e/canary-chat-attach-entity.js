// canary-chat-attach-entity — 채팅 «+» 업무 첨부 · 일정 첨부 (2026-12-09)
//   Irene: «채팅에서 업무추가할 때 추가가 아니라 업무 첨부하는 걸 요청한건데 추가를넣었네.
//           여긴 일정도 업무도 첨부면 되는데. 첨부할 수 있는게 중요해.»
//   코드: pages/QTalk/ChatAttachEntityModal.tsx · ChatPanel «+» 메뉴
//
// 재는 것 (owner · 폰 390 · 태블릿 768 · 데스크탑 1440):
//   ① «+» 메뉴에 «업무 첨부»·«일정 첨부» 가 있고 «업무 추가»·«일정 추가» 는 없다
//   ② 업무 첨부 → 고르기 창(aria-modal)이 뜨고 검색어 없이도 업무 줄이 1개 이상 · 줄이 화면에 보인다(elementFromPoint)
//   ③ 고객 방이면 «고객도 봅니다» 안내
//   ④ (데스크탑만) 첫 업무를 누르면 창이 닫히고 이 방에 card_type=task 카드가 1건 생긴다(DB) — 대조: 누르기 전 0건
//   ⑤ 일정 탭 → 일정 줄 또는 빈 안내 · 비공개 일정 줄은 눌리지 않는다(disabled)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const CONV = 2453; // [확인용] 전달 받는 고객방 (ws 6) — 고객이 있는 방
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

async function openPlus(page) {
  await page.evaluate(() => { const t = document.querySelector('[data-testid=chat-plus]'); t && t.scrollIntoView({ block: 'center' }); });
  await page.click('[data-testid=chat-plus]');
  await b.sleep(500);
  return page.evaluate(() => [...document.querySelectorAll('[role=menu] [data-testid], [role=menuitem]')].map((e) => (e.getAttribute('data-testid') || '') + ':' + e.textContent.trim()));
}

async function modalState(page) {
  return page.evaluate(() => {
    const d = [...document.querySelectorAll('[role=dialog][aria-modal=true]')].find((e) => e.getBoundingClientRect().height > 0 && e.querySelector('[data-testid=chat-attach-hint]'));
    if (!d) return null;
    const rows = [...d.querySelectorAll('[data-testid^=chat-attach-task-],[data-testid^=chat-attach-event-]')];
    const first = rows.find((r) => !r.disabled);
    let visible = false;
    if (first) {
      const q = first.getBoundingClientRect();
      const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      visible = !!hit && (hit === first || first.contains(hit));
    }
    return {
      hint: d.querySelector('[data-testid=chat-attach-hint]').textContent,
      rows: rows.length, disabled: rows.filter((r) => r.disabled).length,
      firstId: first ? first.getAttribute('data-testid') : null, visible,
      empty: !!d.querySelector('[data-testid=chat-attach-empty]'),
    };
  });
}

async function cardCount(type, since) {
  const [[r]] = await sequelize.query(
    "SELECT COUNT(*) n FROM messages WHERE conversation_id=? AND created_at>=? AND JSON_UNQUOTE(JSON_EXTRACT(meta,'$.card_type'))=?",
    { replacements: [CONV, since, type] });
  return Number(r.n);
}

async function run() {
  const results = [];
  let browser;
  try {
    ({ browser } = await b.launch());
    for (const vp of WIDTHS) {
      const page = await browser.newPage();
      await page.setViewport(vp);
      await page.goto(`${BASE}/dev-login#code=${devCode('owner', `/talk/${CONV}`)}`, { waitUntil: 'domcontentloaded' });
      for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
      await b.sleep(3500);
      await b.dismissBlockers(page).catch(() => null);
      const fails = []; const notes = [];
      for (let i = 0; i < 20; i++) { if (await page.$('[data-testid=chat-plus]')) break; await b.sleep(500); }
      const items = await openPlus(page);
      const hasAttach = items.some((s) => s.startsWith('chat-plus-task:') && s.includes('업무 첨부')) && items.some((s) => s.startsWith('chat-plus-event:') && s.includes('일정 첨부'));
      const hasAdd = items.some((s) => /업무 추가|일정 추가/.test(s));
      if (!hasAttach) fails.push(`① 메뉴에 업무/일정 첨부 없음 ${JSON.stringify(items)}`);
      if (hasAdd) fails.push('① 옛 «추가» 항목이 남음');
      await page.click('[data-testid=chat-plus-task]');
      let st = null;
      for (let i = 0; i < 16; i++) { st = await modalState(page); if (st && (st.rows || st.empty)) break; await b.sleep(500); }
      if (!st) fails.push('② 고르기 창 안 뜸');
      else {
        notes.push(`업무 ${st.rows}줄 · 보임 ${st.visible}`);
        if (!st.rows) fails.push('② 검색어 없이 업무 줄 0');
        if (!st.visible) fails.push('② 첫 줄이 가려짐');
        if (!st.hint.includes('고객도')) fails.push(`③ 고객 방 안내 없음 «${st.hint}»`);
        if (vp.name === 'desktop' && st.firstId) {
          const since = new Date(Date.now() - 1000);
          const before = await cardCount('task', since);
          await page.click(`[data-testid=${st.firstId}]`);
          await b.sleep(2500);
          const after = await cardCount('task', since);
          const still = await modalState(page);
          notes.push(`카드 ${before}→${after}`);
          if (before !== 0 || after !== 1) fails.push(`④ 업무 카드 ${before}→${after} (기대 0→1)`);
          if (still) fails.push('④ 고른 뒤 창이 안 닫힘');
        } else {
          await page.keyboard.press('Escape'); await b.sleep(400);
        }
      }
      // ⑤ 일정
      await openPlus(page);
      await page.click('[data-testid=chat-plus-event]');
      let ev = null;
      for (let i = 0; i < 16; i++) { ev = await modalState(page); if (ev && (ev.rows || ev.empty)) break; await b.sleep(500); }
      if (!ev) fails.push('⑤ 일정 창 안 뜸');
      else {
        notes.push(`일정 ${ev.rows}줄(비공개 막힘 ${ev.disabled})`);
        if (!ev.rows && !ev.empty) fails.push('⑤ 일정 줄도 빈 안내도 없음');
      }
      results.push({ name: `owner/${vp.name}`, fail: fails.length ? 1 : 0, details: [notes.join(' · '), ...fails] });
      await page.close();
    }
  } catch (e) {
    results.push({ name: '실행', fail: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-chat-attach-entity' };

if (require.main === module) {
  run().then(async (results) => {
    await sequelize.close().catch(() => null);
    let fail = 0;
    for (const r of results) { fail += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' ')}`); }
    console.log(`\n${results.length - fail}/${results.length} 통과`);
    process.exit(fail ? 1 : 0);
  });
}
