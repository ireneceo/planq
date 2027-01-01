// services/briefAudience.js — 자료 정리(브리프)와 그 후속 문서의 «누가 보나» (2027-01-01 · Cue 재료 권한 3차)
//   브리프에는 재료 본문의 요약이 들어간다. 저장 범위가 모델 기본값(워크스페이스 전체)이라 «나만 보기»·«특정 멤버» 재료의
//   내용이 팀 전체에 열렸다. 재료를 **모두** 읽을 수 있는 사람 밖으로 나가지 않는 가장 넓은 범위를 고른다.
//     ① 프로젝트 없는 브리프 = 워크스페이스(L3) · 프로젝트 브리프 = 그 프로젝트 멤버(L2) — 종전 기본값(더 넓히지 않는다) → ② 재료를 다 읽는 사람 명단(L2 + 명단) → ③ 나만 보기(L1)
//   · ① 은 «지금 사람들이 다 읽나» 에 더해 재료 범위의 **모양**도 본다 — 명단 재료를 지금 전원이 읽더라도 나중에 들어온 사람은 못 읽는다.
//   · 판정은 원래 권한(fileLevelAllows·postLevelAllows)만 — 열람 요청 승인(읽기 전용)으로 퍼지지 않게.
//   · 프로젝트 고객은 그 프로젝트의 일반 등급 문서를 읽는다 → 고객이 못 읽는 재료가 섞였으면 등급을 «내부» 로 올려 고객에게 닫는다.
//   사람은 만든 뒤 문서 화면에서 범위를 직접 넓힐 수 있다.
const AS = require('../middleware/access_scope');
const { Project, ProjectClient, EmailAccount } = require('../models');
const { sequelize } = require('../config/database');

const levelOf = (row) => row.vlevel || row.visibility || 'L3';

/** 개인·«고른 사람만» 메일함에서 온 첨부 — 파일 등급은 L3 여도 볼 사람이 정해져 있다. */
async function fromClosedMailbox(fileId) {
  const [rows] = await sequelize.query(
    `SELECT DISTINCT t.account_id AS id FROM email_attachments ea JOIN email_messages em ON em.id = ea.message_id
       JOIN email_threads t ON t.id = em.thread_id WHERE ea.file_id = :id`, { replacements: { id: Number(fileId) } });
  if (!rows.length) return false;
  const { isClosedAccount } = require('./mailViewers');
  for (const a of await EmailAccount.findAll({ where: { id: rows.map((r) => r.id) }, attributes: ['id', 'owner_user_id', 'viewer_mode'], raw: true })) {
    if (await isClosedAccount(a)) return true;
  }
  return false;
}

/**
 * @param o { businessId, projectId, userId, files, posts }  files·posts = 부른 사람이 읽을 수 있음을 확인한 재료 행
 * @returns {vlevel?, target_member_ids?, min_security?}  재료가 글뿐이면 빈 객체(모델 기본값 그대로)
 */
async function audienceFor({ businessId, projectId, userId, files = [], posts = [] }) {
  const items = [...files.map((row) => ({ row, kind: 'file' })), ...posts.map((row) => ({ row, kind: 'post' }))];
  if (!items.length) return {};
  if (items.some((i) => levelOf(i.row) === 'L1')) return { vlevel: 'L1' };
  const pid = projectId ? Number(projectId) : null;

  // 1) 재료 범위의 모양
  const projects = new Map((await Project.findAll({ where: { id: items.map((i) => i.row.project_id).filter(Boolean) }, attributes: ['id', 'visibility'] })).map((p) => [Number(p.id), p]));
  let wide = !pid; let team = !!pid; let clientOk = true;
  for (const { row, kind } of items) {
    const own = row.project_id ? Number(row.project_id) : null;
    const same = !!own && own === pid;
    const listed = (levelOf(row) === 'L2' && AS.normIdList(row.target_member_ids).length > 0) || (kind === 'file' && await fromClosedMailbox(row.id));
    const teamOnly = levelOf(row) === 'L2' && !!own;
    const hidden = !!own && projects.get(own)?.visibility !== 'workspace';
    if (listed || teamOnly || (hidden && !same)) wide = false;
    if (listed || ((teamOnly || hidden) && !same)) team = false;
    if (listed || !same || (row.security_level || 'general') !== 'general') clientOk = false;
  }

  // 2) 지금 사람들 — 재료를 전부 읽는가
  const reads = async (uid, scope) => {
    for (const { row, kind } of items) {
      if (!(await (kind === 'file' ? AS.fileLevelAllows(uid, row, scope) : AS.postLevelAllows(uid, row, scope)))) return false;
    }
    return true;
  };
  const readers = [];
  for (const m of await require('./mailViewers').activeHumanMemberIds(businessId)) {
    const scope = await AS.getUserScope(m.user_id, businessId);
    if (!AS.isMemberOrAbove(scope)) continue;
    const ok = m.user_id === Number(userId) || await reads(m.user_id, scope);   // 만든 사람은 호출부가 이미 확인했다
    if (ok) { readers.push(m.user_id); continue; }
    wide = false;
    if (pid && (AS.isWorkspaceAdmin(scope) || scope.projectMemberIds.map(Number).includes(pid))) team = false;
  }
  const min = pid && !clientOk && await ProjectClient.count({ where: { project_id: pid } }) ? { min_security: 'internal' } : {};
  if (wide) return { vlevel: 'L3', ...min };
  if (team) return { vlevel: 'L2', ...min };
  if (readers.length > 1) return { vlevel: 'L2', target_member_ids: readers, ...min };
  return { vlevel: 'L1' };
}

/** 후속 문서가 물려받는 칸 — 범위와 **명단**, 보안등급(명단을 빼면 «특정 멤버» 가 프로젝트 전체·워크스페이스로 넓어진다). */
function inheritFrom(parent) {
  const list = AS.normIdList(parent.target_member_ids);
  return {
    vlevel: parent.vlevel || (parent.project_id ? 'L2' : 'L1'),
    target_member_ids: list.length ? list : null,
    security_level: parent.security_level || 'general',
  };
}

module.exports = { audienceFor, inheritFrom };
