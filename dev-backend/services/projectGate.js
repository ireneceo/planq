// services/projectGate.js — «이 번호의 프로젝트가 이 사람에게 있나» 의 단일 판정 (2027-01-01 · Cue 재료 권한 3차)
//   쓰기 문이 워크스페이스 소속만 보고 저장해, 숨은 프로젝트 번호를 찍어 상담·메모·정보를 넣을 수 있었다.
//   없는 프로젝트와 못 보는 프로젝트를 **구별하지 않는다**(둘 다 null → 호출부가 404 project_not_found) — 응답 차이가 존재를 알린다.
const { Project } = require('../models');

/** @param user { id, platform_role } @returns 프로젝트 행 또는 null */
async function findVisibleProject(businessId, projectId, user, attributes = ['id', 'name']) {
  const id = Number(projectId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const p = await Project.findOne({ where: { id, business_id: Number(businessId) }, attributes: [...new Set(['id', 'business_id', ...attributes])] });
  if (!p || !(await require('../middleware/access_scope').canAccessProject(user.id, p, await require('../middleware/access_scope').getUserScope(user.id, p.business_id, user.platform_role)))) return null;
  return p;
}

module.exports = { findVisibleProject };
