require('./lib/mem-slot');
// 업무 후보 합치기 (2026-12-07 · docs/TASK_CANDIDATE_MERGE_DESIGN.md) — Q talk 우측 «업무 후보» 칸 실브라우저 판정.
//   폭 3개(1440·1024·390): ① 후보 카드에 체크박스 ② 1개 고르면 바 + «합치기» 비활성 ③ 2개 고르면 활성
//   ④ AI 덩어리 제안 띠가 보이는가(bundle_key 같은 후보 2개) ⑤ 창이 화면 안에 보이고(elementFromPoint) 제목·할 일 목록이 채워짐
//   ②b·②c·③b 바 모양 — 글자 세로 쌓임 0 · 안내 2줄 이하 · 단추가 바 안 (2026-12-08)
//   ⑥ [업무 만들기] → 후보가 목록에서 빠지고 DB 에 업무 1개 + 후보 registered/merged.
//   시험 데이터: ws6 대화 3661 에 [확인용] 후보를 폭마다 새로 심는다(만든 업무는 [확인용] 이라 7일 뒤 정리).
//   ★ 검사한 수를 같이 출력한다(0개 검사 통과 ≠ 통과).
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env' });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const { launch, login, goto, sleep } = require('./lib/browser');
const { crushedText, crushedControl } = require('./lib/crushed-text');

// 바·제안 띠 모양 (2026-12-08 Irene «한줄로 긴 문장이 개판» — 안내가 14px 로 눌려 19줄이던 것)
//   글자 세로 쌓임 0 · 안내 문구 2줄 이하 · 단추가 바 안에 있고 글과 겹치지 않음
async function barShape(page) {
  const crushed = await crushedText(page, '[data-testid="candidate-merge-bar"], [data-testid="candidate-bundle-suggest"]');
  const geo = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="candidate-merge-bar"]');
    if (!bar) return { ok: false };
    const br = bar.getBoundingClientRect();
    const btn = bar.querySelector('[data-testid="candidate-merge-open"]').getBoundingClientRect();
    const hint = [...bar.querySelectorAll('span')].find((e) => (e.textContent || '').length > 12);
    let hintLines = 0;
    if (hint) { const r = document.createRange(); r.selectNodeContents(hint); const tops = []; [...r.getClientRects()].forEach((q) => { if (!tops.some((t) => Math.abs(t - q.top) < 4)) tops.push(q.top); }); hintLines = tops.length; }
    const hr = hint ? hint.getBoundingClientRect() : null;
    const overlap = hr ? !(hr.right <= btn.left || hr.left >= btn.right || hr.bottom <= btn.top || hr.top >= btn.bottom) : false;
    return { ok: true, barW: Math.round(br.width), barH: Math.round(br.height), hintLines, overlap, btnInside: btn.right <= br.right + 1 && btn.left >= br.left - 1 };
  });
  return { crushed, geo };
}

const CONV = 3661;
const CREDS = { email: 'owner@test.planq.kr', password: 'Test1234!' };
const WIDTHS = [
  { name: '데스크탑 1440', mobile: false, w: 1440, h: 900 },
  { name: '태블릿 1024', mobile: false, w: 1024, h: 768 },
  { name: '폰 390', mobile: true, w: 390, h: 844 },
];

async function seed(tag) {
  const mk = async (title, bundle) => {
    const [id] = await sequelize.query(
      'INSERT INTO task_candidates (conversation_id, business_id, extracted_at, title, description, status, source_message_ids, bundle_key, bundle_title) VALUES (?, 6, NOW(), ?, NULL, "pending", JSON_ARRAY(), ?, ?)',
      { replacements: [CONV, title, bundle ? `canary-${tag}` : null, bundle ? `[확인용] 메인 시안 수정 반영 ${tag}` : null] },
    );
    return id;
  };
  return [await mk(`[확인용] 로고 색 남색 ${tag}`, true), await mk(`[확인용] 버튼 크기 ${tag}`, true), await mk(`[확인용] 별건 문구 ${tag}`, false)];
}

