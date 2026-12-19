// 이어지는 업무(바통) — 걸기·풀기 한 곳 (docs/TASK_BATON_DESIGN.md §4-2)
//   화면 라우트(routes/task_baton.js)·AI 도구(services/agent/tools/tasks.js)가 같은 함수를 부른다 — 권한·순환·개수 검사가 한 벌.
//   ★ task_baton_links 를 쓰는 문은 이 파일 하나다(가드 --category=baton).
const { Op } = require('sequelize');

const MAX_PER_SIDE = 10;      // 한 업무의 앞 최대 10개 · 다음 최대 10개
const MAX_VISIT = 500;        // 순환 탐색 상한 — 넘으면 거절(baton_too_deep)

const fail = (error, status = 400, extra = {}) => ({ ok: false, error, status, ...extra });

async function loadPair(businessId, prevId, nextId) {
  const { Task } = require('../../models');
  const { TASK_VIS_ATTRS } = require('../../middleware/access_scope');
  const attrs = [...new Set([...TASK_VIS_ATTRS, 'title', 'status'])];
  const [prev, next] = await Promise.all([
    Task.findOne({ where: { id: prevId, business_id: businessId }, attributes: attrs }),
    Task.findOne({ where: { id: nextId, business_id: businessId }, attributes: attrs }),
  ]);
  return { prev, next };
}

/**
 * 거는 사람 판정 — 두 업무를 다 볼 수 있고, 둘 중 하나는 상태를 바꿀 수 있다(결정 K). 고객·게스트는 거절.
 * @returns {Promise<null|{error,status}>} null = 통과
 */
async function checkActor(actor, businessId, prev, next) {
  const { getUserScope, canAccessTask } = require('../../middleware/access_scope');
  const { canChangeStatus } = require('../actions/task_actions');
  const scope = await getUserScope(actor.userId, businessId, actor.platformRole);
  if (scope.isClient || (!scope.isOwner && !scope.isAdmin && !scope.isMember && !scope.isPlatformAdmin)) return { error: 'forbidden', status: 403 };
  if (!(await canAccessTask(actor.userId, prev, scope)) || !(await canAccessTask(actor.userId, next, scope))) return { error: 'not_found', status: 404 };
  const can = (await canChangeStatus(prev, actor)) || (await canChangeStatus(next, actor));
  if (!can) return { error: 'baton_forbidden', status: 403 };
  return null;
}

/** nextId 에서 «다음» 방향으로 따라가 targetId 에 닿으면 true(= 걸면 돈다). */
async function reaches(businessId, fromId, targetId, transaction) {
  const { TaskBatonLink } = require('../../models');
  const seen = new Set([Number(fromId)]);
  let frontier = [Number(fromId)];
  while (frontier.length) {
    if (frontier.includes(Number(targetId))) return true;
    const rows = await TaskBatonLink.findAll({
      where: { business_id: businessId, prev_task_id: { [Op.in]: frontier } },
      attributes: ['next_task_id'], raw: true, transaction,
    });
    const nxt = [];
    for (const r of rows) {
      if (Number(r.next_task_id) === Number(targetId)) return true;
      if (!seen.has(r.next_task_id)) { seen.add(r.next_task_id); nxt.push(r.next_task_id); }
    }
    if (seen.size > MAX_VISIT) return 'too_deep';
    frontier = nxt;
  }
  return false;
}

function audit(actor, businessId, action, link) {
  require('../auditService').writeAudit({
    userId: actor.userId, businessId, action, targetType: 'TaskBatonLink', targetId: link.id || null,
    newValue: { prev_task_id: link.prev_task_id, next_task_id: link.next_task_id, via: actor.via || 'screen' },
  }).catch((e) => console.warn('[taskBaton audit]', e.message));
}

async function afterChange(prev, next, actor) {
  const { broadcastTask } = require('../taskTransition');
  // 연결을 걸거나 풀어서 생긴 열림·막힘은 알리지 않는다 — 장부만 맞춘다(§4-2).
  try { await require('./events').reevaluate(next.id, 'link_changed', { actorUserId: actor.userId }); }
  catch (e) { console.warn('[taskBaton reevaluate link]', e.message); }
  broadcastTask(prev, 'task:updated', actor.userId);
  broadcastTask(next, 'task:updated', actor.userId);
}

/**
 * 걸기 — «prev 가 끝나면 next 로 넘긴다».
 * @param {{ businessId, prevId, nextId, actor:{userId, platformRole, via?} }} p
 * @returns {Promise<{ok:true, already:boolean, link, prev, next}|{ok:false,error,status}>}
 */
