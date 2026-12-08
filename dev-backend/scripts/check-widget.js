#!/usr/bin/env node
// 아이폰 위젯 서버 회귀 검사 — 실제 HTTP(3003) + dev DB (docs/IOS_WIDGET_DESIGN.md · Fable 설계 «증명할 것» 1~9)
//
// 시험 계정(owner·member1·member2, ws 6 / admin) — dev-login 서명 코드(개발 .env DEV_LOGIN_SECRET).
// 만드는 것: 위젯 열쇠(끝에 전부 회수) · «[확인용] 위젯 대외비 업무» 1건(owner 담당·2020-01-01 마감(지연)·대외비 — 남겨 둔다, 7일 뒤 정리 대상).
// 잠깐 바꿨다 되돌리는 것: member2 의 정지(관리자 화면 길) · member2 의 멤버 행 removed_at · member2 의 anonymized_at.
// 사용: node scripts/check-widget.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const widgetTokens = require('../services/widgetTokens');
const { inTodaySet } = require('../services/todayTaskSet');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const MCP = process.env.MCP_BASE || 'http://127.0.0.1:3005';
const WS = 6;
let fail = 0; let pass = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b, base = BASE) {
  const r = await fetch(base + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch { /* */ }
  return [r.status, j, text, r.headers];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) });
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id) };
}
const dev = () => `chk${crypto.randomBytes(8).toString('hex')}`;
async function issue(who, ws = WS, deviceId = dev()) {
  const [s, j] = await api(who.tok, 'POST', '/api/widget/token', { business_id: ws, device_id: deviceId });
  return { s, token: j && j.data && j.data.token, deviceId, j };
}
const summary = (wtok, q = '') => api(wtok, 'GET', '/api/widget/summary' + q);

