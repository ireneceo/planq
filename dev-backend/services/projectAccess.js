// 프로젝트 접근 판정 — **단일 술어.**
//
// ★ 왜 서비스로 나왔나 (2026-09-10): 이 함수는 `routes/projects.js` 안 지역 선언이었고
//   그 파일에서만 64곳이 부른다. 새 라우트(일정 일괄 수정)가 같은 판정을 필요로 하는데
//   export 가 없어 **손으로 다시 쓸 수밖에 없는** 상태였다 — 그렇게 하면 소유권·권한 검사가
//   새 문에만 빠지거나 갈라진다(memory feedback_new_door_must_reuse_sibling_checks).
//   함수를 여기로 옮기고 routes/projects.js 는 import 만 한다. 호출부 64곳은 무변경.
//
// 반환: `{ project, role }` 또는 `{ error: { code, message } }`
//   role — 'owner' | 'admin' | 'member' | 'client'
//   ★ 'client'(프로젝트 참여 고객)는 **읽기만** 하는 자리다. 쓰기 라우트는 반드시
//     `if (role === 'client') return 403` 을 따로 건다 — 이 함수는 "들어올 수 있는가" 만 답한다.
const { Project, BusinessMember } = require('../models');

// ★ 해제된 멤버십(removed_at)은 멤버가 아니다 — getUserScope 와 같은 조건(2026-10-16).
async function requireBusinessMember(userId, businessId) {
  return BusinessMember.findOne({ where: { user_id: userId, business_id: businessId, removed_at: null } });
}

async function loadProjectOrForbidden(projectId, userId) {
  const project = await Project.findByPk(projectId);
  if (!project) return { error: { code: 404, message: 'project_not_found' } };
  // 워크스페이스 멤버 여부 (owner/admin/member)
  const bm = await requireBusinessMember(userId, project.business_id);
  if (bm) {
    // 멤버·Cue 는 참여 ∪ 전체 공개 프로젝트만(2026-10-16 — docs/MEMBER_PROJECT_SCOPE_DESIGN.md).
    //   판정은 access_scope.canSeeProject 한 곳. owner/admin 은 visibleProjectIds=null 이라 그대로 통과.
    if (bm.role === 'member' || bm.role === 'ai') {
      const { getUserScope, canSeeProject } = require('../middleware/access_scope');
      const scope = await getUserScope(userId, project.business_id);
      if (!canSeeProject(scope, project.id)) return { error: { code: 403, message: 'not_project_member' } };
    }
    return { project, role: bm.role };
  }
  // 또는 프로젝트 참여 고객
  //   보관된 고객은 연결 줄이 남아 있어도 닫힌다(2026-12-24 D97 — services/clientAccess.liveProjectLinks 한 벌)
  const [pc] = await require('./clientAccess').liveProjectLinks({ userId, projectId: project.id });
  if (pc) return { project, role: 'client' };
  return { error: { code: 403, message: 'not_project_member' } };
}

// 고객 링크의 주소를 주고·끊는 것은 그 방을 볼 수 있는 사람만 — 대화방 문(routes/guest_admin.js)과 같은 판정(2027-01-01).
//   프로젝트는 워크스페이스에 열려 있어도 고객 방은 참여자만 본다. 방이 없는 링크(«보기 전용» project_view)는 프로젝트 접근으로 충분하다.
async function visibleGuestLinks(links, businessId, userId) {
  const ids = [...new Set(links.map((l) => l.conversation_id).filter(Boolean))];
  if (!ids.length) return links;
  const { getUserScope, canAccessConversation } = require('../middleware/access_scope');
  const scope = await getUserScope(userId, businessId);
  const open = new Set();
  // platformroom-exempt: 링크가 가리키는 방을 id 로만 찾는다(세지 않는다)
  for (const c of await require('../models').Conversation.findAll({ where: { id: ids, business_id: businessId } })) if (await canAccessConversation(userId, c, scope)) open.add(c.id);
  return links.filter((l) => !l.conversation_id || open.has(l.conversation_id));
}

// 이 사람이 이 워크스페이스에서 볼 수 있는 프로젝트 id — 프로젝트 목록(GET /api/projects)과 **같은 술어 한 벌**.
//   멤버 이상: access_scope.projectScopeWhere(owner/admin 은 제한 없음) · 고객: project_clients.contact_user_id = 나.
//   돌려주는 것: { where, isMember } — where 는 Project.findAll 에 그대로 쓴다(business_id 포함).
//   ★ 직접 정렬 PUT 이 받은 id 를 이 집합으로 좁힌다(넓히는 인자 금지 — 2026-10-23).
async function visibleProjectWhere(userId, businessId, platformRole) {
  const { Op } = require('sequelize');
  const bm = await requireBusinessMember(userId, businessId);
  const where = { business_id: businessId };
  if (bm) {
    const { getUserScope, projectScopeWhere } = require('../middleware/access_scope');
    const scope = await getUserScope(userId, businessId, platformRole);
    const ps = projectScopeWhere(scope, 'id');
    if (ps) where[Op.and] = [ps];
    return { where, isMember: true };
  }
  const myClientRows = await require('./clientAccess').liveProjectLinks({ userId, businessId });
  const ids = myClientRows.map((r) => r.project_id);
  if (!ids.length) return { where: null, isMember: false };
  where.id = { [Op.in]: ids };
  return { where, isMember: false };
}

