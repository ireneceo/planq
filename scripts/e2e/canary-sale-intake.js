// canary-sale-intake — Q sales 상담 유입 모드 (#449·#450, 2026-10-02) · 설계 docs/SALES_INTAKE_DESIGN.md §6.4 P2
//
//   재는 것 (폰 390 · 태블릿 834 · 데스크탑 1440):
//     설정 › 권한 «상담 유입» 카드가 보이고 옛 수동/자동 단추는 없다(2026-12-26 D107 — 모드 폐지)
//     Q sales 상담 — 베타 안내 줄이 **보인다** · 저장값이 auto 여도 상담 응답에 자동 기준 메일이 없다
//     (문의 후보 탭 자체는 canary-sale-candidates)
//     Q mail ?inquiry=1 — 「문의 후보만」 막대가 보이고 행마다 「문의 후보」 표시
//     폰 메일 상세 ⋯ 메뉴의 [상담으로 보내기] 가 보인다(폰의 문 — D7 · 2026-11-27 툴바 → ⋯)
//   ★ 설정은 원래 값으로 되돌린다.
const b = require('./lib/browser');
const jwt = require('/opt/planq/dev-backend/node_modules/jsonwebtoken');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const API = 'http://localhost:3003';
const sql = (s, r) => sequelize.query(s, { replacements: r }).then(([x]) => x);
const tok = (uid) => jwt.sign({ userId: uid, id: uid }, process.env.JWT_SECRET, { expiresIn: '10m' });
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const VPS = [
  { key: '폰 390', vp: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, touch: true },
  { key: '태블릿 834', vp: { width: 834, height: 1112, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, touch: true },
  { key: '데스크탑 1440', vp: { width: 1440, height: 900 }, touch: false },
];

// 그 요소가 화면에 **보이는가**(크기 + 가운데 점이 그 요소)
const visible = (page, sel) => page.evaluate((s) => {
  const els = [...document.querySelectorAll(s)];
  for (const el of els) {
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom <= 0 || r.top >= innerHeight) continue;
    const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (h && (h === el || el.contains(h) || h.contains(el))) return { ok: true, text: el.textContent.trim().slice(0, 80), n: els.length };
  }
  return { ok: false, n: els.length };
}, sel);

// 자료가 온 뒤 그려지는 것 — 보일 때까지 최대 10초 다시 본다(보여야 하는 것에만 쓴다)
const visibleSoon = async (page, sel) => {
  let r = await visible(page, sel);
  for (let i = 0; i < 25 && !r.ok; i += 1) { await sleep(400); r = await visible(page, sel); }
  return r;
};

async function run() {
  const results = [];
  const push = (name, ok, msg, extra = {}) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')], ...extra });
  const [owner] = await sql('SELECT id, active_business_id biz FROM users WHERE email=?', [b.CREDS.email]);
  const biz = owner.biz;
  const [bz] = await sql('SELECT permissions FROM businesses WHERE id=?', [biz]);
  const permBefore = bz.permissions;
  const setMode = (m) => fetch(`${API}/api/businesses/${biz}/sales-intake`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok(owner.id) }, body: JSON.stringify({ mail: m }) });
