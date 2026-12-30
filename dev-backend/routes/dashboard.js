const { allDayDateOf } = require('../utils/allDayDate');
const express = require('express');
const { Op, literal } = require('sequelize');
const router = express.Router();
const {
  Task, TaskReviewer,
  CalendarEvent, CalendarEventAttendee, Project,
  Client, BusinessMember, Business, User,
  TaskCandidate, Conversation,
  Invoice, InvoiceInstallment, SignatureRequest, Post,
  LeaveRequest, LeaveType,
} = require('../models');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { requestScope, staleResponse } = require('../middleware/workspaceContext');
const { authenticateToken } = require('../middleware/auth');
const { getMemberNameMap } = require('../services/displayName');

// 워크스페이스 표시명 우선 — BusinessMember.name → fallback User.name.
// dashboard 의 actor/context 는 plain 객체로 빌드되므로 inline 으로 name 덮어쓴다.
// 회귀 fix: name_localized 는 {en, ja, ...} 로케일 맵(JSON 객체)이라 문자열에 직접 끼우면
// "[object Object]" 가 된다. 워크스페이스/계정 표시명(name)을 우선 쓰고, name_localized 는
// 문자열일 때만(또는 객체면 첫 로케일 값) 보조 사용 — 절대 객체를 그대로 반환하지 않는다.
/* ★ 2026-12-05 — 확인필요 줄(subject·context)은 서버가 글로 만든다. 영어 계정에도 «154일째 미발행»·«담당:» 이
   한국어로 나갔다. 받는 사람 언어(req.user.language)로 고른다 — 한국어가 아니면 영어. */
const isEnLang = (lang) => !/^ko\b/i.test(String(lang || 'ko'));
const tx = (lang, ko, en) => (isEnLang(lang) ? en : ko);
const fmtMoney = (lang, n, currency) => (currency === 'USD'
  ? '$' + Number(n).toLocaleString('en-US')
  : (isEnLang(lang) ? '₩' + Number(n).toLocaleString('en-US') : Number(n).toLocaleString('ko-KR') + '원'));

function localizedToString(v) {
  if (typeof v === 'string') return v.trim() || null;
  if (v && typeof v === 'object') {
    const first = Object.values(v).find((x) => typeof x === 'string' && x.trim());
    return first || null;
  }
  return null;
}
function resolveName(user, nameMap) {
  if (!user) return null;
  const m = user.id ? nameMap.get(user.id) : null;
  return (m && m.name) || user.name
    || localizedToString(m && m.name_localized)
    || localizedToString(user.name_localized)
    || null;
}

/* ─────────────────────────────────────────────
   Priority / verb 규칙
   ──────────────────────────────────────────── */
function bucketByDue(dueDate /* Date | null */) {
  if (!dueDate) return 'week';
  const now = new Date();
  const todayEnd = new Date(now); todayEnd.setHours(23, 59, 59, 999);
  const weekEnd = new Date(now.getTime() + 7 * 86400 * 1000);
  if (dueDate < now) return 'urgent';
  if (dueDate <= todayEnd) return 'today';
  if (dueDate <= weekEnd) return 'week';
  return 'week';
}

