// canary-guest-project-view — 프로젝트 «보기 전용» 외부 링크(scope='project_view', 2026-12-05) 화면 검사
//   Irene «프로젝트 링크 생성이 왜 고객사 이름으로만 만들 수 있어? 보기만 되는 거 원래 되지 않아?» → «권고대로» · Fable 설계 §6 화면 항목.
//
// 재는 것 (폰 390 · 태블릿 820 · 데스크탑 1440)
//   ① 앱 — 고객 2명 프로젝트(ws 6, 기본 47) 링크 단추 → 고르기 창 맨 아래 «고객 지정 없음 — 보기 전용» 줄이 **보인다**(elementFromPoint)
//      → 누르면 링크 창: 주소 있음 · 종류 칩 «보기 전용» · «문의 보내기 허용» 칸 없음 · «메일로 보내기» 없음
//   ② 게스트 화면(보기 전용 토큰) — 개요·업무·히스토리·문서·파일 탭 보임 · 대화 탭·문의 버튼·고객 등록·대화 본문 **DOM 에 없음** ·
//      `?tab=chat` 주소로 열어도 개요
//   ③ 양성 대조군 — 같은 프로젝트의 고객 A 링크로 열면 대화 탭·문의 버튼이 **있다**(판정이 «늘 없음» 이 아니다)
// 사용: node scripts/e2e/run.js --suite guestprojectview
//   보기 전용 링크는 이미 있으면 그것을 쓰고(멱등), 이 카나리가 새로 만든 링크만 끝에 회수한다.
const crypto = require('crypto');
const { launch, sleep, BASE, dismissBlockers } = require('./lib/browser');

const API = process.env.E2E_API || 'http://localhost:3003';
const PID = Number(process.env.GPV_PROJECT || 47);
const VPS = [{ w: 390, h: 800, m: true, label: 'phone' }, { w: 820, h: 1000, m: false, label: 'tablet' }, { w: 1440, h: 900, m: false, label: 'desktop' }];