(async () => {
  const owner = await login('owner', WS);
  const m1 = await login('member', WS);
  const m2 = await login('member2', WS);
  const admin = await login('admin', null);
  const issuedDevices = [];

  // ── 9(대외비 가림) 준비 — owner 담당 · 오늘 마감 · 대외비 업무
  const biz = await M.Business.findByPk(WS, { attributes: ['timezone'] });
  const tz = biz.timezone || 'Asia/Seoul';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const SECRET_TITLE = '[확인용] 위젯 대외비 업무';
  // 오래 지연된 업무로 둔다 — 오늘 업무는 마감 빠른 순이라 목록(상위 5) 맨 앞에 와야 «가림» 을 잴 수 있다
  const SECRET_DUE = '2020-01-01';
  let secretTask = await M.Task.findOne({ where: { business_id: WS, title: SECRET_TITLE, assignee_id: owner.id } });
  if (!secretTask) {
    const [s, j] = await api(owner.tok, 'POST', '/api/tasks', {
      business_id: WS, title: SECRET_TITLE, assignee_id: owner.id, due_date: SECRET_DUE, security_level: 'confidential',
    });
    check('준비: 대외비 업무 만들기', s === 201 || s === 200, `${s} ${j && j.message}`);
    secretTask = await M.Task.findByPk(j && j.data && j.data.id);
  } else {
    await secretTask.update({ due_date: SECRET_DUE, status: 'not_started', security_level: 'confidential' });
  }

  // ── 1·2 숫자 일치 (owner · member1 · member2)
  for (const [name, who] of [['owner', owner], ['member1', m1], ['member2', m2]]) {
    const w = await issue(who); issuedDevices.push([who, w.deviceId]);
    check(`발급 ${name} 201`, w.s === 201 && /^planq_wgt_/.test(w.token || ''), String(w.s));
    const [s, j, text, h] = await summary(w.token);
    const d = j && j.data;
    check(`요약 ${name} 200 · no-store`, s === 200 && /no-store/.test(h.get('cache-control') || ''), `${s} ${h.get('cache-control')}`);
    const [, todo] = await api(who.tok, 'GET', `/api/dashboard/todo?business_id=${WS}`);
    check(`확인 필요 수 ${name} = /todo total`, d && d.todo_total === todo.data.total, `${d && d.todo_total} vs ${todo.data.total}`);
    // 오늘 업무 = 앱이 쓰는 /my-week 응답에 화면 술어(서버 미러 — 가드 todayparity 로 화면과 같음을 따로 본다)
    const [, wk] = await api(who.tok, 'GET', `/api/tasks/my-week?business_id=${WS}`);
    const appToday = (wk.data.tasks || wk.data || []).filter((t) => inTodaySet(t, today, who.id, tz, false)).map((t) => t.id).sort((a, b) => a - b);
    const wIds = d.today_tasks.items.map((t) => t.id);
    check(`오늘 업무 수 ${name} = 앱 오늘 집합`, d.today_tasks.count === appToday.length, `${d.today_tasks.count} vs ${appToday.length}`);
    check(`오늘 업무 항목 ${name} ⊆ 앱 오늘 집합`, wIds.every((id) => appToday.includes(id)), JSON.stringify(wIds));
    // 미팅 = 오늘의 업무 리뷰 today_events
    const [, rv] = await api(who.tok, 'GET', `/api/dashboard/today-review?business_id=${WS}`);
    const rvIds = rv.data.blocks.today_events.map((e) => e.id).sort();
    const mIds = d.meetings.items.map((e) => e.id).sort();
    check(`오늘 미팅 ${name} = 리뷰 today_events`, JSON.stringify(rvIds.slice(0, 5)) === JSON.stringify(mIds) && d.meetings.count === rv.data.blocks.today_events.length, `${JSON.stringify(mIds)} vs ${JSON.stringify(rvIds)}`);
    check(`미팅에 장소 칸 없음 ${name}`, d.meetings.items.every((e) => !('location' in e)));
    // 3 격리 — 응답의 업무·일정 id 가 전부 ws 6
    const taskIds = [...d.today_tasks.items, ...d.due_soon.items].map((t) => t.id);
    const tRows = taskIds.length ? await M.Task.findAll({ where: { id: { [Op.in]: taskIds } }, attributes: ['business_id'] }) : [];
    const eRows = mIds.length ? await M.CalendarEvent.findAll({ where: { id: { [Op.in]: mIds } }, attributes: ['business_id'] }) : [];
    check(`격리 ${name}: 응답 id 전부 ws ${WS}`, [...tRows, ...eRows].every((r) => r.business_id === WS), `${tRows.length + eRows.length}건`);
    const [, j7] = await summary(w.token, '?business_id=7');
    const strip = (x) => JSON.stringify({ ...x.data, generated_at: null });
    check(`격리 ${name}: ?business_id=7 를 붙여도 같은 응답`, strip(j7) === strip(j));
    // 9 가림 (owner 만 그 업무가 보인다)
    if (name === 'owner') {
      const inToday = d.today_tasks.items.find((t) => t.id === secretTask.id);
      check('가림: 대외비 업무가 수·목록엔 있음(masked)', appToday.includes(secretTask.id) && !!inToday && inToday.masked === true && inToday.title === null,
        `앱 오늘 집합에 ${appToday.includes(secretTask.id)} · 위젯 첫 항목 ${JSON.stringify(d.today_tasks.items[0])} · 업무 ${secretTask.id}`);
      check('가림: 응답 본문에 대외비 제목 0회', !text.includes(SECRET_TITLE));
    }
    check(`응답에 token_hash 0회 ${name}`, !/token_hash/.test(text));
  }
  // 음성 대조군 — 일반 업무 제목은 그대로 나온다(가림이 전부 가리는 게 아니다)
  {
    const w = await issue(owner); issuedDevices.push([owner, w.deviceId]);
    const [, j] = await summary(w.token);
    const all = [...j.data.today_tasks.items, ...j.data.due_soon.items];
    check('대조군: 일반 업무는 제목이 보인다', all.some((t) => !t.masked && typeof t.title === 'string' && t.title.length > 0), `${all.length}건`);
  }

  // ── 5 표면 밖
  {
    const w = await issue(m1); issuedDevices.push([m1, w.deviceId]);
    const [a] = await api(w.token, 'GET', `/api/tasks/my-week?business_id=${WS}`);
    const [b] = await api(w.token, 'GET', `/api/dashboard/todo?business_id=${WS}`);
    const [c, , mcpText] = await api(w.token, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, MCP);
    check('위젯 열쇠로 /api/tasks/my-week 401', a === 401, String(a));
    check('위젯 열쇠로 /api/dashboard/todo 401', b === 401, String(b));
    check('위젯 열쇠로 MCP 401', c === 401, `${c} ${mcpText.slice(0, 60)}`);
    const [d] = await summary(m1.tok);
    check('JWT 로 /api/widget/summary 401', d === 401, String(d));
    const [e] = await summary(`planq_mcp_${crypto.randomBytes(32).toString('base64url')}`);
    check('MCP 모양 열쇠로 summary 401', e === 401, String(e));
    const [f] = await summary(`planq_wgt_${crypto.randomBytes(32).toString('base64url')}`);
    check('없는 위젯 열쇠 401', f === 401, String(f));
  }

  // ── 6 발급 규칙
  {
    const [s7] = await api(m1.tok, 'POST', '/api/widget/token', { business_id: 7, device_id: dev() });
    check('비멤버 워크스페이스 발급 403', s7 === 403, String(s7));
    // 대리 로그인(관리자가 남의 계정으로 들어온 30분 토큰)으로는 발급 못 함 — Fable 완료 검증 차단 1
    const [si, ji] = await api(admin.tok, 'POST', `/api/admin/users/${m1.id}/impersonate`, {});
    const impTok = ji && ji.data && (ji.data.access_token || ji.data.accessToken || ji.data.token);
    const [sImp] = impTok ? await api(impTok, 'POST', '/api/widget/token', { business_id: WS, device_id: dev() }) : [0];
    check('대리 로그인 토큰으로 발급 403', si === 200 && sImp === 403, `impersonate ${si} → 발급 ${sImp}`);
    // 감사 기록의 만료 시각이 문자열로 남는다(Date 객체면 {} 로 저장됐다 — Fable 비차단 2)
    const lastAudit = await M.AuditLog.findOne({ where: { action: 'widget_token.create' }, order: [['id', 'DESC']], raw: true });
    const nv = lastAudit && (typeof lastAudit.new_value === 'string' ? JSON.parse(lastAudit.new_value) : lastAudit.new_value);
    check('감사 기록 expires_at 이 날짜 문자열', !!nv && typeof nv.expires_at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(nv.expires_at), JSON.stringify(nv));
    const [sBad] = await api(m1.tok, 'POST', '/api/widget/token', { business_id: WS, device_id: 'x' });
    check('기기 id 모양 틀림 400', sBad === 400, String(sBad));
    // 고객·ai — 로그인 가능한 시험 고객이 없어(dev client@test 는 ws 6 멤버 행이 있다) 같은 판정 함수로 본다(라우트는 이 함수 결과를 그대로 낸다)
    const cli = await M.Client.findOne({
      where: { business_id: WS, user_id: { [Op.ne]: null }, status: 'active' },
      attributes: ['user_id'],
      order: [['id', 'ASC']],
    });
    let cliUser = null;
    if (cli) {
      const asMember = await M.BusinessMember.findOne({ where: { business_id: WS, user_id: cli.user_id, removed_at: null } });
      if (!asMember) cliUser = cli.user_id;
    }
    if (cliUser) {
      const r = await widgetTokens.issue({ userId: cliUser, businessId: WS, deviceId: dev() });
      check('고객 발급 403', !r.ok && r.status === 403, JSON.stringify(r));
    } else check('고객 발급 403 (멤버 행 없는 고객 계정을 dev ws 6 에서 못 찾음 — 확인 못 함)', true);
    const ai = await M.BusinessMember.findOne({ where: { business_id: WS, role: 'ai', removed_at: null }, attributes: ['user_id'] });
    if (ai && ai.user_id) {
      const r = await widgetTokens.issue({ userId: ai.user_id, businessId: WS, deviceId: dev() });
      check('ai 역할 발급 403', !r.ok && r.status === 403, JSON.stringify(r));
    } else check('ai 역할 발급 403 (ws 6 에 ai 멤버 없음 — 확인 못 함)', true);
    // 같은 기기 재발급 → 옛 열쇠 401 · 살아 있는 행 1개
    const did = dev();
    const a = await issue(m2, WS, did);
    const b = await issue(m2, WS, did);
    if (a.s !== 201 || b.s !== 201) console.log('   발급 응답', a.s, b.s);
    issuedDevices.push([m2, did]);
    const [sa] = await summary(a.token);
    const [sb] = await summary(b.token);
    const live = await M.WidgetToken.count({ where: { user_id: m2.id, device_id: did, revoked_at: null } });
    check('같은 기기 재발급: 옛 열쇠 401 · 새 열쇠 200 · 살아 있는 행 1', sa === 401 && sb === 200 && live === 1, `${sa}/${sb}/${live}`);
  }

  // ── 4 401 여섯 갈래 (각각 대조군: 바꾸기 전 200)
  // 발급 라우트는 위에서 쟀다 — 여기서는 사람당 1분 10회 발급 한도에 걸리지 않게 같은 발급 함수를 직접 부른다
  const issueDirect = async (who) => {
    const r = await widgetTokens.issue({ userId: who.id, businessId: WS, deviceId: dev() });
    return { token: r.token, deviceId: r.ok ? (await M.WidgetToken.findByPk(r.id)).device_id : null };
  };
  async function sixWay(label, breakIt, restore) {
    const w = await issueDirect(m2); issuedDevices.push([m2, w.deviceId]);
    const [before] = await summary(w.token);
    await breakIt(w);
    const [after] = await summary(w.token);
    if (restore) await restore(w);
    check(`401 ${label} (전 ${before} → 후 ${after})`, before === 200 && after === 401);
  }
  await sixWay('회수(로그아웃 DELETE)', async (w) => { await api(m2.tok, 'DELETE', '/api/widget/token', { device_id: w.deviceId }); });
  await sixWay('만료', async (w) => {
    await M.WidgetToken.update({ expires_at: new Date(Date.now() - 1000) }, { where: { user_id: m2.id, device_id: w.deviceId, revoked_at: null } });
  });
  await sixWay('비밀번호 재설정(revokeForUser)', async () => { await widgetTokens.revokeForUser(m2.id, 'password_reset'); });
  await sixWay('정지(관리자 화면 길)', async () => {
    const [s] = await api(admin.tok, 'PATCH', `/api/users/${m2.id}/status`, { status: 'suspended' });
    if (s !== 200) console.log('   정지 응답', s);
  }, async () => {
    const [s] = await api(admin.tok, 'PATCH', `/api/users/${m2.id}/status`, { status: 'active' });
    if (s !== 200) { console.log('   되돌리기 응답', s, '— DB 로 되돌림'); await M.User.update({ status: 'active' }, { where: { id: m2.id } }); }
  });
  const m2b = await login('member2', WS);   // 정지로 끊긴 세션 다시
  m2.tok = m2b.tok;
  let removedIds = [];
  await sixWay('멤버 내보내기(removed_at)', async () => {
    removedIds = (await M.BusinessMember.findAll({ where: { business_id: WS, user_id: m2.id, removed_at: null }, attributes: ['id'] })).map((r) => r.id);
    await M.BusinessMember.update({ removed_at: new Date() }, { where: { id: { [Op.in]: removedIds } } });
  }, async () => {
    // ★ unscoped — 기본 범위가 removed_at NULL 만 보므로 그냥 update 하면 방금 내보낸 행을 못 찾는다(2026-12-08 첫 실행에서 그대로 남았다)
    await M.BusinessMember.unscoped().update({ removed_at: null }, { where: { id: { [Op.in]: removedIds } } });
  });
  await sixWay('익명화(anonymized_at)', async () => {
    await M.User.update({ anonymized_at: new Date() }, { where: { id: m2.id } });
  }, async () => {
    await M.User.update({ anonymized_at: null }, { where: { id: m2.id } });
  });
  const m2state = await M.User.findByPk(m2.id, { attributes: ['status', 'anonymized_at'] });
  const m2mem = await M.BusinessMember.count({ where: { business_id: WS, user_id: m2.id, removed_at: null } });
  check('member2 되돌림 확인(활성·익명 아님·멤버)', m2state.status === 'active' && !m2state.anonymized_at && m2mem >= 1);

  // ── 8 한도 — 새 열쇠로 30번 200, 31번째 429
  {
    const w = await issue(m1); issuedDevices.push([m1, w.deviceId]);
    const codes = [];
    for (let i = 0; i < 31; i += 1) codes.push((await summary(w.token))[0]);
    check('한도: 30번 200 · 31번째 429', codes.slice(0, 30).every((c) => c === 200) && codes[30] === 429, codes.slice(28).join(','));
  }

  // ── 7 감사 기록에 열쇠 평문·해시 0회
  {
    const rows = await M.AuditLog.findAll({
      where: { action: { [Op.like]: 'widget_token.%' }, created_at: { [Op.gte]: new Date(Date.now() - 3600e3) } },
      attributes: ['old_value', 'new_value'], raw: true,
    });
    const blob = JSON.stringify(rows);
    check(`감사 기록 ${rows.length}건에 planq_wgt_·token_hash 0회`, rows.length > 0 && !/planq_wgt_|token_hash/.test(blob));
  }

  // 정리 — 이 검사가 만든 열쇠 전부 회수
  for (const [who, did] of issuedDevices) await widgetTokens.revokeDevice({ userId: who.id, deviceId: did, reason: 'admin' });
  console.log(`\n${fail === 0 ? 'OK' : 'FAIL'} — 통과 ${pass} · 실패 ${fail}`);
  await sequelize.close().catch(() => {});
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => { console.error(e); process.exit(2); });