function toIsoDateOnlyAsDate(dateOnlyStr) {
  // Task.due_date 는 DATEONLY — '2026-04-24'. PlanQ 기본 tz (Asia/Seoul) 의 23:59 로 간주.
  // DATEONLY 가 Date 객체로 올 수도, ISO 문자열일 수도 있어 date part 만 추출.
  if (!dateOnlyStr) return null;
  let datePart;
  if (dateOnlyStr instanceof Date) {
    // Invalid Date 이면 toISOString 이 RangeError("Invalid time value") 던짐 → 가드
    if (isNaN(dateOnlyStr.getTime())) return null;
    datePart = dateOnlyStr.toISOString().slice(0, 10);
  } else {
    datePart = String(dateOnlyStr).slice(0, 10);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  const d = new Date(`${datePart}T23:59:59+09:00`);
  return isNaN(d.getTime()) ? null : d;
}

// 안전한 ISO string 변환 — Invalid Date 는 null 반환 (toJSON 에서 RangeError 방지)

/* ─────────────────────────────────────────────
   업무 집계 — 내가 담당 / 내가 컨펌자 / 내가 요청자(최종완료 대기)
   ──────────────────────────────────────────── */
// 수집 상한 — **숫자를 자르지 않기 위한** 값이다(2026-09-07 박제).
//   Irene: "다 해. 남기지 마."  직전까지 각 수집기가 30건에서 끊었는데 `total` 이 그 배열 길이라
//   **숫자까지 같이 잘렸다.** 실측: 확인 필요 35 인데 답장 필요 메일만 46 건 — 16건이 안 보이고
//   세어지지도 않았다. "3건인데 2건" 신고와 같은 계열이다(그때는 수집기 자체가 없었다).
//   화면 배지는 99+ 로 끊으므로 120 이면 **표시 목적상 정확**하고 쿼리도 여전히 가볍다.
//   목록은 아래 DISPLAY_CAP 으로 종류별로 자른다 — 자르는 것은 목록이지 숫자가 아니다.
// 상한·시각 변환은 수집기와 **같은 원천**을 쓴다(services/todo/common.js) — 복사하면 숫자가 갈라진다
const { COLLECT_LIMIT, safeToIso } = require('../services/todo/common');
const { collectSale } = require('../services/todo/saleBucket');
const { collectBookings } = require('../services/todo/bookingBucket');

async function collectTasks(businessId, userId, lang, isClient = false) {
  const items = [];

  // 워크스페이스 표시명 map (1회 fetch, 아래 4 블록에서 재사용)
  // N+39-7: dashboard 응답에 BusinessMember.name 우선 표시
  const nameMap = await (async () => {
    // 모든 후보 user id 수집을 위해 raw 쿼리 4번 빠르게 (소규모, dashboard 는 limit ≤30 × 4 = 120 task)
    const all = await Task.findAll({
      where: {
        business_id: businessId,
        [Op.or]: [
          { assignee_id: userId, request_by_user_id: { [Op.ne]: userId, [Op.not]: null } },
          { assignee_id: userId, status: 'revision_requested' },
        ],
      },
      attributes: ['assignee_id', 'request_by_user_id'],
      limit: 200,
    });
    const ids = new Set();
    for (const t of all) {
      if (t.assignee_id) ids.add(t.assignee_id);
      if (t.request_by_user_id) ids.add(t.request_by_user_id);
    }
    return await getMemberNameMap(businessId, [...ids]);
  })();

  // 1) 요청 확인 미완료 — 타인이 나에게 할당했으나 아직 ack 안 누름
  const unconfirmed = await Task.findAll({
    where: {
      business_id: businessId,
      assignee_id: userId,
      request_by_user_id: { [Op.ne]: userId, [Op.not]: null },
      request_ack_at: null,
      // 아직 착수 전·진행 중인 업무만 «요청을 확인하세요» 다. 2026-10-08 0-G: 옛 조건(completed·canceled·on_hold
      // 제외)은 이미 제출한 업무(컨펌 중·수정요청·승인완료·외부컨펌)까지 집어 동사가 거짓이 됐고, revision_requested·
      // done_feedback 은 아래 revise/finish 버킷과 **같은 업무가 두 항목**(한 업무 = 한 버킷 위반)이었다.
      // 보류(on_hold)는 #206 대로 빠진다.
      status: { [Op.in]: ['not_started', 'waiting', 'in_progress'] },
    },
    attributes: ['id', 'title', 'due_date', 'createdAt', 'status'],
    include: [{ model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false }],
    order: [['due_date', 'ASC']],
    limit: COLLECT_LIMIT,
  });
  for (const t of unconfirmed) {
    const due = toIsoDateOnlyAsDate(t.due_date);
    items.push({
      id: `task-${t.id}-ack`,
      stage: require('../services/reviewStage').stageOf(t),
      type: 'task',
      priority: bucketByDue(due),
      verb: 'ack',
      subject: t.title,
      context: t.requester ? `${tx(lang, '요청', 'Requested by')}: ${resolveName(t.requester, nameMap)}` : null,
      dueAt: due ? due.toISOString() : null,
      createdAt: safeToIso(t.createdAt),
      actor: t.requester ? { name: resolveName(t.requester, nameMap) } : null,
      drawer: { kind: 'task', id: t.id },
    });
  }

  // 2) 수정 요청 받음 — 내 담당 + revision_requested (그 단계에서 외부컨펌으로 넘어간 것 포함 — 단계만 표시)
  const { stageWhere, stageOf } = require('../services/reviewStage');
  const revisionReq = await Task.findAll({
    where: {
      business_id: businessId,
      assignee_id: userId,
      [Op.and]: [stageWhere('revision_requested')],
    },
    attributes: ['id', 'title', 'due_date', 'updatedAt', 'status'],
    include: [{ model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false }],
    limit: COLLECT_LIMIT,
  });
  for (const t of revisionReq) {
    const due = toIsoDateOnlyAsDate(t.due_date);
    items.push({
      id: `task-${t.id}-revise`,
      stage: stageOf(t),
      type: 'task',
      priority: due && due < new Date() ? 'urgent' : 'today',
      verb: 'revise',
      subject: t.title,
      context: t.requester ? `${tx(lang, '요청', 'Requested by')}: ${resolveName(t.requester, nameMap)}` : null,
      dueAt: due ? due.toISOString() : null,
      createdAt: safeToIso(t.updatedAt),
      actor: t.requester ? { name: resolveName(t.requester, nameMap) } : null,
      drawer: { kind: 'task', id: t.id },
    });
  }

  // 3) 내가 컨펌자 (pending) — task 가 실제로 컨펌 대기 단계일 때만 노출.
  // 회귀 fix: task 가 reviewing → revision_requested → in_progress 로 돌아간 후에도
  // TaskReviewer.state='pending' 이 잔존해서 인박스에 "승인 대기" 잘못 노출되던 케이스 차단.
  // QTaskPage 우측 패널 panelCounts.review 분기 (status reviewing | revision_requested)와 일관.
  const pendingReviews = await TaskReviewer.findAll({
    where: { user_id: userId, state: 'pending' },
    attributes: ['id', 'createdAt'],
    include: [{
      model: Task,
      required: true,
      // ★ 2026-09-11 — 외부컨펌으로 넘어간 컨펌 단계도 남긴다(단계만 표시). services/reviewStage 단일 원천.
      where: { business_id: businessId, [Op.and]: [require('../services/reviewStage').stageWhere()] },
      attributes: ['id', 'title', 'due_date', 'status'],
      include: [{ model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false }],
    }],
    limit: COLLECT_LIMIT,
  });
  for (const r of pendingReviews) {
    const t = r.Task;
    if (!t) continue;
    const due = toIsoDateOnlyAsDate(t.due_date);
    items.push({
      id: `task-${t.id}-review`,
      stage: stageOf(t),
      type: 'task',
      priority: bucketByDue(due) === 'week' ? 'waiting' : bucketByDue(due),
      verb: 'confirm',
      subject: t.title,
      context: t.assignee ? `${tx(lang, '담당', 'Assignee')}: ${resolveName(t.assignee, nameMap)}` : null,
      dueAt: due ? due.toISOString() : null,
      createdAt: safeToIso(r.createdAt),
      actor: t.assignee ? { name: resolveName(t.assignee, nameMap) } : null,
      drawer: { kind: 'task', id: t.id },
    });
  }

  // 4) 내가 보낸 업무요청이 컨펌 단계에 들어와 있음 — 의뢰자에게 결과가 도착했다는 신호.
  //    2026-09-07 Irene: "나한테 업무요청 온게 이렇게 3가지인데 확인필요에 2개만 나와."
  //    Q Task 우측 패널은 이 버킷을 '보낸 업무요청' 으로 세는데 여기에는 수집기 자체가 없었다.
  //    술어는 QTaskPage panelCounts.sent 와 같다 — 의뢰자(request_by 또는 내가 만들어 남에게 맡김)
  //    + status='reviewing' + 내가 pending 컨펌자가 아님(그건 위 3) 이 이미 세므로 한 업무 = 한 버킷).
  //    ★ 2026-11-18 — «요청하기» 탭은 request_by 하나로 좁혔지만 이 버킷은 **의뢰자에게 컨펌 진행을 알리는** 자리라
  //      created_by(만들어 남에게 맡김)도 그대로 둔다(의도). 배정 업무에 손으로 컨펌자를 붙여 컨펌 단계가 되면 만든 사람도 본다.
  //      QTaskPage panelCounts.sent 와 같은 술어 — 둘을 같이 바꾼다(숫자 배지 계약).
  const myPendingReviewTaskIds = new Set(pendingReviews.map((r) => r.Task && r.Task.id).filter(Boolean));
  const sentInReview = await Task.findAll({
    where: {
      business_id: businessId,
      // 컨펌 단계에서 외부컨펌으로 넘어간 것도 남긴다(단계만 표시) — services/reviewStage
      [Op.and]: [stageWhere('reviewing')],
      [Op.or]: [
        { request_by_user_id: userId },
        { created_by: userId, assignee_id: { [Op.ne]: userId, [Op.not]: null } },
      ],
    },
    attributes: ['id', 'title', 'due_date', 'updatedAt', 'status'],
    include: [{ model: User, as: 'assignee', attributes: ['id', 'name', 'name_localized'], required: false }],
    order: [['due_date', 'ASC']],
    limit: COLLECT_LIMIT,
  });
  for (const t of sentInReview) {
    if (myPendingReviewTaskIds.has(t.id)) continue;
    const due = toIsoDateOnlyAsDate(t.due_date);
    items.push({
      id: `task-${t.id}-sent-review`,
      stage: stageOf(t),
      type: 'task',
      priority: bucketByDue(due) === 'week' ? 'waiting' : bucketByDue(due),
      verb: 'awaiting_confirm',
      subject: t.title,
      context: t.assignee ? `${tx(lang, '담당', 'Assignee')}: ${resolveName(t.assignee, nameMap)}` : null,
      dueAt: due ? due.toISOString() : null,
      createdAt: safeToIso(t.updatedAt),
      actor: t.assignee ? { name: resolveName(t.assignee, nameMap) } : null,
      drawer: { kind: 'task', id: t.id },
    });
  }

  // 5) 승인완료(done_feedback) — 컨펌이 끝나 **담당자가 마무리**할 차례 (2026-09-12 Irene: "승인완료함 <<
  //    완료 앞 단계 / 요청받은 것처럼 확인필요에 뜨고 업무리스트에도 그대로"). 옛 done_feedback 은
  //    요청자 피드백 자리였고 지금은 축이 다르다. 3)·4)는 reviewing 단계라 겹치지 않는다(한 업무=한 버킷).
  const approvedWaiting = await Task.findAll({
    where: { business_id: businessId, assignee_id: userId, [Op.and]: [stageWhere('done_feedback')] },
    attributes: ['id', 'title', 'due_date', 'updatedAt', 'status'],
    include: [{ model: User, as: 'requester', attributes: ['id', 'name', 'name_localized'], required: false }],
    order: [['due_date', 'ASC']],
    limit: COLLECT_LIMIT,
  });
  for (const t of approvedWaiting) {
    const due = toIsoDateOnlyAsDate(t.due_date);
    items.push({
      id: `task-${t.id}-finish`, stage: stageOf(t), type: 'task',
      priority: bucketByDue(due), verb: 'finish', subject: t.title,
      context: t.requester ? `${tx(lang, '요청', 'Requested by')}: ${resolveName(t.requester, nameMap)}` : null,
      dueAt: due ? due.toISOString() : null, createdAt: safeToIso(t.updatedAt),
      actor: t.requester ? { name: resolveName(t.requester, nameMap) } : null,
      drawer: { kind: 'task', id: t.id },
    });
  }

  // 6) Cue 에이전트(내 PC)가 못 한 일 — 대안을 고르거나 «내가 하기» 를 누를 차례(4단계 B11 · 설계 Q-11).
  //    켜진 워크스페이스에서만(env 첫 줄 — 꺼지면 DB 조회 0). 한 업무 = 한 버킷: 위 버킷에 이미 있는 업무는 더하지 않는다.
  //    type 'task' 라 Q task 배지(taskCount)에도 같은 공식으로 들어간다(따로 더하지 않는다).
  if (process.env.CUE_AGENT_ENABLED === '1' && require('../services/cueAgentFlag').isOn(businessId)) {
    const CueAgentJob = require('../models/CueAgentJob');
    const jobs = await CueAgentJob.findAll({
      where: { business_id: businessId, run_as_user_id: userId, status: 'declined', task_id: { [Op.ne]: null } },
      attributes: ['id', 'task_id', 'updated_at'], order: [['id', 'DESC']], limit: COLLECT_LIMIT,
    });
    const inBucket = new Set(items.filter((it) => it.drawer && it.drawer.kind === 'task').map((it) => Number(it.drawer.id)));
    const latest = new Map();
    for (const j of jobs) if (!latest.has(Number(j.task_id))) latest.set(Number(j.task_id), j);
    const ids = [...latest.keys()].filter((id) => !inBucket.has(id));
    const rows = ids.length ? await Task.findAll({
      where: { id: ids, business_id: businessId, assignee_id: userId, status: { [Op.notIn]: ['completed', 'canceled'] } },
      attributes: ['id', 'title', 'due_date', 'updatedAt', 'status'],
    }) : [];
    for (const t of rows) {
      const due = toIsoDateOnlyAsDate(t.due_date);
      items.push({
        id: `task-${t.id}-cue_declined`, stage: stageOf(t), type: 'task',
        priority: bucketByDue(due), verb: 'cue_declined', subject: t.title,
        context: null, dueAt: due ? due.toISOString() : null, createdAt: safeToIso(latest.get(Number(t.id)).updated_at),
        actor: null, drawer: { kind: 'task', id: t.id }, cue_job_id: Number(latest.get(Number(t.id)).id),
      });
    }
  }

  // 7) 이어지는 업무 — 내 차례가 됨 · 다음 사람이 기다림(services/todo/batonBucket). 위 버킷에 이미 있는 업무는 설명만 덧붙인다.
  if (!isClient) items.push(...await require('../services/todo/batonBucket').collectBaton(businessId, userId, lang, items, { dueOf: toIsoDateOnlyAsDate }));

  return isClient ? require('../services/clientTaskReach').dropClosedTasks(userId, businessId, items, (it) => it.drawer.id) : items;   // 빠진 프로젝트의 업무는 고객에게 안 센다(D98)
}

/* ─────────────────────────────────────────────
   캘린더 집계 — 액션 필요한 것만
   (a) 응답 pending (미래 미팅, 수락/거절 안 함)
   (b) accepted + 오늘 시작 (오늘 참석 리마인더)
   ──────────────────────────────────────────── */
async function collectEvents(businessId, userId) {
  const now = new Date();
  const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);

  // ★ 2026-09-21 — 응답 안 한 초대는 **날짜와 무관하게** 뜬다. 여태 7일 안의 것만 모아서
  //   3주 뒤 회의에 초대받으면 확인필요 어디에도 없었다(Irene: "참석자는 알지를 못해. 확인필요에
  //   참석요청 떠야 하는 거 아니야?"). 오늘 참석 리마인더(b)는 그대로 오늘 것만이다.
  const events = await CalendarEvent.findAll({
    where: {
      business_id: businessId,
      // 종일 = UTC 자정 부호화 날짜(utils/allDayDate) — 그날 하루 동안은 남아 있어야 한다(아래에서 날짜로 자른다)
      [Op.and]: [{ [Op.or]: [
        { start_at: { [Op.gt]: now } },
        { all_day: true, start_at: { [Op.gt]: new Date(now.getTime() - 2 * 86400000) } },
      ] }],
      // 상담 예약은 **확정된 것만** 보통 일정처럼 센다. 신청 대기는 «상담 신청» 버킷이 세고
      //   (한 건 = 한 버킷), 거절·취소된 것은 참석할 일이 없다. NULL = 예약이 아닌 보통 일정.
      [Op.or]: [{ booking_status: null }, { booking_status: 'confirmed' }],
    },
    attributes: ['id', 'title', 'start_at', 'all_day', 'location', 'createdAt'],
    include: [
      {
        model: CalendarEventAttendee, as: 'attendees', required: true,
        where: { user_id: userId },
        attributes: ['response'],
      },
      { model: Project, attributes: ['id', 'name'], required: false },
    ],
    order: [['start_at', 'ASC']],
    limit: COLLECT_LIMIT,
  });

  // 종일의 «오늘» 은 워크스페이스 시간대의 오늘 날짜와 날짜로 비교한다
  const tzRow = events.some((e) => e.all_day) ? await Business.findByPk(businessId, { attributes: ['timezone'] }) : null;
  const wsToday = new Intl.DateTimeFormat('en-CA', { timeZone: tzRow?.timezone || 'Asia/Seoul' }).format(now);
  const items = [];
  for (const ev of events) {
    const start = new Date(ev.start_at);
    const response = ev.attendees?.[0]?.response || 'pending';
    const evDate = ev.all_day ? allDayDateOf(ev.start_at) : null;
    if (evDate && evDate < wsToday) continue;   // 지난 종일
    const isToday = evDate ? evDate === wsToday : start <= todayEnd;

    // (a) 응답 pending — 수락/거절 안 한 미팅은 항상 떠야
    if (response === 'pending') {
      items.push({
        id: `event-${ev.id}-respond`,
        type: 'event',
        priority: isToday ? 'urgent' : 'waiting',
        verb: 'respond',                                 // "참석 응답"
        subject: ev.title,
        context: ev.Project ? ev.Project.name : (ev.location || null),
        dueAt: safeToIso(ev.start_at),
        createdAt: safeToIso(ev.createdAt),
        drawer: { kind: 'event', id: ev.id },
      });
      continue;
    }

    // (b) accepted + 오늘 — 오늘 참석 리마인더
    if (response === 'accepted' && isToday) {
      items.push({
        id: `event-${ev.id}`,
        type: 'event',
        priority: 'today',
        verb: 'attend',
        subject: ev.title,
        context: ev.Project ? ev.Project.name : (ev.location || null),
        dueAt: safeToIso(ev.start_at),
        createdAt: safeToIso(ev.createdAt),
        drawer: { kind: 'event', id: ev.id },
      });
    }
    // accepted + 미래(내일 이후) 또는 declined → 제외
  }
  return items;
}

