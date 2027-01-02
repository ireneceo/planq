// 권한 헬퍼 — PERMISSION_MATRIX.md §7 (Client 접근 범위) + §5 (역할별 매트릭스) 단일 구현
//
// 사용 패턴:
//   const { getUserScope, canAccessTask, taskListWhere } = require('../middleware/access_scope');
//
// 모든 함수는 비동기. 호출 측에서 await.
// 실패 시 throw 하지 않고 null/false 반환 — 라우트 핸들러가 직접 errorResponse(403) 호출.
//
// 핵심 개념:
//   member/owner → 워크스페이스 전체 데이터 (PERMISSION_MATRIX §1 열린 문화)
//   client       → 본인 참여 자원만 (§7 화이트리스트)
//   platform_admin → 모든 워크스페이스 통과

const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const {
  BusinessMember, Client, ConversationParticipant,
  Conversation, Project, ProjectMember, TaskReviewer, TaskWatcher, Business,
  CalendarEventAttendee,
} = require('../models');

// ─────────────────────────────────────────────
// getUserScope — 한 사용자의 워크스페이스 단위 역할 종합 조회
// ─────────────────────────────────────────────
async function getUserScope(userId, businessId, platformRole) {
  const scope = {
    userId,
    businessId,
    isPlatformAdmin: platformRole === 'platform_admin',
    isOwner: false,
    isMember: false,
    isAdmin: false,        // BusinessMember.role === 'admin' (N+21). 데이터 접근은 owner 급 전권, owner_only(재무)만 제외.
    isClient: false,
    isAi: false,
    businessRole: null,
    clientIds: [],                  // me 와 매칭된 clients.id (보통 1개)
    projectClientProjectIds: [],    // me 가 ProjectClient.contact_user_id 인 project.id 들
    projectMemberIds: [],           // me 가 ProjectMember 인 project.id 들 (옵션 A — L2 권한 검사용)
    // 내가 볼 수 있는 프로젝트 id (2026-10-16 — docs/MEMBER_PROJECT_SCOPE_DESIGN.md, Fable 설계)
    //   null = 제한 없음(platform_admin·owner·admin) · 배열 = 그 id 만(member·ai = 참여 ∪ 전체 공개, client = 참여 고객).
    //   ★ 판정은 canSeeProject / projectScopeWhere 로만 — projects.visibility 를 다른 곳에서 직접 읽지 않는다.
    visibleProjectIds: [],
  };
  if (scope.isPlatformAdmin) {
    // ★ 둘째 겹 (2026-12-19 · services/platformRole · 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §6) —
    //   플랫폼 관리자도 자기가 들어가 있는(멤버·활성 고객) 워크스페이스에선 그 멤버십대로만 본다.
    //   워크스페이스를 모르거나 들어가 있지 않은 곳만 종전 통과(복구·감사).
    if (await require('../services/platformRole').bypass(platformRole, userId, businessId)) {
      scope.businessRole = 'admin';
      scope.visibleProjectIds = null;
      return scope;
    }
    scope.isPlatformAdmin = false;
  }
  if (!userId || !businessId) return scope;

  // ★ soft-delete 된 워크스페이스는 **여기서** 전부 차단한다 (Fable 치명-4).
  //   attachWorkspaceScope 미들웨어에만 게이트를 두었더니, 그걸 안 거치고
  //   getUserScope/assertMemberOrAbove 만 쓰는 라우트(records·weekly-reviews·search·posts·
  //   docs·org·insights 등 40여 개)가 삭제된 워크스페이스를 **읽고 쓸 수 있었다**
  //   (실측: work-hours PATCH 200 쓰기 성공). 권한 판정의 뿌리에서 막아야 전 경로가 닫힌다.
  //   platform_admin 은 위에서 이미 반환됐다 — 복구·감사 목적으로 통과(설계 유지).
  const bizAlive = await Business.findOne({
    where: { id: businessId, deleted_at: null },
    attributes: ['id'],
  });
  if (!bizAlive) return scope;   // 모든 권한 false → 호출부가 403/404 로 거절

  // 1) BusinessMember — 해제된 멤버십(removed_at)은 권한이 없다.
  const bm = await BusinessMember.findOne({
    where: { user_id: userId, business_id: businessId, removed_at: null },
    attributes: ['role'],
  });
  if (bm) {
    scope.businessRole = bm.role;
    scope.isOwner = bm.role === 'owner';
    scope.isMember = bm.role === 'member';
    scope.isAdmin = bm.role === 'admin';
    scope.isAi = bm.role === 'ai';
  }

  // 운영 #14/#36 — BusinessMember.role 이 'owner' 로 안 박혀있어도(또는 BM row 자체가 없어도)
  // businesses.owner_id 본인이면 owner 로 인정. 운영 워크스페이스는 생성 경로에 따라
  // owner 가 BM 'owner' row 없이 owner_id 로만 owner 인 경우가 있어, 이 fallback 이 없으면
  // assertBusinessAccess(워크스페이스 접근) 부터 project_id 변경까지 전부 403 으로 막힘.
  // owner_id 는 business 당 유일 → 실제 owner 에게만 owner 권한 부여(타인 오상승 불가).
  if (!scope.isOwner) {
    const biz = await Business.findOne({ where: { id: businessId, owner_id: userId }, attributes: ['id'] });
    if (biz) {
      scope.isOwner = true;
      if (!scope.businessRole) scope.businessRole = 'owner';
    }
  }

  // 2) Client (clients.user_id = me)
  const clientRows = await Client.findAll({
    where: { user_id: userId, business_id: businessId, status: 'active' },
    attributes: ['id'],
  });
  if (clientRows.length > 0) {
    scope.clientIds = clientRows.map((c) => c.id);
    if (!bm) {
      scope.isClient = true;
      scope.businessRole = 'client';
    }
  }

  // 3) ProjectClient (project_clients.contact_user_id = me) — 같은 워크스페이스 프로젝트만
  if (!bm) {
    // 보관된 고객의 연결은 빼고(2026-12-24 D97) — 판정 한 벌 services/clientAccess.liveProjectLinks
    const pcRows = await require('../services/clientAccess').liveProjectLinks({ userId, businessId });
    if (pcRows.length > 0) {
      scope.projectClientProjectIds = pcRows.map((r) => r.project_id);
      scope.isClient = true;
      if (!scope.businessRole) scope.businessRole = 'client';
    }
  }

  // 4) ProjectMember — 옵션 A (사이클 N+9) L2 권한 검사용.
  //    내가 멤버 (owner/member) 일 때만 채움. client 는 ProjectClient 로 별도 권한.
  //    ai(Cue) 도 같은 축 — 프로젝트 가시성 판정(visibleProjectIds)에 쓴다.
  if (bm && (bm.role === 'owner' || bm.role === 'member' || bm.role === 'admin' || bm.role === 'ai')) {
    const pmRows = await ProjectMember.findAll({
      where: { user_id: userId },
      include: [{ model: Project, attributes: ['id'], where: { business_id: businessId }, required: true }],
      attributes: ['project_id'],
    });
    scope.projectMemberIds = pmRows.map((r) => r.project_id);
  }

  // 5) 볼 수 있는 프로젝트 — owner/admin 은 제한 없음, member·ai 는 참여 ∪ 전체 공개, 고객은 참여 고객 프로젝트.
  if (scope.isOwner || scope.isAdmin) {
    scope.visibleProjectIds = null;
  } else if (scope.isMember || scope.isAi) {
    const open = await Project.findAll({
      where: { business_id: businessId, visibility: 'workspace' }, attributes: ['id'],
    });
    scope.visibleProjectIds = [...new Set([...scope.projectMemberIds, ...open.map((p) => p.id)])];
  } else if (scope.isClient) {
    scope.visibleProjectIds = [...scope.projectClientProjectIds];
  }

  return scope;
}

// 워크스페이스 접근 가능 (member, client, platform_admin 모두 통과)
async function assertWorkspaceAccess(userId, businessId, platformRole) {
  const scope = await getUserScope(userId, businessId, platformRole);
  if (scope.isPlatformAdmin || scope.isOwner || scope.isMember || scope.isAdmin || scope.isClient) return scope;
  return null;
}

// member 이상만 (client 차단). admin(N+21) 도 member 이상 — 데이터 접근 전권.
function isMemberOrAbove(scope) {
  return !!(scope?.isPlatformAdmin || scope?.isOwner || scope?.isMember || scope?.isAdmin);
}

/**
 * 이 프로젝트가 보이는가 — 프로젝트 가시성 **한 곳** (2026-10-16, docs/MEMBER_PROJECT_SCOPE_DESIGN.md).
 *   Irene: *"관리자 아닌데 모든 프로젝트가 나오고 있어. 자기가 들어가 있는 프로젝트 … 아니면 전체공개분만"*
 *   projectId 가 없으면(프로젝트 없는 항목) 참 — 그 항목은 종전 규칙대로 판정한다.
 */
function canSeeProject(scope, projectId) {
  if (!projectId) return true;
  if (!scope) return false;
  if (scope.isPlatformAdmin || scope.visibleProjectIds === null) return true;
  return (scope.visibleProjectIds || []).map(Number).includes(Number(projectId));
}
/** 목록 판. 제한이 없으면 null(조건 없음). 있으면 «프로젝트 없음 ∨ 보이는 프로젝트». col 은 where 키(또는 '$Alias.col$'). */
function projectScopeWhere(scope, col = 'project_id') {
  if (!scope || scope.isPlatformAdmin || scope.visibleProjectIds === null) return null;
  const ids = (scope.visibleProjectIds || []).map(Number).filter(Boolean);
  return { [Op.or]: [{ [col]: null }, ...(ids.length ? [{ [col]: { [Op.in]: ids } }] : [])] };
}
/**
 * 숨은 프로젝트(참여 멤버만)를 «직원으로» 볼 수 있는 사람 — 실시간 방송이 쓴다(2026-10-16, Fable 검증 FAIL ②③).
 *   반환: null = 제한 없음(프로젝트 없음·전체 공개) · Set(user_id) = 프로젝트 멤버 ∪ owner/admin(∪ businesses.owner_id).
 *   워크스페이스 방(`business:<id>`)은 멤버 전원이 들어 있다 — 숨은 프로젝트의 행·본문을 거기로 보내면 REST 를 막아도 샌다.
 */
async function hiddenProjectAudience(projectId) {
  if (!projectId) return null;
  const p = await Project.findByPk(projectId, { attributes: ['id', 'business_id', 'visibility'] });
  if (!p || p.visibility === 'workspace') return null;
  const ids = new Set();
  // ★ 프로젝트 멤버 행은 워크스페이스에서 내보내도 남는다 — 현직 멤버(removed_at NULL)만 센다(Fable 재검증: 내보낸 사람의 user: 방으로 본문이 갔다).
  const pmIds = (await ProjectMember.findAll({ where: { project_id: p.id }, attributes: ['user_id'] })).map((m) => Number(m.user_id));
  if (pmIds.length) {
    for (const b of await BusinessMember.findAll({
      where: { business_id: p.business_id, user_id: pmIds, removed_at: null }, attributes: ['user_id'],
    })) ids.add(Number(b.user_id));
  }
  for (const a of await BusinessMember.findAll({
    where: { business_id: p.business_id, role: { [Op.in]: ['owner', 'admin'] }, removed_at: null }, attributes: ['user_id'],
  })) if (a.user_id) ids.add(Number(a.user_id));
  const biz = await Business.findByPk(p.business_id, { attributes: ['owner_id'] });
  if (biz?.owner_id) ids.add(Number(biz.owner_id));
  return ids;
}

/** 쓰기 문(만들기·옮기기)이 부른다 — 볼 수 없는 프로젝트에 항목을 붙이지 않는다(2026-10-16). */
async function userCanSeeProject(userId, businessId, projectId, platformRole) {
  if (!projectId) return true;
  return canSeeProject(await getUserScope(userId, businessId, platformRole), projectId);
}
/** 조건 배열(rest)을 프로젝트 범위로 감싼다 — 제한이 없으면 그대로. 결과는 OR 항목 한 개(배열)로 돌려준다. */
function scopedOr(scope, rest, col) {
  const ps = projectScopeWhere(scope, col);
  if (!ps) return rest;
  if (!rest.length) return [];
  return [{ [Op.and]: [ps, { [Op.or]: rest }] }];
}

