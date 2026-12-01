// 보안등급을 바꿀 때 «어느 고객의 화면이 바뀌나» — 한 곳 (2026-12-01 · docs/CONFIDENTIAL_TIGHTEN_DESIGN.md §3).
//
//   내릴 때(내부·기밀 → 일반)는 고객에게 새로 보이게 하는 행위라 라우트가 명단을 들고 한 번 되묻는다(409 client_exposure_confirm).
//   올릴 때는 되묻지 않고 «n명에게 더 이상 보이지 않습니다» 수만 돌려준다.
//   ★ 손으로 «프로젝트 고객 수» 를 세지 않는다 — 후보마다 **읽기와 같은 술어**(canAccessTask·canAccessPost·canClientReadDocument)로
//     전·후를 재서 차이만 센다(task_actions.clientVisibilityDelta 와 같은 방식). 이름 박힌 고객·자기 글은 술어가 알아서 빠진다.
'use strict';

const { Op } = require('sequelize');

const plainOf = (row) => (row && row.get ? row.get({ plain: true }) : { ...row });

/** 후보 고객 — 프로젝트 고객 계정(+ 업무면 대화 참여 비멤버, Document 면 고객사 계정). */
async function candidates(kind, row) {
  const { ProjectClient, Client, ConversationParticipant, BusinessMember } = require('../models');
  const out = new Map();   // user_id → { name, company }
  if (row.project_id) {
    const pcs = await ProjectClient.findAll({
      where: { project_id: row.project_id, contact_user_id: { [Op.ne]: null } },
      attributes: ['contact_user_id', 'contact_name', 'client_id'],
    });
    for (const r of pcs) if (!out.has(r.contact_user_id)) out.set(r.contact_user_id, { name: r.contact_name || null, client_id: r.client_id || null });
  }
  if (kind === 'task' && row.conversation_id) {
    const parts = (await ConversationParticipant.findAll({ where: { conversation_id: row.conversation_id }, attributes: ['user_id'] }))
      .map((p) => Number(p.user_id)).filter(Boolean);
    if (parts.length) {
      const mem = new Set((await BusinessMember.findAll({ where: { business_id: row.business_id, user_id: parts, removed_at: null }, attributes: ['user_id'] }))
        .map((m) => Number(m.user_id)));
      for (const u of parts) if (!mem.has(u) && !out.has(u)) out.set(u, { name: null, client_id: null });
    }
  }
  if (kind === 'document' && row.client_id) {
    const c = await Client.findOne({ where: { id: row.client_id, business_id: row.business_id }, attributes: ['id', 'user_id'] });
    if (c && c.user_id && !out.has(c.user_id)) out.set(c.user_id, { name: null, client_id: c.id });
  }
  return out;
}

async function canSee(kind, userId, row) {
  const as = require('../middleware/access_scope');
  const scope = await as.getUserScope(userId, row.business_id);
  if (!scope || !scope.isClient) return false;   // 멤버 겸 고객은 대상 아님(멤버에게 등급은 읽기 축이 아니다)
  if (kind === 'task') return as.canAccessTask(userId, row, scope);
  if (kind === 'post') return as.canAccessPost(userId, row, scope);
  if (kind === 'document') return as.canClientReadDocument(scope, row);
  return false;
}

/**
 * @param kind 'task'|'post'|'document'
 * @param row  지금 행(인스턴스 또는 평범한 객체 — security_level·vlevel 등 판정 칸 포함)
 * @param nextLevel 바꿀 보안등급
 * @returns {{ gain: Array<{user_id,name,company}>, lose: Array<{user_id,name,company}> }}
 */
async function levelExposureDelta(kind, row, nextLevel) {
  const before = plainOf(row);
  if ((before.security_level || 'general') === nextLevel) return { gain: [], lose: [] };
  const after = { ...before, security_level: nextLevel };
  const cands = await candidates(kind, before);
  const gain = []; const lose = [];
  const { Client, User } = require('../models');
  for (const [uid, meta] of cands) {
    const b = await canSee(kind, uid, before);
    const a = await canSee(kind, uid, after);
    if (b === a) continue;
    let name = meta.name; let company = null;
    if (meta.client_id) {
      const c = await Client.findOne({ where: { id: meta.client_id, business_id: before.business_id }, attributes: ['display_name', 'company_name'] }).catch(() => null);
      if (c) { name = name || c.display_name || null; company = c.company_name || null; }
    }
    if (!name) {
      const u = await User.findByPk(uid, { attributes: ['name'] }).catch(() => null);
      name = u ? u.name : null;
    }
    (a ? gain : lose).push({ user_id: uid, name, company });
  }
  return { gain, lose };
}

/**
 * 라우트 공용 — 내릴 때 새로 보게 되는 고객이 있고 확인이 없으면 409 를 보낸다(true 반환 = 응답 끝).
 *   올릴 때는 res.locals 에 못 보게 된 수를 남긴다(호출부가 응답에 client_hidden 으로 싣는다).
 */
async function guardLevelChange(req, res, kind, row, nextLevel) {
  const delta = await levelExposureDelta(kind, row, nextLevel);
  if (delta.gain.length && !(req.body && req.body.confirm_client_exposure === true)) {
    // errorResponse 는 추가 칸을 버린다(4인자) — 명단을 실어야 하므로 직접 쓴다.
    res.status(409).json({
      success: false, message: 'client_exposure_confirm', code: 'client_exposure_confirm',
      clients: delta.gain.map((c) => ({ name: c.name, company: c.company })), count: delta.gain.length,
    });
    return { stop: true, delta };
  }
  return { stop: false, delta };
}

module.exports = { levelExposureDelta, guardLevelChange };
