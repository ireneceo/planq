// canary-long-text — 긴 이름·이메일·회사명·주소가 고객 카드 밖으로 나가 잘리지 않는가 (2026-12-25)
//
//   Irene: «긴 이메일뿐 아니라 긴 이름·회사명·주소가 다른 고객 카드에서도 잘리는지 같이 고칠 것.»
//   관리자 «신규 고객» 폰에서 이메일 줄이 카드보다 43px 넓었다 — 글자 칸이 내용만큼 커져 말줄임도 안 걸렸다.
//
//   시험 자료를 만들지 않는다: 서버 응답을 브라우저에서 읽는 순간 이름·이메일 칸만 띄어쓰기 없는 긴 글자로 바꾼다(저장 0).
//   판정은 «요소» 가 아니라 «글자» 상자(Range) — ① 가장 가까운 카드(테두리·바탕) 밖 ② 화면 밖 ③ 말줄임 없이 잘림.
//   옆으로 미는 표 안은 표 폭으로 본다. LT_ONLY=followup,sale 로 골라, LT_SHOTS=<폴더> 로 사진을.
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const { crushedText } = require('./lib/crushed-text');

const WIDTHS = [[360, 800], [390, 844], [820, 1180], [1280, 900]];
const click = (sel) => async (page) => { await page.waitForSelector(sel, { timeout: 12000 }).catch(() => null); await page.evaluate((s) => document.querySelector(s)?.click(), sel); await b.sleep(1800); };
/** 새 프로젝트 창에서 기존 고객 한 명을 골라 고객 줄을 만든다 — 긴 이름이 이메일 칸을 0 으로 눌렀다(2026-12-25) */
const pickProjectClient = async (page) => {
  await page.waitForSelector('button[aria-label="새 프로젝트"]', { timeout: 12000 });
  await page.evaluate(() => document.querySelector('button[aria-label="새 프로젝트"]').click());
  const pick = await page.waitForSelector('[data-testid="newproject-client-pick"] [class*="-control"]', { timeout: 12000 });
  await pick.evaluate((e) => e.scrollIntoView({ block: 'center' })); await b.sleep(400);
  await pick.click(); await page.waitForSelector('[role=option]', { timeout: 5000 });
  await page.evaluate(() => ([...document.querySelectorAll('[role=option]')].find((o) => /@/.test(o.innerText)) || document.querySelector('[role=option]')).click());
  await page.waitForSelector('[data-testid="newproject-client-row"]', { timeout: 5000 });
  // 대조군 LT_CONTROL=1 — 고치기 전 모양(이름 폭 제한 없음)이면 빨강이어야 한다
  if (process.env.LT_CONTROL) await page.evaluate(() => { document.querySelector('[data-testid="newproject-client-row"]').children[1].style.maxWidth = 'none'; });
  await b.sleep(400);
};
/** need = 재기 전에 보여야 하는 것(없으면 미측정) */
const SCENES = [
  { id: 'followup', as: 'admin', url: '/admin/followup', need: '[data-testid^="admin-followup-row-"]' },
  { id: 'followup-open', as: 'admin', url: '/admin/followup', open: click('[data-testid^="admin-followup-message-"]'), need: '[data-pq-drawer-panel],[role="dialog"]' },
  { id: 'inquiries', as: 'admin', url: '/admin/inquiries' },
  { id: 'inquiry-open', as: 'admin', url: '/admin/inquiries?inquiry=131', need: '[data-pq-drawer-panel],[role="dialog"]' },
  { id: 'businesses', as: 'admin', url: '/admin/businesses' },
  { id: 'business-open', as: 'admin', url: '/admin/businesses?workspace=6', need: '[data-pq-drawer-panel],[role="dialog"]' },
  { id: 'support', as: 'admin', url: '/admin/support' },
  { id: 'subscriptions', as: 'admin', url: '/admin/subscriptions' },
  { id: 'payments', as: 'admin', url: '/admin/payments' },
  { id: 'users', as: 'admin', url: '/admin/users' },
  { id: 'feedback', as: 'admin', url: '/admin/feedback' },
  { id: 'inbox', as: 'admin', url: '/admin/inbox' },
  { id: 'sale-inbox', as: 'owner', url: '/sale' },
  { id: 'sale', as: 'owner', url: '/sale?tab=clients', need: '[data-testid^="sale-row-"]' },
  { id: 'sale-panel', as: 'owner', url: '/sale?tab=clients', open: click('[data-testid^="sale-row-"]'), need: '[data-pq-drawer-panel],[role="dialog"]' },
  { id: 'sale-detail', as: 'owner', url: '/sale/2486' },
  { id: 'bills', as: 'owner', url: '/bills?tab=invoices' },
  { id: 'payments-tab', as: 'owner', url: '/bills?tab=payments' },
  { id: 'invoice-open', as: 'owner', url: '/bills?tab=invoices&invoice=31363' },
  { id: 'invoice-new', as: 'owner', url: '/bills?tab=invoices', open: click('[data-testid="bill-new-invoice"]'), need: '[aria-modal="true"]' },
  { id: 'chat-card', as: 'owner', url: '/talk/3247', need: '[data-testid="chat-profile-card-client"]' },
  { id: 'chat-settings', as: 'owner', url: '/talk/3247', open: click('[data-testid="chat-open-settings"]'), need: '[aria-modal="true"]' },
  { id: 'cards', as: 'owner', url: '/me/cards' },
  { id: 'project-new-client', as: 'owner', url: '/projects', open: pickProjectClient, need: '[data-testid="newproject-client-row"]', scope: '[data-testid="newproject-client-row"]' },   // 창 안 멤버 줄·뒤 목록은 재지 않는다
];

