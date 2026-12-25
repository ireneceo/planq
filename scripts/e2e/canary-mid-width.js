// canary-mid-width — 노트북 폭(1024~1440) 전 화면 «글자·입력칸 눌림» 전수 점검 (2026-12-25)
//
//   Irene: «1024~1440폭 전 화면을 훑어 같은 종류를 같이 고칠 것» — 공개 페이지 설정 서비스 이름이 «[..»,
//   Q note 준비 칸을 열면 입력한 질문이 한 글자씩 세로였다. screenbreak 는 390·834·1440 만 재서 못 봤다.
//   원인은 늘 같다: 화면 폭으로 줄바꿈을 정했는데 실제 칸은 사이드바·설정 메뉴·미리 보기·옆 칸 때문에 훨씬 좁다.
//
//   한 화면을 1440 에서 열고 폭만 줄여 가며 잰다(옆 칸이 열린 주소 포함). 높이를 크게 잡아 아래쪽까지 한 번에 본다.
//   MW_ROUTES=/a,/b 로 화면을, MW_PART=1/3 로 나눠서, MW_SHOTS=<폴더> 로 걸린 화면 사진을.
require('./lib/mem-slot');
const { devLogin } = require('./lib/dev-login');
const b = require('./lib/browser');
const { crushedText, crushedControl } = require('./lib/crushed-text');
const { squeezed, squeezedControl } = require('./lib/squeezed');

const WIDTHS = [1440, 1366, 1280, 1152, 1100, 1025, 1024];
const H = 2400;
const SET = (t) => `/business/settings/${t}`;
const ROUTES = {
  owner: [
    SET('public-page'), '/notes/100003057', '/notes',
    '/dashboard', '/inbox', '/tasks', '/tasks?task=18714', '/tasks/workspace', '/talk/4794', '/talk/5756', '/calendar', '/calendar?event=5054',
    '/docs', '/docs?post=19086', '/files', '/mail', '/mail?thread=17238', '/info', '/knowledge',
    '/bills', '/bills?tab=invoices', '/bills?tab=invoices&invoice=31363', '/bills?tab=quotes', '/bills?tab=recurring', '/bills?tab=expenses',
    '/sale', '/sale?tab=clients', '/sale/12298', '/business/clients/12298/timeline',
    '/projects', '/projects/timeline', '/projects/p/1695', '/projects/p/1695?tab=tasks', '/projects/p/1695?tab=process', '/projects/p/1695?tab=notes',
    '/projects/p/1695?tab=docs', '/projects/p/1695?tab=files', '/projects/p/1695?tab=settings', '/projects/p/1695?tab=talk',
    '/stats/overview', '/stats/tasks', '/stats/team', '/stats/profit', '/stats/finance', '/stats/reports', '/stats/entry',
    '/attendance', '/payroll', '/signatures/received', '/signatures/sent', '/business/members', '/business/members/requests', '/business/org',
    ...['', 'work-env', 'attendance', 'payroll', 'signatures', 'storage', 'plan', 'permissions', 'cue', 'billing', 'email', 'mail-accounts', 'notifications', 'activity', 'data-export'].map(SET),
    '/profile', '/profile/integrations', '/me/cards', '/me/feedback', '/me/payslips', '/me/work-settings', '/personal-vault', '/wiki', '/whats-new', '/notifications', '/work-check',
  ],
  admin: ['dashboard', 'ai-usage', 'audit-logs', 'billing-settings', 'businesses', 'cue-questions', 'dev-status', 'email-logs', 'feedback', 'followup', 'inbox', 'inquiries', 'landing-visits',
    'notifications', 'payments', 'platform-settings', 'public-pages', 'push-logs', 'referrals', 'signup-surveys', 'social', 'subscriptions', 'support', 'updates', 'usage-stats', 'users', 'videos'].map((x) => `/admin/${x}`),
};

