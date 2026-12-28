// «Cue 에게 맡기기» 창 열기 — 업무 상세의 단추를 없앤 뒤(2026-12-28 D113) 입구는 목록 줄 ⋮ 메뉴뿐이다.
//   업무 번호 → 제목 → 목록에서 찾아 ⋮ → 맡기기. 메뉴에 없으면 null.
//   goto(주소) = 화면 옮기기 · title = 그 업무 제목(검색해서 한 줄로 좁힌다)
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
module.exports = async function openHandoff(page, goto, title) {
  await goto('/tasks?tab=all');
  const find = 'input[placeholder="업무 검색..."],input[placeholder="Search tasks..."]';
  await page.waitForSelector(find, { timeout: 15000 });
  for (const i of await page.$$(find)) if (await i.boundingBox()) { await i.click({ clickCount: 3 }); await i.type(title.slice(0, 60)); break; }
  await sleep(1200);
  const opened = await page.evaluate((x) => {
    for (const e of document.querySelectorAll('.task-row-action button')) {
      let p = e; while (p && !(p.innerText || '').includes(x)) p = p.parentElement;
      if (p && p.querySelectorAll('.task-row-action').length === 1 && e.getClientRects().length) { e.scrollIntoView({ block: 'center' }); e.click(); return true; }
    }
    return false;
  }, title);
  if (!opened) return { menu: false, item: false };
  const item = await page.waitForSelector('[data-testid="row-cue-delegate"]', { timeout: 2500, visible: true }).catch(() => null);
  if (item) { await page.evaluate(() => document.querySelector('[data-testid="row-cue-delegate"]').click()); await page.waitForSelector('[data-testid="cue-handoff-dialog"]', { timeout: 10000 }).catch(() => null); await sleep(300); }
  return { menu: true, item: !!item };
};
