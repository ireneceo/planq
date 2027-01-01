const express = require('express');
const { Op } = require('sequelize');
const { appUrl } = require('../utils/appUrl');
const { tr } = require('../services/notifyCopy');
const router = express.Router();
// 공개 링크 — 워크스페이스가 지워졌으면 이 라우터의 모든 :token 주소(하위 PDF·다운로드 포함)가 닫힌다(services/shareOpenable).
router.param('token', (req, res, next, token) => {
  const M = require('../models');
  return require('../services/shareOpenable').workspaceAliveParam([[M.CalendarEvent, 'share_token']])(req, res, next, token);
});
const { sequelize } = require('../config/database');
const {
  CalendarEvent, CalendarEventAttendee, CalendarEventAttachment, CalendarEventGcalLink,
  BusinessMember, User, Client, Project, ProjectMember, AuditLog, File, Post,
} = require('../models');
const { successResponse, errorResponse } = require('../middleware/errorHandler');
const { applyMemberDisplayName, applyMemberDisplayNameOne } = require('../services/displayName');

// 워크스페이스 표시명 우선 적용 — N+39-7. event.creator + attendees[].user 양쪽.
async function applyEventDisplayNames(items, businessId) {
  if (!businessId) return items;
  const list = Array.isArray(items) ? items : [items];
  await applyMemberDisplayName(list, businessId, ['creator']);
  // attendees[].user 평면화 후 처리
  const attendeeUsers = [];
  for (const e of list) {
    if (Array.isArray(e?.attendees)) {
      for (const a of e.attendees) if (a?.user) attendeeUsers.push(a);
    }
  }
  if (attendeeUsers.length) await applyMemberDisplayName(attendeeUsers, businessId, ['user']);
  return items;
}

// N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제).
function broadcastEvent(req, event, eventName = 'event:updated') {
  const io = req.app.get('io');
  if (!io) return;
  // ★ 2026-09-27 — **신호만** 보낸다(id·소속). 행 전체(toJSON)를 워크스페이스·프로젝트 방에 뿌려서
  //   «나만 보기» 문서 본문·공유 토큰이 멤버 전원과 **프로젝트 고객** 소켓에 도착했다. 받는 화면은 전부
  //   id 만 보고 자기 권한으로 다시 읽는다(PostsPage·DocsTab·QCalendar·Todo·Dashboard 확인).
  const data = { id: event.id, business_id: event.business_id, project_id: event.project_id || null };
  if (event.business_id) io.to(`business:${event.business_id}`).emit(eventName, data);
}

const { authenticateToken, checkBusinessAccess } = require('../middleware/auth');
const { attachWorkspaceScope, isMemberOrAbove, getUserScope, calendarListWhere, attendedEventIds, filterWorkspaceMemberIds } = require('../middleware/access_scope');
const { createAuditLog } = require('../middleware/audit');
const { RRule, rrulestr } = require('rrule');
const allDay = require('../utils/allDayDate');
const { expandRecurring } = require('../services/calendarExpand');
// 사이클 N+13: Daily.co 완전 교체 → Google Calendar API (Meet 자동 생성)
const gcal = require('../services/google_calendar');
const calendarSync = require('../services/calendarSync');
const calendarPermission = require('../services/calendarPermission');
const personalCalendar = require('../services/personalCalendar');
const reverseSync = require('../services/calendarReverseSync');   // 폴링 주기·마지막 확인 시각 (#242)
const crypto = require('crypto');
const { Business } = require('../models');
const { createEvent } = require('../services/actions/event_actions');

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const calCategories = require('../services/calendarCategories');   // 분류 해석·응답 category_ref 는 이 서비스 한 곳
// google_meet = Google Calendar API 로 자동 발급
// manual      = 사용자가 직접 회의실 URL 입력
const PROVIDER_SET = new Set(['google_meet', 'manual']);
const VISIBILITY_SET = new Set(['personal', 'business']);
const RESPONSE_SET = new Set(['pending', 'accepted', 'declined', 'tentative']);

// ============================================
// 공통: 워크스페이스 멤버 확인
// ============================================
async function requireMember(userId, businessId) {
  if (!userId || !businessId) return null;
  return BusinessMember.findOne({ where: { user_id: userId, business_id: businessId } });
}

// 공통 include
const INCLUDE_DETAIL = [
  { model: User, as: 'creator', attributes: ['id', 'name', 'email', 'name_localized'] },
  { model: Project, attributes: ['id', 'name', 'color'], required: false },
  {
    model: CalendarEventAttendee,
    as: 'attendees',
    include: [
      { model: User, as: 'user', attributes: ['id', 'name', 'email', 'name_localized'] },
      // user_id — 고객 본인이 자기 참석 행을 알아보고 응답하게 한다(고객 참석자는 client_id 로 저장된다)
      { model: Client, as: 'client', attributes: ['id', 'display_name', 'company_name', 'user_id'] },
    ],
  },
  // 미팅자료(#411) — 가리키는 원본을 같이 내려준다. 원본이 지워지면 이 행도 CASCADE 로 사라지므로
  //   «있는데 안 열리는» 첨부가 생기지 않는다.
  {
    model: CalendarEventAttachment,
    as: 'attachments',
    required: false,
    include: [
      { model: File, as: 'file', attributes: ['id', 'file_name', 'mime_type', 'file_size'], required: false },
      { model: Post, as: 'post', attributes: ['id', 'title'], required: false },
    ],
  },
];

// 고객 참석자에게는 **열 수 있는 미팅자료만** 보인다(2026-09-27 점검 — 고객에게 내부 문서 제목·파일명이 보였다).
//   멤버 참석자는 그대로다: 미팅자료는 참석자에게 보여 주려고 붙이는 것이고, 붙일 때 이미 붙이는 사람의 권한을 본다.
//   ★ 2026-11-25 — 멤버에게도 같은 술어(docs/FILE_USAGE_DESIGN.md §11): 붙인 뒤 «나만 보기»로 바뀌었거나 휴지통에 넣은 파일은
//     이름은 보이고 열면 막히는 자리였다. 볼 수 없는 자료는 뺀다.
async function stripClientMaterials(eventsJson, userId, scope) {
  if (!scope) return eventsJson;
  const as = require('../middleware/access_scope');
  const { File: FileM, Post: PostM } = require('../models');
  const memo = new Map();
  const can = async (kind, id) => {
    const k = kind + id;
    if (memo.has(k)) return memo.get(k);
    let ok = false;
    if (kind === 'f') { const f = await FileM.findByPk(id); ok = !!f && !f.deleted_at && await as.canDownloadFile(scope, userId, f); }
    else { const p = await PostM.findByPk(id); ok = !!p && (scope.isClient ? await as.canAccessPost(userId, p, scope) : await as.canAccessPostByLevel(userId, p, scope)); }
    memo.set(k, ok);
    return ok;
  };
  for (const ev of eventsJson) {
    if (!Array.isArray(ev.attachments)) continue;
    const kept = [];
    for (const a of ev.attachments) {
      if (a.file_id ? await can('f', a.file_id) : a.post_id ? await can('p', a.post_id) : false) kept.push(a);
    }
    ev.attachments = kept;
  }
  return eventsJson;
}

// 날짜 파싱 (ISO8601) — 유효하지 않으면 null
function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

// ============================================
// GET /by-business/:businessId — 범위 조회
// query: start, end, project_id?, scope=all|mine (default all)
// ============================================
router.get('/by-business/:businessId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const start = parseDate(req.query.start);
    const end = parseDate(req.query.end);
    if (!start || !end) return errorResponse(res, 'start and end are required (ISO8601)', 400);
    if (end < start) return errorResponse(res, 'end must be after start', 400);
    // 비용폭탄 L3 — 조회 기간 폭 캡(최대 400일). RRULE 반복 이벤트 무제한 확장으로 인한 메모리·CPU 폭발 방지.
    if (end - start > 400 * 24 * 60 * 60 * 1000) return errorResponse(res, 'range_too_wide (max 400 days)', 400);

    // 비반복 이벤트: 일반 overlap. 반복 이벤트: DTSTART <= rangeEnd 만 필터하고 RRULE 로 확장.
    const baseWhere = {
      business_id: businessId,
      [Op.or]: [
        // 비반복: 범위 겹침
        {
          rrule: null,
          start_at: { [Op.lt]: end },
          end_at: { [Op.gt]: start },
        },
        // 반복: 시작이 범위 끝 이전
        {
          rrule: { [Op.ne]: null },
          start_at: { [Op.lt]: end },
        },
      ],
    };
    if (req.query.project_id) baseWhere.project_id = Number(req.query.project_id);

    // N+67 — 권한 query refactor. vlevel 우선 + legacy visibility fallback.
    // 규칙 본체는 access_scope.calendarListWhere 로 추출 (사람 라우트와 Cue 컨텍스트가 같은 규칙을 쓰도록).
    //   client — 본인이 attendee 인 business event 만 / owner·admin — 전체 / member — 본인·L2·L3·L4
    const visWhere = await calendarListWhere(req.user.id, businessId, req.scope);
    if (!visWhere) return successResponse(res, []);   // 볼 수 있는 일정 없음 (attendee 0 인 client)
    const { business_id: _bid, [Op.and]: visAnd, ...visRest } = visWhere;
    Object.assign(baseWhere, visRest);
    if (visAnd) baseWhere[Op.and] = visAnd;

    const rawEvents = await CalendarEvent.findAll({
      where: baseWhere,
      include: INCLUDE_DETAIL,
      order: [['start_at', 'ASC']],
    });

    // RRULE expansion — 반복 이벤트를 개별 instance 로 분해.
    // N+63 P2a — exception_dates 의 회차는 skip (EXDATE), exception child 는 별도 fetch 해서
    //   같은 recurrence_id (회차 date) 의 master instance 자리에 child 가 대체.
    // 1단계: master rawEvents 분류 + exception child 별도 fetch
    const masterIds = rawEvents.filter(e => e.rrule).map(e => e.id);
    const exceptionChildren = masterIds.length > 0
      ? await CalendarEvent.findAll({
          where: {
            recurrence_parent_id: { [Op.in]: masterIds },
            // 범위 overlap
            start_at: { [Op.lt]: end },
            end_at: { [Op.gt]: start },
          },
          include: INCLUDE_DETAIL,
        })
      : [];
    // 펼치기는 services/calendarExpand 한 벌(AI 앱 list_events 도 같은 함수 — 2026-11-05)
    let events = expandRecurring(rawEvents.map((e) => e.toJSON()), exceptionChildren.map((c) => c.toJSON()), start, end);

    // scope=mine — 내가 만들었거나 attendee 인 것만
    if (req.query.scope === 'mine') {
      events = events.filter((e) => {
        if (e.created_by === req.user.id) return true;
        return (e.attendees || []).some((a) => a.user_id === req.user.id);
      });
    }

    events.sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
    await applyEventDisplayNames(events, businessId);
    await stripClientMaterials(events, req.user.id, req.scope);
    await require('../services/eventTaskLink').attachTaskLinks(events, req.user.id, businessId, req.scope);
    await calCategories.attachCategory(events);
    return successResponse(res, events);
  } catch (err) { next(err); }
});

