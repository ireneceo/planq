// canary-sale-candidates — Q sales «문의 후보» 탭 화면 (2026-12-26 D107 · docs/SALES_INTAKE_DESIGN.md §10)
//   시험 ws 6 · 대표 김오너로 폰 390 · 태블릿 834 · 데스크탑 1440. 시험 메일을 직접 만들고 지운다(발송·AI 0).
//   재는 것: 탭 숫자=줄 수 · 단추가 실제로 보이고 눌리는가 · [문의 아님]→[되돌리기] · 여러 명 처리 · 오래된 메일 펼치기 · 검색 없음 · 가로 넘침 0
//   서버 계약(권한·90일·메일 불변)은 dev-backend/scripts/check-sale-candidates.js
//   SC_SHOT=폴더 를 주면 폭마다 화면을 남긴다.
const b = require('./lib/browser');
const { devLogin } = require('./lib/dev-login');
const M = require('/opt/planq/dev-backend/models');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const x = (s, r) => sequelize.query(s, { replacements: r }).then(([v]) => v);
const VPS = [
  { key: '폰 390', phone: true, vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '폰 360', phone: true, vp: { width: 360, height: 740, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '태블릿 834', vp: { width: 834, height: 1112, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 } },
];
const T = (id) => `[data-testid="${id}"]`;

// 가운데 점이 그 요소인가(가림·잘림·화면 밖을 같이 잡는다)
const seen = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s); if (!el) return false;
  if (!/sale-(tab|add)-/.test(s)) el.scrollIntoView({ block: 'center' });   // 머리줄은 스크롤로 끌어오지 않고 잰다
  const r = el.getBoundingClientRect(); if (r.width < 12 || r.height < 12 || r.left < 0 || r.right > innerWidth + 1) return false;
  const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!h && (h === el || el.contains(h));
}, sel);
const until = async (fn, ms = 10000) => { const end = Date.now() + ms; let v = await fn(); while (!v && Date.now() < end) { await b.sleep(250); v = await fn(); } return v; };
const click = async (page, sel) => { if (!(await until(() => seen(page, sel)))) throw new Error(`안 보임: ${sel}`); await (await page.$(sel)).click(); };
const has = (page, sel) => page.evaluate((s) => !!document.querySelector(s), sel);