async function run() {
  const fails = [];
  let checked = 0;
  const check = (cond, label) => { checked += 1; if (!cond) fails.push(label); console.log(`  ${cond ? '✓' : '✗'} ${label}`); };
  for (const vp of WIDTHS) {
    console.log(`[${vp.name}]`);
    const tag = `${vp.w}-${Date.now().toString(36)}`;
    const ids = await seed(tag);
    const { browser, page } = await launch({ mobile: vp.mobile });
    try {
      await page.setViewport({ width: vp.w, height: vp.h, isMobile: vp.mobile, hasTouch: vp.mobile });
      await login(page, CREDS);
      if (vp.w === 1440) check(await crushedControl(page), '대조군: 심은 «글자 세로 쌓임» 을 판정기가 잡는다');
      // 작업대(우측 패널) 펼침 상태로
      await page.evaluate(() => { try { localStorage.setItem('qtalk_right_collapsed', '0'); } catch { /* */ } });
      await goto(page, `/talk?conv=${CONV}`);
      await sleep(2500);
      // 좁은 폭은 작업대가 오버레이 — 열기 단추
      let boxes = await page.$$('[data-testid="candidate-select"]');
      if (!boxes.length) {
        const opener = await page.$('button[aria-label^="작업대 열기"], button[aria-label^="Open workbench"], button[aria-label="프로젝트 작업대"], button[aria-label="Project workbench"]');
        if (opener) { await opener.click(); await sleep(1200); }
        boxes = await page.$$('[data-testid="candidate-select"]');
      }
      if (!boxes.length) {
        // «업무 후보» 칸이 접혀 있으면 머리를 눌러 연다(처음 열 때 0개였으면 접힌 채로 시작한다)
        await page.evaluate(() => {
          const h = [...document.querySelectorAll('button, [role="button"]')].find((b) => /^\s*(업무 후보|Task candidates)/.test(b.textContent || ''));
          if (h) h.click();
        });
        await sleep(600);
        boxes = await page.$$('[data-testid="candidate-select"]');
      }
      check(boxes.length >= 3, `① 후보 체크박스 ${boxes.length}개 (≥3)`);
      if (boxes.length < 3) continue;

      // ④ 덩어리 제안 띠
      const sug = await page.$('[data-testid="candidate-bundle-suggest"]');
      check(!!sug, '④ AI 덩어리 제안 띠 보임');

      // 우리가 심은 카드만 고른다(제목으로 카드 찾기)
      const pick = async (titlePart) => page.evaluate((tp) => {
        const cards = [...document.querySelectorAll('[data-testid="candidate-select"]')];
        const box = cards.find((b) => (b.closest('div')?.parentElement?.querySelector('input:not([type=checkbox])')?.value || '').includes(tp));
        if (!box) return false;
        box.scrollIntoView({ block: 'center' }); box.click(); return true;
      }, titlePart);
      check(await pick(`로고 색 남색 ${tag}`), '첫 후보 체크');
      await sleep(300);
      const st1 = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="candidate-merge-bar"]');
        const btn = document.querySelector('[data-testid="candidate-merge-open"]');
        return { bar: !!bar, disabled: btn ? btn.disabled : null };
      });
      check(st1.bar && st1.disabled === true, `② 1개 → 바 보임·합치기 비활성 (bar=${st1.bar} disabled=${st1.disabled})`);
      const sh1 = await barShape(page);
      check(sh1.crushed.length === 0, `②b 바·제안 띠 글자 세로 쌓임 0 (${sh1.crushed.map((c) => `«${c.text}» ${c.lines}줄 폭${c.width}`).join(' / ') || '없음'})`);
      check(sh1.geo.ok && sh1.geo.hintLines >= 1 && sh1.geo.hintLines <= 2 && !sh1.geo.overlap && sh1.geo.btnInside,
        `②c 안내 ${sh1.geo.hintLines}줄(1~2) · 단추와 안 겹침 · 단추 바 안 (바 ${sh1.geo.barW}×${sh1.geo.barH})`);
      check(await pick(`별건 문구 ${tag}`), '둘째 후보 체크');
      await sleep(300);
      const st2 = await page.evaluate(() => { const b = document.querySelector('[data-testid="candidate-merge-open"]'); return b ? b.disabled : null; });
      check(st2 === false, `③ 2개 → 합치기 활성 (disabled=${st2})`);
      const sh2 = await barShape(page);
      check(sh2.crushed.length === 0 && sh2.geo.btnInside, `③b 2개일 때 바 글자 세로 쌓임 0 · 단추 바 안 (바 ${sh2.geo.barW}×${sh2.geo.barH})`);
      await page.evaluate(() => document.querySelector('[data-testid="candidate-merge-open"]').click());
      await sleep(700);
      const dlg = await page.evaluate(() => {
        const d = document.querySelector('[aria-modal="true"]');
        if (!d) return { ok: false, why: '창 없음' };
        const btn = d.querySelector('[data-testid="candidate-merge-submit"]');
        const title = d.querySelector('#cand-merge-title');
        const desc = d.querySelector('#cand-merge-desc');
        const r = btn.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          ok: true, visible: !!top && btn.contains(top), inView: r.bottom <= innerHeight && r.top >= 0,
          title: title ? title.value : '', descLines: desc ? desc.value.split('\n').length : 0, overflowX: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
      check(dlg.ok && dlg.visible && dlg.inView, `⑤ 창의 [업무 만들기] 화면 안·가려지지 않음 (${dlg.why || `visible=${dlg.visible} inView=${dlg.inView}`})`);
      check(/외 1건/.test(dlg.title || ''), `⑤ 제목 기본값 «… 외 1건» (${dlg.title})`);
      check(dlg.descLines === 2, `⑤ 할 일 목록 2줄 (${dlg.descLines})`);
      check(!dlg.overflowX, '⑤ 가로 넘침 없음');
      await page.evaluate(() => document.querySelector('[data-testid="candidate-merge-submit"]').click());
      await sleep(2000);
      const gone = await page.evaluate((t) => ![...document.querySelectorAll('[data-testid="candidate-select"]')].some((b) => (b.closest('div')?.parentElement?.querySelector('input:not([type=checkbox])')?.value || '').includes(t)), `로고 색 남색 ${tag}`);
      check(gone, '⑥ 합친 후보가 목록에서 빠짐');
      const [rows] = await sequelize.query('SELECT id, status, registered_task_id FROM task_candidates WHERE id IN (?) ORDER BY id', { replacements: [[ids[0], ids[2]]] });
      const tids = new Set(rows.map((r) => r.registered_task_id));
      check(rows.length === 2 && tids.size === 1 && !tids.has(null), `⑥ 후보 2개 같은 업무 #${[...tids][0]}`);
      check(rows.map((r) => r.status).sort().join(',') === 'merged,registered', `⑥ 상태 registered+merged (${rows.map((r) => r.status).join(',')})`);
      const [[stillPending]] = await sequelize.query('SELECT status FROM task_candidates WHERE id = ?', { replacements: [ids[1]] });
      check(stillPending.status === 'pending', '⑥ 안 고른 후보는 그대로 pending (음성 대조군)');
    } catch (e) {
      fails.push(`${vp.name}: ${e.message}`); console.log('  ✗', e.message);
    } finally { await browser.close(); }
  }
  console.log(`\n검사 ${checked}개 · 실패 ${fails.length}개`);
  fails.forEach((f) => console.log('  - ' + f));
  // 러너 계약 — [{ name, fail, details }]. 0개 검사는 실패로 센다(거짓 통과 차단).
  return [{ name: `업무 후보 합치기 3폭 (검사 ${checked}개)`, fail: fails.length + (checked === 0 ? 1 : 0), details: fails }];
}

module.exports = { name: '업무 후보 합치기 — 체크·바·창·제안 띠·합친 뒤 DB 3폭', run };

if (require.main === module) {
  run().then(async (r) => { await sequelize.close(); process.exit(r[0].fail ? 1 : 0); })
    .catch(async (e) => { console.error(e); await sequelize.close(); process.exit(1); });
}
