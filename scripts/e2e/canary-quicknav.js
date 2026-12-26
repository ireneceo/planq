// canary-quicknav — 사이드바 «빠른 이동» 즐겨찾기 줄 (2026-12-19 · docs/SIDEBAR_QUICKNAV_DESIGN.md §8)
//
//   Irene: «좌측메뉴에서 즐겨찾기 … 아이콘을 위에 커스텀해서 … 바로 바로 갈 수 있게» → «UI 제대로 체크하고 설계해».
//   재는 것(6폭 — 1920·1440×900·1280×800·1024·820·390, owner ws6):
//     ① 즐겨찾기 0개: 줄 없음 · 검색 줄 [☆] 보임 · 메뉴 칸 시작 y = 기준
//     ② 7개: 줄이 «보인다»(elementFromPoint) · 줄 칸 6 + [+1] · 메뉴 칸 손해 ≤ 32(데스크탑)/≤ 52(서랍) — 0개 기준과 비교
//     ③ 줄 두 번째(Q task) 누름 → /tasks 로 이동 · 서랍이면 서랍이 닫힘
//     ④ (1440) 펼침 → «이 화면 즐겨찾기» → 서버 값에 추가 · 바꾸기 창 열림 · ⌥2 → 두 번째로 이동 · 접힌 사이드바 세로 줄 보임
//     ⑤ 사이드바 소스에 react-router 훅 0(크롬 계약)
//     ⑨ (1440) 메뉴 아이콘 = 사이드바와 같은 그림(보이는 메뉴 전부) · 메뉴 화면 주소 = 메뉴 아이콘 · 문서·대화·프로젝트 하나 = 첫 글자
//   대조군: QN_CONTROL=1 — 줄 높이를 0 으로 숨기는 CSS. ②의 «보인다» 가 뒤집혀야 믿는다.
require('./lib/mem-slot'); // 메모리 자리표(planq-chrome) — 맨 위
const fs = require('fs');
const path = require('path');
const b = require('./lib/browser');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CONTROL = process.env.QN_CONTROL === '1';
const OWNER = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const WS = 6;
// 화면 없는 크롬은 «마우스 없음» 이라 ⌘K 가 아예 안 그려진다 — 마우스 있는 기기로 재야 겹침이 보인다 (2026-12-22)
const HOVER = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';
const SIZES = [[1920, 1080, false], [1440, 900, false], [1280, 800, false], [1024, 768, true], [820, 1180, true], [390, 844, true]];

