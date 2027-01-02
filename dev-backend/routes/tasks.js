const express = require('express');
const { writeAudit, logAudit, auditDiff } = require('../services/auditService');
const { Op, fn, col, literal } = require('sequelize');
const { appUrl } = require('../utils/appUrl');
const { tr, CTA } = require('../services/notifyCopy');
const router = express.Router();
// 공개 링크 — 워크스페이스가 지워졌으면 이 라우터의 모든 :token 주소(하위 PDF·다운로드 포함)가 닫힌다(services/shareOpenable).
router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.Task, 'share_token']])(req, res, next, token);
});
const { canUseProject } = require('../services/projectGate');
const { Task, User, Project, BusinessMember, Business, TaskComment, TaskDailyProgress, TaskStatusHistory, TaskReviewer, TaskWatcher, TaskLink, Client, ProjectClient, AuditLog } = require('../models');
const taskSnapshot = require('../services/task_snapshot');
const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { getUserScope, taskListWhere, canAccessTask, isMemberOrAbove, assertAssignable, assertMemberOrAbove } = require('../middleware/access_scope');
const { successResponse, errorResponse, parsePagination, paginatedResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');
const { getProgressBaselines, deltaOf, estDoneOf, actDoneOf } = require('../services/progressBaseline');
const { todayInTz, mondayOfDateStr, addDaysStr, mondayOfIsoWeek, tzOffsetOf } = require('../utils/datetime');
const { rruleFromRecurrence, sanitizeRRule } = require('../services/rruleFromRecurrence');
// N+34 — 워크스페이스 표시명 helper. BusinessMember.name 우선, User.name fallback.
// 사용자 호소: "담당자 이름이 워크스페이스 프로필 이름이 아니야" — User.name 직접 사용 회귀 fix.
const { applyMemberDisplayName, applyMemberDisplayNameOne } = require('../services/displayName');
// §8.5 — 고객용 task 직렬화 (공수 시간·예측 출처·내부 메타·internal 댓글 차단)
const { serializeTaskForClient, serializeTasksForClient } = require('../utils/taskClientView');
const { serializeTaskComment } = require('../utils/rowTimestamps');
const { annotateCommentContext } = require('../services/taskCommentContext');
// 생성·전이는 행동 계층 단일 착지점을 지난다 (사람도 Cue 도 같은 문).
const taskActions = require('../services/actions/task_actions');
const { myWeekWhere, myAssignedWeekWhere } = require('../services/weekTaskSet');
const { modelFor: llmModelFor } = require('../services/llm');

// 행동의 주체 — 사람이 HTTP 로 들어온 경우. req 는 감사 로그의 IP 맥락에만 쓴다.
// 템플릿 «AI 로 고쳐 넣기» 의 그룹 목록 — 이 워크스페이스·시스템 템플릿만. 없거나 못 읽으면 [].
const normWsKey = (t) => require('../services/actions/workstream_actions').normalizeWorkstreamTitle(t);
async function sourceTemplateGroups(rawId, businessId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return [];
  try {
    const { TaskTemplate, TaskTemplateItem } = require('../models');
    const tpl = await TaskTemplate.findByPk(id, { include: [{ model: TaskTemplateItem, as: 'items', attributes: ['workstream_title'] }] });
    if (!tpl || !(tpl.is_system || Number(tpl.business_id) === Number(businessId))) return [];
    return require('../services/templateWorkstreams').templateGroups(tpl, tpl.items || []);
  } catch (e) { console.warn('[ai-create] template groups', e.message); return []; }
}

function actorFrom(req) {
  return {
    kind: 'user',
    userId: req.user.id,
    onBehalfOfUserId: null,
    platformRole: req.user.platform_role || null,
    req,
  };
}

// 업무의 "오늘/이번 주/마감 지연" 경계는 워크스페이스 타임존 기준.
// 아래 헬퍼는 Asia/Seoul 워크스페이스에서 00:00~23:59 이 하루의 경계가 되도록 보장한다.
async function getWorkspaceTz(businessId) {
  const biz = await Business.findByPk(businessId, { attributes: ['timezone'] });
  return biz?.timezone || 'Asia/Seoul';
}

function fridayOf(mondayStr) {
  return addDaysStr(mondayStr, 4);
}

// N+63 — task 변경 socket broadcast helper. CLAUDE.md §16 (b) 박제 정합.
// 호출자가 io.to(...).emit('task:new'|'task:updated'|'task:deleted', payload) 마치고 inbox 동기화도 같이 보장.
// 사용자 호소 "확인 다 했는데 안 없어져" — inbox count hook 이 'inbox:refresh' 만 listen 하기 때문에 task 변경 broadcast 가 task:* event 만 emit 하면 누락.
function broadcastInboxRefresh(io, businessId, projectId, reason, taskId) {
  if (!io || !businessId) return;
  const payload = { reason, task_id: taskId };
  io.to(`business:${businessId}`).emit('inbox:refresh', payload);
  if (projectId) require('../services/projectRoom').emitProject(io, projectId, 'inbox:refresh', payload);
}

// ─── 멤버 가용시간 — services/memberCapacity 단일 원천 (#288) ───
//   여기 있던 사본은 `weekly = daily × days × rate` 라 **휴일을 빼지 않았다**. 화면은 받아서
//   daily × (days − holidays) × rate 로 다시 계산했고, 보고서 쪽은 또 다른 공식을 썼다(3벌).
//   이제 공식은 서비스 한 곳뿐이고, weekly 도 화면과 같은 값이 된다.
const { getMemberCapacity, getMemberCapacityForWeek } = require('../services/memberCapacity');

// ─── 헬퍼: business 접근 권한 확인 (platform_admin/owner/member/client 통과) ───
//  PERMISSION_MATRIX §5/§7 — client 도 자기 task 조회/댓글 가능해야 하므로 통과시킨다.
//  쓰기는 라우트별로 추가 가드 (member only).
async function assertBusinessAccess(userId, businessId, platformRole) {
  if (platformRole === 'platform_admin') return true;
  const scope = await getUserScope(userId, businessId, platformRole);
  // isAdmin(워크스페이스 admin, N+21) 포함 — 옛 코드는 누락되어 admin 이 tasks 라우트 전체 403 이었음.
  return scope.isOwner || scope.isMember || scope.isAdmin || scope.isClient;
}

// ============================================
// GET /api/tasks/my-week — 이번 주 내 업무 + 가용시간 + 번다운
// ?week=2026-W16  (ISO week, 없으면 이번 주)
// ============================================
router.get('/my-week', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    // 범위: 명시값 → 창의 워크스페이스(X-Workspace-Id). 추측하지 않는다 — 창이 옛 워크스페이스면 409.
    const wsScope = requestScope(req, req.query.business_id);
    if (wsScope.stale) return staleResponse(res, wsScope);
    const businessId = Number(wsScope.businessId);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    if (!(await assertBusinessAccess(userId, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }

    // 주 시작일 계산 — 워크스페이스 타임존 기준 "오늘"
    const tz = await getWorkspaceTz(businessId);
    let monday;
    if (req.query.week) {
      monday = mondayOfIsoWeek(req.query.week);
    } else {
      monday = mondayOfDateStr(todayInTz(tz));
    }
    const friday = fridayOf(monday);
    const sunday = addDaysStr(monday, 6);

    // "이번 주 나의 업무" canonical 규칙 (docs/WORK_FLOW_DESIGN.md §5) — 프론트 week 필터와 동일.
    //  - completed/canceled: completed_at 이 이번 주 (완료시점 기준)
    //  - not_started: 이번 주 계획(planned_week_start) / 이번 주 마감 / 지연(마감 과거) 일 때. 마감 없는 backlog 만 제외
    //  - in_progress/reviewing/revision_requested/waiting: 날짜 무관 전부 (착수한 업무는 끝까지 책임)
    // ★ 집합은 메인 QTaskPage 의 weekSet 과 **미러**다 (QTaskPage.tsx weekSet memo).
    //   한쪽만 고치면 두 화면의 우선순위 번호가 갈린다 — 실제로 reviewer·관여완료 분기가 빠져 있어
    //   팝아웃 번호가 메인보다 밀리는 결함이 났다(2026-07-28 Fable 설계 게이트 판정).
    //   반드시 양쪽 같이 수정할 것.
    const uid = Number(userId);   // literal 삽입 전 정수 강제 (인젝션 차단)
    // 집합 정의는 services/weekTaskSet.js 가 정본이다 — 보고서 빌더들이 각자 사본을 갖고 있다가
    //   "날짜 없는 backlog 가 모든 과거 주에 소급 포함" · "주 스코프 없이 전체 업무 합산" 결함을
    //   냈다(#223). 여기와 그쪽이 같은 함수를 쓰게 해서 정의가 다시 갈라지지 않게 한다.
    const tasks = await Task.findAll({
      // ★ tzOffset 을 넘겨야 completed_at(UTC 저장)이 **워크스페이스 주간 경계**와 같은 축에서 비교된다.
      //   안 넘기면 KST 새벽 완료분이 전날로 계산돼 이번 주에서 사라진다(2026-08-24 운영 실측).
      where: { [Op.and]: [myWeekWhere(uid, businessId, monday, sunday, { tzOffset: tzOffsetOf(tz) }), await require('../services/clientTaskReach').namedTaskReachWhere(uid, businessId)] },
      // 컨펌자 수 — 팝아웃/리스트의 퀵액션 분기(체크 완료 vs 컨펌 요청)가 이 값으로 갈린다.
      //   ★ attributes 는 반드시 { include: [...] } 형태 — 배열로 나열하면 전 컬럼이 날아간다.
      attributes: {
        include: [
          [literal('(SELECT COUNT(*) FROM task_reviewers WHERE task_id = `Task`.`id`)'), 'reviewer_count'],
        ],
      },
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
        // 관점별 라벨·퀵액션 분기가 all-tasks 와 같은 근거로 판정되게 reviewer row 를 같이 준다.
        { model: TaskReviewer, as: 'reviewers', attributes: ['id', 'user_id', 'state', 'is_client', 'seen_at', 'seen_tracked'], required: false },
        { model: TaskWatcher, as: 'watchers', attributes: ['id', 'user_id', 'role'], required: false },
      ],
      order: [['due_date', 'ASC'], ['priority_order', 'ASC'], ['created_at', 'ASC']],
    });

    // ★ 집계(가용시간·번다운·요약)는 **담당자-only 부분집합**으로 고정한다.
    //   tasks 를 넓힌 채 그대로 합산하면 남의 업무 시간이 내 번다운·남은시간에 섞인다
    //   (인사이트 카드와 팝아웃 헤더가 동시에 오염). 목록만 넓히고 계산은 그대로.
    // ★ 2026-11-14 — 목록에는 날짜 무관 «미확인 받은 요청» 이 더해졌다(weekTaskSet.unackedRequestWhere). 집계는 주간 기준 유지
    //   (Fable 설계: «확인» 을 누르는 순간 남은 시간이 줄어드는 숫자를 만들지 않는다) → 담당자 주간 분기(myAssignedWeekWhere)
    //   id 조회 1회로 가른다. 날짜 규칙을 여기서 JS 로 다시 쓰지 않는다(세 번째 미러 금지).
    const assignedIds = new Set((await Task.findAll({
      where: { business_id: businessId, ...myAssignedWeekWhere(uid, monday, sunday, { tzOffset: tzOffsetOf(tz) }) },
      attributes: ['id'],
    })).map(r => r.id));
    const mine = tasks.filter(t => t.assignee_id === uid && assignedIds.has(t.id));

    // 가용시간 — #208: 그 주에 승인된 휴가만큼 실질 가용시간이 줄어든다.
    //   기존 키(weekly 등)는 그대로 두고 weekly_effective/leave_days 를 **더한다**.
    //   휴가가 없으면 weekly_effective === weekly 라 기존 화면과 값이 같다.
    const capacity = await getMemberCapacityForWeek(userId, businessId, monday);

    // ★ 번다운 계산을 제거했다 (2026-08-19).
    //   ① 계산이 틀려 있었다 — `completedByDay` 가 이미 "그날까지 누적" 인데 `estCum += estDay` 로
    //      다시 누적해 화요일에 월요일 분이 재차 더해졌다(삼각 인플레). actCum 도 같은 구조.
    //   ② 더 중요한 건 **소비처가 0** 이었다는 것이다. 화면의 그래프는 /daily-progress 기반
    //      라이브 계산과 services/weeklyReviewSnapshot.buildBurndownData(Δ-기준선) 를 쓴다.
    //      즉 이건 같은 값의 **세 번째 공식**이었고 정의 자체도 정본과 달랐다
    //      (완료 시점 예측 raw 합, 이월 기준선 없음).
    //   틀린 공식을 고쳐서 살려두면 다음 사람이 그걸 정본으로 읽는다 — 필요해지면
    //   buildBurndownData 를 호출할 것.
    // 집계 — mine 기준 (위 주석 참조)
    const totalEstimated = mine.reduce((s, t) => s + (Number(t.estimated_hours) || 0), 0);
    const totalActual = mine.reduce((s, t) => s + (Number(t.actual_hours) || 0), 0);
    const totalRemaining = mine.reduce((s, t) => {
      const est = Number(t.estimated_hours) || 0;
      const prog = (t.progress_percent || 0) / 100;
      return s + est * (1 - prog);
    }, 0);

    const tasksJson = tasks.map(t => t.toJSON());
    await applyMemberDisplayName(tasksJson, businessId, ['assignee']);
    // #250 ③청크 — 업무 태그. **belongsToMany include 를 쓰지 않는다**(위 findAll 은 이미
    //   reviewer_count literal 을 달고 있고, M:N include 는 count·subquery 를 오염시킨다).
    //   task_id IN (...) 배치 2차 쿼리 1회 — routes/task_tags.js 가 정본, 사본 금지.
    // ★ 멤버에게만 싣는다. 이 라우트는 `assertBusinessAccess` 라 **client 도 통과**하는데
    //   serializeTasksForClient(BLOCKED_FIELDS) 를 태우지 않는다 — 무조건 실으면 '수금지연' 같은
    //   내부 운영 라벨이 고객 화면에 그대로 나간다(Fable 실증 F2). all-tasks 와 같은 게이트.
    const tagScope = await getUserScope(uid, businessId, req.user.platform_role);
    if (!tagScope.isClient) await require('./task_tags').attachTagsTo(tasksJson, businessId);
    // 이어지는 업무 칩(locked/ready/slip) — 우리 쪽만. 계산은 서버 한 곳(docs/TASK_BATON_DESIGN.md §4-1)
    if (!tagScope.isClient) await require('../services/taskBaton/state').attachBatonStates(tasksJson, { businessId, viewer: { userId: req.user.id, platformRole: req.user.platform_role } });
    // «열어봄»(docs/TASK_REVIEW_SEEN_DESIGN.md)은 우리 쪽만 — 이 라우트는 고객 직렬화를 안 태우므로 여기서 지운다.
    if (tagScope.isClient) {
      for (const tj of tasksJson) {
        delete tj.revision_seen_at;
        delete tj.reminder_minutes; delete tj.reminder_sent_at; delete tj.reminder_set_by;
        for (const r of tj.reviewers || []) { delete r.seen_at; delete r.seen_tracked; }
      }
    }
    // 직접 정렬(사람별·보기별 업무 순서) — my_order {tag?,project?,due?}. 2차 쿼리 1회. 정본 services/taskUserOrder.js (docs/TASK_USER_ORDER_DESIGN.md)
    if (!tagScope.isClient) {
      const posMap = await require('../services/taskUserOrder').readPositions(uid, businessId, tasksJson.map((t) => t.id));
      tasksJson.forEach((t) => { t.my_order = posMap.get(t.id) || {}; });
    }
    // 긴급 요청 띠(팝아웃 맨 위, 2026-10-15) — 나에게 온 **미확인 긴급 요청**. 이번 주 집합과 무관하게 싣는다:
    //   마감이 없거나 다음 주인 요청은 위 목록에 안 들어와 «무조건 보게» 가 깨진다. 술어는 urgentTaskNotify 와 같다
    //   (= 확인필요 ① 버킷 + priority_level 'urgent'). 확인(ack)하면 빠진다.
    let urgentRequests = [];
    if (!tagScope.isClient) {
      const { UNACKED_STATUSES } = require('../services/urgentTaskNotify');
      const rows = await Task.findAll({
        where: {
          business_id: businessId, assignee_id: uid, priority_level: 'urgent',
          request_by_user_id: { [Op.ne]: uid, [Op.not]: null },
          request_ack_at: null, status: { [Op.in]: UNACKED_STATUSES },
        },
        attributes: ['id', 'title', 'due_date', 'status', 'created_at'],
        include: [{ model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false }],
        order: [['created_at', 'DESC']],
        limit: 20,
      });
      urgentRequests = rows.map((r) => r.toJSON());
      await applyMemberDisplayName(urgentRequests, businessId, ['requester']);
    }
    return successResponse(res, {
      week: monday,
      // ★ 2026-08-24 (Irene: "모든 시간은 워크스페이스 시간이야. 절대 미스 없게") —
      //   "오늘" 과 타임존을 **서버가 정본으로 내려준다.** 팝아웃이 브라우저 tz 를 추측해 쓰던 것을
      //   없애기 위한 축이다(다른 tz 기기에서 팝아웃의 '오늘' 이 하루 어긋났다).
      timezone: tz,
      today: require('../utils/datetime').todayInTz(tz),
      capacity,
      summary: {
        total_tasks: mine.length,
        total_estimated: Math.round(totalEstimated * 10) / 10,
        total_actual: Math.round(totalActual * 10) / 10,
        total_remaining: Math.round(totalRemaining * 10) / 10,
      },
      tasks: tasksJson,
      urgent_requests: urgentRequests,
    });
  } catch (err) { next(err); }
});

// ============================================
// PATCH /api/tasks/:id/time — 예측/실제시간/진행율 업데이트 (AutoSave)
// ============================================
router.patch('/:id/time', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);

    // 권한: 담당자 또는 업무 생성자 또는 워크스페이스 owner
    // ★ 고객 담당자도 자기 업무의 진행률을 바꾼다(2026-10-29 Irene «고객이 업무완료해야 하는데 로그인이 만료라는 이상한 안내»).
    //   고객은 business_members 행이 없어 여기서 403 이었고, 화면은 403 을 «로그인 만료» 로 읽어 완료 전에 멈췄다.
    //   고객은 **담당자일 때만**, 진행률·시간만 — 주간 계획(planned_week_start)은 우리 쪽 계획이라 고객이 못 바꾼다.
    const bm = await BusinessMember.findOne({ where: { user_id: req.user.id, business_id: task.business_id } });
    const tScope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
    const isClientAssignee = !bm && tScope.isClient && task.assignee_id === req.user.id;
    if (!bm && !isClientAssignee) return errorResponse(res, 'forbidden', 403);
    if (!(await canAccessTask(req.user.id, task, tScope))) return errorResponse(res, 'task_not_found', 404);   // 볼 수 없으면 못 고친다
    const notOwner = !bm || bm.role !== 'owner';   // 옛 판정 그대로(owner 만) — 고객은 bm 이 없다
    if (notOwner && task.assignee_id !== req.user.id && task.created_by !== req.user.id) {
      return errorResponse(res, 'forbidden', 403);
    }
    if (isClientAssignee && req.body.planned_week_start !== undefined) return errorResponse(res, 'forbidden', 403);

    // 시간/진행율은 담당자만 수정 가능 (planned_week_start 는 누구나)
    const isAssignee = task.assignee_id === req.user.id;
    const wantsHourFields = req.body.estimated_hours !== undefined
      || req.body.actual_hours !== undefined
      || req.body.progress_percent !== undefined;
    if (wantsHourFields && !isAssignee && notOwner) {
      return errorResponse(res, 'only_assignee_can_edit_hours', 403);
    }

    const updates = {};
    if (req.body.estimated_hours !== undefined) updates.estimated_hours = Number(req.body.estimated_hours) || 0;
    if (req.body.actual_hours !== undefined) {
      updates.actual_hours = Number(req.body.actual_hours) || 0;
      // 사용자 직접 입력 → 자동 누적 정지 (회색 → 검정 톤 전환)
      updates.actual_source = 'user';
    }
    if (req.body.progress_percent !== undefined) updates.progress_percent = Math.max(0, Math.min(100, Number(req.body.progress_percent) || 0));
    if (req.body.planned_week_start !== undefined) updates.planned_week_start = req.body.planned_week_start || null;
    // ★ priority_order 는 여기서 받지 않는다 (#250 ②청크). 유일한 쓰기 경로는
    //   POST /api/tasks/priority/{toggle,reindex} 다 — 재인덱스가 정본 집합 전체를 원자적으로
    //   다시 매기는 연산이라, 행 하나만 고치는 문을 남겨두면 프론트 재인덱스가 부활해 단일화가 무의미해진다.
    //   조용히 무시하지 않고 400 으로 알린다(옛 클라이언트의 침묵 실패 방지).
    if (req.body.priority_order !== undefined) {
      return errorResponse(res, 'priority_order 는 /api/tasks/priority/toggle 로만 변경할 수 있습니다', 400);
    }

    // 진행율 100% ↔ status 자동 전환 (사이클 N+6)
    // reviewer 분기:
    //   - reviewer 0명 (1인 task) → 100% = 자동 completed
    //   - reviewer ≥ 1명 (컨펌 필요) → 100% 입력해도 자동 completed 차단. status in_progress 유지.
    //     사용자가 명시적으로 "확인 요청 보내기" 버튼 클릭 → submit-review → reviewing 으로 전환
    //   - 100% 미만으로 줄이면 completed 해제 (양쪽 공통)
    if (updates.progress_percent === 100 && task.status !== 'completed') {
      const { TaskReviewer } = require('../models');
      const revCount = await TaskReviewer.count({ where: { task_id: task.id } });
      if (revCount === 0) {
        updates.status = 'completed';
        updates.completed_at = new Date();
      }
      // reviewer 있으면 status 변경 X (in_progress 유지) — 사용자가 명시 컨펌 요청 보내야 함
    } else if (updates.progress_percent !== undefined && updates.progress_percent < 100 && task.status === 'completed') {
      updates.status = 'in_progress';
      updates.completed_at = null;
    }

    // 사용자 명시 입력 값 — update 전에 캡쳐 (이전값과 다를 때만 이력 기록)
    const prevEst = Number(task.estimated_hours) || 0;
    const timeBefore = task.get({ plain: true, clone: true });
    await task.update(updates);
    const timeDiff = auditDiff(timeBefore, task.get({ plain: true }), Object.keys(updates).filter((k) => k !== 'actual_source'));
    if (timeDiff) logAudit(req, { action: 'task.time_update', targetType: 'task', targetId: task.id, businessId: task.business_id, ...timeDiff });
    if (req.body.estimated_hours !== undefined && updates.estimated_hours !== prevEst) {
      try {
        const { recordUserEstimate } = require('./task_estimations');
        await recordUserEstimate(task.id, updates.estimated_hours, req.user.id);
      } catch { /* ignore */ }
    }
    // 실시간 — 시간/진행률/자동 status 전환이 다른 화면(리스트·드로어·다른 사용자)에 즉시 반영 (운영 #19 #11)
    const io = req.app.get('io');
    if (io) {
      // #277 — raw toJSON() 은 사람 정보가 없다. 프론트가 spread 병합이라 표시명이 실린 행에
      //   이 payload 가 도착해도 덮어쓰진 않지만, 규약을 한 벌로 모아 두지 않으면 다음 emit
      //   지점에서 또 갈라진다. 전 emit 지점을 serializeTaskForBroadcast 경유로 통일.
      const { serializeTaskForBroadcast } = require('../services/taskBroadcast');
      const base = await serializeTaskForBroadcast(task.id, task.business_id);
      const payload = { ...(base || task.toJSON()), actor_user_id: req.user.id };
      require('../services/taskRoom').emitTask(io, 'task:updated', payload, { businessId: task.business_id, projectId: task.project_id }).catch((e) => console.warn('[emitTask]', e.message));   // 공개 범위 반영
      broadcastInboxRefresh(io, task.business_id, task.project_id, 'task_time_updated', task.id);
    }
    return successResponse(res, task.toJSON());
  } catch (err) { next(err); }
});

