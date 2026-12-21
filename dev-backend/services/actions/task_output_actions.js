// 업무 «산출물» 바꾸기 — 화면(PUT /api/tasks/:id/output-kinds)과 외부 AI·Cue(update_task)가 같은 함수
// (docs/TASK_DELIVERABLES_DESIGN.md §3.2 — task_actions.setTags 와 같은 뼈대).
//
//   권한: 작성자·담당자·owner/admin·platform_admin(태그와 같은 축 — 고객·무관 멤버 403).
//   반복 업무면 seriesTargetIds 로 범위를 정하고, 회차마다 «이번에 뺀 것만 빼고 넣은 것만 넣는다».
//   같은 목록이면 쓰지 않는다(감사·소켓 없음).
const { Op } = require('sequelize');
const { resolveSubject, fail, done } = require('./_subject');
const { getIO } = require('../taskTransition');
const outputs = require('../taskOutputKinds');

/** 산출물·산출물 링크를 고칠 수 있나 — 두 함수가 같은 줄(사본 금지). 통과면 null, 아니면 fail(...) */
async function assertCanEdit(task, subj) {
  const { assertMemberOrAbove } = require('../../middleware/access_scope');
  if (!(await assertMemberOrAbove(subj.subjectId, task.business_id, subj.platformRole))) return fail('forbidden', 403);
  const { fieldContext } = require('./task_actions');
  const ctx = await fieldContext(task, subj.subjectId, subj.platformRole);
  if (!(ctx.isCreator || ctx.isAssignee || ctx.isOwnerOrAdmin)) return fail('forbidden_field_output_kinds', 403);
  return null;
}

async function broadcast(task, subj, outputKinds) {
  const io = getIO();
  if (!io) return;
  const { serializeTaskForBroadcast } = require('../taskBroadcast');
  const base = await serializeTaskForBroadcast(task.id, task.business_id);
  const payload = { ...(base || task.toJSON()), output_kinds: outputKinds, actor_user_id: subj.subjectId };
  require('../taskRoom').emitTask(io, 'task:updated', payload, { businessId: task.business_id, projectId: task.project_id })
    .catch((e) => console.warn('[emitTask]', e.message));
}

async function setOutputKinds(task, actor, { kindIds = [], seriesScope } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const denied = await assertCanEdit(task, subj);
  if (denied) return denied;
  const { audit } = require('./task_actions');

  const v = await outputs.validateIds(task.business_id, kindIds);
  if (!v.ok) return fail(v.code);

  const { TaskOutputKindLink } = require('../../models');
  const existing = await TaskOutputKindLink.findAll({ where: { task_id: task.id }, attributes: ['output_kind_id'] });
  const before = existing.map((l) => l.output_kind_id).sort((a, b) => a - b);
  const after = [...v.ids].sort((a, b) => a - b);
  if (JSON.stringify(before) === JSON.stringify(after)) {
    const [row] = await outputs.attachOutputKindsTo([{ id: task.id }], task.business_id);
    return done({ task, output_kinds: row.output_kinds, changed: false });
  }

  const { seriesTargetIds } = require('../taskSeriesScope');
  const { ids: targetIds, scope: appliedScope } = await seriesTargetIds(task, seriesScope);
  const toAdd = after.filter((id) => !before.includes(id));
  const toRemove = before.filter((id) => !after.includes(id));
  for (const tid of targetIds) {
    if (toRemove.length) await TaskOutputKindLink.destroy({ where: { task_id: tid, output_kind_id: { [Op.in]: toRemove } } });
    if (toAdd.length) {
      await TaskOutputKindLink.bulkCreate(toAdd.map((output_kind_id) => ({ task_id: tid, output_kind_id })), { ignoreDuplicates: true });
    }
  }
  const [row] = await outputs.attachOutputKindsTo([{ id: task.id }], task.business_id);
  audit(actor, {
    action: 'task.output_kinds_update', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { output_kind_ids: before },
    newValue: { output_kind_ids: after, series_scope: appliedScope, applied_to: targetIds.length },
  });
  await broadcast(task, subj, row.output_kinds);
  return done({ task, output_kinds: row.output_kinds, changed: true });
}

/**
 * 업무의 산출물 하나의 링크 넣기·고치기·지우기 (설계 §12.3)
 *   url null·'' = 지우기 · http/https 만(utils/httpUrl.js) · 이 업무 한 행만(반복 범위 없음 — 링크는 그 회차의 결과)
 *   같은 값이면 쓰기·감사·소켓 없음. 감사에 주소 원문을 남기지 않는다(공유 링크는 주소가 열쇠) — host 만.
 */
async function setOutputKindLink(task, actor, { kindId, url } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const denied = await assertCanEdit(task, subj);
  if (denied) return denied;

  let next = null;
  if (url !== null && !(typeof url === 'string' && url.trim() === '')) {
    const { normalizeHttpUrl } = require('../../utils/httpUrl');
    const n = normalizeHttpUrl(url);
    if (!n.ok) return fail(n.code);
    next = n.url;
  }
  const { TaskOutputKindLink } = require('../../models');
  const link = await TaskOutputKindLink.findOne({ where: { task_id: task.id, output_kind_id: kindId } });
  if (!link) return fail('output_kind_not_linked', 404);
  const prev = link.url || null;
  if (prev === next) {
    const [row] = await outputs.attachOutputKindsTo([{ id: task.id }], task.business_id);
    return done({ task, output_kinds: row.output_kinds, changed: false });
  }
  await link.update({ url: next });
  const [row] = await outputs.attachOutputKindsTo([{ id: task.id }], task.business_id);
  const { audit } = require('./task_actions');
  audit(actor, {
    action: 'task.output_kind_link_update', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { output_kind_id: kindId, had_url: !!prev },
    newValue: { output_kind_id: kindId, has_url: !!next, host: next ? new URL(next).hostname : null },
  });
  await broadcast(task, subj, row.output_kinds);
  return done({ task, output_kinds: row.output_kinds, changed: true });
}

module.exports = { setOutputKinds, setOutputKindLink };