async function run() {
  const results = []; const made = [];
  const push = (name, ok, d = '') => results.push({ name, fail: ok ? 0 : 1, details: [typeof d === 'string' ? d : JSON.stringify(d)] });
  const [acc] = await x("SELECT id FROM email_accounts WHERE business_id=6 AND email='help-check@test.planq.kr'");
  const S = Date.now();
  const mk = async (n, days = 0) => {
    const t = await M.EmailThread.create({
      business_id: 6, account_id: acc.id, subject: `[후보화면] ${n} 문의`, triage: 'human', status: 'open', message_count: 1,
      last_message_at: new Date(Date.now() - days * 86400000), last_message_preview: '견적과 일정이 궁금합니다. 회신 부탁드립니다.', last_message_direction: 'inbound',
      participants: [{ email: `mina.lee@${n}${S}.example`, name: `후보 ${n}`, is_internal: false }],
    });
    made.push(t.id); return t.id;
  };
  let browser = null;
  try {
    const ids = {}; for (const n of ['aa', 'bb', 'cc']) ids[n] = await mk(n);
    const oldId = await mk('old', 120);
    browser = (await b.launch()).browser;
    for (const v of VPS) {
      const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
      try {
        await page.setViewport(v.vp);
        if (!(await devLogin(page, 'owner', '/sale?tab=candidates'))) throw new Error('시험 로그인 실패');
        await until(() => has(page, T(`sale-candidate-row-${ids.aa}`)), 20000);
        await b.dismissBlockers(page).catch(() => null);
        const n = await page.evaluate(() => ({ tab: Number((document.querySelector('[data-testid="sale-tab-candidates"] b')?.textContent || '0')), rows: document.querySelectorAll('[data-testid="sale-candidate-list"] [data-testid^="sale-candidate-row-"]').length }));
        push(`${v.key} · 탭 숫자 = 줄 수`, n.tab === n.rows && n.rows >= 3, n);
        const tabs = []; for (const k of ['inbox', 'clients', 'candidates']) tabs.push(await seen(page, T(`sale-tab-${k}`)));
        tabs.push(await seen(page, T('sale-add-inquiry')));
        push(`${v.key} · 탭 셋과 [추가] 단추가 모두 화면 안`, tabs.every(Boolean), tabs);
        const over = await page.evaluate(() => {
          const de = document.documentElement; const bad = [...document.querySelectorAll('[data-testid^="sale-candidate-row-"], [data-testid^="sale-candidate-row-"] button')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).length;
          return { doc: de.scrollWidth - de.clientWidth, bad };
        });
        push(`${v.key} · 가로 넘침 0`, over.doc <= 0 && over.bad === 0, over);
        const R = (k, id) => T(`sale-candidate-${k}-${id}`);
        const btns = [await seen(page, R('register', ids.aa)), await seen(page, R(v.phone ? 'more' : 'promote', ids.aa)), v.phone ? true : await seen(page, R('dismiss', ids.aa))];
        push(`${v.key} · 줄 단추가 보인다`, btns.every(Boolean), btns);
        if (process.env.SC_SHOT) await page.screenshot({ path: `${process.env.SC_SHOT}/cand-${v.vp.width}.png` });

        // 문의 아님 → 사라짐 + 되돌리기 → 돌아옴
        if (v.phone) { await click(page, R('more', ids.aa)); await click(page, T('sale-candidate-dismiss')); } else await click(page, R('dismiss', ids.aa));
        const gone = await until(async () => !(await has(page, T(`sale-candidate-row-${ids.aa}`))));
        const undoSeen = await until(() => seen(page, T('sale-candidate-undo')));
        await click(page, T('sale-candidate-undo'));
        const back = await until(() => has(page, T(`sale-candidate-row-${ids.aa}`)));
        push(`${v.key} · [문의 아님] → 줄 사라짐 → [되돌리기] → 돌아옴`, gone && undoSeen && back, { gone, undoSeen, back });

        // 등록 드로어가 이름을 채워 열린다(저장하지 않는다)
        await click(page, R('register', ids.bb));
        const pre = await until(() => page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"] input')].some((i) => i.value === '후보 bb')));
        push(`${v.key} · [고객으로 등록] → 이름이 채워진 등록 창`, !!pre);
        await page.keyboard.press('Escape'); await until(async () => !(await has(page, '[aria-modal="true"]')));

        // 줄 클릭 → 문의 패널
        await click(page, `${T(`sale-candidate-row-${ids.bb}`)} [aria-pressed]`);
        push(`${v.key} · 줄을 누르면 문의 패널`, !!(await until(() => page.evaluate(() => [...document.querySelectorAll('[data-pq-drawer-panel],[role="dialog"]')].some((d) => d.textContent.includes('후보 bb'))))));
        await page.keyboard.press('Escape'); await b.sleep(500);

        // 오래된 메일
        const hid = !(await has(page, T(`sale-candidate-row-${oldId}`)));
        await click(page, T('sale-candidate-old-toggle'));
        push(`${v.key} · 오래된 메일은 접혀 있다가 펼치면 나온다`, hid && !!(await until(() => has(page, T(`sale-candidate-row-${oldId}`)))), { hid });

        // 여러 명 — 두 명 골라 빼고 되돌리기
        await click(page, T('sale-candidate-select'));
        for (const k of ['bb', 'cc']) await click(page, T(`sale-inbox-check-email:${ids[k]}`));
        await click(page, T('sale-candidate-bulk-dismiss'));
        await until(() => page.evaluate(() => [...document.querySelectorAll('[aria-modal="true"]')].some((d) => /2명/.test(d.textContent))));
        await page.evaluate(() => { const d = [...document.querySelectorAll('[aria-modal="true"]')].pop(); const bs = [...d.querySelectorAll('button')]; bs[bs.length - 1].click(); });
        const g2 = await until(async () => !(await has(page, T(`sale-candidate-row-${ids.bb}`))) && !(await has(page, T(`sale-candidate-row-${ids.cc}`))));
        await click(page, T('sale-candidate-undo'));
        const b2 = await until(async () => (await has(page, T(`sale-candidate-row-${ids.bb}`))) && (await has(page, T(`sale-candidate-row-${ids.cc}`))));
        push(`${v.key} · 두 명 골라 [문의 아님] → 둘 다 빠짐 → 되돌리기`, g2 && b2, { g2, b2 });

        // 검색 — 없는 말
        await page.evaluate(() => document.querySelector('[data-testid="sale-search"] input').focus());
        await page.keyboard.type('zzqqxx', { delay: 10 });
        const empty = await until(() => has(page, T('sale-candidate-empty')));
        const tabN = await page.evaluate(() => Number(document.querySelector('[data-testid="sale-tab-candidates"] b')?.textContent || 0));
        push(`${v.key} · 검색 결과 없음 화면 · 탭 숫자는 그대로`, !!empty && tabN === n.tab, { empty, tabN });
      } catch (e) { push(`${v.key} · 오류`, false, e.message.slice(0, 200)); if (process.env.SC_SHOT) await page.screenshot({ path: `${process.env.SC_SHOT}/err-${v.vp.width}.png` }).catch(() => {}); } finally { await ctx.close().catch(() => {}); }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (made.length) {
      await x("DELETE FROM audit_logs WHERE business_id=6 AND target_type='email_thread' AND target_id IN (:i)", { i: made });
      await x('DELETE FROM email_threads WHERE business_id=6 AND id IN (:i)', { i: made });
    }
    results.push({ name: `cleanup: 시험 메일 ${made.length}개 지움`, fail: 0, details: [] });
  }
  return results;
}
module.exports = { name: 'Q sales 문의 후보 탭 — 3폭 단추·처리·되돌리기·오래된 메일·빈 화면', run };
