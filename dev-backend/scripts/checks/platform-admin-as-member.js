#!/usr/bin/env node
// 플랫폼 관리자가 «들어가 있는» 워크스페이스에선 그 역할만 따른다 — 회귀 검사 (2026-12-19 · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §7 B1)
//   실제 HTTP(3003) + dev DB. 시험 계정 admin@test(플랫폼 관리자)을 ws 6 에 member 로 넣고(시험 행) 검사한 뒤 되돌린다.
//   양성 대조군: 시험 멤버 행을 지우고 같은 주소를 부르면 «닫힘» 이 «열림» 으로 뒤집혀야 한다(검사가 멤버십을 재고 있다는 증명).
//   사용: node scripts/checks/platform-admin-as-member.js
require('dotenv').config({ quiet: true });
const crypto = require('crypto');
const M = require('../../models');

const BASE = process.env.API_BASE || 'http://127.0.0.1:3003';
const WS = 6;        // admin 을 멤버로 넣는 곳
const WS_OTHER = 7;  // admin 이 멤버가 아닌 곳 — 종전 통과 유지
let fail = 0; let pass = 0;
function check(name, ok, detail) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`);
  if (ok) pass += 1; else fail += 1;
}
function devCode(as, ws) {
  const S = process.env.DEV_LOGIN_SECRET;
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload = b64u(JSON.stringify({ as, scope: ws ? { ws } : {}, exp: Date.now() + 60000, n: crypto.randomBytes(8).toString('hex'), next: '/' }));
  return `v1.${payload}.${b64u(crypto.createHmac('sha256', S).update(payload).digest())}`;
}
async function api(tok, m, p, b, ws = WS) {
  const r = await fetch(BASE + p, {
    method: m,
    headers: { 'Content-Type': 'application/json', ...(ws ? { 'X-Workspace-Id': String(ws) } : {}), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
    body: b ? JSON.stringify(b) : undefined,
  });
  return [r.status, await r.json().catch(() => null)];
}
async function login(as, ws) {
  const [s, j] = await api(null, 'POST', '/api/auth/dev-login', { code: devCode(as, ws) }, null);
  if (s !== 200) throw new Error(`dev-login ${as} ${s} ${JSON.stringify(j)}`);
  const d = j.data;
  return { tok: d.access_token || d.accessToken || d.token, id: Number((d.user || d.userData || {}).id) };
}
const convIds = (j) => new Set(((j && j.data) || []).map((c) => c.id));

(async () => {
  const admin = await login('admin');
  const owner = await login('owner', WS);
  const m1 = await login('member', WS);
  const tag = Date.now().toString(36).slice(-4);

  // 준비: admin 이 참여하지 않은 프로젝트 대화(ws6 의 프로젝트 방) + owner 의 «나만 보기» 업무
  const projConv = await M.Conversation.findOne({ where: { business_id: WS, channel_type: 'internal' }, order: [['id', 'ASC']] });
  if (!projConv || !projConv.project_id) throw new Error('ws6 프로젝트 내부 방이 없다');
  const [ts, tj] = await api(owner.tok, 'POST', '/api/tasks', { business_id: WS, title: `[확인용] 플랫폼관리자 멤버 검사 ${tag}`, assignee_id: owner.id, vlevel: 'L1' });
  const taskId = tj && tj.data && (tj.data.id || (tj.data.task && tj.data.task.id));
  if (!taskId) throw new Error(`L1 업무 만들기 실패 ${ts} ${JSON.stringify(tj)}`);
  const otherConvCount = await M.Conversation.count({ where: { business_id: WS_OTHER } });

  // 대조군 먼저 — 멤버 행 없음(종전 = 플랫폼 관리자 통과)
  const [c0s, c0] = await api(admin.tok, 'GET', `/api/conversations/${WS}`);
  const [t0s] = await api(admin.tok, 'GET', `/api/tasks/${taskId}/detail`);
  check('대조군(멤버 아님) — ws6 대화 목록에 참여 안 한 프로젝트 방이 보인다', c0s === 200 && convIds(c0).has(projConv.id), { c0s });
  // 항목 id 주소(워크스페이스 번호 없음)는 멤버가 아닌 워크스페이스여도 이제 닫힌다 — 설계 §6.1 의 의도된 좁힘
  check('설계 §6.1 — 워크스페이스 번호 없는 항목 주소는 멤버 아님에도 닫힘(403/404)', t0s === 403 || t0s === 404, { t0s });
  const [ow0s] = await api(owner.tok, 'GET', `/api/tasks/${taskId}/detail`);
  check('대조군 — 그 업무는 있다(작성자 owner 200)', ow0s === 200, { ow0s });

  // 시험 행: admin → ws6 member
  const bm = await M.BusinessMember.create({ business_id: WS, user_id: admin.id, role: 'member', joined_at: new Date() });
  try {
    // ① 대화 목록 — 참여 안 한 프로젝트 방 없음 · 그 방 읽기 403
    const [c1s, c1] = await api(admin.tok, 'GET', `/api/conversations/${WS}`);
    check('① 멤버면 참여 안 한 프로젝트 방이 목록에 없다', c1s === 200 && !convIds(c1).has(projConv.id), { c1s, n: c1 && c1.data && c1.data.length });
    const [c2s] = await api(admin.tok, 'GET', `/api/conversations/${WS}/${projConv.id}`);
    check('① 그 방을 직접 열면 403/404', c2s === 403 || c2s === 404, { c2s });
    // ② 항목 id 주소 — 남의 «나만 보기» 업무
    const [t1s] = await api(admin.tok, 'GET', `/api/tasks/${taskId}/detail`);
    check('② 남의 «나만 보기» 업무 403/404', t1s === 403 || t1s === 404, { t1s });
    // ③ 워크스페이스 설정 쓰기 403 (빈 본문 — 쓰기 없음)
    const [b1s] = await api(admin.tok, 'PUT', `/api/businesses/${WS}`, {});
    check('③ 워크스페이스 설정 바꾸기 403', b1s === 403, { b1s });
    // ④ 플랫폼 운영 문은 그대로
    const [a1s] = await api(admin.tok, 'GET', '/api/admin/overview');
    check('④ /api/admin/overview 200', a1s === 200, { a1s });
    const [a2s] = await api(admin.tok, 'GET', '/api/feedback/admin');
    check('④ requireRole 문(/api/feedback/admin) 200', a2s === 200, { a2s });
    // ⑤ (e) 플랫폼 업무 문 — admin_only 403 이 아니라 그 뒤 단계(없는 결제 404/400)
    const [e1s, e1] = await api(admin.tok, 'POST', `/api/plan/${WS}/addons/orders/999999999/mark-paid`, {});
    check('⑤ 애드온 입금 확인 문이 admin_only 로 막히지 않는다', e1s !== 403 && e1s < 500, { e1s, code: e1 && (e1.code || e1.message) });
    // ⑥ 멤버가 아닌 ws7 은 번호를 밝히면 종전 통과
    const [o1s, o1] = await api(admin.tok, 'GET', `/api/conversations/${WS_OTHER}`, null, WS_OTHER);
    check('⑥ 멤버 아닌 ws7 대화 목록 통과(종전과 같은 수)', o1s === 200 && ((o1 && o1.data) || []).length >= Math.min(otherConvCount, 1), { o1s, got: o1 && o1.data && o1.data.length, otherConvCount });
    // ⑦ getUserScope 둘째 겹
    const { getUserScope } = require('../../middleware/access_scope');
    const s6 = await getUserScope(admin.id, WS, 'platform_admin');
    const s7 = await getUserScope(admin.id, WS_OTHER, 'platform_admin');
    check('⑦ getUserScope(ws6) = 멤버 · 플랫폼 통과 없음', s6.isPlatformAdmin === false && s6.isMember === true && s6.businessRole === 'member', { p: s6.isPlatformAdmin, m: s6.isMember, r: s6.businessRole });
    check('⑦ getUserScope(ws7) = 플랫폼 통과 유지', s7.isPlatformAdmin === true, { p: s7.isPlatformAdmin });
    // ⑧ 보통 멤버(member1)는 영향 없음 — 같은 업무 403, 대화 목록 200
    const [n1s] = await api(m1.tok, 'GET', `/api/tasks/${taskId}/detail`);
    const [n2s] = await api(m1.tok, 'GET', `/api/conversations/${WS}`);
    check('⑧ member1: 남의 «나만 보기» 업무 403/404 · 대화 목록 200', (n1s === 403 || n1s === 404) && n2s === 200, { n1s, n2s });
    // ⑨ 멤버인 ws6 주소에 멤버 아닌 ws7 번호를 실어도 내려간 역할 그대로(2026-12-19 Fable 게이트 FAIL 차단 1 — 쿼리 하나로 자기 역할을 owner 로 올렸다)
    const [g1s] = await api(admin.tok, 'PATCH', `/api/businesses/${WS}/members/${bm.id}/role?business_id=${WS_OTHER}`, { role: 'owner' });
    await bm.reload();
    check('⑨ ?business_id=ws7 을 붙여도 자기 역할 올리기 403 · 역할 member 그대로', g1s === 403 && bm.role === 'member', { g1s, role: bm.role });
    const [g2s] = await api(admin.tok, 'PATCH', `/api/businesses/${WS}/members/${bm.id}/role`, { business_id: WS_OTHER, role: 'owner' });
    await bm.reload();
    check('⑨ 본문 business_id=ws7 도 403 · 역할 member 그대로', g2s === 403 && bm.role === 'member', { g2s, role: bm.role });
    // ⑩ 경로에 워크스페이스가 없는 항목 주소 + ?business_id=<멤버 아닌 ws7> — 쿼리 번호로는 통과를 남기지 않는다(2026-12-19 Fable 재판정 FAIL B1/B2)
    //   owner 가 적은 프로젝트 이력 한 줄을 admin(ws6 멤버)이 지우려 한다: 쿼리 없이 403 · 쿼리 붙여도 403 · 행은 그대로.
    //   멤버가 볼 수 있는 «전체 공개» 프로젝트여야 한다 — 못 보는 프로젝트면 권한 판정 전에 403 이라 이 검사가 아무것도 안 잰다(대조군으로 확인).
    const proj = await M.Project.findOne({ where: { business_id: WS, visibility: 'workspace', status: 'active' }, attributes: ['id'], order: [['id', 'ASC']] });
    const [hs, hj] = await api(owner.tok, 'POST', `/api/projects/${proj.id}/history-entries`, { title: `[확인용] 플랫폼관리자 이력 검사 ${tag}` });
    const entryId = hj && hj.data && hj.data.id;
    if (!entryId) check('⑩ 준비 — owner 이력 한 줄', false, { hs, hj });
    else {
      const [h1s] = await api(admin.tok, 'DELETE', `/api/projects/${proj.id}/history-entries/${entryId}`);
      const [h2s] = await api(admin.tok, 'DELETE', `/api/projects/${proj.id}/history-entries/${entryId}?business_id=${WS_OTHER}`);
      const [h3s] = await api(admin.tok, 'DELETE', `/api/projects/${proj.id}/history-entries/${entryId}`, { business_id: WS_OTHER });
      const row = await M.ProjectHistoryEntry.findByPk(entryId, { attributes: ['deleted_at'], raw: true });
      check('⑩ 항목 주소 + 쿼리·본문 ws7 — 남의 이력 지우기 403 · 행 그대로', h1s === 403 && h2s === 403 && h3s === 403 && row && row.deleted_at === null, { h1s, h2s, h3s, deleted_at: row && row.deleted_at });
      await M.ProjectHistoryEntry.destroy({ where: { id: entryId } });
    }
    // ⑪ 주소 번호를 `6e3`·`6.5` 로 — 판정과 처리부(parseInt → 6)가 다르게 읽던 것(2026-12-19 Fable 3차 FAIL). 대표 전용 문이 열리면 안 된다.
    for (const w of ['6e3', '6.5']) {
      const [x1] = await api(admin.tok, 'GET', `/api/activity/${w}?limit=3`);
      const [x2] = await api(admin.tok, 'GET', `/api/signatures/manage/${w}`);
      const [x3] = await api(admin.tok, 'GET', `/api/businesses/${w}/external-connections?include_legacy=true`);
      const [x4, j4] = await api(admin.tok, 'POST', `/api/businesses/${w}/email-accounts`, { scope: 'team', email: 'x' });
      const closed = (st) => st === 400 || st === 403 || st === 404;
      const m4 = String((j4 && (j4.code || j4.message)) || '');
      const x4closed = closed(x4) && !/invalid_email/.test(m4);   // 400 invalid_email = 관리자 문을 통과해 본문 검사까지 갔다
      check(`⑪ 주소 ${w} — 감사 기록·서명 관리·외부 연결·공용 메일함 등록 문이 열리지 않는다`, closed(x1) && closed(x2) && closed(x3) && x4closed, { x1, x2, x3, x4, m4 });
    }
    // /me 는 여전히 플랫폼 관리자라고 말한다(관리 화면 길목)
    const [me1s, me1] = await api(admin.tok, 'GET', '/api/auth/me');
    const meUser = me1 && me1.data && (me1.data.user || me1.data);
    check('/api/auth/me 의 platform_role 은 그대로 platform_admin', me1s === 200 && meUser && meUser.platform_role === 'platform_admin', { me1s, pr: meUser && meUser.platform_role });
  } finally {
    await bm.destroy();
  }

  // 양성 대조군 — 멤버 행을 지우면 다시 열린다
  const [r1s, r1] = await api(admin.tok, 'GET', `/api/conversations/${WS}`);
  check('대조군(행 지운 뒤) — 프로젝트 방이 다시 보인다', r1s === 200 && convIds(r1).has(projConv.id), { r1s });

  // 시험 업무 정리 — 지우는 주소는 /api/tasks/by-business/:biz/:id (옛 /api/tasks/:id 는 안 지워져 돌릴 때마다 남았다 — Fable 지적 11)
  const [ds] = await api(owner.tok, 'DELETE', `/api/tasks/by-business/${WS}/${taskId}`);
  if (ds >= 300) await M.Task.destroy({ where: { id: taskId } });
  console.log(`\n[platform-admin-as-member] PASS ${pass} · FAIL ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERROR', e.message); process.exit(2); });