// ============================================
// POST /api/tasks — 업무 생성 (Q Talk 메시지→할일 포함)
// ============================================
router.post('/', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 taskActions.createTask(services/actions/task_actions.js) 가 쓴다(task.create)
  try {
    const { business_id, project_id, title, description, assignee_id, due_date,
      estimated_hours, category, source_message_id, conversation_id, planned_week_start, start_date,
      cue_kind, cue_context_ref, recurrence_rule, workstream_id, client_id, security_level, vlevel, target_member_ids, priority_level,
      as_request } = req.body;

    // 마감 알림 — 허용 밖 값·마감일 없이 켜기는 400(수정 PUT 과 같은 판정 · services/taskReminder)
    if (req.body.reminder_minutes !== undefined && req.body.reminder_minutes !== null) {
      const rm = require('../services/taskReminder').normalizeReminderInput(req.body.reminder_minutes);
      if (!rm.ok) return errorResponse(res, 'invalid_reminder_minutes', 400);
      if (rm.value !== null && !due_date) return errorResponse(res, 'reminder_requires_due_date', 400);
    }
    // 생성은 행동 계층 단일 착지점을 지난다 (services/actions/task_actions.js).
    //   권한·요청자 자동 컨펌자·Cue 실행·socket·알림·감사가 전부 그 안에서 일어난다 — Cue 도 같은 문.
    const result = await taskActions.createTask(actorFrom(req), {
      businessId: business_id, projectId: project_id, title, description,
      assigneeId: assignee_id, dueDate: due_date, startDate: start_date,
      estimatedHours: estimated_hours, category, sourceMessageId: source_message_id,
      conversationId: conversation_id, plannedWeekStart: planned_week_start,
      cueKind: cue_kind, cueContextRef: cue_context_ref,
      recurrenceRule: recurrence_rule, workstreamId: workstream_id,
      // 고객 축 — 행동 계층이 같은 워크스페이스 고객인지 확인한 뒤에만 붙인다(task_actions 의 격리 검사)
      clientId: client_id,
      securityLevel: security_level, vlevel, targetMemberIds: target_member_ids,
      // 중요도 — 추가 폼의 «긴급 요청»(2026-10-15). 값 검사는 행동 계층(PRIORITY_LEVELS)이 한다.
      priorityLevel: priority_level,
      // «요청하기» 뜻 — 폼 «요청하기» 모드만 true 를 싣는다(2026-11-18 Fable §4-6). 없으면 배정 업무(옛 번들 포함, §4-11).
      asRequest: as_request === true,
      reminderMinutes: req.body.reminder_minutes,   // 마감 알림 — 고객이면 행동 계층이 버린다
      outputKindIds: req.body.output_kind_ids,   // 산출물(docs/TASK_DELIVERABLES_DESIGN.md) — 생성 트랜잭션 안에서 연결
    }, { autoAiEstimate: true });
    if (!result.ok) return errorResponse(res, result.code, result.http || 400);

    // 응답 — 이 경로는 includes(project·assignee·requester) + 표시명이 붙은 형태를 돌려준다
    const full = await Task.findByPk(result.data.task.id, {
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
        { model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false },
      ],
    });
    const fullJson = full.toJSON();
    await applyMemberDisplayName([fullJson], business_id, ['assignee', 'requester']);
    return successResponse(res, fullJson);
  } catch (err) { next(err); }
});


// ============================================
// POST /api/tasks/ai-create — 자연어 한 줄 → AI 가 다중 업무 분해 (미리보기, DB 저장 X)
// body: { business_id, project_id?, prompt, target_date?, language? }
// response: { candidates: [...], reasoning, today, fallback }
// ============================================
// 비용폭탄 H-b — AI 업무분해는 외부 LLM 비용(max 2000 tok). per-user 6/분 + 60/일 (재생성 포함 UX 여유).
const aiCreateLimiter = require('../middleware/costGuard').perUserDaily('ai-create', { perMin: 6, perDay: 60, message: 'Cue 업무 추가를 너무 자주 호출했습니다. 잠시 후 다시 시도하세요.' });
// #354 루틴 설계 — 출력이 6배라 별도 버킷. 블록 수정→재생성이 매번 1콜이므로 하루 12회는 줘야
//   "수정 세 번 하면 오늘 못 씀" 이 안 된다. 일반 분해(60/일)와 예산을 나눠 서로를 안 태운다.
const aiRoutineLimiter = require('../middleware/costGuard').perUserDaily('ai-routine', { perMin: 2, perDay: 12, message: '루틴 설계를 너무 자주 호출했습니다. 잠시 후 다시 시도하세요.' });
// 두 리미터 중 **이번 요청의 모드에 맞는 것만** 태운다. 둘 다 걸면 루틴 1회가
//   일반 분해 예산까지 같이 깎아, 리미터를 나눈 의도가 사라진다.
const aiCreateModeLimiter = (req, res, next) => {
  const chain = String(req.body?.mode || '') === 'routine' ? aiRoutineLimiter : aiCreateLimiter;
  let i = 0;
  const step = (err) => (err ? next(err) : (i < chain.length ? chain[i++](req, res, step) : next()));
  step();
};
router.post('/ai-create', authenticateToken, aiCreateModeLimiter, async (req, res, next) => { // audit-exempt: 미리보기 — 후보만 돌려주고 저장하지 않는다(사용량은 cue_usage)
  try {
    const { business_id, project_id, prompt, target_date, language, mode, instruction, instructions, base_candidates, base_areas } = req.body;
    if (!business_id) return errorResponse(res, 'business_id required', 400);
    if (!prompt || !String(prompt).trim()) return errorResponse(res, 'prompt required', 400);
    if (String(prompt).length > 4000) return errorResponse(res, 'prompt_too_long', 400);
    // 2026-10-22 (Fable) — 저장 상한(MAX_CONFIRM_CANDIDATES)보다 많이 나열했으면 LLM 을 부르기 전에 말한다.
    //   미리보기까지 만들고 확정에서 막히면 기다린 시간·비용을 다 버린다.
    {
      const { countEnumeratedItems, MAX_CONFIRM_CANDIDATES } = require('../services/aiTaskPlanner');
      const listed = ['routine', 'paste'].includes(String(mode || '')) ? 0 : countEnumeratedItems(prompt);
      if (listed > MAX_CONFIRM_CANDIDATES) {
        return res.status(400).json({ success: false, message: 'too_many_items', max: MAX_CONFIRM_CANDIDATES, got: listed });
      }
    }

    // #354 — 모드 화이트리스트. 모르는 값은 조용히 낙하시키지 않고 **거절**한다.
    const AI_MODES = ['quick', 'routine', 'paste'];
    const effectiveMode = mode == null || mode === '' ? null : (AI_MODES.includes(String(mode)) ? String(mode) : undefined);
    if (effectiveMode === undefined) return errorResponse(res, 'unknown_mode', 400);
    // 루틴 설계는 영역(워크스트림)을 만들어 배치하는 일이라 프로젝트 없이는 성립하지 않는다.
    if (effectiveMode === 'routine' && !project_id) return errorResponse(res, 'project_id required for routine mode', 400);

    const bm = await BusinessMember.findOne({ where: { user_id: req.user.id, business_id, removed_at: null } });
    if (!bm && req.user.platform_role !== 'platform_admin') {
      return errorResponse(res, 'forbidden — members only', 403);
    }

    // 비용폭탄 H-b — Cue 월간 액션 플랜 게이트 (aiTaskPlanner 는 recordUsage 만 하고 차단 안 하던 구멍).
    {
      const planEngine = require('../services/plan');
      // 프로젝트 전체 일정은 8회 — AI 를 부르기 **전에** 그 무게로 본다(판정은 처리·기록과 같은 함수).
      const { usesProjectPlan } = require('../services/aiTaskPlanner');
      const heavy = usesProjectPlan({
        inProject: !!project_id, mode: effectiveMode, prompt,
        instruction: instruction || null, instructions, baseCandidates: base_candidates,
      });
      const planCan = await planEngine.can(business_id, 'use_cue', { actions: 1, ...(heavy ? { actionType: 'project_plan' } : {}) });
      if (!planCan.ok) return res.status(422).json(planEngine.buildQuotaError(planCan, business_id));
    }

    // 담당자 후보 풀 — Cue(AI) 포함. "Cue 에게 시켜줘" 는 정상 기능이다.
    //   (앞서 좀비 업무를 막으려고 풀에서 뺐었는데, 정석은 confirm 에 실행 트리거를 붙이는 것 —
    //    아래 executeForTask. 기능을 빼는 게 아니라 빠진 트리거를 채운다.)
    // 운영 #263 — "ai로 업무추가하면 담당자로 내가 안나오고 이상한 1, 2 라고 표시되는데."
    //   원인은 **후보 풀과 표시 목록의 기준이 달랐던 것**이다. 여기서는 해제된 멤버(removed_at)와
    //   아직 수락 안 한 초대행(user_id NULL)까지 후보로 넘겼는데, 화면의 멤버 목록은 그것들을 뺀다.
    //   그래서 매칭된 user_id 를 화면이 못 찾아 이름 자리에 `#2` 같은 날 id 가 떴다.
    //   (이름이 빈 행은 LLM 프롬프트에도 `  - ` 로 들어가 매칭을 오염시킨다.)
    //   → 양쪽 기준을 같게 만든다: 현직 멤버 + user_id 있는 행 + 이름 있는 행만.
    const memberRows = await BusinessMember.findAll({
      where: { business_id, removed_at: null, user_id: { [Op.ne]: null } },
      attributes: ['user_id', 'role', 'job_title', 'expertise', 'name'],
      include: [{ model: User, as: 'user', attributes: ['id', 'name'] }],
    });
    const members = memberRows
      .map(m => ({
        user_id: m.user_id,
        name: m.name || m.user?.name || '',
        account_name: m.user?.name || '',   // #90 — 이름 지정 매칭(워크스페이스명/계정명 둘 다)
        job_title: m.job_title || '',
        expertise: m.expertise || '',
        role: m.role || '',
      }))
      .filter(m => m.name.trim());   // 이름 없는 후보는 고를 수도, 보여줄 수도 없다

    // 붙여 넣은 부탁(부탁 하나 = 할 일 하나) — 분해와 규칙이 반대라 따로 간다(services/taskPaste · docs/FIRST_DAY_DESIGN.md §5)
    if (effectiveMode === 'paste') {
      if (bm && ['client', 'ai'].includes(bm.role)) return errorResponse(res, 'forbidden — members only', 403);
      return successResponse(res, await require('../services/taskPaste').planFromPaste({
        text: prompt, businessId: Number(business_id), userId: req.user.id, members,
        todayLocal: todayInTz(await getWorkspaceTz(business_id)), language: language || (req.user.language === 'en' ? 'en' : 'ko'),
      }));
    }

    // ★ business_id 를 WHERE 에 반드시 건다. findByPk 만 쓰면 **다른 워크스페이스의 프로젝트
    //   이름·설명이 그대로 LLM 프롬프트에 실린다** — 클라이언트가 보낸 id 를 믿은 셈이라
    //   남의 워크스페이스 내용을 읽어내는 경로가 된다(멀티테넌트 격리 위반).
    let projectContext = '';
    let projectRow = null;
    if (project_id) {
      projectRow = await Project.findOne({
        where: { id: project_id, business_id },
        attributes: ['id', 'name', 'description', 'strategy_context', 'strategy_goal', 'start_date', 'end_date'],
      });
      if (!projectRow || !(await canUseProject(business_id, project_id, req.user))) return errorResponse(res, 'project_not_found', 404);
      projectContext = `${projectRow.name}${projectRow.description ? ' — ' + String(projectRow.description).slice(0, 600) : ''}`;
      // 2026-11-16 — 프로젝트 «전체 업무 일정» 은 프로젝트를 알아야 제대로 짠다(전엔 이름 + 설명 200자뿐이었다).
      //   기간·목표·배경을 같이 싣는다(읽기만 — 전략 필드를 쓰지 않는다).
      if (projectRow.start_date || projectRow.end_date) {
        const ymdP = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : (d || '?'));
        projectContext += `\nProject period: ${ymdP(projectRow.start_date)} ~ ${ymdP(projectRow.end_date)}`;
      }
      if (projectRow.strategy_goal) projectContext += `\nProject goal: ${String(projectRow.strategy_goal).slice(0, 400)}`;
      if (projectRow.strategy_context) projectContext += `\nProject background: ${String(projectRow.strategy_context).slice(0, 400)}`;
    }

    // #353 ② — 업무그룹(워크스트림) 이름을 LLM 에 알려준다. 안 알려주면 이름을 지어내고,
    //   지어낸 이름은 confirm 의 보수 매칭에서 전부 미배치로 떨어져 기능이 있으나 마나가 된다.
    let workstreamNames = [];
    if (project_id) {
      const { ProjectWorkstream } = require('../models');
      // ★ 컬럼은 `title` 이다 — `name` 으로 읽으면 SQL 이 통째로 죽어(Unknown column) AI 업무추가 전체가 500 이 된다.
      const wsRows = await ProjectWorkstream.findAll({
        where: { project_id, business_id }, attributes: ['title'], order: [['order_index', 'ASC'], ['id', 'ASC']], limit: 30,
      });
      workstreamNames = wsRows.map((w) => w.title).filter(Boolean);
      // 템플릿에서 «AI 로 고쳐 넣기» — 템플릿 그룹 이름도 고를 수 있게 붙인다(확정 때 없으면 만든다 — confirm 참조).
      const tplGroups = await sourceTemplateGroups(req.body.source_template_id, business_id);
      const have = new Set(workstreamNames.map(normWsKey));
      for (const g of tplGroups) if (!have.has(normWsKey(g.title))) { workstreamNames.push(g.title); have.add(normWsKey(g.title)); }
    }

    // #354 — 루틴 설계는 "이미 돌고 있는 것" 을 알아야 한다.
    //   ① 부하 요약: 새로 제안한 루틴만 세면 실제 부담을 절반만 보여준다(기존 반복이 이미 매일 돈다).
    //   ② 중복 방지: 같은 루틴을 또 만들지 않게 LLM 에 알려준다.
    //   반복 parent 만 — 생성된 회차(recurrence_parent_id 있는 행)까지 세면 같은 루틴을 여러 번 센다.
    let existingRecurring = [];
    if (effectiveMode === 'routine' && project_id) {
      // 볼 수 있는 업무만 AI 에 넘긴다(공개 범위 — 남의 «나만 보기» 제목이 계획 프롬프트로 새지 않게)
      const visWhere = (await taskListWhere(req.user.id, Number(business_id))) || { id: -1 };
      const rows = await Task.findAll({
        where: {
          business_id, project_id,
          recurrence_rule: { [Op.ne]: null },
          recurrence_parent_id: null,
          status: { [Op.notIn]: ['completed', 'canceled'] },
          [Op.and]: [visWhere],
        },
        attributes: ['id', 'title', 'recurrence_rule', 'workstream_id'],
        order: [['id', 'ASC']], limit: 60,
      });
      existingRecurring = rows.map((t) => ({
        id: t.id, title: t.title, recurrence_rule: t.recurrence_rule, workstream_id: t.workstream_id,
      }));
    }

    const tz = await getWorkspaceTz(business_id);
    const todayLocal = todayInTz(tz);

    // 2026-11-16 — 프로젝트 «전체 업무 일정» 모드 재료(일반 모드 · 프로젝트 안에서만 — 쓸지 말지는 planner 가 한 곳에서 정한다).
    //   ① 기간: 프로젝트 시작·종료일을 오늘 기준 날 수로 — 그 창 안에 단계를 깐다. 마감을 따로 안 줬으면 종료일이 마감.
    //   ② 이미 있는 업무 제목: 같은 일을 또 만들지 않게. **볼 수 있는 것만**(taskListWhere — 남의 «나만 보기» 제목이 프롬프트로 새지 않게).
    let projectPlan = null;
    // 2026-11-18 — 사용자가 문장에 마감을 말했으면(«다음주 금요일까지») 날짜는 코드가 푼다(relativeDate.resolveDeadline).
    //   LLM 산수에 맡겼더니 11/18(수) «다음주 금요일» 이 11/24 로 나왔다. 루틴(«매주 금요일») 은 마감이 아니라 반복이라 뺀다.
    //   날짜 표현이 둘 이상이면 null — 그때는 종전대로 LLM 이 배치한다.
    const spokenDeadline = (!target_date && effectiveMode !== 'routine')
      ? require('../services/relativeDate').resolveDeadline(prompt, todayLocal) : null;
    const userDeadline = (target_date && /^\d{4}-\d{2}-\d{2}$/.test(String(target_date)) ? String(target_date) : null) || spokenDeadline;
    let effectiveTarget = target_date || spokenDeadline || null;
    if (projectRow && !effectiveMode) {
      const DATE = /^\d{4}-\d{2}-\d{2}$/;
      const ymd = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d || '').slice(0, 10));   // DATEONLY 가 Date 로 올 때도
      const off = (d) => (DATE.test(ymd(d)) ? Math.round((Date.parse(`${ymd(d)}T00:00:00Z`) - Date.parse(`${todayLocal}T00:00:00Z`)) / 86400000) : null);
      const startOffset = off(projectRow.start_date);
      let endOffset = off(projectRow.end_date);
      if (endOffset != null && endOffset < 7) endOffset = null;   // 이미 끝났거나 코앞이면 그 날짜로 몰아넣지 않는다
      if (!effectiveTarget && endOffset != null) effectiveTarget = ymd(projectRow.end_date);
      const visWhere = (await taskListWhere(req.user.id, Number(business_id))) || { id: -1 };
      const existing = await Task.findAll({
        where: {
          business_id, project_id: projectRow.id,
          recurrence_parent_id: null,
          status: { [Op.ne]: 'canceled' },
          [Op.and]: [visWhere],
        },
        attributes: ['title'], order: [['id', 'ASC']], limit: 60,
      });
      projectPlan = {
        startOffset: startOffset != null && endOffset != null && startOffset >= endOffset ? null : startOffset,
        endOffset,
        existingTitles: existing.map((t) => String(t.title || '').slice(0, 120)).filter(Boolean),
      };
    }

    const { planTasksFromPrompt } = require('../services/aiTaskPlanner');
    const result = await planTasksFromPrompt({
      prompt,
      businessId: business_id,
      projectContext,
      members,
      workstreams: workstreamNames,
      targetDate: effectiveTarget,
      userDeadline,
      todayLocal,
      language: language || (req.user.language === 'en' ? 'en' : 'ko'),
      // ★ 화이트리스트를 **명시**한다. 예전엔 `mode === 'quick' ? 'quick' : null` 이라
      //   모르는 모드가 전부 조용히 일반 분해로 떨어졌다 — 사용자는 "루틴 설계를 눌렀는데
      //   왜 일반 업무가 나오지" 로 겪는다(CLAUDE.md 「상태값 규약」: 알 수 없는 값은 보이게).
      //   모드를 늘릴 때는 반드시 이 배열에 넣고, 응답 mode 에코로 프론트가 대조한다.
      mode: effectiveMode,
      instruction: instruction || null,  // 운영 — 재생성 지시 (단건 — 옛 호출 호환)
      // 운영 #312 — 누적 지시 + 직전 후보. 안 넘기면 재생성이 매번 처음으로 되돌아간다.
      instructions: Array.isArray(instructions) ? instructions : null,
      baseCandidates: Array.isArray(base_candidates) ? base_candidates.slice(0, 30) : null,
      // #354 — 루틴 모드 전용 입력. 다른 모드에서는 undefined 라 프롬프트가 그대로다.
      //   전략은 **읽기만** 한다 — 루틴 설계가 전략 필드를 쓰지 않는 것은 Fable 판정(#358 게이트가 먼저).
      strategy: effectiveMode === 'routine' && projectRow
        ? { context: projectRow.strategy_context || null, goal: projectRow.strategy_goal || null }
        : null,
      existingRecurring: effectiveMode === 'routine' ? existingRecurring : null,
      baseAreas: Array.isArray(base_areas) ? base_areas.slice(0, 12) : null,
      projectPlan,
    });

    // ★ 응답이 상한에서 잘려 아무것도 못 건진 경우 — 200 + 빈 목록으로 내보내지 않는다.
    //   그러면 화면이 "더 구체적으로 입력해 주세요" 를 띄우는데, 그건 정반대 처방이다.
    if (result.error === 'output_truncated') {
      return errorResponse(res, 'output_truncated', 422);
    }
    // 프로젝트가 없으면 업무그룹이 존재할 수 없다 — LLM 이 지어낸 그룹 이름을 화면에 칩으로 약속하지 않는다.
    if (!project_id) (result.candidates || []).forEach((c) => { c.workstream_hint = null; });

    return successResponse(res, {
      // ★ mode 에코 — 프론트가 "내가 보낸 모드로 실제 처리됐는지" 를 대조한다.
      //   없으면 서버가 조용히 다른 모드로 처리해도 화면은 알 길이 없다.
      mode: effectiveMode,
      candidates: result.candidates,
      areas: result.areas || [],                       // #354 — 루틴 모드에서만 채워진다
      routine_shortfall: result.routine_shortfall || null,
      // 2026-10-12 — 나열한 N개 중 M개만 나왔을 때(재요구 뒤에도). 화면이 «N개 중 M개» 를 말한다.
      enumerated_shortfall: result.enumerated_shortfall || null,
      // 2026-11-16 — 프로젝트 «전체 업무 일정» 모드로 처리됐는가 · 최소 개수를 못 채웠는가(재요구 뒤에도)
      project_plan: !!result.project_plan,
      plan_shortfall: result.plan_shortfall || null,
      partial: !!result.partial,                       // 2026-10-27 — 출력 상한에서 잘려 앞쪽만 건졌다
      existing_recurring: existingRecurring,           // 부하 요약의 "이미 돌고 있는 것"
      reasoning: result.reasoning,
      fallback: result.fallback,
      today: todayLocal,
    });
  } catch (err) { next(err); }
});

// ============================================
// POST /api/tasks/ai-create/confirm — candidates → Task 일괄 생성
// body: { business_id, project_id?, candidates: [...] }
// response: { created: [Task...], count }
// ============================================
// Cue 대화 업무 묶음 확정 — 2026-10-12 Fable 설계 (다).
//   행의 cue_args = /help 가 proposeOne 으로 검증·미리보기한 create_task 인자. 사람이 카드에서 고친 칸만 덮고
//   cue_tools.executeTool(create_task) 로 **한 건씩** 실행한다 — 담당자 배정 가능·태그·컨펌자(D1)·출처 연결·감사가
//   Cue 카드 한 장과 똑같다. 클라이언트가 보낸 인자는 실행 문이 레지스트리 zod(.strict)로 다시 검증한다.
//   부분 실패: 만든 것은 되돌리지 않고 created[]·failed[] 로 행별로 돌려준다. 계량은 묶음을 낸 /help 턴 1회(행 0).
async function confirmCueBatch(req, res, { business_id, candidates, base_date, goal, lang, turn_id, card_idx }) {
  if (process.env.CUE_TOOLS_ENABLED === '0') return errorResponse(res, 'tools_disabled', 403);
  const bm = await BusinessMember.findOne({ where: { user_id: req.user.id, business_id, removed_at: null } });
  if (!bm || ['client', 'ai'].includes(bm.role)) return errorResponse(res, 'forbidden — members only', 403);
  // 한도 게이트 없음 — 묶음을 낸 /help 턴이 1회 셌다(실행 0 · 2026-10-12 턴 과금)
  const cueTools = require('../services/cue_tools');
  const base = /^\d{4}-\d{2}-\d{2}$/.test(String(base_date || '')) ? base_date : todayInTz(await getWorkspaceTz(business_id));
  const actor = { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req };
  const TL = require('../services/cueTaskList');
  const run = async (list) => {
    const created = []; const failed = [];
    for (const [i, c] of list.entries()) {
      const index = Number.isInteger(c?.idx) ? c.idx : i;
      const src = c && c.cue_args && typeof c.cue_args === 'object' && !Array.isArray(c.cue_args) ? c.cue_args : {};
      const args = { ...src };
      delete args.confirmation_token; delete args.idempotency_key;
      const title = String(c?.title || '').trim();
      if (title) args.title = title.slice(0, 300);
      if (Number(c?.assignee_user_id)) args.assignee_user_id = Number(c.assignee_user_id); else delete args.assignee_user_id;
      if (Number.isInteger(c?.due_offset_days)) args.due_date = addDaysStr(base, c.due_offset_days); else delete args.due_date;
      if (src.start_date && Number.isInteger(c?.start_offset_days)) args.start_date = addDaysStr(base, c.start_offset_days);
      else delete args.start_date;
      // 예상 시간은 담당자 본인만 정한다(§5.7) — 남에게 넘긴 행은 값을 빼고 만든다(행 전체를 실패시키지 않는다)
      const est = Number(c?.estimated_hours);
      if (Number.isFinite(est) && est > 0 && (!args.assignee_user_id || args.assignee_user_id === req.user.id)) args.estimated_hours = est;
      else delete args.estimated_hours;
      if (['low', 'normal', 'high', 'urgent'].includes(c?.priority)) args.priority = c.priority; else delete args.priority;
      if (c?.completed === true) args.completed = true; else delete args.completed;
      // 목표(그룹 밖이면 첫 줄)·완료 기준(끝 머리말)을 업무 설명에 — 담당자에게 보이는 글(P1-A · DB 칸 추가 없음)
      const text = TL.composeDescription(args.description, { goal: String(goal || '').slice(0, 200), criteria: String(c?.done_criteria || '').slice(0, 1000), lang: lang === 'en' ? 'en' : 'ko', grouped: !!args.workstream_id });
      if (text) args.description = text; else delete args.description;
      const r = await cueTools.executeTool(actor, business_id, 'create_task', args, { batch: true });
      if (!r.ok) { failed.push({ index, reason: r.code }); continue; }
      created.push({
        idx: index, id: r.data.entity_id, title: args.title, replayed: r.data.replayed || false,
        ...(r.data.reviewers_failed ? { reviewers_failed: r.data.reviewers_failed } : {}),
        ...(r.data.completed_skipped ? { completed_skipped: r.data.completed_skipped } : {}),
      });
    }
    return { created, failed };
  };
  // 대화에 저장된 카드면 그 턴을 잠그고 만든 번호를 서버가 전부 적는다(P1-A — 화면이 보낸 번호를 믿지 않는다)
  if (Number(turn_id) > 0 && Number.isInteger(card_idx) && card_idx >= 0 && !require('../services/cueHistory').isImpersonating(req)) {
    const out = await TL.confirmCard(req, { turnId: Number(turn_id), cardIdx: card_idx, businessId: business_id, candidates, run });
    return out.data ? successResponse(res, out.data) : errorResponse(res, out.message, out.http);
  }
  const { created, failed } = await run(candidates);
  // replayed(같은 행을 두 번 — 이미 만든 것을 돌려줌)는 새로 만든 수에 세지 않는다(Fable 2026-10-12 비차단 1)
  return successResponse(res, { created, failed, count: created.filter((c) => !c.replayed).length });
}

