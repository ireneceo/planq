// 받는 사람 후보 — 이 워크스페이스 고객(보관 제외)과 보낼 주소 유무 · 보이는 프로젝트. 한 벌(설문 보내기 · 고객 안내 메일).
//   projectId 를 주면 그 프로젝트의 고객만. 못 보는 프로젝트면 null(부르는 쪽이 400).
const { Op } = require('sequelize');

async function listRecipientCandidates(user, businessId, projectId) {
  const { Client, ProjectClient, Project, User } = require('../models');
  const { primaryEmailOf, displayNameOf } = require('./clientContact');
  const { getUserScope, projectScopeWhere, userCanSeeProject } = require('../middleware/access_scope');
  let clientIds = null;
  const pid = Number(projectId);
  if (Number.isInteger(pid) && pid > 0) {
    const p = await Project.findOne({ where: { id: pid, business_id: businessId }, attributes: ['id'] });
    if (!p || !(await userCanSeeProject(user.id, businessId, p.id, user.platform_role))) return null;
    const pcs = await ProjectClient.findAll({ where: { project_id: pid, client_id: { [Op.ne]: null } }, attributes: ['client_id'] });
    clientIds = [...new Set(pcs.map((x) => x.client_id))];
  }
  const where = { business_id: businessId, status: { [Op.ne]: 'archived' } };
  if (clientIds) where.id = clientIds;
  const clients = await Client.findAll({ where, order: [['id', 'DESC']], limit: 1000 });
  const users = await User.findAll({ where: { id: clients.map((c) => c.user_id).filter(Boolean) }, attributes: ['id', 'email'] });
  const uById = new Map(users.map((u) => [u.id, u]));
  const out = [];
  for (const c of clients) {
    // eslint-disable-next-line no-await-in-loop
    const email = await primaryEmailOf(c, null, c.user_id ? (uById.get(c.user_id) || null) : null);
    out.push({ id: c.id, name: displayNameOf(c) || `#${c.id}`, company: c.company_name || null, email, status: c.status, has_account: !!c.user_id });
  }
  // 보이는 프로젝트만(2026-10-16 프로젝트 가시성 — access_scope 한 곳)
  const visP = projectScopeWhere(await getUserScope(user.id, businessId, user.platform_role), 'id');
  const projects = await Project.findAll({
    where: { business_id: businessId, status: { [Op.ne]: 'closed' }, ...(visP ? { [Op.and]: [visP] } : {}) },
    attributes: ['id', 'name'], order: [['id', 'DESC']], limit: 300,
  });
  return { clients: out, projects: projects.map((p) => ({ id: p.id, name: p.name })) };
}

module.exports = { listRecipientCandidates };
