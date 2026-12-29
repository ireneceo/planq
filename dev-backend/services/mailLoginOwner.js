// 이 메일함 주소(별칭 포함)가 누군가의 PlanQ 로그인 이메일인가 — 공용으로 열기 전에 알려 주는 용도(2026-12-29 · 막지는 않는다).
//   이름은 같은 워크스페이스 활성 멤버일 때만 준다 — 남의 계정이 있다는 사실 이상은 말하지 않는다.
const { Op } = require('sequelize');

/** @returns {{ names: string[], me: boolean, other: boolean } | null} 없으면 null */
async function loginOwnersOf(account, viewerUserId) {
  if (!account || !account.email) return null;
  const { User, EmailAccountAlias } = require('../models');
  const aliases = await EmailAccountAlias.findAll({ where: { account_id: account.id, business_id: account.business_id }, attributes: ['email'], raw: true });
  const emails = [...new Set([account.email, ...aliases.map((a) => a.email)].map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))];
  const users = await User.findAll({ where: { email: { [Op.in]: emails }, status: 'active', is_ai: false, is_guest: false }, attributes: ['id', 'name'], raw: true });
  if (!users.length) return null;
  const { activeHumanMemberIds } = require('./mailViewers');
  const members = new Set((await activeHumanMemberIds(account.business_id)).map((m) => m.user_id));
  const others = users.filter((u) => Number(u.id) !== Number(viewerUserId));
  const known = others.filter((u) => members.has(Number(u.id)));
  const { getMemberNameMap } = require('./displayName');
  const map = known.length ? await getMemberNameMap(account.business_id, known.map((u) => u.id)) : new Map();
  return {
    me: others.length < users.length,
    names: known.map((u) => map.get(u.id)?.name || u.name).filter(Boolean),
    other: others.length > known.length,
  };
}

module.exports = { loginOwnersOf };