/* ─────────────────────────────────────────────
   휴가 승인 대기 집계 (2026-08-25) — 승인권자에게만.
   여태 휴가는 인박스·알림 어디에도 없어서, 관리자가 근태 화면을 직접 열어보지 않으면
   신청이 있는지 알 수 없었다(Irene 지적). 알림(routes/leave.js)과 한 쌍으로 넣는다.
   ★ 본인 신청은 제외 — 자기 신청이 자기 확인필요에 뜨면 처리할 것이 아니라 기다리는 것이다.
   ──────────────────────────────────────────── */
/** 표시 라벨 — 연차/무급 + 반차·시간 단위 (예: "연차 반차", "연차 4시간"). */
function unitLabel(r, TYPE, UNIT, typeName = '', lang = 'ko') {
  const base = typeName || TYPE[r.leave_type] || r.leave_type;
  if (r.unit === 'half_day') return `${base} ${UNIT.half_day}${r.half_kind ? `(${r.half_kind === 'am' ? tx(lang, '오전', 'AM') : tx(lang, '오후', 'PM')})` : ''}`;
  if (r.unit === 'hours' && r.hours) return `${base} ${Number(r.hours)}${UNIT.hours}`;
  return base;
}

async function collectLeaveApprovals(businessId, userRole, userId, lang) {
  // owner·admin(그리고 platform_admin) 만 승인권자다. member 에게는 보이지 않아야 한다.
  if (!['owner', 'admin', 'platform_admin'].includes(userRole)) return [];
  if (!(await require('../services/modules').moduleOnFor(businessId, 'attendance'))) return [];   // 근태·휴가 꺼짐 — 승인 할 일도 없다
  const items = [];
  const pend = await LeaveRequest.findAll({
    where: { business_id: businessId, status: 'pending', user_id: { [Op.ne]: userId } },
    include: [{ model: LeaveType, as: 'type', required: false }],
    order: [['start_date', 'ASC']],
    limit: COLLECT_LIMIT,
  });
  // 결재자 지정(2026-12-07) — «확인 필요» 는 알림 받는 사람과 같은 집합(services/approvers.targets).
  //   지정 없음 = 대표·관리자 전원 − 신청자(옛 동작). 지정 있음 = 유효 결재자만(대표도 지정 안 됐으면 0 — 목록에서는 결정 가능).
  const R = await require('../services/approvers').resolver(businessId, 'leave');
  const keepAll = userRole === 'platform_admin' && !R.designated;
  for (let i = pend.length - 1; i >= 0; i -= 1) {
    if (!keepAll && !R.targets(pend[i].user_id).includes(userId)) pend.splice(i, 1);
  }
  if (pend.length === 0) return items;
  // ★ getMemberNameMap 은 **Map** 을 돌려준다 — 객체처럼 nameMap[id] 로 읽으면 언제나 undefined 라
  //   전원이 '팀원' 으로 표시된다(2026-08-25 실호출 검증에서 잡음).
  const uids = [...new Set(pend.map((r) => r.user_id))];
  const nameMap = await getMemberNameMap(businessId, uids);
  // 워크스페이스 표시명이 비어 있으면 계정 이름으로 채운다 — 안 그러면 전원이 '팀원' 으로 보인다
  //   (표시명 우선순위: 워크스페이스 프로필 → 계정 이름 → 계정명, feedback_member_display_name_on_lists).
  const missing = uids.filter((id) => !nameMap.get(id));
  if (missing.length) {
    const us = await User.findAll({ where: { id: missing }, attributes: ['id', 'name', 'username'] });
    for (const u of us) nameMap.set(u.id, u.name || u.username);
  }
  // ★ 라벨은 종류 이름(2026-10-22 — 회사가 정한 이름, 없으면 기본 이름). 옛 `{paid:'연차'}` 는 유급 병가도
  //   «연차» 로 보였다. 종류가 없는 행(이행 전)만 박제로 폴백한다.
  const { displayName } = require('../services/leaveTypes');
  const TYPE = isEnLang(lang) ? { paid: 'Annual leave', unpaid: 'Unpaid leave' } : { paid: '연차', unpaid: '무급' };
  const UNIT = isEnLang(lang) ? { half_day: 'half day', hours: 'h' } : { half_day: '반차', hours: '시간' };
  for (const r of pend) {
    const start = r.start_date instanceof Date ? r.start_date.toISOString().slice(0, 10) : String(r.start_date).slice(0, 10);
    const end = r.end_date instanceof Date ? r.end_date.toISOString().slice(0, 10) : String(r.end_date).slice(0, 10);
    items.push({
      id: `leave-${r.id}`,
      type: 'leave',
      priority: 'waiting',
      verb: 'approve',
      subject: `${nameMap.get(r.user_id) || tx(lang, '팀원', 'Member')} · ${unitLabel(r, TYPE, UNIT, displayName(r.type), lang)} ${start === end ? start : `${start} ~ ${end}`}`,
      context: tx(lang, '휴가 승인 대기', 'Leave awaiting approval'),
      createdAt: safeToIso(r.created_at || r.createdAt),
      actor: { name: nameMap.get(r.user_id) || null },
      link: '/attendance',
    });
  }
  return items;
}

/* ─────────────────────────────────────────────
   초대 집계 — 내 이메일로 온 미수락 초대 (멤버/클라이언트)
   ──────────────────────────────────────────── */
async function collectInvites(userEmail, lang) {
  if (!userEmail) return [];
  const items = [];

  // Member 초대
  const memberInvites = await BusinessMember.findAll({
    where: {
      invite_email: userEmail,
      user_id: null,
      removed_at: null,
    },
    attributes: ['id', 'invite_email', 'business_id', 'createdAt'],
    include: [{ model: Business, attributes: ['id', 'name'], required: false }],
    limit: COLLECT_LIMIT,
  });
  for (const m of memberInvites) {
    items.push({
      id: `invite-member-${m.id}`,
      type: 'invite',
      priority: 'waiting',
      verb: 'accept',
      subject: tx(lang, `${m.Business ? m.Business.name : '워크스페이스'} 멤버 초대`, `Member invitation — ${m.Business ? m.Business.name : 'Workspace'}`),
      context: tx(lang, '초대 수락 대기', 'Invitation awaiting acceptance'),
      createdAt: safeToIso(m.createdAt),
      actor: m.Business ? { name: m.Business.name } : null,
      inline: 'invite',
    });
  }

  // Client 초대
  const clientInvites = await Client.findAll({
    where: {
      invite_email: userEmail,
      status: 'invited',
      user_id: null,
    },
    attributes: ['id', 'invite_email', 'business_id', 'display_name', 'createdAt'],
    include: [{ model: Business, attributes: ['id', 'name'], required: false }],
    limit: COLLECT_LIMIT,
  });
  for (const c of clientInvites) {
    items.push({
      id: `invite-client-${c.id}`,
      type: 'invite',
      priority: 'waiting',
      verb: 'accept',
      subject: tx(lang, `${c.Business ? c.Business.name : '워크스페이스'} 고객 초대`, `Client invitation — ${c.Business ? c.Business.name : 'Workspace'}`),
      context: tx(lang, '초대 수락 대기', 'Invitation awaiting acceptance'),
      createdAt: safeToIso(c.createdAt),
      actor: c.Business ? { name: c.Business.name } : null,
      inline: 'invite',
    });
  }

  return items;
}

/* 문의·피드백 답은 확인필요에 넣지 않는다 (2026-10-16, Irene: "플랜큐와의 별도 소통이라서… 업무도 아닌데 알림으로만 오면 되는 거야").
   답이 오면 종 알림(services/feedbackRespond notify)만 간다. 안 읽은 답 표시는 /me/feedback 목록의 «새 답변» 칩(reply_seen_at)이 맡는다. */

/* ─────────────────────────────────────────────
   업무 후보 — «내가 정리할 것» 만 (2-C · docs/ai-work-automation/PHASE2_2C_CANDIDATES_DESIGN.md R4, Fable 배지 결정 «합산»)
   ★ 판정은 services/candidateAccess.mineFor 한 곳 — Q task 인박스·업무 후보 갈래(GET /api/task-candidates?scope=mine)와 같은 함수.
   ★ 후보는 total·taskCount 에만 들어가고 items·counts·shown·hidden(«당장 할 일» 목록)에는 섞이지 않는다 —
     N+30 에 «확인요청(대기)» 묶음에 섞여 혼란을 준 길을 서버에서 막는다(아래 todo 라우트).
   고객 역할은 0건(candidateAccess 가 멤버 이상만).
   ──────────────────────────────────────────── */
