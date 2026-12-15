// canary-workhours-nudge — 알림 켠 직후 «근무 시간에만 받을까요?» 한 번 (2026-12-15 · Fable UX 설계 DESIGN-READY)
//   화면 (실브라우저 · 새 워크스페이스 픽스처):
//     ① 폰 390 · 행 없는 멤버 · «사람이 켰다» 신호 → 창이 보인다(elementFromPoint) · 요약 «월–금 09:00–18:00» · 출처 «기본값»
//     ② [바꾸기] → 편집기 · 토요일 켜면 요약이 바뀐다 · [근무 시간에만 받기] → DB 행 enabled=1 · schedule 이 화면 값과 같다 · 다시 신호 → 안 뜸
//     ③ [언제든 받기] → enabled=0 + 추천 일정 행 · 다시 신호 → 안 뜸 · ④ × 닫기도 같은 기록
//     ⑤ 안 뜨는 경우 — 고객 · 데스크탑 1440 · 태블릿 820 웹 · 이미 행 있음
//     ⑥ 아침 요약 스위치 → notification_prefs daily_brief(종·푸시) 값이 바뀐다
//     ⑦ 요일 0개 → 주 버튼 비활성 + 이유 · ⑧ 저장 실패(500) → 창 유지 + 오류 줄
//     ⑨ 회사 근무 시간이 있으면 그 시간으로 채우고 «회사 근무 시간 기준»
//   정적 (양성 대조군 포함):
//     ⑩ 신호를 쏘는 곳 = 배너 [지금 켜기] 두 곳 · 체크리스트 · 로그인 허락 창(권한이 묻기 상태였을 때) — 자동 복구 두 곳·설정 화면에는 없다
//   ★ 만든 사용자·워크스페이스·행은 create() 가 돌려준 id 로만 지운다. 외부 발송 없음.
const fs = require('fs');
const bcrypt = require('/opt/planq/dev-backend/node_modules/bcryptjs');
const b = require('./lib/browser');
const { sequelize } = require('/opt/planq/dev-backend/config/database');
const M = require('/opt/planq/dev-backend/models');

