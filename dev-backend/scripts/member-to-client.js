// 멤버 한 사람을 같은 워크스페이스의 **고객**으로 바꾼다 — 보던 프로젝트·대화는 유지 (2026-12-28 Irene · 운영 1회용, 개발에서 재현 후 실행)
//   멤버 해제는 routes/businesses.js DELETE members 와 같은 뒷정리, 고객 연결은 초대 수락이 만드는 행과 같다. 메일·알림은 보내지 않는다.
//   실행(기본 = 읽기만): node scripts/member-to-client.js --business=17 --user=1 [--apply]
//   표준입력으로도 된다: node - --business=… < scripts/member-to-client.js  (cwd = backend)
//   --apply 는 첫 출력 줄 BACKUP 에 되돌릴 값(번호만)을 찍는다. 두 번째 실행은 «활성 멤버 아님» 으로 멈춘다.
const path = require('path');
const root = require('fs').existsSync(path.join(process.cwd(), 'models')) ? process.cwd() : path.join(__dirname, '..');
const need = (p) => require(path.join(root, p));
const arg = (k) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? Number(a.split('=')[1]) : null; };
(async () => {
  const businessId = arg('business'); const userId = arg('user'); const apply = process.argv.includes('--apply');
  if (!businessId || !userId) throw new Error('--business= --user= 필요');
  // 쓰는 것을 먼저 다 부른다 — 없는 함수가 있으면 쓰기 전에 멈춘다
  const M = need('models'); const { sequelize } = need('config/database'); const { Op } = require('sequelize');
  const postEditors = need('services/postEditors'); const cp = need('services/convParticipants'); const plan = need('services/plan');
  const team = need('services/team_channel'); const care = need('services/convCare'); const audit = need('services/auditService');
  for (const [n, f] of Object.entries({ removeUserFromBusiness: postEditors.removeUserFromBusiness, changeRole: cp.changeRole, invalidate: plan.invalidateBusinessCache, getUserScope: need('middleware/access_scope').getUserScope, syncTeamMembersQuiet: team.syncTeamMembersQuiet, clearAssignee: care.clearAssignee, createAuditLog: audit.createAuditLog })) if (typeof f !== 'function') throw new Error(`없음: ${n}`);

  // 운영이 옛 버전이어도 되게 직접 센다(AI·나간 사람 제외)
  const seats = () => M.BusinessMember.count({ where: { business_id: businessId, removed_at: null, role: { [Op.ne]: 'ai' } } });
  const plain = (r) => r.map((x) => x.get({ plain: true }));
  const read = async (t) => {
    const opt = t ? { transaction: t, lock: t.LOCK.UPDATE } : {};
    const biz = await M.Business.findByPk(businessId, { attributes: ['id', 'owner_id', 'plan', 'billing_exempt', 'billing_exempt_plan', 'addon_members'], ...opt });
    const member = await M.BusinessMember.findOne({ where: { business_id: businessId, user_id: userId, removed_at: null }, ...opt });
    if (!biz || !member) throw new Error('활성 멤버 아님');
    const owners = await M.BusinessMember.findAll({ where: { business_id: businessId, role: 'owner', removed_at: null, user_id: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: userId }] } }, attributes: ['user_id'], ...opt });
    if (member.role === 'ai' || member.role === 'owner' || Number(biz.owner_id) === userId || !owners.length) throw new Error('대표·AI 는 바꾸지 않는다');
    const projects = await M.Project.findAll({ where: { business_id: businessId }, attributes: ['id', 'status', 'owner_user_id', 'default_assignee_user_id'], transaction: t });
    const pids = projects.map((p) => p.id);
    const pms = pids.length ? await M.ProjectMember.findAll({ where: { project_id: pids, user_id: userId }, transaction: t }) : [];
    const convs = await M.Conversation.findAll({ where: { business_id: businessId }, attributes: ['id', 'channel_type', 'project_id', 'status'], transaction: t });
    const parts = convs.length ? await M.ConversationParticipant.findAll({ where: { user_id: userId, conversation_id: convs.map((c) => c.id) }, transaction: t }) : [];
    const mine = convs.filter((c) => parts.some((p) => Number(p.conversation_id) === Number(c.id)));
    const tasks = await M.Task.findAll({ where: { business_id: businessId, assignee_id: userId, status: { [Op.notIn]: ['completed', 'canceled'] } }, attributes: ['id', 'project_id'], transaction: t });
    const owned = projects.filter((p) => Number(p.owner_user_id) === userId || Number(p.default_assignee_user_id) === userId);
    const link = new Set([...pms.map((p) => p.project_id), ...owned.map((p) => p.id), ...mine.map((c) => c.project_id), ...tasks.map((x) => x.project_id)].filter(Boolean).map(Number));
    const client = await M.Client.findOne({ where: { business_id: businessId, user_id: userId }, transaction: t });
    const assignedClients = await M.Client.findAll({ where: { business_id: businessId, assigned_member_id: userId }, attributes: ['id'], transaction: t });
    return { biz, member, owners, pms, parts, mine, tasks, owned, link: [...link], client, assignedClients };
  };
  const show = async (s) => console.log(JSON.stringify({
    seats: await seats(), plan: [s.biz.plan, s.biz.billing_exempt, s.biz.billing_exempt_plan, s.biz.addon_members], role: s.member.role, other_owners: s.owners.map((o) => o.user_id),
    projects_to_link: s.link, project_member_rows: s.pms.map((p) => [p.project_id, p.role, p.is_pm]), projects_owned: s.owned.map((p) => p.id),
    rooms: s.mine.map((c) => [c.id, c.channel_type, c.project_id, c.status]), open_tasks_assigned: s.tasks.map((x) => [x.id, x.project_id]),
    client_row: s.client && [s.client.id, s.client.status], clients_in_charge: s.assignedClients.length,
  }));
  const s0 = await read();
  await show(s0);
  if (!apply) { console.log('DRY — 바꾼 것 없음'); process.exit(0); }

  const out = await sequelize.transaction(async (t) => {
    const s = await read(t);
    // 책임자·기본 담당·PM 은 워크스페이스 대표에게 — services/memberHandover.apply 의 프로젝트 부분과 같은 규칙(알림은 안 보냄)
    const heir = Number(s.biz.owner_id);
    const give = [...new Set([...s.owned.map((p) => p.id), ...s.pms.filter((p) => p.is_pm).map((p) => p.project_id)].map(Number))];
    const heirRows = give.length ? await M.ProjectMember.findAll({ where: { project_id: give, user_id: heir }, transaction: t }) : [];
    const folders = await M.FileFolder.findAll({ where: { business_id: businessId, shared_by: userId }, attributes: ['id'], transaction: t });
    console.log('BACKUP', JSON.stringify({ member: { id: s.member.id, role: s.member.role }, project_members: plain(s.pms), participants: s.parts.map((p) => [p.conversation_id, p.role]), projects_owned: s.owned.map((p) => [p.id, p.owner_user_id, p.default_assignee_user_id]), owner_to_rows: plain(heirRows), client: s.client && { id: s.client.id, status: s.client.status, member_converted_at: s.client.member_converted_at }, clients_in_charge: s.assignedClients.map((c) => c.id), folders_shared: folders.map((f) => f.id) }));
    await s.member.update({ removed_at: new Date(), removed_by: userId, nav_favorites: null, public_card_id: null, public_card_at: null }, { transaction: t });
    await M.Client.update({ assigned_member_id: null }, { where: { business_id: businessId, assigned_member_id: userId }, transaction: t });
    await postEditors.removeUserFromBusiness(userId, businessId, t);
    await M.CueKnowledge.destroy({ where: { business_id: businessId, scope: 'personal', user_id: userId }, transaction: t });
    if (folders.length) await M.FileFolder.update({ share_token: null, shared_at: null, share_password_hash: null, share_expires_at: null, shared_by: null }, { where: { business_id: businessId, shared_by: userId }, transaction: t });
    const user = await M.User.findByPk(userId, { attributes: ['id', 'name'], transaction: t });
    const name = s.member.name || user.name;
    const now = new Date();
    const vals = { status: 'active', accepted_at: now, member_converted_at: null };
    const client = s.client ? await s.client.update(vals, { transaction: t })
      : await M.Client.create({ business_id: businessId, user_id: userId, display_name: name, kind: 'other', invited_by: userId, invited_at: now, ...vals }, { transaction: t });
    for (const pid of s.link) {
      const has = await M.ProjectClient.findOne({ where: { project_id: pid, client_id: client.id }, transaction: t });
      if (!has) await M.ProjectClient.create({ project_id: pid, client_id: client.id, contact_user_id: userId, contact_name: name, invited_by: userId }, { transaction: t });
    }
    for (const p of s.owned) {
      await M.Project.update({ ...(Number(p.owner_user_id) === userId ? { owner_user_id: heir } : {}), ...(Number(p.default_assignee_user_id) === userId ? { default_assignee_user_id: heir } : {}) }, { where: { id: p.id, business_id: businessId }, transaction: t });
    }
    for (const pid of give) {
      const [pm] = await M.ProjectMember.findOrCreate({ where: { project_id: pid, user_id: heir }, defaults: { project_id: pid, user_id: heir, is_pm: true }, transaction: t });
      if (!pm.is_pm) await pm.update({ is_pm: true }, { transaction: t });
    }
    if (s.pms.length) await M.ProjectMember.destroy({ where: { id: s.pms.map((p) => p.id) }, transaction: t });
    // 방장(owner)으로 있던 방도 — 남기면 고객인데 직원용 글 알림을 받는다(판정이 role==='client' · 12-28 운영에서 발견)
    const rooms = s.mine.filter((c) => c.channel_type !== 'platform').map((c) => c.id);
    let roles = 0;
    for (const from of ['member', 'owner']) roles += await cp.changeRole(userId, rooms, from, 'client', { transaction: t });
    return { client_id: client.id, member_id: s.member.id, projects: s.link, roles, handed_over: give, heir };
  });
  plan.invalidateBusinessCache(businessId);
  await care.clearAssignee(businessId, userId, { actorUserId: userId });
  await team.syncTeamMembersQuiet(businessId, {});
  try { await need('services/workCheckStore').forgetMember(businessId, userId); } catch (e) { console.warn('[workCheck]', e.message); }
  audit.createAuditLog({ userId, businessId, action: 'business_member.converted_to_client', targetType: 'business_member', targetId: out.member_id, oldValue: { user_id: userId, role: s0.member.role }, newValue: { removed_at: 'now', client_id: out.client_id, projects: out.projects } });
  for (const pid of out.handed_over) audit.createAuditLog({ userId, businessId, action: 'project.handover', targetType: 'project', targetId: pid, oldValue: { user_id: userId }, newValue: { user_id: out.heir } });
  await new Promise((r) => setTimeout(r, 1500));   // 감사 기록은 뒤에서 쓴다
  const scope = await need('middleware/access_scope').getUserScope(userId, businessId);
  console.log('DONE', JSON.stringify({ ...out, seats: await seats(), is_client: scope.isClient, is_member: scope.isMember, is_platform_admin: scope.isPlatformAdmin, client_projects: scope.projectClientProjectIds, audit: await M.AuditLog.count({ where: { business_id: businessId, action: 'business_member.converted_to_client', target_id: out.member_id } }) }));
  process.exit(0);
})().catch((e) => { console.error('STOP', e.message); process.exit(1); });
