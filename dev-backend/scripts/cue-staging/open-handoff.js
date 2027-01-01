// «Cue 에게 맡기기» 창 열기 — 업무 상세의 단추를 없앤 뒤(2026-12-28 D113) 입구는 목록 줄 ⋮ 메뉴뿐이다.
//   업무 번호 → 제목 → 목록에서 찾아 ⋮ → 맡기기. 메뉴에 없으면 null.
//   goto(주소) = 화면 옮기기 · title = 그 업무 제목(검색해서 한 줄로 좁힌다)
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
module.exports = async function openHandoff(page, goto, title) {
  await goto('/tasks?tab=all');
  const find = 'input[placeholder="업무 검색..."],input[placeholder="Search tasks..."]';
  await page.waitForSelector(find, { timeout: 15000 });
  const want = title.slice(0, 60);
  // 화면이 뜨는 중에 치면 드물게 포커스가 빠져 첫 글자만 남는다(2027-01-01 실측 «[») — 다 남았는지 보고 아니면 다시 친다. 화면 쪽 고치기는 상황판 대기열에 따로
  for (let n = 0; n < 4; n++) {
    for (const i of await page.$$(find)) if (await i.boundingBox()) { await i.click({ clickCount: 3 }); await i.type(want); break; }
    await sleep(400);
    if (await page.evaluate((f, w) => [...document.querySelectorAll(f)].some((e) => e.getClientRects().length && e.value === w), find, want)) break;
    console.log(`[open-handoff] 검색칸에 친 글자가 사라짐 — 다시 친다(${n + 1})`);
  }
  // 검색 결과가 늦게 와도 그 줄이 나타날 때까지(최대 15초) 기다린다
  const press = () => page.evaluate((x) => {
    for (const e of document.querySelectorAll('.task-row-action button')) {
      let p = e; while (p && !(p.innerText || '').includes(x)) p = p.parentElement;
      if (p && p.querySelectorAll('.task-row-action').length === 1 && e.getClientRects().length) { e.scrollIntoView({ block: 'center' }); e.click(); return true; }
    }
    return false;
  }, title);
  await sleep(1200);
  let opened = await press();
  for (let i = 0; i < 46 && !opened; i++) { await sleep(300); opened = await press(); }
  if (!opened) return { menu: false, item: false };
  const item = await page.waitForSelector('[data-testid="row-cue-delegate"]', { timeout: 2500, visible: true }).catch(() => null);
  if (item) { await page.evaluate(() => document.querySelector('[data-testid="row-cue-delegate"]').click()); await page.waitForSelector('[data-testid="cue-handoff-dialog"]', { timeout: 10000 }).catch(() => null); await sleep(300); }
  return { menu: true, item: !!item };
};
