// scripts/e2e/canary-select-keyboard.js — 터치에서 셀렉트를 열어도 키보드가 안 올라온다 (2026-12-23 Irene «언어 셀렉트할 때 키보드가 올라와 … 모든 셀렉트»)
//   헤드리스에는 키보드가 없다 → 포커스된 칸의 inputmode 로 잰다('none' = 안 올라옴). 규칙 한 곳: components/Common/PlanQSelect resolveSearch
//     폰 390 · 태블릿 820 (터치): 긴 목록(언어 22개) — 열면 none · «검색» 줄을 누르면 text + 목록 유지 + 걸러짐 + 고르면 닫힘
//     데스크탑 1280 (대조): 열면 바로 타자 — 검색 줄 없음
const { launch, login, sleep } = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const LANG = '[data-testid="qnote-start-langs-single"]';

async function run() {
  const results = [];
  const push = (name, ok, detail) => results.push({ name: `selectkb:${name}`, fail: ok ? 0 : 1, fatal: 0, details: ok ? [] : [JSON.stringify(detail)] });
  const { browser, page } = await launch();
  try {
    await login(page);
    for (const [tag, w, h, touch] of [['폰', 390, 844, true], ['태블릿', 820, 1180, true], ['데스크탑', 1280, 800, false]]) {
      await page.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1 });
      await page.goto(`${BASE}/notes?new=voice_offline`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector(`${LANG} input[role="combobox"]`, { timeout: 25000 });
      await sleep(1200);
      const box = async (sel) => page.evaluate((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
      const tap = async (sel) => { const p = await box(sel); if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); await sleep(500); };
      // 언어 이름은 화면 언어를 따른다(영어 / English) — 목록에 있는 그대로 친다
      const enName = () => page.evaluate(() => ([...document.querySelectorAll('[role="option"]')].map((o) => o.innerText.trim()).find((x) => /^(영어|English)/.test(x)) || '').split('\n')[0].trim());
      const st = () => page.evaluate(() => { const a = document.activeElement; return { tag: a && a.tagName, mode: a && a.getAttribute('inputmode'), role: a && a.getAttribute('role'),
        options: document.querySelectorAll('[role="option"]').length, row: !!document.querySelector('[data-testid="pq-select-search"]'),
        rowH: Math.round((document.querySelector('[data-testid="pq-select-search"]') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height) }; });
      await tap(`${LANG} [role="combobox"]`);
      let s = await st();
      if (!touch) {
        push(`${tag} 대조 — 열면 바로 타자·검색 줄 없음`, s.options > 15 && s.role === 'combobox' && s.mode !== 'none' && !s.row, s);
        await page.keyboard.type(await enName()); await sleep(300); s = await st();
        push(`${tag} 타자로 걸러진다`, s.options >= 1 && s.options < 5, s);
        continue;
      }
      push(`${tag} 열어도 키보드 없음(inputmode none) · 검색 줄 40px 이상`, s.options > 15 && s.mode === 'none' && s.row && s.rowH >= 40, s);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/select-${w}.png` });
      await tap('[data-testid="pq-select-search"]'); s = await st();
      push(`${tag} 검색 줄을 누르면 키보드 · 목록은 그대로`, s.mode === 'text' && s.role === 'combobox' && s.options > 15, s);
      await page.keyboard.type(await enName()); await sleep(300); s = await st();
      push(`${tag} 걸러진다`, s.options >= 1 && s.options < 5, s);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/select-${w}-typed.png` });
      await tap('[role="option"]'); s = await st();
      const val = await page.evaluate((l) => document.querySelector(l).innerText.trim(), LANG);
      push(`${tag} 고르면 닫히고 값이 바뀐다`, s.options === 0 && /영어|English/.test(val), { ...s, val });
      await tap(`${LANG} [role="combobox"]`); s = await st();
      push(`${tag} 다시 열면 또 키보드 없음`, s.options > 15 && s.mode === 'none', s);
    }
  } catch (e) {
    results.push({ name: 'selectkb:error', fail: 1, fatal: 1, details: [String((e && e.stack) || e).slice(0, 400)] });
  } finally { await browser.close().catch(() => null); }
  return results;
}

module.exports = { name: 'selectkb', run };
if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}${x.details.length ? '\n     ' + x.details.join('\n     ') : ''}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[selectkb] ${r.length - f}/${r.length} 통과`); process.exit(f ? 1 : 0);
  });
}