/** 브라우저 안: 응답 JSON 의 이름·이메일 칸을 긴 글자로 (화면만 · 저장 없음) */
function inject() {
  const L = 'ZQ' + 'Longnamewithoutspaces'.repeat(3);
  const NAME = /^(name|display_name|company_name|from_name|business_name|user_name|legal_name|biz_name|name_en|contact_name|client_name|from_company|company|biz_address|address|owner_name)$/;
  const EMAIL = /^(email|from_email|owner_email|user_email|contact_email|biz_email|to_email|payer_name)$/;
  const FILL = /^(company_name|from_company|biz_address|address|company)$/; // 비어 있어도 채운다
  const walk = (o) => {
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (EMAIL.test(k) && typeof v === 'string' && v) o[k] = `${L.toLowerCase().replace('zq', 'ZQ')}@test.planq.kr`;
      else if (NAME.test(k) && ((typeof v === 'string' && v) || (v === null && FILL.test(k)))) o[k] = L;
      else walk(v);
    }
  };
  const orig = Response.prototype.json;
  Response.prototype.json = async function json() {
    const j = await orig.call(this);
    if (/\/api\//.test(this.url) && !/\/api\/(auth|plan)\//.test(this.url)) { try { walk(j); } catch { /* */ } }
    return j;
  };
}