// ============================================
// POST /by-business/:businessId — 생성
// body: { title, description?, location?, start_at, end_at, all_day?, category?,
//         color?, rrule?, meeting_url?, meeting_provider?, visibility?, project_id?,
//         attendees?: [{ user_id? | client_id? }],
//         attachments?: [{ file_id? | post_id? }] }   ← #411 미팅자료(둘 중 정확히 하나)
// ============================================
// 응답 한 건에 업무 연결을 싣는다(보는 사람 기준) — services/eventTaskLink 한 곳
async function withTask(json, req) {
  await require('../services/eventTaskLink').attachTaskLinks([json], req.user.id, Number(req.params.businessId), req.scope);
  await calCategories.attachCategory(json);
  return json;
}

router.post('/by-business/:businessId', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  // 얇은 라우트 — 파싱 + actor 구성 + 행동 계층 호출 + 응답. 생성 규칙은 services/actions/event_actions.js.
  try {
    const businessId = Number(req.params.businessId);
    const b = req.body || {};
    const r = await createEvent(
      { kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req },
      {
        businessId,
        title: b.title, description: b.description, location: b.location,
        startAt: b.start_at, endAt: b.end_at, allDay: b.all_day,
        category: b.category, categoryId: b.category_id, color: b.color, rrule: b.rrule,
        meetingUrl: b.meeting_url, meetingProvider: b.meeting_provider,
        autoCreateMeeting: b.auto_create_meeting,
        meetingDraftId: b.meeting_draft_id || null,   // 저장 전 만든 Meet 링크 초안(services/meetDraft)
        visibility: b.visibility, projectId: b.project_id, taskId: b.task_id,
        attendees: b.attendees || [],
        attachments: b.attachments || [],   // #411 미팅자료(file_id | post_id)
        reminderMinutes: b.reminder_minutes,
        notify: require('../services/eventNotify').readNotifyChoice(b.notify),   // #462 — 없으면 종전대로 보낸다
        vlevel: b.vlevel, gcalSyncWorkspace: b.gcal_sync_workspace, gcalSyncPersonal: b.gcal_sync_personal, targetMemberIds: b.target_member_ids, targetClientIds: b.target_client_ids,
        fromActionId: b.from_action_id || null,   // 업무 «결과물 액션» 에서 왔으면 행동 계층이 건다
      }
    );
    if (!r.ok) return errorResponse(res, r.code, r.http || 400);
    // #242 — Meet 링크만 실패한 경우에도 일정 생성은 성공(201)이다. 실패 사실은 삼키지 않고
    //   meet_warning 코드로 실어 보내 프론트가 "일정은 저장됐지만 링크 실패" 를 알린다.
    const created = await withTask(r.data.full.toJSON(), req);
    if (r.data.meetWarning) created.meet_warning = r.data.meetWarning;
    if (r.data.warnings?.length) created.warnings = r.data.warnings;
    // 구글 반영 결과(고정 코드만 — services/calendarPrefs.gcalReport). 새 일정 창이 «구글엔 안 올라감» 을 알린다.
    if (r.data.gcalSync) created.gcal_sync = r.data.gcalSync;
    // 고객 초대 메일·대화방 — 화면(사람) 길에서만. 확인창에 보인 주소와 같은 주소에만 간다(services/eventClientInvite).
    try {
      const clientChoice = require('../services/eventClientInvite').readClientChoice(b.notify);
      if (clientChoice) {
        created.client_invite = await require('../services/eventClientInvite').sendClientInvites({
          event: r.data.full, kind: 'invite', choice: clientChoice, businessId, userId: req.user.id, req,
        });
      }
    } catch (e) { console.warn('[client invite create]', e.message); }
    return successResponse(res, created, 'created', 201);
  } catch (err) { next(err); }
});

// ============================================
// 새 일정 기본 등록처 — 내 것만 (docs/CALENDAR_DEFAULT_DEST_DESIGN.md · Fable 10)
//   ★ «/:id» 상세·수정보다 **앞에** 둔다(아니면 'prefs' 가 일정 id 로 잡힌다).
//   바꾸는 문은 이 PUT 하나 — AI 도구·Cue 허용목록에 넣지 않는다. 본인 행만 · 고객·AI 멤버 403.
// ============================================
function calendarPrefsDenied(req) {
  return req.businessRole === 'client' || req.businessRole === 'ai' || req.user?.is_ai;
}
router.get('/by-business/:businessId/prefs', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (calendarPrefsDenied(req)) return errorResponse(res, 'forbidden', 403);
    const eff = await require('../services/calendarPrefs').effective(req.user.id, Number(req.params.businessId), 'screen');
    return successResponse(res, eff);
  } catch (err) { next(err); }
});
router.put('/by-business/:businessId/prefs', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    if (calendarPrefsDenied(req)) return errorResponse(res, 'forbidden', 403);
    const businessId = Number(req.params.businessId);
    const prefsSvc = require('../services/calendarPrefs');
    const b = req.body || {};
    let next_;
    try { next_ = prefsSvc.normalize({ visibility: b.visibility, gcal_workspace: b.gcal_workspace, gcal_personal: b.gcal_personal }); }
    catch { return errorResponse(res, 'invalid_calendar_prefs', 400); }
    let old = null;
    await sequelize.transaction(async (transaction) => {
      const bm = await BusinessMember.findOne({
        where: { user_id: req.user.id, business_id: businessId, removed_at: null },
        transaction, lock: transaction.LOCK.UPDATE,
      });
      if (!bm) { old = undefined; return; }
      old = prefsSvc.parseStored(bm.calendar_prefs);
      await bm.update({ calendar_prefs: next_ }, { transaction });
    });
    if (old === undefined) return errorResponse(res, 'forbidden', 403);
    await createAuditLog({
      user_id: req.user.id, business_id: businessId, action: 'calendar.prefs_update',
      target_type: 'business_member', target_id: req.user.id,
      old_value: old, new_value: next_, ip_address: req.ip || null,
    });
    return successResponse(res, { visibility: next_.visibility, gcal_workspace: next_.gcal_workspace, gcal_personal: next_.gcal_personal, is_default: false });
  } catch (err) { next(err); }
});

// ============================================
// GET /by-business/:businessId/:id — 상세
// ============================================
router.get('/by-business/:businessId/:id', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);

    const event = await CalendarEvent.findOne({
      where: { id: req.params.id, business_id: businessId },
      include: INCLUDE_DETAIL,
    });
    if (!event) return errorResponse(res, 'event_not_found', 404);

    // vlevel 기반 접근검사 — 목록 라우트(N+67)와 동일 규칙 적용.
    //   (이전엔 visibility==='personal' 만 검사 → L2(프로젝트/지정멤버 한정) 이벤트를 id 만 알면
    //    아무 멤버나 단일 GET 으로 조회 가능하던 라이브 누출. Fable #104 인접 발견.)
    //   member: L1(본인) / L2(참여 프로젝트 OR target_member_ids) / L3·L4(멤버) / legacy(visibility)
    const isEventAdmin = req.businessRole === 'owner' || req.businessRole === 'admin' || req.user?.platform_role === 'platform_admin';
    // ★ owner/admin 도 남의 «나만 보기»(L1·옛 personal) 일정은 못 연다 — 목록(calendarListWhere)과 같은 규칙
    //   (2026-10-09 보안 점검 2차 D2). 본인 것·초대받은 것은 연다. platform_admin 은 종전대로.
    if (isEventAdmin && req.user?.platform_role !== 'platform_admin'
        && (event.vlevel === 'L1' || (!event.vlevel && event.visibility === 'personal'))
        && event.created_by !== parseInt(req.user.id, 10)
        && !(await attendedEventIds(req.user.id, businessId)).includes(Number(event.id))) {
      return errorResponse(res, 'forbidden', 403);
    }
    // ★ «지정 멤버»(L2 + 명단) — 대표·관리자도 명단 밖이면 못 연다(2026-12-15 ADMIN_VISIBILITY · 목록 calendarListWhere 와 같은 선).
    //   만든 사람·초대받은 사람·대표 ∧ 볼 사람 0명은 연다.
    if (isEventAdmin && req.user?.platform_role !== 'platform_admin' && event.vlevel === 'L2') {
      const { normIdList, adminListFallback } = require('../middleware/access_scope');
      const list = normIdList(event.target_member_ids);
      const uid = parseInt(req.user.id, 10);
      if (list.length > 0 && !list.includes(uid) && event.created_by !== uid
        && !(await attendedEventIds(req.user.id, businessId)).includes(Number(event.id))
        && !(await adminListFallback(req.scope || await getUserScope(req.user.id, businessId, req.user.platform_role), businessId, event.created_by, list))) {
        return errorResponse(res, 'forbidden', 403);
      }
    }
    if (!isEventAdmin && !req.scope?.isClient) {
      const uid = parseInt(req.user.id, 10);
      let allowed = false;
      const { canSeeProject } = require('../middleware/access_scope');
      if (event.created_by === uid) allowed = true;                       // 본인 생성은 무조건
      // 숨은 프로젝트의 일정 — 만든 사람·초대받은 사람만(2026-10-16 프로젝트 가시성, calendarListWhere 와 같은 선)
      else if (!canSeeProject(req.scope, event.project_id)) allowed = false;
      else if (event.vlevel === 'L3' || event.vlevel === 'L4') allowed = true;
      else if (event.vlevel === 'L2') {
        const inProject = event.project_id
          ? !!(await ProjectMember.findOne({ where: { user_id: uid, project_id: event.project_id }, attributes: ['id'] }))
          : false;
        const targets = require('../middleware/access_scope').normIdList(event.target_member_ids);
        // 명단이 있으면 명단이 이긴다(목록 calendarListWhere 와 같은 선 — 2026-12-15 ADMIN_VISIBILITY)
        if (targets.length ? targets.includes(uid) : inProject) allowed = true;
      } else if (!event.vlevel) {                                          // legacy (vlevel 미마이그레이션)
        if (event.visibility === 'business') allowed = true;
        else if (event.visibility === 'personal' && event.created_by === uid) allowed = true;
      }
      // vlevel==='L1' 은 위 created_by 검사에서만 통과 (본인 아니면 차단)
      // ★ 초대받은 참석자는 공개 범위와 무관하게 연다 — 목록과 **같은 함수**(attendedEventIds).
      //   여태 여기에 참석자가 없어, 알림을 눌러 들어온 참석자가 403 → "처리 중 오류" 만 봤다.
      if (!allowed) allowed = (await attendedEventIds(req.user.id, businessId)).includes(Number(event.id));
      if (!allowed) return errorResponse(res, 'forbidden', 403);
    }

    // Client: attendee 인 event 만 (고객 참석자는 client_id 로 저장된다 — 같은 함수로 판정)
    if (req.scope?.isClient) {
      const ids = await attendedEventIds(req.user.id, businessId);
      if (!ids.includes(Number(event.id))) return errorResponse(res, 'forbidden', 403);
    }

    const [evJson] = await stripClientMaterials([event.toJSON()], req.user.id, req.scope);
    await require('../services/eventTaskLink').attachTaskLinks([evJson], req.user.id, businessId, req.scope);
    // 팀 일정이 **어느 구글 캘린더에** 올라가 있나 — 상세 한 줄용(docs/TEAM_CALENDAR_PICK_DESIGN.md §3-3).
    //   링크의 캘린더 기준이다(대표가 «올릴 캘린더» 를 바꿔도 옛 일정은 옛 캘린더에 있다). 고객에게는 싣지 않는다.
    if (!req.scope?.isClient) {
      try {
        const wsLink = await CalendarEventGcalLink.findOne({ where: { event_id: event.id, target: 'workspace' }, attributes: ['gcal_calendar_id'] });
        if (wsLink) {
          const tk = await gcal.getTokenForBusiness(businessId);
          const linkCal = wsLink.gcal_calendar_id || 'primary';
          const current = tk ? gcal.calendarIdOf(tk) : null;
          evJson.gcal_team_calendar = {
            is_default: linkCal === 'primary',
            // 지금 고른 캘린더와 같으면 그 이름, 기본이면 null, 그 밖(전에 고른 곳)은 is_previous
            summary: linkCal !== 'primary' && linkCal === current ? (tk.gcal_calendar_summary || null) : null,
            is_previous: linkCal !== 'primary' && linkCal !== current,
          };
        }
      } catch { /* 표시용 보조 정보 — 실패해도 상세는 연다 */ }
    }
    await calCategories.attachCategory(evJson);
    return successResponse(res, evJson);
  } catch (err) { next(err); }
});