async function collectCandidates(businessId, currentUserId) {
  if (!businessId) return [];
  const rows = await require('../services/candidateAccess').mineFor({ id: currentUserId }, businessId);
  return rows.map((c) => ({
    id: `candidate-${c.id}`,
    type: 'task_candidate',
    priority: 'waiting',
    subject: c.title,
    candidate_id: c.id,
    source: c._source,
    createdAt: safeToIso(c.extracted_at),
  }));
}

/* ─────────────────────────────────────────────
   결제 대기 청구서 — "결제"는 수신자(고객)의 할 일.
   → 발행자(owner/admin/member) 인박스에는 노출 X (미수금/연체는 Q Bill Overview 에서 관리).
   → 고객(client) 본인 인박스에만 본인에게 청구된 건 표시 (verb='pay').
   (옛 버그: role/recipient 필터 없이 워크스페이스 전 청구서를 발행자·고객 모두에게 'pay' 로 노출 →
    ① 발행자가 자기가 보낸 청구서를 "확인 필요"로 받음  ② 고객이 남의 청구서까지 봄)
   ──────────────────────────────────────────── */
async function collectInvoices(businessId, userRole, userId, lang) {
  if (!businessId) return [];
  // 결제는 고객의 액션 — 발행자(merchant) 인박스에서는 제외
  if (userRole !== 'client') return [];
  // 이 사용자의 client row (이 워크스페이스 한정) — 본인에게 청구된 건만
  const cli = await Client.findOne({
    where: { user_id: userId, business_id: businessId, status: 'active' },
    attributes: ['id'],
  });
  if (!cli) return [];
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const invoices = await Invoice.findAll({
    where: {
      business_id: businessId,
      client_id: cli.id,
      status: { [Op.in]: ['sent', 'partially_paid', 'overdue'] },
      // notify_paid_at 이 있는 건은 collectPaymentNotifies 가 처리 (중복 방지)
      notify_paid_at: null,
    },
    attributes: ['id', 'invoice_number', 'recipient_business_name', 'grand_total', 'paid_amount', 'due_date', 'status', 'currency', 'sent_at', 'createdAt', 'installment_mode'],
    include: [{ model: InvoiceInstallment, as: 'installments', separate: true, order: [['installment_no', 'ASC']] }],
    order: [['due_date', 'ASC']],
    limit: COLLECT_LIMIT,
  });
  const { overdueDueDate, nextDueDate } = require('../services/invoiceOverdue');
  const items = [];
  for (const inv of invoices) {
    const paid = Number(inv.paid_amount || 0);
    const total = Number(inv.grand_total || 0);
    if (total <= paid) continue;
    // 기한은 연체 판정과 같은 곳(services/invoiceOverdue) — 분할은 회차 기한. 선금을 낸 분할 청구서가
    //   청구서 전체 기한으로 «지남» 이 되던 것(2026-12-19). 일부 낸 청구서는 다음 기한이 있을 때만 올린다(검수 뒤 회차 = 아직 낼 것 없음).
    const insts = inv.installments || [];
    const overdueOn = overdueDueDate(inv, insts);
    const dueStr = overdueOn || nextDueDate(inv, insts);
    if (inv.status === 'partially_paid' && !dueStr) continue;
    const overdue = !!overdueOn;
    const dueAt = dueStr ? new Date(`${dueStr}T23:59:59+09:00`) : null;
    items.push({
      id: `invoice-${inv.id}`,
      type: 'invoice',
      priority: overdue ? 'urgent' : (dueStr === todayStr ? 'today' : 'week'),
      verb: 'pay',
      subject: `${inv.recipient_business_name || inv.invoice_number} — ${fmtMoney(lang, total - paid, inv.currency)}`,
      context: dueStr ? (overdue ? tx(lang, `결제 기한: ${dueStr} (지남)`, `Due: ${dueStr} (overdue)`) : tx(lang, `결제 기한: ${dueStr}`, `Due: ${dueStr}`)) : null,
      dueAt: safeToIso(dueAt),
      createdAt: safeToIso(inv.sent_at || inv.createdAt),
      amount: total - paid,
      currency: inv.currency || 'KRW',
      actor: inv.recipient_business_name ? { name: inv.recipient_business_name } : null,
      link: `/bills?tab=invoices&invoice=${inv.id}`,
    });
  }
  return items;
}

/* ─────────────────────────────────────────────
   서명 요청 (Phase A)
   - 내가 서명자인 미서명 요청 (signer_email = userEmail, status sent/viewed)
   - 워크스페이스 발행분 진행 중 (waiting other party — owner/admin 만)
   - 거절 받음 (today, owner/admin 만)
   ──────────────────────────────────────────── */
async function collectSignatures(businessId, userEmail, userRole, userId = null, lang = 'ko') {
  const items = [];
  const now = new Date();
  const oneDayMs = 24 * 60 * 60 * 1000;

  // 내가 서명자로 지정된 요청 — **이 워크스페이스의 것만.**
  // ★ 2026-09-10 격리 수리: 예전엔 `signer_email` 만 걸고 `businessId` 를 **받아 놓고 안 썼다.**
  //   결과가 둘이었다 —
  //   ① `?business_id=` 를 제대로 붙여 불러도(사이드바 배지가 그렇게 부른다) 이 수집기 하나가
  //      남의 워크스페이스 서명요청을 얹었다. 나머지 수집기 9개는 전부 business_id 를 건다.
  //   ② 여러 워크스페이스를 도는 모드에서는 **같은 행이 워크스페이스 수만큼 중복 계수**됐다
  //      (id 가 `sign-recv-<id>` 로 워크스페이스 축이 없고, 합칠 때 중복 제거가 없다).
  //      dev 실측: 서명요청 1건이 total 에 3번. CLAUDE.md 숫자 배지 계약 §3 "한 업무 = 한 버킷" 위반.
  if (userEmail && businessId) {
    const myReqs = await SignatureRequest.findAll({
      where: {
        business_id: businessId,
        signer_email: userEmail,
        // ★ 2026-10-05 — 보내는 쪽(party 'us') 서명자는 메일이 안 나가 상태가 'pending' 이다(앱 안에서 로그인으로 서명).
        //   'sent'·'viewed' 만 보던 탓에 **나에게 온 서명 요청이 확인 필요에 한 번도 안 떴다**(Irene 신고).
        [Op.or]: [
          { status: { [Op.in]: ['sent', 'viewed'] } },
          { status: 'pending', party: 'us' },
        ],
      },
      // #239 — kind 를 실어야 화면이 "서명 요청" 과 "확인 요청" 을 구분해 라벨링한다.
      //   여기는 **필터가 아니다** — 받은 확인 요청도 이 목록에 나와야 한다.
      attributes: ['id', 'token', 'signer_email', 'signer_name', 'status', 'expires_at', 'entity_type', 'entity_id', 'business_id', 'kind', 'party', 'createdAt'],
      order: [['expires_at', 'ASC']],
      limit: COLLECT_LIMIT,
    });
    // entity 제목 한 번에 fetch
    const postIds = [...new Set(myReqs.filter(r => r.entity_type === 'post').map(r => r.entity_id))];
    const posts = postIds.length
      ? await Post.findAll({ where: { id: { [Op.in]: postIds } }, attributes: ['id', 'title', 'category'] })
      : [];
    const postMap = Object.fromEntries(posts.map(p => [p.id, p]));

    for (const sr of myReqs) {
      const expiresAt = sr.expires_at ? new Date(sr.expires_at) : null;
      const expired = expiresAt && expiresAt < now;
      if (expired) continue; // 만료된 건 표시 안 함
      const ms = expiresAt ? expiresAt.getTime() - now.getTime() : Infinity;
      const priority = ms < oneDayMs ? 'urgent' : (ms < 3 * oneDayMs ? 'today' : 'week');
      const post = sr.entity_type === 'post' ? postMap[sr.entity_id] : null;
      const subject = post ? post.title : `${sr.entity_type}#${sr.entity_id}`;
      items.push({
        id: `sign-recv-${sr.id}`,
        type: 'signature',
        priority,
        // 확인 요청은 서명이 아니다. verb 를 갈라야 화면이 "확인 요청" 으로 라벨링한다 —
        //   조회만 하고 버리면 받은 확인 요청이 '서명 요청' 으로 표시된다(Fable 실측 지적).
        verb: (sr.kind === 'confirm') ? 'doc_confirm' : 'sign',   // 'confirm' 은 이미 업무 '승인 대기' 라 겹친다
        kind: sr.kind || 'sign',
        subject,
        context: expiresAt ? `${tx(lang, '만료', 'Expires')}: ${formatDateShort(expiresAt)}` : null,
        dueAt: safeToIso(expiresAt),
        createdAt: safeToIso(sr.createdAt),
        actor: { name: sr.signer_name || sr.signer_email },
        // 보내는 쪽은 앱 안 문서에서 서명한다(인증번호 없이 로그인) — 공개 서명 링크로 보내지 않는다.
        // 우리 쪽·상대 쪽 모두 **그 문서만 보이는 서명 화면**(2026-10-07 Irene: «Q문서 메뉴가 아니라 해당 문서만 보이는 웹링크로»).
        //   우리 쪽 서명자는 그 화면에서 로그인으로 본인 확인한다(인증번호 없음).
        link: `/sign/${sr.token}`,
      });
    }
  }

  // 발행자 측 — owner/admin 은 워크스페이스 전체, 그 밖에는 **내가 보낸 요청**만(2026-10-22 Fable D10).
  //   예전엔 owner/admin 만이라 서명을 보낸 멤버 본인이 고객의 «수정 요청» 을 확인 필요에서 못 봤다.
  const isManager = userRole === 'owner' || userRole === 'admin';
  if (businessId && (isManager || userId)) {
    // 거절 받음 (최근 7일)
    const sevenDaysAgo = new Date(now.getTime() - 7 * 86400 * 1000);
    const rejected = await SignatureRequest.findAll({
      where: {
        business_id: businessId,
        ...(isManager ? {} : { requester_user_id: userId }),
        // #239 — 확인 요청의 '의견 남김'(commented)도 사람이 읽어야 하는 신호다.
        //   거절과 같은 자리에 모은다 — 둘 다 "상대가 뭔가 말했다" 이고 놓치면 안 된다.
        //
        // ★ 상태마다 **시각 컬럼이 다르다.** 거절은 rejected_at, 의견은 comment_at 에 찍힌다.
        //   전에는 둘 다 `rejected_at >= 7일` 로 걸러서 commented 행이 **한 번도 걸리지 않았다**
        //   (comment 경로는 rejected_at 을 영영 안 쓴다 — Fable 이 실측으로 0건 증명).
        //   상태별로 자기 시각 컬럼을 보게 갈라 둔다. 새 상태를 추가하면 여기도 같이 늘린다.
        [Op.or]: [
          { status: 'rejected', rejected_at: { [Op.gte]: sevenDaysAgo } },
          { status: 'commented', comment_at: { [Op.gte]: sevenDaysAgo } },
        ],
      },
      attributes: ['id', 'token', 'signer_email', 'signer_name', 'status', 'rejected_at', 'rejected_reason', 'rejected_kind', 'entity_type', 'entity_id', 'kind', 'comment', 'comment_at'],
      // 두 컬럼이 섞이므로 정렬도 합쳐서 본다 — rejected_at 만으로 정렬하면 의견 건이 항상 맨 뒤로 밀린다.
      order: [[literal('COALESCE(rejected_at, comment_at)'), 'DESC']],
      limit: COLLECT_LIMIT,
    });
    const rejPostIds = [...new Set(rejected.filter(r => r.entity_type === 'post').map(r => r.entity_id))];
    const rejPosts = rejPostIds.length
      ? await Post.findAll({ where: { id: { [Op.in]: rejPostIds } }, attributes: ['id', 'title', 'project_id'] })
      : [];
    const rejPostMap = Object.fromEntries(rejPosts.map(p => [p.id, p]));
    for (const sr of rejected) {
      const post = sr.entity_type === 'post' ? rejPostMap[sr.entity_id] : null;
      const subject = post ? post.title : `${sr.entity_type}#${sr.entity_id}`;
      // SPA 라우트는 `/docs` — `/qdocs` 는 존재한 적이 없어 catch-all 로 튕겼다(메뉴명 Q docs 에 끌린 오타)
      const link = post && sr.entity_type === 'post' ? `/docs?post=${sr.entity_id}` : null;
      // 의견 남김을 '거절' 로 적지 않는다. 상대는 거절한 적이 없다 —
      //   같은 계열의 거짓 문구가 알림에서 한 번 잡혔고, 이 표면에도 남아 있었다.
      const isComment = sr.status === 'commented';
      // 수정 요청(revise)은 거절과 다른 사건이다 — 판정은 알림과 같은 함수(signatureCore.rejectEventOf)
      const isRevise = !isComment && require('../services/signatureCore').rejectEventOf(sr) === 'revised';
      const at = isComment ? sr.comment_at : sr.rejected_at;
      const who = sr.signer_name || sr.signer_email;
      const excerpt = isComment ? sr.comment : sr.rejected_reason;
      items.push({
        id: `sign-rejected-${sr.id}`,
        type: 'signature',
        priority: 'today',
        verb: isComment ? 'doc_commented' : (isRevise ? 'sign_revise' : 'sign_rejected'),
        kind: sr.kind || 'sign',
        subject,
        context: `${who} ${isComment ? tx(lang, '의견', 'commented') : (isRevise ? tx(lang, '수정 요청', 'requested changes') : tx(lang, '거절', 'declined'))}${excerpt ? ` — ${String(excerpt).slice(0, 40)}` : ''}`,
        dueAt: safeToIso(at),
        createdAt: safeToIso(at),
        actor: { name: sr.signer_name || sr.signer_email },
        link,
      });
    }
  }

  return items;
}