router.post('/ai-create/confirm', authenticateToken, async (req, res, next) => {
  try {
    const { business_id, project_id, candidates, base_date, context, mode: confirmMode, areas } = req.body;
    // 탭 문맥 기본값 — "오늘 나의 업무" / "이번 주 나의 업무" 에서 만들면 그 목록 안에 남아야 한다.
    //   화면이 결정해 보내고(어느 탭에서 만들었는지는 화면만 안다), 서버는 **후보가 스스로 날짜를
    //   들고 오지 않았을 때만** 채운다 — LLM 이 정한 날짜를 덮어쓰지 않는다.
    const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
    const defaultDueDate = DATE_RE.test(String(req.body.default_due_date || '')) ? String(req.body.default_due_date) : null;
    const defaultWeekStart = DATE_RE.test(String(req.body.default_planned_week_start || '')) ? String(req.body.default_planned_week_start) : null;
    if (!business_id) return errorResponse(res, 'business_id required', 400);
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return errorResponse(res, 'candidates array required', 400);
    }
    // #354 — 후보 수 상한. 여태 상한이 **없어서** 조작된 요청 하나로 수백 건이 생성될 수 있었다.
    //   루틴이든 아니든 같은 캡을 건다.
    const { MAX_CONFIRM_CANDIDATES } = require('../services/aiTaskPlanner');   // Cue 업무 묶음과 같은 값 하나
    if (candidates.length > MAX_CONFIRM_CANDIDATES) {
      return errorResponse(res, `too_many_candidates (max ${MAX_CONFIRM_CANDIDATES})`, 400);
    }
    // 2026-10-12 — Cue 대화의 업무 묶음(task_batch). 행마다 Cue 카드와 같은 실행 문(create_task)을 지난다.
    if (String(confirmMode || '') === 'cue_batch') return confirmCueBatch(req, res, { business_id, candidates, base_date, goal: req.body.goal, lang: req.body.lang, turn_id: req.body.turn_id, card_idx: req.body.card_idx });
    const isRoutineConfirm = String(confirmMode || '') === 'routine';
    if (isRoutineConfirm && !project_id) return errorResponse(res, 'project_id required for routine mode', 400);

    const bm = await BusinessMember.findOne({ where: { user_id: req.user.id, business_id, removed_at: null } });
    if (!bm && req.user.platform_role !== 'platform_admin') {
      return errorResponse(res, 'forbidden — members only', 403);
    }

    // 붙여 넣기 확정 — 고객은 후보마다 고른다. 남의 고객이 하나라도 섞이면 만들기 전에 끊는다.
    const isPasteConfirm = String(confirmMode || '') === 'paste';
    if (isPasteConfirm && !(await require('../services/taskPaste').clientsBelong(candidates, business_id))) return errorResponse(res, 'client_not_found', 404);

    // 컨텍스트 연결 — 채팅/메일 작업대에서 등록하면 그 대화·스레드에 붙는다 (안 붙으면 그 자리 리스트에 안 보인다).
    //   클라이언트가 보낸 id 를 믿지 않는다 — 이 워크스페이스 소유인지 재검증하고, 메일이면 고객도 상속.
    let ctxFields = {};
    if (context && typeof context === 'object') {
      const convId = Number(context.conversation_id) || null;
      const thrId = Number(context.email_thread_id) || null;
      if (convId) {
        const { Conversation } = require('../models');
        const conv = await Conversation.findOne({ where: { id: convId, business_id }, attributes: ['id', 'project_id'] });
        if (!conv) return errorResponse(res, 'conversation_not_found', 404);
        // 행동 계층 params 는 camelCase 다 — snake_case 로 넘기면 조용히 버려진다(업무가 대화·메일에서 끊긴다)
        ctxFields = { conversationId: conv.id };
      } else if (thrId) {
        const { EmailThread } = require('../models');
        const th = await EmailThread.findOne({ where: { id: thrId, business_id }, attributes: ['id', 'project_id', 'client_id'] });
        if (!th) return errorResponse(res, 'thread_not_found', 404);
        ctxFields = { emailThreadId: th.id, ...(th.client_id ? { clientId: th.client_id } : {}) };
      } else if (Number(context.client_id)) {
        // #382 — Q sale 상담 기록에서 추출한 업무는 그 고객의 업무다(tasks.client_id). 대화·메일과 같은 방식으로
        //   이 워크스페이스 고객인지 DB 에 되묻는다 — 보낸 id 를 그대로 쓰면 남의 고객에 업무가 붙는다.
        const { Client } = require('../models');
        const cl = await Client.findOne({ where: { id: Number(context.client_id), business_id }, attributes: ['id'] });
        if (!cl) return errorResponse(res, 'client_not_found', 404);
        ctxFields = { clientId: cl.id };
      }
    }

    const tz = await getWorkspaceTz(business_id);
    const todayLocal = base_date && /^\d{4}-\d{2}-\d{2}$/.test(base_date)
      ? base_date
      : todayInTz(tz);
    const created = [];
    const actor = actorFrom(req);

    // #353 ② — 후보의 workstream_hint(이름) → 실제 workstream_id. **이 프로젝트 것만** 대조한다.
    //   매칭은 보수적으로: 공백·대소문자만 무시한 정확 일치. 부분 일치를 허용하면 "리서치" 가
    //   "리서치 운영" 에 붙는 식으로 조용히 오배치된다 — 못 찾으면 미배치가 옳다(담당자 매칭과 같은 규칙).
    // 이름 키는 한 벌 — AI 앱 create_workstream 의 같은 이름 재사용과 같은 함수(어긋나면 같은 그룹이 두 벌 생긴다).
    const { normalizeWorkstreamTitle } = require('../services/actions/workstream_actions');
    const wsByName = new Map();
    if (project_id && !(await canUseProject(business_id, project_id, req.user))) return errorResponse(res, 'project_not_found', 404);   // 영역·업무를 만들기 전에
    if (project_id) {
      const { ProjectWorkstream } = require('../models');
      const wsRows = await ProjectWorkstream.findAll({ where: { project_id, business_id }, attributes: ['id', 'title'] });
      for (const w of wsRows) {
        if (w.title) wsByName.set(normalizeWorkstreamTitle(w.title), w.id);
      }
    }
    const matchWorkstream = (hint) => {
      if (!hint || !wsByName.size) return null;
      return wsByName.get(normalizeWorkstreamTitle(hint)) || null;
    };
    // 사용자가 미리보기에서 **직접 고른** 그룹 id. 이름 힌트보다 우선한다 — 사람 > AI.
    //   ★ 2026-09-10 (Irene: "AI로 업무추가 하면서 그룹도 정의되어야지. 빠졌어.")
    //     수동 추가 3경로(드로어 폼·그룹 인라인·행 아래 quick-add)는 전부 **id 를 보내는데**
    //     AI 경로만 이름 문자열(workstream_hint)에 기대고 있었다. 프로젝트에 그룹이 하나도 없으면
    //     LLM 에게 줄 이름 목록이 비어 힌트가 항상 null 이라 **100% 미배치**였다.
    //   반드시 이 프로젝트의 것이어야 한다 — 남의 프로젝트 id 를 꽂는 것을 여기서 끊는다.
    // 템플릿에서 «AI 로 고쳐 넣기» — 후보가 가리키는 템플릿 그룹이 이 프로젝트에 없으면 템플릿 순서대로 만든다
    //   (/apply 와 같은 함수 services/templateWorkstreams). 템플릿에 없는 이름(LLM 이 지어낸 것)은 만들지 않는다.
    let templateGroupsCreated = 0;
    if (project_id && !isRoutineConfirm) {
      const tplGroups = await sourceTemplateGroups(req.body.source_template_id, business_id);
      if (tplGroups.length) {
        const tplKeys = new Set(tplGroups.map((g) => normalizeWorkstreamTitle(g.title)));
        const wantedKeys = new Set((Array.isArray(candidates) ? candidates : [])
          .filter((c) => c && c.selected !== false && !c.workstream_id && c.workstream_hint)
          .map((c) => normalizeWorkstreamTitle(c.workstream_hint))
          .filter((k) => tplKeys.has(k) && !wsByName.has(k)));
        if (wantedKeys.size) {
          const { ensureTemplateGroups } = require('../services/templateWorkstreams');
          const r = await ensureTemplateGroups(actorFrom(req), { projectId: Number(project_id), businessId: Number(business_id), groups: tplGroups, wantedKeys });
          for (const [k, id] of r.idByKey) wsByName.set(k, id);
          templateGroupsCreated = r.created;
        }
      }
    }
    const wsIdSet = new Set(wsByName.values());
    const pickedWorkstream = (raw) => {
      const id = Number(raw);
      return Number.isInteger(id) && wsIdSet.has(id) ? id : null;
    };

    // ── #354 루틴 확정 ① 영역(워크스트림) 먼저 착지 ──────────────────────────
    //   순서가 고정이다: 영역 → 업무 → 링크. 업무가 workstream_id 를 들고 태어나야
    //   회차 상속(recurringTaskGenerator)이 그 영역을 물려준다 — 나중에 붙이면 이미 난 회차가 빈다.
    //
    //   ★ 여기서 워크스트림을 직접 만들면 POST /projects/:id/workstreams 라우트의
    //     loadProjectOrForbidden 게이트를 **우회**한다. BusinessMember 검사만으로는
    //     남의 워크스페이스 project_id 에 영역을 꽂을 수 있으므로 소속을 직접 확인한다.
    const areaIdxToWsId = new Map();
    let workstreamsCreated = 0; let workstreamsMatched = 0;
    let routineProject = null;
    if (isRoutineConfirm) {
      routineProject = await Project.findOne({ where: { id: project_id, business_id }, attributes: ['id', 'name', 'business_id'] });
      if (!routineProject) return errorResponse(res, 'project_not_found', 404);

      const { ProjectWorkstream } = require('../models');
      const adopted = (Array.isArray(areas) ? areas : []).filter((a) => a && a.adopted !== false && String(a.title || '').trim());
      if (adopted.length > 12) return errorResponse(res, 'too_many_areas (max 12)', 400);

      let orderBase = await ProjectWorkstream.count({ where: { project_id, business_id } });
      for (const a of adopted) {
        const title = String(a.title).trim().slice(0, 200);
        const key = normalizeWorkstreamTitle(title);
        const areaIdx = Number.isInteger(a.idx) ? a.idx : null;
        // 이미 있는 영역이면 **재사용**한다. 여기가 정규화를 planner 와 같게 유지해야 하는 이유다 —
        //   어긋나면 "Research" 가 두 벌 생긴다.
        const existingId = wsByName.get(key);
        if (existingId) {
          if (areaIdx !== null) areaIdxToWsId.set(areaIdx, existingId);
          workstreamsMatched++;
          continue;
        }
        const ws = await ProjectWorkstream.create({
          business_id, project_id,
          title,
          description: a.description ? String(a.description).slice(0, 1000) : null,
          order_index: orderBase++,
          status: 'active',
          created_by: req.user.id,
          source: 'ai',
        });
        wsByName.set(key, ws.id);
        if (areaIdx !== null) areaIdxToWsId.set(areaIdx, ws.id);
        workstreamsCreated++;
        // ★ 이 파일의 감사 기록은 AuditLog.create 직접 호출이다(createAuditLog 헬퍼를 import 하지 않는다).
        //   헬퍼를 그냥 부르면 이 분기만 ReferenceError 로 죽는데, 문법검사·빌드는 전부 통과한다.
        await writeAudit({
          user_id: req.user.id, business_id,
          action: 'project.workstream_create', target_type: 'ProjectWorkstream', target_id: ws.id,
          new_value: { title, project_id, via: 'ai_routine_confirm' },
        }).catch(() => null);
      }
      // 열려 있는 캔버스에 즉시 나타나야 한다 — 안 하면 새로고침해야 보인다(운영안정성 16번).
      //   ★ 이벤트 이름을 지어내지 말 것. 캔버스가 실제로 듣는 것은 projects.js 의 broadcastCanvas 가
      //     쏘는 `project:updated`(+`inbox:refresh`) 다. 다른 이름으로 쏘면 **수신부가 0곳**이라
      //     "브로드캐스트는 했는데 화면은 그대로" 가 된다.
      if (workstreamsCreated > 0) {
        try {
          const io = req.app?.get('io');
          if (io) {
            const payload = { id: Number(project_id), business_id: Number(business_id), actor_user_id: req.user.id };
            io.to(`business:${business_id}`).emit('project:updated', payload);
            require('../services/projectRoom').emitProject(io, project_id, 'project:updated', payload);
            io.to(`business:${business_id}`).emit('inbox:refresh', { reason: 'workstream_new', project_id: Number(project_id) });
          }
        } catch (e) { console.warn('[ai-routine] canvas broadcast', e.message); }
      }
    }

    // #353 ④ — depends_on_index 는 여태 확정 시점에 **버려졌다**(task_links 생성 0건).
    //   생성이 끝난 뒤 한 번에 착지시킨다 — 루프 안에서 걸면 아직 안 만들어진 후보를 가리킬 수 있고,
    //   중간 실패 시 멈추는 부분 성공 계약과도 충돌한다.
    const idxToTaskId = new Map();
    const pendingLinks = [];
    const extraPairs = [];
    const templateDetails = require('../services/templateDetails');

    // 후보를 하나씩 실제 업무로 — 생성은 행동 계층 단일 착지점을 지난다.
    //   중간에 실패하면 그 지점에서 멈춘다(이미 만든 것은 남는다) — 프론트의 부분 성공 UX 계약이다.
    for (const c of candidates) {
      const title = String(c.title || '').trim().slice(0, 200);
      if (!title) continue;
      const startOff = Number.isInteger(c.start_offset_days) ? c.start_offset_days : null;
      const dueOff = Number.isInteger(c.due_offset_days) ? c.due_offset_days : null;
      const rawEstimated = Number.isFinite(Number(c.estimated_hours)) && Number(c.estimated_hours) > 0
        ? Number(c.estimated_hours) : null;

      // #237 "완료로 추가" — 이미 끝난 일의 기록. Irene: "완료된 업무로 **오늘 업무날짜로**".
      //   ★ 완료된 일에 다음 회차는 없다 → 반복은 서버가 null 로 끊는다(후보가 뭘 들고 왔든).
      //     안 끊으면 recurringTaskGenerator 가 닫힌 업무에서 다음 회차를 계속 낳는다.
      const wantCompleted = c.completed === true || c.completed === 'true';
      const dueStr = dueOff !== null ? addDaysStr(todayLocal, dueOff) : (wantCompleted ? todayLocal : null);

      // #353 ① — 후보가 RRULE 을 직접 들고 오면 그것을 쓴다(평일·말일·BYSETPOS·분기·종료조건).
      //   클라이언트가 보낸 값이므로 **여기서 다시 검증한다** — 프리셋 폴백은 그대로 남긴다(하위호환).
      const rrFromCandidate = wantCompleted ? null : sanitizeRRule(c.recurrence_rule).rule;
      const effectiveRule = rrFromCandidate
        || ((!wantCompleted && dueOff !== null) ? rruleFromRecurrence(c.recurrence, addDaysStr(todayLocal, dueOff)) : null);

      // #353 ⑤ — **명시 RRULE 인데 마감일이 없으면 규칙을 버리지 않고 첫 발생일을 앵커한다.**
      //   여태는 조용히 버렸다. 그런데 "매일 논문 읽기" 같은 루틴은 **본래 마감일이 없고**,
      //   프롬프트도 마감일을 강제하지 않는다(":190 no deadline → distribute realistically").
      //   그래서 사용자가 대놓고 요청한 정기업무가 **일회성 업무로 태어났다** —
      //   #353 이 말한 "AI 경로가 루틴을 원천적으로 만들 수 없다" 의 마지막 조각이다.
      //   실측(2026-09-01): 평일만 규칙 + 마감일 없음 → recurrence_rule 저장값 null.
      //
      //   ★ 앵커는 **후보가 규칙을 직접 들고 온 경우에만** 건다(rrFromCandidate).
      //     프리셋 폴백은 애초에 dueOff 가 있어야 계산되므로 이 분기에 오지 않는다.
      //   ★ 탭 기본값(defaultDueDate)으로는 절대 앵커하지 않는다 — 날짜를 안 정한 후보가
      //     규칙 없이 들어왔을 때 시키지도 않은 정기업무가 태어나는 것을 막는 기존 가드는 그대로다.
      const startStr = startOff !== null ? addDaysStr(todayLocal, startOff) : null;
      const recurrenceAnchor = (!dueStr && rrFromCandidate) ? (startStr || todayLocal) : null;
      const effectiveDue = dueStr || recurrenceAnchor;

      // #353 ③ — 장문 실행 지침은 description(요약) 뒤에 이어 붙여 저장한다.
      //   후보 응답에서는 두 필드가 분리돼 있어야 미리보기가 요약만 보여줄 수 있다 — 병합은 저장 시점에.
      const descBase = c.description ? String(c.description).slice(0, 2000) : '';
      const instr = c.instruction ? String(c.instruction).slice(0, 8000) : '';
      const mergedDescription = instr
        ? (descBase ? `${descBase}\n\n${instr}` : instr)
        : (descBase || null);

      const result = await taskActions.createTask(actor, {
        businessId: business_id,
        projectId: project_id || null,
        ...ctxFields,
        ...(isPasteConfirm && Number(c.client_id) ? { clientId: Number(c.client_id) } : {}),
        title,
        description: mergedDescription,
        // ★ `|| req.user.id` 를 두면 **항상 명시값**이 되어 프로젝트 기본담당자 체인이
        //   영원히 죽은 코드가 된다. 미지정은 미지정으로 넘기고, 체인(기본담당자→PM→생성자)은
        //   createTask 가 판단한다 — 사람·AI·Cue 가 같은 규칙을 쓰게 하는 지점이다.
        assigneeId: c.assignee_user_id || null,
        startDate: startStr,
        //   ★ 기본값은 **후보가 날짜를 안 정했을 때만** 쓴다.
        dueDate: effectiveDue || defaultDueDate,
        //   주차 버킷 — "이번 주 나의 업무" 술어가 이 값으로 맞춰진다(브라우저가 계산한 월요일이
        //   아니라 화면이 서버에서 받은 주 시작이어야 tz 로 어긋나지 않는다).
        plannedWeekStart: defaultWeekStart,
        estimatedHours: rawEstimated,
        // 정기 루틴 — 마감일이 첫 발생일이므로 없으면 반복 불가(task_actions 가 due 없는 반복을 거절한다).
        //   ★ 게이트는 **원래 dueStr** 로 본다. 탭 기본값으로 채워진 날짜에 반복을 걸면,
        //     날짜를 안 정한 후보가 규칙만 들고 왔을 때 사용자가 시키지도 않은 정기업무가 태어난다.
        recurrenceRule: (effectiveDue && effectiveRule) ? effectiveRule : null,
        // #353 ② — 업무그룹 배치. task_actions 가 프로젝트 소속인지 다시 검증한다(오배치·테넌트 차단).
        // #354 — 루틴 모드는 영역 인덱스로 **id 직결**한다. 이름 왕복 매칭은 방금 만든 영역을
        //   문자열로 다시 찾는 셈이라 정규화가 한 톨만 어긋나도 미배치가 된다.
        //   루틴이 아니면 종전대로 이름 힌트 매칭(하위호환).
        //   우선순위: 루틴 영역 id 직결 > **사용자가 고른 그룹** > 이름 힌트 매칭(하위호환).
        workstreamId: (isRoutineConfirm && Number.isInteger(c.area_ref) && areaIdxToWsId.has(c.area_ref))
          ? areaIdxToWsId.get(c.area_ref)
          : (pickedWorkstream(c.workstream_id) ?? matchWorkstream(c.workstream_hint)),
        // #353 ⑤ — **여기가 값이 죽던 지점이다.** LLM 은 low/normal/high/urgent 를 내고
        //   후보 JSON 이 프론트까지 살아서 오는데, 확정할 때 이 한 줄이 없어서 매번 버려졌다.
        //   사용자가 카드에서 고쳐 보낸 값이 있으면 그것이 우선이다(사람 > AI).
        priorityLevel: c.priority || null,
        // 출처 표시 전용(권한·전이 무관) — «말하듯 써서 AI 로 등록» 했는지 팀 적응 단계가 읽는다
        //   (docs/TEAM_ADOPTION_STAGES_DESIGN.md). 화면 배지는 cue/agent 만 그려 이 값은 보이지 않는다.
        createdVia: isPasteConfirm ? 'paste' : 'ai_draft',
        // 템플릿에서 온 디테일(본문·주요·분류·공개 범위) — 없으면 종전과 같다(templateDetails.candidateTaskFields).
        ...templateDetails.candidateTaskFields(c, project_id),
      }, {
        // 이 경로의 고유 규칙 (통일 금지 — 프론트가 이 차이에 기대고 있다):
        keepEstimateForCue: true,          // 담당=Cue 면 요청 업무여도 예측시간을 남긴다
        autoReviewerIsClient: false,       // 자동 컨펌자는 항상 내부(옛 동작)
        estimation: rawEstimated ? { value: rawEstimated, source: 'ai', model: llmModelFor('task_plan') } : null,
      });
      // 담당자 배정 실패의 에러 문자열은 이 경로만 다르다 (프론트 분기 계약) → 재매핑
      if (!result.ok) {
        const code = String(result.code).startsWith('cannot_assign:')
          ? result.code.replace('cannot_assign:', 'assignee_not_assignable:')
          : result.code;
        return errorResponse(res, code, result.http || 400);
      }

      // 받은 원문 — 그 부탁의 구간만 따로 둔다. 원문을 못 남겨도 업무는 남는다(응답에 말한다).
      let sourceFailed = false;
      if (isPasteConfirm && c.source_excerpt) {
        try { await require('../services/taskSource').saveSource({ taskId: result.data.task.id, businessId: Number(business_id), userId: req.user.id, text: c.source_excerpt }); }
        catch (e) { sourceFailed = true; console.warn('[ai-create/confirm] task source', e.message); }
      }

      // #237 — 완료로 추가. **행동 계층 complete() 를 지난다** (createTask 에 status:'completed' 를
      //   넘기면 completed_at·이력·Focus 종료·broadcast·요청자 알림이 빠진 반쪽 완료가 된다).
      //   실패해도 생성은 되돌리지 않는다 — 업무는 남기고 사유만 실어 보낸다:
      //     only_assignee / not_ready_for_complete = 담당자가 남이거나 컨펌자가 붙은 요청 업무.
      let completedSkipped = null;
      if (wantCompleted) {
        const cr = await taskActions.complete(result.data.task, actor);
        if (!cr.ok) completedSkipped = cr.code || 'complete_failed';
      }

      const full = await Task.findByPk(result.data.task.id, {
        include: [
          { model: Project, attributes: ['id', 'name'], required: false },
          { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
          { model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false },
        ],
      });
      const fullJson = full.toJSON();
      await applyMemberDisplayName([fullJson], business_id, ['assignee', 'requester']);
      if (completedSkipped) fullJson.completed_skipped = completedSkipped;
      if (sourceFailed) fullJson.source_failed = true;
      created.push(fullJson);

      // #353 ④ — 후보 순번 → 실제 업무 id. 링크는 전 후보 생성 후 한 번에 건다.
      const selfIdx = Number.isInteger(c.idx) ? c.idx : created.length - 1;
      idxToTaskId.set(selfIdx, result.data.task.id);
      if (Number.isInteger(c.depends_on_index) && c.depends_on_index !== selfIdx) {
        pendingLinks.push({ from: selfIdx, to: c.depends_on_index });
      }
      // 템플릿 항목의 여러 선행 연결 · 태그 · 결과물 액션(/apply 와 같은 함수 — 태그·액션은 아래에서 한 번에)
      for (const d of (Array.isArray(c.depends_on_indexes) ? c.depends_on_indexes : [])) if (Number.isInteger(d) && d !== selfIdx) pendingLinks.push({ from: selfIdx, to: d });
      if (c.tag_names || c.action_items || c.output_names) extraPairs.push({ task: result.data.task, item: { tag_names: c.tag_names, action_items: c.action_items, output_names: c.output_names }, i: selfIdx });
      // #354 — 루틴 파이프라인(일간 → 주간 → 월간)은 단일 의존이 아니라 **여러 갈래**다.
      //   depends_on_index 하나로는 표현이 안 돼 pipeline_refs 배열을 같은 착지점으로 보낸다.
      if (isRoutineConfirm && Array.isArray(c.pipeline_refs)) {
        for (const ref of c.pipeline_refs.slice(0, 5)) {
          if (Number.isInteger(ref) && ref !== selfIdx) pendingLinks.push({ from: selfIdx, to: ref });
        }
      }
    }

    // #353 ④ — 관련 업무 링크 착지. 선택 해제돼 만들어지지 않은 후보를 가리키는 링크는 조용히 건너뛴다
    //   (사용자가 일부만 고르는 것은 정상 흐름이다 — 그것 때문에 생성 전체를 실패시키지 않는다).
    // ※ 알려진 한계: 위 루프가 **중간에 실패해 return** 하면 여기까지 오지 못하므로, 그때까지 만들어진
    //   업무들 사이의 링크는 걸리지 않는다(업무는 남는다 — 부분 성공 계약). 사용자가 상세에서 직접 걸 수 있다.
    let linked = 0;
    for (const { from, to } of pendingLinks) {
      const a = idxToTaskId.get(from);
      const b = idxToTaskId.get(to);
      if (!a || !b || a === b) continue;
      const [x, y] = sortPair(a, b);
      try {
        const [link, isNew] = await TaskLink.findOrCreate({
          where: { task_a_id: x, task_b_id: y },
          defaults: { task_a_id: x, task_b_id: y, link_type: 'related', created_by: req.user.id },
        });
        if (isNew) {
          linked += 1;
          await writeAudit({
            user_id: req.user.id, business_id,
            action: 'task_link.added', target_type: 'TaskLink', target_id: link.id,
            new_value: { source_task_id: a, target_task_id: b, via: 'ai_create_confirm' },
          }).catch(() => null);
        }
      } catch (e) {
        console.warn('[ai-create/confirm] task link failed', a, b, e.message);
      }
    }

    if (extraPairs.length) await templateDetails.materializeItemExtras(extraPairs, { businessId: Number(business_id), actorUserId: req.user.id, indexOf: (it) => extraPairs.find((p) => p.item === it).i });

    // 2026-10-27 — 템플릿에서 시작해 AI 로 고쳐 넣은 경우(템플릿 적용 → «AI 로 고쳐 넣기»). /apply 를 거치지 않으므로
    //   사용 횟수(목록 정렬)·적용 감사를 여기서 남긴다. 이 워크스페이스 것이거나 시스템 템플릿일 때만.
    const srcTplId = Number(req.body.source_template_id);
    if (Number.isInteger(srcTplId) && srcTplId > 0 && created.length > 0) {
      try {
        const { TaskTemplate } = require('../models');
        const tpl = await TaskTemplate.findByPk(srcTplId);
        if (tpl && (tpl.is_system || Number(tpl.business_id) === Number(business_id))) {
          await tpl.increment('usage_count', { by: 1 });
          await writeAudit({
            user_id: req.user.id, business_id,
            action: 'task_template.apply', target_type: 'task_template', target_id: tpl.id,
            new_value: { project_id: project_id || null, task_count: created.length, via: 'ai_refine' },
          }).catch(() => null);
        }
      } catch (e) { console.warn('[ai-create/confirm] template usage', e.message); }
    }

    // 첫날 3단계 — 첫 부탁이 할 일이 됐다(새 워크스페이스에서만 바뀐다 · services/firstRequest)
    if (created.length) await require('../services/firstRequest').markDone(Number(business_id)).catch((e) => console.warn('[first_request]', e.message));

    // #354 — 착지 결과를 전부 실어 보낸다. 모달이 "영역 3개 만들고 2개는 기존 것 재사용, 업무 16건,
    //   링크 12건" 을 그대로 보여줄 수 있어야 부분 성공도 사용자가 읽을 수 있다.
    return successResponse(res, {
      created, count: created.length, linked,
      workstreams_created: workstreamsCreated + templateGroupsCreated,
      workstreams_matched: workstreamsMatched,
    });
  } catch (err) { next(err); }
});

