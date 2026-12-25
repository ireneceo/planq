// 알림을 받을 자격 — 그 워크스페이스 활성 멤버(removed_at NULL) 또는 계정이 붙은 고객(보관 아님).
//   routes/notifications.notify 한 곳이 부른다(조직 0단계, Fable 2026-10-22 차단 2). 확인 실패 = 아님(fail-closed).
const { Op } = require('sequelize');

/** 'staff'(활성 멤버·대표) · 'client'(계정이 붙은 고객) · null(자격 없음). */
async function recipientKind(userId, businessId) {
  try {
    const { BusinessMember, Client, Business } = require('../models');
    const m = await BusinessMember.findOne({ where: { business_id: businessId, user_id: userId, removed_at: null }, attributes: ['id'] });
    if (m) return 'staff';
    // 멤버 행이 없는 옛 워크스페이스의 대표(businesses.owner_id) — 환불·결제 알림이 이 칸으로 간다(Fable 완료 검증 비차단 2)
    const own = await Business.findOne({ where: { id: businessId, owner_id: userId }, attributes: ['id'] });
    if (own) return 'staff';
    const c = await Client.findOne({
      where: { business_id: businessId, user_id: userId, status: { [Op.ne]: 'archived' } },
      attributes: ['id'],
    });
    return c ? 'client' : null;
  } catch (e) {
    console.warn('[notify recipient check]', e.message);
    return null;
  }
}
const isWorkspaceRecipient = async (userId, businessId) => !!(await recipientKind(userId, businessId));

/** 이 알림이 여는 업무 번호 — entityType 을 안 싣는 문이 많아 링크(/tasks?task=N)도 본다. 업무 알림이 아니면 null. */
function taskIdOf({ entityType, entityId, link }) {
  if (entityId && String(entityType || '').toLowerCase() === 'task') return Number(entityId);
  const m = /\/tasks\?(?:[^#]*&)?task=(\d+)/.exec(String(link || ''));
  return m ? Number(m[1]) : null;
}

/**
 * 고객에게 갈 업무 알림인데 그 업무를 지금 못 여는가 (2026-12-25 D98) — 프로젝트에서 빠진 고객에게 새 댓글이 본문째 갔다.
 *   읽기 판정 그대로(canAccessTask). 업무가 없거나 판정이 실패하면 닫는다. 직원('staff')에게는 부르지 않는다.
 */
async function taskClosedToClient(userId, ref) {
  const id = taskIdOf(ref);
  if (!id) return false;
  try {
    const { canAccessTask, TASK_VIS_ATTRS } = require('../middleware/access_scope');
    const task = await require('../models').Task.findByPk(id, { attributes: TASK_VIS_ATTRS });
    return !(task && (await canAccessTask(userId, task)));
  } catch (e) {
    console.warn('[notify task check]', e.message);
    return true;
  }
}

/** notify() 관문 — 보내지 않을 까닭('not_member'·'task_closed') 또는 null. 직원은 업무 검사를 타지 않는다. */
async function refuse(userId, businessId, ref) {
  const kind = await recipientKind(userId, businessId);
  if (!kind) return 'not_member';
  return kind === 'client' && (await taskClosedToClient(userId, ref)) ? 'task_closed' : null;
}

/** 이미 쌓인 알림 행 중 지금 보내도 되는 것(재알림 메일·근무 시작 요약) — 알림을 받은 뒤 프로젝트에서 빠졌을 수 있다. */
async function openRows(userId, businessId, rows) {
  if (!businessId || !rows.length || (await recipientKind(userId, businessId)) === 'staff') return rows;
  const out = [];
  for (const r of rows) if (!(await taskClosedToClient(userId, { entityType: r.entity_type, entityId: r.entity_id, link: r.link }))) out.push(r);
  return out;
}

module.exports = { recipientKind, isWorkspaceRecipient, refuse, taskIdOf, taskClosedToClient, openRows };
