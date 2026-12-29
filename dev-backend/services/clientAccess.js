// services/clientAccess.js — 고객의 **접근 종류** 술어 단일 원천 (docs/Q_SALE_DESIGN.md §4.1·§4.2)
//
//   prospect — 문의(상담 상대) · 아직 고객으로 등록 안 함 · 정식 한도 밖
//   managed  — 추가한 고객(우리가 등록해 관리) · 계정 없음 (계정·초대 흔적 없는 archived 행도 여기)
//   invited  — 초대 메일을 보냈고 아직 수락 전
//   ★ 2026-10-23 옛 `guest`(prospect+managed 한 칩)를 둘로 갈랐다 — 한도 축이 달라 한 칩이면 숫자와 말이 어긋난다
//     (docs/CLIENT_ADD_INVITE_DESIGN.md §1). 옛 `?access=guest` 는 필터 없음으로 떨어진다.
//   member  — 로그인하는 고객 (middleware/access_scope.js 의 isClient 와 같은 조건: user_id + status 'active')
//
// ★ 컬럼이 아니다 — 기존 컬럼(user_id · status · invited_at)에서 파생한다. 새 컬럼을 두면
//   user_id 와 어긋나는 순간이 반드시 온다.
// ★ 프론트는 이 값만 표시한다. 화면이 user_id 를 보고 스스로 판정하면 술어가 두 벌이 된다
//   (memory feedback_predicate_must_match_both_sides).
// cronalive-exempt: 대상을 고르는 크론이 아니라 «이 사람이 볼 수 있나» 권한 판정이다 — 지운 워크스페이스는 부르는 쪽 문(HTTP·소켓)이 막는다
const { Op } = require('sequelize');

function accessKindOf(client) {
  if (!client) return 'managed';
  if (client.user_id && client.status === 'active') return 'member';
  if (client.status === 'prospect') return 'prospect';
  if (client.status === 'managed') return 'managed';
  if (client.invited_at || client.status === 'invited') return 'invited';
  // archived 이면서 계정·초대 흔적이 없는 행 — 정보만 있는 고객이다(reactivatedStatusOf 와 같은 결론)
  return 'managed';
}

/**
 * 목록 필터용 SQL 술어 — **accessKindOf 와 같은 판정**을 WHERE 로 옮긴 것. 둘을 따로 고치지 말 것.
 *   status 는 NULL 허용이다: `status <> 'x'` 는 NULL 행을 빼므로 NULL 을 명시한다.
 */
function accessWhere(kind) {
  const isMember = { user_id: { [Op.ne]: null }, status: 'active' };
  const notMember = { [Op.or]: [{ user_id: null }, { status: null }, { status: { [Op.ne]: 'active' } }] };
  if (kind === 'member') return isMember;
  if (kind === 'invited') {
    return {
      [Op.and]: [
        notMember,
        { [Op.or]: [{ status: null }, { status: { [Op.notIn]: ['prospect', 'managed'] } }] },
        { [Op.or]: [{ invited_at: { [Op.ne]: null } }, { status: 'invited' }] },
      ],
    };
  }
  if (kind === 'prospect') return { [Op.and]: [notMember, { status: 'prospect' }] };
  if (kind === 'managed') {
    // 옛 guest 술어에서 prospect 만 뺀 것
    return {
      [Op.and]: [
        notMember,
        { [Op.or]: [{ status: null }, { status: { [Op.ne]: 'prospect' } }] },
        { [Op.or]: [
          { status: 'managed' },
          { [Op.and]: [{ invited_at: null }, { [Op.or]: [{ status: null }, { status: { [Op.ne]: 'invited' } }] }] },
        ] },
      ],
    };
  }
  return null;
}

// ─── 관계 축 판정 — 직접 관리 고객(docs/CLIENT_MANAGED_DESIGN.md, Fable 2026-10-15) ───
//   화면은 응답의 can_invite · email_editable 만 본다(status 를 보고 스스로 판정하지 않는다).

