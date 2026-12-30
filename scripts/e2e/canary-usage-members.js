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
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '사용 통계 — 줄을 누르면 멤버 표가 보인다', run };
