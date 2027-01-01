// services/driveLinkAttach.js — 드라이브 «원본 연결» 행을 만드는 **유일한 길** (2027-01-01 · docs/DRIVE_LINK_DESIGN.md §3-1·§4-1)
//
// 밖에서는 `driveLink.attach` 로 부른다. File.create({ storage_provider:'gdrive_link' }) 를 다른 곳에 쓰지 않는다(가드 drivelink).
// 이름·크기·고친 때는 화면이 보낸 값이 아니라 **그 계정으로 구글에 직접 물어본 값**을 적는다 — 그 계정이 못 읽는 원본은 연결이 안 된다.
const { Op } = require('sequelize');
const { File } = require('../models');
const { normIdList, canShareFile, getUserScope, canSeeProject } = require('../middleware/access_scope');
const { isProjectInBusiness, isFolderInBusiness } = require('./fileScope');

const LEVELS = ['L1', 'L2', 'L3'];   // 공개(L4)는 없다 — 공유 링크로 원본이 나가면 안 된다
const NOT_LINKABLE = new Set(['application/vnd.google-apps.folder', 'application/vnd.google-apps.shortcut']);

const fail = (code, msg) => ({ ok: false, code, msg });

/**
 * @param o.businessId·o.userId
 * @param o.driveId   구글 파일 번호
 * @param o.account   'workspace'(회사 연결) | 'personal'(본인 연결)
 * @param o.audience  'planq'(이 자리 팀원이 PlanQ 에서 본다) | 'google'(구글에서 권한 있는 사람만)
 * @param o.place     { kind:'library'|'task'|'conversation'|'event'|'post', projectId, folderId, vlevel, memberIds }
 *   ★ vlevel·memberIds 는 부르는 쪽이 자리를 보고 정한다. 프로젝트 없는 대화방·일정은 L2 + memberIds(색인되지 않는 등급).
 * @returns {{ ok:true, file, existing:boolean } | { ok:false, code, msg }}
 *   existing = 새로 만들지 않고 이미 있는 행(같은 자리의 연결, 또는 PlanQ 가 그 Drive 에 올려 둔 PlanQ 파일)을 돌려줬다
 */
async function attach({ businessId, userId, driveId, account, audience, place = {} }) {
  const driveLink = require('./driveLink');
  const id = String(driveId || '').trim();
  if (!/^[\w-]{10,200}$/.test(id)) return fail(400, 'drive_file_id_invalid');
  if (!['workspace', 'personal'].includes(account) || !['planq', 'google'].includes(audience)) return fail(400, 'drive_link_option_invalid');
  const vlevel = LEVELS.includes(place.vlevel) ? place.vlevel : null;
  if (!vlevel) return fail(400, 'drive_link_place_invalid');
  const projectId = Number(place.projectId) || null;
  const folderId = Number(place.folderId) || null;
  const memberIds = normIdList(place.memberIds);

  const scope = await getUserScope(userId, businessId);
  if (!(scope.isOwner || scope.isAdmin || scope.isMember)) return fail(403, 'forbidden');
  if (!(await isProjectInBusiness(projectId, businessId)) || !(await isFolderInBusiness(folderId, businessId, projectId))) return fail(400, 'drive_link_place_invalid');
  if (projectId && !canSeeProject(scope, projectId)) return fail(403, 'forbidden');
  // 개인 Drive 는 팀 자리에서 늘 «구글에서만» 이다(결정 2) — 화면이 다르게 보내도 여기서 정한다
  const shown = account === 'personal' && vlevel !== 'L1' ? 'google' : audience;

  const c = await driveLink.clientFor({ businessId, account: account === 'personal' ? `u${userId}` : 'ws', uploaderId: userId });
  if (!c) return fail(409, 'drive_not_connected');
  // 회사 계정으로 읽는 것 중 이 사람이 PlanQ 에서 못 보는 파일은 연결도 못 한다(D159)
  if (account === 'workspace') {
    const access = await require('./driveAccess').companyDriveAccess(userId, businessId, c.token);
    if (!(await access.usable([id])).has(id)) return fail(403, 'drive_not_allowed');
  }
  let meta;
  try {
    meta = (await c.drive.files.get({ fileId: id, fields: driveLink.META_FIELDS, supportsAllDrives: true }, { timeout: 10000 })).data;
  } catch (e) {
    console.warn('[driveLink] 연결 대상 확인 실패', e.message);
    return require('./gdrive').isNotFoundError(e) ? fail(404, 'drive_file_not_found') : fail(502, 'drive_link_check_failed');
  }
  if (meta.trashed) return fail(404, 'drive_file_not_found');
  if (NOT_LINKABLE.has(meta.mimeType)) return fail(400, 'drive_link_kind_not_allowed');

  // PlanQ 가 그 Drive 에 올려 둔 파일이면 연결을 만들지 않는다 — 연결해 두면 그 PlanQ 파일을 지울 때 연결이 죽는다.
  const own = await File.findOne({
    where: { business_id: businessId, deleted_at: null, [Op.or]: [{ storage_provider: 'gdrive', external_id: id }, { gdrive_mirror_id: id }] },
    order: [['id', 'ASC']],
  });
  if (own) return await canShareFile(scope, userId, own) ? { ok: true, file: own, existing: true } : fail(403, 'drive_not_allowed');

  // 파일함의 같은 자리에 같은 설정으로 이미 있으면 그 행. 업무·대화·일정·문서는 **늘 새 행** — 한 행을 두 자리가 나눠 쓰면
  //   한쪽에서 떼거나 범위를 바꿀 때 다른 쪽이 같이 바뀐다.
  if ((place.kind || 'library') === 'library' && !memberIds.length) {
    const same = await File.findOne({
      where: {
        business_id: businessId, storage_provider: 'gdrive_link', external_id: id, deleted_at: null, project_id: projectId, folder_id: folderId,
        vlevel, link_account: account, link_audience: shown, ...(vlevel === 'L1' || account === 'personal' ? { uploader_id: userId } : {}),
      },
    });
    if (same) return { ok: true, file: same, existing: true };
  }

  const file = await File.create({
    business_id: businessId, project_id: projectId, folder_id: folderId, uploader_id: userId,
    ...driveLink.metaPatch(meta),
    file_path: `gdrive-link:${id}`,
    storage_provider: 'gdrive_link', origin_provider: 'gdrive', external_id: id,
    link_audience: shown, link_account: account,
    visibility: vlevel, vlevel: vlevel, target_member_ids: memberIds.length ? memberIds : null,
    ref_count: 1,
  });
  try {
    const io = global.__planqIo || null;
    if (io && vlevel !== 'L1') io.to(`business:${businessId}`).emit('file:new', { id: file.id, business_id: file.business_id, project_id: file.project_id || null });   // 신호만
  } catch { /* 신호 실패가 연결을 막지 않는다 */ }
  await require('../middleware/audit').createAuditLog({
    user_id: userId, business_id: businessId, action: 'file.drive_linked', target_type: 'file', target_id: file.id,
    new_value: { link_account: account, link_audience: shown, vlevel, project_id: projectId },
  });
  return { ok: true, file, existing: false };
}

module.exports = { attach };