// 고객에게 보내는 프로젝트 — 내부 운영 칸(계약 금액·청구 설정·전략·성과지표·드라이브 폴더)과
//   다른 사람의 연락처를 뺀다(2026-10-09 보안점검: 상세·목록이 행을 통째로 보냈다. 캔버스 라우트는 이미
//   member_only 였는데 같은 값이 여기로 나가고 있었다). 화이트리스트가 아니라 블랙리스트인 이유:
//   고객 화면이 쓰는 칸(이름·기간·상태·색·종류·탭 이름…)이 많고 계속 는다 — 대신 **새 내부 칸은 여기에 같이 적는다.**
const PROJECT_CLIENT_HIDDEN = [
  'contract_amount', 'billing_type', 'monthly_fee', 'monthly_vat_rate', 'monthly_tax_mode', 'auto_invoice_enabled', 'auto_invoice_mode',
  'invoice_billing_day', 'last_auto_invoice_at', 'gdrive_folder_id',
  'strategy_context', 'strategy_key_question', 'strategy_goal', 'strategy_governing_thought',
  'strategy_approach', 'success_metrics', 'strategy_sources',
];
function projectForClient(json, viewerUserId) {
  if (!json || typeof json !== 'object') return json;
  const out = { ...json };
  for (const k of PROJECT_CLIENT_HIDDEN) delete out[k];
  if (Array.isArray(out.projectMembers)) {
    out.projectMembers = out.projectMembers.map((m) => {
      const mm = { ...m };
      if (mm.User) { mm.User = { ...mm.User }; delete mm.User.email; }
      return mm;
    });
  }
  if (Array.isArray(out.projectClients)) {
    out.projectClients = out.projectClients.map((pc) => {
      // 방 정보(골라 둔 방·참여 방·다른 고객 이름)는 직원 몫 — 고객 본인 행에서도 지운다(docs/CUSTOMER_ROOM_CREATION_DESIGN.md §9-13)
      const c = { ...pc };
      delete c.join_conversation_id; delete c.chat_rooms; delete c.chat_room_on_accept;
      delete c.kind;   // 고객/외부 파트너 구분도 직원 몫 — 본인 행에서도(2026-12-29 D140)
      if (Number(pc.contact_user_id) === Number(viewerUserId)) return c;
      delete c.contact_email; delete c.contact_phone;
      return c;
    });
  }
  return out;
}

// 프로젝트 멤버 구성(추가·빼기·PM·역할) — 워크스페이스 대표·관리자·플랫폼 관리자. member/ai/client/PM(멤버)는 아님.
//   role = loadProjectOrForbidden 이 돌려준 그 프로젝트 워크스페이스의 bm.role(req.businessRole·body 값 금지).
//   2026-11-16 Irene «권고대로» — 관리자도 프로젝트 멤버 관리 · Fable 설계 READY. 호출부: PUT /api/projects/:id/members · conversations syncProjectMember.
function canManageProjectMembers(user, role) {
  return user?.platform_role === 'platform_admin' || role === 'owner' || role === 'admin';
}

// 독립 대화(project_id null) scope 체크 — 워크스페이스 멤버여야 접근 가능.
//   routes/projects.js 지역 선언이었다 — 후보 합치기 라우트(task_candidates_merge)가 같은 판정을 써야 해서 옮김(2026-12-07).
// 반환: { conversation, role } 또는 { error }. role 은 'owner'|'member'.
async function loadStandaloneConvOrForbidden(convId, userId) {
  const { Conversation } = require('../models');
  const conv = await Conversation.findByPk(convId);
  if (!conv) return { error: { code: 404, message: 'conversation_not_found' } };
  const bm = await requireBusinessMember(userId, conv.business_id);
  if (!bm) return { error: { code: 403, message: 'not_workspace_member' } };
  // 사적 대화방(사람을 골라 만든 팀 대화)은 참여자만 — 메모·이슈·업무 후보·추출·대화방 수정이 이 문을 지난다(2026-10-09 D3).
  if (!(await require('../middleware/access_scope').canAccessConversation(userId, conv))) {
    return { error: { code: 404, message: 'conversation_not_found' } };
  }
  return { conversation: conv, role: bm.role };
}

module.exports = { visibleGuestLinks, canManageProjectMembers, loadProjectOrForbidden, requireBusinessMember, visibleProjectWhere, projectForClient, PROJECT_CLIENT_HIDDEN, loadStandaloneConvOrForbidden };
