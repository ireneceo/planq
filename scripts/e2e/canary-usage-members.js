// canary-usage-members — 관리자 사용 통계: 줄을 누르면 열린 멤버 표가 화면 안에 보인다 (2026-12-29 · 스위트 usagemembers)
//   워크스페이스 표의 줄을 누르면 멤버 표가 그 위쪽(화면 밖 -518px)에 열려 «안 눌린 것» 처럼 보였다.
//   누르는 문 둘(워크스페이스 표 · 오늘 접속한 사람)을 PC·태블릿·폰에서 누르고, 표 머리가 실제로 보이는지 잰다. 읽기만 한다.
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const VPS = [['PC', 1440, 900], ['태블릿', 834, 1112], ['폰', 390, 844]];

const read = () => {
  const m = document.querySelector('[data-testid="us-members"]'); if (!m) return null;
  const r = m.firstElementChild.getBoundingClientRect(); const at = document.elementFromPoint(r.left + 10, r.top + r.height / 2);
  return { top: Math.round(r.top), vh: innerHeight, seen: !!at && m.contains(at), title: m.firstElementChild.innerText.split('\n')[0].slice(0, 40) };
};
const good = (x) => !!x && x.seen && x.top >= 0 && x.top < x.vh * 0.6;

// 기기 칸 글자가 칸 밖(옆 칸 위)으로 나가는가 (2026-12-31 — 기기를 여럿 쓴 사람의 글이 «하루 평균 활동» 숫자를 덮었다)
//   칸 상자가 아니라 **글자 사각형**(Range)을 잰다 — inline 은 상자가 글자를 따라가 늘 «맞음» 으로 나온다. 칸 = 격자의 직계 자식(HideNarrow).
const readDevices = (sel) => {
  const els = [...document.querySelectorAll(sel)]; let measured = 0, over = 0, max = 0, shown = 0;
  for (const el of els) {
    const cell = el.parentElement; const c = cell.getBoundingClientRect(); if (!c.width) continue; shown++;
    const rg = document.createRange(); rg.selectNodeContents(el);
    const rects = [...rg.getClientRects()].filter((r) => r.width > 0); if (!rects.length) continue; measured++;
    const out = Math.max(...rects.map((r) => r.right)) - c.right; max = Math.max(max, Math.round(out)); if (out > 1) over++;
  }
  return { n: els.length, shown, measured, over, max, pageOver: document.documentElement.scrollWidth - innerWidth };
};
async function devices(page, push) {
  for (const width of [1280, 1440, 1920, 834, 390]) {
    await page.setViewport({ width, height: 900 });
    await page.goto(`${b.BASE}/admin/usage-stats`, { waitUntil: 'domcontentloaded' }).catch(() => null);
    // ws 6(PlanQ 테스트) — 기기를 여럿 쓴 시험 계정이 있는 곳
    const row = await page.waitForSelector('[data-testid="us-ws-row-6"]', { timeout: 25000 }).catch(() => null);
    if (!row) { push(`기기 칸 ${width}`, false, '미측정 — ws 6 줄 없음'); continue; }
    await b.sleep(1500); await b.dismissBlockers(page).catch(() => null);
    await row.evaluate((e) => e.scrollIntoView({ block: 'center' })); await b.sleep(300); await row.click();
    const first = await page.waitForSelector('[data-testid^="us-member-devices-"]', { timeout: 15000 }).catch(() => null);
    if (!first) { push(`기기 칸 ${width}`, false, '미측정 — 멤버 표 없음'); continue; }
    const long = await page.evaluateHandle(() => [...document.querySelectorAll('[data-testid^="us-member-devices-"]')].sort((a, z) => z.children.length - a.children.length)[0]);
    await long.evaluate((e) => e.closest('button').click());   // 기기가 가장 많은 사람의 날별 표
    await page.waitForSelector('[data-testid="us-day-devices"]', { timeout: 15000 }).catch(() => null);
    if (process.env.UM_SHOTS) { await long.evaluate((e) => e.scrollIntoView({ block: 'center' })); await b.sleep(300); await page.screenshot({ path: `${process.env.UM_SHOTS}/um-devices-${width}.png` }); }
    for (const [nm, sel] of [['멤버 표', '[data-testid^="us-member-devices-"]'], ['날별 표', '[data-testid="us-day-devices"]']]) {
      const x = await page.evaluate(readDevices, sel);
      if (width === 390) push(`기기 칸 ${width} ${nm} — 숨음 · 가로 넘침 0`, x.n > 0 && x.shown === 0 && x.pageOver <= 0, x);
      else push(`기기 칸 ${width} ${nm} — 옆 칸과 안 겹침`, x.measured > 0 && x.over === 0, x);
      if (width === 1280) {
        const st = await page.addStyleTag({ content: `${sel}{display:inline!important;white-space:nowrap!important}` });
        const y = await page.evaluate(readDevices, sel); await st.evaluate((e) => e.remove());
        if (nm === '멤버 표') push('대조군: 한 줄로 늘어선 기기 글의 겹침을 잡는다', y.over > 0, y);
      }
    }
  }
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const { browser, page } = await b.launch();
  try {
    await page.setViewport({ width: 1440, height: 900 });
    if (!(await devLogin(page, 'admin', '/admin/usage-stats'))) { push('로그인', false, `미측정 — ${page.url()}`); return results; }
    for (const [nm, width, height] of VPS) {
      await page.setViewport({ width, height });
      for (const [from, sel] of [['워크스페이스 표', '[data-testid^="us-ws-row-"]'], ['오늘 접속한 사람', '[data-testid="us-today"] button[data-testid^="us-today-row"]']]) {
        await page.goto(`${b.BASE}/admin/usage-stats`, { waitUntil: 'domcontentloaded' }).catch(() => null);
        await page.waitForSelector('[data-testid^="us-ws-row-"]', { timeout: 25000 }).catch(() => null);
        // 오늘 접속한 사람은 따로 불러온다 — 안 기다리면 «0명» 미측정으로 지나간다
        if (from !== '워크스페이스 표') await page.waitForSelector(sel, { timeout: 15000 }).catch(() => null);
        await b.sleep(1500);
        await b.dismissBlockers(page).catch(() => null);
        const rows = await page.$$(sel);
        // 표 맨 끝 줄 — 멤버 표가 열리는 자리에서 가장 멀다
        const row = rows[rows.length - 1];
        if (!row) { push(`${nm} ${from}`, from !== '워크스페이스 표' && (await page.$('[data-testid="us-today"]')) !== null, '줄 없음 — 미측정(오늘 접속한 사람 0명)'); continue; }
        await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        await b.sleep(400);
        await row.click();
        await b.sleep(3500);
        const x = await page.evaluate(read);
        push(`${nm} ${from} → 멤버 표 보임`, good(x), x || '표가 안 열림');
        if (process.env.UM_SHOTS) await page.screenshot({ path: `${process.env.UM_SHOTS}/um-${width}-${from === '워크스페이스 표' ? 'ws' : 'today'}.png` });
        if (nm === 'PC' && from === '워크스페이스 표' && x) {
          await row.evaluate((e) => e.scrollIntoView({ block: 'center' })); await b.sleep(500);
          const y = await page.evaluate(read);
          push('대조군: 화면 밖에 열린 표를 잡는다', !good(y), y);
          await row.click(); await b.sleep(600);
          push('같은 줄을 다시 누르면 닫힌다', !(await page.$('[data-testid="us-members"]')), '');
        }
      }
    }
    await devices(page, push);
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '사용 통계 — 줄을 누르면 멤버 표가 보인다', run };