/** 초대 메일을 보내 **같은 행을** invited 로 올릴 수 있는가 — 계정·초대 흔적이 없는 문의/직접 관리 고객. */
function canInviteClient(client) {
  if (!client) return false;
  return !client.user_id && (client.status === 'prospect' || client.status === 'managed');
}

/**
 * 이미 있는 고객을 프로젝트에 붙일 때 초대(토큰·메일·«초대 대기» 알림)를 만들지 않는가 — 초대하지 않은 고객(직접 관리·문의).
 * 프로젝트 고객 추가·프로젝트 만들기·프로젝트 복사가 같이 쓴다(Fable 2026-10-22 판정 3). 베끼면 한 문만 «초대 중» 이 된다.
 */
function projectInviteQuiet(client) {
  return canInviteClient(client);
}

/** 받는 주소(invite_email)를 고칠 수 있는가 — 초대 토큰이 나가면 토큰과 받는 주소가 갈라지므로 잠근다. */
function emailEditable(client) {
  if (!client) return false;
  return !client.user_id && !client.invite_token && (client.status === 'prospect' || client.status === 'managed');
}

/** 보관 해제 때 되살릴 상태 — 증거로 파생한다. 계정 → active · 초대 흔적 → invited · 그 외 → managed. */
function reactivatedStatusOf(client) {
  if (client.user_id) return 'active';
  if (client.invited_at || client.invite_token) return 'invited';
  return 'managed';
}

/**
 * 고객 목록에 access_kind · has_guest_link 를 붙인다. 입력은 Client 인스턴스나 plain 객체.
 * 살아 있는 게스트 링크 = 회수 안 됨 + 만료 전.
 */
async function withAccess(businessId, clients) {
  // ★ 판정은 **원본 행**에서 한다 — toJSON 은 invite_token 을 내린다(models/index.js 전역 toJSON).
  const src = clients || [];
  const list = src.map((c) => (c && c.toJSON ? c.toJSON() : { ...c }));
  const ids = list.map((c) => c.id).filter(Boolean);
  const linked = new Set();
  if (ids.length) {
    const { GuestLink } = require('../models');
    const rows = await GuestLink.findAll({
      where: {
        business_id: businessId,
        client_id: { [Op.in]: ids },
        revoked_at: null,
        expires_at: { [Op.gt]: new Date() },
      },
      attributes: ['client_id'],
      raw: true,
    });
    for (const r of rows) linked.add(r.client_id);
  }
  return list.map((c, i) => ({
    ...c,
    access_kind: accessKindOf(c),
    has_guest_link: linked.has(c.id),
    can_invite: canInviteClient(src[i]),
    email_editable: emailEditable(src[i]),
  }));
}

/**
 * 고객에 연결된 프로젝트 — project_clients 행의 술어 **한 벌**(2026-10-16 고객 화면 통합).
 *   client_id 로 붙은 행(계정 없는 고객도) + 계정이 있으면 contact_user_id 로 붙은 옛 행.
 *   옛 설정 화면은 contact_user_id 만 봐서 계정 없는 고객의 프로젝트가 0 으로 보였다.
 */
function projectLinkWhere(client) {
  const or = [{ client_id: client.id }];
  if (client.user_id) or.push({ contact_user_id: client.user_id });
  return { [Op.or]: or };
}

/**
 * 여러 고객의 연결 프로젝트를 한 번에 — Map<clientId, [{id,name,status,link_id}]>(프로젝트 중복 제거).
 * 같은 술어(projectLinkWhere)를 묶어서 쓴다.
 */