// N+63 P2a — 정기일정 scope 변경 (single|future). RFC 5545 exception pattern.
// 호출 시점: PUT 라우트 안에서 master event + scope ∈ {single, future} 일 때.
// single: master.exception_dates += [recurrence_id] + 새 child event 생성
// future: master.rrule += UNTIL=recurrence_id-1 + 새 master event 생성 (새 rrule + 새 start_at)
// 반복 일정의 «이 회차만 / 이후 모두» 수정 알림 (#462) — 받는 사람은 원래 일정(master)의 참석자.
//   «바뀌기 전» 은 그 회차의 원래 시각(회차 날짜 + master 시각·길이)과 master 장소다.
async function notifyRecurrenceChange(req, master, full, targetDateStr, businessId) {
  try {
    const eventNotify = require('../services/eventNotify');
    const choice = eventNotify.readNotifyChoice(req.body?.notify);
    if (!choice?.send) return;
    const ms = new Date(master.start_at);
    const dur = new Date(master.end_at).getTime() - ms.getTime();
    const origStart = new Date(`${targetDateStr}T00:00:00Z`);
    origStart.setUTCHours(ms.getUTCHours(), ms.getUTCMinutes(), 0, 0);
    const before = { start_at: origStart, end_at: new Date(origStart.getTime() + dur), all_day: master.all_day, location: master.location };
    if (!eventNotify.scheduleChanged(before, full)) return;
    const priorIds = await eventNotify.recipientIdSet(master, req.user.id);
    await eventNotify.sendChange({ event: full, before, businessId, actorUserId: req.user.id, message: choice.message, priorIds, ioApp: req.app });
  } catch (e) { console.warn('[notify recurrence change]', e.message); }
}

async function handleRecurrenceScopeUpdate({ req, res, event, scope, businessId }) {
  const t = await sequelize.transaction();
  try {
    const body = req.body || {};
    const targetDateStr = String(body.recurrence_id || body.from_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)) {
      await t.rollback();
      return errorResponse(res, 'recurrence_id (YYYY-MM-DD) required for scope=single|future', 400);
    }
    const targetDate = new Date(`${targetDateStr}T00:00:00Z`);

    // 변경된 instance 의 새 start/end — body 우선, 없으면 master 의 시간 사용
    //   (target date 의 시각만 변경, 시간 부분은 master 의 시간 그대로 또는 body 명시값)
    const masterStart = new Date(event.start_at);
    const masterDur = new Date(event.end_at).getTime() - masterStart.getTime();
    let newStart;
    if (body.start_at) {
      newStart = parseDate(body.start_at);
      if (!newStart) { await t.rollback(); return errorResponse(res, 'invalid start_at', 400); }
    } else {
      // master 의 시각 (시:분) + target 의 날짜
      newStart = new Date(targetDate);
      newStart.setUTCHours(masterStart.getUTCHours(), masterStart.getUTCMinutes(), 0, 0);
    }
    let newEnd;
    if (body.end_at) {
      newEnd = parseDate(body.end_at);
      if (!newEnd) { await t.rollback(); return errorResponse(res, 'invalid end_at', 400); }
    } else {
      newEnd = new Date(newStart.getTime() + masterDur);
    }
    // 종일 회차·새 원본도 날짜로 정규화 — 화면이 보낸 값이 기기 자정이어도 같은 날짜(utils/allDayDate)
    if (body.all_day !== undefined ? !!body.all_day : !!event.all_day) {
      const norm = allDay.normalizeAllDay(body.start_at || newStart, body.end_at || newEnd);
      if (norm) { newStart = norm.start_at; newEnd = norm.end_at; }
    }

    if (scope === 'single') {
      // 1. master.exception_dates 에 targetDateStr 추가 (set)
      const existing = Array.isArray(event.exception_dates) ? event.exception_dates : [];
      const exSet = new Set(existing.map(d => String(d).slice(0, 10)));
      exSet.add(targetDateStr);
      await event.update({ exception_dates: Array.from(exSet).sort() }, { transaction: t });

      // 2. 새 child event (rrule 없는 exception)
      const child = await CalendarEvent.create({
        business_id: event.business_id,
        project_id: body.project_id !== undefined ? body.project_id : event.project_id,
        task_id: req._taskLink && !req._taskLink.skip ? req._taskLink.taskId : (event.task_id || null),
        title: (body.title?.trim()) || event.title,
        description: body.description !== undefined ? (body.description?.trim() || null) : event.description,
        location: body.location !== undefined ? (body.location?.trim() || null) : event.location,
        start_at: newStart,
        end_at: newEnd,
        all_day: body.all_day !== undefined ? !!body.all_day : event.all_day,
        ...((await calCategories.resolveInput(event.business_id, body, { current: event }).catch(() => null)) || { category: event.category, category_id: event.category_id }),
        color: body.color && HEX_RE.test(body.color) ? body.color : event.color,
        rrule: null,  // child = single exception. rrule 없음
        meeting_url: event.meeting_url,
        meeting_provider: event.meeting_provider,
        visibility: event.visibility,
        // #104 후속 — vlevel·대상 제한을 복사해야 함. 누락 시 hook 이 visibility('business')→vlevel='L3' 로
        //   재추론하여 L2(팀 비공개)·L4(외부 제한) 회차가 워크스페이스 전체(L3)로 확대됨.
        vlevel: event.vlevel,
        target_member_ids: event.target_member_ids,
        target_client_ids: event.target_client_ids,
        created_by: req.user.id,
        recurrence_parent_id: event.id,
        recurrence_id: targetDateStr,
        reminder_minutes: event.reminder_minutes,
      }, { transaction: t });

      // 3. attendees 복사 (master 의 attendees)
      const masterAttendees = await CalendarEventAttendee.findAll({ where: { event_id: event.id } });
      if (masterAttendees.length > 0) {
        await CalendarEventAttendee.bulkCreate(
          masterAttendees.map(a => ({ event_id: child.id, user_id: a.user_id, client_id: a.client_id, response: 'pending' })),
          { transaction: t }
        );
      }

      await t.commit();
      await createAuditLog({
        user_id: req.user.id, business_id: businessId,
        action: 'event.recurrence_exception',
        target_type: 'calendar_event', target_id: event.id,
        new_value: { recurrence_id: targetDateStr, child_id: child.id },
        ip_address: req.ip,
      });
      const full = await CalendarEvent.findByPk(child.id, { include: INCLUDE_DETAIL });
      broadcastEvent(req, full, 'event:updated');
      await notifyRecurrenceChange(req, event, full, targetDateStr, businessId);
      return successResponse(res, await withTask(full.toJSON(), req));
    }

    // scope === 'future'
    // 1. master.rrule 에 UNTIL=targetDate-1 추가 (target 직전 날까지만 유효)
    const dayBefore = new Date(targetDate.getTime() - 24 * 60 * 60 * 1000);
    const untilStr = formatRRuleUntil(dayBefore);
    const ruleSrc = event.rrule.startsWith('RRULE:') ? event.rrule : `RRULE:${event.rrule}`;
    const oldRule = rrulestr(ruleSrc, { dtstart: new Date(event.start_at) });
    const oldOpts = oldRule instanceof RRule ? oldRule.options : oldRule.rrules()[0].options;
    const newOldRule = new RRule({ ...oldOpts, until: dayBefore, count: null });
    await event.update({ rrule: newOldRule.toString().replace(/^DTSTART[^\n]*\n/, '') }, { transaction: t });

    // 2. 새 master event 생성 (새 start = targetDate + 시각, 같은 rrule pattern but 새 DTSTART)
    //    body 의 rrule 명시되면 그것 사용, 없으면 옛 rrule 의 FREQ 등 유지 (UNTIL 제거)
    const newMasterRule = body.rrule || event.rrule.replace(/;?UNTIL=[^;]+/i, '').replace(/;?COUNT=[^;]+/i, '');
    const newMaster = await CalendarEvent.create({
      business_id: event.business_id,
      project_id: body.project_id !== undefined ? body.project_id : event.project_id,
        task_id: req._taskLink && !req._taskLink.skip ? req._taskLink.taskId : (event.task_id || null),
      title: (body.title?.trim()) || event.title,
      description: body.description !== undefined ? (body.description?.trim() || null) : event.description,
      location: body.location !== undefined ? (body.location?.trim() || null) : event.location,
      start_at: newStart,
      end_at: newEnd,
      all_day: body.all_day !== undefined ? !!body.all_day : event.all_day,
      ...((await calCategories.resolveInput(event.business_id, body, { current: event }).catch(() => null)) || { category: event.category, category_id: event.category_id }),
      color: body.color && HEX_RE.test(body.color) ? body.color : event.color,
      rrule: newMasterRule,
      meeting_url: event.meeting_url,
      meeting_provider: event.meeting_provider,
      visibility: event.visibility,
      // #104 후속 — vlevel·대상 제한 복사 (누락 시 L2/L4 → L3 확대). child exception 과 동일.
      vlevel: event.vlevel,
      target_member_ids: event.target_member_ids,
      target_client_ids: event.target_client_ids,
      created_by: req.user.id,
      reminder_minutes: event.reminder_minutes,
    }, { transaction: t });

    const masterAttendees2 = await CalendarEventAttendee.findAll({ where: { event_id: event.id } });
    if (masterAttendees2.length > 0) {
      await CalendarEventAttendee.bulkCreate(
        masterAttendees2.map(a => ({ event_id: newMaster.id, user_id: a.user_id, client_id: a.client_id, response: 'pending' })),
        { transaction: t }
      );
    }

    await t.commit();
    await createAuditLog({
      user_id: req.user.id, business_id: businessId,
      action: 'event.recurrence_split',
      target_type: 'calendar_event', target_id: event.id,
      new_value: { from_date: targetDateStr, new_master_id: newMaster.id, old_rrule_until: untilStr },
      ip_address: req.ip,
    });
    const full = await CalendarEvent.findByPk(newMaster.id, { include: INCLUDE_DETAIL });
    broadcastEvent(req, full, 'event:updated');
    await notifyRecurrenceChange(req, event, full, targetDateStr, businessId);
    return successResponse(res, await withTask(full.toJSON(), req));
  } catch (err) {
    if (!t.finished) await t.rollback();
    console.error('[recurrence scope]', err);
    return errorResponse(res, 'recurrence_scope_failed: ' + err.message, 500);
  }
}

