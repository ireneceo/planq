// 업무 행동 계층 (Action Layer) — 사람도 Cue 도 외부 에이전트도 **같은 문**을 지난다.
//
// 왜 있는가:
//   상태 전이가 12개 라우트에 인라인이었다. 그래서 라우트를 통과하지 않는 실행자(Cue·cron)는
//   가드(컨펌자 0명이면 검토 금지)·이력(TaskStatusHistory)·알림(notify)·소켓 broadcast·Focus 정리를
//   전부 건너뛸 수 있었다. 실제로 그랬다 — Cue 가 일을 끝내도 아무도 모르고 화면도 안 갱신됐다.
//
// 계약:
//   actor = { kind: 'user' | 'cue', userId, onBehalfOfUserId?, req? }
//     - kind      — 사람인가 AI 인가 (감사·알림 문구가 아니라 **책임 주체** 구분)
//     - userId    — 실제로 행동한 주체
//     - onBehalfOfUserId — Cue 가 누구의 권한으로 행동하는가 (위임자). 사람이면 null
//     - req       — HTTP 맥락(감사 로그의 IP)만을 위한 선택 값. 도메인 판단에 쓰지 않는다.
//
//   반환 = { ok: true, data } | { ok: false, code, http }
//     라우트는 code 를 그대로 errorResponse 에 넘긴다 — 에러 문자열도 계약이다 (프론트가 분기한다).
//
// 이 파일이 책임지지 않는 것: HTTP 파싱·응답 직렬화(고객 뷰 §8.5)·인증. 그건 라우트의 몫이다.

const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const {
  Task, TaskReviewer, TaskWatcher, TaskStatusHistory, TaskComment, TaskEstimation,
  User, BusinessMember, Business, Client, Project,
} = require('../../models');
const { assertAssignable, getUserScope, canAccessTask, isMemberOrAbove } = require('../../middleware/access_scope');
const { syncFocusOnTaskStatus } = require('../focusSync');
const {
  broadcastTask, canEnterStatus, completionBlockedByReview, submitForReview, cancelReview: cancelReviewTransition, getIO, canEditBodyInStatus,
} = require('../taskTransition');

// 저장 한도 — description 은 TEXT(64KB **바이트**)라 글자 수가 아니라 바이트로 본다(한글 2만 자 = 6만 바이트).
//   넘으면 조용히 자르지 않고 말한다(2026-10-22 Fable 설계 — 옛 slice(0,5000) 은 잘린 사실을 아무도 몰랐다).
const DESCRIPTION_MAX_BYTES = 60000;
const BODY_MAX_CHARS = 200000;
const descriptionTooLong = (v) => v != null && Buffer.byteLength(String(v), 'utf8') > DESCRIPTION_MAX_BYTES;
const { applyMemberDisplayName, applyMemberDisplayNameOne } = require('../displayName');

// 위임 주체 해석 + 메뉴 쓰기 권한 — event/document 생성 액션과 공유 (services/actions/_subject.js).
//   resolveSubject: Cue 는 위임자 권한으로만 · assertMenuWrite: qtask/qcalendar/qdocs='none' 봉합.
const { resolveSubject, assertMenuWrite, fail, done } = require('./_subject');
const { dateOnlyOf } = require('../../utils/dateOnly');
const { serializeTaskComment } = require('../../utils/rowTimestamps');
const { appUrl } = require('../../utils/appUrl');
const { tr, CTA } = require('../notifyCopy');

// #353 ⑤ 중요도 허용값 — models/Task.js 의 ENUM 과 **같은 순서·같은 값**이어야 한다.
//   갈라지면 한쪽만 아는 값이 생기고, 그 값은 저장 시점에 조용히 떨어진다.
const PRIORITY_LEVELS = ['low', 'normal', 'high', 'urgent'];

// ─────────────────────────────────────────────
// 권한 — 라우트가 아니라 **여기서** 검사한다. 사람과 Cue 가 같은 문을 지나게 하는 핵심.
// ─────────────────────────────────────────────
async function isAssignee(task, userId) { return task.assignee_id === userId; }
async function isRequester(task, userId) {
  return task.request_by_user_id === userId || task.created_by === userId;
}
async function isOwnerOrAdmin(task, userId) {
  const bm = await BusinessMember.findOne({ where: { business_id: task.business_id, user_id: userId } });
  return bm?.role === 'owner' || bm?.role === 'admin';
}
// 컨펌자 관리(추가·제거·정책)를 할 수 있는 사람 — 담당자 / 요청자 / 오너·관리자(admin)
//   ★ 2026-10-13 Irene «관리자가 다른 사람 업무 컨펌자 추가를 못해» — owner 만 보고 admin 이 빠져 있었다.
//     admin = owner_only 외 전권(PERMISSION_MATRIX) · 업무 FIELD_RULES 도 owner/admin 한 묶음.
async function canManageReviewers(task, userId) {
  if ((await isAssignee(task, userId)) || (await isRequester(task, userId))) return true;
  // 관리자 권한은 «볼 수 있는 업무» 에서만 — 남의 «나만 보기» 업무에 자기를 컨펌자로 넣어 스스로 여는 길을 막는다(2026-10-12 Fable, D2).
  return (await isOwnerOrAdmin(task, userId)) && (await require('../../middleware/access_scope').canAccessTask(userId, task));
}

// ─────────────────────────────────────────────
// 부수효과 헬퍼 (라우트에 흩어져 있던 것을 여기 한 곳으로)
// ─────────────────────────────────────────────
function logHistory({ taskId, eventType, fromStatus = null, toStatus = null, actorUserId, actorRole = null, targetUserId = null, round = null, note = null, transaction }) {
  return TaskStatusHistory.create({
    task_id: taskId,
    event_type: eventType,
    from_status: fromStatus,
    to_status: toStatus,
    actor_user_id: actorUserId,
    actor_role: actorRole,
    target_user_id: targetUserId,
    round,
    note,
  }, transaction ? { transaction } : undefined);
}

function taskLink(taskId) {
  return `${appUrl()}/tasks?task=${taskId}`;
}

async function workspaceName(businessId) {
  try {
    const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
    return biz?.brand_name || biz?.name || null;
  } catch { return null; }
}

// CLAUDE.md §13 — status 전이는 notify 강제. 라우트가 아니라 행동 계층이 부른다 → Cue 경로에서도 발송된다.
// #281 — `action` 을 주면 제목 규약(`Q Task · {행위} · {업무명}`)으로 **수신자 언어에 맞춰** 만든다.
//   title 을 직접 주는 옛 호출부도 그대로 동작한다(점진 전환).
function notifyTask({ userId, task, title, action, body, ctaLabel, wsName, excludeUserId, previewPolicy, skipChannels }) {
  if (!userId || (excludeUserId && userId === excludeUserId)) return;
  const { notify } = require('../../routes/notifications');
  (async () => {
    let finalTitle = title;
    if (action) {
      const { buildTitle, recipientLang } = require('../notifyTitle');
      finalTitle = buildTitle({
        feature: 'task', action, subject: `"${task.title}"`,
        lang: await recipientLang(userId),
      });
    }
    return notify({
      userId, businessId: task.business_id, eventKind: 'task',
      title: finalTitle, body: body || `"${task.title}"`,
      link: taskLink(task.id), ctaLabel: ctaLabel || CTA.viewTask,
      workspaceName: wsName, tag: `task:${task.id}`,
      previewPolicy,   // 사람이 쓴 사유·댓글은 밖(푸시·메일)으로 앞 40자만(excerpt)
      skipChannels,
    });
  })().catch((e) => console.warn('[task_actions notify]', e.message));
}

// ─────────────────────────────────────────────
// 업무 필드별 편집 권한 — PERMISSION_MATRIX §5.7 책임선 (2026-10-02 PUT /tasks/:id 에서 **옮겨 왔다**)
//   사람(PUT)과 외부 AI 에이전트(#439 assign_task·update_task)가 **같은 표**를 쓴다. 베끼면 한쪽만 고쳐진다.
//   c = { isCreator, isAssignee, isOwnerOrAdmin } — fieldContext() 가 만든다.
// ─────────────────────────────────────────────
const FIELD_RULES = {
  title: (c) => c.isCreator || c.isAssignee || c.isOwnerOrAdmin,
  // ★ 2026-09-07 (Irene: "작성자가 아니면 업무설명을 수정못하게 하고, 결과물은 담당자만
  //   작성하게 해야 하는데 지금 내가 관리자라서 다 되거든. 관리자도 안되어야 하지?"
  //   그리고 "owner든 admin이든 누구든 그 기준이 맞는 거 아냐?")
  //   **책임선에는 직급 예외를 두지 않는다.** 옛 규칙은 description 에 owner/admin 을,
  //   body 에 admin·platform_admin 을 백도어로 남겨 뒀는데, 그러면
  //     ① 의뢰 명세를 발주자가 아닌 사람이 바꿔도 이력에 "누가 왜" 가 안 남고
  //     ② 결과물을 수행자가 아닌 사람이 고쳐 놓고 그 사람에게 컨펌을 요구하게 된다.
  //   결과물을 바꿔야 하면 **컨펌 반려(revision_requested)** 로 담당자에게 돌려준다 —
  //   그 문이 이미 있고, 그래야 바뀐 사실이 원장에 남는다.
  //   ★ 삭제·이관 같은 **운영 권한**은 종전대로 owner/admin 이다(그건 책임선이 아니라 관리 행위).
  description: (c) => c.isCreator,
  body: (c) => c.isAssignee,
  category: (c) => c.isCreator || c.isAssignee || c.isOwnerOrAdmin,
  // #353 ⑤ 중요도 — "이 일이 얼마나 중요한가" 는 의뢰자·수행자 **둘 다** 말할 수 있다.
  //   description(의뢰자 전용)·body(수행자 전용) 어느 배타축도 아니라 title/category 와 같은 집합.
  priority_level: (c) => c.isCreator || c.isAssignee || c.isOwnerOrAdmin,
  status: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  // #206 보류 사유 — 상태를 바꿀 수 있는 사람이 사유도 쓴다 (같은 집합)
  hold_reason: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  assignee_id: (c) => c.isCreator || c.isOwnerOrAdmin,
  // 운영 #279 (2026-08-16) — 담당자 포함. 여태 담당자가 빠져 있어 "요청받은 업무" 의 기간을
  //   담당자가 잡으려 하면 403 → 화면엔 "저장 실패" 만 떴다. 근본은 규칙이 두 벌이었던 것:
  //   CLAUDE.md 운영 정책은 "마감 연장은 담당자 이상" 인데 여기 코드와 PERMISSION_MATRIX §5.7 은
  //   담당자를 뺐다. 담당자가 자기 일의 착수일·마감을 못 잡으면 "마감 책임은 담당자" 라는
  //   Q Task 의 전제와 모순된다. status·title·project_id 가 이미 isAssignee 를 포함하는 흐름과도 정합.
  //   발주자 보호는 ①기존 due_change 이력(아래 TaskStatusHistory) ②요청자 알림으로 한다.
  //   ★ recurrence_rule 은 열지 않는다 — 반복 정의는 의뢰 명세(발주자 영역)다. 그리고
  //     recurringTaskGenerator 는 next_occurrence_at 만 신뢰하고 그 값은 recurrence_rule 이
  //     payload 에 있을 때만 재계산되므로, 담당자의 due 단독 변경은 시리즈를 옮기지 않는다.
  due_date: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  // 마감 알림(2026-12-15 · Fable 설계) — 마감일과 같은 집합에서 고객만 뺀다.
  reminder_minutes: (c) => !c.isClient && (c.isAssignee || c.isCreator || c.isOwnerOrAdmin),
  start_date: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  planned_week_start: (c) => c.isCreator || c.isAssignee || c.isOwnerOrAdmin,
  recurrence_rule: (c) => c.isCreator || c.isOwnerOrAdmin,
  // 공개 범위·보안등급(2026-10-12) — 문서와 같은 집합(작성자 ∨ owner/admin). 담당자·고객은 못 바꾼다.
  //   ★ 고객은 작성자여도 못 바꾼다 — createTask 가 고객 생성분을 늘 기본값(L3·general)으로 두는 것과 같은 선.
  security_level: (c) => !c.isClient && (c.isCreator || c.isOwnerOrAdmin),
  vlevel: (c) => !c.isClient && (c.isCreator || c.isOwnerOrAdmin),
  target_member_ids: (c) => !c.isClient && (c.isCreator || c.isOwnerOrAdmin),
  // #349 — 반복 규칙과 **같은 축**이다. 빠뜨리면 담당자가 아닌 멤버는 물론 client 까지
  //   (assertBusinessAccess 는 client 도 통과시킨다) 남의 시리즈를 auto_skip 으로 바꿔
  //   cron 이 타인의 회차를 자동 취소하게 만들 수 있다(Fable 실측 200). 규칙을 나란히 둔다.
  miss_policy: (c) => c.isCreator || c.isOwnerOrAdmin,
  next_occurrence_at: (c) => c.isCreator || c.isOwnerOrAdmin,
  // 운영 #42 (정책 완화, 2026-06-16) — 프로젝트 이관은 '내 업무 정리'로 보고 담당자·작성자도 허용.
  //   기존엔 owner/admin 전용(#37)이라 PM(member)이 본인 담당 업무도 못 옮겨 막힘 호소.
  //   이제 담당자/작성자/owner/admin 모두 이관 가능 (초기 분류·재분류 일관). §5.7 갱신.
  project_id: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  workstream_id: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  is_milestone: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
  estimated_hours: (c) => c.isAssignee || c.isOwnerOrAdmin,
  actual_hours: (c) => c.isAssignee || c.isOwnerOrAdmin,
  progress_percent: (c) => c.isAssignee || c.isOwnerOrAdmin,
  completed_at: (c) => c.isAssignee || c.isCreator || c.isOwnerOrAdmin,
};

/** 이 사람이 이 업무에서 갖는 역할 — FIELD_RULES 의 입력. owner 판정은 getUserScope 단일 경유(운영 #36). */
async function fieldContext(task, userId, platformRole = null) {
  const scope = await getUserScope(userId, task.business_id, platformRole);
  return {
    isCreator: task.created_by === userId,
    isAssignee: task.assignee_id === userId,
    // 관리자 권한은 «볼 수 있는 업무» 에서만 — FIELD_RULES 를 쓰는 모든 행동(태그·필드·담당자·이관)이 이 값을 본다.
    //   (2026-10-12 Fable 3차: 태그 바꾸기가 역할만 봐서 owner 가 남의 «나만 보기» 업무를 고쳤다. 한 곳씩 막지 않고 입력을 고친다.)
    isOwnerOrAdmin: (platformRole === 'platform_admin' || !!scope.isOwner || !!scope.isAdmin)
      // 판정 칸 없이 좁혀 읽은 행이면 다시 읽는다 — 안 그러면 «나만 보기» 로 떨어져 관리자 권한이 말없이 꺼진다(Fable 4차 비차단)
      && await canAccessTask(userId, task.vlevel === undefined ? (await Task.findByPk(task.id)) : task, scope),
    isClient: !!scope.isClient,
    scope,
  };
}

/** 바꾸려는 필드 중 권한이 없는 것 — 비어 있으면 통과. */
function deniedFields(fields, ctx) {
  return fields.filter((f) => FIELD_RULES[f] && !FIELD_RULES[f](ctx));
}

// 요청 업무의 모양 — 만들 때(createTask)와 넘길 때(reassign asRequest)가 같은 값을 쓴다
const requestFields = (userId) => ({ source: 'internal_request', request_by_user_id: userId, request_ack_at: null });
const addRequesterReviewer = (taskId, userId, isClient, transaction) => TaskReviewer.findOrCreate({
  where: { task_id: taskId, user_id: userId },
  defaults: { task_id: taskId, user_id: userId, is_client: isClient, added_by_user_id: userId },
  transaction,
});

/** 담당자 변경 이력 한 줄 — 사람이 읽는 기록이라 id 가 아니라 이름(2026-08-25). */
async function assigneeChangeEvent(prevId, nextId) {
  const [fromU, toU] = await Promise.all([
    prevId ? User.findByPk(prevId, { attributes: ['id', 'name', 'username'] }) : null,
    nextId ? User.findByPk(nextId, { attributes: ['id', 'name', 'username'] }) : null,
  ]);
  const nm = (u) => (u ? (u.name || u.username || `#${u.id}`) : '—');
  return { event_type: 'assignee_change', target_user_id: nextId, note: `${nm(fromU)} → ${nm(toU)}` };
}

/**
 * 담당자가 바뀐 **뒤** 부수효과 — ①새 담당자가 Cue 면 자동 실행(#81) ②새 담당자에게 알림(본인 지정이면 생략).
 *   PUT /tasks/:id 와 reassign() 이 같은 함수를 부른다.
 */
async function afterAssigneeChange({ task, prevAssigneeId, actorUserId, cueInstruction = null }) {
  const next = task.assignee_id;
  // 메일 답변 업무면 메일 «답변 담당» 거울을 맞춘다(services/mailReplyTask — 두 값이 갈라지는 길을 두지 않는다, Fable C6).
  if (task.email_thread_id && next !== prevAssigneeId) {
    try { await require('../mailReplyTask').mirrorAssigneeFromTask(task); } catch (e) { console.warn('[mailReplyTask mirror]', e.message); }
  }
  // Cue 에이전트(내 PC) 일감이 걸린 업무면 멈춘다 — 서버 Cue 자동 실행보다 **먼저**(두 실행자 겹침 방지 · docs/cue-agent §2-3).
  //   env 가 없으면 DB 조회 없이 끝난다(OFF 불변) · 실패해도 담당자 변경은 막지 않는다.
  // 사람이 담당을 다시 정했다 — 초대 수락을 기다리던 맡기기는 끝(services/taskPendingAssign)
  if (next !== prevAssigneeId) await require('../taskPendingAssign').clearTask(task.id).catch((e) => console.warn('[taskPendingAssign clear]', e.message));
  if (next !== prevAssigneeId) await require('../cueAgent/hooks').onAssigneeChanged([task.id], actorUserId);
  if (!next || next === prevAssigneeId) return;
  try {
    const cueBiz = await Business.findByPk(task.business_id, { attributes: ['cue_user_id'] });
    if (cueBiz?.cue_user_id && next === cueBiz.cue_user_id) {
      const { executeForTask } = require('../cue_task_executor');
      executeForTask(task.id, { triggeredBy: actorUserId, ...(cueInstruction ? { commentNote: cueInstruction } : {}) })   // 맡기기 창의 직접 지시
        .then((r) => console.log('[cue_task_executor] reassign', task.id, r.ok ? 'ok' : `skip: ${r.reason}`))
        .catch((e) => console.error('[cue_task_executor] reassign crash', e.message));
    }
  } catch (e) { console.warn('[afterAssigneeChange cue]', e.message); }
  if (next !== actorUserId) {
    const wsName = await workspaceName(task.business_id);
    // 미확인 긴급 요청이면 새 담당자에게 «[긴급]» 알림 하나로 대신한다(services/urgentTaskNotify — 같은 사건 두 통 금지)
    if (await require('../urgentTaskNotify').notifyUrgentRequest(task, { actorUserId, wsName })) return;
    notifyTask({
      userId: next, task, wsName,
      action: 'task_assigned', body: `"${task.title}"`, ctaLabel: CTA.viewTask,
    });
  }
}

/**
 * 담당자 변경 — PUT /tasks/:id 와 **같은 규칙**(FIELD_RULES.assignee_id · assertAssignable · 이력 · Cue 자동 실행 · 알림).
 *   외부 AI 에이전트(#439 assign_task)가 지나는 문. 같은 사람으로 바꾸면 아무것도 안 한다(changed:false).
 */
