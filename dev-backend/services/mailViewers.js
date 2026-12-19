// 공용 메일함 «볼 수 있는 사람» — 판정 한 곳 (2026-12-19 · Irene «회사 공용메일로 해도 보기도 권한 주는 사람만 · 담당이 있든 없든 ·
//   읽음표시도 보기권한 있는 사람만» · Fable 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §2·§4)
//
// 규칙:
//   개인 메일함(owner_user_id 있음)        → 주인만.
//   공용 · viewer_mode 'all'(옛 행 기본)   → 지금과 **한 글자도 다르지 않게** 통과(멤버십·메뉴는 라우트의 checkBusinessAccess·requireMenu 가 본다).
//   공용 · viewer_mode 'list'              → 명단(email_account_viewers)에 든 **활성 사람 멤버**만 — 대표·관리자도 명단 밖이면 닫힌다(D47 과 같은 선).
//   공용 · 'list' 인데 명단의 활성 멤버 0명 → 활성 대표만(메일이 영영 갇히지 않게 — adminListFallback 과 같은 생각).
//   platform_role 은 받지도 보지도 않는다(통과 없음).
//
// ★ 공용·개인 술어(`owner_user_id IS NULL OR owner_user_id = 나`)를 이 파일 밖에 새로 쓰지 않는다 — 가드 `mailviewers`.
// ★ 'all' 메일함 결과를 «깔끔하게» 바꾸지 않는다(설계 §9).
const { Op } = require('sequelize');

function models() { return require('../models'); }

function isShared(account) {
  return !!account && (account.owner_user_id === null || account.owner_user_id === undefined);
}

/** 이 워크스페이스의 활성 사람 멤버 id 집합 (removed_at NULL · ai 제외 · 계정 활성). */
async function activeHumanMemberIds(businessId) {
  const { BusinessMember, User } = models();
  const rows = await BusinessMember.findAll({
    where: { business_id: Number(businessId), user_id: { [Op.ne]: null }, removed_at: null, role: { [Op.ne]: 'ai' } },
    attributes: ['user_id', 'role'],
    include: [{ model: User, as: 'user', attributes: ['id', 'status'], required: true }],
  });
  return rows.filter((r) => !r.user || !r.user.status || r.user.status === 'active').map((r) => ({ user_id: Number(r.user_id), role: r.role }));
}

/** 활성 대표 id 집합 — 역할 owner 또는 businesses.owner_id(옛 워크스페이스). */
async function activeOwnerIds(businessId, members) {
  const { Business } = models();
  const ids = new Set(members.filter((m) => m.role === 'owner').map((m) => m.user_id));
  const biz = await Business.findByPk(Number(businessId), { attributes: ['owner_id'] });
  if (biz && biz.owner_id && members.some((m) => m.user_id === Number(biz.owner_id))) ids.add(Number(biz.owner_id));
  return ids;
}

/** 'list' 메일함들의 «실제로 볼 수 있는 사람» — { accountId → Set(userId) }. 명단 ∩ 활성 사람 멤버, 비면 활성 대표. */
async function listViewerSets(accounts) {
  const { EmailAccountViewer } = models();
  const out = new Map();
  const list = accounts.filter((a) => isShared(a) && a.viewer_mode === 'list');
  if (!list.length) return out;
  const rows = await EmailAccountViewer.findAll({ where: { email_account_id: list.map((a) => a.id) }, attributes: ['email_account_id', 'user_id'], raw: true });
  const byBiz = new Map();
  for (const a of list) {
    const bid = Number(a.business_id);
    if (!byBiz.has(bid)) {
      const members = await activeHumanMemberIds(bid);
      byBiz.set(bid, { active: new Set(members.map((m) => m.user_id)), owners: await activeOwnerIds(bid, members) });
    }
    const { active, owners } = byBiz.get(bid);
    const named = rows.filter((r) => Number(r.email_account_id) === Number(a.id)).map((r) => Number(r.user_id)).filter((u) => active.has(u));
    out.set(Number(a.id), new Set(named.length ? named : [...owners]));
  }
  return out;
}

const ACCOUNT_ATTRS = ['id', 'business_id', 'owner_user_id', 'viewer_mode', 'is_active'];

/** 여러 워크스페이스에 걸쳐 이 사람이 볼 수 있는 메일함 id. */
async function viewableAccountIdsIn(businessIds, userId, { activeOnly = false } = {}) {
  const { EmailAccount } = models();
  const me = Number(userId);
  const bizs = [...new Set((businessIds || []).map(Number).filter((n) => n > 0))];
  if (!bizs.length || !me) return [];
  const where = { business_id: { [Op.in]: bizs }, ...sharedOrOwnWhere(me) };
  if (activeOnly) where.is_active = true;
  const accts = await EmailAccount.findAll({ where, attributes: ACCOUNT_ATTRS, raw: true });
  const sets = await listViewerSets(accts);
  return accts.filter((a) => {
    if (!isShared(a)) return Number(a.owner_user_id) === me;
    if (a.viewer_mode !== 'list') return true;
    const s = sets.get(Number(a.id));
    return !!s && s.has(me);
  }).map((a) => a.id);
}

/** 이 사람이 이 워크스페이스에서 볼 수 있는 메일함 id — mailIdentity.accessibleAccountIds 가 위임한다(호출부 37곳 그대로). */
async function viewableAccountIds(businessId, userId, opts = {}) {
  return viewableAccountIdsIn([businessId], userId, opts);
}

