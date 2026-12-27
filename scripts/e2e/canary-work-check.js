// canary-work-check — 무료 «내 업무 점검» 화면 3폭 (2026-12-11 · docs/diagnosis/WORK_CHECK_DESIGN.md §11)
//
// 재는 것 (폰 390 · 태블릿 768 · 데스크탑 1440):
//   ① /work-check (owner ws 6, 결과 상태) — 숫자 카드·오래된 미답 목록·유료 띠가 그려지고 보인다(elementFromPoint),
//      가로 넘침 0, 주요 버튼(다시 계산·이미 답했어요·진단 상담)이 화면 안
//   ② 연결 전 화면 — 시험 계정은 공용 메일함이 있어 늘 «결과» 라, GET 응답의 state 만 connect 로 바꿔 그린다(화면 모양만 재는 픽스처).
//      타일 6개 · 네이버 타일을 누르면 메일 추가 폼이 «네이버» 로 열린다(우측 패널 aria-modal) · 아웃룩 타일은 폼 대신 알림 신청 줄
//   ③ /service/check (로그인 없음) — 제목이 보이고 시작 버튼 주소 = /register?redirect=/work-check · 가로 넘침 0
//   ④ (데스크탑) «이미 답했어요» 를 누르면 «오래된 미답» 수가 1 준다 → 그 메일을 원래 칸으로 되돌린다(대조군 = 되돌린 뒤 원래 수)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const WIDTHS = [
  { name: 'phone', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];