//   asRequest — «요청» 으로 넘긴다(확인 단계 + 넘긴 사람이 컨펌자). 맡긴 할 일을 초대받은 사람이 수락한 때(services/taskPendingAssign).
async function reassign(task, actor, { assigneeId, asRequest = false } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const next = assigneeId === null ? null : Number(assigneeId);
  if (next !== null && !Number.isInteger(next)) return fail('invalid_assignee');
  const ctx = await fieldContext(task, subj.subjectId, subj.platformRole);
  if (deniedFields(['assignee_id'], ctx).length) return fail('forbidden_fields:assignee_id', 403);
  if (next === task.assignee_id) return done({ task, changed: false });
  if (next !== null) {
    const chk = await assertAssignable(next, task.business_id, task.project_id);
    if (!chk.ok) return fail(`cannot_assign:${chk.reason}`, 403);
    if (await require('../mailReplyTask').replyAssigneeBlocked(task, next)) return fail('assignee_cannot_see_mail', 400);
  }
  const prevAssigneeId = task.assignee_id;
  const ev = await assigneeChangeEvent(prevAssigneeId, next);
  const t = await sequelize.transaction();
  try {
    const request = asRequest && next && next !== subj.subjectId;
    // 이미 다른 사람이 요청한 업무면 요청자는 그대로 둔다 — 넘긴 사람은 컨펌자로만 더한다
    const asker = request && task.request_by_user_id && Number(task.request_by_user_id) !== next ? task.request_by_user_id : subj.subjectId;
    await task.update({ assignee_id: next, ...(request ? requestFields(asker) : {}) }, { transaction: t });
    await TaskStatusHistory.create({ task_id: task.id, actor_user_id: subj.subjectId, ...ev }, { transaction: t });
    if (next) await absorbWatchers(task.id, [next], t);
    if (request) await addRequesterReviewer(task.id, subj.subjectId, false, t);
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  await afterAssigneeChange({ task, prevAssigneeId, actorUserId: subj.subjectId });
  audit(actor, {
    action: 'task.reassign', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { assignee_id: prevAssigneeId }, newValue: { assignee_id: next },
  });
  return done({ task, changed: true });
}

/**
 * 제목·설명·결과물·중요도 수정 — PUT 과 같은 책임선(제목=작성자·담당자·owner/admin · 설명=**작성자만** ·
 *   결과물=**담당자만** · 중요도=제목과 같은 집합). 지금 부르는 곳은 AI 도구 update_task 하나다.
 *   결과물은 PUT 과 같은 잠금(편집 상태에서만 — canEditBodyInStatus)을 본다. 버전 박제는 명시 동작이라 여기서 하지 않는다.
 *   fields.mode — 'replace'(기본 · PUT 과 같은 뜻) | 'append'(설명·결과물 끝에 덧붙인다 · 옛 평문은 HTML 로 바꾼 뒤 잇는다 ·
 *   끝이 이미 같은 내용이면 건너뛰고 skipped_duplicate 에 칸 이름). 빈 값('' · null) = 비움(null 저장).
 *   설명·결과물 값은 **HTML** 로 받는다(마크다운 변환은 도구 쪽 — services/agent/markdown).
 */
async function updateFields(task, actor, fields = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const patch = {};
  if (fields.title !== undefined) {
    const title = String(fields.title || '').trim();
    if (!title) return fail('title required');
    patch.title = title.slice(0, 300);
  }
  const mode = fields.mode === 'append' ? 'append' : 'replace';
  const { plainToHtml } = require('../agent/markdown');
  // 덧붙이기 중복 건너뛰기(2026-10-27 Fable) — 칸 끝이 이미 같은 내용이면 다시 붙이지 않는다(AI 재시도·같은 요청 반복).
  const squash = (h) => String(h || '').replace(/\s+/g, ' ').trim();
  const skipped = [];
  const merged = (key, prev, next) => {
    if (next === null || next === '') return null;   // 빈 값 = 비움(<p></p> 를 남기지 않는다)
    if (mode !== 'append') return String(next);
    const before = plainToHtml(prev || '').trim();
    if (!before || before === '<p></p>') return String(next);
    if (squash(before).endsWith(squash(next))) { skipped.push(key); return undefined; }
    return before + String(next);
  };
  if (fields.description !== undefined) {
    const v = merged('description', task.description, fields.description);
    if (v !== undefined) patch.description = v;
    if (descriptionTooLong(patch.description)) return fail('description_too_long', 400);
  }
  if (fields.body !== undefined) {
    const v = merged('body', task.body, fields.body);
    if (v !== undefined) patch.body = v;
    if (patch.body != null && patch.body.length > BODY_MAX_CHARS) return fail('body_too_long', 400);
  }
  if (fields.priority_level !== undefined) {
    if (fields.priority_level !== null && !['low', 'normal', 'high', 'urgent'].includes(fields.priority_level)) return fail('invalid_priority');
    patch.priority_level = fields.priority_level;
  }
  // 2026-10-12 Cue 범위 확장 — 분류·예상 시간(FIELD_RULES 가 누가 바꿀 수 있는지 정한다: 예상 시간은 담당자·관리자)
  if (fields.category !== undefined) patch.category = fields.category === null ? null : String(fields.category).trim().slice(0, 100) || null;
  if (fields.estimated_hours !== undefined) {
    const h = fields.estimated_hours === null ? null : Number(fields.estimated_hours);
    if (h !== null && (!Number.isFinite(h) || h < 0 || h > 1000)) return fail('invalid_hours');
    patch.estimated_hours = h;
  }
  // 추진과제(그룹) — 이 업무 프로젝트의 그룹만, null 이면 빼기(2026-10-27 AI 앱 그룹 배정 · 화면 PUT 1219 와 같은 규칙).
  //   같은 프로젝트 안 정리라 보는 사람이 바뀌지 않는다. 누가 바꾸나는 FIELD_RULES.workstream_id.
  if (fields.workstream_id !== undefined) {
    if (fields.workstream_id === null) patch.workstream_id = null;
    else {
      const wsId = Number(fields.workstream_id);
      if (!task.project_id || !Number.isInteger(wsId) || wsId <= 0) return fail('invalid_workstream', 400);
      const { ProjectWorkstream } = require('../../models');
      const ws = await ProjectWorkstream.findOne({ where: { id: wsId, project_id: task.project_id, business_id: task.business_id }, attributes: ['id'] });
      if (!ws) return fail('invalid_workstream', 400);
      patch.workstream_id = wsId;
    }
  }
  const keys = Object.keys(patch);
  if (!keys.length && !skipped.length) return fail('no_fields');
  // 권한·잠금은 건너뛴 칸까지 본다 — 못 쓰는 사람에게 «이미 있음» 으로 답하지 않는다
  const ctx = await fieldContext(task, subj.subjectId, subj.platformRole);
  const denied = deniedFields([...keys, ...skipped], ctx);
  if (denied.length) return fail(`forbidden_fields:${denied.join(',')}`, 403);
  if ((patch.body !== undefined || skipped.includes('body')) && !canEditBodyInStatus(task.status)) return fail(`body_locked:${task.status}`, 409);
  if (!keys.length) return done({ task, changed: false, skipped_duplicate: skipped });
  const before = { title: task.title, priority_level: task.priority_level, category: task.category, estimated_hours: task.estimated_hours, workstream_id: task.workstream_id ?? null };
  // 설명·결과물의 옛 원문을 감사에 통째로 남긴다 — 업무엔 버전 이력이 없어 교체·비움의 유일한 복구 경로다(Fable 2026-10-27, 자르지 않는다)
  if (patch.description !== undefined) before.description = task.description ?? null;
  if (patch.body !== undefined) before.body = task.body ?? null;
  const t = await sequelize.transaction();
  try {
    await task.update(patch, { transaction: t });
    if (patch.title !== undefined && patch.title !== before.title) {
      await TaskStatusHistory.create({ task_id: task.id, actor_user_id: subj.subjectId, event_type: 'title_change', note: `${before.title} → ${patch.title}` }, { transaction: t });
    }
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  // 미확인 요청을 긴급으로 올린 순간에만(전이) 담당자에게 강조 알림 — PUT /tasks/:id 와 같은 함수
  if (patch.priority_level === 'urgent' && before.priority_level !== 'urgent') {
    require('../urgentTaskNotify').notifyUrgentRequest(task, { actorUserId: subj.subjectId })
      .catch((e) => console.warn('[updateFields urgent]', e.message));
  }
  audit(actor, {
    action: 'task.update_fields', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: before, newValue: { fields: keys, mode },
  });
  return done({ task, changed: true, skipped_duplicate: skipped });
}

// ─────────────────────────────────────────────
// 태그 바꾸기 — 화면(PUT /api/tasks/:id/tags)과 Cue·외부 AI 가 같은 함수(2026-10-12 라우트 인라인을 옮겼다).
//   권한: 작성자·담당자·owner/admin·platform_admin(라우트와 같은 집합). 같은 워크스페이스 태그만.
//   반복 업무면 seriesTargetIds 로 범위를 정하고, 회차마다 «이번에 뺀 것만 빼고 넣은 것만 넣는다».
// ─────────────────────────────────────────────
const MAX_TAGS_PER_TASK = 10;
async function setTags(task, actor, { tagIds = [], seriesScope } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const { assertMemberOrAbove } = require('../../middleware/access_scope');
  if (!(await assertMemberOrAbove(subj.subjectId, task.business_id, subj.platformRole))) return fail('forbidden', 403);
  const ctx = await fieldContext(task, subj.subjectId, subj.platformRole);
  if (!(ctx.isCreator || ctx.isAssignee || ctx.isOwnerOrAdmin)) return fail('forbidden_field_tags', 403);
  const { TaskTag, TaskTagLink } = require('../../models');
  const wanted = [...new Set((Array.isArray(tagIds) ? tagIds : []).map(Number).filter((n) => Number.isFinite(n) && n > 0))];
  if (wanted.length > MAX_TAGS_PER_TASK) return fail('too_many_tags');
  const valid = wanted.length
    ? await TaskTag.findAll({ where: { id: { [Op.in]: wanted }, business_id: task.business_id }, attributes: ['id'] })
    : [];
  if (valid.length !== wanted.length) return fail('unknown_tags');
  const { attachTagsTo } = require('../../routes/task_tags');
  const existing = await TaskTagLink.findAll({ where: { task_id: task.id } });
  const before = existing.map((l) => l.tag_id).sort((a, b) => a - b);
  const after = valid.map((x) => x.id).sort((a, b) => a - b);
  if (JSON.stringify(before) === JSON.stringify(after)) {
    const [row] = await attachTagsTo([{ id: task.id }], task.business_id);
    return done({ task, tags: row.tags, changed: false });
  }
  const { seriesTargetIds } = require('../taskSeriesScope');
  const { ids: targetIds, scope: appliedScope } = await seriesTargetIds(task, seriesScope);
  const toAdd = after.filter((id) => !before.includes(id));
  const toRemove = before.filter((id) => !after.includes(id));
  for (const tid of targetIds) {
    if (toRemove.length) await TaskTagLink.destroy({ where: { task_id: tid, tag_id: { [Op.in]: toRemove } } });
    if (toAdd.length) {
      const have = (await TaskTagLink.findAll({ where: { task_id: tid, tag_id: { [Op.in]: toAdd } }, attributes: ['tag_id'] })).map((l) => l.tag_id);
      const missing = toAdd.filter((id) => !have.includes(id));
      if (missing.length) await TaskTagLink.bulkCreate(missing.map((tag_id) => ({ task_id: tid, tag_id })));
    }
  }
  const [row] = await attachTagsTo([{ id: task.id }], task.business_id);
  audit(actor, {
    action: 'task.tags_update', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { tag_ids: before }, newValue: { tag_ids: after, series_scope: appliedScope, applied_to: targetIds.length },
  });
  const io = getIO();
  if (io) {
    const { serializeTaskForBroadcast } = require('../taskBroadcast');
    const base = await serializeTaskForBroadcast(task.id, task.business_id);
    const payload = { ...(base || task.toJSON()), tags: row.tags, actor_user_id: subj.subjectId };
    require('../taskRoom').emitTask(io, 'task:updated', payload, { businessId: task.business_id, projectId: task.project_id }).catch((e) => console.warn('[emitTask]', e.message));   // 공개 범위 반영
  }
  return done({ task, tags: row.tags, changed: true });
}

// ─────────────────────────────────────────────
// 프로젝트 옮기기 (#463, 2026-10-08 Fable 설계 READY) — 사람(PUT /tasks/:id)과 외부 AI(move_task_to_project)가 **같은 판정**을 쓴다.
//   prepareMove = 판정 + 패치(쓰지 않는다) — 미리보기도 이것을 먼저 본다(거절될 요청에 확인 토큰을 내주지 않는다).
//   afterMove   = 저장 뒤 이력·회차 동반·떠난 방 알림 — PUT 과 moveToProject 가 같이 부른다.
//   ★ 프로젝트를 바꾸면 **그 프로젝트의 고객이 업무를 보게 된다**(canAccessTask 의 projectClientProjectIds 축).
// ─────────────────────────────────────────────
// 반복 시리즈의 원본(parent) — 실데이터는 recurrence_parent_id NULL 이지만 모델 주석은 «자기 id» 라고 적어 둔다. 둘 다 원본으로 본다.
const isSeriesParent = (task) => !!task.recurrence_rule && (!task.recurrence_parent_id || task.recurrence_parent_id === task.id);
const openOccurrencesWhere = (task) => ({
  recurrence_parent_id: task.id, id: { [Op.ne]: task.id }, business_id: task.business_id,
  status: { [Op.notIn]: ['completed', 'canceled'] },
});

async function clientVisibilityDelta(task, nextProjectId) {
  const { ProjectClient } = require('../../models');
  const pids = [task.project_id, nextProjectId].filter(Boolean);
  if (!pids.length || task.project_id === nextProjectId) return { gain: [], lose: [] };
  const rows = await ProjectClient.findAll({
    where: { project_id: { [Op.in]: pids }, contact_user_id: { [Op.ne]: null } },
    attributes: ['project_id', 'contact_user_id', 'contact_name', 'client_id'],
  });
  const plain = task.get ? task.get({ plain: true }) : { ...task };
  const after = { ...plain, project_id: nextProjectId };
  const seen = new Set();
  const gain = []; const lose = [];
  for (const r of rows) {
    if (seen.has(r.contact_user_id)) continue;
    seen.add(r.contact_user_id);
    const scope = await getUserScope(r.contact_user_id, task.business_id);
    // 같은 술어로 전·후를 잰다 — 담당·작성·요청·컨펌·대화 참여 같은 다른 연결이 있으면 바뀌지 않는다
    const b = await canAccessTask(r.contact_user_id, plain, scope);
    const a = await canAccessTask(r.contact_user_id, after, scope);
    if (b === a) continue;
    let name = r.contact_name || null;
    let company = null;
    if (r.client_id) {
      const c = await Client.findOne({ where: { id: r.client_id, business_id: task.business_id }, attributes: ['display_name', 'company_name'] }).catch(() => null);
      if (c) { name = name || c.display_name || null; company = c.company_name || null; }
    }
    (a ? gain : lose).push({ user_id: r.contact_user_id, name, company });
  }
  return { gain, lose };
}

async function prepareMove(task, actor, { projectId, assigneeId } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const ctx = await fieldContext(task, subj.subjectId, subj.platformRole);
  if (deniedFields(['project_id'], ctx).length) return fail('forbidden_fields:project_id', 403);
  const next = projectId === null || projectId === undefined || projectId === '' ? null : Number(projectId);
  if (next !== null && !Number.isInteger(next)) return fail('invalid_project', 400);
  let target = null;
  if (next !== null) {
    // 남의 워크스페이스 id 는 없는 id 와 같은 응답 — 존재 여부를 흘리지 않는다
    target = await Project.findOne({ where: { id: next, business_id: task.business_id }, attributes: ['id', 'name', 'status'] });
    if (!target) return fail('invalid_project', 404);
    // 볼 수 없는 프로젝트로 옮기지 않는다(2026-10-16 프로젝트 가시성) — 없는 id 와 같은 응답
    if (!(await require('../../middleware/access_scope').userCanSeeProject(subj.subjectId, task.business_id, target.id, subj.platformRole))) return fail('invalid_project', 404);
    // 닫힌 프로젝트에 산 업무를 넣으면 목록에서 사라진다. 닫힌 곳에서 **빼내는** 것은 허용(구출 경로)
    if (target.status === 'closed' && task.project_id !== next) return fail('project_closed', 409);
  }
  // 배정 때 막는 게이트를 이관으로 우회하지 않는다 — 외부 파트너 담당자·컨펌자는 새 프로젝트 참여자여야 한다
  if (task.project_id !== next) {
    // 같은 요청이 담당자도 바꾸면(PUT) 바뀔 담당자로 본다 — 그 사람의 배정 검사는 PUT 이 새 프로젝트 기준으로 따로 한다
    const changingAssignee = assigneeId !== undefined && assigneeId !== task.assignee_id;
    if (task.assignee_id && !changingAssignee) {
      const chk = await assertAssignable(task.assignee_id, task.business_id, next);
      if (!chk.ok) return { ...fail('external_assignee_not_in_project', 409), user_id: task.assignee_id };
    }
    const reviewers = await TaskReviewer.findAll({ where: { task_id: task.id }, attributes: ['user_id'] });
    for (const r of reviewers) {
      const chk = await assertAssignable(r.user_id, task.business_id, next);
      if (!chk.ok) return { ...fail('external_reviewer_not_in_project', 409), user_id: r.user_id };
    }
  }
  const patch = task.project_id === next ? {} : { project_id: next, workstream_id: null };
  return done({ patch, oldProjectId: task.project_id || null, target, subjectId: subj.subjectId });
}

/** 저장 뒤 — 이력 한 줄(이름) · 반복 부모면 미완 회차 동반 · 떠난 프로젝트 방 알림. PUT 과 moveToProject 가 같이 부른다. */
async function afterMove(task, oldProjectId, { actorUserId, transaction, skipHistory } = {}) {
  const next = task.project_id || null;
  if (oldProjectId === next) return { moved_occurrences: 0 };
  if (!skipHistory) {
    const [fromP, toP] = await Promise.all([
      oldProjectId ? Project.findByPk(oldProjectId, { attributes: ['id', 'name'], transaction }) : null,
      next ? Project.findByPk(next, { attributes: ['id', 'name'], transaction }) : null,
    ]);
    await TaskStatusHistory.create({
      task_id: task.id, actor_user_id: actorUserId || null, event_type: 'project_change',
      note: `${fromP ? fromP.name : '—'} → ${toP ? toP.name : '—'}`,
    }, { transaction });
  }
  let movedOccurrences = 0;
  if (isSeriesParent(task)) {
    const [n] = await Task.update({ project_id: next, workstream_id: null }, { where: openOccurrencesWhere(task), transaction });
    movedOccurrences = n;
  }
  return { moved_occurrences: movedOccurrences };
}

function signalLeftProject(task, oldProjectId) {
  if (!oldProjectId || oldProjectId === (task.project_id || null)) return;
  const io = getIO();
  if (!io) return;
  // 신호만 — 받는 화면은 id 로 다시 읽는다. 떠난 프로젝트 목록에서 빠져야 한다
  const payload = { id: task.id, business_id: task.business_id, project_id: task.project_id || null };
  require('../projectRoom').emitProject(io, oldProjectId, 'task:updated', payload);
  require('../projectRoom').emitProject(io, oldProjectId, 'inbox:refresh', { reason: 'task_moved', task_id: task.id });
}

/** 미리보기 — 실행과 같은 판정 + 고객 가시성 변화. */
async function previewMove(task, actor, { projectId } = {}) {
  const r = await prepareMove(task, actor, { projectId });
  if (!r.ok) return r;
  const next = r.data.patch.project_id !== undefined ? r.data.patch.project_id : (task.project_id || null);
  const delta = await clientVisibilityDelta(task, next);
  let occurrences = 0;
  if (isSeriesParent(task) && task.project_id !== next) occurrences = await Task.count({ where: openOccurrencesWhere(task) });
  return done({ ...r.data, nextProjectId: next, delta, occurrences, workstreamCleared: !!(task.workstream_id && task.project_id !== next) });
}

/** 실행 — 외부 AI(move_task_to_project)가 지나는 문. 같은 프로젝트면 아무것도 안 한다(changed:false). */
async function moveToProject(task, actor, { projectId } = {}) {
  const r = await prepareMove(task, actor, { projectId });
  if (!r.ok) return r;
  const { patch, oldProjectId, subjectId } = r.data;
  if (!Object.keys(patch).length) return done({ task, changed: false, moved_occurrences: 0 });
  let after;
  const t = await sequelize.transaction();
  try {
    await task.update(patch, { transaction: t });
    after = await afterMove(task, oldProjectId, { actorUserId: subjectId, transaction: t });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  signalLeftProject(task, oldProjectId);
  if (task.assignee_id && task.assignee_id !== subjectId) {
    notifyTask({
      userId: task.assignee_id, task, wsName: await workspaceName(task.business_id),
      action: 'task_project_moved', body: `"${task.title}"`, ctaLabel: CTA.viewTask, skipChannels: ['email'],
    });
  }
  audit(actor, {
    action: 'task.move_project', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { project_id: oldProjectId }, newValue: { project_id: task.project_id || null, moved_occurrences: after.moved_occurrences },
  });
  return done({ task, changed: true, moved_occurrences: after.moved_occurrences });
}

function audit(actor, entry) {
  // 외부 AI 에이전트(#439)를 거친 변경은 같은 행에 경유를 싣는다 — 사건을 두 행으로 쓰지 않고 «AI 가 한 일» 을 가른다.
  //   channel 은 표시·감사 전용이고 권한 판단에 쓰지 않는다(req 와 같은 지위).
  const via = actor?.channel?.kind === 'agent'
    ? { via: `agent:${actor.channel.provider || 'unknown'}`, agent_grant_id: actor.channel.grant_id || null }
    : null;
  const e = via && entry.newValue && typeof entry.newValue === 'object' ? { ...entry, newValue: { ...entry.newValue, ...via } } : entry;
  require('../auditService').logAudit(actor?.req || null, { userId: actor?.userId || null, ...e });
}

// 컨펌자들의 state + 정책 → 메인 status 재계산 (전이 규칙의 단일 원천).
//
// ★ 2026-09-12 (Irene): *"업무 승인, 컨펌 다 받으면 완료 상태가 되는데 그러면 담당자가 확인을 못하잖아.
//   승인완료함 << 이렇게 단계 하나 완료 앞에 있어야 하지 않아? 요청받은 것처럼 확인필요에 뜨고
//   업무리스트에도 그대로 있게 해서 다음 처리 하게."*
//   → 정책 충족 시 **`done_feedback`(승인완료·마무리 대기)** 으로 간다. 완료가 아니다.
//     `completed_at`·진행률 100 은 여기서 찍지 않는다 — 담당자가 완료를 누를 때 찍힌다.
//
//   이것은 2026-04-25 의 "done_feedback 폐지 → 컨펌 충족 시 즉시 completed" 결정을 **되돌린 것**이다.
//   같은 신고가 두 번 왔다(#282 "완료처리는 승인한 후 담당자가 승인한 걸 인지하고 해야 하는 건데").
//   그때는 자동완료를 유지하고 알림만 추가했는데, 알림은 "인지" 를 보장하지 못했다 — 단계로 만든다.
//   ★ ENUM 은 건드리지 않는다. `done_feedback` 은 값이 살아 있고 코드 경로만 0 이던 폐지값이라
//     운영 DB ALTER 가 필요 없다(모델 주석이 이 용도를 열어뒀다). ko/en 4관점 라벨도 이미 있다.
async function recalcStatusFromReviewers(task, transaction) {
  const reviewers = await TaskReviewer.findAll({ where: { task_id: task.id }, transaction });
  if (reviewers.length === 0) return task.status;
  // #206 on_hold·external_review 는 리뷰 라운드가 아니다 — 컨펌자 state 로 상태를 되살리면
  // 보류가 소리없이 풀린다(R4). 호출부가 전부 inReviewRound 가드 뒤에 있어 실위험은 낮지만 방어적 조기반환.
  if (['completed', 'canceled', 'not_started', 'waiting', 'in_progress',
    'on_hold', 'external_review'].includes(task.status)) return task.status;

  // 이 시점: reviewing / revision_requested 중 하나
  const hasRevision = reviewers.some((r) => r.state === 'revision');
  const approvedCount = reviewers.filter((r) => r.state === 'approved').length;
  const pendingCount = reviewers.filter((r) => r.state === 'pending').length;

  let target;
  if (hasRevision) {
    target = 'revision_requested';
  } else if (task.review_policy === 'all') {
    target = approvedCount === reviewers.length ? 'done_feedback' : 'reviewing';
  } else {
    // any: 1명이라도 승인하면 충족. 단 아무도 아직 안 봤으면 reviewing 유지.
    target = approvedCount >= 1 ? 'done_feedback' : 'reviewing';
    if (pendingCount === reviewers.length) target = 'reviewing';
  }
  if (target !== task.status) {
    // ★ 승인완료(done_feedback)는 **종료가 아니다** — completed_at 도 진행률 100 도 찍지 않는다.
    //   찍으면 "오늘 완료한 것"·주간 진척 그래프가 아직 안 끝난 일을 완료로 센다.
    await task.update({ status: target }, { transaction });
  }
  return target;
}

// ─────────────────────────────────────────────
// 행동 — 생성 (D-3 2A)
//
//   여태 업무 생성이 4곳에 복제돼 있었다: POST /tasks · ai-create/confirm · registerCandidate · copy.
//   같은 실패에 다른 에러 문자열, 같은 성공에 다른 부수효과(요청자 자동 컨펌자·Cue 실행·socket·알림)가
//   경로마다 미묘하게 달랐다. 여기로 모은다 — 단 **경로별로 의도된 차이**는 opts 로 보존한다
//   (통일 유혹 금지: 프론트가 그 차이에 기대고 있다).
// ─────────────────────────────────────────────

// 프로젝트 기본 담당자 후보를 우선순위대로 반환 — [기본담당자, PM…].
//   ★ 이 함수가 **단일 원천**이다. 화면(GET /api/projects/:id 의 resolved_default_assignee)과
//     생성(createTask)이 서로 다른 술어를 쓰면 "미리보기와 실제가 다른" 사고가 난다
//     (memory feedback_predicate_must_match_both_sides).
//   PM 은 복수일 수 있으므로 tie-break 를 명시한다 — role 순, 그다음 id 순 (결정적).
async function resolveProjectDefaultAssignee(projectId, businessId) {
  const { ProjectMember } = require('../../models');
  const prj = await Project.findOne({
    where: { id: projectId, business_id: businessId },
    attributes: ['id', 'default_assignee_user_id'],
  });
  if (!prj) return [];
  const out = [];
  if (prj.default_assignee_user_id) out.push(Number(prj.default_assignee_user_id));
  const pms = await ProjectMember.findAll({
    where: { project_id: projectId, is_pm: true },
    attributes: ['user_id', 'role', 'id'],
    order: [['role', 'ASC'], ['id', 'ASC']],
  });
  for (const pm of pms) {
    const uid = Number(pm.user_id);
    if (uid && !out.includes(uid)) out.push(uid);
  }
  return out;
}

/** 체인에서 **실제로 배정될 1명**을 고른다 — 후보 나열이 아니라 선정까지.
 *
 *  ★ resolveProjectDefaultAssignee 는 *후보 배열*만 준다. 실제 배정은 아래 선정 규칙까지
 *    거쳐야 정해지고, 그 결과는 **보는 사람(subjectId)에 따라 달라진다**(후보가 본인이면 본인에서 끝).
 *    그래서 화면이 배열의 [0] 을 그냥 보여주면 "미리보기 ≠ 실제" 가 된다.
 *    createTask 와 GET /api/projects/:id 가 **이 함수 하나**를 공유한다
 *    (memory feedback_predicate_must_match_both_sides — 게이트 술어는 양쪽이 같아야 한다).
 *
 *  @returns {{ userId: number|null, fromChain: boolean }}
 *    userId=null 이면 체인이 아무도 못 골랐다는 뜻 — 호출측이 생성자로 폴백한다.
 *    fromChain=false 는 "체인이 고른 타인이 아니다"(본인이거나 미선정) — 요청 둔갑 판정에 쓰인다.
 */
async function pickProjectAssignee(projectId, businessId, subjectId) {
  const chain = await resolveProjectDefaultAssignee(projectId, businessId);
  for (const cand of chain) {
    if (!cand) continue;
    // ★ 후보가 **본인**이면 거기서 끝난다 — 건너뛰면 안 된다.
    //   `continue` 로 넘기면 "기본담당자 = 나" 인 프로젝트에서 내 업무가 PM 에게 배정되고
    //   내부요청으로 둔갑해(자동 컨펌자 + 배정 알림) 엉뚱한 사람에게 알림이 간다.
    //   본인 배정은 요청이 아니므로 fromChain 은 세우지 않는다(반복은 어차피 산다).
    if (Number(cand) === Number(subjectId)) return { userId: Number(subjectId), fromChain: false };
    // 배정 불가(탈퇴·타 워크스페이스)면 403 이 아니라 다음 후보로 폴백한다 —
    //   기본값 때문에 업무 생성 자체가 막히면 안 된다.
    const chk = await assertAssignable(cand, businessId, projectId);
    if (chk.ok) return { userId: Number(cand), fromChain: true };
  }
  return { userId: null, fromChain: false };
}

/** 새 업무를 만든다. 사람도 Cue 도 이 문을 지난다.
 *
 * @param actor   { kind, userId, onBehalfOfUserId?, platformRole?, req? }
 * @param params  업무 필드 (라우트가 파싱해서 넘긴다)
 * @param opts    경로별 차이:
 *   transaction        — 바깥 트랜잭션에 합류 (registerCandidate 가 candidate.update 와 원자적으로 묶는다)
 *   estimation         — { value, source, model } TaskEstimation 박제 (confirm 경로)
 *   autoAiEstimate     — 예측시간 미입력 시 백그라운드 AI 추정 (POST /tasks 만)
 *   keepEstimateForCue — 요청 업무라도 담당=Cue 면 예측시간 저장 (confirm 경로 §5.7 예외)
 *   demoteCueAssignee  — 담당=Cue 면 등록자로 강등 (registerCandidate — 실행 트리거가 없는 경로)
 *   autoReviewerIsClient — 요청자 자동 컨펌자의 is_client 값 (POST 는 실값, 나머지는 false)
 *   autoReviewer — false 면 요청 업무여도 요청자 자동 컨펌자를 붙이지 않는다(메일 답변 업무만 — services/mailReplyTask)
 *   skipCueExecute     — Cue 자동 실행 트리거 억제
 *
 * params.asRequest — «요청하기» 뜻(2026-11-18, Irene «권고대로» · Fable 설계 docs/TASK_REQUEST_INTENT_DESIGN.md §4).
 *   요청 = (asRequest === true ∨ 만든 사람이 고객) ∧ 담당자 ≠ 만든 사람. 그 밖에 남을 담당으로 넣은 것은 **배정 업무**
 *   (source manual · request_by NULL · 자동 컨펌자 없음 · 확인 단계 없음 — 담당자에게 배정 알림은 간다).
 *   기본은 false — 지금 동작을 지킬 길(메일 답변·급여 송금)만 명시 true.
 */
async function createTask(actor, params = {}, opts = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const subjectId = subj.subjectId;

  const businessId = Number(params.businessId);
  const title = String(params.title || '').trim();
  if (!businessId) return fail('business_id required');
  if (!title) return fail('title required');
  if (descriptionTooLong(params.description)) return fail('description_too_long', 400);

  // 워크스페이스 접근권 — 멤버(owner/member/admin) 또는 고객(Client)
  const bm = await BusinessMember.findOne({ where: { user_id: subjectId, business_id: businessId } });
  let isClient = false;
  if (!bm) {
    const cl = await Client.findOne({ where: { user_id: subjectId, business_id: businessId } });
    if (!cl) return fail('forbidden', 403);
    isClient = true;
  }

  // 메뉴 권한 (신설 봉합) — 고객은 비적용(위 Client 규칙이 판단)
  if (!isClient) {
    const menu = await assertMenuWrite(subjectId, businessId, 'qtask', subj.platformRole, actor);
    if (!menu.ok) return menu;
  }
  // 산출물은 고객이 고르지 않는다(docs/TASK_DELIVERABLES_DESIGN.md §3.2) — 조용히 버리지 않고 만들기 전에 거절.
  if (isClient && Array.isArray(params.outputKindIds) && params.outputKindIds.length) return fail('forbidden_field_output_kinds', 403);

  // source / request_by 자동 판정: 담당자 ≠ 생성자 → 내부 요청 (생성자가 요청자)
  //   담당자 미지정 → 등록자 본인 (옛 POST /tasks · confirm 동작: `assignee_id || req.user.id`).
  //   단 후보 등록 경로만 '미배정'(명시적 null)을 남길 수 있다 — 옛 registerCandidate 동작.
  const projectId = params.projectId || null;
  let finalAssignee = params.assigneeId || null;

  // 프로젝트 기본 담당자 체인 (Irene: "기본 담당자 적용된 것도 제대로 안되고 있어. PM은 기본으로 안넣는 거야?")
  //   여태 담당자 미지정이면 **무조건 생성자**여서, 프로젝트에 설정해 둔 기본 담당자와 PM 이 통째로
  //   무시됐다. 우선순위: 프로젝트 기본담당자 → PM → 생성자.
  //   ★ 담당자를 **명시했으면 절대 개입하지 않는다** — 사용자가 고른 값을 덮으면 사고다.
  //   ★ 배정 불가(탈퇴·타 워크스페이스)면 403 이 아니라 다음 후보로 폴백한다 — 기본값 때문에
  //     업무 생성 자체가 막히면 안 된다.
  //   ★ 선정 규칙은 pickProjectAssignee 단일 원천이다 — 화면 미리보기가 같은 함수를 쓴다.
  if (!finalAssignee && projectId && !opts.allowUnassigned) {
    const picked = await pickProjectAssignee(projectId, businessId, subjectId);
    if (picked.userId) {
      finalAssignee = picked.userId;
    }
  }
  if (!finalAssignee) finalAssignee = opts.allowUnassigned ? null : subjectId;

  // 멀티테넌트 격리 — project_id·client_id 는 반드시 이 워크스페이스 소속이어야 한다.
  //   여태 workstream 분기에서만 project 소속을 봤고 일반 경로는 무검증이라, 다른 워크스페이스의
  //   project/client id 를 자기 task 에 붙일 수 있었다(Fable F1). 모든 createTask 진입점 공통 봉합.
  if (projectId) {
    const prj = await Project.findOne({ where: { id: projectId, business_id: businessId }, attributes: ['id'] });
    if (!prj) return fail('invalid_project', 400);
    // 볼 수 없는 프로젝트에 붙이지 않는다(2026-10-16 프로젝트 가시성 — access_scope 한 곳)
    if (!(await require('../../middleware/access_scope').userCanSeeProject(subjectId, businessId, prj.id, subj.platformRole))) return fail('not_project_member', 403);
  }
  if (params.clientId) {
    const cl = await Client.findOne({ where: { id: params.clientId, business_id: businessId }, attributes: ['id'] });
    if (!cl) return fail('invalid_client', 400);
  }

  // 고객은 자기 자신에게 업무를 만들 수 없다 — 멤버에게 '요청' 만 가능
  if (isClient && Number(finalAssignee) === Number(subjectId)) {
    return fail('Clients can only request tasks to members, not assign to themselves.', 403);
  }

  // 담당자 배정 게이트 — 본인 외를 담당자로 지정할 때만. 멤버=전체 / 외부 파트너=그 프로젝트 참여자만 /
  //   그 외(타 워크스페이스·유령)=차단. 에러 문자열 `cannot_assign:` 은 계약이다 (caller 들이 regex 분기).
  if (finalAssignee && Number(finalAssignee) !== Number(subjectId)) {
    const chk = await assertAssignable(finalAssignee, businessId, projectId);
    if (!chk.ok) return fail(`cannot_assign:${chk.reason}`, 403);
  }

  // Cue 를 담당자로 승격 금지 (등록 경로 전용) — 그 경로엔 실행 트리거가 없어 아무도 안 하는 좀비 업무가 된다.
  const biz = await Business.findByPk(businessId, {
    attributes: ['cue_user_id', 'name', 'brand_name'],
    ...(opts.transaction ? { transaction: opts.transaction } : {}),
  });
  const cueUserId = biz?.cue_user_id || null;
  if (opts.demoteCueAssignee && cueUserId && Number(cueUserId) === Number(finalAssignee)) {
    finalAssignee = subjectId;   // 책임 주체는 사람
  }

  // 술어 둘 (Fable §4-2) — 옛 isInternalRequest 하나가 다섯 가지 일을 했다.
  //   assignedToOther : 남이 담당 → 담당자 알림 · 예측시간(담당자의 캐파)
  //   isRequest       : «요청하기» 뜻 ∧ 남이 담당 → source·request_by·자동 컨펌자·긴급 알림·확인 단계
  //   고객은 토글이 없고 자기에게 배정할 수 없으므로(위 780) 언제나 요청이다.
  //   미배정 업무는 둘 다 아니다(옛 `finalAssignee && ...` 가드).
  const assignedToOther = !!finalAssignee && Number(finalAssignee) !== Number(subjectId);
  const isRequest = assignedToOther && (params.asRequest === true || isClient);
  const assigneeIsCue = cueUserId && Number(finalAssignee) === Number(cueUserId);

  // PERMISSION_MATRIX §5.7 — 남에게 요청하는 업무의 예측시간은 요청자가 정하지 않는다
  //   (담당자가 ack 후 본인 캐파에 맞춰 정한다). 단 담당=Cue 면 예외 — AI 에겐 캐파 협상이 없다.
  //   ★ 2026-11-18 — 요청이 아닌 배정 업무도 같다(«담당자만 입력» 은 뜻이 아니라 담당자가 누구냐의 문제, Fable §4-5).
  const keepEstimate = !assignedToOther || (opts.keepEstimateForCue && assigneeIsCue);
  const effectiveEstimatedHours = keepEstimate ? (params.estimatedHours || null) : null;

  // ★ 반복설정은 담당자와 무관하게 살린다 (2026-10-12 Irene: *"왜 내가 담당자가 아니면 반복하기 기능을
  //   못 써? 쓸 수 있어야 해."*). 반복 주기는 «언제 또 해야 하는 일인가» — 의뢰 명세(발주자 영역)다
  //   (FIELD_RULES.recurrence_rule 도 작성자 ∨ owner/admin). 예측시간과 달리 담당자 캐파가 아니다.
  //   옛 §5.7 sanitize 는 요청자가 고른 주기를 조용히 버려 정기 요청이 일회성이 됐고, 담당자는 FIELD_RULES 상
  //   주기를 고칠 수도 없어 «아무도 못 정하는» 상태였다.
  // sanitizeRRule 이 정규화한 값으로 아래에서 덮어쓴다(대문자·RRULE: 접두 제거) → let.
  let effectiveRecurrenceRule = params.recurrenceRule || null;
  if (assignedToOther && params.estimatedHours && !keepEstimate) {
    console.warn(`[createTask] requester=${subjectId} assignee=${finalAssignee} — 예측시간 sanitize (책임선 분리)`);
  }

  // 그룹(워크스트림) 배치 — 그 프로젝트 소속인지 검증 (멀티테넌트·오배치 차단)
  let effectiveWorkstreamId = null;
  if (params.workstreamId != null) {
    if (!projectId) return fail('invalid_workstream');
    const { ProjectWorkstream } = require('../../models');
    const prj = await Project.findOne({ where: { id: projectId, business_id: businessId } });
    if (!prj) return fail('invalid_workstream');
    const ws = await ProjectWorkstream.findOne({ where: { id: params.workstreamId, project_id: projectId } });
    if (!ws) return fail('invalid_workstream');
    effectiveWorkstreamId = params.workstreamId;
  }

  // 정기업무 — due_date 필수, RRULE 검증, 다음 발생일 계산
  let nextOccurrenceAt = null;
  if (effectiveRecurrenceRule) {
    if (!params.dueDate) {
      return fail('due_date is required for recurring tasks (it serves as the first occurrence)');
    }
    // ★ 검증은 단일 관문 sanitizeRRule 을 지난다 (Fable 구현 검증 2026-08-30 권고).
    //   여기서 parseString 만 하면 `FREQ=HOURLY` 가 그대로 저장돼 시리즈 발생일이 영구 고착된다
    //   — AI 경로만 막고 이 문(일반 생성 API)을 열어 두면 같은 값이 다른 문으로 들어온다.
    const { sanitizeRRule } = require('../rruleFromRecurrence');
    const { computeNextOccurrence } = require('../recurringTaskGenerator');
    const checked = sanitizeRRule(effectiveRecurrenceRule);
    if (!checked.rule) return fail(`Invalid recurrence_rule: ${checked.reason}`);
    effectiveRecurrenceRule = checked.rule;
    const next = computeNextOccurrence(effectiveRecurrenceRule, params.dueDate, 1);
    nextOccurrenceAt = next ? next.toISOString().slice(0, 10) : null;
  }

  // ── 출처 연결(대화방·메시지·메일 스레드)은 이 워크스페이스 것만 — 남의 id 를 붙여 두면 표시 경로가
  //   바뀌는 순간 새는 연결이 된다(2026-10-09 보안점검). 실패시키지 않고 연결만 버린다: Cue·추출 흐름이
  //   엉뚱한 id 하나 때문에 업무 생성 전체를 잃지 않게.
  if (params.conversationId || params.sourceMessageId || params.emailThreadId) {
    const M = require('../../models');
    if (params.conversationId) {
      const ok = await M.Conversation.findOne({ where: { id: params.conversationId, business_id: businessId }, attributes: ['id', 'business_id', 'project_id', 'client_id', 'channel_type'] });
      // 볼 수 있는 방만 출처로 — 사적 대화방은 참여자만(2026-10-09 D3).
      if (!ok || !(await require('../../middleware/access_scope').canAccessConversation(subjectId, ok))) { params = { ...params, conversationId: null, sourceMessageId: null }; }
    }
    if (params.sourceMessageId) {
      const msg = await M.Message.findByPk(params.sourceMessageId, { attributes: ['id', 'conversation_id', 'kind'] });
      if (msg && msg.kind === 'system') params = { ...params, sourceMessageId: null };   // 초대 안내줄은 업무 원본이 아니다
      const conv = msg && msg.kind !== 'system' ? await M.Conversation.findOne({ where: { id: msg.conversation_id, business_id: businessId }, attributes: ['id', 'business_id', 'project_id', 'client_id', 'channel_type'] }) : null;
      if (!conv || !(await require('../../middleware/access_scope').canAccessConversation(subjectId, conv))) params = { ...params, sourceMessageId: null };
    }
    if (params.emailThreadId && M.EmailThread) {
      const th = await M.EmailThread.findOne({ where: { id: params.emailThreadId, business_id: businessId }, attributes: ['id'] });
      if (!th) params = { ...params, emailThreadId: null, sourceEmailMessageId: null };
    }
  }

  // 공개 범위·보안등급(2026-10-12) — 멤버만 고를 수 있다(고객이 만든 것은 늘 기본값 L3·general).
  //   검증은 수정(PUT)과 같은 함수(services/taskVisibility). AI 에이전트 도구는 이 값을 넘기지 않는다.
  let visFields = { vlevel: 'L3', target_member_ids: null, security_level: 'general' };
  if (!isClient && (params.vlevel !== undefined || params.targetMemberIds !== undefined || params.securityLevel !== undefined)) {
    const base = { business_id: businessId, vlevel: 'L3', target_member_ids: null, security_level: 'general' };
    const vis = await require('../taskVisibility').normalizeVisibilityPatch(base, {
      vlevel: params.vlevel, target_member_ids: params.targetMemberIds, security_level: params.securityLevel, project_id: projectId,
    });
    if (!vis.ok) return fail(vis.code, vis.http || 400);
    visFields = { ...visFields, ...vis.patch };
    delete visFields.share_token; delete visFields.shared_at; delete visFields.share_expires_at; delete visFields.share_password_hash;
  }

  // ── 쓰기 (외부 트랜잭션이 있으면 합류, 없으면 자체 개설) ──
  const external = !!opts.transaction;
  const t = opts.transaction || await sequelize.transaction();
  let task;
  try {
    task = await Task.create({
      business_id: businessId,
      project_id: projectId,
      title,
      description: params.description !== undefined ? params.description : null,
      assignee_id: finalAssignee,
      status: params.status || 'not_started',
      due_date: params.dueDate || null,
      start_date: params.startDate || null,
      estimated_hours: effectiveEstimatedHours,
      category: params.category || null,
      // #353 ⑤ — 중요도. 위 주석은 "컬럼이 없어 저장되는 척만 한다" 였는데, 컬럼을 만들었다.
      //   ★ priority_order(주간 랭킹)와 **다른 개념**이다. 정렬에 개입하지 않는다.
      //   ★ 화이트리스트로만 받는다 — LLM 이 'medium' 같은 없는 값을 내면 조용히 NULL 로 떨군다.
      //     ENUM 에 없는 값을 그대로 넘기면 MySQL strict 모드에서 **저장 전체가 실패**한다.
      priority_level: PRIORITY_LEVELS.includes(params.priorityLevel) ? params.priorityLevel : null,
      // 마감 알림(2026-12-15 · docs/TASK_REMINDER_DESIGN.md) — 고객은 못 켠다 · 마감일 없으면 없음 · 허용값만(검증은 라우트가 400). 발송 몫은 모델 훅.
      ...(!isClient && params.dueDate && require('../taskReminder').normalizeReminderInput(params.reminderMinutes ?? null).value != null
        ? { reminder_minutes: require('../taskReminder').normalizeReminderInput(params.reminderMinutes).value, reminder_set_by: subjectId } : {}),
      source_message_id: params.sourceMessageId || null,
      conversation_id: params.conversationId || null,
      email_thread_id: params.emailThreadId || null,
      source_email_message_id: params.sourceEmailMessageId || null,
      client_id: params.clientId || null,
      qnote_session_id: params.qnoteSessionId || null,
      planned_week_start: params.plannedWeekStart || null,
      workstream_id: effectiveWorkstreamId,
      from_candidate_id: params.fromCandidateId || null,
      body: params.body || undefined,
      progress_percent: params.progressPercent || undefined,
      created_by: subjectId,
      source: isRequest ? 'internal_request' : (params.source || 'manual'),
      created_via: params.createdVia || null,   // provenance 표시 전용(예: 'cue'). source·권한 무관.
      //   ★ 외부 AI 앱(MCP 에이전트)이 만든 것은 'agent' — 옛: null 이라 화면이 사람이 만든 것과 구분 못 했다(0-J).
      ...(params.createdVia ? {} : (actor?.channel?.kind === 'agent' ? { created_via: 'agent' } : {})),
      request_by_user_id: isRequest ? subjectId : null,
      cue_kind: params.cueKind || null,
      cue_context_ref: params.cueContextRef || null,
      recurrence_rule: effectiveRecurrenceRule,
      recurrence_parent_id: null,
      next_occurrence_at: nextOccurrenceAt,
      // 주요 업무 — 템플릿에서 옮겨 온 표시(docs/TASK_TEMPLATE_DETAIL_DESIGN.md). 안 넘기면 모델 기본값(false).
      ...(params.isMilestone ? { is_milestone: true } : {}),
      ...visFields,   // 공개 범위·보안등급 — 위에서 검증(고객은 기본값)
    }, { transaction: t });

    // 요청 업무 — 요청자를 컨펌자로 자동 등록. 담당자가 곧장 '완료' 하지 못하고 요청자 승인을 거친다.
    //   (책임선 = 권한선 — 발주자가 결과물 컨펌 권한을 가진다)
    //   ★ opts.autoReviewer === false 는 그 결과물이 곧 «보낸 것» 인 업무만 — 메일 답변 업무(services/mailReplyTask):
    //     보낸 답장 뒤의 컨펌은 뜻 없는 단계라 담당자가 답장하면 닫힌다(Fable 2026-10-22 결정). 요청자에게는 완료 알림이 간다.
    if (isRequest && opts.autoReviewer !== false) {
      await addRequesterReviewer(task.id, subjectId, opts.autoReviewerIsClient !== undefined ? !!opts.autoReviewerIsClient : isClient, t);
    }

    // 태그 — 이 워크스페이스 사전에 **이미 있는** 태그만 붙인다(새로 만들지 않는다 — Fable B 판정 3 ③).
    //   남의 워크스페이스 id 가 섞이면 통째로 거절한다(routes/task_tags PUT /:id/tags 와 같은 규칙·상한).
    if (Array.isArray(params.tagIds) && params.tagIds.length) {
      const { TaskTag, TaskTagLink } = require('../../models');
      const wanted = [...new Set(params.tagIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
      if (wanted.length > 10) throw Object.assign(new Error('too_many_tags'), { actionCode: 'too_many_tags' });
      const valid = await TaskTag.findAll({ where: { id: wanted, business_id: businessId }, attributes: ['id'], transaction: t });
      if (valid.length !== wanted.length) throw Object.assign(new Error('invalid_tag'), { actionCode: 'invalid_tag' });
      await TaskTagLink.bulkCreate(wanted.map((tag_id) => ({ task_id: task.id, tag_id })), { transaction: t });
    }
    // 산출물 — 이 워크스페이스 사전 id 만 · 10개 이하(services/taskOutputKinds.linkOnCreate, 어긋나면 actionCode 로 거절)
    if (Array.isArray(params.outputKindIds) && params.outputKindIds.length) await require('../taskOutputKinds').linkOnCreate(task, params.outputKindIds, businessId, t);

    // AI 추천 예측값 박제 (confirm 경로 — 이미 값을 갖고 왔다).
    //   예측시간이 §5.7 로 sanitize 됐으면(요청 업무) 예측 row 도 남기지 않는다 — 옛 동작 그대로.
    if (opts.estimation && opts.estimation.value && effectiveEstimatedHours) {
      await TaskEstimation.create({
        task_id: task.id,
        business_id: businessId,
        value: opts.estimation.value,
        source: opts.estimation.source || 'ai',
        model: opts.estimation.model || null,
      }, { transaction: t });
    }

    if (!external) await t.commit();
  } catch (e) {
    if (!external) await t.rollback();
    if (e && e.actionCode && !external) return fail(e.actionCode, 400);
    throw e;
  }

  // ── 부수효과 — 커밋된 뒤에만 발화한다 ──
  //    외부 트랜잭션이면 그쪽이 커밋할 때 실행되도록 afterCommit 에 건다. 안 그러면 아직 없는 업무로
  //    알림이 나가거나(롤백 시 유령 알림), 롤백된 업무를 화면에 그린다.
  const fire = () => afterCreate({
    task, businessId, projectId, subjectId, actor, isRequest, assignedToOther,
    cueUserId, biz, opts, params,
  }).catch((e) => console.warn('[createTask afterCreate]', e.message));
  if (external) t.afterCommit(fire); else fire();

  // 응답 형태는 라우트가 고른다 — 경로마다 다르다 (bare task / includes 붙은 fullJson).
  return done({ task, businessId, projectId, isRequest, assignedToOther });
}

// 생성 직후 부수효과 — socket · 알림 · 감사 · Cue 실행 · AI 예측
async function afterCreate({ task, businessId, projectId, subjectId, actor, isRequest, assignedToOther, cueUserId, biz, opts, params }) {
  const io = getIO();
  const full = await Task.findByPk(task.id, {
    include: [
      { model: Project, attributes: ['id', 'name'], required: false },
      { model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false },
      { model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false },
    ],
  });
  if (!full) return;   // 검증 스크립트 등에서 즉시 삭제된 경우
  const fullJson = full.toJSON();
  await applyMemberDisplayName([fullJson], businessId, ['assignee', 'requester']);

  // socket — project room + business room 양쪽 (Q Task 페이지는 business room 을 듣는다)
  if (io) {
    const payload = { ...fullJson, actor_user_id: actor.userId };
    require('../taskRoom').emitTask(io, 'task:new', payload, { businessId, projectId }).catch((e) => console.warn('[emitTask]', e.message));   // 공개 범위 반영
    io.to(`business:${businessId}`).emit('inbox:refresh', { reason: 'task_new', task_id: task.id });
    if (projectId) require('../projectRoom').emitProject(io, projectId, 'inbox:refresh', { reason: 'task_new', task_id: task.id });
  }

  // 알림 — 담당자 ≠ 생성자 일 때만 (본인이 본인에게 만든 업무는 noise)
  //   긴급으로 만든 요청이면 «[긴급]» 강조 알림 하나로 대신한다(services/urgentTaskNotify).
  //   ★ 2026-11-18 — 배정 업무(요청 아님)도 담당자는 알아야 한다 → 알림 조건은 assignedToOther. 긴급 강조는 요청만(Fable §4-4).
  const urgentSent = isRequest && task.assignee_id
    ? await require('../urgentTaskNotify').notifyUrgentRequest(task, {
      actorUserId: actor.userId, wsName: biz?.brand_name || biz?.name || null,
    }).catch(() => false)
    : false;
  if (assignedToOther && task.assignee_id && !urgentSent) {
    const { notify } = require('../../routes/notifications');
    const { buildTitle, recipientLang } = require('../notifyTitle');
    notify({
      userId: task.assignee_id,
      businessId,
      eventKind: 'task',
      // #281 — 제목 규약. 수신자 언어로 발송 시점 해석 (DB 박제 + push payload 라 프론트 t() 불가).
      title: buildTitle({
        feature: 'task', action: 'task_assigned', subject: `"${task.title}"`,
        lang: await recipientLang(task.assignee_id),
      }),
      body: tr(`"${task.title}"${task.due_date ? ` · 마감 ${String(task.due_date).slice(0, 10)}` : ''}`, `"${task.title}"${task.due_date ? ` · due ${String(task.due_date).slice(0, 10)}` : ''}`),
      link: taskLink(task.id),
      ctaLabel: CTA.viewTask,
      workspaceName: biz?.brand_name || biz?.name || null,
      // 자기 액션이 자기 토스트로 돌아오지 않게 (경로마다 달랐던 시그니처를 여기서 통일)
      actorUserId: actor.userId,
      entityType: 'task',
      entityId: task.id,
      ioApp: io || null,
    }).catch((e) => console.warn('[createTask notify]', e.message));
  }

  // 감사 — 생성은 CUD 다. 여태 3개 생성 경로 모두 감사 로그가 0건이었다.
  audit(actor, {
    action: 'task.create',
    targetType: 'task',
    targetId: task.id,
    businessId,
    newValue: {
      title: task.title,
      assignee_id: task.assignee_id,
      source: task.source,
      via: actor.kind === 'cue' ? 'cue' : 'user',
    },
  });

  // 담당 = Cue → 자동 실행 (이 트리거가 없으면 "Cue 에게 시켜줘" 로 만든 업무가 아무도 안 하는 업무가 된다)
  if (!opts.skipCueExecute && cueUserId && Number(task.assignee_id) === Number(cueUserId)) {
    const { executeForTask } = require('../cue_task_executor');
    executeForTask(task.id, { triggeredBy: actor.userId })
      .then((r) => console.log('[cue_task_executor]', task.id, r.ok ? 'ok' : `skip: ${r.reason}`))
      .catch((e) => console.error('[cue_task_executor] crash', e.message));
  }

  // 자동 AI 예측 — 예측시간이 비어 있고 Cue 업무가 아닐 때만 (POST /tasks 경로)
  if (opts.autoAiEstimate && full.title && (!full.estimated_hours || Number(full.estimated_hours) === 0) && !params.cueKind) {
    setImmediate(() => aiEstimateInBackground(task.id, businessId, projectId, actor.userId).catch(() => {}));
  }
}

// 백그라운드 AI 예측 — 실패해도 업무 생성에는 영향 없다
async function aiEstimateInBackground(taskId, businessId, projectId, actorUserId) {
  // 대표가 끌 수 있다 — 설정 › Cue «Cue 가 알아서 하는 일» (2026-12-25). 끄면 AI 를 부르지도 않는다.
  const biz = await Business.findByPk(businessId, { attributes: ['permissions'] });
  if (!require('../cueAutomations').autoEstimateOn(biz?.permissions)) return;
  const { callAiEstimate, AI_MODEL } = require('../../routes/task_estimations');
  const task = await Task.findByPk(taskId, { attributes: ['id', 'title', 'description'] });
  if (!task) return;
  const ai = await callAiEstimate(task.title, task.description || '', businessId, actorUserId);
  if (!ai || !ai.hours) return;
  // 아직 비어 있을 때만 채운다 — AI 가 답하는 몇 초 사이 사람이 적은 값을 덮지 않는다(2026-12-24).
  //   검사와 쓰기를 한 문장으로: 따로 읽고 쓰면 그 틈에 또 덮는다. 그 사이 삭제된 업무도 0행이라 여기서 끝난다.
  const [filled] = await Task.update({ estimated_hours: ai.hours }, {
    where: { id: taskId, [Op.or]: [{ estimated_hours: null }, { estimated_hours: 0 }] },
  });
  if (!filled) return;
  await TaskEstimation.create({
    task_id: taskId, business_id: businessId, value: ai.hours, source: 'ai', model: AI_MODEL,
  });

  const io = getIO();
  if (!io) return;
  // #277 — 여기가 표시명이 새던 자리다. assignee 를 include 만 하고 applyMemberDisplayName 을
  //   안 태우면, 프론트의 spread 병합({ ...t, ...task })이 화면에 이미 있던 워크스페이스
  //   표시명('루아')을 계정명('한수정')으로 **덮어쓴다**. 업무 생성 시 autoAiEstimate 가 도는
  //   행만 플립돼서 "같은 조건 4건 중 1건만 다름" 으로 보였다. serializeTaskForBroadcast 경유.
  const { serializeTaskForBroadcast } = require('../taskBroadcast');
  const base = await serializeTaskForBroadcast(taskId, businessId);
  if (!base) return;
  const payload = {
    ...base,
    latest_estimation_source: 'ai',   // 방금 만든 row — toJSON 만으로는 이 파생 필드가 안 실린다
    actor_user_id: actorUserId,
    ai_estimate: true,
  };
  require('../taskRoom').emitTask(io, 'task:updated', payload, { businessId, projectId }).catch((e) => console.warn('[emitTask]', e.message));   // 공개 범위 반영
  io.to(`business:${businessId}`).emit('inbox:refresh', { reason: 'task_ai_estimate', task_id: taskId });
}

/** 업무 댓글. Cue 가 담당인 업무에 댓글이 달리면 Cue 가 읽고 결과를 갱신한다. */
async function createComment(actor, task, { content, visibility } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  const subjectId = subj.subjectId;

  const text = String(content || '').trim();
  if (!text) return fail('content_required');

  const scope = await getUserScope(subjectId, task.business_id, subj.platformRole);
  if (!(await canAccessTask(subjectId, task, scope))) return fail('forbidden', 403);

  // 고객은 shared 댓글만 — 내부 논의(internal)·개인 메모(personal)는 쓸 수 없다
  const allowed = ['personal', 'internal', 'shared'];
  let finalVis = allowed.includes(visibility) ? visibility : 'shared';
  if (scope.isClient) finalVis = 'shared';

  const comment = await TaskComment.create({
    task_id: task.id,
    user_id: subjectId,
    content: text,
    visibility: finalVis,
  });

  const full = await TaskComment.findByPk(comment.id, {
    include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
  });
  // 조회(GET /detail)와 **같은 모양**으로 맞춘다 — 저장 응답만 시각 이름이 달라
  // 새 댓글이 정렬 맨 위로 올라갔다 (utils/rowTimestamps.js 주석)
  const fullJson = serializeTaskComment(full);
  await applyMemberDisplayName([fullJson], task.business_id, ['author']);

  const io = getIO();
  if (io) io.to(`task:${task.id}`).emit('comment:new', fullJson);

  // 알림 — 개인 메모(personal)는 아무에게도 안 간다
  if (finalVis !== 'personal') {
    await notifyComment({ task, comment, subjectId, actor, io }).catch((e) => console.warn('[createComment notify]', e.message));
  }

  // Cue 가 담당이고 검토 중이면 — 댓글을 읽고 결과를 갱신한 뒤 답글을 남긴다.
  //   작성자가 Cue 자신이면 실행하지 않는다 (무한 루프).
  await maybeCueRespondToComment({ task, comment, subjectId, io }).catch((e) => console.warn('[createComment cue]', e.message));

  return done(fullJson);
}

async function notifyComment({ task, comment, subjectId, actor, io }) {
  const { resolveMentions } = require('../mention_parser');
  const { notifyMany } = require('../../routes/notifications');
  // 멘션 받는 사람은 «그 업무를 볼 수 있는 사람» 만 — 못 보는 사람에게 알림 제목·미리보기로 업무가 새면 안 된다
  //   (2026-10-12 Fable: 남의 «나만 보기» 업무 댓글에 @대표 → 대표 알림에 업무 제목). 읽기 판정 한 곳(canAccessTask).
  const mentionedAll = await resolveMentions(comment.content, task.business_id, subjectId);
  const mentioned = [];
  for (const uid of mentionedAll) if (await canAccessTask(uid, task)) mentioned.push(uid);
  const mentionedSet = new Set(mentioned);

  const biz = await Business.findByPk(task.business_id, { attributes: ['name', 'brand_name'] });
  const wsName = biz?.brand_name || biz?.name || null;
  const preview = comment.content.length > 140 ? comment.content.slice(0, 140) + '…' : comment.content;
  const link = taskLink(task.id);

  // (a) 멘션 — 별도 토글(comment_mention)
  if (mentioned.length > 0) {
    notifyMany({
      userIds: mentioned, businessId: task.business_id, eventKind: 'comment_mention',
      // #281 — notifyMany 는 수신자마다 언어가 다르므로 titleSpec 으로 넘긴다.
      //   notify() 가 1인씩 부를 때 수신자 언어로 해석한다.
      titleSpec: { feature: 'task', action: 'task_comment_mention', subject: `"${task.title}"` },
      body: preview, link, ctaLabel: CTA.viewComment, workspaceName: wsName,
    // ★ 2026-10-05 (Irene: *"새 댓글은 왜 알림에서 내용이 안보이고 플랜큐에서 확인하라고 해?
    //   메시지처럼 댓글도 미리보기 되어야"*) — 채팅과 같은 «앞 40자»(services/outsidePreview).
    //   #407 의 걱정(긴 내용·붙여넣은 값)은 40자 자르기로 막고, 누가 무슨 얘기인지는 보이게 한다.
    //   개인 메모(personal)는 위에서 아예 알리지 않는다.
    previewPolicy: 'excerpt',
      actorUserId: actor.userId, entityType: 'task', entityId: task.id, ioApp: io,
    }).catch((e) => console.warn('[notify comment_mention task]', e.message));
  }

  // (b) 일반 댓글 — 담당자 + 작성자 + 요청자 + 컨펌자 + 참조자 (본인·멘션됨 제외)
  const reviewers = await TaskReviewer.findAll({ where: { task_id: task.id }, attributes: ['user_id'] });
  const recipients = new Set();
  if (task.assignee_id) recipients.add(task.assignee_id);
  if (task.created_by) recipients.add(task.created_by);
  if (task.request_by_user_id) recipients.add(task.request_by_user_id);
  for (const r of reviewers) if (r.user_id) recipients.add(r.user_id);
  for (const id of await activeWatcherIds(task)) recipients.add(id);   // 참조자 — 대화는 알아야 한다(상태 전이는 안 보낸다)
  recipients.delete(subjectId);
  for (const m of mentionedSet) recipients.delete(m);
  if (recipients.size === 0) return;

  // 알림 제목의 작성자 이름 — 워크스페이스 표시명(없으면 계정 이름). 문서 댓글(post_actions.notifyComment)과 같은 규칙.
  //   ★ 2026-10-16 — 옛 코드는 이메일 앞부분(«member1»)을 썼다. 같은 사람이 문서 댓글 알림엔 «이디자», 업무 댓글 알림엔
  //   «member1» 로 떠 다른 사람처럼 읽혔다. 이름이 비면 이메일 앞부분으로 떨어진다(옛 동작).
  const author = await User.findByPk(subjectId, { attributes: ['email', 'name'] });
  const { getMemberDisplayName } = require('../displayName');
  const dn = await getMemberDisplayName(task.business_id, subjectId, author?.name || null).catch(() => null);
  const authorName = dn?.name || author?.email?.split('@')[0];
  notifyMany({
    userIds: [...recipients], businessId: task.business_id, eventKind: 'task',
    // #281 — `Q Task · 새 댓글 · {작성자} · "{업무명}"`. 첫 토큰이 기능명이라 출처가 먼저 읽힌다.
    titleSpec: { feature: 'task', action: 'task_comment', subject: (lang) => `${authorName || tr('누군가', 'Someone')(lang)} · "${task.title}"` },
    body: preview, link, ctaLabel: CTA.viewComment, workspaceName: wsName,
    // ★ 2026-10-05 (Irene: *"새 댓글은 왜 알림에서 내용이 안보이고 플랜큐에서 확인하라고 해?
    //   메시지처럼 댓글도 미리보기 되어야"*) — 채팅과 같은 «앞 40자»(services/outsidePreview).
    //   #407 의 걱정(긴 내용·붙여넣은 값)은 40자 자르기로 막고, 누가 무슨 얘기인지는 보이게 한다.
    //   개인 메모(personal)는 위에서 아예 알리지 않는다.
    previewPolicy: 'excerpt',
    actorUserId: actor.userId, entityType: 'task', entityId: task.id, ioApp: io,
  }).catch((e) => console.warn('[notify task comment]', e.message));
}

async function maybeCueRespondToComment({ task, comment, subjectId, io }) {
  const biz = await Business.findByPk(task.business_id, { attributes: ['cue_user_id'] });
  const cueUserId = biz?.cue_user_id || null;
  const isCueAssigned = cueUserId && cueUserId === task.assignee_id && task.cue_kind;
  const authorIsNotCue = subjectId !== cueUserId;
  // 검토 중일 때만 — 아직 시작도 안 한 업무에 댓글 달았다고 Cue 가 뛰쳐나가지 않는다
  const isReviewable = task.status === 'reviewing' || task.status === 'revision_requested';
  if (!isCueAssigned || !authorIsNotCue || !isReviewable) return;

  setImmediate(async () => {
    try {
      const { executeForTask } = require('../cue_task_executor');
      const r = await executeForTask(task.id, { commentNote: comment.content, triggeredBy: comment.user_id });
      if (!r.ok) { console.log('[cue_task_executor comment]', task.id, 'skip:', r.reason); return; }

      const reply = await TaskComment.create({
        task_id: task.id, user_id: cueUserId,
        content: '댓글을 반영해 결과를 업데이트했어요. 위 본문을 확인해주세요.',
        visibility: 'shared',
      });
      const replyFull = await TaskComment.findByPk(reply.id, {
        include: [{ model: User, as: 'author', attributes: ['id', 'name', 'name_localized'] }],
      });
      const liveIo = io || getIO();
      if (liveIo && replyFull) {
        const replyJson = replyFull.toJSON();
        await applyMemberDisplayName([replyJson], task.business_id, ['author']);
        liveIo.to(`task:${task.id}`).emit('comment:new', replyJson);
      }
      console.log('[cue_task_executor comment]', task.id, 'ok');
    } catch (e) { console.error('[cue_task_executor comment crash]', e.message); }
  });
}

// ─────────────────────────────────────────────
// 행동 — 담당자
// ─────────────────────────────────────────────

/** 담당자가 요청을 확인했다 (not_started → waiting) */
async function ack(task, actor) {
  if (!(await isAssignee(task, actor.userId))) return fail('only_assignee', 403);
  if (task.source === 'manual') return fail('not_required_for_manual');
  if (task.request_ack_at) return fail('already_acked');

  const t = await sequelize.transaction();
  try {
    await task.update({
      request_ack_at: new Date(),
      status: task.status === 'not_started' ? 'waiting' : task.status,
    }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'ack', actorUserId: actor.userId, actorRole: 'assignee', transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  broadcastTask(task, 'task:updated', actor.userId);
  notifyTask({
    userId: task.request_by_user_id || task.created_by,
    task, wsName: await workspaceName(task.business_id), excludeUserId: actor.userId,
    action: 'task_ack',
    ctaLabel: CTA.viewTask,
  });
  return done(task);
}

/** 담당자가 결과물을 제출하고 컨펌 라운드를 시작한다 */
/**
 * 지금 결과물을 **한 회차로 남긴다** (Irene 2026-09-07).
 *   "업무상세 결과물에 새버전 결과 추가버튼 만들어달라고. 자꾸 직원이 댓글에 달잖아."
 * 여태 회차가 생기는 문은 submitReview 하나뿐이라 중간 결과를 남길 자리가 없었고,
 * 그래서 담당자가 **댓글**에 결과물을 붙였다 — 결과물과 대화가 섞이고 이력에도 안 남는다.
 *
 * 규칙은 submitReview 의 박제와 같게 유지한다:
 *   · 회차 번호는 **박제 목록의 최대치 +1**(review_round 로 구하면 되돌리기 백업과 겹친다)
 *   · 첨부는 id 만 담는다(파일 복제 X)
 *   · 결과물은 담당자만 — 책임선에 직급 예외 없음
 *   · startNew 면 **같은 트랜잭션에서** 본문을 비운다(나뉘면 한쪽만 반영된 상태가 생긴다)
 */
async function saveDeliverableVersion(task, actor, { note = null, startNew = false } = {}) {
  if (!(await isAssignee(task, actor.userId))) return fail('only_assignee', 403);
  // 컨펌 중·닫힌 업무에서는 결과물이 잠긴다(routes/tasks.js body_locked 와 같은 집합).
  const OPEN = ['not_started', 'waiting', 'in_progress', 'revision_requested', 'on_hold'];
  if (!OPEN.includes(task.status)) return fail('body_locked', 409);

  // 빈 결과물은 회차로 남기지 않는다 — 목록만 늘고 뜻이 없다.
  const plain = String(task.body || '').replace(/<[^>]*>/g, '').trim();
  if (!plain) return fail('empty_body', 400);

  const { TaskDeliverableVersion, TaskAttachment } = require('../../models');
  let attachmentIds = null;
  try {
    const atts = await TaskAttachment.findAll({
      where: { task_id: task.id, context: 'task' }, attributes: ['id'],
    });
    attachmentIds = atts.map((a) => a.id);
  } catch { /* 첨부 조회 실패가 박제를 막지 않는다 — 본문이 본질이다 */ }

  const t = await sequelize.transaction();
  let created;
  try {
    const maxRound = await TaskDeliverableVersion.max('round', { where: { task_id: task.id }, transaction: t });
    created = await TaskDeliverableVersion.create({
      task_id: task.id,
      round: (Number(maxRound) || 0) + 1,
      body: task.body,
      attachment_ids: attachmentIds,
      submitted_by: actor.userId || null,
      note: note ? String(note).slice(0, 1000) : null,
    }, { transaction: t });
    if (startNew) await task.update({ body: '' }, { transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    throw e;
  }

  // ★ 2026-09-08 — 여기가 `createAuditLog(...)` 였다. **이 파일에 없는 이름**이라
  //   `ReferenceError` 로 500 이 났다(운영 실측 `POST /api/tasks/330/deliverable-versions` 500 ×2).
  //   더 나쁜 것은 **회차 행은 이미 커밋된 뒤**라, 사용자에게는 "회차로 남기지 못했습니다" 라고
  //   말하면서 실제로는 남았다는 점이다. 이 파일의 감사 헬퍼는 `audit(actor, entry)` 하나다.
  audit(actor, {
    action: 'task.deliverable_version', targetType: 'task', targetId: task.id,
    businessId: task.business_id,
    newValue: { round: created.round, start_new: startNew, note },
  });
  // 다른 기기·다른 사람 화면에도 즉시 (CLAUDE.md §16) — 전이 경로와 같은 함수를 쓴다.
  try {
    await task.reload();
    broadcastTask(task, 'task:updated', actor.userId);
  } catch (e) { console.warn('[saveDeliverableVersion broadcast]', e.message); }

  return done({ id: created.id, round: created.round, start_new: startNew });
}

async function submitReview(task, actor, { note = null, body = undefined } = {}) {
  if (!(await isAssignee(task, actor.userId))) return fail('only_assignee', 403);
  if (['completed', 'canceled'].includes(task.status)) return fail('task_closed');
  // #206 보류는 "일이 멈춤"의 선언 — 우회 전진 금지. 해제 후 진행한다.
  // (external_review 는 전진 허용 — 외부 컨펌 끝내고 내부 컨펌 직행은 자연스럽다.)
  if (task.status === 'on_hold') return fail('task_on_hold');

  // 사람은 컨펌자를 명시적으로 지정해야 한다 (Cue 는 자동 등록 — taskTransition.autoReviewer).
  const reviewers = await TaskReviewer.count({ where: { task_id: task.id } });
  if (reviewers === 0) return fail('no_reviewers_add_first');

  // ★ 제출 시점의 본문을 **같이** 받아 한 트랜잭션에 쓴다.
  //   전에는 화면의 자동저장(PUT)과 제출(POST)이 경합해 **마지막 타이핑이 박제본에서 빠질 수** 있었다
  //   (자동저장은 2초 debounce 인데 제출이 그것을 기다리지 않았다 — Fable 설계 게이트 2026-09-05).
  //   `submitForReview` 는 이미 `bodyUpdates` 를 받아 status 전이와 함께 커밋하고 그 값을 박제한다.
  const r = await submitForReview({
    task, actorUserId: actor.userId, actorRole: 'assignee',
    actingForUserId: actor.onBehalfOfUserId || null, note,
    ...(body !== undefined ? { bodyUpdates: { body } } : {}),
  });
  if (!r.ok) return fail(r.reason);

  // 운영 #271 — "확인요청을 할 때도 원하면 댓글이 남겨지는 메시지 입력이 되게 해야 할 것 같아."
  //   note 는 여태 TaskStatusHistory 에만 들어가서 '이력' 탭에만 보였다. 컨펌자가 실제로 읽는 곳은
  //   대화(댓글) 흐름이라, 승인(system_approve)·반려(system_revision)와 같은 방식으로 댓글로도 남긴다.
  //   ★ kind 는 'user' 를 쓴다 — 새 ENUM 값을 넣으면 운영 DB ALTER 가 필요한데,
  //     이 글은 실제로 담당자가 쓴 말이라 시스템 댓글로 분류할 이유도 없다.
  //   ★ 전이는 이미 커밋됐다. 댓글 생성이 실패해도 전이를 되돌리지 않는다(보조 기록) — 대신 로그를 남긴다.
  if (note) {
    try {
      await TaskComment.create({
        task_id: task.id,
        user_id: actor.userId,
        content: note,
        visibility: 'internal',
        kind: 'user',
      });
    } catch (e) {
      console.warn('[submitReview note comment]', e.message);
    }
  }
  return done(task);
}

/** 담당자가 컨펌 요청을 취소한다 (reviewing → in_progress) */
async function cancelReview(task, actor) {
  if (!(await isAssignee(task, actor.userId))) return fail('only_assignee', 403);
  const r = await cancelReviewTransition({ task, actorUserId: actor.userId });
  if (!r.ok) return fail(r.reason);
  return done(task);
}

/** 담당자 최종 완료 — 컨펌자가 있으면 이 문이 아니라 컨펌 라운드를 지나야 한다 */
async function complete(task, actor) {
  if (!(await isAssignee(task, actor.userId))) return fail('only_assignee', 403);
  // 이미 닫힌 업무는 이 문으로 다시 열리지 않는다 (submitReview 와 같은 가드).
  //   ★ canceled → completed 뒤집힘 차단. my-week 는 canceled 를 포함하므로 리스트 퀵액션이
  //     취소된 업무를 완료로 되살릴 수 있었다. completed 재호출도 completed_at 을 덮어쓴다.
  if (['completed', 'canceled'].includes(task.status)) return fail('task_closed');
  // #206 — 보류 중 완료 우회 금지 (submitReview 와 같은 이유)
  if (task.status === 'on_hold') return fail('task_on_hold');

  // 컨펌자가 있으면 완료는 컨펌 정책 충족으로만 일어난다 (recalcStatusFromReviewers 가 자동 전이).
  //   담당자가 이 라우트로 컨펌을 건너뛸 수 없다.
  // ★ 2026-09-12 — 단, **승인완료(done_feedback)** 는 이미 컨펌을 통과한 단계다.
  //   그 마무리는 담당자가 누른다(Irene: "그냥 완료처리 하더라도 멘트 보고 하던지").
  //   이 예외가 없으면 새 단계가 **아무도 닫을 수 없는 막다른 길**이 된다.
  // ★ 2026-11-18 — 술어는 taskTransition.completionBlockedByReview 한 벌(PUT 상태 드롭다운·revert 와 같다).
  if (await completionBlockedByReview(task.id, task.status)) return fail('not_ready_for_complete');

  const fromStatus = task.status;
  const t = await sequelize.transaction();
  try {
    // ★ 운영 #385 — 진행률을 같이 100 으로 채운다.
    //   여태 이 경로(리스트·팝아웃 **체크박스 빠른완료**)만 progress_percent 를 안 썼다.
    //   다른 완료 경로는 전부 채운다: PUT(routes/tasks.js:947) · PATCH /time(:406) ·
    //   컨펌 자동완료(recalcStatusFromReviewers). 이 하나만 빠져 있었다.
    //   주간 진척 그래프는 `예측시간 × 진행률` 이라 진행률이 0 이면 **완료해도 진척이 0** 이다.
    //   운영 실측(2026-08-28): 완료인데 진행률 0 인 업무 37건 · 이번 주만 예측 35.1h 가
    //   그래프에서 증발했다. "다 끝냈는데 그래프가 안 올라간다" 의 정체.
    //   ★ 그래프 계산식은 손대지 않는다(동결 영역) — 빠진 값을 채울 뿐이다.
    await task.update({ status: 'completed', completed_at: new Date(), progress_percent: 100 }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'completed',
      fromStatus, toStatus: 'completed',
      actorUserId: actor.userId, actorRole: 'assignee', transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  // 완료 → 담당자 Focus 세션 종료 (안 하면 좌측 배너 "포커스 중" 이 남는다)
  await syncFocusOnTaskStatus(task, fromStatus, 'completed');
  broadcastTask(task, 'task:updated', actor.userId);

  const wsNameDone = await workspaceName(task.business_id);
  // 이어지는 업무 — 다음 담당자는 바통 알림 한 통만 받는다(«완료» 알림에서 뺀다, docs/TASK_BATON_DESIGN.md §5-2)
  const batonTo = await require('../taskBaton/events').batonRecipientsOnDone(task.id);
  const requesterDone = task.request_by_user_id || task.created_by;
  if (!batonTo.has(Number(requesterDone))) notifyTask({
    userId: requesterDone,
    task, wsName: wsNameDone, excludeUserId: actor.userId,
    action: 'task_completed',
    ctaLabel: CTA.viewResult,
  });
  notifyWatchersCompleted(task, actor.userId, wsNameDone);
  return done(task);
}

/**
 * 취소 알림 — 담당자 + 의뢰자, 컨펌 라운드 중이었으면 컨펌자도(행위자 제외, 같은 사람 1통).
 *   행동 계층 cancel() 과 화면 PUT status=canceled 가 같이 부른다(#463 Fable 설계 2026-10-29).
 *   fromStatus 는 취소 **전** 상태 — 라운드 판정은 바뀌기 전 값으로 한다.
 */
async function notifyCanceled(task, actor, { fromStatus, reason = null, wsName } = {}) {
  try {
    const ids = [task.assignee_id, task.request_by_user_id || task.created_by];
    if (['reviewing', 'revision_requested'].includes(fromStatus)) {
      const reviewers = await TaskReviewer.findAll({ where: { task_id: task.id }, attributes: ['user_id'] });
      ids.push(...reviewers.map((r) => r.user_id));
    }
    // 이어지는 업무 — «앞 업무 취소» 바통 알림을 받을 다음 담당자는 뺀다(한 통만 · docs/TASK_BATON_DESIGN.md §5-2)
    const seen = new Set(await require('../taskBaton/events').batonRecipientsOnCancel(task.id));
    const name = wsName !== undefined ? wsName : await workspaceName(task.business_id);
    const clean = reason ? String(reason).trim().slice(0, 500) : '';
    const body = clean ? `"${task.title}" — ${clean}` : undefined;   // 보류 알림과 같은 모양
    for (const userId of ids) {
      if (!userId || seen.has(Number(userId))) continue;
      seen.add(Number(userId));
      notifyTask({
        userId, task, wsName: name, excludeUserId: actor.userId, action: 'task_canceled',
        body, previewPolicy: body ? 'excerpt' : undefined,
      });
    }
  } catch (e) { console.warn('[notifyCanceled]', e.message); }
}

/**
 * 취소 — 화면 PUT(status=canceled)과 같은 가드(FIELD_RULES.status · 닫힌 업무 거절 · 이력 · 방송).
 *   지금 부르는 곳은 메일 답변 업무(services/mailReplyTask — «답변 불필요»·«확인 완료»). completed_at 은 건드리지 않는다.
 */
async function cancel(task, actor, { reason = null, notifyReason, notify = true } = {}) {
  const subj = await resolveSubject(actor);
  if (!subj.ok) return subj;
  // 판정은 canChangeStatus — AI 미리보기·보류·되돌리기와 같은 술어(취소할 수 있는 사람이 되돌릴 수도 있다).
  //   FIELD_RULES.status 는 created_by 만 보고 request_by 를 안 봐서, 인수인계 뒤 미리보기는 토큰을 주고 실행은 403 이었다(Fable 검증 2026-10-29).
  if (!(await canChangeStatus(task, { ...actor, userId: subj.subjectId, platformRole: subj.platformRole }))) return fail('forbidden_fields:status', 403);
  if (['completed', 'canceled'].includes(task.status)) return fail('task_closed');
  const fromStatus = task.status;
  const t = await sequelize.transaction();
  try {
    await task.update({ status: 'canceled', hold_prev_status: null, hold_reason: null }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'status_change', fromStatus, toStatus: 'canceled',
      actorUserId: subj.subjectId, note: reason ? String(reason).slice(0, 200) : null, transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  await syncFocusOnTaskStatus(task, fromStatus, 'canceled');
  broadcastTask(task, 'task:updated', actor.userId);
  // 알림 본문의 사유는 사람이 쓴 글만 — 메일 경로의 코드값(mail_reply_not_needed)은 notifyReason:null 로 뺀다
  // notify:false — 서버 열쇠(상황판)가 닫을 때만 명시로 넘긴다(받는 사람은 상황판에서 방금 답한 담당자뿐 · Fable FIX-12). 이력·방송·감사는 그대로.
  if (notify !== false) await notifyCanceled(task, actor, { fromStatus, reason: notifyReason === undefined ? reason : notifyReason });
  audit(actor, {
    action: 'task.cancel', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { status: fromStatus }, newValue: { status: 'canceled', reason },
  });
  return done(task);
}

// ─────────────────────────────────────────────
// 행동 — 컨펌자
// ─────────────────────────────────────────────

async function loadReviewer(task, userId) {
  return TaskReviewer.findOne({ where: { task_id: task.id, user_id: userId } });
}
function inReviewRound(task) {
  return task.status === 'reviewing' || task.status === 'revision_requested';
}

/** 컨펌자 승인 — 정책 충족 시 recalc 가 자동으로 completed 로 전이시킨다 */
async function approve(task, actor, { note = null } = {}) {
  const reviewer = await loadReviewer(task, actor.userId);
  if (!reviewer) return fail('not_a_reviewer', 403);
  if (!inReviewRound(task)) return fail('not_reviewing');

  let newStatus = task.status;
  const t = await sequelize.transaction();
  try {
    await reviewer.update({ state: 'approved', action_at: new Date(), seen_at: reviewer.seen_at || new Date() }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'approve',
      actorUserId: actor.userId, actorRole: 'reviewer',
      round: task.review_round, note, transaction: t,
    });
    if (note) {
      await TaskComment.create({
        task_id: task.id, user_id: actor.userId,
        content: note, visibility: reviewer.is_client ? 'shared' : 'internal',
        kind: 'system_approve',
      }, { transaction: t });
    }
    newStatus = await recalcStatusFromReviewers(task, t);
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);

  const wsName = await workspaceName(task.business_id);
  if (task.status === 'done_feedback') {
    // 운영 #282 의 후속 — 2026-09-12 Irene 지시로 **단계**를 만들었다(위 recalcStatusFromReviewers 주석).
    //   승인이 끝났다는 사실은 요청자에게도, 마무리할 담당자에게도 간다.
    //   승인자==담당자면 excludeUserId 로 걸러진다.
    notifyTask({
      userId: task.request_by_user_id || task.created_by,
      task, wsName, excludeUserId: actor.userId,
      // ★ «완료» 가 아니라 «컨펌 승인» — 진짜 완료 알림은 담당자가 «최종 완료» 를 누를 때(complete) 한 번.
      //   옛: 여기서도 task_completed 라 요청자(고객)가 «완료» 를 두 번 받았다(2026-11-06 Irene «완료했는데 또 다시 뜸»).
      action: 'task_approved', ctaLabel: CTA.viewTask,
      body: tr(`"${task.title}" — 컨펌이 끝났습니다(담당자 마무리 대기)`, `"${task.title}" — approved (waiting for the assignee to finish)`),
    });
    notifyTask({
      userId: task.assignee_id, task, wsName, excludeUserId: actor.userId,
      action: 'task_approved',
      body: tr(`"${task.title}" — 컨펌이 끝났습니다. 내용을 확인하고 마무리해 주세요`, `"${task.title}" — approved. Please check it and finish the task`),
      ctaLabel: tr('마무리하기', 'Finish task'),
    });
  } else {
    notifyTask({
      userId: task.assignee_id, task, wsName, excludeUserId: actor.userId,
      action: 'task_approved',
      body: tr(`"${task.title}" — 다른 컨펌자 대기 중`, `"${task.title}" — waiting for other reviewers`),
      ctaLabel: CTA.viewTask,
    });
  }
  return done({ task, newStatus });
}

/**
 * 컨펌자 수정 요청 — 사유 필수. 단 이번 라운드에 이미 댓글로 고칠 점을 적었으면 비워도 된다(#466) —
 * 그때는 그 댓글(taskCommentContext.findRevisionRef 한 술어)을 사유로 삼는다: 알림 본문·Cue 재실행 노트가 그 댓글 본문.
 * Cue 가 담당자면 수정 노트를 물고 자동 재실행된다.
 */
async function requestRevision(task, actor, { note } = {}) {
  const text = String(note || '').trim();

  const reviewer = await loadReviewer(task, actor.userId);
  if (!reviewer) return fail('not_a_reviewer', 403);
  if (!inReviewRound(task)) return fail('not_reviewing');

  let ref = null;
  if (!text) {
    const { findRevisionRef } = require('../taskCommentContext');
    ref = await findRevisionRef({ taskId: task.id, reviewerUserId: actor.userId, clientReviewer: !!reviewer.is_client });
    if (!ref) return fail('note_required_for_revision');
  }
  // 담당자에게 닿는 «고칠 점» — 적은 사유, 비웠으면 가리킨 댓글 본문
  const feedback = text || String(ref.content).trim();

  let revisionComment = null;
  const t = await sequelize.transaction();
  try {
    await reviewer.update({ state: 'revision', action_at: new Date(), seen_at: reviewer.seen_at || new Date() }, { transaction: t });
    await task.update({ revision_seen_at: null }, { transaction: t });   // 담당자 «열어봄» 은 이 수정요청부터 다시
    // 수정 요청은 댓글을 반드시 남긴다 (#112 — 이 댓글에 참고 파일을 첨부한다).
    //   사유를 비웠으면 본문도 비운다 — «위 댓글 참고» 는 화면이 언어별로 그린다(DB 에 문구를 넣지 않는다).
    revisionComment = await TaskComment.create({
      task_id: task.id, user_id: actor.userId,
      content: text, visibility: reviewer.is_client ? 'shared' : 'internal',
      kind: 'system_revision',
    }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'revision',
      actorUserId: actor.userId, actorRole: 'reviewer',
      round: task.review_round, note: text || null, transaction: t,
    });
    await recalcStatusFromReviewers(task, t);
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);

  notifyTask({
    userId: task.assignee_id,
    task, wsName: await workspaceName(task.business_id), excludeUserId: actor.userId,
    action: 'task_revision',
    body: feedback.length > 140 ? feedback.slice(0, 140) + '…' : feedback,
    // 2026-10-21 (Irene: *"Q task 알림 중 PlanQ에서 내용을 확인하세요 라고 오는게 있어 … 내용 요약이 나오는게 기본"*)
    //   — 댓글·채팅과 같은 «앞 40자»(services/outsidePreview). 옛 internal_only 는 중립 문구만 보냈다.
    previewPolicy: 'excerpt',
    ctaLabel: CTA.startRevision,
  });
  // 함께 하는 사람에게도 — 같이 한 일이 되돌아왔다(2026-12-05 설계 2.3). 담당·행위자와 겹치면 한 통.
  try {
    const wsNameRv = await workspaceName(task.business_id);
    for (const id of await activeWatcherIds(task, { role: 'collaborator' })) {
      if (id === Number(task.assignee_id) || id === Number(actor.userId)) continue;
      notifyTask({ userId: id, task, wsName: wsNameRv, action: 'task_revision', body: feedback.length > 140 ? feedback.slice(0, 140) + '…' : feedback, previewPolicy: 'excerpt' });
    }
  } catch (e) { console.warn('[notify collaborators revision]', e.message); }

  // Cue 가 담당자면 수정 노트를 물고 자동 재실행.
  //   triggeredBy = 수정을 요청한 컨펌자(감사용). Cue 의 실행 권한은 여전히 **업무 위임자** 기준이다
  //   (트리거한 사람의 권한으로 올라타지 못한다 — project_agent_permission_model).
  const triggeredBy = actor.userId;
  try {
    const biz = await Business.findByPk(task.business_id, { attributes: ['cue_user_id'] });
    if (biz?.cue_user_id && biz.cue_user_id === task.assignee_id && task.cue_kind) {
      const { executeForTask } = require('../cue_task_executor');
      setImmediate(() => {
        executeForTask(task.id, { revisionNote: feedback, triggeredBy })
          .then((r) => console.log('[cue_task_executor revision]', task.id, r.ok ? 'ok' : `skip: ${r.reason}`))
          .catch((e) => console.error('[cue_task_executor revision crash]', e.message));
      });
    }
  } catch (e) { console.warn('[task_actions revision cue check]', e.message); }

  return done({ task, revisionCommentId: revisionComment?.id || null, revisionRefCommentId: ref?.id || null });
}

/** 컨펌자가 자기 판단을 되돌린다 (라운드당 1회) */
async function revertReviewerState(task, actor) {
  const reviewer = await loadReviewer(task, actor.userId);
  if (!reviewer) return fail('not_a_reviewer', 403);
  if (reviewer.state === 'pending') return fail('nothing_to_revert');
  if (reviewer.reverted_once) return fail('already_reverted_this_round');

  const t = await sequelize.transaction();
  try {
    await reviewer.update({ state: 'pending', reverted_once: true, action_at: new Date() }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'revert',
      actorUserId: actor.userId, actorRole: 'reviewer',
      round: task.review_round, transaction: t,
    });
    await recalcStatusFromReviewers(task, t);
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  return done(task);
}

/**
 * 결과물을 그 회차 내용으로 되돌린다 (#271·#307).
 *
 * **비파괴적이다** — 되돌리기 직전의 현재 본문을 새 회차로 먼저 박제한 뒤 덮는다.
 * 그래서 "되돌렸다가 다시 원래대로" 가 된다. 포스트 복원(routes/post_revisions.js)과 같은 계약.
 *
 * 권한 = 결과물(body) 편집 권한과 동일: 담당자 · 플랫폼관리자 · 워크스페이스 admin.
 * (routes/tasks.js FIELD_RULES.body 와 같은 집합 — owner 는 빠진다. 결과물은 수행자 영역이라
 *  owner 가 손대려면 컨펌 반려 워크플로우를 쓴다. CLAUDE.md §5.7)
 */
async function restoreDeliverable(task, actor, { versionId }) {
  const userId = actor.userId;
  const { TaskDeliverableVersion } = require('../../models');

  const assignee = await isAssignee(task, userId);
  const bm = await BusinessMember.findOne({ where: { business_id: task.business_id, user_id: userId } });
  const canEditBody = assignee || actor.platformRole === 'platform_admin' || bm?.role === 'admin';
  if (!canEditBody) return fail('forbidden_fields:body', 403);

  // 되돌리기도 **본문 쓰기**다 — PUT 라우트와 같은 문을 지나야 한다.
  //   이 검사가 없으면 컨펌 중·완료된 업무의 결과물을 이 경로로 우회해 바꿀 수 있다
  //   (버튼은 화면에서 감췄지만, 감춘 버튼은 가드가 아니다).
  const { canEditBodyInStatus } = require('../taskTransition');
  if (!canEditBodyInStatus(task.status)) return fail(`body_locked:${task.status}`, 409);

  const v = await TaskDeliverableVersion.findOne({ where: { id: versionId, task_id: task.id } });
  if (!v) return fail('version_not_found', 404);
  if (!v.body) return fail('version_has_no_body', 400);

  const t = await sequelize.transaction();
  try {
    // ① 되돌리기 직전의 현재 본문을 먼저 박제 — 이게 없으면 복원이 파괴적이 된다.
    //    round 는 기존 최대치 +1 (제출 회차와 번호가 섞이지 않게 이어 붙인다).
    const maxRound = await TaskDeliverableVersion.max('round', { where: { task_id: task.id }, transaction: t });
    await TaskDeliverableVersion.create({
      task_id: task.id,
      round: (Number(maxRound) || 0) + 1,
      body: task.body ?? null,
      attachment_ids: [],
      submitted_by: userId,
      note: `v${v.round} 로 되돌리기 직전 상태`,
    }, { transaction: t });

    // ② 현재 결과물을 그 회차 본문으로 교체
    await task.update({ body: v.body }, { transaction: t });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  await task.reload();
  broadcastTask(task, 'task:updated', userId);
  return done({ task, restored_from_round: v.round, version_id: v.id });
}

// ─────────────────────────────────────────────
// 행동 — 단계 되돌리기 / 컨펌자 관리
// ─────────────────────────────────────────────

/** 업무 단계를 직전 상태로 되돌린다. 담당자 / admin / owner. */
async function revertStatus(task, actor) {
  const userId = actor.userId;
  const assignee = await isAssignee(task, userId);
  const bm = await BusinessMember.findOne({ where: { business_id: task.business_id, user_id: userId } });
  const adminOrOwner = (bm?.role === 'owner' || bm?.role === 'admin'
    || actor.platformRole === 'platform_admin')
    // 볼 수 없는 업무(남의 «나만 보기» 등)는 관리자도 못 바꾼다(2026-10-12, D2)
    && await require('../../middleware/access_scope').canAccessTask(userId, task);
  if (!assignee && !adminOrOwner) return fail('forbidden_revert — 담당자 또는 관리자만 되돌릴 수 있습니다.', 403);

  const last = await TaskStatusHistory.findOne({
    where: { task_id: task.id, from_status: { [Op.ne]: null } },
    order: [['id', 'DESC']],
  });
  if (!last || !last.from_status || last.from_status === task.status) return fail('nothing_to_revert');

  const fromStatus = task.status;
  const target = last.from_status;
  // 검토 단계 진입 가드 — 규칙은 taskTransition.canEnterStatus 단일 원천 (사람·AI 공통)
  // fromStatus 를 넘긴다 — 컨펌자 있는 업무를 «완료» 로 되돌리는 것도 막힌다(2026-11-18 Fable §4-8, 의도).
  const gate = await canEnterStatus(task.id, target, { fromStatus });
  if (!gate.ok) return fail(gate.reason);

  // #206 R5 — revert 로 on_hold 에 재진입하면 hold_prev_status 가 비어 resume 이 fallback 으로만 간다.
  //   되돌리는 시점의 현재 상태를 복귀 목적지로 세팅한다. on_hold 를 벗어나는 revert 는 초기화.
  const holdFields = {};
  if (target === 'on_hold') holdFields.hold_prev_status = fromStatus;
  else if (fromStatus === 'on_hold') { holdFields.hold_prev_status = null; holdFields.hold_reason = null; }

  // ★ Irene 2026-08-24 — "체크 다시 해제하면 진행률 0이 되어야 한다."
  //   완료를 되돌리는 것은 "안 한 일로 되돌린다" 는 뜻이므로 진행률도 0 으로 내린다.
  //   리스트 체크박스(PATCH /time)와 팝아웃 체크(POST /revert-status)가 **같은 결과**가 되게
  //   여기(단일 착지점)에서 처리한다 — 표면마다 다르게 구현하면 또 갈라진다.
  const progFields = (fromStatus === 'completed') ? { progress_percent: 0 } : {};
  // 완료 시각도 상태와 같이 움직인다 — PUT 경로(routes/tasks.js)와 같은 규칙.
  //   2026-10-14 운영 실측: 완료를 되돌린 업무가 not_started 인데 completed_at 이 남아 있었다(ws 17 #545·#551).
  //   거꾸로 완료로 되돌릴 때는 지금 시각을 찍는다(«이번 주 완료» 판정이 completed_at 기준).
  const doneFields = (target === 'completed') ? { completed_at: new Date() }
    : (fromStatus === 'completed' && target !== 'canceled') ? { completed_at: null } : {};

  const t = await sequelize.transaction();
  try {
    await task.update({ status: target, ...holdFields, ...progFields, ...doneFields }, { transaction: t });
    await logHistory({
      taskId: task.id, eventType: 'revert',
      fromStatus, toStatus: target, actorUserId: userId, transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  try { await syncFocusOnTaskStatus(task, fromStatus, target, { actorUserId: userId }); }
  catch (e) { console.warn('[task_actions revert focusSync]', e.message); }

  await task.reload();
  broadcastTask(task, 'task:updated', userId);
  if (task.assignee_id && task.assignee_id !== userId) {
    notifyTask({
      userId: task.assignee_id, task,
      action: 'task_review_canceled',
      wsName: await workspaceName(task.business_id), excludeUserId: userId,
    });
  }
  return done(task);
}

// ─────────────────────────────────────────────
// 행동 — 보류 / 외부컨펌 (#206)
// ─────────────────────────────────────────────

// status 를 바꿀 수 있는 사람 = 담당자 / 작성자 / owner / admin.
// routes/tasks.js FIELD_RULES.status 와 **같은 집합** — 신규 권한 기계를 만들지 않는다.
async function canChangeStatus(task, actor) {
  const userId = actor.userId;
  if (actor.platformRole === 'platform_admin') return true;
  if (await isAssignee(task, userId)) return true;
  if (await isRequester(task, userId)) return true;
  const bm = await BusinessMember.findOne({
    where: { business_id: task.business_id, user_id: userId },
  });
  // 관리자 권한은 «볼 수 있는 업무» 에서만(2026-10-12 Fable, D2 — 문서·일정과 같은 선)
  return (bm?.role === 'owner' || bm?.role === 'admin')
    && require('../../middleware/access_scope').canAccessTask(userId, task);
}

// 보류/해제의 관심 당사자 = 담당자 + 의뢰자. 둘이 같은 사람이면 1통만 (중복 알림 차단).
function notifyStatusAudience(task, actor, { title, action, body, wsName, previewPolicy }) {
  const ids = [task.assignee_id, task.request_by_user_id || task.created_by];
  const seen = new Set();
  for (const userId of ids) {
    if (!userId || seen.has(userId)) continue;
    seen.add(userId);
    notifyTask({ userId, task, wsName, excludeUserId: actor.userId, title, action, body, previewPolicy });
  }
}

/**
 * 업무를 보류한다. 활성 상태 어디서든 진입 — 해제 시 돌아갈 곳을 hold_prev_status 에 명시 저장한다.
 * (TaskStatusHistory 에서 파생하지 않는 이유: PUT 의 history 기록이 silent-fail 이라 권위 소스로 부적합)
 */
async function hold(task, actor, { reason = null } = {}) {
  if (!(await canChangeStatus(task, actor))) return fail('forbidden_fields:status', 403);
  if (task.status === 'on_hold') return fail('already_on_hold');

  const fromStatus = task.status;
  const gate = await canEnterStatus(task.id, 'on_hold', { fromStatus });
  if (!gate.ok) return fail(gate.reason);

  const cleanReason = reason ? String(reason).trim().slice(0, 500) : null;

  const t = await sequelize.transaction();
  try {
    await task.update({
      status: 'on_hold',
      hold_prev_status: fromStatus,
      hold_reason: cleanReason,
    }, { transaction: t });
    // ★ event_type 은 'status_change' 로 유지한다. (옛 근거였던 actual_hours 라운드 마감은
    //   2026-07-31 에 사라졌다 — 경과시간 누적 폐기.) 지금의 근거는 두 가지다:
    //   ① 타임라인 라벨이 status_change 를 기준으로 전이를 그린다
    //   ② revertStatus 가 `from_status IS NOT NULL` 인 최신 행으로 되돌릴 곳을 찾는다.
    //   보류/해제의 구분은 from_status/to_status 가 이미 담고 있다.
    await logHistory({
      taskId: task.id, eventType: 'status_change',
      fromStatus, toStatus: 'on_hold',
      actorUserId: actor.userId, note: cleanReason, transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  // in_progress 이탈 → 담당자 Focus 세션 정리 (안 하면 "포커스 중" 배너가 보류 중에도 남는다)
  try { await syncFocusOnTaskStatus(task, fromStatus, 'on_hold'); }
  catch (e) { console.warn('[task_actions hold focusSync]', e.message); }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);

  // CLAUDE.md §13 — 전이 라우트는 notify 강제. 보류는 담당자·의뢰자 양쪽의 관심사다.
  const wsName = await workspaceName(task.business_id);
  notifyStatusAudience(task, actor, {
    action: 'task_hold',
    body: cleanReason ? `"${task.title}" — ${cleanReason}` : undefined,
    previewPolicy: cleanReason ? 'excerpt' : undefined,   // 사유는 앞 40자만 밖으로(2026-10-21 — 수정요청과 같은 규칙)
    wsName,
  });

  audit(actor, {
    action: 'task.hold', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { status: fromStatus },
    newValue: { status: 'on_hold', hold_reason: cleanReason },
  });
  return done(task);
}

/**
 * 보류/외부컨펌을 해제한다.
 *   on_hold · external_review → **둘 다** hold_prev_status 복귀 (없거나 진입 불가면 in_progress fallback)
 *
 * ★ 옛 코드는 external_review 를 in_progress 로 **고정** 복귀시켰다. 그래서 컨펌 대기(reviewing)
 *   중에 외부컨펌을 걸면 라운드가 통째로 사라졌고, 그것이 "컨펌 라운드 중 외부컨펌 금지" 라는
 *   진입 제한의 근거였다(#302). 복귀를 고치면 진입을 막을 이유가 사라진다 — 원인은 진입이 아니라
 *   복귀였다. 옛 데이터(hold_prev_status 가 비어 있는 외부컨펌 건)는 in_progress fallback 으로
 *   종전과 똑같이 동작한다.
 */
async function resume(task, actor) {
  if (!(await canChangeStatus(task, actor))) return fail('forbidden_fields:status', 403);
  if (!['on_hold', 'external_review'].includes(task.status)) return fail('not_on_hold');

  const fromStatus = task.status;
  const prevStatus = task.hold_prev_status;   // reload 후엔 NULL 이므로 여기서 잡아둔다 (audit 용)
  let target = prevStatus || 'in_progress';

  // 보류·외부컨펌 사이에 컨펌자가 전원 빠졌다면 reviewing 복귀가 불가능하다 → in_progress fallback.
  const gate = await canEnterStatus(task.id, target, { fromStatus });
  if (!gate.ok) target = 'in_progress';

  const t = await sequelize.transaction();
  try {
    await task.update({
      status: target,
      hold_prev_status: null,
      hold_reason: null,
    }, { transaction: t });
    // 'status_change' 고정 — 위 hold 와 같은 이유 (타임라인 라벨 + revertStatus 의 from_status 파생).
    //   옛 근거였던 "시간 엔진 라운드 재개 경계" 는 2026-07-31 경과시간 누적 폐기로 사라졌다.
    await logHistory({
      taskId: task.id, eventType: 'status_change',
      fromStatus, toStatus: target,
      actorUserId: actor.userId, transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  // in_progress 재진입 → Focus 세션 재시작 (focus_enabled 시)
  try { await syncFocusOnTaskStatus(task, fromStatus, target, { actorUserId: actor.userId }); }
  catch (e) { console.warn('[task_actions resume focusSync]', e.message); }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);

  const wsName = await workspaceName(task.business_id);
  const action = fromStatus === 'external_review' ? 'task_external_review_done' : 'task_resumed';
  notifyStatusAudience(task, actor, { action, wsName });

  audit(actor, {
    action: 'task.resume', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { status: fromStatus, hold_prev_status: prevStatus },
    newValue: { status: target },
  });
  return done(task);
}

/** 컨펌자 추가 — is_client 는 클라 입력을 믿지 않고 서버가 도출한다 */
async function addReviewer(task, actor, { userId } = {}) {
  if (!(await canManageReviewers(task, actor.userId))) return fail('forbidden', 403);
  if (!userId) return fail('user_id_required');
  if (userId === task.assignee_id) return fail('assignee_cannot_be_reviewer');

  const existing = await TaskReviewer.findOne({ where: { task_id: task.id, user_id: userId } });
  if (existing) return fail('already_reviewer', 409);

  // 배정 게이트 — 멤버는 전체 / 외부 파트너는 그 프로젝트 참여자만 / 그 외(타 워크스페이스·유령)는 차단
  const chk = await assertAssignable(userId, task.business_id, task.project_id);
  if (!chk.ok) return fail(`cannot_assign:${chk.reason}`, 403);
  const isClient = chk.kind === 'client';

  let rev;
  const t = await sequelize.transaction();
  try {
    rev = await TaskReviewer.create({
      task_id: task.id, user_id: userId,
      is_client: isClient, added_by_user_id: actor.userId,
    }, { transaction: t });
    await absorbWatchers(task.id, [userId], t);   // 참조자 → 컨펌자: 높은 역할이 흡수(한 사람 한 역할)
    // 진행 중인 라운드에 추가되면 전체 리셋 (아직 안 본 사람이 생겼다)
    if (inReviewRound(task)) {
      await TaskReviewer.update(
        { state: 'pending', reverted_once: false, action_at: null, seen_at: null, seen_tracked: true },
        { where: { task_id: task.id }, transaction: t }
      );
      await task.update({ status: 'reviewing' }, { transaction: t });
    }
    await logHistory({
      taskId: task.id, eventType: 'reviewer_add',
      actorUserId: actor.userId, actorRole: 'assignee', targetUserId: userId,
      note: isClient ? 'client' : 'internal', transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  const full = await TaskReviewer.findByPk(rev.id, {
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'name_localized'] }],
  });
  broadcastTask(task, 'task:updated', actor.userId);

  const isActive = inReviewRound(task);
  notifyTask({
    userId, task, wsName: await workspaceName(task.business_id), excludeUserId: actor.userId,
    // #281 — 제목 규약. 지금 검토 라운드면 '컨펌 요청', 아니면 '컨펌자 지정'.
    action: isActive ? 'task_review_request' : 'task_reviewer_added',
    body: isActive ? tr(`"${task.title}" 검토를 요청받았습니다`, `You were asked to review "${task.title}"`) : `"${task.title}"`,
    ctaLabel: isActive ? CTA.review : CTA.viewTask,
  });

  // 컨펌자 추가 = 책임선 변경 → 감사
  audit(actor, {
    action: 'task.reviewer_add', targetType: 'task', targetId: task.id, businessId: task.business_id,
    newValue: { task_title: task.title, reviewer_user_id: userId, is_client: isClient },
  });

  const json = full.toJSON();
  await applyMemberDisplayNameOne(json, task.business_id, ['user']);
  return done(json);
}

/** 컨펌자 제거 — 진행 중 라운드면 상태 재평가 */
async function removeReviewer(task, actor, { userId } = {}) {
  if (!(await canManageReviewers(task, actor.userId))) return fail('forbidden', 403);

  const rev = await TaskReviewer.findOne({ where: { task_id: task.id, user_id: userId } });
  if (!rev) return fail('reviewer_not_found', 404);

  const t = await sequelize.transaction();
  try {
    await rev.destroy({ transaction: t });
    if (inReviewRound(task)) await recalcStatusFromReviewers(task, t);
    await logHistory({
      taskId: task.id, eventType: 'reviewer_remove',
      actorUserId: actor.userId, actorRole: 'assignee', targetUserId: rev.user_id, transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  audit(actor, {
    action: 'task.reviewer_remove', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { reviewer_user_id: rev.user_id, is_client: rev.is_client },
    newValue: { task_title: task.title },
  });
  return done({ removed: true, user_id: Number(userId) });
}

/**
 * 인수인계 — 나가는(또는 이미 나간) 멤버 `from` 의 이름 칸(담당·요청자·대기 컨펌자)을 `to` 로 바꾼다.
 *   docs/ORG_STAGE0_DESIGN.md 9절(Fable 2026-10-22 차단 3). 업무를 «고치는» 행위가 아니라 «사람 교체» 라
 *   FIELD_RULES·canAccessTask 를 타지 않는다 — 그 대신 바꾸는 칸을 셋으로 고정하고(제목·본문·범위·프로젝트는 안 건드린다)
 *   호출 자격(owner·platform_admin ∧ from 이 해제 중·해제된 멤버)은 부르는 쪽(services/memberHandover)이 본다.
 *   · 요청자: request_by = from 일 때만 교체. NULL 은 채우지 않는다(채우면 «요청을 확인하세요» 가 거짓으로 뜬다)
 *   · 컨펌자: 대기(pending) 행만 → to. to 가 이 업무 담당자거나 이미 컨펌자면 from 행만 지운다(자기 컨펌 금지)
 *   · 담당이 to 로 바뀌는데 to 가 컨펌자면 그 컨펌자 행을 지운다(같은 규칙)
 *   · 컨펌 라운드면 재계산 — 컨펌자가 0 명이 되면 in_progress 로 되돌린다(아무도 컨펌할 수 없는 막다른 길)
 *   · opts.assignUnassignedL1 — 담당 없는 «나만 보기» 업무를 to 담당으로(시행일 판단은 부르는 쪽)
 * 알림은 보내지 않는다(인수자에게 한 통으로 묶는다 — 부르는 쪽). 반환 { changed, roles:[...] }
 */
async function handoverNamedRoles(task, actor, { from, to, assignUnassignedL1 = false } = {}) {
  const fromId = Number(from); const toId = Number(to);
  if (!Number.isInteger(fromId) || !Number.isInteger(toId) || fromId === toId) return fail('invalid_handover');
  const roles = [];
  const t = await sequelize.transaction();
  try {
    await task.reload({ transaction: t, lock: t.LOCK.UPDATE });
    const prevAssignee = task.assignee_id;
    let nextAssignee = prevAssignee;
    if (prevAssignee === fromId) nextAssignee = toId;
    else if (assignUnassignedL1 && prevAssignee == null && task.vlevel === 'L1' && task.created_by === fromId) nextAssignee = toId;
    const patch = {};
    if (nextAssignee !== prevAssignee) {
      patch.assignee_id = nextAssignee;
      const ev = await assigneeChangeEvent(prevAssignee, nextAssignee);
      await TaskStatusHistory.create({ task_id: task.id, actor_user_id: actor.userId, ...ev, note: `${ev.note} (handover)` }, { transaction: t });
      roles.push('assignee');
    }
    if (task.request_by_user_id === fromId) {
      patch.request_by_user_id = toId;
      const ev = await assigneeChangeEvent(fromId, toId);
      await logHistory({ taskId: task.id, eventType: 'requester_change', actorUserId: actor.userId, targetUserId: toId, note: `${ev.note} (handover)`, transaction: t });
      roles.push('requester');
    }
    if (Object.keys(patch).length) await task.update(patch, { transaction: t });

    // 참조자 — from 의 참조 행은 to 로. to 가 이미 이름 박힌 사람(담당·요청·작성·컨펌·참조)이면 from 행만 지운다.
    //   담당/요청이 to 로 바뀌었으면 to 의 참조 행은 흡수(한 사람 한 역할).
    const fromWatch = await TaskWatcher.findOne({ where: { task_id: task.id, user_id: fromId }, transaction: t });
    if (patch.assignee_id === toId) await absorbWatchers(task.id, [toId], t);
    else if (patch.request_by_user_id === toId) await absorbWatchers(task.id, [toId], t, { role: 'watcher' });   // 의뢰자도 함께 하는 사람일 수 있다
    if (fromWatch) {
      const collab = fromWatch.role === 'collaborator';
      const ev = collab ? 'collaborator' : 'watcher';
      const h = Number(fromWatch.actual_hours) || 0;
      const hNote = h > 0 ? `handover hours=${h}` : 'handover';
      const toNamed = nextAssignee === toId || task.request_by_user_id === toId || task.created_by === toId
        || !!(await TaskReviewer.findOne({ where: { task_id: task.id, user_id: toId }, transaction: t }))
        || !!(await TaskWatcher.findOne({ where: { task_id: task.id, user_id: toId }, transaction: t }));
      if (toNamed) {
        await fromWatch.destroy({ transaction: t });
        await logHistory({ taskId: task.id, eventType: `${ev}_remove`, actorUserId: actor.userId, targetUserId: fromId, note: hNote, transaction: t });
      } else {
        // 시간은 전임자의 기록 — 후임에게 넘기지 않는다(이력 note 에 남김)
        await fromWatch.update({ user_id: toId, actual_hours: 0 }, { transaction: t });
        await logHistory({ taskId: task.id, eventType: `${ev}_add`, actorUserId: actor.userId, targetUserId: toId, note: hNote, transaction: t });
      }
      roles.push(collab ? 'collaborator' : 'watcher');
    }

    const reviewers = await TaskReviewer.findAll({ where: { task_id: task.id }, transaction: t });
    const toIsReviewer = reviewers.some((r) => r.user_id === toId);
    let reviewerChanged = false;
    for (const r of reviewers) {
      if (r.user_id === fromId && r.state === 'pending') {
        if (toIsReviewer || nextAssignee === toId) {
          await r.destroy({ transaction: t });
          await logHistory({ taskId: task.id, eventType: 'reviewer_remove', actorUserId: actor.userId, targetUserId: fromId, note: 'handover', transaction: t });
        } else {
          await r.update({ user_id: toId }, { transaction: t });
          await logHistory({ taskId: task.id, eventType: 'reviewer_add', actorUserId: actor.userId, targetUserId: toId, note: 'handover', transaction: t });
          await absorbWatchers(task.id, [toId], t);
        }
        reviewerChanged = true;
      } else if (r.user_id === toId && nextAssignee === toId && prevAssignee !== toId) {
        // 담당이 된 사람은 자기 업무를 컨펌하지 않는다
        await r.destroy({ transaction: t });
        await logHistory({ taskId: task.id, eventType: 'reviewer_remove', actorUserId: actor.userId, targetUserId: toId, note: 'handover', transaction: t });
        reviewerChanged = true;
      }
    }
    if (reviewerChanged) roles.push('reviewer');
    if (reviewerChanged && inReviewRound(task)) {
      const left = await TaskReviewer.count({ where: { task_id: task.id }, transaction: t });
      if (left === 0) {
        const fromStatus = task.status;
        await task.update({ status: 'in_progress' }, { transaction: t });
        await logHistory({ taskId: task.id, eventType: 'status_change', fromStatus, toStatus: 'in_progress', actorUserId: actor.userId, note: 'handover: no reviewers left', transaction: t });
      } else {
        await recalcStatusFromReviewers(task, t);
      }
    }
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  // 인수인계는 afterAssigneeChange 를 부르지 않는다 — Cue 에이전트 일감 멈춤을 여기서 따로(docs/cue-agent §2-3 · env 없으면 조회 0)
  if (roles.includes('assignee')) await require('../cueAgent/hooks').onAssigneeChanged([task.id], actor.userId);
  if (!roles.length) return done({ changed: false, roles });
  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  audit(actor, {
    action: 'task.handover', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { user_id: fromId }, newValue: { user_id: toId, roles },
  });
  return done({ changed: true, roles });
}

// ─────────────────────────────────────────────
// 참조자 (2026-10-27 Irene «컨펌은 아닌데 알아야 하거나 일부 도와줘야 하는 사람» · Fable 설계 판정)
//   · 상태 없음 — 검토 라운드(review_policy·reviewing)에 섞이지 않는다
//   · 볼 권한 = 이름 박힌 사람(access_scope.isNamedOnTask) · 할 수 있는 것 = 보기·댓글·첨부(FIELD_RULES 에 넣지 않는다)
//   · 1차는 내부 멤버만 — 고객·외부 파트너·AI(Cue) 거절
//   · 한 사람 한 역할 — 담당·작성·요청·컨펌자는 참조로 못 넣고(409), 참조자가 담당·컨펌자가 되면 참조 행을 흡수한다
// ─────────────────────────────────────────────
/** 참조 행 흡수 — 담당·컨펌자로 올라간 사람의 참조 행을 지운다(같은 트랜잭션). */
async function absorbWatchers(taskId, userIds, transaction, { role } = {}) {
  const ids = (userIds || []).filter(Boolean).map(Number);
  if (!ids.length) return 0;
  const where = { task_id: taskId, user_id: ids, ...(role ? { role } : {}) };
  // 함께 하는 사람이 담당·컨펌자가 되면 행이 사라진다 — 적어 둔 시간이 말없이 지워지지 않게 이력에 남긴다(2026-12-05 설계 2.1)
  const collabs = await TaskWatcher.findAll({ where: { ...where, role: role || 'collaborator' }, attributes: ['user_id', 'role', 'actual_hours'], transaction });
  for (const c of collabs.filter((r) => r.role === 'collaborator')) {
    const h = Number(c.actual_hours) || 0;
    await logHistory({ taskId, eventType: 'collaborator_remove', actorUserId: null, targetUserId: c.user_id, note: h > 0 ? `absorbed hours=${h}` : 'absorbed', transaction });
  }
  return TaskWatcher.destroy({ where, transaction });
}

/**
 * 참조자 후보 판정 — addWatcher 본체·AI 미리보기·AI create_task 사전 판정이 **같이 쓰는 한 벌**(2026-11-18 Fable 설계).
 *   task 는 행 또는 만들기 전 모양 {business_id, assignee_id, created_by, request_by_user_id}(id 없음 → 행 조회 건너뜀).
 *   extraNamed = 같은 호출에서 컨펌자가 될 사람(만들기 전 판정용).
 *   ★ 자격은 «내부 멤버»(isMemberOrAbove ∧ !AI) — assertAssignable(고객도 통과)을 쓰지 않는다.
 */
async function checkWatcherCandidate(task, userId, { extraNamed = [], role = 'watcher' } = {}) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) return fail('user_id_required');
  const collab = role === 'collaborator';
  // 함께 하는 사람은 작성자·의뢰자도 될 수 있다(«내가 만들어 맡기고 나도 같이 한다» — 2026-12-05 Fable 설계 2.1 표)
  const named = [task.assignee_id, ...(collab ? [] : [task.created_by, task.request_by_user_id]), ...extraNamed].filter((x) => x != null).map(Number);
  if (named.includes(uid)) return fail('already_named', 409);
  let promote = null;
  if (task.id) {
    if (await TaskReviewer.findOne({ where: { task_id: task.id, user_id: uid }, attributes: ['id'] })) return fail('already_named', 409);
    const row = await TaskWatcher.findOne({ where: { task_id: task.id, user_id: uid }, attributes: ['id', 'role'] });
    if (row && collab) {
      if (row.role === 'collaborator') return fail('already_collaborator', 409);
      promote = row.id;   // 참조자 → 함께 하는 사람: 같은 행의 role 을 올린다
    } else if (row) {
      return fail(row.role === 'collaborator' ? 'already_named' : 'already_watcher', 409);
    }
  }
  // 내부 멤버만(AI·고객·외부 파트너·다른 워크스페이스 제외)
  const target = await getUserScope(uid, task.business_id);
  if (!isMemberOrAbove(target) || target.isAi) return fail(collab ? 'collaborator_must_be_member' : 'watcher_must_be_member', 400);
  return done({ user_id: uid, promote_row_id: promote });
}

/** 참조자 추가 — 관리 권한은 컨펌자와 같은 사람(canManageReviewers) */
async function addWatcher(task, actor, { userId } = {}) {
  if (!(await canManageReviewers(task, actor.userId))) return fail('forbidden', 403);
  const chk = await checkWatcherCandidate(task, userId);
  if (!chk.ok) return chk;
  const uid = Number(userId);

  let row;
  const t = await sequelize.transaction();
  try {
    row = await TaskWatcher.create({ task_id: task.id, user_id: uid, added_by_user_id: actor.userId }, { transaction: t });
    await logHistory({ taskId: task.id, eventType: 'watcher_add', actorUserId: actor.userId, targetUserId: uid, transaction: t });
    await t.commit();
  } catch (e) {
    await t.rollback();
    if (e.name === 'SequelizeUniqueConstraintError') return fail('already_watcher', 409);
    throw e;
  }

  broadcastTask(task, 'task:updated', actor.userId);
  notifyTask({
    userId: uid, task, wsName: await workspaceName(task.business_id), excludeUserId: actor.userId,
    action: 'task_watcher_added', body: `"${task.title}"`, ctaLabel: CTA.viewTask,
  });
  audit(actor, {
    action: 'task.watcher_add', targetType: 'task', targetId: task.id, businessId: task.business_id,
    newValue: { task_title: task.title, watcher_user_id: uid },
  });
  return done({ id: row.id, task_id: task.id, user_id: uid });
}

/** 참조자 제거 — 관리 권한자 또는 참조자 본인(«빠지기»). 행을 지운 **뒤** 방송해야 볼 권한을 잃은 사람에게 회수 신호가 간다. */
async function removeWatcher(task, actor, { userId } = {}) {
  const uid = Number(userId);
  const self = uid === Number(actor.userId);
  if (!self && !(await canManageReviewers(task, actor.userId))) return fail('forbidden', 403);
  const row = await TaskWatcher.findOne({ where: { task_id: task.id, user_id: uid } });
  // 주소가 역할을 넘지 않게 — 함께 하는 사람은 /collaborators 로만 뺀다
  if (!row || row.role === 'collaborator') return fail('watcher_not_found', 404);

  const t = await sequelize.transaction();
  try {
    await row.destroy({ transaction: t });
    await logHistory({ taskId: task.id, eventType: 'watcher_remove', actorUserId: actor.userId, targetUserId: uid, note: self ? 'self' : null, transaction: t });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  broadcastTask(task, 'task:updated', actor.userId);
  audit(actor, {
    action: 'task.watcher_remove', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { watcher_user_id: uid }, newValue: { task_title: task.title, self },
  });
  return done({ removed: true, user_id: uid });
}

/** 완료 — 참조자에게도(요청자·작성자와 겹치면 한 통). PUT 상태 변경 경로(routes/tasks.js)도 같은 함수. */
async function notifyWatchersCompleted(task, actorUserId, wsName) {
  try {
    const skip = new Set([Number(actorUserId), Number(task.request_by_user_id || task.created_by)]);
    // 이어지는 업무 — 바통 알림을 받을 다음 담당자는 뺀다(한 통만 · docs/TASK_BATON_DESIGN.md §5-2)
    for (const id of await require('../taskBaton/events').batonRecipientsOnDone(task.id)) skip.add(id);
    const ids = (await activeWatcherIds(task)).filter((id) => !skip.has(id));
    if (!ids.length) return;
    const name = wsName === undefined ? await workspaceName(task.business_id) : wsName;
    for (const id of ids) notifyTask({ userId: id, task, wsName: name, action: 'task_completed', ctaLabel: CTA.viewResult });
  } catch (e) { console.warn('[notify watchers completed]', e.message); }
}

/** 참조자·함께 하는 사람 user_id 목록 — 현직 멤버만(퇴사자 행으로 알림이 가지 않게). 알림 수신자용.
 *  role 을 주면 그 역할만(기본 = 전부). 역할을 가르는 곳은 여기 한 곳(2026-12-05). */
async function activeWatcherIds(task, { role } = {}) {
  const rows = await TaskWatcher.findAll({ where: { task_id: task.id, ...(role ? { role } : {}) }, attributes: ['user_id'] });
  const ids = rows.map((r) => Number(r.user_id));
  if (!ids.length) return [];
  const live = await BusinessMember.findAll({ where: { business_id: task.business_id, user_id: ids, removed_at: null }, attributes: ['user_id'] });
  return live.map((m) => Number(m.user_id));
}

/** 컨펌 정책 변경 (all ↔ any) — 통과 기준이 바뀌므로 진행 중이면 재계산 */
async function setPolicy(task, actor, { policy } = {}) {
  if (!(await canManageReviewers(task, actor.userId))) return fail('forbidden', 403);
  if (!['all', 'any'].includes(policy)) return fail('invalid_policy');

  const fromPolicy = task.review_policy;
  const t = await sequelize.transaction();
  try {
    await task.update({ review_policy: policy }, { transaction: t });
    if (inReviewRound(task)) await recalcStatusFromReviewers(task, t);
    await logHistory({
      taskId: task.id, eventType: 'policy_change',
      actorUserId: actor.userId, actorRole: 'assignee',
      note: `${fromPolicy} → ${policy}`, transaction: t,
    });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  audit(actor, {
    action: 'task.policy_change', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { review_policy: fromPolicy },
    newValue: { review_policy: policy, task_title: task.title },
  });
  return done(task);
}

/**
 * 일정(시작·마감) 수정 — **일괄 수정이 지나는 문.**
 *
 * ★ 왜 액션인가: 여태 날짜는 `routes/tasks.js` PUT 이 직접 썼고 행동 계층에 필드 수정이 없었다
 *   (`updateTask` 0건). 일괄 수정을 새 라우트에서 직접 UPDATE 하면 이력·알림·소켓이 그 경로에만
 *   빠진다 — 이 파일 머리말이 기록한 사고와 같은 모양이다.
 *
 * ★ 권한: 날짜는 **담당자·의뢰자·owner/admin** 이 바꾼다(canChangeStatus 와 같은 집합).
 *   시간·진행률과 달리 담당자 전용이 아니다 — 일정은 의뢰자도 조정한다.
 * ★ `actual_hours` 는 **절대** 건드리지 않는다. 근거는 포커스 타이머뿐이다.
 * ★ 완료·취소된 업무는 기본 거절 — 지난 일정을 소급하면 걸린 시간 기록이 거짓이 된다.
 *
 * @returns {{ok:true, data:{before, after}} | {ok:false, code, http}}
 */
const scheduleRangeText = (r) => `${(r && r.start_date) || '—'}~${(r && r.due_date) || '—'}`;

/**
 * 일정이 바뀐 **뒤의 이력** — `due_change` 1행.
 *
 * ★ 2026-09-11 (Fable 게이트 경고 ①) — 일괄 수정(updateSchedule)과 화면 편집(routes/tasks.js PUT)이
 *   **같은 함수**를 부른다. 여태 PUT 은 마감이 바뀔 때만 이력을 남기고 시작일만 바뀌면 아무것도
 *   남기지 않았다 — 같은 "일정 변경" 이 문에 따라 원장에 남기도 하고 안 남기도 했다
 *   (memory feedback_comment_lies_predicate_drifts — 주석으로 약속하지 말고 같은 함수를 부르게).
 * ★ 이벤트 이름을 **새로 짓지 않는다.** `due_change` 가 정본이다 — 화면 라벨
 *   (qtask detail.history.event.due_change)과 services/event_stream.js 가 그 값을 읽는다.
 * ★ from_status/to_status 는 비운다 — revertStatus 가 `from_status IS NOT NULL` 인 최신 행으로
 *   되돌릴 곳을 찾으므로, 채우면 상태 되돌리기가 날짜 변경 지점으로 잘못 간다.
 */
function logScheduleChange(task, actor, { before, after, transaction = null } = {}) {
  return logHistory({
    taskId: task.id, eventType: 'due_change',
    actorUserId: actor.userId,
    note: `${scheduleRangeText(before)} → ${scheduleRangeText(after)}`,
    transaction,
  });
}

/**
 * 일정이 바뀐 **뒤의 알림** — 담당자 + 의뢰자(바꾼 본인 제외). 트랜잭션 **밖에서** 부른다.
 * CLAUDE.md §13 — 일정이 바뀌면 **기다리는 사람에게도** 알린다
 * (memory feedback_notify_watcher_not_only_actor).
 */
async function notifyScheduleChange(task, actor, { before, after } = {}) {
  try {
    const wsName = await workspaceName(task.business_id);
    // ★ 제목은 **무엇이 바뀌었는지** 대로 — 시작일만 바뀌었는데 "마감일 변경" 이면 거짓이다
    //   (2026-09-11 Fable 게이트 W1. memory feedback_new_behavior_makes_copy_lie).
    const dueChanged = (before && before.due_date) !== (after && after.due_date);
    const startChanged = (before && before.start_date) !== (after && after.start_date);
    const action = dueChanged && startChanged ? 'task_schedule_changed'
      : dueChanged ? 'task_due_changed'
        : 'task_start_changed';
    notifyStatusAudience(task, actor, {
      title: task.title,
      action,
      body: `"${task.title}" — ${scheduleRangeText(before)} → ${scheduleRangeText(after)}`,
      wsName,
    });
  } catch (err) { console.warn('[task_actions notifyScheduleChange]', err.message); }
}

/**
 * @param {object} opts
 * @param {boolean} [opts.notify=true]  false 면 업무별 알림을 보내지 않는다 — 일괄 수정은
 *   받는 사람당 요약 1통을 따로 보낸다(업무마다 보내면 수백 통이 된다).
 */
async function updateSchedule(task, actor, { start_date, due_date, allowClosed = false, notify = true } = {}) {
  if (!(await canChangeStatus(task, actor))) return fail('forbidden_fields:schedule', 403);
  if (!allowClosed && ['completed', 'canceled'].includes(task.status)) return fail('task_closed');

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const norm = (v) => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    const x = String(v).slice(0, 10);
    return DATE_RE.test(x) ? x : false;      // false = 형식 오류
  };
  const s = norm(start_date);
  const e = norm(due_date);
  if (s === false || e === false) return fail('invalid_date');
  if (s === undefined && e === undefined) return fail('no_fields');

  // ★ DATEONLY 는 환경에 따라 문자열로도 Date 로도 온다 — `String(v).slice(0,10)` 은
  //   Date 가 오는 순간 "Sat Oct 1" 이 되어 비교가 항상 거짓이 된다(2026-09-10 실측).
  //   정규화는 utils/dateOnly.js 한 곳을 쓴다.
  const before = {
    start_date: dateOnlyOf(task.start_date),
    due_date: dateOnlyOf(task.due_date),
  };
  const after = {
    start_date: s === undefined ? before.start_date : s,
    due_date: e === undefined ? before.due_date : e,
  };
  // 마감이 시작보다 빠를 수는 없다 — 화면이 막더라도 서버가 다시 본다.
  if (after.start_date && after.due_date && after.due_date < after.start_date) {
    return fail('due_before_start');
  }
  if (before.start_date === after.start_date && before.due_date === after.due_date) {
    return done({ before, after, changed: false });
  }

  const patch = {};
  if (s !== undefined) patch.start_date = s;
  if (e !== undefined) patch.due_date = e;

  const t = await sequelize.transaction();
  try {
    await task.update(patch, { transaction: t });
    // ★ 이벤트 이름을 **새로 짓지 않는다.** `due_change` 가 이미 정본이다 —
    //   화면 라벨(qtask detail.history.event.due_change, ko/en 둘 다 있다)과
    //   services/event_stream.js:334 가 그 값을 프로젝트 사건으로 읽고 있다.
    //   여기서 'schedule_change' 같은 새 값을 만들면 라벨이 없어 화면에 **키가 그대로 노출**되고
    //   이벤트 스트림에서도 조용히 빠진다(memory: 새 상태값이 기본값으로 떨어지면 안 열린다로 보인다).
    //   ★ from_status/to_status 는 비운다 — revertStatus 가 `from_status IS NOT NULL` 인 최신 행으로
    //     되돌릴 곳을 찾으므로, 채우면 상태 되돌리기가 날짜 변경 지점으로 잘못 간다.
    await logScheduleChange(task, actor, { before, after, transaction: t });
    await t.commit();
  } catch (err) { await t.rollback(); throw err; }

  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);

  // CLAUDE.md §13 — 일정이 바뀌면 **기다리는 사람에게도** 알린다.
  //   담당자만 알리면 의뢰자는 마감이 밀린 것을 모르고 지나간다
  //   (memory feedback_notify_watcher_not_only_actor).
  if (notify) await notifyScheduleChange(task, actor, { before, after });

  return done({ before, after, changed: true });
}

/**
 * 시작 — 아직 시작 안 한 업무(not_started·waiting)를 «진행 중» 으로. 사람이 상태를 «진행» 으로 바꾼 것과 같은 결과
 *   (상태·이력 status_change·Focus 동기·방송 · 알림 없음 — 화면 PUT 도 in_progress 진입엔 알림이 없다).
 *   이미 진행·검토·끝남이면 아무것도 안 하고 성공(changed:false). 지금은 Cue 에이전트(내 PC)가 일감을 잡을 때만 부른다
 *   (docs/cue-agent/CUE_AGENT_DESIGN.md §2-3 — 업무 상태 ENUM 은 늘리지 않는다).
 */
// opts.focus === false — 상태만 바꾸고 집중 타이머·자동 출근은 건드리지 않는다(Cue 에이전트가 PC 에서 일감을 잡을 때:
//   사람이 자리에 없어도 Cue 가 일할 수 있어 근태·업무 시간이 거짓이 된다 — 4단계 브라우저 시험에서 발견).
async function startWork(task, actor, opts = {}) {
  if (!['not_started', 'waiting'].includes(task.status)) return done({ changed: false });
  if (!(await canChangeStatus(task, actor))) return fail('forbidden_fields:status', 403);
  const fromStatus = task.status;
  const t = await sequelize.transaction();
  try {
    await task.update({ status: 'in_progress' }, { transaction: t });
    await logHistory({ taskId: task.id, eventType: 'status_change', fromStatus, toStatus: 'in_progress', actorUserId: actor.userId, transaction: t });
    await t.commit();
  } catch (e) { await t.rollback(); throw e; }
  if (opts.focus !== false) {
    try { await syncFocusOnTaskStatus(task, fromStatus, 'in_progress', { actorUserId: actor.userId }); }
    catch (e) { console.warn('[task_actions startWork focusSync]', e.message); }
  }
  await task.reload();
  broadcastTask(task, 'task:updated', actor.userId);
  audit(actor, {
    action: 'task.start', targetType: 'task', targetId: task.id, businessId: task.business_id,
    oldValue: { status: fromStatus }, newValue: { status: 'in_progress' },
  });
  return done({ changed: true });
}

module.exports = {
  startWork,
  saveDeliverableVersion,
  // 행동 — 생성
  createTask, createComment,
  // 행동 — 일정(시작·마감) 수정. 일괄 수정이 지나는 문. 이력·알림은 화면 편집(PUT)도 같은 함수를 부른다.
  updateSchedule, logScheduleChange, notifyScheduleChange,
  // 행동 — 담당자·필드 수정(#439 M2-b). 필드 권한 표·담당자 이력·후속 처리는 PUT /tasks/:id 도 같은 함수를 쓴다.
  reassign, updateFields, setTags, FIELD_RULES, fieldContext, deniedFields, assigneeChangeEvent, afterAssigneeChange, audit,
  // 행동 — 프로젝트 옮기기(#463). PUT /tasks/:id 의 project_id 분기도 prepareMove·afterMove 를 쓴다.
  prepareMove, previewMove, moveToProject, afterMove, signalLeftProject,
  // 미리보기(에이전트 MEDIUM 확인 1단계)가 실행과 같은 판정을 먼저 보도록
  canChangeStatus,
  _side: { logHistory, workspaceName, notifyTask, audit },   // 형제 행동 파일(task_status_actions)이 이력·알림·감사를 같은 함수로 남기게
  // 행동 — 전이
  ack, submitReview, cancelReview, complete, cancel, notifyCanceled,
  approve, requestRevision, revertReviewerState,
  revertStatus, addReviewer, removeReviewer, setPolicy,
  // 행동 — 참조자(2026-10-27)
  addWatcher, removeWatcher, checkWatcherCandidate, absorbWatchers, activeWatcherIds, notifyWatchersCompleted,
  // 함께 하는 사람(services/actions/task_collaborator_actions.js)이 같은 부수효과를 쓰게
  _side: { logHistory, notifyTask, audit, workspaceName },
  // 행동 — 인수인계(사람 교체, docs/ORG_STAGE0_DESIGN.md 9절)
  handoverNamedRoles,
  // 행동 — 결과물 회차 되돌리기 (#271·#307)
  restoreDeliverable,
  // 행동 — 보류 / 외부컨펌 (#206)
  hold, resume,
  // 전이 규칙 (다른 도메인이 상태를 재평가해야 할 때 — 단일 원천)
  recalcStatusFromReviewers,
  // 권한 술어 (읽기 라우트가 재사용)
  isAssignee, isRequester, isOwnerOrAdmin, canManageReviewers,
  // 기본 담당자 체인 — 화면(미리보기)과 생성이 같은 술어를 써야 한다.
  //   resolveProjectDefaultAssignee = 후보 나열 / pickProjectAssignee = **실제 배정자 선정**.
  //   화면은 반드시 후자를 쓴다(전자의 [0] 은 실제 배정과 다를 수 있다).
  resolveProjectDefaultAssignee, pickProjectAssignee,
};
