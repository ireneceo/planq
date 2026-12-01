// canary-chat-toolbar-long — Q talk 긴 메시지에서 도구줄(마우스 올리면 뜨는 메뉴)이 보이는가 (2026-12-01)
//
//   Irene: "채팅에서 나오는 하버 메뉴 … 내용이 길면 있는지 모르게 맨 위에 떠버려서 못 봐."
//
// 재는 것:
//   ① 데스크탑 1440·1024 — 긴 글(남의 글·내 글)의 위가 목록 위로 스크롤돼 잘린 채 마우스를 올리면
//      도구줄이 목록 안에 보인다(rect ⊂ 목록 · elementFromPoint(가운데) ∈ 도구줄)
//   ② 데스크탑 — 올린 채 더 스크롤해도 도구줄이 목록 안에 남는다
//   ③ 데스크탑 — 짧은 글은 종전 자리(도구줄 위 끝 = 메시지 위 끝, 차이 ≤ 2px)
//   ④ 폰 390 — 긴 글 아래 끝이 목록 밖일 때 눌러도 도구줄이 목록 안에 보인다
//   ⑤ 대조군 — 세로 자리 변수를 끄면(옛 자리) ①·④ 판정이 실패로 뒤집힌다
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BIZ = 5;
const OWNER = 5;
const LONG = Array.from({ length: 60 }, (_, i) => `[카나리] 긴 글 ${i + 1}번째 줄입니다`).join('\n');

async function seed() {
  const [[other]] = await sequelize.query(
    'SELECT u.id FROM users u JOIN business_members bm ON bm.user_id = u.id WHERE bm.business_id = ? AND u.id <> ? AND u.is_ai = 0 ORDER BY u.id LIMIT 1',
    { replacements: [BIZ, OWNER] });
  const [conv] = await sequelize.query(
    `INSERT INTO conversations (business_id, title, channel_type, status, last_message_at, created_at, updated_at)
     VALUES (?, '[카나리] 긴 글 도구줄', 'internal', 'active', NOW(), NOW(), NOW())`, { replacements: [BIZ] });
  for (const uid of [OWNER, other.id]) {
    await sequelize.query(
      `INSERT INTO conversation_participants (conversation_id, user_id, role, joined_at, created_at) VALUES (?, ?, 'member', NOW(), NOW())`,
      { replacements: [conv, uid] });
  }
  const ins = async (uid, text, min) => {
    const [id] = await sequelize.query(
      `INSERT INTO messages (conversation_id, sender_id, content, kind, created_at, updated_at) VALUES (?, ?, ?, 'text', DATE_SUB(NOW(), INTERVAL ? MINUTE), NOW())`,
      { replacements: [conv, uid, text, min] });
    return id;
  };
  const shortMsg = await ins(other.id, '[카나리] 짧은 글', 50);
  const otherLong = await ins(other.id, LONG, 40);
  const mineLong = await ins(OWNER, LONG, 30);
  for (let i = 0; i < 6; i++) await ins(other.id, `[카나리] 뒤 글 ${i}`, 20 - i);
  return { conv, shortMsg, otherLong, mineLong };
}
async function cleanup(ids) {
  if (!ids?.conv) return;
  const id = ids.conv;
  await sequelize.query('DELETE FROM message_reads WHERE conversation_id = ?', { replacements: [id] }).catch(() => null);
  await sequelize.query('DELETE FROM messages WHERE conversation_id = ?', { replacements: [id] });
  await sequelize.query('DELETE FROM conversation_participants WHERE conversation_id = ?', { replacements: [id] });
  await sequelize.query('DELETE FROM conversations WHERE id = ?', { replacements: [id] });
}

// 메시지 위 끝을 목록 위 경계보다 `cut`px 위로(cut<0 이면 그만큼 아래로) 스크롤
const SCROLL_TO = (mid, cut) => {
  const list = document.querySelector('[data-testid="qtalk-messages"]');
  const item = document.querySelector(`[data-msg-id="${mid}"]`);
  if (!list || !item) return null;
  list.scrollTop += item.getBoundingClientRect().top - list.getBoundingClientRect().top + cut;
  const L = list.getBoundingClientRect(); const I = item.getBoundingClientRect();
  return { x: Math.round(I.left + Math.min(I.width / 2, 200)), y: Math.round((Math.max(I.top, L.top) + Math.min(I.bottom, L.bottom)) / 2), itemTop: Math.round(I.top - L.top), itemBottom: Math.round(I.bottom - L.bottom) };
};
const TB = (mid) => {
  const list = document.querySelector('[data-testid="qtalk-messages"]');
  const item = document.querySelector(`[data-msg-id="${mid}"]`);
  const tb = item && item.querySelector(':scope > .pq-msg-toolbar');
  if (!list || !tb) return null;
  const L = list.getBoundingClientRect(); const T = tb.getBoundingClientRect(); const I = item.getBoundingClientRect();
  const hit = document.elementFromPoint(T.left + T.width / 2, T.top + T.height / 2);
  return {
    inside: T.top >= L.top - 0.5 && T.bottom <= L.bottom + 0.5 && T.height > 0,
    painted: !!hit && tb.contains(hit),
    op: getComputedStyle(tb).opacity,
    top: Math.round(T.top - L.top), bottom: Math.round(L.bottom - T.bottom),
    topVsItemTop: Math.round(T.top - I.top),
  };
};
const ok = (t) => !!t && t.inside && t.painted && t.op === '1';