/** 워크스페이스 관리 권한 — owner · admin · platform_admin. PERMISSION_MATRIX «admin = owner_only 외 전권» (0-E E-1).
 *  관리 판정을 `role === 'owner'` 로 손으로 쓰지 않는다 — admin 이 빠진다(가드 --category=adminpredicate). */
function isWorkspaceAdmin(scope) { return !!(scope?.isPlatformAdmin || scope?.isOwner || scope?.isAdmin); }
/** req 모양(checkBusinessAccess/attachWorkspaceScope 를 지난 라우트). */
function isWorkspaceAdminReq(req) {
  return isWorkspaceOwnerReq(req) || req.businessRole === 'admin';
}
/** 대표만(admin 은 빠짐) — 회사 설정·Cue 방식처럼 정말 대표 것인 문. 관리 판정은 위 isWorkspaceAdminReq. */
function isWorkspaceOwnerReq(req) {
  return req.user?.platform_role === 'platform_admin' || req.businessRole === 'owner';
}

// member 이상 boolean 가드 — 라우트의 인라인 BusinessMember.findOne 패턴 통일용.
// posts.js / docs.js 의 자체 assertMember/assertBusinessAccess 와 동일 로직 + Business.owner_id fallback.
// 사용: if (!(await assertMemberOrAbove(req.user.id, businessId, req.user.platform_role))) return 403;
async function assertMemberOrAbove(userId, businessId, platformRole) {
  if (platformRole === 'platform_admin') return true;
  if (!userId || !businessId) return false;
  const bm = await BusinessMember.findOne({
    where: { user_id: userId, business_id: businessId },
    attributes: ['role'],
  });
  if (bm && (bm.role === 'owner' || bm.role === 'member' || bm.role === 'admin' || bm.role === 'ai')) return true;
  // Fallback: Business.owner_id 직접 매칭 (BusinessMember 자동 생성 누락 케이스 대비)
  const { Business } = require('../models');
  const biz = await Business.findOne({ where: { id: businessId, owner_id: userId }, attributes: ['id'] });
  return !!biz;
}

// ─────────────────────────────────────────────
// Conversation
// ─────────────────────────────────────────────
// ★ 사적 대화방 — 사람을 골라 만든 팀 대화(프로젝트·고객이 붙지 않은 internal/group).
//   **참여자만** 본다 — owner/admin 도(«나만 보기» 문서·일정과 같은 선). platform_admin 은 종전대로.
//   (2026-10-09 보안 점검 2차 D3, Irene «권고대로» · 설계 docs/PRIVATE_CHAT_DESIGN.md · Fable 설계 PASS)
//   정의는 이 함수 하나 — `client_id IS NULL` 이 빠지면 고객이 붙은 internal 방이 «팀은 못 보고 고객만 보는» 거꾸로 닫힘이 된다.
// ★ PlanQ 안내방(channel_type 'platform', 2026-11-04 · docs/PLANQ_GUIDE_ROOM_DESIGN.md §1) — 워크스페이스와 PlanQ 팀의 방.
//   사적 방과 같은 줄에 둔다 → 목록·참여자만·convBroadcast.emitConvWide·내보내기(notPrivateConversation)가 저절로 따라온다.
//   «이 방인가» 판정은 아래 두 개뿐이다. 워크스페이스 사용량·검색·AI 문맥에서 빼는 곳은 이것을 쓴다(가드 --category=platformroom).
const PLATFORM_CHANNEL = 'platform';
const PRIVATE_CHANNELS = ['internal', 'group', PLATFORM_CHANNEL];
function isPlatformConversation(conv) { return !!conv && conv.channel_type === PLATFORM_CHANNEL; }
/** Sequelize where 조각 — Op.and 배열 안에 넣는다(channel_type 은 NULL 일 수 있어 «<>» 하나로 쓰지 않는다). */
function notPlatformConversation() {
  return { [Op.or]: [{ channel_type: null }, { channel_type: { [Op.ne]: PLATFORM_CHANNEL } }] };
}
/** 날 SQL 조각 — 별칭(c 등)을 받는다. */
function notPlatformSql(alias = '') {
  const col = alias ? `${alias}.channel_type` : 'channel_type';
  return `(${col} IS NULL OR ${col} <> '${PLATFORM_CHANNEL}')`;
}
async function isPrivateConversation(conv) {
  if (!conv) return false;
  let c = conv;
  // 칸이 덜 실린 객체(attributes 좁힌 조회)면 다시 읽는다 — 모르면 사적으로 본다(fail-closed).
  if (c.project_id === undefined || c.client_id === undefined || c.channel_type === undefined) {
    c = await Conversation.findByPk(conv.id, { attributes: ['id', 'project_id', 'client_id', 'channel_type'] });
    if (!c) return true;
  }
  return !c.project_id && !c.client_id && PRIVATE_CHANNELS.includes(c.channel_type || 'internal');
}
// ★ 안내방은 사람마다 하나(2026-12-15 docs/GUIDE_ROOM_PER_USER_DESIGN.md · Fable 완료 검증 차단 1) — 읽고 목록에 보이는 사람은
//   **support_rooms.user_id 한 사람**이다. 참여자 행은 보지 않는다: 옛 코드(배포 중 reload 전 창)·실수로 남은 행 하나에
//   «대표·동료에게는 보이지 않아요» 약속이 걸리지 않게. 주인 없는 방(user_id NULL)은 아무에게도 안 열린다(fail-closed).
async function foreignSupportRoomIds(userId, convIds) {
  const ids = (convIds || []).map(Number).filter(Boolean);
  if (!ids.length) return new Set();
  const [rows] = await sequelize.query(
    `SELECT c.id FROM conversations c LEFT JOIN support_rooms sr ON sr.conversation_id = c.id
      WHERE c.id IN (:ids) AND c.channel_type = :ch AND (sr.user_id IS NULL OR sr.user_id <> :u)`,
    { replacements: { ids, ch: PLATFORM_CHANNEL, u: Number(userId) || 0 } });
  return new Set(rows.map((r) => Number(r.id)));
}
async function isSupportRoomOwner(userId, convId) {
  return !(await foreignSupportRoomIds(userId, [convId])).has(Number(convId));
}

async function isConversationParticipant(userId, convId) {
  const p = await ConversationParticipant.findOne({
    where: { conversation_id: convId, user_id: userId }, attributes: ['id'],
  });
  return !!p;
}

/** 멤버(member 역할)는 프로젝트·고객 방도 **참여한 방만** 본다 (2026-11-06 Irene «참여자가 아닌 멤버가 리스트에 그 프로젝트 채팅이 나와» · Fable 설계).
 *  열린 문화(10-15 설계 A)는 owner/admin/platform_admin 에게만 남는다 — 관리자는 안 보이면 참여자 추가·정리를 못 한다.
 *  목록(conversationListWhere)과 접근(canAccessConversation)이 이 한 판정을 같이 쓴다 — 갈라지면 «목록엔 없는데 링크로 열림» 이 된다.
 *  뷰어 행(is_viewer=1, 열어 봄·핀)은 참여가 아니다 — defaultScope 로 세지 않는다. */
function participantOnlyScope(scope) {
  return !!scope?.isMember && !scope.isOwner && !scope.isAdmin && !scope.isPlatformAdmin;
}

async function canAccessConversation(userId, conversation, scope) {
  if (!conversation) return false;
  if (!scope) scope = await getUserScope(userId, conversation.business_id);
  // 안내방 — 주인 한 사람만(참여자 행과 무관 · 위 foreignSupportRoomIds). ★ 플랫폼 관리자 통과보다 먼저 본다(2026-12-16):
  //   관리자가 남의 안내방을 보는 길은 /api/admin/support/* 하나다. 여기서 통과시키면 관리자 계정 Q talk 에 멤버 수만큼 «PlanQ» 방이
  //   뜨고(목록) 메시지 라우트(scope 없이 부름)는 403 이라 열면 에러였다(Irene 12-16 «안내 채팅이 4개 … 에러나서 나오지도 않아»).
  let ch = conversation.channel_type;
  if (ch === undefined) ch = (await Conversation.findByPk(conversation.id, { attributes: ['channel_type'] }))?.channel_type;
  if (ch === PLATFORM_CHANNEL) return isSupportRoomOwner(userId, conversation.id);
  if (scope?.isPlatformAdmin && isMemberOrAbove(scope)) return true;
  if (isMemberOrAbove(scope)) {
    if (scope.isPlatformAdmin) return true;
    if (participantOnlyScope(scope)) return isConversationParticipant(userId, conversation.id);
    // 숨은 프로젝트의 방 — 그 방 참여자(이름 박힌 사람)만(2026-10-16 프로젝트 가시성).
    if (scope.visibleProjectIds !== null) {
      let pid = conversation.project_id;
      if (pid === undefined) pid = (await Conversation.findByPk(conversation.id, { attributes: ['project_id'] }))?.project_id;
      if (pid && !canSeeProject(scope, pid)) return isConversationParticipant(userId, conversation.id);
    }
    if (!(await isPrivateConversation(conversation))) return true;
    return isConversationParticipant(userId, conversation.id);
  }
  if (!scope.isClient) return false;
  // 프로젝트에 걸린 방은 **지금 그 프로젝트의 고객** 이어야 한다(2026-12-24 Fable — 글 읽기 convReadDenied 와 같은 선).
  //   프로젝트에서 뺀 고객은 참여자 행·고객 행이 남아 있어, 이 줄이 없으면 목록·실시간만 열리고 글은 403 이었다.
  let clientPid = conversation.project_id;
  if (clientPid === undefined) clientPid = (await Conversation.findByPk(conversation.id, { attributes: ['project_id'] }))?.project_id;
  //   고객 채널(customer)만 — 내부 방은 참여자 행이 있어도 닫는다(글 읽기의 forbidden_channel 과 같은 선 · 2026-12-24).
  if (clientPid && (ch !== 'customer' || !scope.projectClientProjectIds.map(Number).includes(Number(clientPid)))) return false;
  // Client: participant 또는 client_id 매칭
  const participant = await ConversationParticipant.findOne({
    where: { conversation_id: conversation.id, user_id: userId },
    attributes: ['id'],
  });
  if (participant) return true;
  if (conversation.client_id && scope.clientIds.includes(conversation.client_id)) return true;
  return false;
}

async function conversationListWhere(userId, businessId, scope) {
  if (!scope) scope = await getUserScope(userId, businessId);
  if (isMemberOrAbove(scope)) {
    if (scope.isPlatformAdmin) {
      // 전부 보되 남의 안내방은 뺀다 — canAccessConversation 과 같은 선(내 안내방만). 2026-12-16
      const own = (await sequelize.query(
        'SELECT conversation_id FROM support_rooms WHERE business_id = :b AND user_id = :u',
        { replacements: { b: Number(businessId) || 0, u: Number(userId) || 0 }, type: sequelize.QueryTypes.SELECT },
      )).map((r) => Number(r.conversation_id));
      return {
        business_id: businessId,
        [Op.and]: [{ [Op.or]: [notPlatformConversation(), ...(own.length ? [{ id: { [Op.in]: own } }] : [])] }],
      };
    }
    // 사적 대화방(isPrivateConversation 의 SQL 판)은 내가 참여한 것만 — 그 밖은 종전대로 전부.
    let mine = (await ConversationParticipant.findAll({
      where: { user_id: userId }, attributes: ['conversation_id'],
    })).map((r) => r.conversation_id);
    const foreign = await foreignSupportRoomIds(userId, mine);
    if (foreign.size) mine = mine.filter((id) => !foreign.has(Number(id)));
    if (participantOnlyScope(scope)) {
      return { business_id: businessId, id: { [Op.in]: mine.length ? mine : [-1] } };
    }
    const open = scopedOr(scope, [
      { project_id: { [Op.ne]: null } },
      { client_id: { [Op.ne]: null } },
      { channel_type: { [Op.notIn]: PRIVATE_CHANNELS } },
    ]);
    return {
      business_id: businessId,
      [Op.and]: [{
        [Op.or]: [
          ...open,
          ...(mine.length ? [{ id: { [Op.in]: mine } }] : []),
        ],
      }],
    };
  }
  if (!scope.isClient) return null;

  const partRows = await ConversationParticipant.findAll({
    where: { user_id: userId },
    attributes: ['conversation_id'],
  });
  let partConvIds = partRows.map((r) => r.conversation_id);
  const foreignP = await foreignSupportRoomIds(userId, partConvIds);
  if (foreignP.size) partConvIds = partConvIds.filter((id) => !foreignP.has(Number(id)));

  let clientConvIds = [];
  if (scope.clientIds.length > 0) {
    const rows = await Conversation.findAll({
      where: { business_id: businessId, client_id: { [Op.in]: scope.clientIds } },
      attributes: ['id'],
    });
    clientConvIds = rows.map((c) => c.id);
  }

  const allowed = Array.from(new Set([...partConvIds, ...clientConvIds]));
  if (allowed.length === 0) return { business_id: businessId, id: { [Op.in]: [-1] } };
  // 프로젝트에 걸린 방은 지금 그 프로젝트의 고객이고 고객 채널일 때만 — canAccessConversation 의 고객 갈래와 같은 선(2026-12-24)
  return {
    business_id: businessId, id: { [Op.in]: allowed },
    [Op.and]: [{ [Op.or]: [
      { project_id: null },
      ...(scope.projectClientProjectIds.length ? [{ project_id: { [Op.in]: scope.projectClientProjectIds }, channel_type: 'customer' }] : []),
    ] }],
  };
}