const autoCount = async () => {
    const r = await (await fetch(`${API}/api/sale/${biz}/inbox?limit=300`, { headers: { Authorization: 'Bearer ' + tok(owner.id) } })).json();
    const mail = r.data.items.filter((i) => i.ref.kind === 'email_thread');
    const { classifyMailThreads } = require('/opt/planq/dev-backend/services/saleInbox');
    const { autoIds } = await classifyMailThreads(biz, { userId: owner.id });
    const auto = new Set(autoIds);
    return { mail: mail.length, leaked: mail.filter((i) => (i.meta.thread_ids || [i.ref.id]).some((x) => auto.has(x))).length, auto_candidates: autoIds.length };
  };
  let browser = null;
  try {
    browser = (await b.launch()).browser;
    for (const v of VPS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      try {
        await page.setViewport(v.vp);
        if (v.touch) await page.setUserAgent(UA);
        await b.login(page);
        // ① 설정 카드 — 설명과 기준은 보이고 모드 단추는 없다
        await setMode('auto');
        await b.goto(page, '/business/settings/permissions');
        await b.dismissBlockers(page);
        const card = await visibleSoon(page, '[data-testid="sales-intake-explain"]');
        const noMode = await page.evaluate(() => !document.querySelector('[data-testid="sales-intake-auto"],[data-testid="sales-intake-manual"]'));
        push(`${v.key} · 설정 «상담 유입» 설명이 보이고 수동/자동 단추는 없다`, card.ok && noMode, JSON.stringify({ card, noMode }));
        // ② Q sales — 베타 안내 + 자동 기준 메일이 상담에 없다(저장값 auto)
        await b.goto(page, '/sale');
        await b.dismissBlockers(page);
        await sleep(2000);
        const beta = await visibleSoon(page, '[data-testid="beta-notice"]');
        push(`${v.key} · Q sales 베타 안내 줄이 보인다`, beta.ok, JSON.stringify(beta));
        // 베타 칩 — 데스크탑은 사이드바·탭 두 곳에 보여야 한다(navMenus 한 곳을 같이 읽는다)
        if (v.key === '데스크탑 1440') {
          const chips = await page.evaluate(() => [...document.querySelectorAll('[data-testid="beta-chip"]')].filter((el) => {
            const r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
            const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === el || el.contains(h));
          }).length);
          push('데스크탑 1440 · 「베타」 칩이 사이드바·탭에 보인다(2곳 이상)', chips >= 2, `보이는 칩 ${chips}`);
        }
        const c2 = await autoCount();
        push(`${v.key} · 저장값이 auto 여도 상담 메일은 전부 사람이 올린 것·늘 상담 주소`, c2.leaked === 0, JSON.stringify(c2));
        // ④ Q mail 문의 후보 필터
        await b.goto(page, '/mail?folder=all&inquiry=1');
        await b.dismissBlockers(page); await sleep(2500);
        const bar = await visibleSoon(page, '[data-testid="mail-inquiry-filter"]');
        const tag = await (c2.auto_candidates > 0 ? visibleSoon : visible)(page, '[data-testid="mail-inquiry-candidate"]');
        push(`${v.key} · Q mail 「문의 후보만」 막대 + 행 표시`, bar.ok && (c2.auto_candidates > 0 ? tag.ok : true), `bar ${bar.ok} · tag ${JSON.stringify(tag)}`);
        // ⑤ 폰 — 메일 상세 툴바 [상담으로 보내기] 가 보인다
        if (v.key === '폰 390') {
          const [th] = await sql("SELECT id FROM email_threads WHERE business_id=? AND client_id IS NULL AND status<>'spam' AND account_id IN (SELECT id FROM email_accounts WHERE business_id=?) ORDER BY id DESC LIMIT 1", [biz, biz]);
          await b.goto(page, `/mail?folder=all&thread=${th.id}`);
          await b.dismissBlockers(page); await sleep(2500);
          // ★ 2026-11-27 설계 변경(523f75fd·8a28eadd) — 폰 밴드2 한 줄 계약으로 [상담으로 보내기] 는 ⋯ 메뉴 안. 눌러서 보이는가를 잰다.
          const pre = await visible(page, '[data-testid="mail-detail-promote-sale"]');
          await page.evaluate(() => { const t = document.querySelector('[data-testid="mail-detail-more"]'); if (t) t.click(); });
          await sleep(600);
          const btn = await visible(page, '[data-testid="mail-detail-promote-sale"]');
          push('폰 390 · 메일 상세 ⋯ 에 [상담으로 보내기] 가 보인다(폰의 문)', !pre.ok && btn.ok, JSON.stringify({ before: pre.ok, after: btn }));
        }
      } catch (e) {
        push(`${v.key} · 오류`, false, e.message.slice(0, 160));
      } finally { await page.close().catch(() => {}); await ctx.close().catch(() => {}); }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await sql('UPDATE businesses SET permissions=? WHERE id=?', [JSON.stringify(permBefore), biz]);
    await sql("DELETE FROM audit_logs WHERE business_id=? AND action='sales_intake.update' AND created_at > NOW() - INTERVAL 1 HOUR", [biz]);
    results.push({ name: 'cleanup: 설정 원복', fail: 0, details: ['permissions 원복'] });
  }
  return results;
}

module.exports = { name: 'Q sales 상담 유입 (#449·#450) — 설정·상담에 안 섞임·메일 표시·폰 문 3폭', run };