function formatRRuleUntil(d) {
  // RRULE 표준 UNTIL = YYYYMMDDTHHmmssZ (UTC)
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${day}T${hh}${mm}${ss}Z`;
}

// ============================================
// PUT /by-business/:businessId/:id — 수정
// attendees 배열이 오면 전체 교체
// ============================================
router.put('/by-business/:businessId/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
  const t = await sequelize.transaction();
  try {
    const businessId = Number(req.params.businessId);
    const bm = await requireMember(req.user.id, businessId);
    if (!bm || bm.role === 'ai') { await t.rollback(); return errorResponse(res, 'forbidden', 403); }

    const event = await CalendarEvent.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!event) { await t.rollback(); return errorResponse(res, 'event_not_found', 404); }

    // 편집 권한: 작성자 또는 owner/admin (N+67 — admin 도 편집 허용. PERMISSION_MATRIX 정합)
    //   ★ 판정은 services/calendarPermission 단일 원천. 역방향 동기화(구글→PlanQ)가 같은 함수를
    //     쓴다 — 규칙을 두 벌로 두면 한쪽만 고쳐져 어긋난다.
    if (!calendarPermission.canEditEvent(event, bm, req.user.id)) {
      await t.rollback();
      return errorResponse(res, calendarPermission.editDenyReason(event, bm, req.user.id), 403);
    }

    // 업무 연결 — 같은 워크스페이스 + 내가 열 수 있는 업무만(services/eventTaskLink). 회차 분기에서도 같은 값을 쓴다.
    const taskLink = await require('../services/eventTaskLink').resolveTaskLink(req.user.id, businessId, (req.body || {}).task_id);
    if (!taskLink.ok) { await t.rollback(); return errorResponse(res, taskLink.code, 400); }
    req._taskLink = taskLink;

    // N+63 P2a — 정기일정 scope 분기 (single|future|all). default=all (기존 동작).
    //   single: master 의 exception_dates 에 recurrence_id 추가 + 새 child event 생성 (변경된 attr)
    //   future: master rrule 에 UNTIL=recurrence_id-1 추가 + 새 master event 생성 (새 rrule, 새 start_at)
    //   all   : 기존 PUT 그대로 — master 만 변경 (모든 회차 영향)
    // master event (rrule != null) 가 아니거나 scope=all 이면 기존 흐름 그대로.
    const scope = String(req.query.scope || 'all').toLowerCase();
    const isMaster = !!event.rrule && !event.recurrence_parent_id;
    if (isMaster && (scope === 'single' || scope === 'future')) {
      await t.rollback();
      return await handleRecurrenceScopeUpdate({ req, res, event, scope, businessId });
    }

    const {
      title, description, location,
      start_at, end_at, all_day,
      category, color, rrule,
      meeting_url, meeting_provider,
      visibility, project_id,
      attendees,
      reminder_minutes,  // N+63 — 변경 시 reminder_sent_at 도 리셋 (다시 보낼 수 있게)
    } = req.body || {};

    // ★ 상담 예약(창구 P2)은 시간·참석자·공개범위를 **여기서 바꾸지 않는다.** 바꾸면 고객이 받은
    //   확정 메일·.ics 와 조용히 달라진다 — 시간은 «다른 시간 제안», 끝내기는 «취소» 로
    //   (services/booking.js 한 문이 메일·감사·단계를 같이 한다). 제목·메모 같은 우리 쪽 정리는 된다.
    if (event.booking_status && (start_at !== undefined || end_at !== undefined || all_day !== undefined
      || rrule !== undefined || attendees !== undefined || visibility !== undefined || req.body?.vlevel !== undefined)) {
      await t.rollback();
      return errorResponse(res, 'booking_use_actions', 409);
    }

    // #462 — 알림 선택: 바뀌기 전 시간·장소와 «알림 받을 사람» 을 먼저 기억한다(서버가 실제 변경을 판정한다).
    const eventNotify = require('../services/eventNotify');
    const notifyChoice = eventNotify.readNotifyChoice(req.body?.notify);
    const beforeSnap = { start_at: event.start_at, end_at: event.end_at, all_day: event.all_day, location: event.location, meeting_url: event.meeting_url };
    const priorRecipientIds = await eventNotify.recipientIdSet(event, req.user.id);
    // 고객 초대 메일·대화방(services/eventClientInvite) — 새로 들어온 고객만 초대, 실제 변경이면 받았던 고객에게 변경 안내.
    const clientChoice = require('../services/eventClientInvite').readClientChoice(req.body?.notify);
    const priorClientIds = new Set((await CalendarEventAttendee.findAll({ where: { event_id: event.id, client_id: { [Op.ne]: null } }, attributes: ['client_id'] })).map((a) => Number(a.client_id)));

    const updates = {};
    if (title !== undefined) {
      if (!title.trim()) { await t.rollback(); return errorResponse(res, 'title cannot be empty', 400); }
      updates.title = title.trim();
    }
    if (description !== undefined) updates.description = description?.trim() || null;
    if (location !== undefined) updates.location = location?.trim() || null;

    const sd = start_at !== undefined ? parseDate(start_at) : event.start_at;
    const ed = end_at !== undefined ? parseDate(end_at) : event.end_at;
    if (start_at !== undefined && !sd) { await t.rollback(); return errorResponse(res, 'invalid start_at', 400); }
    if (end_at !== undefined && !ed) { await t.rollback(); return errorResponse(res, 'invalid end_at', 400); }
    if (ed < sd) { await t.rollback(); return errorResponse(res, 'end_at must be after start_at', 400); }
    if (start_at !== undefined) updates.start_at = sd;
    if (end_at !== undefined) updates.end_at = ed;

    if (all_day !== undefined) updates.all_day = !!all_day;
    // 종일은 날짜다 — 어떤 값이 와도 UTC 자정 부호화로 (utils/allDayDate, 설계 docs/ALLDAY_EVENT_DATE_DESIGN.md).
    //   옛 화면 번들(기기 자정)·AI(오프셋 붙은 값)가 보내도 서버가 한 번 정한다.
    const effAllDay = updates.all_day !== undefined ? updates.all_day : !!event.all_day;
    if (effAllDay && (start_at !== undefined || end_at !== undefined || all_day !== undefined)) {
      const norm = allDay.normalizeAllDay(start_at !== undefined ? start_at : event.start_at,
        end_at !== undefined ? end_at : event.end_at);
      if (!norm) { await t.rollback(); return errorResponse(res, 'invalid start_at', 400); }
      updates.start_at = norm.start_at;
      updates.end_at = norm.end_at;
    }
    if (category !== undefined || req.body.category_id !== undefined) {
      try { Object.assign(updates, (await calCategories.resolveInput(businessId, req.body, { current: event })) || {}); } catch (e) {
        await t.rollback(); if (!(e instanceof calCategories.CalendarCategoryError)) throw e;
        return errorResponse(res, e.code === 'category_inactive' ? e.code : 'invalid category', 400);
      }
    }
    if (color !== undefined) updates.color = (color && HEX_RE.test(color)) ? color : null;
    if (rrule !== undefined) updates.rrule = rrule?.trim() || null;
    if (meeting_url !== undefined) updates.meeting_url = meeting_url?.trim() || null;
    if (meeting_provider !== undefined) {
      updates.meeting_provider = PROVIDER_SET.has(meeting_provider) ? meeting_provider : null;
    }
    if (visibility !== undefined) {
      if (!VISIBILITY_SET.has(visibility)) { await t.rollback(); return errorResponse(res, 'invalid visibility', 400); }
      updates.visibility = visibility;
    }
    // 일정 단위 "구글 캘린더에 올리기" — 팀/개인 각각. 끄면 reconcile 이 그 목적지에서 회수한다.
    if (req.body.gcal_sync_workspace !== undefined) updates.gcal_sync_workspace = !!req.body.gcal_sync_workspace;
    if (req.body.gcal_sync_personal !== undefined) updates.gcal_sync_personal = !!req.body.gcal_sync_personal;
    // N+65 — vlevel 통합 visibility (등록 모달과 정합). hook 가 visibility 도 자동 동기.
    if (req.body.vlevel !== undefined) {
      if (req.body.vlevel === null) updates.vlevel = null;
      else if (['L1','L2','L3','L4'].includes(req.body.vlevel)) updates.vlevel = req.body.vlevel;
    }
    if (req.body.target_member_ids !== undefined) {
      // ★ 생성 라우트와 **같은 함수**로 소속을 확인한다 — 여기만 빠지면 수정으로 넣어 새게 된다
      //   (Fable 게이트 2026-09-05 F1: 다른 워크스페이스 사용자에게 일정 알림이 실제로 나갔다).
      updates.target_member_ids = Array.isArray(req.body.target_member_ids)
        ? await filterWorkspaceMemberIds(event.business_id, req.body.target_member_ids, { transaction: t }) : null;
    }
    if (req.body.target_client_ids !== undefined) {
      updates.target_client_ids = Array.isArray(req.body.target_client_ids)
        ? req.body.target_client_ids.map(Number).filter(Boolean) : null;
    }
    // #104 — 개인(L1)·팀 비공개(L2)로 전환되면 기존 공개 링크 즉시 회수 (누출 차단, posts security_level 패턴).
    //   effective vlevel 은 모델 hook 규칙과 동일하게 계산 (vlevel 우선; 없으면 visibility 로 추론).
    //   → visibility='personal' 만 왔지만 event.vlevel 이 이미 L3 이면 hook 이 되돌리므로 회수하지 않음(오회수 방지).
    {
      const effVlevel = updates.vlevel !== undefined ? updates.vlevel
        : (event.vlevel != null ? event.vlevel
          : (updates.visibility !== undefined
            ? (updates.visibility === 'personal' ? 'L1' : 'L3')
            : (event.visibility === 'personal' ? 'L1' : 'L3')));
      const becomingRestricted = effVlevel === 'L1' || effVlevel === 'L2';
      if (becomingRestricted && event.share_token) {
        updates.share_token = null;
        updates.shared_at = null;
        updates.share_password_hash = null;
        updates.share_expires_at = null;
      }
    }
    if (project_id !== undefined) {
      if (project_id === null) {
        updates.project_id = null;
      } else {
        const prj = await Project.findOne({ where: { id: project_id, business_id: businessId } });
        if (!prj) { await t.rollback(); return errorResponse(res, 'invalid_project', 400); }
        // 볼 수 없는 프로젝트로 옮기지 않는다(2026-10-16 프로젝트 가시성)
        if (!(await require('../middleware/access_scope').userCanSeeProject(req.user.id, businessId, prj.id, req.user.platform_role))) {
          await t.rollback(); return errorResponse(res, 'not_project_member', 403);
        }
        updates.project_id = prj.id;
      }
    }
    if (!req._taskLink.skip) updates.task_id = req._taskLink.taskId;   // 업무 연결(위에서 검증)
    // N+63 — 알림 minutes 변경. 값 바뀌면 reminder_sent_at 리셋 (재발송 가능).
    // start_at 변경되면 cron 이 새 start_at 기준으로 재계산 + sent_at 리셋 필요.
    if (reminder_minutes !== undefined) {
      const v = Number.isFinite(Number(reminder_minutes)) && Number(reminder_minutes) > 0
        ? Math.min(10080, Number(reminder_minutes))
        : null;
      updates.reminder_minutes = v;
      updates.reminder_sent_at = null;
    } else if (start_at !== undefined) {
      // 시간 변경 시 sent_at 리셋 — 새 시간 기준으로 다시 발송 가능
      updates.reminder_sent_at = null;
    }

    const oldValue = {
      title: event.title, start_at: event.start_at, end_at: event.end_at,
      visibility: event.visibility, project_id: event.project_id,
    };

    await event.update(updates, { transaction: t });

    // (N+63 의 gcal 단방향 sync 판단 변수는 제거됐다 — 계산만 하고 아무도 안 쓰는 죽은 코드였고,
    //  실제 PlanQ → Google 반영은 아래 커밋 후의 calendarSync.reconcile 이 목적지·권한까지 보고 처리한다.)

    // attendees 교체
    let priorAttendeeIds = new Set(); // 수정 전 멤버 참석자 — 신규 추가분만 초대 알림 보내려 캡처
    if (Array.isArray(attendees)) {
      priorAttendeeIds = new Set(
        (await CalendarEventAttendee.findAll({ where: { event_id: event.id }, attributes: ['user_id'], transaction: t }))
          .map((x) => x.user_id).filter(Boolean)
      );
      // 고객 초대 메일 원장은 남는 고객 행으로 옮긴다(2026-12-14 Fable 검증 FAIL 1) — 지우고 새로 만들면 이미 .ics 를 받은 고객이
      //   «받은 적 없음» 이 되어 변경·취소 메일이 안 간다. 기본 범위는 원장 칸을 빼므로 unscoped 로 읽는다.
      const priorLedger = new Map(
        (await CalendarEventAttendee.unscoped().findAll({ where: { event_id: event.id, client_id: { [Op.ne]: null } },
          attributes: ['client_id', 'response', 'invite_mail_to', 'invite_mail_at', 'invite_mail_fp', 'invite_mail_seq'], transaction: t }))
          .map((x) => [Number(x.client_id), x])
      );
      await CalendarEventAttendee.destroy({ where: { event_id: event.id }, transaction: t });

      const validUserIds = new Set(
        (await BusinessMember.findAll({
          where: { business_id: businessId, user_id: attendees.map((a) => a.user_id).filter(Boolean) },
        })).map((x) => x.user_id)
      );
      const validClientIds = new Set(
        (await Client.findAll({
          where: { business_id: businessId, id: attendees.map((a) => a.client_id).filter(Boolean) },
        })).map((x) => x.id)
      );

      const rows = [];
      const seen = new Set();
      for (const a of attendees) {
        const key = `${a.user_id || ''}:${a.client_id || ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (a.user_id && validUserIds.has(a.user_id)) {
          // ★ 2026-09-14 (Irene: *"나 자신을 넣어도 응답대기가 나와?"*)
          //   **만든 사람 자신은 자동 수락**이다 — 자기가 만든 일정에 자기 응답을 기다릴 이유가 없다.
          //   (남을 넣으면 종전대로 'pending' 이고, 그 사람이 일정 상세에서 수락/미정/거절을 고른다.)
          const isSelf = a.user_id === req.user.id;
          const resp = a.response && RESPONSE_SET.has(a.response) ? a.response : (isSelf ? 'accepted' : 'pending');
          rows.push({ event_id: event.id, user_id: a.user_id, response: resp });
        } else if (a.client_id && validClientIds.has(a.client_id)) {
          const led = priorLedger.get(Number(a.client_id));
          rows.push({ event_id: event.id, client_id: a.client_id, response: 'pending',
            ...(led && led.invite_mail_to ? { invite_mail_to: led.invite_mail_to, invite_mail_at: led.invite_mail_at, invite_mail_fp: led.invite_mail_fp, invite_mail_seq: led.invite_mail_seq } : {}) });
        }
      }
      if (rows.length) await CalendarEventAttendee.bulkCreate(rows, { transaction: t });
    }

    await t.commit();

    await createAuditLog({
      user_id: req.user.id,
      business_id: businessId,
      action: 'event.updated',
      target_type: 'calendar_event',
      target_id: event.id,
      old_value: oldValue,
      new_value: updates,
      ip_address: req.ip,
    });

    // Google Calendar sync (best-effort, transaction 밖 — Google 이 느려도 DB 락을 잡지 않는다).
    //   목적지·토글·권한·회수는 전부 services/calendarSync.reconcile 이 판단한다.
    //   비공개로 전환된 일정이 팀 캘린더에서 **삭제**되는 것(#126 유출 차단)도 reconcile 의 회수 경로가
    //   담당한다 — 목적지 목록에서 빠지면 구글에서 지우고 링크를 끊는다.
    //   목적지별 체크(gcal_sync_workspace/personal)를 끈 경우도 같은 경로로 구글에서 사라진다.
    try {
      // 사람이 저장했다 — 개인 구글 묘비를 지워 «다음 저장 때 다시 만들어진다» 를 지킨다(설계 2단계 1번).
      await calendarSync.clearPersonalTombstone(event);
      const r = await calendarSync.reconcile(event, { businessId, userId: req.user.id });
      if (r.errors.length) console.warn('[calendarSync PUT]', JSON.stringify(r.errors).slice(0, 300));
    } catch (e) {
      console.warn('[calendarSync PUT] reconcile 실패:', e.message);
    }

    const full = await CalendarEvent.findByPk(event.id, { include: INCLUDE_DETAIL });

    // 일정 수정 알림 (#462 — services/eventNotify 한 곳)
    //   ①새로 들어온 참석자 → 초대 알림(지금처럼 항상) ②시간·종일·장소가 **실제로** 바뀌었고 사람이 «보내기» 를 골랐을 때만
    //   기존 참석자에게 변경 알림. 고르지 않은 옛 화면(notify 없음)은 종전대로 변경 알림 없음.
    try {
      const nowIds = await eventNotify.recipientIdSet(full, req.user.id);
      if (Array.isArray(attendees)) {
        const added = new Set([...nowIds].filter((id) => !priorRecipientIds.has(id)));
        if (added.size) {
          await eventNotify.sendInvite({ event: full, businessId, actorUserId: req.user.id, message: notifyChoice?.message || null, onlyUserIds: added, ioApp: req.app });
        }
      }
      if (notifyChoice?.send && eventNotify.scheduleChanged(beforeSnap, full)) {
        const keep = new Set([...nowIds].filter((id) => priorRecipientIds.has(id)));
        const n = await eventNotify.sendChange({ event: full, before: beforeSnap, businessId, actorUserId: req.user.id, message: notifyChoice.message, priorIds: keep, ioApp: req.app });
        if (n) createAuditLog({ user_id: req.user.id, business_id: businessId, action: 'event.change_notified', target_type: 'calendar_event', target_id: event.id, new_value: { recipients: n }, ip_address: req.ip });
      }
    } catch (e) { console.warn('[notify event edit]', e.message); }
    let clientInvite = null;
    try {
      if (clientChoice) {
        const inv = require('../services/eventClientInvite');
        const base = { event: full, choice: clientChoice, businessId, userId: req.user.id, req };
        const nowClientIds = new Set((full.attendees || []).filter((a) => a.client_id).map((a) => Number(a.client_id)));
        const addedClients = new Set([...nowClientIds].filter((id) => !priorClientIds.has(id)));
        if (addedClients.size) clientInvite = await inv.sendClientInvites({ ...base, kind: 'invite', onlyClientIds: addedClients });
        if (notifyChoice?.send && eventNotify.scheduleChanged(beforeSnap, full)) {
          const keptClients = new Set([...nowClientIds].filter((id) => priorClientIds.has(id)));
          const ch = await inv.sendClientInvites({ ...base, kind: 'change', onlyClientIds: keptClients });
          clientInvite = clientInvite
            ? { mail: { sent: clientInvite.mail.sent + ch.mail.sent, skipped: [...clientInvite.mail.skipped, ...ch.mail.skipped] }, chat: ch.chat || clientInvite.chat }
            : ch;
        }
      }
    } catch (e) { console.warn('[client invite edit]', e.message); }

    broadcastEvent(req, full, 'event:updated');
    const outEv = await withTask(full.toJSON(), req);
    if (clientInvite) outEv.client_invite = clientInvite;
    return successResponse(res, outEv);
  } catch (err) {
    if (!t.finished) await t.rollback();
    next(err);
  }
});