// ============================================
// 기존 호환: GET /by-business/:businessId — 업무 목록
// ============================================
router.get('/by-business/:businessId', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
    if (!scope.isPlatformAdmin && !scope.isOwner && !scope.isAdmin && !scope.isMember && !scope.isClient) {   // isAdmin — 관리자 403 구멍(2026-12-07, dashboard todo 와 같은 계열)
      return errorResponse(res, 'forbidden', 403);
    }
    // client 면 자기 관련 task 만 화이트리스트
    const baseWhere = await taskListWhere(req.user.id, businessId, scope);
    if (!baseWhere) return errorResponse(res, 'forbidden', 403);

    const where = { ...baseWhere };
    if (req.query.status) where.status = req.query.status;
    if (req.query.assignee_id) where.assignee_id = Number(req.query.assignee_id);
    // 고객 축 — "이 고객의 업무" 를 묻는 화면(Q sale 고객 패널·전체 프로필)이 쓴다.
    //   파일(?client_id=)·문서(?client_id=) 목록과 같은 이름의 필터다.
    if (req.query.client_id) where.client_id = Number(req.query.client_id);

    // Pagination — 누적 task 1000+ 시 전체 응답 폭발 방지.
    // 클라이언트 호환: limit 미지정이면 기본 500 (현재 프론트는 전체 받아 클라이언트 필터링 — 단계적 전환 위해 큰 default).
    // 1.x 에서 cursor 기반(due_date+id) 으로 전환 예정. 이번 패치는 hard cap.
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 500));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);

    const { rows, count } = await Task.findAndCountAll({
      where,
      attributes: {
        include: [
          // 최신 estimation source — AI 자동 예측 task 시각 분기용 (회색 + ✨)
          [literal('(SELECT source FROM task_estimations WHERE task_id = `Task`.`id` ORDER BY id DESC LIMIT 1)'), 'latest_estimation_source'],
        ],
      },
      include: [
        { model: User, as: 'assignee', attributes: ['id', 'name', 'email', 'name_localized'] },
        { model: User, as: 'creator', attributes: ['id', 'name', 'name_localized'] },
        { model: Project, attributes: ['id', 'name'], required: false },
      ],
      order: [['created_at', 'DESC']],
      limit,
      offset,
      distinct: true,
    });
    res.set('X-Total-Count', String(count));
    res.set('X-Limit', String(limit));
    res.set('X-Offset', String(offset));
    let plain = rows.map(t => t.toJSON());
    await applyMemberDisplayName(plain, businessId, ['assignee', 'creator', 'requester']);
    // 업무 활동(댓글·상태변경 등) 안 읽음 뱃지 — 안 읽은 task 알림 기준 (운영 #5). 클라이언트 제외.
    if (!scope.isClient) {
      try {
        const { Notification } = require('../models');
        const unread = await Notification.findAll({
          where: { user_id: req.user.id, entity_type: 'task', read_at: null },
          attributes: ['entity_id'],
        });
        const unreadSet = new Set(unread.map(n => Number(n.entity_id)));
        plain.forEach(t => { t.has_unread = unreadSet.has(t.id); });
      } catch (e) { /* 뱃지는 부가정보 — 실패해도 목록은 정상 */ }
    }
    if (!scope.isClient) await require('../services/taskBaton/state').attachBatonStates(plain, { businessId, viewer: { userId: req.user.id, platformRole: req.user.platform_role } });   // 이어지는 업무 칩
    // §8.5 — 고객에겐 공수 시간·예측 출처 제거 (목록에서도 누수 차단)
    if (scope.isClient) plain = serializeTasksForClient(plain);
    return successResponse(res, plain);
  } catch (err) { next(err); }
});

// ============================================
// GET /by-business/:businessId/assignable-externals?project_id=X
// D2-b (#66) — 담당자/컨펌자 picker 용 "프로젝트 참여 외부 파트너" 후보.
//   user 계정이 연결된 active Client 중, 그 프로젝트(ProjectClient)에 참여한 대상만.
//   멤버 전용 (picker 는 내부 화면). project_id 없으면 [] (외부인은 프로젝트 스코프 필수).
// 반환: [{ user_id, client_id, kind, name }]
// ============================================
router.get('/by-business/:businessId/assignable-externals', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const projectId = Number(req.query.project_id);
    if (!projectId) return successResponse(res, []);
    // 프로젝트가 이 워크스페이스 소속인지 확인 (cross-tenant 차단)
    const project = await Project.findOne({ where: { id: projectId, business_id: businessId }, attributes: ['id'] });
    if (!project || !(await canUseProject(businessId, projectId, req.user))) return successResponse(res, []);

    // 이 워크스페이스의 active + user 계정 보유 Client 맵 (user_id / client_id 양쪽 색인)
    const clients = await Client.findAll({
      where: { business_id: businessId, status: 'active', user_id: { [Op.ne]: null } },
      include: [{ model: User, as: 'user', attributes: ['id', 'name', 'name_localized'], required: false }],
    });
    const resolveName = (c) => {
      const dl = c.display_name_localized;
      if (dl && typeof dl === 'object') { const v = dl.ko || dl.en || Object.values(dl)[0]; if (v) return v; }
      return c.display_name || c.user?.name || c.company_name || c.invite_email || `파트너 ${c.id}`;
    };
    const byUserId = new Map();
    const byClientId = new Map();
    for (const c of clients) {
      const entry = { user_id: c.user_id, client_id: c.id, kind: c.kind || 'customer', name: resolveName(c), company_name: c.company_name || null };
      byUserId.set(c.user_id, entry);
      byClientId.set(c.id, entry);
    }

    // 이 프로젝트의 ProjectClient → user 계정 보유 + active 인 것만 후보로
    const pcs = await ProjectClient.findAll({
      where: { project_id: projectId },
      attributes: ['contact_user_id', 'client_id'],
    });
    const out = new Map();
    for (const pc of pcs) {
      let entry = null;
      if (pc.contact_user_id && byUserId.has(pc.contact_user_id)) entry = byUserId.get(pc.contact_user_id);
      else if (pc.client_id && byClientId.has(pc.client_id)) entry = byClientId.get(pc.client_id);
      if (entry) out.set(entry.user_id, entry);
    }
    return successResponse(res, [...out.values()]);
  } catch (err) { next(err); }
});

// ============================================
// GET /:businessId/participation-suggestion — 실작업률(participation_rate) 실측 제안 (WORK_FLOW §6 / U5)
//   최근 28일 포커스 실측시간(캡 적용) ÷ 명목 근무시간(rate 제외) = 측정된 실작업률.
//   추측(85%) 대신 데이터로 제안. 충분한 신호(누적 8h+) 있을 때만 반환, 아니면 null.
// ============================================
router.get('/by-business/:businessId/participation-suggestion', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!businessId) return errorResponse(res, 'business_id required', 400);
    if (!(await assertBusinessAccess(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // #208 — 여기만 휴가 차감을 **하지 않는다**(의도적). 참여율 추천의 분모는 명목 근무시간이라,
    //   휴가로 분모를 줄이면 "쉰 주" 가 참여율을 인위적으로 끌어올린다. 4주 창이라 영향도 작다.
    const cap = await getMemberCapacity(req.user.id, businessId);
    const nominalPerWeek = cap.daily * Math.max(0, cap.days - cap.holidays); // rate 제외 — 측정 대상이 rate 자체
    const WEEKS = 4;
    if (nominalPerWeek <= 0) return successResponse(res, { suggested_rate: null });

    const tz = await getWorkspaceTz(businessId);
    const { dateStrInTz } = require('../utils/datetime');
    const today = todayInTz(tz);
    const from = addDaysStr(today, -28);
    const { FocusSession } = require('../models');
    const sessions = await FocusSession.findAll({
      where: { user_id: req.user.id, business_id: businessId },
      attributes: ['started_at', 'ended_at', 'state', 'pause_total_sec', 'paused_at', 'last_activity_at'],
    });
    let focusSec = 0;
    for (const s of sessions) {
      const wd = dateStrInTz(s.started_at, tz);
      if (wd >= from && wd <= today) focusSec += (typeof s.computeActualSeconds === 'function' ? s.computeActualSeconds() : 0);
    }
    const focusHours = focusSec / 3600;
    const nominal = nominalPerWeek * WEEKS;
    // 신뢰성 게이트 — 포커스를 "주 업무 추적 도구"로 쓸 때만 focus/nominal 이 참여율의 신뢰 신호가 된다.
    //   포커스가 명목의 40% 미만이면 그 비율은 '참여율'이 아니라 '포커스 사용률'(드문드문 사용) → 오안내 방지 위해 제안 안 함.
    //   (예: 명목 120h 인데 포커스 8h=7% → 실제 참여율 85% 여도 7% 로 오안내될 위험 → null)
    const COVERAGE_MIN = 0.4;
    if (nominal <= 0 || focusHours < COVERAGE_MIN * nominal) {
      return successResponse(res, { suggested_rate: null, focus_hours: Math.round(focusHours * 10) / 10 });
    }
    const rate = Math.min(1, Math.max(0.1, focusHours / nominal));
    return successResponse(res, {
      suggested_rate: Math.round(rate * 100) / 100,
      suggested_percent: Math.round(rate * 100),
      focus_hours: Math.round(focusHours * 10) / 10,
      weeks: WEEKS,
      current_percent: Math.round((cap.rate || 1) * 100),
    });
  } catch (err) { next(err); }
});

