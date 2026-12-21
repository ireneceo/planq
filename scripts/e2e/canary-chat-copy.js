// canary-chat-copy — 채팅 메시지 [복사] 를 누르면 «됐는지» 가 보이는가 (2026-12-21)
//
//   Irene: «채팅 복사하기 아이콘 누르면 복사했는지 안했는지 몰라서 혼란이야 … 디테일하게 친절한 ui»
//   옛 동작: 클립보드에 쓰고 화면 변화 0(실패도 조용) · 여러 개 복사는 바로 선택 모드를 닫음.
//
// 재는 것 (폰·태블릿·데스크탑):
//   ① 복사 → 버튼이 ✓ · 말꼬리 «복사됨» 이 화면 안에 그려짐(조상에 잘리지 않음) · 줄 반짝(animation) · 화면 읽기 칸 문구
//   ② 클립보드 = 그 메시지 본문
//   ③ 마우스를 치워도(데스크탑) 0.6초 뒤 도구줄이 보임 → 2.2초 뒤 말꼬리 사라지고 아이콘 원래대로
//   ④ 클립보드를 막으면 빨강 ! + «복사하지 못했어요» (조용히 성공처럼 보이지 않음)
//   ⑤ 여러 개(3개) 복사 → 선택 바 버튼 «3개 복사됨» → 잠시 뒤 선택 모드 닫힘 · 클립보드 3줄
//   대조군 CC_CONTROL=1 — 화면 읽기 칸이 없는 옛 번들 조건을 흉내(칸을 지움) → ①이 FAIL 로 뒤집혀야 판정을 믿는다.
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BIZ = 5;
const OWNER = 5;           // health-check@planq.kr
const CONTROL = process.env.CC_CONTROL === '1';
const VIEWPORTS = [
  { key: '폰 390×844', touch: true, vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 834×1112', touch: true, vp: { width: 834, height: 1112, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440×900', touch: false, vp: { width: 1440, height: 900 } },
];

async function seed() {
  const [convId] = await sequelize.query(
    `INSERT INTO conversations (business_id, title, channel_type, status, last_message_at, created_at, updated_at)
     VALUES (?, '[카나리] 복사', 'internal', 'active', NOW(), NOW(), NOW())`, { replacements: [BIZ] });
  await sequelize.query(
    `INSERT INTO conversation_participants (conversation_id, user_id, role, joined_at, created_at)
     VALUES (?, ?, 'member', NOW(), NOW())`, { replacements: [convId, OWNER] });
  for (let i = 1; i <= 6; i++) {
    await sequelize.query(
      `INSERT INTO messages (conversation_id, sender_id, content, kind, created_at, updated_at)
       VALUES (?, ?, ?, 'text', DATE_SUB(NOW(), INTERVAL ? MINUTE), NOW())`,
      { replacements: [convId, OWNER, `[카나리] 복사 확인용 메시지 ${i}`, 10 - i] });
  }
  return convId;
}
async function cleanup(convId) {
  if (!convId) return;
  await sequelize.query('DELETE FROM messages WHERE conversation_id = ?', { replacements: [convId] });
  await sequelize.query('DELETE FROM conversation_participants WHERE conversation_id = ?', { replacements: [convId] });
  await sequelize.query('DELETE FROM conversations WHERE id = ?', { replacements: [convId] });
}