async function enter(page, as, next) {
  await page.goto(`${BASE}/dev-login#code=${devCode(as, next)}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
  for (let i = 0; i < 30; i++) {
    const ok = await page.$('[data-testid="workcheck-cards"], [data-testid="workcheck-connect"], [data-testid="workcheck-reading"]').catch(() => null);
    if (ok) break;
    await b.sleep(500);
  }
  await b.sleep(800);
  await b.dismissBlockers(page).catch(() => null);
}

// 요소가 실제로 보이는가 — 가운데 점을 눌렀을 때 그 요소(또는 자손)가 맞는가
const visibleProbe = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return { found: false };
  el.scrollIntoView({ block: 'center' });
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
  return { found: true, visible: !!hit && (hit === el || el.contains(hit)), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height), vw: window.innerWidth };
};
const overflowProbe = () => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth });

async function run() {
  const results = [];
  let browser;
  try {
    await require('/opt/planq/dev-backend/scripts/lib/work-check-fixture').ensureOlder(require('/opt/planq/dev-backend/models'));
    ({ browser } = await b.launch());

    // ① 결과 화면
    for (const vp of WIDTHS) {
      const page = await browser.newPage();
      await page.setViewport(vp);
      await enter(page, 'owner', '/work-check');
      const fails = [];
      const details = [];
      const ov = await page.evaluate(overflowProbe);
      if (ov.sw > ov.vw + 1) fails.push(`가로 넘침 ${ov.sw} > ${ov.vw}`);
      for (const sel of ['[data-testid="workcheck-cards"]', '[data-testid="workcheck-card-reply-needed"]', '[data-testid="workcheck-unclear"]', '[data-testid="workcheck-older"]', '[data-testid="workcheck-paid"]', '[data-testid="workcheck-run"]', '[data-testid="workcheck-already-replied"]']) {
        const p = await page.evaluate(visibleProbe, sel);
        details.push(`${sel.replace(/\[data-testid="|"\]/g, '')} ${p.found ? (p.visible ? '보임' : '가려짐') : '없음'}${p.found ? ` ${p.left}~${p.right}/${p.vw}` : ''}`);
        if (!p.found || !p.visible) fails.push(`${sel} ${p.found ? '가려짐' : '없음'}`);
        else if (p.left < 0 || p.right > p.vw + 1) fails.push(`${sel} 화면 밖 ${p.left}~${p.right}`);
      }
      await page.screenshot({ path: `${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp/workcheck-${vp.name}.png`, fullPage: false }).catch(() => null);
      results.push({ name: `결과 ${vp.name}`, fail: fails.length ? 1 : 0, details: [...details, ...fails] });

      // ④ 이미 답했어요 — 데스크탑 한 번
      if (vp.name === 'desktop') {
        const before = await page.evaluate(() => (document.querySelector('[data-testid="workcheck-older"] h3') || {}).textContent || '');
        const firstId = await page.evaluate(() => {
          const rows = [...document.querySelectorAll('[data-testid="workcheck-older-row"]')];
          return rows.length ? rows.length : 0;
        });
        const n0 = Number((before.match(/(\d+)\s*건/) || [])[1]);
        // 누르기 전 그 줄의 메일 id 를 응답에서 얻어 둔다
        const data = await page.evaluate(async () => {
          const r = await fetch('/api/work-check/6', { headers: { Authorization: 'Bearer ' + (window.__pqToken || '') } }).catch(() => null);
          return r && r.ok ? r.json() : null;
        });
        let tid = data && data.data && data.data.live && data.data.live.older_unanswered.items[0] && data.data.live.older_unanswered.items[0].id;
        if (!tid) {
          const [[row]] = await sequelize.query("SELECT id FROM email_threads WHERE business_id=6 AND subject=? ORDER BY id LIMIT 1", { replacements: [await page.evaluate(() => (document.querySelector('[data-testid="workcheck-older-row"] button span') || {}).textContent || '')] });
          tid = row && row.id;
        }
        const [[orig]] = tid ? await sequelize.query('SELECT reply_needed, reply_needed_reason, reply_needed_at FROM email_threads WHERE id=?', { replacements: [tid] }) : [[null]];
        if (firstId && tid) {
          await page.click('[data-testid="workcheck-already-replied"]');
          let after = before;
          for (let i = 0; i < 20 && after === before; i++) { await b.sleep(400); after = await page.evaluate(() => (document.querySelector('[data-testid="workcheck-older"] h3') || {}).textContent || ''); }
          const n1 = Number((after.match(/(\d+)\s*건/) || [])[1]);
          const [[now]] = await sequelize.query('SELECT reply_needed_reason FROM email_threads WHERE id=?', { replacements: [tid] });
          const ok = n1 === n0 - 1 && now.reply_needed_reason === 'dismissed';
          await sequelize.query('UPDATE email_threads SET reply_needed=?, reply_needed_reason=?, reply_needed_at=? WHERE id=?', { replacements: [orig.reply_needed, orig.reply_needed_reason, orig.reply_needed_at, tid] });
          await page.reload({ waitUntil: 'domcontentloaded' });
          await b.sleep(3000);
          const back = await page.evaluate(() => (document.querySelector('[data-testid="workcheck-older"] h3') || {}).textContent || '');
          const n2 = Number((back.match(/(\d+)\s*건/) || [])[1]);
          results.push({ name: '이미 답했어요', fail: ok && n2 === n0 ? 0 : 1, details: [`${n0} → 누른 뒤 ${n1} (메일 #${tid} reason=${now.reply_needed_reason}) → 되돌린 뒤 ${n2}`] });
        } else {
          results.push({ name: '이미 답했어요', fail: 1, details: ['오래된 미답 줄이 없어 못 잼'] });
        }
      }
      await page.close();
    }

    // ② 연결 전 화면 (응답 state 만 connect 로)
    for (const vp of WIDTHS) {
      const page = await browser.newPage();
      await page.setViewport(vp);
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        if (req.method() === 'GET' && /\/api\/work-check\/6(\?|$)/.test(req.url())) {
          req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: {
            state: 'connect', sync: { accounts: 0, inbox_done: 0, sent_done: 0, errors: 0 }, latest: null, live: null, metrics: {},
            min_sample: 5, prescriptions: [], automations: [], interests: [], history: [], can_run: true } }) });
        } else req.continue();
      });
      await enter(page, 'owner', '/work-check');
      const fails = [];
      const tiles = await page.$$eval('[data-testid^="workcheck-tile-"]', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), h: Math.round(r.height) }; }));
      const vw = vp.width;
      if (tiles.length !== 6) fails.push(`타일 ${tiles.length}개`);
      if (tiles.some((x) => x.l < 0 || x.r > vw + 1)) fails.push('타일 화면 밖');
      const ov = await page.evaluate(overflowProbe);
      if (ov.sw > ov.vw + 1) fails.push(`가로 넘침 ${ov.sw} > ${ov.vw}`);
      await page.click('[data-testid="workcheck-tile-naver"]');
      let form = null;
      for (let i = 0; i < 20 && !form; i++) {
        await b.sleep(300);
        form = await page.evaluate(() => {
          const d = document.querySelector('[aria-modal="true"]');
          if (!d) return null;
          const r = d.getBoundingClientRect();
          const sel = d.querySelector('select');
          const txt = d.innerText || '';
          return { w: Math.round(r.width), l: Math.round(r.left), naver: /naver|네이버/i.test(sel ? sel.options[sel.selectedIndex].text : txt), hasEmail: !!d.querySelector('input[type="email"], input[name="email"]') };
        });
      }
      if (!form) fails.push('네이버 타일 → 폼이 안 열림');
      else if (!form.naver) fails.push('폼이 네이버로 안 열림');
      await page.keyboard.press('Escape'); await b.sleep(500);
      await page.click('[data-testid="workcheck-tile-outlook"]'); await b.sleep(400);
      const outlook = await page.evaluate(() => !!document.querySelector('[data-testid="workcheck-outlook-notify"], [data-testid="workcheck-outlook"]'));
      const outlookModal = await page.evaluate(() => !!document.querySelector('[aria-modal="true"]'));
      if (!outlook) fails.push('아웃룩 알림 신청 줄 없음');
      if (outlookModal) fails.push('아웃룩인데 폼이 열림');
      results.push({ name: `연결 전 ${vp.name}`, fail: fails.length ? 1 : 0, details: [`타일 ${tiles.length} · 폼 ${form ? `${form.l}+${form.w} 네이버=${form.naver}` : '없음'} · 아웃룩 줄 ${outlook}`, ...fails] });
      await page.close();
    }

    // ③ 공개 소개
    for (const vp of WIDTHS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(vp);
      await page.goto(`${BASE}/service/check`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => null);
      await b.sleep(1500);
      const fails = [];
      const r = await page.evaluate(() => {
        const h1 = document.querySelector('[data-testid="workcheck-landing"] h1');
        const a = document.querySelector('[data-testid="workcheck-landing-start"]');
        const ar = a && a.getBoundingClientRect();
        return { h1: h1 ? h1.textContent : null, href: a ? a.getAttribute('href') : null, inView: ar ? ar.left >= 0 && ar.right <= window.innerWidth + 1 : false, sw: document.documentElement.scrollWidth, vw: window.innerWidth };
      });
      if (!r.h1) fails.push('제목 없음');
      if (r.href !== '/register?redirect=%2Fwork-check') fails.push(`시작 주소 ${r.href}`);
      if (!r.inView) fails.push('시작 버튼 화면 밖');
      if (r.sw > r.vw + 1) fails.push(`가로 넘침 ${r.sw} > ${r.vw}`);
      results.push({ name: `소개 ${vp.name}`, fail: fails.length ? 1 : 0, details: [`«${(r.h1 || '').slice(0, 30)}» · ${r.href}`, ...fails] });
      await ctx.close();
    }
  } catch (e) {
    results.push({ name: '실행', fail: 1, details: [String(e && e.stack || e).slice(0, 400)] });
  } finally {
    if (browser) await browser.close().catch(() => null);
    // DB 풀은 닫지 않는다 — run.js 가 한 번만 닫는다(카나리가 닫으면 뒤 스위트·정리가 죽는다)
  }
  return results;
}

module.exports = { run, name: 'canary-work-check' };

if (require.main === module) {
  run().then((rs) => {
    let f = 0;
    for (const r of rs) { f += r.fail; console.log(`${r.fail ? 'FAIL' : 'PASS'} ${r.name}`); for (const d of r.details) console.log('   ' + d); }
    sequelize.close().catch(() => null).then(() => process.exit(f ? 1 : 0));
  });
}