// ============================================
// PUT /:businessId/:id — 업무 수정
// ============================================
router.put('/by-business/:businessId/:id', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    if (!(await assertBusinessAccess(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    const task = await Task.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!task) return errorResponse(res, 'task_not_found', 404);
    // 볼 수 없는 업무는 고칠 수도 없다(2026-10-12 — 남의 «나만 보기»·지정 멤버 업무. 문서 D2 와 같은 선). 존재도 숨긴다.
    if (!(await canAccessTask(req.user.id, task))) return errorResponse(res, 'task_not_found', 404);

    const { title, description, body, assignee_id, status, due_date, start_date, estimated_hours, actual_hours, progress_percent, category, planned_week_start, project_id, recurrence_rule, workstream_id, is_milestone, hold_reason, miss_policy, priority_level, security_level, vlevel, target_member_ids } = req.body;
    let clientHidden = 0;   // 보안등급을 올려 못 보게 된 고객 수(§3.2)
    const updates = {};
    if (is_milestone !== undefined) updates.is_milestone = !!is_milestone;
    if (title !== undefined) updates.title = title;
    if (description !== undefined) updates.description = description;
    if (body !== undefined) updates.body = body;
    // ★ 날짜 입력 정규화 (2026-09-11 Fable 게이트 W2) — 여태 받은 값을 그대로 DATEONLY 에 넣어
    //   `due_date: ''` 가 **500** `Incorrect date value: 'Invalid date'` 였다. 화면의 "지우기" 가
    //   빈 문자열을 보내면 저장 실패 뱃지만 뜨고 이유는 안 보였다.
    //   '' · null → 비움(null) / 'YYYY-MM-DD…' → 앞 10자리 / 그 외·없는 날짜(2월 31일) → 400 으로 **이유를** 돌려준다.
    //   DB 가 조용히 다른 날로 굴리지 않게 달력 왕복으로 확인한다.
    const normDateInput = (v) => {
      if (v === null || v === '') return { ok: true, value: null };
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
      if (!m) return { ok: false };
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return { ok: false };
      return { ok: true, value: `${m[1]}-${m[2]}-${m[3]}` };
    };
    for (const [field, raw] of [['start_date', start_date], ['due_date', due_date], ['planned_week_start', planned_week_start]]) {
      if (raw === undefined) continue;
      const n = normDateInput(raw);
      if (!n.ok) return errorResponse(res, `invalid_date:${field}`, 400);
      updates[field] = n.value;
    }
    if (assignee_id !== undefined) updates.assignee_id = assignee_id;
    if (status !== undefined) updates.status = status;
    if (estimated_hours !== undefined) updates.estimated_hours = estimated_hours;
    if (actual_hours !== undefined) {
      updates.actual_hours = actual_hours;
      updates.actual_source = 'user';  // 사용자 직접 입력 → 자동 누적 정지
    }
    if (progress_percent !== undefined) updates.progress_percent = progress_percent;
    if (category !== undefined) updates.category = category;
    // 고객 연결 — **이미 있는 업무를 이 고객의 업무로 붙이거나 뗀다**(null 이면 해제).
    //   생성 경로(POST /api/tasks → taskActions.createTask)는 이미 client_id 를 받는데 수정 경로에는
    //   없어서, 만들 때 정하지 못한 업무는 영영 고객에 붙일 수 없었다.
    //   ★ 소속을 확인한다 — 파일(PATCH /api/files)·문서(PUT /api/docs/documents)·행동 계층의 createTask 와
    //     **같은 술어**다. 남의 워크스페이스 고객 id 를 저장하면 그 업무는 조회에 영영 안 걸린다.
    if (req.body.client_id !== undefined) {
      const raw = req.body.client_id;
      const cid = raw === null || raw === '' ? null : Number(raw);
      if (cid !== null) {
        const { Client } = require('../models');
        const ok = Number.isInteger(cid) && cid > 0
          && await Client.findOne({ where: { id: cid, business_id: businessId }, attributes: ['id'] });
        if (!ok) return errorResponse(res, 'invalid_client', 400);
      }
      updates.client_id = cid;
    }
    // (planned_week_start 는 위 날짜 정규화 루프가 넣는다 — 여기서 원본을 다시 쓰면 정규화가 덮인다)
    // #353 ⑤ 중요도 — ENUM 밖 값은 **400 으로 돌려준다.** 조용히 떨구면 사용자는 저장된 줄 안다.
    //   (miss_policy 는 조용히 무시하는 옛 방식인데, 그건 내부 정책 값이고 이건 사용자가 고르는 값이다.)
    //   null·'' 은 "미지정으로 되돌리기" 다.
    // 공개 범위·보안등급(2026-10-12, docs/TASK_SECURITY_LEVEL_DESIGN.md) — 문서(posts.js /visibility·/security-level)와 같은 규칙.
    //   바꾸는 사람은 FIELD_RULES(작성자 ∨ owner/admin, 고객 제외). 정규화는 services/taskVisibility 한 곳.
    // 프로젝트를 바꿔도 같은 함수를 지난다 — «특정 프로젝트»(L2) 업무에서 프로젝트를 떼면 대상 없는 L2 가 남는다(Fable 비차단).
    if (vlevel !== undefined || target_member_ids !== undefined || security_level !== undefined
        || (project_id !== undefined && task.vlevel === 'L2')) {
      const vis = await require('../services/taskVisibility').normalizeVisibilityPatch(task, {
        vlevel, target_member_ids, security_level,
        project_id: project_id !== undefined ? project_id : task.project_id,
      });
      if (!vis.ok) return errorResponse(res, vis.code, vis.http || 400, vis.code);
      // 보안등급이 바뀌면 고객 화면이 바뀌는가 — 내려서 새로 보이게 되면 명단으로 되묻는다(409), 올리면 수만(2026-12-01 §3)
      if (vis.patch.security_level !== undefined) {
        const ex = await require('../services/clientExposure').guardLevelChange(req, res, 'task', task, vis.patch.security_level);
        if (ex.stop) return;
        clientHidden = ex.delta.lose.length;
      }
      Object.assign(updates, vis.patch);
    }
    if (priority_level !== undefined) {
      if (priority_level === null || priority_level === '') {
        updates.priority_level = null;
      } else if (['low', 'normal', 'high', 'urgent'].includes(priority_level)) {
        updates.priority_level = priority_level;
      } else {
        return errorResponse(res, 'invalid_priority_level', 400);
      }
    }

    // 마감 알림(2026-12-15 · docs/TASK_REMINDER_DESIGN.md) — 허용값·발송 시각 판정은 services/taskReminder 한 곳.
    //   마감일 없이 켜면 400 · 마감일을 지우면 모델 훅이 세 칸을 같이 비운다.
    if (req.body.reminder_minutes !== undefined) {
      const rm = require('../services/taskReminder').normalizeReminderInput(req.body.reminder_minutes);
      if (!rm.ok) return errorResponse(res, 'invalid_reminder_minutes', 400);
      const finalDue = updates.due_date !== undefined ? updates.due_date : task.due_date;
      if (rm.value !== null && !finalDue) return errorResponse(res, 'reminder_requires_due_date', 400);
      updates.reminder_minutes = rm.value;
    }

    // #349 — 미수행 회차 정책. 시리즈 부모에만 의미가 있다(회차 인스턴스는 자기 정책을 갖지 않는다).
    //   값 검증은 여기서 한다 — ENUM 밖 값이 오면 DB 가 에러를 내고 그 에러는 사용자에게 안 보인다.
    if (miss_policy !== undefined && ['carry', 'auto_skip'].includes(miss_policy)) {
      updates.miss_policy = miss_policy;
    }

    // 정기업무 — recurrence_rule 갱신: null 로 보내면 해제, RRULE 문자열이면 검증 후 next_occurrence_at 재계산
    if (recurrence_rule !== undefined) {
      if (recurrence_rule === null || recurrence_rule === '') {
        updates.recurrence_rule = null;
        updates.next_occurrence_at = null;
      } else {
        const finalDue = (due_date !== undefined ? due_date : task.due_date);
        if (!finalDue) return errorResponse(res, 'due_date is required for recurring tasks', 400);
        // ★ 생성 경로와 **같은 관문**을 지난다 (Fable 구현 검증 2026-08-30 권고).
        //   수정만 열어 두면 만들 때 막힌 값을 고칠 때 넣을 수 있다.
        const checked = sanitizeRRule(recurrence_rule);
        if (!checked.rule) return errorResponse(res, `Invalid recurrence_rule: ${checked.reason}`, 400);
        const { computeNextOccurrence } = require('../services/recurringTaskGenerator');
        updates.recurrence_rule = checked.rule;
        updates.next_occurrence_at = computeNextOccurrence(checked.rule, finalDue, 1);
      }
    }
    // 프로젝트 이관 — 판정은 행동 계층 한 곳(task_actions.prepareMove, #463). 외부 AI(move_task_to_project)와 같은 문:
    //   같은 워크스페이스 · 닫힌 프로젝트로는 못 넣음 · 외부 파트너 담당자·컨펌자는 새 프로젝트 참여자여야 함 ·
    //   옮기면 영역(workstream)은 비운다(옛 프로젝트 것이 남으면 안 된다) — 새 영역은 아래 workstream_id 가 덮어쓴다.
    let moveFromProjectId;
    if (project_id !== undefined) {
      const mv = await taskActions.prepareMove(task, actorFrom(req), {
        projectId: project_id, assigneeId: updates.assignee_id,
      });
      if (!mv.ok) return errorResponse(res, mv.code, mv.http || 400);
      Object.assign(updates, mv.data.patch);
      if (mv.data.patch.project_id !== undefined) moveFromProjectId = mv.data.oldProjectId;
    }

    // D3 #65 — 워크스트림 귀속. 이 업무가 속한(또는 이번에 이관될) 프로젝트의 workstream 만 허용.
    if (workstream_id !== undefined) {
      if (workstream_id === null) {
        updates.workstream_id = null;
      } else {
        const { ProjectWorkstream } = require('../models');
        const effectiveProjectId = (updates.project_id !== undefined ? updates.project_id : task.project_id);
        if (!effectiveProjectId) return errorResponse(res, 'invalid_workstream', 400);
        const ws = await ProjectWorkstream.findOne({ where: { id: workstream_id, project_id: effectiveProjectId } });
        if (!ws) return errorResponse(res, 'invalid_workstream', 400);
        updates.workstream_id = workstream_id;
      }
    }

    // D2-b (#66) — 담당자 변경 게이트 (보안민감). 새 담당자가 바뀌고 null 이 아닐 때만 검증.
    //   대상 project 는 이번 변경(project_id)이 있으면 그 값, 없으면 기존 task.project_id.
    //   멤버=전체 / 외부 파트너=그 프로젝트 참여자만 / 그 외=차단.
    if (updates.assignee_id !== undefined && updates.assignee_id !== null
        && updates.assignee_id !== task.assignee_id) {
      const targetProjectId = (updates.project_id !== undefined ? updates.project_id : task.project_id);
      const chk = await assertAssignable(updates.assignee_id, businessId, targetProjectId);
      if (!chk.ok) return errorResponse(res, `cannot_assign:${chk.reason}`, 403);
      // 메일 답변 업무 — 그 메일함을 못 보는 사람은 담당이 될 수 없다(메일 쪽 assign 과 같은 계약 · services/mailReplyTask)
      if (await require('../services/mailReplyTask').replyAssigneeBlocked(task, updates.assignee_id)) return errorResponse(res, 'assignee_cannot_see_mail', 400);
    }

    // 완료 전환 시 progress 자동 100 (양방향 일관) — sync with PATCH /api/tasks/:id/time 로직
    if (status === 'completed' && task.status !== 'completed') {
      updates.completed_at = new Date();
      if ((Number(task.progress_percent) || 0) < 100 && updates.progress_percent === undefined) {
        updates.progress_percent = 100;
      }
    }

    // 진행율 → status 자동 전환 (PATCH /time 과 동일 — 단일 진실 원천 회복)
    // reviewer 분기: ≥1명이면 100% 입력해도 자동 completed 차단 (사용자 명시 컨펌 요청 필요)
    //
    // ★ #206 R1 — 보류/외부컨펌 중에는 이 자동 전환을 **정지**한다.
    //   보류 중 진행률 100 을 입력했다고 업무가 소리없이 completed 로 닫히면 안 된다(보류 선언 무시).
    //   전진하려면 명시적으로 해제(resume)한 뒤 진행한다. 프론트(QTaskPage)도 같은 가드를 갖는다.
    const holdBlocksAutoSync = ['on_hold', 'external_review'].includes(task.status)
      && updates.status === undefined;
    if (holdBlocksAutoSync) {
      // 자동 전환 없음 — 진행률만 저장된다
    } else if (updates.progress_percent === 100 && task.status !== 'completed' && updates.status === undefined) {
      const revCount = await TaskReviewer.count({ where: { task_id: task.id } });
      if (revCount === 0) {
        updates.status = 'completed';
        updates.completed_at = new Date();
      }
    } else if (updates.progress_percent !== undefined && updates.progress_percent < 100 && task.status === 'completed' && updates.status === undefined) {
      updates.status = 'in_progress';
      updates.completed_at = null;
    }

    // Reviewer 가드 (사이클 N+6) — reviewer 0명이면 reviewing/revision_requested 단계 진입 금지.
    // 규칙 자체는 services/taskTransition.canEnterStatus 단일 원천 (P0 — Cue(AI)가 이 가드를
    // 우회해 직접 status 를 쓰던 구멍을 막으면서, 사람 경로도 같은 함수를 지나게 정렬).
    if (status !== undefined) {
      const { canEnterStatus } = require('../services/taskTransition');
      // #206 — fromStatus 를 넘겨야 on_hold/external_review 진입 매트릭스까지 검사된다
      const gate = await canEnterStatus(task.id, status, { fromStatus: task.status });
      if (!gate.ok) return errorResponse(res, gate.reason, 400);
    }

    // #206 보류 사유 — **on_hold 인 동안에만** 의미가 있다.
    //   보류가 아닌 업무에 사유가 남으면 해제 후에도 유령 사유가 배너에 되살아난다.
    //   이번 요청이 on_hold 진입이거나 이미 on_hold 인 경우에만 반영하고, 그 외엔 무시한다.
    if (hold_reason !== undefined) {
      const enteringHold = status === 'on_hold';
      if (enteringHold || task.status === 'on_hold') {
        updates.hold_reason = hold_reason ? String(hold_reason).trim().slice(0, 500) || null : null;
      }
    }

    // #206 — 드롭다운으로 직접 status 를 바꾸는 경로에서도 보류 필드를 정합하게 유지한다.
    //   on_hold 진입: 복귀 목적지 저장 / on_hold 이탈: 초기화 (액션 계층 hold·resume 과 같은 규칙)
    //   ★ 외부컨펌(external_review)도 같은 장치를 쓴다 — 컨펌 대기(reviewing) 중에 고객 확인을
    //     받으러 나갔다가 **그 라운드로 돌아와야** 한다(#302). 복귀 지점을 안 남기면 resume 이
    //     in_progress 로 떨어뜨려 컨펌 라운드가 사라진다.
    if (status !== undefined && status !== task.status) {
      if (status === 'on_hold' || status === 'external_review') {
        updates.hold_prev_status = task.status;
      } else if (['on_hold', 'external_review'].includes(task.status)) {
        updates.hold_prev_status = null;
        updates.hold_reason = null;
      }
    }

    // 완료 해제 시 progress 자동 조정 (사이클 N+6, 단일 진실 원천):
    // status: completed → active status 전환이고 progress_percent === 100 이면 자동 90 (마무리 단계 의미).
    // status=in_progress + progress=100% 모순 차단. UI 진입점 (리스트 체크박스, 우측 패널, 칸반) 모두 자동 일관.
    if (status !== undefined && status !== 'completed' && status !== 'canceled' && task.status === 'completed') {
      updates.completed_at = null;
      if ((Number(task.progress_percent) || 0) === 100 && updates.progress_percent === undefined) {
        updates.progress_percent = 90;
      }
    }

    // 변경 사항 스냅샷 (history 기록용) — update 직전에 비교
    const prev = {
      status: task.status, assignee_id: task.assignee_id, due_date: task.due_date,
      start_date: task.start_date,
      title: task.title, project_id: task.project_id,
      priority_level: task.priority_level,
    };

    // 필드별 권한 정책 (사이클 N+5 — PERMISSION_MATRIX §5.7 책임선 분리)
    //   - title/category   → 작성자 OR 담당자 OR workspace owner OR admin
    //   - description (의뢰)→ **작성자만.** 예외 없음
    //   - body (결과물)     → **담당자만.** 예외 없음
    //   - status            → 담당자 OR 작성자 OR owner OR admin
    //   - assignee/due/start/recurrence → 작성자 OR owner OR admin
    //   - project_id        → 담당자 OR 작성자 OR owner OR admin (운영 #42 — 정본은 task_actions.FIELD_RULES)
    //   - estimated/actual/progress → 담당자 OR owner OR admin
    const myId = req.user.id;
    const isCreator = task.created_by === myId;
    const isAssignee = task.assignee_id === myId;
    const isPlatformAdmin = req.user.platform_role === 'platform_admin';
    // 운영 #36 — owner 판정을 getUserScope 단일 경유로 통일.
    //   - businesses.owner_id 본인(=BM 'owner' row 미존재) 도 owner 인정 (#14 와 동일 fallback, 이제 getUserScope 내장)
    //   - 워크스페이스 admin(BusinessMember.role='admin') 도 owner 급 전권 (CLAUDE.md §5.7 — project_id 등 "owner OR admin").
    //     옛 isWsOwner 는 BM role='owner' 만 봐서 admin·owner_id-only owner 가 전부 403 → 프로젝트 변경 등 "저장 실패".
    const myScope = await getUserScope(myId, task.business_id, req.user.platform_role);
    const isWsAdmin = myScope.isAdmin;
    const isOwnerOrAdmin = isPlatformAdmin || myScope.isOwner || isWsAdmin;

    // 필드별 권한 표는 행동 계층(task_actions.FIELD_RULES)에 있다 — 외부 AI 에이전트(#439)도 같은 표를 쓴다(2026-10-02 이동).
    const denied = taskActions.deniedFields(Object.keys(updates), { isCreator, isAssignee, isOwnerOrAdmin, isClient: !!myScope.isClient });
    if (denied.length > 0) {
      return errorResponse(res, `forbidden_fields:${denied.join(',')}`, 403);
    }
    // «Cue 에게 맡기기» 창 — 담당자가 이번에 Cue 로 바뀔 때만 종류·직접 지시를 읽는다(services/cueTaskHandoff). 권한 = 담당자 변경과 같다(위에서 통과).
    const handoff = await require('../services/cueTaskHandoff').readHandoff(task, updates.assignee_id, req.body, { isClient: !!myScope.isClient });
    if (!handoff.ok) return errorResponse(res, handoff.code, handoff.code === 'member_only' ? 403 : 400);
    Object.assign(updates, handoff.updates);
    // 알림을 켠 사람 = 발송 대상(담당자와 함께). 끄면 비운다. 권한 검사 뒤에 붙인다(표에 없는 서버 칸).
    if (updates.reminder_minutes !== undefined) updates.reminder_set_by = updates.reminder_minutes === null ? null : myId;

    // ── 결과물 본문은 **편집 상태에서만** 바뀐다 (결과물 버전 재설계, 2026-09-05) ──────────
    //   검토 중(reviewing)에 본문이 바뀌면 **컨펌하는 사람이 본 것과 승인한 것이 달라진다.**
    //   완료·취소 뒤에 바뀌면 박제해 둔 버전과 현재 본문이 소리 없이 갈린다.
    //   다시 쓰려면 화면의 "수정본 작성하기(v{n+1})" 로 상태를 편집 모드로 되돌린 뒤 쓴다 —
    //   그 버튼이 곧 새 버전의 시작점이고, 이전 버전은 이미 박제되어 남는다.
    //   ★ 같은 요청이 편집 상태로 되돌리면(재개) 허용한다. 그리고 편집 상태에서 제출로 넘어가며
    //     본문을 같이 보내는 것도 허용한다 — 마지막 타이핑을 버리지 않기 위한 경로다.
    //   ★ 판정은 services/taskTransition 한 곳에 있다 — 여기서 목록을 다시 적으면 반드시 갈라진다.
    const { canEditBodyInStatus } = require('../services/taskTransition');
    if (updates.body !== undefined
        && !canEditBodyInStatus(task.status)
        && !(updates.status !== undefined && canEditBodyInStatus(updates.status))) {
      return errorResponse(res, `body_locked:${task.status}`, 409);
    }

    // ── 반복 규칙은 **시리즈의 것**이다 — 회차에서 바꿔도 부모에 적용한다 ──────────
    //   Irene: "반복설정을 바꿀 수가 없어. 처음 업무에서만 수정되는 것 같은데."
    //   판단은 services/taskSeriesRecurrence 한 곳에 있다(라우트마다 흩어지면 반드시 갈라진다).
    //   ★ 빼내기는 권한 검사(FIELD_RULES) 통과 **이후**, task.update **이전**이어야 한다.
    const seriesRecur = require('../services/taskSeriesRecurrence');
    const seriesRuleChange = seriesRecur.extractSeriesRuleChange(task, updates);

    // ── 확인 요청(reviewing) 으로 되돌아올 때 컨펌자를 새 라운드로 되돌린다 (2026-09-08 신고) ──
    //   Irene: *"확인요청 받음 상태인데 왜 수정요청 보내는 란이 안나와?"*
    //
    //   운영 실측(task #257): 담당자가 상태 드롭다운으로 reviewing 을 골라
    //   `status_change revision_requested → reviewing` 만 남았고, **컨펌자 행은 9월 4일의
    //   `revision` 그대로**였다. 그래서 컨펌자에게는 이미 결정한 화면(= 수정요청 칸 없음)이 뜨고,
    //   담당자는 reviewing 이라 본문이 잠겨 **양쪽 다 아무것도 못 하는 상태**가 됐다.
    //   같은 워크스페이스의 #224 는 컨펌자가 pending 이라 정상이었다.
    //
    //   ★ **여기서 고치는 것은 딱 그것 하나다** — 지난 라운드의 결정이 새 라운드에 남지 않게 하는 것.
    //     "확인 요청 보내기" 버튼(taskTransition.submitForReview)이 하는 다른 일들
    //     (결과물 회차 박제·알림·`review_submit` 이력)은 **여기서 하지 않는다.**
    //     그것들은 이 신고와 무관하고, 드롭다운으로 상태만 바꾸던 기존 동작을 바꾸면
    //     보고되지 않은 곳에서 새 문제가 난다(회차가 저절로 쌓이는 것 같은).
    //   ★ 컨펌자 0명 진입 차단은 위 `canEnterStatus` 가 이미 하고 있다 — 손대지 않는다.
    if (updates.status === 'reviewing' && task.status !== 'reviewing') {
      const { TaskReviewer } = require('../models');
      const [resetCount] = await TaskReviewer.update(
        { state: 'pending', reverted_once: false, action_at: null },
        { where: { task_id: task.id, state: { [Op.ne]: 'pending' } } },
      );
      // 지난 라운드의 결정이 실제로 있었을 때만 라운드가 넘어간 것이다.
      if (resetCount > 0) updates.review_round = (task.review_round || 0) + 1;
    }

    const taskBefore = task.get({ plain: true, clone: true });   // 감사 — 상태·제목·일정은 task_status_history 가 원장이라 뺀다
    await task.update(updates);
    // 참조자가 담당자가 되면 참조 행을 흡수한다(한 사람 한 역할 — reassign 과 같은 규칙)
    if (updates.assignee_id) await taskActions.absorbWatchers(task.id, [updates.assignee_id]);

    const ruleRes = await seriesRecur.applySeriesRuleChange({
      task, updates, businessId, seriesRuleChange,
      scope: req.body.series_scope,
      actorId: myId,
      isOwnerOrAdmin,
      // 필요할 때만 계산한다 (scope='all' 일 때만) — 모든 업무 저장에 tz 쿼리를 얹지 않는다.
      getToday: async () => todayInTz(await getWorkspaceTz(businessId)),
      io: req.app.get('io'),
    });
    if (!ruleRes.ok) return errorResponse(res, ruleRes.code, ruleRes.http);
    const seriesRuleApplied = ruleRes.reset;

    // ── 정기업무 시리즈 전파 (2026-08-25) ───────────────────────────────
    //   반복업무는 부모 1건 + 회차별 행이고, 회차는 **생성 시점에 부모 내용을 복사**한다.
    //   그래서 여태 내용을 고쳐도 이미 만들어진 회차는 그대로였다(Irene: "왜 모두 안 바뀌어?").
    //   Q 캘린더 반복 일정은 이미 '이 일정만/이후 모두/전체' 를 묻는다 — 업무만 규칙이 갈라져 있었다.
    //   series_scope: 'single'(기본·기존 동작) | 'future'(이 회차 이후) | 'all'(전 회차)
    //   ★ 전파 대상은 "시리즈가 공유하는 내용"뿐이다. 회차마다 달라야 하는 값
    //     (status·진행률·실적시간·마감일·결과물 body·완료시각)은 절대 건드리지 않는다.
    //   ★ 대상 산출은 services/taskSeriesScope 한 함수다 — 태그·컨펌자 라우트가 **같은 함수**를
    //     부른다. 여기에만 두면 "제목은 전체에 반영되는데 태그는 이 회차만" 처럼 갈라진다.
    const seriesScopeSvc = require('../services/taskSeriesScope');
    const seriesScope = seriesScopeSvc.normalizeScope(req.body.series_scope);
    let seriesApplied = 0;
    if (seriesScope !== 'single') {
      //   #353 ⑤ — 중요도도 시리즈 전체에 전파한다. "이 정기업무가 중요하다" 는 회차가 아니라
      //   시리즈의 성질이다(제목·담당자와 같은 축).
      const propagate = {};
      for (const f of seriesScopeSvc.SERIES_CONTENT_FIELDS) if (updates[f] !== undefined) propagate[f] = updates[f];
      // 다른 회차의 범위를 좁히거나 등급을 올리면 그 회차들의 공유 링크도 끊는다(이 회차와 같은 규칙).
      if (require('../services/taskVisibility').patchRevokesShare(propagate)) {
        Object.assign(propagate, { share_token: null, shared_at: null, share_expires_at: null, share_password_hash: null });
      }
      if (Object.keys(propagate).length > 0) {
        const { ids } = await seriesScopeSvc.seriesTargetIds(task, seriesScope);
        const others = ids.filter((id) => id !== task.id);
        if (others.length) {
          // 마감 알림은 회차마다 마감일이 달라 «이 설정 몫» 을 회차별로 다시 정한다 — 한 행씩 저장해 모델 훅을 탄다.
          const reminderPatch = {};
          if (propagate.reminder_minutes !== undefined) { reminderPatch.reminder_minutes = propagate.reminder_minutes; reminderPatch.reminder_set_by = updates.reminder_set_by ?? null; delete propagate.reminder_minutes; }
          if (Object.keys(propagate).length) {
            seriesApplied = (await Task.update(propagate, {
              where: { business_id: businessId, id: { [Op.in]: others } },
            }))[0] || 0;
          }
          if (Object.keys(reminderPatch).length) {
            const rows = await Task.findAll({ where: { business_id: businessId, id: { [Op.in]: others } } });
            for (const r of rows) {
              // 마감일 없는 회차에는 켜지 않는다(설계 2 — 마감일 없이 알림 없음)
              const p = reminderPatch.reminder_minutes !== null && !r.due_date ? { reminder_minutes: null, reminder_set_by: null } : reminderPatch;
              await r.update(p);
            }
            seriesApplied = Math.max(seriesApplied, rows.length);
          }
        }
      }
    }

    // N+32 — 옵션 A 통합 동기: task status ↔ Focus session 자동 연결
    //   - in_progress 진입 (담당자 본인 + focus_enabled=true): 기존 활성 stop → 새 session active
    //   - in_progress 이탈 (담당자 본인): 활성 session 자동 stop (end_reason='status_change')
    // 사용자 의도: "진행 시작 누르면 단계이동 같이 움직여야지" (2중 구조 통합)
    if (updates.status !== undefined && updates.status !== prev.status && task.assignee_id === req.user.id) {
      try {
        const { FocusSession, User } = require('../models');
        const u = await User.findByPk(req.user.id, { attributes: ['focus_enabled'] });
        if (u && u.focus_enabled) {
          // ★ 화면의 [업무 시작] 은 /focus/start 로 이 업무 세션을 먼저 연 뒤 이 PUT 을 보낸다.
          //   이미 이 업무가 active 면 끊고 다시 만들지 않는다 — 시작 한 번에 길이 0 «전환» 행이
          //   하나씩 쌓였다(2026-10-27 Fable 설계 D).
          const liveSame = updates.status === 'in_progress' && prev.status !== 'in_progress'
            ? await FocusSession.findOne({ where: { user_id: req.user.id, task_id: task.id, state: 'active' }, attributes: ['id'] })
            : null;
          if (updates.status === 'in_progress' && prev.status !== 'in_progress' && !liveSame) {
            await FocusSession.update(
              { state: 'stopped', ended_at: new Date(), end_reason: 'switch' },
              { where: { user_id: req.user.id, state: { [Op.in]: ['active', 'paused'] } } }
            );
            await FocusSession.create({
              user_id: req.user.id,
              business_id: task.business_id,
              task_id: task.id,
              state: 'active',
              started_at: new Date(),
              last_activity_at: new Date(),
            });
          } else if (prev.status === 'in_progress' && updates.status !== 'in_progress') {
            await FocusSession.update(
              { state: 'stopped', ended_at: new Date(), end_reason: 'status_change' },
              { where: { user_id: req.user.id, task_id: task.id, state: { [Op.in]: ['active', 'paused'] } } }
            );
          }
        }
      } catch (e) {
        console.warn('[task PUT] focus auto sync failed:', e.message);
      }
    }

    // #208 — **업무가 진행중이면 그게 근무중이다.** 따로 출근을 누르게 하지 않는다.
    //   ★ 이 블록이 위 focus 블록과 분리돼 있어야 하는 이유:
    //     ① 근태는 Focus 기능과 무관하다. `focus_enabled=false` 인 사람도 출퇴근은 기록해야 하는데,
    //        위 게이트 안에 두면 그 사람은 업무를 시작해도 영영 '미출근' 으로 남는다.
    //     ② 이 경로는 FocusSession 을 직접 만들고 `/api/focus/start` 라우트를 거치지 않는다 —
    //        그 라우트에만 훅을 걸어두면 화면에서 진행 시작을 눌러도 근태가 모른다
    //        (운영 지적: "업무를 시작하고 진행중이면 근무중 아니야?", "서로 동기화가 안되고 있네").
    //   미출근·퇴근이면 근무중으로 찍는다(퇴근 뒤 다시 일을 시작해도 재출근 — attendanceTransition.autoClockInOnFocus 주석).
    if (updates.status === 'in_progress' && prev.status !== 'in_progress' && task.assignee_id === req.user.id) {
      await require('../services/attendanceTransition')
        .autoClockInOnFocus({ businessId: task.business_id, userId: req.user.id })
        .catch(() => null);
    }

    // 단계이동·주요 필드 변경 history 기록 (워크플로우 외 직접 PUT 도 추적)
    // ★ 2026-09-11 (Fable 게이트 경고 ①) — **일정(시작·마감) 변경은 행동 계층과 같은 함수**가 이력·알림을 남긴다.
    //   여태 여기는 마감이 바뀔 때만 이력을 적고 시작일만 바뀌면 아무것도 안 남겼다 — 일괄 수정
    //   (task_actions.updateSchedule)과 같은 "일정 변경" 이 문에 따라 원장에 남기도 하고 안 남기도 했다.
    //   판정은 **요청에 필드가 있었나가 아니라 값이 실제로 바뀌었나**. DATEONLY 는 문자열·Date 둘 다로
    //   오므로 비교 전에 dateOnlyOf 를 거친다(String().slice 는 Date 에서 "Sat Oct 1" 이 된다).
    const { dateOnlyOf } = require('../utils/dateOnly');
    const schedBefore = { start_date: dateOnlyOf(prev.start_date), due_date: dateOnlyOf(prev.due_date) };
    const schedAfter = { start_date: dateOnlyOf(task.start_date), due_date: dateOnlyOf(task.due_date) };
    const schedChange = (schedBefore.start_date !== schedAfter.start_date || schedBefore.due_date !== schedAfter.due_date)
      ? { before: schedBefore, after: schedAfter }
      : null;
    try {
      const actorId = req.user.id;
      const fmtDate = (d) => (d ? String(d).slice(0, 10) : '—');
      const events = [];
      if (updates.status !== undefined && updates.status !== prev.status) {
        events.push({ event_type: 'status_change', from_status: prev.status, to_status: updates.status });
      }
      if (updates.assignee_id !== undefined && updates.assignee_id !== prev.assignee_id) {
        // 이름으로 남긴다(id 원문 노출 금지, 2026-08-25) — 문구는 행동 계층 한 곳(reassign 도 같은 함수)
        events.push(await taskActions.assigneeChangeEvent(prev.assignee_id, updates.assignee_id));
      }
      // (일정 이력은 아래 schedChange — taskActions.logScheduleChange 가 남긴다)
      if (updates.title !== undefined && updates.title !== prev.title) {
        events.push({ event_type: 'title_change', note: `${prev.title} → ${updates.title}` });
      }
      // 프로젝트 이관 이력(이름)·반복 회차 동반은 행동 계층 한 곳(afterMove — move_task_to_project 도 같은 함수)
      if (moveFromProjectId !== undefined) {
        await taskActions.afterMove(task, moveFromProjectId, { actorUserId: actorId });
      }
      if (events.length > 0) {
        await Promise.all(events.map((e) => TaskStatusHistory.create({
          task_id: task.id, actor_user_id: actorId, ...e,
        })));
      }
      if (schedChange) await taskActions.logScheduleChange(task, actorFrom(req), schedChange);
    } catch (e) {
      // history 기록 실패는 전체 PUT 을 깨뜨리지 않도록 silent (로그만)
      console.warn('[task PUT] history record failed:', e.message);
    }

    // Socket.IO: project + business room 양쪽 broadcast
    // 토스터가 본인 관련자인지 정확히 판단하도록 reviewer_ids 도 payload 에 포함.
    // (Task.toJSON 은 raw 컬럼만이라 TaskReviewer 별도 조회)
    // actor_user_id — 액션을 수행한 사용자 ID. 토스터가 "본인 액션 알림 자기에게 표시" 차단용.
    const io = req.app.get('io');
    if (io) {
      // #277 — 표시명 포함 직렬화 단일 지점. 부가 필드(actor·reviewer)는 caller 가 얹는다.
      const { serializeTaskForBroadcast } = require('../services/taskBroadcast');
      const base = await serializeTaskForBroadcast(task.id, task.business_id);
      const payload = { ...(base || task.toJSON()), actor_user_id: req.user.id };
      try {
        const TaskReviewer = require('../models').TaskReviewer;
        const reviewers = await TaskReviewer.findAll({
          where: { task_id: task.id }, attributes: ['user_id'],
        });
        payload.reviewer_user_ids = reviewers.map(r => r.user_id);
      } catch { /* 실패해도 broadcast 자체는 진행 */ }
      require('../services/taskRoom').emitTask(io, 'task:updated', payload, { businessId: task.business_id, projectId: task.project_id }).catch((e) => console.warn('[emitTask]', e.message));   // 공개 범위 반영
      broadcastInboxRefresh(io, task.business_id, task.project_id, 'task_updated', task.id);
    }
    // 떠난 프로젝트 방에도 신호 — 그 목록에서 빠져야 한다(#463)
    if (moveFromProjectId !== undefined) taskActions.signalLeftProject(task, moveFromProjectId);

    // 알림: status 변경 / 담당자 변경에 따라 요청자/담당자/리뷰어에게 알림
    try {
      const { notify, notifyMany } = require('./notifications');
      const Business = require('../models').Business;
      const TaskReviewer = require('../models').TaskReviewer;
      const biz = await Business.findByPk(task.business_id, { attributes: ['name', 'brand_name'] });
      const wsName = biz?.brand_name || biz?.name || null;
      const taskLink = `${appUrl()}/tasks?task=${task.id}`;

      // 담당자 변경 → Cue 자동 실행(#81) + 새 담당자 알림(본인 지정이면 생략). reassign() 과 같은 함수.
      if (updates.assignee_id !== undefined && updates.assignee_id !== prev.assignee_id) {
        await taskActions.afterAssigneeChange({ task, prevAssigneeId: prev.assignee_id, actorUserId: req.user.id, cueInstruction: handoff.instruction });
      } else if (updates.priority_level === 'urgent' && prev.priority_level !== 'urgent') {
        // 미확인 요청을 긴급으로 올린 순간(전이) — 담당자에게 강조 알림. updateFields(AI·Cue)와 같은 함수.
        //   담당자도 같이 바뀌었으면 위 afterAssigneeChange 가 새 담당자에게 같은 알림을 보낸다.
        await require('../services/urgentTaskNotify').notifyUrgentRequest(task, { actorUserId: req.user.id, wsName });
      }
      // 운영 #279 — 기간(시작·마감) 변경 알림.
      //   담당자에게 기간 편집을 열었으므로, 발주자가 "내가 준 마감이 조용히 밀린" 상태를 겪으면 안 된다.
      //   ★ 2026-09-11 — 일괄 수정과 **같은 함수**(담당자 + 의뢰자, 바꾼 본인 제외). 여태 여기만
      //     "한 방향 한 사람" 이라, owner 가 바꾸면 의뢰자는 몰랐고 시작일 변경은 아무에게도 안 갔다.
      if (schedChange) taskActions.notifyScheduleChange(task, actorFrom(req), schedChange);
      // 상태 변경
      if (updates.status !== undefined && updates.status !== prev.status) {
        const newStatus = updates.status;
        // completed → 요청자/생성자에게
        if (newStatus === 'completed') {
          const requesterId = task.request_by_user_id || task.created_by;
          // 이어지는 업무 — 다음 담당자는 바통 알림 한 통만(docs/TASK_BATON_DESIGN.md §5-2)
          const batonTo = await require('../services/taskBaton/events').batonRecipientsOnDone(task.id);
          if (requesterId && requesterId !== req.user.id && !batonTo.has(Number(requesterId))) {
            notify({
              userId: requesterId, businessId: task.business_id, eventKind: 'task',
              titleSpec: { feature: 'task', action: 'task_completed', subject: `"${task.title}"` }, body: `"${task.title}"`,
              link: taskLink, ctaLabel: CTA.viewResult, workspaceName: wsName,
            }).catch((e) => console.warn('[notify completed]', e.message));
          }
          taskActions.notifyWatchersCompleted(task, req.user.id, wsName);   // 참조자에게도(행동 계층 complete 와 같은 함수)
        }
        // reviewing → 리뷰어 전체에게
        if (newStatus === 'reviewing') {
          const reviewers = await TaskReviewer.findAll({
            where: { task_id: task.id }, attributes: ['user_id'],
          });
          notifyMany({
            userIds: reviewers.map((r) => r.user_id), businessId: task.business_id, eventKind: 'task',
            titleSpec: { feature: 'task', action: 'task_review_request', subject: `"${task.title}"` }, body: tr(`"${task.title}" 검토를 요청받았습니다.`, `You were asked to review "${task.title}".`),
            link: taskLink, ctaLabel: CTA.review, workspaceName: wsName,
            excludeUserId: req.user.id,
          }).catch((e) => console.warn('[notify reviewing]', e.message));
        }
        // revision_requested → 담당자에게
        if (newStatus === 'revision_requested' && task.assignee_id && task.assignee_id !== req.user.id) {
          notify({
            userId: task.assignee_id, businessId: task.business_id, eventKind: 'task',
            titleSpec: { feature: 'task', action: 'task_revision', subject: `"${task.title}"` }, body: `"${task.title}"` ,
            link: taskLink, ctaLabel: CTA.startRevision, workspaceName: wsName,
          }).catch((e) => console.warn('[notify revision]', e.message));
        }
        // #206 보류 / 외부컨펌 / 해제 → 담당자 + 의뢰자 (§13. 드롭다운 경로도 알림이 나가야 한다)
        // #281 — 제목은 문자열이 아니라 행위 코드로 넘긴다. 수신자 언어 해석은 notify() 가 한다.
        const HOLD_ACTIONS = {
          on_hold: 'task_hold',
          external_review: 'task_external_review',
        };
        // 보류·외부컨펌에서 바로 취소하면 «해제» 가 아니다 — 취소 알림 하나만(아래 notifyCanceled)
        const holdAction = HOLD_ACTIONS[newStatus]
          || (newStatus !== 'canceled' && ['on_hold', 'external_review'].includes(prev.status)
            ? (prev.status === 'external_review' ? 'task_external_review_done' : 'task_resumed')
            : null);
        if (holdAction) {
          const audience = [...new Set(
            [task.assignee_id, task.request_by_user_id || task.created_by].filter(Boolean)
          )];
          notifyMany({
            userIds: audience, businessId: task.business_id, eventKind: 'task',
            titleSpec: { feature: 'task', action: holdAction, subject: `"${task.title}"` },
            body: task.hold_reason ? `"${task.title}" — ${task.hold_reason}` : `"${task.title}"`,
            // 보류 사유는 사람이 쓴 글이다 — 밖(푸시·메일)으로는 앞 40자만(2026-10-21, 댓글·채팅과 같은 규칙.
            //   옛 internal_only 는 «PlanQ 에서 내용을 확인하세요» 만 보냈다).
            previewPolicy: task.hold_reason ? 'excerpt' : undefined,
            link: taskLink, ctaLabel: CTA.viewTask, workspaceName: wsName,
            excludeUserId: req.user.id,
          }).catch((e) => console.warn('[notify hold]', e.message));
        }
        // 취소 → 담당자 + 의뢰자(+ 라운드 중 컨펌자) — 행동 계층 cancel()·AI cancel_task 와 같은 함수(#463)
        if (newStatus === 'canceled') {
          await taskActions.notifyCanceled(task, actorFrom(req), { fromStatus: prev.status, wsName });
        }
      }
    } catch (e) { console.warn('[task PUT notify outer]', e.message); }

    // series_applied — 프론트가 "N개 회차에 반영됨" 을 사용자에게 보여줄 수 있게 (조용한 전파 금지).
    //   series_rule_reset — 반복 주기를 바꿔서 **비운** 미착수 회차 수(새 규칙으로 다시 생성된다).
    const taskDiff = auditDiff(taskBefore, task.get({ plain: true }), Object.keys(updates).filter((k) => !['status', 'completed_at', 'title', 'due_date', 'start_date', 'review_round', 'actual_source'].includes(k)), { nameOnly: ['description', 'body', 'hold_reason'] });
    if (taskDiff) logAudit(req, { action: 'task.update', targetType: 'task', targetId: task.id, businessId: task.business_id, ...taskDiff });
    return successResponse(res, {
      ...task.toJSON(),
      series_applied: seriesApplied,
      series_rule_reset: seriesRuleApplied,
      client_hidden: clientHidden,
    });
  } catch (err) { next(err); }
});

