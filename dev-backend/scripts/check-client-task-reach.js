#!/usr/bin/env node
// 고객의 «이름 박힌 업무» — 프로젝트에서 빠지거나 회사가 보관되면 상세·목록·실시간·알림이 함께 닫히는가 (2026-12-25 D98)
//   개발 DB·개발서버 전용. 시험 워크스페이스(6)에 임시 계정·프로젝트·업무를 만들고 지운다. 실제 메일은 개발에서 나가지 않는다.
//   ① 붙어 있을 때 열림(대조) ② 빼기·보관 → 닫힘 ③ 복귀 ④ 술어를 끄면 다시 열린다(양성 대조) ⑤ 직원은 전후가 같다 ⑥ 옛 초대 문 410
//   node scripts/check-client-task-reach.js
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { Op } = require('sequelize');
const M = require('../models');
const { sequelize } = require('../config/database');
const AS = require('../middleware/access_scope');
const Reach = require('../services/clientTaskReach');
const NR = require('../services/notifyRecipient');
const { notify } = require('../routes/notifications');
const jwt = require('jsonwebtoken');
const { io: connect } = require('../../dev-frontend/node_modules/socket.io-client');

const BIZ = 6; const BASE = `http://127.0.0.1:${process.env.PORT || 3003}`; const T0 = Date.now();
let bad = 0;
const ok = (name, cond, extra = '') => { if (!cond) bad += 1; console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
  const users = []; const clients = []; const tasks = []; const projs = []; const socks = [];
  const sign = (u) => ({ id: u.id, token: jwt.sign({ userId: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '10m' }) });
  const who = async (e) => sign(await M.User.findOne({ where: { email: `${e}@test.planq.kr` } }));
  const req = (u, method, path, body) => fetch(BASE + path, { method, headers: { Authorization: `Bearer ${u.token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const call = async (u, method, path, body) => { const r = await req(u, method, path, body); if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${(await r.text()).slice(0, 200)}`); return r.json(); };
  try {
    const [owner, mem] = [await who('owner'), await who('member1')];
    const person = async (tag, client = true) => {
      const u = await M.User.create({ email: `zz-reach-${users.length}-${T0}@test.planq.kr`, name: `[시험] ${tag}`, password_hash: 'x' }); users.push(u.id);
      const p = { ...sign(u), tag };
      if (client) { const c = await M.Client.create({ business_id: BIZ, user_id: u.id, display_name: `[시험] ${tag}`, status: 'active' }); clients.push(c.id); p.client = c.id; }
      return p;
    };
    const proj = await M.Project.create({ business_id: BIZ, name: '[시험] 이름 업무', owner_user_id: owner.id, visibility: 'members', kind: 'client' }); projs.push(proj.id);
    await M.ProjectMember.create({ project_id: proj.id, user_id: mem.id });
    const link = (p, clientId = p.client, uid = p.id) => M.ProjectClient.create({ project_id: proj.id, client_id: clientId, contact_user_id: uid, contact_name: '[시험]' });
    const task = async (extra) => { const t = await M.Task.create({ business_id: BIZ, project_id: proj.id, title: `[시험] 이름 업무 ${tasks.length}`, created_by: owner.id, assignee_id: owner.id, status: 'in_progress', vlevel: 'L3', security_level: 'general', ...extra }); tasks.push(t.id); return t.id; };

    const removed = await person('뺄 고객'); const keep = await person('남는 고객'); const rowOnly = await person('고객 행으로만 붙음');
    const co = await person('보관될 회사'); const staffOfCo = await person('그 회사 담당자');
    let rl = await link(removed); await link(keep); await link(rowOnly, rowOnly.client, null); await link(staffOfCo, co.client);
    const seats = {};
    for (const p of [removed, keep, rowOnly, staffOfCo]) {
      seats[p.id] = {
        요청: await task({ request_by_user_id: p.id }),
        담당: await task({ assignee_id: p.id, request_by_user_id: owner.id }),
        컨펌: await task({ status: 'reviewing' }),
        '요청·나만 보기·기밀': await task({ request_by_user_id: p.id, vlevel: 'L1', security_level: 'confidential' }),
      };
      await M.TaskReviewer.create({ task_id: seats[p.id].컨펌, user_id: p.id, state: 'pending', is_client: true, added_by_user_id: owner.id });
      p.made = await task({ created_by: p.id });
      p.free = await task({ project_id: null, request_by_user_id: p.id });
      const s = connect(BASE, { auth: { token: p.token }, transports: ['websocket'], forceNew: true }); socks.push(s);
      p.got = []; p.rang = [];
      for (const ev of ['task:updated', 'task:new']) s.on(ev, (m) => { if (m.title) p.got.push(Number(m.id)); });
      s.on('notification:new', (m) => p.rang.push(m));
      await new Promise((res, rej) => { s.on('connect', res); s.on('connect_error', rej); });
    }
    // 한 사람에게 열린 문 전부 — [상세, 목록, 확인 필요, 요청한 업무, 내 주간, 새 댓글 알림, 실시간] 이 업무들에 대해 몇 건 열렸나
    const measure = async (p, ids, closed = false) => {
      const out = { 상세: 0, 목록: 0, 댓글쓰기: 0, 실시간: 0, 댓글알림: 0 };
      const listed = async (path) => { const r = await req(p, 'GET', path); const s = r.ok ? await r.text() : ''; return ids.filter((id) => new RegExp(`"(?:id|task_id)":${id}[,}]`).test(s)).length; };
      out.목록 = await listed(`/api/tasks/by-business/${BIZ}?limit=500`);
      out.확인필요 = await listed(`/api/dashboard/todo?business_id=${BIZ}`);
      out.요청목록 = await listed(`/api/tasks/requested?business_id=${BIZ}`);
      out.내주간 = await listed(`/api/tasks/my-week?business_id=${BIZ}`);
      out.오늘 = await listed(`/api/focus/daily-prompt-items?business_id=${BIZ}`);
      p.got.length = 0;
      await Promise.all(ids.map(async (id) => {
        if ((await req(p, 'GET', `/api/tasks/${id}/detail`)).status === 200) out.상세 += 1;
        if ((await req(p, 'POST', `/api/tasks/${id}/comments`, { content: '고객 글', visibility: 'shared' })).ok) out.댓글쓰기 += 1;
        const mark = `비밀${T0}-${id}-${Math.random().toString(36).slice(2, 7)}`;
        await call(owner, 'POST', `/api/tasks/${id}/comments`, { content: mark, visibility: 'shared' });
        await call(owner, 'PUT', `/api/tasks/by-business/${BIZ}/${id}`, { title: `[시험] 이름 업무 ${mark}` });
        // «온다» 는 올 때까지(최대 8초) · «안 온다» 는 4초 둔 뒤 — 같은 때 도는 대조군이 받는 것으로 충분한 시간인지 확인된다
        const rang = () => M.Notification.count({ where: { user_id: p.id, body: { [Op.like]: `%${mark}%` } } });
        for (let i = 0; i < (closed ? 1 : 16); i += 1) { await sleep(closed ? 4000 : 500); if (p.got.includes(id) && (await rang())) break; }
        if (p.got.includes(id)) out.실시간 += 1;
        const n = await rang(); out.댓글알림 += n;
        if (!closed && !n) { await sleep(8000); console.log(`   늦음/빠짐 «${p.tag}» 업무 ${id} · 8초 더 → ${await rang()}건`); }
      }));
      return out;
    };
    const all = (p) => [...Object.values(seats[p.id]), p.made];
    const zero = (r) => Object.values(r).every((n) => n === 0);
    const show = (r) => Object.entries(r).map(([k, v]) => `${k} ${v}`).join(' · ');
    const open5 = (r) => r.상세 === 5 && r.목록 === 5 && r.댓글쓰기 === 5 && r.실시간 >= 3 && r.댓글알림 === 5;

    // ① 붙어 있을 때 — 이 측정이 정말 잰다는 대조
    await Promise.all([removed, keep, rowOnly, staffOfCo].map(async (p) => { p.before = await measure(p, all(p)); }));
    for (const p of [removed, keep, rowOnly, staffOfCo]) { const r = p.before; ok(`붙어 있을 때 «${p.tag}» 다 열림(요청·담당·컨펌·기밀·작성)`, open5(r), show(r)); }

    // 고객의 «요청 업무 댓글» 목록 — 직원끼리 쓴 내부 댓글은 안 나간다(대조군: 공유 댓글은 나간다)
    for (const v of ['internal', 'shared']) await M.TaskComment.create({ task_id: keep.made, user_id: owner.id, content: `댓글-${v}-${T0}`, visibility: v });
    const rc = await (await req(keep, 'GET', `/api/tasks/requested-comments?business_id=${BIZ}`)).text();
    ok('고객 댓글 목록 — 내부 0 · 공유는 보임', !rc.includes(`댓글-internal-${T0}`) && rc.includes(`댓글-shared-${T0}`));

    // ② 빼기 · 회사 보관
    await call(owner, 'DELETE', `/api/projects/${proj.id}/clients/${rl.id}`);
    await call(owner, 'POST', `/api/clients/${BIZ}/${co.client}/archive`, { status: 'archived' });
    await Promise.all([removed, staffOfCo, keep, rowOnly].map(async (p) => { p.after = await measure(p, all(p), p === removed || p === staffOfCo); }));
    for (const p of [removed, staffOfCo]) {
      const r = p.after; ok(`닫힘 «${p.tag}» — 상세·목록·쓰기·실시간·알림 0`, zero(r), show(r));
      const f = await measure(p, [p.free]); ok(`  프로젝트 없는 자기 요청은 그대로`, f.상세 === 1 && f.목록 === 1 && f.댓글알림 === 1, show(f));
    }
    for (const p of [keep, rowOnly]) { const r = p.after; ok(`  대조군 «${p.tag}» 그대로`, open5(r) && JSON.stringify(r) === JSON.stringify(p.before), show(r)); }

    // 상태 전이 알림(entityType 을 안 싣는 문) — 링크로 걸리는가
    const cnt = (p) => M.Notification.count({ where: { user_id: p.id } });
    const [b1, b2] = [await cnt(removed), await cnt(keep)];
    for (const p of [removed, keep]) await call(owner, 'PUT', `/api/tasks/by-business/${BIZ}/${seats[p.id].요청}`, { status: 'completed' });
    await sleep(1200);
    ok('완료 알림 — 뺀 고객 0 · 대조군 남는 고객 1', (await cnt(removed)) === b1 && (await cnt(keep)) === b2 + 1, `뺀 ${await cnt(removed) - b1} · 남는 ${await cnt(keep) - b2}`);

    // 문 하나로 직접 — 링크만/entityType 만/업무 아님/예외
    const send = (p, extra) => notify({ userId: p.id, businessId: BIZ, eventKind: 'task', title: '[시험]', body: 'x', skipChannels: ['email', 'push'], ...extra });
    const tid = seats[removed.id].요청; const url = `https://dev.planq.kr/tasks?ws=6&task=${tid}`;
    ok('알림 문 — 링크만 · entityType 만 둘 다 걸림', (await send(removed, { link: url })).skipped === 'task_closed' && (await send(removed, { entityType: 'Task', entityId: tid })).skipped === 'task_closed');
    ok('  업무 아닌 알림은 그대로 온다', (await send(removed, { eventKind: 'invoice', link: '/bills?invoice=1', entityType: 'invoice', entityId: 1 })).inbox === true);
    const real = M.Task.findByPk; M.Task.findByPk = async () => { throw new Error('시험 예외'); };
    try { ok('  판정이 터지면 고객은 닫히고 직원은 받는다', (await send(keep, { link: url })).skipped === 'task_closed' && (await send(mem, { link: url })).inbox === true); } finally { M.Task.findByPk = real; }
    const row = { entity_type: 'task', entity_id: tid, link: url };
    ok('  쌓여 있던 알림의 재알림 메일도 빠진다 · 직원·남는 고객은 그대로', (await NR.openRows(removed.id, BIZ, [row])).length === 0 && (await NR.openRows(mem.id, BIZ, [row])).length === 1 && (await NR.openRows(keep.id, BIZ, [{ ...row, entity_id: seats[keep.id].담당 }])).length === 1);
    const det = (await call(owner, 'GET', `/api/tasks/${seats[removed.id]['요청·나만 보기·기밀']}/detail`).catch(() => null)); const kd = await call(owner, 'GET', `/api/tasks/${seats[keep.id]['요청·나만 보기·기밀']}/detail`);
    ok('  멤버 화면 «계속 보는 고객» 에서도 빠진다', det && (det.data.named_clients || []).length === 0 && (kd.data.named_clients || []).length === 1);

    // ④ 양성 대조 — 새 술어를 끄면 옛 증상이 되살아난다
    const keepFn = Reach.nameStillValid; const tk = await M.Task.findByPk(tid);
    ok('양성 대조 — 술어를 끄면 뺀 고객에게 다시 열리고 알림도 간다', !(await AS.canAccessTask(removed.id, tk)) && await (async () => { Reach.nameStillValid = async () => true; try { return (await AS.canAccessTask(removed.id, tk)) && (await send(removed, { link: url })).inbox === true; } finally { Reach.nameStillValid = keepFn; } })());

    // ③ 복귀
    rl = await call(owner, 'POST', `/api/projects/${proj.id}/clients`, { client_id: removed.client });
    await call(owner, 'POST', `/api/clients/${BIZ}/${co.client}/archive`, { status: 'active' });
    for (const p of [removed, staffOfCo]) { const r = await measure(p, all(p)); ok(`복귀 «${p.tag}» — 다시 붙이면/되살리면 열림`, open5(r), show(r)); }

    // ⑤ 직원·AI — 개발 DB 의 모든 활성 멤버 × 업무 표본에서 새 술어를 켜고 끈 판정이 같다
    const bms = await M.BusinessMember.findAll({ where: { removed_at: null }, attributes: ['user_id', 'business_id', 'role'], raw: true });
    let pairs = 0; let diff = 0;
    for (const m of bms.filter((x) => [3, 6, 7].includes(Number(x.business_id)))) {
      const scope = await AS.getUserScope(m.user_id, m.business_id);
      const ts = await M.Task.findAll({ where: { business_id: m.business_id }, order: [['id', 'DESC']], limit: 25 });
      if (Object.getOwnPropertySymbols(await Reach.namedTaskReachWhere(m.user_id, m.business_id)).length) diff += 1;
      for (const t of ts) { const a = await AS.canAccessTask(m.user_id, t, scope); Reach.nameStillValid = async () => true; const b = await AS.canAccessTask(m.user_id, t, scope); Reach.nameStillValid = keepFn; pairs += 1; if (a !== b) diff += 1; }
    }
    ok('직원 판정 전후 같음', diff === 0 && pairs > 300, `${pairs}쌍 · 다름 ${diff}`);

    // ⑥ 옛 초대 문 — 이메일로만 온 초대
    const arch = await person('보관 계정'); await M.Client.update({ status: 'archived' }, { where: { id: arch.client } });
    const fresh = await person('새 계정', false);
    const inv = async (n) => M.ProjectClient.create({ project_id: proj.id, contact_name: '[시험]', contact_email: `x${n}@test.planq.kr`, invite_token: `zzreach${T0}${n}`, invited_at: new Date() });
    const [i1, i2] = [await inv(1), await inv(2)];
    const [r1, r2] = [await req(arch, 'POST', `/api/projects/invite/${i1.invite_token}/accept`), await req(fresh, 'POST', `/api/projects/invite/${i2.invite_token}/accept`)];
    const r3 = await req(arch, 'POST', `/api/invites/${i1.invite_token}/accept`);
    await i1.reload(); await i2.reload();
    ok('옛 초대 문 — 보관 계정 410·연결 안 됨(새 문과 같음) · 대조군 새 계정 200', r1.status === 410 && r3.status === 410 && !i1.contact_user_id && r2.status === 200 && i2.contact_user_id === fresh.id, `${r1.status}·${r3.status}·${r2.status}`);
  } catch (e) { ok('실행', false, e.stack); } finally {
    for (const s of socks) s.close();
    await sleep(800);
    const del = async (n, f) => { try { await f(); } catch (e) { ok(`치우기 ${n}`, false, e.message); } };
    await del('알림', () => M.Notification.destroy({ where: { [Op.or]: [{ user_id: users }, { entity_type: 'task', entity_id: tasks }, { title: '[시험]' }] } }));
    if (tasks.length) { await del('댓글', () => M.TaskComment.destroy({ where: { task_id: tasks } })); await del('컨펌', () => M.TaskReviewer.destroy({ where: { task_id: tasks } })); await del('업무', () => M.Task.destroy({ where: { id: tasks }, force: true })); }
    for (const id of projs) await del('프로젝트', async () => { await M.ProjectClient.destroy({ where: { project_id: id } }); await M.ProjectMember.destroy({ where: { project_id: id } }); await M.Project.destroy({ where: { id } }); });
    await del('고객', () => M.Client.destroy({ where: { [Op.or]: [{ id: clients }, { user_id: users }] } }));
    for (const id of users) await del(`계정 ${id}`, () => M.User.destroy({ where: { id } }));
    console.log(bad ? `\n실패 ${bad}` : '\n전부 통과');
    await sequelize.close(); process.exit(bad ? 1 : 0);
  }
})();
