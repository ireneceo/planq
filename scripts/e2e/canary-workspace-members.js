// canary-workspace-members — 공개 페이지 «멤버 소개» 가 **대표 스위치 ∧ 본인이 올린 명함** 일 때만 보이는가 (2026-12-23)
//   설계 docs/WORKSPACE_PUBLIC_PAGE_DESIGN.md §12. 같이 재는 것: 창구 재확인(다른 기기)에도 개인 주소를 준다.
//   서버 — 네 문 기본 [] · 스위치만/동의만 0명 · 둘 다 1명 · 키 정확히 8개 · 연락처 0 · 조건을 하나씩 뒤집으면 빠짐 ·
//          남의 명함·대표가 대신·꺼진 곳 올리기 거절 · 다른 scope 404 · 생성 HTML·공개 응답에 이름 0 · 기본 명함 바꿔도 불변
//   화면 — 창구·공개 주소·설정·내 명함(확인 창)에서 그려지는가(3폭) · 가로 스크롤 없음. 대조군: 스위치를 끄면 구역이 사라지는가
// ★ 만든 명함·링크·방은 끝에서 지우고, 스위치·올린 명함·기본 명함은 원래 값으로 되돌린다.
const { launch, login, sleep, BASE } = require('./lib/browser');
const fs = require('fs');

const API = process.env.E2E_API || 'http://localhost:3003';
const WS = 6; const SLUG = 'planq-test';
const PW = 'Test1234!';
const KEYS = 'card_token,department,has_photo,intro,job_title,name,name_en,photo_ver';
const TAG = `멤버검사${Date.now().toString(36)}`;
const VPS = [[375, 667], [768, 1024], [1440, 900]];