async function projectsByClient(businessId, clients) {
  const out = new Map();
  const list = (clients || []).filter(Boolean);
  for (const c of list) out.set(c.id, []);
  if (!list.length) return out;
  const { ProjectClient, Project } = require('../models');
  const ids = list.map((c) => c.id);
  const userIds = list.map((c) => c.user_id).filter(Boolean);
  const or = [{ client_id: { [Op.in]: ids } }];
  if (userIds.length) or.push({ contact_user_id: { [Op.in]: userIds } });
  const rows = await ProjectClient.findAll({
    where: { [Op.or]: or },
    include: [{ model: Project, attributes: ['id', 'name', 'status'], where: { business_id: businessId }, required: true }],
    attributes: ['id', 'project_id', 'client_id', 'contact_user_id'],
  });
  const byUser = new Map(list.filter((c) => c.user_id).map((c) => [c.user_id, c.id]));
  const seen = new Map();
  for (const r of rows) {
    const owners = new Set();
    if (r.client_id && out.has(r.client_id)) owners.add(r.client_id);
    if (r.contact_user_id && byUser.has(r.contact_user_id)) owners.add(byUser.get(r.contact_user_id));
    for (const cid of owners) {
      const key = `${cid}:${r.Project.id}`;
      if (seen.has(key)) continue;
      seen.set(key, true);
      out.get(cid).push({ id: r.Project.id, name: r.Project.name, status: r.Project.status, link_id: r.id });
    }
  }
  return out;
}

/**
 * «지금 살아 있는» 프로젝트 고객 연결 — 고객 계정에게 프로젝트를 여는 판정 **한 벌**(2026-12-24 Irene «권고대로» · D97: 보관하면 접근도 끊긴다).
 *   연결 행은 보관해도 남긴다(되살리면 그대로 돌아온다). 대신 여기서 뺀다:
 *     ① 그 줄이 가리키는 고객(client_id)이 보관됨 — 같은 회사의 다른 담당자 계정도 닫힌다
 *     ② 그 사람의 고객 행이 이 워크스페이스에 있는데 **전부** 보관됨(client_id 없이 계정으로만 붙은 옛 줄)
 *   ★ 고객에게 프로젝트를 열거나 보내는 자리에서 project_clients.contact_user_id 를 직접 읽지 않는다 — 여기를 부른다.
 * @param {{userId?:number, projectId?:number, businessId?:number}} q
 * @returns {Promise<Array<{id,project_id,client_id,contact_user_id,contact_name,contact_email}>>}
 */
async function liveProjectLinks({ userId, projectId, businessId } = {}) {
  if (!userId && !projectId) return [];
  const { ProjectClient, Project, Client } = require('../models');
  const rows = await ProjectClient.findAll({
    where: { contact_user_id: userId || { [Op.ne]: null }, ...(projectId ? { project_id: projectId } : {}) },
    include: [{ model: Project, attributes: ['id', 'business_id'], where: businessId ? { business_id: businessId } : {}, required: true }],
    attributes: ['id', 'project_id', 'client_id', 'contact_user_id', 'contact_name', 'contact_email'],
  });
  if (!rows.length) return [];
  const uids = [...new Set(rows.map((r) => r.contact_user_id))];
  const cids = [...new Set(rows.map((r) => r.client_id).filter(Boolean))];
  const clients = await Client.findAll({
    where: { [Op.or]: [
      { user_id: { [Op.in]: uids }, business_id: { [Op.in]: [...new Set(rows.map((r) => r.Project.business_id))] } },
      ...(cids.length ? [{ id: { [Op.in]: cids } }] : []),
    ] },
    attributes: ['id', 'user_id', 'business_id', 'status'], raw: true,
  });
  const archivedIds = new Set(clients.filter((c) => c.status === 'archived').map((c) => Number(c.id)));
  return rows.filter((r) => {
    if (r.client_id && archivedIds.has(Number(r.client_id))) return false;
    const own = clients.filter((c) => Number(c.user_id) === Number(r.contact_user_id) && Number(c.business_id) === Number(r.Project.business_id));
    return !own.length || own.some((c) => c.status !== 'archived');
  });
}