// ============================================
// DELETE /:businessId/:id — 업무 삭제
// 권한: platform_admin, 워크스페이스 owner, 또는 본인(created_by/assignee_id/request_by_user_id) 중 하나
// ============================================
router.delete('/by-business/:businessId/:id', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const userId = req.user.id;
    const task = await Task.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!task) return errorResponse(res, 'task_not_found', 404);
    // 볼 수 없는 업무는 지울 수도 없다(owner/admin 도 남의 «나만 보기» — 문서 D2 와 같은 선).
    if (!(await canAccessTask(userId, task))) return errorResponse(res, 'task_not_found', 404);

    // 사이클 N+5 — PERMISSION_MATRIX §5.7 정책 강화:
    //   admin / owner = 항상 삭제 가능
    //   작성자 = 댓글·이력 0건일 때만 (실수 정정용 안전핀)
    //   담당자·요청자만으로는 삭제 불가 — task 발주 후 임의 삭제 차단
    const isPlatformAdmin = req.user.platform_role === 'platform_admin';
    let isOwner = false;
    if (!isPlatformAdmin) {
      const bm = await BusinessMember.findOne({ where: { user_id: userId, business_id: businessId } });
      if (!bm) return errorResponse(res, 'forbidden', 403);
      // N+93 — admin 도 삭제 가능 (CLAUDE.md §5.7 "DELETE task → owner/admin"). 옛 코드는 owner 만 봐서 admin 차단됨.
      isOwner = bm.role === 'owner' || bm.role === 'admin';
      // 운영 #14 — BusinessMember.role 이 'owner' 로 안 박혀있어도 businesses.owner_id 본인이면 owner 로 인정.
      if (!isOwner) {
        const biz = await Business.findByPk(businessId, { attributes: ['owner_id'] });
        if (biz && biz.owner_id === userId) isOwner = true;
      }
    }
    // 반복 업무 «이 업무와 이후 모두»(series_scope=future) — 같이 지울 뒤 미착수 회차. 권한은 회차마다 같은 선으로 본다.
    const seriesDel = require('../services/taskSeriesDelete');
    const seriesScope = seriesDel.normalizeDeleteScope(req.query.series_scope || (req.body && req.body.series_scope));
    const extraTasks = await Task.findAll({ where: { id: { [Op.in]: await seriesDel.seriesDeleteExtras(task, seriesScope) }, business_id: businessId } });
    for (const x of [task, ...extraTasks]) {
      if (x !== task && !(await canAccessTask(userId, x))) return errorResponse(res, 'task_not_found', 404);
      if (isPlatformAdmin || isOwner) continue;
      // 작성자 본인이 만든 task — "타인의 관여" 가 없을 때만 삭제 허용 (실수 정정용 안전핀).
      if (x.created_by !== userId) return errorResponse(res, 'forbidden_delete — only workspace owner or task creator (untouched task) can delete', 403);
      // 운영 #14 — 작성자 본인이 만든 status_history(자동 누적)·본인 댓글은 잠금 사유에서 제외.
      // 타인(다른 user)이 댓글·리뷰어·상태변경으로 관여한 경우에만 차단 → 책임선 보호는 유지하면서
      // 본인만 만진 test task 정리 가능.
      const [cmtCnt, histCnt, revCnt] = await Promise.all([
        TaskComment.count({ where: { task_id: x.id, user_id: { [Op.ne]: userId } } }),
        TaskStatusHistory.count({ where: { task_id: x.id, actor_user_id: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: userId }] } } }),
        TaskReviewer.count({ where: { task_id: x.id, user_id: { [Op.ne]: userId } } }),
      ]);
      if (cmtCnt > 0 || histCnt > 0 || revCnt > 0) {
        return errorResponse(res, 'forbidden_delete — task has activity (comments/history/reviewers). Ask workspace owner.', 403);
      }
    }

    const meta = { id: Number(req.params.id), project_id: task.project_id, business_id: task.business_id };

    // TaskReviewer/TaskAttachment/TaskStatusHistory 는 FK onDelete: CASCADE 설정됨.
    // TaskComment · TaskDailyProgress 는 cascade 없음 → 수동 삭제 + 원자화.
    //
    // 정기업무: tasks.recurrence_parent_id FK 는 RESTRICT. 시리즈 정리(부모의 규칙 넘기기·반복 끝내기)는
    //   services/taskSeriesDelete 한 곳 — 남은 자식은 detach(독립 업무로 보존).
    const io = req.app.get('io');
    await seriesDel.ensureHeir(task, seriesScope, io);
    // Cue 에이전트 일감 멈춤 — 실삭제 뒤에는 FK SET NULL 로 일감을 찾을 수 없다(docs/cue-agent §2-1 · env 없으면 조회 0)
    for (const x of [task, ...extraTasks]) await require('../services/cueAgent/hooks').onTaskDeleting(x.id, req.user.id);
    const { sequelize } = require('../config/database');
    const t = await sequelize.transaction();
    let heirId = null;
    try {
      heirId = (await seriesDel.prepareSeriesDelete(task, seriesScope, t)).heir_id;
      for (const x of [task, ...extraTasks]) {
        await Task.update({ recurrence_parent_id: null }, { where: { recurrence_parent_id: x.id }, transaction: t });
        // 운영 #14 — documents.task_id 는 ON DELETE NO ACTION(RESTRICT). 연결 문서가 있으면 task.destroy 가
        //   FK 제약으로 실패(500) → 사용자 "삭제 안 됨". task_id = null 로 detach 하여 문서는 독립 자료로 보존.
        const { Document } = require('../models');
        await Document.update({ task_id: null }, { where: { task_id: x.id }, transaction: t });
        await TaskComment.destroy({ where: { task_id: x.id }, transaction: t });
        await TaskDailyProgress.destroy({ where: { task_id: x.id }, transaction: t });
        await x.destroy({ transaction: t });
      }
      await t.commit();
    } catch (e) { await t.rollback(); throw e; }

    // Socket.IO
    for (const x of [task, ...extraTasks]) {
      const m = { id: x.id, project_id: x.project_id, business_id: x.business_id };
      if (io) {
        if (m.project_id) require('../services/projectRoom').emitProject(io, m.project_id, 'task:deleted', m);
        io.to(`business:${m.business_id}`).emit('task:deleted', m);
      }
      require('../services/auditService').logAudit(req, { action: 'task.delete', targetType: 'task', targetId: m.id, businessId: m.business_id, oldValue: { title: x.title, project_id: m.project_id ?? null, ...(x !== task ? { series_of: task.id } : {}) } }); // 감사 — 되돌릴 수 없다(history 는 행과 함께 사라진다)
    }
    if (io) {
      // 규칙을 이어받은 회차 · 반복을 끝낸 부모도 화면이 다시 읽게 한다(반복 표시가 바뀐다).
      const touched = heirId || (task.recurrence_parent_id && Number(task.recurrence_parent_id));
      if (touched) {
        const base = await require('../services/taskBroadcast').serializeTaskForBroadcast(touched, meta.business_id);
        if (base) require('../services/taskRoom').emitTask(io, 'task:updated', { ...base, actor_user_id: userId }, { businessId: meta.business_id, projectId: base.project_id }).catch((e) => console.warn('[emitTask]', e.message));
      }
      broadcastInboxRefresh(io, meta.business_id, meta.project_id, 'task_deleted', meta.id);
    }
    return successResponse(res, { id: meta.id, deleted: true, series_deleted: extraTasks.map((x) => x.id), series_heir_id: heirId });
  } catch (err) { next(err); }
});

// ============================================
// ============================================
// POST /api/tasks/:id/copy — 업무 복제 (메타 deep clone, history/comments 제외)
// body: { } 또는 { project_id?, after_priority_order? }
// ============================================
router.post('/:id/copy', authenticateToken, async (req, res, next) => {
  try {
    const src = await Task.findByPk(req.params.id);
    if (!src) return errorResponse(res, 'not_found', 404);

    if (!(await assertBusinessAccess(req.user.id, src.business_id, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // ★ 복사 = 읽기 + 쓰기(CLAUDE.md «복사(복제)» 계약): 읽을 수 있어야 하고, 만드는 것은 멤버만.
    //   전에는 워크스페이스 접근만 봐서 고객이 임의 업무 id 로 복사해 원본의 설명·결과물을 받아 갔다(2026-09-27 점검).
    {
      const cscope = await getUserScope(req.user.id, src.business_id, req.user.platform_role);
      if (!isMemberOrAbove(cscope)) return errorResponse(res, 'forbidden', 403);
      if (!(await canAccessTask(req.user.id, src, cscope))) return errorResponse(res, 'not_found', 404);
    }

    // 복제 제목 — "원제목 (복사)"
    const copyTitle = src.title + ' (복사)';

    // ★ 2026-10-29 (Irene «복사가 안돼. 바로 아래 추가되어야지» · «그룹에 들어가있는 채로 그대로 아래에 복사 안되고 그룹없음으로»)
    //   N+63 의 «담당자랑 날짜 리셋» 을 되돌렸다. 리셋하면 복사본이 ①내 업무(이번 주) 목록 조건에서 빠져 **아예 안 보이고**
    //   ②프로젝트 목록(시작일 정렬)에선 빈 날짜라 맨 뒤로 가고 ③추진과제(workstream)도 빠져 «그룹 없음» 에 들어갔다.
    //   원본 바로 아래에 같은 자리로 생겨야 «복사» 다 — 담당자·날짜·계획 주·추진과제를 그대로 가져온다.
    //   진행 상태·진행률·실제 시간·완료 시각·주간 순위(priority_order — 쓰기 경로는 task_priority.js 하나)는 처음부터.
    const copy = await Task.create({
      business_id: src.business_id,
      project_id: src.project_id,
      workstream_id: src.workstream_id,
      title: copyTitle.slice(0, 200),
      description: src.description,
      body: src.body,
      assignee_id: src.assignee_id,
      due_date: src.due_date,
      start_date: src.start_date,
      estimated_hours: src.estimated_hours,
      category: src.category,
      conversation_id: src.conversation_id,
      // 공개 범위·보안등급은 승계한다(넓히지 않는다 — 문서 복사 계약). 공유 토큰은 따라가지 않는다.
      vlevel: src.vlevel, target_member_ids: src.target_member_ids, security_level: src.security_level,
      // 마감 알림 — 마감일을 복사하므로 설정도 따라간다. 켠 사람 = 복사한 사람 · 발송 몫은 모델 훅.
      reminder_minutes: src.due_date ? (src.reminder_minutes ?? null) : null,
      reminder_set_by: src.due_date && src.reminder_minutes != null ? req.user.id : null,
      planned_week_start: src.planned_week_start,
      created_by: req.user.id,
      source: 'manual',
      // 새 task — 진행/완료 상태는 처음부터
      status: 'not_started',
      progress_percent: 0,
      actual_hours: null,
      completed_at: null,
    });
    const outK = require('../services/taskOutputKinds'); await outK.copyLinks(src.id, copy.id, undefined, { withUrl: true });   // 산출물·링크 따라간다(body 와 같은 복사 계약 · 설계 §12)
    const [{ output_kinds: copiedOutputs }] = await outK.attachOutputKindsTo([{ id: copy.id }], src.business_id);

    const full = await Task.findByPk(copy.id, {
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
        { model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false },
      ],
    });

    // socket emit
    const io = req.app.get('io');
    if (io) {
      // #277 — include 만 하고 표시명 헬퍼를 빼면 계정명이 실린다. 이미 조회된 인스턴스라
      //   추가 쿼리 없이 표시명만 입힌다(serializeLoadedTasks).
      const { serializeLoadedTasks } = require('../services/taskBroadcast');
      const [baseJson] = await serializeLoadedTasks([full], src.business_id);
      const payload = { ...(baseJson || full.toJSON()), output_kinds: copiedOutputs, actor_user_id: req.user.id };
      require('../services/taskRoom').emitTask(io, 'task:new', payload, { businessId: src.business_id, projectId: src.project_id }).catch((e) => console.warn('[emitTask]', e.message));   // 공개 범위 반영
      broadcastInboxRefresh(io, src.business_id, src.project_id, 'task_copy', full.id);
    }

    // ★ 2026-09-22 — 복사도 **원장에 남긴다.** 문서 복사(`post.duplicate`)는 남기는데 여기만 빠져 있어,
    //   "이 업무가 어디서 왔는지" 를 추적할 수 없었다. 같은 기능이면 같은 흔적을 남긴다.
    require('../services/auditService').logAudit(req, {
      action: 'task.duplicate',
      targetType: 'task',
      targetId: copy.id,
      businessId: copy.business_id,
      newValue: { from_task_id: src.id, title: copy.title, project_id: copy.project_id },
    });
    return successResponse(res, { ...full.toJSON(), output_kinds: copiedOutputs }, 'copied', 201);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/:id/detail — 업무 상세 (댓글 포함)
// ============================================
router.get('/:id/detail', authenticateToken, async (req, res, next) => {
  try {
    const { TaskAttachment } = require('../models');
    const task = await Task.findByPk(req.params.id, {
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
        { model: User, as: 'creator', attributes: ['id', 'name', 'name_localized'], required: false },
        { model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false },
        {
          model: TaskComment, as: 'comments', required: false,
          include: [
            { model: User, as: 'author', attributes: ['id', 'name'] },
            { model: TaskAttachment, as: 'attachments', required: false, include: [{ model: User, as: 'uploader', attributes: ['id', 'name'] }] },
          ],
        },
        { model: TaskDailyProgress, as: 'daily_progress', required: false },
      ],
      order: [
        [{ model: TaskComment, as: 'comments' }, 'createdAt', 'ASC'],
        [{ model: TaskDailyProgress, as: 'daily_progress' }, 'snapshot_date', 'ASC'],
      ],
    });
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
    if (!(await canAccessTask(req.user.id, task, scope))) {
      return errorResponse(res, 'task_not_found', 404);   // 볼 수 없으면 없는 것과 같다(존재를 말하지 않는다 — 2026-10-12 공개 범위)
    }
    // Client 는 internal/personal 댓글 제외
    let json = task.toJSON();
    // N+34 — assignee/creator/requester 이름 워크스페이스 표시명으로 덮어쓰기
    await applyMemberDisplayNameOne(json, task.business_id, ['assignee', 'creator', 'requester']);
    // #87 — 댓글 작성자도 워크스페이스 표시명으로 (업무 상세 본문)
    if (Array.isArray(json.comments)) {
      await applyMemberDisplayName(json.comments, task.business_id, ['author']);
      // 확인 요청·승인·수정 요청과 함께 남긴 댓글 표시(services/taskCommentContext 한 곳)
      await annotateCommentContext(json.comments);
    }
    // latest_estimation_source 명시 노출 — drawer 가 회색 분기 표시하려면 필요 (사이클 N+6)
    try {
      const { TaskEstimation } = require('../models');
      const lastEst = await TaskEstimation.findOne({
        where: { task_id: task.id }, order: [['id', 'DESC']], attributes: ['source'],
      });
      json.latest_estimation_source = lastEst ? lastEst.source : null;
    } catch { json.latest_estimation_source = null; }

    // ─── 사이클 P8.1 — Cue 결과 메타 (출처 resolve + 최근 실행 이벤트) ───
    //   2026-12-20 — Cue 가 진행하지 못한 업무(권한 거부는 cue_kind 를 세우기 전에 끝난다)도 패널이 떠야 사유가 보인다.
    //   고객 응답에서는 utils/taskClientView 가 cue_meta 를 통째로 걷어낸다.
    if (task.cue_kind || await isCueAssigned(task)) {
      json.cue_meta = await buildCueMeta(task, req.user.id);
    }

    // ─── #90 — 자동추출 업무의 원본(출처) 링크 resolve (대화/메일) ───
    // 채팅·메일에서 자동추출된 업무가 어디서 왔는지 돌아갈 수 있게 라벨+라우트 제공.
    // 고객에게는 내부 라우트 노출 안 함 (serializeTaskForClient 이전이지만 isClient 가드).
    if (!scope.isClient) {
      json.source_ref = await buildSourceRef(task, req.user.id);
      json.received_source = await require('../services/taskSource').sourceForDetail(task, req.user.id, scope);   // 붙여 넣은 부탁의 원문 — 직원 상세에만
      json.pending_assign = await require('../services/taskPendingAssign').forTask(task);   // 초대 수락을 기다리는 사람 — 직원 상세에만
      json.project_workstreams = await require('../services/taskDetailWorkstreams').forTask(task, req.user.id);   // 추진과제 칸 — 직원 상세에만
      // 이어지는 업무 — 칩 값·앞/다음 수(흐름 줄은 GET /:id/baton 이 따로 그린다)
      await require('../services/taskBaton/state').attachBatonStates([json], { businessId: task.business_id, viewer: { userId: req.user.id, platformRole: req.user.platform_role } });
    }

    // #250 ③청크 — 업무 태그. **드로어의 유일한 데이터 소스가 이 라우트다.**
    //   여기서 tags 를 안 실으면 드로어가 빈 배열을 들고 시작해, 사용자가 태그 하나를 "추가" 하는
    //   순간 PUT tag_ids 가 기존 태그를 빼고 나가 **소리없이 삭제**된다(Fable 실증 F1 — 데이터 손실).
    //   client 는 바로 아래 serializeTaskForClient 가 BLOCKED_FIELDS 로 tags 를 걷어낸다.
    await require('./task_tags').attachTagsTo([json], task.business_id);
    // 산출물 — 고객에게도 싣는다(요청 명세 성격, docs/TASK_DELIVERABLES_DESIGN.md §4). 빼면 교체 PUT 이 기존 것을 지운다(F1 과 같음).
    await require('../services/taskOutputKinds').attachOutputKindsTo([json], task.business_id);

    // 회차(인스턴스)는 **자기 규칙이 없다** — 규칙은 시리즈 부모의 것이다.
    //   그래서 회차 상세만 보면 반복 설정을 화면에 그릴 수가 없었고, 그 때문에 편집 UI 자체가
    //   부모에서만 열려 있었다(Irene: "처음 업무에서만 수정되는 것 같은데").
    //   여기서 시리즈 규칙과 첫 회차일을 같이 내려 회차에서도 같은 UI 를 그린다.
    if (task.recurrence_parent_id) {
      const parent = await Task.findOne({
        where: { id: task.recurrence_parent_id, business_id: task.business_id },
        attributes: ['id', 'recurrence_rule', 'due_date', 'miss_policy'],
      });
      if (parent) {
        json.series_recurrence_rule = parent.recurrence_rule || null;
        json.series_due_date = parent.due_date || null;
        json.series_miss_policy = parent.miss_policy || null;
      }
    }

    // #466 — 내가 이번 라운드 컨펌자이고 이미 댓글로 고칠 점을 적었으면, 수정 요청 사유를 비워도 된다.
    //   화면은 이 값만 보고 버튼을 켠다(술어는 서버 taskCommentContext.findRevisionRef 한 곳).
    json.my_revision_ref_comment_id = null;
    if (task.status === 'reviewing' || task.status === 'revision_requested') {
      const me = await TaskReviewer.findOne({ where: { task_id: task.id, user_id: req.user.id }, attributes: ['state', 'is_client'] });
      if (me && me.state === 'pending') {
        const { findRevisionRef } = require('../services/taskCommentContext');
        const ref = await findRevisionRef({ taskId: task.id, reviewerUserId: req.user.id, clientReviewer: !!me.is_client });
        json.my_revision_ref_comment_id = ref ? ref.id : null;
      }
    }

    // 보안등급 일반 밖 업무 — 이름이 박혀 계속 보는 고객(요청자·컨펌자·담당자·작성자)을 멤버 화면이 말한다(2026-12-01 §3.2)
    if (!scope.isClient && task.security_level && task.security_level !== 'general') {
      try {
        const named = [...(await require('../services/clientTaskReach').liveNamedUserIds(task))];   // 프로젝트에서 빠진 고객은 이제 못 본다(D98)
        const { BusinessMember: BM2, User: U2 } = require('../models');
        const staff = named.length ? new Set((await BM2.findAll({ where: { business_id: task.business_id, user_id: named, removed_at: null }, attributes: ['user_id'] })).map((m) => Number(m.user_id))) : new Set();
        const clientIds = named.filter((id) => !staff.has(id));
        // 이름은 워크스페이스 고객 표시명이 먼저(계정 이름을 그대로 내보내지 않는다 — security-detail «사람 이름은 워크스페이스 표시명»)
        const { Client: C2 } = require('../models');
        const crow = clientIds.length ? await C2.findAll({ where: { business_id: task.business_id, user_id: clientIds }, attributes: ['user_id', 'display_name', 'company_name'] }) : [];
        const cname = new Map(crow.map((c) => [Number(c.user_id), c.display_name || c.company_name]));
        const users = clientIds.length ? await U2.findAll({ where: { id: clientIds }, attributes: ['id', 'name'] }) : [];
        json.named_clients = users.map((u) => ({ user_id: u.id, name: cname.get(Number(u.id)) || u.name }));
      } catch (e) { json.named_clients = []; }
    }

    // §8.5 — 고객에겐 내부 운영 데이터(공수 시간·예측 출처·일별 스냅샷·Cue 메타) 제거 + shared 댓글만
    if (scope.isClient) json = serializeTaskForClient(json);

    // 업무 열람 시 해당 업무의 안 읽은 알림 읽음 처리 → 리스트 뱃지 해제 + 좌측 종 동기화 (운영 #5)
    try {
      const { Notification } = require('../models');
      const [n] = await Notification.update(
        { read_at: new Date() },
        { where: { user_id: req.user.id, entity_type: 'task', entity_id: task.id, read_at: null } },
      );
      if (n > 0) {
        const io = req.app.get('io');
        if (io) io.to(`user:${req.user.id}`).emit('notification:refresh');
      }
    } catch (e) { /* 부가 — 실패해도 상세는 정상 */ }

    return successResponse(res, json);
  } catch (err) { next(err); }
});

async function isCueAssigned(task) {
  if (!task.assignee_id) return false;
  const biz = await Business.findByPk(task.business_id, { attributes: ['cue_user_id'] }).catch(() => null);
  return !!biz?.cue_user_id && Number(biz.cue_user_id) === Number(task.assignee_id);
}

// ─── 헬퍼: Cue task 메타 빌드 (cue_kind 가 있거나 담당이 Cue 일 때) ───
//  - sources: cue_context_ref 안의 ID 들을 라벨/링크로 resolve
//  - last_event: AuditLog 최근 cue.task_* 이벤트
const CUE_EVENT_ACTIONS = ['cue.task_executed', 'cue.task_failed', 'cue.task_skipped', 'cue.task_denied', 'cue.task_skipped_limit', 'cue.task_transition_blocked'];
function cueEventView(log) {
  const { groupOf, safeReasonCode } = require('../services/cueTaskNotice');
  let v = log.new_value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  let reason = null;
  if (log.action === 'cue.task_failed') reason = 'execution_failed';
  else if (log.action === 'cue.task_skipped_limit') reason = 'usage_limit_exceeded';
  else if (log.action !== 'cue.task_executed') reason = (v && typeof v.reason === 'string') ? v.reason : null;
  return {
    action: log.action,
    at: log.created_at,
    reason_code: reason ? safeReasonCode(reason) : null,
    group: reason ? groupOf(reason) : null,
  };
}
async function buildCueMeta(task, viewerId) {
  const { Conversation, Post, KbDocument, AuditLog } = require('../models');
  const ref = task.cue_context_ref || {};
  const sources = [];

  if (ref.conversation_id) {
    const conv = await Conversation.findByPk(ref.conversation_id, {
      attributes: ['id', 'title', 'business_id', 'project_id', 'client_id', 'channel_type'],
    }).catch(() => null);
    // 보는 사람이 그 방을 볼 수 있을 때만 출처로 싣는다 — 사적 대화방 제목이 업무로 새지 않게(2026-10-09 D3).
    if (conv && conv.business_id === task.business_id
        && (!viewerId || await require('../middleware/access_scope').canAccessConversation(viewerId, conv))) {
      sources.push({ type: 'conversation', id: conv.id, label: conv.title || `chat ${conv.id}` });
    }
  }
  if (Array.isArray(ref.post_ids) && ref.post_ids.length) {
    const posts = await Post.findAll({
      where: { id: ref.post_ids, business_id: task.business_id },
      attributes: ['id', 'title'],
    }).catch(() => []);
    posts.forEach(p => sources.push({ type: 'post', id: p.id, label: p.title || `post ${p.id}` }));
  }
  if (Array.isArray(ref.kb_doc_ids) && ref.kb_doc_ids.length) {
    const docs = await KbDocument.findAll({
      where: { id: ref.kb_doc_ids, business_id: task.business_id },
      attributes: ['id', 'title'],
    }).catch(() => []);
    docs.forEach(d => sources.push({ type: 'kb_document', id: d.id, label: d.title || `doc ${d.id}` }));
  }
  if (ref.meeting_id) {
    // Q Note 는 별도 Python 서비스 — id 만 노출
    sources.push({ type: 'meeting', id: ref.meeting_id, label: `meeting ${ref.meeting_id}` });
  }

  const lastLog = await AuditLog.findOne({
    where: {
      target_type: 'Task',
      target_id: task.id,
      action: { [Op.in]: CUE_EVENT_ACTIONS },
    },
    order: [['created_at', 'DESC'], ['id', 'DESC']],
    attributes: ['action', 'new_value', 'created_at'],
  }).catch(() => null);

  return {
    kind: task.cue_kind,
    context_ref: ref,
    sources,
    // ★ detail 원문(new_value)을 내보내지 않는다 — cue.task_failed 의 error 는 서버 예외 문장이다(2026-12-20 Fable).
    //   사유 코드는 화이트리스트(services/cueTaskNotice.GROUPS)만, 묶음은 늘 — 화면은 묶음 키로 문구를 고른다.
    last_event: lastLog ? cueEventView(lastLog) : null,
  };
}

// ─── 헬퍼: #90 원본 출처 링크 빌드 (대화/메일/노트) ───
//  자동추출 업무가 어느 대화·메일에서 왔는지 라벨+상대경로 라우트로 반환.
//  business 격리 — 다른 워크스페이스 자원이면 null.
async function buildSourceRef(task, viewerId) {
  try {
    const { Conversation, EmailThread } = require('../models');
    if (task.email_thread_id) {
      const th = await EmailThread.findByPk(task.email_thread_id, { attributes: ['id', 'subject', 'business_id', 'account_id'] }).catch(() => null);
      // 메일 제목은 그 메일함을 볼 수 있는 사람에게만(대화 갈래의 canAccessConversation 과 같은 자리 — 2026-12-19 Fable 게이트 FAIL 차단 2)
      const mailOk = th && (!viewerId || await (async () => {
        const acc = await require('../models').EmailAccount.findByPk(th.account_id, { attributes: ['id', 'business_id', 'owner_user_id', 'viewer_mode'], raw: true });
        return !!acc && acc.business_id === task.business_id && require('../services/mailViewers').canViewAccount(acc, viewerId);
      })());
      if (th && th.business_id === task.business_id && mailOk) {
        return { type: 'email', id: th.id, label: th.subject || `mail ${th.id}`, route: `/mail?thread=${th.id}` };
      }
    }
    if (task.conversation_id) {
      const conv = await Conversation.findByPk(task.conversation_id, { attributes: ['id', 'title', 'business_id', 'project_id', 'client_id', 'channel_type'] }).catch(() => null);
      if (conv && conv.business_id === task.business_id
          && (!viewerId || await require('../middleware/access_scope').canAccessConversation(viewerId, conv))) {
        return { type: 'conversation', id: conv.id, label: conv.title || `chat ${conv.id}`, route: `/talk/${conv.id}` };
      }
    }
    if (task.qnote_session_id) {
      // Q Note 는 별도 서비스 — id 만 노출 (라우트 없음, 라벨만)
      return { type: 'meeting', id: task.qnote_session_id, label: `Q Note #${task.qnote_session_id}`, route: null };
    }
  } catch { /* best-effort — 실패해도 상세는 정상 */ }
  return null;
}

// ============================================
// POST /api/tasks/:id/cue/rerun — Cue 자동실행 재실행
// ============================================
router.post('/:id/cue/rerun', authenticateToken, async (req, res, next) => { // audit-exempt: 감사는 executeForTask(services/cue_task_executor.js) 가 쓴다(cue.task_executed/failed)
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    // 2026-12-20 — 권한 거부로 cue_kind 가 비어 있는 업무도 요청자를 고친 뒤 다시 실행할 수 있게: 판정은 «담당이 Cue 인가»
    if (!task.cue_kind && !(await isCueAssigned(task))) return errorResponse(res, 'not_a_cue_task', 400);

    // 워크스페이스 멤버 이상만 재실행 가능 (Cue 결과는 내부 작업)
    const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
    if (!(scope.isPlatformAdmin || scope.isOwner || scope.isAdmin || scope.isMember)) {   // isAdmin — 관리자 403 구멍(2026-12-07)
      return errorResponse(res, 'forbidden', 403);
    }

    const { executeForTask } = require('../services/cue_task_executor');
    // silent — 화면이 422 사유를 바로 보여 주므로 진행 못 함 알림은 내지 않는다(감사·패널은 남는다)
    const result = await executeForTask(task.id, { triggeredBy: req.user.id, silent: true });
    if (!result.ok) {
      // 사유 코드(화이트리스트)와 묶음을 같이 — 화면이 묶음 키로 문구를 고른다(err.message 는 싣지 않는다)
      const { groupOf, safeReasonCode } = require('../services/cueTaskNotice');
      const reason = result.reason || 'execution_failed';
      return res.status(422).json({ success: false, message: safeReasonCode(reason) || 'cue_execution_failed', reason_code: safeReasonCode(reason), group: groupOf(reason) });
    }
    const refreshed = await Task.findByPk(task.id);
    const json = refreshed.toJSON();
    json.cue_meta = await buildCueMeta(refreshed, req.user.id);
    return successResponse(res, json);
  } catch (err) { next(err); }
});

// ============================================
// POST /api/tasks/:id/comments — 댓글 추가
// ============================================
router.post('/:id/comments', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    // 댓글 생성·알림·Cue 재실행은 행동 계층이 소유한다 (services/actions/task_actions.js).
    const result = await taskActions.createComment(actorFrom(req), task, {
      content: req.body?.content,
      visibility: req.body?.visibility,
    });
    if (!result.ok) return errorResponse(res, result.code, result.http || 400);
    logAudit(req, { action: 'task_comment.create', targetType: 'task_comment', targetId: result.data.id, businessId: task.business_id, newValue: { task_id: task.id, visibility: result.data.visibility } }); // 본문은 싣지 않는다
    return successResponse(res, result.data);
  } catch (err) { next(err); }
});

// ============================================
// PUT /api/tasks/:id/comments/:commentId — 본인 댓글 편집
// 정책: 본인만 (workspace owner / platform_admin 도 X). 다른 사람 발화 위변조 차단.
// ============================================
router.put('/:id/comments/:commentId', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const comment = await TaskComment.findOne({ where: { id: req.params.commentId, task_id: task.id } });
    if (!comment) return errorResponse(res, 'comment_not_found', 404);
    if (comment.user_id !== req.user.id) {
      return errorResponse(res, 'only_author_can_edit', 403);
    }
    // 쓴 사람이어도 **지금 그 업무를 볼 수 있어야** 한다 — 내보낸 멤버·연결이 끊긴 고객이 옛 댓글을
    //   고치거나 지우던 구멍(2026-10-09 보안점검).
    if (!(await canAccessTask(req.user.id, task))) return errorResponse(res, 'task_not_found', 404);
    const { content } = req.body || {};
    if (!content || !String(content).trim()) return errorResponse(res, 'content_required', 400);
    const prevContent = comment.content;
    await comment.update({ content: String(content).trim() });
    if (prevContent !== comment.content) logAudit(req, { action: 'task_comment.update', targetType: 'task_comment', targetId: comment.id, businessId: task.business_id, newValue: { task_id: task.id, changed: ['content'] } });
    const full = await TaskComment.findByPk(comment.id, {
      include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
    });
    // #87 — 댓글 작성자 워크스페이스 표시명으로 (emit·return 동일)
    // 시각 이름은 조회와 같게 (utils/rowTimestamps.js) — 편집 응답으로 갈아끼워도 정렬이 안 튀게
    const fullJson = serializeTaskComment(full);
    await applyMemberDisplayName([fullJson], task.business_id, ['author']);
    const io = req.app.get('io');
    if (io) io.to(`task:${task.id}`).emit('comment:updated', fullJson);
    return successResponse(res, fullJson);
  } catch (err) { next(err); }
});