function formatDateShort(d) {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}

/* ─────────────────────────────────────────────
   결제 알림 — 고객이 송금 완료 알림 보낸 후 발행자 마킹 대기 (Phase C)
   ──────────────────────────────────────────── */
async function collectPaymentNotifies(businessId, userRole, lang) {
  if (!businessId) return [];
  // owner/admin 만 (결제 마킹 권한)
  if (userRole !== 'owner' && userRole !== 'admin') return [];

  const items = [];

  // 단일 invoice 알림
  const invoices = await Invoice.findAll({
    where: {
      business_id: businessId,
      notify_paid_at: { [Op.ne]: null },
      status: { [Op.in]: ['sent', 'overdue', 'partially_paid'] },
    },
    attributes: ['id', 'invoice_number', 'title', 'grand_total', 'paid_amount', 'currency', 'notify_paid_at', 'notify_payer_name', 'installment_mode'],
    include: [{ model: Client, attributes: ['display_name', 'biz_name', 'company_name'] }],
    order: [['notify_paid_at', 'DESC']],
    limit: COLLECT_LIMIT,
  });
  for (const inv of invoices) {
    if (inv.installment_mode === 'split') continue; // 분할은 회차 단위로
    const total = Number(inv.grand_total || 0);
    const paid = Number(inv.paid_amount || 0);
    if (total <= paid) continue;
    const clientName = inv.Client?.biz_name || inv.Client?.company_name || inv.Client?.display_name || '';
    const fmtAmt = (n) => fmtMoney(lang, n, inv.currency);
    items.push({
      id: `paynotify-inv-${inv.id}`,
      type: 'payment_notify',
      priority: 'urgent',
      verb: 'mark_paid',
      subject: `${inv.invoice_number} · ${fmtAmt(total - paid)} ${clientName ? `· ${clientName}` : ''}`.trim(),
      context: `${tx(lang, '송금 완료 알림 받음', 'Client says payment was sent')}${inv.notify_payer_name ? ` · ${tx(lang, '입금자명', 'Payer')}: ${inv.notify_payer_name}` : ''}`,
      dueAt: safeToIso(inv.notify_paid_at),
      createdAt: safeToIso(inv.notify_paid_at),
      amount: total - paid,
      currency: inv.currency || 'KRW',
      actor: { name: inv.notify_payer_name || clientName || tx(lang, '고객', 'Client') },
      link: `/bills?tab=invoices&invoice=${inv.id}`,
    });
  }

  // 회차별 알림
  const insts = await InvoiceInstallment.findAll({
    where: {
      notify_paid_at: { [Op.ne]: null },
      status: { [Op.in]: ['sent', 'overdue'] },
    },
    attributes: ['id', 'invoice_id', 'installment_no', 'label', 'amount', 'notify_paid_at', 'notify_payer_name'],
    include: [{
      model: Invoice,
      where: { business_id: businessId },
      attributes: ['id', 'invoice_number', 'currency'],
      include: [{ model: Client, attributes: ['display_name', 'biz_name', 'company_name'] }],
    }],
    order: [['notify_paid_at', 'DESC']],
    limit: COLLECT_LIMIT,
  });
  for (const inst of insts) {
    if (!inst.Invoice) continue;
    const inv = inst.Invoice;
    const clientName = inv.Client?.biz_name || inv.Client?.company_name || inv.Client?.display_name || '';
    const fmtAmt = (n) => fmtMoney(lang, n, inv.currency);
    items.push({
      id: `paynotify-inst-${inst.id}`,
      type: 'payment_notify',
      priority: 'urgent',
      verb: 'mark_paid',
      subject: `${inv.invoice_number} · ${inst.label} · ${fmtAmt(inst.amount)} ${clientName ? `· ${clientName}` : ''}`.trim(),
      context: `${tx(lang, '송금 완료 알림 받음', 'Client says payment was sent')}${inst.notify_payer_name ? ` · ${tx(lang, '입금자명', 'Payer')}: ${inst.notify_payer_name}` : ''}`,
      dueAt: safeToIso(inst.notify_paid_at),
      createdAt: safeToIso(inst.notify_paid_at),
      amount: Number(inst.amount),
      currency: inv.currency || 'KRW',
      actor: { name: inst.notify_payer_name || clientName || tx(lang, '고객', 'Client') },
      link: `/bills?tab=invoices&invoice=${inv.id}`,
    });
  }

  return items;
}

/* ─────────────────────────────────────────────
   세금계산서 발행 마감 — 사업자 고객 paid 회차 중 미발행
   (단일 invoice 도 사업자 고객이고 paid 면 포함 — 분할 회차 단위로 묶어서 처리)
   ──────────────────────────────────────────── */
async function collectTaxInvoices(businessId, userRole, lang) {
  if (!businessId) return [];
  if (userRole !== 'owner' && userRole !== 'admin') return [];

  const items = [];

  // 증빙 발행 의무 — 증빙 큐(QBill 탭)와 동일 헬퍼(services/receiptsDue) 사용 → 숫자 일치.
  //   세금계산서 + 현금영수증 + 단건 + 분할 + 외부수신자 + 레거시 fallback 모두 포함.
  const { fetchReceiptRows } = require('../services/receiptsDue');
  const rows = await fetchReceiptRows({ Invoice, Client, InvoiceInstallment }, { business_id: businessId });
  for (const r of rows) {
    if (r.status !== 'pending') continue;
    const kindLabel = r.kind === 'cash' ? tx(lang, '현금영수증', 'Cash receipt') : tx(lang, '세금계산서', 'Tax invoice');
    const fmtAmt = (n) => fmtMoney(lang, n, r.currency);
    const paidAt = r.paid_at ? new Date(r.paid_at) : null;
    const overdue = r.urgency === 'overdue';
    const priority = overdue ? 'urgent' : (r.urgency === 'soon' ? 'today' : 'week');
    const roundPart = r.installment_no ? ` · ${r.installment_label || tx(lang, `${r.installment_no}차`, `Installment ${r.installment_no}`)}` : '';
    items.push({
      id: r.installment_id ? `tax-inst-${r.installment_id}` : `receipt-inv-${r.invoice_id}`,
      type: 'tax_invoice',
      priority,
      verb: 'issue_tax',
      subject: `${kindLabel} · ${r.invoice_number}${roundPart} · ${fmtAmt(r.amount)} · ${r.recipient_name || ''}`,
      // 결제 전 발행(선발행) 행 — 결제일이 없다. 기한은 법정이 아니라 «권장» 이라 «발행기한 지남» 문구를 쓰지 않는다(Fable 2026-12-07).
      context: r.stage === 'before_payment'
        ? `${tx(lang, '결제 전', 'Before payment')}${r.pay_due_date ? ` · ${tx(lang, '지급기한', 'Payment due')} ${formatDateShort(new Date(`${r.pay_due_date}T00:00:00`))}` : ''}${r.timing_by === 'client' ? tx(lang, ' · 고객 요청', ' · Client request') : ''}`
        : (paidAt ? `${tx(lang, '결제일', 'Paid')}: ${formatDateShort(new Date(`${require('../utils/datetime').dateStrInTz(paidAt, 'Asia/Seoul')}T00:00:00`))}${overdue ? tx(lang, ' · 발행기한 지남', ' · Issue deadline passed') : ''}` : null),
      dueAt: r.due_at,
      createdAt: r.stage === 'before_payment' ? (r.sent_at || null) : safeToIso(paidAt),
      amount: Number(r.amount),
      currency: r.currency || 'KRW',
      actor: { name: r.recipient_name || tx(lang, '고객', 'Client') },
      link: `/bills?tab=tax-invoices`,
    });
  }

  return items;
}