// ─────────────────────────────────────────────
// Task
// ─────────────────────────────────────────────
// 업무 읽기 — **한 곳** (2026-10-12, 문서·일정과 같은 공개 범위·보안등급. docs/TASK_SECURITY_LEVEL_DESIGN.md)
//   Irene: *"문서랑 일정처럼 워크스페이스 특정 멤버 나만보기 등 같은 기능 … 기존 기능 그대로 반영해야지."*
//
//   ① 이름이 박힌 사람 — 작성·담당·요청·컨펌자는 **범위와 무관하게** 본다(일정의 «초대받은 참석자» 와 같은 규칙).
//   ② 멤버 — L3·L4 전부 · L2 는 «특정 멤버»면 지정된 멤버, 아니면 이 업무 프로젝트의 멤버 · L1 은 ①만.
//      owner/admin 은 L2 전부를 보되 남의 L1 은 못 본다(2026-10-09 D2 — 문서·일정·Q info 와 같다).
//   ③ 고객 — 종전 관계(대화 참여·프로젝트 고객)로 닿되, 남의 «나만 보기»(L1)·«특정 멤버»(L2 지정)는 안 보인다
//      (문서 canAccessPost 가 고객에게 L1 을 빼는 것과 같은 선 · 지정 멤버는 «선택한 멤버만» 이 약속이다).
//   보안등급(security_level)은 **멤버에게는** 읽기 축이 아니다. 고객·게스트에게는 관계로 닿는 축에서
//   clientLevelOpen(일반만)을 같이 본다 — 2026-12-01 Irene «기밀은 팀 밖 어디에도 안 나감» (docs/CONFIDENTIAL_TIGHTEN_DESIGN.md §1).
//   이름 박힌 고객(①)은 등급과 무관하게 본다(그 사람을 지정한 행위 — 화면이 경고한다).
//   ★ vlevel 을 안 실은 행(attributes 로 좁혀 읽은 것)은 «나만 보기» 로 본다(fail-closed) — 판정에 넘길 땐 칸을 같이 읽는다.
const TASK_VIS_ATTRS = ['id', 'business_id', 'project_id', 'conversation_id', 'created_by', 'assignee_id',
  'request_by_user_id', 'vlevel', 'target_member_ids', 'security_level'];

function taskTargets(task) {
  const raw = task && task.target_member_ids;
  let arr = raw;
  if (typeof raw === 'string') { try { arr = JSON.parse(raw); } catch (_) { arr = []; } }
  return Array.isArray(arr) ? arr.map(Number).filter(Boolean) : [];
}
function taskVlevel(task) { return (task && task.vlevel) || 'L1'; }

// ─── 고객·게스트에게 «관계로» 열어도 되는 보안등급인가 — 일반만 (한 벌 · 2026-12-01 CONFIDENTIAL_TIGHTEN_DESIGN §1.1) ───
//   칸을 안 실은 행(undefined)은 닫는다(fail-closed · vlevel 과 같은 규칙) — 판정에 넘길 땐 security_level 을 같이 읽는다.
//   ★ 라우트에 `security_level !== 'general'` 을 새로 쓰지 말고 이 함수/상수를 쓴다.
function clientLevelOpen(row) {
  if (!row || row.security_level === undefined) return false;
  return row.security_level === null || row.security_level === 'general';
}
const CLIENT_LEVEL_WHERE = Object.freeze({ security_level: 'general' });   // 목록용 같은 술어(세 표 모두 NOT NULL DEFAULT 'general')

/** 고객·게스트가 «관계로» 닿아도 되는가 — 범위 L3·L4·프로젝트 L2(지정 멤버 아님) ∧ 보안등급 일반. */
function taskOpenToRelation(task) {
  if (!clientLevelOpen(task)) return false;
  const v = taskVlevel(task);
  if (v === 'L3' || v === 'L4') return true;
  return v === 'L2' && taskTargets(task).length === 0;
}

// 목록 쿼리 모양의 같은 술어 조각 — literal 은 표 이름을 붙인다(include 가 늘면 ambiguous 500 — CLAUDE.md 캘린더 교훈).
const TARGETS_EMPTY_SQL = '(`Task`.`target_member_ids` IS NULL OR JSON_LENGTH(`Task`.`target_member_ids`) = 0)';
function taskRelationOpenWhere() {
  return {
    [Op.and]: [
      { ...CLIENT_LEVEL_WHERE },
      { [Op.or]: [
        { vlevel: { [Op.in]: ['L3', 'L4'] } },
        { [Op.and]: [{ vlevel: 'L2' }, sequelize.literal(TARGETS_EMPTY_SQL)] },
      ] },
    ],
  };
}

// ─── «이름 박힌 사람» — 한 벌(2026-10-27 참조자, Fable 설계 판정) ───
// 담당자·작성자·요청자·컨펌자·참조자. 볼 권한(canAccessTask ①·taskParticipantOr)과 실시간 청중
// (taskRoom.viewerIds · emitTask 숨은 프로젝트 named)이 **이 함수들만** 부른다 — 손으로 복사하면
// «보이는데 실시간이 안 옴»(또는 그 반대)이 생긴다. 검토 라운드(review_policy·pendingReviews)는 여기 쓰지 않는다.
async function namedTaskUserIds(task) {
  const ids = new Set([task.created_by, task.assignee_id, task.request_by_user_id].filter(Boolean).map(Number));
  const [revs, wats] = await Promise.all([
    TaskReviewer.findAll({ where: { task_id: task.id }, attributes: ['user_id'] }),
    TaskWatcher.findAll({ where: { task_id: task.id }, attributes: ['user_id'] }),
  ]);
  for (const r of revs) ids.add(Number(r.user_id));
  for (const w of wats) ids.add(Number(w.user_id));
  return ids;
}

async function isNamedOnTask(userId, task) {
  const uid = Number(userId);
  if (task.assignee_id === uid || task.created_by === uid || task.request_by_user_id === uid) return true;
  const [reviewer, watcher] = await Promise.all([
    TaskReviewer.findOne({ where: { task_id: task.id, user_id: uid }, attributes: ['id'] }),
    TaskWatcher.findOne({ where: { task_id: task.id, user_id: uid }, attributes: ['id'] }),
  ]);
  return !!(reviewer || watcher);
}

async function canAccessTask(userId, task, scope) {
  if (!task) return false;
  if (!scope) scope = await getUserScope(userId, task.business_id);
  if (scope.isPlatformAdmin) return true;
  const uid = Number(userId);
  const memberish = isMemberOrAbove(scope);
  if (!memberish && !scope.isClient) return false;

  // ① 이름이 박힌 사람(참조자 포함) — 고객의 이름은 그 프로젝트에 붙어 있는 동안만 유효하다(2026-12-25 D98 · services/clientTaskReach)
  if (await isNamedOnTask(uid, task) && (memberish || await require('../services/clientTaskReach').nameStillValid(scope, task.project_id))) return true;

  const v = taskVlevel(task);
  if (memberish) {
    // 숨은 프로젝트의 업무 — 이름이 박힌 사람(위 ①)만(2026-10-16 프로젝트 가시성).
    if (task.project_id === undefined && scope.visibleProjectIds !== null) return false;   // 칸을 안 실었으면 fail-closed
    if (!canSeeProject(scope, task.project_id)) return false;
    // ② 멤버
    if (v === 'L3' || v === 'L4') return true;
    if (v !== 'L2') return false;                       // L1 — 이름이 박힌 사람만(owner/admin 도)
    const targets = taskTargets(task);
    // ★ 2026-12-15 ADMIN_VISIBILITY — «특정 멤버» 는 대표·관리자에게도 명단 밖이면 닫힌다(대표 ∧ 볼 사람 0명만 예외).
    if (targets.length) {
      if (targets.includes(uid)) return true;
      return (scope.isOwner || scope.isAdmin) && adminListFallback(scope, task.business_id, task.created_by, targets);
    }
    if (scope.isOwner || scope.isAdmin) return true;
    return !!task.project_id && (scope.projectMemberIds || []).includes(task.project_id);
  }

  // ③ 고객 — 관계로 닿는 축
  if (!taskOpenToRelation(task)) return false;
  if (task.conversation_id) {
    const part = await ConversationParticipant.findOne({
      where: { conversation_id: task.conversation_id, user_id: uid },
      attributes: ['id'],
    });
    // 참여자 행은 프로젝트에서 빼거나 고객을 보관해도 남는다 — 지금 그 방을 볼 수 있을 때만(2026-12-24 D97)
    if (part && await canAccessConversation(uid, await Conversation.findByPk(task.conversation_id), scope)) return true;
  }
  if (task.project_id && scope.projectClientProjectIds.includes(task.project_id)) return true;
  return false;
}

/** 이름이 박힌 사람 조건(목록용). */
async function taskParticipantOr(userId) {
  const uid = Number(userId);
  const [reviewerRows, watcherRows] = await Promise.all([
    TaskReviewer.findAll({ where: { user_id: uid }, attributes: ['task_id'] }),
    TaskWatcher.findAll({ where: { user_id: uid }, attributes: ['task_id'] }),
  ]);
  const or = [{ assignee_id: uid }, { created_by: uid }, { request_by_user_id: uid }];
  const namedIds = [...reviewerRows, ...watcherRows].map((r) => r.task_id);
  if (namedIds.length) or.push({ id: { [Op.in]: namedIds } });
  return or;
}

// 반환: where 조각(business_id 포함) · null = 볼 수 있는 것 없음. 조건은 전부 Op.and 안 — 호출부가 최상위 키를 덧붙여도 안 덮인다.
async function taskListWhere(userId, businessId, scope) {
  if (!scope) scope = await getUserScope(userId, businessId);
  if (scope.isPlatformAdmin) return { business_id: businessId };
  const uid = Number(userId);
  const memberish = isMemberOrAbove(scope);
  if (!memberish && !scope.isClient) return null;

  const or = await taskParticipantOr(uid);
  if (memberish) {
    const rest = [{ vlevel: { [Op.in]: ['L3', 'L4'] } }];
    if (scope.isOwner || scope.isAdmin) {
      // 명단 없는 L2 전부 + 명단 있는 L2 는 명단에 듦 ∨ 대표 ∧ 볼 사람 0명(2026-12-15 ADMIN_VISIBILITY)
      rest.push({ [Op.and]: [{ vlevel: 'L2' }, sequelize.literal(TARGETS_EMPTY_SQL)] });
      rest.push(sequelize.literal(listRowsForAdminSql(scope, 'Task', 'created_by')));
    } else {
      // «특정 멤버» — 표 이름을 붙인다(위 TARGETS_EMPTY_SQL 와 같은 이유). uid 는 정수로 강제했다.
      rest.push(sequelize.literal(`(\`Task\`.\`vlevel\` = 'L2' AND JSON_CONTAINS(\`Task\`.\`target_member_ids\`, '${uid}'))`));
      const pids = scope.projectMemberIds || [];
      if (pids.length) rest.push({ [Op.and]: [{ vlevel: 'L2', project_id: { [Op.in]: pids } }, sequelize.literal(TARGETS_EMPTY_SQL)] });
    }
    // 이름이 박힌 사람(or) 밖의 조건만 프로젝트 가시성으로 감싼다(2026-10-16).
    or.push(...scopedOr(scope, rest));
    return { business_id: businessId, [Op.and]: [{ [Op.or]: or }] };
  }

  // 고객 — 이름 박힌 업무는 붙어 있는 프로젝트만(D98) · 관계로 닿는 축은 taskRelationOpenWhere 를 같이 건다
  const named = { [Op.and]: [{ [Op.or]: or.splice(0) }, await require('../services/clientTaskReach').nameValidWhere(scope)] };
  or.push(named);
  const partRows = await ConversationParticipant.findAll({ where: { user_id: uid }, attributes: ['conversation_id'] });
  // 참여자 행이 남았어도 지금 볼 수 있는 방만(canAccessTask ③ 과 같은 선 — 2026-12-24 D97)
  const convWhere = partRows.length ? await conversationListWhere(uid, businessId, scope) : null;
  const convIds = convWhere ? (await Conversation.findAll({
    where: { [Op.and]: [convWhere, { id: { [Op.in]: partRows.map((r) => r.conversation_id) } }] }, attributes: ['id'], raw: true,
  })).map((r) => r.id) : [];
  const rel = [];
  if (convIds.length > 0) rel.push({ conversation_id: { [Op.in]: convIds } });
  if (scope.projectClientProjectIds.length > 0) rel.push({ project_id: { [Op.in]: scope.projectClientProjectIds } });
  if (rel.length) or.push({ [Op.and]: [{ [Op.or]: rel }, taskRelationOpenWhere()] });
  return { business_id: businessId, [Op.and]: [{ [Op.or]: or }] };
}

