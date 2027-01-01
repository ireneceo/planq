// canary-project-link-access — 프로젝트·대화방 고객 링크는 그 방을 볼 수 있는 사람만 (2027-01-01 · 첫날 E)
//   주소를 주는 것은 그 방을 읽게 하는 것이다. 참여하지 않은 직원이 프로젝트 화면에서 못 보는 고객 방의 주소를 받던 것을 막았다.
//   대조: 대표와 그 방 참여 직원은 그대로 되고, 방이 없는 «보기 전용» 링크는 참여 안 한 직원도 그대로 쓴다.
const { fixture } = require('./lib/fixture-api');

async function run() {
  const results = [];
  const push = (name, ok, msg) => results.push({ name, fail: ok ? 0 : 1, details: [String(msg ?? '')] });
  const fx = await fixture('pla'); const { M, call } = fx;
  try {
    const owner = await fx.mkUser('own'); const tok = await fx.tokenOf(owner); const biz = await fx.mkBiz(tok, fx.stamp);
    const inn = await fx.mkUser('inn'); const out = await fx.mkUser('out'); await fx.join(biz, inn); await fx.join(biz, out);
    const it = await fx.tokenOf(inn); const ot = await fx.tokenOf(out);
    const client = await M.Client.create({ business_id: biz, display_name: '한빛카페', company_name: '한빛카페', status: 'active' });
    const p = await call(tok, 'POST', '/api/projects', { business_id: biz, name: '[확인용] 링크', visibility: 'workspace' });
    const pid = p.body?.data?.id || p.body?.data?.project?.id;
    await M.Project.update({ visibility: 'workspace' }, { where: { id: pid } }).catch(() => null);
    await M.ProjectClient.create({ project_id: pid, client_id: client.id, contact_name: '한빛카페' });
    const L = `/api/projects/${pid}/guest-links`;
    const mk = await call(tok, 'POST', L, { client_id: client.id }); const id = mk.body?.data?.id; const url = mk.body?.data?.url;
    const link = await M.GuestLink.findByPk(id); const conv = link.conversation_id;
    await M.ConversationParticipant.findOrCreate({ where: { conversation_id: conv, user_id: inn.id }, defaults: { role: 'member' } });
    await M.ConversationParticipant.destroy({ where: { conversation_id: conv, user_id: out.id } });
    const R = `/api/conversations/${biz}/${conv}`;
    const see = await call(ot, 'GET', `/api/projects/${pid}`); const room = await call(ot, 'GET', R);
    push('전제 — 참여 안 한 직원은 프로젝트는 보고 방은 못 본다', see.status === 200 && room.status === 403, `프로젝트 ${see.status} · 방 ${room.status}`);
    const g = await call(ot, 'GET', L); const gc = await call(ot, 'GET', `${L}?client_id=${client.id}`);
    const leak = JSON.stringify([g.body, gc.body]).includes(url);
    push('프로젝트 링크 목록 — 못 보는 방의 주소 0', g.status === 200 && gc.status === 200 && !leak, `${g.status} ${gc.status} · 주소 ${leak ? '나감' : '없음'}`);
    const po = await call(ot, 'POST', L, { client_id: client.id });
    push('프로젝트 링크 만들기 — 403 · 주소 없음', po.status === 403 && !JSON.stringify(po.body).includes('http'), po.status);
    const em = await call(ot, 'POST', `${L}/${id}/email`, {});
    push('메일로 보내기 — 403', em.status === 403, em.status);
    const d1 = await call(ot, 'DELETE', `${L}/${id}`); const d2 = await call(ot, 'DELETE', `${R}/guest-links/${id}`);
    await link.reload();
    push('끊기 — 프로젝트·대화방 둘 다 403 이고 링크가 살아 있다', d1.status === 403 && d2.status === 403 && !link.revoked_at, `${d1.status} ${d2.status} · ${link.revoked_at ? '끊김' : '살아 있음'}`);
    if (link.revoked_at) await link.update({ revoked_at: null });
    const g2 = await call(it, 'GET', L); const p2 = await call(it, 'POST', L, { client_id: client.id }); const g3 = await call(tok, 'GET', L);
    push('대조 — 방 참여 직원·대표는 그대로', [g2, p2, g3].every((r) => r.status === 200 && JSON.stringify(r.body).includes(url)), `${g2.status} ${p2.status} ${g3.status}`);
    const v = await call(ot, 'POST', L, { view_only: true }); const vg = await call(ot, 'GET', `${L}?view_only=1`); const vd = await call(ot, 'DELETE', `${L}/${v.body?.data?.id}`);
    push('대조 — 방 없는 «보기 전용» 링크는 그대로', v.status === 201 && vg.body?.data?.length === 1 && vd.status === 200, `${v.status} ${vg.status} ${vd.status}`);
    const dd = await call(it, 'DELETE', `${R}/guest-links/${id}`); await link.reload();
    push('대조 — 참여 직원은 끊을 수 있다', dd.status === 200 && !!link.revoked_at, dd.status);
  } catch (e) { push('오류', false, (e.stack || e.message).slice(0, 400)); } finally {
    try { const r = await fx.purge(); push('뒷정리', r.ok, JSON.stringify(r.r)); } catch (e) { push('뒷정리', false, e.message.slice(0, 200)); }
  }
  return results;
}
module.exports = { name: '고객 링크 주소는 그 방을 보는 사람만', run };
