// canary-person-card — 이름을 누르면 사람 카드 (2026-12-06)
//
//   Irene: «고객 이름이나 멤버 이름 여기저기 나오는 곳 다 찾아서 클릭하면 프로필 확인하게 다 연동 좀 해. 불편해»
//   코드: components/Common/PersonName(전역 PersonCardHost) · UserInfoPopover(clientId·권한 없음 문구)
//
// 재는 것 (폰 390×844 · 태블릿 768×1024 · 데스크탑 1440×900):
//   owner  ① 업무 목록 — 요청자 이름 칩을 누르면 카드([data-testid=userinfo-open-profile])가 보이고, 업무 상세는 **안** 열린다(주소에 task= 없음)
//          ② 업무 상세 — 작성(요청)자 이름을 누르면 카드 · «멤버 프로필 열기» 글자
//          ③ 문서 보기 — 작성자 이름 → 카드
//          ④ 같은 이름을 다시 누르면 카드가 닫힌다(재클릭 토글)
//   client ⑤ 고객 계정으로 같은 업무 상세를 열면 이름은 누르는 자리(data-testid=person-name 류)가 0 — 그냥 글자
//   대조군 ⑥ owner 화면의 같은 자리 수는 > 0 이어야 한다(⑤ 가 «화면을 못 찾아서 0» 이 아님을 증명)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = BASE + '/api';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const FIX_TASK = '[확인용] 사람 카드 — 박개발이 보낸 요청';
const FIX_DOC = '[확인용] 폰 밴드 긴 문서';
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];
const PERSON = '[data-person-user],[data-person-client]';

