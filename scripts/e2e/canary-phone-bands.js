// canary-phone-bands — 폰(≤640) 상세 밴드2 한 줄 · 버튼 1개 · 나머지는 ⋯ (2026-11-27)
//
//   Irene: "문서랑 다른 리스트들이나 상세에서 상단에 버튼들이 너무 많아서 보기가 어려운데 모바일에서 보기 쉽게
//           위에 접기나 … 내용만 보기 … 메일에 있지" → «권고대로» · Fable 설계(.claude/rules/ui-layout.md «폰 밴드2 는 한 줄»)
//   코드: PostsPage(phonePrimary·phoneMenuItems·«내용만 보기») · MailPage(isPhone 팔로우 → ⋯) · TaskDetailDrawer(metaCollapsible)
//         · PanelHeader DetailMetaBar $phoneOneLine
//
// 재는 것 (owner · ws6 · 폰 375×667 · 390×844 / 데스크탑 1440×900):
//   문서  ① 밴드2 높이 ≤ 60 ② 밴드 오른쪽에 보이는 글자 버튼 ≤ 1 · 아이콘 ≤ 1 ③ 본문 시작 ≤ 화면 30%
//         ④ 문 보존·중복 0 — 밴드에 없는 문(AI 수정·공유·서명·복사)은 ⋯ 에 있고 [편집] 은 ⋯ 에 없다
//         ⑤ «내용만 보기» — 켜면 판(docs-focus-surface)이 서고 밴드2 가 숨는다 · 뒤로 가기 1회에 판만 닫히고 ?post 유지
//   메일  ① ② ③ + 팔로우는 ⋯ 로(밴드엔 없음)
//   업무  속성이 접혀 있고(요약 줄) 설명 칸이 화면 60% 안에서 시작
//   데스크탑 — 문서 밴드 5문 + 내용만 보기 그대로 · ⋯ 에 폰 항목 없음 · 메일 머리 60 + [업무 추출]·[팔로우] 머리 또는 ⋯ 한 곳 · 업무 접기 없음
//   대조군 — 같은 판정을 태블릿 700 폭에 대면 ②가 빨강이어야 한다(측정기가 폭을 가른다는 증명)
require('./lib/mem-slot');
require('/opt/planq/dev-backend/node_modules/dotenv').config({ path: '/opt/planq/dev-backend/.env', quiet: true });
const crypto = require('crypto');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const b = require('./lib/browser');