// ============================================
// DELETE /by-business/:businessId/:id
// ============================================
router.delete('/by-business/:businessId/:id', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  if (req.businessRole === 'client') return errorResponse(res, 'forbidden', 403);
  try {
    const businessId = Number(req.params.businessId);
    const bm = await requireMember(req.user.id, businessId);
    if (!bm || bm.role === 'ai') return errorResponse(res, 'forbidden', 403);

    let event = await CalendarEvent.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!event) return errorResponse(res, 'event_not_found', 404);
    // 판정은 services/calendarPermission 단일 원천 (PUT·삭제·Meet 재발급·역방향 동기화 공유)
    if (!calendarPermission.canEditEvent(event, bm, req.user.id)) {
      return errorResponse(res, calendarPermission.editDenyReason(event, bm, req.user.id), 403);
    }

    // ★ 살아 있는 상담 예약(창구 P2)은 지우지 않는다 — 지우면 고객은 아무 연락도 못 받고 받은 .ics 만 남는다.
    //   «취소» 는 services/booking.js 가 메일과 함께 한다. 끝났거나 거절·취소된 것은 정리로 지울 수 있다.
    if (event.booking_status && ['requested', 'proposed', 'confirmed'].includes(event.booking_status)
      && new Date(event.end_at).getTime() > Date.now()) {
      return errorResponse(res, 'booking_use_actions', 409);
    }

    // N+63 P2a — scope 분기. master event 일 때만 적용.
    //   single: master.exception_dates += [recurrence_id] (이 회차만 skip, master/children 유지)
    //   future: master.rrule += UNTIL=recurrence_id-1초 (이 날짜 이후 회차 모두 skip)
    //   all   : master + 모든 child exception 까지 cascade 삭제 (default 변경 — 옛은 master 만)
    const delScope = String(req.query.scope || 'all').toLowerCase();
    // Fable B-1 — exception child(recurrence_parent_id)에서 all/future 는 "시리즈 전체" 의도이므로
    //   master 로 resolve 후 적용. (single 은 그 회차 child 만 지우는 게 맞아 그대로.)
    let futureFromDate = String(req.query.recurrence_id || '').slice(0, 10);
    if (event.recurrence_parent_id && (delScope === 'all' || delScope === 'future')) {
      const master = await CalendarEvent.findOne({ where: { id: event.recurrence_parent_id, business_id: businessId } });
      if (master) {
        // future 기준일: 쿼리값(프론트 instanceDate) 우선. 없으면 child 회차일. recurrence_id 는 DATEONLY 라
        //   Date 객체일 수 있어 String().slice 로 요일문자열 되는 것 방지(YYYY-MM-DD 로 정규화).
        if (delScope === 'future' && !futureFromDate && event.recurrence_id) {
          const rid = event.recurrence_id;
          futureFromDate = rid instanceof Date ? rid.toISOString().slice(0, 10) : String(rid).slice(0, 10);
        }
        event = master;
      }
    }
    const isMasterDel = !!event.rrule && !event.recurrence_parent_id;
    if (isMasterDel && (delScope === 'single' || delScope === 'future')) {
      const targetDateStr = futureFromDate;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)) {
        return errorResponse(res, 'recurrence_id (YYYY-MM-DD) required for scope=single|future', 400);
      }
      if (delScope === 'single') {
        const ex = Array.isArray(event.exception_dates) ? event.exception_dates : [];
        const exSet = new Set(ex.map(d => String(d).slice(0, 10)));
        exSet.add(targetDateStr);
        await event.update({ exception_dates: Array.from(exSet).sort() });
        // 같은 회차의 child exception 도 cascade 삭제
        await CalendarEvent.destroy({ where: { recurrence_parent_id: event.id, recurrence_id: targetDateStr } });
      } else {
        // future — UNTIL 은 target 직전 순간(전날 23:59:59Z). 전날 회차는 보존, target 이후만 제거.
        //   (Fable B-2 — 옛 코드는 전날 00:00:00Z 라 시각이 그보다 늦은 전날 회차까지 잘려 데이터 손실.)
        const dayBefore = new Date(`${targetDateStr}T00:00:00Z`);
        dayBefore.setUTCSeconds(dayBefore.getUTCSeconds() - 1);
        const untilStr = formatRRuleUntil(dayBefore);
        const ruleSrc = event.rrule.startsWith('RRULE:') ? event.rrule : `RRULE:${event.rrule}`;
        const oldRule = rrulestr(ruleSrc, { dtstart: new Date(event.start_at) });
        const oldOpts = oldRule instanceof RRule ? oldRule.options : oldRule.rrules()[0].options;
        const newOldRule = new RRule({ ...oldOpts, until: dayBefore, count: null });
        await event.update({ rrule: newOldRule.toString().replace(/^DTSTART[^\n]*\n/, '') });
        // target 이후 child exception 도 cascade 삭제
        await CalendarEvent.destroy({
          where: {
            recurrence_parent_id: event.id,
            recurrence_id: { [Op.gte]: targetDateStr },
          },
        });
      }
      await createAuditLog({
        user_id: req.user.id, business_id: businessId,
        action: delScope === 'single' ? 'event.recurrence_skip' : 'event.recurrence_truncate',
        target_type: 'calendar_event', target_id: event.id,
        new_value: { scope: delScope, recurrence_id: targetDateStr },
        ip_address: req.ip,
      });
      broadcastEvent(req, await CalendarEvent.findByPk(event.id, { include: INCLUDE_DETAIL }), 'event:updated');
      return successResponse(res, { id: event.id, scope: delScope, recurrence_id: targetDateStr });
    }

    const snapshot = { title: event.title, start_at: event.start_at, end_at: event.end_at };
    const savedGcalEventId = event.gcal_event_id;  // N+63 — destroy 전 snapshot
    // 초대 메일을 받았던 고객에게 취소 안내 — 행이 지워지기 **전에**(받은 주소 원장이 참석자 행에 있다). 사람이 확인창에서 고른 때만.
    let clientCancel = null;
    try {
      const cancelChoice = require('../services/eventClientInvite').readClientChoice(req.body?.notify);
      if (cancelChoice) clientCancel = await require('../services/eventClientInvite').sendClientInvites({ event, kind: 'cancel', choice: cancelChoice, businessId, userId: req.user.id, req });
    } catch (e) { console.warn('[client invite cancel]', e.message); }

    // ★ 구글 정리를 destroy 보다 **먼저** 한다.
    //   calendar_event_gcal_links 는 FK ON DELETE CASCADE 라 destroy 후엔 어느 이벤트를 지울지
    //   알 방법이 사라진다 — 그러면 구글에 고아 일정이 영구히 남는다.
    // 링크가 관리하던 사본 id — 링크는 자기 캘린더(gcal_calendar_id)에서 지운다. 아래 옛 단일 컬럼 경로가 같은 id 를
    //   primary 에서 또 지우려 들지 않게 미리 적어 둔다(팀이 «올릴 캘린더» 를 바꾼 뒤의 일정은 primary 에 없다).
    const linkedGcalIds = new Set((await CalendarEventGcalLink.findAll({ where: { event_id: event.id }, attributes: ['gcal_event_id'] }))
      .map((l) => l.gcal_event_id));
    try {
      await calendarSync.removeEverywhere(event.id, businessId);
    } catch (e) { console.warn('[calendarSync DELETE]', e.message); }

    // P2a — master 삭제 시 children cascade
    if (isMasterDel) {
      const children = await CalendarEvent.findAll({ where: { recurrence_parent_id: event.id }, attributes: ['id'] });
      for (const c of children) {
        await calendarSync.removeEverywhere(c.id, businessId).catch(() => {});
      }
      await CalendarEvent.destroy({ where: { recurrence_parent_id: event.id } });
    }
    await event.destroy();

    // 옛 단일 컬럼 경로 — 링크 테이블이 생기기 전에 올라간 일정은 링크 row 가 없다(그때는 늘 primary 였다).
    if (savedGcalEventId && !linkedGcalIds.has(savedGcalEventId)) {
      try {
        const gcalToken = await gcal.getTokenForBusiness(businessId);
        if (gcalToken && gcal.hasWriteScope(gcalToken.scope)) {
          const cal = await gcal.getCalendarClient(gcalToken);
          await gcal.deleteEvent(cal, savedGcalEventId, { calendarId: 'primary' });
        }
      } catch (e) { console.warn('[gcal sync DELETE]', e.message); }
    }

    await createAuditLog({
      user_id: req.user.id,
      business_id: businessId,
      action: 'event.deleted',
      target_type: 'calendar_event',
      target_id: event.id,
      old_value: snapshot,
      ip_address: req.ip,
    });

    broadcastEvent(req, { id: event.id, business_id: event.business_id }, 'event:deleted');
    return successResponse(res, { id: event.id, ...(clientCancel ? { client_invite: clientCancel } : {}) });
  } catch (err) { next(err); }
});

