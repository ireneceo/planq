#!/usr/bin/env node
// 고객 / 외부 파트너 (D140) — 유형 저장·유지·고객 응답에서 숨김·필터·초대 문구. 개발 DB·개발서버 전용, 만든 것은 지운다.
//   node scripts/check-external-partner.js   (메일은 @test.planq.kr 만 · 개발에서는 발송이 꺼져 있다)
'use strict';
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const jwt = require('jsonwebtoken');
const M = require('../models');
const BIZ = 6; const BASE = `http://127.0.0.1:${process.env.PORT || 3003}`; const T0 = Date.now();
let bad = 0;
const ok = (name, cond, extra = '') => { if (!cond) bad += 1; console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ` — ${extra}` : ''}`); };
const hasKey = (v, key) => (Array.isArray(v) ? v.some((x) => hasKey(x, key)) : v && typeof v === 'object' ? Object.entries(v).some(([k, x]) => k === key || hasKey(x, key)) : false);

(async () => {
  if (process.env.NODE_ENV !== 'development') { console.error('개발서버에서만'); process.exit(1); }
  const { mailSendingOff } = require('../services/emailService');
  if (!mailSendingOff()) { console.error('메일 발송이 켜져 있다 — 멈춤'); process.exit(1); }
  const cids = []; let pid = null; const extra = []; const uids = [];
  const who = async (e) => { const u = await M.User.findOne({ where: { email: `${e}@test.planq.kr` } }); return { id: u.id, token: jwt.sign({ userId: u.id, email: u.email }, process.env.JWT_SECRET, { expiresIn: '10m' }) }; };
  const call = async (u, method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { ...(u ? { Authorization: `Bearer ${u.token}` } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => null); return { status: r.status, d: j?.data, j };
  };
  try {
    const owner = await who('owner'); const client = await who('client');
    const p = await call(owner, 'POST', '/api/projects', { business_id: BIZ, name: `partner-check-${T0}` });
    pid = p.d.id;
    const rowOf = async (id) => (await call(owner, 'GET', `/api/projects/${pid}`)).d.projectClients.find((c) => c.id === id);
    const add = async (body) => { const r = await call(owner, 'POST', `/api/projects/${pid}/clients`, body); if (r.d?.client_id && !cids.includes(r.d.client_id)) cids.push(r.d.client_id); return r; };

    const mail = `partner-${T0}@test.planq.kr`;
    const a = await add({ name: 'P1', email: mail, kind: 'freelancer' });
    ok('초대한 프리랜서 — 상세에 kind', (await rowOf(a.d.id))?.kind === 'freelancer' && !a.d.kind_kept, `HTTP ${a.status}`);
    const pcRow = await M.ProjectClient.findByPk(a.d.id);
    const inv = await call(null, 'GET', `/api/invites/${pcRow.invite_token}`);
    ok('토큰 조회 — 파트너 · 원래 유형 없음', inv.d?.invitee_role === 'partner' && !hasKey(inv.d, 'kind'));

    const b = await add({ name: 'P1b', email: mail, kind: 'customer' }); extra.push(b.d.id);
    ok('같은 메일을 고객으로 — 유형 유지하고 알림', b.d.kind_kept === true && b.d.client_kind === 'freelancer' && (await M.Client.findByPk(a.d.client_id)).kind === 'freelancer');

    const n = await add({ name: 'V1', kind: 'vendor', company_name: 'V Co' });
    const nc = await M.Client.findByPk(n.d.client_id);
    ok('이름만 — 유형·회사 저장', nc.kind === 'vendor' && nc.company_name === 'V Co' && nc.status === 'managed');
    const c = await add({ name: 'C1', email: `cust-${T0}@test.planq.kr` });
    const ci = await call(null, 'GET', `/api/invites/${(await M.ProjectClient.findByPk(c.d.id)).invite_token}`);
    ok('토큰 조회 — 고객', ci.d?.invitee_role === 'client');

    // «시작하기» 의 받은 초대 — 같은 파생값(원래 유형은 없음)
    for (const [mail, want] of [[`sig-p-${T0}@test.planq.kr`, 'partner'], [`sig-c-${T0}@test.planq.kr`, 'client']]) {
      await add({ name: 'S', email: mail, ...(want === 'partner' ? { kind: 'vendor' } : {}) });
      const su = await M.User.create({ email: mail, name: 'S', password_hash: 'x', email_verified_at: new Date(), status: 'active' }); uids.push(su.id);
      const mi = await call({ token: jwt.sign({ userId: su.id, email: mail }, process.env.JWT_SECRET, { expiresIn: '5m' }) }, 'GET', '/api/me/invites');
      const rows = Array.isArray(mi.d) ? mi.d : (mi.d?.invites || mi.d?.items || []);
      ok(`받은 초대 — ${want}`, rows.length === 1 && rows[0].invitee_role === want && !hasKey(rows, 'kind') && !hasKey(rows, 'invite_token'), JSON.stringify(rows).slice(0, 60));
    }

    // 고객 계정을 붙이고 그 눈으로 본다
    const cl = await M.Client.findOne({ where: { business_id: BIZ, user_id: client.id, status: 'active' } });
    const own = await call(owner, 'POST', `/api/projects/${pid}/clients`, { client_id: cl.id });
    const det = await call(client, 'GET', `/api/projects/${pid}`);
    const list = await call(client, 'GET', `/api/projects?business_id=${BIZ}`);
    const pcsOf = (x) => x.projectClients || [];
    const mineInList = (list.d || []).find((x) => x.id === pid);
    ok('고객 응답(상세·목록)에 유형 없음', det.status === 200 && !!mineInList && pcsOf(det.d).length >= 4 && !hasKey(pcsOf(det.d), 'kind') && !hasKey((list.d || []).map(pcsOf), 'kind'), `줄 ${pcsOf(det.d).length}`);
    const ol = (await call(owner, 'GET', `/api/projects?business_id=${BIZ}`)).d.find((x) => x.id === pid);
    ok('대조 — 직원 목록에는 유형 있음', pcsOf(ol).filter((x) => x.kind === 'freelancer' || x.kind === 'vendor').length === 4);

    const ext = async (u) => call(u, 'GET', `/api/tasks/by-business/${BIZ}/assignable-externals?project_id=${pid}`);
    ok('담당자 후보 — 고객 계정은 403', (await ext(client)).status === 403);
    const e1 = (await ext(owner)).d;
    ok('담당자 후보 — 계정 있는 사람만', e1.some((x) => x.user_id === client.id) && !e1.some((x) => cids.includes(x.client_id)));
    await call(owner, 'DELETE', `/api/projects/${pid}/clients/${own.d.id}`);
    ok('빼면 후보에서 사라짐', !(await ext(owner)).d.some((x) => x.user_id === client.id));

    const sale = async (k) => call(owner, 'GET', `/api/sale/${BIZ}/clients?limit=500${k ? `&kind=${k}` : ''}`);
    const [all, cust, part, zzz, sum] = await Promise.all([sale(), sale('customer'), sale('partner'), sale('zzz'), call(owner, 'GET', `/api/sale/${BIZ}/summary`)]);
    const tot = (r) => r.j.pagination.total;
    ok('Q sales 필터', part.d.every((x) => x.kind !== 'customer') && cust.d.every((x) => x.kind === 'customer') && part.d.length >= 2 && tot(cust) + tot(part) === tot(all) && tot(zzz) === tot(all), `전체 ${tot(all)} = 고객 ${tot(cust)} + 파트너 ${tot(part)}`);
    ok('Q sales 숫자 = 목록', sum.d.kind_counts.customer === tot(cust) && sum.d.kind_counts.partner === tot(part));

    const { inviteEmailHtml } = require('../services/emailService')._mailLangTest;
    for (const lang of ['ko', 'en']) for (const kind of ['project', 'workspace_client']) {
      const h = (partner) => inviteEmailHtml({ workspaceName: 'WS', inviterName: 'I', targetName: 'T', kind, contextName: 'PJ', inviteUrl: 'https://x', lang, partner });
      const re = /고객으로|as a client/;
      ok(`초대 메일 ${lang}/${kind}`, !re.test(h(true)) && re.test(h(false)) && /초대하셨습니다\.|workspace( to work on the project <b>PJ<\/b>)?\./.test(h(true)));
    }
  } catch (e) { bad += 1; console.error('❌', e.message); } finally {
    if (pid) { await M.ProjectClient.destroy({ where: { project_id: pid } }); await M.ProjectMember.destroy({ where: { project_id: pid } }); await M.ProjectStatusOption.destroy({ where: { project_id: pid } }); await M.Project.destroy({ where: { id: pid } }); }
    if (uids.length) { await M.User.sequelize.query('DELETE FROM notifications WHERE user_id IN (?)', { replacements: [uids] }); await M.User.destroy({ where: { id: uids } }); }
    if (cids.length) await M.Client.destroy({ where: { id: cids, business_id: BIZ } });
    console.log(bad ? `실패 ${bad}` : '전부 통과'); process.exit(bad ? 1 : 0);
  }
})();
