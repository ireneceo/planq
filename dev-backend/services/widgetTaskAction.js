// 아이폰 위젯 «완료 체크» 판정·실행 — **한 곳** (2026-12-31 · docs/IOS_WIDGET_DESIGN.md «2차» · Fable 설계 DESIGN-FIX)
//
//   actionOf()    순수 판정(widgetTaskActionRule.js) — 'complete' | 'submit' | null.
//     ★ null 이 아니면 화면 행 빠른 처리(dev-frontend popoutQuickAction.quickActionFor)와 **같아야 한다**(가드 widgetaction).
//       위젯은 화면보다 **좁게만** 간다 — 위젯은 확인창을 못 띄우고 나간 알림은 못 거둔다. 그래서 아래는 null(누르면 앱이 열린다):
//       담당자 아님 · 미확인 받은 요청 · 확인 중/승인완료/보류/외부컨펌/닫힘 · 보안 업무(제목이 가려져 무엇을 누르는지 모른다) ·
//       누르면 고객·외부에 알림이 가는 업무(컨펌자·요청자·이어지는 업무 담당자 중 하나라도 이 워크스페이스 안 사람이 아님 — D4).
//   actionsFor()  목록 여러 줄을 조회 2번으로 판정(요약용).
//   check()       누름 — 업무별 잠금 안에서 **다시** 판정하고 행동 계층(task_actions)으로 실행한다.
//     ★ submitReview 는 «확인 중» 을 거절하지 않는다 — 두 번이 겹치면 새 회차가 열리고 받은 승인이 지워진다. 그래서 잠금.
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { Task, TaskReviewer, TaskBatonLink, BusinessMember } = require('../models');
const { actionOf, audienceOf } = require('./widgetTaskActionRule');

const INSIDE_ROLES = ['owner', 'admin', 'member', 'ai'];   // 알림이 밖(고객·외부)으로 나가지 않는 사람

/** 끄는 스위치 — 앱 번들은 되돌릴 수 없어 서버에서 닫을 길. 기본 켜짐, WIDGET_ACT_ENABLED=0 이면 발급·요약·문 모두 닫힌다. */
const enabled = () => process.env.WIDGET_ACT_ENABLED !== '0';

/** 여러 줄 → Map<id, action>. rows 는 plain 업무(reviewers 포함). */
async function actionsFor(rows, { userId, businessId }) {
  const out = new Map();
  const mine = rows.filter((t) => Number(t.assignee_id) === Number(userId));
  if (!mine.length) return out;
  const links = await TaskBatonLink.findAll({ where: { prev_task_id: { [Op.in]: mine.map((t) => t.id) } }, attributes: ['prev_task_id', 'next_task_id'], raw: true });
  const nexts = links.length
    ? await Task.findAll({ where: { id: { [Op.in]: links.map((l) => l.next_task_id) } }, attributes: ['id', 'assignee_id'], raw: true }) : [];
  const assigneeOf = new Map(nexts.map((n) => [Number(n.id), n.assignee_id]));
  const nextOf = (id) => links.filter((l) => Number(l.prev_task_id) === Number(id)).map((l) => assigneeOf.get(Number(l.next_task_id))).filter(Boolean);
  const people = [...new Set(mine.flatMap((t) => audienceOf(t, nextOf(t.id))))];
  const inside = people.length
    ? await BusinessMember.findAll({ where: { business_id: businessId, user_id: { [Op.in]: people }, removed_at: null, role: { [Op.in]: INSIDE_ROLES } }, attributes: ['user_id'], raw: true }) : [];
  const insideIds = new Set(inside.map((m) => Number(m.user_id)));
  for (const t of mine) {
    const a = actionOf(t, userId, { insideIds, nextAssigneeIds: nextOf(t.id) });
    if (a) out.set(t.id, a);
  }
  return out;
}

/** 업무 하나를 잡고 fn 을 돌린다 — GET_LOCK 은 연결에 묶이므로 트랜잭션 하나로 같은 연결을 쥔다(일은 다른 연결로 확정). */
async function withTaskLock(taskId, fn) {
  const name = `planq_widget_check_${taskId}`;
  const holder = await sequelize.transaction();
  try {
    const [[g]] = await sequelize.query('SELECT GET_LOCK(?, 5) AS g', { replacements: [name], transaction: holder });
    if (!g || Number(g.g) !== 1) return { ok: false, http: 409, code: 'stale' };
    try { return await fn(); } finally {
      await sequelize.query('SELECT RELEASE_LOCK(?)', { replacements: [name], transaction: holder }).catch(() => {});
    }
  } finally { await holder.rollback().catch(() => {}); }
}

/**
 * 위젯에서 누름. expect = 사람이 본 단추('complete'|'submit') — 지금 판정과 다르면 아무것도 안 한다(완료인 줄 알고 눌렀는데 확인 요청이 나가지 않게).
 * @returns {{ok:true, id, status} | {ok:false, http, code}}
 */
async function check({ taskId, expect, userId, businessId, req }) {
  const notFound = { ok: false, http: 404, code: 'task_not_found' };
  if (!/^[1-9]\d{0,17}$/.test(String(taskId))) return notFound;
  if (expect !== 'complete' && expect !== 'submit') return { ok: false, http: 400, code: 'invalid_expect' };
  const find = () => Task.findOne({
    where: { id: String(taskId), business_id: businessId },
    include: [{ model: TaskReviewer, as: 'reviewers', attributes: ['user_id', 'is_client'], required: false }],
  });
  const { canAccessTask } = require('../middleware/access_scope');
  const seen = await find();
  if (!seen || !(await canAccessTask(userId, seen))) return notFound;
  return withTaskLock(seen.id, async () => {
    const row = await find();
    if (!row || !(await canAccessTask(userId, row))) return notFound;
    const action = (await actionsFor([row.get({ plain: true })], { userId, businessId })).get(row.id) || null;
    if (action !== expect) return { ok: false, http: 409, code: 'stale' };
    const actions = require('./actions/task_actions');
    const task = await Task.findByPk(row.id);
    // 본인이 자기 폰에서 누른 것 — 화면 체크와 같은 주체. 플랫폼 관리자 권한은 싣지 않는다.
    const actor = { kind: 'user', userId, onBehalfOfUserId: null, platformRole: null, req };
    const r = action === 'complete' ? await actions.complete(task, actor) : await actions.submitReview(task, actor, {});
    if (!r.ok) return { ok: false, http: 409, code: 'stale', why: r.code };
    return { ok: true, id: task.id, status: task.status };
  });
}

module.exports = { enabled, actionsFor, check };