// 버튼·말꼬리·줄·도구줄 상태
const COPY_STATE = (id) => {
  const item = document.querySelector(`[data-msg-id="${id}"]`);
  const btn = document.querySelector(`[data-testid="chat-copy-${id}"]`);
  const tip = btn && btn.querySelector('[data-testid="chat-copy-tip"]');
  const tb = item && item.querySelector('.pq-msg-toolbar');
  const live = document.querySelector('[data-testid="chat-copy-live"]');
  let tipVisible = false, tipText = '';
  if (tip) {
    const r = tip.getBoundingClientRect();
    tipText = tip.innerText;
    const inView = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
    // 조상 클리핑 — overflow 가 보이지 않는 조상의 상자 밖이면 안 보인다
    let clipped = false;
    for (let a = tip.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (/(hidden|auto|scroll|clip)/.test(cs.overflow + cs.overflowX + cs.overflowY)) {
        const ar = a.getBoundingClientRect();
        if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1 || r.left < ar.left - 1 || r.right > ar.right + 1) { clipped = true; break; }
      }
    }
    // 말꼬리는 pointer-events:none 이라 elementFromPoint 가 지나친다 — 잠깐 켜고 잰다
    tip.style.pointerEvents = 'auto';
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    tip.style.pointerEvents = '';
    tipVisible = inView && !clipped && !!h && tip.contains(h) && getComputedStyle(tip).opacity !== '0';
  }
  return {
    hasBtn: !!btn,
    icon: btn ? (btn.querySelector('polyline[points="20 6 9 17 4 12"]') ? 'ok' : btn.querySelector('circle') ? 'fail' : 'idle') : null,
    tipVisible, tipText,
    flash: item ? getComputedStyle(item).animationName : '',
    tbOpacity: tb ? getComputedStyle(tb).opacity : null,
    live: live ? live.textContent : null,
  };
};

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [msg] });
  let convId = null, browser = null;
  try {
    convId = await seed();
    const launched = await b.launch();
    browser = launched.browser;
    const page = launched.page;
    await browser.defaultBrowserContext().overridePermissions(b.BASE, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e).slice(0, 160)));
    await b.login(page);
    const readClip = () => page.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR ' + e.message; } });
    const tapOrClick = async (touch, sel) => {
      const pt = await page.evaluate((s) => { const x = document.querySelector(s); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
      if (!pt) return false;
      if (touch) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.click(pt.x, pt.y);
      return true;
    };

    for (const { key, vp, touch } of VIEWPORTS) {
      await page.setViewport(vp);
      await b.goto(page, `/talk?conv=${convId}`);
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="qtalk-messages"] [data-msg-id]').length >= 6, { timeout: 20000 }).catch(() => null);
      await b.sleep(1200);
      const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid="qtalk-messages"] [data-msg-id]')].map((e) => e.getAttribute('data-msg-id')));
      if (ids.length < 6) { push(`${key} · 픽스처`, false, `메시지 ${ids.length}개 — 미측정`); continue; }
      if (CONTROL) await page.evaluate(() => { const l = document.querySelector('[data-testid="chat-copy-live"]'); if (l) l.remove(); });
      const errBefore = errors.length;

      // ① ② ③ — 마지막에서 두 번째 메시지
      const id = ids[ids.length - 2];
      const body = await page.evaluate((mid) => document.querySelector(`[data-msg-id="${mid}"]`).innerText, id);
      const box = await page.evaluate((mid) => { const r = document.querySelector(`[data-msg-id="${mid}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 14) }; }, id);
      if (touch) await page.touchscreen.tap(box.x, box.y); else await page.mouse.move(box.x, box.y);
      await b.sleep(350);
      await page.evaluate(() => navigator.clipboard.writeText('-').catch(() => null));
      const clicked = await tapOrClick(touch, `[data-testid="chat-copy-${id}"]`);
      await b.sleep(250);
      const s1 = await page.evaluate(COPY_STATE, id);
      const clip = await readClip();
      push(`${key} · ① 누르면 ✓ + «복사됨» 이 보이고 줄이 반짝`, clicked && s1.icon === 'ok' && s1.tipVisible && /복사됨|Copied/.test(s1.tipText) && s1.flash && s1.flash !== 'none' && /복사했어요|copied/i.test(s1.live || ''),
        `버튼 ${clicked} · 아이콘 ${s1.icon} · 말꼬리 보임 ${s1.tipVisible}(${s1.tipText}) · 반짝 ${s1.flash} · 읽기 칸 «${s1.live}»`);
      push(`${key} · ② 클립보드 = 그 메시지 본문`, body.includes(clip.trim()) && clip.includes('복사 확인용 메시지'), `클립보드 «${clip.slice(0, 40)}»`);
      if (!touch) { await page.mouse.move(vp.width / 2, 5); }
      await b.sleep(400);
      const s2 = await page.evaluate(COPY_STATE, id);
      await b.sleep(1700);
      const s3 = await page.evaluate(COPY_STATE, id);
      push(`${key} · ③ 손을 떼도 잠깐 남고 1.6초 뒤 원래대로`, s2.tbOpacity === '1' && s2.tipVisible && !s3.tipVisible && s3.icon === 'idle',
        `0.6초 도구줄 opacity ${s2.tbOpacity}·말꼬리 ${s2.tipVisible} → 2.3초 말꼬리 ${s3.tipVisible}·아이콘 ${s3.icon}`);

      // ④ 실패
      const id2 = ids[ids.length - 3];
      await page.evaluate(() => {
        window.__pqClip = navigator.clipboard.writeText;
        navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
        window.__pqExec = document.execCommand;
        document.execCommand = () => false;
      });
      const box2 = await page.evaluate((mid) => { const r = document.querySelector(`[data-msg-id="${mid}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 14) }; }, id2);
      if (touch) await page.touchscreen.tap(box2.x, box2.y); else await page.mouse.move(box2.x, box2.y);
      await b.sleep(350);
      await tapOrClick(touch, `[data-testid="chat-copy-${id2}"]`);
      await b.sleep(250);
      const f = await page.evaluate(COPY_STATE, id2);
      await page.evaluate(() => { navigator.clipboard.writeText = window.__pqClip; document.execCommand = window.__pqExec; });
      push(`${key} · ④ 복사가 막히면 빨강 ! + 안내`, f.icon === 'fail' && f.tipVisible && /못했어요|Couldn/.test(f.tipText) && (!f.flash || f.flash === 'none'),
        `아이콘 ${f.icon} · 말꼬리 ${f.tipVisible}(${f.tipText.slice(0, 30)}) · 반짝 ${f.flash}`);
      await b.sleep(3200);

      // ⑤ 여러 개
      const last = ids[ids.length - 1];
      const box3 = await page.evaluate((mid) => { const r = document.querySelector(`[data-msg-id="${mid}"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 14) }; }, last);
      if (touch) await page.touchscreen.tap(box3.x, box3.y); else await page.mouse.move(box3.x, box3.y);
      await b.sleep(350);
      await tapOrClick(touch, `[data-msg-id="${last}"] .pq-msg-toolbar button[aria-label="더보기"], [data-msg-id="${last}"] .pq-msg-toolbar button[aria-label="More"]`);
      await b.sleep(300);
      const picked = await page.evaluate(() => {
        const it = [...document.querySelectorAll('[data-more-menu-popover="1"] button')].find((x) => /여러 메시지 선택|Select multiple/i.test(x.innerText));
        if (!it) return false; it.click(); return true;
      });
      await b.sleep(300);
      for (const mid of [ids[ids.length - 2], ids[ids.length - 3]]) {
        await tapOrClick(touch, `[data-msg-id="${mid}"]`);
        await b.sleep(200);
      }
      await page.evaluate(() => navigator.clipboard.writeText('-').catch(() => null));
      await tapOrClick(touch, '[data-testid="chat-selection-copy"]');
      await b.sleep(300);
      const bulk = await page.evaluate(() => { const x = document.querySelector('[data-testid="chat-selection-copy"]'); return x ? x.innerText : null; });
      const clip3 = await readClip();
      await b.sleep(1500);
      const barGone = await page.evaluate(() => !document.querySelector('[data-testid="chat-selection-copy"]'));
      push(`${key} · ⑤ 여러 개 복사 → «3개 복사됨» 뒤 선택 닫힘`, picked && /3/.test(bulk || '') && /복사됨|copied/i.test(bulk || '') && clip3.split('\n').length === 3 && barGone,
        `선택 메뉴 ${picked} · 버튼 «${bulk}» · 클립보드 ${clip3.split('\n').length}줄 · 1.5초 뒤 닫힘 ${barGone}`);

      const newErr = errors.slice(errBefore);
      push(`${key} · 화면 오류 0`, newErr.length === 0, `pageerror ${newErr.length}${newErr.length ? ' (' + newErr[0] + ')' : ''}`);
    }
  } catch (e) {
    results.push({ name: 'canary-chat-copy', fail: 0, fatal: 1, details: ['FATAL ' + e.message] });
  } finally {
    if (browser) await browser.close().catch(() => null);
    await cleanup(convId).catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-chat-copy' };