// ============================================
// DELETE /api/tasks/:id/comments/:commentId — 본인 댓글 삭제
// 정책: 본인만. 작성 직후 실수 정리. 분쟁 시 owner 가 별도 admin 도구로 처리.
// ============================================
router.delete('/:id/comments/:commentId', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const comment = await TaskComment.findOne({ where: { id: req.params.commentId, task_id: task.id } });
    if (!comment) return errorResponse(res, 'comment_not_found', 404);
    if (comment.user_id !== req.user.id) {
      return errorResponse(res, 'only_author_can_delete', 403);
    }
    // 쓴 사람이어도 **지금 그 업무를 볼 수 있어야** 한다 — 내보낸 멤버·연결이 끊긴 고객이 옛 댓글을
    //   고치거나 지우던 구멍(2026-10-09 보안점검).
    if (!(await canAccessTask(req.user.id, task))) return errorResponse(res, 'task_not_found', 404);
    await comment.destroy();
    logAudit(req, { action: 'task_comment.delete', targetType: 'task_comment', targetId: comment.id, businessId: task.business_id, oldValue: { task_id: task.id, visibility: comment.visibility } });
    const io = req.app.get('io');
    if (io) io.to(`task:${task.id}`).emit('comment:deleted', { id: Number(req.params.commentId), task_id: task.id });
    return successResponse(res, { deleted: true });
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/requested-comments — 내가 요청한 업무들의 최신 댓글
// ============================================
// ============================================
// GET /api/tasks/context — 대화·메일·프로젝트 컨텍스트의 업무 3분류
//   ?business_id= & (project_id | conversation_id | email_thread_id) & limit=8
//
// Q Talk 우측 패널 / Q Mail 맥락 패널이 같은 데이터를 본다 (두 화면 = 하나의 작업대).
// "업무를 추가했으면 그 자리에서 리스트도 보여야 한다" (Irene) — 프로젝트 업무 / 내 할 일 /
// 요청한 업무 3분류. 세 버킷은 겹칠 수 있다(내 할 일은 프로젝트 업무의 부분집합) — 관점이 다르다.
//
// 패널 하나 열 때 4~6번 왕복하던 것을 1회로. 각 버킷은 프리뷰(limit) + total.
// ============================================
router.get('/context', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!Number.isFinite(businessId)) return errorResponse(res, 'business_id required', 400);

    const scope = await getUserScope(req.user.id, businessId);
    // 후보·요청 정보는 내부 자산 — 외부 고객에게는 이 섹션 자체를 주지 않는다
    if (!isMemberOrAbove(scope) && req.user.platform_role !== 'platform_admin') {
      return errorResponse(res, 'forbidden — members only', 403);
    }

    const projectId = Number(req.query.project_id) || null;
    const conversationId = Number(req.query.conversation_id) || null;
    const emailThreadId = Number(req.query.email_thread_id) || null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 8, 1), 20);

    // 스코프 where — 우선순위 project > conversation > email_thread
    let scopeWhere = null;
    let scopeKind = null;
    if (projectId) {
      const p = await Project.findOne({ where: { id: projectId, business_id: businessId }, attributes: ['id'] });
      if (!p || !(await canUseProject(businessId, projectId, req.user))) return errorResponse(res, 'project_not_found', 404);
      scopeWhere = { project_id: projectId };
      scopeKind = 'project';
    } else if (conversationId) {
      const { Conversation } = require('../models');
      const conv = await Conversation.findOne({ where: { id: conversationId, business_id: businessId }, attributes: ['id', 'business_id', 'project_id', 'client_id', 'channel_type'] });
      // 볼 수 없는 방(사적 대화방 비참여자)의 관련 업무는 묻지 않는다 — 목록·상세와 같은 술어(D3).
      if (!conv || !(await require('../middleware/access_scope').canAccessConversation(req.user.id, conv))) return errorResponse(res, 'conversation_not_found', 404);
      // 대화가 프로젝트에 속하면 그 프로젝트 업무까지 (채팅 = 프로젝트의 창구)
      scopeWhere = conv.project_id
        ? { [Op.or]: [{ conversation_id: conversationId }, { project_id: conv.project_id }] }
        : { conversation_id: conversationId };
      scopeKind = 'conversation';
    } else if (emailThreadId) {
      const { EmailThread } = require('../models');
      const th = await EmailThread.findOne({ where: { id: emailThreadId, business_id: businessId }, attributes: ['id', 'project_id', 'client_id'] });
      if (!th) return errorResponse(res, 'thread_not_found', 404);
      // 메일이 프로젝트/고객에 연결돼 있으면 그 맥락의 업무까지 함께 (맥락 패널의 존재 이유)
      const ors = [{ email_thread_id: emailThreadId }];
      if (th.project_id) ors.push({ project_id: th.project_id });
      if (th.client_id) ors.push({ client_id: th.client_id });
      scopeWhere = ors.length > 1 ? { [Op.or]: ors } : ors[0];
      scopeKind = 'email_thread';
    } else {
      return errorResponse(res, 'scope required (project_id | conversation_id | email_thread_id)', 400);
    }

    // 공개 범위 — 읽기 판정 한 곳(taskListWhere). 남의 «나만 보기»·지정 멤버 업무는 작업대에도 안 뜬다.
    const visWhere = await taskListWhere(req.user.id, businessId);
    if (!visWhere) return errorResponse(res, 'forbidden', 403);
    const baseWhere = {
      business_id: businessId,
      ...scopeWhere,
      // 끝난 업무는 최근 7일만 (작업대는 지금 할 일을 보는 곳)
      [Op.and]: [visWhere, {
        [Op.or]: [
          { status: { [Op.notIn]: ['completed', 'canceled'] } },
          { updated_at: { [Op.gte]: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
        ],
      }],
    };

    const include = [
      { model: Project, attributes: ['id', 'name'], required: false },
      { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
    ];
    const order = [['due_date', 'ASC'], ['id', 'DESC']];

    const myWhere = { ...baseWhere, assignee_id: req.user.id };
    const reqWhere = {
      ...baseWhere,
      [Op.and]: [
        ...baseWhere[Op.and],
        // 요청 = request_by 하나(2026-11-18 Fable §4-7 — 만들어 남에게 배정한 일반 업무는 요청이 아니다)
        { request_by_user_id: req.user.id },
        { assignee_id: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: req.user.id }] } },
      ],
    };

    const [all, mine, requested] = await Promise.all([
      Task.findAndCountAll({ where: baseWhere, include, order, limit, distinct: true }),
      Task.findAndCountAll({ where: myWhere, include, order, limit, distinct: true }),
      Task.findAndCountAll({ where: reqWhere, include, order, limit, distinct: true }),
    ]);

    const serialize = (rows) => rows.map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      due_date: t.due_date,
      project_id: t.project_id,
      project_name: t.Project?.name || null,
      assignee_id: t.assignee_id,
      assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name } : null,
      progress_percent: t.progress_percent,
    }));

    const data = {
      scope: scopeKind,
      project_tasks: { items: serialize(all.rows), total: all.count },
      my_tasks: { items: serialize(mine.rows), total: mine.count },
      requested: { items: serialize(requested.rows), total: requested.count },
    };
    // 리스트에 계정명이 새어 나오지 않게 — 워크스페이스 표시명 우선
    for (const key of ['project_tasks', 'my_tasks', 'requested']) {
      await applyMemberDisplayName(data[key].items, businessId, ['assignee']);
    }
    return successResponse(res, data);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/requested — 내가 요청한 업무 (created_by=me AND assignee != me)
// ============================================
router.get('/requested', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!Number.isFinite(businessId)) return errorResponse(res, 'business_id required', 400);
    if (!(await assertBusinessAccess(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }

    // 사이클 N+50 — pagination. default 200 / max 500
    const { limit, page, offset } = parsePagination(req, { defaultLimit: 200, maxLimit: 500 });
    const { rows, count } = await Task.findAndCountAll({
      where: {
        business_id: businessId, [Op.and]: [await require('../services/clientTaskReach').namedTaskReachWhere(req.user.id, businessId)],
        created_by: req.user.id,
        assignee_id: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: req.user.id }] },
      },
      include: [
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
      ],
      order: [['due_date', 'ASC'], ['priority_order', 'ASC'], ['created_at', 'DESC']],
      limit, offset,
      distinct: true,
    });
    const tasksJson = rows.map((t) => t.toJSON());
    await applyMemberDisplayName(tasksJson, businessId, ['assignee']);
    return paginatedResponse(res, tasksJson, count, { limit, page, offset });
  } catch (err) { next(err); }
});

router.get('/requested-comments', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!Number.isFinite(businessId)) return errorResponse(res, 'business_id required', 400);
    if (!(await assertBusinessAccess(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 내가 만든 업무 (assignee != me)
    const myRequested = await Task.findAll({
      where: { business_id: businessId, created_by: req.user.id, assignee_id: { [Op.ne]: req.user.id }, [Op.and]: [await require('../services/clientTaskReach').namedTaskReachWhere(req.user.id, businessId)] },
      attributes: ['id', 'title'],
    });
    const taskIds = myRequested.map(t => t.id);
    if (taskIds.length === 0) return successResponse(res, []);
    const staff = isMemberOrAbove(await getUserScope(req.user.id, businessId, req.user.platform_role));   // 고객에게는 공유 댓글만(상세 taskClientView 와 같은 규칙)
    const comments = await TaskComment.findAll({
      where: { task_id: taskIds, ...(staff ? {} : { visibility: 'shared' }) },
      include: [
        { model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] },
        { model: Task, attributes: ['id', 'title'] },
      ],
      order: [['createdAt', 'DESC']],
      limit: 20,
    });
    const commentsJson = comments.map(c => c.toJSON());
    await applyMemberDisplayName(commentsJson, businessId, ['author']);
    await annotateCommentContext(commentsJson);
    return successResponse(res, commentsJson);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/extracted-candidates — 전체업무 탭용: Q Talk 추출 후보
// ============================================
// deadroute-exempt: 옛 화면 번들(배포 전 열린 창)이 아직 부른다 — 2-C 뒤 화면은 /api/task-candidates. 배포 후 한 주 지나면 지운다
router.get('/extracted-candidates', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    if (!Number.isFinite(businessId)) return errorResponse(res, 'business_id required', 400);
    // 🔒 업무 후보는 내부 자산 — 외부 고객(client) 차단.
    //   assertBusinessAccess 는 client 도 통과시키는데(자기 task 조회용) 이 라우트는 그 뒤로
    //   클라이언트 스코핑이 전혀 없어, 고객이 참여하지도 않은 내부 대화의 후보(제목·설명·담당자 실명)를
    //   그대로 받아갔다. 형제 라우트(projects.js:2098)는 이미 client 403 — 여기만 누락돼 있었다.
    const { getUserScope: getScope, isMemberOrAbove } = require('../middleware/access_scope');
    const candScope = await getScope(req.user.id, businessId, req.user.platform_role);
    if (!isMemberOrAbove(candScope)) return errorResponse(res, 'forbidden', 403);
    // 보기 판정은 services/candidateAccess 한 곳(2-C R1) — 프로젝트 없는 대화 후보도 나온다(R6: 옛 코드는 project_id 로 좁혀 빠뜨렸다).
    //   새 화면은 GET /api/task-candidates?scope=mine 을 쓴다. 이 문은 옛 번들 호환(처리 권한이 있는 것, 최신 20).
    const ca = require('../services/candidateAccess');
    const rows = (await ca.listFor(req.user, businessId, { scope: 'all', includeHidden: req.query.include_hidden === 'true' })).filter((c) => c._role).slice(0, 20);
    const nm = await require('../services/displayName').getMemberNameMap(businessId, rows.map((c) => c.guessed_assignee_user_id));
    const candsJson = rows.map((c) => {
      const j = ca.serialize(c, new Map([...nm.entries()].map(([k, v]) => [Number(k), v.name || null])));
      return { ...j, guessedAssignee: j.guessed_assignee, email_subject: c._thread?.subject || null };
    });
    return successResponse(res, candsJson);
  } catch (err) { next(err); }
});