/** 화면마다 «옆 칸·펼침» 을 연다 — 주소만으로는 안 열리는 것 */
async function prepare(page, route) {
  if (route.startsWith('/notes/')) {
    // 준비 칸 열림 + 질문 카드 펼침
    if (!(await page.$('[data-testid="qnote-prep-side"]'))) {
      await page.keyboard.down('Control'); await page.keyboard.press('\\'); await page.keyboard.up('Control'); await b.sleep(500);
    }
    await page.evaluate(() => [...document.querySelectorAll('button')].filter((x) => /^(답변 보기|답 보기)/.test(x.innerText.trim())).forEach((x) => x.click()));
    await b.sleep(400);
  }
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => { if (process.env.MW_LIVE) console.log(`${ok ? '✅' : '❌'} ${name}\n       ${msg}`); results.push({ name, fail: ok ? 0 : 1, details: [msg] }); };
  const only = (process.env.MW_ROUTES || '').split(',').filter(Boolean);
  // MW_PART=1/3 — 나눠 돌리기(화면을 번갈아 나눈다)
  const [pi, pn] = (process.env.MW_PART || '1/1').split('/').map(Number);
  const { browser } = await b.launch();
  try {
    for (const as of ['owner', 'admin']) {
      const routes = ROUTES[as].filter((r, i) => (only.length ? only.includes(r) : i % pn === pi - 1));
      if (!routes.length) continue;
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      await page.setViewport({ width: 1440, height: H });
      // 화면을 옮길 때마다 앱 안 탭을 비운다 — 쌓이면 숨은 화면까지 메모리를 먹는다(1950MB)
      await page.evaluateOnNewDocument(() => { for (const st of [sessionStorage, localStorage]) { try { for (const k of Object.keys(st)) if (/^planq_tabs_v1(?!_scoped)/.test(k)) st.removeItem(k); } catch { /* */ } } });
      if (!(await devLogin(page, as, routes[0]))) { push(`${as} · 로그인`, false, `미측정 — ${page.url()}`); continue; }
      const c1 = await crushedControl(page); const c2 = await squeezedControl(page);
      push(`${as} · 대조군: 심은 세로 쌓임·눌린 이름·눌린 입력칸을 잡는다`, c1 && c2, `세로 ${c1} · 이름·입력 ${c2}`);
      for (const route of routes) {
        await page.setViewport({ width: 1440, height: H });
        await page.goto(b.BASE + route, { waitUntil: 'domcontentloaded' }).catch(() => null);
        await page.waitForNetworkIdle({ idleTime: 600, timeout: 9000 }).catch(() => null);
        await b.sleep(500);
        await b.dismissBlockers(page).catch(() => null);
        await prepare(page, route);
        const n = await page.evaluate(() => document.body.innerText.length);
        if (/\/login/.test(page.url()) || n < 80) { push(`${as} · ${route}`, false, `미측정 — ${page.url()} 글자 ${n}`); continue; }
        const bad = [];
        for (const w of WIDTHS) {
          await page.setViewport({ width: w, height: H });
          await b.sleep(450);
          const c = (await crushedText(page)).map((x) => `세로 «${x.text}» ${x.lines}줄 ${x.width}px @ ${x.where}`);
          const s = (await squeezed(page)).map((x) => `${x.kind === 'input' ? '입력칸' : '이름'} «${x.text}» ${x.width}px @ ${x.where}`);
          if (c.length + s.length) {
            bad.push(`${w}: ${[...c, ...s].join(' / ')}`);
            if (process.env.MW_SHOTS) await page.screenshot({ path: `${process.env.MW_SHOTS}/${as}${route.replace(/[^\w-]+/g, '_')}-${w}.png` }).catch(() => null);
          }
        }
        push(`${as} · ${route}`, !bad.length, bad.length ? bad.join('\n       ') : `${WIDTHS.length}폭 눌림 0`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
  return results;
}
module.exports = { name: '노트북 폭 1024~1440 글자·입력칸 눌림 (전 화면)', run };
if (require.main === module) {
  run().then((r) => {
    for (const x of r) console.log(`${x.fail ? '❌' : '✅'} ${x.name}\n       ${x.details.join('\n       ')}`);
    const f = r.filter((x) => x.fail).length;
    console.log(`\n[midwidth] ${r.length - f}/${r.length} 통과`);
    process.exit(f ? 1 : 0);
  });
}