async function link({ businessId, prevId, nextId, actor }) {
  const { TaskBatonLink } = require('../../models');
  const { sequelize } = require('../../config/database');
  prevId = Number(prevId); nextId = Number(nextId); businessId = Number(businessId);
  if (!Number.isInteger(prevId) || !Number.isInteger(nextId) || prevId <= 0 || nextId <= 0) return fail('invalid_task_id');
  if (prevId === nextId) return fail('baton_self');
  const { prev, next } = await loadPair(businessId, prevId, nextId);
  if (!prev || !next) return fail('not_found', 404);
  const denied = await checkActor(actor, businessId, prev, next);
  if (denied) return fail(denied.error, denied.status);

  let result;
  // 워크스페이스 단위 잠금 — 두 사람이 동시에 가→나, 나→가 를 걸어 순환이 생기는 것을 막는다.
  //   ★ 잠금은 «작업 트랜잭션이 커밋된 뒤» 푼다(Fable 12-19 완료 검증 — 커밋 전에 풀면 기다리던 쪽의 첫 조회에
  //     앞 줄이 아직 안 보여 20회 중 1회 순환이 생겼다). 잠금은 자기 연결(lockT)에 두고, 작업은 따로 연 트랜잭션에서.
  const lockName = `planq:baton:${businessId}`;
  await sequelize.transaction(async (lockT) => {
    const [[lock]] = await sequelize.query('SELECT GET_LOCK(?, 5) AS ok', { replacements: [lockName], transaction: lockT });
    if (!lock || Number(lock.ok) !== 1) { result = fail('baton_busy', 409); return; }
    try {
      await sequelize.transaction(async (t) => {
        const exist = await TaskBatonLink.findOne({ where: { prev_task_id: prevId, next_task_id: nextId }, transaction: t });
        if (exist) { result = { ok: true, already: true, link: exist }; return; }
        const [nOut, nIn] = await Promise.all([
          TaskBatonLink.count({ where: { prev_task_id: prevId }, transaction: t }),
          TaskBatonLink.count({ where: { next_task_id: nextId }, transaction: t }),
        ]);
        if (nOut >= MAX_PER_SIDE || nIn >= MAX_PER_SIDE) { result = fail('baton_too_many', 400, { limit: MAX_PER_SIDE }); return; }
        const loop = await reaches(businessId, nextId, prevId, t);
        if (loop === 'too_deep') { result = fail('baton_too_deep'); return; }
        if (loop) { result = fail('baton_cycle'); return; }
        const row = await TaskBatonLink.create({ business_id: businessId, prev_task_id: prevId, next_task_id: nextId, created_by: actor.userId || null }, { transaction: t });
        result = { ok: true, already: false, link: row };
      });
    } catch (e) {
      // 같은 연결을 동시에 두 번 — 유일 제약에 걸린 쪽은 «이미 있음» 으로 그대로 성공(설계 §4-2 6항)
      if (e && e.name === 'SequelizeUniqueConstraintError') {
        const exist = await TaskBatonLink.findOne({ where: { prev_task_id: prevId, next_task_id: nextId } });
        result = { ok: true, already: true, link: exist };
      } else throw e;
    } finally {
      await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [lockName], transaction: lockT }).catch(() => {});
    }
  });
  if (!result.ok) return result;
  if (!result.already) {
    audit(actor, businessId, 'task.baton_link', result.link);
    await afterChange(prev, next, actor);
  }
  return { ...result, prev, next };
}

/** 풀기 — 같은 권한. 없으면 그대로 성공(removed:false). */
async function unlink({ businessId, prevId, nextId, actor }) {
  const { TaskBatonLink } = require('../../models');
  prevId = Number(prevId); nextId = Number(nextId); businessId = Number(businessId);
  if (!Number.isInteger(prevId) || !Number.isInteger(nextId)) return fail('invalid_task_id');
  const { prev, next } = await loadPair(businessId, prevId, nextId);
  if (!prev || !next) return fail('not_found', 404);
  const denied = await checkActor(actor, businessId, prev, next);
  if (denied) return fail(denied.error, denied.status);
  const row = await TaskBatonLink.findOne({ where: { business_id: businessId, prev_task_id: prevId, next_task_id: nextId } });
  if (!row) return { ok: true, removed: false, prev, next };
  await row.destroy();
  audit(actor, businessId, 'task.baton_unlink', row);
  await afterChange(prev, next, actor);
  return { ok: true, removed: true, prev, next };
}

/** 걸기 전 미리 보기 — 걸 수 있나와 이유(화면 고르기 창의 흐림·AI 미리보기). 저장하지 않는다. */
async function canLink({ businessId, prevId, nextId, actor }) {
  const { TaskBatonLink } = require('../../models');
  prevId = Number(prevId); nextId = Number(nextId);
  if (prevId === nextId) return fail('baton_self');
  const { prev, next } = await loadPair(businessId, prevId, nextId);
  if (!prev || !next) return fail('not_found', 404);
  const denied = await checkActor(actor, businessId, prev, next);
  if (denied) return fail(denied.error, denied.status);
  if (await TaskBatonLink.findOne({ where: { prev_task_id: prevId, next_task_id: nextId }, attributes: ['id'] })) return { ok: true, already: true, prev, next };
  const loop = await reaches(businessId, nextId, prevId);
  if (loop === 'too_deep') return fail('baton_too_deep');
  if (loop) return fail('baton_cycle');
  return { ok: true, already: false, prev, next };
}

module.exports = { link, unlink, canLink, MAX_PER_SIDE };