/** 고객이 «프로젝트 업무 목록» 처럼 이미 프로젝트로 좁힌 목록에 붙이는 조건 — 이름이 박힌 사람 ∨ 관계 공개 범위. */
async function clientTaskVisibleWhere(userId) {
  const or = await taskParticipantOr(userId);
  or.push(taskRelationOpenWhere());
  return { [Op.or]: or };
}

// ─────────────────────────────────────────────
// assertAssignable — D2-b (#66) 외부 파트너 담당자/컨펌자 배정 게이트키퍼 (보안민감)
//
// 업무 assignee / reviewer 로 지정 가능한 대상인지 검증. 단일 진실 원천.
//   - 워크스페이스 멤버(owner/member/admin + AI Cue) → 모든 업무 배정 가능 (기존 열린 문화 유지)
//   - 외부 파트너(active Client + user 계정) → 그 업무의 project 에 참여 중일 때만 (B중간 결정)
//   - 그 외 user_id (타 워크스페이스·유령 계정) → 차단 (기존 검증 부재 취약점 동시 차단)
//   - project 없는 업무 → 외부인 배정 불가 (격리 스코프 근거 없음)
//
// 격리는 taskListWhere(배정 업무만 조회) + serializeTaskForClient(내부 공수·AI·internal 댓글 차단)
// 가 그대로 책임. 이 함수는 "배정 시점" 게이트만 담당.
//
// 반환: { ok: boolean, kind?: 'member'|'client', clientIds?: number[], reason?: string }
//   reason ∈ not_workspace_user | external_requires_project | external_not_in_project
// ─────────────────────────────────────────────
async function assertAssignable(targetUserId, businessId, projectId) {
  if (!targetUserId || !businessId) return { ok: false, reason: 'not_workspace_user' };
  const targetScope = await getUserScope(Number(targetUserId), Number(businessId));
  // 멤버(AI Cue 포함) — 워크스페이스 전체 업무 배정 가능
  // 서버 AI(Cue 가 아닌 AI 멤버 — 상황판 연결 계정)는 담당자가 될 수 없다(아무도 안 하는 업무가 된다 · Fable FIX-4)
  if (targetScope.isAi && await require('../services/agent_oauth/service').isSystemAiMember(Number(targetUserId), Number(businessId))) {
    return { ok: false, reason: 'not_assignable' };
  }
  if (isMemberOrAbove(targetScope) || targetScope.isAi) return { ok: true, kind: 'member' };
  // 외부 파트너 — active client 이어야 하고, 그 프로젝트 참여자여야 함
  if (!targetScope.isClient) return { ok: false, reason: 'not_workspace_user' };
  const pid = Number(projectId);
  if (!pid) return { ok: false, reason: 'external_requires_project' };
  // (a) contact_user_id 로 프로젝트 참여 (getUserScope 가 이미 수집)
  // (b) client_id 로 프로젝트 참여 (ProjectClient.client_id 링크 — contact_user_id 미설정 케이스)
  //   두 갈래 다 clientTaskReach 한 벌 — «지금 지정할 수 있는 사람만 이름이 유효하다»
  if (await require('../services/clientTaskReach').nameStillValid(targetScope, pid)) {
    return { ok: true, kind: 'client', clientIds: targetScope.clientIds };
  }
  return { ok: false, reason: 'external_not_in_project' };
}

// ─────────────────────────────────────────────
// Project
// ─────────────────────────────────────────────
async function canAccessProject(userId, project, scope) {
  if (!project) return false;
  if (!scope) scope = await getUserScope(userId, project.business_id);
  if (isMemberOrAbove(scope) || scope.isAi) return canSeeProject(scope, project.id);
  if (!scope.isClient) return false;
  return scope.projectClientProjectIds.includes(project.id);
}

// ─────────────────────────────────────────────
// File / Folder
// ─────────────────────────────────────────────
async function fileListWhere(userId, businessId, scope) {
  if (!scope) scope = await getUserScope(userId, businessId);
  if (isMemberOrAbove(scope)) return { business_id: businessId };
  if (!scope.isClient) return null;

  const orConds = [{ uploader_id: userId }];
  if (scope.projectClientProjectIds.length > 0) {
    orConds.push({ project_id: { [Op.in]: scope.projectClientProjectIds } });
  }
  return { business_id: businessId, [Op.or]: orConds };
}

// ─────────────────────────────────────────────
// Invoice
// ─────────────────────────────────────────────
//
// 운영 #274 — **고객에게 보이면 안 되는 청구서**의 단일 원천.
//   여태 client 분기에 status 조건이 아예 없어서, 로그인 고객이 **발행 전 draft** 를
//   목록·상세·PDF 로 그대로 볼 수 있었다. 공개 결제 페이지는 draft 를 404 로 막는데
//   (routes/invoices.js) 로그인 경로만 뚫려 있었다 — 확정 전 금액·항목이 실시간 노출.
//
//   ★ 조건을 여기 한 곳에만 둔다. 목록(invoiceListWhere)과 상세(canAccessInvoice)가
//     같은 술어를 쓰지 않으면 "목록엔 없는데 URL 로 열면 보이는" 상태가 된다.
//   ★ member/owner 분기는 건드리지 않는다 — draft 는 그들이 만드는 것이다.
//   ★ 보낸 적 있는 canceled 는 **남긴다**(고객이 이미 받아본 청구서가 흔적 없이 사라지면
//     "그 청구서 어떻게 됐냐" 는 문의가 된다). 한 번도 안 보낸 canceled 만 감춘다.
const CLIENT_HIDDEN_INVOICE_STATUSES = ['draft'];

// ★ 조건을 **심볼 키(Op.and) 안에** 넣는다. 평범한 `status:` 키로 두면 라우트가
//   `where.status = req.query.status` 로 대입하는 순간 통째로 덮여 `?status=draft` 로 우회된다
//   (Fable 게이트 실측 유출). 접근 제어 술어는 사용자 필터가 **지울 수 없는 자리**에 있어야 한다.
function clientVisibleInvoiceCond() {
  return {
    [Op.and]: [
      { status: { [Op.notIn]: CLIENT_HIDDEN_INVOICE_STATUSES } },
      { [Op.not]: { status: 'canceled', sent_at: null } },
    ],
  };
}

/** 인스턴스 하나가 고객에게 보여도 되는지 — where 조건과 같은 규칙의 JS 판정. */
function isInvoiceVisibleToClient(invoice) {
  if (!invoice) return false;
  if (CLIENT_HIDDEN_INVOICE_STATUSES.includes(invoice.status)) return false;
  if (invoice.status === 'canceled' && !invoice.sent_at) return false;
  return true;
}

async function invoiceListWhere(userId, businessId, scope) {
  if (!scope) scope = await getUserScope(userId, businessId);
  if (isMemberOrAbove(scope)) return { business_id: businessId };
  if (!scope.isClient) return null;
  if (scope.clientIds.length === 0) return { business_id: businessId, id: { [Op.in]: [-1] } };
  return {
    business_id: businessId,
    client_id: { [Op.in]: scope.clientIds },
    ...clientVisibleInvoiceCond(),
  };
}

// ─────────────────────────────────────────────
// CalendarEvent — 가시성 where 단일 원천
//
// 여태 이 규칙은 routes/calendar.js 안에만 인라인으로 있었다. 그래서 Cue 컨텍스트 빌더가
// 캘린더를 business_id 만으로 긁으면서 남의 개인(L1) 일정까지 LLM 프롬프트에 넣고 있었다.
// 사람 라우트와 AI 가 같은 규칙을 쓰도록 추출한다.
//
//   client        — 본인이 attendee 인 business event 만 (PERMISSION_MATRIX §7)
//   owner/admin   — 전체
//   member        — 본인 생성 / L3 / L4 / L2(참여 프로젝트 또는 target_member_ids) / legacy
//   scope 없음    — fail-closed: L3·L4 (워크스페이스 공개분) 만
//
// 반환: where 조각 (business_id 포함). null = 볼 수 있는 것 없음.
// ─────────────────────────────────────────────
/**
 * 이 사람이 **참석자로 초대된** 일정 id (이 워크스페이스).
 *
 * ★ 2026-09-21 — 참석자 판정은 여기 한 곳이다. 목록(calendarListWhere)·상세(canSeeEventAsAttendee)가
 *   같이 부른다. Irene: *"참석으로 넣은 사람이 플랜큐에서도 캘린더에 안뜬대."*
 *   여태 멤버 규칙에는 «참석자» 가 없어 L1·L2 일정에 초대돼도 목록에 없고 상세는 403 이었다.
 *   고객 규칙은 `user_id` 로만 찾았는데 고객 참석자는 **`client_id` 로 저장된다**(event_actions) —
 *   그래서 초대받은 고객에게도 한 번도 안 보였다.
 */
async function attendedEventIds(userId, businessId) {
  const uid = parseInt(userId, 10);
  const myClientIds = (await Client.findAll({
    where: { business_id: businessId, user_id: uid }, attributes: ['id'],
  })).map((c) => c.id);
  const or = [{ user_id: uid }];
  if (myClientIds.length) or.push({ client_id: { [Op.in]: myClientIds } });
  const rows = await CalendarEventAttendee.findAll({ where: { [Op.or]: or }, attributes: ['event_id'] });
  return [...new Set(rows.map((a) => a.event_id))];
}