async function run() {
  const results = [];
  const push = (name, pass, msg) => results.push({ name, fail: pass ? 0 : 1, details: [msg] });
  let ids = null, browser = null;
  try {
    ids = await seed();
    // ★ 이 서버의 헤드리스 크롬은 (hover:none) 이라 그대로 재면 «데스크탑» 도 터치 자리를 잰다(실측) — 마우스 기기로 띄운다
    let launched = await b.launch({ args: ['--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4'] });
    browser = launched.browser;
    let page = launched.page;
    await b.login(page);
    const hoverOk = await page.evaluate(() => !matchMedia('(hover: none)').matches);
    push('준비 · 데스크탑 창이 마우스 기기((hover:hover))', hoverOk, `hover:none=${!hoverOk}`);
    const open = async (vp) => {
      await page.setViewport(vp);
      await b.goto(page, `/talk?conv=${ids.conv}`);
      await page.waitForFunction((m) => !!document.querySelector(`[data-msg-id="${m}"] [data-testid="chat-msg-bubble"]`), { timeout: 20000 }, ids.otherLong).catch(() => null);
      await b.sleep(700);
    };
    const hoverLong = async (mid, cut) => {
      await page.mouse.move(2, 2); await b.sleep(120);
      const p = await page.evaluate(SCROLL_TO, mid, cut);
      await b.sleep(150);
      await page.mouse.move(p.x, p.y); await b.sleep(350);
      return { p, t: await page.evaluate(TB, mid) };
    };
    for (const vp of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      const key = `데스크탑 ${vp.width}`;
      await open(vp);
      for (const [label, mid] of [['남의 글', ids.otherLong], ['내 글', ids.mineLong]]) {
        const { p, t } = await hoverLong(mid, 300);
        push(`${key} · ① ${label} 위가 잘린 긴 글에 올리면 도구줄 보임`, ok(t), `글 위 ${p.itemTop}px · 도구줄 위 ${t && t.top}px · 그려짐=${t && t.painted} · 보임=${t && t.op}`);
        await page.mouse.wheel({ deltaY: 250 }); await b.sleep(400);
        const t2 = await page.evaluate(TB, mid);
        push(`${key} · ② ${label} 올린 채 더 스크롤해도 보임`, ok(t2), `도구줄 위 ${t2 && t2.top}px · 그려짐=${t2 && t2.painted}`);
      }
      const { t: ts } = await hoverLong(ids.shortMsg, -200);
      push(`${key} · ③ 짧은 글은 종전 자리(메시지 위 끝)`, !!ts && Math.abs(ts.topVsItemTop) <= 2 && ts.op === '1', `도구줄 위 - 글 위 = ${ts && ts.topVsItemTop}px`);
      // ⑤ 대조군 — 세로 변수 끄기(옛 자리 top:0)
      await page.addStyleTag({ content: '.pq-msg-toolbar{top:0 !important}' });
      const { t: tc } = await hoverLong(ids.otherLong, 300);
      push(`${key} · ⑤ 대조군: 옛 자리면 ① 이 실패로 뒤집힘`, !ok(tc), `옛 자리 도구줄 위 ${tc && tc.top}px · 그려짐=${tc && tc.painted}`);
    }
    // ④ 폰 — 누르면 아래 끝(터치 자리)이 목록 밖이어도 보임 (보통 헤드리스 = 터치 기기)
    await browser.close().catch(() => null);
    launched = await b.launch(); browser = launched.browser; page = launched.page;
    await b.login(page);
    const phone = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
    for (const control of [false, true]) {
      await open(phone);
      if (control) await page.addStyleTag({ content: '.pq-msg-toolbar{bottom:2px !important}' });
      const p = await page.evaluate(SCROLL_TO, ids.otherLong, 100);
      await b.sleep(200);
      await page.touchscreen.tap(p.x, p.y); await b.sleep(400);
      const t = await page.evaluate(TB, ids.otherLong);
      if (!control) push('폰 390 · ④ 아래가 잘린 긴 글을 누르면 도구줄 보임', ok(t), `글 아래 넘침 ${p.itemBottom}px · 도구줄 아래 여백 ${t && t.bottom}px · 그려짐=${t && t.painted} · 보임=${t && t.op}`);
      else push('폰 390 · ⑤ 대조군: 옛 자리면 ④ 가 실패로 뒤집힘', !ok(t), `옛 자리 도구줄 아래 여백 ${t && t.bottom}px`);
    }
  } catch (e) {
    results.push({ name: 'canary-chat-toolbar-long', fail: 0, fatal: 1, details: ['FATAL ' + e.message] });
  } finally {
    if (browser) await browser.close().catch(() => null);
    await cleanup(ids).catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-chat-toolbar-long' };
