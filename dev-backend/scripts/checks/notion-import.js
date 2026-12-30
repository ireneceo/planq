#!/usr/bin/env node
// 노션에서 옮기기 — 처음부터 끝까지 (docs/NOTION_IMPORT_DESIGN.md). 가짜 노션 서버(notion-fake.js) + 이 저장소의 진짜 라우트·일꾼·dev DB.
//   dev 서버(3003)의 일꾼은 'notion-test' 이사를 집지 않는다(client.sourceName) — 이 프로세스의 일꾼만 돈다.
//   로그인 토큰만 3003 에서 받는다. ws 6 에 만들고 끝에 전부 지운다.   사용: node scripts/checks/notion-import.js [--part=2] [--keep]
require('dotenv').config({ quiet: true, path: `${__dirname}/../../.env` });
if (process.env.NODE_ENV === 'production') { console.error('개발에서만 돈다'); process.exit(2); }
const FAKE = 3990; const PORT = 3991;
Object.assign(process.env, { NOTION_API_BASE: `http://127.0.0.1:${FAKE}`, NOTION_CLIENT_ID: 'fake', NOTION_CLIENT_SECRET: 'fake-secret', NOTION_IMPORT_OPEN: '1' });
const crypto = require('crypto');
const express = require('express');
const M = require('../../models');
const { sequelize } = require('../../config/database');
const { createFake } = require('./notion-fake');
const worker = require('../../services/notionImport/worker');
const WS = 6; const BASE = `http://127.0.0.1:${PORT}`; const DEV = 'http://127.0.0.1:3003';
let pass = 0; let bad = 0;
const check = (n, ok, d) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${!ok && d !== undefined ? ` — ${JSON.stringify(d)}` : ''}`); if (ok) pass += 1; else bad += 1; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
function devCode(as) {
  const payload = Buffer.from(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' })).toString('base64url');
  return `v1.${payload}.${crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(payload).digest('base64url')}`;
}
async function login(as) {
  const r = await fetch(`${DEV}/api/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: devCode(as) }) });
  const j = await r.json(); if (!r.ok) throw new Error(`dev-login ${as} ${r.status}`);
  return { cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '), tok: j.data.access_token || j.data.accessToken || j.data.token, id: Number(j.data.user.id) };
}
async function api(u, m, p, b, h = {}) {
  const r = await fetch(BASE + p, { method: m, redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(u ? { Authorization: `Bearer ${u.tok}` } : {}), ...h }, body: b ? JSON.stringify(b) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* 글 아님 */ }
  return { s: r.status, j, t, h: r.headers };
}