/** 브라우저 안: ZQ 글자 가운데 카드·화면 밖이거나 말줄임 없이 잘린 것 */
/** root = 그 안만 잰다(장면의 scope) — 비우면 화면 전체 */
function measure(root) {
  const vw = document.documentElement.clientWidth;
  const out = []; let seen = 0; let dots = 0;
  const w = document.createTreeWalker((root && document.querySelector(root)) || document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const n = w.currentNode;
    if (!/ZQ/i.test(n.nodeValue)) continue;
    const el = n.parentElement;
    if (!el || !el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((x) => x.width > 1 && x.height > 1);
    if (!rects.length) continue;
    let right = Math.max(...rects.map((x) => x.right)); const left = Math.min(...rects.map((x) => x.left));
    let bad = null; let card = null; let ok = false; let inScroll = false;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a); const ar = a.getBoundingClientRect();
      if (s.display === 'inline') continue;
      if (ar.width < 2 || ar.height < 2) { ok = true; break; }
      if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && right > ar.right + 1) { dots++; right = ar.right; continue; } // 말줄임이 걸려도 그 칸이 카드 밖이면 잡는다
      if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1 && a.scrollHeight <= a.clientHeight + 1) { inScroll = true; break; }
      const isCard = !card && (s.display === 'table-cell' || parseFloat(s.borderRightWidth) > 0 || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && ar.width > 60));
      if (isCard) { card = a; if (right > ar.right + 1) { bad = `카드 밖 ${Math.round(right - ar.right)}px`; break; }
        if (ar.left < -1 && ar.right > 0 && !a.closest('[data-pq-hscroll],table')) { bad = `카드 왼쪽이 화면 밖 ${Math.round(-ar.left)}px`; break; } }
      if (/hidden|clip/.test(s.overflowX) && right > ar.right + 1) { bad = `잘림 ${Math.round(right - ar.right)}px`; break; }
    }
    if (ok) { seen++; continue; }
    if (!bad && !inScroll && left < vw && right > vw + 1) bad = `화면 밖 ${Math.round(right - vw)}px`;
    // 옆 칸과 겹침 — 글자가 자기 칸보다 넓다
    if (!bad) {
      const p = el.getBoundingClientRect();
      if (getComputedStyle(el).display !== 'inline' && getComputedStyle(el).textOverflow !== 'ellipsis' && right > p.right + 1) bad = `자기 칸 밖 ${Math.round(right - p.right)}px`;
    }
    seen++;
    if (bad) out.push(`${bad} «${el.closest('[data-testid]')?.dataset.testid || ''}» ${el.tagName}.${String(el.className).split(' ').pop()} ${n.nodeValue.slice(0, 14)} (${(el.parentElement?.innerText || '').replace(/\s+/g, ' ').slice(0, 24)})`);
  }
  return { seen, dots, bad: [...new Set(out)], page: Math.max(0, document.documentElement.scrollWidth - vw) };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => { if (process.env.LT_LIVE) console.log(`${ok ? '✅' : '❌'} ${name} — ${msg}`); results.push({ name, fail: ok ? 0 : 1, details: [msg] }); };
  const only = (process.env.LT_ONLY || '').split(',').filter(Boolean);
  const { browser } = await b.launch();
  try {
    for (const as of ['admin', 'owner']) {
      const scenes = SCENES.filter((s) => s.as === as && (!only.length || only.includes(s.id)));
      if (!scenes.length) continue;
      const ctx = await browser.createBrowserContext();
      let page = await ctx.newPage(); // 폭마다 새 창 — 폰/데스크탑을 한 창에서 오가면 창이 갈려 시험이 죽는다
      page.setDefaultTimeout(30000);
      await page.setViewport({ width: 1280, height: 900 });
      if (!(await devLogin(page, as, scenes[0].url))) { push(`${as} · 로그인`, false, `미측정 — ${page.url()}`); continue; }
      // 대조군 — 고치기 전 모양(세로 배치 + flex-start + 줄바꿈 금지)을 심으면 잡는가
      const ctl = await page.evaluate((src) => {
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;left:0;top:0;width:200px;border:1px solid red;display:flex;flex-direction:column;align-items:flex-start;z-index:99999';
        d.innerHTML = '<button style="background:none;border:0;padding:0;min-width:0;flex:1;display:flex;flex-direction:column"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">ZQcontrol' + 'x'.repeat(80) + '</div></button>';
        document.body.appendChild(d);
        const r = new Function(`return (${src})()`)(); d.remove();
        return r.bad.some((x) => /ZQcontrol/.test(x));
      }, measure.toString());
      push(`${as} · 대조군: 고치기 전 모양을 잡는다`, ctl, String(ctl));
      for (const s of scenes) {
        const bad = []; const seen = [];
        for (const [w, h] of WIDTHS) {
          await page.close().catch(() => null);
          page = await ctx.newPage();
          page.setDefaultTimeout(30000);
          await page.evaluateOnNewDocument(inject);
          await page.setViewport({ width: w, height: h, isMobile: w < 1000, hasTouch: w < 1000 });
          await page.goto(b.BASE + s.url, { waitUntil: 'domcontentloaded' }).catch(() => null);
          await page.waitForNetworkIdle({ idleTime: 600, timeout: 4000 }).catch(() => null);
          await b.sleep(700);
          await b.dismissBlockers(page).catch(() => null);
          // 서버가 느리면 자료가 늦게 온다 — 긴 글자가 보일 때까지(최대 12초)
          await page.waitForFunction(() => /ZQ/i.test(document.body.innerText), { timeout: 12000 }).catch(() => null);
          await b.sleep(400);
          if (s.need && !s.open) await page.waitForSelector(s.need, { timeout: 8000 }).catch(() => null);
          if (s.open) await s.open(page).catch(() => null);
          if (s.need && !(await page.$(s.need).catch(() => null))) { bad.push(`${w}: 미측정 — ${s.need} 없음`); continue; }
          const m = await page.evaluate(measure, s.scope || '').catch((e) => ({ seen: 0, dots: 0, page: 0, bad: [e.message.slice(0, 80)] }));
          seen.push(`${w}:${m.seen}(말줄임 ${m.dots})`);
          if (!m.seen) bad.push(`${w}: 미측정 — 긴 글자 0`);
          if (m.page > 1) bad.push(`${w}: 화면 가로 밀림 ${m.page}px`);
          const cr = await crushedText(page).catch(() => []);
          if (cr.length) bad.push(`${w}: 세로로 쌓인 글자 ${cr.length} «${cr[0].text}» ${cr[0].width}px @ ${cr[0].where}`);
          if (m.bad.length) bad.push(`${w}: ${m.bad.length}곳 ${m.bad.slice(0, 6).join(' / ')}`);
          if (process.env.LT_SHOTS) await page.screenshot({ path: `${process.env.LT_SHOTS}/${s.id}-${w}.png` }).catch(() => null);
        }
        push(`${as} · ${s.id}`, !bad.length, (bad.length ? `${bad.join('\n       ')}\n       ` : '') + `잰 글자 ${seen.join(' ')}`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '긴 이름·이메일·회사명·주소가 고객 카드 밖으로 안 나감', run };
if (require.main === module) {
  run().then((r) => {
    if (!process.env.LT_LIVE) for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}\n       ${x.details.join('\n       ')}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[longtext] ${r.length - f}/${r.length} 통과`);
    process.exit(f ? 1 : 0);
  });
}