// ============================================
// PUT /by-business/:businessId/:id/attendees/:attendeeId — 참석 응답
// body: { response: 'accepted'|'declined'|'tentative'|'pending' }
// ============================================
router.put('/by-business/:businessId/:id/attendees/:attendeeId', authenticateToken, attachWorkspaceScope(), async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);

    const event = await CalendarEvent.findOne({ where: { id: req.params.id, business_id: businessId } });
    if (!event) return errorResponse(res, 'event_not_found', 404);

    const attendee = await CalendarEventAttendee.findOne({
      where: { id: req.params.attendeeId, event_id: event.id },
    });
    if (!attendee) return errorResponse(res, 'attendee_not_found', 404);

    // 본인 응답만 변경 가능 (client 도 자기 응답은 변경 가능).
    //   고객 참석자는 client_id 로 저장된다 — 그 고객 레코드가 내 것이면 본인이다.
    let isSelf = attendee.user_id === req.user.id;
    if (!isSelf && attendee.client_id) {
      isSelf = !!(await Client.findOne({
        where: { id: attendee.client_id, business_id: businessId, user_id: req.user.id }, attributes: ['id'],
      }));
    }
    if (!isSelf) return errorResponse(res, 'only_self_response', 403);

    const { response } = req.body || {};
    if (!RESPONSE_SET.has(response)) return errorResponse(res, 'invalid response', 400);

    await attendee.update({ response, responded_at: new Date() });

    await createAuditLog({
      user_id: req.user.id,
      business_id: businessId,
      action: 'event.attendee_responded',
      target_type: 'calendar_event',
      target_id: event.id,
      new_value: { attendee_id: attendee.id, response },
      ip_address: req.ip,
    });

    // N+63 — 주최자 (created_by) 에게 응답 알림. 응답한 본인 제외.
    if (event.created_by && event.created_by !== req.user.id) {
      try {
        const { notify } = require('./notifications');
        const Business = require('../models').Business;
        const biz = await Business.findByPk(businessId, { attributes: ['name', 'brand_name'] });
        const resp = { accepted: ['수락', 'accepted'], declined: ['거절', 'declined'], tentative: ['미정', 'tentatively accepted'], pending: ['미응답', 'has not responded to'] }[response] || [response, response];
        const respName = req.user.email?.split('@')[0];
        notify({
          userId: event.created_by, businessId, eventKind: 'event',
          title: tr(`${respName || '참석자'} 님이 "${event.title}" ${resp[0]}`, `${respName || 'An attendee'} ${resp[1]} "${event.title}"`),
          body: null,
          link: `${appUrl()}/calendar?event=${event.id}`,
          ctaLabel: tr('일정 보기', 'View event'),
          workspaceName: biz?.brand_name || biz?.name || null,
          actorUserId: req.user.id, entityType: 'calendar_event', entityId: event.id,
          ioApp: req.app.get('io'),
        }).catch((e) => console.warn('[notify event response]', e.message));
      } catch (e) { console.warn('[notify event response outer]', e.message); }
    }

    return successResponse(res, attendee.toJSON());
  } catch (err) { next(err); }
});