/** 한 메일함을 이 사람이 볼 수 있나. account = id·business_id·owner_user_id·viewer_mode 를 가진 행. */
async function canViewAccount(account, userId) {
  if (!account || !userId) return false;
  const me = Number(userId);
  if (!isShared(account)) return Number(account.owner_user_id) === me;
  let a = account;
  if (a.viewer_mode === undefined) {
    a = await models().EmailAccount.findByPk(account.id, { attributes: ACCOUNT_ATTRS, raw: true });
    if (!a) return false;
  }
  if (a.viewer_mode !== 'list') return true;
  const s = (await listViewerSets([a])).get(Number(a.id));
  return !!s && s.has(me);
}

/**
 * SQL 조각 — `email_accounts` 행(별칭 alias)을 이 사람이 볼 수 있나. 바인드 이름은 meParam(예 ':me').
 *   viewableAccountIds 와 같은 판정(활성 사람 멤버·0명이면 대표). adoptionStages·파일 조건처럼 SQL 안에서 셀 때만 쓴다.
 */
function viewableAccountSql(meParam = ':me', alias = 'email_accounts') {
  const activeViewer = `SELECT 1 FROM email_account_viewers v
      JOIN business_members bmv ON bmv.business_id = v.business_id AND bmv.user_id = v.user_id AND bmv.removed_at IS NULL AND bmv.role <> 'ai'
      JOIN users uv ON uv.id = v.user_id AND uv.status = 'active'
     WHERE v.email_account_id = ${alias}.id`;
  const meOwner = `EXISTS (SELECT 1 FROM business_members bmo JOIN users uo ON uo.id = bmo.user_id AND uo.status = 'active'
      WHERE bmo.business_id = ${alias}.business_id AND bmo.user_id = ${meParam} AND bmo.removed_at IS NULL
        AND (bmo.role = 'owner' OR bmo.user_id = (SELECT b.owner_id FROM businesses b WHERE b.id = ${alias}.business_id)))`;
  return `(${alias}.owner_user_id = ${meParam} OR (${alias}.owner_user_id IS NULL AND (
      ${alias}.viewer_mode <> 'list'
      OR EXISTS (${activeViewer} AND v.user_id = ${meParam})
      OR (NOT EXISTS (${activeViewer}) AND ${meOwner}))))`;
}

/**
 * 메일함 → 볼 수 있는 사람 [{ user_id, name }] (워크스페이스 표시명).
 *   개인 → 주인 1명. 공용 'all' → 활성 사람 멤버 ∧ Q mail 메뉴 ≠ «없음»(옛 audienceOf 그대로).
 *   공용 'list' → 명단 ∩ 활성 사람 멤버 ∩ Q mail 메뉴 ≠ «없음», 명단의 활성 멤버가 0이면 활성 대표.
 *   쓰는 곳: «읽음 n/m» 명단(mailRead.audienceOf) · 새 메일 알림 받는 사람(mailNotify) · 업무 후보 알림.
 */
async function viewerIdsOf(businessId, account) {
  const { BusinessMember, User } = models();
  const ownerId = account && account.owner_user_id ? Number(account.owner_user_id) : null;
  const where = { business_id: Number(businessId), user_id: { [Op.ne]: null } };
  if (ownerId) where.user_id = ownerId;
  const rows = await BusinessMember.findAll({
    where, attributes: ['user_id', 'name', 'role', 'removed_at'],
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'status'], required: true }],
  });
  let allowed = null;
  // viewer_mode 없이 넘어온 행(attributes 를 좁혀 읽은 호출부)은 다시 읽는다 — 모르면 'all' 로 떨어져 명단 밖에 열린다.
  if (!ownerId && account && account.id && account.viewer_mode === undefined) {
    const fresh = await models().EmailAccount.findByPk(account.id, { attributes: ACCOUNT_ATTRS, raw: true });
    if (fresh) account = fresh;
  }
  if (!ownerId && account && account.viewer_mode === 'list') {
    allowed = (await listViewerSets([{ ...account, business_id: Number(businessId) }])).get(Number(account.id)) || new Set();
  }
  const { getMemberMenuLevels } = require('../middleware/menu_permission');
  const out = [];
  for (const r of rows) {
    if (r.role === 'ai') continue;
    if (r.user && r.user.status && r.user.status !== 'active') continue;
    if (!ownerId) {
      if (r.removed_at) continue;
      if (allowed && !allowed.has(Number(r.user_id))) continue;
      try {
        const lv = await getMemberMenuLevels(businessId, r.user_id);
        if (lv && lv.menus && lv.menus.qmail === 'none') continue;
      } catch { /* 권한 표를 못 읽으면 기본(열린 문화)으로 둔다 — 명단 표시용이다 */ }
    }
    out.push({ user_id: r.user_id, name: r.name || (r.user && r.user.name) || null });
  }
  return out;
}

/** 후보 모양 — 공용 전부 ∪ 내 개인 (볼 수 있는지는 아직 모름). 관리 화면(대표·관리자는 명단 밖 공용도 관리)과 위 판정의 첫 거름만 쓴다. */
function sharedOrOwnWhere(userId) {
  return { [Op.or]: [{ owner_user_id: null }, { owner_user_id: Number(userId) }] };
}

/** where 조각 — 이 사람이 볼 수 있는 메일함만(`{ id: { [Op.in]: [...] } }`). */
async function viewableWhere(businessId, userId, opts = {}) {
  return { id: { [Op.in]: await viewableAccountIds(businessId, userId, opts) } };
}

module.exports = {
  sharedOrOwnWhere, viewableWhere,
  isShared, viewableAccountIds, viewableAccountIdsIn, canViewAccount, viewableAccountSql, viewerIdsOf, listViewerSets,
};
