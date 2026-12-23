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
      if (!(await page.$('[data-testid=chat-plus-task]'))) { results.push({ name: `owner/${vp.name}`, fail: 1, details: [`① «+» 메뉴에 업무 첨부 없음 ${JSON.stringify(items)} · ${page.url()}`] }); await page.close(); continue; }
      await page.click('[data-testid=chat-plus-task]');
      let st = null;
      for (let i = 0; i < 16; i++) { st = await modalState(page); if (st && (st.rows || st.empty)) break; await b.sleep(500); }
      if (!st) fails.push('② 고르기 창 안 뜸');
      else {
        notes.push(`업무 ${st.rows}줄 · 보임 ${st.visible}`);
        if (!st.rows) fails.push('② 검색어 없이 업무 줄 0');
        if (!st.visible) fails.push('② 첫 줄이 가려짐');
        if (!st.hint.includes('고객도')) fails.push(`③ 고객 방 안내 없음 «${st.hint}»`);
        // ⑥ 검색 — 띄어쓰기를 빼고 쳐도·프로젝트 이름으로 쳐도 나온다 (2026-12-16 Irene «이 프로젝트업무 추가라고 검색하면 안나오고»)
        const pick = await page.evaluate(() => {
          const d = [...document.querySelectorAll('[role=dialog][aria-modal=true]')].find((e) => e.querySelector('[data-testid=chat-attach-hint]'));
          const rows = [...d.querySelectorAll('[data-testid^=chat-attach-task-]')];
          const info = rows.map((r) => ({ id: r.getAttribute('data-testid'), title: (r.firstElementChild?.firstElementChild?.textContent || '').trim(), sub: (r.firstElementChild?.children[1]?.textContent || '').trim() }));
          return { spaced: info.find((x) => /\S\s+\S/.test(x.title)), withProj: info.find((x) => x.sub && !/^마감|^완료|^취소/.test(x.sub)) };
        });
        // 기다림은 고정 시간이 아니라 «기대한 줄이 보일 때까지»(최대 8초) — 폰에서 한글을 한 자씩 치면 요청이 여러 번 나간다
        const searchFor = async (q, expectId) => {
          await page.click('[data-testid=chat-attach-search]', { clickCount: 3 });
          await page.keyboard.press('Backspace');
          if (q) await page.type('[data-testid=chat-attach-search]', q);
          const ids = () => page.evaluate(() => [...document.querySelectorAll('[data-testid^=chat-attach-task-]')].map((r) => r.getAttribute('data-testid')));
          for (let i = 0; i < 16; i++) { await b.sleep(500); const got = await ids(); if (!expectId || got.includes(expectId)) { if (!expectId && i < 3) continue; return got; } }
          return ids();
        };
        if (pick.spaced) {
          const ids = await searchFor(pick.spaced.title.replace(/\s+/g, '').slice(0, 20), pick.spaced.id);
          notes.push(`붙여 쓴 검색 ${ids.includes(pick.spaced.id) ? '찾음' : '못 찾음'}`);
          if (!ids.includes(pick.spaced.id)) fails.push(`⑥ 띄어쓰기 뺀 «${pick.spaced.title}» 검색에 안 나옴`);
        } else notes.push('붙여 쓴 검색: 띄어쓰기 있는 업무 없음(미측정)');
        if (pick.withProj) {
          const proj = pick.withProj.sub.split(' · ')[0];
          const ids = await searchFor(proj, pick.withProj.id);
          if (!ids.includes(pick.withProj.id)) fails.push(`⑥ 프로젝트 이름 «${proj}» 검색에 그 업무 안 나옴`);
          else notes.push('프로젝트 이름 검색 찾음');
        }
        const err = await page.$('[data-testid=chat-attach-error]');
        if (err) fails.push('⑥ «불러오지 못했어요» 가 남아 있음');
        await searchFor('');
        for (let i = 0; i < 10; i++) { st = await modalState(page); if (st && st.rows) break; await b.sleep(400); }
        if (vp.name === 'desktop' && st.firstId) {
          // 맨 위가 대외비(보안 등급) 업무면 서버가 막는 것이 맞다 — 막히지 않는 첫 줄을 고른다(2026-12-23)
          const { shareBlockedBy } = require('/opt/planq/dev-backend/services/taskPublicShare');
          const { Task } = require('/opt/planq/dev-backend/models');
          const prefix = st.firstId.replace(/\d+$/, '');
          const rowIds = await page.evaluate((pre) => [...document.querySelectorAll(`[data-testid^="${pre}"]`)].map((e) => e.getAttribute('data-testid')).filter((x) => /\d+$/.test(x)), prefix);
          for (const r of rowIds) {
            const task = await Task.findByPk(Number(r.match(/\d+$/)[0]));
            if (task && !(await shareBlockedBy(task))) { st.firstId = r; break; }
          }
          const since = new Date(Date.now() - 1000);
          const before = await cardCount('task', since);
          await page.click(`[data-testid=${st.firstId}]`);
          await b.sleep(2500);
          const after = await cardCount('task', since);
          let still = await modalState(page);
          for (let i = 0; i < 10 && still; i++) { await b.sleep(500); still = await modalState(page); }
          notes.push(`카드 ${before}→${after}`);
          if (before !== 0 || after !== 1) fails.push(`④ 업무 카드 ${before}→${after} (기대 0→1)`);
          if (still) fails.push('④ 고른 뒤 창이 안 닫힘');
          // ④b 카드를 누르면 멤버는 데스크탑에서도 진짜 업무 상세(공개 미리보기 창 아님)
          let popups = 0; const onT = () => { popups += 1; }; browser.on('targetcreated', onT);
          await page.evaluate(() => { const c = [...document.querySelectorAll('[data-testid=chat-task-card]')].pop(); c && c.scrollIntoView({ block: 'center' }); c && c.click(); });
          await b.sleep(2500);
          browser.off('targetcreated', onT);
          const href = page.url();
          notes.push(`카드 누름 → ${href.replace(BASE, '')} · 새 창 ${popups}`);
          if (!/\/tasks\?.*task=\d+/.test(href) || popups) fails.push(`④b 업무 카드가 업무 상세로 안 감 (${href} · 새 창 ${popups})`);
          await page.goto(`${BASE}/talk/${CONV}`, { waitUntil: 'domcontentloaded' }); await b.sleep(3000);
          for (let i = 0; i < 20; i++) { if (await page.$('[data-testid=chat-plus]')) break; await b.sleep(500); }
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
      if (ev) { await page.keyboard.press('Escape'); await b.sleep(400); }
      // ⑦ «+» 나머지 항목 — 누르면 무언가 열린다(«눌러도 아무 일 없음» 금지)
      const opened = async (sel) => page.evaluate((q) => [...document.querySelectorAll(q)].some((e) => e.getBoundingClientRect().height > 0), sel);
      for (const [tid, sel] of [['chat-send-name-card', '[role=dialog][aria-modal=true]'], ['chat-plus-profile', '[role=dialog][aria-modal=true]'], ['chat-plus-ai', '[data-testid=chat-ai-bar]'], ['chat-plus-meeting', '[data-testid=chat-meeting-modal]']]) {
        await openPlus(page);
        const item = await page.$(`[data-testid=${tid}]`);
        if (!item) { notes.push(`${tid} 없음`); await page.keyboard.press('Escape'); continue; }
        const disabled = await page.evaluate((e) => e.disabled || e.getAttribute('aria-disabled') === 'true', item);
        if (disabled) { notes.push(`${tid} 꺼짐(이유 표시)`); await page.keyboard.press('Escape'); await b.sleep(300); continue; }
        await item.click(); await b.sleep(1200);
        const ok = await opened(sel);
        notes.push(`${tid} ${ok ? '열림' : '안 열림'}`);
        if (!ok) fails.push(`⑦ «+» ${tid} 눌러도 안 열림`);
        if (tid === 'chat-plus-ai') { await page.click('[data-testid=chat-ai-close]').catch(() => null); } else { await page.keyboard.press('Escape'); }
        await b.sleep(500);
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