// ============================================
// GET /video/status — Google Calendar 연동 상태 (프론트 UI 토글 제어용)
//   응답: { gcal_configured: 서버 .env 에 Google OAuth credentials 있는지,
//           gcal_connected:  업로드한 워크스페이스가 OAuth 완료했는지 }
// 사이클 N+13 — Daily.co 완전 교체. 기존 daily_configured 응답 키는 제거.
// ============================================
//   ★ 멤버십 검사 필수 — 옛 라우트는 검사가 없어 임의 business_id 를 넣으면 남의 워크스페이스
//     연동 계정 이메일이 읽혔다. 다만 이 라우트는 **business_id 없이도 호출된다**(서버 OAuth 설정
//     여부만 묻는 용도 — 프론트 getVideoStatus(businessId || undefined)). checkBusinessAccess 를
//     그냥 붙이면 그 호출이 400 이 되어 "Google 연결하기" CTA 가 사라진다.
//     → business_id 가 있을 때만 멤버십을 검사한다.
const videoStatusAccess = (req, res, next) => (
  req.query?.business_id ? checkBusinessAccess(req, res, next) : next()
);
router.get('/video/status', authenticateToken, videoStatusAccess, async (req, res, next) => {
  try {
    // 멤버십을 확인한 그 번호(req.businessId)만 쓴다 — 확인은 params·body·query 순으로 읽는데 여기서 query 를 다시 읽으면
    //   본문에 내 워크스페이스 번호를 넣고 쿼리에 남의 번호를 넣어 남의 연결 상태를 읽었다(2026-12-19 Fable 4차 판정 N-A · 실측 200).
    const businessId = req.query.business_id ? (Number(req.businessId) || null) : null;
    if (req.query.business_id && businessId !== Number(req.query.business_id)) return errorResponse(res, 'business_id_mismatch', 400);
    const configured = gcal.isConfigured();
    // 워크스페이스 축 — 팀 캘린더 동기화·push-to-gcal 은 여전히 이 축에서만 가능하다.
    let workspaceConnected = false;
    let workspaceCanWrite = false;
    let workspaceEmail = null;
    // Meet 축 — 개인 연동 우선. 개인만 연동한 직원도 회의를 만들 수 있어야 한다.
    let meetSourceKind = null;
    let meetEmail = null;
    let personalConnected = false;
    let personalCanWrite = false;
    let personalEmail = null;
    let personalCalendarSummary = null;
    // ── 동기화 상태 축 (2026-08-14, #242) — 캘린더 화면이 "왜 안 오는지" 를 말할 수 있어야 한다.
    //   ★ 새 라우트를 만들지 않는다. 프론트가 이미 이 라우트를 쓰고 있는데 sync-status 를 신설하면
    //     /cloud/status · /video/status · /sync-status 세 벌 판정이 된다(Fable 설계 게이트 치명-1).
    let workspaceNeedsReconnect = false;
    let workspaceCalendarSummary = null;   // 팀 일정을 올리는 구글 캘린더 이름(NULL = 기본 캘린더)
    let workspaceLastErrorAt = null;
    let lastCheckedAt = null;
    let lastReverseSyncAt = null;
    if (businessId && configured) {
      const tk = await gcal.getTokenForBusiness(businessId);
      if (tk) {
        workspaceConnected = true;
        workspaceEmail = tk.account_email;
        workspaceCalendarSummary = tk.gcal_calendar_id ? (tk.gcal_calendar_summary || tk.gcal_calendar_id) : null;
        workspaceCanWrite = gcal.hasWriteScope(tk.scope);
        workspaceNeedsReconnect = gcal.needsReconnect(tk);   // 판정 단일 원천(설정 화면과 같은 함수)
        workspaceLastErrorAt = tk.last_error_at || null;
      }
      // ★ 개인 축의 원천은 반드시 pickPersonalConn 이다 — Meet 이 실제로 고르는 그 연결.
      //   GET /me/external-connections 리스트로 계산하면 cross-workspace 폴백 규칙이 달라
      //   "배너는 연결됐다는데 Meet 은 안 된다" 로 두 화면이 어긋난다.
      const personalConn = await calendarSync.pickPersonalConn(req.user.id, businessId);
      personalConnected = !!personalConn;
      personalCanWrite = !!(personalConn && personalCalendar.hasCalendarWrite(personalConn));
      if (personalConn) {
        personalEmail = personalConn.account_email || null;
        personalCalendarSummary = personalCalendar.calendarLabelOf(personalConn).calendar_summary;
      }
      const src = await calendarSync.resolveMeetSource({ businessId, userId: req.user.id });
      if (src.kind) {
        meetSourceKind = src.kind;
        meetEmail = src.kind === 'personal' ? src.conn.account_email : src.token.account_email;
      }
      // "마지막 **확인**" — 반영(applied)이 아니라 폴링이 돈 시각이다.
      //   건강한 워크스페이스는 며칠간 반영 0 이 정상인데 "마지막 반영 5일 전" 만 보여주면
      //   사용자는 그것을 고장으로 읽는다 — 이번 신고의 심리 그대로다(Fable 권고-3).
      try {
        const { sources } = await reverseSync.classifySources();
        for (const s of sources) {
          const mine = s.kind === 'workspace'
            ? Number(s.businessId) === Number(businessId)
            : Number(s.conn.user_id) === Number(req.user.id);
          if (!mine) continue;
          const st = reverseSync.getPollState(s);
          if (st && st.last_checked_at && (!lastCheckedAt || st.last_checked_at > lastCheckedAt)) {
            lastCheckedAt = st.last_checked_at;
          }
        }
      } catch { /* 상태 표시는 보조 정보 — 실패해도 화면을 막지 않는다 */ }
      try {
        const last = await AuditLog.findOne({
          where: { business_id: businessId, action: 'event.reverse_sync' },
          order: [['id', 'DESC']],
          attributes: ['created_at'],
        });
        lastReverseSyncAt = last ? (last.get('created_at') || last.createdAt) : null;
      } catch { /* 위와 같음 */ }
    }
    return successResponse(res, {
      gcal_configured: configured,
      // ── 팀 축 (신규) — 팀 동기화 체크박스·"구글 캘린더로 보내기" 버튼이 쓴다.
      //   아래 gcal_* 는 Meet 축으로 의미가 넓어졌으므로, 팀 기능은 반드시 이 두 필드를 봐야 한다.
      //   안 그러면 개인만 연동한 사용자에게 팀 기능이 열리고 누르는 순간 400 이 난다.
      workspace_connected: workspaceConnected,
      workspace_can_write: workspaceCanWrite,
      workspace_account_email: workspaceEmail,
      workspace_calendar_summary: workspaceCalendarSummary,
      // ── 개인 축 — 배너가 "누구의 연동을 고쳐야 하는지" 를 가리키려면 두 축이 나뉘어야 한다.
      //   합산된 gcal_connected 만으로는 직원에게 owner 전용 워크스페이스 설정을 안내하게 된다.
      personal_connected: personalConnected,
      personal_can_write: personalCanWrite,
      // 일정 추가 창이 «어디로 올라가는지» 를 적는다 — 이름 null = 기본 캘린더.
      personal_account_email: personalEmail,
      personal_calendar_summary: personalCalendarSummary,
      // ── Meet 축 — 워크스페이스 **또는** 개인 연동 중 하나라도 회의를 만들 수 있으면 true.
      // #242 — 토큰이 있어도 캘린더 쓰기 권한(scope)이 없을 수 있다. 옛 응답은 그 구분이 없어
      //   프론트가 Meet 자동생성 체크박스를 켤 수 있게 노출했고, 켜면 일정 생성이 실패했다.
      gcal_connected: workspaceConnected || personalConnected,
      gcal_can_write: !!meetSourceKind,
      // 회의가 실제로 어느 계정에 만들어지는지 — 프론트가 "내 구글 계정으로 개설" 을 안내한다.
      meet_source: meetSourceKind,
      account_email: meetEmail,
      // ── 동기화 상태 (#242) — 배너가 상태를 말하고 행동(재연결·즉시 동기화)으로 잇는다.
      workspace_needs_reconnect: workspaceNeedsReconnect,
      workspace_last_error_at: workspaceLastErrorAt,
      // 오너만 팀 연동을 고칠 수 있다 — 아니면 배너가 "오너가 해야 한다" 로 말을 바꾼다.
      can_reconnect_workspace: req.businessRole === 'owner' || req.user.platform_role === 'platform_admin',
      poll_interval_seconds: Math.round(reverseSync.POLL_FAST_MS / 1000),
      last_checked_at: lastCheckedAt,
      last_reverse_sync_at: lastReverseSyncAt,
    });
  } catch (err) { next(err); }
});

// ============================================
// POST /by-business/:businessId/:id/meeting — 기존 이벤트에 Google Meet 회의실 자동 생성
// ============================================
// audit-exempt: 감사는 행동 계층이 남긴다(이 라우트는 위임만 한다)
router.post('/by-business/:businessId/:id/meeting', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    // 판정·소스(작성자 개인 연동 → 워크스페이스)·옛 회의 정리·감사는 행동 계층 한 곳(event_actions.addMeeting) —
    //   Cue·외부 AI 의 «Meet 추가» 와 같은 함수다(2026-10-12, 라우트 인라인을 옮겼다).
    const { addMeeting } = require('../services/actions/event_actions');
    const r = await addMeeting({ kind: 'user', userId: req.user.id, platformRole: req.user.platform_role, req },
      { businessId: Number(req.params.businessId), eventId: req.params.id });
    if (!r.ok) return errorResponse(res, r.code, r.http || 400, r.code);
    return successResponse(res, await calCategories.attachCategory(r.data.full.toJSON()));
  } catch (err) { next(err); }
});