async function calendarListWhere(userId, businessId, scope) {
  if (!scope) scope = await getUserScope(userId, businessId);
  const uid = parseInt(userId, 10);

  if (scope?.isClient) {
    const ids = await attendedEventIds(uid, businessId);
    if (ids.length === 0) return null;
    return { business_id: businessId, id: { [Op.in]: ids }, visibility: 'business' };
  }

  // ★ owner/admin 도 남의 «나만 보기»(L1·옛 personal) 일정은 못 본다 — 문서·파일 L1 과 같은 규칙
  //   (2026-10-09 보안 점검 2차 D2, Irene «권고대로»). «지정 멤버» L2 도 명단 밖이면 닫힌다(2026-12-15 ADMIN_VISIBILITY). 그 밖은 전부 본다.
  //   초대받은 일정은 공개 범위와 무관하게 보인다(아래 멤버 규칙과 같다).
  if (scope?.isPlatformAdmin) return { business_id: businessId };
  const isAdmin = scope?.isOwner || scope?.isAdmin;
  if (isAdmin) {
    const attendedA = await attendedEventIds(uid, businessId);
    return {
      business_id: businessId,
      [Op.and]: [{
        [Op.or]: [
          { created_by: uid },
          ...(attendedA.length ? [{ id: { [Op.in]: attendedA } }] : []),
          { vlevel: { [Op.in]: ['L3', 'L4'] } },
          // L2 — 명단 없는 것 전부 + 명단 있는 것은 명단에 듦 ∨ 대표 ∧ 볼 사람 0명(2026-12-15 ADMIN_VISIBILITY)
          { [Op.and]: [{ vlevel: 'L2' }, sequelize.literal(`NOT ${hasListSql('CalendarEvent')}`)] },
          sequelize.literal(listRowsForAdminSql(scope, 'CalendarEvent', 'created_by')),
          { vlevel: null, visibility: { [Op.ne]: 'personal' } },
        ],
      }],
    };
  }

  if (!scope || !isMemberOrAbove(scope)) {
    // 스코프를 모르면 개인·팀 일정은 절대 흘리지 않는다 (fail-closed)
    return { business_id: businessId, vlevel: { [Op.in]: ['L3', 'L4'] } };
  }

  // ★ 이 워크스페이스 프로젝트만 — getUserScope 가 business 로 좁혀 둔 값(옛 코드는 전 워크스페이스 ProjectMember 를 읽었다).
  const myProjectIds = scope.projectMemberIds || [];
  const attended = await attendedEventIds(uid, businessId);

  return {
    business_id: businessId,
    [Op.and]: [{
      [Op.or]: [
        { created_by: uid },
        // 초대받은 일정은 공개 범위와 무관하게 보인다 — 초대가 곧 공유다(구글 캘린더와 같다)
        ...(attended.length ? [{ id: { [Op.in]: attended } }] : []),
        // 그 밖은 보이는 프로젝트의 일정만(2026-10-16 프로젝트 가시성 — 이름 박힌 사람 = 만든 사람·초대받은 사람)
        ...scopedOr(scope, [
        { vlevel: 'L3' },
        { vlevel: 'L4' },
        // 프로젝트 L2 는 명단이 없을 때만 — 명단이 있으면 명단이 이긴다(문서·파일과 같은 선, 2026-12-15 ADMIN_VISIBILITY · Fable 비차단 1)
        { [Op.and]: [{ vlevel: 'L2', project_id: { [Op.in]: myProjectIds.length > 0 ? myProjectIds : [0] } }, sequelize.literal(`NOT ${hasListSql('CalendarEvent')}`)] },
        // ★ 2026-09-21 — 표 이름을 붙인다. 일정 조회가 미팅자료(File·Post) 를 JOIN 하면서(#411) 두 표에도
        //   `vlevel` 이 있어 **"Column 'vlevel' in where clause is ambiguous"** — owner/admin 이 아닌 멤버의
        //   캘린더 목록이 통째로 500 이었다(운영 2026-09-21 29회). literal 은 Sequelize 가 표 이름을 못 붙인다.
        sequelize.literal(`\`CalendarEvent\`.\`vlevel\`='L2' AND JSON_CONTAINS(\`CalendarEvent\`.\`target_member_ids\`, '${uid}')`),
        // legacy fallback (vlevel NULL) — 옛 visibility 기반
        { vlevel: null, visibility: 'business' },
        ]),
        { vlevel: null, visibility: 'personal', created_by: uid },
      ],
    }],
  };
}

/**
 * 워크스페이스 **지정 수신자** id 를 실제 소속 멤버로만 좁힌다.
 *
 * Fable 게이트 2026-09-05 F1 실측: 캘린더 일정의 `target_member_ids` 는 클라이언트가 준 정수를
 * 그대로 저장했고(쓰기 두 곳), 알림 크론도 소속을 안 봤다. 그래서 **다른 워크스페이스 사용자에게
 * 일정 제목·장소가 인박스·메일·푸시로 나갔다**(user 15 는 biz 3 전용인데 biz 5 알림 수신 확인).
 * 정수 id 는 추측 가능하므로 "몰라서 못 넣는다" 는 방어가 아니다.
 *
 * 쓰는 쪽과 보내는 쪽이 **같은 함수**를 지나야 한다 — 한쪽만 고치면 옛 행이 그대로 새고,
 * 술어를 베껴 두면 반드시 갈라진다(memory feedback_comment_lies_predicate_drifts).
 *
 * @returns {Promise<number[]>} 입력 순서를 지킨, 중복 없는 소속 멤버 id 배열
 */
async function filterWorkspaceMemberIds(businessId, ids, opts = {}) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(Boolean))];
  if (wanted.length === 0) return [];
  const rows = await BusinessMember.findAll({
    where: {
      business_id: businessId,
      user_id: { [Op.in]: wanted },
      // 해제된 멤버십은 소속이 아니다 — getUserScope 와 같은 조건.
      removed_at: null,
      // Cue(ai) 는 사람이 아니다 — 알림을 받을 인박스가 없다.
      role: { [Op.ne]: 'ai' },
    },
    attributes: ['user_id'],
    transaction: opts.transaction,
  });
  const allowed = new Set(rows.map((r) => r.user_id));

  // ★ owner 는 BusinessMember 행 **없이** businesses.owner_id 로만 owner 인 경우가 있다
  //   (운영 #14/#36 — getUserScope 가 같은 fallback 을 갖는다). 이 갈래를 빠뜨리면
  //   일정 생성자인 owner 가 걸러져 **알림이 통째로 안 나간다** — 조용히 0건이 되는 실패다.
  const missing = wanted.filter((id) => !allowed.has(id));
  if (missing.length > 0) {
    const biz = await Business.findByPk(businessId, { attributes: ['owner_id'], transaction: opts.transaction });
    if (biz?.owner_id && missing.includes(biz.owner_id)) allowed.add(biz.owner_id);
  }

  return wanted.filter((id) => allowed.has(id));
}

async function canAccessInvoice(userId, invoice, scope) {
  if (!invoice) return false;
  if (!scope) scope = await getUserScope(userId, invoice.business_id);
  if (isMemberOrAbove(scope)) return true;
  if (!scope.isClient) return false;
  // #274 — 목록과 **같은 술어**. 여기가 빠지면 "목록엔 없는데 URL 로는 열리는" 상태가 된다.
  if (!isInvoiceVisibleToClient(invoice)) return false;
  return scope.clientIds.includes(invoice.client_id);
}

// ─────────────────────────────────────────────
// Post (Q docs / 문서)
// ─────────────────────────────────────────────
async function postListWhere(userId, businessId, scope) {
  if (!scope) scope = await getUserScope(userId, businessId);
  if (isMemberOrAbove(scope)) return { business_id: businessId };
  if (!scope.isClient) return null;
  if (scope.projectClientProjectIds.length === 0) {
    return { business_id: businessId, id: { [Op.in]: [-1] } };
  }
  // ★ 남의 «나만 보기»(L1)는 고객에게도 안 보인다(2026-09-27 점검 — 프로젝트 문서를 나만 보기로 바꿔도
  //   소속이 유지되어(posts.js visibility) 그 프로젝트 고객이 열 수 있었다). 상세·목록이 같은 조건.
  //   ★ 조건은 전부 `Op.and` 안에 둔다 — 호출부가 `where.project_id = ?` 로 필터를 덧붙이면 최상위 키는
  //     **덮어써진다.** 실제로 고객이 `?project_id=남의프로젝트` 를 넣으면 제한이 사라져 그 목록이 나왔다.
  return {
    business_id: businessId,
    [Op.and]: [
      { project_id: { [Op.in]: scope.projectClientProjectIds } },
      { [Op.or]: [{ vlevel: { [Op.ne]: 'L1' } }, { vlevel: null }, { author_id: userId }] },
      // «특정 멤버»(L2 + 명단)는 그 프로젝트 고객에게도 닫힌다 — 파일과 같은 선(2027-01-02 Fable)
      { [Op.or]: [sequelize.literal(`NOT ${hasListSql('Post')}`), { author_id: userId }] },
      // 보안등급 일반만 — 자기가 쓴 글은 예외(2026-12-01 CONFIDENTIAL_TIGHTEN_DESIGN §1.2)
      { [Op.or]: [{ ...CLIENT_LEVEL_WHERE }, { author_id: userId }] },
    ],
  };
}

async function canAccessPost(userId, post, scope) {
  if (!post) return false;
  if (!scope) scope = await getUserScope(userId, post.business_id);
  if (isMemberOrAbove(scope)) return true;
  if (!scope.isClient) return false;
  if (post.vlevel === 'L1' && post.author_id !== userId) return false;   // 목록과 같은 조건
  if (post.vlevel === 'L2' && post.author_id !== userId && normIdList(post.target_member_ids).length > 0) return false;   // «특정 멤버» — 목록과 같은 조건
  if (post.author_id !== userId && !clientLevelOpen(post)) return false;   // 보안등급 일반만(자기 글 제외) — 목록과 같은 조건
  if (post.project_id && scope.projectClientProjectIds.includes(post.project_id)) return true;
  return false;
}

// ─────────────────────────────────────────────
// Document (routes/docs.js) — 고객 판정 한 벌(2026-12-01 CONFIDENTIAL_TIGHTEN_DESIGN §1.2)
//   본인 고객사(client_id) ∨ 참여 프로젝트 고객 ∧ 보안등급 일반. 목록·상세·PDF·DOCX 네 곳이 이 둘만 부른다.
// ─────────────────────────────────────────────
function canClientReadDocument(scope, doc) {
  if (!scope || !scope.isClient || !doc) return false;
  const okClient = !!doc.client_id && (scope.clientIds || []).includes(doc.client_id);
  const okProject = !!doc.project_id && (scope.projectClientProjectIds || []).includes(doc.project_id);
  return (okClient || okProject) && clientLevelOpen(doc);
}
/** 고객 목록 조건 — null = 0건. Op.and 안에 두어 호출부가 덧붙이는 최상위 키에 안 덮이게. */
function clientDocumentWhere(scope) {
  const orConds = [];
  if ((scope.clientIds || []).length > 0) orConds.push({ client_id: { [Op.in]: scope.clientIds } });
  if ((scope.projectClientProjectIds || []).length > 0) orConds.push({ project_id: { [Op.in]: scope.projectClientProjectIds } });
  if (orConds.length === 0) return null;
  return { [Op.and]: [{ [Op.or]: orConds }, { ...CLIENT_LEVEL_WHERE }] };
}

// ─────────────────────────────────────────────
// 4단계 Visibility (사이클 N+9, 2026-05-11) — VISIBILITY_VOCABULARY.md 옵션 A
//   L1=개인(uploader/author 본인만), L2=팀(프로젝트 멤버), L3=워크스페이스, L4=외부(share_token)
//   files / posts / kb_documents 에 적용. Task / Conversation 등 협업 자산은 별도 정책.
//
//   기존 헬퍼 (canAccessFile/Post, fileListWhere/postListWhere) 는 "열린 문화" 유지.
//   신규 헬퍼는 "ByLevel" suffix — 단계적 도입 (라우트 별로 교체).
// ─────────────────────────────────────────────