/* ─────────────────────────────────────────────
   발행 대기 중인 정기 청구서 초안 — 정기청구 cron(services/recurring_invoice.js)이 billing_day 에
   draft_review 모드로 만든 초안(meta.recurring). owner/admin 인박스에 "발행하기"로 노출.
   (버그 #108: bell 알림만 가고 Q Bill 뱃지·확인요청엔 안 잡혀 owner 가 발행해야 하는지 몰랐음.)
   ──────────────────────────────────────────── */
async function collectRecurringDrafts(businessId, userRole, lang) {
  if (!businessId) return [];
  if (userRole !== 'owner' && userRole !== 'admin') return [];
  const drafts = await Invoice.findAll({
    where: { business_id: businessId, status: 'draft', meta: { [Op.ne]: null } },
    attributes: ['id', 'invoice_number', 'title', 'grand_total', 'currency', 'meta', 'createdAt'],
    order: [['created_at', 'ASC']],
    limit: COLLECT_LIMIT,
  });
  const items = [];
  const now = Date.now();
  for (const inv of drafts) {
    const rec = inv.meta && inv.meta.recurring;
    if (!rec) continue; // 정기청구 cron 이 만든 초안만 (수동 draft 는 제외)
    const total = Number(inv.grand_total || 0);
    const ageDays = inv.createdAt ? Math.floor((now - new Date(inv.createdAt).getTime()) / 86400000) : 0;
    const amtText = fmtMoney(lang, total, inv.currency);
    items.push({
      id: `recurring-draft-${inv.id}`,
      type: 'invoice_draft',
      priority: ageDays >= 1 ? 'urgent' : 'today',
      verb: 'issue',
      subject: `${tx(lang, '정기 청구서 발행 대기', 'Recurring invoice to issue')} — ${inv.title || inv.invoice_number} · ${amtText}`,
      context: ageDays >= 1
        ? tx(lang, `${ageDays}일째 미발행 · 검토 후 발행하세요`, `Not issued for ${ageDays} ${ageDays === 1 ? 'day' : 'days'} · review and issue`)
        : tx(lang, '오늘 생성된 정기 청구서 초안 · 검토 후 발행하세요', 'Recurring invoice draft created today · review and issue'),
      dueAt: null,
      createdAt: safeToIso(inv.createdAt),
      amount: total,
      currency: inv.currency || 'KRW',
      link: `/bills?tab=invoices&invoice=${inv.id}`,
    });
  }
  return items;
}

/* ─────────────────────────────────────────────
   PlanQ 구독 청구 (플랫폼 → 워크스페이스) — 워크스페이스 owner 의 인박스에 표시.
   상태별:
     pending  : "PlanQ Pro 월 5만원 결제 대기" (waiting priority — 결제 요청 받은 상태)
     past_due : "PlanQ Pro 결제 기한 지남" (urgent — 즉시 액션)
     grace    : "PlanQ Pro 유예 기간 X일 남음" (urgent — 곧 강등)
   ──────────────────────────────────────────── */
// 답변 필요 메일 — 확인 필요 인박스에 포함한다.
//   채팅과 달리 메일은 "답장하면 끝" 인 1회성 액션이고, 누가 답장하거나 "답변 완료" 로 넘기면
//   reply_needed 가 꺼져 모두의 목록에서 동시에 사라진다 (공유 큐지만 처리하면 정리되는 큐).
//   담당자가 지정된 스레드는 그 사람 것만 — 나머지에게는 노이즈다.
/**
 * Q Talk — 안 읽은 대화방 (2026-09-15, Irene 지시)
 *
 * > "Talk 안에 안읽은 메시지도 확인필요에 나와야지. 채팅방 기준으로 1개 채팅방이면 1개."
 *
 * ★ **방 1개 = 항목 1개.** 메시지 수로 세지 않는다 — 한 방에 30건이 쌓여도 열어야 할 자리는
 *   하나다. 메시지로 세면 확인필요가 채팅으로 덮여 "내가 처리할 일" 이라는 뜻이 죽는다.
 *   (채팅 **리스트**의 방별 숫자는 종전대로 안 읽은 메시지 수다 — 거기선 그게 맞다.)
 * ★ 술어는 채팅 목록과 **같은 함수**를 쓴다(conversationListWhere · clientVisibleSql).
 *   여기서 새로 쓰면 "배지엔 뜨는데 목록엔 없는 방" 이 생긴다 —
 *   `/me/unread-total-all` 이 옛날에 LEFT JOIN 으로 겪은 그 사고다.
 * ★ 참여자(conversation_participants)로 INNER JOIN 한다. 오너라서 보이기만 하는 방은
 *   last_read_at 이 없어 과거 전체가 안읽음으로 잡힌다.
 */
async function collectChats(businessId, userId) {
  const { Conversation, Message } = require('../models');
  const { sequelize } = require('../config/database');
  const { conversationListWhere, getUserScope } = require('../middleware/access_scope');
  const { unreadSql } = require('../utils/messageVisibility');

  const baseWhere = await conversationListWhere(userId, businessId);
  if (!baseWhere) return [];   // deny 센티널 — 접근 불가
  const convs = await Conversation.findAll({
    where: { ...baseWhere, status: 'active', archived_at: null },
    attributes: ['id', 'title'],
  });
  if (!convs.length) return [];
  const convIds = convs.map((c) => c.id);
  const titleMap = new Map(convs.map((c) => [c.id, c.title]));

  const viewerScope = await getUserScope(userId, businessId).catch(() => null);
  const visSql = viewerScope?.isClient
    ? `AND ${unreadSql('m', { client: true })}`
    : `AND ${unreadSql('m')}`;

  // ★ LIMIT 은 아래에서 «응대 중 문의» 와 합친 뒤 한 번 건다(docs/QTALK_CARE_DESIGN.md) — 방 수만큼만 행이 나온다(convIds 범위).
  const [rows] = await sequelize.query(
    `SELECT m.conversation_id AS cid, COUNT(m.id) AS cnt, MAX(m.created_at) AS last_at
       FROM messages m
       INNER JOIN conversation_participants cp /* own-row: viewer 포함 — 내 읽음 커서로 내 안읽음을 센다 */
         ON cp.conversation_id = m.conversation_id AND cp.user_id = :uid
      WHERE m.conversation_id IN (:cids)
        AND m.sender_id != :uid
        ${visSql}
        AND (cp.last_read_at IS NULL OR m.created_at > cp.last_read_at)
        AND cp.muted_at IS NULL /* 알림 끈 방은 «확인 필요»·사이드바 Q talk 숫자에서 뺀다(docs/QTALK_MUTE_DESIGN.md §3-4) — 담당 문의는 아래에서 그대로 */
      GROUP BY m.conversation_id`,
    { replacements: { uid: userId, cids: convIds } },
  );

  const now = Date.now();
  const oneHourMs = 60 * 60 * 1000;
  const prio = (at) => {
    const hours = (now - (at ? new Date(at) : new Date()).getTime()) / oneHourMs;
    // 채팅은 메일보다 빠른 응답을 기대받는다(메일은 7일/3일). 하루 넘게 방치된 방은 긴급.
    return hours >= 24 ? 'urgent' : (hours >= 3 ? 'today' : 'week');
  };
  const out = rows.map((r) => ({
    id: `chat-${r.cid}`,
    type: 'chat',
    priority: prio(r.last_at),
    verb: 'chat_unread',
    subject: titleMap.get(r.cid) || '',
    count: Number(r.cnt) || 0,     // 안 읽은 메시지 수 — 표시용(세는 단위는 방이다)
    dueAt: null,
    createdAt: safeToIso(r.last_at),
    link: `/talk?conv=${r.cid}`,
    _at: r.last_at ? new Date(r.last_at).getTime() : now,
  }));
  // 내가 담당이고 고객이 답을 기다리는 문의 — 읽었어도 남고, 답하면 빠진다(날짜·긴급도 = 기다리기 시작한 때). 같은 방이 이미 안읽음으로 들어 있으면 더하지 않는다(한 방 = 한 건, 같은 id).
  //   미배정은 넣지 않는다(목록의 «답할 문의» 칸이 보여 준다). 판정은 services/convCare 한 곳.
  if (!viewerScope?.isClient) {
    const seen = new Set(rows.map((r) => Number(r.cid)));
    const mine = await require('../services/convCare').myOpenInquiryIds(convIds, userId);
    for (const m of mine) {
      if (seen.has(m.conversation_id)) continue;
      out.push({
        id: `chat-${m.conversation_id}`,
        type: 'chat',
        priority: prio(m.waiting_since),
        verb: 'chat_open_inquiry',
        subject: titleMap.get(m.conversation_id) || '',
        count: 0,
        dueAt: null,
        createdAt: safeToIso(m.waiting_since),
        link: `/talk?conv=${m.conversation_id}`,
        _at: m.waiting_since ? new Date(m.waiting_since).getTime() : now,
      });
    }
  }
  out.sort((a, b) => a._at - b._at);   // 오래 기다린 것부터(옛 ORDER BY last_at ASC 와 같다)
  return out.slice(0, COLLECT_LIMIT).map(({ _at, ...it }) => it);
}