// ============================================
// 공유 링크 (사이클 N+4 — 통합 공유 시스템 Phase 2)
// 마운트 alias: server.js 의 app.use('/api/calendar-events', router) 가
// 추가되면 ShareModal 의 /api/calendar-events/:id/share 가 매칭됨.
// 기존 /api/calendar/by-business/... 라우트와 충돌 X (segment 비교 우선).
// ============================================
router.post('/:id/share', authenticateToken, async (req, res, next) => {
  try {
    const ev = await CalendarEvent.findByPk(req.params.id);
    if (!ev) return errorResponse(res, 'event_not_found', 404);
    const scope = await getUserScope(req.user.id, ev.business_id, req.user.platform_role);
    if (!isMemberOrAbove(scope) && ev.created_by !== req.user.id) {
      return errorResponse(res, 'forbidden', 403);
    }
    // #104 — 나만보기(L1)·팀 비공개(L2) 일정은 공개 링크 발급 금지.
    //   공개 링크는 누구나 접근 → L1(개인)·L2(특정 멤버만) 의 제한과 모순. L3(워크스페이스)/L4(외부)만 공유 허용.
    if (ev.vlevel === 'L1' || ev.vlevel === 'L2' || ev.visibility === 'personal') {
      return errorResponse(res, 'cannot_share_private_event', 403);
    }

    const { applyShareUpdate } = require('../services/share_helper');
    const r = await applyShareUpdate(ev, req.body || {});
    const url = `${appUrl()}/public/calendar/${r.token}`;
    // 감사 — 외부 노출을 연다(AUDIT_GAPS 1순위). 토큰 원문은 싣지 않는다(기록이 곧 유출이 된다).
    require('../services/auditService').logAudit(req, { action: 'event.share_create', targetType: 'event', targetId: ev.id, businessId: ev.business_id,
      newValue: { access_locked: !!ev.share_password_hash, expires_at: ev.share_expires_at || null } });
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
    const ev = await CalendarEvent.findByPk(req.params.id);
    if (!ev) return errorResponse(res, 'event_not_found', 404);
    const scope = await getUserScope(req.user.id, ev.business_id, req.user.platform_role);
    if (!isMemberOrAbove(scope) && ev.created_by !== req.user.id) {
      return errorResponse(res, 'forbidden', 403);
    }
    await ev.update({
      share_token: null,
      shared_at: null,
      share_password_hash: null,
      share_expires_at: null,
    });
    require('../services/auditService').logAudit(req, { action: 'event.share_revoke', targetType: 'event', targetId: ev.id, businessId: ev.business_id });
    return successResponse(res, { revoked: true });
  } catch (err) { next(err); }
});

router.get('/public/by-token/:token', async (req, res, next) => {
  try {
    // N+44 — 410 통일
    const ev = await require('../services/sealedAttrs').findByToken(CalendarEvent, 'share_token', req.params.token, {
      
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name'], required: false },
        { model: Project, attributes: ['id', 'name'], required: false },
        { model: Business, attributes: ['id', 'name', 'brand_name', 'timezone'], required: false },
      ],
      // ★ share_token·deleted_at 을 빼면 `shareOpenReason` 이 **없는 값을 보고 닫는다**
      //   (attributes 로 좁힌 컬럼은 undefined 로 온다 — 오류 없이 전부 404).
      //   판정 함수가 보는 필드는 반드시 실어야 한다. memory feedback_column_reference_must_exist
      attributes: ['id', 'title', 'description', 'location', 'start_at', 'end_at',
        'all_day', 'category', 'category_id', 'meeting_url', 'shared_at', 'share_expires_at', 'share_token',
        'share_password_hash', 'business_id', 'project_id', 'vlevel', 'visibility'],
    });
    if (!ev) return errorResponse(res, 'not_found', 404);
    // #104 — 방어심층: 개인(L1)·팀 비공개(L2)로 전환됐거나 레거시 토큰이 남은 제한 일정은 공개 미제공.
    //   ★ 판정은 `services/shareOpenable` 한 곳 — 채팅 카드가 부르는 것과 **같은 함수**다.
    //     두 벌로 두면 카드가 "열어보기" 를 그려 놓고 여기서 404 가 나는 거짓말이 생긴다.
    {
      const { shareOpenReason } = require('../services/shareOpenable');
      const why = shareOpenReason('calendar_event', ev);
      if (why && why !== 'expired') return errorResponse(res, 'not_found', 404);
    }
    const { verifySharePassword, checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(ev, res)) return;
    const v = await verifySharePassword(ev, req);
    if (!v.ok) return res.status(v.status).json({ success: false, message: v.error, requires_password: v.requires_password });
    // 작성자 = 워크스페이스 표시명(멤버 이름) — 계정 실명이 공개 링크로 새지 않게(2026-11-10, 파일·Q info 공개와 같은 함수)
    const creator = ev.creator ? { id: ev.creator.id, name: ev.creator.name } : null;
    if (creator) await applyMemberDisplayNameOne({ creator }, ev.business_id, ['creator']);
    return successResponse(res, {
      id: ev.id,
      title: ev.title,
      description: ev.description,
      location: ev.location,
      start_at: ev.start_at,
      end_at: ev.end_at,
      all_day: ev.all_day,
      // 분류는 code·표시명·색 세 칸만 — id·목록은 공개 링크로 내보내지 않는다(설계 §6)
      ...(await calCategories.readRef(ev.business_id, ev).then((c) => ({ category: ev.category, category_name: c?.name || null, category_color: c?.color || null }))),
      meeting_url: ev.meeting_url,
      creator: creator ? { id: creator.id, name: creator.name } : null,
      project: ev.Project ? { id: ev.Project.id, name: ev.Project.name } : null,
      workspace: ev.Business ? { id: ev.Business.id, name: ev.Business.brand_name || ev.Business.name, timezone: ev.Business.timezone || null } : null,
      shared_at: ev.shared_at,
    });
  } catch (err) { next(err); }
});

router.get('/public/by-token/:token/auth-check', authenticateToken, async (req, res, next) => {
  try {
    // N+44 — 410 통일
    const ev = await require('../services/sealedAttrs').findByToken(CalendarEvent, 'share_token', req.params.token);
    if (!ev) return errorResponse(res, 'not_found', 404);
    const { checkShareExpiry } = require('../services/share_helper');
    if (checkShareExpiry(ev, res)) return;
    const scope = await getUserScope(req.user.id, ev.business_id, req.user.platform_role);
    const canAccess = isMemberOrAbove(scope) || ev.created_by === req.user.id;
    return successResponse(res, {
      canAccess: !!canAccess,
      appUrl: canAccess ? require('../services/notification_link').withWorkspace(`/calendar?event=${ev.id}`, ev.business_id) : null,
    });
  } catch (err) { next(err); }
});

// #126 — "구글 캘린더로 보내기" (backfill). PlanQ→Google push 기능(2026-07-16) 이전에 만든 일정은
//   gcal_event_id 가 NULL 이라 자동 동기화 대상이 아니었다(수정해도 push 안 됨). 명시적으로 push.
//   ★ push 는 워크스페이스 gcal 연동(business_cloud_tokens, calendar.events 쓰기 scope)이 있어야 한다.
//     개인설정 캘린더 연동은 읽기전용(오버레이)이라 push 불가 — 미연결 시 명확히 안내(조용한 skip 금지).
router.post('/by-business/:businessId/:id/push-to-gcal', authenticateToken, checkBusinessAccess, async (req, res, next) => {
  try {
    const businessId = Number(req.params.businessId);
    const event = await CalendarEvent.findOne({ where: { id: Number(req.params.id), business_id: businessId } });
    if (!event) return errorResponse(res, 'event_not_found', 404);
    // #126 보안 — 개인(L1)·팀 비공개(L2)·personal 일정은 워크스페이스 gcal(owner primary)로 push 금지.
    //   여태 이 라우트엔 vlevel 검사가 없어 id 만 알면 남의 개인 일정을 owner 구글캘린더로 밀 수 있었다(IDOR·유출).
    if (gcal.isPrivateForGcal(event)) return errorResponse(res, 'cannot_push_private_event', 403, 'cannot_push_private_event');
    if (event.gcal_event_id) return successResponse(res, { already_synced: true, gcal_event_id: event.gcal_event_id });

    const gcalToken = await gcal.getTokenForBusiness(businessId);
    if (!gcalToken) {
      // 워크스페이스 gcal 미연결 — 개인설정 연동(readonly)만으론 push 불가. 프론트가 연동 안내로 분기.
      return errorResponse(res, 'gcal_not_connected — 워크스페이스 Google Calendar 연동이 필요합니다', 400, 'gcal_not_connected');
    }
    // 동의 화면에서 캘린더 항목을 체크하지 않고 연결된 토큰은 여기서 걸러진다.
    // 안 걸러내면 구글이 403 insufficientPermissions 를 주고 사용자는 원인을 알 수 없다.
    if (!gcal.hasWriteScope(gcalToken.scope)) {
      return errorResponse(res, 'gcal_scope_missing — Google 캘린더 쓰기 권한이 없습니다. 설정에서 다시 연결해 주세요', 400, 'gcal_scope_missing');
    }
    const cal = await gcal.getCalendarClient(gcalToken);
    let pushed;
    try {
      pushed = await gcal.insertEvent(cal, {
        summary: event.title, description: event.description, location: event.location,
        startAt: event.start_at, endAt: event.end_at, allDay: event.all_day, rrule: event.rrule,
        calendarId: gcal.calendarIdOf(gcalToken),   // 대표가 고른 «올릴 캘린더» (없으면 primary)
      });
      await gcal.clearPushError(gcalToken);
    } catch (e) {
      await gcal.recordPushError(gcalToken, e);
      throw e;
    }
    if (!pushed?.id) return errorResponse(res, 'gcal_push_failed', 502);
    await event.update({ gcal_event_id: pushed.id });
    // ★ 링크 row 도 같이 만든다. 안 만들면 다음 저장 때 reconcile 이 "워크스페이스 링크 없음" 으로
    //   보고 **두 번째 이벤트를 insert** 한다(구글 캘린더에 사본 2개, gcal_event_id 는 나중 것으로
    //   덮어써짐). Meet 경로와 완전히 같은 기전이라 같이 막는다. holds_meeting 은 false —
    //   이건 일반 일정 backfill 이지 회의가 아니다.
    try {
      const link = await CalendarEventGcalLink.findOne({
        where: { event_id: event.id, target: 'workspace', connection_id: null },
      });
      const calendarId = pushed.calendarId || 'primary';
      if (link) await link.update({ gcal_event_id: pushed.id, gcal_calendar_id: calendarId });
      else await CalendarEventGcalLink.create({
        event_id: event.id, target: 'workspace', connection_id: null,
        user_id: null, gcal_event_id: pushed.id, holds_meeting: false, gcal_calendar_id: calendarId,
      });
    } catch (e) { console.warn('[push-to-gcal link]', e.message); }

    require('../services/auditService').logAudit(req, {
      action: 'calendar.push_to_gcal', targetType: 'calendar_event', targetId: event.id,
      newValue: { gcal_event_id: pushed.id },
    });
    return successResponse(res, { gcal_event_id: pushed.id });
  } catch (err) { next(err); }
});

module.exports = router;
