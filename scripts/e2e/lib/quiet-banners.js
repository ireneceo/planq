// scripts/e2e/lib/quiet-banners.js — 화면 맨 위를 미는 안내 띠를 시험 브라우저에서 «닫은 상태» 로 둔다 (2026-12-16)
//   ① 약관·처리방침 개정 공지 띠  ② 폰 «PlanQ 를 앱처럼 사용하기» 설치 카드(InstallPromptBanner — 12-15 8e07d41c4 부터 실제로 뜸, 폰 148px)
//   lib/browser.js dismissBlockers 도 ①을 눌러 닫지만 그걸 부르는 카나리만 면역이었다(12-14 밤 agendatoday·caret·mobile 등 빨강).
//   개정 공지(dev-frontend/src/config/policyNotices.ts)는 시행 7일 전부터 시행일까지 **모든 화면 맨 위**에 띠로 뜬다.
//   새 프로필로 뜨는 카나리 브라우저는 그 띠를 닫은 적이 없어서, 띠 높이(폰 ~100px)만큼 본문이 밀린다.
//   2026-12-14 privacy_1_6 을 넣은 날 밤 전체 검사에서 «위치·높이·키보드 가림» 을 재는 스위트가 한꺼번에 빨개졌다
//   (agendatoday 툴바 236→335 · caret · mobile tasks-week · leavetypes 맨위@390 …) — 앱 결함이 아니라 오는 길이 값을 바꿨다.
//   사용자가 [닫기] 를 누른 것과 같은 값(localStorage planq_announce_dismissed:policy:<id>=1)을 **문서마다 먼저** 심는다.
//   id 는 policyNotices.ts 에서 읽는다 — 새 개정을 넣어도 여기를 고칠 필요가 없다.
//   ② 는 사용자가 [나중에] 를 누른 것과 같은 값(planq.install.dismissed_at = 지금 — 7일 숨김)이다.
//   ③ 폰 «PlanQ 앱으로 볼까요?» 띠(MobileAppOpenBand — 12-28 9d231b604, 폰 72px): 두 번 닫은 것과 같은 값. 12-28 밤 agendatoday 360 이
//   이 높이만큼 밀려 빨갰다(236→308). seed 표시가 있어 canary-mobile-open 은 심은 값만 지우고 자기가 닫은 기록은 남긴다.
//   이 띠 자체를 재는 카나리는 그 페이지에서 키를 지운다(canary-app-nudge — evaluateOnNewDocument 가 이것 뒤에 돈다). 전부 끄려면 E2E_KEEP_POLICY_NOTICE=1.
//   붙는 곳: puppeteer.launch·connect 로 연 브라우저의 browser.newPage() · context.newPage() (run.js·lib/browser.js 가 불러 둔다).
const fs = require('fs');

const SRC = '/opt/planq/dev-frontend/src/config/policyNotices.ts';
const PREFIX = 'planq_announce_dismissed:policy:';

function policyIds() {
  try {
    const src = fs.readFileSync(SRC, 'utf8');
    const ids = [];
    const re = /\{\s*id:\s*'([^']+)'/g;
    let m;
    while ((m = re.exec(src))) ids.push(m[1]);
    return ids;
  } catch { return []; }
}

function warn(e) { console.warn(`  [harness] 안내 띠 닫기 심기 실패: ${e && e.message}`); }

const INSTALL_KEY = 'planq.install.dismissed_at';
const APP_OPEN_KEY = 'pq_mobile_open_dismiss';

async function prime(page, keys) {
  try {
    await page.evaluateOnNewDocument((ks, ik, ok) => {
      try {
        for (const k of ks) localStorage.setItem(k, '1');
        if (!localStorage.getItem(ik)) localStorage.setItem(ik, String(Date.now()));
        if (!localStorage.getItem(ok)) localStorage.setItem(ok, JSON.stringify({ n: 2, at: Date.now(), seed: 1 }));
      } catch { /* about:blank 등 저장소 없는 문서 */ }
    }, keys, INSTALL_KEY, APP_OPEN_KEY);
  } catch (e) { warn(e); }
  return page;
}

function wrapNewPage(obj, keys) {
  if (!obj || typeof obj.newPage !== 'function' || obj.__pqPolicyWrapped) return;
  const orig = obj.newPage.bind(obj);
  obj.newPage = async (...a) => prime(await orig(...a), keys);
  obj.__pqPolicyWrapped = true;
}

function install() {
  if (globalThis.__pqPolicyNoticeInstalled) return;
  globalThis.__pqPolicyNoticeInstalled = true;
  if (process.env.E2E_KEEP_POLICY_NOTICE === '1') return;
  const keys = policyIds().map((id) => PREFIX + id);
  let PN;
  try { PN = require('/opt/planq/dev-backend/node_modules/puppeteer-core/lib/cjs/puppeteer/node/PuppeteerNode.js').PuppeteerNode; }
  catch (e) { warn(e); return; }
  for (const m of ['launch', 'connect']) {
    const orig = PN.prototype[m];
    PN.prototype[m] = async function policyPrimed(...args) {
      const browser = await orig.apply(this, args);
      try {
        wrapNewPage(browser, keys);
        for (const cm of ['createBrowserContext', 'createIncognitoBrowserContext']) {
          if (typeof browser[cm] !== 'function') continue;
          const oc = browser[cm].bind(browser);
          browser[cm] = async (...a) => { const ctx = await oc(...a); wrapNewPage(ctx, keys); return ctx; };
        }
      } catch (e) { warn(e); }
      return browser;
    };
  }
}

install();

module.exports = { install, policyIds, INSTALL_KEY, APP_OPEN_KEY };