async function collectMails(businessId, userId, lang) {
  const oneDayMs = 24 * 60 * 60 * 1000;
  const { EmailThread } = require('../models');
  // 귀속(스레드 답변 담당 > 메일함 책임자 > 전원)은 services/mailTodoWhere 한 곳 — SQL 술어라 LIMIT 가 그 뒤에 걸린다
  const { mailTodoScope } = require('../services/mailTodoWhere');
  const { accounts: accs, where: scopeWhere, responsibleNames } = await mailTodoScope(businessId, userId);
  if (!accs.length || !scopeWhere) return [];
  const accMap = Object.fromEntries(accs.map(a => [a.id, a.email]));

  const threads = await EmailThread.findAll({
    where: {
      ...scopeWhere,
      reply_needed: true,
      status: { [Op.in]: ['open', 'uncertain'] },
    },
    order: [['reply_needed_at', 'ASC']],
    limit: COLLECT_LIMIT,   // 오래 기다린 것부터. 전부 쏟아내면 인박스가 메일로 덮인다
  });
  if (!threads.length) return [];

  const now = new Date();
  const out = [];
  for (const th of threads) {
    const since = th.reply_needed_at ? new Date(th.reply_needed_at) : new Date(th.last_message_at || th.created_at);
    const days = Math.floor((now.getTime() - since.getTime()) / oneDayMs);
    // 메일은 업무·청구와 달리 마감이 없다 — 방치 기간으로만 급함을 판단한다.
    // 3일 만에 긴급으로 올리면 메일함이 통째로 긴급이 되어 '긴급' 이라는 말이 죽는다.
    const priority = days >= 7 ? 'urgent' : (days >= 3 ? 'today' : 'week');
    out.push({
      id: `mail-${th.id}`,
      type: 'email',
      priority,
      // 임시 답변을 보내 둔 스레드는 아직 답변 필요지만 «아무것도 안 했다» 와 다르다 — 동사를 갈라 화면이 말하게 한다.
      verb: th.reply_needed_reason === 'holding' ? 'reply_holding' : 'reply',
      subject: th.subject || tx(lang, '(제목 없음)', '(No subject)'),
      context: accMap[th.account_id] || null,
      dueAt: null,
      createdAt: safeToIso(th.last_message_at || th.createdAt),
      actor: { name: th.from_name || th.from_email || null },
      link: `/mail?thread=${th.id}`,
      // 메일함 책임자 — 설정된 경우에만(화면이 «· 책임 이름» 을 붙인다)
      ...(responsibleNames.get(th.account_id) ? { meta: { responsible_name: responsibleNames.get(th.account_id) } } : {}),
    });
  }
  return out;
}

/**
 * Q sale — 영업에서 **내게 귀속된** 확인 항목 (docs/Q_SALE_DESIGN.md §16 U1)
 *
 *   ① 답 안 한 문의   ② 미확인 자동 기록   ③ 다음 할 일 없음   ④ 계정 요청
 *
 * ★ 귀속: 담당자가 나 · 담당 없음/떠난 사람은 owner·admin (services/saleCommon.saleOwnerWhere 한 함수).
 * ★ `qsale` 메뉴 권한이 none 인 멤버에게는 **아무것도 세지 않는다** — total 에는 들고 링크는 403,
 *   사이드바 배지는 숨겨져 두 숫자가 갈라진다(§4.5 서버·프론트 같은 술어).
 * ★ 한 항목 = 한 버킷 — 메일에서 온 문의는 collectMails 가 이미 세므로 여기서 빼고,
 *   ①로 이미 뜬 고객은 ③으로 또 세지 않는다.
 */
async function collectPlanqSubscription(businessId, userRole, lang) {
  if (userRole !== 'owner') return [];  // owner 만 결제 영역 알림
  const { Subscription } = require('../models');
  const subs = await Subscription.findAll({
    where: {
      business_id: businessId,
      status: { [Op.in]: ['pending', 'past_due', 'grace'] },
    },
    order: [['created_at', 'DESC']],
  });
  const items = [];
  for (const s of subs) {
    const planLabel = (s.plan_code || '').toUpperCase();
    const cycleLabel = s.cycle === 'monthly' ? tx(lang, '월', 'monthly') : tx(lang, '연', 'yearly');
    const priceText = `${s.currency} ${Math.round(Number(s.price)).toLocaleString('ko-KR')}`;
    let priority = 'waiting'; let verb = 'pay'; let subject = ''; let context = '';
    if (s.status === 'pending') {
      priority = 'waiting';
      subject = tx(lang, `PlanQ ${planLabel} ${cycleLabel} ${priceText} 결제 대기`, `PlanQ ${planLabel} ${cycleLabel} ${priceText} — payment pending`);
      context = tx(lang, '계좌이체 후 입금자명을 알려주세요', 'After the bank transfer, tell us the payer name');
    } else if (s.status === 'past_due') {
      priority = 'urgent';
      subject = tx(lang, `PlanQ ${planLabel} 결제 기한 지남`, `PlanQ ${planLabel} — payment overdue`);
      context = tx(lang, '즉시 결제하지 않으면 유예 기간 후 Free 로 강등됩니다', 'If not paid now, the plan moves to Free after the grace period');
    } else if (s.status === 'grace') {
      const daysLeft = s.grace_ends_at ? Math.max(0, Math.ceil((new Date(s.grace_ends_at) - new Date()) / 86400000)) : 0;
      priority = 'urgent';
      subject = tx(lang, `PlanQ ${planLabel} 유예 기간 ${daysLeft}일 남음`, `PlanQ ${planLabel} — ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in grace period`);
      context = tx(lang, '결제하지 않으면 곧 Free 로 강등됩니다', 'If not paid, the plan will soon move to Free');
    }
    items.push({
      id: `planq_subscription-${s.id}`,
      type: 'planq_subscription',
      priority,
      verb,
      subject,
      context,
      dueAt: s.grace_ends_at || s.current_period_end || null,
      createdAt: s.created_at,
      drawer: null,
      link: '/business/settings/plan',  // 워크스페이스 owner 결제 페이지
      meta: { subscription_id: s.id, status: s.status, plan_code: s.plan_code, amount: Number(s.price) },
    });
  }
  return items;
}

/**
 * 확인 필요 계산 **한 벌** — `GET /api/dashboard/todo` 와 아이폰 위젯 요약(`routes/widget.js`)이 같이 부른다.
 *   위젯이 숫자를 따로 세면 «확인 필요 = 메뉴 배지 합» 계약의 세 번째 공식이 된다(.claude/rules/badges.md).
 *   권한·범위 판정(403·409)은 부르는 쪽 몫이다 — 여기서는 받은 범위로 계산만 한다.
 * @param {{ id:number, email?:string, language?:string, platform_role?:string }} user
 * @param {number|null} oneBusinessId  null = 소속 워크스페이스 전부 합산(헤더 없는 옛 번들)
 */