async function devToken(as) {
  const j = await (await fetch(API + '/auth/dev-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode(as) }) })).json();
  if (!j?.data?.token) throw new Error('dev-login 실패 ' + as);
  return j.data.token;
}

async function fixtureTask() {
  const [[row]] = await sequelize.query('SELECT id FROM tasks WHERE business_id=6 AND title=? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1', { replacements: [FIX_TASK] }).catch(() => [[null]]);
  if (row) return row.id;
  const tok = await devToken('member2');
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const r = await fetch(API + '/tasks', { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', 'X-Workspace-Id': '6' },
    body: JSON.stringify({ business_id: 6, title: FIX_TASK, assignee_id: 15, as_request: true, due_date: today, start_date: today }) });
  const j = await r.json();
  if (!j?.success) throw new Error('픽스처 업무 실패 ' + JSON.stringify(j).slice(0, 200));
  return j.data.id;
}

async function openAs(browser, as, vp, next) {
  const page = await browser.newPage();
  await page.setViewport(vp);
  await page.goto(`${BASE}/dev-login#code=${devCode(as, next)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  await b.sleep(2500);
  await b.dismissBlockers(page).catch(() => null);
  return page;
}

// 보이는(그려진) 사람 이름 중 조건에 맞는 첫째를 **마우스로** 누른다(el.click() 은 바깥 누르기 판정을 건너뛴다)
async function clickPerson(page, scopeSel, userId) {
  const r = await page.evaluate(async (scopeSel, PERSON, userId) => {
    const roots = scopeSel ? [...document.querySelectorAll(scopeSel)] : [document];
    for (const root of roots) {
      for (const el of root.querySelectorAll(PERSON)) {
        if (userId && el.getAttribute('data-person-user') !== String(userId)) continue;
        let q = el.getBoundingClientRect();
        if (q.width === 0 || q.height === 0) continue;
        if (q.top < 0 || q.bottom > window.innerHeight) { el.scrollIntoView({ block: 'center' }); await new Promise((f) => setTimeout(f, 400)); q = el.getBoundingClientRect(); }
        const x = q.left + Math.min(q.width / 2, 10), y = q.top + q.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(hit === el || el.contains(hit))) continue;
        return { ok: true, x, y, text: el.textContent.trim().slice(0, 30) };
      }
    }
    return { ok: false };
  }, scopeSel, PERSON, userId);
  if (r.ok) await page.mouse.click(r.x, r.y);
  return r;
}
// 카드는 멤버·고객 목록을 처음 읽는 동안 뼈대만 보인다 — 단추가 뜰 때까지(최대 5초) 기다린다
const cardShown = async (page) => {
  await page.waitForSelector('[data-testid="userinfo-open-profile"]', { timeout: 5000 }).catch(() => null);
  // 내용이 차면 공용 자리 잡기(useFloatingPanel)가 ResizeObserver 로 다시 재서 위로 뒤집는다 — 그 한 박자 뒤에 잰다
  await b.sleep(400);
  return cardNow(page);
};
const cardNow = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid="userinfo-open-profile"]');
  if (!el) return null;
  const q = el.getBoundingClientRect();
  if (q.width === 0 || q.height === 0 || q.bottom > window.innerHeight + 1 || q.top < 0) {
    const pop = el.closest('[role=dialog]'); const p = pop && pop.getBoundingClientRect();
    return { visible: false, btn: [Math.round(q.top), Math.round(q.bottom)], pop: p && [Math.round(p.top), Math.round(p.bottom)], ih: window.innerHeight, vvh: window.visualViewport && Math.round(window.visualViewport.height) };
  }
  return { visible: true, text: el.textContent.trim() };
});
const visiblePersonCount = (page) => page.evaluate((PERSON) => [...document.querySelectorAll(PERSON)].filter((el) => {
  const q = el.getBoundingClientRect(); return q.width > 0 && q.height > 0;
}).length, PERSON);

async function run() {
  const results = [];
  const push = (name, ok, detail) => results.push({ name, fail: ok ? 0 : 1, details: [detail] });
  let browser;
  try {
    const taskId = await fixtureTask();
    const [[doc]] = await sequelize.query('SELECT id FROM posts WHERE business_id=6 AND title=? ORDER BY id DESC LIMIT 1', { replacements: [FIX_DOC] });
    ({ browser } = await b.launch());
    for (const vp of WIDTHS) {
      const W = vp.name;
      // ① 업무 목록 — 폰의 업무 목록은 팝아웃 목록(TaskPopoutView)이라 사람 이름을 그리지 않는다(설계) → 폰은 건너뛴다
      let page;
      if (W !== 'phone') {
      page = await openAs(browser, 'owner', vp, '/tasks');
      await b.sleep(1500);
      await page.waitForSelector('[data-person-user="17"]', { timeout: 20000 }).catch(() => null);
      const c1 = await clickPerson(page, null, 17);
      await b.sleep(900);
      const s1 = await cardShown(page);
      push(`${W} ① 업무 목록 이름 → 카드`, c1.ok && s1?.visible, `누름 ${JSON.stringify(c1)} · 카드 ${JSON.stringify(s1)}`);
      push(`${W} ① 업무 상세는 안 열림`, c1.ok && !/[?&]task=/.test(page.url()), `주소 ${page.url().replace(BASE, '')}`);
      // ④ 재클릭 → 닫힘
      if (c1.ok) {
        await page.mouse.click(c1.x, c1.y);
        await b.sleep(700);
        const s4 = await cardNow(page);
        push(`${W} ④ 다시 누르면 닫힘`, !s4, `카드 ${JSON.stringify(s4)}`);
      }
      // ①b 대조군 — 같은 줄의 업무 제목(이름 아님)을 누르면 상세가 **열린다**(① 의 «안 열림» 판정이 뒤집힐 수 있다는 증명)
      if (c1.ok) {
        await page.keyboard.press('Escape').catch(() => null);
        await b.sleep(400);
        const tpos = await page.evaluate((title) => {
          const el = [...document.querySelectorAll('*')].find((x) => x.childElementCount === 0 && x.textContent.trim() === title && x.getBoundingClientRect().width > 0);
          if (!el) return null; const q = el.getBoundingClientRect(); return { x: q.left + 20, y: q.top + q.height / 2 };
        }, FIX_TASK);
        if (tpos) { await page.mouse.click(tpos.x, tpos.y); await b.sleep(1500); }
        push(`${W} ①b 대조군 — 제목 누르면 상세 열림`, !!tpos && /[?&]task=/.test(page.url()), `제목 ${JSON.stringify(tpos)} · 주소 ${page.url().replace(BASE, '')}`);
      }
      await page.close();
      }
      // ② 업무 상세 작성(요청)자
      page = await openAs(browser, 'owner', vp, `/tasks?task=${taskId}`);
      await page.waitForSelector('[data-testid="task-detail-byline"] [data-person-user]', { timeout: 30000 }).catch(() => null);
      await b.sleep(800);
      const ownerCount = await visiblePersonCount(page);  // 상세가 뜬 뒤에 센다
      const c2 = await clickPerson(page, '[data-testid="task-detail-byline"]', 17);
      await b.sleep(900);
      const s2 = await cardShown(page);
      push(`${W} ② 업무 상세 요청자 → 카드(멤버 프로필 열기)`, c2.ok && s2?.visible && /멤버|member/i.test(s2.text || ''), `누름 ${JSON.stringify(c2)} · 카드 ${JSON.stringify(s2)}`);
      await page.close();
      // ③ 문서 작성자
      if (doc) {
        page = await openAs(browser, 'owner', vp, `/docs?post=${doc.id}`);
        await page.waitForSelector('[data-testid="docs-view-meta"] [data-person-user]', { timeout: 30000 }).catch(() => null);
        await b.sleep(800);
        const c3 = await clickPerson(page, '[data-testid="docs-view-meta"]', null);
        await b.sleep(900);
        const s3 = await cardShown(page);
        push(`${W} ③ 문서 작성자 → 카드`, c3.ok && s3?.visible, `누름 ${JSON.stringify(c3)} · 카드 ${JSON.stringify(s3)}`);
        await page.close();
      } else push(`${W} ③ 문서 작성자`, false, '픽스처 문서 없음');
      // ⑦ 계정 없는 고객(직접 관리) — 프로젝트 개요의 고객 이름 → 고객 번호로 찾은 카드 «고객 프로필 열기»
      page = await openAs(browser, 'owner', vp, '/projects/p/857');
      await page.waitForSelector('[data-person-client="2566"]', { timeout: 30000 }).catch(() => null);
      await b.sleep(800);
      const c7 = await page.evaluate(() => {
        const el = [...document.querySelectorAll('[data-person-client="2566"]')].find((x) => x.getBoundingClientRect().width > 0);
        if (!el) return { ok: false };
        el.scrollIntoView({ block: 'center' });
        const q = el.getBoundingClientRect();
        return { ok: true, x: q.left + Math.min(q.width / 2, 10), y: q.top + q.height / 2 };
      });
      if (c7.ok) { await b.sleep(400); await page.mouse.click(c7.x, c7.y); }
      const s7 = await cardShown(page);
      push(`${W} ⑦ 계정 없는 고객 → 고객 카드`, c7.ok && s7?.visible && /고객|client/i.test(s7.text || ''), `누름 ${JSON.stringify(c7)} · 카드 ${JSON.stringify(s7)}`);
      await page.close();
      // ⑧ Q sale 고객 목록 담당 멤버(폰은 표 대신 카드라 담당 칸이 없다 — 데스크탑·태블릿만)
      if (W !== 'phone') {
        page = await openAs(browser, 'owner', vp, '/sale?tab=clients');
        await page.waitForSelector('[data-testid="sale-assignee-name"]', { timeout: 30000 }).catch(() => null);
        await b.sleep(800);
        const c8 = await clickPerson(page, null, 15);
        const s8 = await cardShown(page);
        push(`${W} ⑧ Q sale 담당 멤버 → 카드`, c8.ok && s8?.visible && !/\/sale\/\d/.test(page.url()), `누름 ${JSON.stringify(c8)} · 카드 ${JSON.stringify(s8)} · 주소 ${page.url().replace(BASE, '')}`);
        await page.close();
      }
      // ⑤ 고객 계정 — 업무 목록에서 이름이 눌리는 자리 0 · ⑥ 대조군
      page = await openAs(browser, 'client', vp, '/tasks');
      await b.sleep(6000);
      const clientCount = await visiblePersonCount(page);
      const clientNames = await page.evaluate(() => document.body.innerText.length);
      push(`${W} ⑤ 고객 계정 — 누르는 이름 0`, clientCount === 0 && clientNames > 0, `고객 ${clientCount} (글자 ${clientNames})`);
      push(`${W} ⑥ 대조군 — owner 같은 계열 화면 누르는 이름 > 0`, ownerCount > 0, `owner 업무 상세 ${ownerCount}`);
      await page.close();
    }
  } catch (e) {
    results.push({ name: '실행', fail: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-person-card' };

if (require.main === module) {
  run().then(async (results) => {
    await sequelize.close().catch(() => null);
    let fail = 0;
    for (const r of results) { fail += r.fail; console.log(`${r.fail ? '✗' : '✓'} ${r.name} — ${r.details.join(' ')}`); }
    console.log(`\n${results.length - fail}/${results.length} 통과`);
    process.exit(fail ? 1 : 0);
  });
}
