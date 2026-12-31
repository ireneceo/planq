#!/usr/bin/env node
// 아이폰 위젯 «완료 체크» 서버 회귀 — 실제 HTTP(3003) + dev DB (docs/IOS_WIDGET_DESIGN.md «2차» · Fable «증명할 것» 1~8)
//   시험 계정 owner·member1·member2(ws 6). 만든 업무·열쇠는 끝에 지우고 회수한다. 요약(보기) 회귀는 check-widget.js.
//   스위치 꺼짐·잠금 대조군만 같은 라우터를 이 프로세스에 따로 띄워 잰다(서버 환경을 건드리지 않게).
// 사용: node scripts/check-widget-act.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const express = require('express');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const widgetTokens = require('../services/widgetTokens');
const wta = require('../services/widgetTaskAction');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;
let fail = 0; let pass = 0;
const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' — ' + detail : ''}`); if (ok) pass += 1; else fail += 1; };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
function devCode(as) {
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const p = b64u(JSON.stringify({ as, scope: { ws: WS }, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${p}.${b64u(crypto.createHmac('sha256', process.env.DEV_LOGIN_SECRET).update(p).digest())}`;
}
async function api(tok, m, p, b, base = BASE) {
  const r = await fetch(base + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { s: r.status, j: await r.json().catch(() => null), h: r.headers };
}
async function login(as) {
  const { s, j } = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  return { tok: j.data.access_token || j.data.accessToken || j.data.token, id: Number(j.data.user.id) };
}
const made = []; const devices = [];
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
async function task(owner, extra = {}, reviewers = []) {
  const t = await M.Task.create({ business_id: WS, title: `위젯체크시험 ${made.length + 1}`, assignee_id: owner, created_by: owner, status: 'in_progress', due_date: '2020-01-02', source: 'manual', vlevel: 'L3', security_level: 'general', ...extra });
  made.push(t.id);
  for (const r of reviewers) await M.TaskReviewer.create({ task_id: t.id, user_id: r.id, is_client: !!r.client, state: 'pending', added_by_user_id: owner });
  return t;
}
async function key(who, opts = {}) {
  const deviceId = `act${crypto.randomBytes(8).toString('hex')}`;
  const r = await widgetTokens.issue({ userId: who.id, businessId: WS, deviceId, act: true, ...opts });
  devices.push([who.id, deviceId]);
  return { ...r, deviceId };
}
const press = (k, id, expect, extra = {}, base) => api(k, 'POST', `/api/widget/tasks/${id}/check`, { expect, ...extra }, base);
const hist = (id, type) => M.TaskStatusHistory.count({ where: { task_id: id, event_type: type } });
const notes = (id, userId) => M.Notification.count({ where: { user_id: userId, link: { [Op.like]: `%/tasks?task=${id}` } } });

(async () => {
  const [owner, m1, m2] = [await login('owner'), await login('member'), await login('member2')];
  const outsider = (await M.User.findOne({ where: { status: 'active', is_ai: false, id: { [Op.notIn]: (await M.BusinessMember.unscoped().findAll({ where: { business_id: WS }, attributes: ['user_id'], raw: true })).map((r) => r.user_id).filter(Boolean) } }, order: [['id', 'ASC']] })).id;

  // 1 열쇠 — 옛 앱(act 없음)은 읽기만, 새 앱만 누를 수 있다
  const did = `act${crypto.randomBytes(8).toString('hex')}`; devices.push([m1.id, did]);
  const old = await api(m1.tok, 'POST', '/api/widget/token', { business_id: WS, device_id: did });
  const t1 = await task(m1.id, { created_by: owner.id });
  const p1 = await press(old.j.data.token, t1.id, 'complete');
  await t1.reload();
  check('옛 열쇠(act 없음) can_act false · 누름 403 · 업무 그대로', old.j.data.can_act === false && p1.s === 403 && p1.j.message === 'widget_read_only' && t1.status === 'in_progress', `${p1.s} ${p1.j.message} ${t1.status}`);
  const sOld = await api(old.j.data.token, 'GET', '/api/widget/summary');
  check('옛 열쇠 요약은 200 · action 전부 null', sOld.s === 200 && [...sOld.j.data.today_tasks.items, ...sOld.j.data.due_soon.items].every((i) => i.action === null));
  const did2 = `act${crypto.randomBytes(8).toString('hex')}`; devices.push([m1.id, did2]);
  const nw = await api(m1.tok, 'POST', '/api/widget/token', { business_id: WS, device_id: did2, act: true });
  const K = nw.j.data.token;
  check('새 앱 발급 act → can_act true', nw.s === 201 && nw.j.data.can_act === true);
  const str = await widgetTokens.issue({ userId: m1.id, businessId: WS, deviceId: did2 + 'x', act: 'true' }); devices.push([m1.id, did2 + 'x']);
  check("act:'true'(글자)는 읽기만", str.can_act === false);

  // 2 완료 — 화면 /complete 와 같은 결과
  const t1b = await task(m1.id, { created_by: owner.id });
  const c = await press(K, t1.id, 'complete', { status: 'canceled', business_id: 7, user_id: owner.id });
  const c2 = await api(m1.tok, 'POST', `/api/tasks/${t1b.id}/complete`);
  await sleep(1200); await t1.reload(); await t1b.reload();
  check('완료 200 · 응답은 id·status 만 · no-store', c.s === 200 && JSON.stringify(Object.keys(c.j.data).sort()) === '["id","status"]' && /no-store/.test(c.h.get('cache-control')), JSON.stringify(c.j.data));
  check('완료 저장 = 화면 완료와 같음(본문의 status·business_id 무시)', c2.s === 200 && ['status', 'progress_percent'].every((f) => String(t1[f]) === String(t1b[f])) && t1.status === 'completed' && !!t1.completed_at, `${t1.status} ${t1.progress_percent}% / ${t1b.status} ${t1b.progress_percent}%`);
  const [n1, n1b] = [await notes(t1.id, owner.id), await notes(t1b.id, owner.id)];
  check('이력 1줄 · 요청자 알림 1건(화면과 같음)', await hist(t1.id, 'completed') === 1 && n1 === 1 && n1b === 1, `알림 ${n1}/${n1b}`);
  const doneAt = String(t1.completed_at);
  const again = await press(K, t1.id, 'complete'); await t1.reload();
  check('끝난 업무 다시 누름 409 · 완료 시각 그대로', again.s === 409 && String(t1.completed_at) === doneAt, String(again.s));

  // 3 확인 요청
  const t3 = await task(m1.id, {}, [{ id: m2.id }]);
  const wrong = await press(K, t3.id, 'complete'); await t3.reload();
  check('컨펌자 있는 업무에 «완료» → 409 stale · 변화 0', wrong.s === 409 && wrong.j.message === 'stale' && t3.status === 'in_progress');
  const sub = await press(K, t3.id, 'submit'); await sleep(1200); await t3.reload();
  check('확인 요청 200 · reviewing · 회차 1 · 컨펌자 알림 1', sub.s === 200 && t3.status === 'reviewing' && t3.review_round === 1 && await notes(t3.id, m2.id) === 1, `${sub.s} ${t3.status} ${t3.review_round}`);
  const badE = await press(K, t3.id, 'cancel');
  check('모르는 expect 400', badE.s === 400, String(badE.s));

  // 4 동시 두 번
  const t4 = await task(m1.id, {}, [{ id: m2.id }]);
  const two = (await Promise.all([press(K, t4.id, 'submit'), press(K, t4.id, 'submit')])).map((r) => r.s).sort();
  await sleep(1200); await t4.reload();
  check('동시 2번 → 200·409 · 회차 1 · 알림 1', two.join() === '200,409' && t4.review_round === 1 && await hist(t4.id, 'review_submit') === 1 && await notes(t4.id, m2.id) === 1, `${two} 회차 ${t4.review_round}`);
  {
    // 대조군 — 잠금을 빼면 겹친다(잠금이 실제로 막고 있음을 증명). 겹침을 확실히 만들려고 두 판정을 같은 순간에 맞춘다.
    const t4b = await task(m1.id, {}, [{ id: m2.id }]);
    const real = sequelize.query.bind(sequelize);
    const acts = require('../services/actions/task_actions'); const realSubmit = acts.submitReview;
    let waiting = 0; let open; const gate = new Promise((r) => { open = r; });
    acts.submitReview = async (...a) => { waiting += 1; if (waiting === 2) open(); await Promise.race([gate, sleep(3000)]); return realSubmit(...a); };
    const args = { taskId: t4b.id, expect: 'submit', userId: m1.id, businessId: WS };
    sequelize.query = (q, ...r) => (/GET_LOCK/.test(String(q)) ? Promise.resolve([[{ g: 1 }]]) : /RELEASE_LOCK/.test(String(q)) ? Promise.resolve([[{}]]) : real(q, ...r));
    const loose = await Promise.all([wta.check(args), wta.check(args)]);
    sequelize.query = real; acts.submitReview = realSubmit;
    check('대조군: 잠금을 빼면 둘 다 나간다', loose.every((r) => r.ok) && await hist(t4b.id, 'review_submit') === 2, `이력 ${await hist(t4b.id, 'review_submit')}`);
  }

  {
    // 서로 다른 업무 24건을 한꺼번에 — 잠금이 DB 연결 풀(20)을 다 쥐면 서버 전체가 60초 멈춘다(Fable 완료 검증 차단 1 회귀)
    const many = await Promise.all(Array.from({ length: 24 }, () => task(m1.id)));
    const keys = [await key(m1), await key(m1), await key(m1)];
    const from = Date.now(); let sideMs = 0;
    const all = many.map((t, n) => press(keys[n % 3].token, t.id, 'complete'));
    await sleep(100);
    const sideFrom = Date.now(); const side = await api(owner.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`); sideMs = Date.now() - sideFrom;
    const got = (await Promise.all(all)).map((r) => r.s); const ms = Date.now() - from;
    check('서로 다른 업무 24건 동시 → 전부 200 · 20초 안 · 그동안 다른 요청도 됨', got.every((s) => s === 200) && ms < 20000 && side.s === 200 && sideMs < 10000, `${got.filter((s) => s === 200).length}/24 ${ms}ms · 옆 요청 ${side.s} ${sideMs}ms`);
  }

  // 6 단추를 주지 않는 업무 — 요약 action null + 문도 거절. 한도(분 10회)에 걸리지 않게 열쇠를 나눈다
  const cases = [
    ['보안 업무', {}, [], { security_level: 'confidential' }], ['고객 컨펌자', {}, [{ id: m2.id, client: true }]], ['밖의 컨펌자(표시 없음)', {}, [{ id: outsider }]],
    ['밖의 요청자 완료', {}, [], { request_by_user_id: outsider, request_ack_at: new Date(), source: 'internal_request' }],
    ['미확인 받은 요청', {}, [], { request_by_user_id: owner.id, source: 'internal_request' }],
    ['확인 중', {}, [{ id: m2.id }], { status: 'reviewing' }], ['승인완료', {}, [{ id: m2.id }], { status: 'done_feedback' }],
    ['보류', {}, [], { status: 'on_hold' }], ['외부컨펌', {}, [], { status: 'external_review' }],
    ['담당자 아님(내가 컨펌할 업무)', {}, [{ id: m1.id }], { assignee_id: m2.id, status: 'reviewing' }],
  ];
  const rows = [];
  for (const [label, , rv, ex = {}] of cases) rows.push([label, await task(m1.id, ex, rv)]);
  const batonPrev = await task(m1.id); const batonNext = await task(m1.id, { assignee_id: outsider, status: 'not_started' });
  await M.TaskBatonLink.create({ business_id: WS, prev_task_id: batonPrev.id, next_task_id: batonNext.id, created_by: m1.id });
  rows.push(['이어지는 업무 담당자가 밖', batonPrev]);
  const good = await task(m1.id); const goodRev = await task(m1.id, {}, [{ id: m2.id }]);
  const plain = async (id) => (await M.Task.findByPk(id, { include: [{ model: M.TaskReviewer, as: 'reviewers', required: false }] })).get({ plain: true });
  const acts = await wta.actionsFor(await Promise.all([...rows.map(([, t]) => plain(t.id)), plain(good.id), plain(goodRev.id)]), { userId: m1.id, businessId: WS });
  let k = null; let i = 0;
  for (const [label, t] of rows) {
    if (i % 4 === 0) k = (await key(m1)).token;
    i += 1;
    const before = (await M.Task.findByPk(t.id)).status;
    const [a, b] = [await press(k, t.id, 'complete'), await press(k, t.id, 'submit')];
    const after = (await M.Task.findByPk(t.id)).status;
    check(`단추 없음: ${label}`, !acts.has(t.id) && a.s === 409 && b.s === 409 && before === after, `${acts.get(t.id) || null} ${a.s}/${b.s} ${after}`);
  }
  check('대조군: 보통 업무 complete · 컨펌자 있으면 submit', acts.get(good.id) === 'complete' && acts.get(goodRev.id) === 'submit');
  {
    // 요약 응답에 실제로 실린다 — 맨 앞(가장 오래 지연)에 오게
    await good.update({ due_date: '2019-01-01' }); await goodRev.update({ due_date: '2019-01-02' }); await rows[0][1].update({ due_date: '2019-01-03' });
    const near = await task(m1.id, { due_date: today });
    const s = await api(K, 'GET', '/api/widget/summary');
    const at = (id) => s.j.data.today_tasks.items.find((x) => x.id === id);
    check('요약 action: 완료·확인 요청·보안(null)', at(good.id)?.action === 'complete' && at(goodRev.id)?.action === 'submit' && at(rows[0][1].id)?.action === null && at(rows[0][1].id)?.masked === true, JSON.stringify(s.j.data.today_tasks.items.map((x) => [x.id, x.action])));
    const due = s.j.data.due_soon.items;
    check('마감 임박 목록에도 action', due.every((x) => 'action' in x) && (due.find((x) => x.id === near.id)?.action === 'complete' || due.length === 5), JSON.stringify(due.map((x) => x.action)));
  }

  // 7 격리·표면
  const kIso = (await key(m1)).token;
  const other = await M.Task.findOne({ where: { business_id: { [Op.ne]: WS } }, attributes: ['id', 'status', 'business_id'] });
  const priv = await task(owner.id, { vlevel: 'L1' });
  const [x1, x2, x3, x4] = [await press(kIso, other.id, 'complete', { business_id: other.business_id }), await press(kIso, priv.id, 'complete'), await press(kIso, '999999999', 'complete'), await press(kIso, `${good.id}abc`, 'complete')];
  check('다른 워크스페이스·남의 나만 보기·없음·모양 틀림 → 같은 404', [x1, x2, x3, x4].every((r) => r.s === 404 && r.j.message === x3.j.message && Object.keys(r.j).join() === Object.keys(x3.j).join()), [x1, x2, x3, x4].map((r) => r.s).join());
  const pres = `planq_prs_${crypto.randomBytes(32).toString('base64url')}`;
  await M.WidgetToken.create({ user_id: m1.id, business_id: WS, device_id: did, purpose: 'presence', token_hash: crypto.createHash('sha256').update(pres).digest('hex'), expires_at: new Date(Date.now() + 60000) });
  const back = [await press(pres, good.id, 'complete'), await press(m1.tok, good.id, 'complete'), await press(`planq_mcp_${'a'.repeat(43)}`, good.id, 'complete'), await api(K, 'POST', `/api/tasks/${good.id}/complete`), await api(K, 'POST', `/api/tasks/${goodRev.id}/submit-review`)];
  check('확인 열쇠·JWT·MCP 열쇠로 누름 401 · 위젯 열쇠로 화면 문 401', back.every((r) => r.s === 401), back.map((r) => r.s).join());

  // 8 회수·한도
  for (const [label, br, undo] of [
    ['로그아웃', (d) => api(m1.tok, 'DELETE', '/api/widget/token', { device_id: d })],
    ['비밀번호 재설정 회수', null],
    ['멤버 내보내기', () => M.BusinessMember.update({ removed_at: new Date() }, { where: { business_id: WS, user_id: m2.id } }), () => M.BusinessMember.unscoped().update({ removed_at: null }, { where: { business_id: WS, user_id: m2.id } })],
  ]) {
    const who = label === '로그아웃' ? m1 : m2;
    const w = await key(who); const mine = await task(who.id);
    const [pre] = [await api(w.token, 'GET', '/api/widget/summary')];
    try { if (br) await br(w.deviceId); else await widgetTokens.revokeForUser(m2.id, 'password_reset'); const r = await press(w.token, mine.id, 'complete'); check(`401 ${label}`, pre.s === 200 && r.s === 401, `전 ${pre.s} 후 ${r.s}`); } finally { if (undo) await undo(); }
  }
  check('member2 멤버 되돌림', await M.BusinessMember.count({ where: { business_id: WS, user_id: m2.id, removed_at: null } }) === 1);
  const kLim = (await key(m1)).token; const codes = [];
  for (let n = 0; n < 11; n += 1) codes.push((await press(kLim, 999999999, 'complete')).s);
  check('한도: 10번까지 404 · 11번째 429', codes.slice(0, 10).every((s) => s === 404) && codes[10] === 429, codes.join());

  // 1-b 스위치 꺼짐 — 같은 라우터를 이 프로세스에 띄워 잰다
  {
    const app = express(); app.use(express.json()); app.use('/api/widget', require('../routes/widget'));
    const srv = app.listen(0, '127.0.0.1'); await new Promise((r) => { srv.once('listening', r); });
    const base = `http://127.0.0.1:${srv.address().port}`;
    const live = await key(m1); const t = await task(m1.id, { due_date: '2018-01-01' });
    process.env.WIDGET_ACT_ENABLED = '0';
    const [r, s, off] = [await press(live.token, t.id, 'complete', {}, base), await api(live.token, 'GET', '/api/widget/summary', null, base), await key(m1)];
    delete process.env.WIDGET_ACT_ENABLED;
    check('스위치 끔: 누름 403 · action 전부 null · 새 열쇠 읽기만', r.s === 403 && s.s === 200 && s.j.data.today_tasks.items.every((x) => x.action === null) && off.can_act === false, `${r.s} ${s.s} ${off.can_act}`);
    const on = await press(live.token, t.id, 'complete', {}, base);
    check('대조군: 다시 켜면 200', on.s === 200, String(on.s));
    srv.close(); srv.closeAllConnections();
  }

  // 감사 — 성공·거절이 남고 제목은 없다
  await sleep(500);
  const au = await M.AuditLog.findAll({ where: { action: 'widget.task_check', target_id: { [Op.in]: [t1.id, t3.id] } }, raw: true });
  const blob = JSON.stringify(au.map((a) => a.new_value));
  check('감사: 완료·거절(403·409)·확인 요청 기록 · 제목 0회 · 사람·워크스페이스 맞음', /completed/.test(blob) && /widget_read_only/.test(blob) && /stale/.test(blob) && /reviewing/.test(blob) && !/위젯체크시험/.test(blob) && au.every((a) => a.user_id === m1.id && a.business_id === WS), `${au.length}건`);
})().catch((e) => { console.error(e); fail += 1; }).finally(async () => {
  try {
    for (const [u, d] of devices) await widgetTokens.revokeDevice({ userId: u, deviceId: d, reason: 'admin' });
    if (made.length) {
      for (const id of made) await M.Notification.destroy({ where: { link: { [Op.like]: `%/tasks?task=${id}` } } });
      for (const T of [M.TaskReviewer, M.TaskStatusHistory, M.TaskComment]) await T.destroy({ where: { task_id: { [Op.in]: made } } });
      await M.Task.destroy({ where: { id: { [Op.in]: made } }, force: true });
      const left = await M.Task.count({ where: { id: { [Op.in]: made } } });
      check(`정리: 만든 업무 ${made.length}건 지움`, left === 0, `남음 ${left}`);
    }
  } catch (e) { console.error('정리 실패', e.message); fail += 1; }
  console.log(`\n${fail === 0 ? 'OK' : 'FAIL'} — 통과 ${pass} · 실패 ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
});