require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
function devCode(as, ws = 6) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: { ws }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function apiAs(tok, m, p, b) {
  const r = await fetch(API + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return [r.status, await r.json().catch(() => null)];
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const made = [];
  let owner = null;
  let browser = null;
  try {
    const [ls, lj] = await apiAs(null, 'POST', '/api/auth/dev-login', { code: devCode('owner') });
    owner = lj?.data?.access_token || lj?.data?.token;
    if (ls !== 200 || !owner) { results.push({ name: '픽스처', unmeasured: true, details: [`⚪ dev-login ${ls}`] }); return results; }
    // 보기 전용 링크 + 고객 A 링크(대조)
    const [vs, vj] = await apiAs(owner, 'POST', `/api/projects/${PID}/guest-links`, { view_only: true });
    if (vs === 201) made.push(vj.data.id);
    const vTok = String(vj?.data?.url || '').split('/g/')[1];
    const [, pj] = await apiAs(owner, 'GET', `/api/projects/${PID}`);
    const cids = [...new Set(((pj?.data?.projectClients || pj?.data?.project_clients || [])).map((c) => c.client_id).filter(Boolean))];
    const [as, aj] = await apiAs(owner, 'POST', `/api/projects/${PID}/guest-links`, { client_id: cids[0] });
    if (as === 201) made.push(aj.data.id);
    const aTok = String(aj?.data?.url || '').split('/g/')[1];
    push('픽스처: 보기 전용·고객 A 링크 주소', !!vTok && !!aTok && cids.length >= 2, `view ${vs} · A ${as} · 고객 ${cids.length}`);
    if (!vTok || !aTok) return results;

    ({ browser } = await launch());
    for (const vp of VPS) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: vp.w, height: vp.h, isMobile: vp.m, hasTouch: vp.m, deviceScaleFactor: 1 });
      page.setDefaultTimeout(30000);
      try {
        // ── ② 게스트 화면 — 보기 전용
        const probe = async (tok, q = '') => {
          await page.goto(`${BASE}/g/${tok}${q}`, { waitUntil: 'networkidle2' });
          await page.waitForSelector('[data-testid="guest-tab-overview"]', { timeout: 20000 }).catch(() => null);
          await sleep(500);
          return page.evaluate(() => {
            const has = (id) => !!document.querySelector(`[data-testid="${id}"]`);
            const seen = (id) => {
              const el = document.querySelector(`[data-testid="${id}"]`);
              if (!el) return false;
              el.scrollIntoView({ block: 'center', inline: 'center' });
              const r = el.getBoundingClientRect();
              if (r.width < 1 || r.height < 1) return false;
              const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              return !!hit && (el === hit || el.contains(hit));
            };
            return {
              tabs: ['overview', 'tasks', 'history', 'docs', 'files'].map((k) => seen(`guest-tab-${k}`)),
              chatTab: has('guest-tab-chat'), ask: has('guest-ov-ask'), register: has('guest-register'), chatBody: has('guest-tab-body-chat'),
              overviewBody: has('guest-tab-body-overview'),
              hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            };
          });
        };
        const v = await probe(vTok);
        push(`② ${vp.label} 보기 전용 — 탭 5개 보임`, v.tabs.every(Boolean), JSON.stringify(v.tabs));
        push(`② ${vp.label} 보기 전용 — 대화 탭·문의·고객 등록·대화 본문 DOM 없음`, !v.chatTab && !v.ask && !v.register && !v.chatBody, JSON.stringify(v));
        push(`② ${vp.label} 가로 넘침 0`, v.hscroll <= 1, `${v.hscroll}px`);
        const vc = await probe(vTok, '?tab=chat');
        push(`② ${vp.label} ?tab=chat 으로 열어도 개요`, vc.overviewBody && !vc.chatBody, JSON.stringify({ ov: vc.overviewBody, chat: vc.chatBody }));
        // ── ③ 양성 대조 — 고객 A 링크
        const a = await probe(aTok);
        push(`③ ${vp.label} 대조: 고객 A 링크엔 대화 탭·문의 버튼 있음`, a.chatTab && a.ask, JSON.stringify({ chat: a.chatTab, ask: a.ask }));

        // ── ① 앱 — 발급 창
        await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
        const st = await page.evaluate(async (code) => (await fetch('/api/auth/dev-login', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })).status, devCode('owner'));
        await page.evaluate(() => { try { localStorage.setItem('pq_desktop_links', 'browser'); } catch { /* */ } });
        await page.goto(`${BASE}/projects/p/${PID}`, { waitUntil: 'networkidle2' });
        await sleep(1500);
        await dismissBlockers(page).catch(() => null);
        const btn = await page.$('[data-testid="project-share-link"]');
        if (st !== 200 || !btn) {
          results.push({ name: `① ${vp.label} 앱 발급 창`, unmeasured: true, details: [`⚪ 로그인 ${st} · 링크 단추 ${btn ? '있음' : '없음(이 폭엔 머리줄에 없음)'}`] });
        } else {
          await btn.click();
          await page.waitForSelector('[data-testid="project-share-pick-viewonly"]', { timeout: 8000 }).catch(() => null);
          const pick = await page.evaluate(() => {
            const el = document.querySelector('[data-testid="project-share-pick-viewonly"]');
            if (!el) return { found: false };
            el.scrollIntoView({ block: 'center' });
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { found: true, seen: !!hit && (el === hit || el.contains(hit)), text: el.textContent.trim().slice(0, 40), w: Math.round(r.width) };
          });
          push(`① ${vp.label} 고르기 창 «보기 전용» 줄 보임`, pick.found && pick.seen, JSON.stringify(pick));
          if (pick.found) {
            await page.click('[data-testid="project-share-pick-viewonly"]');
            await page.waitForSelector('[data-testid="guest-link-url"]', { timeout: 10000 }).catch(() => null);
            await sleep(400);
            const m = await page.evaluate(() => ({
              url: document.querySelector('[data-testid="guest-link-url"]')?.value || '',
              canwrite: !!document.querySelector('[data-testid="guest-link-canwrite"]'),
              mail: !!document.querySelector('[data-testid="guest-link-mail"]'),
              copy: !!document.querySelector('[data-testid="guest-link-copy"]'),
              chip: document.querySelector('[data-testid="guest-link-own"]')?.textContent || '',
            }));
            push(`① ${vp.label} 링크 창 — 주소 = 보기 전용 링크 · «보기 전용» 칩 · 복사 있음`, m.url.endsWith(vTok) && m.chip.includes('보기 전용') && m.copy, JSON.stringify({ url: m.url.slice(-12), chip: m.chip.slice(0, 30), copy: m.copy }));
            push(`① ${vp.label} 링크 창 — 문의 허용 칸·메일 보내기 없음`, !m.canwrite && !m.mail, JSON.stringify(m));
            if (vp.label === 'desktop') await page.screenshot({ path: '/home/irene/.claude/jobs/f3bd7ff3/tmp/gpv-modal-desktop.png' }).catch(() => null);
          }
        }
        if (vp.label === 'phone') {
          await page.goto(`${BASE}/g/${vTok}`, { waitUntil: 'networkidle2' });
          await sleep(800);
          await page.screenshot({ path: '/home/irene/.claude/jobs/f3bd7ff3/tmp/gpv-guest-phone.png' }).catch(() => null);
        }
      } catch (e) {
        push(`${vp.label} 진행`, false, `🔴 ${e.message}`);
      } finally { await ctx.close().catch(() => null); }
    }
  } catch (e) {
    results.push({ name: 'guestprojectview', fail: 1, details: [`🔴 ${e.message}`] });
  } finally {
    if (browser) await browser.close().catch(() => null);
    for (const id of made) await apiAs(owner, 'DELETE', `/api/projects/${PID}/guest-links/${id}`).catch(() => null);
    results.push({ name: 'cleanup:guestprojectview', fail: 0, details: [`이 카나리가 만든 링크 ${made.length}개 회수`] });
  }
  return results;
}

module.exports = { run };
