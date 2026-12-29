// 설정 › Cue «Cue 가 알아서 하는 일» — 역할별 서버 응답(대표·관리자·멤버·고객) · 예측 자동 채우기 스위치(실제 AI) · 화면 3폭.
// 실행: node scripts/e2e/cue-automations-canary.js [server|owner|member]  (없으면 셋 다 — 나누면 같이 돌릴 수 있다)   (docs/CUE_UNIFY_DESIGN.md 5-5) · 1회용 워크스페이스·계정
const PART = ['server', 'owner', 'member'].find((x) => process.argv.includes(x)); const on = (x) => !PART || PART === x;
if (PART !== 'server') require('./lib/mem-slot');
const path = require('path'); const b = PART === 'server' ? { sleep: (ms) => new Promise((r) => setTimeout(r, ms)) } : require('./lib/browser');
const B = path.resolve(__dirname, '../../dev-backend') + '/';
require(B + 'node_modules/dotenv').config({ path: B + '.env', quiet: true }); process.chdir(B);
const { sequelize } = require(B + 'config/database'); const M = require(B + 'models'); const bcrypt = require(B + 'node_modules/bcryptjs');
const { withTempBiz } = require(B + 'scripts/lib/tempBiz');
const API = 'http://127.0.0.1:3003'; const SHOT = process.env.SHOT_DIR;
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad += 1; console.log(c ? '✅' : '❌', n, c && !process.env.V ? '' : (typeof x === 'string' ? x : JSON.stringify(x))); };
const q = (s, r = []) => sequelize.query(s, { replacements: r }); const T = (s) => `[data-testid="${s}"]`;
const uids = []; let br;
(async () => {
  const [[ps]] = await q('SELECT terms_version t, privacy_version p FROM platform_settings LIMIT 1');
  const user = async (name, i) => {
    const cred = { email: `ca${i}-${Date.now()}@test.planq.kr`, password: `Ca!${Math.random().toString(36).slice(2)}9A` };
    const [id] = await q("INSERT INTO users (email,password_hash,name,username,platform_role,language,terms_version,terms_accepted_at,privacy_version,privacy_accepted_at,created_at,updated_at) VALUES (?,?,?,?,'user','ko',?,NOW(),?,NOW(),NOW(),NOW())", [cred.email, await bcrypt.hash(cred.password, 12), name, `ca${i}${Date.now()}`, ps.t, ps.p]);
    uids.push(id); return { id, cred };
  };
  await withTempBiz(async (make) => {
    const boss = await user('CA Owner', 1); const adm = await user('CA Admin', 2); const staff = await user('CA Staff', 3); const cust = await user('CA Client', 4);
    const z = await make({ plan: 'basic' }); const id = z.id;
    await q('UPDATE business_members SET user_id=? WHERE business_id=?', [boss.id, id]); await q('UPDATE businesses SET owner_id=? WHERE id=?', [boss.id, id]);
    for (const [u, role] of [[adm, 'admin'], [staff, 'member']]) await M.BusinessMember.create({ business_id: id, user_id: u.id, role });
    const client = await M.Client.create({ business_id: id, user_id: cust.id, display_name: 'CA 고객사', status: 'active' });
    const hidden = await M.Project.create({ business_id: id, name: 'CA 숨은 프로젝트', visibility: 'members', owner_user_id: boss.id });
    const room = async (a, people) => {
      const c = await M.Conversation.create({ business_id: id, status: 'active', channel_type: 'customer', cue_enabled: true, auto_extract_enabled: true, ...a });
      for (const [u, role] of people) await q("INSERT INTO conversation_participants (conversation_id,user_id,role,is_viewer,joined_at,created_at) VALUES (?,?,?,0,NOW(),NOW())", [c.id, u.id, role]);
      return c.id;
    };
    const A = await room({ title: 'CA 멤버가 있는 고객 방 — 이름이 아주아주 길어서 줄이 바뀌어야 하는 방', client_id: client.id, cue_reply_mode: 'draft', translation_enabled: true, translation_languages: ['ko', 'en'] }, [[staff, 'member'], [cust, 'client']]);
    const X = await room({ title: 'CA 남의 고객 방', client_id: client.id }, [[boss, 'owner']]);
    const S = await room({ title: 'CA 사적 방', channel_type: 'internal', cue_enabled: false }, [[adm, 'member']]);
    const H = await room({ title: 'CA 숨은 프로젝트 방', project_id: hidden.id }, [[staff, 'member']]);
    const mail = (owner, scope, email) => M.EmailAccount.create({ business_id: id, email, imap_host: 'x', imap_username: 'x', is_active: true, owner_user_id: owner, auto_extract_scope: scope });
    await mail(null, 'reply_needed', 'team@ca.test'); await mail(boss.id, 'recommended', 'boss@ca.test'); await mail(staff.id, 'off', 'staff@ca.test');

    const tok = {};
    for (const [k, u] of Object.entries({ boss, adm, staff, cust })) {
      const j = await (await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(u.cred) })).json();
      tok[k] = j.data?.accessToken || j.data?.access_token || j.data?.token; if (!tok[k]) throw new Error(`login ${k} ${JSON.stringify(j).slice(0, 200)}`);
    }
    const call = async (who, method, url, body) => {
      const r = await fetch(API + url, { method, headers: { Authorization: `Bearer ${tok[who]}`, 'Content-Type': 'application/json', 'X-Workspace-Id': String(id) }, body: body && JSON.stringify(body) });
      const raw = await r.text(); let j = {}; try { j = JSON.parse(raw); } catch { /* 본문 없음 */ } return { s: r.status, d: j.data, raw };
    };
    const base = `/api/businesses/${id}/cue`; const rooms = (who, kind) => call(who, 'GET', `${base}/automations/rooms?kind=${kind}`);
    const ids = (r) => (r.d?.rooms || []).map((x) => x.id).sort((x, y) => x - y).join();
    const want = (...l) => l.sort((x, y) => x - y).join();

    // ── 서버: 역할 ──
    if (on('server')) {
    const o = await call('boss', 'GET', `${base}/automations`); const s = await call('staff', 'GET', `${base}/automations`);
    ok('대표 표', o.s === 200 && o.d.can_manage === true && o.d.reply.rooms_on === 3 && o.d.extract.rooms_on === 4 && o.d.translation.rooms_on === 1 && o.d.mail.accounts_on === 2 && o.d.estimate.on === true, o.raw);
    ok('멤버 표 — can_manage false · 남의 개인 메일함은 안 셈', s.s === 200 && s.d.can_manage === false && s.d.mail.accounts_on === 1, s.raw);
    ok('관리자 표 — can_manage false', (await call('adm', 'GET', `${base}/automations`)).d?.can_manage === false);
    for (const u of [`${base}`, `${base}/automations`, `${base}/automations/rooms?kind=extract`]) ok(`고객 403 ${u.slice(-22)}`, (await call('cust', 'GET', u)).s === 403);
    ok('고객 PUT 403', (await call('cust', 'PUT', base, { auto_estimate: false })).s === 403);
    for (const who of ['adm', 'staff']) for (const body of [{ auto_estimate: false }, { mode: 'draft' }, { paused: true }]) ok(`${who} PUT ${JSON.stringify(body)} 403`, (await call(who, 'PUT', base, body)).s === 403);
    ok('멤버 질문 분석 스위치 403', (await call('staff', 'PUT', `/api/businesses/${id}/settings`, { cue_analysis: { topics: false } })).s === 403);
    const kc = await call('boss', 'POST', `${base}-knowledge`, { kind: 'custom', title: 'CA 지식', body: 'CA 지식 본문' });
    const kid = kc.d?.id || kc.d?.card?.id;
    ok('멤버 지식 바꾸기·지우기 403', !!kid && (await call('staff', 'PUT', `${base}-knowledge/${kid}`, { status: 'rejected' })).s === 403 && (await call('staff', 'DELETE', `${base}-knowledge/${kid}`)).s === 403, kc.raw);
    ok('잘못된 kind 400', (await rooms('boss', 'zzz')).s === 400); ok('auto_estimate 문자열 400', (await call('boss', 'PUT', base, { auto_estimate: 'no' })).s === 400);
    // ── 서버: 방 목록 ──
    let r = await rooms('boss', 'extract'); ok('대표 추출 — 사적 방은 개수만', ids(r) === want(A, X, H) && r.d.others === 1 && !r.raw.includes('사적'), r.raw);
    r = await rooms('staff', 'extract'); ok('멤버 추출 — 들어간 방만, 숨은 프로젝트 방은 개수만', ids(r) === want(A) && r.d.others === 3 && !/남의|사적|숨은/.test(r.raw), r.raw);
    r = await rooms('staff', 'reply'); ok('멤버 답변 — 들어간 고객 방, 숨은 프로젝트 이름은 안 실림', ids(r) === want(A, H) && r.d.others === 1 && r.d.rooms.every((x) => !x.project_name) && r.d.rooms.find((x) => x.id === A).room_mode === 'draft', r.raw);
    // 목록에 실린 방은 정말 바꿀 수 있고, 개수만 준 방은 정말 못 바꾸는가
    ok('실린 방 저장 200', (await call('staff', 'PATCH', `/api/projects/conversations/${A}`, { auto_extract_enabled: true })).s === 200);
    ok('개수만 준 숨은 프로젝트 방 저장 403', (await call('staff', 'PATCH', `/api/projects/conversations/${H}`, { auto_extract_enabled: false })).s === 403);
    ok('개수만 준 남의 방·사적 방 저장 거절', [403, 404].includes((await call('staff', 'PATCH', `/api/projects/conversations/${X}`, { auto_extract_enabled: false })).s) && [403, 404].includes((await call('boss', 'PATCH', `/api/projects/conversations/${S}`, { auto_extract_enabled: false })).s));

    // ── 예측 자동 채우기(실제 AI) ──
    await q("UPDATE businesses SET permissions=JSON_MERGE_PATCH(COALESCE(permissions,JSON_OBJECT()),JSON_OBJECT('financial','pm')) WHERE id=?", [id]);
    const mk = async (title, extra = {}) => (await call('boss', 'POST', '/api/tasks', { business_id: id, title, assignee_id: boss.id, ...extra })).d?.id;
    const est = async (tid) => { const [[t]] = await q('SELECT estimated_hours h,(SELECT COUNT(*) FROM task_estimations WHERE task_id=tasks.id) n FROM tasks WHERE id=?', [tid]); return { h: Number(t.h) || 0, n: Number(t.n) }; };
    const wait = async (tid, ms) => { for (let i = 0; i < ms / 500; i += 1) { const e = await est(tid); if (e.h) return e; await b.sleep(500); } return est(tid); };
    const off = await call('boss', 'PUT', base, { auto_estimate: false });
    ok('끄기 저장 → 다시 읽기 · 다른 설정 보존', off.d?.auto_estimate === false && (await call('boss', 'GET', `${base}/automations`)).d.estimate.on === false && (await M.Business.findByPk(id)).permissions.financial === 'pm', off.raw);
    const t0 = await mk('회사 소개서 10쪽 디자인 시안 만들기'); const e0 = await wait(t0, 15000); ok('끄면 새 업무가 비어 있음', !!t0 && e0.h === 0 && e0.n === 0, e0);
    await call('boss', 'PUT', base, { auto_estimate: true });
    const t1 = await mk('회사 소개서 10쪽 디자인 시안 만들기'); const e1 = await wait(t1, 40000); ok('켜면 채워짐', e1.h > 0 && e1.n === 1, e1);
    const [[al]] = await q("SELECT COUNT(*) n FROM audit_logs WHERE business_id=? AND action='cue.auto_estimate'", [id]); ok('감사 기록 2건', Number(al.n) === 2, al);
    for (const paused of [true, false]) { await call('boss', 'PUT', base, { paused }); await b.sleep(500); }   // 감사는 응답 뒤에 써진다
    const [ps2] = await q("SELECT action FROM audit_logs WHERE business_id=? AND action IN ('cue.pause','cue.resume') ORDER BY id", [id]); ok('일시정지·다시 켬이 제 이름으로 남음', ps2.map((x) => x.action).join() === 'cue.pause,cue.resume', ps2);

    }
    // ── 화면 ──
    const errs = [];
    const screen = async (u, fn) => {
      const L = await b.launch(); br = L.browser; const p = L.page; p.on('pageerror', (e) => errs.push(e.message));
      await p.setViewport({ width: 1440, height: 900 }); await b.login(p, u.cred); await b.setDeviceWorkspace(p, u.id, id);
      try { await fn(p); } finally { await br.close().catch(() => {}); br = null; }
    };
    const VPS = [['폰', 375, 740, true], ['태블릿', 820, 1180, true], ['컴퓨터', 1440, 900, false]];
    const ROWS = ['reply', 'extract', 'mail', 'translation', 'info', 'estimate', 'card', 'note', 'index', 'learn'];
    const look = (p, sel) => p.evaluate((x) => { const e = [...document.querySelectorAll(x)].find((n) => n.getClientRects().length) || null; /* 뒤에 열린 탭의 같은 것은 건너뛴다 */ if (!e) return null; e.scrollIntoView({ block: 'center' }); const c = e.getBoundingClientRect(); const h = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2); return { on: c.width > 0 && c.height > 0 && c.left >= -1 && c.right <= innerWidth + 1 && (e.contains(h) || !!h?.contains(e)), t: e.innerText, over: document.documentElement.scrollWidth - innerWidth }; }, sel);
    const click = (p, sel) => p.evaluate((x) => { const e = [...document.querySelectorAll(x)].find((n) => n.getClientRects().length) || null; /* 뒤에 열린 탭의 같은 것은 건너뛴다 */ e.scrollIntoView({ block: 'center' }); e.click(); }, sel);
    const open = async (p, lang, u) => { await q('UPDATE users SET language=? WHERE id=?', [lang, u.id]); await p.evaluate((l) => localStorage.setItem('i18nextLng', l), lang); await b.goto(p, '/business/settings/cue?view=auto'); await p.reload({ waitUntil: 'networkidle2' }).catch(() => {}); await p.waitForSelector(T('cue-auto-row-learn'), { timeout: 25000 }); await b.sleep(700); };
    const table = async (p, u, who) => {
      for (const lang of ['ko', 'en']) for (const [nm, w, h, m] of VPS) {
        await p.setViewport({ width: w, height: h, isMobile: m, hasTouch: m }); await open(p, lang, u);
        const top = await p.evaluate((x) => Math.round(document.querySelector(x).getBoundingClientRect().top), T('cue-automations'));
        const l = []; for (const k of ROWS) l.push(await look(p, T(`cue-auto-row-${k}`)));
        const txt = l.map((x) => x?.t).join('\n');
        ok(`${who} ${lang} ${nm} 열 줄이 보이고 안 넘침`, l.every((x) => x && x.on && x.over <= 0), l.map((x) => x && [x.on, x.over]));
        ok(`${who} ${lang} ${nm} 문구`, !/cueAuto\.|cueCost|\{\{|undefined|NaN/.test(txt) && (lang === 'ko' ? /답마다 Cue 1회/.test(txt) && /하루 20통/.test(txt) && /음성 기록 시간에 포함/.test(txt) : !/[가-힣]/.test(txt) && /1 Cue per reply/.test(txt)), txt);
        if (who === '대표') ok(`${lang} ${nm} 링크로 오면 표가 보인다`, top >= 0 && top < h, top);
        if (SHOT) { await p.evaluate((x) => document.querySelector(x).scrollIntoView({ block: 'start' }), T('cue-automations')); await b.sleep(200); await p.screenshot({ path: `${SHOT}/ca-${who === '대표' ? 'owner' : 'member'}-${lang}-${w}.png` }); }
      }
    };
    if (on('owner')) await screen(boss, async (p) => {
      const t1 = (await call('boss', 'POST', '/api/tasks', { business_id: id, title: '[확인용] 회사 소개서 시안', assignee_id: boss.id })).d.id;   // 뒤에서 Cue 가 채운다
      await table(p, boss, '대표'); await open(p, 'ko', boss);
      await click(p, T('cue-auto-view-extract')); await p.waitForSelector(T(`cue-auto-room-extract-${X}`), { timeout: 10000 });
      ok('대표 — 사적 방은 개수 문장만', /1개/.test((await look(p, T('cue-auto-others-extract')))?.t || ''), await look(p, T('cue-auto-others-extract')));
      await click(p, T(`cue-auto-room-extract-${X}`)); await b.sleep(1500);
      const g = async (c) => (await M.Conversation.findByPk(X)).get(c);
      ok('방 스위치 끄기 저장 · 개수 줄어듦', !(await g('auto_extract_enabled')) && /3개/.test((await look(p, T('cue-auto-row-extract'))).t), await look(p, T('cue-auto-row-extract')));
      await click(p, T(`cue-auto-room-extract-${X}`)); await b.sleep(1500); ok('다시 켜기', !!(await g('auto_extract_enabled')));
      await click(p, T('cue-auto-view-reply')); await p.waitForSelector(T(`cue-auto-room-reply-${A}`), { timeout: 10000 });
      const ga = async () => { const c = await M.Conversation.findByPk(A); return `${!!c.cue_enabled}/${c.cue_reply_mode}`; };
      await click(p, T(`cue-auto-room-reply-${A}`)); await b.sleep(1500); const r1 = await ga(); await click(p, T(`cue-auto-room-reply-${A}`)); await b.sleep(1500); const r2 = await ga();
      ok('답변 방 끄고 다시 켜면 «초안만» 으로 돌아옴', r1.startsWith('false') && r2 === 'true/draft', `${r1} → ${r2}`);
      await click(p, T('cue-auto-view-translation')); await p.waitForSelector(T(`cue-auto-room-translation-${A}`), { timeout: 10000 });
      await click(p, T(`cue-auto-room-translation-${A}`)); await b.sleep(1500); await click(p, T(`cue-auto-room-translation-${A}`)); await b.sleep(1500);
      const tr = await M.Conversation.findByPk(A); ok('번역 끄고 켜도 언어 유지', tr.translation_enabled && [].concat(tr.translation_languages).join() === 'ko,en', tr.translation_languages);
      await click(p, T('cue-auto-estimate')); await b.sleep(1500); ok('예측 스위치 끄기 저장', (await call('boss', 'GET', `${base}/automations`)).d.estimate.on === false);
      await click(p, T('cue-auto-estimate')); await b.sleep(1500); ok('예측 스위치 켜기 저장', (await call('boss', 'GET', `${base}/automations`)).d.estimate.on === true);
      for (const [nm, w, h, m] of VPS) {
        await p.setViewport({ width: w, height: h, isMobile: m, hasTouch: m }); await b.goto(p, `/tasks?task=${t1}`); await p.waitForSelector(T('cue-estimate-mark'), { timeout: 25000 }).catch(() => {}); await b.sleep(500);
        if (m) await p.evaluate(() => [...document.querySelectorAll('button')].find((e) => /펼치기/.test(e.innerText))?.click()); await b.sleep(400);   // 폰은 상세 정보가 접혀 있다
        const mk1 = await look(p, T('cue-estimate-mark')); ok(`${nm} 값 옆 «Cue 예측» 표지`, mk1?.on && /Cue 예측/.test(mk1.t) && mk1.over <= 0, mk1);
        if (SHOT) await p.screenshot({ path: `${SHOT}/ca-mark-${w}.png` });
      }
    });
    if (on('server')) {
      // 직접 입력하면 «Cue 예측» 이 풀린다(값의 출처가 사람)
      const tid = (await call('boss', 'POST', '/api/tasks', { business_id: id, title: '회의록 정리', assignee_id: boss.id })).d.id;
      for (let i = 0; i < 60 && !(await call('boss', 'GET', `/api/tasks/${tid}/detail`)).d?.latest_estimation_source; i += 1) await b.sleep(500);
      const s1 = (await call('boss', 'GET', `/api/tasks/${tid}/detail`)).d?.latest_estimation_source; await call('boss', 'PATCH', `/api/tasks/${tid}/time`, { estimated_hours: 7 });
      const d2 = (await call('boss', 'GET', `/api/tasks/${tid}/detail`)).d; ok('Cue 가 채운 값 → 직접 입력하면 표지 풀림', s1 === 'ai' && d2.latest_estimation_source === 'user' && Number(d2.estimated_hours) === 7, [s1, d2?.latest_estimation_source, d2?.estimated_hours]);
    }
    if (on('member')) await screen(staff, async (p) => {
      await table(p, staff, '멤버'); await open(p, 'ko', staff);
      const body = await p.evaluate(() => document.body.innerText);
      ok('멤버 — 답 방식·지식·질문 분석·사용량 칸이 없다', !(await p.$('#cue-reply-mode')) && !(await p.$(T('cue-usage-line'))) && !(await p.$(T('cue-knowledge-add-open'))) && !(await p.$(T('cue-analysis-policy'))) && !/관리자만/.test(body));
      ok('멤버 — 예측은 읽기만 · 내 Cue 기억은 있음', !(await p.$(T('cue-auto-estimate'))) && !!(await p.$(T('cue-auto-estimate-state'))) && !!(await p.$(T('cue-my-memory'))));
      ok('멤버 — 사이드바에 Cue 설정', await p.evaluate(() => !!document.querySelector('a[href="/business/settings/cue"]')));
      await click(p, T('cue-auto-view-extract')); await p.waitForSelector(T(`cue-auto-room-extract-${A}`), { timeout: 10000 });
      ok('멤버 — 방 하나 + 개수 3', !(await p.$(T(`cue-auto-room-extract-${X}`))) && /3개/.test((await look(p, T('cue-auto-others-extract'))).t));
      await click(p, T(`cue-auto-room-extract-${A}`)); await b.sleep(1500); ok('멤버 — 자기 방 끄기 저장', !(await M.Conversation.findByPk(A)).auto_extract_enabled);
      await b.goto(p, '/business/settings/mail-accounts?scope=personal'); await b.sleep(2500); ok('메일함 스위치 옆 링크', !!(await p.$(T('cue-automations-link'))));
      await b.goto(p, `/talk?conv=${A}`); await p.waitForSelector(T('chat-open-settings'), { timeout: 20000 }).catch(() => {}); await click(p, T('chat-open-settings')); await b.sleep(1500);
      const lk = await look(p, T('cue-automations-link')); if (SHOT) await p.screenshot({ path: `${SHOT}/ca-chat.png` }); ok('채팅 설정 옆 링크가 보인다', lk?.on && /전체 보기/.test(lk.t), lk);
      await click(p, T('cue-automations-link')); await p.waitForFunction(() => location.search === '?view=auto', { timeout: 15000 }).catch(() => {}); await b.sleep(800); const at = await p.evaluate((x) => { const e = [...document.querySelectorAll(x)].find((n) => n.getClientRects().length); return e ? Math.round(e.getBoundingClientRect().top) : -1; }, T('cue-automations')); ok('누르면 표로 간다', p.url().endsWith('/business/settings/cue?view=auto') && at >= 0 && at < 900, [p.url(), at]);
      await b.goto(p, '/notes'); for (const x of ['qnote-new', 'qnote-new-online']) { await p.waitForSelector(T(x), { timeout: 15000 }).catch(() => {}); await click(p, T(x)); await b.sleep(900); }
      await p.evaluate(() => { const h = document.querySelector('[data-testid="qnote-card-translate"] button[aria-expanded="false"]'); h?.click(); }); await b.sleep(400);
      const ln = await look(p, T('cue-automations-link')); if (SHOT) await p.screenshot({ path: `${SHOT}/ca-note.png` }); ok('노트 번역 스위치 옆 링크가 보인다', ln?.on, ln);
    });
    ok('화면 오류 0', !errs.length, errs.join(' | '));
  });
})().catch((e) => { bad += 1; console.error(e); }).finally(async () => {
  if (br) await br.close().catch(() => {});
  for (const u of uids) await q('DELETE FROM conversation_participants WHERE user_id=?', [u]);   // 방은 1회용 워크스페이스와 함께 지워졌다
  for (const u of uids) await q('DELETE FROM users WHERE id=?', [u]).catch((e) => console.warn('정리 실패', u, e.message));
  console.log(bad ? `FAIL ${bad}` : 'PASS'); process.exit(bad ? 1 : 0);
});