// ============================================
// GET /api/tasks/daily-progress — 기간 내 일별 스냅샷
// ?business_id=6&from=2026-04-13&to=2026-04-19
// ============================================
router.get('/daily-progress', authenticateToken, async (req, res, next) => {
  try {
    const businessId = Number(req.query.business_id);
    const from = req.query.from, to = req.query.to;
    if (!businessId || !from || !to) return errorResponse(res, 'business_id/from/to required', 400);
    if (!(await assertBusinessAccess(req.user.id, businessId, req.user.platform_role))) {
      return errorResponse(res, 'forbidden', 403);
    }

    const tz = await getWorkspaceTz(businessId);
    const { dateStrInTz } = require('../utils/datetime');

    const myTasks = await Task.findAll({
      where: { business_id: businessId, assignee_id: req.user.id },
      attributes: ['id'],
    });
    const myIdSet = new Set(myTasks.map(t => t.id));
    // WORK_FLOW §6-C — task_ids 로 이번 주 업무 집합 스코핑 (없으면 전체 = 후방호환).
    //   안 좁히면 est_used/act_used 가 그 사용자의 *전체* 업무를 합산해 진척선이 비현실값(153h)으로 박힘.
    //   보안: 클라이언트가 보낸 id 도 본인 소유와 교집합만 인정.
    //   ★ #254 — 파라미터가 **있으면 빈 값이어도** scoped 다. 옛 코드는 빈 문자열을 "미지정" 으로 보고
    //     전체 업무로 폴백했는데, 그러면 "이번 주 대상 0건" 인 화면에 그 사용자의 전체 누적이 그려진다.
    const hasParam = req.query.task_ids != null;
    let ids;
    if (hasParam) {
      const requested = String(req.query.task_ids).split(',').map(Number).filter(Boolean);
      ids = requested.filter(id => myIdSet.has(id));   // 보안: 본인 소유와 교집합만
    } else {
      ids = [...myIdSet];
    }
    const scoped = hasParam;
    const taskIdSet = new Set(ids);
    // 포커스 세션이 있으면 task 없이도(이미 삭제 등) 실측은 보여야 하나, 표준 경로상 ids 기준 충분.

    // ── 모든 날짜 버킷 미리 생성 (스냅샷 없어도 구조 유지) ──
    const byDate = new Map();
    let cur = from;
    while (cur <= to) {
      byDate.set(cur, { date: cur, est_used: 0, act_used: 0, focus_hours: 0 });
      cur = addDaysStr(cur, 1);
    }

    // 업무별 기준선 (services/progressBaseline 단일 원천 — 보고서·주간보고와 같은 함수)
    const { baseAct, baseEst, estNow } = await getProgressBaselines(ids, from);

    // ── 1) 스냅샷 기반 est_used / 수동 actual (포커스 미사용자·완료업무) ──
    if (ids.length > 0) {
      const snaps = await TaskDailyProgress.findAll({
        where: { task_id: ids, snapshot_date: { [require('sequelize').Op.between]: [from, to] } },
        attributes: ['task_id', 'snapshot_date', 'progress_percent', 'actual_hours', 'estimated_hours'],
        order: [['snapshot_date', 'ASC']],
      });
      for (const s of snaps) {
        // 운영 #35 — snapshot_date 가 Date 객체라 Map 키로 쓰면 참조 동일성 때문에 같은 날짜가
        // 합쳐지지 않아 요일별 집계가 깨짐(매 행이 별도 버킷). 'YYYY-MM-DD' 문자열로 정규화해 정확히 누적.
        const sd = s.snapshot_date;
        const d = (sd instanceof Date) ? sd.toISOString().slice(0, 10) : String(sd).slice(0, 10);
        if (!byDate.has(d)) byDate.set(d, { date: d, est_used: 0, act_used: 0, focus_hours: 0 });
        const bucket = byDate.get(d);
        const prog = (s.progress_percent || 0) / 100;
        const est = Number(s.estimated_hours) || 0;
        const act = Number(s.actual_hours) || 0;
        // ★ 2026-08-24 (Irene 확정) — 두 선은 **같은 축(진행률)** 위에 있다:
        //     진척(예상시간) = 예측시간 × 진행률   /   실제 업무시간 = 실제시간 × 진행률
        //   기준선 차감(Δ)은 두 선에서 걷어냈다 — 실제시간을 아래로 정정하면 Δ 가 0 으로 클램프되어
        //   진행률 100% 인 업무가 그 주 내내 0 만 기여했다(운영 실측 #385). 정의는
        //   services/progressBaseline.js 가 정본이고 보고서·주간보고가 같은 함수를 쓴다.
        // ★ 예측 정정 면역은 유지 — 스냅샷에 박제된 옛 예측(est) 대신 **지금 예측**으로 환산한다.
        bucket.est_used += estDoneOf(estNow, s.task_id, s.progress_percent, est);
        bucket.act_used += actDoneOf(act, s.progress_percent);
      }
    }

    // ── 2) 포커스 실측 시간 (운영 #57/#58/#59) ──
    // 그래프 actual 라인의 핵심 = "포커스타임으로 측정된 실제 업무시간".
    // 스냅샷은 cron 아침 기준이라 진행중 업무에 그날 측정한 포커스 시간이 누락됨 →
    // FocusSession 실측값을 시작일(워크스페이스 tz) 에 귀속해 일별 합산. active 세션은 라이브(지금까지).
    // 누적(focusCum) 으로 만들어 프론트의 단조증가 actual 라인과 정합. snapshot actual 과 max → 포커스/수동 둘 다 보존.
    const { FocusSession } = require('../models');
    // ★ 2026-08-24 — 실제선이 `실제시간 × 진행률` 이 되었으므로 포커스 실측도 **같은 축으로 환산**한다.
    //   raw 시간을 그대로 더하면 오늘 점만 다른 단위가 섞여 선이 튄다.
    const progNow = new Map();
    if (ids.length > 0) {
      // business_id 를 같이 건다 — ids 는 이미 본인 소유와 교집합이지만 테넌트 스코프는 명시한다.
      const prRows = await Task.findAll({
        where: { id: ids, business_id: businessId },
        attributes: ['id', 'progress_percent'],
      });
      for (const r of prRows) progNow.set(Number(r.id), Number(r.progress_percent) || 0);
    }
    const focusSessions = await FocusSession.findAll({
      where: { user_id: req.user.id, business_id: businessId },
      // last_activity_at — #94 방치 캡(computeActualSeconds) 정확 적용 / task_id — §6-C 주별 스코핑.
      attributes: ['task_id', 'started_at', 'ended_at', 'state', 'pause_total_sec', 'paused_at', 'last_activity_at'],
    });
    for (const s of focusSessions) {
      // §6-C — 이번 주 업무 집합으로 스코핑된 경우, 그 집합의 task focus 만 계상 (무지정/타 업무 제외).
      if (scoped && !taskIdSet.has(s.task_id)) continue;
      const wd = dateStrInTz(s.started_at, tz);
      if (wd < from || wd > to) continue;
      const sec = typeof s.computeActualSeconds === 'function' ? s.computeActualSeconds() : 0;
      if (sec <= 0) continue;
      if (!byDate.has(wd)) byDate.set(wd, { date: wd, est_used: 0, act_used: 0, focus_hours: 0 });
      byDate.get(wd).focus_hours += (sec / 3600) * ((progNow.get(Number(s.task_id)) || 0) / 100);
    }

    // ── 3) actual 라인 계산 (정렬된 날짜 순) ──
    //   actual_hours 는 누적 running total(스냅샷이 매일 같은 누적값) + 포커스에서 자동 누적됨 → 스냅샷이 진실값(리스트와 동일).
    //   옛 버그 #101/#103: 주간 포커스 누적(focusCum)을 max 로 덮어써 리스트값(예: 4h)을 10.5h로 부풀리고,
    //   과거일에도 포커스 누적이 섞여 월/화가 같게 보임. → 스냅샷 누적을 단조 보정해 쓰고, 오늘만 아침 이후 라이브 포커스 가산.
    const todayStr = dateStrInTz(new Date(), tz);
    const sorted = Array.from(byDate.values()).sort((a, b) => (a.date < b.date ? -1 : 1));
    let focusCum = 0;
    let actMax = 0;
    for (const b of sorted) {
      focusCum += b.focus_hours;
      actMax = Math.max(actMax, b.act_used);  // 스냅샷 누적 actual — 결측/감소 보정(단조 증가)
      const liveFocus = (b.date === todayStr) ? b.focus_hours : 0;  // 오늘만: 아침 스냅샷 이후 측정한 포커스 가산
      b.act_used = Math.round((actMax + liveFocus) * 10) / 10;
      b.focus_cumulative = Math.round(focusCum * 10) / 10;  // 참고용 유지(프론트 호환)
      b.est_used = Math.round(b.est_used * 10) / 10;
      delete b.focus_hours;
    }

    // 기준선은 **선 계산에서 빠졌다**(2026-08-24 Irene 정의). 여기 남는 이유는 하나 —
    //   프론트가 "진행률이 그 주 시작보다 내려갔다(되돌림)" 를 판정하는 데 쓴다.
    const bases = {};
    for (const id of ids) {
      const a = baseAct.get(Number(id)) || 0;
      const e = baseEst.get(Number(id)) || 0;
      if (a || e) bases[id] = { act: Math.round(a * 100) / 100, est_done: Math.round(e * 100) / 100 };
    }
    return successResponse(res, { days: sorted, bases });
  } catch (err) { next(err); }
});

// ============================================
// 공유 링크 (사이클 N+4 — 통합 공유 시스템)
// POST   /api/tasks/:id/share          → token 발급/조회
// DELETE /api/tasks/:id/share          → 무효화
// ============================================
router.post('/:id/share', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
    if (!(await canAccessTask(req.user.id, task, scope))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // 권한 — 작성자 / 담당자 / owner / platform_admin (멤버 아닌 외부 client 차단)
    if (scope.isClient && task.created_by !== req.user.id && task.assignee_id !== req.user.id) {
      return errorResponse(res, 'forbidden', 403);
    }

    // 공유를 막는 기준 — 업무 자체 «내부 업무» 또는 실릴 파일의 등급(services/taskPublicShare 머리말).
    //   문서 공유와 같은 코드를 쓴다 — 화면은 이미 이 코드를 안다.
    {
      const blocker = await require('../services/taskPublicShare').shareBlockedBy(task);
      if (blocker) return errorResponse(res, 'security_level_blocks_share', 403, 'security_level_blocks_share');
    }
    const { applyShareUpdate } = require('../services/share_helper');
    const r = await applyShareUpdate(task, req.body || {});
    const url = `${appUrl()}/public/tasks/${r.token}`;
    // 감사 — 외부 노출을 연다(AUDIT_GAPS 1순위). 토큰 원문은 싣지 않는다(기록이 곧 유출이 된다).
    require('../services/auditService').logAudit(req, { action: 'task.share_create', targetType: 'task', targetId: task.id, businessId: task.business_id,
      newValue: { access_locked: !!task.share_password_hash, expires_at: task.share_expires_at || null } });
    return successResponse(res, {
      share_token: r.token,
      share_url: url,
      shared_at: r.shared_at,
      share_expires_at: r.share_expires_at,
      password_set: r.password_set,
    });
  } catch (err) { next(err); }
});

router.delete('/:id/share', authenticateToken, async (req, res, next) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return errorResponse(res, 'task_not_found', 404);
    const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
    if (!(await canAccessTask(req.user.id, task, scope))) {
      return errorResponse(res, 'forbidden', 403);
    }
    await task.update({
      share_token: null,
      shared_at: null,
      share_password_hash: null,
      share_expires_at: null,
    });
    require('../services/auditService').logAudit(req, { action: 'task.share_revoke', targetType: 'task', targetId: task.id, businessId: task.business_id });
    return successResponse(res, { revoked: true });
  } catch (err) { next(err); }
});

// ============================================
// 공개 미리보기 (인증 X) — /api/public/tasks/:token
// 응답 — 메타 + 설명 + **최신 결과물** + 외부 공개 첨부 + 이전 회차 **수**(2026-09-27, 문서 공유와 같은 맥락).
//   댓글·제출 메모·수정요청·컨펌자·상태 이력은 싣지 않는다. 무엇이 실리는지는 services/taskPublicShare 한 곳.
// ============================================
router.get('/public/by-token/:token', async (req, res, next) => {
  try {
    // N+44 — share_expires_at WHERE 조건 제거. 만료된 token 도 일단 가져와서 410 + share_expired 응답 통일.
    const task = await require('../services/sealedAttrs').findByToken(Task, 'share_token', req.params.token, {
      where: { security_level: 'general' },   // 보안등급이 일반이 아니면 링크로 안 열린다(토큰이 남아 있어도 — 문서 공개 첨부와 같은 선)
      include: [
        { model: User, as: 'assignee', attributes: ['id', 'name'], required: false },
        { model: User, as: 'creator', attributes: ['id', 'name'], required: false },
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: Business, attributes: ['id', 'name', 'brand_name'], required: false },
      ],
      attributes: ['id', 'title', 'description', 'body', 'status', 'priority_order', 'progress_percent',
        'start_date', 'due_date', 'category', 'shared_at', 'share_expires_at', 'share_password_hash', 'share_token',
        'business_id', 'project_id', 'created_by', 'assignee_id'],
    });
    if (!task) return errorResponse(res, 'not_found', 404);
    const { verifySharePassword, checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(task, res)) return;
    const v = await verifySharePassword(task, req);
    if (!v.ok) return res.status(v.status).json({ success: false, message: v.error, requires_password: v.requires_password });
    const tps = require('../services/taskPublicShare');
    // 담당자·요청자 = 워크스페이스 표시명(멤버 이름) — 계정 실명이 공개 링크로 새지 않게(2026-11-10)
    const people = {
      assignee: task.assignee ? { id: task.assignee.id, name: task.assignee.name } : null,
      creator: task.creator ? { id: task.creator.id, name: task.creator.name } : null,
    };
    await applyMemberDisplayNameOne(people, task.business_id, ['assignee', 'creator']);
    return successResponse(res, {
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      progress_percent: task.progress_percent,
      start_date: task.start_date,
      due_date: task.due_date,
      category: task.category,
      assignee: people.assignee ? { id: people.assignee.id, name: people.assignee.name } : null,
      creator: people.creator ? { id: people.creator.id, name: people.creator.name } : null,
      project: task.Project ? { id: task.Project.id, name: task.Project.name } : null,
      workspace: task.Business ? { id: task.Business.id, name: task.Business.brand_name || task.Business.name } : null,
      shared_at: task.shared_at,
      body: task.body || null,
      attachments: await tps.publicAttachmentList(task, req.params.token),
      prev_versions_count: await tps.prevVersionsCount(task),
    });
  } catch (err) { next(err); }
});

// ============================================
// Smart Routing — auth-check (이 사용자가 PlanQ 안에서 직접 볼 수 있나?)
// 응답: { canAccess: boolean, appUrl: string }
// ============================================
router.get('/public/by-token/:token/auth-check', authenticateToken, async (req, res, next) => {
  try {
    // N+44 — 410 통일 패턴
    const task = await require('../services/sealedAttrs').findByToken(Task, 'share_token', req.params.token);
    if (!task) return errorResponse(res, 'not_found', 404);
    const { checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(task, res)) return;
    const scope = await getUserScope(req.user.id, task.business_id, req.user.platform_role);
    const canAccess = await canAccessTask(req.user.id, task, scope);
    return successResponse(res, {
      canAccess: !!canAccess,
      // SPA 라우트는 복수형 `/tasks` — 단수 `/task` 는 라우트가 없어 대시보드로 튕겼다
      appUrl: canAccess ? require('../services/notification_link').withWorkspace(`/tasks?task=${task.id}`, task.business_id) : null,
    });
  } catch (err) { next(err); }
});

// ============================================
// 공유 업무 첨부 다운로드 (인증 X) — /api/tasks/public/by-token/:token/attachments/:attId/download
//   목록과 **같은 집합·같은 술어**(services/taskPublicShare)로 다시 본다 — 목록에서 뺀 첨부 id 를
//   주소로 직접 불러도 받아지지 않는다. 비밀번호가 걸린 공유는 목록 응답이 준 서명(`dl`)이 있어야 한다.
// ============================================
router.get('/public/by-token/:token/attachments/:attId/download', async (req, res, next) => {
  try {
    const task = await require('../services/sealedAttrs').findByToken(Task, 'share_token', req.params.token, {
      where: { security_level: 'general' },   // 보안등급이 일반이 아니면 링크로 안 열린다(토큰이 남아 있어도 — 문서 공개 첨부와 같은 선)
      attributes: ['id', 'business_id', 'share_token', 'share_expires_at', 'share_password_hash'],
    });
    if (!task) return errorResponse(res, 'not_found', 404);
    const { checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(task, res)) return;
    const tps = require('../services/taskPublicShare');
    if (!(await require('../services/share_helper').verifyShareSub(task, req, req.params.token, `att:${req.params.attId}`))) {
      return res.status(401).json({ success: false, message: 'password_required', requires_password: true });
    }
    const att = await tps.downloadableAttachment(task, req.params.attId);
    if (!att) return errorResponse(res, 'attachment_not_shared', 403);
    const body = await require('../services/attachmentStorage').readAttachmentBody(att);
    if (!body.ok) return errorResponse(res, body.msg, body.code);
    if (body.redirect) return res.redirect(body.redirect);
    const asFile = { mime_type: att.mime_type, file_name: att.original_name };
    const inl = require('../services/imageInline');
    if (inl.wantsPreview(req, att.mime_type, att.original_name)) return await inl.sendImagePreview(req, res, body, asFile, { ...inl.LINK_PREVIEW, tag: 'tasks/public-attach' });
    require('../services/fileServing').applyFileResponseHeaders(res, asFile);
    res.setHeader('Cache-Control', 'private, no-store');
    return require('../services/attachmentStorage').sendAttachmentBody(res, body, 'tasks/public-attach');
  } catch (err) { next(err); }
});

// ─────────────────────────────────────────────
// 관련 업무 링크 (task_links 양방향)
// ─────────────────────────────────────────────

// 정렬 헬퍼 — 양방향이므로 항상 a < b 로 저장
function sortPair(idA, idB) {
  const a = Math.min(idA, idB);
  const b = Math.max(idA, idB);
  return [a, b];
}

// 같은 워크스페이스 + 접근 권한 검증 후 task 반환
async function loadTaskWithAccess(taskId, userId, platformRole) {
  const task = await Task.findByPk(taskId);
  if (!task) return null;
  const scope = await getUserScope(userId, task.business_id, platformRole);
  const ok = await canAccessTask(userId, task, scope);
  return ok ? task : null;
}

// GET /api/tasks/:id/links — 양방향 조회
router.get('/:id/links', authenticateToken, async (req, res, next) => {
  try {
    const taskId = Number(req.params.id);
    const task = await loadTaskWithAccess(taskId, req.user.id, req.user.platform_role);
    if (!task) return errorResponse(res, 'not_found_or_forbidden', 404);

    const links = await TaskLink.findAll({
      where: { [Op.or]: [{ task_a_id: taskId }, { task_b_id: taskId }] },
      include: [
        // 판정 칸(TASK_VIS_ATTRS)도 같이 읽는다 — 안 읽으면 판정이 «나만 보기» 로 떨어진다(fail-closed)
        { model: Task, as: 'taskA', attributes: [...new Set(['id', 'title', 'status', 'project_id', 'due_date', 'assignee_id', ...require('../middleware/access_scope').TASK_VIS_ATTRS])] },
        { model: Task, as: 'taskB', attributes: [...new Set(['id', 'title', 'status', 'project_id', 'due_date', 'assignee_id', ...require('../middleware/access_scope').TASK_VIS_ATTRS])] },
      ],
      order: [['created_at', 'DESC']],
    });

    // 상대 업무도 읽기 판정을 지난다 — 볼 수 없는 업무(남의 «나만 보기» 등)의 제목은 싣지 않는다(2026-10-12).
    const linkScope = await getUserScope(req.user.id, links[0]?.taskA?.business_id || links[0]?.taskB?.business_id || 0, req.user.platform_role);
    const visibleOther = new Set();
    for (const l of links) {
      const other = l.task_a_id === taskId ? l.taskB : l.taskA;
      if (other && await canAccessTask(req.user.id, other, linkScope)) visibleOther.add(other.id);
    }
    // 응답: 항상 "상대 task" 관점으로 normalize (taskA / taskB 중 내가 아닌 쪽)
    const normalized = links.map((l) => {
      const other = l.task_a_id === taskId ? l.taskB : l.taskA;
      return {
        link_id: l.id,
        link_type: l.link_type,
        created_at: l.created_at,
        task: other && visibleOther.has(other.id) ? other.toJSON() : null,
      };
    }).filter((x) => x.task);

    return successResponse(res, normalized);
  } catch (err) { next(err); }
});

// POST /api/tasks/:id/links body: { target_task_id }
router.post('/:id/links', authenticateToken, async (req, res, next) => {
  try {
    const sourceId = Number(req.params.id);
    const targetId = Number(req.body?.target_task_id);
    if (!targetId) return errorResponse(res, 'target_task_id_required', 400);
    if (sourceId === targetId) return errorResponse(res, 'cannot_link_self', 400);

    const source = await loadTaskWithAccess(sourceId, req.user.id, req.user.platform_role);
    if (!source) return errorResponse(res, 'source_not_found_or_forbidden', 404);

    const target = await loadTaskWithAccess(targetId, req.user.id, req.user.platform_role);
    if (!target) return errorResponse(res, 'target_not_found_or_forbidden', 404);

    // 다른 워크스페이스 task 연결 차단 (멀티테넌트 격리)
    if (source.business_id !== target.business_id) {
      return errorResponse(res, 'cross_workspace_link_forbidden', 403);
    }

    const [a, b] = sortPair(sourceId, targetId);
    try {
      const link = await TaskLink.create({
        task_a_id: a, task_b_id: b,
        link_type: 'related',
        created_by: req.user.id,
      });
      await writeAudit({
        user_id: req.user.id,
        business_id: source.business_id,
        action: 'task_link.added',
        target_type: 'TaskLink',
        target_id: link.id,
        new_value: { source_task_id: sourceId, target_task_id: targetId },
      }).catch(() => null);
      return successResponse(res, { link_id: link.id }, 'linked', 201);
    } catch (e) {
      if (e?.name === 'SequelizeUniqueConstraintError') {
        return errorResponse(res, 'already_linked', 409);
      }
      throw e;
    }
  } catch (err) { next(err); }
});

// DELETE /api/tasks/:id/links/:targetId
router.delete('/:id/links/:targetId', authenticateToken, async (req, res, next) => {
  try {
    const sourceId = Number(req.params.id);
    const targetId = Number(req.params.targetId);
    const source = await loadTaskWithAccess(sourceId, req.user.id, req.user.platform_role);
    if (!source) return errorResponse(res, 'source_not_found_or_forbidden', 404);

    const [a, b] = sortPair(sourceId, targetId);
    const link = await TaskLink.findOne({ where: { task_a_id: a, task_b_id: b } });
    if (!link) return errorResponse(res, 'link_not_found', 404);

    await link.destroy();
    await writeAudit({
      user_id: req.user.id,
      business_id: source.business_id,
      action: 'task_link.removed',
      target_type: 'TaskLink',
      target_id: link.id,
      old_value: { source_task_id: sourceId, target_task_id: targetId },
    }).catch(() => null);

    return successResponse(res, null, 'unlinked');
  } catch (err) { next(err); }
});

// GET /api/tasks/by-business/:businessId/search?q=&exclude_id=&limit=
// 같은 워크스페이스 task 제목 검색 (관련 업무 picker 용)
router.get('/by-business/:businessId/search', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const q = String(req.query.q || '').normalize('NFC').trim();   // #364 검색어 조합형 통일
    const excludeId = req.query.exclude_id ? Number(req.query.exclude_id) : null;
    const excludeIds = String(req.query.exclude_ids || '').split(',').map((s) => Number(s)).filter((n) => !isNaN(n));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

    // recent=1 — 검색어 없이 «최근 업무» 를 고르는 곳(채팅 «업무 첨부», 2026-12-09). 없으면 종전대로 빈 목록.
    const recent = req.query.recent === '1';
    if (!q && !recent) return successResponse(res, []);

    const scope = await getUserScope(req.user.id, businessId, req.user.platform_role);
    const where = await taskListWhere(req.user.id, businessId, scope);
    // 볼 수 있는 업무가 없는 사람(멤버도 고객도 아님) — null 에 조건을 덧붙이면 500 이 났다
    if (!where) return successResponse(res, []);
    // 검색 규칙은 통합 검색과 한 벌(searchScope.makeMatcher — 띄어쓰기 무시 · LIKE 특수문자 이스케이프 · 제목 관련도).
    //   2026-12-16 Irene «이 프로젝트업무 추가라고 검색하면 안나오고» — 옛 `title LIKE %q%` 한 줄은 «업무추가» 로 «업무 추가» 를 못 찾았고
    //   프로젝트 이름으로 쳐도 그 프로젝트 업무가 안 나왔다. 제목 또는 프로젝트 이름(Project include 그대로)으로 찾는다 — 권한 범위(taskListWhere)는 그대로.
    let M = null;
    if (q) {
      const { sequelize } = require('../config/database');
      M = require('../services/searchScope').makeMatcher(q);
      // 열 이름이 겹친다(Task·Project) — 표 별칭까지 적는다(makeMatcher.likeAny 는 한 표용이라 같은 규칙을 여기서 별칭으로 쓴다).
      const likeCol = (c) => [
        sequelize.literal(`${c} LIKE ${sequelize.escape(`%${M.qEsc}%`)}`),
        ...(M.qSquashed ? [sequelize.literal(`REPLACE(${c}, ' ', '') LIKE ${sequelize.escape(`%${M.qSquashed}%`)}`)] : []),
      ];
      where[Op.and] = [...(where[Op.and] || []), { [Op.or]: [...likeCol('`Task`.`title`'), ...likeCol('`Project`.`name`')] }];
      // 제목에 맞은 것 먼저(그대로 > 띄어쓰기 무시 > 프로젝트 이름만)
      M.order = sequelize.literal(`(CASE WHEN \`Task\`.\`title\` LIKE ${sequelize.escape(`%${M.qEsc}%`)} THEN 2
        WHEN REPLACE(\`Task\`.\`title\`, ' ', '') LIKE ${sequelize.escape(`%${M.qSquashed}%`)} THEN 1 ELSE 0 END) DESC`);
    }
    // 같은 권한 범위 안에서 좁히기만 한다(넓히지 않는다)
    //   (보안 규칙 «목록 범위 조건은 Op.and 안에» — 최상위 키로 덮어쓰지 않는다)
    if (req.query.project_id) where[Op.and] = [...(where[Op.and] || []), { project_id: Number(req.query.project_id) }];
    const allExcluded = [...excludeIds];
    if (excludeId) allExcluded.push(excludeId);
    if (allExcluded.length > 0) where.id = { [Op.notIn]: allExcluded };

    const rows = await Task.findAll({
      where,
      include: [{ model: Project, attributes: ['id', 'name'], required: false }],
      // created_by·request_by_user_id — Q task 헤더 «전체 업무 찾기»(#430)가 «내 담당/내 요청/다른 사람» 을 가른다
      attributes: ['id', 'title', 'status', 'project_id', 'due_date', 'assignee_id', 'created_by', 'request_by_user_id', 'source', 'request_ack_at', 'start_date', 'planned_week_start'],
      order: M ? [M.order, ['updated_at', 'DESC']] : [['updated_at', 'DESC']],
      limit,
    });

    return successResponse(res, rows.map((r) => r.toJSON()));
  } catch (err) { next(err); }
});

module.exports = router;