const API = 'http://127.0.0.1:3003';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PASSWORD = 'WhNudge2026!';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const TABLET = { width: 820, height: 1180, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { width: 1440, height: 900 };
const SRC = '/opt/planq/dev-frontend/src';

async function api(token, method, path, body) {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch { /* */ }
  return { status: r.status, data: j?.data, j };
}
async function apiLogin(email) {
  const r = await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const j = await r.json();
  if (!j?.data?.token) throw new Error('login failed ' + email);
  return j.data.token;
}

/** 함수 본문 안에 호출이 있는가 — 이름으로 시작해 중괄호 짝으로 본문을 자른다. */
function bodyOf(src, startMarker) {
  const i = src.indexOf(startMarker);
  if (i < 0) return null;
  const open = src.indexOf('{', i);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  return null;
}
/** ⑩ 판정 — 배너 소스 하나를 받아 (쏘는 곳 맞음, 자동 복구에 없음)을 돌려준다. 양성 대조군이 같은 함수를 탄다. */
function bannerVerdict(src) {
  const call = 'emitPushEnabledByUser()';
  const total = src.split(call).length - 1;
  const inNative = (bodyOf(src, 'const nativeEnable = async') || '').includes(call);
  const inWeb = (bodyOf(src, 'const handleEnable = async') || '').includes(call);
  const healed = bodyOf(src, 'const nativeHealedRef = useRef(false);\n  useEffect(') || '';
  const grantedOff = bodyOf(src, "if (status !== 'granted-off') return;") || '';
  // 자동 복구 두 곳: 네이티브 자가복구 effect · granted-off effect
  const healIdx = src.indexOf('nativeHealedRef.current = true;');
  const healBlock = healIdx >= 0 ? src.slice(healIdx, src.indexOf('}, [native, nativeStatus, refresh]);', healIdx)) : '';
  const goIdx = src.indexOf("if (status !== 'granted-off') return;");
  const goBlock = goIdx >= 0 ? src.slice(goIdx, src.indexOf('}, [status, refresh]);', goIdx)) : '';
  void healed; void grantedOff;
  const silentFree = !healBlock.includes(call) && !goBlock.includes(call) && !!healBlock && !!goBlock;
  return { ok: total === 2 && inNative && inWeb && silentFree, total, inNative, inWeb, silentFree };
}

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [typeof msg === 'string' ? msg : JSON.stringify(msg)] });
  const made = { users: [], biz: null, members: [], clients: [] };
  let browser = null;
  try {
    // ── ⑩ 정적: 신호를 쏘는 곳 ──
    const banner = fs.readFileSync(`${SRC}/components/Common/PushPromptBanner.tsx`, 'utf8');
    const v = bannerVerdict(banner);
    push('⑩ 배너 — [지금 켜기] 두 곳에서만 쏘고 자동 복구 두 곳에는 없다', v.ok, v);
    // 양성 대조군: granted-off 자동 복구에 신호를 심으면 판정이 뒤집혀야 한다
    const planted = banner.replace("if (r.ok) await refresh();  // banner 자동 사라짐", "if (r.ok) { await refresh(); emitPushEnabledByUser(); }  // banner 자동 사라짐");
    const pv = bannerVerdict(planted);
    push('⑩ 양성 대조군 — 자동 복구에 신호를 심으면 빨강', planted !== banner && !pv.ok, pv);
    const onb = fs.readFileSync(`${SRC}/components/Onboarding/OnboardingChecklist.tsx`, 'utf8');
    push('⑩ 체크리스트 — 알림 켜기 성공일 때만 쏜다', /if \(r && r\.ok\) emitPushEnabledByUser\(\)/.test(onb), 'OnboardingChecklist runStep');
    const ml = fs.readFileSync(`${SRC}/components/Layout/MainLayout.tsx`, 'utf8');
    push('⑩ 로그인 허락 창 — 권한이 묻기 상태였을 때만 쏜다', /if \(askedBefore && r && r\.ok\)/.test(ml) && /=== 'prompt'/.test(ml) && /Notification\.permission === 'default'/.test(ml), 'MainLayout autoSubscribe');
    const ns = fs.readFileSync(`${SRC}/pages/Settings/NotificationSettings.tsx`, 'utf8');
    push('⑩ 설정 > 알림 켜기는 쏘지 않는다', !ns.includes('emitPushEnabledByUser'), 'NotificationSettings');

    // ── 픽스처 ──
    const [ps] = await sequelize.query('SELECT terms_version, privacy_version FROM platform_settings LIMIT 1');
    const tv = ps[0]?.terms_version || '1.0';
    const pvv = ps[0]?.privacy_version || '1.0';
    const stamp = Date.now();
    const hash = await bcrypt.hash(PASSWORD, 12);
    const mkUser = async (tag) => {
      const u = await M.User.create({
        email: `whn-${tag}-${stamp}@test.planq.kr`, username: `whn${tag}${stamp}`, password_hash: hash, name: `[확인용] 근무권유 ${tag}`,
        platform_role: 'user', terms_accepted_at: new Date(), terms_version: tv, privacy_accepted_at: new Date(), privacy_version: pvv,
      });
      made.users.push(u.id);
      return u;
    };
    const owner = await mkUser('owner');
    const biz = await M.Business.create({ name: `[확인용] 근무권유 ${stamp}`, slug: `whn-${stamp}`, owner_id: owner.id });
    made.biz = biz.id;
    const addMember = async (u, role = 'member') => {
      const m = await M.BusinessMember.create({ business_id: biz.id, user_id: u.id, role, joined_at: new Date() });
      made.members.push(m.id);
      await M.User.update({ active_business_id: biz.id }, { where: { id: u.id } });
    };
    await addMember(owner, 'owner');
    const users = {};
    for (const tag of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'mDesk', 'mTab', 'mWs']) { users[tag] = await mkUser(tag); await addMember(users[tag]); }
    const clientU = await mkUser('client');
    const cl = await M.Client.create({ business_id: biz.id, user_id: clientU.id, display_name: '[확인용] 근무권유 고객', status: 'active' });
    made.clients.push(cl.id);
    await M.User.update({ active_business_id: biz.id }, { where: { id: clientU.id } });

    const row = (uid) => M.NotificationWorkHours.findByPk(uid, { raw: true });
    const schedOf = (r) => (r ? (typeof r.schedule === 'string' ? JSON.parse(r.schedule) : r.schedule) : null);

    browser = (await b.launch()).browser;
    const open = async (u, vp) => {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(vp);
      if (vp.isMobile) await page.setUserAgent(UA);
      page.setDefaultTimeout(20000);
      await b.login(page, { email: u.email, password: PASSWORD });
      await b.goto(page, '/dashboard');
      return { ctx, page };
    };
    const fire = async (page) => { await page.evaluate(() => window.dispatchEvent(new CustomEvent('planq:push-enabled-by-user'))); };
    const sheetShown = async (page, wait = 5000) => {
      const end = Date.now() + wait;
      while (Date.now() < end) {
        const s = await page.evaluate(() => {
          const btn = document.querySelector('[data-testid="work-hours-nudge-on"]');
          if (!btn) return null;
          const q = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
          const off = document.querySelector('[data-testid="work-hours-nudge-off"]').getBoundingClientRect();
          return {
            visible: !!hit && btn.contains(hit), h: Math.round(q.height), offBottom: Math.round(off.bottom), vh: window.innerHeight,
            summary: document.querySelector('[data-testid="work-hours-nudge-summary"]')?.textContent || '',
            source: document.querySelector('[data-testid="work-hours-nudge-source"]')?.textContent || '',
            docOverflow: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        if (s) return s;
        await sleep(250);
      }
      return null;
    };
    const click = async (page, tid) => { await page.click(`[data-testid="${tid}"]`); };

    // ① + ② 근무 시간에만 받기 (편집 후)
    {
      const { ctx, page } = await open(users.m1, PHONE);
      try {
        await fire(page);
        const s = await sheetShown(page);
        push('① 폰 390 · 행 없는 멤버 → 창 보임 · 요약 월–금 09:00–18:00 · 출처 기본값 · 버튼 44↑ · 화면 안',
          !!s && s.visible && s.summary === '월–금 09:00–18:00' && s.source.includes('기본값') && s.source.includes('한국 표준시') && s.h >= 44 && s.offBottom <= s.vh && s.docOverflow <= 0, s);
        fs.mkdirSync(`${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp`, { recursive: true });
        await page.screenshot({ path: `${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp/whn-phone.png` }).catch(() => null);
        await click(page, 'work-hours-nudge-edit');
        await sleep(300);
        await page.click('[data-testid="work-hours-nudge-day-sat"] button');
        await sleep(300);
        const rowsOk = async () => page.evaluate(() => {
          const dlg = document.querySelector('[aria-modal="true"]');
          const rows = [...document.querySelectorAll('[data-testid^="work-hours-nudge-day-"]')];
          const bad = rows.filter((r) => { const k = [...r.children].map((c) => { const q = c.getBoundingClientRect(); return q.top + q.height / 2; }); return Math.max(...k) - Math.min(...k) > 6; /* 가운데 높이 — 높이 다른 칸(요일 버튼·«쉬는 날» 글)이 같은 줄인지 */ }).map((r) => r.dataset.testid);
          const over = rows.filter((r) => r.scrollWidth > r.clientWidth + 1 || r.getBoundingClientRect().right > dlg.getBoundingClientRect().right).map((r) => r.dataset.testid);
          return { n: rows.length, bad, over };
        });
        const ro = await rowsOk();
        push('② 편집기 펼침 · 폰 390 — 요일 7줄 모두 한 줄 · 창 밖으로 안 넘침', ro.n === 7 && ro.bad.length === 0 && ro.over.length === 0, ro);
        await page.setViewport({ ...PHONE, width: 360 });
        await sleep(400);
        const ro360 = await rowsOk();
        push('② 편집기 펼침 · 폰 360 — 요일 7줄 모두 한 줄 · 창 밖으로 안 넘침', ro360.n === 7 && ro360.bad.length === 0 && ro360.over.length === 0, ro360);
        await page.setViewport({ ...PHONE, width: 320 });
        await sleep(400);
        const ro320 = await rowsOk();
        push('② 편집기 펼침 · 폰 320 — 요일 7줄 모두 한 줄 · 창 밖으로 안 넘침', ro320.n === 7 && ro320.bad.length === 0 && ro320.over.length === 0, ro320);
        await page.setViewport({ ...PHONE, width: 360 });
        await sleep(300);
        // 양성 대조군 — 옛 CSS(감기기 + 시간 칸 120 기준)를 되살리면 판정이 빨강이어야 한다
        await page.evaluate(() => {
          const st = document.createElement('style'); st.id = 'whn-ctl';
          st.textContent = '[data-testid^="work-hours-nudge-day-"]{flex-wrap:wrap!important;gap:8px!important}[data-testid^="work-hours-nudge-day-"]>div{flex:0 1 120px!important;min-width:96px!important;max-width:none!important}';
          document.head.appendChild(st);
        });
        await sleep(300);
        const roCtl = await rowsOk();
        push('② 양성 대조군 — 옛 CSS 를 되살리면 «한 줄» 판정이 빨강', roCtl.bad.length > 0, roCtl);
        await page.evaluate(() => document.getElementById('whn-ctl')?.remove());
        await page.setViewport(PHONE);
        await sleep(300);
        const s2 = await sheetShown(page);
        await page.screenshot({ path: `${process.env.CLAUDE_JOB_DIR || '/tmp'}/tmp/whn-phone-edit.png` }).catch(() => null);
        push('② [바꾸기] → 토요일 켬 → 요약 «월–토» · 출처 문구 빠짐(바꾼 값) · 펼친 상태에서도 버튼 보임',
          !!s2 && s2.summary === '월–토 09:00–18:00' && !s2.source.includes('기본값') && s2.visible, s2);
        await click(page, 'work-hours-nudge-on');
        await sleep(1500);
        const r = await row(users.m1.id);
        const sc = schedOf(r);
        push('② [근무 시간에만 받기] → 행 enabled=1 · schedule = 화면 값(월~토 9~18 · 일 쉼)',
          !!r && r.enabled === 1 && ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].every((d) => JSON.stringify(sc[d]) === '[9,18]') && sc.sun === null,
          { enabled: r?.enabled, sc });
        const gone = await page.$('[data-testid="work-hours-nudge"]');
        await b.goto(page, '/dashboard');
        await fire(page);
        const again = await sheetShown(page, 2500);
        push('② 저장 뒤 창 닫힘 · 새로고침 후 다시 켜도 안 뜸', !gone && !again, { gone: !gone, again: !!again });
        // 설정 화면에 같은 값
        await b.goto(page, '/business/settings/notifications');
        await sleep(1500);
        const on = await page.evaluate(() => document.querySelector('[data-testid="work-hours-enabled"]')?.getAttribute('aria-checked'));
        push('② 설정 > 알림 «근무 시간에만» 스위치가 켜져 보인다', on === 'true', { on });
      } finally { await ctx.close().catch(() => {}); }
    }

    // ③ 언제든 받기 · ④ × 닫기
    for (const [tag, label, how] of [['m2', '③ [언제든 받기]', 'off'], ['m3', '④ × 닫기', 'x']]) {
      const { ctx, page } = await open(users[tag], PHONE);
      try {
        await fire(page);
        const s = await sheetShown(page);
        if (!s) { push(`${label} — 창이 안 떴다`, false, 'no sheet'); continue; }
        if (how === 'off') await click(page, 'work-hours-nudge-off');
        else await page.click('[aria-modal="true"] button[aria-label="close"]');
        await sleep(1500);
        const r = await row(users[tag].id);
        const sc = schedOf(r);
        await fire(page);
        const again = await sheetShown(page, 2500);
        push(`${label} → 행 enabled=0 · 추천 일정(월~금 9~18) · 다시 신호 → 안 뜸`,
          !!r && r.enabled === 0 && JSON.stringify(sc?.mon) === '[9,18]' && sc?.sat === null && !again, { enabled: r?.enabled, sc, again: !!again });
      } finally { await ctx.close().catch(() => {}); }
    }

    // ⑤ 안 뜨는 경우
    const negative = async (label, u, vp) => {
      const { ctx, page } = await open(u, vp);
      try {
        await fire(page);
        const s = await sheetShown(page, 3000);
        const r = await row(u.id);
        push(`⑤ ${label} → 안 뜸 · 행 안 생김`, !s && !r, { shown: !!s, row: !!r });
      } finally { await ctx.close().catch(() => {}); }
    };
    await negative('고객(client) 폰', clientU, PHONE);
    await negative('데스크탑 1440 웹', users.mDesk, DESKTOP);
    await negative('태블릿 820 웹', users.mTab, TABLET);
    {
      // 이미 행이 있는 사람 — m1 은 ② 에서 행이 생겼다
      const { ctx, page } = await open(users.m1, PHONE);
      try { await fire(page); const s = await sheetShown(page, 3000); push('⑤ 이미 행 있음(폰) → 안 뜸', !s, { shown: !!s }); } finally { await ctx.close().catch(() => {}); }
    }

    // ⑥ 아침 요약 스위치
    {
      const tok = await apiLogin(users.m4.email);
      const before = (await api(tok, 'GET', `/api/notifications/prefs?business_id=${biz.id}`)).data?.matrix?.daily_brief;
      const { ctx, page } = await open(users.m4, PHONE);
      try {
        await fire(page);
        const s = await sheetShown(page);
        const shown = await page.evaluate(() => document.querySelector('[data-testid="work-hours-nudge-brief"]')?.getAttribute('aria-checked'));
        await click(page, 'work-hours-nudge-brief');
        const wasOn = !!(before && (before.inbox || before.push));
        // 저장은 종·푸시 두 번 차례로 — 둘 다 착지할 때까지 최대 6초 기다린다
        let after = null;
        for (let i = 0; i < 24; i++) {
          await sleep(250);
          after = (await api(tok, 'GET', `/api/notifications/prefs?business_id=${biz.id}`)).data?.matrix?.daily_brief;
          if (after && after.inbox === !wasOn && after.push === !wasOn) break;
        }
        push('⑥ 아침 요약 — 창 값 = 서버 값 · 누르면 종·푸시 둘 다 뒤집힘',
          !!s && shown === String(wasOn) && !!after && after.inbox === !wasOn && after.push === !wasOn, { before, shown, after });
        const r = await row(users.m4.id);
        push('⑥ 아침 요약만 바꾸면 근무 시간 행은 아직 없음(창 열린 채)', !r, { row: !!r });
      } finally { await ctx.close().catch(() => {}); }
    }

    // ⑦ 요일 0개
    {
      const { ctx, page } = await open(users.m5, PHONE);
      try {
        await fire(page);
        await sheetShown(page);
        await click(page, 'work-hours-nudge-edit');
        await sleep(300);
        for (const d of ['mon', 'tue', 'wed', 'thu', 'fri']) { await page.click(`[data-testid="work-hours-nudge-day-${d}"] button`); await sleep(120); }
        const st = await page.evaluate(() => ({
          disabled: document.querySelector('[data-testid="work-hours-nudge-on"]')?.disabled,
          reason: [...document.querySelectorAll('[aria-modal="true"] [role="alert"]')].map((e) => e.textContent).join('|'),
          times: (document.querySelector('[aria-modal="true"]').textContent.match(/근무 요일을 하루 이상/g) || []).length,
          summary: document.querySelector('[data-testid="work-hours-nudge-summary"]')?.textContent || '',
          seen: (() => { const e = document.querySelector('[data-testid="work-hours-nudge-noday"]'); if (!e) return false; const q = e.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!h && e.contains(h); })(),
        }));
        push('⑦ 요일 0개(편집기 펼침) → 주 버튼 비활성 + 이유 한 번·버튼 위에 보임 · 요약 «쉬는 날만»', st.disabled === true && st.reason.includes('근무 요일을 하루 이상') && st.times === 1 && st.seen && st.summary === '쉬는 날만 있어요', st);
      } finally { await ctx.close().catch(() => {}); }
    }

    // ⑧ 저장 실패
    {
      const { ctx, page } = await open(users.m6, PHONE);
      try {
        await page.setRequestInterception(true);
        page.on('request', (req) => {
          if (req.method() === 'PUT' && req.url().includes('/api/notifications/work-hours')) req.respond({ status: 500, contentType: 'application/json', body: '{"success":false,"message":"server_error"}' });
          else req.continue();
        });
        await fire(page);
        await sheetShown(page);
        await click(page, 'work-hours-nudge-edit');   // 펼친 상태 — 본문 아래가 스크롤 밖일 때도 오류가 보여야 한다
        await sleep(300);
        await click(page, 'work-hours-nudge-on');
        await sleep(1200);
        const st = await page.evaluate(() => {
          const e = document.querySelector('[data-testid="work-hours-nudge-err"]');
          let seen = false;
          if (e) { const q = e.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); seen = !!h && e.contains(h); }
          return { open: !!document.querySelector('[data-testid="work-hours-nudge"]'), err: e?.textContent || '', seen };
        });
        const r = await row(users.m6.id);
        push('⑧ 저장 실패(500 · 편집기 펼침) → 창 유지 + 오류 줄 보임(elementFromPoint) · 행 없음', st.open && st.err.includes('저장하지 못했어요') && st.seen && !r, { ...st, row: !!r });
      } finally { await ctx.close().catch(() => {}); }
    }

    // ⑨ 회사 근무 시간
    {
      await M.Business.update({ work_hours: { mon: [10, 19], tue: [10, 19], wed: [10, 19], thu: [10, 19], fri: [10, 19], sat: null, sun: null } }, { where: { id: biz.id } });
      const { ctx, page } = await open(users.mWs, PHONE);
      try {
        await fire(page);
        const s = await sheetShown(page);
        push('⑨ 회사 근무 시간 있음 → 월–금 10:00–19:00 · «회사 근무 시간 기준»', !!s && s.summary === '월–금 10:00–19:00' && s.source.includes('회사 근무 시간 기준'), s);
      } finally { await ctx.close().catch(() => {}); }
    }
  } catch (e) {
    push('오류', false, String(e && e.stack || e).slice(0, 400));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (made.users.length) {
      await M.NotificationWorkHours.destroy({ where: { user_id: made.users } }).catch((e) => console.warn('cleanup wh', e.message));
      await sequelize.query('DELETE FROM notification_prefs WHERE user_id IN (?)', { replacements: [made.users] }).catch((e) => console.warn('cleanup prefs', e.message));
      await M.RefreshToken.destroy({ where: { user_id: made.users } }).catch(() => {});
    }
    if (made.clients.length) await M.Client.destroy({ where: { id: made.clients }, force: true }).catch((e) => console.warn('cleanup client', e.message));
    if (made.biz) {
      await sequelize.query('UPDATE users SET active_business_id = NULL WHERE id IN (?)', { replacements: [made.users] }).catch(() => {});
      await M.BusinessMember.unscoped().destroy({ where: { id: made.members } }).catch((e) => console.warn('cleanup bm', e.message));
      // 감사 행을 먼저 — 워크스페이스를 지우면 FK(SET NULL)가 business_id 를 비워 health-check [retention] 고아 행이 된다(2026-12-15)
      await sequelize.query('DELETE FROM audit_logs WHERE business_id = ?', { replacements: [made.biz] }).catch((e) => console.warn('cleanup audit', e.message));
      await M.Business.destroy({ where: { id: made.biz } }).catch((e) => console.warn('cleanup biz', e.message));
    }
    if (made.users.length) await M.User.destroy({ where: { id: made.users }, force: true }).catch((e) => console.warn('cleanup users', e.message));
  }
  return results;
}

module.exports = { name: '알림 켠 직후 근무 시간 권유(한 번) — 신호 문·대상·기록·아침 요약·실패 · 폰/태블릿/데스크탑', run };