/** 이 사람들 중 «보관된 고객» 인 사람 — 고객 행이 전부 보관이고 활성 멤버가 아니다(멤버가 된 고객도 행은 보관이라 멤버를 뺀다). */
async function archivedClientUserIds(businessId, userIds) {
  const ids = [...new Set((userIds || []).map(Number).filter(Boolean))];
  if (!businessId || !ids.length) return new Set();
  const { Client, BusinessMember } = require('../models');
  const rows = await Client.findAll({ where: { business_id: businessId, user_id: { [Op.in]: ids } }, attributes: ['user_id', 'status'], raw: true });
  const alive = new Set(rows.filter((r) => r.status !== 'archived').map((r) => Number(r.user_id)));
  const out = new Set(rows.map((r) => Number(r.user_id)).filter((u) => !alive.has(u)));
  if (out.size) {
    const mem = await BusinessMember.findAll({ where: { business_id: businessId, user_id: { [Op.in]: [...out] }, removed_at: null }, attributes: ['user_id'], raw: true });
    for (const m of mem) out.delete(Number(m.user_id));
  }
  return out;
}

/**
 * 고객 이름을 바꾸면 프로젝트 고객 행의 이름(project_clients.contact_name)도 따라간다 (운영 피드백 #470, 2026-10-29).
 *   그 칸은 고객을 프로젝트에 붙일 때 복사해 둔 이름이라, Q sale 에서 이름을 고쳐도 프로젝트 목록·상세·Q talk 이
 *   옛 이름을 그대로 보였다. 고객 행(display_name → company_name)이 정본 — client_id 로 붙은 같은 워크스페이스 행만 고친다.
 */
async function syncProjectClientNames(client) {
  if (!client || !client.id) return 0;
  const name = String(client.display_name || client.company_name || '').trim().slice(0, 100);
  if (!name) return 0;
  const { ProjectClient, Project } = require('../models');
  const rows = await ProjectClient.findAll({
    where: { client_id: client.id, contact_name: { [Op.or]: [{ [Op.ne]: name }, { [Op.is]: null }] } },
    include: [{ model: Project, attributes: ['id'], where: { business_id: client.business_id }, required: true }],
    attributes: ['id'],
  });
  if (!rows.length) return 0;
  const [n] = await ProjectClient.update({ contact_name: name }, { where: { id: rows.map((r) => r.id) } });
  return n;
}

// ─── 고객 / 외부 파트너 (2026-12-29 D140) ───
//   명단은 하나(clients)이고 유형(kind)으로만 가른다: customer = «고객», 그 밖(vendor·freelancer·other) = «외부 파트너».
//   화면 쪽 같은 술어는 components/Common/PartnerKindBadge.isExternalPartner. 권한은 둘이 같다.
const CLIENT_KINDS = ['customer', 'vendor', 'freelancer', 'other'];
const isExternalPartner = (kind) => CLIENT_KINDS.includes(kind) && kind !== 'customer';
/** 목록 필터 ?kind=customer|partner — 그 밖의 값은 null(거르지 않음). */
function partnerWhere(v) {
  if (v === 'customer') return { kind: 'customer' };
  if (v === 'partner') return { kind: { [Op.in]: CLIENT_KINDS.filter(isExternalPartner) } };
  return null;
}
/** 고른 유형과 이미 있는 고객의 유형이 다르면 **바꾸지 않고 알린다** — 유형은 워크스페이스 전체 속성이다. */
function keptKind(client, asked) {
  if (!client) return {};
  return { client_kind: client.kind || 'customer', ...(CLIENT_KINDS.includes(asked) && asked !== (client.kind || 'customer') ? { kind_kept: true } : {}) };
}

module.exports = {
  isExternalPartner, partnerWhere, keptKind,
  accessKindOf, accessWhere, withAccess, canInviteClient, projectInviteQuiet, emailEditable, reactivatedStatusOf,
  projectLinkWhere, projectsByClient, liveProjectLinks, archivedClientUserIds, syncProjectClientNames,
};