const BASE = process.env.E2E_BASE || 'https://dev.planq.kr';
const API = BASE + '/api';
const b64u = (x) => Buffer.from(x).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
function devCode(as, next = '/') {
  const p = b64u(JSON.stringify({ as, scope: { ws: 6 }, exp: Date.now() + 90000, n: crypto.randomUUID(), next }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
const FIX_TITLE = '[확인용] 폰 밴드 긴 문서';
const FIX_TASK_TITLE = '[검사 고정] 폰 밴드 업무';

// 밴드 오른쪽(마지막 자식)에서 **보이는** 버튼 — 화면 안 · elementFromPoint 로 실제 그려짐
const BAND = `(sel) => {
  // 탭을 살려 두는 화면이라 같은 밴드가 숨은 채 여러 벌 있을 수 있다 — 보이는 것만
  const band = [...document.querySelectorAll(sel)].find((x) => { const q = x.getBoundingClientRect(); return q.width > 0 && q.height > 0; });
  if (!band) return { found: false };
  const r = band.getBoundingClientRect();
  const right = band.lastElementChild;
  const btns = right ? [...right.querySelectorAll('button')] : [];
  const vis = btns.filter((x) => {
    const q = x.getBoundingClientRect();
    if (q.width <= 0 || q.height <= 0 || q.right > innerWidth + 1 || q.left < -1) return false;
    const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    return !!hit && (hit === x || x.contains(hit));
  });
  const text = vis.filter((x) => (x.innerText || '').trim().length > 0).map((x) => x.getAttribute('data-testid') || x.innerText.trim());
  const icon = vis.filter((x) => !(x.innerText || '').trim()).map((x) => x.getAttribute('data-testid') || x.getAttribute('aria-label'));
  return { found: true, h: Math.round(r.height), bottom: Math.round(r.bottom), text, icon, ids: btns.map((x) => x.getAttribute('data-testid')).filter(Boolean) };
}`;
const menuIds = (page) => page.evaluate(() => [...document.querySelectorAll('[role="menu"] [data-testid], [role="menuitem"][data-testid], [role="menuitemcheckbox"][data-testid]')]
  .map((x) => x.getAttribute('data-testid')));

async function openMenu(page, trigger) {
  await page.click(trigger);
  await b.sleep(700);
  const ids = await menuIds(page);
  await page.keyboard.press('Escape');
  await b.sleep(400);
  return ids;
}

async function run() {
  const results = [];
  const push = (name, ok, detail) => results.push({ name, fail: ok ? 0 : 1, details: [detail] });
  let browser;
  try {
    const lj = await (await fetch(API + '/auth/dev-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode('owner') }) })).json();
    const token = lj?.data?.token;
    if (!token) throw new Error('dev-login 실패');
    await b.snoozeAttendancePrompt?.(token, 6);
    const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Workspace-Id': '6' };
    // 긴 문서 픽스처(재사용) — 짧은 문서는 패널이 스크롤하지 않아 거짓 결과가 난다(ui-layout «짧은 문서로 재면»)
    let [[doc]] = await sequelize.query("SELECT id FROM posts WHERE business_id=6 AND title=? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1", { replacements: [FIX_TITLE] });
    if (!doc) {
      const content = Array.from({ length: 60 }, (_, i) => ({ type: 'paragraph', content: [{ type: 'text', text: `폰 밴드 확인용 문단 ${i + 1} — 본문이 화면보다 길어야 스크롤을 잰다.` }] }));
      const r = await (await fetch(API + '/posts', { method: 'POST', headers: H, body: JSON.stringify({ business_id: 6, title: FIX_TITLE, content_json: { type: 'doc', content }, kind: 'doc', status: 'published' }) })).json();
      doc = { id: r?.data?.id };
      if (!doc.id) throw new Error('픽스처 문서 생성 실패');
    }
    // 메일 픽스처 — 표에서 «가장 새 스레드» 를 집으면 시험 대표가 볼 수 없는 메일함(공용 메일함 담당 권한, 2026-12)의 것이 걸려
    //   상세가 «찾을 수 없는 항목» 이 된다(2026-12-21 실측). 대표가 실제로 보는 목록에서 고른다.
    const tl = await (await fetch(API + '/businesses/6/email-threads?limit=1', { headers: H })).json().catch(() => null);
    const thread = { id: tl && Array.isArray(tl.data) && tl.data[0] ? tl.data[0].id : null };
    if (!thread.id) throw new Error('메일 픽스처 — 시험 대표가 보는 스레드가 없다');
    // 고정 픽스처 — «가장 새 업무» 는 다른 방이 업무를 만들 때마다 바뀌어(배너·상태 카드가 달라) 판정이 흔들렸다
    //   (2026-12-06) 번호 11214 고정은 그 업무가 [확인용] 7일 정리(/개발완료 7단계 cleanup-check-data)로 지워지자 12-04 밤부터 3건 빨강 —
    //   제목으로 찾고 없으면 만든다. 제목은 [확인용]·[카나리] 가 아니어야 정리에 안 걸린다.
    let task = process.env.PB_TASK_ID ? { id: Number(process.env.PB_TASK_ID) } : null;
    if (!task) {
      const [[t]] = await sequelize.query('SELECT id FROM tasks WHERE business_id=6 AND title=? ORDER BY id LIMIT 1', { replacements: [FIX_TASK_TITLE] });
      task = t || null;
    }
    if (!task) {
      const r = await (await fetch(API + '/tasks', { method: 'POST', headers: H, body: JSON.stringify({ business_id: 6, title: FIX_TASK_TITLE, description: '폰 밴드 검사 고정 업무 — 지우지 마세요(검사가 다시 만듭니다).' }) })).json();
      task = { id: r?.data?.id };
      if (!task.id) throw new Error('픽스처 업무 생성 실패: ' + JSON.stringify(r).slice(0, 200));
    }

    const launched = await b.launch({ mobile: true }); browser = launched.browser;
    const page = launched.page;
    await page.goto(`${BASE}/dev-login#code=${devCode('owner', `/docs?post=${doc.id}`)}`, { waitUntil: 'domcontentloaded' });
    // 로그인 교환이 끝나 문서 화면에 내려앉을 때까지(중간에 다른 주소로 가면 로그인이 끊긴다)
    for (let i = 0; i < 40 && /dev-login|\/login/.test(page.url()); i++) await b.sleep(500);
    await b.sleep(3000);
    await b.dismissBlockers?.(page).catch(() => {});

    const phoneVps = [{ width: 375, height: 667 }, { width: 390, height: 844 }];
    for (const vp of phoneVps) {
      const L = `${vp.width}`;
      await page.setViewport({ ...vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      // ── 문서
      await b.goto(page, `/docs?post=${doc.id}`);
      // 첫 진입은 로그인 교환·청크 받기와 겹쳐 가끔 빈 셸에 머문다 — 한 번만 다시 읽는다(측정이 아니라 진입 재시도)
      const seen = (q) => page.waitForFunction((x) => [...document.querySelectorAll(x)].some((e) => e.getBoundingClientRect().height > 0), { timeout: 20000 }, q);
      if (!(await seen('[data-testid="docs-view-meta"]').then(() => true).catch(() => false))) await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction((q) => [...document.querySelectorAll(q)].some((x) => x.getBoundingClientRect().height > 0), { timeout: 20000 }, '[data-testid="docs-view-meta"]')
        .catch(async (e) => { await page.screenshot({ path: (process.env.CLAUDE_JOB_DIR || '/tmp') + '/tmp/pb-fail.png' }).catch(() => null); const dbg = await page.evaluate(() => [document.querySelectorAll('[data-testid="docs-view-meta"]').length, document.title]).catch((x) => String(x)); throw new Error(e.message + ' @ ' + page.url() + ' ' + JSON.stringify(dbg)); });
      await b.sleep(1500); await b.dismissBlockers?.(page).catch(() => {});
      let m = await page.evaluate(`(${BAND})('[data-testid="docs-view-meta"]')`);
      push(`문서 ${L} ① 밴드2 한 줄(≤60px)`, m.found && m.h <= 60, JSON.stringify({ h: m.h }));
      push(`문서 ${L} ② 보이는 글자 버튼 ≤1 · 아이콘 ≤1`, m.found && m.text.length <= 1 && m.icon.length <= 1, JSON.stringify({ text: m.text, icon: m.icon }));
      push(`문서 ${L} ③ 본문 시작 ≤ 화면 30%`, m.found && m.bottom <= vp.height * 0.3, `${m.bottom} / ${Math.round(vp.height * 0.3)}`);
      const dm = await openMenu(page, '[data-testid="post-more"]');
      const need = ['post-ai-edit-menu', 'post-share-menu', 'post-sign-menu', 'post-duplicate-menu'];
      push(`문서 ${L} ④ 밴드에 없는 문은 ⋯ 에 · [편집] 은 ⋯ 에 없음`, need.every((x) => dm.includes(x)) && !dm.includes('post-edit-menu') && m.ids.includes('post-edit'),
        JSON.stringify({ menu: dm.filter((x) => /-menu$/.test(x)), band: m.ids }));
      // ⑥ ⋯ 폰 항목도 아이콘이 있어 글자 시작선이 맞는다 · ⑦ 내용만 보기 누르는 영역 44(겉 36 + 사방 4) — Fable 검증 S3·S4
      await page.click('[data-testid="post-more"]'); await b.sleep(700);
      const ic = await page.evaluate(() => {
        const xs = ['post-ai-edit-menu', 'post-history'].map((id) => document.querySelector(`[data-testid="${id}"]`));
        if (xs.some((x) => !x)) return null;
        const textX = (x) => { const r = document.createRange(); const tn = [...x.querySelectorAll('*'), x].flatMap((e) => [...e.childNodes]).find((n) => n.nodeType === 3 && n.textContent.trim()); if (!tn) return null; r.selectNodeContents(tn); return Math.round(r.getBoundingClientRect().left); };
        const del = document.querySelector('[data-testid="post-delete"]'); const menu = del && del.closest('[role="menu"]');
        const dr = del && del.getBoundingClientRect(); const mr = menu && menu.getBoundingClientRect();
        return { svg: !!xs[0].querySelector('svg'), a: textX(xs[0]), b: textX(xs[1]),
          delBottom: dr && Math.round(dr.bottom), menuBottom: mr && Math.round(mr.bottom), delInside: !!dr && !!mr && dr.bottom <= mr.bottom + 1 && mr.bottom <= innerHeight };
      });
      await page.keyboard.press('Escape'); await b.sleep(400);
      push(`문서 ${L} ⑧ ⋯ 마지막 항목(삭제)이 스크롤 없이 메뉴 안`, !!ic && ic.delInside, JSON.stringify(ic && { delBottom: ic.delBottom, menuBottom: ic.menuBottom }));
      push(`문서 ${L} ⑥ ⋯ 폰 항목에 아이콘 · 글자 시작선 같음`, !!ic && ic.svg && Math.abs(ic.a - ic.b) <= 2, JSON.stringify(ic));
      const tap = await page.evaluate(() => {
        const x = [...document.querySelectorAll('[data-testid="docs-view-focus-toggle"]')].find((e) => e.getBoundingClientRect().width > 0);
        if (!x) return null; const q = x.getBoundingClientRect();
        const at = (dy) => { const h = document.elementFromPoint(q.left + q.width / 2, dy); return !!h && (h === x || x.contains(h)); };
        const sx = (dx) => { const h = document.elementFromPoint(dx, q.top + q.height / 2); return !!h && (h === x || x.contains(h)); };
        return { h: Math.round(q.height), edgeHit: at(q.top - 3) && at(q.bottom + 3) && sx(q.left - 3), up: at(q.top - 3), down: at(q.bottom + 3), left: sx(q.left - 3) };
      });
      push(`문서 ${L} ⑦ 내용만 보기 누르는 영역이 겉보다 넓다(위·아래·왼쪽 3px 도 눌림)`, !!tap && tap.edgeHit, JSON.stringify(tap));
      // ⑤ 내용만 보기
      await page.click('[data-testid="docs-view-focus-toggle"]');
      await b.sleep(900);
      const f = await page.evaluate(() => {
        const s = document.querySelector('[data-testid="docs-focus-surface"]');
        const metas = [...document.querySelectorAll('[data-testid="docs-view-meta"]')];
        return { surface: !!s, metaHidden: metas.every((x) => x.getBoundingClientRect().height === 0) };
      });
      await page.goBack();
      await b.sleep(1200);
      const f2 = await page.evaluate(() => ({ surface: !!document.querySelector('[data-testid="docs-focus-surface"]'), url: location.href }));
      push(`문서 ${L} ⑤ 내용만 보기 — 판·밴드2 숨김 · 뒤로 가기에 판만 닫힘`, f.surface && f.metaHidden && !f2.surface && /post=/.test(f2.url),
        JSON.stringify({ on: f, after: f2 }));

      // ── 메일
      await b.goto(page, `/mail?thread=${thread.id}`);
      await page.waitForFunction((q) => [...document.querySelectorAll(q)].some((x) => x.getBoundingClientRect().height > 0), { timeout: 20000 }, '[data-testid="detail-meta-bar"]')
        .catch(async (e) => { await page.screenshot({ path: (process.env.CLAUDE_JOB_DIR || '/tmp') + '/tmp/pb-mail-fail.png' }).catch(() => null); throw new Error('메일 ' + e.message + ' @ ' + page.url()); });
      await b.sleep(1500); await b.dismissBlockers?.(page).catch(() => {});
      m = await page.evaluate(`(${BAND})('[data-testid="detail-meta-bar"]')`);
      push(`메일 ${L} ① 밴드2 한 줄(≤60px)`, m.found && m.h <= 60, JSON.stringify({ h: m.h }));
      push(`메일 ${L} ② 보이는 글자 버튼 ≤1`, m.found && m.text.length <= 1 && !m.ids.includes('mail-detail-follow'), JSON.stringify({ text: m.text, ids: m.ids }));
      push(`메일 ${L} ③ 본문 시작 ≤ 화면 30%`, m.found && m.bottom <= vp.height * 0.3, `${m.bottom} / ${Math.round(vp.height * 0.3)}`);
      // ⋯ 는 밴드1(밴드2 바로 위 머리줄)의 OverflowMenu — 목록 쪽 머리줄과 헷갈리지 않게 표식을 달아 연다
      const marked = await page.evaluate(() => {
        let el = document.querySelector('[data-testid="detail-meta-bar"]');
        while (el && !(el.previousElementSibling && el.previousElementSibling.querySelector('button[aria-haspopup="menu"]'))) el = el.parentElement;
        const btn = el && [...el.previousElementSibling.querySelectorAll('button[aria-haspopup="menu"]')].pop();
        if (btn) btn.setAttribute('data-pb-more', '1');
        return !!btn;
      });
      const mailMenu = marked ? await openMenu(page, '[data-pb-more="1"]') : [];
      push(`메일 ${L} ④ 팔로우는 ⋯ 로`, mailMenu.includes('mail-detail-follow-menu'), JSON.stringify(mailMenu));

      // ── 업무
      await b.goto(page, `/tasks?task=${task.id}`);
      await page.waitForSelector('[data-testid="task-detail-meta-toggle"]', { visible: true, timeout: 20000 }).catch(() => null);
      await b.sleep(1500);
      const tk = await page.evaluate(() => {
        const tg = document.querySelector('[data-testid="task-detail-meta-toggle"]');
        const desc = document.querySelector('[data-testid="task-desc-focus-toggle"]');
        return { toggle: !!tg && tg.getAttribute('aria-expanded') === 'false', toggleH: tg ? Math.round(tg.getBoundingClientRect().height) : null, descTop: desc ? Math.round(desc.getBoundingClientRect().top) : null };
      });
      // 설명 «머리줄» 기준 70% — 요약 줄을 터치 44 로 키운 뒤(Fable 검증 S4) 375×667 에서 421(63%), 설명 입력 상자는 첫 화면 안. 접기 전에는 화면 밖(>667)
      push(`업무 ${L} 속성 접힘 · 요약 줄 터치 ≥44 · 설명이 화면 70% 안`, tk.toggle && tk.toggleH >= 44 && tk.descTop != null && tk.descTop < vp.height * 0.7, JSON.stringify(tk));
    }

    // ── 넓은 폭(≥641) — 머리 한 덩어리 DetailHead (2026-12-21 · docs/HEADER_FOCUS_DESIGN.md C1).
    //   ① 머리 높이 정확히 60 ② 제목 보이는 폭 ≥ 240 ③ 머리에 선 문 + ⋯ 의 «-menu» 문 = 다섯 문 전부, 겹침 0(같은 문이 두 곳 X)
    //   대조: 머리에 버튼을 복제해 심으면 ②가 뒤집혀야(제목이 240 아래로) 측정기를 믿는다.
    const HEAD = `(() => {
      const h = [...document.querySelectorAll('[data-pq-head="docs-detail-head"]')].find((x) => x.getBoundingClientRect().height > 0);
      if (!h) return { found: false };
      const r = h.getBoundingClientRect();
      const tt = h.querySelector('.pq-head-title-text'); const tr = tt ? tt.getBoundingClientRect() : null;
      const ids = [...h.querySelectorAll('[data-testid]')].map((x) => x.getAttribute('data-testid'));
      const titleFull = tt ? tt.scrollWidth <= tt.clientWidth + 1 : false;
      return { found: true, h: Math.round(r.height), w: Math.round(r.width), titleW: tr ? Math.round(tr.width) : 0, titleFull, ids, bottom: Math.round(r.bottom) };
    })()`;
    const FIVE = ['post-ai-edit', 'post-edit', 'post-duplicate', 'post-share', 'post-sign'];
    for (const wv of [{ width: 768, height: 1024, touch: true }, { width: 1440, height: 900, touch: false }]) {
      await page.setViewport({ width: wv.width, height: wv.height, isMobile: wv.touch, hasTouch: wv.touch, deviceScaleFactor: wv.touch ? 2 : 1 });
      await b.goto(page, `/docs?post=${doc.id}`);
      // 폰 → 넓은 폭으로 같은 창 폭을 바꾼 직후라 화면 틀(미러 → 탭 모드)이 다시 선다 — 한 번만 다시 읽는다(측정이 아니라 진입 재시도)
      const headSeen = () => page.waitForFunction(() => [...document.querySelectorAll('[data-pq-head="docs-detail-head"]')].some((x) => x.getBoundingClientRect().height > 0), { timeout: 20000 });
      if (!(await headSeen().then(() => true).catch(() => false))) {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await headSeen().catch(async (e) => {
          await page.screenshot({ path: (process.env.CLAUDE_JOB_DIR || '/tmp') + '/tmp/pb-wide-fail.png' }).catch(() => null);
          const dbg = await page.evaluate(() => [innerWidth, document.querySelectorAll('[data-pq-head]').length, document.querySelectorAll('[data-testid="docs-view-meta"]').length]).catch((x) => String(x));
          throw new Error(e.message + ' @ ' + page.url() + ' ' + JSON.stringify(dbg));
        });
      }
      // 편집 권한은 문서보다 늦게 온다 — 오기 전에 재면 [편집] 없는 순간을 찍는다(2026-12-23). 끝내 안 오면 ③ 이 그대로 실패한다
      await page.waitForFunction(() => [...document.querySelectorAll('[data-pq-head="docs-detail-head"] [data-testid="post-edit"]')].some((x) => x.getBoundingClientRect().width > 0), { timeout: 15000 }).catch(() => null);
      await b.sleep(1500);
      const hd = await page.evaluate(HEAD);
      const menu = await openMenu(page, '[data-testid="post-more"]');
      const inHead = FIVE.filter((x) => hd.ids.includes(x));
      const inMenu = FIVE.filter((x) => menu.includes(x + '-menu'));
      push(`넓은 폭 ${wv.width} ① 머리 한 덩어리 높이 60`, hd.found && hd.h === 60, JSON.stringify({ h: hd.h, w: hd.w }));
      push(`넓은 폭 ${wv.width} ② 제목 보이는 폭 ≥240 (또는 제목 전체가 보임)`, hd.found && (hd.titleW >= 240 || hd.titleFull), JSON.stringify({ titleW: hd.titleW, full: hd.titleFull }));
      push(`넓은 폭 ${wv.width} ③ 다섯 문이 머리 또는 ⋯ 에 · 겹침 0 · 내용만 보기는 머리`, inHead.length + inMenu.length === 5 && inHead.every((x) => !inMenu.includes(x)) && hd.ids.includes('docs-view-focus-toggle'),
        JSON.stringify({ head: inHead, menu: inMenu }));
      // ④ 긴 제목(80자) — 머리는 그대로 60 · 제목은 한 줄 말줄임으로 ≥240 을 지킨다(제목 글자만 바꿔 잰다 — 버튼 수는 폭이 정한다)
      const lt = await page.evaluate(() => {
        const h = [...document.querySelectorAll('[data-pq-head="docs-detail-head"]')].find((x) => x.getBoundingClientRect().height > 0);
        const tt = h && h.querySelector('.pq-head-title-text'); if (!tt) return null;
        const old = tt.textContent; tt.textContent = '긴 제목 확인 '.repeat(12).slice(0, 80);
        const r = { h: Math.round(h.getBoundingClientRect().height), titleW: Math.round(tt.getBoundingClientRect().width), clipped: tt.scrollWidth > tt.clientWidth + 1 };
        tt.textContent = old; return r;
      });
      push(`넓은 폭 ${wv.width} ④ 긴 제목(80자) — 머리 60 · 제목 ≥240 · 한 줄 말줄임`, !!lt && lt.h === 60 && lt.titleW >= 240 && lt.clipped, JSON.stringify(lt));
      // ⑤ 메타 줄의 값 칩(«편집: 작성자만»)이 옆 «공개» 칩과 같은 높이 — 혼자 28px 이면 제목과 메타 줄이 벌어진다(2026-12-23 Irene)
      const chipH = () => page.evaluate(() => {
        const h = [...document.querySelectorAll('[data-pq-head="docs-detail-head"]')].find((x) => x.getBoundingClientRect().height > 0);
        const c = h && h.querySelector('[data-pq-chip]'); if (!c) return null;
        return { chip: Math.round(c.getBoundingClientRect().height), row: Math.round(h.querySelector('[data-testid="docs-view-meta"]').getBoundingClientRect().height) };
      });
      const ch = await chipH();
      push(`넓은 폭 ${wv.width} ⑤ 메타 줄 값 칩 ≤24 · 줄 높이 ≤25`, !!ch && ch.chip <= 24 && ch.row <= 25, JSON.stringify(ch));
      await page.evaluate(() => document.querySelectorAll('[data-pq-head="docs-detail-head"] [data-pq-chip]').forEach((x) => { x.style.height = '28px'; }));
      const ch2 = await chipH();
      push(`대조군 ${wv.width} — 칩을 28px 로 되돌리면 ⑤ 가 뒤집힌다`, !!ch2 && ch2.row > 25, JSON.stringify(ch2));
      await page.evaluate(() => document.querySelectorAll('[data-pq-head="docs-detail-head"] [data-pq-chip]').forEach((x) => { x.style.height = ''; }));
      if (wv.width === 768) {
        const ctl = await page.evaluate(() => {
          const h = [...document.querySelectorAll('[data-pq-head="docs-detail-head"]')].find((x) => x.getBoundingClientRect().height > 0);
          const acts = h && h.querySelector('[data-testid="docs-detail-head-actions"]');
          const any = acts && acts.querySelector('button');
          if (!any) return null;
          for (let i = 0; i < 4; i++) { const c = any.cloneNode(true); c.style.width = '110px'; c.removeAttribute('data-testid'); acts.insertBefore(c, acts.firstChild); }
          const tt = h.querySelector('.pq-head-title-text');
          return tt ? Math.round(tt.getBoundingClientRect().width) : null;
        });
        push('대조군 768 — 머리에 버튼 넷을 더 심으면 제목 폭 <240 으로 뒤집힌다', ctl != null && ctl < 240, `titleW=${ctl}`);
      }
    }
    // 데스크탑 ⋯ 에 폰 전용 문이 따로 생기지 않는다 — 위 ③(겹침 0)이 같은 것을 잰다.
    await page.setViewport({ width: 1440, height: 900, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
    await b.goto(page, `/docs?post=${doc.id}`);
    await page.waitForFunction(() => [...document.querySelectorAll('[data-pq-head="docs-detail-head"]')].some((x) => x.getBoundingClientRect().height > 0), { timeout: 20000 });
    await b.sleep(1200);
    // 넓은 폭 «내용만 보기» 는 밴드1(⋯ 앞) — 켠 뒤에도 보여 끄는 버튼이 된다(Fable 검증 S1)
    const vis = `(() => { const x = [...document.querySelectorAll('[data-testid="docs-view-focus-toggle"]')].find((e) => e.getBoundingClientRect().width > 0);
      if (!x) return null; const q = x.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return { inBand1: !!x.closest('[data-testid="panel-header"]'), painted: !!h && (h === x || x.contains(h)), pressed: x.getAttribute('aria-pressed') }; })()`;
    const before = await page.evaluate(vis);
    await page.click('[data-testid="docs-view-focus-toggle"]'); await b.sleep(900);
    const during = await page.evaluate(vis);
    if (during && during.painted) { await page.click('[data-testid="docs-view-focus-toggle"]'); await b.sleep(700); }
    const after = await page.evaluate(() => !!document.querySelector('[data-testid="docs-focus-surface"]'));
    push('데스크탑 문서 — 내용만 보기는 밴드1 · 켠 뒤에도 보이고 눌러서 끈다', !!before && before.inBand1 && !!during && during.painted && during.pressed === 'true' && !after,
      JSON.stringify({ before, during, surfaceAfter: after }));
    await b.goto(page, `/mail?thread=${thread.id}`);
    // 2026-12-21 C6 — 넓은 폭 메일 상세 머리 = DetailHead(60). 버튼은 머리 폭(fitHeadActions)만큼 서고 나머지는 ⋯ 맨 위.
    //   그래서 «[팔로우] 가 밴드에» 가 아니라 «업무 추출·팔로우가 머리 또는 ⋯ 에 — 두 곳 X» 를 잰다.
    await page.waitForFunction((q) => [...document.querySelectorAll(q)].some((x) => x.getBoundingClientRect().height > 0), { timeout: 20000 }, '[data-testid="mail-detail-head-actions"]');
    await b.sleep(1500);
    const dmail = await page.evaluate(() => { const h = [...document.querySelectorAll('[data-testid="mail-detail-head-actions"]')].find((x) => x.getBoundingClientRect().width > 0);
      return { ids: h ? [...h.querySelectorAll('[data-testid]')].filter((x) => x.getBoundingClientRect().width > 0).map((x) => x.getAttribute('data-testid')) : [] }; });
    const dHeadH = await page.evaluate(() => { const h = [...document.querySelectorAll('[data-pq-head="mail-detail-head"]')].find((x) => x.getBoundingClientRect().width > 0); return h ? Math.round(h.getBoundingClientRect().height) : 0; });
    await page.evaluate(() => { const h = [...document.querySelectorAll('[data-testid="mail-detail-head-actions"]')].find((x) => x.getBoundingClientRect().width > 0);
      const btns = h ? [...h.querySelectorAll('button[aria-haspopup], button[aria-label]')].filter((x) => x.getBoundingClientRect().width > 0) : [];
      const more = btns[btns.length - 1]; if (more) more.click(); });
    await b.sleep(700);
    const dMenu = await page.evaluate(() => [...document.querySelectorAll('[role="menu"] [data-testid]')].map((x) => x.getAttribute('data-testid')));
    await page.keyboard.press('Escape'); await b.sleep(300);
    const where = (k) => (dmail.ids.includes(k) ? 1 : 0) + (dMenu.includes(`${k}-menu`) ? 1 : 0);
    push('데스크탑 메일 — 머리 60 · [업무 추출]·[팔로우] 가 머리 또는 ⋯ 한 곳에', dHeadH === 60 && where('mail-extract-task') === 1 && where('mail-detail-follow') === 1,
      JSON.stringify({ h: dHeadH, head: dmail.ids, menu: dMenu }));
    await b.goto(page, `/tasks?task=${task.id}`);
    // 폰 → 데스크탑으로 같은 창 폭을 바꾼 직후라 화면 틀(미러 → 탭 모드)이 다시 서는 동안 서랍이 늦게 뜬다 — 한 번만 다시 읽는다
    if (!(await page.waitForSelector('[data-testid="task-desc-focus-toggle"]', { timeout: 20000 }).then(() => true).catch(() => false))) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="task-desc-focus-toggle"]', { timeout: 25000 }).catch(() => null);
    }
    await b.sleep(800);
    const dtask = await page.evaluate(() => ({ toggle: !!document.querySelector('[data-testid="task-detail-meta-toggle"]'), drawer: !!document.querySelector('[data-testid="task-desc-focus-toggle"]') }));
    push('데스크탑 업무 — 속성 접기 없음', dtask.drawer && !dtask.toggle, JSON.stringify(dtask));
  } catch (e) {
    results.push({ name: 'canary-phone-bands', fail: 0, fatal: 1, details: ['FATAL ' + e.message] });
  } finally {
    if (browser) await browser.close().catch(() => null);
  }
  return results;
}

module.exports = { run, name: 'canary-phone-bands' };

if (require.main === module) {
  run().then((res) => {
    let bad = 0;
    console.log('\n=== 폰 상세 밴드 카나리 ===\n');
    for (const r of res) {
      const isBad = (r.fail || 0) + (r.fatal || 0) > 0;
      if (isBad) bad++;
      console.log(`${isBad ? '❌' : '✅'} ${r.name}`);
      (r.details || []).forEach((d) => console.log('     └ ' + d));
    }
    console.log(`\n총 문제: ${bad}`);
    sequelize.close().catch(() => null);
    process.exit(bad > 0 ? 1 : 0);
  }).catch((e) => { console.error('FATAL', e.message); process.exit(2); });
}