// File — N+74 vlevel 컬럼 우선 (legacy visibility 도 fallback). Post 와 동일 정책.
//   L1=uploader / L2=project_id 또는 target_member_ids / L3=workspace / L4=workspace member + share_token
// ★ 열람 요청 승인(services/accessGrants)은 술어가 거절한 뒤에만 본다 — 그 사람·그 항목 하나·L2 일 때만(2026-11-25).
/** 파일 «특정 멤버» 명단 — JSON 칸이 문자열로 올 때도 숫자 배열로. 판정·색인이 같이 쓴다. */
function fileMemberList(file) {
  let t = file && file.target_member_ids;
  if (typeof t === 'string') { try { t = JSON.parse(t); } catch (_) { t = null; } }
  return Array.isArray(t) ? t.map(Number).filter(Number.isFinite) : [];
}
// ─────────────────────────────────────────────
// «특정 멤버»(L2 + 명단) — **대표·관리자에게도 닫힌다** (2026-12-15, Irene «멤버설정과 나만보기 해놓으면 그 멤버만 보고 나만보는 걸로»
//   · Fable 설계 DESIGN-READY · docs/ADMIN_VISIBILITY_DESIGN.md). 파일·문서·Q info·일정·업무 다섯이 같은 선:
//   명단에 든 사람 + 올린(만든) 사람만. 대표·관리자도 명단 밖이면 멤버처럼 잠긴 제목 + «열람 요청».
//   예외 ① 서명·확인 요청이 살아 있는 문서 — 회사 기록이라 대표·관리자 열람(signatureOpenToAdmins).
//   예외 ② 볼 수 있는 활성 직원이 0명(올린 사람·명단 전원이 나감) — **대표만**(listOrphan*). 나만 보기(L1)에는 넓히지 않는다
//          (회사가 개인 범위 자료를 가져가는 규칙은 약관에 먼저 있어야 한다 — memberHandover 의 L1 시행일과 같은 이유).
// ─────────────────────────────────────────────
const LIST_STAFF_ROLES = ['owner', 'admin', 'member'];
function normIdList(t) {
  if (typeof t === 'string') { try { t = JSON.parse(t); } catch (_) { t = null; } }
  return Array.isArray(t) ? t.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
}
/** 단건 — 올린 사람 ∪ 명단에 활성 직원이 한 명도 없는가. */
async function isListOrphan(businessId, ownerId, list) {
  const ids = [...new Set([Number(ownerId), ...normIdList(list)].filter((n) => Number.isInteger(n) && n > 0))];
  if (!ids.length) return true;
  const n = await BusinessMember.count({ where: { business_id: businessId, user_id: { [Op.in]: ids }, role: { [Op.in]: LIST_STAFF_ROLES } } });
  return n === 0;
}
/** 목록 — 위 단건의 SQL 판. table = 모델 별칭(File·Post·KbDocument·CalendarEvent·Task), ownerCol = 올린(만든) 사람 칸. */
function listOrphanSql(table, ownerCol) {
  return `NOT EXISTS (SELECT 1 FROM business_members bm_lo WHERE bm_lo.business_id = \`${table}\`.\`business_id\``
    + ` AND bm_lo.removed_at IS NULL AND bm_lo.user_id IS NOT NULL AND bm_lo.role IN ('owner','admin','member')`
    + ` AND (bm_lo.user_id = \`${table}\`.\`${ownerCol}\` OR JSON_CONTAINS(\`${table}\`.\`target_member_ids\`, CAST(bm_lo.user_id AS JSON))))`;
}
/** 명단이 있는 L2 인가(SQL) — table 별칭. legacy visibility 칸이 있는 파일은 IFNULL 로. */
function hasListSql(table, levelExpr) {
  const lv = levelExpr || `\`${table}\`.\`vlevel\``;
  return `(${lv} <=> 'L2' AND \`${table}\`.\`target_member_ids\` IS NOT NULL AND JSON_LENGTH(\`${table}\`.\`target_member_ids\`) > 0)`;
}
/** 명단 있는 L2 를 대표·관리자가 볼 때의 조건(목록) — 명단에 듦 ∨ (대표 ∧ 볼 사람 0명) ∨ extra(문서 서명). */
function listRowsForAdminSql(scope, table, ownerCol, levelExpr, extraSql) {
  const uid = Number(scope.userId);
  const parts = [`JSON_CONTAINS(\`${table}\`.\`target_member_ids\`, '${uid}')`];
  if (scope.isOwner) parts.push(listOrphanSql(table, ownerCol));
  if (extraSql) parts.push(extraSql);
  return `(${hasListSql(table, levelExpr)} AND (${parts.join(' OR ')}))`;
}
const SIGNATURE_ACTIVE_SQL_STATUSES = "('pending','sent','viewed','signed')";   // signatureCore.SIGNATURE_ACTIVE_STATUSES 와 같은 값
function postSignatureActiveSql() {
  return `EXISTS (SELECT 1 FROM signature_requests sr_lo WHERE sr_lo.entity_type = 'post' AND sr_lo.entity_id = \`Post\`.\`id\` AND sr_lo.status IN ${SIGNATURE_ACTIVE_SQL_STATUSES})`;
}
/** 명단 밖 대표·관리자 단건 판정 — 대표 ∧ 볼 사람 0명이면 true. (서명 예외는 문서 술어가 따로 본다.) */
async function adminListFallback(scope, businessId, ownerId, list) {
  if (!scope.isOwner) return false;
  return isListOrphan(businessId, ownerId, list);
}

/** «특정 멤버» 명단이 없는 파일만 — 명단 밖 표면(고객·무인증 게스트 링크)의 목록 조건 한 벌(2026-11-27 Fable 게이트 FAIL: 게스트 링크가 명단 파일을 냈다). */
function fileNotMemberListedLiteral() {
  return sequelize.literal("NOT (IFNULL(`File`.`vlevel`, `File`.`visibility`) <=> 'L2' AND `File`.`target_member_ids` IS NOT NULL AND JSON_LENGTH(`File`.`target_member_ids`) > 0)");
}
async function canAccessFileByLevel(userId, file, scope) {
  if (!file) return false;
  if (!scope) scope = await getUserScope(userId, file.business_id);
  if (await fileLevelAllows(userId, file, scope)) return true;
  return require('../services/accessGrants').hasGrant(scope, 'file', file);
}
async function fileLevelAllows(userId, file, scope) {
  // ★ «고른 사람만» 메일함 첨부 — 맨 앞(올린 사람 = 대표 지름길보다 먼저 · 순서가 계약, docs/MAIL_VIEWER_LIST_DESIGN.md §4.3)
  if (!(await require('../services/mailViewers').canViewMailFile(file.id, userId))) return false;
  if (scope.isPlatformAdmin) return true;
  // 본인 업로드 무조건 OK
  if (file.uploader_id === userId) return true;
  // N+74 — vlevel 신컬럼 우선, legacy visibility fallback
  const v = file.vlevel || file.visibility;
  if (v === 'L1') return false;
  // admin(N+21) 은 owner 급 전권 — 모든 분기에서 owner 와 동일 취급 (Post 헬퍼 동일 패턴)
  const fullView = scope.isOwner || scope.isAdmin;
  // ★ «특정 멤버»(L2 + 명단)는 **명단이 이긴다** — 프로젝트 소속이 있어도 프로젝트 멤버십은 보지 않는다(2026-11-27 Fable 설계 B).
  //   이름 박힌 사람 규칙이라 숨은 프로젝트 판정보다 먼저 본다. 고객은 명단에 들 수 없다(clientFileReadable 도 뺀다).
  if (v === 'L2') {
    const list = fileMemberList(file);
    // 명단에 든 사람만 — 대표·관리자도 명단 밖이면 닫힌다(2026-12-15 ADMIN_VISIBILITY). 예외: 볼 사람 0명이면 대표.
    if (list.length > 0) {
      if (scope.isClient) return false;
      if (list.includes(Number(userId))) return true;
      return fullView && adminListFallback(scope, file.business_id, file.uploader_id, list);
    }
  }
  // 숨은 프로젝트의 파일 — 올린 사람만(2026-10-16 프로젝트 가시성)
  if (!canSeeProject(scope, file.project_id)) return false;
  // 회사 메일 첨부 — Q mail 메뉴를 숨긴 멤버에게는 닫는다(읽을 수 있는 자리에 이미 붙어 있으면 연다 · 2027-01-01). 판정 services/mailAttachmentFiles 한 곳.
  if (!fullView && scope.isMember && !(await require('../services/mailAttachmentFiles').mailGateOk(file.business_id, { id: userId }, file.id))) return false;
  // L4 도 워크스페이스 멤버는 보여야 (N+72 fix)
  if (v === 'L4') return fullView || scope.isMember;
  if (v === 'L3') return fullView || scope.isMember;
  if (v === 'L2') {
    if (file.project_id) {
      return (scope.projectMemberIds || []).includes(file.project_id) || fullView;
    }
    return fullView || scope.isMember;   // 청중 없는 L2(#378) — 명단 있는 L2 는 위에서 끝났다
  }
  return fullView || scope.isMember;
}

// 고객(Client)이 볼 수 있는 파일 — 목록(fileListWhereByLevel)과 내려받기(canDownloadFile)가 같이 쓰는 **한 벌**.
//   내가 참여 고객인 프로젝트 파일 중 남의 «나만 보기»(L1)가 아니고 보안등급 일반인 것 + 내가 올린 것.
//   ★ 2026-10-29 Irene «고객화면에 우리가 올린 파일이 안나와» — 내려받기는 이 규칙으로 열렸는데 목록에는 고객 분기가
//     없어 «내가 올린 것» 만 보였다(dev 실측: 프로젝트 35 의 L2 파일 9건 → 고객 목록 0건).
//   ★ 보안등급 internal·confidential 은 고객에게 닫는다 — 고객은 바깥 사람이다(Q info 고객 술어 kbClientReadableWhere 와 같은 선).
function clientFileReadable(scope, file) {
  if (!file || !scope || !scope.isClient) return false;
  if (file.uploader_id === scope.userId) return true;
  const lv = file.vlevel || file.visibility;
  if (lv === 'L1') return false;
  if ((file.security_level || 'general') !== 'general') return false;
  if (lv === 'L2' && fileMemberList(file).length > 0) return false;   // 명단 있는 L2 — 고객은 명단에 없다(2026-11-27)
  return !!file.project_id && (scope.projectClientProjectIds || []).includes(file.project_id);
}
function clientFileListWhere(scope) {
  const pids = scope.projectClientProjectIds || [];
  const conds = [{ uploader_id: scope.userId }];
  if (pids.length > 0) {
    conds.push({
      [Op.and]: [
        { project_id: { [Op.in]: pids } },
        { security_level: 'general' },
        { [Op.or]: [
          { vlevel: { [Op.ne]: 'L1' } },
          { vlevel: null, visibility: { [Op.ne]: 'L1' } },
          { vlevel: null, visibility: null },
        ] },
        // 명단 있는 L2 는 고객에게 안 보인다(단건 clientFileReadable 과 같은 선 · 2026-11-27)
        fileNotMemberListedLiteral(),
      ],
    });
  }
  return { business_id: scope.businessId, [Op.or]: conds };
}

function fileListWhereByLevel(scope) {
  // ★ «고른 사람만» 메일함 첨부는 그 메일함을 볼 수 있는 사람만 — 모든 갈래 앞에 한 겹(단건 fileLevelAllows 와 같은 선)
  const w = fileListWhereByLevelInner(scope);
  const gate = sequelize.literal(require('../services/mailViewers').attachmentGateSql(scope.userId, '`File`', scope.businessId));
  return { ...w, [Op.and]: [...(w[Op.and] || []), gate] };
}
function fileListWhereByLevelInner(scope) {
  if (scope.isPlatformAdmin) return { business_id: scope.businessId };
  if (scope.isClient) return clientFileListWhere(scope);
  const fullView = scope.isOwner || scope.isAdmin;  // admin(N+21) = owner 급 가시성
  const conds = [];
  // ★ 내가 올린 파일은 등급과 무관하게 나에게 보인다 (#378).
  //   문서 술어는 이미 그렇다 — `canAccessPostByLevel` 의 `post.author_id === userId → true`.
  //   그런데 파일은 uploader 조건이 **L1 에만** 걸려 있어, "볼 사람이 정해지지 않은 L2"
  //   (project_id NULL · target_member_ids 없음) 파일은 **올린 본인조차 못 봤다.**
  //   같은 어휘를 쓰는 두 술어가 갈라져 있던 것이고, 그래서 문서는 보이는데 그 첨부만
  //   사라지는 상태가 나왔다(운영 post 77). 프론트에서 우회하지 않고 여기서 맞춘다.
  //   ※ 노출이 넓어지지 않는다 — 대상은 **자기가 올린 파일**뿐이다.
  const mineF = { uploader_id: scope.userId };
  if (fullView || scope.isMember) {
    // L3 / L4 / legacy null — 워크스페이스 멤버는 모두 OK
    conds.push({ vlevel: 'L3' });
    conds.push({ vlevel: 'L4' });
    // ★ legacy visibility 는 vlevel 미마이그레이션(null)일 때만 권위 — vlevel 이 우선 컬럼.
    //   (보안 fix: vlevel='L1' 개인파일인데 옛 visibility='L3' 이면 L3 조건에 걸려 전 멤버 노출되던 누출 차단)
    conds.push({ vlevel: null, visibility: 'L3' });
    conds.push({ vlevel: null, visibility: 'L4' });
    conds.push({ vlevel: null, visibility: null });
    // ★ "청중 없는 L2"(프로젝트도 대상 멤버도 없는 L2) — **문서 술어와 같게** 워크스페이스 전체다.
    //   `canAccessPostByLevel` 의 L2 분기 마지막 줄이 `return fullView || scope.isMember` 이고,
    //   파일 **단건** 검사(`canAccessFileByLevel`)도 같은 폴백을 갖는다. 목록만 이 분기가 없어서
    //   "직접 링크로는 열리는데 목록에는 없는" 파일이 생겼다 — 세 술어를 여기서 맞춘다.
    //   ★ 컬럼에 **모델 자격을 반드시 붙인다**. 자격 없이 쓰면 folder(FileFolder) 조인이 있는
    //     쿼리에서 `project_id` 가 양쪽에 있어 "Column 'project_id' in where clause is ambiguous"
    //     로 **전체 파일 페이지·프로젝트 파일 탭이 통째로 500** 이 된다(Fable 실측).
    //     조인 없는 표면만 재면 멀쩡해 보인다 — 술어를 고치면 호출처 전수를 표면별로 재야 한다.
    conds.push(sequelize.literal(
      "`File`.`vlevel` = 'L2' AND `File`.`project_id` IS NULL "
      + "AND (`File`.`target_member_ids` IS NULL OR JSON_LENGTH(`File`.`target_member_ids`) = 0)"));
  }
  if (fullView) {
    // 명단 없는 L2 전부 + 명단 있는 L2 는 명단에 들었거나(아래 memberListF 와 같은 뜻) 대표 ∧ 볼 사람 0명(2026-12-15 ADMIN_VISIBILITY).
    conds.push({ [Op.and]: [{ vlevel: 'L2' }, sequelize.literal(`NOT ${hasListSql('File', "IFNULL(`File`.`vlevel`, `File`.`visibility`)")}`)] });
    conds.push({ [Op.and]: [{ vlevel: null, visibility: 'L2' }, sequelize.literal(`NOT ${hasListSql('File', "IFNULL(`File`.`vlevel`, `File`.`visibility`)")}`)] });
  } else {
    // L2 — project_id 매칭 OR target_member_ids 안 본인 포함
    // ★ 프로젝트 L2 는 «명단 없음» 일 때만 프로젝트 멤버에게 — 명단이 있으면 명단이 이긴다(2026-11-27 Fable 설계 B · 단건 fileLevelAllows 와 같은 선).
    const noList = sequelize.literal("(`File`.`target_member_ids` IS NULL OR JSON_LENGTH(`File`.`target_member_ids`) = 0)");
    if ((scope.projectMemberIds || []).length > 0) {
      conds.push({ [Op.and]: [{ vlevel: 'L2', project_id: { [Op.in]: scope.projectMemberIds } }, noList] });
      conds.push({ [Op.and]: [{ vlevel: null, visibility: 'L2', project_id: { [Op.in]: scope.projectMemberIds } }, noList] });
    }
  }
  // N+74 — L2-members (target_member_ids JSON contains userId). MySQL JSON_CONTAINS 사용.
  //   자격 부여 — 위와 같은 이유(조인 시 ambiguous). 여태 안 터진 것은 운이 좋았을 뿐이다.
  //   ★ 이름 박힌 사람이라 프로젝트 범위(scopedOr) **밖**에 둔다 — 숨은 프로젝트 소속이어도 명단에 들면 본다(단건과 같은 순서, 2026-11-27).
  //   ★ 2026-12-15 — 대표·관리자도 이 조건으로만 명단 파일을 본다(+ 대표 ∧ 볼 사람 0명).
  const memberListF = [sequelize.literal(fullView
    ? listRowsForAdminSql(scope, 'File', 'uploader_id', "IFNULL(`File`.`vlevel`, `File`.`visibility`)")
    : `\`File\`.\`vlevel\` = 'L2' AND JSON_CONTAINS(\`File\`.\`target_member_ids\`, '${Number(scope.userId)}')`)];
  // 올린 사람 밖의 조건은 보이는 프로젝트로 감싼다(2026-10-16) — `File` 자격은 where 키라 Sequelize 가 붙인다.
  const fconds = [mineF, ...memberListF, ...scopedOr(scope, conds)];
  // 열람 요청 승인 — 그 사람·그 항목(L2)만. 프로젝트 범위로 감싸지 않는다(승인이 곧 «이름 박힌 사람» 이다).
  const grant = require('../services/accessGrants').grantListCond(scope, 'file');
  if (grant) fconds.push(grant);
  return { business_id: scope.businessId, [Op.or]: fconds };
}