const PART = process.argv.includes('--part=2') ? 2 : 1;   // 1 처음부터 끝까지 · 2 빠진 것 다시 하기·지난 이사 (같은 자료를 쓰니 차례로 돌린다)
(async () => {
  const limit = await require('../../services/plan').getLimit(WS, 'file_size_max_bytes');
  const fake = createFake({ port: FAKE, rowsCount: PART === 2 ? 12 : 230, bigFile: Number(limit) + 1 }); await fake.listen();
  const app = express(); app.use(express.json()); app.use(require('cookie-parser')());
  app.use('/api/notion-import', require('../../routes/notion_import'));
  app.use('/api/posts', require('../../routes/posts'));
  app.use((e, q, r, n) => { console.error('ERR', e.message); r.status(500).json({ success: false, message: e.message }); void n; });
  const srv = app.listen(PORT, '127.0.0.1');
  const own = await login('owner'); const mem = await login('member'); const cli = await login('client');
  const P = `/api/notion-import/${WS}`;
  const jobs = [];
  const now = async (u = own) => (await api(u, 'GET', P)).j?.data;
  const waitFor = async (st, u = own, ms = 150000) => { const end = Date.now() + ms; let d; do { void worker.kick(); await sleep(400); d = await now(u); if (d?.job?.status === st) return d; if (d?.job?.status === 'failed' && st !== 'failed') return d; } while (Date.now() < end); return d; };
  const connect = async (u, code = 'good') => {
    const c = await api(u, 'POST', `${P}/connect`); if (c.s !== 200) return c;
    const cookie = (c.h.get('set-cookie') || '').split(';')[0]; const state = new URL(c.j.data.url).searchParams.get('state');
    return { ...(await api(null, 'GET', `/api/notion-import/callback?code=${code}&state=${encodeURIComponent(state)}`, null, { Cookie: cookie })), state, cookie, setCookie: c.h.get('set-cookie') };
  };
  const track = async (u) => { const d = await now(u); if (d?.job && !jobs.includes(d.job.id)) jobs.push(d.job.id); return d; };
  const snap = async () => { const [[r]] = await sequelize.query("SELECT (SELECT COUNT(*) FROM posts WHERE business_id=6 AND deleted_at IS NULL) posts, (SELECT COUNT(*) FROM files WHERE business_id=6 AND deleted_at IS NULL) files, (SELECT COUNT(*) FROM q_record_rows) rws, (SELECT bytes_used FROM business_storage_usage WHERE business_id=6) bytes"); return r; };
  await require('./notion-clean').clean([own.id, mem.id]);   // 앞 시험이 끊겼으면 남은 것부터
  const before = await snap();
  const first = async () => {
    // ── 문
    check('버튼 여는 문 = 참', (await api(null, 'GET', '/api/notion-import/open')).j.data.open === true);
    check('비로그인 401', (await api(null, 'GET', P)).s === 401);
    check('고객 403', (await api(cli, 'GET', P)).s === 403 && (await api(cli, 'POST', `${P}/connect`)).s === 403);
    check('다른 워크스페이스 403', (await api(mem, 'GET', '/api/notion-import/7')).s === 403);
    // ── 연결
    const c0 = await api(own, 'POST', `${P}/connect`); const st0 = new URL(c0.j.data.url).searchParams.get('state');
    check('쿠키 없는 콜백은 거절', (await api(null, 'GET', `/api/notion-import/callback?code=good&state=${encodeURIComponent(st0)}`)).h.get('location') === '/import/notion?r=expired');
    check('남의 쿠키로는 거절', (await api(null, 'GET', `/api/notion-import/callback?code=good&state=${encodeURIComponent(st0)}`, null, { Cookie: 'pq_nimp=other' })).h.get('location') === '/import/notion?r=expired');
    check('나쁜 코드 = 실패로 돌아옴', (await connect(own, 'bad')).h.get('location') === '/import/notion?r=failed');
    const ok = await connect(own); check('연결 → 이사 화면으로', ok.s === 302 && ok.h.get('location') === '/import/notion', ok.h.get('location'));
    check('쿠키는 httpOnly·secure·lax·콜백 길만', /HttpOnly/i.test(ok.setCookie) && /Secure/i.test(ok.setCookie) && /SameSite=Lax/i.test(ok.setCookie) && /Path=\/api\/notion-import\/callback/.test(ok.setCookie));
    await track(own);
    let d = await waitFor('ready');
    const raw = JSON.stringify(d); const id = d.job?.id;
    check('견적 나옴', d.job?.status === 'ready', d.job);
    check('응답에 토큰·점유 열쇠 없음', !/token|lease|fake-/.test(raw));
    const e = d.estimate;
    // 문서 6(위키·규정집·세부·빈·옛날·계정) + 줄 본문 1 = 7 · 표 2(하나는 연결된 보기) · 파일 5(png·pdf·mp4·exe·명함)
    check('문서 7 · 표 2 · 파일 5 · 줄 230', e.page === 7 && e.table === 2 && e.file === 5 && e.rows === fake.rowsCount, e);
    check('검색이 빠뜨린 «세부 규정»·«계정 모음» 도 찾음', (await api(own, 'GET', `${P}/${id}/items?filter=as_is`)).j.data.some((x) => x.title === '세부 규정') && (await api(own, 'GET', `${P}/${id}/items?filter=secret`)).j.data[0]?.title === '계정 모음');
    check('빼 둔 것: 오래됨 1 · 빈 1 · 비밀번호 1', e.holds.old?.n === 1 && e.holds.empty?.n === 1 && e.holds.secret?.n === 1 && !e.holds.old.selected && !e.holds.secret.selected, e.holds);
    check('못 옮김: 큰 파일·실행 파일·연결된 보기', e.reasons.cannot.file_too_large === 1 && e.reasons.cannot.file_type === 1 && e.reasons.cannot.no_access === 1, e.reasons.cannot);
    check('모양 바뀜 까닭: 접힘·콜아웃·단·관계·계산·사람·기간', ['toggle', 'callout', 'columns', 'relation', 'formula', 'people', 'date_text'].every((k) => e.reasons.changed[k] >= 1), e.reasons.changed);
    check('나누기 합 = 전체', e.as_is + e.changed + e.cannot === e.page + e.table + e.file, e);
    check('본인만 — 멤버는 남의 이사를 못 봄', (await now(mem)).job === null && (await api(mem, 'GET', `${P}/${id}/items?filter=as_is`)).s === 404 && (await api(mem, 'POST', `${P}/${id}/move`, {})).s === 404);
    // ── 고르기
    const s1 = await api(own, 'POST', `${P}/${id}/select`, { hold: 'old', selected: true });
    check('«오래된 것 넣기» → 고른 수 +1', s1.j.data.selected === e.selected + 1, [e.selected, s1.j.data.selected]);
    check('잘못된 고르기 400', (await api(own, 'POST', `${P}/${id}/select`, { hold: 'x', selected: true })).s === 400);
    const picked = s1.j.data;
    // ── 옮기다 끊기고(갱신 열쇠까지 죽음) 다시 연결해 이어 가기
    let killAt = fake.stat.calls + 6; fake.state.onCall = (n) => { if (n === killAt) fake.state.dead = true; };
    check('옮기기 시작', (await api(own, 'POST', `${P}/${id}/move`, { vlevel: 'L1' })).s === 200);
    check('두 번 누르면 409', (await api(own, 'POST', `${P}/${id}/move`, {})).s === 409);
    d = await waitFor('failed');
    check('끊기면 «다시 연결»', d.job.status === 'failed' && d.job.error_code === 'reconnect', d.job);
    const half = await snap();
    fake.state.dead = false; fake.state.onCall = null;
    await connect(own); d = await track(own);
    check('같은 노션 다시 연결 = 같은 이사가 이어짐', d.job.id === id && jobs.length === 1, d.job);
    // 도중에 접속 열쇠 만료 → 저절로 갱신
    fake.state.expired = true;
    d = await waitFor('done');
    const r = d.result;
    check('완료', d.job.status === 'done', d.job);
    check(`맞춰 보기: 고른 ${r?.total.picked} = 옮긴 ${r?.total.moved}, 빠진 0`, r && r.total.picked === r.total.moved && Object.keys(r.missing).length === 0, r);
    check('표 줄 230 = 230', r?.rows.picked === fake.rowsCount && r.rows.moved === fake.rowsCount, r?.rows);
    check('문서·표 수 = 고른 수', r.page.moved + r.table.moved === picked.selected, [r, picked.selected]);
    const after = await snap();
    check('DB 로 다시 셈 — 문서 +6(글 5·표 1) · 파일 +3 · 줄 +230', after.posts - before.posts === 6 && after.files - before.files === 3 && after.rws - before.rws === 230, { before, half, after });
    // ── 본문 확인
    const [items] = await sequelize.query('SELECT i.title, i.kind, i.target_id, p.content_json, p.vlevel, p.category, p.q_record_id FROM import_items i JOIN posts p ON p.id = i.target_id WHERE i.job_id = ? AND i.target_type = ?', { replacements: [id, 'post'] });
    const by = (t) => items.find((x) => x.title === t);
    const root = by('회사 위키'); const rules = by('규정집');
    check('전부 «나만 보기»', items.every((x) => x.vlevel === 'L1'));
    check('본문 링크·하위 페이지가 PlanQ 문서로', root.content_json.includes(`/docs?post=${rules.target_id}`) && root.content_json.includes(`/docs?post=${by('고객 목록').target_id}`));
    check('안 옮긴 하위 페이지는 노션 링크로 남음', /notion\.so\/0{31}6/.test(root.content_json), root.content_json.slice(-400));
    check('구글 드라이브 링크는 링크 그대로', root.content_json.includes('https://drive.google.com/file/d/abc/view'));
    check('깊은 글엔 원래 자리', by('세부 규정').content_json.includes('회사 위키 › 규정집') && by('세부 규정').category === '회사 위키');
    const [rows] = await sequelize.query('SELECT r.`values` v FROM q_record_rows r WHERE r.q_record_id = ? ORDER BY position LIMIT 3', { replacements: [by('고객 목록').q_record_id] });
    const rec = await M.QRecord.findByPk(by('고객 목록').q_record_id); const col = (n) => rec.columns.find((c) => c.name === n).id; const val = (i) => (typeof rows[i].v === 'string' ? JSON.parse(rows[i].v) : rows[i].v);
    check('표 값: 숫자·상태·사람·계산·관계 이름·기간', val(1)[col('금액')] === 1000 && val(1)[col('상태')] === '끝' && val(1)[col('담당')] === '이디자' && val(1)[col('두배')] === '2000' && val(1)[col('관련')] === '고객 1' && val(2)[col('기간')] === '2026-01-01 ~ 2026-01-05', val(1));
    check('줄 본문은 첨부 칸 문서 · 파일 칸은 파일', val(0)[col('본문')]?.[0]?.kind === 'post' && val(0)[col('자료')]?.[0]?.kind === 'file', val(0));
    const img = /\/api\/posts\/editor-image\/[0-9a-f-]+\.png/.exec(root.content_json)?.[0];
    const g = (u) => fetch(BASE + img, u ? { headers: { Cookie: u.cookie } } : {}).then((x) => x.status);
    check('«나만 보기» 그림 — 본인 200 · 다른 멤버 404 · 익명 404', await g(own) === 200 && await g(mem) === 404 && await g(null) === 404, [await g(own), await g(mem), await g(null)]);
    check('멤버가 문서를 직접 열어도 막힘', (await api(mem, 'GET', `/api/posts/${root.target_id}`)).s >= 403);
    check('끝나고 노션 연결 끊음 + 토큰 지움', fake.stat.revoked.length >= 1 && (await M.ImportJob.findByPk(id)).access_token_encrypted === null);
    check('노션에 쓴 것 0', fake.stat.writes === 0); check('노션 «잠깐 쉬어» 를 지남', fake.stat.r429 > 0, fake.stat.r429);
    // ── 팀에 열기
    const w = await api(own, 'POST', `${P}/${id}/share-team`); const w2 = await now();
    check('팀 모두 보기 → 멤버가 문서·그림을 봄', w.s === 200 && w.j.data.posts === 6 && (await api(mem, 'GET', `/api/posts/${root.target_id}`)).s === 200 && await g(mem) === 200 && w2.result.private_docs === 0, [w.j, await g(mem)]);
    // ── 두 번째 이사 — 두 벌이 안 생긴다
    await connect(own); await track(own); d = await waitFor('ready'); const id2 = d.job.id; jobs.includes(id2) || jobs.push(id2);
    await api(own, 'POST', `${P}/${id2}/select`, { hold: 'secret', selected: true });
    await api(own, 'POST', `${P}/${id2}/move`, { vlevel: 'L3' }); d = await waitFor('done'); const s3 = await snap();
    check('다시 이사: 이미 옮긴 것은 건너뛰고 새로 고른 비밀번호 글 1개만', s3.posts - after.posts === 1 && s3.files === after.files && s3.rws === after.rws && d.result.page.already === 4 && d.result.file.already === 3 && d.result.total.picked === d.result.total.moved, { s3, after, r: d.result });
    const sec = await M.Post.findOne({ where: { business_id: WS, title: '계정 모음' }, order: [['id', 'DESC']] });
    check('비밀번호 글은 «팀 전체» 를 골라도 나만 보기', sec.vlevel === 'L1', sec.vlevel);
    const u2 = await api(own, 'POST', `${P}/${id2}/undo`); d = await waitFor('undone');
    check('두 번째 되돌리기 — 자기가 만든 1개만', u2.s === 200 && (await snap()).posts === after.posts, await snap());
    // ── 첫 이사 되돌리기: 사람이 고친 문서는 남는다
    await M.ImportJob.update({ status: 'closed' }, { where: { id: id2 } });
    const human = await M.Post.findByPk(rules.target_id); await human.update({ content_json: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '사람이 고침' }] }] }) });
    const pre = await snap();
    check('되돌리기 시작', (await api(own, 'POST', `${P}/${id}/undo`)).s === 200); d = await waitFor('undone');
    const end = await snap();
    check('사람이 고친 1개만 남고 나머지는 휴지통', d.result.kept === 1 && end.posts - before.posts === 1 && end.files === before.files, { end, before, r: d.result });
    check('저장공간도 돌려줌', Number(pre.bytes) - Number(end.bytes) === 83, [pre.bytes, end.bytes]);
  };
  const second = async () => {
    // ── 파일 하나 실패 → 팀에 열기 → 다시 하기 (2026-12-30 Fable 완료 검증 FAIL 재현 — 그림 두 벌·팀원에게 깨짐·되돌려도 남음)
    const { clean } = require('./notion-clean'); const z = before;
    const jobFiles = async (j) => (await sequelize.query("SELECT f.id, f.vlevel, f.visibility, f.file_name FROM files f WHERE f.business_id = 6 AND f.deleted_at IS NULL AND f.source_key LIKE 'notion:%'", {}))[0] || j;
    fake.state.failFile = '견적서.pdf'; await connect(own); let d = await waitFor('ready'); const a = d.job.id;
    await api(own, 'POST', `${P}/${a}/move`, { vlevel: 'L1' }); d = await waitFor('done');
    check('파일 하나만 빠짐 → 다시 할 수 있음', d.job.can_retry && d.result.total.picked - d.result.total.moved === 1 && d.job.connected, d.result);
    check('못 옮긴다고 알린 파일은 실패로 안 바뀜', (await M.ImportItem.count({ where: { job_id: a, kind: 'file', verdict: 'cannot', [require('sequelize').Op.or]: [{ state: 'failed' }, { selected: true }] } })) === 0);
    await api(own, 'POST', `${P}/${a}/share-team`); await api(own, 'POST', `${P}/${a}/retry`); d = await waitFor('done');
    const fl = await jobFiles(a); const rp = await M.Post.findOne({ where: { business_id: WS, title: '회사 위키' }, order: [['id', 'DESC']] });
    const pic = (/editor-image\/([^"?]+)/.exec(rp.content_json) || [])[1]; const see = async (u) => (await fetch(`${BASE}/api/posts/editor-image/${pic}`, u ? { headers: { Cookie: u.cookie } } : {})).status;
    check('다시 하기 뒤 파일 한 벌씩 · 전부 팀 보기', d.result.total.picked === d.result.total.moved && fl.length === 3 && fl.every((f) => f.vlevel === 'L3' && f.visibility === 'L3') && d.result.private_docs === 0, [fl, d.result]);
    check('팀 문서의 그림을 멤버가 봄', rp.vlevel === 'L3' && await see(mem) === 200, [rp.vlevel, pic, await see(mem)]);
    // ── 앞 이사를 뒤에서도 되돌릴 수 있다
    await connect(own); d = await waitFor('ready'); const b2 = d.job.id;
    check('새 이사를 시작해도 앞 이사가 «지난 이사» 로 보임', b2 !== a && d.past.length === 1 && d.past[0].id === a && d.past[0].moved === 8, d.past);
    check('다른 이사가 살아 있으면 되돌리기·다시 하기는 409', (await api(own, 'POST', `${P}/${a}/undo`)).s === 409 && [409].includes((await api(own, 'POST', `${P}/${a}/retry`)).s));
    await api(own, 'POST', `${P}/${b2}/stop`); check('지난 이사 되돌리기', (await api(own, 'POST', `${P}/${a}/undo`)).s === 200); await waitFor('undone');
    const y = await snap(); check('되돌린 뒤 문서·파일이 처음 수로', y.posts === z.posts && y.files === z.files && (await jobFiles(a)).length === 0, [z, y]);
    // ── 멈춘 이사를 두고 다른 노션을 연결 → 옮긴 것은 «끝남» 으로 남는다
    await clean([own.id, mem.id]); await connect(own); d = await waitFor('ready'); const c1 = d.job.id; const killAt = fake.stat.calls + 6; fake.state.onCall = (n) => { if (n === killAt) fake.state.dead = true; };
    await api(own, 'POST', `${P}/${c1}/move`, {}); d = await waitFor('failed'); fake.state.dead = false; fake.state.onCall = null; fake.state.ws = '00000000-0000-0000-0000-0000000000aa';
    await connect(own); d = await now(); const oldJob = await M.ImportJob.findByPk(c1);
    check('다른 노션을 연결하면 앞 이사는 «끝남» · 되돌리기 남음 · 토큰 지움', d.job.id !== c1 && oldJob.status === 'done' && !oldJob.access_token_encrypted && d.past.some((x) => x.id === c1 && x.moved > 0), [d.job.id, oldJob.status, d.past]);
    await waitFor('ready');
  };
  try {
    if (PART === 2) await second(); else await first();
    check('사용 기록 단계 숫자 문이 답함', (await require('../../services/importFunnel').importFunnel()).steps.length === 6);
  } catch (e) { check('끝까지 돎', false, e.stack); } finally {
    await sleep(800);
    if (!process.argv.includes('--keep')) {
      await require('./notion-clean').clean([own.id, mem.id]);
    }
    console.log(`\n${pass} PASS / ${bad} FAIL`); srv.close(); process.exit(bad ? 1 : 0);
  }
})().catch((e) => { console.error(e); process.exit(1); });
