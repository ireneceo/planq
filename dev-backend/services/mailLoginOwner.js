// 이 메일함 주소(별칭 포함)가 누군가의 PlanQ 로그인 이메일인가 — 공용으로 열기 전에 알려 주는 용도(2026-12-29 · 막지는 않는다).
//   이름은 같은 워크스페이스 활성 멤버일 때만 준다. 밖의 계정이 있다는 사실은 **연결에 성공한 메일함 주소**에 대해서만 말한다 —
//   별칭은 아무 주소나 적을 수 있어, 말하면 가입 여부를 알아내는 창구가 된다(Fable 12-29).
const { Op } = require('sequelize');

/** @returns {{ names: string[], me: boolean, other: boolean } | null} 없으면 null */
async function loginOwnersOf(account, viewerUserId) {
  if (!account || !account.email) return null;
  const { User, EmailAccountAlias } = require('../models');
  const aliases = await EmailAccountAlias.findAll({ where: { account_id: account.id, business_id: account.business_id }, attributes: ['email'], raw: true });
  const emails = [...new Set([account.email, ...aliases.map((a) => a.email)].map((e) => String(e || '').trim().toLowerCase()).filter(Boolean))];
  const users = await User.findAll({ where: { email: { [Op.in]: emails }, status: 'active', is_ai: false, is_guest: false }, attributes: ['id', 'name', 'email'], raw: true });
  const { activeHumanMemberIds } = require('./mailViewers');
  const members = new Set((await activeHumanMemberIds(account.business_id)).map((m) => m.user_id));
  const others = users.filter((u) => Number(u.id) !== Number(viewerUserId));
  const known = others.filter((u) => members.has(Number(u.id)));
  const { getMemberNameMap } = require('./displayName');
  const main = String(account.email).trim().toLowerCase();
  const other = others.some((u) => !members.has(Number(u.id)) && String(u.email).trim().toLowerCase() === main);
  const me = others.length < users.length;
  if (!me && !known.length && !other) return null;
  const map = known.length ? await getMemberNameMap(account.business_id, known.map((u) => u.id)) : new Map();
  return {
    me,
    names: known.map((u) => map.get(u.id)?.name || u.name).filter(Boolean),
    other,
  };
}

module.exports = { loginOwnersOf };
