// 결재자 지정 — «누가 결정하고 누가 알림을 받나» 의 **단일 판정** (2026-12-07 · 설계 docs/APPROVERS_DESIGN.md · Fable 설계 판정)
//
// 종류(kind): leave(휴가) · attendance_fix(근태 본인 수정 — 켬 모드 승인·반려, 끔 모드 «확인함») · join(참여 신청).
//
// 규칙
//  1) 그 종류에 지정 행이 0개 → 지금 그대로: 대표·관리자(owner/admin) 누구나 결정, 알림은 대표·관리자 전원(신청자 제외).
//  2) 지정 행이 있으면 «유효 결재자» = 지정 ∩ 지금 활성 owner/admin(나가거나 member 로 내려간 사람은 읽을 때 빠진다).
//     결정 = 유효 결재자 + 대표(대표는 지정과 무관하게 늘 결정 — 설정을 쥔 사람이라 막아도 가짜 안전) + 플랫폼 관리자.
//     그 밖의 관리자 = 403 not_designated_approver. 알림·확인 필요 = 유효 결재자만.
//  3) ★ 행은 있는데 유효 결재자가 0명이면 «기본 복귀» 가 아니라 **대표만**(닫힌 쪽) — 대표가 B 를 막으려고 A 만 지정했는데
//     A 가 나가자 B 가 조용히 다시 결재하게 되면 권한이 말없이 넓어진다(Fable 판정 C).
//  4) 본인 건: 관리자는 자기 것을 못 정한다(지정자라도). 대표는 자가결정 가능(혼자인 워크스페이스 · 지금 규칙 그대로).
//     알림 순서: ① 유효 결재자 − 신청자 ② 비면 대표(신청자가 대표가 아닐 때) ③ 대표 본인 신청이고 ①이 비면 알림 없음.
//
// ★ 라우트·서비스는 이 파일만 부른다 — approval_approvers 를 직접 읽거나 owner/admin 목록으로 결재 대상을 따로 정하지 않는다.
const { Op } = require('sequelize');
const { ApprovalApprover, BusinessMember, Business } = require('../models');

const KINDS = ['leave', 'attendance_fix', 'join'];

class ApproverError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

async function managerRows(businessId) {
  return BusinessMember.findAll({
    where: { business_id: businessId, removed_at: null, user_id: { [Op.ne]: null }, role: { [Op.in]: ['owner', 'admin'] } },
    attributes: ['user_id', 'role'],
  });
}

/**
 * 한 워크스페이스·한 종류의 판정기. 한 번 읽어 여러 행(목록·대시보드)에 쓴다.
 * @returns {{ designated:boolean, ids:number[], ownerId:number|null, managerIds:number[],
 *            targets:(applicantId:number)=>number[], canDecide:(o:{actorId:number, isPlatformAdmin?:boolean, applicantId:number})=>{ok:boolean, code?:string} }}
 */
async function resolver(businessId, kind) {
  if (!KINDS.includes(kind)) throw new ApproverError('invalid_kind');
  const [biz, mgrs, rows] = await Promise.all([
    Business.findByPk(businessId, { attributes: ['owner_id'] }),
    managerRows(businessId),
    ApprovalApprover.findAll({ where: { business_id: businessId, kind }, attributes: ['user_id'] }),
  ]);
  const ownerId = biz?.owner_id || null;
  const managerIds = [...new Set(mgrs.map((m) => m.user_id))];
  const managerSet = new Set(managerIds);
  const designated = rows.length > 0;
  const ids = designated ? [...new Set(rows.map((r) => r.user_id))].filter((u) => managerSet.has(u)) : managerIds;
  const idSet = new Set(ids);
  // 대표 = businesses.owner_id 한 명(join_admin.loadOwnerBiz·설정 PUT 과 같은 정본).
  const isOwnerId = (u) => u != null && u === ownerId;

  function targets(applicantId) {
    if (!designated) return managerIds.filter((u) => u !== applicantId);
    const rest = ids.filter((u) => u !== applicantId);
    if (rest.length) return rest;
    if (ownerId && ownerId !== applicantId) return [ownerId];
    return [];
  }

  function canDecide({ actorId, isPlatformAdmin = false, applicantId }) {
    if (isPlatformAdmin) return { ok: true };
    if (!managerSet.has(actorId) && !isOwnerId(actorId)) return { ok: false, code: 'forbidden' };
    const owner = isOwnerId(actorId);
    if (applicantId != null && applicantId === actorId && !owner) return { ok: false, code: 'self' };
    if (owner) return { ok: true };
    if (!designated) return { ok: true };
    return idSet.has(actorId) ? { ok: true } : { ok: false, code: 'not_designated_approver' };
  }

  return { designated, ids, ownerId, managerIds, targets, canDecide };
}