async function api(token, method, url, body) {
  const r = await fetch(b.BASE + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Workspace-Id': String(WS) }, body: body ? JSON.stringify(body) : undefined });
  return r.json().catch(() => null);
}
async function token() {
  const r = await fetch(`${b.BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(OWNER) });
  const j = await r.json();
  return j.data.token || j.data.access_token;
}
const SEVEN = [
  { id: 'f_qa1', type: 'menu', key: 'talk', label: null, icon: null, color: null },
  { id: 'f_qa2', type: 'menu', key: 'task', label: null, icon: null, color: null },
  { id: 'f_qa3', type: 'path', path: '/docs', kind: 'docs', label: '[확인용] 견적서 모음', icon: null, color: null },
  { id: 'f_qa4', type: 'menu', key: 'stats-profit', label: null, icon: { emoji: '📊' }, color: 'yellow' },
  { id: 'f_qa5', type: 'menu', key: 'calendar', label: null, icon: null, color: 'mint' },
  { id: 'f_qa6', type: 'path', path: '/projects', kind: 'project', label: '[확인용] 진행 프로젝트', icon: null, color: null },
  { id: 'f_qa7', type: 'menu', key: 'ws-members', label: null, icon: null, color: null },
];

function vis() {
  window.__pqVis = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
    const h = document.elementFromPoint(Math.min(innerWidth - 1, r.left + r.width / 2), Math.min(innerHeight - 1, r.top + r.height / 2)); return !!h && el.contains(h); };
}

// ⑨ 그림 견주기 — 사이드바 링크의 svg 안쪽과 «메뉴에서 고르기»·즐겨찾기 줄의 svg 안쪽
const ICON_FAVS = [
  // [주소, 기대하는 메뉴 key | null(첫 글자)]
  ['/mail?folder=all&account=0', 'mail'], ['/docs?project=1', 'docs'], ['/projects', 'project'], ['/bills?tab=invoices', 'bill'],
  ['/tasks/workspace', 'task'], ['/signatures/sent', 'received-signatures'], ['/business/settings/mail-accounts?scope=personal', 'me-mail-accounts'],
  ['/mail?thread=1', null], ['/docs?post=1', null], ['/projects/p/1', null], ['/notes/1', null], ['/talk?conv=1', null],
];
async function iconParity(page, tk, push) {
  const menuSrc = fs.readFileSync(path.join(__dirname, '../../dev-frontend/src/config/navMenus.ts'), 'utf8').split('export const ADMIN_MENUS')[0];
  const toByKey = Object.fromEntries([...menuSrc.matchAll(/\{ key: '([^']+)', to: '([^']+)'/g)].map((m) => [m[1], m[2]]));
  const items = ICON_FAVS.map(([p], i) => ({ id: `f_ic${i}`, type: 'path', path: p, kind: null, label: `가${i}`, icon: null, color: null }));
  const put = await api(tk, 'PUT', `/api/businesses/${WS}/me/nav-favorites`, { nav_favorites: { v: 1, items } });
  if (!put?.success) { push('⑨ 1440 주소형 저장', false, JSON.stringify(put)); return; }
  const side = {};
  for (const p of ['/dashboard', '/stats/overview', '/business/settings', '/profile']) {
    await load(page, p, false);
    const got = (await page.evaluate(() => { const o = {};
      for (const a of document.querySelectorAll('aside a[href], nav a[href]')) { if (a.closest('[data-testid="quicknav-row"]')) continue; const s = a.querySelector('svg'); if (s) (o[a.getAttribute('href')] ||= []).push(s.innerHTML); }
      return o; }));
    for (const [k, v] of Object.entries(got)) (side[k] ||= []).push(...v);   // 덮지 않고 합친다 — 묶음 머리(톱니)와 하위 줄이 같은 주소다
  }
  await page.click('[data-testid="quicknav-more"]'); await sleep(600);
  const favs = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="quicknav-list-"]')].map((r) => { const d = r.querySelector('a > span'); const s = d?.querySelector('svg');
    return { svg: s ? s.innerHTML : null, text: (d?.textContent || '').trim(), bg: d ? getComputedStyle(d).backgroundColor : null, vis: window.__pqVis(d) }; }));
  await api(tk, 'PUT', `/api/businesses/${WS}/me/nav-favorites`, { nav_favorites: { v: 1, items: items.slice(0, 1) } });
  await load(page, '/dashboard', false);
  await page.click('[data-testid="quicknav-more"]'); await sleep(500);
  await page.click('[data-testid="quicknav-pick-menu"]'); await sleep(500);
  const picks = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="quicknav-pick-"]')].filter((b) => b.dataset.testid !== 'quicknav-pick-menu')
    .map((b) => ({ key: b.dataset.testid.replace('quicknav-pick-', ''), svg: b.querySelector('svg')?.innerHTML || null })));
  const unmeasured = picks.filter((p) => !side[toByKey[p.key]]).map((p) => p.key);
  // 같은 주소가 «묶음 머리(톱니·꺾은선)» 와 «하위 줄» 두 곳에 있으면 하위 줄까지 포함해 하나와 같으면 된다
  const diff = picks.filter((p) => side[toByKey[p.key]] && !side[toByKey[p.key]].includes(p.svg)).map((p) => p.key);
  push('⑨ 1440 메뉴 아이콘 = 사이드바 그림 (보이는 메뉴 전부)', picks.length >= 30 && !diff.length && !unmeasured.length, `${picks.length}개 · 다름 ${JSON.stringify(diff)} · 미측정 ${JSON.stringify(unmeasured)}`);
  const bad = ICON_FAVS.map(([p, key], i) => { const f = favs[i]; if (!f || !f.vis) return `${p}: 안 보임`;
    if (key) return f.svg && side[toByKey[key]]?.includes(f.svg) && !f.text && f.bg === 'rgba(0, 0, 0, 0)' ? null : `${p}: ${f.text || '다른 그림'} ${f.bg}`;
    return !f.svg && f.text === '가' ? null : `${p}: 첫 글자가 아님`; }).filter(Boolean);
  push('⑨ 1440 메뉴 화면 주소 = 메뉴 아이콘 · 항목 하나 = 첫 글자', favs.length === ICON_FAVS.length && !bad.length, bad.length ? JSON.stringify(bad) : `${favs.length}개`);
}

function searchRow() {
  const btn = document.querySelector('[data-testid="nav-search"]'); const k = btn?.querySelector('kbd'); const label = btn?.querySelector('span span') || btn?.querySelector('span');
  if (!btn || !k || !label) return { ok: false, why: '검색 줄 없음' };
  const B = btn.getBoundingClientRect(); const K = k.getBoundingClientRect(); const L = label.getBoundingClientRect(); const box = k.parentElement.getBoundingClientRect();
  const clip = getComputedStyle(k.parentElement).overflow === 'hidden';
  const hidden = K.width === 0 || (clip && K.top >= box.bottom - 0.5);
  const inside = K.right <= B.right + 0.5 && K.top >= B.top - 0.5 && K.bottom <= B.bottom + 0.5 && K.left >= L.right;
  const labelOk = label.scrollWidth <= label.clientWidth + 1 && L.right <= B.right + 0.5;
  return { ok: labelOk && (hidden || inside), kbd: hidden ? '안 보임' : inside ? '보임' : '겹침', labelOk, btnR: Math.round(B.right), kbdR: Math.round(K.right), labelR: Math.round(L.right) };
}

async function openPage(browser, w, h, touch) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, isMobile: w < 700, hasTouch: touch });
  if (w < 700) await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  // 접힘 상태는 localStorage — 앞 폭에서 접은 것이 다음 폭에 새지 않게 매번 펼친 채로 시작
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('planq.sidebar.collapsed', 'false'); } catch { /* noop */ } });
  await b.login(page, OWNER);
  return page;
}
async function load(page, p, touch) {
  await b.goto(page, p);
  await sleep(1500);
  try { await b.dismissBlockers(page); } catch { /* 없음 */ }
  if (CONTROL) await page.addStyleTag({ content: '[data-testid="quicknav-row"]{height:0!important;overflow:hidden!important;padding:0!important}' });
  await page.evaluate(vis);
  if (touch) {
    await page.evaluate(() => { const btn = [...document.querySelectorAll('button')].find((x) => { const r = x.getBoundingClientRect(); return r.y < 70 && r.x < 60 && r.width > 0; }); btn && btn.click(); });
    await sleep(900);
  }
}
const navTop = (page) => page.evaluate(() => Math.round(document.querySelector('nav').getBoundingClientRect().top));

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name: (CONTROL ? '[대조군] ' : '') + name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  // ⑤ 크롬 계약 — 정적
  const src = ['QuickNav.tsx', 'QuickNavEditDialog.tsx'].map((f) => fs.readFileSync(path.join(__dirname, '../../dev-frontend/src/components/Layout', f), 'utf8')).join('\n');
  const rr = (src.match(/from 'react-router(-dom)?'|useLocation\(|useNavigate\(/g) || []).length;
  push('⑤ 사이드바 즐겨찾기 소스 react-router 훅 0', rr === 0, `${rr}건`);

  const tk = await token();
  let browser = null;
  try {
    browser = await require('/opt/planq/dev-backend/node_modules/puppeteer').launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox', HOVER], protocolTimeout: 300000 });
    for (const [w, h, touch] of SIZES.filter(([x]) => !process.env.QN_WIDTH || x === Number(process.env.QN_WIDTH))) {   // QN_WIDTH=1440 — 한 폭만 빨리
      const tag = `${w}×${h}`;
      // ① 0개
      await api(tk, 'PUT', `/api/businesses/${WS}/me/nav-favorites`, { nav_favorites: null });
      let page = await openPage(browser, w, h, touch);
      await load(page, '/dashboard', touch);
      const top0 = await navTop(page);
      const z = await page.evaluate(() => ({ row: !!document.querySelector('[data-testid="quicknav-row"]'), star: window.__pqVis(document.querySelector('[data-testid="quicknav-star"]')) }));
      push(`① ${tag} 0개 — 줄 없음 · [☆] 보임`, !z.row && z.star, JSON.stringify(z));
      // ①-2 검색 줄: 이름이 다 보이고 ⌘K 는 «온전히 보이거나 아예 안 보이거나» — 별 밑에 깔리지 않는다 (2026-12-22)
      const sr = await page.evaluate(searchRow);
      push(`① ${tag} 검색 줄 — 이름 온전 · ⌘K 가 옆 버튼과 안 겹침`, sr.ok, JSON.stringify(sr));
      // ② 7개
      const put = await api(tk, 'PUT', `/api/businesses/${WS}/me/nav-favorites`, { nav_favorites: { v: 1, items: SEVEN } });
      if (!put?.success) push(`② ${tag} 7개 저장`, false, JSON.stringify(put));
      await load(page, '/dashboard', touch);
      const top1 = await navTop(page);
      const r = await page.evaluate(() => {
        const cells = [...document.querySelectorAll('[data-testid^="quicknav-item-"]')];
        const moreEl = document.querySelector('[data-testid="quicknav-more"]');
        const navR = Math.round(document.querySelector('nav')?.getBoundingClientRect().right || 0);
        const mr = moreEl?.getBoundingClientRect();
        // 칸이 서랍(사이드바) 오른쪽 끝을 넘거나 [▾]/[+n] 과 겹치면 안 된다 — 2026-12-19 AI 재검사(폰 x=286 · +1 이 4번째 칸 위)
        const out = cells.filter((c) => { const b = c.getBoundingClientRect(); return b.right > navR + 0.5 || (mr && b.right > mr.left + 0.5); }).length;
        return { cells: cells.length, seen: cells.filter((c) => window.__pqVis(c)).length, out, navR, more: (moreEl?.textContent || '').trim(), moreVis: window.__pqVis(moreEl) };
      });
      const loss = top1 - top0;
      const lim = touch ? 52 : 32;
      // 폭에 들어가는 칸만 그린다 — 데스크탑 6칸+[+1] · 서랍 4칸+[+3]. 그린 칸은 전부 보이고 [+n] = 7 − 그린 칸.
      push(`② ${tag} 줄 보임 · ${touch ? 4 : 6}칸 + [+${touch ? 3 : 1}] · 넘침 0`,
        r.cells === (touch ? 4 : 6) && r.seen === r.cells && r.out === 0 && r.more === `+${7 - r.cells}` && r.moreVis, JSON.stringify(r));
      push(`② ${tag} 메뉴 칸 손해 ≤ ${lim}px`, loss <= lim && loss >= 0, `${top0} → ${top1} (${loss}px)`);
      // ③ 두 번째(Q task) 누름
      await page.evaluate(() => document.querySelector('[data-testid="quicknav-item-1"]')?.click());
      await sleep(1800);
      const after = await page.evaluate(() => ({ path: location.pathname, navRight: Math.round(document.querySelector('nav').getBoundingClientRect().right) }));
      push(`③ ${tag} 누름 → /tasks${touch ? ' · 서랍 닫힘' : ''}`, after.path === '/tasks' && (!touch || after.navRight <= 0), JSON.stringify(after));

      if (w === 1440 && !CONTROL) {
        await iconParity(page, tk, push);
        await api(tk, 'PUT', `/api/businesses/${WS}/me/nav-favorites`, { nav_favorites: { v: 1, items: SEVEN } });
        // ④ 펼침 → 이 화면 즐겨찾기 (/tasks 는 메뉴형으로 이미 있음 → /calendar 로 옮겨서)
        await load(page, '/notes', false);
        await page.click('[data-testid="quicknav-more"]');
        await sleep(600);
        const pv = await page.evaluate(() => window.__pqVis(document.querySelector('[data-testid="quicknav-panel"]')));
        await page.click('[data-testid="quicknav-pin-here"]');
        await sleep(1200);
        const me = await api(tk, 'GET', '/api/auth/me');
        const keys = (me?.data?.nav_favorites?.items || []).map((x) => x.key || x.path);
        push('④ 1440 펼침 보임 · «이 화면 즐겨찾기» → 서버에 note 추가', pv && keys.includes('note') && keys.length === 8, JSON.stringify(keys));
        // 바꾸기 창
        await page.click('[data-testid="quicknav-edit-0"]');
        await sleep(600);
        const dlg = await page.evaluate(() => window.__pqVis(document.querySelector('[data-testid="quicknav-edit-save"]')));
        push('④ 1440 바꾸기 창 열림', dlg, String(dlg));
        await page.keyboard.press('Escape'); await sleep(300); await page.keyboard.press('Escape'); await sleep(300);
        // ⌥2
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await page.keyboard.down('Alt'); await page.keyboard.press('Digit2'); await page.keyboard.up('Alt');
        await sleep(1500);
        const p2 = await page.evaluate(() => location.pathname);
        push('④ 1440 ⌥2 → 두 번째(/tasks)', p2 === '/tasks', p2);
        // ⑥ 2단계 — 최근 연 것(이 기기): /notes·/tasks 에 2초 넘게 있었다 → 펼침 «최근 연 것» 에 보인다
        await sleep(2500);
        await page.click('[data-testid="quicknav-more"]'); await sleep(600);
        const rec = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="quicknav-recent-"] a')].map((a) => a.getAttribute('href')));
        push('⑥ 1440 펼침 «최근 연 것» 에 /tasks·/notes', rec.includes('/tasks') && rec.includes('/notes'), JSON.stringify(rec));
        await page.keyboard.press('Escape'); await sleep(300);
        // ⑦ ⌘K 빈 화면 맨 위 «최근 연 것»
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await page.keyboard.down('Control'); await page.keyboard.press('KeyK'); await page.keyboard.up('Control');
        await sleep(900);
        const ks = await page.evaluate(() => { const v = document.querySelector('[data-testid="gsearch-visits"]'); const f = document.querySelector('[data-testid="gsearch-favs"]'); const m = document.querySelector('[data-testid^="gsearch-menu-"]');
          const y = (e) => (e ? Math.round(e.getBoundingClientRect().top) : null); return { v: y(v), f: y(f), m: y(m), vis: window.__pqVis(v) }; });
        push('⑦ 1440 ⌘K 최근 연 것 → 즐겨찾기 → 메뉴 순', ks.vis && ks.v < ks.f && ks.f < ks.m, JSON.stringify(ks));
        await page.keyboard.press('Escape'); await sleep(400);
        // ⑧ 닫은 탭 다시 열기 ⌥⇧T
        // 탭이 하나면 닫기 단추가 없다 — 우클릭 «이 탭 복제» 로 하나 더 연다
        const chip = await page.$('[data-testid^="tabstrip-tab-"]');
        if (chip) { await chip.click({ button: 'right' }); await sleep(500); await page.click('[data-testid="app-ctx-dup"]').catch(() => {}); await sleep(900); }
        const before = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="tabstrip-tab-"]')].length);
        const closed = await page.evaluate(() => { const c = [...document.querySelectorAll('[data-testid^="tabstrip-close-"]')]; const x = c[c.length - 1]; if (!x) return false; x.click(); return true; });
        await sleep(700);
        const mid = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="tabstrip-tab-"]')].length);
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        await page.keyboard.down('Alt'); await page.keyboard.down('Shift'); await page.keyboard.press('KeyT'); await page.keyboard.up('Shift'); await page.keyboard.up('Alt');
        await sleep(1200);
        const afterT = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="tabstrip-tab-"]')].length);
        push('⑧ 1440 탭 닫기 → ⌥⇧T 로 다시 열림', closed && mid === before - 1 && afterT === before, `${before} → ${mid} → ${afterT}`);
        // 접힌 사이드바
        await page.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.getAttribute('aria-label') || '') === '사이드바 접기'); x && x.click(); });
        await sleep(800);
        const col = await page.evaluate(() => { const row = document.querySelector('[data-testid="quicknav-row"]'); const c = [...document.querySelectorAll('[data-testid^="quicknav-item-"]')];
          return { dir: row && getComputedStyle(row).flexDirection, seen: c.filter((e) => window.__pqVis(e)).length }; });
        push('④ 1440 접힌 사이드바 세로 줄 보임', col.dir === 'column' && col.seen >= 6, JSON.stringify(col));
        await page.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => (e.getAttribute('aria-label') || '') === '사이드바 펼치기'); x && x.click(); });
        await sleep(500);
      }
      await page.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    // 확인용으로 남긴다(«확인할 곳» 이 보여 주는 값) — 7개 그대로
    await api(tk, 'PUT', `/api/businesses/${WS}/me/nav-favorites`, { nav_favorites: { v: 1, items: SEVEN } }).catch(() => null);
  }
  return results;
}

module.exports = { name: '사이드바 «빠른 이동» 즐겨찾기 줄 (6폭)', run };