// Post (vlevel) — 동일 패턴
// ★ 열람 요청 승인(services/accessGrants)은 술어가 거절한 뒤에만 본다 — 파일과 같은 규칙(2026-11-25).
async function canAccessPostByLevel(userId, post, scope) {
  if (!post) return false;
  if (!scope) scope = await getUserScope(userId, post.business_id);
  if (await postLevelAllows(userId, post, scope)) return true;
  return require('../services/accessGrants').hasGrant(scope, 'post', post);
}
async function postLevelAllows(userId, post, scope) {
  if (scope.isPlatformAdmin) return true;
  // 본인 작성 무조건 OK
  if (post.author_id === userId) return true;
  // 숨은 프로젝트의 문서 — 작성자만(2026-10-16 프로젝트 가시성)
  if (!canSeeProject(scope, post.project_id)) return false;
  const v = post.vlevel;
  // L1 — 본인만 (위에서 처리)
  if (v === 'L1') return false;
  // L4 — 외부 공개 = 워크스페이스 멤버 + share_token 으로 외부도 OK (raw 인증 사용자는 멤버여야)
  // N+72 fix: L4 면서 워크스페이스 멤버면 OK (옛 false 회귀 — "삭제됨" 표시 원인)
  // admin(N+21) 은 owner 급 전권 — 모든 분기에서 owner 와 동일 취급
  const fullView = scope.isOwner || scope.isAdmin;
  if (v === 'L4') return fullView || scope.isMember;
  // L3 — 워크스페이스 전체
  if (v === 'L3') return fullView || scope.isMember;
  // L2 — «특정 멤버»(명단) 먼저: **명단이 이긴다**(파일과 같은 순서 · 2026-12-15 ADMIN_VISIBILITY — 프로젝트 연결은 보는 사람을 넓히지 않는다).
  //   대표·관리자도 명단 밖이면 닫힌다. 예외: 서명·확인 요청이 살아 있는 문서(회사 기록) · 대표 ∧ 볼 사람 0명.
  if (v === 'L2') {
    const targetIds = normIdList(post.target_member_ids);
    if (targetIds.length > 0) {
      if (targetIds.includes(Number(userId))) return true;
      if (!fullView) return false;
      if ((await require('../services/signatureCore').signatureVisibilityFloor(post)).floor) return true;
      return adminListFallback(scope, post.business_id, post.author_id, targetIds);
    }
    if (post.project_id) {
      return (scope.projectMemberIds || []).includes(post.project_id) || fullView;
    }
    // 옛 L2 (target 없음) — workspace fallback
    return fullView || scope.isMember;
  }
  // vlevel NULL legacy fallback
  return fullView || scope.isMember;
}

function postListWhereByLevel(scope) {
  if (scope.isPlatformAdmin) return { business_id: scope.businessId };
  const conds = [];
  conds.push({ vlevel: 'L1', author_id: scope.userId });
  // 작성자 본인 글은 vlevel 무관 항상 노출 (KB uploaded_by 패턴) — member 가 프로젝트 멤버 아니어도 자기 L2 문서 보임 (운영 #13·#18 fix)
  conds.push({ author_id: scope.userId });
  // admin(N+21) 은 owner 급 전권 — owner 와 동일 가시성
  const fullView = scope.isOwner || scope.isAdmin;
  if (fullView || scope.isMember) {
    conds.push({ vlevel: 'L3' });
    conds.push({ vlevel: 'L4' });  // N+72 fix — L4 도 워크스페이스 멤버 보여야
    conds.push({ vlevel: null });
  }
  // ★ 2026-12-15 ADMIN_VISIBILITY — 명단이 있으면 명단이 이긴다(프로젝트·대표·관리자 모두). 단건 postLevelAllows 와 같은 선.
  const noListP = sequelize.literal(`NOT ${hasListSql('Post')}`);
  if (fullView) {
    conds.push({ [Op.and]: [{ vlevel: 'L2' }, noListP] });
    // 명단 있는 L2 — 명단에 듦 ∨ 서명·확인 요청 살아 있음(회사 기록) ∨ 대표 ∧ 볼 사람 0명
    conds.push(sequelize.literal(listRowsForAdminSql(scope, 'Post', 'author_id', null, postSignatureActiveSql())));
  } else {
    if ((scope.projectMemberIds || []).length > 0) {
      conds.push({ [Op.and]: [{ vlevel: 'L2', project_id: { [Op.in]: scope.projectMemberIds } }, noListP] });
    }
    // N+74 — L2-members (target_member_ids JSON 에 본인 포함)
    conds.push(sequelize.literal(`\`Post\`.\`vlevel\` = 'L2' AND JSON_CONTAINS(\`Post\`.\`target_member_ids\`, '${Number(scope.userId)}')`));
  }
  // 작성자 본인(앞 두 줄) 밖은 보이는 프로젝트로 감싼다(2026-10-16 프로젝트 가시성)
  const pconds = [...conds.slice(0, 2), ...scopedOr(scope, conds.slice(2))];
  // 열람 요청 승인 — 그 사람·그 문서(L2)만(services/accessGrants · 파일과 같은 규칙).
  const grant = require('../services/accessGrants').grantListCond(scope, 'post');
  if (grant) pconds.push(grant);
  return { business_id: scope.businessId, [Op.or]: pconds };
}

// KbDocument(Q info) 읽기 — **한 벌**(2026-09-27). 목록·상세·공유 발급·통합검색·Cue 가 모두 이 두 함수를 쓴다.
//   전에는 세 벌이었다: 목록(routes/kb.js 인라인, vlevel 기준) · 상세(인라인, 다른 옛 매핑) · 여기(scope 기준 —
//   vlevel 을 안 봐서 L2 «지정 멤버» 문서를 Cue 가 비대상자에게 보여 줬다). 화면이 쓰는 **목록 규칙을 정본**으로 옮겼다.
//   규칙: 본인 업로드 · owner/admin · L3/L4 → 보임. L1 → 본인만. L2 → 프로젝트형은 그 프로젝트 멤버, 지정형은 지정된 멤버.
//         vlevel 이 없는 옛 자료 → scope: workspace(read_policy='all')·client 는 멤버, project 는 그 프로젝트 멤버, private 는 본인.
//   고객(client) 은 종전 그대로 — 자기 고객 건(scope 'client' · client_id)만.
async function canAccessKbDocumentByLevel(userId, doc, scope) {
  if (!doc) return false;
  if (!scope) scope = await getUserScope(userId, doc.business_id);
  if (scope.isPlatformAdmin) return true;
  if (doc.uploaded_by === userId) return true;
  if (scope.isClient && !scope.isMember && !scope.isOwner && !scope.isAdmin) {
    return canClientReadKb(doc, scope.clientIds);
  }
  // ★ owner/admin 도 남의 «나만 보기»(L1·옛 private)는 못 본다 — 문서·파일 L1 과 같은 규칙(2026-10-09 D2).
  //   그 밖은 종전대로 전부 본다.
  //   ★ 2026-12-15 ADMIN_VISIBILITY — «특정 멤버»(L2 명단) 도 명단 밖이면 닫힌다(대표 ∧ 볼 사람 0명만 예외).
  if (scope.isOwner || scope.isAdmin) {
    if (isPrivateKb(doc)) return false;
    if (doc.vlevel === 'L2' && doc.scope !== 'project') {
      const targets = normIdList(doc.target_member_ids);
      if (targets.length > 0 && !targets.includes(Number(userId))) return adminListFallback(scope, doc.business_id, doc.uploaded_by, targets);
    }
    return true;
  }
  if (!scope.isMember) return false;
  // 숨은 프로젝트의 자료 — 올린 사람만(2026-10-16 프로젝트 가시성)
  if (!canSeeProject(scope, doc.project_id)) return false;
  const myProjects = scope.projectMemberIds || [];
  const v = doc.vlevel;
  if (v === 'L3' || v === 'L4') return true;
  if (v === 'L1') return false;
  if (v === 'L2') {
    if (doc.scope === 'project') return !!doc.project_id && myProjects.includes(doc.project_id);
    const targets = Array.isArray(doc.target_member_ids) ? doc.target_member_ids.map(Number) : [];
    return targets.includes(Number(userId));
  }
  // 옛 자료(vlevel 없음)
  if (doc.scope === 'workspace') return doc.read_policy === 'all' || doc.read_policy == null;
  if (doc.scope === 'client') return true;
  if (doc.scope === 'project') return !!doc.project_id && myProjects.includes(doc.project_id);
  return false;   // private
}

