// canary-guest-project-view — 프로젝트 «보기 전용» 외부 링크(scope='project_view', 2026-12-05) 화면 검사
//   Irene «프로젝트 링크 생성이 왜 고객사 이름으로만 만들 수 있어? 보기만 되는 거 원래 되지 않아?» → «권고대로» · Fable 설계 §6 화면 항목.
//
// 재는 것 (폰 390 · 태블릿 820 · 데스크탑 1440)
//   ① 앱 — 고객 2명 프로젝트(ws 6, 기본 47) 링크 단추 → 고르기 창 맨 아래 «고객 지정 없음 — 보기 전용» 줄이 **보인다**(elementFromPoint)
//      → 누르면 링크 창: 주소 있음 · 종류 칩 «보기 전용» · «문의 보내기 허용» 칸 없음 · «메일로 보내기» 없음
//   ② 게스트 화면(보기 전용 토큰) — 개요·업무·히스토리·문서·파일 탭 보임 · 대화 탭·문의 버튼·고객 등록·대화 본문 **DOM 에 없음** ·
//      `?tab=chat` 주소로 열어도 개요
//   ③ 양성 대조군 — 같은 프로젝트의 고객 A 링크로 열면 대화 탭·문의 버튼이 **있다**(판정이 «늘 없음» 이 아니다)
//   ④ 고객 0명·1명 프로젝트도 고르기 창이 뜨고 «보기 전용» 줄이 보인다(2026-12-05 Irene «권고대로») — 0명은 «문의 받는 링크»(옛 동작) 줄도,
//      1명은 그 고객 줄 하나. 대상 프로젝트는 DB 에서 그때 고른다(ws 6 · 진행 중 · 번호 고정 안 함 — [확인용] 정리로 사라진다).
//   ⑤ 고객 0명 프로젝트에서 고르기 창을 연 채 앱 안에서 47 로 옮기면 앞 창이 안 보이고, 47 단추는 고객 줄 둘 + 보기 전용
//      (2026-12-05 Irene 실측 — 숨은 탭의 창이 body 포털이라 남아 «고객 2명인데 0명» 으로 보였다. 고침: UI/Modal·StandardModal 이 숨은 탭에선 안 그림)
// 사용: node scripts/e2e/run.js --suite guestprojectview
//   보기 전용 링크는 이미 있으면 그것을 쓰고(멱등), 이 카나리가 새로 만든 링크만 끝에 회수한다.
const crypto = require('crypto');
const { launch, sleep, BASE, dismissBlockers } = require('./lib/browser');

const API = process.env.E2E_API || 'http://localhost:3003';
const PID = Number(process.env.GPV_PROJECT || 47);
const VPS = [{ w: 390, h: 800, m: true, label: 'phone' }, { w: 820, h: 1000, m: false, label: 'tablet' }, { w: 1440, h: 900, m: false, label: 'desktop' }];