async function run() {
  process.chdir('/opt/planq/dev-backend');
  require('/opt/planq/dev-backend/node_modules/dotenv').config({ quiet: true });
  const M = require('/opt/planq/dev-backend/models');
  const gl = require('/opt/planq/dev-backend/services/guest_link');
  const { sequelize } = require('/opt/planq/dev-backend/config/database');
  // ★ 멤버 행은 unscoped 로 만진다 — 기본 스코프가 빠진 멤버를 걸러 «되돌리기» 가 0행이 된다(만들 때 실제로 시험 멤버를 빠진 채 남겼다)
  const BM = M.BusinessMember.unscoped();
  const results = []; let bad = 0; let n = 0;
  const ok = (c, name, extra = '') => { n += 1; if (!c) bad += 1; results.push({ name, fail: c ? 0 : 1, hasCanary: true, details: [c ? '' : String(extra)] }); console.log(`  ${c ? '✓' : '✗'} ${name}${c ? '' : ` ${extra}`}`); };
  const toks = {};
  const call = async (who, path, method = 'GET', body) => {
    if (who && !toks[who]) {
      const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${who}@test.planq.kr`, password: PW }) });
      const j = await r.json(); toks[who] = j.data && (j.data.token || j.data.accessToken);
      if (!toks[who]) throw new Error(`로그인 실패 ${who} ${r.status}`);
    }
    const r = await fetch(`${API}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${toks[who]}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch { /* */ }
    return { status: r.status, j, text, headers: r.headers };
  };
  const uid = async (who) => (await M.User.findOne({ where: { email: `${who}@test.planq.kr` }, attributes: ['id'] })).id;
  const [oId, mId] = [await uid('owner'), await uid('member1')];
  const row = (u) => BM.findOne({ where: { business_id: WS, user_id: u } });
  const before = {}; for (const u of [oId, mId]) { const r = await row(u); before[u] = { public_card_id: r.public_card_id, public_card_at: r.public_card_at, default_card_id: r.default_card_id, removed_at: r.removed_at }; }
  const others = await BM.findAll({ where: { business_id: WS }, attributes: ['id', 'public_card_id', 'public_card_at'] });
  const othersBefore = others.map((r) => [r.id, r.public_card_id, r.public_card_at]);
  const swBefore = (await call('owner', `/api/businesses/${WS}/customer-entry`)).j.data.customer_entry.show_members === true;
  const sw = (v) => call('owner', `/api/businesses/${WS}/customer-entry`, 'PUT', { show_members: v });
  const cards = []; const linkIds = []; const roomIds = []; let browser = null;
  try {
    await BM.update({ public_card_id: null, public_card_at: null }, { where: { business_id: WS } });
    // 창구 공유 링크(있는 것) · 대화방 링크(다른 scope)
    const shared = await M.GuestLink.findOne({ where: { business_id: WS, scope: 'workspace', kind: 'shared', revoked_at: null } });
    if (!shared) throw new Error('ws6 창구 링크가 없다');
    const tok = gl.urlForSharedLink(shared).split('/g/')[1];
    const doors = { guest: [null, `/api/guest/${tok}/members`], public: [null, `/api/public/workspaces/${SLUG}/members`], client: ['client', `/api/client-home/${WS}/members`], settings: ['owner', `/api/businesses/${WS}/customer-entry/members`] };
    const names = async () => { const out = {}; for (const [k, [w, p]] of Object.entries(doors)) { const r = await call(w, p); out[k] = r.status === 200 ? r.j.data.items.map((x) => x.name).join('|') : `HTTP${r.status}`; } return out; };
    const all = async (want, label) => { const o = await names(); ok(Object.values(o).every((v) => v === want), label, JSON.stringify(o)); };

    await sw(false);
    await all('', '기본(스위치 꺼짐·아무도 안 올림) — 네 문 모두 0명');
    const mk = async (who, name) => {
      const c = (await call(who, '/api/name-cards', 'POST', { label: TAG, source_business_id: WS })).j.data; cards.push([who, c.id]);
      const p = await call(who, `/api/name-cards/${c.id}`, 'PATCH', { name, job_title: '팀장', department: '디자인', intro: '브랜드를 만듭니다', mobile: '010-7777-1234', email: 'leak-check@example.com', is_public: true });
      if (p.status !== 200 || !p.j.data.link_open) throw new Error(`명함 준비 실패 ${p.status} ${p.text.slice(0, 200)}`);
      return p.j.data;
    };
    const mc = await mk('member1', `${TAG}멤버`); const oc = await mk('owner', `${TAG}대표`);
    const MN = `${TAG}멤버`; const ON = `${TAG}대표`;
    const put = (who, id, ws = WS) => call(who, `/api/name-cards/${id}/workspace-public`, 'PUT', { business_id: ws });
    const del = (who, id) => call(who, `/api/name-cards/${id}/workspace-public?business_id=${WS}`, 'DELETE');

    let r = await put('member1', mc.id); ok(r.status === 400 && /members_off/.test(r.text), '대표가 안 켠 곳에는 못 올린다', `${r.status} ${r.text.slice(0, 120)}`);
    await sw(true); await all('', '스위치만 켜면 0명');
    r = await put('owner', mc.id); ok([403, 404].includes(r.status), '대표도 남의 명함은 못 올린다', String(r.status));
    r = await put('member1', mc.id, 7); ok([400, 403].includes(r.status) && (await BM.count({ where: { business_id: 7, public_card_id: mc.id } })) === 0, '멤버가 아닌 워크스페이스에는 못 올린다', String(r.status));
    r = await put('member1', mc.id); ok(r.status === 200 && r.j.data.public_for.includes(WS), '본인이 올린다 → public_for', r.text.slice(0, 160));
    r = await call('member1', '/api/name-cards'); ok(r.j.data.find((c) => c.id === mc.id).public_for.includes(WS), '내 명함 목록에도 표시');
    await all(MN, '둘 다면 네 문 모두 1명');
    const g = await call(null, doors.guest[1]);
    ok(Object.keys(g.j.data.items[0]).sort().join(',') === KEYS, '응답 키 정확히 8개', Object.keys(g.j.data.items[0]).join(','));
    ok(!/010-7777|leak-check|user_id|business_id|consented/.test(g.text), '전화·이메일·id 0건', g.text.slice(0, 200));
    ok(/no-store/.test(g.headers.get('cache-control') || '') && /noindex/.test(g.headers.get('x-robots-tag') || ''), 'no-store + noindex');
    await put('owner', oc.id); await all(`${ON}|${MN}`, '대표가 먼저, 멤버가 다음');
    await sw(false); await all('', '대표가 끄면 전원 빠짐');
    r = await call('owner', doors.settings[1]); ok(r.j.data.consented === 2, '설정에는 올린 사람 수가 남는다', r.text.slice(0, 120));
    await sw(true); await del('owner', oc.id); await all(MN, '본인이 내리면 그 사람만 빠짐');
    r = await call('client', doors.settings[1]); ok(r.status === 403, '고객은 설정 문 403', String(r.status));
    r = await call('member1', `/api/businesses/${WS}/customer-entry`, 'PUT', { show_members: false }); ok(r.status === 403, '멤버는 스위치를 못 끈다', String(r.status));

    // 하나씩 뒤집기
    await call('member1', `/api/name-cards/${mc.id}`, 'PATCH', { is_public: false }); await all('', '명함 공개를 끄면 빠짐');
    r = await put('member1', mc.id); ok(r.status === 400 && /card_not_public/.test(r.text), '닫힌 명함은 못 올린다', r.text.slice(0, 120));
    await call('member1', `/api/name-cards/${mc.id}`, 'PATCH', { is_public: true }); await all(MN, '명함 공개를 다시 켜면 다시 보임');
    await BM.update({ removed_at: new Date() }, { where: { business_id: WS, user_id: mId } }); await all('', '빠진 멤버는 빠짐');
    await BM.update({ removed_at: null }, { where: { business_id: WS, user_id: mId } }); await all(MN, '되돌리면 다시 보임');
    await BM.update({ public_card_id: oc.id }, { where: { business_id: WS, user_id: mId } }); await all('', '남의 명함이 걸려 있으면 안 보임');
    await BM.update({ public_card_id: mc.id, default_card_id: null }, { where: { business_id: WS, user_id: mId } }); await all(MN, '기본 명함을 바꿔도 그대로');

    // 다른 scope 404 · 다른 워크스페이스·생성 HTML·공개 응답
    const other = await M.GuestLink.findAll({ where: { kind: 'shared', revoked_at: null, scope: ['conversation', 'project', 'project_view'] }, limit: 40, order: [['id', 'DESC']] });
    let scoped = 0; let leaked = 0;
    for (const l of other) { const u = gl.urlForSharedLink(l); if (!u) continue; const t = u.split('/g/')[1]; if ((await call(null, `/api/guest/${t}`)).status !== 200) continue; scoped += 1; if ((await call(null, `/api/guest/${t}/members`)).status !== 404) leaked += 1; if (scoped >= 3) break; }
    ok(scoped > 0 && leaked === 0, `대화방·프로젝트 링크는 404 (${scoped}개)`, `leaked ${leaked}`);
    ok((await call(null, '/api/public/workspaces/none-such-ws/members')).status === 404, '없는 공개 주소 404');
    ok(!(await call(null, `/api/public/workspaces/${SLUG}`)).text.includes(TAG) && !(await call(null, `/api/guest/${tok}`)).text.includes(TAG), '공개 본문·창구 응답에 사람 0');
    const seo = require('/opt/planq/dev-backend/services/seoWorkspacePages');
    if (seo.regenerateNow) await seo.regenerateNow();
    const files = []; const walk = (d) => { for (const f of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else if (/\.(html|xml)$/.test(p)) files.push(p); } };
    walk('/opt/planq/dev-frontend-build/w'); walk('/opt/planq/dev-frontend-build/en/w');
    ok(files.length > 0 && !files.some((f) => fs.readFileSync(f, 'utf8').includes(TAG)), `검색용 HTML ${files.length}개에 이름 0`);

    // 다른 기기에서 다시 확인 — 개인 주소를 준다(회전 없음)
    const mail = `${Date.now().toString(36)}@verify.invalid`;
    const otp = async () => {
      const q = await call(null, `/api/guest/${tok}/notify/request`, 'POST', { name: TAG, email: mail, consent: true, locale: 'ko' });
      const l = await M.GuestLink.findOne({ where: { parent_link_id: shared.id, contact_email: mail } });
      if (!l) throw new Error(`확인 신청 실패 ${q.status}`);
      if (!linkIds.includes(l.id)) linkIds.push(l.id);
      await l.update({ otp_hash: gl.hashToken('123456'), otp_expires_at: new Date(Date.now() + 6e5) });
      const v = await call(null, `/api/guest/${tok}/notify/verify`, 'POST', { email: mail, code: '123456' });
      await l.reload(); if (l.conversation_id && !roomIds.includes(l.conversation_id)) roomIds.push(l.conversation_id);
      return { v, hash: l.token_hash };
    };
    const a = await otp(); const b = await otp();
    const [pa, pb] = [a.v.j && a.v.j.data && a.v.j.data.personal_token, b.v.j && b.v.j.data && b.v.j.data.personal_token];
    ok(!!pa && pa === pb && a.hash === b.hash, '다시 확인해도 같은 개인 주소', `${!!pa} ${!!pb} ${a.hash === b.hash}`);
    ok(!!(await call(null, `/api/guest/${pb}`)).j?.data?.conversation, '그 주소에 자기 방이 있다');
    ok((await call(null, `/api/guest/${tok}/notify/verify`, 'POST', { email: `no-${mail}`, code: '123456' })).status === 400, '모르는 주소는 종전처럼 거절');
    ok((await call(null, `/api/guest/${tok}/notify/verify`, 'POST', { email: mail, code: '000000' })).status === 400, '틀린 코드 거절');

    // 화면
    const L = await launch(); browser = L.browser;
    const look = async (page) => page.evaluate((nm) => {
      const s = document.querySelector('[data-testid="entry-sec-members"]'); if (!s) return { sec: false };
      const it = [...s.querySelectorAll('[data-testid="entry-member"]')].find((x) => x.textContent.includes(nm)); if (!it) return { sec: true, item: false };
      it.scrollIntoView({ block: 'center' }); const q = it.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return { sec: true, item: q.height > 30, hit: !!h && it.contains(h), href: it.getAttribute('href'), nosnip: s.hasAttribute('data-nosnippet'), hs: document.documentElement.scrollWidth > window.innerWidth + 1 };
    }, MN);
    const good = (x) => x.sec && x.item && x.hit && x.nosnip && !x.hs && x.href === `/c/${mc.public_token}`;
    const shot = async (page, nm) => { if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${nm}.png` }); };
    for (const [w, h] of VPS) {
      for (const [nm, url] of [['창구', `/g/${tok}`], ['공개 주소', `/w/${SLUG}`]]) {
        const p = await browser.newPage(); await p.setViewport({ width: w, height: h, isMobile: w < 500, hasTouch: w < 500 });
        await p.goto(BASE + url, { waitUntil: 'networkidle2', timeout: 45000 }); await sleep(600);
        const x = await look(p); ok(good(x), `${w} ${nm} 멤버가 보인다`, JSON.stringify(x)); await shot(p, `m-${w}-${url[1]}`); await p.close();
      }
    }
    // 확인 뒤 누르던 탭 — 같은 창구 링크로 «내 문의» 에서 코드 입력
    const p1 = await browser.newPage(); await p1.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true });
    await p1.goto(`${BASE}/g/${tok}?tab=mine`, { waitUntil: 'networkidle2', timeout: 45000 });
    await p1.waitForSelector('[data-testid="guest-notify-email"]', { timeout: 10000 });
    await p1.type('[data-testid="guest-notify-name"]', TAG); await p1.type('[data-testid="guest-notify-email"]', mail);
    await p1.evaluate(() => document.querySelector('[data-testid="guest-notify-consent"]').click());
    await p1.evaluate(() => document.querySelector('[data-testid="guest-notify-submit"]').click());
    await p1.waitForSelector('[data-testid="guest-notify-code"]', { timeout: 10000 });
    await M.GuestLink.update({ otp_hash: gl.hashToken('123456'), otp_expires_at: new Date(Date.now() + 6e5) }, { where: { id: linkIds[0] } });
    await p1.type('[data-testid="guest-notify-code"]', '123456');
    await p1.evaluate(() => document.querySelector('[data-testid="guest-notify-verify"]').click());
    await p1.waitForFunction((t) => location.pathname === `/g/${t}`, { timeout: 15000 }, pb).catch(() => {});
    await sleep(1500);
    let at = await p1.evaluate(() => ({ path: location.pathname, q: location.search, chat: !!document.querySelector('[data-testid="entry-mine-chat"]'), lock: !!document.querySelector('[data-testid="guest-unlock"]') }));
    ok(at.path === `/g/${pb}` && /tab=mine/.test(at.q) && at.chat && !at.lock, '다시 확인 → 개인 주소의 «내 문의» 가 열린다', JSON.stringify(at));
    await p1.goto(`${BASE}/g/${tok}?tab=mine`, { waitUntil: 'networkidle2', timeout: 45000 }); await sleep(1500);
    at = await p1.evaluate(() => location.pathname); ok(at === `/g/${pb}`, '같은 링크로 다시 오면 자기 주소로 이어진다', at); await p1.close();

    // 로그인 화면 — 설정·내 명함
    const po = await browser.newPage(); await po.setViewport({ width: 1440, height: 900 });
    await login(po, { email: 'owner@test.planq.kr', password: PW });
    await po.goto(`${BASE}/business/settings/public-page`, { waitUntil: 'networkidle2', timeout: 45000 }); await sleep(800);
    let s = await po.evaluate((nm) => ({ url: location.pathname, on: document.querySelector('[data-testid="wspage-members-toggle"]')?.getAttribute('aria-checked'), count: document.querySelector('[data-testid="wspage-members-count"]')?.textContent, prev: !!document.querySelector('[data-testid="wspage-preview"]')?.textContent.includes(nm) }), MN);
    ok(s.on === 'true' && /1/.test(s.count || '') && s.prev, '설정 — 스위치 켜짐·올린 수·미리 보기', JSON.stringify(s));
    await po.evaluate(() => { const b = document.querySelector('[data-testid="wspage-members-toggle"]'); b?.scrollIntoView({ block: 'center' }); }); await shot(po, 'settings');
    await po.evaluate(() => document.querySelector('[data-testid="wspage-members-toggle"]')?.click()); await sleep(2500);
    s = await po.evaluate((nm) => !!document.querySelector('[data-testid="wspage-preview"]')?.textContent.includes(nm), MN);
    ok(!s && (await call(null, doors.guest[1])).j.data.items.length === 0, '설정에서 끄면 미리 보기·창구에서 사라진다(대조군)');
    await po.evaluate(() => document.querySelector('[data-testid="wspage-members-toggle"]')?.click()); await sleep(2000);
    ok((await call(null, doors.guest[1])).j.data.items.length === 1, '설정에서 다시 켜면 보인다');
    for (const [w, h] of VPS) {
      await po.setViewport({ width: w, height: h }); await po.goto(`${BASE}/me/cards`, { waitUntil: 'networkidle2', timeout: 45000 }); await sleep(700);
      await po.evaluate((id) => { const t = document.querySelector(`[data-testid="card-tile-${id}"]`); t?.scrollIntoView({ block: 'center' }); t?.querySelector('button[aria-haspopup], button')?.click(); }, oc.id); await sleep(400);
      const has = await po.evaluate((k) => { const b = document.querySelector(`[data-testid="${k}"]`); if (!b) return null; b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const v = { dis: b.disabled, hit: !!t && b.contains(t), text: b.textContent }; b.click(); return v; }, `card-wspub-${oc.id}-${WS}`);
      await sleep(400); const dlg = await po.evaluate(() => [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map((d) => d.textContent).join(' '));
      ok(has && !has.dis && has.hit && /공개 페이지|public page/i.test(dlg), `${w} 내 명함 ⋯ → 확인 창`, JSON.stringify({ has, dlg: dlg.slice(0, 80) })); await shot(po, `card-${w}`);
      if (w === 1440) {
        await po.evaluate(() => [...document.querySelectorAll('[role="dialog"] button,[role="alertdialog"] button')].find((x) => /^(올리기|Show card)$/.test(x.textContent.trim()))?.click()); await sleep(1500);
        ok(await po.evaluate((k) => !!document.querySelector(`[data-testid="${k}"]`), `card-wspub-chip-${oc.id}`) && (await call(null, doors.guest[1])).j.data.items.length === 2, '올리면 칩이 붙고 창구에 2명');
      }
    }
    await po.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    for (const [w, id] of cards) await call(w, `/api/name-cards/${id}`, 'DELETE').catch(() => {});
    for (const u of Object.keys(before)) await BM.update(before[u], { where: { business_id: WS, user_id: u } });
    for (const [id, c, at] of othersBefore) await BM.update({ public_card_id: c, public_card_at: at }, { where: { id } });
    await sw(swBefore);
    for (const id of linkIds) {
      const l = await M.GuestLink.findByPk(id); const gu = l && l.guest_user_id; if (l) await l.destroy();
      for (const c of roomIds) { for (const t of ['messages', 'conversation_participants']) await sequelize.query(`DELETE FROM ${t} WHERE conversation_id = ?`, { replacements: [c] }); await sequelize.query('DELETE FROM conversations WHERE id = ?', { replacements: [c] }).catch((e) => console.log('  · 방 정리', e.message)); }
      if (gu) await M.User.destroy({ where: { id: gu, is_guest: true } }).catch((e) => console.log('  · 그림자 정리', e.message));
    }
  }
  console.log(`[wsmembers] ${n - bad}/${n}`);
  if (n < 40) { console.log('  ✗ 잰 것이 너무 적다'); bad += 1; results.push({ name: '잰 수', fail: 1, hasCanary: true, details: [String(n)] }); }
  return results;
}

module.exports = { run };
if (require.main === module) run().then((r) => process.exit(r.some((x) => x.fail) ? 1 : 0)).catch((e) => { console.error('✗', e.stack || e); process.exit(1); });