/** 설정 화면 GET — 종류별 지정 목록(나간·강등된 사람도 «관리자 아님» 으로 보이게 그대로) + 후보(활성 owner/admin). */
async function getSettings(businessId) {
  const { User } = require('../models');
  const [biz, mgrs, rows] = await Promise.all([
    Business.findByPk(businessId, { attributes: ['owner_id'] }),
    managerRows(businessId),
    ApprovalApprover.findAll({ where: { business_id: businessId }, attributes: ['kind', 'user_id'], order: [['id', 'ASC']] }),
  ]);
  const roleOf = new Map(mgrs.map((m) => [m.user_id, m.role]));
  const uids = [...new Set([...mgrs.map((m) => m.user_id), ...rows.map((r) => r.user_id)])];
  const { getMemberNameMap } = require('./displayName');
  const nameMap = uids.length ? await getMemberNameMap(businessId, uids).catch(() => new Map()) : new Map();
  const missing = uids.filter((u) => !nameMap.get(u));
  if (missing.length) {
    const us = await User.findAll({ where: { id: missing }, attributes: ['id', 'name', 'username'] });
    for (const u of us) nameMap.set(u.id, u.name || u.username);
  }
  const person = (u) => ({ user_id: u, name: nameMap.get(u) || null, role: roleOf.get(u) || null, is_manager: roleOf.has(u) });
  const kinds = {};
  for (const k of KINDS) {
    const list = rows.filter((r) => r.kind === k).map((r) => person(r.user_id));
    kinds[k] = {
      designated: list.length > 0,
      approvers: list,
      // 행은 있는데 유효 0명 = 대표만 결정(화면이 경고를 띄운다)
      owner_only: list.length > 0 && !list.some((p) => p.is_manager),
    };
  }
  return {
    owner_id: biz?.owner_id || null,
    candidates: mgrs.map((m) => person(m.user_id)),
    kinds,
  };
}

/**
 * 설정 PUT — 한 종류의 지정 목록을 통째로 바꾼다(빈 배열 = 지정 없음 = 지금 그대로).
 * 모든 user_id 는 이 워크스페이스의 활성 owner/admin 이어야 한다(아니면 400). 감사 approval.approvers_update(old/new).
 */
async function setApprovers({ businessId, kind, userIds, actorUserId }) {
  if (!KINDS.includes(kind)) throw new ApproverError('invalid_kind');
  if (!Array.isArray(userIds) || userIds.length > 50) throw new ApproverError('invalid_user_ids');
  const want = [...new Set(userIds.map(Number))];
  if (want.some((u) => !Number.isInteger(u) || u <= 0)) throw new ApproverError('invalid_user_ids');
  const mgrSet = new Set((await managerRows(businessId)).map((m) => m.user_id));
  if (want.some((u) => !mgrSet.has(u))) throw new ApproverError('approver_must_be_manager');
  const { sequelize } = require('../config/database');
  const before = (await ApprovalApprover.findAll({ where: { business_id: businessId, kind }, attributes: ['user_id'], order: [['id', 'ASC']] }))
    .map((r) => r.user_id);
  await sequelize.transaction(async (t) => {
    await ApprovalApprover.destroy({ where: { business_id: businessId, kind, user_id: { [Op.notIn]: want.length ? want : [0] } }, transaction: t });
    const have = new Set(before);
    for (const u of want) {
      if (!have.has(u)) await ApprovalApprover.create({ business_id: businessId, kind, user_id: u, created_by: actorUserId }, { transaction: t });
    }
  });
  try {
    await require('./auditService').writeAudit({
      user_id: actorUserId, business_id: businessId, action: 'approval.approvers_update',
      target_type: 'approval_approvers', target_id: businessId,
      old_value: { kind, user_ids: before }, new_value: { kind, user_ids: want },
    });
  } catch (e) { console.warn('[approvers audit]', e.message); }
  return want;
}

module.exports = { KINDS, ApproverError, resolver, getSettings, setApprovers };