// 공유 링크 문 — 넓은 폭은 머리 아이콘, 폰(≤640)은 머리 ⋮ 메뉴의 «외부 열람 링크»(2026-12-21 폰 머리 액션 접기).
//   탭 모드는 숨은 탭의 단추(0×0)가 먼저 잡히므로 보이는 것만 누른다. 연 문 이름을 돌려준다(없으면 null).
async function openShare(page) {
  const visible = async (sel) => { for (const h of await page.$$(sel)) { const bb = await h.boundingBox(); if (bb && bb.width > 0) return h; } return null; };
  const icon = await visible('[data-testid="project-share-link"]');
  if (icon) { await icon.click(); return 'icon'; }
  const more = await visible('[data-testid="project-detail-more"]');
  if (!more) return null;
  await more.click();
  await page.waitForSelector('[data-testid="project-share-link-menu"]', { timeout: 5000 }).catch(() => null);
  const item = await visible('[data-testid="project-share-link-menu"]');
  if (!item) return null;
  await item.click();
  return 'menu';
}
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

    // ④ 대상 — 고객 0명·1명 진행 중 프로젝트(ws 6). 없으면 그 칸은 미측정.
    const { sequelize } = require('/opt/planq/dev-backend/config/database');
    const few = {};
    for (const n of [0, 1]) {
      const [[row]] = await sequelize.query("SELECT p.id, (SELECT COUNT(DISTINCT client_id) FROM project_clients pc WHERE pc.project_id=p.id AND pc.client_id IS NOT NULL) n FROM projects p WHERE p.business_id=6 AND p.status='active' HAVING n=? ORDER BY p.id DESC LIMIT 1", { replacements: [n] });
      few[n] = row ? row.id : null;
    }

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
        const btn = st === 200 ? await openShare(page) : null;
        if (st !== 200 || !btn) {
          results.push({ name: `① ${vp.label} 앱 발급 창`, unmeasured: true, details: [`⚪ 로그인 ${st} · 링크 문 ${btn || '없음'}`] });
        } else {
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
        // ── ④ 고객 0명·1명 프로젝트 — 고르기 창
        for (const n of [0, 1]) {
          if (!few[n] || st !== 200) { results.push({ name: `④ ${vp.label} 고객 ${n}명 고르기 창`, unmeasured: true, details: [`⚪ 대상 프로젝트 ${few[n] ?? '없음'} · 로그인 ${st}`] }); continue; }
          await page.goto(`${BASE}/projects/p/${few[n]}`, { waitUntil: 'networkidle2' });
          await sleep(1200);
          await dismissBlockers(page).catch(() => null);
          // ★ 탭 모드(550↑)는 앞서 연 프로젝트 탭을 숨긴 채 살려 둔다 — 그 탭의 단추(0×0)가 먼저 잡힌다. 보이는 것만 고른다.
          if (!(await openShare(page))) { results.push({ name: `④ ${vp.label} 고객 ${n}명 고르기 창`, unmeasured: true, details: ['⚪ 링크 문 없음'] }); continue; }
          await page.waitForSelector('[data-testid="project-share-pick-viewonly"]', { timeout: 8000 }).catch(() => null);
          const r = await page.evaluate(() => {
            const seen = (el) => {
              if (!el) return false;
              el.scrollIntoView({ block: 'center' });
              const b = el.getBoundingClientRect();
              const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
              return !!hit && (el === hit || el.contains(hit));
            };
            const list = document.querySelector('[data-testid="project-share-pick"]');
            return {
              view: seen(document.querySelector('[data-testid="project-share-pick-viewonly"]')),
              chat: seen(document.querySelector('[data-testid="project-share-pick-chat"]')),
              rows: list ? list.querySelectorAll('button').length : 0,
              linkModal: !!document.querySelector('[data-testid="guest-link-url"]'),
            };
          });
          const ok = n === 0 ? (r.view && r.chat && r.rows === 2) : (r.view && !r.chat && r.rows === 2);
          push(`④ ${vp.label} 고객 ${n}명(프로젝트 ${few[n]}) 고르기 창 — «보기 전용» 보임${n === 0 ? ' · «문의 받는 링크» 보임' : ' · 고객 줄 1'} · 링크 창 바로 안 뜸`, ok && !r.linkModal, JSON.stringify(r));
        }

        // ── ⑤ 고객 0명 프로젝트에서 고르기 창을 연 채 앱 안에서 고객 2명 프로젝트로 옮긴다(2026-12-05 Irene 실측 순서).
        //   앞 창(«아직 고객이 없어요»)이 남아 있으면 안 되고, 새 프로젝트 단추는 고객 줄 둘 + 보기 전용을 연다.
        if (few[0] && st === 200) {
          await page.goto(`${BASE}/projects/p/${few[0]}`, { waitUntil: 'networkidle2' });
          await sleep(1200);
          await dismissBlockers(page).catch(() => null);
          if (await openShare(page)) {
            await page.waitForSelector('[data-testid="project-share-pick-chat"]', { timeout: 8000 }).catch(() => null);
            await page.evaluate((pid) => { window.history.pushState({}, '', `/projects/p/${pid}`); window.dispatchEvent(new PopStateEvent('popstate')); }, PID);
            await sleep(3000);
            const stale = await page.evaluate(() => {
              const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
              return [...document.querySelectorAll('[data-testid="project-share-pick-chat"]')].filter(vis).length;
            });
            push(`⑤ ${vp.label} 고객 0명 창을 연 채 프로젝트 ${PID} 로 옮김 — 앞 창 안 보임`, stale === 0, `보이는 «문의 받는 링크» 줄 ${stale}`);
            if (await openShare(page)) {
              await page.waitForSelector('[data-testid="project-share-pick-viewonly"]', { timeout: 8000 }).catch(() => null);
              const rows = await page.evaluate(() => {
                const vis = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
                const list = [...document.querySelectorAll('[data-testid="project-share-pick"]')].filter(vis);
                return list.map((l) => [...l.querySelectorAll('button')].map((b) => b.getAttribute('data-testid') || 'client'));
              });
              const one = rows.length === 1 ? rows[0] : [];
              push(`⑤ ${vp.label} 프로젝트 ${PID} 단추 — 보이는 고르기 창 하나 · 고객 줄 ${cids.length} + 보기 전용`,
                rows.length === 1 && one.filter((x) => x === 'client').length === cids.length && one.includes('project-share-pick-viewonly') && !one.includes('project-share-pick-chat'),
                JSON.stringify(rows));
            } else results.push({ name: `⑤ ${vp.label} 프로젝트 ${PID} 단추`, unmeasured: true, details: ['⚪ 보이는 단추 없음'] });
          } else results.push({ name: `⑤ ${vp.label} 옮김`, unmeasured: true, details: ['⚪ 고객 0명 프로젝트 단추 없음'] });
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
