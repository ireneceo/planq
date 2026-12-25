// 고객의 «이름 박힌 업무» 가 지금도 열리는가 — 술어 한 벌 (2026-12-25 D98 · Fable 설계 · docs/DECISIONS.md)
//
// 왜: 고객을 프로젝트에서 빼거나 그 회사를 보관하면 프로젝트·대화는 닫히는데, 요청·담당·컨펌자로 이름이 남은
//   그 프로젝트 업무는 계속 열리고 새 댓글 알림이 본문째 갔다. 지정할 때는 이미 «그 프로젝트 고객만»(assertAssignable) 이므로
//   이름의 효력도 그 프로젝트에 붙어 있는 동안만이다. 프로젝트 없는 업무는 종전대로.
//   데이터는 지우지 않는다 — 다시 붙이거나 되살리면 그대로 돌아온다. 멤버·대표·AI 는 이 파일의 대상이 아니다.
//
//   ★ 이름 칸(assignee_id·request_by_user_id·created_by·task_reviewers)으로 업무를 직접 찾는 목록은 고객도 닿을 수 있으면
//     namedTaskReachWhere(여러 워크스페이스) 를 같이 건다. taskListWhere·canAccessTask 를 지나면 이미 걸려 있다.
const { Op } = require('sequelize');

const cache = new WeakMap();   // scope 한 개당 한 번(요청 하나 안에서만 산다)

/** 이 고객이 지금 붙어 있는 프로젝트 — 계정으로 붙은 줄(liveProjectLinks) ∪ 자기 고객 행으로만 붙은 줄. */
async function liveProjectIds(scope) {
  if (cache.has(scope)) return cache.get(scope);
  const ids = new Set((scope.projectClientProjectIds || []).map(Number));
  if ((scope.clientIds || []).length) {
    const { ProjectClient, Project } = require('../models');
    const rows = await ProjectClient.findAll({
      where: { client_id: { [Op.in]: scope.clientIds } }, attributes: ['project_id'],
      include: [{ model: Project, attributes: ['id'], where: { business_id: scope.businessId }, required: true }],
    });
    for (const r of rows) ids.add(Number(r.project_id));
  }
  const out = [...ids];
  cache.set(scope, out);
  return out;
}

/** 이름이 이 업무에서 아직 유효한가(고객만 묻는다). project_id 칸을 안 실은 행은 닫는다. */
async function nameStillValid(scope, projectId) {
  if (projectId === undefined) return false;
  if (!projectId) return true;
  return (await liveProjectIds(scope)).includes(Number(projectId));
}

/** 목록용 같은 술어 — 고객 scope 하나. */
async function nameValidWhere(scope) {
  return { [Op.or]: [{ project_id: null }, { project_id: { [Op.in]: await liveProjectIds(scope) } }] };
}

/** 이름 박힌 사람 중 지금도 그 업무를 볼 수 있는 사람(Set). 활성 멤버는 묻지 않고 통과. task 에 id·business_id 필요. */
async function liveNamedUserIds(task) {
  const as = require('../middleware/access_scope');
  const { BusinessMember, Task } = require('../models');
  const ids = await as.namedTaskUserIds(task);
  if (!task.business_id || !ids.size) return ids;
  const mem = new Set((await BusinessMember.findAll({
    where: { business_id: task.business_id, user_id: [...ids], removed_at: null }, attributes: ['user_id'],
  })).map((m) => Number(m.user_id)));
  let pid = task.project_id;
  for (const u of [...ids]) {
    if (mem.has(u)) continue;
    // 칸을 안 실은 방송이면 한 번 읽는다 — 못 읽으면 undefined 로 남아 닫힌다
    if (pid === undefined) pid = (await Task.findByPk(task.id, { attributes: ['project_id'] }))?.project_id;
    const scope = await as.getUserScope(u, task.business_id);
    if (as.isMemberOrAbove(scope)) continue;
    if (!scope.isClient || !(await nameStillValid(scope, pid))) ids.delete(u);
  }
  return ids;
}

/** 이름 칸으로 직접 찾는 목록에 Op.and 로 붙이는 조건. 멤버인 워크스페이스는 조건 없음 · 고객인 곳만 붙어 있는 프로젝트로 좁힌다. */
async function namedTaskReachWhere(userId, businessIds) {
  const as = require('../middleware/access_scope');
  const { BusinessMember } = require('../models');
  const ids = [...new Set([].concat(businessIds).map(Number).filter(Boolean))];
  if (!ids.length) return {};
  const mem = new Set((await BusinessMember.findAll({
    where: { user_id: userId, business_id: ids, removed_at: null }, attributes: ['business_id'],
  })).map((m) => Number(m.business_id)));
  const and = [];
  for (const b of ids) {
    if (mem.has(b)) continue;
    const scope = await as.getUserScope(userId, b);
    if (!scope.isClient || as.isMemberOrAbove(scope)) continue;
    and.push({ [Op.or]: [{ business_id: { [Op.ne]: b } }, await nameValidWhere(scope)] });
  }
  return and.length ? { [Op.and]: and } : {};
}

/** 이미 모은 목록에서 닫힌 업무를 뺀다(고객 화면). idOf(항목) = 업무 번호. */
async function dropClosedTasks(userId, businessId, items, idOf) {
  const ids = [...new Set(items.map(idOf).map(Number).filter(Boolean))];
  if (!ids.length) return items;
  const { Task } = require('../models');
  const rows = await Task.findAll({
    where: { id: ids, business_id: businessId, [Op.and]: [await namedTaskReachWhere(userId, businessId)] }, attributes: ['id'], raw: true,
  });
  const open = new Set(rows.map((r) => Number(r.id)));
  return items.filter((it) => open.has(Number(idOf(it))));
}

module.exports = { liveProjectIds, nameStillValid, nameValidWhere, liveNamedUserIds, namedTaskReachWhere, dropClosedTasks };
