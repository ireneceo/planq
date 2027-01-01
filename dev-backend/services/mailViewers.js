// 공용 메일함 «볼 수 있는 사람» — 판정 한 곳 (2026-12-19 · Irene «회사 공용메일로 해도 보기도 권한 주는 사람만 · 담당이 있든 없든 ·
//   읽음표시도 보기권한 있는 사람만» · Fable 설계 docs/MAIL_VIEWER_LIST_DESIGN.md §2·§4)
//
// 규칙:
//   개인 메일함(owner_user_id 있음)        → 주인만.
//   공용(all·list 모두)                    → **활성 멤버만** (2026-12-28 · D118 — «멤버십은 라우트가 본다» 였는데 멤버십 문이 없는 확인 필요·오늘 리뷰로
//                                            고객에게 회사 메일 제목이 나갔다. 판정이 스스로 막는다 — 고객·나간 멤버·들어가 있지 않은 플랫폼 관리자).
//   공용 · viewer_mode 'all'(옛 행 기본)   → 활성 멤버 모두(메뉴 «없음» 제외).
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

/**
 * 활성 대표 id 집합 — 역할 owner 또는 businesses.owner_id(옛 워크스페이스).
 *   ★ 관리 권한 판정(isWorkspaceAdminReq 대상)이 아니다 — 명단의 사람이 0명일 때 «아무도 못 보는 메일함» 을 막는 받는 사람 집합이고,
 *     설계(docs/MAIL_VIEWER_LIST_DESIGN.md §2 · D61)가 관리자 아닌 «대표만» 으로 정했다(access_scope.adminListFallback 과 같은 선).
 */