async function computeTodo(user, oneBusinessId) {
  const userId = user.id;
  const lang = user.language || 'ko';
  const isPlatformAdmin = user.platform_role === 'platform_admin';

  // 사용자가 속한 워크스페이스 목록 (member + client 양쪽)
  let workspaces = [];
  if (oneBusinessId) {
    const biz = await Business.findByPk(oneBusinessId, { attributes: ['id', 'name', 'brand_name'] });
    // removed_at 체크 추가 — cross-workspace 와 일관성 유지
    const bm = await BusinessMember.findOne({
      where: { user_id: userId, business_id: oneBusinessId, removed_at: null },
      attributes: ['role'],
    });
    const cli = !bm ? await Client.findOne({
      where: { user_id: userId, business_id: oneBusinessId, status: 'active' },
      attributes: ['id'],
    }) : null;
    const role = bm?.role || (cli ? 'client' : (isPlatformAdmin ? 'admin' : null));
    // 권한 없으면 빈 배열 (아래 collectors 가 빈 결과 반환)
    if (biz && role) workspaces.push({ business_id: biz.id, brand_name: biz.brand_name || biz.name, role });
  } else {
    const memberships = await BusinessMember.findAll({
      where: { user_id: userId, removed_at: null },
      include: [{ model: Business, attributes: ['id', 'name', 'brand_name'] }],
    });
    const map = new Map();
    for (const m of memberships) {
      if (!m.Business || m.role === 'ai') continue;
      map.set(m.business_id, { business_id: m.business_id, brand_name: m.Business.brand_name || m.Business.name, role: m.role });
    }
    const clientRows = await Client.findAll({
      where: { user_id: userId, status: 'active' },
      include: [{ model: Business, attributes: ['id', 'name', 'brand_name'] }],
    });
    for (const c of clientRows) {
      if (!c.Business || map.has(c.business_id)) continue;
      map.set(c.business_id, { business_id: c.business_id, brand_name: c.Business.brand_name || c.Business.name, role: 'client' });
    }
    workspaces = Array.from(map.values()).sort((a, b) => a.business_id - b.business_id);
  }

  // 각 워크스페이스에서 collector 돌리고 항목마다 workspace 라벨 부착
  const allBuckets = await Promise.all(workspaces.map(async (w) => {
    const userRole = w.role === 'admin' ? 'admin' : w.role;
    const [tasks, events, candidates, invoices, signatures, paymentNotifies, taxInvoices, planqSubs, recurringDrafts, mails, chats, leaveApprovals, sales, bookings] = await Promise.all([
      collectTasks(w.business_id, userId, lang, w.role === 'client'),
      collectEvents(w.business_id, userId),
      // 업무 후보(2-C) — 숫자(total·taskCount·candidateCount)에만. 목록(items)에는 섞지 않는다(아래 actionAll).
      w.role === 'client' ? Promise.resolve([]) : collectCandidates(w.business_id, userId),
      collectInvoices(w.business_id, userRole, userId, lang),
      collectSignatures(w.business_id, user.email, userRole, user.id, lang),
      collectPaymentNotifies(w.business_id, userRole, lang),
      collectTaxInvoices(w.business_id, userRole, lang),
      collectPlanqSubscription(w.business_id, userRole, lang),
      collectRecurringDrafts(w.business_id, userRole, lang),
      collectMails(w.business_id, userId, lang),
      // Q Talk 안 읽은 대화방 (2026-09-15) — 고객도 받는다(자기 방만 보인다).
      collectChats(w.business_id, userId),
      collectLeaveApprovals(w.business_id, userRole, userId, lang),
      // Q sale — 고객 역할에게는 이 수집기가 애초에 돌지 않는다(아래 role 검사)
      w.role === 'client' ? Promise.resolve([]) : collectSale(w.business_id, userId, userRole),
      // 상담 신청(창구 P2) — 담당 멤버에게. 고객 역할은 일정을 만들지 않으므로 늘 0건이지만 명시로 막는다.
      w.role === 'client' ? Promise.resolve([]) : collectBookings(w.business_id, userId),
    ]);
    const items = [...tasks, ...events, ...candidates, ...invoices, ...signatures, ...paymentNotifies, ...taxInvoices, ...planqSubs, ...recurringDrafts, ...mails, ...chats, ...leaveApprovals, ...sales, ...bookings];
    // 워크스페이스 라벨 부착
    for (const it of items) it.workspace = { business_id: w.business_id, brand_name: w.brand_name, role: w.role };
    return items;
  }));

  // invites 는 이메일 기반 (워크스페이스 무관) — 1번만 호출
  const invites = await collectInvites(user.email, lang);
  const all = [...allBuckets.flat(), ...invites];

  // Sort: priority order → dueAt asc
  const PRI = { urgent: 0, today: 1, waiting: 2, week: 3 };
  all.sort((a, b) => {
    const pd = PRI[a.priority] - PRI[b.priority];
    if (pd !== 0) return pd;
    const da = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
    const db = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
    return da - db;
  });

  // «당장 할 일» = 후보를 뺀 것. 목록·묶음 수·자르기는 이것만 본다(2-C R4 — 후보는 «업무 후보» 갈래에만).
  const actionAll = all.filter((it) => it.type !== 'task_candidate');
  const candidateCount = all.length - actionAll.length;
  const counts = { urgent: 0, today: 0, waiting: 0, week: 0 };
  actionAll.forEach(it => { counts[it.priority] += 1; });

  // ── 목록만 자른다. 숫자는 자르지 않는다. ──
  //   메일이 인박스를 덮지 않게 종류별 상한을 두는 것은 옛 의도 그대로다
  //   ("전부 쏟아내면 인박스가 메일로 덮인다"). 달라진 것은 **그 상한이 배지 숫자까지
  //   자르지 않는다**는 점이다 — total 은 자르기 전 값이다.
  const DISPLAY_CAP = 30;
  const shownByType = {};
  const displayed = actionAll.filter((it) => {
    const n = (shownByType[it.type] || 0) + 1;
    shownByType[it.type] = n;
    return n <= DISPLAY_CAP;
  });
  const hiddenCount = actionAll.length - displayed.length;

  // Q Task 메뉴 뱃지용 — Q Task 우측 패널이 세는 것과 같은 집합(받은 요청·수정 요청·내가 컨펌·보낸 요청).
  //   2026-09-07 Irene: "Q task 에 옆에 숫자알림 안떠. 3개 떠야지." — 다른 메뉴엔 다 있는데 여기만 없었다.
  //   ★ collectTasks 가 만든 것만 센다. 여기서 따로 세면 두 숫자가 갈라진다(#297 과 같은 계열).
  //   업무 후보(내가 정리할 것)도 Q task 배지에 더한다 — 메뉴 없는 항목을 total 에만 넣으면 «메뉴 합 ≠ 확인 필요» 가 다시 온다(2-C R4).
  const taskCount = all.filter(it => it.type === 'task').length + candidateCount;   // ★ all 로 센다 — displayed 로 세면 다시 잘린다

  // Q sale 메뉴 뱃지 — **내게 귀속된** 영업 확인 항목(담당자 = 나 · 담당 없음/떠난 사람은 owner·admin).
  //   귀속만 세므로 total 의 부분집합이고, Q mail 같은 예외가 필요 없다(docs/Q_SALE_DESIGN.md §16 U1).
  const saleCount = all.filter(it => it.type === 'sale').length;

  // Q Bill 메뉴 뱃지용 — 청구 관련 액션 대기 건수 (발행 대기 정기 draft·증빙 발행·입금알림·결제 대기)
  const BILL_TYPES = new Set(['invoice', 'invoice_draft', 'tax_invoice', 'payment_notify']);
  const billCount = all.filter(it => BILL_TYPES.has(it.type)).length;
  // Q Bill 탭별 할 일 수 — 좌측 메뉴에만 숫자가 뜨고 정작 "어느 탭에 할 일이 있는지" 는 알 수 없었다.
  //   invoices: 발행 대기 draft + 확인할 청구서 / payments: 입금 알림 / tax-invoices: 증빙 발행
  const billTabCounts = {
    invoices: all.filter(it => it.type === 'invoice' || it.type === 'invoice_draft').length,
    payments: all.filter(it => it.type === 'payment_notify').length,
    'tax-invoices': all.filter(it => it.type === 'tax_invoice').length,
  };

  // Q Mail 메뉴 뱃지 — 답변 필요 메일 건수.
  //   ★ collectMails 가 만든 것만 센다 — task·sale·bill 배지와 **같은 공식**이다.
  //   2026-09-15 정정: 여기 있던 주석은 "total 에 합산하지 않는다" 고 적혀 있었으나 **거짓이었다.**
  //   collectMails 가 type:'email' 항목을 all 에 넣으므로 메일은 이미 total 안에 있다
  //   (운영 실측 2026-09-15 · biz 1 · user 1: total 10 = email 4 + task 3 + sale 3).
  //   게다가 배지는 같은 술어를 **두 번째 쿼리**로 다시 세고 있었고 그쪽엔 COLLECT_LIMIT 가 없어,
  //   답변필요 메일이 120건을 넘는 순간 배지 > total 로 조용히 갈라진다
  //   (memory feedback_same_value_multiple_formulas · 숫자 배지 계약 §2 부분집합 위반).
  //   담당자 필터(남이 맡은 스레드 제외)·접근 가능한 계정 범위는 collectMails 안에 그대로 있다.
  const mailReplyCount = all.filter((it) => it.type === 'email').length;

  // Q Talk 메뉴 뱃지 — **안 읽은 대화방 수** (2026-09-15, Irene: "채팅방 기준으로 1개 채팅방이면 1개").
  //   ★ 옛 배지는 `/api/conversations/me/unread-total-all` 의 **메시지 수**였다. 그 숫자는
  //     확인필요에 없는 것이라 좌측 합이 확인필요보다 커 보였다("12 인데 10").
  //     이제 채팅이 확인필요 안에 있으므로 배지도 **여기서** 온다 — 같은 공식, 부분집합 계약 유지.
  //   ★ 채팅 **리스트**의 방별 숫자는 여전히 안 읽은 메시지 수다(routes/conversations.js). 거기선 그게 맞다.
  //   ★ «답을 기다리는 문의»(verb chat_open_inquiry — 읽었어도 답할 때까지 남는 것)는 **확인필요에만** 센다(docs/QTALK_CARE_DESIGN.md
  //     «배지: 사이드바 Q talk 배지 그대로»). 여기 섞이면 방을 다 읽어도 Q talk 옆에 1 이 남아 «읽음이 반영 안 된다» 로 보였다
  //     (2026-12-09 Irene «채팅에서 확인해서 미확인 없어졌는데도 좌측에 … 1이 남아있어»). 메뉴 합 ≤ total 계약은 그대로 지켜진다.
  const talkCount = all.filter((it) => it.type === 'chat' && it.verb === 'chat_unread').length;

  // 배지가 없던 메뉴 넷 (2026-10-15, Irene: "확인필요랑 좌측 메뉴들 알림 숫자가 안맞아서 보니까 받은 서명에 알림이 안나오는 것 같아")
  //   확인필요에는 들어가는데 어느 메뉴에도 숫자가 없어 «메뉴 합 ≠ 확인필요» 였다. 같은 공식(all.filter) — 다시 세지 않는다.
  //   한 항목 = 한 메뉴: 받은 서명·확인 요청 → 받은 서명 / 내가 보낸 서명의 거절·의견 → Q docs(링크가 문서) /
  //   참석 응답·상담 신청 → Q calendar(링크가 일정) / 휴가 승인 → 근태. 초대·요금 결제는 메뉴가 없다(확인필요에만).
  const SIGN_RECEIVED_VERBS = new Set(['sign', 'doc_confirm']);
  const signReceivedCount = all.filter((it) => it.type === 'signature' && SIGN_RECEIVED_VERBS.has(it.verb)).length;
  const docsCount = all.filter((it) => it.type === 'signature' && !SIGN_RECEIVED_VERBS.has(it.verb)).length;
  const calendarCount = all.filter((it) => it.type === 'event' || it.type === 'booking').length;
  const attendanceCount = all.filter((it) => it.type === 'leave').length;

  return {
    items: displayed,
    counts,
    total: all.length,          // ★ 진짜 개수 — 목록 상한과 무관하다 (= actionCount + candidateCount)
    actionCount: actionAll.length,   // «당장 할 일» 알약 — 화면에서 더하거나 빼지 않는다
    candidateCount,                   // «업무 후보» 알약 = GET /api/task-candidates?scope=mine 의 mine_count (같은 함수)
    shown: displayed.length,
    hidden: hiddenCount,        // 화면이 "외 N건" 을 말할 수 있게
    taskCount, billCount, billTabCounts, mailReplyCount, talkCount, saleCount,
    signReceivedCount, docsCount, calendarCount, attendanceCount, workspaces,
  };
}

/* ─────────────────────────────────────────────
   GET /api/dashboard/todo
   Query: ?business_id=... (생략 시 사용자 첫 biz)
   ──────────────────────────────────────────── */
router.get('/todo', authenticateToken, async (req, res, next) => {
  try {
    const userId = req.user.id;
    const isPlatformAdmin = req.user.platform_role === 'platform_admin';
    // 범위: 명시값 → 창의 워크스페이스(X-Workspace-Id) → (헤더도 없으면) 전 워크스페이스 합산.
    //   ★ 여태 인자가 없으면 무조건 합산이라, 범위를 빠뜨린 호출이 조용히 남의 워크스페이스까지 셌다(규칙 5).
    const wsScope = requestScope(req, req.query.business_id);
    if (wsScope.stale) return staleResponse(res, wsScope);
    const oneBusinessId = wsScope.businessId ? Number(wsScope.businessId) : null;
    const { getUserScope } = require('../middleware/access_scope');

    // business_id 가 명시되면 그 워크스페이스만 (권한 검증 후), 아니면 사용자가 속한 **모든** 워크스페이스 cross-workspace 집계
    if (oneBusinessId && !isPlatformAdmin) {
      const scope = await getUserScope(userId, oneBusinessId, req.user.platform_role);
      // ★ isAdmin 도 — getUserScope 의 isMember 는 role==='member' 만이라, 관리자(admin)가 자기 워크스페이스의
      //   «확인 필요»·메뉴 배지를 403 으로 못 받았다(2026-12-07 결재자 지정 점검 — «관리자 1명» 전제의 구멍).
      if (!scope.isOwner && !scope.isAdmin && !scope.isMember && !scope.isClient) {
        return errorResponse(res, 'forbidden', 403);
      }
    }

    return successResponse(res, await computeTodo(req.user, oneBusinessId));
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
module.exports.computeTodo = computeTodo;
