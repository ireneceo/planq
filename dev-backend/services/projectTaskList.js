// 프로젝트 업무 목록 — 한 프로젝트(GET /:id/tasks)와 목록 화면용 묶음(GET /workspace/:businessId/project-tasks)이 같은 조각을 쓴다 (2026-12-25).
//
// 왜: 프로젝트 목록 화면이 프로젝트 수만큼 /:id/tasks 를 불렀다(ws 5 = 61번 · ws 6 = 250번) — 응답이 6초로 밀리고 계정당 600회/분에 걸렸다.
//   두 문의 조회·표시명·바통 칩·고객 직렬화를 여기 한 벌로 둔다 — 한쪽만 고치면 묶음에서만 새거나 빠진다.
//   접근 판정은 호출부 몫이 아니라 아래 두 함수가 가진 술어 그대로다: 업무 = access_scope.taskListWhere, 프로젝트 = projectAccess.
const { Op, literal } = require('sequelize');
const { User, Task, TaskReviewer, TaskWatcher, Project } = require('../models');
const { applyMemberDisplayName } = require('./displayName');
const { visibleProjectWhere } = require('./projectAccess');
const { serializeTasksForClient } = require('../utils/taskClientView');

// 목록 화면이 그리지 않는 본문 칸 — /workspace/:id/all-tasks 와 같은 목록(리치 HTML 이 응답의 대부분이 된다)
const HEAVY = ['description', 'body', 'client_share_content', 'cue_context_ref'];

async function loadRows({ projectIds, businessId, viewer, isClient, exclude }) {
  // 공개 범위 — 읽기 판정 한 곳(taskListWhere)을 그대로 건다(멤버도 남의 «나만 보기»·지정 멤버 업무는 빠진다).
  const visWhere = await require('../middleware/access_scope').taskListWhere(viewer.id, businessId);
  if (!visWhere || !projectIds.length) return [];
  const tasks = await Task.findAll({
    where: { project_id: { [Op.in]: projectIds }, [Op.and]: [visWhere] },
    attributes: {
      include: [
        // 최신 estimation source — AI 자동 예측 task 시각 분기 (회색 + ✨)
        [literal('(SELECT source FROM task_estimations WHERE task_id = `Task`.`id` ORDER BY id DESC LIMIT 1)'), 'latest_estimation_source'],
      ],
      ...(exclude ? { exclude } : {}),
    },
    include: [
      { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
      { model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false },
      { model: TaskReviewer, as: 'reviewers', attributes: ['id', 'user_id', 'state', 'is_client', 'seen_at', 'seen_tracked'], required: false },
      { model: TaskWatcher, as: 'watchers', attributes: ['id', 'user_id', 'role'], required: false },
    ],
    order: [['created_at', 'DESC'], ['id', 'DESC']],   // 같은 초에 만든 업무는 순서가 부를 때마다 달랐다 — id 로 확정
  });
  // 워크스페이스 표시명(BusinessMember.name) 적용 — 타임라인 등에서 User.name(예: 한수정) 대신 표시명(예: 루아) 노출
  const json = tasks.map((t) => t.toJSON());
  await applyMemberDisplayName(json, businessId, ['assignee', 'requester']);
  // 고객에게는 내부 공수·예측 출처·공유 열쇠를 싣지 않는다 — 업무 상세와 같은 직렬화(2026-10-09 보안점검).
  if (isClient) return serializeTasksForClient(json);
  // 이어지는 업무 칩(locked/ready/slip) — 우리 쪽만(docs/TASK_BATON_DESIGN.md §6-3)
  await require('./taskBaton/state').attachBatonStates(json, { businessId, viewer: { userId: viewer.id, platformRole: viewer.platform_role } });
  return json;
}

/** 한 프로젝트 — loadProjectOrForbidden 을 통과한 { project, role } 로 부른다. */
function listProjectTasks({ project, role, viewer }) {
  return loadRows({ projectIds: [project.id], businessId: project.business_id, viewer, isClient: role === 'client' });
}

/**
 * 볼 수 있는 프로젝트 전부의 업무를 한 번에 — { [project_id]: 업무[] }. 업무 없는 프로젝트도 빈 배열로 싣는다(화면이 «없음» 과 «못 읽음» 을 가른다).
 *   프로젝트 범위는 프로젝트 목록(GET /api/projects)과 같은 visibleProjectWhere. 소속 확인(403)은 라우트가 먼저 한다.
 *   쪽 나누기 없음 — 잘린 목록이면 진행률이 틀린 숫자가 된다. 대신 본문 칸을 뺀다.
 */
async function listTasksByProject({ businessId, viewer }) {
  const { where, isMember } = await visibleProjectWhere(viewer.id, businessId, viewer.platform_role);
  if (!where) return {};
  const projectIds = (await Project.findAll({ where, attributes: ['id'], raw: true })).map((p) => p.id);
  const out = Object.fromEntries(projectIds.map((id) => [id, []]));
  for (const t of await loadRows({ projectIds, businessId, viewer, isClient: !isMember, exclude: HEAVY })) out[t.project_id].push(t);
  return out;
}

module.exports = { listProjectTasks, listTasksByProject };