const FALLBACK_ROLE = 'owner';
async function activeOwnerIds(businessId, members) {
  const { Business } = models();
  const ids = new Set(members.filter((m) => m.role === FALLBACK_ROLE).map((m) => m.user_id));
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

// ★ Q mail 메뉴 «없음» = 모든 공용 메일함 밖 (2026-12-21 · Irene «메뉴는 없는데 설정은 나오고 확인필요에 알림은 오는데» · Fable 판정)
//   알림 받는 사람(viewerIdsOf)만 메뉴를 보고 «볼 수 있나» 판정은 안 봐서, 메뉴가 꺼진 멤버에게 확인필요·설정 목록·검색에 공용 메일이 남았다.
//   메뉴 수준 판정은 middleware/menu_permission.getMemberMenuLevels 하나(대표·관리자 = 늘 write · **활성 멤버가 아니면 null = 닫힘**, 2026-12-28 D118).
//   SQL 쪽은 qmailOffSql 이 같은 규칙(따로 정한 칸 → 워크스페이스 멤버 기본값 → 시스템 기본 write)이다 — 둘을 같이 고친다.
async function qmailOffBusinessIds(businessIds, userId) {
  const { getMemberMenuLevels } = require('../middleware/menu_permission');
  const out = new Set();
  for (const bid of businessIds) {
    const lv = await getMemberMenuLevels(Number(bid), Number(userId));
    if (!lv || lv.role === 'ai' || lv.menus.qmail === 'none') out.add(Number(bid));
  }
  return out;
}
async function qmailOffFor(businessId, userId) {
  return (await qmailOffBusinessIds([businessId], userId)).has(Number(businessId));
}
/** SQL 조각 — 이 사람에게 alias 메일함 워크스페이스의 메일이 닫혀 있나: 활성 멤버가 아님 ∨ Q mail 메뉴 «없음»(qmailOffBusinessIds 와 같은 규칙 — 역할 NULL 도 멤버처럼). */
function qmailOffSql(meParam = ':me', alias = 'email_accounts') {
  return `(NOT EXISTS (SELECT 1 FROM business_members bmz WHERE bmz.business_id = ${alias}.business_id AND bmz.user_id = ${meParam}
        AND bmz.removed_at IS NULL AND (bmz.role IS NULL OR bmz.role <> 'ai'))
    OR EXISTS (SELECT 1 FROM business_members bmq JOIN businesses bq ON bq.id = bmq.business_id
      WHERE bmq.business_id = ${alias}.business_id AND bmq.user_id = ${meParam} AND bmq.removed_at IS NULL
        AND (bmq.role IS NULL OR bmq.role NOT IN ('owner', 'admin', 'ai'))
        AND COALESCE((SELECT pq.level FROM business_member_permissions pq
                       WHERE pq.business_id = bmq.business_id AND pq.user_id = bmq.user_id AND pq.menu_key = 'qmail' LIMIT 1),
                     JSON_UNQUOTE(JSON_EXTRACT(bq.permissions, '$.member_defaults.qmail')), 'write') = 'none'))`;
}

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
  const off = await qmailOffBusinessIds([...new Set(accts.filter(isShared).map((a) => Number(a.business_id)))], me);
  return accts.filter((a) => {
    if (!isShared(a)) return Number(a.owner_user_id) === me;
    if (off.has(Number(a.business_id))) return false;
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
// opts.menu=false — Q mail 메뉴 «없음» 을 보지 않는다(첨부 판정 전용: Q file 은 다른 메뉴다 · 2026-12-21 Fable 게이트 FAIL —
//   공용 메일로 내보낸 기존 Q file 파일이 메뉴 «없음» 멤버에게 올린 본인 것까지 403 이 됐다).
async function canViewAccount(account, userId, { menu = true } = {}) {
  if (!account || !userId) return false;
  const me = Number(userId);
  if (!isShared(account)) return Number(account.owner_user_id) === me;
  let a = account;
  if (a.viewer_mode === undefined || a.business_id === undefined) {
    a = await models().EmailAccount.findByPk(account.id, { attributes: ACCOUNT_ATTRS, raw: true });
    if (!a) return false;
  }
  if (menu && a.business_id && await qmailOffFor(a.business_id, me)) return false;
  if (a.viewer_mode !== 'list') return true;
  const s = (await listViewerSets([a])).get(Number(a.id));
  return !!s && s.has(me);
}

/**
 * SQL 조각 — `email_accounts` 행(별칭 alias)을 이 사람이 볼 수 있나. 바인드 이름은 meParam(예 ':me').
 *   viewableAccountIds 와 같은 판정(활성 사람 멤버·0명이면 대표). adoptionStages·파일 조건처럼 SQL 안에서 셀 때만 쓴다.
 */
function viewableAccountSql(meParam = ':me', alias = 'email_accounts', { menu = true } = {}) {
  const activeViewer = `SELECT 1 FROM email_account_viewers v
      JOIN business_members bmv ON bmv.business_id = v.business_id AND bmv.user_id = v.user_id AND bmv.removed_at IS NULL AND bmv.role <> 'ai'
      JOIN users uv ON uv.id = v.user_id AND uv.status = 'active'
     WHERE v.email_account_id = ${alias}.id`;
  const meOwner = `EXISTS (SELECT 1 FROM business_members bmo JOIN users uo ON uo.id = bmo.user_id AND uo.status = 'active'
      WHERE bmo.business_id = ${alias}.business_id AND bmo.user_id = ${meParam} AND bmo.removed_at IS NULL
        AND (bmo.role = 'owner' OR bmo.user_id = (SELECT b.owner_id FROM businesses b WHERE b.id = ${alias}.business_id)))`;
  // <=> — NULL 안전 비교. «=» 면 공용 메일함에서 NULL 이 나와 NOT(…) 으로 감싼 첨부 판정이 통째로 열린다(2026-12-19 실측).
  return `(${alias}.owner_user_id <=> ${meParam} OR (${alias}.owner_user_id IS NULL AND ${menu ? `NOT ${qmailOffSql(meParam, alias)} AND ` : ''}(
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

// ── 명단 쓰기 ─────────────────────────────────────────────

/** 지금 명단(행) — 'all' 이어도 남겨 둔 행을 돌려준다(화면의 초깃값). [{ user_id, name }] 표시명. */
async function storedViewers(account) {
  const { EmailAccountViewer, BusinessMember, User } = models();
  const rows = await EmailAccountViewer.findAll({ where: { email_account_id: account.id }, attributes: ['user_id'], raw: true });
  const ids = rows.map((r) => Number(r.user_id));
  if (!ids.length) return [];
  const bms = await BusinessMember.findAll({
    where: { business_id: Number(account.business_id), user_id: ids },
    attributes: ['user_id', 'name'], include: [{ model: User, as: 'user', attributes: ['id', 'name'], required: true }],
  });
  const nm = new Map(bms.map((b) => [Number(b.user_id), b.name || (b.user && b.user.name) || null]));
  return ids.map((u) => ({ user_id: u, name: nm.get(u) || null }));
}

/** 바꾼 뒤 «실제로 볼 수 있는 사람» 집합 — 저장 전 미리보기와 저장이 같은 계산을 쓴다. */
async function effectiveAfter(account, mode, userIds) {
  if (mode === 'all') return new Set((await viewerIdsOf(account.business_id, { ...account, viewer_mode: 'all' })).map((v) => Number(v.user_id)));
  const members = await activeHumanMemberIds(account.business_id);
  const active = new Set(members.map((m) => m.user_id));
  const named = (userIds || []).map(Number).filter((u) => active.has(u));
  return new Set(named.length ? named : [...(await activeOwnerIds(account.business_id, members))]);
}

/**
 * 바꾸면 내려가는 것 — 쓰기 없음. 미리보기(화면 확인창 숫자)와 setViewers 의 cleared 가 **같은 함수**로 센다(qmail ④).
 *   removed = 지금 볼 수 있는데 바꾼 뒤 못 보는 사람 · assigned = 그 사람들의 이 메일함 답변 담당 행 수 · responsible = 책임자가 빠지나.
 */
async function removalImpact(account, mode, userIds) {
  const before = new Set((await viewerIdsOf(account.business_id, account)).map((v) => Number(v.user_id)));
  const after = await effectiveAfter(account, mode, userIds);
  const removedIds = [...before].filter((u) => !after.has(u));
  let assigned = 0;
  if (removedIds.length) {
    const { sequelize } = require('../config/database');
    const [[r]] = await sequelize.query(
      `SELECT COUNT(*) n FROM email_thread_participants p JOIN email_threads t ON t.id = p.thread_id
        WHERE t.account_id = :acct AND t.business_id = :biz AND p.user_id IN (:ids) AND p.is_assigned = 1`,
      { replacements: { acct: account.id, biz: account.business_id, ids: removedIds } });
    assigned = Number(r.n);
  }
  const responsible = !!account.responsible_user_id && !after.has(Number(account.responsible_user_id));
  const names = new Map((await viewerIdsOf(account.business_id, { ...account, viewer_mode: 'all' })).map((v) => [Number(v.user_id), v.name]));
  return { removed: removedIds.map((u) => ({ user_id: u, name: names.get(u) || null })), cleared: { assigned, responsible }, after };
}

/**
 * 명단 저장 — 한 트랜잭션: 모드·명단 교체 → 빠진 사람의 이 메일함 답변 담당·보는 중·쓰는 중 내림 → 책임자가 빠졌으면 비움.
 *   읽음·팔로우 행은 지우지 않는다(설계 §2.1 · §9). 'all' 로 바꾸면 명단 행은 남긴다(다시 'list' 의 초깃값).
 *   호출부가 userIds 를 활성 멤버로 검사한 뒤 부른다. 반환 { mode, cleared:{assigned,responsible}, removed }.
 */
async function setViewers({ account, mode, userIds, actorId }) {
  const { EmailAccountViewer, EmailAccount } = models();
  const { sequelize } = require('../config/database');
  const impact = await removalImpact(account, mode, userIds);
  const removedIds = impact.removed.map((r) => r.user_id);
  await sequelize.transaction(async (t) => {
    await EmailAccount.update({ viewer_mode: mode, ...(impact.cleared.responsible ? { responsible_user_id: null } : {}) },
      { where: { id: account.id, business_id: account.business_id }, transaction: t });
    if (mode === 'list') {
      const ids = [...new Set((userIds || []).map(Number))];
      await EmailAccountViewer.destroy({ where: { email_account_id: account.id, user_id: { [Op.notIn]: ids.length ? ids : [0] } }, transaction: t });
      const have = new Set((await EmailAccountViewer.findAll({ where: { email_account_id: account.id }, attributes: ['user_id'], raw: true, transaction: t })).map((r) => Number(r.user_id)));
      const add = ids.filter((u) => !have.has(u));
      if (add.length) {
        await EmailAccountViewer.bulkCreate(add.map((u) => ({ business_id: account.business_id, email_account_id: account.id, user_id: u, added_by: actorId || null })), { transaction: t });
      }
    }
    if (removedIds.length) {
      await sequelize.query(
        `UPDATE email_thread_participants p JOIN email_threads t ON t.id = p.thread_id
            SET p.is_assigned = 0, p.is_viewing = 0, p.is_drafting = 0, p.updated_at = NOW()
          WHERE t.account_id = :acct AND t.business_id = :biz AND p.user_id IN (:ids)
            AND (p.is_assigned = 1 OR p.is_viewing = 1 OR p.is_drafting = 1)`,
        { replacements: { acct: account.id, biz: account.business_id, ids: removedIds }, transaction: t });
    }
  });
  return { mode, cleared: impact.cleared, removed: impact.removed };
}

/**
 * 이 메일함의 글이 «볼 수 있는 사람» 밖으로 나가면 안 되는가 — 개인 메일함 또는 «고른 사람만» 공용 메일함.
 *   메일 제목을 싣는 다른 자료(답변 업무 «메일 답변: 제목»)의 공개 범위를 이 값으로 고른다(2026-12-19 Fable 게이트 FAIL 차단 2).
 */
async function isClosedAccount(account) {
  if (!account) return true;
  if (!isShared(account)) return true;
  let mode = account.viewer_mode;
  if (mode === undefined) {
    const row = await models().EmailAccount.findByPk(account.id, { attributes: ['viewer_mode'], raw: true });
    mode = row ? row.viewer_mode : 'all';
  }
  return mode === 'list';
}

/** 새 공용 메일함 / 개인→공용 전환 — «고른 사람만 = 만든 사람 1명» 으로 시작(설계 §2). 트랜잭션은 호출부 것. */
async function startAsList(account, actorId, transaction) {
  const { EmailAccountViewer, EmailAccount } = models();
  await EmailAccount.update({ viewer_mode: 'list' }, { where: { id: account.id }, transaction });
  await EmailAccountViewer.findOrCreate({
    where: { email_account_id: account.id, user_id: Number(actorId) },
    defaults: { business_id: account.business_id, email_account_id: account.id, user_id: Number(actorId), added_by: Number(actorId) },
    transaction,
  });
}

/** 공용 → 개인 전환 — 명단 행 정리. */
async function clearForPersonal(account, transaction) {
  const { EmailAccountViewer } = models();
  await EmailAccountViewer.destroy({ where: { email_account_id: account.id }, transaction });
}

// ── 첨부 파일 (설계 §4.3) ─────────────────────────────────────
//   공용 메일함 첨부는 Q file 에 워크스페이스 공개(L3)로, 올린 사람 = 대표로 저장된다. «고른 사람만» 메일함의 첨부는
//   그 메일함을 볼 수 있는 사람만 — access_scope 의 파일 판정 **맨 앞**(올린 사람·대표 지름길보다 먼저)에서 부른다.

/**
 * where 조각(SQL) — 이 파일이 «고른 사람만» 메일함 메일의 첨부이고 내가 그 메일함을 못 보면 거짓. fileAlias 는 자격 붙은 표 이름.
 *   ★ 파일마다 첨부→메일→스레드를 거슬러 오르면 메일 첨부가 많은 워크스페이스에서 목록이 6배 느려졌다(dev ws5 7.6→49ms).
 *     그래서 «고른 사람만» 메일함에서 출발하는 상관 없는 부분 질의 한 번으로 막을 파일 id 를 모은다(대부분의 워크스페이스는 0행).
 *   ★ ea.file_id IS NOT NULL — NOT IN 목록에 NULL 이 하나라도 있으면 모든 파일이 막힌다.
 */
function attachmentGateSql(userId, fileAlias = '`File`', businessId = null) {
  const me = Number(userId) || 0;
  const biz = Number(businessId) || 0;
  // 바깥 SELECT … FROM ( … GROUP BY ) 로 감싼다 — 그냥 NOT IN 이면 MySQL 이 파일마다 도는 종속 질의로 바꿔 더 느려졌다(ws6 1.3→81ms 실측).
  return `${fileAlias}.\`id\` NOT IN (SELECT mvb.file_id FROM (SELECT ea.file_id FROM email_accounts ga
      JOIN email_threads et ON et.account_id = ga.id
      JOIN email_messages em ON em.thread_id = et.id
      JOIN email_attachments ea ON ea.message_id = em.id
     WHERE ${biz ? `ga.business_id = ${biz} AND ` : ''}ga.owner_user_id IS NULL AND ga.viewer_mode = 'list' AND ea.file_id IS NOT NULL
       AND NOT ${viewableAccountSql(String(me), 'ga', { menu: false })}
     GROUP BY ea.file_id) mvb)`;   // GROUP BY = 합쳐 넣지 못하는 파생 표 → 한 번만 계산(그냥 감싸면 옵티마이저가 다시 펴서 파일마다 돌았다)
}

/** 단건 — 위와 같은 판정. 메일 첨부가 아니거나 «모든 멤버»·개인 메일함 첨부면 true(지금과 같음) · Q mail 메뉴 수준은 보지 않는다. */
async function canViewMailFile(fileId, userId) {
  if (!fileId) return true;
  const { sequelize } = require('../config/database');
  const accts = await sequelize.query(
    `SELECT DISTINCT ga.id, ga.business_id, ga.owner_user_id, ga.viewer_mode FROM email_attachments ea
       JOIN email_messages em ON em.id = ea.message_id
       JOIN email_threads et ON et.id = em.thread_id
       JOIN email_accounts ga ON ga.id = et.account_id
      WHERE ea.file_id = :fid AND ga.owner_user_id IS NULL AND ga.viewer_mode = 'list'`,
    { replacements: { fid: Number(fileId) }, type: sequelize.QueryTypes.SELECT });
  for (const a of accts) if (!(await canViewAccount(a, userId, { menu: false }))) return false;   // 메뉴는 여기서 안 본다 — 들어온 첨부의 메뉴 문은 mailAttachmentFiles.mailGateOk(D167)
  return true;
}

module.exports = {
  isClosedAccount, activeHumanMemberIds,
  attachmentGateSql, canViewMailFile,
  storedViewers, removalImpact, setViewers, startAsList, clearForPersonal,
  sharedOrOwnWhere, viewableWhere,
  isShared, viewableAccountIds, viewableAccountIdsIn, canViewAccount, viewableAccountSql, viewerIdsOf, listViewerSets,
  qmailOffBusinessIds, qmailOffFor, qmailOffSql,
};