// 고객이 읽을 수 있는 Q info — **한 벌**(2026-10-16, Fable 판정 A). 고객 직접 열람과 Cue 고객 자동답변 재료가 같은 술어.
//   Irene: «보안단위가 전체워크스페이스여도 고객에게는 안보이는 거 맞지? 고객은 연결된 곳만 보이는 거야.»
//   = 그 고객에 연결된 자료(scope 'client' · client_id 또는 client_ids) ∧ 보안등급 일반.
//   워크스페이스·프로젝트 범위 자료는 «팀» 자료라 고객 연결 프로젝트여도 빠진다. 고객에게 답할 재료는 고정 FAQ 로 넣는다.
//   ★ 2026-10-23 (Fable 설계 docs/CLIENT_QINFO_VIEW_DESIGN.md ①) — 공개 범위도 본다: L4(전체 공개) 또는 옛 자료(vlevel 없음)만.
//     옛 단일 PATCH 가 scope 만 바꿀 수 있어 «scope client + L1 나만 보기» 행이 생길 수 있다 — 그건 고객에게 안 간다.
function canClientReadKb(doc, clientIds) {
  if (!doc || doc.scope !== 'client') return false;
  if ((doc.security_level || 'general') !== 'general') return false;
  if (doc.vlevel != null && doc.vlevel !== 'L4') return false;
  const mine = (clientIds || []).map(Number);
  if (doc.client_id != null && mine.includes(Number(doc.client_id))) return true;
  const multi = Array.isArray(doc.client_ids) ? doc.client_ids.map(Number) : [];
  return multi.some((id) => mine.includes(id));
}

function kbClientReadableWhere(businessId, clientIds) {
  const ids = (clientIds || []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return { business_id: businessId, id: -1 };   // 연결된 고객이 없으면 0건
  return {
    business_id: businessId,
    scope: 'client',
    security_level: 'general',
    [Op.and]: [{ [Op.or]: [{ vlevel: 'L4' }, { vlevel: null }] }],
    [Op.or]: [
      { client_id: { [Op.in]: ids } },
      // 숫자만 들어가므로 literal 안전
      ...ids.map((id) => sequelize.literal(`JSON_CONTAINS(\`KbDocument\`.\`client_ids\`, '${id}')`)),
    ],
  };
}

// 남의 것이면 owner/admin 에게도 닫히는 Q info — «나만 보기»(L1) · 옛 개인 자료(vlevel 없음 + scope private).
function isPrivateKb(doc) {
  return doc.vlevel === 'L1' || (doc.vlevel == null && doc.scope === 'private');
}

function kbDocumentsListWhereByLevel(scope) {
  if (scope.isPlatformAdmin) return { business_id: scope.businessId };
  if (scope.isOwner || scope.isAdmin) {
    // 위 isPrivateKb 의 SQL 판 — 본인 것 + 그 밖 전부(남의 L1·옛 private 제외).
    return {
      business_id: scope.businessId,
      [Op.or]: [
        { uploaded_by: Number(scope.userId) },
        { vlevel: { [Op.in]: ['L3', 'L4'] } },
        // L2 — 명단 없는 것(프로젝트형 포함) 전부 + 명단 있는 것은 명단에 듦 ∨ 대표 ∧ 볼 사람 0명(2026-12-15 ADMIN_VISIBILITY)
        { [Op.and]: [{ vlevel: 'L2' }, sequelize.literal(`(\`KbDocument\`.\`scope\` = 'project' OR NOT ${hasListSql('KbDocument')})`)] },
        sequelize.literal(`(\`KbDocument\`.\`scope\` <> 'project' AND ${listRowsForAdminSql(scope, 'KbDocument', 'uploaded_by')})`),
        { vlevel: null, scope: { [Op.ne]: 'private' } },
      ],
    };
  }
  const uid = Number(scope.userId);
  const conds = [{ uploaded_by: uid }];
  const kbRest = [];
  if (scope.isMember) {
    const myProjects = (scope.projectMemberIds || []).length ? scope.projectMemberIds : [0];
    kbRest.push(
      { vlevel: 'L3' },
      { vlevel: 'L4' },
      { vlevel: 'L2', scope: 'project', project_id: { [Op.in]: myProjects } },
      // L2 지정 멤버 — user_id 는 숫자라 SQL injection 안전.
      sequelize.literal(`vlevel = 'L2' AND scope <> 'project' AND JSON_CONTAINS(target_member_ids, '${uid}')`),
      { vlevel: null, scope: 'workspace', read_policy: { [Op.or]: ['all', null] } },
      { vlevel: null, scope: 'client' },
      { vlevel: null, scope: 'project', project_id: { [Op.in]: myProjects } },
    );
    conds.push(...scopedOr(scope, kbRest));   // 보이는 프로젝트로 감싼다(2026-10-16)
  } else if (scope.isClient && (scope.clientIds || []).length > 0) {
    // 고객 — canClientReadKb 의 SQL 판(같은 술어)
    const { business_id: _b, ...clientWhere } = kbClientReadableWhere(scope.businessId, scope.clientIds);
    conds.push(clientWhere);
  }
  return { business_id: scope.businessId, [Op.or]: conds };
}

// ─────────────────────────────────────────────
// 미들웨어: req.scope 주입 + 워크스페이스 접근 확인
// 사용법:
//   router.get('/:businessId', authenticateToken, attachWorkspaceScope(), handler);
//   router.post('/:businessId', authenticateToken, attachWorkspaceScope({ memberOnly: true }), handler);
//
// 주입되는 필드:
//   req.scope         — getUserScope() 결과
//   req.businessRole  — 'owner' | 'member' | 'client' | 'admin'
//   req.businessMember — { role, business_id, user_id } (member/owner 일 때만, client 면 null)
// ─────────────────────────────────────────────
// N+69 — opts.platformAdminAs: 옛 checkBusinessAccess 호환용. platform_admin 의 businessRole
//        을 'owner' 로 강제 (기본은 'admin'). 옛 라우트가 `businessRole === 'owner'` 검사 시 호환.
function attachWorkspaceScope(opts = {}) {
  const allowClient = opts.memberOnly !== true;
  const platformAdminAs = opts.platformAdminAs;  // 'owner' | 'admin' | undefined
  return async function attachScope(req, res, next) {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }
      const rawBizId =
        req.params.businessId || req.body?.business_id || req.query?.business_id;
      // 번호는 엄격히(`6e3`·`6.5` 는 400) — 판정(Number)과 처리부(parseInt)가 다른 워크스페이스로 읽던 것(2026-12-19 Fable 3차 FAIL)
      const businessId = require('../services/platformRole').strictBusinessId(rawBizId);
      if (!businessId || Number.isNaN(businessId)) {
        return res.status(400).json({ success: false, message: 'Business ID required' });
      }
      // 계정 삭제로 soft-delete 된 워크스페이스 차단 — 전 워크스페이스 접근의 단일 관문(ACCOUNT_DELETION_DESIGN 🔴A).
      //   platform_admin 은 복구/감사 목적으로 통과(deleted_at 무시). 현재 노출 경로는 없으나(soft-delete 대상이
      //   owner 도 탈퇴한 데이터-0 솔로) 범용 워크스페이스 삭제 도입 대비 심층방어.
      const realRole = require('../services/platformRole').realPlatformRole(req);
      if (realRole !== 'platform_admin') {
        const bizRow = await Business.findByPk(businessId, { attributes: ['id', 'deleted_at'] });
        if (bizRow && bizRow.deleted_at) {
          return res.status(404).json({ success: false, message: 'Workspace not found', code: 'workspace_deleted', business_id: businessId });
        }
      }
      // 실제 역할로 묻는다 — 첫 겹이 요청 동안 내린 역할이어도 «들어가 있지 않은 워크스페이스» 통과는 둘째 겹이 다시 가른다.
      const scope = await getUserScope(req.user.id, businessId, realRole);
      // platformAdminAs 옵션 적용 (옛 호환)
      if (platformAdminAs && scope.isPlatformAdmin) {
        scope.businessRole = platformAdminAs;
      }
      const allowed =
        scope.isPlatformAdmin ||
        scope.isOwner ||
        scope.isAdmin ||        // N+21 admin — owner 급 워크스페이스 접근 (재무 owner_only 는 라우트별 assertInvoiceMutationOwner 로 별도 차단)
        scope.isMember ||
        (allowClient && scope.isClient);
      if (!allowed) {
        return res.status(403).json({ success: false, message: 'No access to this business' });
      }
      req.scope = scope;
      req.businessId = businessId;  // 옛 checkBusinessAccess 호환
      req.businessRole = scope.businessRole;
      if (scope.isOwner || scope.isMember || scope.isAdmin) {
        req.businessMember = { role: scope.businessRole, business_id: businessId, user_id: req.user.id };
      } else {
        req.businessMember = null;
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/** 이 사람이 이 파일을 **내려받을 수 있는가**.
 *
 *  ★ 2026-09-20 — 원래 `routes/files.js` 안의 지역 함수였다. 드래그 아웃이 출처별(채팅·업무)로
 *    넓어지면서 그 술어를 다른 곳에서도 불러야 했고, 라우트 안에 있으면 **복사할 수밖에 없다**.
 *    복사하면 고객(Client) 분기처럼 한쪽에만 있는 규칙이 조용히 사라진다. 그래서 여기로 옮겼다.
 *  고객은 자기 참여 프로젝트 파일 또는 본인이 올린 것만. 그 외에는 등급 판정을 따른다. */
// ★ 밖으로 내보내는 문(공개 링크 발급·끊기 · Drive 편집 열기 · 공용 공유 · 폴더 링크 포함)은 **원래 권한**만 본다 —
//   열람 요청 승인(services/accessGrants)은 «그 사람이 그 항목을 읽는다» 까지다. 승인받은 사람이 링크를 뽑거나
//   Drive writer 를 받으면 «읽기» 가 «공유» 로 넓어진다(2026-11-25 Fable 완료 검증 FAIL 차단 1 · 실측 200).
//   넓히는 일은 승인자가 공개 범위 화면에서 직접 한다.
async function canShareFile(scope, userId, file) {
  if (!file) return false;
  if (scope && scope.isClient) return canDownloadFile(scope, userId, file);   // 고객 판정은 원래 승인 영향이 없다
  if (!scope) scope = await getUserScope(userId, file.business_id);
  return fileLevelAllows(userId, file, scope);
}
async function canDownloadFile(scope, userId, file) {
  if (!file) return false;
  if (scope && scope.isClient) {
    if (!(await require('../services/mailViewers').canViewMailFile(file.id, userId))) return false;   // «고른 사람만» 메일함 첨부
    // ★ 남의 «나만 보기»(L1)는 내 프로젝트 파일이어도 안 된다 — 비공개로 올린 본문 이미지(inline=private)가
    //   L1 + project_id 로 저장돼 그 프로젝트 고객이 받을 수 있었다(2026-09-27 점검). 판정은 목록과 같은 clientFileReadable.
    if (file.uploader_id === userId) return true;
    return clientFileReadable(scope, file);
  }
  return await canAccessFileByLevel(userId, file, scope);
}

module.exports = {
  fileMemberList,
  isListOrphan,
  adminListFallback,
  normIdList,
  fileNotMemberListedLiteral,
  isWorkspaceAdmin,
  isWorkspaceOwnerReq, isWorkspaceAdminReq,
  getUserScope,
  assertWorkspaceAccess,
  assertMemberOrAbove,
  isMemberOrAbove,
  attachWorkspaceScope,
  canAccessConversation,
  isPrivateConversation,
  isSupportRoomOwner,
  foreignSupportRoomIds,
  participantOnlyScope,
  PLATFORM_CHANNEL,
  PRIVATE_CHANNELS,
  isPlatformConversation,
  notPlatformConversation,
  notPlatformSql,
  isConversationParticipant,
  canDownloadFile,
  conversationListWhere,
  canAccessTask,
  namedTaskUserIds,
  isNamedOnTask,
  clientTaskVisibleWhere,
  taskOpenToRelation,
  taskRelationOpenWhere,
  clientLevelOpen,
  CLIENT_LEVEL_WHERE,
  hasListSql,
  canClientReadDocument,
  clientDocumentWhere,
  TASK_VIS_ATTRS,
  taskListWhere,
  assertAssignable,
  canAccessProject,
  canSeeProject,        // 2026-10-16 프로젝트 가시성 — 한 곳
  userCanSeeProject,
  hiddenProjectAudience,
  projectScopeWhere,
  fileListWhere,
  invoiceListWhere,
  isInvoiceVisibleToClient,   // #274 — PDF·정정·증빙 등 다른 소비처가 같은 술어를 쓰게
  calendarListWhere,
  attendedEventIds,
  filterWorkspaceMemberIds,
  canAccessInvoice,
  postListWhere,
  canAccessPost,
  // 사이클 N+9 — 4단계 Visibility 옵션 A
  canAccessFileByLevel,
  canShareFile,
  fileLevelAllows,
  fileListWhereByLevel,
  canAccessPostByLevel,
  postLevelAllows,
  postListWhereByLevel,
  canAccessKbDocumentByLevel,
  kbDocumentsListWhereByLevel,
  canClientReadKb,
  kbClientReadableWhere,
};
