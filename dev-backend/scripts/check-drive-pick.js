// Drive «새 창에서 고르기» 회귀 — 개발 DB · 라우터를 이 프로세스에 직접 올린다(구글 두 걸음만 가짜).
//   node scripts/check-drive-pick.js      (로그인은 떠 있는 dev 서버 3003)
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
if (process.env.NODE_ENV === 'production') { console.error('개발 전용'); process.exit(2); }
const { Readable } = require('stream');
const express = require('express');
const { BusinessCloudToken, File, Project } = require('../models');
const gdrive = require('../services/gdrive');
const pick = require('../services/drivePick');
const WS = 6; const CONN = 'company-drive@example.test'; const MARK = `pick${Date.now()}`;
let bad = 0; let n = 0;
const ok = (name, c, extra = '') => { n += 1; if (!c) bad += 1; console.log(`${c ? '✅' : '❌'} ${name}${c ? '' : `  ${JSON.stringify(extra)}`}`); };

(async () => {
  const login = async (email) => {
    const r = await fetch('http://127.0.0.1:3003/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: process.env.TEST_PASSWORD || 'Test1234!' }) });
    const j = await r.json(); if (!j?.data) throw new Error(`로그인 실패 ${email} ${r.status} ${j.message}`);
    return j.data.token || j.data.accessToken || j.data.access_token;
  };
  const owner = await login('owner@test.planq.kr'); const member = await login('member1@test.planq.kr'); const client = await login('client@test.planq.kr');

  // 구글을 부르지 않는다
  gdrive.ensureRootFolder = async () => {};
  let nextAccount = CONN; let nextScope = 'https://www.googleapis.com/auth/drive.file'; let exchanges = 0;
  pick.io.exchange = async () => { exchanges += 1; return { tokens: { access_token: 'fake-access', scope: nextScope }, accountEmail: nextAccount }; };
  const realDrive = pick.driveForImport;
  pick.driveForImport = (...a) => {
    const r = realDrive(...a);
    if (r.ok) r.drive = { files: { get: async (q) => (q.alt === 'media' ? { data: Readable.from([Buffer.from(`${MARK}-${q.fileId}`)]) }
      : { data: { id: q.fileId, name: `[확인용] ${MARK}.txt`, mimeType: 'text/plain', size: '40' } }) } };
    return r;
  };
  const app = express(); app.use(express.json()); app.use(require('cookie-parser')());
  app.use('/api', require('../routes/personal_drive')); app.use('/api/cloud', require('../routes/cloud_oauth'));
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const call = async (m, p, tok, body, h = {}) => {
    const r = await fetch(base + p, { method: m, headers: { ...(tok ? { Authorization: `Bearer ${tok}` } : {}), 'Content-Type': 'application/json', 'accept-language': 'ko', ...h }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* html */ }
    return { s: r.status, j, t, cookie: r.headers.get('set-cookie') || '' };
  };
  const begin = async (tok, extra = {}) => {
    const r = await call('POST', '/api/drive/pick/start', tok, { business_id: WS, scope: 'workspace', ...extra });
    return { ...r, id: r.j?.data?.pick_id, state: r.j?.data?.url && new URL(r.j.data.url).searchParams.get('state'), ck: r.cookie.split(';')[0] };
  };
  const back = (state, q = {}, ck) => call('GET', `/api/cloud/callback/gdrive?${new URLSearchParams({ state, ...q })}`, null, null, ck ? { cookie: ck } : {});
  const F1 = `${MARK}_file_one_aaaaa`; const F2 = `${MARK}_file_two_bbbbb`;

  let made = null; let prev = null; let seeded = [];
  const rowSnap = async () => JSON.stringify(await BusinessCloudToken.findAll({ where: { provider: 'gdrive' }, raw: true, order: [['id', 'ASC']],
    attributes: { exclude: ['access_token', 'expires_at', 'updated_at'] } }));   // 구글 토큰이 저절로 갱신되면 이 셋은 바뀌는 것이 맞다
  try {
    prev = await BusinessCloudToken.findOne({ where: { business_id: WS, provider: 'gdrive' } });
    if (prev) { console.log('ws 6 에 진짜 연결이 있다 — 메일만 메모리에서 바꿔 본다'); }
    else made = await BusinessCloudToken.create({ business_id: WS, provider: 'gdrive', access_token: 'x', refresh_token: 'y', account_email: CONN, scope: nextScope, connected_by: 1, connected_at: new Date(), root_folder_id: 'r' });
    const connEmail = prev ? prev.account_email : CONN; nextAccount = connEmail;
    const before = await rowSnap();

    ok('고객은 시작 못 함(403)', (await begin(client)).s === 403);
    ok('로그인 없이 401', (await call('POST', '/api/drive/pick/start', null, { business_id: WS })).s === 401);
    const a = await begin(owner);
    const u = new URL(a.j.data.url);
    ok('구글 주소 — onepick·동의·drive.file 하나', u.searchParams.get('trigger_onepick') === 'true' && u.searchParams.get('prompt') === 'consent' && u.searchParams.get('scope') === 'https://www.googleapis.com/auth/drive.file' && !u.searchParams.has('include_granted_scopes'));
    ok('쿠키 — HttpOnly·Lax·콜백 경로', /HttpOnly/i.test(a.cookie) && /SameSite=Lax/i.test(a.cookie) && a.cookie.includes('Path=/api/cloud/callback/gdrive'), a.cookie);
    ok('연결용 state 판정은 고르기 state 를 거절', gdrive.parseState(a.state) === null);
    ok('고르기 판정은 연결용 state 를 거절', pick.parseState(new URL(gdrive.buildAuthUrl(WS, 1)).searchParams.get('state')) === null);
    ok('위조 state 거절', pick.parseState(`${a.state.slice(0, -2)}xx`) === null);
    ok('남은 상태를 못 본다(404)', (await call('GET', `/api/drive/pick/${a.id}`, member)).s === 404);
    const p1 = await back(a.state, { code: 'c', picked_file_ids: `${F1},${F2},bad id!` }, a.ck);
    ok('착지 화면 200 · code·토큰 없음', p1.s === 200 && !p1.t.includes('fake-access') && p1.t.includes('골랐습니다'), p1.s);
    const v = await call('GET', `/api/drive/pick/${a.id}`, owner);
    ok('같은 브라우저 = 바로 picked · 파일 2개 · 토큰 안 나감', v.j.data.status === 'picked' && v.j.data.files.length === 2 && !v.t.includes('fake-access') && v.j.data.other_account === false, v.j);
    const e0 = exchanges; await back(a.state, { code: 'c2', picked_file_ids: F1 }, a.ck);
    ok('같은 주소 두 번째는 안 먹음', exchanges === e0);

    const imp = (tok, id, file, extra = {}) => call('POST', '/api/drive/import', tok, { business_id: WS, scope: 'workspace', file_id: file, pick_id: id, ...extra });
    const i1 = await imp(owner, a.id, F1);
    const f1 = i1.j?.data?.file_id && await File.findByPk(i1.j.data.file_id);
    ok('가져오기 → 파일 행 · 연결 계정이면 L3', i1.s === 200 && f1 && f1.vlevel === 'L3' && f1.external_id === F1, i1.j);
    ok('안 고른 파일은 403', (await imp(owner, a.id, 'not_selected_file_id')).s === 403);
    ok('남의 고르기로 가져오기 410', (await imp(member, a.id, F1)).s === 410);
    ok('다른 scope 로 410(연결 토큰으로 안 떨어짐)', (await imp(owner, a.id, F1, { scope: 'personal' })).s === 410);

    // 다른 구글 계정
    nextAccount = 'someone-else@example.test';
    const b = await begin(member); await back(b.state, { code: 'c', picked_file_ids: F2 }, b.ck);
    ok('다른 계정 표시', (await call('GET', `/api/drive/pick/${b.id}`, member)).j.data.other_account === true);
    const proj = await Project.findOne({ where: { business_id: WS } });
    const ip = await imp(member, b.id, F2, { project_id: proj.id });
    ok('다른 계정 → 프로젝트 거절', ip.s === 400 && ip.j.message === 'pick_other_account_project', ip.j);
    const i2 = await imp(member, b.id, F2); const f2 = i2.j?.data?.file_id && await File.findByPk(i2.j.data.file_id);
    ok('다른 계정 → 나만 보기(L1)', f2 && f2.vlevel === 'L1', i2.j);
    nextAccount = connEmail;

    // 주소를 남에게 보냈을 때 — 쿠키 없는 브라우저
    const c = await begin(owner); const pc = await back(c.state, { code: 'c', picked_file_ids: F1 });
    const code = (pc.t.match(/class="code">(\d{3}) (\d{3})/) || []).slice(1).join('');
    const vc = await call('GET', `/api/drive/pick/${c.id}`, owner);
    ok('쿠키 없는 브라우저 = 숫자 대기 · 파일·숫자 안 보임', vc.j.data.status === 'pending_claim' && !vc.j.data.files.length && code.length === 6 && !vc.t.includes(code), vc.j);
    ok('대기 중 가져오기 410', (await imp(owner, c.id, F1)).s === 410);
    ok('틀린 숫자 400', (await call('POST', `/api/drive/pick/${c.id}/claim`, owner, { code: code === '000000' ? '111111' : '000000' })).s === 400);
    ok('남이 맞는 숫자 404', (await call('POST', `/api/drive/pick/${c.id}/claim`, member, { code })).s === 404);
    ok('본인 맞는 숫자 → picked', (await call('POST', `/api/drive/pick/${c.id}/claim`, owner, { code })).j?.data?.status === 'picked');
    const d = await begin(owner); await back(d.state, { code: 'c', picked_file_ids: F1 });
    let last; for (let i = 0; i < 5; i += 1) last = await call('POST', `/api/drive/pick/${d.id}/claim`, owner, { code: 'x' });
    // 오래 열어 둔 창 — 88분 뒤에 고른 것이 버려졌다(2026-12-26). 숫자는 그대로 10분.
    const late = await begin(member); const sl = pick._sessions.get(late.id); sl.expiresAt -= 88 * 60000;
    const waitLeft = sl.expiresAt - Date.now(); await back(late.state, { code: 'c', picked_file_ids: F1 }, late.ck);
    ok('88분 뒤에 골라도 받는다', waitLeft > 0 && (await call('GET', `/api/drive/pick/${late.id}`, member)).j?.data?.status === 'picked', waitLeft);
    ok('기다림 쿠키도 같이 길다', Number((late.cookie.match(/Max-Age=(\d+)/i) || [])[1]) >= 88 * 60, late.cookie);
    const lc = await begin(member); await back(lc.state, { code: 'c', picked_file_ids: F1 });
    ok('6자리 숫자는 10분 그대로', pick._sessions.get(lc.id).expiresAt - Date.now() <= 10 * 60000);
    // 자리가 꽉 차면 가장 오래된 «고르는 중» 만 비운다 — 이미 고른 것은 안 버린다
    const keep = new Map(pick._sessions); pick._sessions.clear();
    const fill = (i, status) => pick._sessions.set(`x${i}`, { userId: -i - 1, status, expiresAt: Date.now() + 1e6 });
    fill(0, 'picked'); for (let i = 1; i < 500; i += 1) fill(i, 'waiting');
    const full = pick.start({ userId: -9999, businessId: WS, scope: 'workspace' });
    ok('꽉 차면 오래된 «고르는 중» 만 비움', !!full && pick._sessions.has('x0') && !pick._sessions.has('x1') && pick._sessions.has('x2'));
    pick._sessions.clear(); keep.forEach((v, k) => pick._sessions.set(k, v));
    ok('5번 틀리면 폐기', last.s === 404 && !pick._sessions.has(d.id));

    // 앱
    const g = await begin(owner, { app: true });
    const pg = await call('GET', `/api/cloud/callback/gdrive?${new URLSearchParams({ state: g.state, code: 'c', picked_file_ids: F1 })}`, null, null, { 'user-agent': 'iPhone' });
    const link = (pg.t.match(/data-return-url="([^"]+)"/) || [])[1]?.replace(/&amp;/g, '&');
    const lu = link && new URL(link);
    ok('앱 → planq:// kind=drivepick', lu?.searchParams.get('kind') === 'drivepick' && lu.searchParams.get('pick') === g.id, link);
    ok('앱 안내에 «로그인이 끝납니다» 없음', !pg.t.includes('로그인이 끝납니다'));
    ok('앱 claim → picked', (await call('POST', `/api/drive/pick/${g.id}/claim`, owner, { claim: lu.searchParams.get('claim') })).j?.data?.status === 'picked');

    // 취소·없음·권한 빠짐·만료·그만두기
    const st = async (id) => (await call('GET', `/api/drive/pick/${id}`, owner)).j?.data?.status;
    const h = await begin(owner); await back(h.state, { error: 'access_denied' }, h.ck); ok('취소', await st(h.id) === 'canceled');
    const k = await begin(owner); await back(k.state, { code: 'c' }, k.ck); ok('고른 것 없음 = failed', await st(k.id) === 'failed');
    nextScope = 'openid'; const m = await begin(owner); await back(m.state, { code: 'c', picked_file_ids: F1 }, m.ck); ok('Drive 권한 체크 안 함 = failed', await st(m.id) === 'failed'); nextScope = 'https://www.googleapis.com/auth/drive.file';
    const o = await begin(owner); pick._sessions.get(o.id).expiresAt = 1; const po = await back(o.state, { code: 'c', picked_file_ids: F1 }, o.ck); ok('만료 → 연결 처리로 안 새고 만료 화면', po.s === 200 && po.t.includes('시간이 지났습니다'));
    const q = await begin(owner); await call('DELETE', `/api/drive/pick/${q.id}`, owner); ok('그만두기 → 404', (await call('GET', `/api/drive/pick/${q.id}`, owner)).s === 404);
    ok('사람당 3개까지', [...pick._sessions.values()].filter((s) => s.userId === pick._sessions.get(m.id)?.userId).length <= 3);
    // 구글이 거절한 연결 — «잠시 후 다시» 가 아니라 «다시 연결» 로 말해야 한다(2026-12-26 ws3 실사례)
    const realAuth = gdrive.getAuthClient; const realRec = gdrive.recordTokenError; let recorded = null;
    gdrive.recordTokenError = async (_t, e) => { recorded = e.message; };
    gdrive.getAuthClient = async () => ({ getAccessToken: async () => { throw new Error('invalid_grant'); } });
    const off = [await call('GET', `/api/drive/files?business_id=${WS}&scope=workspace`, owner), await call('GET', `/api/drive/picker-token?business_id=${WS}&scope=workspace`, owner), await call('POST', '/api/drive/pick/start', owner, { business_id: WS, scope: 'workspace' })];
    ok('끊긴 연결 → 목록·화면 안 창·새 창 셋 다 «다시 연결»', off.every((r) => r.s === 200 && r.j.data.connected === false && r.j.data.reason === 'workspace_drive_reconnect') && recorded === 'invalid_grant', off.map((r) => r.j));
    gdrive.getAuthClient = async () => ({ getAccessToken: async () => { throw new Error('ETIMEDOUT'); } });
    const net = await call('GET', `/api/drive/picker-token?business_id=${WS}&scope=workspace`, owner);   // start 는 1분 10번 한도에 걸린다
    ok('대조군 — 잠깐의 네트워크 오류는 끊김으로 안 본다', net.s === 502 && !/reconnect/.test(net.t), net);
    gdrive.getAuthClient = realAuth; gdrive.recordTokenError = realRec;
    // 가져오기 목록 — PlanQ 가 올린 사본은 빼고, 사용자가 골라 연 파일만(services/driveImportList)
    const imp2 = require('../services/driveImportList');
    const DIR = 'application/vnd.google-apps.folder';
    const fake = (pages) => ({ files: { list: async (a) => (a.q.includes(`mimeType='${DIR}'`) ? { data: { files: [{ id: 'dirA' }] } }
      : { data: { files: pages[Number(a.pageToken || 0)], nextPageToken: pages[Number(a.pageToken || 0) + 1] ? String(Number(a.pageToken || 0) + 1) : undefined } }) } });
    const row = (id, parent, mimeType = 'image/png') => ({ id, name: id, mimeType, size: '107', parents: parent ? [parent] : undefined });
    const pages = [[row('copy1', 'dirA'), row('copy2', 'rootX'), row('dirA', 'rootX', DIR)], [row('mine', 'userFolder'), row('shared', null)]];
    const li = await imp2.listImportable(fake(pages), { root_folder_id: 'rootX' }, {});
    ok('목록 = 사본 2·폴더 1 빠지고 골라 연 것 2 (둘째 쪽까지 넘겨 찾음)', li.files.map((f) => f.id).join() === 'mine,shared' && !('parents' in li.files[0]), li);
    ok('대조군 — 거르지 않으면 첫 쪽이 전부 사본·폴더', (await gdrive.listDriveFiles(fake(pages), {})).files.length === 3);
    // ── 회사 Drive 를 누가 어디까지 (2027-01-01 · D159 · services/driveAccess) ──
    //   가짜 구글: 아래 문서들이 회사 계정에 다 있다 — 권한을 가르는 것은 PlanQ 뿐이다.
    const member2 = await login('member2@test.planq.kr');
    const idOf = async (email) => (await require('../models').User.findOne({ where: { email } })).id;
    const ownerId = await idOf('owner@test.planq.kr'); const memberId = await idOf('member1@test.planq.kr'); const member2Id = await idOf('member2@test.planq.kr');
    const D = (k) => `${MARK}_doc_${k}_zzzzzz`;
    const GDOC = Buffer.from(JSON.stringify({ doc_id: D('secret'), url: `https://docs.google.com/document/d/${D('secret')}/edit` }));
    const docs = { open: {}, secret: {}, conf: {}, granted: {}, mine: {}, planq: {}, none: {}, link: { name: `${MARK}-link.gdoc`, size: String(GDOC.length) }, cut: { mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: D('secret') } } };
    const metas = Object.fromEntries(Object.entries(docs).map(([k, v]) => [D(k), { id: D(k), name: `${MARK}-${k}.txt`, mimeType: 'text/plain', size: '40', ...v }]));
    metas[D('secret')].mimeType = 'application/vnd.google-apps.document'; metas[D('secret')].name = `${MARK}-secret`;
    const read = [];   // 회사 토큰으로 내용을 읽은 문서
    const company = { files: {
      list: async (a) => ({ data: { files: a.q.includes(`mimeType='${DIR}'`) ? [] : Object.values(metas).filter((m) => m.id !== D('planq')) } }),
      get: async (a) => { if (a.alt === 'media') { read.push(a.fileId); return { data: Readable.from([a.fileId === D('link') ? GDOC : Buffer.from(`${MARK}-${a.fileId}`)]) }; } if (!metas[a.fileId]) throw new Error('File not found'); return { data: metas[a.fileId] }; },
      export: async (a) => { read.push(a.fileId); return { data: Readable.from([Buffer.from(`${MARK}-${a.fileId}-export`)]) }; },
    } };
    const { google } = require('googleapis'); const realG = google.drive; google.drive = () => company;
    gdrive.getAuthClient = async () => ({ credentials: {}, getAccessToken: async () => ({ token: 'company-token' }) });
    const hidden = await Project.findAll({ where: { business_id: WS } });
    const { getUserScope } = require('../middleware/access_scope');
    const ms = await getUserScope(memberId, WS); const other = hidden.find((p) => !ms.projectMemberIds.includes(p.id));
    const mk = (k, x) => File.create({ business_id: WS, uploader_id: ownerId, file_name: `${MARK}-${k}.txt`, file_path: `/tmp/${MARK}-${k}`, file_size: 1, mime_type: 'text/plain', storage_provider: 'planq', origin_provider: 'gdrive', external_id: D(k), visibility: 'L3', vlevel: 'L3', security_level: 'general', ...x });
    seeded = [await mk('open', {}), await mk('secret', { visibility: 'L1', vlevel: 'L1' }), await mk('conf', { security_level: 'confidential' }), await mk('conf', {}), await mk('granted', { visibility: 'L2', vlevel: 'L2', project_id: other.id }), await mk('mine', { uploader_id: memberId, visibility: 'L1', vlevel: 'L1' }), await mk('link', {}), await mk('cut', {})];
    const tk = (t) => call('GET', `/api/drive/picker-token?business_id=${WS}&scope=workspace`, t);
    const t1 = await tk(member);
    ok('고르기 토큰 — 일반 팀원 403 · 토큰 글자 없음', t1.s === 403 && !t1.t.includes('company-token'), t1);
    ok('대조군 — 대표 200', (await tk(owner)).j?.data?.access_token === 'company-token');
    ok('고객 403', (await tk(client)).s === 403);
    const realFind = BusinessCloudToken.findOne;
    BusinessCloudToken.findOne = async () => ({ id: -1, business_id: WS, connected_by: member2Id, account_email: connEmail, root_folder_id: 'r' });
    ok('연결한 사람(일반 팀원) 200 · 같은 연결의 다른 팀원은 403', (await tk(member2)).j?.data?.access_token === 'company-token' && (await tk(member)).s === 403);
    BusinessCloudToken.findOne = realFind;
    ok('연결한 사람이 아니면 그 팀원도 403', (await tk(member2)).s === 403);
    const { BusinessMember } = require('../models');
    await BusinessMember.update({ role: 'admin' }, { where: { business_id: WS, user_id: member2Id } });
    try { ok('관리자 200', (await tk(member2)).s === 200); } finally { await BusinessMember.update({ role: 'member' }, { where: { business_id: WS, user_id: member2Id } }); }

    const ls = async (t) => (await call('GET', `/api/drive/files?business_id=${WS}&scope=workspace`, t)).j.data;
    const lm = await ls(member); const lo = await ls(owner); const keys = (l) => l.files.map((f) => f.id.split('_doc_')[1].replace('_zzzzzz', '')).sort().join();
    ok('목록 — 팀원은 PlanQ 에서 보는 것만(나만 보기·보안등급·남의 프로젝트·흔적 없는 파일 이름 안 나옴)', keys(lm) === 'cut,link,open' && lm.can_browse === false, keys(lm));
    ok('대조군 — 대표 목록은 전부', lo.files.length === 8 && lo.can_browse === true, keys(lo));
    const raw = (t, k, x = {}) => call('POST', '/api/drive/import', t, { business_id: WS, scope: 'workspace', file_id: D(k), vlevel: 'L1', ...x });
    const no = {}; for (const k of ['secret', 'conf', 'granted', 'mine', 'none', 'planq']) { const r = await raw(member, k); no[k] = `${r.s} ${r.j?.message}`; }
    ok('file_id 직접 넣기 — 여섯 가지 다 같은 404 · 내용 읽기 0', Object.values(no).every((v) => v === '404 drive_file_unavailable') && read.length === 0, { no, read });
    const gone = await raw(member, 'no_such'); ok('없는 파일도 같은 답(있는지 안 알려 줌)', `${gone.s} ${gone.j.message}` === '404 drive_file_unavailable', gone.j);
    const good = await raw(member, 'open'); ok('볼 수 있는 파일은 팀원도 가져온다', good.s === 200 && read.includes(D('open')), good.j);
    read.length = 0; const c1 = await raw(member, 'cut'); const c2 = await raw(member, 'link');
    ok('바로가기·.gdoc 링크로 남의 문서를 못 연다', c1.s === 415 && c2.s === 200 && /\.gdoc$/.test(c2.j.data.file_name) && !read.includes(D('secret')), { c1: c1.j, c2: c2.j, read });
    const c3 = await raw(owner, 'link', { vlevel: undefined }); ok('대조군 — 대표는 링크가 가리키는 문서를 가져온다', c3.s === 200 && /\.docx$/.test(c3.j.data.file_name) && read.includes(D('secret')), c3.j);
    const { companyDriveAccess } = require('../services/driveAccess'); const clientId = await idOf('client@test.planq.kr');
    ok('함수만 불러도 고객은 0개 · 대조군 팀원 1개', (await (await companyDriveAccess(clientId, WS, null)).usable([D('open')])).size === 0 && (await (await companyDriveAccess(memberId, WS, null)).usable([D('open')])).size === 1);
    google.drive = realG; gdrive.getAuthClient = realAuth;
    ok('연결 행은 한 글자도 안 바뀜', before === await rowSnap());
  } catch (e) { bad += 1; console.error(e); } finally {
    const files = await File.findAll({ where: { business_id: WS, external_id: { [require('sequelize').Op.like]: `${MARK}%` } } });
    // 본문 색인이 뒤에서 돈다 — 끝나길 잠깐 기다렸다가 색인 행부터 지운다(FK)
    await new Promise((r) => { setTimeout(r, 3000); });
    const { KbDocument, KbChunk } = require('../models');
    const docs = files.length ? await KbDocument.unscoped().findAll({ paranoid: false, where: { source_file_id: files.map((f) => f.id) }, attributes: ['id'] }) : [];
    if (docs.length) {
      if (KbChunk) await KbChunk.destroy({ where: { kb_document_id: docs.map((x) => x.id) } });
      await KbDocument.destroy({ force: true, where: { id: docs.map((x) => x.id) } });
    }
    if (made) { await made.destroy(); made = null; }
    for (const f of files) { try { require('fs').unlinkSync(f.file_path); } catch { /* 없음 */ } await f.destroy({ force: true }); }
    srv.close(); console.log(`\n${n - bad}/${n} 통과`); process.exit(bad ? 1 : 0);
  }
})();
